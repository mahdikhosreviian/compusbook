"""Dispute lifecycle.

Rules:
- Buyer and seller may open a dispute only for paid orders.
- After delivery confirmation only exceptional reasons (fraud, hidden defect,
  provable breach) are accepted. Normal change of mind is rejected.
- An open dispute creates a settlement hold and blocks payout.
- Only an admin can resolve; resolution is audited and does not itself move
  money. A buyer-favourable resolution may be paired with an approved refund.
"""

from __future__ import annotations

from django.db import IntegrityError, transaction
from django.utils import timezone
from rest_framework.exceptions import PermissionDenied

from apps.audit.services import record_audit
from apps.orders.models import Order
from common.exceptions import BusinessError, ConflictError

from .models import Dispute, DisputeAction

POST_COMPLETION_REASONS = {
    Dispute.Reason.FRAUD,
    Dispute.Reason.HIDDEN_DEFECT,
    Dispute.Reason.BREACH,
}

DISPUTABLE_ORDER_STATUSES = {
    Order.Status.PAID,
    Order.Status.READY_FOR_HANDOVER,
    Order.Status.CANCELLATION_REVIEW,
    Order.Status.COMPLETED,
    Order.Status.DISPUTED,
}


def _create_hold(order: Order, dispute: Dispute) -> None:
    from apps.settlements.models import SettlementHold

    SettlementHold.objects.get_or_create(
        order=order,
        source_type="DISPUTE",
        source_id=str(dispute.pk),
        defaults={
            "seller": order.seller,
            "reason": f"Open dispute {dispute.reason}",
            "is_active": True,
        },
    )


def _release_hold(dispute: Dispute) -> None:
    from apps.settlements.models import SettlementHold

    SettlementHold.objects.filter(
        source_type="DISPUTE", source_id=str(dispute.pk), is_active=True
    ).update(is_active=False, released_at=timezone.now())


def open_dispute(*, order: Order, actor, reason: str, description: str, request=None) -> Dispute:
    if actor.id not in {order.buyer_id, order.seller_id}:
        raise PermissionDenied("Only a party to the order can open a dispute.")
    if order.status not in DISPUTABLE_ORDER_STATUSES:
        raise ConflictError(
            "A dispute can only be opened for a paid order.", code="dispute_not_available"
        )
    if not (description or "").strip():
        raise BusinessError("A dispute description is required.", code="dispute_description_required")
    if order.status == Order.Status.COMPLETED and reason not in POST_COMPLETION_REASONS:
        raise BusinessError(
            "After delivery confirmation only fraud, hidden defect or provable breach "
            "can be reviewed.",
            code="post_completion_reason_not_allowed",
        )
    try:
        with transaction.atomic():
            order = Order.objects.select_for_update().select_related("buyer", "seller").get(pk=order.pk)
            if order.status not in DISPUTABLE_ORDER_STATUSES:
                raise ConflictError("Order state changed; dispute is not available.", code="dispute_not_available")
            dispute = Dispute.objects.create(
                order=order,
                opened_by=actor,
                reason=reason,
                description=description[:8000],
                status=Dispute.Status.OPEN,
                settlement_hold=True,
            )
            DisputeAction.objects.create(
                dispute=dispute,
                actor=actor,
                action=DisputeAction.Action.OPENED,
                note=description[:8000],
            )
            _create_hold(order, dispute)
            if order.status != Order.Status.DISPUTED:
                from apps.orders.services import transition_order

                transition_order(
                    order=order,
                    to_status=Order.Status.DISPUTED,
                    actor=actor,
                    reason=f"Dispute opened: {reason}",
                    request=request,
                )
            record_audit(
                actor=actor,
                action="dispute.opened",
                entity=dispute,
                metadata={"order_id": str(order.pk), "reason": reason},
                request=request,
            )
            from apps.notifications.services import notify, notify_admins

            notify_admins(
                type="DISPUTE",
                title="Dispute opened",
                body=f"Order {order.pk} has a new dispute ({reason}). Settlement is on hold.",
                metadata={"dispute_id": str(dispute.pk), "order_id": str(order.pk)},
            )
            other_party = order.seller if actor.id == order.buyer_id else order.buyer
            if other_party:
                notify(
                    other_party,
                    type="DISPUTE",
                    title="Dispute opened on an order",
                    body="An order you are party to is under review. Settlement is on hold.",
                    metadata={"dispute_id": str(dispute.pk), "order_id": str(order.pk)},
                )
        return dispute
    except IntegrityError as exc:
        raise ConflictError("An open dispute already exists for this order.", code="dispute_exists") from exc


def add_dispute_action(*, dispute: Dispute, actor, note: str, action: str = DisputeAction.Action.COMMENT, request=None):
    if not (note or "").strip():
        raise BusinessError("A note is required.", code="dispute_note_required")
    if actor.id not in {dispute.order.buyer_id, dispute.order.seller_id} and not actor.is_staff:
        raise PermissionDenied("Only a party or admin can add a dispute action.")
    if not dispute.is_open:
        raise ConflictError("The dispute is already resolved.", code="dispute_closed")
    if action not in {DisputeAction.Action.COMMENT, DisputeAction.Action.EVIDENCE} and not actor.is_staff:
        raise PermissionDenied("Only an admin can change dispute workflow state.")
    with transaction.atomic():
        dispute = Dispute.objects.select_for_update().select_related("order").get(pk=dispute.pk)
        if not dispute.is_open:
            raise ConflictError("The dispute is already resolved.", code="dispute_closed")
        entry = DisputeAction.objects.create(
            dispute=dispute,
            actor=actor,
            action=action,
            note=note[:8000],
        )
        if actor.is_staff and action == DisputeAction.Action.UNDER_REVIEW:
            dispute.status = Dispute.Status.UNDER_REVIEW
            dispute.save(update_fields=["status", "updated_at"])
        record_audit(
            actor=actor,
            action=f"dispute.{action.lower()}",
            entity=dispute,
            metadata={"dispute_action_id": str(entry.pk)},
            request=request,
        )
    return entry


def resolve_dispute(
    *,
    dispute: Dispute,
    admin,
    decision: str,
    note: str,
    request=None,
) -> Dispute:
    """Resolve a dispute. ``decision`` is BUYER, SELLER, REJECT or CLOSE.

    BUYER does not by itself refund; the caller may also approve a refund. The
    resolution releases the dispute hold so settlement can proceed if no other
    blocker exists. Every decision is audited.
    """

    if not admin.is_staff:
        raise PermissionDenied("Only an admin can resolve a dispute.")
    if decision not in {"BUYER", "SELLER", "REJECT", "CLOSE"}:
        raise BusinessError("Invalid dispute decision.", code="invalid_dispute_decision")
    if not (note or "").strip():
        raise BusinessError("A resolution note is required.", code="resolution_note_required")
    with transaction.atomic():
        dispute = Dispute.objects.select_for_update().select_related("order", "order__buyer").get(pk=dispute.pk)
        if not dispute.is_open:
            raise ConflictError("The dispute is already resolved.", code="dispute_closed")
        now = timezone.now()
        if decision == "BUYER":
            dispute.status = Dispute.Status.RESOLVED_BUYER
            action = DisputeAction.Action.RESOLVED_BUYER
        elif decision == "SELLER":
            dispute.status = Dispute.Status.RESOLVED_SELLER
            action = DisputeAction.Action.RESOLVED_SELLER
        elif decision == "REJECT":
            dispute.status = Dispute.Status.REJECTED
            action = DisputeAction.Action.REJECTED
        else:
            dispute.status = Dispute.Status.CLOSED
            action = DisputeAction.Action.CLOSED
        dispute.resolution_note = note[:8000]
        dispute.resolved_by = admin
        dispute.resolved_at = now
        dispute.settlement_hold = False
        dispute.save()
        DisputeAction.objects.create(
            dispute=dispute,
            actor=admin,
            action=action,
            note=note[:8000],
            metadata={"decision": decision},
        )
        _release_hold(dispute)

        order = dispute.order
        if order.status == Order.Status.DISPUTED:
            if decision in {"BUYER"}:
                # A refund can only be recorded via the refund service after a
                # separate admin decision. Keep the order in REFUND_PENDING.
                from apps.orders.services import transition_order

                transition_order(
                    order=order,
                    to_status=Order.Status.REFUND_PENDING,
                    actor=admin,
                    reason=f"Dispute resolved for buyer: {note}",
                    request=request,
                )
            elif order.completed_at:
                from apps.orders.services import transition_order

                transition_order(
                    order=order,
                    to_status=Order.Status.COMPLETED,
                    actor=admin,
                    reason=f"Dispute resolved; delivery stands: {note}",
                    request=request,
                )
            else:
                from apps.orders.services import transition_order

                transition_order(
                    order=order,
                    to_status=Order.Status.READY_FOR_HANDOVER,
                    actor=admin,
                    reason=f"Dispute resolved without refund: {note}",
                    request=request,
                )
        record_audit(
            actor=admin,
            action="dispute.resolved",
            entity=dispute,
            metadata={"decision": decision, "note": note, "order_id": str(order.pk)},
            request=request,
        )
        from apps.notifications.services import notify

        notify(
            order.buyer,
            type="DISPUTE",
            title="Dispute resolved",
            body=note,
            metadata={"dispute_id": str(dispute.pk), "order_id": str(order.pk)},
        )
        if order.seller_id:
            notify(
                order.seller,
                type="DISPUTE",
                title="Dispute resolved",
                body=note,
                metadata={"dispute_id": str(dispute.pk), "order_id": str(order.pk)},
            )
    return dispute


def open_dispute_for_order(order: Order):
    return Dispute.objects.filter(order=order, status__in=[Dispute.Status.OPEN, Dispute.Status.UNDER_REVIEW])
