"""Listings, C2C orders and reservation lifecycle tests."""

from __future__ import annotations

from datetime import timedelta
from io import BytesIO

import pytest
from django.core.files.uploadedfile import SimpleUploadedFile
from django.utils import timezone
from PIL import Image
from rest_framework.exceptions import PermissionDenied

from apps.commissions.models import CommissionSnapshot
from apps.listings.models import Listing
from apps.listings.serializers import ListingImageUploadSerializer
from apps.listings.services import (
    create_listing,
    mark_unavailable,
    publish_listing,
    update_listing,
)
from apps.orders.models import Order
from apps.orders.services import (
    cancel_unpaid_order,
    create_c2c_order,
    mark_order_paid,
)
from apps.payments.models import Payment
from apps.reservations.models import ListingReservation
from apps.reservations.services import (
    expire_due_reservations,
    expire_listing_reservation,
)
from common.exceptions import BusinessError, ConflictError

pytestmark = pytest.mark.django_db


def test_create_listing_requires_verified_student(make_user, book_edition):
    unverified = make_user(verified=False)
    with pytest.raises(PermissionDenied):
        create_listing(
            seller=unverified,
            book_edition=book_edition,
            condition=Listing.Condition.GOOD,
            price_rial=100_000,
        )


def test_publish_listing_owner_only(seller, other_student, book_edition):
    listing = create_listing(
        seller=seller,
        book_edition=book_edition,
        condition=Listing.Condition.GOOD,
        price_rial=100_000,
    )
    assert listing.status == Listing.Status.DRAFT
    with pytest.raises(PermissionDenied):
        publish_listing(listing=listing, actor=other_student)
    listing = publish_listing(listing=listing, actor=seller)
    assert listing.status == Listing.Status.ACTIVE
    assert listing.published_at is not None


def test_reserved_listing_cannot_be_edited(seller, book_edition, c2c_order):
    listing = Listing.objects.get(pk=c2c_order.listing_id)
    assert listing.status == Listing.Status.RESERVED
    with pytest.raises(ConflictError):
        update_listing(listing=listing, actor=seller, price_rial=200_000)


def test_mark_unavailable_only_from_active(seller, book_edition):
    listing = create_listing(
        seller=seller,
        book_edition=book_edition,
        condition=Listing.Condition.GOOD,
        price_rial=100_000,
    )
    with pytest.raises(ConflictError):
        mark_unavailable(listing=listing, actor=seller)
    publish_listing(listing=listing, actor=seller)
    listing = mark_unavailable(listing=listing, actor=seller)
    assert listing.status == Listing.Status.UNAVAILABLE


def test_c2c_order_snapshots_5_percent_commission_and_24h_reservation(c2c_order):
    assert c2c_order.status == Order.Status.AWAITING_PAYMENT
    assert c2c_order.total_amount_rial == 1_000_000
    assert c2c_order.shipping_fee_rial == 0

    commission = c2c_order.commission
    assert commission.kind == CommissionSnapshot.Kind.C2C
    assert commission.base_rial == 1_000_000
    assert commission.rate_bps == 500
    assert commission.amount_rial == 50_000
    assert commission.minimum_fee_rial is None

    reservation = c2c_order.listing_reservation
    delta = reservation.reservation_expires_at - reservation.reserved_at
    assert timedelta(hours=24) == delta
    assert reservation.status == ListingReservation.Status.ACTIVE
    assert c2c_order.listing.status == Listing.Status.RESERVED
    assert c2c_order.item.unit_price_rial == 1_000_000


def test_commission_is_floor_integer_for_odd_amounts(student, seller, book_edition):
    listing = Listing.objects.create(
        seller=seller,
        book_edition=book_edition,
        condition=Listing.Condition.GOOD,
        price_rial=333_333,
        status=Listing.Status.ACTIVE,
        published_at=timezone.now(),
    )
    order = create_c2c_order(buyer=student, listing_id=listing.pk)
    # 333_333 * 5% = 16_666.65 -> floor to 16_666 rial, never a float.
    assert order.commission.amount_rial == 16_666


def test_buyer_cannot_buy_own_listing(seller, book_edition):
    listing = Listing.objects.create(
        seller=seller,
        book_edition=book_edition,
        condition=Listing.Condition.GOOD,
        price_rial=1_000,
        status=Listing.Status.ACTIVE,
        published_at=timezone.now(),
    )
    with pytest.raises(BusinessError):
        create_c2c_order(buyer=seller, listing_id=listing.pk)


def test_second_buyer_is_blocked_while_reserved(c2c_order, other_student):
    with pytest.raises(ConflictError):
        create_c2c_order(buyer=other_student, listing_id=c2c_order.listing_id)


def test_unverified_buyer_cannot_order(make_user, listing):
    unverified = make_user(verified=False)
    with pytest.raises(BusinessError):
        create_c2c_order(buyer=unverified, listing_id=listing.pk)


def test_cancel_unpaid_order_releases_listing(c2c_order, student, seller):
    listing_id = c2c_order.listing_id
    cancelled = cancel_unpaid_order(
        order=c2c_order, actor=student, reason="Changed my mind."
    )
    assert cancelled.status == Order.Status.CANCELLED
    listing = Listing.objects.get(pk=listing_id)
    assert listing.status == Listing.Status.ACTIVE
    reservation = ListingReservation.objects.get(order=c2c_order)
    assert reservation.status == ListingReservation.Status.CANCELLED


def test_expiry_job_releases_listing_and_expires_order(c2c_order, student):
    past = timezone.now() - timedelta(minutes=1)
    Order.objects.filter(pk=c2c_order.pk).update(reservation_expires_at=past)
    ListingReservation.objects.filter(order=c2c_order).update(
        reserved_at=past - timedelta(hours=24), reservation_expires_at=past
    )
    expired_count = expire_due_reservations()
    assert expired_count == 1
    c2c_order.refresh_from_db()
    listing = Listing.objects.get(pk=c2c_order.listing_id)
    reservation = ListingReservation.objects.get(order=c2c_order)
    assert c2c_order.status == Order.Status.EXPIRED
    assert c2c_order.expired_at is not None
    assert listing.status == Listing.Status.ACTIVE
    assert reservation.status == ListingReservation.Status.EXPIRED
    assert c2c_order.status_events.filter(to_status=Order.Status.EXPIRED).exists()


def test_expired_order_cannot_be_paid_or_revived(c2c_order):
    past = timezone.now() - timedelta(minutes=1)
    Order.objects.filter(pk=c2c_order.pk).update(reservation_expires_at=past)
    ListingReservation.objects.filter(order=c2c_order).update(
        reserved_at=past - timedelta(hours=24), reservation_expires_at=past
    )
    expire_listing_reservation(c2c_order.listing_id)
    c2c_order.refresh_from_db()
    assert c2c_order.status == Order.Status.EXPIRED
    assert mark_order_paid(order=c2c_order) is False
    c2c_order.refresh_from_db()
    assert c2c_order.status == Order.Status.EXPIRED


def test_expiry_job_never_releases_a_verified_payment(c2c_order, student):
    """Invariant test: even in an inconsistent state, paid money wins."""

    payment = Payment.objects.create(
        order=c2c_order,
        provider="sandbox",
        provider_reference="sbx_paid_guard",
        provider_transaction_id="sbxtxn_paid_guard",
        amount_rial=c2c_order.total_amount_rial,
        currency="IRR",
        status=Payment.Status.VERIFIED,
        idempotency_key="paid-guard-key",
        initiated_by=student,
        verified_at=timezone.now(),
    )
    past = timezone.now() - timedelta(minutes=1)
    Order.objects.filter(pk=c2c_order.pk).update(reservation_expires_at=past)
    ListingReservation.objects.filter(order=c2c_order).update(
        reserved_at=past - timedelta(hours=24), reservation_expires_at=past
    )
    released = expire_listing_reservation(c2c_order.listing_id)
    assert released is False
    c2c_order.refresh_from_db()
    payment.refresh_from_db()
    assert c2c_order.status == Order.Status.AWAITING_PAYMENT
    assert ListingReservation.objects.get(order=c2c_order).status == (
        ListingReservation.Status.ACTIVE
    )
    assert payment.status == Payment.Status.VERIFIED


def test_order_list_only_shows_participant_orders(
    api_client, student, other_student, make_user, listing, c2c_order
):
    from apps.listings.models import Listing as ListingModel

    other_seller = make_user(full_name="Other Seller")
    other_listing = ListingModel.objects.create(
        seller=other_seller,
        book_edition=listing.book_edition,
        condition=Listing.Condition.GOOD,
        price_rial=700_000,
        status=Listing.Status.ACTIVE,
        published_at=timezone.now(),
    )
    create_c2c_order(buyer=other_student, listing_id=other_listing.pk)

    api_client.force_authenticate(user=student)
    response = api_client.get("/api/v1/orders/")
    assert response.status_code == 200
    payload = response.json()
    ids = {row["id"] for row in payload["results"]}
    assert str(c2c_order.pk) in ids
    assert len(ids) == 1


def test_order_api_create_rejects_self_purchase(api_client, seller, listing):
    api_client.force_authenticate(user=seller)
    response = api_client.post(
        "/api/v1/orders/", {"listing": listing.pk}, format="json"
    )
    assert response.status_code == 400


def test_order_contact_phones_stay_private_until_payment(
    api_client, student, c2c_order
):
    api_client.force_authenticate(user=student)
    response = api_client.get(f"/api/v1/orders/{c2c_order.pk}/")
    assert response.status_code == 200
    payload = response.json()
    assert payload["buyer_phone"] is None
    assert payload["seller_phone"] is None


def test_paid_order_shares_handover_phones_with_both_parties(
    api_client, student, seller, paid_c2c_order
):
    api_client.force_authenticate(user=student)
    buyer_view = api_client.get(f"/api/v1/orders/{paid_c2c_order.pk}/")
    assert buyer_view.status_code == 200
    buyer_payload = buyer_view.json()
    assert buyer_payload["buyer_phone"] == student.phone
    assert buyer_payload["seller_phone"] == seller.phone

    api_client.force_authenticate(user=seller)
    seller_view = api_client.get(f"/api/v1/orders/{paid_c2c_order.pk}/")
    assert seller_view.status_code == 200
    seller_payload = seller_view.json()
    assert seller_payload["buyer_phone"] == student.phone
    assert seller_payload["seller_phone"] == seller.phone


def test_unrelated_user_cannot_read_paid_order_contact_details(
    api_client, other_student, paid_c2c_order
):
    api_client.force_authenticate(user=other_student)
    response = api_client.get(f"/api/v1/orders/{paid_c2c_order.pk}/")
    assert response.status_code == 404


def _image_upload(format: str, size: tuple[int, int] = (120, 120), name: str = "payload.txt"):
    buffer = BytesIO()
    Image.new("RGB", size, (30, 90, 140)).save(buffer, format=format)
    content_type = {"JPEG": "image/jpeg", "PNG": "image/png"}[format]
    return SimpleUploadedFile(name, buffer.getvalue(), content_type=content_type)


def test_listing_image_upload_canonicalizes_extension_from_binary():
    serializer = ListingImageUploadSerializer(
        data={"image": _image_upload("JPEG", name="misleading.bmp"), "is_primary": True}
    )
    assert serializer.is_valid(), serializer.errors
    assert serializer.validated_data["image"].name.endswith(".jpg")


def test_listing_image_upload_rejects_fake_and_tiny_images():
    fake = SimpleUploadedFile(
        "fake.jpg", b"<html>not an image</html>", content_type="image/jpeg"
    )
    serializer = ListingImageUploadSerializer(data={"image": fake})
    assert not serializer.is_valid()
    assert "image" in serializer.errors

    tiny = _image_upload("PNG", size=(40, 40), name="tiny.png")
    serializer = ListingImageUploadSerializer(data={"image": tiny})
    assert not serializer.is_valid()
    assert "image" in serializer.errors


def test_listings_for_inactive_edition_are_hidden_publicly(api_client, listing):
    listing.book_edition.is_active = False
    listing.book_edition.save(update_fields=["is_active"])
    response = api_client.get("/api/v1/listings/")
    assert response.status_code == 200
    assert response.json()["count"] == 0
    assert api_client.get(f"/api/v1/listings/{listing.pk}/").status_code == 404
