"""Staff dashboard analytics are real, read-only aggregates."""

from __future__ import annotations

import pytest
from django.contrib.auth import get_user_model
from rest_framework.test import APIClient

from apps.accounts.models import StudentVerificationRequest
from apps.commissions.models import CommissionSnapshot
from apps.listings.models import ListingReport
from apps.listings.services import report_listing
from apps.orders.models import Order

User = get_user_model()

pytestmark = pytest.mark.django_db


def test_analytics_requires_staff_access(api_client, student):
    api_client.force_authenticate(user=student)
    assert api_client.get("/api/v1/admin/analytics/").status_code == 403
    assert APIClient().get("/api/v1/admin/analytics/").status_code == 401


def test_analytics_reflects_real_marketplace_state(
    admin_client, student, listing, paid_c2c_order
):
    StudentVerificationRequest.objects.create(
        profile=student.student_profile,
        status=StudentVerificationRequest.Status.PENDING,
        note="Awaiting document review.",
    )
    report_listing(
        listing=listing,
        reporter=student,
        reason=ListingReport.Reason.WRONG_INFO,
        description="The edition in the photos does not match the description.",
    )

    response = admin_client.get("/api/v1/admin/analytics/")
    assert response.status_code == 200
    payload = response.json()

    expected_gmv = sum(
        Order.objects.filter(paid_at__isnull=False).values_list(
            "total_amount_rial", flat=True
        )
    )
    expected_commission = sum(
        CommissionSnapshot.objects.filter(order__paid_at__isnull=False).values_list(
            "amount_rial", flat=True
        )
    )
    assert payload["orders"]["paid"] == 1
    assert payload["orders"]["gmv_rial"] == expected_gmv
    assert payload["orders"]["commission_rial"] == expected_commission
    assert payload["orders"]["net_paid_rial"] == expected_gmv
    assert payload["orders"]["refunds_completed_rial"] == 0

    assert payload["users"]["total"] == User.objects.count()
    assert payload["users"]["active"] == User.objects.filter(is_active=True).count()
    assert payload["users"]["verified_students"] >= 2
    assert payload["queues"]["pending_verifications"] == 1
    assert payload["queues"]["open_listing_reports"] == 1
    assert payload["listings"]["open_reports"] == 1
    assert payload["listings"]["total"] >= 1
    assert payload["catalog"]["books"] >= 1
    assert payload["generated_at"]

    body = response.content.decode()
    assert student.phone not in body
    assert listing.book_edition.book.title not in body
