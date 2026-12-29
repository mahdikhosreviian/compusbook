"""Provider factory. Production is fail-closed until an approved adapter exists."""

from __future__ import annotations

from django.conf import settings

from common.exceptions import ProviderDisabled

from .base import PaymentProvider
from .sandbox import SandboxPaymentProvider


def get_payment_provider(*, code: str | None = None) -> PaymentProvider:
    mode = settings.PAYMENT_PROVIDER_MODE
    if mode == "sandbox":
        if not settings.ALLOW_SANDBOX_PROVIDERS:
            raise ProviderDisabled("Sandbox providers are not allowed in this environment.")
        if code and code != "sandbox":
            raise ProviderDisabled("Unknown payment provider.")
        return SandboxPaymentProvider()
    # "disabled" and every unknown/real mode without an approved adapter.
    raise ProviderDisabled(
        "Payment provider is not enabled. A contractually approved provider adapter is required.",
        code="payment_provider_disabled",
    )
