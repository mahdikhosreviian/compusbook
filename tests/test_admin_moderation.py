"""Admin moderation APIs: users, listings and listing reports."""

from __future__ import annotations

import pytest
from rest_framework.test import APIClient
from rest_framework_simplejwt.tokens import RefreshToken

from apps.accounts.models import User
from apps.listings.models import Listing, ListingReport
from apps.listings.services import report_listing

pytestmark = pytest.mark.django_db


def test_non_admin_cannot_access_moderation_endpoints(api_client, student, listing):
    api_client.force_authenticate(user=student)
    assert api_client.get("/api/v1/admin/users/").status_code == 403
    assert api_client.get("/api/v1/admin/listings/").status_code == 403
    assert api_client.get("/api/v1/admin/listing-reports/").status_code == 403
    assert (
        api_client.post(
            f"/api/v1/admin/listings/{listing.pk}/moderate/",
            {"action": "REMOVE", "note": "test"},
            format="json",
        ).status_code
        == 403
    )


def test_admin_user_list_exposes_status_and_counts(admin_client, student, listing):
    response = admin_client.get("/api/v1/admin/users/", {"search": student.phone})
    assert response.status_code == 200
    payload = response.json()
    assert payload["count"] >= 1
    row = next(item for item in payload["results"] if item["id"] == student.id)
    assert row["is_active"] is True
    assert row["profile_status"] == "VERIFIED"
    assert row["listings_count"] == 0


def test_suspend_revokes_access_and_refresh_tokens(
    admin_client, api_client, student, admin_user
):
    refresh = RefreshToken.for_user(student)
    access = str(refresh.access_token)
    api_client.credentials(HTTP_AUTHORIZATION=f"Bearer {access}")
    assert api_client.get("/api/v1/users/me/").status_code == 200

    response = admin_client.post(
        f"/api/v1/admin/users/{student.pk}/status/",
        {"action": "SUSPEND", "reason": "Repeated policy violations."},
        format="json",
    )
    assert response.status_code == 200
    assert response.json()["is_active"] is False
    student.refresh_from_db()
    assert student.is_active is False

    assert api_client.get("/api/v1/users/me/").status_code == 401

    refresh_client = APIClient()
    refreshed = refresh_client.post(
        "/api/v1/auth/token/refresh/", {"refresh": str(refresh)}, format="json"
    )
    assert refreshed.status_code == 401

    login = refresh_client.post(
        "/api/v1/auth/token/",
        {"phone": student.phone, "password": "StrongPass!2345"},
        format="json",
    )
    assert login.status_code == 401

    reactivate = admin_client.post(
        f"/api/v1/admin/users/{student.pk}/status/",
        {"action": "REACTIVATE", "reason": "Appeal accepted."},
        format="json",
    )
    assert reactivate.status_code == 200
    assert reactivate.json()["is_active"] is True


def test_admin_cannot_suspend_self_superuser_or_skip_reason(admin_client, admin_user):
    self_attempt = admin_client.post(
        f"/api/v1/admin/users/{admin_user.pk}/status/",
        {"action": "SUSPEND", "reason": "Self lockout attempt."},
        format="json",
    )
    assert self_attempt.status_code == 400
    assert self_attempt.json()["error"]["code"] == "self_status_change"

    superuser = User.objects.create_superuser(
        phone="09129999999", password="StrongPass!2345", full_name="Root Admin"
    )
    protected = admin_client.post(
        f"/api/v1/admin/users/{superuser.pk}/status/",
        {"action": "SUSPEND", "reason": "Protected account attempt."},
        format="json",
    )
    assert protected.status_code == 400
    assert protected.json()["error"]["code"] == "protected_account"

    no_reason = admin_client.post(
        f"/api/v1/admin/users/{superuser.pk}/status/",
        {"action": "SUSPEND", "reason": "   "},
        format="json",
    )
    assert no_reason.status_code == 400


def test_suspended_seller_listings_are_hidden_from_public_catalog(
    admin_client, api_client, seller, listing
):
    admin_client.post(
        f"/api/v1/admin/users/{seller.pk}/status/",
        {"action": "SUSPEND", "reason": "Fraud investigation."},
        format="json",
    )
    response = api_client.get("/api/v1/listings/", {"seller": seller.pk})
    assert response.status_code == 200
    assert response.json()["count"] == 0
    detail = api_client.get(f"/api/v1/listings/{listing.pk}/")
    assert detail.status_code == 404


def test_admin_can_remove_and_restore_listing(admin_client, api_client, listing):
    removal = admin_client.post(
        f"/api/v1/admin/listings/{listing.pk}/moderate/",
        {"action": "REMOVE", "note": "Counterfeit copy reported."},
        format="json",
    )
    assert removal.status_code == 200
    assert removal.json()["status"] == "REMOVED"
    listing.refresh_from_db()
    assert listing.removed_at is not None
    assert api_client.get(f"/api/v1/listings/{listing.pk}/").status_code == 404

    restore = admin_client.post(
        f"/api/v1/admin/listings/{listing.pk}/moderate/",
        {"action": "RESTORE", "note": "Original copy confirmed."},
        format="json",
    )
    assert restore.status_code == 200
    assert restore.json()["status"] == "ACTIVE"
    listing.refresh_from_db()
    assert listing.removed_at is None


def test_remove_requires_note_and_refuses_sold_listing(admin_client, listing):
    missing_note = admin_client.post(
        f"/api/v1/admin/listings/{listing.pk}/moderate/",
        {"action": "REMOVE", "note": ""},
        format="json",
    )
    assert missing_note.status_code == 400

    Listing.objects.filter(pk=listing.pk).update(status=Listing.Status.SOLD)
    sold = admin_client.post(
        f"/api/v1/admin/listings/{listing.pk}/moderate/",
        {"action": "REMOVE", "note": "Late moderation."},
        format="json",
    )
    assert sold.status_code == 409
    assert sold.json()["error"]["code"] == "listing_has_order"


def test_report_list_and_dismiss(admin_client, student, listing):
    report_listing(
        listing=listing,
        reporter=student,
        reason=ListingReport.Reason.WRONG_INFO,
        description="Price is misleading.",
    )
    reports = admin_client.get("/api/v1/admin/listing-reports/", {"status": "OPEN"})
    assert reports.status_code == 200
    payload = reports.json()
    assert payload["count"] == 1
    report = payload["results"][0]
    assert report["listing"]["book_title"] == listing.book_edition.book.title

    dismissed = admin_client.post(
        f"/api/v1/admin/listing-reports/{report['id']}/review/",
        {"action": "DISMISS", "note": "Checked the listing."},
        format="json",
    )
    assert dismissed.status_code == 200
    assert dismissed.json()["status"] == "DISMISSED"


def test_report_remove_marks_reviewed_and_removes_listing(
    admin_client, api_client, student, listing
):
    report = report_listing(
        listing=listing,
        reporter=student,
        reason=ListingReport.Reason.FRAUD,
        description="Seller asks for off-platform payment.",
    )
    response = admin_client.post(
        f"/api/v1/admin/listing-reports/{report.pk}/review/",
        {"action": "REMOVE", "note": "Confirmed off-platform payment request."},
        format="json",
    )
    assert response.status_code == 200
    assert response.json()["status"] == "REVIEWED"
    listing.refresh_from_db()
    assert listing.status == Listing.Status.REMOVED
    assert api_client.get(f"/api/v1/listings/{listing.pk}/").status_code == 404

    again = admin_client.post(
        f"/api/v1/admin/listing-reports/{report.pk}/review/",
        {"action": "DISMISS", "note": "Duplicate decision."},
        format="json",
    )
    assert again.status_code == 409
