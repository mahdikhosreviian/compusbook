"""Shared pytest fixtures and small factories for the CampusBook test suite."""

from __future__ import annotations

import itertools
from datetime import timedelta

import pytest
from django.contrib.auth import get_user_model
from django.utils import timezone
from rest_framework.test import APIClient

from apps.accounts.models import StudentProfile
from apps.catalog.models import Book, BookEdition, Category
from apps.listings.models import Listing
from apps.orders.services import create_c2c_order
from apps.payments.services import initiate_payment, verify_payment_server_side
from apps.universities.models import University

User = get_user_model()

_phone_counter = itertools.count(1)
_iban_counter = itertools.count(1)


@pytest.fixture
def api_client() -> APIClient:
    return APIClient()


@pytest.fixture
def university(db) -> University:
    return University.objects.get(slug="bu-ali-sina")


@pytest.fixture
def make_user(db, university):
    def _make_user(
        *,
        phone: str | None = None,
        full_name: str = "Test Student",
        verified: bool = True,
        is_staff: bool = False,
        password: str = "StrongPass!2345",
    ):
        number = next(_phone_counter)
        phone = phone or f"0912{number:07d}"
        user = User.objects.create_user(
            phone=phone,
            password=password,
            full_name=full_name,
            is_staff=is_staff,
            is_phone_verified=True,
            phone_verified_at=timezone.now(),
        )
        StudentProfile.objects.create(
            user=user,
            university=university,
            full_name=full_name,
            student_number=f"STD{number:06d}",
            verification_status=(
                StudentProfile.VerificationStatus.VERIFIED
                if verified
                else StudentProfile.VerificationStatus.UNVERIFIED
            ),
            verified_at=timezone.now() if verified else None,
        )
        return user

    return _make_user


@pytest.fixture
def student(make_user):
    return make_user(full_name="Buyer Student")


@pytest.fixture
def seller(make_user):
    return make_user(full_name="Seller Student")


@pytest.fixture
def other_student(make_user):
    return make_user(full_name="Other Student")


@pytest.fixture
def admin_user(make_user):
    return make_user(full_name="Admin User", is_staff=True, verified=True)


@pytest.fixture
def book_edition(db):
    category = Category.objects.create(name="Engineering", slug="engineering")
    book = Book.objects.create(title="Linear Algebra", author="Gilbert Strang", category=category)
    return BookEdition.objects.create(
        book=book,
        publisher="Campus Press",
        edition_number="4",
        print_year=2020,
    )


@pytest.fixture
def listing(db, seller, book_edition):
    return Listing.objects.create(
        seller=seller,
        book_edition=book_edition,
        condition=Listing.Condition.GOOD,
        description="Clean copy with minor notes.",
        price_rial=1_000_000,
        status=Listing.Status.ACTIVE,
        published_at=timezone.now(),
    )


@pytest.fixture
def c2c_order(db, student, listing):
    return create_c2c_order(buyer=student, listing_id=listing.pk)


@pytest.fixture
def pay_order(db):
    """Initiate a sandbox payment and verify it server-to-server."""

    def _pay_order(order, buyer, key: str):
        payment = initiate_payment(order=order, actor=buyer, idempotency_key=key)
        return verify_payment_server_side(payment=payment, actor=buyer)

    return _pay_order


@pytest.fixture
def paid_c2c_order(c2c_order, student, pay_order):
    pay_order(c2c_order, student, f"pay-{c2c_order.pk}")
    c2c_order.refresh_from_db()
    return c2c_order


@pytest.fixture
def completed_c2c_order(paid_c2c_order, student):
    from apps.deliveries.services import confirm_in_person_delivery

    confirm_in_person_delivery(order=paid_c2c_order, actor=student)
    paid_c2c_order.refresh_from_db()
    return paid_c2c_order


@pytest.fixture
def auth_client(student):
    client = APIClient()
    client.force_authenticate(user=student)
    return client


@pytest.fixture
def admin_client(admin_user):
    client = APIClient()
    client.force_authenticate(user=admin_user)
    return client


@pytest.fixture
def make_completed_order(db, make_user, book_edition, pay_order):
    """Create a fully paid and buyer-confirmed C2C order for settlement tests."""

    def _make(order_key: str, price_rial: int = 1_000_000):
        buyer = make_user(full_name=f"Buyer {order_key}")
        seller = make_user(full_name=f"Seller {order_key}")
        listing = Listing.objects.create(
            seller=seller,
            book_edition=book_edition,
            condition=Listing.Condition.GOOD,
            price_rial=price_rial,
            status=Listing.Status.ACTIVE,
            published_at=timezone.now(),
        )
        order = create_c2c_order(buyer=buyer, listing_id=listing.pk)
        pay_order(order, buyer, f"pay-{order.pk}-{order_key}")
        order.refresh_from_db()
        from apps.deliveries.services import confirm_in_person_delivery

        confirm_in_person_delivery(order=order, actor=buyer)
        order.refresh_from_db()
        return order

    return _make


@pytest.fixture
def make_verified_bank_account(db, admin_user):
    """Create a payout account and pass the required admin decision."""

    from apps.bank_accounts.services import (
        admin_decide_bank_account,
        create_payout_account,
    )

    def _make(user, number: int = 2):
        account = create_payout_account(
            user=user,
            iban=valid_iban(number),
            account_holder_name=user.student_profile.full_name,
            bank_name="Test Bank",
        )
        return admin_decide_bank_account(
            account=account,
            admin=admin_user,
            approve=True,
            note="Identity and ownership checked in test.",
        )

    return _make


@pytest.fixture
def paid_payout(db, completed_c2c_order, make_verified_bank_account, admin_user):
    """A completed order with an approved payout account and a PAID payout."""

    from apps.settlements.services import (
        create_or_update_daily_batch,
        process_payout,
    )

    make_verified_bank_account(completed_c2c_order.seller, number=2)
    batch = create_or_update_daily_batch(
        batch_date=completed_c2c_order.completed_at.date(), actor=admin_user
    )
    payout = batch.payouts.get(order=completed_c2c_order)
    return process_payout(payout=payout, admin=admin_user)


@pytest.fixture
def make_approved_refund(db, paid_c2c_order, admin_user):
    from apps.refunds.services import admin_full_refund

    return admin_full_refund(
        order=paid_c2c_order,
        admin=admin_user,
        reason="Test-approved full refund.",
    )


def valid_iban(number: int | None = None) -> str:
    """Generate a checksum-valid Iranian IBAN for tests."""

    number = number or next(_iban_counter)
    # Build IR + 22 digits, then compute the two check digits.
    bban_tail = f"{number:022d}"[-22:]
    rearranged = bban_tail + "IR00"
    numeric = "".join(str(int(char, 36)) for char in rearranged)
    check = 98 - (int(numeric) % 97)
    return f"IR{check:02d}{bban_tail}"


def future(hours: int = 24):
    return timezone.now() + timedelta(hours=hours)


def past(hours: int = 1):
    return timezone.now() - timedelta(hours=hours)
