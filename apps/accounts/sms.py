"""SMS provider boundary.

No real SMS provider has been selected. The console provider is a local/test
stub and never logs OTP plaintext. Production fails closed with
``ProviderDisabled`` unless a real provider adapter is implemented and enabled.
"""

from __future__ import annotations

from abc import ABC, abstractmethod

from django.conf import settings

from common.exceptions import ProviderDisabled


class SMSProvider(ABC):
    @abstractmethod
    def send_otp(self, phone: str, code: str, purpose: str) -> None:
        raise NotImplementedError


class DisabledSMSProvider(SMSProvider):
    def send_otp(self, phone: str, code: str, purpose: str) -> None:
        raise ProviderDisabled(
            "SMS delivery is disabled until a real SMS provider is configured.",
            code="sms_provider_disabled",
        )


class ConsoleSMSProvider(SMSProvider):
    """Local/test stub. Deliberately does not print or log the OTP."""

    def send_otp(self, phone: str, code: str, purpose: str) -> None:
        return None


def get_sms_provider() -> SMSProvider:
    if not settings.SMS_PROVIDER_ENABLED:
        return DisabledSMSProvider()
    if settings.SMS_PROVIDER == "console":
        if not settings.ALLOW_SANDBOX_PROVIDERS:
            return DisabledSMSProvider()
        return ConsoleSMSProvider()
    # No approved provider exists. Any unknown value is fail-closed.
    return DisabledSMSProvider()
