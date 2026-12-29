"""Payment provider contract.

No payment provider has been approved for CampusBook. Implementations must not
claim escrow, split-payment, or settlement capabilities unless contractually
verified. The production factory is fail-closed.
"""

from __future__ import annotations

from abc import ABC, abstractmethod
from dataclasses import dataclass


@dataclass(frozen=True)
class InitiationResult:
    provider_reference: str
    checkout_url: str
    status: str = "PENDING"


@dataclass(frozen=True)
class VerificationResult:
    success: bool
    amount_rial: int | None = None
    provider_transaction_id: str = ""
    message: str = ""


@dataclass(frozen=True)
class RefundResult:
    success: bool
    provider_refund_id: str = ""
    message: str = ""


class PaymentProvider(ABC):
    code: str

    @abstractmethod
    def initiate(self, payment) -> InitiationResult:
        raise NotImplementedError

    @abstractmethod
    def verify(self, payment, *, provider_reference: str, amount_rial: int) -> VerificationResult:
        raise NotImplementedError

    @abstractmethod
    def refund(self, payment, refund) -> RefundResult:
        raise NotImplementedError

    @abstractmethod
    def verify_webhook(self, raw_body: bytes, signature: str) -> bool:
        raise NotImplementedError
