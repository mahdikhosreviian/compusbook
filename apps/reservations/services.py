"""Reservation expiry and release invariants.

A successful/verified payment must never be released by the expiry job. The job
checks payment state under lock before releasing; network/UI silence is not a
substitute for this check.
"""

from __future__ import annotations

from datetime import timedelta

from django.db import transaction
from django.utils import timezone

from apps.audit.services import record_audit

from .models import ListingReservation

PAID_PAYMENT_STATUSES = {"VERIFIED", "PARTIALLY_REFUNDED", "REFUNDED", "LATE_SUCCESS"}


def _expire_locked(*, order, listing, reservation, now) -> bool:
    """Expire a reservation while caller holds order -> listing -> reservation locks."""

    from apps.notifications.services import notify
    from apps.orders.models import Order, OrderStatusEvent

    if reservation.status != ListingReservation.Status.ACTIVE:
        return False
    if reservation.reservation_expires_at > now:
        return False
    if order.payments.filter(status__in=PAID_PAYMENT_STATUSES).exists():
        return False

    reservation.status = ListingReservation.Status.EXPIRED
    reservation.ended_at = now
    reservation.save(update_fields=["status", "ended_at", "updated_at"])
    if listing.status == "RESERVED":
        listing.status = "ACTIVE"
        listing.save(update_fields=["status", "updated_at"])
    if order.status == Order.Status.AWAITING_PAYMENT:
        previous = order.status
        order.status = Order.Status.EXPIRED
        order.expired_at = now
        order.save(update_fields=["status", "expired_at", "updated_at"])
        OrderStatusEvent.objects.create(
            order=order,
            from_status=previous,
            to_status=order.status,
            actor=None,
            reason="Reservation expired before verified payment.",
        )
        notify(
            order.buyer,
            type="ORDER",
            title="Reservation expired",
            body="The 24-hour reservation expired before a verified payment.",
            metadata={"order_id": str(order.pk)},
        )
    record_audit(
        actor=None,
        action="reservation.expired",
        entity=reservation,
        metadata={"order_id": str(order.pk)},
    )
    return True


def expire_reservation(reservation_id, *, now=None) -> bool:
    from apps.listings.models import Listing
    from apps.orders.models import Order

    now = now or timezone.now()
    with transaction.atomic():
        snapshot = (
            ListingReservation.objects.select_related("order", "listing")
            .filter(pk=reservation_id)
            .first()
        )
        if snapshot is None:
            return False
        order = Order.objects.select_for_update().get(pk=snapshot.order_id)
        listing = Listing.objects.select_for_update().get(pk=snapshot.listing_id)
        reservation = ListingReservation.objects.select_for_update().get(pk=reservation_id)
        return _expire_locked(order=order, listing=listing, reservation=reservation, now=now)


def expire_listing_reservation(listing_id, *, now=None) -> bool:
    """Expire the active reservation on one listing, respecting lock ordering."""

    now = now or timezone.now()
    active_id = (
        ListingReservation.objects.filter(
            listing_id=listing_id,
            status=ListingReservation.Status.ACTIVE,
            reservation_expires_at__lte=now,
        )
        .values_list("pk", flat=True)
        .first()
    )
    if active_id is None:
        return False
    return expire_reservation(active_id, now=now)


def expire_due_reservations(*, now=None, limit: int = 500) -> int:
    from apps.listings.models import Listing
    from apps.orders.models import Order

    now = now or timezone.now()
    ids = list(
        ListingReservation.objects.filter(
            status=ListingReservation.Status.ACTIVE, reservation_expires_at__lte=now
        )
        .order_by("reservation_expires_at")
        .values_list("pk", flat=True)[:limit]
    )
    expired = 0
    for reservation_id in ids:
        try:
            with transaction.atomic():
                snapshot = (
                    ListingReservation.objects.filter(pk=reservation_id)
                    .only("order_id", "listing_id")
                    .first()
                )
                if snapshot is None:
                    continue
                order = Order.objects.select_for_update().get(pk=snapshot.order_id)
                listing = Listing.objects.select_for_update().get(pk=snapshot.listing_id)
                reservation = ListingReservation.objects.select_for_update().get(pk=reservation_id)
                if _expire_locked(order=order, listing=listing, reservation=reservation, now=now):
                    expired += 1
        except Exception:
            # One corrupt reservation must not block expiry of the rest. The
            # exception is still surfaced to logs by Django's request/job logger.
            raise
    return expired


def reservation_status_for_listing(listing_id, *, now=None) -> dict:
    now = now or timezone.now()
    reservation = (
        ListingReservation.objects.filter(
            listing_id=listing_id, status=ListingReservation.Status.ACTIVE
        )
        .only("reservation_expires_at")
        .first()
    )
    if reservation is None:
        return {"is_reserved": False, "reservation_expires_at": None}
    return {
        "is_reserved": True,
        "reservation_expires_at": reservation.reservation_expires_at,
        "is_expired": reservation.reservation_expires_at <= now,
    }


def default_reservation_expiry(*, now=None):
    from apps.administration.services import get_setting

    now = now or timezone.now()
    hours = int(get_setting("BOOK_RESERVATION_HOURS", default=24))
    return now + timedelta(hours=hours)
