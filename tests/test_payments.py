"""Payment initiation, provider verification, webhook and ledger-capture tests."""

from __future__ import annotations

import json
from datetime import timedelta

import pytest
from django.utils import timezone
from rest_framework.exceptions import PermissionDenied

from apps.ledger.models import JournalEntry, LedgerAccount
from apps.ledger.services import account_balance_rial
from apps.orders.models import Order
from apps.payments.models import Payment, PaymentEvent
from apps.payments.providers.base import InitiationResult
from apps.payments.providers.sandbox import SandboxPaymentProvider
from apps.payments.services import (
    apply_successful_payment,
    initiate_payment,
    verify_payment_server_side,
)
from apps.reservations.models import ListingReservation
from common.exceptions import BusinessError, ConflictError, ProviderError

pytestmark = pytest.mark.django_db


def _initiated(order, buyer, key="payment-key-0001"):
    return initiate_payment(order=order, actor=buyer, idempotency_key=key)


def test_payment_initiation_creates_pending_payment_and_event(c2c_order, student):
    payment = _initiated(c2c_order, student)
    assert payment.status == Payment.Status.PENDING
    assert payment.provider == "sandbox"
    assert payment.amount_rial == 1_000_000
    assert payment.currency == "IRR"
    assert payment.provider_reference.startswith("sbx_")
    assert payment.checkout_url.startswith("https://sandbox.invalid/")
    # One event records the committed intent before the provider call and one
    # records the finalized PENDING state after it.
    assert PaymentEvent.objects.filter(payment=payment, event_type="INITIATED").count() == 2


def test_payment_idempotency_key_returns_same_payment(c2c_order, student):
    first = _initiated(c2c_order, student, "same-key-12345")
    second = _initiated(c2c_order, student, "same-key-12345")
    assert first.pk == second.pk
    assert Payment.objects.filter(order=c2c_order).count() == 1


def test_payment_idempotency_key_conflict_with_other_order(
    c2c_order, student, other_student, listing, book_edition
):
    from apps.listings.models import Listing
    from apps.orders.services import create_c2c_order

    _initiated(c2c_order, student, "shared-key-1234")
    other_listing = Listing.objects.create(
        seller=student,
        book_edition=book_edition,
        condition=Listing.Condition.GOOD,
        price_rial=500_000,
        status=Listing.Status.ACTIVE,
        published_at=timezone.now(),
    )
    other_order = create_c2c_order(buyer=other_student, listing_id=other_listing.pk)
    with pytest.raises(ConflictError):
        _initiated(other_order, other_student, "shared-key-1234")


def test_invalid_idempotency_key_is_rejected(c2c_order, student):
    with pytest.raises(BusinessError):
        initiate_payment(order=c2c_order, actor=student, idempotency_key="short")
    assert Payment.objects.count() == 0


def test_only_buyer_can_initiate_payment(c2c_order, seller):
    with pytest.raises(PermissionDenied):
        initiate_payment(order=c2c_order, actor=seller, idempotency_key="seller-key-0001")


def test_second_active_payment_is_blocked(c2c_order, student):
    _initiated(c2c_order, student, "first-key-0001")
    with pytest.raises(ConflictError):
        _initiated(c2c_order, student, "second-key-001")


def test_provider_call_runs_outside_database_transaction(
    monkeypatch, c2c_order, student
):
    from contextlib import contextmanager
    from types import SimpleNamespace

    from apps.payments import services as payment_services

    observed = {}
    depth = {"open": 0}
    real_atomic = payment_services.transaction.atomic

    @contextmanager
    def tracked_atomic():
        depth["open"] += 1
        try:
            with real_atomic():
                yield
        finally:
            depth["open"] -= 1

    monkeypatch.setattr(
        payment_services, "transaction", SimpleNamespace(atomic=tracked_atomic)
    )
    original = SandboxPaymentProvider.initiate

    def wrapped(self, payment):
        observed["open_transactions"] = depth["open"]
        observed["staged_reference"] = payment.provider_reference
        return original(self, payment)

    monkeypatch.setattr(SandboxPaymentProvider, "initiate", wrapped)
    payment = _initiated(c2c_order, student, "outside-txn-key")
    assert observed["open_transactions"] == 0
    assert observed["staged_reference"].startswith("sbx_pending_")
    assert payment.status == Payment.Status.PENDING


def test_provider_timeout_marks_unknown_and_retry_is_idempotent(
    monkeypatch, c2c_order, student
):
    def timeout(self, payment):
        raise TimeoutError("provider did not answer")

    monkeypatch.setattr(SandboxPaymentProvider, "initiate", timeout)
    with pytest.raises(ProviderError) as exc:
        _initiated(c2c_order, student, "timeout-key-0001")
    assert exc.value.default_code == "payment_initiation_unknown"

    payment = Payment.objects.get(idempotency_key="timeout-key-0001")
    assert payment.status == Payment.Status.INITIATION_UNKNOWN
    staged_reference = payment.provider_reference
    assert staged_reference.startswith("sbx_pending_")

    def must_not_call(self, payment):
        raise AssertionError("an idempotent retry must not call the provider again")

    monkeypatch.setattr(SandboxPaymentProvider, "initiate", must_not_call)
    again = _initiated(c2c_order, student, "timeout-key-0001")
    assert again.pk == payment.pk
    assert again.provider_reference == staged_reference
    assert Payment.objects.filter(order=c2c_order).count() == 1


def test_finalization_failure_leaves_a_reconcilable_intent(
    monkeypatch, c2c_order, student
):
    from apps.payments import services as payment_services

    def fail_finalization(**kwargs):
        raise RuntimeError("database write failed after provider success")

    monkeypatch.setattr(
        payment_services, "_finalize_provider_success", fail_finalization
    )
    with pytest.raises(ProviderError) as exc:
        _initiated(c2c_order, student, "finalize-fail-key")
    assert exc.value.default_code == "payment_initiation_unknown"

    payment = Payment.objects.get(idempotency_key="finalize-fail-key")
    assert payment.status == Payment.Status.INITIATED
    assert payment.provider_reference.startswith("sbx_pending_")

    # The stable merchant reference lets a later verification reconcile it.
    verified = verify_payment_server_side(
        payment=Payment.objects.get(pk=payment.pk), actor=student
    )
    assert verified.status == Payment.Status.VERIFIED
    c2c_order.refresh_from_db()
    assert c2c_order.status == Order.Status.READY_FOR_HANDOVER


def test_early_success_is_not_overwritten_by_initiation_finalization(
    monkeypatch, c2c_order, student
):
    def early_callback(self, payment):
        # Simulate a webhook/verification that arrives while the provider call
        # is still in flight, after the intent was committed.
        verify_payment_server_side(payment=payment, actor=student)
        return InitiationResult(
            provider_reference=payment.provider_reference,
            checkout_url=f"https://sandbox.invalid/checkout/{payment.provider_reference}",
            status="PENDING",
        )

    monkeypatch.setattr(SandboxPaymentProvider, "initiate", early_callback)
    payment = _initiated(c2c_order, student, "early-callback-key")
    payment.refresh_from_db()
    c2c_order.refresh_from_db()
    assert payment.status == Payment.Status.VERIFIED
    assert c2c_order.status == Order.Status.READY_FOR_HANDOVER
    assert JournalEntry.objects.filter(
        entry_type="PAYMENT_CAPTURE", reference_id=str(payment.pk)
    ).count() == 1


def test_payer_mismatch_is_rejected_without_side_effects(
    c2c_order, student, seller
):
    mismatch = Payment.objects.create(
        order=c2c_order,
        provider="sandbox",
        provider_reference="sbx_payer_mismatch",
        amount_rial=c2c_order.total_amount_rial,
        currency="IRR",
        status=Payment.Status.PENDING,
        idempotency_key="payer-mismatch-key",
        initiated_by=seller,
    )
    with pytest.raises(BusinessError) as exc:
        apply_successful_payment(
            payment=mismatch,
            provider_transaction_id="sbxtxn_payer_mismatch",
            provider_reference="sbx_payer_mismatch",
        )
    assert exc.value.default_code == "payer_mismatch"

    c2c_order.refresh_from_db()
    mismatch.refresh_from_db()
    assert c2c_order.status == Order.Status.AWAITING_PAYMENT
    assert mismatch.status == Payment.Status.PENDING
    assert not JournalEntry.objects.filter(
        entry_type="PAYMENT_CAPTURE", reference_id=str(mismatch.pk)
    ).exists()


def test_server_verification_marks_paid_and_posts_balanced_ledger(c2c_order, student):
    payment = _initiated(c2c_order, student)
    payment = verify_payment_server_side(payment=payment, actor=student)

    c2c_order.refresh_from_db()
    payment.refresh_from_db()
    assert payment.status == Payment.Status.VERIFIED
    assert payment.provider_transaction_id.startswith("sbxtxn_")
    assert c2c_order.status == Order.Status.READY_FOR_HANDOVER
    assert c2c_order.paid_at is not None
    assert c2c_order.ready_for_handover_at is not None

    entry = JournalEntry.objects.get(entry_type="PAYMENT_CAPTURE", reference_id=str(payment.pk))
    assert sum(entry.lines.values_list("debit_rial", flat=True)) == sum(
        entry.lines.values_list("credit_rial", flat=True)
    )
    assert entry.lines.count() == 3
    commission = LedgerAccount.objects.get(code="COMMISSION_REVENUE")
    seller_payable = LedgerAccount.objects.get(code="SELLER_PAYABLE")
    provider_clearing = LedgerAccount.objects.get(code="PROVIDER_CLEARING")
    assert account_balance_rial(commission) == 50_000
    assert account_balance_rial(seller_payable) == 950_000
    assert account_balance_rial(provider_clearing) == 1_000_000

    listing = c2c_order.listing
    listing.refresh_from_db()
    assert listing.status == "SOLD"
    assert ListingReservation.objects.get(order=c2c_order).status == "CONSUMED"


def test_verification_is_idempotent(c2c_order, student):
    payment = _initiated(c2c_order, student)
    verify_payment_server_side(payment=payment, actor=student)
    verify_payment_server_side(
        payment=Payment.objects.get(pk=payment.pk), actor=student
    )
    assert JournalEntry.objects.filter(
        entry_type="PAYMENT_CAPTURE", reference_id=str(payment.pk)
    ).count() == 1


def test_paid_order_cannot_initiate_another_payment(paid_c2c_order, student):
    with pytest.raises(ConflictError):
        _initiated(paid_c2c_order, student, "after-paid-key")


def test_duplicate_successful_payment_is_late_success(
    paid_c2c_order, student, other_student
):
    duplicate = Payment.objects.create(
        order=paid_c2c_order,
        provider="sandbox",
        provider_reference="sbx_duplicate",
        amount_rial=paid_c2c_order.total_amount_rial,
        currency="IRR",
        status=Payment.Status.PENDING,
        idempotency_key="duplicate-payment-key",
        initiated_by=student,
    )
    duplicate, paid, outcome = apply_successful_payment(
        payment=duplicate,
        provider_transaction_id="sbxtxn_duplicate",
        provider_reference="sbx_duplicate",
    )
    assert paid is False
    assert outcome == "duplicate_payment"
    assert duplicate.status == Payment.Status.LATE_SUCCESS
    paid_c2c_order.refresh_from_db()
    assert paid_c2c_order.status == Order.Status.READY_FOR_HANDOVER
    assert JournalEntry.objects.filter(entry_type="PAYMENT_CAPTURE").count() == 1


def test_late_payment_does_not_revive_expired_order(c2c_order, student):
    payment = _initiated(c2c_order, student)
    past = timezone.now() - timedelta(minutes=1)
    Order.objects.filter(pk=c2c_order.pk).update(reservation_expires_at=past)
    ListingReservation.objects.filter(order=c2c_order).update(
        reserved_at=past - timedelta(hours=24), reservation_expires_at=past
    )
    from apps.reservations.services import expire_reservation

    expire_reservation(ListingReservation.objects.get(order=c2c_order).pk)

    payment = verify_payment_server_side(
        payment=Payment.objects.get(pk=payment.pk), actor=student
    )
    c2c_order.refresh_from_db()
    payment.refresh_from_db()
    assert payment.status == Payment.Status.LATE_SUCCESS
    assert payment.late_success_at is not None
    assert c2c_order.status == Order.Status.EXPIRED
    assert not JournalEntry.objects.filter(
        entry_type="PAYMENT_CAPTURE", reference_id=str(payment.pk)
    ).exists()


def _webhook_payload(payment, *, event_id="evt-1", amount=None, txn="sbxtxn_webhook_1"):
    return {
        "event_id": event_id,
        "provider_reference": payment.provider_reference,
        "provider_transaction_id": txn,
        "amount_rial": amount if amount is not None else payment.amount_rial,
        "currency": "IRR",
        "status": "SUCCESS",
        "occurred_at": timezone.now().isoformat(),
    }


def _post_webhook(api_client, payment, payload, *, sign=True, secret=None):
    raw = json.dumps(payload, separators=(",", ":")).encode("utf-8")
    signature = ""
    if sign:
        import hashlib
        import hmac

        from django.conf import settings

        key = (secret or settings.PAYMENT_SANDBOX_SECRET).encode("utf-8")
        signature = hmac.new(key, raw, hashlib.sha256).hexdigest()
    return api_client.post(
        "/api/v1/payments/webhooks/sandbox/",
        data=raw,
        content_type="application/json",
        HTTP_X_WEBHOOK_SIGNATURE=signature,
    )


def test_signed_webhook_verifies_payment(api_client, c2c_order, student):
    payment = _initiated(c2c_order, student)
    response = _post_webhook(api_client, payment, _webhook_payload(payment))
    assert response.status_code == 200
    payload = response.json()
    assert payload["received"] is True
    assert payload["duplicate"] is False
    payment.refresh_from_db()
    c2c_order.refresh_from_db()
    assert payment.status == Payment.Status.VERIFIED
    assert c2c_order.status == Order.Status.READY_FOR_HANDOVER


def test_webhook_replay_is_idempotent(api_client, c2c_order, student):
    payment = _initiated(c2c_order, student)
    first = _post_webhook(api_client, payment, _webhook_payload(payment))
    second = _post_webhook(api_client, payment, _webhook_payload(payment))
    assert first.status_code == 200
    assert second.status_code == 200
    assert second.json()["duplicate"] is True
    assert JournalEntry.objects.filter(entry_type="PAYMENT_CAPTURE").count() == 1
    assert PaymentEvent.objects.filter(payment=payment, event_type="WEBHOOK").count() == 1


def test_invalid_webhook_signature_is_rejected(api_client, c2c_order, student):
    payment = _initiated(c2c_order, student)
    response = _post_webhook(
        api_client, payment, _webhook_payload(payment), sign=False
    )
    assert response.status_code == 400
    assert response.json()["error"]["code"] == "invalid_webhook_signature"
    payment.refresh_from_db()
    assert payment.status == Payment.Status.PENDING


def test_webhook_amount_mismatch_is_rejected(api_client, c2c_order, student):
    payment = _initiated(c2c_order, student)
    response = _post_webhook(
        api_client,
        payment,
        _webhook_payload(payment, amount=999_999),
    )
    assert response.status_code == 400
    assert response.json()["error"]["code"] == "amount_mismatch"
    payment.refresh_from_db()
    c2c_order.refresh_from_db()
    assert payment.status == Payment.Status.PENDING
    assert c2c_order.status == Order.Status.AWAITING_PAYMENT
    event = PaymentEvent.objects.get(payment=payment, provider_event_id="evt-1")
    assert event.accepted is False
    assert event.rejection_reason == "amount_mismatch"


def test_webhook_unknown_reference_is_rejected(api_client, c2c_order, student):
    payment = _initiated(c2c_order, student)
    payload = _webhook_payload(payment)
    payload["provider_reference"] = "sbx_unknown_reference"
    response = _post_webhook(api_client, payment, payload)
    assert response.status_code == 400
    assert response.json()["error"]["code"] == "unknown_payment_reference"


def test_duplicate_provider_transaction_across_payments_is_rejected(
    c2c_order, student, other_student, make_user, book_edition
):
    first = _initiated(c2c_order, student)
    verify_payment_server_side(payment=first, actor=student)
    first.refresh_from_db()

    # A second order and payment, then try to reuse the first transaction id.
    from apps.listings.models import Listing
    from apps.orders.services import create_c2c_order

    seller = make_user(full_name="Second Seller")
    second_listing = Listing.objects.create(
        seller=seller,
        book_edition=book_edition,
        condition=Listing.Condition.GOOD,
        price_rial=800_000,
        status=Listing.Status.ACTIVE,
        published_at=timezone.now(),
    )
    second_order = create_c2c_order(buyer=other_student, listing_id=second_listing.pk)
    second_payment = initiate_payment(
        order=second_order, actor=other_student, idempotency_key="second-order-key"
    )
    with pytest.raises(ConflictError):
        apply_successful_payment(
            payment=second_payment,
            provider_transaction_id=first.provider_transaction_id,
            provider_reference=second_payment.provider_reference,
        )


def test_payment_api_requires_idempotency_header(api_client, c2c_order, student):
    api_client.force_authenticate(user=student)
    response = api_client.post(f"/api/v1/orders/{c2c_order.pk}/payments/")
    assert response.status_code == 400
    assert response.json()["error"]["code"] == "idempotency_key_required"


def test_payment_api_hides_other_users_payment(api_client, c2c_order, student, other_student):
    payment = _initiated(c2c_order, student, "private-payment-key")
    api_client.force_authenticate(user=other_student)
    response = api_client.get(f"/api/v1/payments/{payment.pk}/")
    assert response.status_code == 404


def test_admin_can_verify_payment(api_client, admin_user, c2c_order, student):
    payment = _initiated(c2c_order, student, "admin-verify-key")
    api_client.force_authenticate(user=admin_user)
    response = api_client.post(f"/api/v1/payments/{payment.pk}/verify/")
    assert response.status_code == 200
    assert response.json()["status"] == Payment.Status.VERIFIED
