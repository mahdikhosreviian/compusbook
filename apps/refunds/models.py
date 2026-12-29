"""Refund requests and provider refund settlement.

Refund methods:
- ORIGINAL_PAYMENT is the only MVP method.
- STORE_CREDIT exists in the data model for a future decision but is disabled.

A refund is always tied to exactly one successful payment. Full and partial
amounts are supported; the cumulative refunded amount can never exceed the
captured payment amount.
"""

from __future__ import annotations

from django.conf import settings
from django.core.validators import MinValueValidator
from django.db import models
from django.db.models import Q

from common.models import TimeStampedModel, UUIDModel


class Refund(UUIDModel, TimeStampedModel):
    class Method(models.TextChoices):
        ORIGINAL_PAYMENT = "ORIGINAL_PAYMENT", "Back to original payment method"
        STORE_CREDIT = "STORE_CREDIT", "Store credit (disabled in MVP)"

    class Status(models.TextChoices):
        REQUESTED = "REQUESTED", "Requested"
        ADMIN_APPROVED = "ADMIN_APPROVED", "Approved by admin; provider pending"
        ADMIN_REJECTED = "ADMIN_REJECTED", "Rejected by admin"
        PROCESSING = "PROCESSING", "Provider processing"
        COMPLETED = "COMPLETED", "Completed"
        FAILED = "FAILED", "Provider failed"
        CANCELLED = "CANCELLED", "Cancelled"

    class Origin(models.TextChoices):
        BUYER_REQUEST = "BUYER_REQUEST", "Buyer request"
        CANCELLATION = "CANCELLATION", "Approved cancellation"
        DISPUTE = "DISPUTE", "Dispute resolution"
        SUPPLY_FAILURE = "SUPPLY_FAILURE", "Supplier could not supply"
        ADMIN = "ADMIN", "Admin adjustment"

    payment = models.ForeignKey(
        "payments.Payment", on_delete=models.PROTECT, related_name="refunds"
    )
    order = models.ForeignKey(
        "orders.Order", on_delete=models.PROTECT, related_name="refunds"
    )
    requested_by = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name="refund_requests",
    )
    origin = models.CharField(max_length=20, choices=Origin.choices, default=Origin.BUYER_REQUEST)
    amount_rial = models.PositiveBigIntegerField(validators=[MinValueValidator(1)])
    reason = models.TextField()
    method = models.CharField(max_length=24, choices=Method.choices, default=Method.ORIGINAL_PAYMENT)
    status = models.CharField(max_length=20, choices=Status.choices, default=Status.REQUESTED)
    idempotency_key = models.CharField(max_length=160, unique=True)
    decided_by = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name="decided_refunds",
    )
    decided_at = models.DateTimeField(null=True, blank=True)
    decision_note = models.TextField(blank=True)
    provider_refund_id = models.CharField(max_length=160, blank=True)
    processed_at = models.DateTimeField(null=True, blank=True)
    failed_at = models.DateTimeField(null=True, blank=True)
    failure_reason = models.CharField(max_length=300, blank=True)
    ledger_entry = models.ForeignKey(
        "ledger.JournalEntry",
        on_delete=models.PROTECT,
        null=True,
        blank=True,
        related_name="refunds",
    )
    metadata = models.JSONField(default=dict, blank=True)

    class Meta:
        ordering = ["-created_at"]
        indexes = [
            models.Index(fields=["order", "status"], name="refund_order_status_idx"),
            models.Index(fields=["payment", "status"], name="refund_payment_status_idx"),
            models.Index(fields=["status", "created_at"], name="refund_status_idx"),
        ]
        constraints = [
            models.CheckConstraint(
                condition=Q(amount_rial__gt=0), name="refund_amount_positive"
            ),
            models.CheckConstraint(
                condition=Q(method="ORIGINAL_PAYMENT") | Q(status__in=["REQUESTED", "ADMIN_REJECTED", "CANCELLED"]),
                name="refund_store_credit_inactive_mvp",
            ),
        ]

    @property
    def is_full_refund_for_payment(self) -> bool:
        return int(self.amount_rial) >= int(self.payment.amount_rial)

    def __str__(self) -> str:
        return f"refund {self.pk} ({self.status})"
