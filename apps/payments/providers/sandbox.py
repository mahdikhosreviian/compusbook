"""Sandbox payment provider for local/test only.

This adapter is intentionally not a real gateway and never claims escrow. It is
disabled in production by settings and the factory.
"""

from __future__ import annotations

import hashlib
import hmac
import secrets
from datetime import timedelta

from django.conf import settings
from django.utils import timezone

from common.exceptions import ProviderDisabled

from .base import InitiationResult, PaymentProvider, RefundResult, VerificationResult


class SandboxPaymentProvider(PaymentProvider):
    code = "sandbox"

    def __init__(self):
        if not settings.ALLOW_SANDBOX_PROVIDERS:
            raise ProviderDisabled("Sandbox payment provider is disabled.")
        if not settings.PAYMENT_SANDBOX_SECRET:
            raise ProviderDisabled(
                "Sandbox webhook secret is not configured.",
                code="sandbox_not_configured",
            )

    def initiate(self, payment) -> InitiationResult:
        # Reuse the merchant reference that was committed before this external
        # call. An early webhook can therefore find the payment even if the
        # finalization transaction has not run yet.
        reference = payment.provider_reference or f"sbx_{secrets.token_urlsafe(18)}"
        return InitiationResult(
            provider_reference=reference,
            checkout_url=f"https://sandbox.invalid/checkout/{reference}",
            status="PENDING",
        )

    def verify(self, payment, *, provider_reference: str, amount_rial: int) -> VerificationResult:
        if not provider_reference.startswith("sbx_"):
            return VerificationResult(False, message="Unknown sandbox reference.")
        if int(amount_rial) != int(payment.amount_rial):
            return VerificationResult(False, amount_rial=amount_rial, message="Amount mismatch.")
        return VerificationResult(
            True,
            amount_rial=amount_rial,
            provider_transaction_id=f"sbxtxn_{provider_reference.removeprefix('sbx_')}",
            message="Sandbox verification succeeded.",
        )

    def refund(self, payment, refund) -> RefundResult:
        return RefundResult(
            success=True,
            provider_refund_id=f"sbxref_{secrets.token_urlsafe(18)}",
            message="Sandbox refund succeeded.",
        )

    def verify_webhook(self, raw_body: bytes, signature: str) -> bool:
        if not signature:
            return False
        signature = signature.removeprefix("sha256=").strip()
        expected = hmac.new(
            settings.PAYMENT_SANDBOX_SECRET.encode("utf-8"),
            raw_body,
            hashlib.sha256,
        ).hexdigest()
        return hmac.compare_digest(expected, signature)

    @staticmethod
    def sign(raw_body: bytes) -> str:
        return hmac.new(
            settings.PAYMENT_SANDBOX_SECRET.encode("utf-8"), raw_body, hashlib.sha256
        ).hexdigest()

    @staticmethod
    def is_timestamp_fresh(occurred_at) -> bool:
        tolerance = timedelta(seconds=settings.PAYMENT_SANDBOX_WEBHOOK_TOLERANCE_SECONDS)
        return abs(timezone.now() - occurred_at) <= tolerance
