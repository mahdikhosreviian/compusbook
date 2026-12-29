"""Reconciliation import, deterministic matching and discrepancy workflow.

Safety rules:
- Matching uses exact provider transaction references only. Amount proximity,
  phone numbers or free-text descriptions never attach an unknown payment to an
  order.
- Imported statement rows are immutable.
- Resolving a case records an action; it never edits the underlying financial
  record.
"""

from __future__ import annotations

import csv
import io
import re
from datetime import date, datetime, time, timedelta
from datetime import timezone as dt_timezone

from django.db import transaction
from django.utils import timezone

from apps.audit.services import record_audit
from common.exceptions import BusinessError, ConflictError

from .models import (
    DiscrepancyAction,
    ExternalTransaction,
    FinancialDiscrepancy,
    ReconciliationBatch,
    ReconciliationItem,
)

MAX_IMPORT_ROWS = 5000
ALLOWED_TYPES = {"PAYMENT", "REFUND", "PAYOUT"}
TERMINAL_STATUSES = {
    FinancialDiscrepancy.Status.RESOLVED,
    FinancialDiscrepancy.Status.CONFIRMED_LOSS,
    FinancialDiscrepancy.Status.CLOSED,
}


def _day_bounds(day: date) -> tuple[datetime, datetime]:
    start = timezone.make_aware(datetime.combine(day, time.min))
    return start, start + timedelta(days=1)


def _parse_occurred_at(raw: str) -> datetime:
    try:
        value = datetime.fromisoformat(str(raw).strip().replace("Z", "+00:00"))
    except (TypeError, ValueError) as exc:
        raise BusinessError("occurred_at must be ISO-8601.", code="invalid_occurred_at") from exc
    if timezone.is_naive(value):
        value = value.replace(tzinfo=dt_timezone.utc)
    return value


def normalize_rows(rows: list[dict]) -> list[dict]:
    if not isinstance(rows, list) or not rows:
        raise BusinessError("At least one external transaction is required.", code="empty_import")
    if len(rows) > MAX_IMPORT_ROWS:
        raise BusinessError(
            f"At most {MAX_IMPORT_ROWS} rows can be imported at once.", code="import_too_large"
        )
    normalized = []
    for index, row in enumerate(rows, start=1):
        if not isinstance(row, dict):
            raise BusinessError(f"Row {index} is invalid.", code="invalid_reconciliation_row")
        reference = str(row.get("external_reference", "")).strip()
        if not reference or len(reference) > 160:
            raise BusinessError(
                f"Row {index}: external_reference is required (max 160 chars).",
                code="invalid_external_reference",
            )
        tx_type = str(row.get("transaction_type", "")).strip().upper()
        if tx_type not in ALLOWED_TYPES:
            raise BusinessError(
                f"Row {index}: transaction_type must be PAYMENT, REFUND or PAYOUT.",
                code="invalid_transaction_type",
            )
        amount_raw = str(row.get("amount_rial", "")).strip()
        if not re.fullmatch(r"\d+", amount_raw) or int(amount_raw) <= 0:
            raise BusinessError(
                f"Row {index}: amount_rial must be a positive integer in rial.",
                code="invalid_amount",
            )
        currency = str(row.get("currency", "IRR") or "IRR").strip().upper()
        if currency != "IRR":
            raise BusinessError(
                f"Row {index}: only IRR is supported.", code="invalid_currency"
            )
        occurred_at = _parse_occurred_at(row.get("occurred_at", ""))
        normalized.append(
            {
                "external_reference": reference,
                "transaction_type": tx_type,
                "amount_rial": int(amount_raw),
                "currency": currency,
                "occurred_at": occurred_at,
                "description": str(row.get("description", "") or "")[:300],
                "raw_data": {"source_row": index},
            }
        )
    return normalized


def parse_csv_bytes(content: bytes) -> list[dict]:
    try:
        text = content.decode("utf-8-sig")
    except UnicodeDecodeError as exc:
        raise BusinessError("CSV file must be UTF-8 encoded.", code="invalid_encoding") from exc
    reader = csv.DictReader(io.StringIO(text))
    required = {"external_reference", "transaction_type", "amount_rial", "occurred_at"}
    if not reader.fieldnames or not required.issubset({name.strip() for name in reader.fieldnames}):
        raise BusinessError(
            "CSV must include external_reference, transaction_type, amount_rial and occurred_at.",
            code="invalid_csv_header",
        )
    rows = []
    for idx, row in enumerate(reader):
        if idx >= MAX_IMPORT_ROWS:
            raise BusinessError("CSV has too many rows.", code="import_too_large")
        rows.append({(key or "").strip(): value for key, value in row.items()})
    return rows


def get_or_create_batch(
    *, provider: str, batch_date: date, actor=None, source: str = "API_IMPORT", file_name: str = ""
) -> ReconciliationBatch:
    provider = (provider or "").strip()
    if not provider or len(provider) > 40:
        raise BusinessError("A provider code is required.", code="provider_required")
    batch, _ = ReconciliationBatch.objects.get_or_create(
        provider=provider,
        batch_date=batch_date,
        defaults={"created_by": actor, "source": source, "source_file_name": file_name[:180]},
    )
    return batch


def _find_internal(provider: str, row: dict):
    from apps.payments.models import Payment
    from apps.refunds.models import Refund
    from apps.settlements.models import SellerPayout

    ref = row["external_reference"]
    if row["transaction_type"] == ExternalTransaction.Type.PAYMENT:
        payment = Payment.objects.filter(provider=provider, provider_transaction_id=ref).first()
        return ("PAYMENT", payment, payment.order if payment else None, payment, None, None)
    if row["transaction_type"] == ExternalTransaction.Type.REFUND:
        refund = Refund.objects.filter(provider_refund_id=ref).select_related("order", "payment").first()
        return ("REFUND", refund, refund.order if refund else None, None, refund, None)
    payout = (
        SellerPayout.objects.filter(provider=provider, provider_reference=ref)
        .select_related("order", "seller")
        .first()
    )
    return ("PAYOUT", payout, payout.order if payout else None, None, None, payout)


def _expected_amount(_type: str, internal) -> int | None:
    if internal is None:
        return None
    if _type == "PAYMENT":
        return int(internal.amount_rial)
    if _type == "REFUND":
        return int(internal.amount_rial)
    return int(internal.amount_rial)


def _create_discrepancy(
    *,
    batch: ReconciliationBatch,
    discrepancy_type: str,
    description: str,
    external_transaction=None,
    payment=None,
    refund=None,
    payout=None,
    order=None,
    expected_amount_rial=None,
    actual_amount_rial=None,
    actor=None,
    request=None,
) -> FinancialDiscrepancy:
    existing = FinancialDiscrepancy.objects.filter(
        batch=batch,
        type=discrepancy_type,
        external_transaction=external_transaction,
        payment=payment,
        refund=refund,
        payout=payout,
    ).first()
    if existing:
        return existing
    discrepancy = FinancialDiscrepancy.objects.create(
        batch=batch,
        type=discrepancy_type,
        description=description[:8000],
        external_transaction=external_transaction,
        payment=payment,
        refund=refund,
        payout=payout,
        order=order,
        expected_amount_rial=expected_amount_rial,
        actual_amount_rial=actual_amount_rial,
    )
    DiscrepancyAction.objects.create(
        discrepancy=discrepancy,
        actor=actor,
        action=DiscrepancyAction.Action.CREATED,
        note=description[:4000],
    )
    from apps.settlements.services import create_hold

    seller = getattr(order, "seller", None) if order is not None else None
    if seller is None and payout is not None:
        seller = payout.seller
    hold = create_hold(
        order=order,
        seller=seller,
        source_type="RECONCILIATION",
        source_id=str(discrepancy.pk),
        reason=f"Open reconciliation discrepancy: {discrepancy_type}",
        actor=actor,
    )
    discrepancy.settlement_hold = hold
    discrepancy.save(update_fields=["settlement_hold", "updated_at"])
    record_audit(
        actor=actor,
        action="reconciliation.discrepancy_created",
        entity=discrepancy,
        metadata={
            "batch_id": str(batch.pk),
            "type": discrepancy_type,
            "external_reference": getattr(external_transaction, "external_reference", ""),
        },
        request=request,
    )
    from apps.notifications.services import notify_admins

    notify_admins(
        type="PAYMENT",
        title="Financial discrepancy opened",
        body=f"{discrepancy_type}: {description[:200]}",
        metadata={"discrepancy_id": str(discrepancy.pk), "batch_id": str(batch.pk)},
    )
    return discrepancy


def _item_exists(batch, *, external_transaction=None, internal_type=None, internal_id=None) -> bool:
    qs = ReconciliationItem.objects.filter(batch=batch)
    if external_transaction is not None:
        return qs.filter(external_transaction=external_transaction).exists()
    return qs.filter(internal_type=internal_type, internal_id=str(internal_id)).exists()


def import_external_transactions(
    *,
    batch: ReconciliationBatch,
    rows: list[dict],
    actor=None,
    file_name: str = "",
    request=None,
) -> dict:
    normalized = normalize_rows(rows)
    imported = 0
    duplicates = 0
    with transaction.atomic():
        batch = ReconciliationBatch.objects.select_for_update().get(pk=batch.pk)
        if batch.status == ReconciliationBatch.Status.COMPLETED:
            # Allow more imports but reopen matching.
            batch.status = ReconciliationBatch.Status.OPEN
        seen: set[str] = set()
        for row in normalized:
            ref = row["external_reference"]
            if ref in seen:
                duplicates += 1
                _create_discrepancy(
                    batch=batch,
                    discrepancy_type=(
                        FinancialDiscrepancy.Type.DUPLICATE_PAYMENT
                        if row["transaction_type"] == "PAYMENT"
                        else FinancialDiscrepancy.Type.UNMATCHED_TRANSACTION
                    ),
                    description=f"Duplicate external reference inside import: {ref}",
                    actor=actor,
                    request=request,
                )
                continue
            seen.add(ref)
            if ExternalTransaction.objects.filter(
                provider=batch.provider, external_reference=ref
            ).exists():
                continue
            ExternalTransaction.objects.create(
                batch=batch,
                provider=batch.provider,
                external_reference=ref,
                transaction_type=row["transaction_type"],
                amount_rial=row["amount_rial"],
                currency=row["currency"],
                occurred_at=row["occurred_at"],
                description=row["description"],
                raw_data=row["raw_data"],
            )
            imported += 1
        if file_name:
            batch.source_file_name = file_name[:180]
        batch.imported_count = batch.external_transactions.count()
        batch.external_total_rial = sum(
            int(value) for value in batch.external_transactions.values_list("amount_rial", flat=True)
        )
        batch.save(
            update_fields=[
                "status",
                "source_file_name",
                "imported_count",
                "external_total_rial",
                "updated_at",
            ]
        )
        record_audit(
            actor=actor,
            action="reconciliation.transactions_imported",
            entity=batch,
            metadata={"imported": imported, "duplicates": duplicates},
            request=request,
        )
    return {"batch": batch, "imported": imported, "duplicates": duplicates}


def _match_row(batch: ReconciliationBatch, row: dict) -> dict:
    internal_type, internal, order, payment, refund, payout = _find_internal(
        batch.provider, row
    )
    expected = _expected_amount(internal_type, internal)
    actual = int(row["amount_rial"])
    if internal is None:
        if row["transaction_type"] == "PAYMENT":
            dtype = FinancialDiscrepancy.Type.MISSING_PAYMENT
            description = (
                f"Statement payment {row['external_reference']} has no exact internal "
                "provider transaction. It was not attached to an order."
            )
        elif row["transaction_type"] == "REFUND":
            dtype = FinancialDiscrepancy.Type.REFUND_MISMATCH
            description = f"Statement refund {row['external_reference']} has no internal refund."
        else:
            dtype = FinancialDiscrepancy.Type.UNMATCHED_TRANSACTION
            description = f"Statement payout {row['external_reference']} has no internal payout."
        return {
            "status": ReconciliationItem.MatchStatus.UNMATCHED,
            "internal_type": ReconciliationItem.InternalType(internal_type),
            "internal": internal,
            "order": order,
            "payment": payment,
            "refund": refund,
            "payout": payout,
            "expected": expected,
            "actual": actual,
            "discrepancy_type": dtype,
            "description": description,
        }
    if expected is not None and actual != expected:
        if row["transaction_type"] == "PAYMENT":
            dtype = FinancialDiscrepancy.Type.AMOUNT_MISMATCH
        elif row["transaction_type"] == "REFUND":
            dtype = FinancialDiscrepancy.Type.REFUND_MISMATCH
        else:
            dtype = FinancialDiscrepancy.Type.PAYOUT_AMOUNT_MISMATCH
        return {
            "status": ReconciliationItem.MatchStatus.MISMATCH,
            "internal_type": ReconciliationItem.InternalType(internal_type),
            "internal": internal,
            "order": order,
            "payment": payment,
            "refund": refund,
            "payout": payout,
            "expected": expected,
            "actual": actual,
            "discrepancy_type": dtype,
            "description": (
                f"Amount mismatch for {row['external_reference']}: "
                f"statement={actual} rial, internal={expected} rial."
            ),
        }
    return {
        "status": ReconciliationItem.MatchStatus.MATCHED,
        "internal_type": ReconciliationItem.InternalType(internal_type),
        "internal": internal,
        "order": order,
        "payment": payment,
        "refund": refund,
        "payout": payout,
        "expected": expected,
        "actual": actual,
        "discrepancy_type": None,
        "description": "",
    }


def run_reconciliation(batch: ReconciliationBatch, *, actor=None, request=None) -> dict:
    with transaction.atomic():
        batch = ReconciliationBatch.objects.select_for_update().get(pk=batch.pk)
        if batch.status == ReconciliationBatch.Status.RUNNING:
            raise ConflictError("Reconciliation batch is already running.", code="batch_running")
        batch.status = ReconciliationBatch.Status.RUNNING
        batch.save(update_fields=["status", "updated_at"])
        external_transactions = list(
            batch.external_transactions.select_related("batch").order_by("occurred_at")
        )
        for external in external_transactions:
            if ReconciliationItem.objects.filter(batch=batch, external_transaction=external).exists():
                continue
            row = {
                "external_reference": external.external_reference,
                "transaction_type": external.transaction_type,
                "amount_rial": external.amount_rial,
            }
            match = _match_row(batch, row)
            ReconciliationItem.objects.create(
                batch=batch,
                external_transaction=external,
                internal_type=match["internal_type"],
                internal_id=str(match["internal"].pk) if match["internal"] else "",
                match_status=match["status"],
                note=match["description"][:300],
            )
            if match["discrepancy_type"]:
                _create_discrepancy(
                    batch=batch,
                    discrepancy_type=match["discrepancy_type"],
                    description=match["description"],
                    external_transaction=external,
                    payment=match["payment"],
                    refund=match["refund"],
                    payout=match["payout"],
                    order=match["order"],
                    expected_amount_rial=match["expected"],
                    actual_amount_rial=match["actual"],
                    actor=actor,
                    request=request,
                )

        start, end = _day_bounds(batch.batch_date)
        external_refs = set(
            batch.external_transactions.filter(transaction_type="PAYMENT").values_list(
                "external_reference", flat=True
            )
        )
        # Missing verified payments.
        from django.db.models import Q

        from apps.payments.models import Payment

        payments = Payment.objects.filter(provider=batch.provider).filter(
            Q(verified_at__gte=start, verified_at__lt=end)
            | Q(late_success_at__gte=start, late_success_at__lt=end)
        )
        for payment in payments.exclude(provider_transaction_id="").select_related("order"):
            if payment.provider_transaction_id in external_refs:
                continue
            if _item_exists(
                batch,
                internal_type=ReconciliationItem.InternalType.PAYMENT,
                internal_id=payment.pk,
            ):
                continue
            ReconciliationItem.objects.create(
                batch=batch,
                internal_type=ReconciliationItem.InternalType.PAYMENT,
                internal_id=str(payment.pk),
                match_status=ReconciliationItem.MatchStatus.MISSING,
                note="Verified payment missing from external statement.",
            )
            _create_discrepancy(
                batch=batch,
                discrepancy_type=FinancialDiscrepancy.Type.MISSING_PAYMENT,
                description=(
                    f"Verified payment {payment.pk} "
                    f"({payment.provider_transaction_id}) is missing from the statement."
                ),
                payment=payment,
                order=payment.order,
                expected_amount_rial=int(payment.amount_rial),
                actual_amount_rial=None,
                actor=actor,
                request=request,
            )

        # Missing paid payouts.
        from apps.settlements.models import SellerPayout

        payout_refs = set(
            batch.external_transactions.filter(transaction_type="PAYOUT").values_list(
                "external_reference", flat=True
            )
        )
        payouts = SellerPayout.objects.filter(
            provider=batch.provider,
            status=SellerPayout.Status.PAID,
            paid_at__gte=start,
            paid_at__lt=end,
        )
        for payout in payouts.exclude(provider_reference="").select_related("order", "seller"):
            if payout.provider_reference in payout_refs:
                continue
            if _item_exists(
                batch,
                internal_type=ReconciliationItem.InternalType.PAYOUT,
                internal_id=payout.pk,
            ):
                continue
            ReconciliationItem.objects.create(
                batch=batch,
                internal_type=ReconciliationItem.InternalType.PAYOUT,
                internal_id=str(payout.pk),
                match_status=ReconciliationItem.MatchStatus.MISSING,
                note="Confirmed payout missing from external statement.",
            )
            _create_discrepancy(
                batch=batch,
                discrepancy_type=FinancialDiscrepancy.Type.PAYOUT_MISSING,
                description=f"Confirmed payout {payout.pk} is missing from the statement.",
                payout=payout,
                order=payout.order,
                expected_amount_rial=int(payout.amount_rial),
                actual_amount_rial=None,
                actor=actor,
                request=request,
            )

        # Missing completed refunds.
        from apps.refunds.models import Refund

        refund_refs = set(
            batch.external_transactions.filter(transaction_type="REFUND").values_list(
                "external_reference", flat=True
            )
        )
        refunds = Refund.objects.filter(
            payment__provider=batch.provider,
            status=Refund.Status.COMPLETED,
            processed_at__gte=start,
            processed_at__lt=end,
        )
        for refund in refunds.exclude(provider_refund_id="").select_related("order"):
            if refund.provider_refund_id in refund_refs:
                continue
            if _item_exists(
                batch,
                internal_type=ReconciliationItem.InternalType.REFUND,
                internal_id=refund.pk,
            ):
                continue
            ReconciliationItem.objects.create(
                batch=batch,
                internal_type=ReconciliationItem.InternalType.REFUND,
                internal_id=str(refund.pk),
                match_status=ReconciliationItem.MatchStatus.MISSING,
                note="Completed refund missing from external statement.",
            )
            _create_discrepancy(
                batch=batch,
                discrepancy_type=FinancialDiscrepancy.Type.REFUND_MISMATCH,
                description=f"Completed refund {refund.pk} is missing from the statement.",
                refund=refund,
                order=refund.order,
                expected_amount_rial=int(refund.amount_rial),
                actual_amount_rial=None,
                actor=actor,
                request=request,
            )

        batch.imported_count = batch.external_transactions.count()
        batch.matched_count = batch.items.filter(
            match_status=ReconciliationItem.MatchStatus.MATCHED
        ).count()
        batch.discrepancy_count = batch.discrepancies.exclude(
            status__in=TERMINAL_STATUSES
        ).count()
        batch.external_total_rial = sum(
            int(value)
            for value in batch.external_transactions.values_list("amount_rial", flat=True)
        )
        batch.status = ReconciliationBatch.Status.COMPLETED
        batch.run_at = timezone.now()
        batch.save(
            update_fields=[
                "imported_count",
                "matched_count",
                "discrepancy_count",
                "external_total_rial",
                "status",
                "run_at",
                "updated_at",
            ]
        )
        record_audit(
            actor=actor,
            action="reconciliation.batch_run",
            entity=batch,
            metadata={
                "matched": batch.matched_count,
                "open_discrepancies": batch.discrepancy_count,
            },
            request=request,
        )
    return batch_report(batch)


def batch_report(batch: ReconciliationBatch) -> dict:
    return {
        "batch_id": str(batch.pk),
        "provider": batch.provider,
        "batch_date": str(batch.batch_date),
        "status": batch.status,
        "imported_count": batch.imported_count,
        "matched_count": batch.matched_count,
        "discrepancy_count": batch.discrepancy_count,
        "external_total_rial": batch.external_total_rial,
        "open_discrepancies": [
            {
                "id": str(item.pk),
                "type": item.type,
                "status": item.status,
                "description": item.description,
                "expected_amount_rial": item.expected_amount_rial,
                "actual_amount_rial": item.actual_amount_rial,
            }
            for item in batch.discrepancies.exclude(status__in=TERMINAL_STATUSES)
        ],
    }


def dry_run(*, provider: str, rows: list[dict]) -> dict:
    """Analyze rows without writing any financial record."""

    normalized = normalize_rows(rows)
    dummy_batch = ReconciliationBatch(provider=provider)
    matches = []
    discrepancies = []
    seen = set()
    for row in normalized:
        if row["external_reference"] in seen:
            discrepancies.append(
                {
                    "type": "DUPLICATE_PAYMENT",
                    "external_reference": row["external_reference"],
                    "description": "Duplicate external reference inside import.",
                }
            )
            continue
        seen.add(row["external_reference"])
        result = _match_row(dummy_batch, row)
        matches.append(
            {
                "external_reference": row["external_reference"],
                "transaction_type": row["transaction_type"],
                "status": result["status"],
                "internal_type": result["internal_type"],
                "internal_id": str(result["internal"].pk) if result["internal"] else None,
                "expected_amount_rial": result["expected"],
                "actual_amount_rial": result["actual"],
            }
        )
        if result["discrepancy_type"]:
            discrepancies.append(
                {
                    "type": result["discrepancy_type"],
                    "external_reference": row["external_reference"],
                    "description": result["description"],
                    "expected_amount_rial": result["expected"],
                    "actual_amount_rial": result["actual"],
                }
            )
    return {"dry_run": True, "matches": matches, "discrepancies": discrepancies}


def update_discrepancy_status(
    *, discrepancy: FinancialDiscrepancy, admin, status: str, note: str, request=None
) -> FinancialDiscrepancy:
    if not admin.is_staff:
        raise ConflictError("Only an admin can update a discrepancy.", code="admin_required")
    if status not in FinancialDiscrepancy.Status.values:
        raise BusinessError("Invalid discrepancy status.", code="invalid_discrepancy_status")
    if not (note or "").strip():
        raise BusinessError("A note is required.", code="note_required")
    allowed = {
        FinancialDiscrepancy.Status.OPEN: {
            FinancialDiscrepancy.Status.INVESTIGATING,
            FinancialDiscrepancy.Status.WAITING_PROVIDER,
            FinancialDiscrepancy.Status.RESOLVED,
            FinancialDiscrepancy.Status.CONFIRMED_LOSS,
            FinancialDiscrepancy.Status.CLOSED,
        },
        FinancialDiscrepancy.Status.INVESTIGATING: {
            FinancialDiscrepancy.Status.WAITING_PROVIDER,
            FinancialDiscrepancy.Status.RESOLVED,
            FinancialDiscrepancy.Status.CONFIRMED_LOSS,
            FinancialDiscrepancy.Status.CLOSED,
        },
        FinancialDiscrepancy.Status.WAITING_PROVIDER: {
            FinancialDiscrepancy.Status.INVESTIGATING,
            FinancialDiscrepancy.Status.RESOLVED,
            FinancialDiscrepancy.Status.CONFIRMED_LOSS,
            FinancialDiscrepancy.Status.CLOSED,
        },
    }
    with transaction.atomic():
        discrepancy = FinancialDiscrepancy.objects.select_for_update().get(pk=discrepancy.pk)
        if discrepancy.status in TERMINAL_STATUSES:
            raise ConflictError("The discrepancy is already closed.", code="discrepancy_closed")
        if status not in allowed.get(discrepancy.status, set()):
            raise ConflictError(
                f"Cannot move discrepancy from {discrepancy.status} to {status}.",
                code="invalid_discrepancy_transition",
            )
        now = timezone.now()
        discrepancy.status = status
        discrepancy.resolution_note = note[:8000]
        if status in TERMINAL_STATUSES:
            discrepancy.resolved_by = admin
            discrepancy.resolved_at = now
        discrepancy.save()
        action_map = {
            FinancialDiscrepancy.Status.INVESTIGATING: DiscrepancyAction.Action.INVESTIGATING,
            FinancialDiscrepancy.Status.WAITING_PROVIDER: DiscrepancyAction.Action.WAITING_PROVIDER,
            FinancialDiscrepancy.Status.RESOLVED: DiscrepancyAction.Action.RESOLVED,
            FinancialDiscrepancy.Status.CONFIRMED_LOSS: DiscrepancyAction.Action.CONFIRMED_LOSS,
            FinancialDiscrepancy.Status.CLOSED: DiscrepancyAction.Action.CLOSED,
        }
        DiscrepancyAction.objects.create(
            discrepancy=discrepancy,
            actor=admin,
            action=action_map[status],
            note=note[:4000],
        )
        if status in TERMINAL_STATUSES and discrepancy.settlement_hold_id:
            from apps.settlements.services import release_hold

            hold = discrepancy.settlement_hold
            if hold.is_active:
                release_hold(
                    hold=hold,
                    admin=admin,
                    note=f"Discrepancy {discrepancy.pk} {status}: {note}",
                    request=request,
                )
                DiscrepancyAction.objects.create(
                    discrepancy=discrepancy,
                    actor=admin,
                    action=DiscrepancyAction.Action.HOLD_RELEASED,
                    note=note[:4000],
                )
        record_audit(
            actor=admin,
            action="reconciliation.discrepancy_status_changed",
            entity=discrepancy,
            metadata={"status": status, "note": note},
            request=request,
        )
    return discrepancy
