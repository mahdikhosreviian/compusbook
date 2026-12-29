"""Settlement eligibility, daily batches and confirmed payouts."""

from __future__ import annotations

from datetime import date, datetime, time, timedelta

from django.db import IntegrityError, transaction
from django.utils import timezone

from apps.audit.services import record_audit
from apps.bank_accounts.services import verified_default_account_for
from apps.ledger.services import post_journal_entry
from apps.orders.models import Order
from common.exceptions import BusinessError, ConflictError, ProviderDisabled

from .models import PayoutEvent, SellerPayout, SettlementBatch, SettlementHold
from .providers import get_payout_provider

DATELESS = object()


def _day_bounds(batch_date: date) -> tuple[datetime, datetime]:
    start = timezone.make_aware(datetime.combine(batch_date, time.min))
    return start, start + timedelta(days=1)


def settlement_block_reason(order: Order) -> str | None:
    from apps.disputes.models import Dispute

    if order.status != Order.Status.COMPLETED:
        return f"Order status {order.status} is not COMPLETED."
    if not order.paid_at:
        return "Order has no verified payment timestamp."
    if not order.seller_id:
        return "SUPPLIED orders do not have a seller payout."
    if order.commission.amount_rial > order.item_price_rial + order.shipping_fee_rial:
        return "Commission exceeds order value."
    if Dispute.objects.filter(order=order).filter(
        status__in=[Dispute.Status.OPEN, Dispute.Status.UNDER_REVIEW]
    ).exists():
        return "An open dispute blocks settlement."
    if SettlementHold.objects.filter(order=order, is_active=True).exists():
        return "An active settlement hold exists."
    account = verified_default_account_for(order.seller)
    if account is None:
        return "Seller has no verified default payout account."
    if SellerPayout.objects.filter(order=order).exists():
        return "Order already has a payout record."
    return None


def _seller_amount_rial(order: Order) -> int:
    commission = int(order.commission.amount_rial)
    amount = int(order.item_price_rial) + int(order.shipping_fee_rial) - commission
    return max(0, amount)


def create_or_update_daily_batch(*, batch_date: date | None = None, actor=None, request=None) -> SettlementBatch:
    batch_date = batch_date or timezone.now().date()
    start, end = _day_bounds(batch_date)
    now = timezone.now()
    cutoff = min(now, end)
    if cutoff <= start:
        # Future date: create an empty batch only.
        cutoff = start
    with transaction.atomic():
        batch, _ = SettlementBatch.objects.select_for_update().get_or_create(
            batch_date=batch_date,
            defaults={"created_by": actor, "status": SettlementBatch.Status.DRAFT},
        )
        if batch.status == SettlementBatch.Status.COMPLETED:
            return batch
        orders = list(
            Order.objects.select_for_update()
            .select_related("commission", "seller")
            .filter(
                status=Order.Status.COMPLETED,
                completed_at__gte=start,
                completed_at__lte=cutoff,
                seller__isnull=False,
            )
            .order_by("completed_at")
        )
        created = 0
        for order in orders:
            if settlement_block_reason(order) is not None:
                continue
            account = verified_default_account_for(order.seller)
            if account is None:
                continue
            try:
                payout = SellerPayout.objects.create(
                    batch=batch,
                    seller=order.seller,
                    order=order,
                    amount_rial=_seller_amount_rial(order),
                    commission_rial=int(order.commission.amount_rial),
                    bank_account=account,
                    bank_account_holder_snapshot=account.account_holder_name,
                    iban_masked_snapshot=account.iban_masked,
                    bank_name_snapshot=account.bank_name,
                    status=SellerPayout.Status.BATCHED,
                    idempotency_key=f"settlement:{order.pk}",
                )
            except IntegrityError:
                continue
            PayoutEvent.objects.create(
                payout=payout,
                event_type=PayoutEvent.Type.BATCHED,
                actor=actor,
                note=f"Added to daily settlement batch {batch_date}.",
            )
            created += 1
        payouts = SellerPayout.objects.filter(batch=batch).exclude(
            status__in=[SellerPayout.Status.FAILED, SellerPayout.Status.REVERSED]
        )
        batch.total_amount_rial = sum(int(value) for value in payouts.values_list("amount_rial", flat=True))
        batch.payout_count = payouts.count()
        batch.run_at = now
        batch.save(update_fields=["total_amount_rial", "payout_count", "run_at", "updated_at"])
        if created:
            record_audit(
                actor=actor,
                action="settlement.batch_created",
                entity=batch,
                metadata={"batch_date": str(batch_date), "payouts_added": created},
                request=request,
            )
    return batch


def _lock_payout(payout) -> SellerPayout:
    return (
        SellerPayout.objects.select_for_update()
        .select_related("order", "seller", "batch")
        .get(pk=payout.pk)
    )


def process_payout(*, payout: SellerPayout, admin, request=None) -> SellerPayout:
    # Provider resolution happens before any state/ledger mutation. A disabled
    # provider must leave the batched payout untouched (fail closed).
    provider = get_payout_provider()

    blocked_reason: str | None = None
    with transaction.atomic():
        payout = _lock_payout(payout)
        if payout.status == SellerPayout.Status.PAID:
            return payout
        if payout.status not in {SellerPayout.Status.BATCHED, SellerPayout.Status.FAILED}:
            raise ConflictError(
                "Only a batched or failed payout can be processed.", code="invalid_payout_state"
            )
        reason = settlement_block_reason(payout.order)
        if reason and "already has a payout record" not in reason:
            payout.status = SellerPayout.Status.ON_HOLD
            payout.hold_reason = reason[:300]
            payout.save(update_fields=["status", "hold_reason", "updated_at"])
            PayoutEvent.objects.create(
                payout=payout, event_type=PayoutEvent.Type.HOLD, actor=admin, note=reason
            )
            blocked_reason = reason
        else:
            payout.status = SellerPayout.Status.PROCESSING
            payout.failure_reason = ""
            payout.save(update_fields=["status", "failure_reason", "updated_at"])
            PayoutEvent.objects.create(
                payout=payout, event_type=PayoutEvent.Type.PROCESSING, actor=admin
            )
    # Raise only after the hold transaction commits. Raising inside the atomic
    # block would roll the hold back, hiding why the payout was not sent.
    if blocked_reason:
        raise ConflictError(blocked_reason, code="payout_blocked")

    # The external provider call must not run inside a database transaction.
    try:
        result = provider.payout(payout)
    except ProviderDisabled:
        with transaction.atomic():
            payout = _lock_payout(payout)
            if payout.status == SellerPayout.Status.PROCESSING:
                payout.status = SellerPayout.Status.FAILED
                payout.failed_at = timezone.now()
                payout.failure_reason = "Payout provider disabled."[:300]
                payout.save(
                    update_fields=["status", "failed_at", "failure_reason", "updated_at"]
                )
                PayoutEvent.objects.create(
                    payout=payout,
                    event_type=PayoutEvent.Type.FAILED,
                    actor=admin,
                    note=payout.failure_reason,
                )
        raise
    except Exception as exc:  # provider contract boundary
        with transaction.atomic():
            payout = _lock_payout(payout)
            if payout.status == SellerPayout.Status.PROCESSING:
                payout.status = SellerPayout.Status.FAILED
                payout.failed_at = timezone.now()
                payout.failure_reason = "Payout provider error."[:300]
                payout.save(
                    update_fields=["status", "failed_at", "failure_reason", "updated_at"]
                )
                PayoutEvent.objects.create(
                    payout=payout,
                    event_type=PayoutEvent.Type.FAILED,
                    actor=admin,
                    note=type(exc).__name__,
                )
        raise BusinessError("Payout provider failed.", code="payout_provider_error") from exc

    if not result.success:
        with transaction.atomic():
            payout = _lock_payout(payout)
            if payout.status == SellerPayout.Status.PROCESSING:
                payout.status = SellerPayout.Status.FAILED
                payout.failed_at = timezone.now()
                payout.failure_reason = (result.message or "Provider did not confirm.")[:300]
                payout.save(
                    update_fields=["status", "failed_at", "failure_reason", "updated_at"]
                )
                PayoutEvent.objects.create(
                    payout=payout,
                    event_type=PayoutEvent.Type.FAILED,
                    actor=admin,
                    note=payout.failure_reason,
                )
        return payout

    with transaction.atomic():
        payout = _lock_payout(payout)
        if payout.status == SellerPayout.Status.PAID:
            return payout
        if payout.status != SellerPayout.Status.PROCESSING:
            raise ConflictError(
                "Payout state changed while the provider call was in progress.",
                code="payout_state_changed",
            )
        now = timezone.now()
        payout.status = SellerPayout.Status.PAID
        payout.provider = provider.code
        payout.provider_reference = result.provider_reference[:160]
        payout.paid_at = now
        payout.failure_reason = ""
        payout.save(
            update_fields=[
                "status",
                "provider",
                "provider_reference",
                "paid_at",
                "failure_reason",
                "updated_at",
            ]
        )
        entry = post_journal_entry(
            entry_type="SELLER_PAYOUT",
            reference_type="SELLER_PAYOUT",
            reference_id=payout.pk,
            lines=[
                {
                    "account": "SELLER_PAYABLE",
                    "debit": int(payout.amount_rial),
                    "memo": f"Payout for order {payout.order_id}",
                },
                {
                    "account": "PROVIDER_CLEARING",
                    "credit": int(payout.amount_rial),
                    "memo": f"Seller payout {payout.pk}",
                },
            ],
            description=f"Seller payout for order {payout.order_id}",
            metadata={"order_id": str(payout.order_id), "seller_id": payout.seller_id},
            actor=admin,
            request=request,
        )
        payout.ledger_entry = entry
        payout.save(update_fields=["ledger_entry", "updated_at"])
        PayoutEvent.objects.create(
            payout=payout,
            event_type=PayoutEvent.Type.PAID,
            actor=admin,
            note="Provider confirmed payout.",
            metadata={"provider_reference": payout.provider_reference},
        )
        record_audit(
            actor=admin,
            action="settlement.payout_paid",
            entity=payout,
            metadata={
                "order_id": str(payout.order_id),
                "seller_id": payout.seller_id,
                "amount_rial": payout.amount_rial,
                "iban_masked": payout.iban_masked_snapshot,
            },
            request=request,
        )
        from apps.notifications.services import notify

        notify(
            payout.seller,
            type="SETTLEMENT",
            title="Seller payout completed",
            body=f"Payout of {payout.amount_rial} rial was confirmed.",
            metadata={"payout_id": str(payout.pk), "order_id": str(payout.order_id)},
        )
    return payout


def finalize_batch(*, batch: SettlementBatch, admin, request=None) -> SettlementBatch:
    with transaction.atomic():
        batch = SettlementBatch.objects.select_for_update().get(pk=batch.pk)
        if batch.status == SettlementBatch.Status.COMPLETED:
            return batch
        unfinished = batch.payouts.filter(
            status__in=[
                SellerPayout.Status.BATCHED,
                SellerPayout.Status.PROCESSING,
                SellerPayout.Status.ON_HOLD,
                SellerPayout.Status.FAILED,
            ]
        ).exists()
        if unfinished:
            raise ConflictError(
                "Batch still has unpaid, held or failed payouts.", code="batch_not_ready"
            )
        batch.status = SettlementBatch.Status.COMPLETED
        batch.completed_at = timezone.now()
        batch.save(update_fields=["status", "completed_at", "updated_at"])
        record_audit(
            actor=admin,
            action="settlement.batch_completed",
            entity=batch,
            metadata={"batch_date": str(batch.batch_date), "payout_count": batch.payout_count},
            request=request,
        )
    return batch


def create_hold(
    *,
    order: Order | None,
    seller,
    source_type: str,
    source_id: str,
    reason: str,
    actor=None,
) -> SettlementHold:
    hold, _ = SettlementHold.objects.get_or_create(
        source_type=source_type,
        source_id=str(source_id),
        is_active=True,
        defaults={
            "order": order,
            "seller": seller,
            "reason": reason[:300],
            "created_by": actor,
        },
    )
    return hold


def release_hold(*, hold: SettlementHold, admin, note: str, request=None) -> SettlementHold:
    if not (note or "").strip():
        raise BusinessError("A hold release note is required.", code="release_note_required")
    with transaction.atomic():
        hold = SettlementHold.objects.select_for_update().get(pk=hold.pk)
        if not hold.is_active:
            return hold
        hold.is_active = False
        hold.released_at = timezone.now()
        hold.released_by = admin
        hold.release_note = note[:4000]
        hold.save()
        record_audit(
            actor=admin,
            action="settlement.hold_released",
            entity=hold,
            metadata={"source_type": hold.source_type, "source_id": hold.source_id},
            request=request,
        )
    return hold
