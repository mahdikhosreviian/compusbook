"""Payment initiation, webhook verification and ledger capture."""

from __future__ import annotations

import logging
import re
import uuid

from django.db import IntegrityError, transaction
from django.utils import timezone
from rest_framework.exceptions import PermissionDenied

from apps.audit.services import record_audit
from apps.ledger.services import post_journal_entry
from apps.orders.models import Order
from apps.orders.services import mark_order_paid
from apps.reservations.services import expire_listing_reservation
from common.exceptions import BusinessError, ConflictError, ProviderError

from .models import Payment, PaymentEvent
from .providers import PaymentProvider, get_payment_provider
from .providers.sandbox import SandboxPaymentProvider

logger = logging.getLogger(__name__)

IDEMPOTENCY_RE = re.compile(r"^[A-Za-z0-9._:-]{8,128}$")

PAYMENT_TRANSITIONS: dict[str, set[str]] = {
    Payment.Status.INITIATED: {
        Payment.Status.INITIATION_UNKNOWN,
        Payment.Status.PENDING,
        Payment.Status.VERIFIED,
        Payment.Status.FAILED,
        Payment.Status.CANCELLED,
        Payment.Status.LATE_SUCCESS,
    },
    Payment.Status.INITIATION_UNKNOWN: {
        Payment.Status.PENDING,
        Payment.Status.VERIFIED,
        Payment.Status.FAILED,
        Payment.Status.CANCELLED,
        Payment.Status.LATE_SUCCESS,
    },
    Payment.Status.PENDING: {
        Payment.Status.VERIFIED,
        Payment.Status.FAILED,
        Payment.Status.CANCELLED,
        Payment.Status.LATE_SUCCESS,
    },
    Payment.Status.CANCELLED: {Payment.Status.LATE_SUCCESS},
    Payment.Status.VERIFIED: {
        Payment.Status.REFUND_PENDING,
        Payment.Status.PARTIALLY_REFUNDED,
        Payment.Status.REFUNDED,
    },
    Payment.Status.PARTIALLY_REFUNDED: {
        Payment.Status.PARTIALLY_REFUNDED,
        Payment.Status.REFUNDED,
    },
    Payment.Status.LATE_SUCCESS: {
        Payment.Status.REFUND_PENDING,
        Payment.Status.PARTIALLY_REFUNDED,
        Payment.Status.REFUNDED,
    },
    Payment.Status.REFUND_PENDING: {
        Payment.Status.REFUNDED,
        Payment.Status.PARTIALLY_REFUNDED,
        Payment.Status.VERIFIED,
    },
    Payment.Status.FAILED: set(),
    Payment.Status.REFUNDED: set(),
}


def transition_payment(*, payment: Payment, to_status: str, reason: str = "", actor=None, request=None):
    if payment.status == to_status:
        return payment
    if to_status not in PAYMENT_TRANSITIONS.get(payment.status, set()):
        raise ConflictError(
            f"Payment cannot transition from {payment.status} to {to_status}.",
            code="invalid_payment_transition",
        )
    from_status = payment.status
    payment.status = to_status
    update_fields = ["status", "updated_at"]
    now = timezone.now()
    if to_status == Payment.Status.VERIFIED:
        payment.verified_at = now
        update_fields.append("verified_at")
    if to_status == Payment.Status.FAILED:
        payment.failed_at = now
        update_fields.append("failed_at")
    if to_status == Payment.Status.LATE_SUCCESS:
        payment.late_success_at = now
        update_fields.append("late_success_at")
    if reason:
        payment.failure_reason = reason[:300]
        update_fields.append("failure_reason")
    payment.save(update_fields=update_fields)
    record_audit(
        actor=actor,
        action=f"payment.{to_status.lower()}",
        entity=payment,
        metadata={"from_status": from_status, "to_status": to_status, "reason": reason},
        request=request,
    )
    return payment


def _create_event(
    *,
    payment: Payment,
    provider: str,
    provider_event_id: str,
    event_type: str,
    signature_verified: bool,
    accepted: bool,
    rejection_reason: str = "",
    payload: dict | None = None,
) -> PaymentEvent:
    existing = None
    if provider_event_id:
        existing = PaymentEvent.objects.filter(
            provider=provider, provider_event_id=provider_event_id
        ).first()
    if existing:
        return existing
    try:
        return PaymentEvent.objects.create(
            payment=payment,
            provider=provider,
            provider_event_id=provider_event_id,
            event_type=event_type,
            signature_verified=signature_verified,
            accepted=accepted,
            rejection_reason=(rejection_reason or "")[:300],
            payment_status_after=payment.status,
            payload=payload or {},
        )
    except IntegrityError:
        return PaymentEvent.objects.get(provider=provider, provider_event_id=provider_event_id)


def _capture_ledger(payment: Payment, order: Order) -> None:
    commission = order.commission
    if order.kind == Order.Kind.C2C:
        seller_share = int(order.item_price_rial) + int(order.shipping_fee_rial) - int(commission.amount_rial)
        if seller_share < 0:
            raise BusinessError(
                "Commission exceeds the order value; ledger capture cannot be balanced.",
                code="invalid_commission_policy",
            )
        lines = [
            {
                "account": "PROVIDER_CLEARING",
                "debit": int(order.total_amount_rial),
                "memo": f"Payment {payment.pk} captured by provider",
            },
            {
                "account": "SELLER_PAYABLE",
                "credit": seller_share,
                "memo": f"Seller payable for order {order.pk}",
            },
            {
                "account": "COMMISSION_REVENUE",
                "credit": int(commission.amount_rial),
                "memo": f"C2C commission snapshot for order {order.pk}",
            },
        ]
    else:
        lines = [
            {
                "account": "PROVIDER_CLEARING",
                "debit": int(order.total_amount_rial),
                "memo": f"Supplied payment {payment.pk} captured by provider",
            },
            {
                "account": "SUPPLIED_SALES_REVENUE",
                "credit": int(order.total_amount_rial),
                "memo": f"Supplied sale revenue for order {order.pk}",
            },
        ]
    post_journal_entry(
        entry_type="PAYMENT_CAPTURE",
        reference_type="PAYMENT",
        reference_id=payment.pk,
        lines=lines,
        description=f"Payment capture for order {order.pk}",
        metadata={"order_id": str(order.pk), "kind": order.kind},
        actor=None,
    )


def _notify_late_payment(payment: Payment, order: Order, reason: str) -> None:
    from apps.notifications.services import notify_admins

    notify_admins(
        type="PAYMENT",
        title="Late/orphan payment requires review",
        body=reason,
        metadata={
            "payment_id": str(payment.pk),
            "order_id": str(order.pk),
            "amount_rial": payment.amount_rial,
        },
    )


def apply_successful_payment(
    *,
    payment: Payment,
    provider_transaction_id: str,
    provider_reference: str,
    actor=None,
    request=None,
) -> tuple[Payment, bool, str]:
    """Mark a verified payment and order paid, or quarantine it as late.

    Returns (payment, order_paid, outcome).
    """

    with transaction.atomic():
        payment = Payment.objects.select_for_update().select_related("order").get(pk=payment.pk)
        order = Order.objects.select_for_update().select_related("commission").get(pk=payment.order_id)
        if payment.status in {
            Payment.Status.VERIFIED,
            Payment.Status.PARTIALLY_REFUNDED,
            Payment.Status.REFUNDED,
        }:
            return payment, True, "already_verified"
        if payment.status == Payment.Status.LATE_SUCCESS:
            return payment, False, "already_late"
        if order.buyer_id != payment.initiated_by_id:
            # Fail closed. A success for a payment created by anyone other than
            # the order buyer must not mark the order paid or post a ledger entry.
            raise BusinessError(
                "The payment payer does not match the order buyer.",
                code="payer_mismatch",
            )
        transaction_id = (provider_transaction_id or "").strip()
        if not transaction_id:
            raise BusinessError("Provider transaction id is missing.", code="missing_provider_transaction")
        if payment.provider_transaction_id and payment.provider_transaction_id != transaction_id:
            raise ConflictError("Payment already has a different provider transaction.", code="transaction_conflict")
        duplicate_txn = (
            Payment.objects.exclude(pk=payment.pk)
            .filter(provider=payment.provider, provider_transaction_id=transaction_id)
            .exists()
        )
        if duplicate_txn:
            raise ConflictError("This provider transaction is already used.", code="duplicate_provider_transaction")
        payment.provider_transaction_id = transaction_id

        existing_verified = (
            order.payments.exclude(pk=payment.pk)
            .filter(
                status__in=[
                    Payment.Status.VERIFIED,
                    Payment.Status.PARTIALLY_REFUNDED,
                    Payment.Status.REFUNDED,
                ]
            )
            .exists()
        )
        if existing_verified:
            transition_payment(
                payment=payment,
                to_status=Payment.Status.LATE_SUCCESS,
                reason="Duplicate payment for an already paid order.",
                actor=actor,
                request=request,
            )
            payment.save(update_fields=["provider_transaction_id", "updated_at"])
            _notify_late_payment(payment, order, "A duplicate successful payment was detected.")
            return payment, False, "duplicate_payment"

        paid = mark_order_paid(order=order, actor=actor, request=request)
        # mark_order_paid re-locks and mutates its own instance. Refresh the
        # outer instance so the decision below is based on the committed state,
        # not the stale pre-transition object.
        order.refresh_from_db(fields=["status", "paid_at", "ready_for_handover_at", "completed_at"])
        if paid and order.status in {Order.Status.PAID, Order.Status.READY_FOR_HANDOVER}:
            transition_payment(
                payment=payment,
                to_status=Payment.Status.VERIFIED,
                reason="Provider success verified server-to-server.",
                actor=actor,
                request=request,
            )
            payment.verified_at = timezone.now()
            payment.save(update_fields=["provider_transaction_id", "verified_at", "updated_at"])
            _capture_ledger(payment, order)
            return payment, True, "paid"
        if paid and order.status == Order.Status.COMPLETED:
            # Extremely late duplicate/state edge; treat as late success.
            transition_payment(
                payment=payment,
                to_status=Payment.Status.LATE_SUCCESS,
                reason="Order was already completed.",
                actor=actor,
                request=request,
            )
            payment.save(update_fields=["provider_transaction_id", "updated_at"])
            return payment, False, "already_completed"

        transition_payment(
            payment=payment,
            to_status=Payment.Status.LATE_SUCCESS,
            reason="Payment succeeded after order expiry/cancellation or outside the active payment window.",
            actor=actor,
            request=request,
        )
        payment.save(update_fields=["provider_transaction_id", "updated_at"])
        _notify_late_payment(
            payment,
            order,
            "Payment succeeded for an expired/cancelled order. The order was not revived.",
        )
        record_audit(
            actor=actor,
            action="payment.late_success",
            entity=payment,
            metadata={"order_id": str(order.pk)},
            request=request,
        )
        return payment, False, "late_success"


ACTIVE_PAYMENT_STATUSES = {
    Payment.Status.INITIATED,
    Payment.Status.INITIATION_UNKNOWN,
    Payment.Status.PENDING,
}


def _stage_payment(
    *, order: Order, actor, idempotency_key: str, provider_code: str, request=None
) -> tuple[Payment, bool]:
    """Phase 1: validate and commit an initiation intent without provider I/O."""

    with transaction.atomic():
        order = (
            Order.objects.select_for_update()
            .select_related("listing")
            .get(pk=order.pk)
        )
        existing = Payment.objects.filter(idempotency_key=idempotency_key).first()
        if existing:
            if existing.order_id != order.id or existing.initiated_by_id != actor.id:
                raise ConflictError(
                    "Idempotency key was already used for another operation.",
                    code="idempotency_key_conflict",
                )
            return existing, False
        if order.buyer_id != actor.id:
            raise PermissionDenied("Only the order buyer can initiate payment.")
        if order.status != Order.Status.AWAITING_PAYMENT:
            raise ConflictError("Order is not awaiting payment.", code="order_not_payable")
        now = timezone.now()
        if order.kind == Order.Kind.C2C:
            if not order.reservation_expires_at or order.reservation_expires_at <= now:
                raise ConflictError("Reservation has expired.", code="reservation_expired")
            if not order.listing or order.listing.status != "RESERVED":
                raise ConflictError("Listing is not reserved for this order.", code="listing_not_reserved")
        else:
            if order.quote_expires_at and order.quote_expires_at <= now:
                raise ConflictError("Sourcing quote has expired.", code="quote_expired")
        if Payment.objects.filter(order=order, status__in=ACTIVE_PAYMENT_STATUSES).exists():
            raise ConflictError(
                "An active payment already exists for this order.",
                code="active_payment_exists",
            )
        # The merchant reference is stable before the provider call. Adapters must
        # send it to the provider so an early callback can locate the payment even
        # if the finalization transaction fails.
        prefix = "sbx_pending" if provider_code == "sandbox" else "cb"
        payment = Payment.objects.create(
            order=order,
            provider=provider_code,
            provider_reference=f"{prefix}_{uuid.uuid4().hex}"[:120],
            amount_rial=order.total_amount_rial,
            currency="IRR",
            status=Payment.Status.INITIATED,
            idempotency_key=idempotency_key,
            initiated_by=actor,
        )
        _create_event(
            payment=payment,
            provider=provider_code,
            provider_event_id=f"init-start-{payment.pk}",
            event_type=PaymentEvent.Type.INITIATED,
            signature_verified=True,
            accepted=True,
            payload={"status": "INITIATED"},
        )
        record_audit(
            actor=actor,
            action="payment.initiation_staged",
            entity=payment,
            metadata={"order_id": str(order.pk), "amount_rial": payment.amount_rial},
            request=request,
        )
    return payment, True


def _finalize_provider_success(
    *, payment: Payment, provider_code: str, result, actor, request=None
) -> Payment:
    """Phase 3: persist provider success, tolerating an early callback."""

    with transaction.atomic():
        payment = Payment.objects.select_for_update().select_related("order").get(pk=payment.pk)
        if payment.status in {
            Payment.Status.VERIFIED,
            Payment.Status.PARTIALLY_REFUNDED,
            Payment.Status.REFUNDED,
            Payment.Status.LATE_SUCCESS,
        }:
            _create_event(
                payment=payment,
                provider=provider_code,
                provider_event_id=f"init-late-result-{payment.pk}",
                event_type=PaymentEvent.Type.INITIATED,
                signature_verified=True,
                accepted=True,
                payload={"status": payment.status, "outcome": "already_finalized"},
            )
            return payment
        if payment.status in {Payment.Status.FAILED, Payment.Status.CANCELLED}:
            _create_event(
                payment=payment,
                provider=provider_code,
                provider_event_id=f"init-rejected-result-{payment.pk}",
                event_type=PaymentEvent.Type.INITIATED,
                signature_verified=True,
                accepted=False,
                rejection_reason="payment_not_initiable",
                payload={"status": payment.status},
            )
            return payment
        if result.provider_reference:
            payment.provider_reference = result.provider_reference[:120]
        if result.checkout_url:
            payment.checkout_url = result.checkout_url[:500]
        transition_payment(
            payment=payment,
            to_status=Payment.Status.PENDING,
            reason="Provider checkout initiated.",
            actor=actor,
            request=request,
        )
        payment.save(update_fields=["provider_reference", "checkout_url", "updated_at"])
        _create_event(
            payment=payment,
            provider=provider_code,
            provider_event_id=f"init-{payment.pk}",
            event_type=PaymentEvent.Type.INITIATED,
            signature_verified=True,
            accepted=True,
            payload={"status": "PENDING"},
        )
        record_audit(
            actor=actor,
            action="payment.initiated",
            entity=payment,
            metadata={"amount_rial": payment.amount_rial},
            request=request,
        )
    return payment


def _finalize_provider_failure(
    *,
    payment: Payment,
    provider_code: str,
    unknown: bool,
    reason: str,
    actor,
    request=None,
) -> Payment:
    """Record an explicit failure or a timeout with an unknown outcome."""

    with transaction.atomic():
        payment = Payment.objects.select_for_update().get(pk=payment.pk)
        if payment.status not in {
            Payment.Status.INITIATED,
            Payment.Status.INITIATION_UNKNOWN,
        }:
            # An early callback or cancellation already decided the state.
            return payment
        target = (
            Payment.Status.INITIATION_UNKNOWN
            if unknown
            else Payment.Status.FAILED
        )
        transition_payment(
            payment=payment,
            to_status=target,
            reason=reason[:300],
            actor=actor,
            request=request,
        )
        _create_event(
            payment=payment,
            provider=provider_code,
            provider_event_id=f"init-{'unknown' if unknown else 'fail'}-{payment.pk}",
            event_type=PaymentEvent.Type.INITIATED,
            signature_verified=True,
            accepted=False,
            rejection_reason=("provider_init_unknown" if unknown else "provider_init_failed"),
            payload={"status": target},
        )
        record_audit(
            actor=actor,
            action=("payment.initiation_unknown" if unknown else "payment.initiation_failed"),
            entity=payment,
            metadata={"reason": reason[:300]},
            request=request,
        )
    return payment


def initiate_payment(
    *, order: Order, actor, idempotency_key: str, request=None
) -> Payment:
    if not idempotency_key or not IDEMPOTENCY_RE.match(idempotency_key):
        raise BusinessError(
            "A valid Idempotency-Key header (8-128 chars) is required.",
            code="idempotency_key_required",
        )
    if order.buyer_id != actor.id:
        raise PermissionDenied("Only the order buyer can initiate payment.")
    if order.kind == Order.Kind.C2C and order.listing_id:
        expire_listing_reservation(order.listing_id)

    provider = get_payment_provider()  # fail closed before touching money state

    try:
        payment, created = _stage_payment(
            order=order,
            actor=actor,
            idempotency_key=idempotency_key,
            provider_code=provider.code,
            request=request,
        )
    except IntegrityError as exc:
        existing = Payment.objects.filter(idempotency_key=idempotency_key).first()
        if existing:
            return existing
        raise ConflictError("Could not initiate payment.", code="payment_conflict") from exc
    if not created:
        return payment

    # No database transaction or row lock is held across this external call.
    try:
        result = provider.initiate(payment)
    except OSError as exc:
        # TimeoutError, ConnectionError and most HTTP-client network errors are
        # OSError subclasses. The request may have reached the provider, so the
        # outcome is unknown rather than a definite failure.
        _finalize_provider_failure(
            payment=payment,
            provider_code=provider.code,
            unknown=True,
            reason="Provider initiation had a network error; outcome is unknown.",
            actor=actor,
            request=request,
        )
        raise ProviderError(
            "Payment provider timed out; the outcome must be reconciled.",
            code="payment_initiation_unknown",
        ) from exc
    except Exception as exc:  # provider contract boundary
        _finalize_provider_failure(
            payment=payment,
            provider_code=provider.code,
            unknown=False,
            reason="Provider initiation failed.",
            actor=actor,
            request=request,
        )
        raise ProviderError("Payment provider initiation failed.", code="payment_init_failed") from exc

    if str(result.status or "").upper() in {"FAILED", "DECLINED", "ERROR"}:
        _finalize_provider_failure(
            payment=payment,
            provider_code=provider.code,
            unknown=False,
            reason=f"Provider returned {result.status}.",
            actor=actor,
            request=request,
        )
        raise ProviderError("Payment provider rejected initiation.", code="payment_init_failed")

    # A database failure here must not hide the fact that the provider may have
    # created a checkout. The committed INITIATED intent keeps its stable
    # merchant reference so a webhook or admin verification can reconcile it.
    try:
        return _finalize_provider_success(
            payment=payment,
            provider_code=provider.code,
            result=result,
            actor=actor,
            request=request,
        )
    except Exception as exc:
        logger.exception(
            "Payment %s was accepted by the provider but local finalization failed; "
            "leaving the intent for reconciliation.",
            payment.pk,
        )
        raise ProviderError(
            "Payment provider accepted the request but local finalization failed; "
            "the payment must be reconciled.",
            code="payment_initiation_unknown",
        ) from exc


def handle_webhook(
    *,
    provider_code: str,
    raw_body: bytes,
    signature: str,
    payload_data: dict,
    occurred_at,
    request=None,
) -> tuple[Payment, bool]:
    provider: PaymentProvider = get_payment_provider(code=provider_code)
    if not provider.verify_webhook(raw_body, signature):
        record_audit(
            actor=None,
            action="payment.webhook_signature_rejected",
            entity_type="PaymentWebhook",
            entity_id=provider_code,
            metadata={"provider": provider_code},
            request=request,
        )
        raise BusinessError("Invalid webhook signature.", code="invalid_webhook_signature")
    if isinstance(provider, SandboxPaymentProvider) and not provider.is_timestamp_fresh(occurred_at):
        raise BusinessError("Webhook timestamp is outside the allowed window.", code="stale_webhook")

    event_id = payload_data["event_id"]
    existing_event = PaymentEvent.objects.filter(
        provider=provider_code, provider_event_id=event_id
    ).first()
    if existing_event:
        return existing_event.payment, True

    payment = Payment.objects.filter(
        provider=provider_code, provider_reference=payload_data["provider_reference"]
    ).first()
    if payment is None:
        raise BusinessError("Unknown payment reference.", code="unknown_payment_reference")

    safe_payload = {
        "status": payload_data.get("status"),
        "amount_rial": payload_data.get("amount_rial"),
        "currency": payload_data.get("currency"),
        "provider_transaction_id": payload_data.get("provider_transaction_id"),
    }
    if int(payload_data["amount_rial"]) != int(payment.amount_rial):
        _create_event(
            payment=payment,
            provider=provider_code,
            provider_event_id=event_id,
            event_type=PaymentEvent.Type.WEBHOOK,
            signature_verified=True,
            accepted=False,
            rejection_reason="amount_mismatch",
            payload=safe_payload,
        )
        record_audit(
            actor=None,
            action="payment.amount_mismatch",
            entity=payment,
            metadata={"event_id": event_id},
            request=request,
        )
        raise BusinessError("Webhook amount does not match the server-side payment.", code="amount_mismatch")
    if payload_data.get("currency", "IRR") != payment.currency:
        _create_event(
            payment=payment,
            provider=provider_code,
            provider_event_id=event_id,
            event_type=PaymentEvent.Type.WEBHOOK,
            signature_verified=True,
            accepted=False,
            rejection_reason="currency_mismatch",
            payload=safe_payload,
        )
        raise BusinessError("Webhook currency does not match the payment.", code="currency_mismatch")
    duplicate_txn = (
        Payment.objects.exclude(pk=payment.pk)
        .filter(
            provider=provider_code,
            provider_transaction_id=payload_data.get("provider_transaction_id", ""),
        )
        .exists()
    )
    if duplicate_txn:
        _create_event(
            payment=payment,
            provider=provider_code,
            provider_event_id=event_id,
            event_type=PaymentEvent.Type.WEBHOOK,
            signature_verified=True,
            accepted=False,
            rejection_reason="duplicate_provider_transaction",
            payload=safe_payload,
        )
        raise ConflictError(
            "Provider transaction id is already linked to another payment.",
            code="duplicate_provider_transaction",
        )

    verification = provider.verify(
        payment,
        provider_reference=payload_data["provider_reference"],
        amount_rial=int(payload_data["amount_rial"]),
    )
    if not verification.success:
        _create_event(
            payment=payment,
            provider=provider_code,
            provider_event_id=event_id,
            event_type=PaymentEvent.Type.WEBHOOK,
            signature_verified=True,
            accepted=False,
            rejection_reason=verification.message or "provider_verification_failed",
            payload=safe_payload,
        )
        raise BusinessError(
            "Payment could not be verified server-to-server.", code="payment_verification_failed"
        )

    payment, paid, outcome = apply_successful_payment(
        payment=payment,
        provider_transaction_id=payload_data.get("provider_transaction_id")
        or verification.provider_transaction_id,
        provider_reference=payload_data["provider_reference"],
        actor=None,
        request=request,
    )
    _create_event(
        payment=payment,
        provider=provider_code,
        provider_event_id=event_id,
        event_type=PaymentEvent.Type.WEBHOOK,
        signature_verified=True,
        accepted=True,
        payload={**safe_payload, "outcome": outcome},
    )
    return payment, False


def handle_failed_webhook(
    *,
    provider_code: str,
    raw_body: bytes,
    signature: str,
    payload_data: dict,
    occurred_at,
    request=None,
) -> tuple[Payment, bool]:
    """Record an authenticated non-success callback without touching order state."""

    provider: PaymentProvider = get_payment_provider(code=provider_code)
    if not provider.verify_webhook(raw_body, signature):
        raise BusinessError("Invalid webhook signature.", code="invalid_webhook_signature")
    if isinstance(provider, SandboxPaymentProvider) and not provider.is_timestamp_fresh(occurred_at):
        raise BusinessError("Webhook timestamp is outside the allowed window.", code="stale_webhook")
    event_id = payload_data["event_id"]
    existing_event = PaymentEvent.objects.filter(
        provider=provider_code, provider_event_id=event_id
    ).first()
    if existing_event:
        return existing_event.payment, True
    payment = Payment.objects.filter(
        provider=provider_code, provider_reference=payload_data["provider_reference"]
    ).first()
    if payment is None:
        raise BusinessError("Unknown payment reference.", code="unknown_payment_reference")
    safe_payload = {
        "status": payload_data.get("status"),
        "amount_rial": payload_data.get("amount_rial"),
        "currency": payload_data.get("currency"),
    }
    if int(payload_data["amount_rial"]) != int(payment.amount_rial):
        _create_event(
            payment=payment,
            provider=provider_code,
            provider_event_id=event_id,
            event_type=PaymentEvent.Type.WEBHOOK,
            signature_verified=True,
            accepted=False,
            rejection_reason="amount_mismatch",
            payload=safe_payload,
        )
        raise BusinessError("Webhook amount does not match the payment.", code="amount_mismatch")
    _create_event(
        payment=payment,
        provider=provider_code,
        provider_event_id=event_id,
        event_type=PaymentEvent.Type.WEBHOOK,
        signature_verified=True,
        accepted=True,
        payload=safe_payload,
    )
    with transaction.atomic():
        payment = Payment.objects.select_for_update().get(pk=payment.pk)
        if payment.status in {
            Payment.Status.INITIATED,
            Payment.Status.INITIATION_UNKNOWN,
            Payment.Status.PENDING,
        }:
            transition_payment(
                payment=payment,
                to_status=Payment.Status.FAILED,
                reason=str(payload_data.get("failure_reason") or "Provider reported failure.")[:300],
                actor=None,
                request=request,
            )
    return payment, False


def verify_payment_server_side(*, payment: Payment, actor, request=None) -> Payment:
    provider = get_payment_provider(code=payment.provider)
    result = provider.verify(
        payment,
        provider_reference=payment.provider_reference,
        amount_rial=payment.amount_rial,
    )
    if not result.success:
        transition_payment(
            payment=payment,
            to_status=Payment.Status.FAILED,
            reason=result.message or "verification_failed",
            actor=actor,
            request=request,
        )
        _create_event(
            payment=payment,
            provider=provider.code,
            provider_event_id=f"verify-fail-{uuid.uuid4().hex}",
            event_type=PaymentEvent.Type.VERIFY,
            signature_verified=True,
            accepted=False,
            rejection_reason=result.message or "verification_failed",
            payload={"status": "FAILED"},
        )
        return payment
    payment, paid, outcome = apply_successful_payment(
        payment=payment,
        provider_transaction_id=result.provider_transaction_id,
        provider_reference=payment.provider_reference,
        actor=actor,
        request=request,
    )
    _create_event(
        payment=payment,
        provider=provider.code,
        provider_event_id=f"verify-{uuid.uuid4().hex}",
        event_type=PaymentEvent.Type.VERIFY,
        signature_verified=True,
        accepted=True,
        payload={"status": payment.status, "outcome": outcome},
    )
    return payment
