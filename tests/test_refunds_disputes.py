"""Refund, dispute and in-person delivery lifecycle tests."""

from __future__ import annotations

import pytest
from django.test import override_settings
from rest_framework.exceptions import PermissionDenied

from apps.deliveries.services import confirm_in_person_delivery
from apps.disputes.models import Dispute
from apps.disputes.services import open_dispute, resolve_dispute
from apps.ledger.models import JournalEntry, LedgerAccount
from apps.ledger.services import account_balance_rial
from apps.orders.models import Order
from apps.orders.services import (
    cancel_unpaid_order,
    create_cancellation_request,
    decide_cancellation_request,
)
from apps.payments.models import Payment
from apps.payments.services import initiate_payment, verify_payment_server_side
from apps.refunds.models import Refund
from apps.refunds.services import (
    admin_full_refund,
    decide_refund,
    request_refund,
)
from apps.settlements.models import SettlementHold
from apps.settlements.services import settlement_block_reason
from common.exceptions import BusinessError, ConflictError

pytestmark = pytest.mark.django_db


# ---------------------------------------------------------------------------
# Delivery
# ---------------------------------------------------------------------------


def test_only_buyer_can_confirm_in_person_delivery(paid_c2c_order, seller):
    with pytest.raises(PermissionDenied):
        confirm_in_person_delivery(order=paid_c2c_order, actor=seller)


def test_buyer_confirms_delivery_and_duplicate_is_idempotent(paid_c2c_order, student):
    delivery, created = confirm_in_person_delivery(
        order=paid_c2c_order, actor=student, note="Met on campus."
    )
    assert created is True
    paid_c2c_order.refresh_from_db()
    assert paid_c2c_order.status == Order.Status.COMPLETED
    assert paid_c2c_order.completed_at is not None
    delivery2, created2 = confirm_in_person_delivery(
        order=paid_c2c_order, actor=student
    )
    assert created2 is False
    assert delivery2.pk == delivery.pk


def test_delivery_requires_ready_for_handover(c2c_order, student):
    with pytest.raises(ConflictError):
        confirm_in_person_delivery(order=c2c_order, actor=student)


# ---------------------------------------------------------------------------
# Refunds
# ---------------------------------------------------------------------------


def test_buyer_partial_refund_flow_posts_reversal(paid_c2c_order, student, admin_user):
    refund = request_refund(
        order=paid_c2c_order,
        actor=student,
        amount_rial=200_000,
        reason="One chapter was missing.",
        idempotency_key="partial-refund-1",
    )
    assert refund.status == Refund.Status.REQUESTED

    refund = decide_refund(
        refund=refund,
        admin=admin_user,
        approve=True,
        note="Partial refund approved.",
    )
    refund.refresh_from_db()
    payment = Payment.objects.get(order=paid_c2c_order)
    paid_c2c_order.refresh_from_db()

    assert refund.status == Refund.Status.COMPLETED
    assert refund.provider_refund_id.startswith("sbxref_")
    assert refund.ledger_entry is not None
    assert payment.status == Payment.Status.PARTIALLY_REFUNDED
    assert payment.refunded_amount_rial == 200_000
    assert paid_c2c_order.status == Order.Status.REFUND_PENDING

    seller_payable = LedgerAccount.objects.get(code="SELLER_PAYABLE")
    commission = LedgerAccount.objects.get(code="COMMISSION_REVENUE")
    clearing = LedgerAccount.objects.get(code="PROVIDER_CLEARING")
    assert account_balance_rial(seller_payable) == 760_000
    assert account_balance_rial(commission) == 40_000
    assert account_balance_rial(clearing) == 800_000


def test_full_refund_marks_payment_and_order_refunded(paid_c2c_order, admin_user):
    refund = admin_full_refund(
        order=paid_c2c_order,
        admin=admin_user,
        reason="Order cancelled before handover.",
    )
    refund.refresh_from_db()
    payment = Payment.objects.get(order=paid_c2c_order)
    paid_c2c_order.refresh_from_db()
    assert refund.status == Refund.Status.COMPLETED
    assert refund.amount_rial == 1_000_000
    assert payment.status == Payment.Status.REFUNDED
    assert payment.refunded_amount_rial == 1_000_000
    assert paid_c2c_order.status == Order.Status.REFUNDED

    entry = JournalEntry.objects.get(
        entry_type="REFUND", reference_type="REFUND", reference_id=str(refund.pk)
    )
    assert sum(entry.lines.values_list("debit_rial", flat=True)) == sum(
        entry.lines.values_list("credit_rial", flat=True)
    )
    seller_payable = LedgerAccount.objects.get(code="SELLER_PAYABLE")
    commission = LedgerAccount.objects.get(code="COMMISSION_REVENUE")
    assert account_balance_rial(seller_payable) == 0
    assert account_balance_rial(commission) == 0


def test_cumulative_refund_cannot_exceed_captured_amount(
    paid_c2c_order, student, admin_user
):
    first = request_refund(
        order=paid_c2c_order,
        actor=student,
        amount_rial=600_000,
        reason="Significant damage.",
        idempotency_key="partial-refund-2",
    )
    decide_refund(
        refund=first,
        admin=admin_user,
        approve=True,
        note="Approved 600k.",
    )
    with pytest.raises(BusinessError):
        request_refund(
            order=paid_c2c_order,
            actor=student,
            amount_rial=500_000,
            reason="Trying to over-refund.",
            idempotency_key="partial-refund-3",
        )

    second = request_refund(
        order=paid_c2c_order,
        actor=student,
        amount_rial=400_000,
        reason="Remaining amount.",
        idempotency_key="partial-refund-4",
    )
    decide_refund(
        refund=second,
        admin=admin_user,
        approve=True,
        note="Approved remaining 400k.",
    )
    payment = Payment.objects.get(order=paid_c2c_order)
    assert payment.refunded_amount_rial == 1_000_000
    assert payment.status == Payment.Status.REFUNDED

    with pytest.raises(ConflictError):
        request_refund(
            order=paid_c2c_order,
            actor=student,
            amount_rial=1,
            reason="No balance remains.",
            idempotency_key="partial-refund-5",
        )


def test_split_refund_reverses_commission_exactly_without_rounding_residue(
    paid_c2c_order, student, admin_user
):
    for index, amount in enumerate([333_333, 333_333, 333_333, 1]):
        refund = request_refund(
            order=paid_c2c_order,
            actor=student,
            amount_rial=amount,
            reason=f"Split refund tranche {index}.",
            idempotency_key=f"rounding-refund-{index}",
        )
        decide_refund(
            refund=refund,
            admin=admin_user,
            approve=True,
            note=f"Approve split refund tranche {index}.",
        )

    payment = Payment.objects.get(order=paid_c2c_order)
    paid_c2c_order.refresh_from_db()
    assert payment.refunded_amount_rial == 1_000_000
    assert payment.status == Payment.Status.REFUNDED
    assert paid_c2c_order.status == Order.Status.REFUNDED
    assert account_balance_rial(LedgerAccount.objects.get(code="SELLER_PAYABLE")) == 0
    assert account_balance_rial(LedgerAccount.objects.get(code="COMMISSION_REVENUE")) == 0
    assert account_balance_rial(LedgerAccount.objects.get(code="PROVIDER_CLEARING")) == 0


def test_late_payment_on_cancelled_order_can_be_refunded(
    c2c_order, student, admin_user
):
    payment = initiate_payment(
        order=c2c_order,
        actor=student,
        idempotency_key="late-refund-payment",
    )
    cancel_unpaid_order(
        order=c2c_order,
        actor=student,
        reason="Cancel before the payment callback arrives.",
    )
    payment = verify_payment_server_side(
        payment=Payment.objects.get(pk=payment.pk), actor=student
    )
    c2c_order.refresh_from_db()
    assert payment.status == Payment.Status.LATE_SUCCESS
    assert c2c_order.status == Order.Status.CANCELLED

    refund = request_refund(
        order=c2c_order,
        actor=student,
        amount_rial=None,
        reason="Return the late successful payment.",
        idempotency_key="late-refund-request",
    )
    refund = decide_refund(
        refund=refund,
        admin=admin_user,
        approve=True,
        note="Refund the late payment on the cancelled order.",
    )
    refund.refresh_from_db()
    payment.refresh_from_db()
    c2c_order.refresh_from_db()

    assert refund.status == Refund.Status.COMPLETED
    assert payment.status == Payment.Status.REFUNDED
    assert payment.refunded_amount_rial == 1_000_000
    assert c2c_order.status == Order.Status.CANCELLED
    assert c2c_order.refunded_at is not None
    # The late payment was never captured, so there is no capture entry to
    # reverse and no synthetic ledger entry is created.
    assert not JournalEntry.objects.filter(
        entry_type="REFUND", reference_id=str(refund.pk)
    ).exists()


def test_completed_order_needs_dispute_for_refund(completed_c2c_order, student):
    with pytest.raises(BusinessError):
        request_refund(
            order=completed_c2c_order,
            actor=student,
            amount_rial=100_000,
            reason="Changed my mind.",
            idempotency_key="post-completion-refund",
        )


def test_completed_order_refund_allowed_after_exceptional_dispute(
    completed_c2c_order, student
):
    open_dispute(
        order=completed_c2c_order,
        actor=student,
        reason=Dispute.Reason.HIDDEN_DEFECT,
        description="Pages were missing from the delivered copy.",
    )
    refund = request_refund(
        order=completed_c2c_order,
        actor=student,
        amount_rial=100_000,
        reason="Hidden defect confirmed.",
        idempotency_key="dispute-refund-key",
    )
    assert refund.status == Refund.Status.REQUESTED


def test_seller_cannot_request_refund(paid_c2c_order, seller):
    with pytest.raises(PermissionDenied):
        request_refund(
            order=paid_c2c_order,
            actor=seller,
            amount_rial=10_000,
            reason="Seller request.",
            idempotency_key="seller-refund-key",
        )


def test_store_credit_refund_is_disabled(paid_c2c_order, admin_user):
    from apps.payments.models import Payment as PaymentModel
    from apps.refunds.models import Refund as RefundModel

    payment = PaymentModel.objects.get(order=paid_c2c_order)
    refund = RefundModel.objects.create(
        payment=payment,
        order=paid_c2c_order,
        requested_by=admin_user,
        origin=Refund.Origin.ADMIN,
        amount_rial=10_000,
        reason="Store credit attempt.",
        method=Refund.Method.STORE_CREDIT,
        status=Refund.Status.REQUESTED,
        idempotency_key="store-credit-key",
    )
    with pytest.raises(BusinessError):
        decide_refund(
            refund=refund,
            admin=admin_user,
            approve=True,
            note="Attempt store credit.",
        )


@override_settings(PAYMENT_PROVIDER_MODE="disabled")
def test_disabled_provider_keeps_refund_admin_approved(paid_c2c_order, admin_user):
    refund = admin_full_refund(
        order=paid_c2c_order,
        admin=admin_user,
        reason="Provider-disabled fail-closed test.",
    )
    refund.refresh_from_db()
    paid_c2c_order.refresh_from_db()
    payment = Payment.objects.get(order=paid_c2c_order)
    assert refund.status == Refund.Status.ADMIN_APPROVED
    assert refund.processed_at is None
    assert payment.status == Payment.Status.VERIFIED
    assert paid_c2c_order.status == Order.Status.REFUND_PENDING


def test_refund_is_blocked_after_seller_payout_paid(paid_payout):
    order = paid_payout.order
    with pytest.raises(BusinessError) as exc:
        admin_full_refund(
            order=order,
            admin=paid_payout.batch.created_by,
            reason="Cannot claw back a paid seller payout automatically.",
        )
    assert exc.value.default_code == "payout_already_paid"
    assert not order.refunds.exists()


def test_cancellation_request_after_payment_requires_admin_review(
    paid_c2c_order, student, admin_user
):
    order, cancellation = create_cancellation_request(
        order=paid_c2c_order,
        actor=student,
        reason="I no longer need the book.",
    )
    assert order.status == Order.Status.CANCELLATION_REVIEW
    assert cancellation is not None
    cancellation = decide_cancellation_request(
        cancellation=cancellation,
        admin=admin_user,
        approve=True,
        note="Cancellation approved by admin.",
    )
    paid_c2c_order.refresh_from_db()
    assert cancellation.status == "APPROVED"
    assert paid_c2c_order.status == Order.Status.REFUNDED


# ---------------------------------------------------------------------------
# Disputes
# ---------------------------------------------------------------------------


def test_open_dispute_blocks_settlement(paid_c2c_order, student):
    dispute = open_dispute(
        order=paid_c2c_order,
        actor=student,
        reason=Dispute.Reason.NON_DELIVERY,
        description="The seller never showed up.",
    )
    paid_c2c_order.refresh_from_db()
    assert dispute.status == Dispute.Status.OPEN
    assert paid_c2c_order.status == Order.Status.DISPUTED
    assert SettlementHold.objects.filter(
        order=paid_c2c_order, source_type="DISPUTE", is_active=True
    ).exists()
    assert "dispute" in settlement_block_reason(paid_c2c_order).lower()


def test_only_order_party_can_open_dispute(paid_c2c_order, other_student):
    with pytest.raises(PermissionDenied):
        open_dispute(
            order=paid_c2c_order,
            actor=other_student,
            reason=Dispute.Reason.OTHER,
            description="Outsider.",
        )


def test_duplicate_open_dispute_is_rejected(paid_c2c_order, student):
    open_dispute(
        order=paid_c2c_order,
        actor=student,
        reason=Dispute.Reason.NON_DELIVERY,
        description="Not delivered.",
    )
    with pytest.raises(ConflictError):
        open_dispute(
            order=paid_c2c_order,
            actor=student,
            reason=Dispute.Reason.FRAUD,
            description="Second dispute.",
        )


def test_post_completion_dispute_reason_is_restricted(completed_c2c_order, student):
    with pytest.raises(BusinessError):
        open_dispute(
            order=completed_c2c_order,
            actor=student,
            reason=Dispute.Reason.OTHER,
            description="Generic complaint.",
        )
    dispute = open_dispute(
        order=completed_c2c_order,
        actor=student,
        reason=Dispute.Reason.FRAUD,
        description="Suspected forged copy.",
    )
    assert dispute.status == Dispute.Status.OPEN


def test_resolve_dispute_for_buyer_releases_hold(paid_c2c_order, student, admin_user):
    dispute = open_dispute(
        order=paid_c2c_order,
        actor=student,
        reason=Dispute.Reason.NON_DELIVERY,
        description="Seller did not deliver.",
    )
    dispute = resolve_dispute(
        dispute=dispute,
        admin=admin_user,
        decision="BUYER",
        note="Buyer evidence accepted.",
    )
    paid_c2c_order.refresh_from_db()
    assert dispute.status == Dispute.Status.RESOLVED_BUYER
    assert dispute.settlement_hold is False
    assert paid_c2c_order.status == Order.Status.REFUND_PENDING
    assert not SettlementHold.objects.filter(
        source_type="DISPUTE", source_id=str(dispute.pk), is_active=True
    ).exists()


def test_resolve_completed_dispute_for_seller_restores_completed(
    completed_c2c_order, student, admin_user
):
    dispute = open_dispute(
        order=completed_c2c_order,
        actor=student,
        reason=Dispute.Reason.HIDDEN_DEFECT,
        description="Claimed hidden defect.",
    )
    dispute = resolve_dispute(
        dispute=dispute,
        admin=admin_user,
        decision="SELLER",
        note="Inspection found no defect.",
    )
    completed_c2c_order.refresh_from_db()
    assert dispute.status == Dispute.Status.RESOLVED_SELLER
    assert completed_c2c_order.status == Order.Status.COMPLETED


def test_dispute_resolution_requires_note(paid_c2c_order, student, admin_user):
    dispute = open_dispute(
        order=paid_c2c_order,
        actor=student,
        reason=Dispute.Reason.OTHER,
        description="Issue.",
    )
    with pytest.raises(BusinessError):
        resolve_dispute(
            dispute=dispute,
            admin=admin_user,
            decision="BUYER",
            note="",
        )
