"""Payments and immutable provider events.

Payment status is independent from order status. A successful payment for an
expired/cancelled order becomes LATE_SUCCESS and never revives the order.
"""

from __future__ import annotations

import uuid

from django.conf import settings
from django.core.validators import MinValueValidator
from django.db import models
from django.db.models import Q

from common.models import ImmutableModel, TimeStampedModel, UUIDModel


class Payment(UUIDModel, TimeStampedModel):
    class Status(models.TextChoices):
        INITIATED = "INITIATED", "Initiated"
        INITIATION_UNKNOWN = "INITIATION_UNKNOWN", "Provider outcome unknown"
        PENDING = "PENDING", "Pending"
        VERIFIED = "VERIFIED", "Verified"
        FAILED = "FAILED", "Failed"
        CANCELLED = "CANCELLED", "Cancelled"
        LATE_SUCCESS = "LATE_SUCCESS", "Late / orphan success"
        REFUND_PENDING = "REFUND_PENDING", "Refund pending"
        PARTIALLY_REFUNDED = "PARTIALLY_REFUNDED", "Partially refunded"
        REFUNDED = "REFUNDED", "Refunded"

    order = models.ForeignKey(
        "orders.Order", on_delete=models.PROTECT, related_name="payments"
    )
    provider = models.CharField(max_length=40)
    provider_reference = models.CharField(max_length=120, db_index=True)
    provider_transaction_id = models.CharField(max_length=160, blank=True)
    amount_rial = models.PositiveBigIntegerField(validators=[MinValueValidator(1)])
    currency = models.CharField(max_length=3, default="IRR")
    status = models.CharField(max_length=20, choices=Status.choices, default=Status.INITIATED)
    idempotency_key = models.CharField(max_length=128, unique=True)
    checkout_url = models.URLField(max_length=500, blank=True)
    failure_reason = models.CharField(max_length=300, blank=True)
    initiated_by = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.PROTECT,
        related_name="initiated_payments",
    )
    verified_at = models.DateTimeField(null=True, blank=True)
    failed_at = models.DateTimeField(null=True, blank=True)
    late_success_at = models.DateTimeField(null=True, blank=True)
    refunded_amount_rial = models.PositiveBigIntegerField(default=0)

    class Meta:
        ordering = ["-created_at"]
        indexes = [
            models.Index(fields=["order", "status"], name="payment_order_status_idx"),
            models.Index(fields=["status", "created_at"], name="payment_status_idx"),
            models.Index(fields=["provider", "provider_transaction_id"], name="payment_txn_idx"),
        ]
        constraints = [
            models.UniqueConstraint(
                fields=["provider", "provider_transaction_id"],
                condition=~Q(provider_transaction_id=""),
                name="uniq_provider_transaction_id",
            ),
            models.UniqueConstraint(
                fields=["order"],
                condition=Q(status__in=["INITIATED", "INITIATION_UNKNOWN", "PENDING"]),
                name="uniq_active_payment_per_order",
            ),
            models.CheckConstraint(
                condition=Q(amount_rial__gt=0), name="payment_amount_positive"
            ),
            models.CheckConstraint(
                condition=Q(refunded_amount_rial__lte=models.F("amount_rial")),
                name="payment_refunded_lte_amount",
            ),
        ]

    def __str__(self) -> str:
        return f"payment {self.pk} ({self.status})"


class PaymentEvent(ImmutableModel):
    class Type(models.TextChoices):
        INITIATED = "INITIATED", "Initiated"
        WEBHOOK = "WEBHOOK", "Webhook"
        VERIFY = "VERIFY", "Server verification"
        STATE_CHANGE = "STATE_CHANGE", "State change"
        REFUND = "REFUND", "Refund"

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    payment = models.ForeignKey(Payment, on_delete=models.PROTECT, related_name="events")
    provider = models.CharField(max_length=40)
    provider_event_id = models.CharField(max_length=120, blank=True)
    event_type = models.CharField(max_length=20, choices=Type.choices)
    signature_verified = models.BooleanField(default=False)
    accepted = models.BooleanField(default=True)
    rejection_reason = models.CharField(max_length=300, blank=True)
    payment_status_after = models.CharField(max_length=20, blank=True)
    payload = models.JSONField(default=dict, blank=True)
    created_at = models.DateTimeField(auto_now_add=True, db_index=True)

    class Meta:
        ordering = ["created_at"]
        constraints = [
            models.UniqueConstraint(
                fields=["provider", "provider_event_id"],
                condition=~Q(provider_event_id=""),
                name="uniq_provider_webhook_event",
            )
        ]
        indexes = [models.Index(fields=["payment", "created_at"], name="payment_event_idx")]

    def __str__(self) -> str:
        return f"payment event {self.pk} ({self.event_type})"
