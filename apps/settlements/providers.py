"""Payout provider boundary. No real payout provider is approved.

Production is fail-closed. The sandbox adapter only confirms via an explicit
administrator action in local/test.
"""

from __future__ import annotations

from abc import ABC, abstractmethod
from dataclasses import dataclass

from django.conf import settings

from common.exceptions import ProviderDisabled


@dataclass(frozen=True)
class PayoutResult:
    success: bool
    provider_reference: str = ""
    message: str = ""


class PayoutProvider(ABC):
    code: str

    @abstractmethod
    def payout(self, payout) -> PayoutResult:
        raise NotImplementedError


class DisabledPayoutProvider(PayoutProvider):
    code = "disabled"

    def payout(self, payout) -> PayoutResult:
        raise ProviderDisabled(
            "Seller payout is disabled until an approved payout provider is configured.",
            code="payout_provider_disabled",
        )


class SandboxPayoutProvider(PayoutProvider):
    code = "payout-sandbox"

    def payout(self, payout) -> PayoutResult:
        return PayoutResult(
            success=True,
            provider_reference=f"payoutsbx_{payout.pk}",
            message="Sandbox payout confirmed. Not a real bank transfer.",
        )


def get_payout_provider() -> PayoutProvider:
    mode = settings.PAYOUT_PROVIDER_MODE
    if mode == "sandbox":
        if not settings.ALLOW_SANDBOX_PROVIDERS:
            return DisabledPayoutProvider()
        return SandboxPayoutProvider()
    return DisabledPayoutProvider()
