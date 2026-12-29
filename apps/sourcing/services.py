"""Sourcing offer acceptance, supplier purchase and inventory services."""

from __future__ import annotations

from django.db import transaction
from django.db.models import Q
from django.utils import timezone

from apps.audit.services import record_audit
from apps.ledger.services import (
    post_supplier_purchase_entry,
    reverse_supplier_purchase_entry,
)
from common.exceptions import BusinessError, ConflictError

from .models import BookRequest, InventoryItem, SourcingOffer, SupplierPurchase

INVENTORY_TRANSITIONS: dict[str, set[str]] = {
    InventoryItem.Status.AVAILABLE: {
        InventoryItem.Status.RESERVED,
        InventoryItem.Status.DAMAGED,
    },
    InventoryItem.Status.RESERVED: {
        InventoryItem.Status.AVAILABLE,
        InventoryItem.Status.DAMAGED,
    },
    InventoryItem.Status.SOLD: set(),
    InventoryItem.Status.DAMAGED: set(),
}


def create_book_request(*, requester, **fields) -> BookRequest:
    if not getattr(requester, "is_verified_student", False):
        raise BusinessError("Only verified students can submit book requests.", code="student_not_verified")
    with transaction.atomic():
        book_request = BookRequest.objects.create(
            requester=requester,
            title=fields["title"],
            author=fields.get("author", ""),
            isbn=fields.get("isbn", ""),
            edition_notes=fields.get("edition_notes", ""),
            max_budget_rial=fields.get("max_budget_rial"),
            status=BookRequest.Status.OPEN,
        )
        record_audit(actor=requester, action="book_request.created", entity=book_request)
    return book_request


def cancel_book_request(*, book_request: BookRequest, actor, reason: str = "", request=None) -> BookRequest:
    if book_request.requester_id != actor.id and not actor.is_staff:
        from rest_framework.exceptions import PermissionDenied

        raise PermissionDenied("Only the requester can cancel this book request.")
    with transaction.atomic():
        book_request = BookRequest.objects.select_for_update().get(pk=book_request.pk)
        if book_request.status not in {BookRequest.Status.OPEN, BookRequest.Status.QUOTED}:
            raise ConflictError(
                "This book request cannot be cancelled in its current state.",
                code="invalid_book_request_state",
            )
        book_request.status = BookRequest.Status.CANCELLED
        book_request.save(update_fields=["status", "updated_at"])
        book_request.offers.filter(status=SourcingOffer.Status.ACTIVE).update(
            status=SourcingOffer.Status.CANCELLED
        )
        record_audit(
            actor=actor,
            action="book_request.cancelled",
            entity=book_request,
            metadata={"reason": reason},
            request=request,
        )
    return book_request


def create_sourcing_offer(*, actor, book_request: BookRequest, **fields) -> SourcingOffer:
    sale_price = int(fields["sale_price_rial"])
    supply_cost = int(fields["supply_cost_rial"])
    direct_cost = int(fields.get("direct_cost_rial", 0) or 0)
    if sale_price <= 0 or supply_cost < 0 or direct_cost < 0:
        raise BusinessError("Offer amounts are invalid.", code="invalid_offer_amount")
    expires_at = fields["expires_at"]
    if expires_at <= timezone.now():
        raise BusinessError("Offer expiry must be in the future.", code="offer_already_expired")
    with transaction.atomic():
        # Lock the request first (same lock order as cancellation), then re-check
        # state so an offer cannot be attached to a concurrently cancelled request.
        book_request = BookRequest.objects.select_for_update().get(pk=book_request.pk)
        if book_request.status not in {BookRequest.Status.OPEN, BookRequest.Status.QUOTED}:
            raise ConflictError(
                "This book request cannot receive a new offer.",
                code="invalid_book_request_state",
            )
        offer = SourcingOffer.objects.create(
            book_request=book_request,
            supplier=fields["supplier"],
            book_edition=fields.get("book_edition"),
            title_snapshot=fields.get("title_snapshot") or book_request.title,
            sale_price_rial=sale_price,
            supply_cost_rial=supply_cost,
            direct_cost_rial=direct_cost,
            quantity_available=fields.get("quantity_available", 1),
            expires_at=expires_at,
            status=SourcingOffer.Status.ACTIVE,
            notes=fields.get("notes", ""),
            created_by=actor,
        )
        if book_request.status == BookRequest.Status.OPEN:
            book_request.status = BookRequest.Status.QUOTED
            book_request.save(update_fields=["status", "updated_at"])
        record_audit(
            actor=actor,
            action="sourcing_offer.created",
            entity=offer,
            metadata={
                "sale_price_rial": sale_price,
                "supply_cost_rial": supply_cost,
                "direct_cost_rial": direct_cost,
            },
        )
    return offer


def accept_sourcing_offer(*, offer: SourcingOffer, buyer, request=None):
    from apps.orders.services import create_supplied_order_from_offer

    if not getattr(buyer, "is_verified_student", False):
        raise BusinessError("Only verified students can accept offers.", code="student_not_verified")
    expired = False
    order = None
    book_request_id = offer.book_request_id
    with transaction.atomic():
        # Lock ordering is request -> offer, matching cancellation. This prevents
        # a cancelled request from receiving an order and avoids a lock inversion.
        book_request = BookRequest.objects.select_for_update().get(pk=book_request_id)
        offer = (
            SourcingOffer.objects.select_for_update()
            .select_related("supplier", "book_edition__book")
            .get(pk=offer.pk)
        )
        if book_request.requester_id != buyer.id:
            raise BusinessError("This offer belongs to another user.", code="not_offer_owner")
        if book_request.status in {
            BookRequest.Status.CANCELLED,
            BookRequest.Status.EXPIRED,
            BookRequest.Status.FULFILLED,
        }:
            raise ConflictError(
                "The underlying book request is no longer active.",
                code="book_request_not_active",
            )
        if offer.status != SourcingOffer.Status.ACTIVE:
            raise ConflictError("This offer is no longer active.", code="offer_not_active")
        if offer.expires_at <= timezone.now():
            offer.status = SourcingOffer.Status.EXPIRED
            offer.save(update_fields=["status", "updated_at"])
            expired = True
        elif offer.quantity_available < 1:
            raise ConflictError("No quantity remains for this offer.", code="offer_out_of_stock")
        else:
            order = create_supplied_order_from_offer(offer=offer, buyer=buyer, request=request)
            allocated_item = reserve_inventory_for_order(
                order=order, actor=buyer, request=request
            )
            offer.quantity_available -= 1
            if offer.quantity_available == 0:
                offer.status = SourcingOffer.Status.ACCEPTED
            offer.save(update_fields=["quantity_available", "status", "updated_at"])
            book_request.status = BookRequest.Status.ACCEPTED
            book_request.save(update_fields=["status", "updated_at"])
            record_audit(
                actor=buyer,
                action="sourcing_offer.accepted",
                entity=offer,
                metadata={
                    "order_id": str(order.pk),
                    "inventory_item_id": (
                        str(allocated_item.pk) if allocated_item is not None else None
                    ),
                },
                request=request,
            )
    # Leave the transaction before raising so the EXPIRED status is committed.
    if expired:
        raise ConflictError("This offer has expired.", code="offer_expired")
    return order


def create_manual_purchase(
    *, offer: SourcingOffer, actor, quantity: int, unit_cost_rial: int,
    direct_cost_rial: int = 0, invoice_reference: str = "", request=None
) -> SupplierPurchase:
    book_request_id = offer.book_request_id
    with transaction.atomic():
        # Same lock order as cancellation/acceptance: request -> offer.
        book_request = BookRequest.objects.select_for_update().get(pk=book_request_id)
        offer = (
            SourcingOffer.objects.select_for_update()
            .select_related("supplier")
            .get(pk=offer.pk)
        )
        if offer.status not in {SourcingOffer.Status.ACTIVE, SourcingOffer.Status.ACCEPTED}:
            raise ConflictError("Offer is not active.", code="offer_not_active")
        if book_request.status in {
            BookRequest.Status.CANCELLED,
            BookRequest.Status.EXPIRED,
        }:
            raise ConflictError(
                "The underlying book request is no longer active.",
                code="book_request_not_active",
            )
        # Manual purchases are stock acquisitions, not order fulfillment. Each
        # paid order gets its own purchase row via create_purchase_for_paid_order.
        if SupplierPurchase.objects.filter(offer=offer, order__isnull=True).exists():
            raise ConflictError("A manual purchase already exists for this offer.", code="purchase_exists")
        if quantity < 1 or unit_cost_rial < 0 or direct_cost_rial < 0:
            raise BusinessError("Purchase amounts are invalid.", code="invalid_purchase_amount")
        purchase = SupplierPurchase.objects.create(
            offer=offer,
            supplier=offer.supplier,
            quantity=quantity,
            unit_cost_rial=unit_cost_rial,
            direct_cost_rial=direct_cost_rial,
            purchased_at=timezone.now(),
            status=SupplierPurchase.Status.ORDERED,
            invoice_reference=invoice_reference[:120],
        )
        record_audit(
            actor=actor,
            action="supplier_purchase.created",
            entity=purchase,
            metadata={"offer_id": offer.pk, "quantity": quantity},
            request=request,
        )
    return purchase


def _append_inventory_note(item: InventoryItem, note: str) -> None:
    if note:
        item.notes = (f"{item.notes}\n{note}".strip())[:4000]


def _inventory_item_has_valid_receipt(item: InventoryItem) -> bool:
    """A copy is physically real when standalone or its purchase was received."""

    if item.purchase_id is None:
        return True
    purchase = item.purchase
    return (
        purchase.status == SupplierPurchase.Status.RECEIVED
        and purchase.received_at is not None
    )


def _allocated_inventory_items_for_order(
    *, order, for_update: bool = False
) -> list[InventoryItem]:
    queryset = InventoryItem.objects.select_related("purchase").filter(
        allocated_order_id=order.pk
    )
    if for_update:
        queryset = queryset.select_for_update(of=("self",))
    return list(queryset.order_by("pk"))


def deliverable_inventory_item_for_order(
    *, order, for_update: bool = False
) -> InventoryItem | None:
    """Return the one physical copy this SUPPLIED order may hand over.

    The copy must be explicitly allocated to the order, reserved, for the same
    book edition as the sourcing offer, and (when purchase-linked) its supplier
    purchase must be physically received. No offer/recency fallback is used.
    """

    if not getattr(order, "sourcing_offer_id", None):
        return None
    edition_id = (
        SourcingOffer.objects.filter(pk=order.sourcing_offer_id)
        .values_list("book_edition_id", flat=True)
        .first()
    )
    if edition_id is None:
        return None
    for item in _allocated_inventory_items_for_order(
        order=order, for_update=for_update
    ):
        if item.status != InventoryItem.Status.RESERVED:
            continue
        if item.book_edition_id != edition_id:
            continue
        if not _inventory_item_has_valid_receipt(item):
            continue
        return item
    return None


def require_deliverable_inventory_item_for_order(
    *, order, for_update: bool = False
) -> InventoryItem:
    """Fail closed when a SUPPLIED order has no physically deliverable copy."""

    item = deliverable_inventory_item_for_order(order=order, for_update=for_update)
    if item is not None:
        return item

    items = _allocated_inventory_items_for_order(
        order=order, for_update=for_update
    )
    if any(item.status == InventoryItem.Status.DAMAGED for item in items):
        raise ConflictError(
            "The copy allocated to this order is damaged and cannot be sold.",
            code="inventory_damaged",
        )
    if any(item.status == InventoryItem.Status.SOLD for item in items):
        raise ConflictError(
            "The copy allocated to this order has already been sold.",
            code="inventory_sold",
        )
    if any(item.status == InventoryItem.Status.AVAILABLE for item in items):
        raise ConflictError(
            "The copy allocated to this order is not reserved for delivery.",
            code="inventory_not_reserved",
        )
    if items:
        if any(not _inventory_item_has_valid_receipt(item) for item in items):
            raise ConflictError(
                "The supplier purchase for this order has not been physically received.",
                code="purchase_not_received",
            )
        raise ConflictError(
            "The allocated copy does not match this order's book edition.",
            code="inventory_edition_mismatch",
        )

    purchase = (
        SupplierPurchase.objects.filter(order=order)
        .exclude(
            status__in={
                SupplierPurchase.Status.CANCELLED,
                SupplierPurchase.Status.FAILED_SUPPLY,
            }
        )
        .order_by("-created_at")
        .first()
    )
    if purchase is not None:
        if purchase.status == SupplierPurchase.Status.RECEIVED:
            raise ConflictError(
                "This order has a received purchase but no deliverable inventory copy.",
                code="inventory_missing",
            )
        raise ConflictError(
            "The supplier purchase for this order is not physically received yet.",
            code="purchase_not_received",
        )
    raise ConflictError(
        "No physical inventory copy is allocated to this order.",
        code="inventory_unavailable",
    )


def reserve_inventory_for_order(*, order, actor=None, request=None) -> InventoryItem | None:
    """Reserve one sellable physical copy for a SUPPLIED order.

    The copy is locked before its status changes, so two orders cannot reserve the
    same row. An existing reservation for this order is returned idempotently.
    """

    with transaction.atomic():
        if not getattr(order, "sourcing_offer_id", None):
            return None

        edition_id = (
            SourcingOffer.objects.filter(pk=order.sourcing_offer_id)
            .values_list("book_edition_id", flat=True)
            .first()
        )
        if edition_id is None:
            return None

        existing = (
            InventoryItem.objects.select_for_update(of=("self",))
            .select_related("purchase")
            .filter(allocated_order_id=order.pk)
            .exclude(status=InventoryItem.Status.DAMAGED)
            .order_by("-created_at", "-pk")
            .first()
        )
        if existing is not None:
            if not _inventory_item_has_valid_receipt(existing):
                raise ConflictError(
                    "The copy already allocated to this order is linked to an "
                    "unreceived supplier purchase.",
                    code="inventory_purchase_not_received",
                )
            if existing.book_edition_id != edition_id:
                raise ConflictError(
                    "The copy allocated to this order is for another book edition.",
                    code="inventory_edition_mismatch",
                )
            if existing.status in {InventoryItem.Status.RESERVED, InventoryItem.Status.SOLD}:
                return existing
            if existing.status == InventoryItem.Status.AVAILABLE:
                existing.status = InventoryItem.Status.RESERVED
                _append_inventory_note(
                    existing, f"Reserved for order {order.pk}."
                )
                existing.save(update_fields=["status", "notes", "updated_at"])
                record_audit(
                    actor=actor,
                    action="inventory.reserved",
                    entity=existing,
                    metadata={"order_id": str(order.pk)},
                    request=request,
                )
                return existing
            # Any other state is not assignable; continue and find a sellable copy.

        # An order that already has a live supplier purchase is fulfilled by that
        # purchase. Do not silently allocate a second physical copy to it.
        if (
            SupplierPurchase.objects.filter(order=order)
            .exclude(
                status__in={
                    SupplierPurchase.Status.CANCELLED,
                    SupplierPurchase.Status.FAILED_SUPPLY,
                }
            )
            .exists()
        ):
            return None

        item = (
            InventoryItem.objects.select_for_update(of=("self",))
            .select_related("purchase")
            .filter(
                Q(purchase__isnull=True)
                | Q(
                    purchase__status=SupplierPurchase.Status.RECEIVED,
                    purchase__received_at__isnull=False,
                ),
                book_edition_id=edition_id,
                status=InventoryItem.Status.AVAILABLE,
                allocated_order__isnull=True,
            )
            .order_by("created_at", "pk")
            .first()
        )
        if item is None:
            return None

        item.status = InventoryItem.Status.RESERVED
        item.allocated_order_id = order.pk
        _append_inventory_note(item, f"Reserved for order {order.pk}.")
        item.save(update_fields=["status", "allocated_order", "notes", "updated_at"])
        record_audit(
            actor=actor,
            action="inventory.reserved",
            entity=item,
            metadata={"order_id": str(order.pk)},
            request=request,
        )
        return item


def release_inventory_for_order(
    *, order, actor=None, reason: str = "", request=None
) -> int:
    """Release only this order's active reservations back to sellable stock."""

    released = 0
    with transaction.atomic():
        items = list(
            InventoryItem.objects.select_for_update()
            .filter(
                allocated_order_id=order.pk,
                status=InventoryItem.Status.RESERVED,
            )
            .order_by("pk")
        )
        for item in items:
            item.status = InventoryItem.Status.AVAILABLE
            item.allocated_order_id = None
            _append_inventory_note(item, reason or f"Released from order {order.pk}.")
            item.save(update_fields=["status", "allocated_order", "notes", "updated_at"])
            record_audit(
                actor=actor,
                action="inventory.released",
                entity=item,
                metadata={"order_id": str(order.pk), "reason": reason},
                request=request,
            )
            released += 1
    return released


def source_paid_supplied_order(*, order, actor=None, request=None):
    """Use sellable stock first; otherwise create the existing supplier purchase."""

    item = reserve_inventory_for_order(order=order, actor=actor, request=request)
    if item is not None:
        return item
    return create_purchase_for_paid_order(order=order)


def update_inventory_status(*, item: InventoryItem, actor, status: str, notes: str = ""):
    if status not in InventoryItem.Status.values:
        raise BusinessError("Invalid inventory status.", code="invalid_inventory_status")
    with transaction.atomic():
        item = InventoryItem.objects.select_for_update().get(pk=item.pk)
        if status != item.status:
            allowed = INVENTORY_TRANSITIONS.get(item.status, set())
            if status not in allowed:
                raise BusinessError(
                    f"Inventory cannot transition from {item.status} to {status}.",
                    code="invalid_inventory_transition",
                )
        item.status = status
        if status == InventoryItem.Status.AVAILABLE:
            item.allocated_order_id = None
        _append_inventory_note(item, notes)
        item.save(update_fields=["status", "allocated_order", "notes", "updated_at"])
        record_audit(
            actor=actor,
            action="inventory.status_changed",
            entity=item,
            metadata={"status": status},
        )
    return item


def expire_due_offers(*, now=None, limit: int = 500) -> int:
    now = now or timezone.now()
    ids = list(
        SourcingOffer.objects.filter(
            status=SourcingOffer.Status.ACTIVE, expires_at__lte=now
        ).values_list("pk", flat=True)[:limit]
    )
    if not ids:
        return 0
    return SourcingOffer.objects.filter(pk__in=ids, status=SourcingOffer.Status.ACTIVE).update(
        status=SourcingOffer.Status.EXPIRED, updated_at=now
    )


def create_purchase_for_paid_order(*, order) -> SupplierPurchase | None:
    if not order.sourcing_offer_id:
        return None
    if InventoryItem.objects.filter(
        allocated_order_id=order.pk,
        status__in={InventoryItem.Status.RESERVED, InventoryItem.Status.SOLD},
    ).exists():
        # The order is already fulfilled from stock. Creating a supplier
        # purchase here would duplicate cost and physical copies.
        return None
    offer = (
        SourcingOffer.objects.select_related("supplier", "book_edition")
        .filter(pk=order.sourcing_offer_id)
        .first()
    )
    if offer is None:
        return None
    purchase, created = SupplierPurchase.objects.get_or_create(
        order=order,
        defaults={
            "offer": offer,
            "supplier": offer.supplier,
            "quantity": 1,
            "unit_cost_rial": offer.supply_cost_rial,
            "direct_cost_rial": offer.direct_cost_rial,
            "purchased_at": timezone.now(),
            "status": SupplierPurchase.Status.ORDERED,
        },
    )
    if not created and purchase.offer_id != offer.pk:
        raise ConflictError(
            "This order already has a purchase for a different sourcing offer.",
            code="purchase_offer_mismatch",
        )
    if created:
        record_audit(
            actor=None,
            action="supplier_purchase.created",
            entity=purchase,
            metadata={"order_id": str(order.pk), "offer_id": offer.pk},
        )
    return purchase


def _order_accepts_inventory_allocation(order) -> bool:
    """Only live orders may own a reserved physical copy at receipt time.

    ``REFUND_PENDING`` remains eligible because the refund may be rejected and
    the copy is released by the existing full-refund path if it completes.
    Terminal or not-yet-paid states must never hold stock they cannot deliver.
    """

    from apps.orders.models import Order

    return order is not None and order.status in {
        Order.Status.PAID,
        Order.Status.READY_FOR_HANDOVER,
        Order.Status.CANCELLATION_REVIEW,
        Order.Status.DISPUTED,
        Order.Status.REFUND_PENDING,
    }


def _create_inventory_items_for_purchase(
    *, purchase: SupplierPurchase, order=None
) -> list[InventoryItem]:
    """Create exactly one traceable item per received physical copy.

    A copy is reserved for the linked order only when that order is still live
    and does not already own a reserved/sold copy. Inactive orders (cancelled,
    refunded, expired, completed or unpaid) receive no stock; the copy stays
    ``AVAILABLE`` with no allocation and can only be used through the normal
    reservation path.
    """

    edition_id = purchase.offer.book_edition_id
    if edition_id is None:
        return []

    per_copy_cost = int(purchase.unit_cost_rial) + int(purchase.direct_cost_rial)
    can_allocate_to_order = (
        purchase.order_id is not None
        and order is not None
        and purchase.order_id == order.pk
        and _order_accepts_inventory_allocation(order)
    )
    order_has_item = False
    if can_allocate_to_order:
        order_has_item = InventoryItem.objects.filter(
            allocated_order_id=purchase.order_id,
            status__in={InventoryItem.Status.RESERVED, InventoryItem.Status.SOLD},
        ).exists()

    items = []
    for copy_number in range(1, int(purchase.quantity) + 1):
        reserve_for_order = (
            can_allocate_to_order and copy_number == 1 and not order_has_item
        )
        defaults = {
            "book_edition_id": edition_id,
            "condition": "GOOD",
            "cost_rial": per_copy_cost,
            "status": (
                InventoryItem.Status.RESERVED
                if reserve_for_order
                else InventoryItem.Status.AVAILABLE
            ),
            "allocated_order_id": purchase.order_id if reserve_for_order else None,
            "cost_recognized_at_receipt": reserve_for_order,
        }
        item, _ = InventoryItem.objects.get_or_create(
            purchase=purchase,
            copy_number=copy_number,
            defaults=defaults,
        )
        items.append(item)
    return items


def mark_purchase_received(*, purchase: SupplierPurchase, admin, invoice_reference: str = ""):
    with transaction.atomic():
        purchase = SupplierPurchase.objects.select_for_update(of=("self",)).select_related("offer", "supplier").get(
            pk=purchase.pk
        )
        if purchase.status not in {SupplierPurchase.Status.ORDERED, SupplierPurchase.Status.DRAFT}:
            raise ConflictError("Only ordered purchases can be received.", code="invalid_purchase_state")
        if purchase.offer.book_edition_id is None:
            # Receiving without an edition cannot produce a physical inventory
            # row. Fail before changing purchase or financial state.
            raise BusinessError(
                "The purchase cannot be received without a linked book edition.",
                code="purchase_edition_missing",
            )

        order = None
        if purchase.order_id:
            from apps.orders.models import Order

            order = (
                Order.objects.select_for_update(of=("self",))
                .select_related("buyer")
                .filter(pk=purchase.order_id)
                .first()
            )

        purchase.status = SupplierPurchase.Status.RECEIVED
        purchase.received_at = timezone.now()
        if invoice_reference:
            purchase.invoice_reference = invoice_reference[:120]
        purchase.save(update_fields=["status", "received_at", "invoice_reference", "updated_at"])
        inventory_items = _create_inventory_items_for_purchase(
            purchase=purchase, order=order
        )
        if len(inventory_items) != int(purchase.quantity):
            raise BusinessError(
                "Physical receipt did not create one inventory row per copy.",
                code="inventory_receipt_incomplete",
            )
        allocated_copies = sum(
            1
            for item in inventory_items
            if purchase.order_id is not None
            and item.allocated_order_id == purchase.order_id
        )
        ledger_entry = post_supplier_purchase_entry(
            purchase=purchase,
            cogs_quantity=allocated_copies,
            actor=admin,
            request=None,
        )

        order_ready = False
        if (
            order is not None
            and order.status == Order.Status.PAID
            and deliverable_inventory_item_for_order(order=order) is not None
        ):
            from apps.orders.services import transition_order

            transition_order(
                order=order,
                to_status=Order.Status.READY_FOR_HANDOVER,
                actor=admin,
                reason="Supplier purchase received and physical copy allocated.",
            )
            order_ready = True

        record_audit(
            actor=admin,
            action="supplier_purchase.received",
            entity=purchase,
            metadata={
                "inventory_ids": [str(item.pk) for item in inventory_items],
                "inventory_count": len(inventory_items),
                "allocated_copies": allocated_copies,
                "order_id": str(order.pk) if order is not None else None,
                "order_status": order.status if order is not None else None,
                "ledger_entry_id": str(ledger_entry.pk) if ledger_entry else None,
                "order_ready": order_ready,
            },
        )
        if order_ready:
            from apps.notifications.services import notify

            notify(
                order.buyer,
                type="ORDER",
                title="Ready for in-person handover",
                body="Your physical copy was received and is ready for handover.",
                metadata={"order_id": str(order.pk)},
            )
        return purchase


def update_purchase_costs(*, purchase: SupplierPurchase, actor, **fields):
    with transaction.atomic():
        purchase = SupplierPurchase.objects.select_for_update().get(pk=purchase.pk)
        if purchase.status == SupplierPurchase.Status.RECEIVED:
            raise ConflictError(
                "A received purchase is financially closed; use an adjustment entry.",
                code="purchase_financials_frozen",
            )
        for field in ("unit_cost_rial", "direct_cost_rial", "invoice_reference", "notes"):
            if field in fields:
                setattr(purchase, field, fields[field])
        purchase.save()
        record_audit(
            actor=actor,
            action="supplier_purchase.updated",
            entity=purchase,
            metadata={key: value for key, value in fields.items() if key != "notes"},
        )
    return purchase


def fail_supply(*, purchase: SupplierPurchase, admin, reason: str, request=None):
    from apps.orders.models import Order
    from apps.refunds.services import admin_full_refund

    if not (reason or "").strip():
        raise BusinessError("A failure reason is required.", code="failure_reason_required")
    with transaction.atomic():
        purchase = SupplierPurchase.objects.select_for_update().select_related("offer").get(pk=purchase.pk)
        if purchase.status == SupplierPurchase.Status.FAILED_SUPPLY:
            # Retrying a completed failure must not create another refund,
            # reversal, inventory change or audit side effect.
            return purchase

        # CB-08: only an explicit purchase.order link may reach a customer
        # order. A manual stock purchase (order_id is NULL) is never associated
        # with an order by offer, recency or any other heuristic.
        order = None
        if purchase.order_id:
            order = (
                Order.objects.select_for_update()
                .filter(pk=purchase.order_id)
                .select_related("buyer")
                .first()
            )

        items = list(
            InventoryItem.objects.select_for_update()
            .filter(purchase=purchase)
            .order_by("pk")
        )
        if any(item.status == InventoryItem.Status.SOLD for item in items):
            raise ConflictError(
                "This purchase has already sold inventory and cannot be failed.",
                code="purchase_inventory_sold",
            )
        if purchase.order_id is None and any(
            item.status == InventoryItem.Status.RESERVED
            and item.allocated_order_id is not None
            for item in items
        ):
            # A manual purchase has no customer-order link by definition. Do
            # not silently strand a paid order by damaging its reserved copy;
            # an operator must resolve that allocation explicitly first.
            raise ConflictError(
                "This manual purchase has a copy reserved for an order.",
                code="purchase_inventory_reserved",
            )
        if any(
            item.status == InventoryItem.Status.RESERVED
            and item.allocated_order_id is not None
            and item.allocated_order_id != purchase.order_id
            for item in items
        ):
            # Stock from an order-linked purchase may be reserved for another
            # order (extra copies or a late receipt for an inactive order).
            # Failing this purchase must not damage that other order's copy or
            # leave it ready without deliverable stock. Resolve it explicitly.
            raise ConflictError(
                "This purchase has a copy reserved for another order.",
                code="purchase_inventory_reserved",
            )

        purchase.status = SupplierPurchase.Status.FAILED_SUPPLY
        purchase.notes = f"{purchase.notes}\n{reason}".strip()
        purchase.save(update_fields=["status", "notes", "updated_at"])
        for item in items:
            if item.status != InventoryItem.Status.DAMAGED:
                item.status = InventoryItem.Status.DAMAGED
                _append_inventory_note(
                    item, f"Purchase {purchase.pk} failed supply: {reason}"[:500]
                )
                item.save(update_fields=["status", "notes", "updated_at"])
        reverse_supplier_purchase_entry(
            purchase=purchase,
            actor=admin,
            reason=f"Supplier supply failed: {reason}"[:200],
            request=request,
        )
        record_audit(
            actor=admin,
            action="supplier_purchase.failed_supply",
            entity=purchase,
            metadata={
                "order_id": str(order.pk) if order else None,
                "inventory_ids": [str(item.pk) for item in items],
                "reason": reason,
            },
            request=request,
        )
        if order and order.payments.filter(status__in={"VERIFIED", "PARTIALLY_REFUNDED"}).exists():
            admin_full_refund(
                order=order,
                admin=admin,
                reason=f"Supplier could not supply after payment: {reason}",
                request=request,
            )
    return purchase
