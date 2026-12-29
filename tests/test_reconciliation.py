"""External statement import, exact matching and discrepancy workflow tests."""

from __future__ import annotations

from datetime import date, timedelta

import pytest
from django.core.exceptions import ValidationError
from django.core.files.uploadedfile import SimpleUploadedFile
from django.utils import timezone

from apps.payments.models import Payment
from apps.reconciliation.models import (
    DiscrepancyAction,
    ExternalTransaction,
    FinancialDiscrepancy,
    ReconciliationBatch,
    ReconciliationItem,
)
from apps.reconciliation.services import (
    dry_run,
    get_or_create_batch,
    import_external_transactions,
    normalize_rows,
    parse_csv_bytes,
    run_reconciliation,
    update_discrepancy_status,
)
from apps.refunds.services import admin_full_refund
from apps.settlements.models import SellerPayout
from common.exceptions import BusinessError, ConflictError

pytestmark = pytest.mark.django_db


def _row(reference, *, tx_type="PAYMENT", amount=1_000_000, occurred_at=None, currency="IRR"):
    return {
        "external_reference": reference,
        "transaction_type": tx_type,
        "amount_rial": amount,
        "currency": currency,
        "occurred_at": (occurred_at or timezone.now()).isoformat(),
        "description": "Statement row",
    }


def _batch(provider="sandbox", day=None, actor=None):
    return get_or_create_batch(
        provider=provider, batch_date=day or timezone.now().date(), actor=actor
    )


def test_exact_payment_reference_matches(paid_c2c_order, admin_user):
    payment = Payment.objects.get(order=paid_c2c_order)
    batch = _batch(day=payment.verified_at.date(), actor=admin_user)
    result = import_external_transactions(
        batch=batch,
        rows=[_row(payment.provider_transaction_id, amount=payment.amount_rial)],
        actor=admin_user,
    )
    assert result["imported"] == 1
    report = run_reconciliation(batch, actor=admin_user)
    assert report["matched_count"] == 1
    assert report["discrepancy_count"] == 0
    item = ReconciliationItem.objects.get(batch=batch)
    assert item.match_status == ReconciliationItem.MatchStatus.MATCHED
    assert item.internal_type == ReconciliationItem.InternalType.PAYMENT
    assert item.internal_id == str(payment.pk)
    assert not FinancialDiscrepancy.objects.exists()


def test_unknown_payment_is_never_attached_to_an_order(admin_user):
    old_day = date(2020, 1, 1)
    batch = _batch(day=old_day, actor=admin_user)
    import_external_transactions(
        batch=batch,
        rows=[_row("unknown-provider-txn-1", occurred_at=timezone.now())],
        actor=admin_user,
    )
    report = run_reconciliation(batch, actor=admin_user)
    assert report["matched_count"] == 0
    assert report["discrepancy_count"] == 1
    item = ReconciliationItem.objects.get(batch=batch)
    assert item.match_status == ReconciliationItem.MatchStatus.UNMATCHED
    assert item.internal_id == ""
    discrepancy = FinancialDiscrepancy.objects.get(batch=batch)
    assert discrepancy.type == FinancialDiscrepancy.Type.MISSING_PAYMENT
    assert discrepancy.order_id is None
    hold = discrepancy.settlement_hold
    assert hold is not None and hold.is_active is True
    assert hold.source_type == "RECONCILIATION"


def test_amount_mismatch_creates_discrepancy_and_hold(paid_c2c_order, admin_user):
    payment = Payment.objects.get(order=paid_c2c_order)
    batch = _batch(day=payment.verified_at.date(), actor=admin_user)
    import_external_transactions(
        batch=batch,
        rows=[_row(payment.provider_transaction_id, amount=payment.amount_rial - 1)],
        actor=admin_user,
    )
    report = run_reconciliation(batch, actor=admin_user)
    assert report["matched_count"] == 0
    assert report["discrepancy_count"] == 1
    item = ReconciliationItem.objects.get(batch=batch)
    assert item.match_status == ReconciliationItem.MatchStatus.MISMATCH
    discrepancy = FinancialDiscrepancy.objects.get(batch=batch)
    assert discrepancy.type == FinancialDiscrepancy.Type.AMOUNT_MISMATCH
    assert discrepancy.expected_amount_rial == payment.amount_rial
    assert discrepancy.actual_amount_rial == payment.amount_rial - 1
    assert discrepancy.order_id == payment.order_id
    assert discrepancy.settlement_hold.is_active is True


def test_duplicate_reference_inside_import_is_flagged(paid_c2c_order, admin_user):
    payment = Payment.objects.get(order=paid_c2c_order)
    batch = _batch(day=payment.verified_at.date(), actor=admin_user)
    row = _row(payment.provider_transaction_id, amount=payment.amount_rial)
    result = import_external_transactions(batch=batch, rows=[row, row], actor=admin_user)
    assert result["imported"] == 1
    assert result["duplicates"] == 1
    run_reconciliation(batch, actor=admin_user)
    assert FinancialDiscrepancy.objects.filter(
        batch=batch, type=FinancialDiscrepancy.Type.DUPLICATE_PAYMENT
    ).exists()


def test_reimport_skips_already_imported_reference(admin_user):
    batch = _batch(day=date(2020, 1, 2), actor=admin_user)
    first = import_external_transactions(
        batch=batch, rows=[_row("reimport-ref")], actor=admin_user
    )
    second = import_external_transactions(
        batch=batch, rows=[_row("reimport-ref")], actor=admin_user
    )
    assert first["imported"] == 1
    assert second["imported"] == 0
    assert ExternalTransaction.objects.filter(
        provider="sandbox", external_reference="reimport-ref"
    ).count() == 1


def test_missing_verified_payment_is_detected(paid_c2c_order, admin_user):
    payment = Payment.objects.get(order=paid_c2c_order)
    batch = _batch(day=payment.verified_at.date(), actor=admin_user)
    import_external_transactions(
        batch=batch,
        rows=[_row("unrelated-payout-ref", tx_type="PAYOUT", amount=5_000)],
        actor=admin_user,
    )
    run_reconciliation(batch, actor=admin_user)
    missing_item = ReconciliationItem.objects.get(
        batch=batch,
        internal_type=ReconciliationItem.InternalType.PAYMENT,
        match_status=ReconciliationItem.MatchStatus.MISSING,
    )
    assert missing_item.internal_id == str(payment.pk)
    discrepancy = FinancialDiscrepancy.objects.get(
        batch=batch, type=FinancialDiscrepancy.Type.MISSING_PAYMENT, payment=payment
    )
    assert discrepancy.expected_amount_rial == payment.amount_rial
    assert discrepancy.actual_amount_rial is None


def test_confirmed_payout_matches_exactly(paid_payout, admin_user):
    past = timezone.now() - timedelta(days=3)
    SellerPayout.objects.filter(pk=paid_payout.pk).update(paid_at=past)
    paid_payout.refresh_from_db()
    batch = _batch(provider="payout-sandbox", day=past.date(), actor=admin_user)
    import_external_transactions(
        batch=batch,
        rows=[
            _row(
                paid_payout.provider_reference,
                tx_type="PAYOUT",
                amount=paid_payout.amount_rial,
                occurred_at=past,
            )
        ],
        actor=admin_user,
    )
    report = run_reconciliation(batch, actor=admin_user)
    assert report["matched_count"] == 1
    assert report["discrepancy_count"] == 0
    item = ReconciliationItem.objects.get(batch=batch)
    assert item.internal_type == ReconciliationItem.InternalType.PAYOUT
    assert item.internal_id == str(paid_payout.pk)


def test_completed_refund_matches_exactly(paid_c2c_order, admin_user):
    refund = admin_full_refund(
        order=paid_c2c_order, admin=admin_user, reason="Reconciliation test refund."
    )
    refund.refresh_from_db()
    past = timezone.now() - timedelta(days=4)
    type(refund).objects.filter(pk=refund.pk).update(processed_at=past)
    refund.refresh_from_db()
    batch = _batch(provider="sandbox", day=past.date(), actor=admin_user)
    import_external_transactions(
        batch=batch,
        rows=[
            _row(
                refund.provider_refund_id,
                tx_type="REFUND",
                amount=refund.amount_rial,
                occurred_at=past,
            )
        ],
        actor=admin_user,
    )
    report = run_reconciliation(batch, actor=admin_user)
    assert report["matched_count"] == 1
    assert report["discrepancy_count"] == 0
    item = ReconciliationItem.objects.get(batch=batch)
    assert item.internal_type == ReconciliationItem.InternalType.REFUND
    assert item.internal_id == str(refund.pk)


def test_dry_run_writes_nothing(admin_user):
    before = (
        ExternalTransaction.objects.count(),
        ReconciliationBatch.objects.count(),
        FinancialDiscrepancy.objects.count(),
    )
    result = dry_run(provider="sandbox", rows=[_row("dry-run-unknown-ref")])
    after = (
        ExternalTransaction.objects.count(),
        ReconciliationBatch.objects.count(),
        FinancialDiscrepancy.objects.count(),
    )
    assert before == after
    assert result["dry_run"] is True
    assert len(result["matches"]) == 1
    assert result["matches"][0]["status"] == ReconciliationItem.MatchStatus.UNMATCHED
    assert result["discrepancies"][0]["type"] == FinancialDiscrepancy.Type.MISSING_PAYMENT


@pytest.mark.parametrize(
    ("rows", "code"),
    [
        ([], "empty_import"),
        ([{"external_reference": "x", "transaction_type": "OTHER", "amount_rial": "100", "occurred_at": "2026-01-01T00:00:00Z"}], "invalid_transaction_type"),
        ([{"external_reference": "x", "transaction_type": "PAYMENT", "amount_rial": "0", "occurred_at": "2026-01-01T00:00:00Z"}], "invalid_amount"),
        ([{"external_reference": "x", "transaction_type": "PAYMENT", "amount_rial": "100.5", "occurred_at": "2026-01-01T00:00:00Z"}], "invalid_amount"),
        ([{"external_reference": "x", "transaction_type": "PAYMENT", "amount_rial": "100", "occurred_at": "2026-01-01T00:00:00Z", "currency": "USD"}], "invalid_currency"),
        ([{"external_reference": "x", "transaction_type": "PAYMENT", "amount_rial": "100", "occurred_at": "not-a-date"}], "invalid_occurred_at"),
        ([{"external_reference": "", "transaction_type": "PAYMENT", "amount_rial": "100", "occurred_at": "2026-01-01T00:00:00Z"}], "invalid_external_reference"),
    ],
)
def test_row_validation(rows, code):
    with pytest.raises(BusinessError) as exc:
        normalize_rows(rows)
    assert exc.value.default_code == code


def test_csv_parser_accepts_utf8_bom_and_required_headers():
    content = (
        "\ufeffexternal_reference,transaction_type,amount_rial,occurred_at\n"
        "csv-ref-1,PAYMENT,120000,2026-01-01T10:00:00Z\n"
    ).encode("utf-8")
    rows = parse_csv_bytes(content)
    assert rows[0]["external_reference"] == "csv-ref-1"
    assert rows[0]["amount_rial"] == "120000"


def test_csv_parser_rejects_missing_headers():
    content = b"reference,type,amount\nx,PAYMENT,100\n"
    with pytest.raises(BusinessError) as exc:
        parse_csv_bytes(content)
    assert exc.value.default_code == "invalid_csv_header"


def test_external_transaction_is_immutable(admin_user):
    batch = _batch(day=date(2020, 1, 3), actor=admin_user)
    import_external_transactions(
        batch=batch, rows=[_row("immutable-ref")], actor=admin_user
    )
    external = ExternalTransaction.objects.get(external_reference="immutable-ref")
    external.amount_rial = 1
    with pytest.raises(ValidationError):
        external.save()


def test_discrepancy_workflow_releases_hold_on_resolution(admin_user):
    batch = _batch(day=date(2020, 1, 4), actor=admin_user)
    import_external_transactions(
        batch=batch, rows=[_row("workflow-unknown")], actor=admin_user
    )
    run_reconciliation(batch, actor=admin_user)
    discrepancy = FinancialDiscrepancy.objects.get(batch=batch)
    hold = discrepancy.settlement_hold
    assert hold.is_active is True

    discrepancy = update_discrepancy_status(
        discrepancy=discrepancy,
        admin=admin_user,
        status=FinancialDiscrepancy.Status.INVESTIGATING,
        note="Checking provider statement.",
    )
    discrepancy = update_discrepancy_status(
        discrepancy=discrepancy,
        admin=admin_user,
        status=FinancialDiscrepancy.Status.RESOLVED,
        note="Provider confirmed the transaction was a duplicate feed.",
    )
    hold.refresh_from_db()
    assert discrepancy.status == FinancialDiscrepancy.Status.RESOLVED
    assert discrepancy.resolved_by_id == admin_user.id
    assert hold.is_active is False
    assert DiscrepancyAction.objects.filter(discrepancy=discrepancy).count() == 4
    with pytest.raises(ConflictError) as exc:
        update_discrepancy_status(
            discrepancy=discrepancy,
            admin=admin_user,
            status=FinancialDiscrepancy.Status.CLOSED,
            note="Second close attempt.",
        )
    assert exc.value.default_code == "discrepancy_closed"


def test_discrepancy_requires_note_and_admin(admin_user, seller):
    batch = _batch(day=date(2020, 1, 5), actor=admin_user)
    import_external_transactions(
        batch=batch, rows=[_row("note-required-ref")], actor=admin_user
    )
    run_reconciliation(batch, actor=admin_user)
    discrepancy = FinancialDiscrepancy.objects.get(batch=batch)
    with pytest.raises(BusinessError):
        update_discrepancy_status(
            discrepancy=discrepancy,
            admin=admin_user,
            status=FinancialDiscrepancy.Status.INVESTIGATING,
            note=" ",
        )
    with pytest.raises(ConflictError) as exc:
        update_discrepancy_status(
            discrepancy=discrepancy,
            admin=seller,
            status=FinancialDiscrepancy.Status.INVESTIGATING,
            note="Not allowed.",
        )
    assert exc.value.default_code == "admin_required"


def test_admin_dry_run_api(admin_client):
    response = admin_client.post(
        "/api/v1/admin/reconciliation-batches/dry-run/",
        {
            "provider": "sandbox",
            "transactions": [_row("api-dry-run-ref")],
        },
        format="json",
    )
    assert response.status_code == 200
    assert response.json()["dry_run"] is True
    assert ExternalTransaction.objects.count() == 0


def test_non_admin_cannot_dry_run(api_client, seller):
    api_client.force_authenticate(user=seller)
    response = api_client.post(
        "/api/v1/admin/reconciliation-batches/dry-run/",
        {"provider": "sandbox", "transactions": [_row("forbidden-ref")]},
        format="json",
    )
    assert response.status_code == 403


def test_csv_import_api_creates_and_runs_batch(admin_client, admin_user):
    response = admin_client.post(
        "/api/v1/admin/reconciliation-batches/",
        {"provider": "sandbox", "batch_date": "2020-01-06"},
        format="json",
    )
    assert response.status_code == 201
    batch_id = response.json()["id"]
    upload = SimpleUploadedFile(
        "statement.csv",
        (
            "external_reference,transaction_type,amount_rial,occurred_at,currency\n"
            "csv-api-ref,PAYMENT,50000,2020-01-06T12:00:00Z,IRR\n"
        ).encode("utf-8"),
        content_type="text/csv",
    )
    response = admin_client.post(
        f"/api/v1/admin/reconciliation-batches/{batch_id}/import-csv/",
        {"file": upload},
        format="multipart",
    )
    assert response.status_code == 200
    payload = response.json()
    assert payload["imported"] == 1
    batch = ReconciliationBatch.objects.get(pk=batch_id)
    assert batch.status == ReconciliationBatch.Status.COMPLETED
    assert FinancialDiscrepancy.objects.filter(batch=batch).count() == 1
