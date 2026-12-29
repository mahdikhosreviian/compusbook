"""API surface: authentication, permissions, pagination, schema and settings."""

from __future__ import annotations

import uuid

import pytest
from django.utils import timezone

from apps.accounts.models import OTPCode, StudentProfile
from apps.catalog.models import Book, BookEdition, Category
from apps.listings.models import Listing
from common.pagination import StandardPagination

pytestmark = pytest.mark.django_db


def test_health_endpoint_is_public(api_client):
    response = api_client.get("/api/v1/health/")
    assert response.status_code == 200
    assert response.json() == {"status": "ok", "database": "ok"}


def test_openapi_schema_is_generated(api_client):
    response = api_client.get("/api/schema/", HTTP_ACCEPT="application/json")
    assert response.status_code == 200
    schema = response.json()
    assert schema["openapi"].startswith("3.")
    assert "/api/v1/orders/" in schema["paths"]
    assert "/api/v1/auth/token/" in schema["paths"]
    assert "/api/v1/admin/analytics/" in schema["paths"]


def test_swagger_docs_page_loads(api_client):
    response = api_client.get("/api/docs/")
    assert response.status_code == 200


def test_orders_require_authentication(api_client):
    response = api_client.get("/api/v1/orders/")
    assert response.status_code == 401
    assert "error" in response.json()


def test_seller_payouts_require_authentication(api_client):
    response = api_client.get("/api/v1/seller/payouts/")
    assert response.status_code == 401


def test_public_catalog_hides_inactive_records(api_client, book_edition):
    hidden_category = Category.objects.create(
        name="Hidden category", slug="hidden-category", is_active=False
    )
    hidden_book = Book.objects.create(
        title="Hidden book",
        author="Hidden author",
        category=hidden_category,
        is_active=False,
    )
    hidden_edition = BookEdition.objects.create(
        book=hidden_book, publisher="Hidden Press", is_active=False
    )

    category_ids = {row["id"] for row in api_client.get("/api/v1/categories/").json()["results"]}
    book_ids = {row["id"] for row in api_client.get("/api/v1/books/").json()["results"]}
    edition_ids = {
        row["id"] for row in api_client.get("/api/v1/book-editions/").json()["results"]
    }
    assert hidden_category.id not in category_ids
    assert hidden_book.id not in book_ids
    assert hidden_edition.id not in edition_ids
    assert api_client.get(f"/api/v1/book-editions/{hidden_edition.id}/").status_code == 404


def test_public_listing_list_is_allowed(api_client, seller, book_edition):
    Listing.objects.create(
        seller=seller,
        book_edition=book_edition,
        condition=Listing.Condition.GOOD,
        price_rial=500_000,
        status=Listing.Status.ACTIVE,
        published_at=timezone.now(),
    )
    response = api_client.get("/api/v1/listings/")
    assert response.status_code == 200
    assert response.json()["count"] == 1


def test_listing_pagination_metadata_and_page_size(api_client, seller, book_edition):
    Listing.objects.bulk_create(
        [
            Listing(
                seller=seller,
                book_edition=book_edition,
                condition=Listing.Condition.GOOD,
                price_rial=100_000 + index,
                status=Listing.Status.ACTIVE,
                published_at=timezone.now(),
            )
            for index in range(25)
        ]
    )
    first = api_client.get("/api/v1/listings/", {"page_size": 10})
    assert first.status_code == 200
    payload = first.json()
    assert payload["count"] == 25
    assert len(payload["results"]) == 10
    assert payload["next"] is not None
    assert payload["previous"] is None

    last = api_client.get("/api/v1/listings/", {"page_size": 10, "page": 3})
    assert len(last.json()["results"]) == 5

    capped = api_client.get("/api/v1/listings/", {"page_size": 1000})
    assert len(capped.json()["results"]) == 25
    assert StandardPagination.max_page_size == 100


def test_generic_404_uses_error_envelope(api_client, student):
    api_client.force_authenticate(user=student)
    response = api_client.get(f"/api/v1/orders/{uuid.uuid4()}/")
    assert response.status_code == 404
    assert "error" in response.json()


def test_non_admin_cannot_read_admin_settings(api_client, student):
    api_client.force_authenticate(user=student)
    response = api_client.get("/api/v1/admin/settings/")
    assert response.status_code == 403


def test_admin_can_read_settings(admin_client):
    response = admin_client.get("/api/v1/admin/settings/")
    assert response.status_code == 200
    settings_payload = response.json()["settings"]
    keys = {item["key"] for item in settings_payload}
    assert {"C2C_COMMISSION_RATE_BPS", "BOOK_RESERVATION_HOURS"} <= keys


def test_commission_rate_is_fixed_at_500_bps(admin_client):
    response = admin_client.patch(
        "/api/v1/admin/settings/C2C_COMMISSION_RATE_BPS/",
        {"value": 600},
        format="json",
    )
    assert response.status_code == 400
    assert response.json()["error"]["code"] == "commission_rate_fixed"

    accepted = admin_client.patch(
        "/api/v1/admin/settings/C2C_COMMISSION_RATE_BPS/",
        {"value": 500},
        format="json",
    )
    assert accepted.status_code == 200


def test_minimum_commission_cannot_be_invented(admin_client):
    response = admin_client.patch(
        "/api/v1/admin/settings/C2C_MINIMUM_COMMISSION_RIAL/",
        {"value": 5000},
        format="json",
    )
    assert response.status_code == 400
    assert response.json()["error"]["code"] == "minimum_commission_not_decided"


def test_registration_api_creates_unverified_user(api_client, university):
    response = api_client.post(
        "/api/v1/auth/register/",
        {
            "phone": "09125550101",
            "password": "StrongPass!2345",
            "password_confirm": "StrongPass!2345",
            "full_name": "New Api Student",
            "university": university.pk,
            "student_number": "API-001",
        },
        format="json",
    )
    assert response.status_code == 201
    payload = response.json()
    assert payload["user"]["phone"] == "09125550101"
    assert payload["user"]["is_phone_verified"] is False
    profile = StudentProfile.objects.get(user__phone="09125550101")
    assert profile.verification_status == StudentProfile.VerificationStatus.UNVERIFIED


def test_duplicate_registration_is_conflict(api_client, university):
    payload = {
        "phone": "09125550102",
        "password": "StrongPass!2345",
        "password_confirm": "StrongPass!2345",
        "full_name": "Duplicate Student",
        "university": university.pk,
    }
    assert api_client.post("/api/v1/auth/register/", payload, format="json").status_code == 201
    response = api_client.post("/api/v1/auth/register/", payload, format="json")
    assert response.status_code == 409
    assert response.json()["error"]["code"] == "phone_exists"


def test_registration_rejects_password_mismatch(api_client):
    response = api_client.post(
        "/api/v1/auth/register/",
        {
            "phone": "09125550103",
            "password": "StrongPass!2345",
            "password_confirm": "DifferentPass!2345",
            "full_name": "Mismatch Student",
        },
        format="json",
    )
    assert response.status_code == 400
    assert response.json()["error"]["code"] == "invalid"


def test_otp_api_flow_returns_jwt(api_client, student):
    request_response = api_client.post(
        "/api/v1/auth/request-otp/",
        {"phone": student.phone, "purpose": OTPCode.Purpose.LOGIN},
        format="json",
    )
    assert request_response.status_code == 200
    code = request_response.json()["debug_code"]
    assert code.isdigit() and len(code) == 6

    verify_response = api_client.post(
        "/api/v1/auth/verify-otp/",
        {"phone": student.phone, "code": code, "purpose": OTPCode.Purpose.LOGIN},
        format="json",
    )
    assert verify_response.status_code == 200
    payload = verify_response.json()
    assert payload["access"] and payload["refresh"]
    assert payload["user"]["id"] == student.pk


def test_otp_api_wrong_code_is_rejected(api_client, student):
    api_client.post(
        "/api/v1/auth/request-otp/",
        {"phone": student.phone, "purpose": OTPCode.Purpose.LOGIN},
        format="json",
    )
    response = api_client.post(
        "/api/v1/auth/verify-otp/",
        {"phone": student.phone, "code": "000000", "purpose": OTPCode.Purpose.LOGIN},
        format="json",
    )
    assert response.status_code == 400
    assert response.json()["error"]["code"] == "otp_invalid"


def test_jwt_token_obtain_with_phone_and_password(api_client, student):
    response = api_client.post(
        "/api/v1/auth/token/",
        {"phone": student.phone, "password": "StrongPass!2345"},
        format="json",
    )
    assert response.status_code == 200
    assert response.json()["access"]


def test_jwt_token_rejects_wrong_password(api_client, student):
    response = api_client.post(
        "/api/v1/auth/token/",
        {"phone": student.phone, "password": "WrongPassword!1"},
        format="json",
    )
    assert response.status_code == 401


def test_jwt_token_rejects_unverified_phone(api_client, make_user):
    user = make_user(full_name="Unverified Login")
    type(user).objects.filter(pk=user.pk).update(is_phone_verified=False)
    response = api_client.post(
        "/api/v1/auth/token/",
        {"phone": user.phone, "password": "StrongPass!2345"},
        format="json",
    )
    assert response.status_code == 401
    assert "not verified" in response.json()["error"]["message"].lower()
