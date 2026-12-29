"""Daily settlement batches, payout processing and hold tests."""

from __future__ import annotations

import pytest
from django.test import override_settings

from apps.disputes.models import Dispute
from apps.disputes.services import open_dispute, resolve_dispute
from apps.ledger.models import LedgerAccount
from apps.ledger.services import account_balance_rial
from apps.orders.models import Order
from apps.settlements.models import PayoutEvent, SellerPayout, SettlementBatch, SettlementHold
from apps.settlements.services import (
    create_hold,
    create_or_update_daily_batch,
    finalize_batch,
    process_payout,
    release_hold,
    settlement_block_reason,
)
from common.exceptions import BusinessError, ConflictError, ProviderDisabled

pytestmark = pytest.mark.django_db


def test_completed_order_without_bank_account_is_not_batched(completed_c2c_order, admin_user):
    assert "verified default payout account" in settlement_block_reason(completed_c2c_order)
    batch = create_or_update_daily_batch(
        batch_date=completed_c2c_order.completed_at.date(), actor=admin_user
    )
    assert batch.payouts.count() == 0
    assert batch.total_amount_rial == 0
    assert batch.payout_count == 0


def test_batch_snapshots_seller_amount_and_bank_destination(
    completed_c2c_order, make_verified_bank_account, admin_user
):
    account = make_verified_bank_account(completed_c2c_order.seller, number=30)
    assert settlement_block_reason(completed_c2c_order) is None
    batch = create_or_update_daily_batch(
        batch_date=completed_c2c_order.completed_at.date(), actor=admin_user
    )
    payout = batch.payouts.get(order=completed_c2c_order)
    assert payout.amount_rial == 950_000
    assert payout.commission_rial == 50_000
    assert payout.status == SellerPayout.Status.BATCHED
    assert payout.bank_account_id == account.pk
    assert payout.bank_account_holder_snapshot == account.account_holder_name
    assert payout.iban_masked_snapshot == account.iban_masked
    assert payout.bank_name_snapshot == account.bank_name
    assert payout.idempotency_key == f"settlement:{completed_c2c_order.pk}"
    assert batch.total_amount_rial == 950_000
    assert batch.payout_count == 1
    assert PayoutEvent.objects.filter(payout=payout, event_type=PayoutEvent.Type.BATCHED).exists()


def test_daily_batch_is_idempotent(
    completed_c2c_order, make_verified_bank_account, admin_user
):
    make_verified_bank_account(completed_c2c_order.seller, number=32)
    day = completed_c2c_order.completed_at.date()
    first = create_or_update_daily_batch(batch_date=day, actor=admin_user)
    second = create_or_update_daily_batch(batch_date=day, actor=admin_user)
    assert first.pk == second.pk
    assert SellerPayout.objects.filter(order=completed_c2c_order).count() == 1
    assert second.payout_count == 1


def test_open_dispute_blocks_batch(completed_c2c_order, make_verified_bank_account, student, admin_user):
    make_verified_bank_account(completed_c2c_order.seller, number=34)
    open_dispute(
        order=completed_c2c_order,
        actor=student,
        reason=Dispute.Reason.HIDDEN_DEFECT,
        description="Found missing pages after handover.",
    )
    completed_c2c_order.refresh_from_db()
    assert "not COMPLETED" in settlement_block_reason(completed_c2c_order)
    batch = create_or_update_daily_batch(
        batch_date=completed_c2c_order.completed_at.date(), actor=admin_user
    )
    assert batch.payouts.count() == 0


def test_active_hold_blocks_batch(completed_c2c_order, make_verified_bank_account, admin_user):
    make_verified_bank_account(completed_c2c_order.seller, number=36)
    create_hold(
        order=completed_c2c_order,
        seller=completed_c2c_order.seller,
        source_type="MANUAL_REVIEW",
        source_id="manual-1",
        reason="Manual compliance review.",
        actor=admin_user,
    )
    assert settlement_block_reason(completed_c2c_order) == "An active settlement hold exists."
    batch = create_or_update_daily_batch(
        batch_date=completed_c2c_order.completed_at.date(), actor=admin_user
    )
    assert batch.payouts.count() == 0


def test_process_payout_posts_balanced_ledger_and_marks_paid(paid_payout):
    assert paid_payout.status == SellerPayout.Status.PAID
    assert paid_payout.provider == "payout-sandbox"
    assert paid_payout.provider_reference.startswith("payoutsbx_")
    assert paid_payout.paid_at is not None
    entry = paid_payout.ledger_entry
    assert entry is not None
    assert sum(entry.lines.values_list("debit_rial", flat=True)) == sum(
        entry.lines.values_list("credit_rial", flat=True)
    )
    seller_payable = LedgerAccount.objects.get(code="SELLER_PAYABLE")
    provider_clearing = LedgerAccount.objects.get(code="PROVIDER_CLEARING")
    assert account_balance_rial(seller_payable) == 0
    assert account_balance_rial(provider_clearing) == 50_000
    assert PayoutEvent.objects.filter(
        payout=paid_payout, event_type=PayoutEvent.Type.PAID
    ).exists()


def test_process_payout_is_idempotent(paid_payout, admin_user):
    again = process_payout(payout=paid_payout, admin=admin_user)
    assert again.pk == paid_payout.pk
    assert again.status == SellerPayout.Status.PAID
    assert again.ledger_entry_id == paid_payout.ledger_entry_id


@override_settings(PAYOUT_PROVIDER_MODE="disabled")
def test_payout_provider_disabled_fails_closed(
    completed_c2c_order, make_verified_bank_account, admin_user
):
    make_verified_bank_account(completed_c2c_order.seller, number=38)
    batch = create_or_update_daily_batch(
        batch_date=completed_c2c_order.completed_at.date(), actor=admin_user
    )
    payout = batch.payouts.get(order=completed_c2c_order)
    with pytest.raises(ProviderDisabled) as exc:
        process_payout(payout=payout, admin=admin_user)
    assert exc.value.default_code == "payout_provider_disabled"
    payout.refresh_from_db()
    # The failed attempt is recorded honestly; the payout is never PAID and no
    # ledger entry is posted. A failed payout may be retried later.
    assert payout.status == SellerPayout.Status.FAILED
    assert payout.paid_at is None
    assert payout.ledger_entry_id is None
    assert payout.failure_reason == "Payout provider disabled."
    assert PayoutEvent.objects.filter(
        payout=payout, event_type=PayoutEvent.Type.FAILED
    ).exists()


def test_process_payout_creates_hold_when_order_became_disputed(
    completed_c2c_order, make_verified_bank_account, student, admin_user
):
    make_verified_bank_account(completed_c2c_order.seller, number=40)
    batch = create_or_update_daily_batch(
        batch_date=completed_c2c_order.completed_at.date(), actor=admin_user
    )
    payout = batch.payouts.get(order=completed_c2c_order)
    open_dispute(
        order=completed_c2c_order,
        actor=student,
        reason=Dispute.Reason.HIDDEN_DEFECT,
        description="Dispute opened after batching.",
    )
    with pytest.raises(ConflictError) as exc:
        process_payout(payout=payout, admin=admin_user)
    assert exc.value.default_code == "payout_blocked"
    payout.refresh_from_db()
    assert payout.status == SellerPayout.Status.ON_HOLD
    assert payout.hold_reason
    assert payout.paid_at is None


def test_finalize_batch_requires_all_payouts_paid(
    completed_c2c_order, make_verified_bank_account, admin_user
):
    make_verified_bank_account(completed_c2c_order.seller, number=42)
    batch = create_or_update_daily_batch(
        batch_date=completed_c2c_order.completed_at.date(), actor=admin_user
    )
    with pytest.raises(ConflictError) as exc:
        finalize_batch(batch=batch, admin=admin_user)
    assert exc.value.default_code == "batch_not_ready"
    payout = batch.payouts.get(order=completed_c2c_order)
    process_payout(payout=payout, admin=admin_user)
    batch = finalize_batch(batch=batch, admin=admin_user)
    assert batch.status == SettlementBatch.Status.COMPLETED
    assert batch.completed_at is not None
    # Finalizing again is idempotent.
    assert finalize_batch(batch=batch, admin=admin_user).status == SettlementBatch.Status.COMPLETED


def test_release_hold_requires_note(completed_c2c_order, admin_user):
    hold = create_hold(
        order=completed_c2c_order,
        seller=completed_c2c_order.seller,
        source_type="MANUAL_REVIEW",
        source_id="manual-2",
        reason="Review.",
        actor=admin_user,
    )
    with pytest.raises(BusinessError):
        release_hold(hold=hold, admin=admin_user, note="")
    hold = release_hold(hold=hold, admin=admin_user, note="Review completed.")
    assert hold.is_active is False
    assert hold.released_at is not None
    assert not SettlementHold.objects.filter(pk=hold.pk, is_active=True).exists()


def test_resolved_dispute_for_seller_allows_batch(
    completed_c2c_order, make_verified_bank_account, student, admin_user
):
    make_verified_bank_account(completed_c2c_order.seller, number=44)
    dispute = open_dispute(
        order=completed_c2c_order,
        actor=student,
        reason=Dispute.Reason.HIDDEN_DEFECT,
        description="Raised after handover.",
    )
    resolve_dispute(
        dispute=dispute,
        admin=admin_user,
        decision="SELLER",
        note="No defect confirmed by inspection.",
    )
    completed_c2c_order.refresh_from_db()
    assert completed_c2c_order.status == Order.Status.COMPLETED
    batch = create_or_update_daily_batch(
        batch_date=completed_c2c_order.completed_at.date(), actor=admin_user
    )
    assert batch.payouts.filter(order=completed_c2c_order).exists()


def test_seller_sees_own_payouts(paid_payout, api_client, seller):
    api_client.force_authenticate(user=paid_payout.seller)
    response = api_client.get("/api/v1/seller/payouts/")
    assert response.status_code == 200
    results = response.json()["results"]
    assert len(results) == 1
    assert results[0]["id"] == str(paid_payout.pk)
    assert results[0]["order_id"] == str(paid_payout.order_id)
    assert "iban" not in results[0]


def test_other_seller_sees_no_payouts(paid_payout, api_client, other_student):
    api_client.force_authenticate(user=other_student)
    response = api_client.get("/api/v1/seller/payouts/")
    assert response.status_code == 200
    assert response.json()["results"] == []


def test_admin_can_process_payout_via_api(
    completed_c2c_order, make_verified_bank_account, admin_client
):
    make_verified_bank_account(completed_c2c_order.seller, number=46)
    batch = create_or_update_daily_batch(
        batch_date=completed_c2c_order.completed_at.date(), actor=None
    )
    payout = batch.payouts.get(order=completed_c2c_order)
    response = admin_client.post(f"/api/v1/admin/payouts/{payout.pk}/process/")
    assert response.status_code == 200
    assert response.json()["status"] == SellerPayout.Status.PAID


def test_non_admin_cannot_process_payout(
    completed_c2c_order, make_verified_bank_account, api_client, seller
):
    make_verified_bank_account(completed_c2c_order.seller, number=48)
    batch = create_or_update_daily_batch(
        batch_date=completed_c2c_order.completed_at.date(), actor=None
    )
    payout = batch.payouts.get(order=completed_c2c_order)
    api_client.force_authenticate(user=seller)
    response = api_client.post(f"/api/v1/admin/payouts/{payout.pk}/process/")
    assert response.status_code == 403
    payout.refresh_from_db()
    assert payout.status == SellerPayout.Status.BATCHED
