"""Bank ownership verification provider boundary.

No bank/provider has been approved. Production is fail-closed; the sandbox
adapter is local/test only and never changes an account to VERIFIED.
"""

from __future__ import annotations

from abc import ABC, abstractmethod
from dataclasses import asdict, dataclass

from django.conf import settings

from common.exceptions import ProviderDisabled


@dataclass(frozen=True)
class BankVerificationResult:
    success: bool
    status: str
    provider_reference: str = ""
    message: str = ""
    response_summary: dict | None = None


class BankVerificationProvider(ABC):
    code: str

    @abstractmethod
    def verify_ownership(self, account, holder_name: str) -> BankVerificationResult:
        raise NotImplementedError


class DisabledBankVerificationProvider(BankVerificationProvider):
    code = "disabled"

    def verify_ownership(self, account, holder_name: str) -> BankVerificationResult:
        raise ProviderDisabled(
            "Bank ownership verification is disabled until an approved provider is configured.",
            code="bank_provider_disabled",
        )


class SandboxBankVerificationProvider(BankVerificationProvider):
    """Deterministic sandbox: even last digit succeeds, odd fails."""

    code = "bank-sandbox"

    def verify_ownership(self, account, holder_name: str) -> BankVerificationResult:
        last = account.iban_plaintext[-1:] or "0"
        success = last.isdigit() and int(last) % 2 == 0
        return BankVerificationResult(
            success=success,
            status="SUCCESS" if success else "FAILED",
            provider_reference=f"banksbx_{account.pk}",
            message=(
                "Sandbox ownership match."
                if success
                else "Sandbox ownership mismatch. Provider failure is never verification."
            ),
            response_summary={"sandbox": True, "matched": success},
        )


def get_bank_verification_provider() -> BankVerificationProvider:
    mode = settings.BANK_VERIFICATION_PROVIDER_MODE
    if mode == "sandbox":
        if not settings.ALLOW_SANDBOX_PROVIDERS:
            return DisabledBankVerificationProvider()
        return SandboxBankVerificationProvider()
    return DisabledBankVerificationProvider()


def result_summary(result: BankVerificationResult) -> dict:
    data = asdict(result)
    data.pop("response_summary", None)
    return data
