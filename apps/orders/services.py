"""Order lifecycle services. Status changes only happen here, never in serializers."""

from __future__ import annotations

from datetime import timedelta

from django.db import IntegrityError, transaction
from django.utils import timezone

from apps.administration.services import (
    get_commission_rate_bps,
    get_minimum_commission_rial,
    get_reservation_hours,
)
from apps.audit.services import record_audit
from apps.commissions.models import CommissionSnapshot
from apps.commissions.services import snapshot_commission
from apps.reservations.services import expire_listing_reservation
from common.exceptions import BusinessError, ConflictError, InvalidStateTransition

from .models import CancellationRequest, Order, OrderItem, OrderStatusEvent

ALLOWED_TRANSITIONS: dict[str, set[str]] = {
    Order.Status.PENDING: {
        Order.Status.ACCEPTED,
        Order.Status.AWAITING_PAYMENT,
        Order.Status.CANCELLED,
        Order.Status.EXPIRED,
    },
    Order.Status.ACCEPTED: {
        Order.Status.AWAITING_PAYMENT,
        Order.Status.CANCELLED,
        Order.Status.EXPIRED,
    },
    Order.Status.AWAITING_PAYMENT: {
        Order.Status.PAID,
        Order.Status.CANCELLED,
        Order.Status.EXPIRED,
    },
    Order.Status.PAID: {
        Order.Status.READY_FOR_HANDOVER,
        Order.Status.CANCELLATION_REVIEW,
        Order.Status.DISPUTED,
        Order.Status.REFUND_PENDING,
    },
    Order.Status.READY_FOR_HANDOVER: {
        Order.Status.COMPLETED,
        Order.Status.CANCELLATION_REVIEW,
        Order.Status.DISPUTED,
        Order.Status.REFUND_PENDING,
    },
    Order.Status.COMPLETED: {
        Order.Status.DISPUTED,
        Order.Status.REFUND_PENDING,
    },
    Order.Status.CANCELLATION_REVIEW: {
        Order.Status.PAID,
        Order.Status.READY_FOR_HANDOVER,
        Order.Status.REFUND_PENDING,
    },
    Order.Status.DISPUTED: {
        Order.Status.COMPLETED,
        Order.Status.REFUND_PENDING,
        Order.Status.REFUNDED,
    },
    Order.Status.REFUND_PENDING: {
        Order.Status.REFUNDED,
        Order.Status.PAID,
        Order.Status.READY_FOR_HANDOVER,
        Order.Status.COMPLETED,
    },
    Order.Status.CANCELLED: set(),
    Order.Status.REFUNDED: set(),
    Order.Status.EXPIRED: set(),
}

TIMESTAMP_FIELDS = {
    Order.Status.PAID: "paid_at",
    Order.Status.READY_FOR_HANDOVER: "ready_for_handover_at",
    Order.Status.COMPLETED: "completed_at",
    Order.Status.CANCELLED: "cancelled_at",
    Order.Status.EXPIRED: "expired_at",
    Order.Status.REFUNDED: "refunded_at",
}


def transition_order(
    *,
    order: Order,
    to_status: str,
    actor=None,
    reason: str = "",
    metadata: dict | None = None,
    request=None,
) -> Order:
    """Apply one validated transition, emitting an immutable event and audit row."""

    if order.status == to_status:
        return order
    if to_status not in ALLOWED_TRANSITIONS.get(order.status, set()):
        raise InvalidStateTransition(
            f"Order cannot transition from {order.status} to {to_status}.",
            code="invalid_order_transition",
        )
    from_status = order.status
    order.status = to_status
    update_fields = ["status", "updated_at"]
    timestamp_field = TIMESTAMP_FIELDS.get(to_status)
    if timestamp_field:
        setattr(order, timestamp_field, timezone.now())
        update_fields.append(timestamp_field)
    order.save(update_fields=update_fields)
    OrderStatusEvent.objects.create(
        order=order,
        from_status=from_status,
        to_status=to_status,
        actor=actor if getattr(actor, "is_authenticated", False) else None,
        reason=reason[:500],
        metadata=metadata or {},
    )
    record_audit(
        actor=actor,
        action=f"order.{to_status.lower()}",
        entity=order,
        metadata={"from_status": from_status, "to_status": to_status, "reason": reason},
        request=request,
    )
    return order


def _seller_is_verified(seller) -> bool:
    profile = getattr(seller, "student_profile", None)
    return bool(profile and profile.verification_status == "VERIFIED")


def create_c2c_order(*, buyer, listing_id: int, request=None) -> Order:
    from apps.listings.models import Listing
    from apps.reservations.models import ListingReservation

    if not getattr(buyer, "is_verified_student", False):
        raise BusinessError("Only verified students can place orders.", code="student_not_verified")

    # Release a genuinely expired reservation first, with consistent lock order.
    expire_listing_reservation(listing_id)

    try:
        with transaction.atomic():
            listing = (
                Listing.objects.select_for_update()
                .select_related("book_edition__book", "seller__student_profile")
                .get(pk=listing_id)
            )
            if listing.seller_id == buyer.id:
                raise BusinessError("You cannot buy your own listing.", code="own_listing")
            if listing.status != Listing.Status.ACTIVE:
                raise ConflictError("This listing is not available for purchase.", code="listing_unavailable")
            if not listing.book_edition.is_active:
                raise ConflictError("This book edition is inactive.", code="edition_inactive")
            if not _seller_is_verified(listing.seller):
                raise BusinessError("Seller is not a verified student.", code="seller_not_verified")
            if ListingReservation.objects.filter(
                listing=listing, status=ListingReservation.Status.ACTIVE
            ).exists():
                raise ConflictError("This listing is currently reserved.", code="listing_reserved")

            now = timezone.now()
            hours = int(get_reservation_hours())
            reservation_expires_at = now + timedelta(hours=hours)
            price = int(listing.price_rial)
            shipping = 0
            order = Order.objects.create(
                buyer=buyer,
                seller=listing.seller,
                kind=Order.Kind.C2C,
                status=Order.Status.AWAITING_PAYMENT,
                listing=listing,
                item_price_rial=price,
                shipping_fee_rial=shipping,
                total_amount_rial=price + shipping,
                delivery_method=Order.DeliveryMethod.IN_PERSON,
                reserved_at=now,
                reservation_expires_at=reservation_expires_at,
            )
            OrderItem.objects.create(
                order=order,
                source_type=OrderItem.SourceType.C2C,
                listing=listing,
                title_snapshot=f"{listing.book_edition.book.title} — {listing.book_edition.book.author}"[:300],
                unit_price_rial=price,
                quantity=1,
            )
            rate_bps = get_commission_rate_bps()
            minimum = get_minimum_commission_rial()
            snapshot_commission(
                order=order,
                kind=CommissionSnapshot.Kind.C2C,
                base_rial=price,
                rate_bps=rate_bps,
                minimum_fee_rial=minimum,
            )
            ListingReservation.objects.create(
                listing=listing,
                order=order,
                buyer=buyer,
                status=ListingReservation.Status.ACTIVE,
                reserved_at=now,
                reservation_expires_at=reservation_expires_at,
            )
            listing.status = Listing.Status.RESERVED
            listing.save(update_fields=["status", "updated_at"])
            OrderStatusEvent.objects.create(
                order=order,
                from_status="",
                to_status=Order.Status.AWAITING_PAYMENT,
                actor=buyer,
                reason="C2C order created; listing reserved.",
            )
            record_audit(
                actor=buyer,
                action="order.created",
                entity=order,
                metadata={
                    "kind": order.kind,
                    "listing_id": listing.pk,
                    "item_price_rial": price,
                    "reservation_expires_at": reservation_expires_at.isoformat(),
                },
                request=request,
            )
            from apps.notifications.services import notify

            notify(
                buyer,
                type="ORDER",
                title="Order created and book reserved",
                body="Complete payment before the reservation expires.",
                metadata={"order_id": str(order.pk)},
            )
            notify(
                listing.seller,
                type="ORDER",
                title="Your listing is reserved",
                body="A buyer has reserved your book pending payment.",
                metadata={"order_id": str(order.pk)},
            )
        return order
    except IntegrityError as exc:
        raise ConflictError("The listing was reserved by another buyer.", code="listing_reserved") from exc


def create_supplied_order_from_offer(*, offer, buyer, request=None) -> Order:
    with transaction.atomic():
        now = timezone.now()
        if offer.expires_at <= now:
            raise ConflictError("This sourcing offer has expired.", code="offer_expired")
        if offer.status != "ACTIVE" or offer.quantity_available < 1:
            raise ConflictError("This sourcing offer is not available.", code="offer_not_active")
        price = int(offer.sale_price_rial)
        order = Order.objects.create(
            buyer=buyer,
            seller=None,
            kind=Order.Kind.SUPPLIED,
            status=Order.Status.AWAITING_PAYMENT,
            sourcing_offer=offer,
            item_price_rial=price,
            shipping_fee_rial=0,
            total_amount_rial=price,
            delivery_method=Order.DeliveryMethod.IN_PERSON,
            quote_expires_at=offer.expires_at,
        )
        OrderItem.objects.create(
            order=order,
            source_type=OrderItem.SourceType.SUPPLIED,
            sourcing_offer=offer,
            title_snapshot=offer.title_snapshot[:300],
            unit_price_rial=price,
            quantity=1,
        )
        snapshot_commission(
            order=order,
            kind=CommissionSnapshot.Kind.SUPPLIED,
            base_rial=price,
            rate_bps=0,
            minimum_fee_rial=None,
        )
        OrderStatusEvent.objects.create(
            order=order,
            from_status="",
            to_status=Order.Status.AWAITING_PAYMENT,
            actor=buyer,
            reason="SUPPLIED order created from accepted sourcing offer; commission zero.",
        )
        record_audit(
            actor=buyer,
            action="order.created",
            entity=order,
            metadata={
                "kind": order.kind,
                "offer_id": offer.pk,
                "item_price_rial": price,
                "quote_expires_at": offer.expires_at.isoformat(),
            },
            request=request,
        )
        from apps.notifications.services import notify

        notify(
            buyer,
            type="ORDER",
            title="CampusBook offer accepted",
            body="Complete payment before the quote expires.",
            metadata={"order_id": str(order.pk)},
        )
    return order


def mark_order_paid(*, order: Order, actor=None, request=None) -> bool:
    """Transition a locked order after a verified payment.

    Returns False for a late/orphan payment that must not revive the order.
    """

    from apps.listings.models import Listing
    from apps.reservations.models import ListingReservation
    from apps.sourcing.services import (
        deliverable_inventory_item_for_order,
        source_paid_supplied_order,
    )

    with transaction.atomic():
        order = (
            Order.objects.select_for_update(of=("self",))
            .select_related("listing", "sourcing_offer")
            .get(pk=order.pk)
        )
        if order.status in {
            Order.Status.PAID,
            Order.Status.READY_FOR_HANDOVER,
            Order.Status.COMPLETED,
            Order.Status.DISPUTED,
        }:
            return True
        if order.status != Order.Status.AWAITING_PAYMENT:
            return False

        now = timezone.now()
        if order.kind == Order.Kind.C2C:
            if not order.reservation_expires_at or order.reservation_expires_at <= now:
                return False
            reservation = (
                ListingReservation.objects.select_for_update()
                .filter(order=order, status=ListingReservation.Status.ACTIVE)
                .first()
            )
            if reservation is None or reservation.reservation_expires_at <= now:
                return False
            listing = Listing.objects.select_for_update().get(pk=order.listing_id)
            if listing.status not in {Listing.Status.RESERVED, Listing.Status.ACTIVE}:
                return False
        else:
            if order.quote_expires_at and order.quote_expires_at <= now:
                return False
            reservation = None
            listing = None

        transition_order(
            order=order,
            to_status=Order.Status.PAID,
            actor=actor,
            reason="Payment verified server-to-server.",
            request=request,
        )
        if order.kind == Order.Kind.C2C:
            transition_order(
                order=order,
                to_status=Order.Status.READY_FOR_HANDOVER,
                actor=actor,
                reason="In-person handover is ready.",
                request=request,
            )
            if listing is not None:
                listing.status = Listing.Status.SOLD
                listing.sold_at = now
                listing.save(update_fields=["status", "sold_at", "updated_at"])
                if reservation is not None:
                    reservation.status = ListingReservation.Status.CONSUMED
                    reservation.ended_at = now
                    reservation.save(update_fields=["status", "ended_at", "updated_at"])
        else:
            source_paid_supplied_order(order=order, actor=actor, request=request)
            # A SUPPLIED order is ready only when a physically received copy is
            # already allocated. An ORDERED supplier purchase is not inventory;
            # receipt will move the order from PAID to READY later.
            if (
                deliverable_inventory_item_for_order(order=order, for_update=True)
                is not None
            ):
                transition_order(
                    order=order,
                    to_status=Order.Status.READY_FOR_HANDOVER,
                    actor=actor,
                    reason="Physical copy secured for in-person handover.",
                    request=request,
                )
        from apps.notifications.services import notify

        ready_now = order.status == Order.Status.READY_FOR_HANDOVER
        notify(
            order.buyer,
            type="ORDER",
            title="Payment verified",
            body=(
                "Your order is ready for in-person handover."
                if ready_now
                else "Payment verified. CampusBook is securing your physical copy."
            ),
            metadata={"order_id": str(order.pk)},
        )
        if order.seller_id:
            notify(
                order.seller,
                type="ORDER",
                title="Book sold",
                body="The buyer payment was verified. Prepare for in-person handover.",
                metadata={"order_id": str(order.pk)},
            )
        return True


def cancel_unpaid_order(*, order: Order, actor, reason: str, request=None) -> Order:
    from apps.listings.models import Listing
    from apps.reservations.models import ListingReservation

    with transaction.atomic():
        order = Order.objects.select_for_update().select_related("listing").get(pk=order.pk)
        if order.status == Order.Status.CANCELLED:
            return order
        if order.status != Order.Status.AWAITING_PAYMENT:
            raise ConflictError(
                "Only unpaid orders can be cancelled immediately; paid orders need admin review.",
                code="cancellation_requires_review",
            )
        listing = (
            Listing.objects.select_for_update().get(pk=order.listing_id) if order.listing_id else None
        )
        reservation = (
            ListingReservation.objects.select_for_update().filter(order=order).first()
            if order.listing_id
            else None
        )
        order.payments.filter(
            status__in={"INITIATED", "INITIATION_UNKNOWN", "PENDING"}
        ).update(
            status="CANCELLED", failure_reason="Order cancelled before payment."
        )
        transition_order(
            order=order,
            to_status=Order.Status.CANCELLED,
            actor=actor,
            reason=reason[:500],
            request=request,
        )
        if reservation and reservation.status == ListingReservation.Status.ACTIVE:
            reservation.status = ListingReservation.Status.CANCELLED
            reservation.ended_at = timezone.now()
            reservation.save(update_fields=["status", "ended_at", "updated_at"])
        if listing and listing.status == Listing.Status.RESERVED:
            listing.status = Listing.Status.ACTIVE
            listing.save(update_fields=["status", "updated_at"])
        if order.kind == Order.Kind.SUPPLIED:
            from apps.sourcing.services import release_inventory_for_order

            release_inventory_for_order(
                order=order,
                actor=actor,
                reason="Order cancelled before payment.",
                request=request,
            )
        from apps.notifications.services import notify

        notify(
            order.buyer,
            type="ORDER",
            title="Order cancelled",
            body=reason,
            metadata={"order_id": str(order.pk)},
        )
    return order


def create_cancellation_request(*, order: Order, actor, reason: str, request=None):
    with transaction.atomic():
        order = Order.objects.select_for_update().get(pk=order.pk)
        if actor.id not in {order.buyer_id, order.seller_id} and not actor.is_staff:
            raise BusinessError("You are not a party to this order.", code="not_order_party")
        if order.status == Order.Status.AWAITING_PAYMENT:
            cancelled = cancel_unpaid_order(order=order, actor=actor, reason=reason, request=request)
            return cancelled, None
        if order.status == Order.Status.CANCELLATION_REVIEW:
            existing = order.cancellation_requests.filter(
                status=CancellationRequest.Status.PENDING
            ).first()
            if existing:
                return order, existing
        if order.status not in {Order.Status.PAID, Order.Status.READY_FOR_HANDOVER}:
            if order.status == Order.Status.COMPLETED:
                raise BusinessError(
                    "Completed orders cannot be cancelled. Use the dispute process for exceptional cases.",
                    code="completed_order_requires_dispute",
                )
            raise ConflictError("Cancellation is not available in this order state.", code="invalid_order_state")
        cancellation = CancellationRequest.objects.create(
            order=order,
            requested_by=actor,
            reason=reason,
            previous_order_status=order.status,
        )
        transition_order(
            order=order,
            to_status=Order.Status.CANCELLATION_REVIEW,
            actor=actor,
            reason="Cancellation requested; admin review required after payment.",
            request=request,
        )
        from apps.notifications.services import notify_admins

        notify_admins(
            type="ORDER",
            title="Cancellation review required",
            body=f"Order {order.pk} has a paid cancellation request.",
            metadata={"order_id": str(order.pk), "cancellation_request_id": cancellation.pk},
        )
    return order, cancellation


def decide_cancellation_request(
    *, cancellation: CancellationRequest, admin, approve: bool, note: str, request=None
):
    from apps.refunds.services import admin_full_refund

    if not approve and not (note or "").strip():
        raise BusinessError("A rejection reason is required.", code="decision_reason_required")
    with transaction.atomic():
        cancellation = (
            CancellationRequest.objects.select_for_update()
            .select_related("order")
            .get(pk=cancellation.pk)
        )
        if cancellation.status != CancellationRequest.Status.PENDING:
            raise ConflictError("This cancellation request is already reviewed.", code="already_reviewed")
        order = Order.objects.select_for_update().get(pk=cancellation.order_id)
        if order.status != Order.Status.CANCELLATION_REVIEW:
            raise ConflictError("Order is not awaiting cancellation review.", code="invalid_order_state")
        cancellation.decided_by = admin
        cancellation.decided_at = timezone.now()
        cancellation.decision_reason = note
        if approve:
            cancellation.status = CancellationRequest.Status.APPROVED
            cancellation.save()
            transition_order(
                order=order,
                to_status=Order.Status.REFUND_PENDING,
                actor=admin,
                reason=f"Cancellation approved: {note}",
                request=request,
            )
            if order.kind == Order.Kind.SUPPLIED:
                from apps.sourcing.services import release_inventory_for_order

                release_inventory_for_order(
                    order=order,
                    actor=admin,
                    reason=f"Cancellation approved: {note}",
                    request=request,
                )
            admin_full_refund(
                order=order,
                admin=admin,
                reason=f"Cancellation approved: {note}",
                request=request,
            )
        else:
            cancellation.status = CancellationRequest.Status.REJECTED
            cancellation.save()
            transition_order(
                order=order,
                to_status=cancellation.previous_order_status,
                actor=admin,
                reason=f"Cancellation rejected: {note}",
                request=request,
            )
            # A receipt may have arrived while the cancellation was under
            # review. If the rejection restores PAID and the physical copy is
            # now deliverable, finish the readiness transition that receipt
            # could not perform during CANCELLATION_REVIEW.
            if (
                order.kind == Order.Kind.SUPPLIED
                and order.status == Order.Status.PAID
            ):
                from apps.sourcing.services import deliverable_inventory_item_for_order

                if (
                    deliverable_inventory_item_for_order(order=order, for_update=True)
                    is not None
                ):
                    transition_order(
                        order=order,
                        to_status=Order.Status.READY_FOR_HANDOVER,
                        actor=admin,
                        reason="Cancellation rejected and physical copy is ready.",
                        request=request,
                    )
        record_audit(
            actor=admin,
            action="cancellation_request.approved" if approve else "cancellation_request.rejected",
            entity=cancellation,
            metadata={"order_id": str(order.pk), "note": note},
            request=request,
        )
    return cancellation


def expire_supplied_quote_orders(*, now=None, limit: int = 500) -> int:
    """Expire unpaid SUPPLIED orders whose sourcing quote has lapsed.

    A late successful payment cannot revive the order; the payment service
    records it as LATE_SUCCESS and alerts administrators.
    """

    now = now or timezone.now()
    ids = list(
        Order.objects.filter(
            kind=Order.Kind.SUPPLIED,
            status=Order.Status.AWAITING_PAYMENT,
            quote_expires_at__lte=now,
        )
        .order_by("quote_expires_at")
        .values_list("pk", flat=True)[:limit]
    )
    expired = 0
    for order_id in ids:
        with transaction.atomic():
            order = Order.objects.select_for_update().select_related("buyer").get(pk=order_id)
            if order.status != Order.Status.AWAITING_PAYMENT:
                continue
            if not order.quote_expires_at or order.quote_expires_at > now:
                continue
            if order.payments.filter(status__in={"VERIFIED", "PARTIALLY_REFUNDED", "REFUNDED"}).exists():
                continue
            order.payments.filter(
                status__in={"INITIATED", "INITIATION_UNKNOWN", "PENDING"}
            ).update(
                status="CANCELLED", failure_reason="Sourcing quote expired before payment."
            )
            transition_order(
                order=order,
                to_status=Order.Status.EXPIRED,
                actor=None,
                reason="Sourcing quote expired before verified payment.",
            )
            from apps.sourcing.services import release_inventory_for_order

            release_inventory_for_order(
                order=order,
                reason="Sourcing quote expired before payment.",
            )
            from apps.notifications.services import notify

            notify(
                order.buyer,
                type="ORDER",
                title="Sourcing quote expired",
                body="The quote expired before a verified payment. The order was not revived.",
                metadata={"order_id": str(order.pk)},
            )
            expired += 1
    return expired


def expire_overdue_orders(*, now=None) -> int:
    """Expire overdue reservations and expired SUPPLIED quotes."""

    from apps.reservations.services import expire_due_reservations

    return expire_due_reservations(now=now) + expire_supplied_quote_orders(now=now)
