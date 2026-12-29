"""Refund business rules and provider settlement.

Production is fail-closed: if no approved refund-capable provider is configured,
an approved refund stays ``ADMIN_APPROVED`` and is never reported as completed.
"""

from __future__ import annotations

import logging
import uuid

from django.db import transaction
from django.utils import timezone
from rest_framework.exceptions import PermissionDenied

from apps.audit.services import record_audit
from apps.ledger.services import post_journal_entry
from apps.orders.models import Order
from apps.orders.services import transition_order
from apps.payments.models import Payment
from common.exceptions import (
    BusinessError,
    ConflictError,
    InvalidStateTransition,
    ProviderDisabled,
)

from .models import Refund

logger = logging.getLogger(__name__)

SUCCESSFUL_PAYMENT_STATUSES = {
    Payment.Status.VERIFIED,
    Payment.Status.PARTIALLY_REFUNDED,
    Payment.Status.REFUNDED,
    Payment.Status.LATE_SUCCESS,
}
REFUNDABLE_ORDER_STATUSES = {
    Order.Status.PAID,
    Order.Status.READY_FOR_HANDOVER,
    Order.Status.CANCELLATION_REVIEW,
    Order.Status.DISPUTED,
    Order.Status.REFUND_PENDING,
    Order.Status.COMPLETED,
    Order.Status.CANCELLED,
    Order.Status.EXPIRED,
}


def _active_payment_for_order(order: Order) -> Payment | None:
    return (
        order.payments.filter(status__in=SUCCESSFUL_PAYMENT_STATUSES)
        .order_by("-created_at")
        .first()
    )


def _remaining_refundable_rial(payment: Payment) -> int:
    return max(0, int(payment.amount_rial) - int(payment.refunded_amount_rial or 0))


def _ensure_method_enabled(method: str) -> None:
    if method == Refund.Method.STORE_CREDIT:
        raise BusinessError(
            "Store credit refunds are disabled in MVP.", code="store_credit_disabled"
        )
    if method != Refund.Method.ORIGINAL_PAYMENT:
        raise BusinessError("Unsupported refund method.", code="unsupported_refund_method")


def request_refund(
    *,
    order: Order,
    actor,
    amount_rial: int | None,
    reason: str,
    idempotency_key: str,
    request=None,
) -> Refund:
    if order.buyer_id != actor.id and not actor.is_staff:
        raise PermissionDenied("Only the buyer can request a refund.")
    if order.status not in REFUNDABLE_ORDER_STATUSES:
        raise ConflictError(
            "A refund cannot be requested in the current order state.",
            code="refund_not_available",
        )
    if order.status == Order.Status.COMPLETED:
        from apps.disputes.models import Dispute

        has_open_dispute = Dispute.objects.filter(order=order).filter(
            status__in=[Dispute.Status.OPEN, Dispute.Status.UNDER_REVIEW]
        ).exists()
        if not has_open_dispute:
            raise BusinessError(
                "After delivery confirmation, a refund requires an exceptional dispute.",
                code="post_completion_requires_dispute",
            )
    if not (reason or "").strip():
        raise BusinessError("A refund reason is required.", code="refund_reason_required")
    if not idempotency_key:
        idempotency_key = f"refund-request:{order.pk}:{uuid.uuid4().hex}"

    with transaction.atomic():
        order = Order.objects.select_for_update().get(pk=order.pk)
        existing = Refund.objects.filter(idempotency_key=idempotency_key).first()
        if existing:
            if existing.order_id != order.id:
                raise ConflictError(
                    "Idempotency key was used for another order.",
                    code="idempotency_key_conflict",
                )
            return existing
        payment = (
            order.payments.select_for_update()
            .filter(status__in=SUCCESSFUL_PAYMENT_STATUSES)
            .order_by("-created_at")
            .first()
        )
        if payment is None:
            raise BusinessError("No successful payment exists for this order.", code="no_paid_payment")
        remaining = _remaining_refundable_rial(payment)
        if remaining <= 0:
            raise ConflictError("The payment is already fully refunded.", code="already_refunded")
        amount = int(amount_rial) if amount_rial is not None else remaining
        if amount <= 0 or amount > remaining:
            raise BusinessError(
                "Refund amount is invalid for this payment.", code="invalid_refund_amount"
            )
        pending = Refund.objects.filter(
            order=order, status__in=[Refund.Status.REQUESTED, Refund.Status.ADMIN_APPROVED, Refund.Status.PROCESSING]
        ).exists()
        if pending:
            raise ConflictError("A refund is already pending for this order.", code="refund_pending_exists")
        refund = Refund.objects.create(
            payment=payment,
            order=order,
            requested_by=actor,
            origin=Refund.Origin.BUYER_REQUEST,
            amount_rial=amount,
            reason=reason[:4000],
            method=Refund.Method.ORIGINAL_PAYMENT,
            status=Refund.Status.REQUESTED,
            idempotency_key=idempotency_key,
        )
        record_audit(
            actor=actor,
            action="refund.requested",
            entity=refund,
            metadata={
                "order_id": str(order.pk),
                "payment_id": str(payment.pk),
                "amount_rial": amount,
            },
            request=request,
        )
        from apps.notifications.services import notify_admins

        notify_admins(
            type="REFUND",
            title="Refund request requires review",
            body=f"Order {order.pk} has a refund request of {amount} rial.",
            metadata={"refund_id": str(refund.pk), "order_id": str(order.pk)},
        )
    return refund


def _reverse_capture_ledger(*, refund: Refund, order: Order, actor, request=None):
    if refund.ledger_entry_id:
        return refund.ledger_entry
    capture = order.payments.filter(pk=refund.payment_id).first()
    if capture is None:
        return None
    # Late/orphan payments were never captured in the internal ledger. Their
    # refund is tracked financially but has no capture entry to reverse.
    from apps.ledger.models import JournalEntry

    payment_capture = JournalEntry.objects.filter(
        entry_type="PAYMENT_CAPTURE",
        reference_type="PAYMENT",
        reference_id=str(refund.payment_id),
    ).first()
    if payment_capture is None:
        return None
    amount = int(refund.amount_rial)
    if order.kind == Order.Kind.C2C:
        total = int(order.total_amount_rial)
        commission = int(order.commission.amount_rial)
        cumulative_refunded = (
            Payment.objects.filter(pk=refund.payment_id)
            .values_list("refunded_amount_rial", flat=True)
            .first()
            or 0
        )
        if total:
            # Reverse commission on a cumulative basis so split refunds that
            # do not divide evenly still end at exactly zero commission when
            # the payment is fully refunded.
            cumulative_commission = (
                int(cumulative_refunded) * commission
            ) // total
            prior_refund_ids = [
                str(pk)
                for pk in Refund.objects.filter(payment_id=refund.payment_id)
                .exclude(pk=refund.pk)
                .values_list("pk", flat=True)
            ]
            prior_commission = 0
            if prior_refund_ids:
                from django.db.models import Sum

                from apps.ledger.models import LedgerLine

                prior_commission = (
                    LedgerLine.objects.filter(
                        entry__entry_type="REFUND",
                        entry__reference_type="REFUND",
                        entry__reference_id__in=prior_refund_ids,
                        account__code="COMMISSION_REVENUE",
                    ).aggregate(total=Sum("debit_rial"))["total"]
                    or 0
                )
            commission_refund = max(
                0, cumulative_commission - int(prior_commission)
            )
        else:
            commission_refund = 0
        seller_refund = amount - commission_refund
        lines = []
        if seller_refund:
            lines.append(
                {
                    "account": "SELLER_PAYABLE",
                    "debit": seller_refund,
                    "memo": f"Refund {refund.pk}",
                }
            )
        if commission_refund:
            lines.append(
                {
                    "account": "COMMISSION_REVENUE",
                    "debit": commission_refund,
                    "memo": f"Commission reversal for refund {refund.pk}",
                }
            )
        lines.append(
            {
                "account": "PROVIDER_CLEARING",
                "credit": amount,
                "memo": f"Refund {refund.pk}",
            }
        )
    else:
        lines = [
            {
                "account": "SUPPLIED_SALES_REVENUE",
                "debit": amount,
                "memo": f"Supplied sale refund {refund.pk}",
            },
            {"account": "PROVIDER_CLEARING", "credit": amount, "memo": f"Refund {refund.pk}"},
        ]
    entry = post_journal_entry(
        entry_type="REFUND",
        reference_type="REFUND",
        reference_id=refund.pk,
        lines=lines,
        description=f"Refund settlement for order {order.pk}",
        metadata={"order_id": str(order.pk), "payment_id": str(refund.payment_id)},
        actor=actor,
        request=request,
    )
    refund.ledger_entry = entry
    refund.save(update_fields=["ledger_entry", "updated_at"])
    return entry


def _process_refund(*, refund: Refund, actor, request=None) -> Refund:
    """Attempt the provider refund. Caller must hold the refund row lock."""

    from apps.payments.providers import get_payment_provider

    if refund.method != Refund.Method.ORIGINAL_PAYMENT:
        raise BusinessError("Only original-payment refunds are enabled.", code="refund_method_disabled")
    if refund.status not in {Refund.Status.ADMIN_APPROVED, Refund.Status.PROCESSING, Refund.Status.FAILED}:
        raise ConflictError("Refund is not ready for provider processing.", code="invalid_refund_state")
    from apps.settlements.models import SellerPayout

    if SellerPayout.objects.filter(
        order_id=refund.order_id, status=SellerPayout.Status.PAID
    ).exists():
        raise BusinessError(
            "The seller payout for this order was already paid. A refund now requires a "
            "manual recovery/reconciliation process.",
            code="payout_already_paid",
        )
    try:
        provider = get_payment_provider(code=refund.payment.provider)
    except ProviderDisabled:
        # Fail closed: approved decision is preserved for a future configured
        # provider, but no money movement is claimed.
        refund.status = Refund.Status.ADMIN_APPROVED
        refund.failure_reason = "Provider disabled; awaiting an approved refund provider."
        refund.save(update_fields=["status", "failure_reason", "updated_at"])
        return refund
    refund.status = Refund.Status.PROCESSING
    refund.save(update_fields=["status", "updated_at"])
    try:
        result = provider.refund(refund.payment, refund)
    except Exception as exc:  # pragma: no cover - provider contract boundary
        logger.exception("Refund provider failure for refund %s", refund.pk)
        refund.status = Refund.Status.FAILED
        refund.failed_at = timezone.now()
        refund.failure_reason = "Provider refund failed."[:300]
        refund.save(update_fields=["status", "failed_at", "failure_reason", "updated_at"])
        record_audit(
            actor=actor,
            action="refund.failed",
            entity=refund,
            metadata={"error": type(exc).__name__},
            request=request,
        )
        return refund
    if not result.success:
        refund.status = Refund.Status.FAILED
        refund.failed_at = timezone.now()
        refund.failure_reason = (result.message or "Provider refund failed.")[:300]
        refund.save(update_fields=["status", "failed_at", "failure_reason", "updated_at"])
        return refund

    now = timezone.now()
    refund.status = Refund.Status.COMPLETED
    refund.provider_refund_id = result.provider_refund_id[:160]
    refund.processed_at = now
    refund.failure_reason = ""
    refund.save(update_fields=["status", "provider_refund_id", "processed_at", "failure_reason", "updated_at"])

    payment = Payment.objects.select_for_update().get(pk=refund.payment_id)
    payment.refunded_amount_rial = int(payment.refunded_amount_rial or 0) + int(refund.amount_rial)
    if payment.refunded_amount_rial >= payment.amount_rial:
        payment.status = Payment.Status.REFUNDED
    elif payment.status in {Payment.Status.VERIFIED, Payment.Status.LATE_SUCCESS}:
        payment.status = Payment.Status.PARTIALLY_REFUNDED
    payment.save(update_fields=["refunded_amount_rial", "status", "updated_at"])

    order = Order.objects.select_for_update().get(pk=refund.order_id)
    _reverse_capture_ledger(refund=refund, order=order, actor=actor, request=request)
    if payment.refunded_amount_rial >= payment.amount_rial:
        if order.status not in {Order.Status.REFUNDED}:
            try:
                transition_order(
                    order=order,
                    to_status=Order.Status.REFUNDED,
                    actor=actor,
                    reason=f"Full refund completed: {refund.reason}",
                    request=request,
                )
            except Exception:
                # A cancelled/expired order cannot transition, but its late
                # payment refund must still complete. The refund record carries
                # the financial truth.
                if order.status not in {Order.Status.CANCELLED, Order.Status.EXPIRED}:
                    raise
                order.refunded_at = now
                order.save(update_fields=["refunded_at", "updated_at"])
        from apps.sourcing.services import release_inventory_for_order

        release_inventory_for_order(
            order=order,
            actor=actor,
            reason="Order fully refunded; reservation returned to stock.",
            request=request,
        )
    record_audit(
        actor=actor,
        action="refund.completed",
        entity=refund,
        metadata={
            "order_id": str(refund.order_id),
            "payment_id": str(refund.payment_id),
            "amount_rial": refund.amount_rial,
        },
        request=request,
    )
    from apps.notifications.services import notify

    notify(
        order.buyer,
        type="REFUND",
        title="Refund completed",
        body=f"Refund of {refund.amount_rial} rial was completed.",
        metadata={"order_id": str(order.pk), "refund_id": str(refund.pk)},
    )
    return refund


def decide_refund(
    *, refund: Refund, admin, approve: bool, note: str, request=None
) -> Refund:
    if not approve and not (note or "").strip():
        raise BusinessError("A rejection reason is required.", code="decision_reason_required")
    with transaction.atomic():
        refund = Refund.objects.select_for_update().select_related("order", "payment").get(pk=refund.pk)
        if refund.status != Refund.Status.REQUESTED:
            raise ConflictError("This refund request is already reviewed.", code="already_reviewed")
        refund.decided_by = admin
        refund.decided_at = timezone.now()
        refund.decision_note = note
        if approve:
            _ensure_method_enabled(refund.method)
        if not approve:
            refund.status = Refund.Status.ADMIN_REJECTED
            refund.save(update_fields=["status", "decided_by", "decided_at", "decision_note", "updated_at"])
            record_audit(
                actor=admin,
                action="refund.rejected",
                entity=refund,
                metadata={"note": note},
                request=request,
            )
            order = refund.order
            if order.status == Order.Status.REFUND_PENDING and not order.refunds.filter(
                status__in=[Refund.Status.REQUESTED, Refund.Status.ADMIN_APPROVED, Refund.Status.PROCESSING]
            ).exists():
                try:
                    transition_order(
                        order=order,
                        to_status=Order.Status.COMPLETED if order.completed_at else Order.Status.READY_FOR_HANDOVER,
                        actor=admin,
                        reason="Refund request rejected.",
                        request=request,
                    )
                except Exception:
                    pass
            from apps.notifications.services import notify

            notify(
                refund.order.buyer,
                type="REFUND",
                title="Refund request rejected",
                body=note,
                metadata={"refund_id": str(refund.pk)},
            )
            return refund
        refund.status = Refund.Status.ADMIN_APPROVED
        refund.save(update_fields=["status", "decided_by", "decided_at", "decision_note", "updated_at"])
        order = Order.objects.select_for_update().get(pk=refund.order_id)
        if order.status not in {Order.Status.REFUND_PENDING, Order.Status.REFUNDED}:
            try:
                transition_order(
                    order=order,
                    to_status=Order.Status.REFUND_PENDING,
                    actor=admin,
                    reason=f"Refund approved by admin: {note}",
                    request=request,
                )
            except InvalidStateTransition:
                # A late/orphan payment can be refunded even though its order
                # is already cancelled or expired. The refund record and
                # payment state carry the financial truth; the terminal order
                # must not be revived. Any other failed transition is a bug.
                if order.status not in {Order.Status.CANCELLED, Order.Status.EXPIRED}:
                    raise
        record_audit(
            actor=admin,
            action="refund.approved",
            entity=refund,
            metadata={"note": note, "amount_rial": refund.amount_rial},
            request=request,
        )
        return _process_refund(refund=refund, actor=admin, request=request)


def admin_full_refund(*, order: Order, admin, reason: str, request=None) -> Refund | None:
    """Create and approve a full refund for the order's successful payment.

    Used by approved cancellations and failed SUPPLIED supply. The provider may
    be disabled, in which case the refund remains ADMIN_APPROVED (fail-closed).
    """

    with transaction.atomic():
        order = Order.objects.select_for_update().get(pk=order.pk)
        payment = (
            order.payments.select_for_update()
            .filter(status__in=SUCCESSFUL_PAYMENT_STATUSES)
            .order_by("-created_at")
            .first()
        )
        if payment is None:
            return None
        remaining = _remaining_refundable_rial(payment)
        if remaining <= 0:
            return order.refunds.filter(status=Refund.Status.COMPLETED).order_by("-created_at").first()
        key = f"auto-full:{order.pk}:{payment.pk}"
        existing = Refund.objects.filter(idempotency_key=key).first()
        if existing:
            return existing
        refund = Refund.objects.create(
            payment=payment,
            order=order,
            requested_by=admin,
            origin=Refund.Origin.ADMIN,
            amount_rial=remaining,
            reason=reason[:4000] or "Admin approved full refund.",
            method=Refund.Method.ORIGINAL_PAYMENT,
            status=Refund.Status.ADMIN_APPROVED,
            idempotency_key=key,
            decided_by=admin,
            decided_at=timezone.now(),
            decision_note=reason,
        )
        if order.status not in {Order.Status.REFUND_PENDING, Order.Status.REFUNDED}:
            try:
                transition_order(
                    order=order,
                    to_status=Order.Status.REFUND_PENDING,
                    actor=admin,
                    reason=f"Full refund initiated: {reason}",
                    request=request,
                )
            except Exception:
                if order.status not in {Order.Status.CANCELLED, Order.Status.EXPIRED}:
                    raise
        record_audit(
            actor=admin,
            action="refund.approved",
            entity=refund,
            metadata={"reason": reason, "amount_rial": remaining, "automatic": True},
            request=request,
        )
        return _process_refund(refund=refund, actor=admin, request=request)


def process_approved_refund(*, refund: Refund, admin, request=None) -> Refund:
    with transaction.atomic():
        refund = Refund.objects.select_for_update().select_related("payment", "order").get(pk=refund.pk)
        if refund.status not in {
            Refund.Status.ADMIN_APPROVED,
            Refund.Status.PROCESSING,
            Refund.Status.FAILED,
        }:
            raise ConflictError("Only approved or failed refunds can be processed.", code="invalid_refund_state")
        return _process_refund(refund=refund, actor=admin, request=request)
