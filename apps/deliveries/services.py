"""Buyer-only in-person delivery confirmation."""

from __future__ import annotations

from django.db import transaction
from django.utils import timezone
from rest_framework.exceptions import PermissionDenied

from apps.administration.services import get_setting
from apps.audit.services import record_audit
from apps.orders.models import Order
from apps.orders.services import transition_order
from common.exceptions import BusinessError, ConflictError
from common.logging import get_client_ip

from .models import DeliveryConfirmation


def confirm_in_person_delivery(*, order: Order, actor, note: str = "", request=None):
    with transaction.atomic():
        order = (
            Order.objects.select_for_update(of=("self",))
            .select_related("delivery_confirmation")
            .get(pk=order.pk)
        )
        if order.buyer_id != actor.id:
            raise PermissionDenied("Only the buyer can confirm receipt.")
        existing = getattr(order, "delivery_confirmation", None)
        if order.status == Order.Status.COMPLETED and existing:
            return existing, False
        if order.status != Order.Status.READY_FOR_HANDOVER:
            raise ConflictError("Order is not ready for delivery confirmation.", code="order_not_ready")
        if order.delivery_method != Order.DeliveryMethod.IN_PERSON:
            raise BusinessError("Only in-person delivery is operational in MVP.", code="postal_delivery_disabled")
        if not get_setting("IN_PERSON_HANDOVER_ENABLED", True):
            raise BusinessError("In-person handover is disabled.", code="handover_disabled")
        inventory_item = None
        if order.kind == Order.Kind.SUPPLIED:
            from apps.sourcing.services import (
                require_deliverable_inventory_item_for_order,
            )

            # Fail closed before creating the delivery record, completing the
            # order or posting any financial entry. Only the exact physical copy
            # allocated to this order is accepted; a supplier purchase that is
            # merely ORDERED, a damaged/sold copy, or another order's copy is not.
            inventory_item = require_deliverable_inventory_item_for_order(
                order=order, for_update=True
            )

        now = timezone.now()
        delivery = DeliveryConfirmation.objects.create(
            order=order,
            method=DeliveryConfirmation.Method.IN_PERSON,
            confirmed_by=actor,
            confirmed_at=now,
            note=note,
            ip_address=get_client_ip(request),
        )
        transition_order(
            order=order,
            to_status=Order.Status.COMPLETED,
            actor=actor,
            reason="Buyer confirmed in-person receipt.",
            request=request,
        )
        cogs_entry = None
        if inventory_item is not None:
            from apps.sourcing.models import InventoryItem

            # The sourcing validator guarantees a reserved, received copy held
            # under the same row lock. Mark it sold and post stock COGS once.
            inventory_item.status = InventoryItem.Status.SOLD
            inventory_item.save(update_fields=["status", "updated_at"])
            from apps.ledger.services import post_inventory_sale_cogs

            cogs_entry = post_inventory_sale_cogs(
                item=inventory_item, order=order, actor=actor, request=request
            )
        record_audit(
            actor=actor,
            action="delivery.confirmed",
            entity=delivery,
            metadata={
                "order_id": str(order.pk),
                "inventory_item_id": (
                    str(inventory_item.pk) if inventory_item is not None else None
                ),
                "inventory_cogs_entry_id": (
                    str(cogs_entry.pk) if cogs_entry is not None else None
                ),
            },
            request=request,
        )
        from apps.notifications.services import notify

        notify(
            order.buyer,
            type="ORDER",
            title="Order completed",
            body="Receipt confirmed. The order is now eligible for the seller settlement cycle.",
            metadata={"order_id": str(order.pk)},
        )
        if order.seller_id:
            notify(
                order.seller,
                type="SETTLEMENT",
                title="Buyer confirmed delivery",
                body="The order is completed and will enter the daily settlement eligibility batch.",
                metadata={"order_id": str(order.pk)},
            )
    return delivery, True
