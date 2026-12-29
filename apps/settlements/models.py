"""Daily seller settlement batches and payout snapshots.

A daily batch only stages eligible seller shares. "Daily" does not promise a
same-day bank credit. A payout becomes PAID only with a valid provider/bank
confirmation; without an approved payout provider production fails closed.
"""

from __future__ import annotations

import uuid

from django.conf import settings
from django.db import models
from django.db.models import Q

from common.models import ImmutableModel, TimeStampedModel, UUIDModel


class SettlementBatch(UUIDModel, TimeStampedModel):
    class Status(models.TextChoices):
        DRAFT = "DRAFT", "Draft / collecting eligible orders"
        PROCESSING = "PROCESSING", "Processing"
        COMPLETED = "COMPLETED", "Completed"
        FAILED = "FAILED", "Failed"

    batch_date = models.DateField(unique=True)
    status = models.CharField(max_length=12, choices=Status.choices, default=Status.DRAFT)
    total_amount_rial = models.PositiveBigIntegerField(default=0)
    payout_count = models.PositiveIntegerField(default=0)
    created_by = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name="created_settlement_batches",
    )
    run_at = models.DateTimeField(null=True, blank=True)
    completed_at = models.DateTimeField(null=True, blank=True)
    notes = models.TextField(blank=True)

    class Meta:
        ordering = ["-batch_date"]
        indexes = [models.Index(fields=["status", "batch_date"], name="settlement_batch_status_idx")]

    def __str__(self) -> str:
        return f"settlement batch {self.batch_date} ({self.status})"


class SellerPayout(UUIDModel, TimeStampedModel):
    class Status(models.TextChoices):
        NOT_ELIGIBLE = "NOT_ELIGIBLE", "Not eligible"
        ELIGIBLE = "ELIGIBLE", "Eligible"
        ON_HOLD = "ON_HOLD", "On hold"
        BATCHED = "BATCHED", "Batched"
        PROCESSING = "PROCESSING", "Processing at provider"
        PAID = "PAID", "Paid with confirmation"
        FAILED = "FAILED", "Failed"
        REVERSED = "REVERSED", "Reversed"

    batch = models.ForeignKey(
        SettlementBatch, on_delete=models.PROTECT, related_name="payouts"
    )
    seller = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.PROTECT,
        related_name="seller_payouts",
    )
    order = models.OneToOneField(
        "orders.Order", on_delete=models.PROTECT, related_name="seller_payout"
    )
    amount_rial = models.PositiveBigIntegerField()
    commission_rial = models.PositiveBigIntegerField()
    bank_account = models.ForeignKey(
        "bank_accounts.SellerPayoutAccount",
        on_delete=models.PROTECT,
        related_name="payouts",
    )
    # Destination snapshot. Changing the current bank account never mutates this.
    bank_account_holder_snapshot = models.CharField(max_length=180)
    iban_masked_snapshot = models.CharField(max_length=32)
    bank_name_snapshot = models.CharField(max_length=120, blank=True)
    status = models.CharField(max_length=16, choices=Status.choices, default=Status.BATCHED)
    idempotency_key = models.CharField(max_length=160, unique=True)
    provider = models.CharField(max_length=40, blank=True)
    provider_reference = models.CharField(max_length=160, blank=True)
    paid_at = models.DateTimeField(null=True, blank=True)
    failed_at = models.DateTimeField(null=True, blank=True)
    failure_reason = models.CharField(max_length=300, blank=True)
    hold_reason = models.CharField(max_length=300, blank=True)
    ledger_entry = models.ForeignKey(
        "ledger.JournalEntry",
        on_delete=models.PROTECT,
        null=True,
        blank=True,
        related_name="payouts",
    )

    class Meta:
        ordering = ["-created_at"]
        indexes = [
            models.Index(fields=["batch", "status"], name="payout_batch_status_idx"),
            models.Index(fields=["seller", "status"], name="payout_seller_status_idx"),
            models.Index(fields=["status", "created_at"], name="payout_status_idx"),
        ]
        constraints = [
            models.CheckConstraint(condition=Q(amount_rial__gte=0), name="payout_amount_nonnegative"),
            models.UniqueConstraint(fields=["order"], name="uniq_payout_per_order"),
        ]

    def __str__(self) -> str:
        return f"payout {self.pk} ({self.status})"


class SettlementHold(TimeStampedModel):
    """Generic settlement blocker from disputes or reconciliation."""

    order = models.ForeignKey(
        "orders.Order",
        on_delete=models.PROTECT,
        null=True,
        blank=True,
        related_name="settlement_holds",
    )
    seller = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.PROTECT,
        null=True,
        blank=True,
        related_name="settlement_holds",
    )
    source_type = models.CharField(max_length=40)
    source_id = models.CharField(max_length=80)
    reason = models.CharField(max_length=300)
    is_active = models.BooleanField(default=True, db_index=True)
    created_by = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name="created_settlement_holds",
    )
    released_at = models.DateTimeField(null=True, blank=True)
    released_by = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name="released_settlement_holds",
    )
    release_note = models.TextField(blank=True)

    class Meta:
        ordering = ["-created_at"]
        constraints = [
            models.UniqueConstraint(
                fields=["source_type", "source_id"],
                condition=Q(is_active=True),
                name="uniq_active_hold_per_source",
            )
        ]
        indexes = [
            models.Index(fields=["order", "is_active"], name="hold_order_active_idx"),
            models.Index(fields=["seller", "is_active"], name="hold_seller_active_idx"),
        ]

    def __str__(self) -> str:
        return f"hold {self.pk} ({self.source_type}:{self.source_id})"


class PayoutEvent(ImmutableModel):
    class Type(models.TextChoices):
        BATCHED = "BATCHED", "Batched"
        PROCESSING = "PROCESSING", "Processing"
        PAID = "PAID", "Paid"
        FAILED = "FAILED", "Failed"
        HOLD = "HOLD", "Hold"
        HOLD_RELEASED = "HOLD_RELEASED", "Hold released"
        REVERSED = "REVERSED", "Reversed"

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    payout = models.ForeignKey(SellerPayout, on_delete=models.PROTECT, related_name="events")
    event_type = models.CharField(max_length=20, choices=Type.choices)
    actor = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name="payout_events",
    )
    note = models.TextField(blank=True)
    metadata = models.JSONField(default=dict, blank=True)
    created_at = models.DateTimeField(auto_now_add=True, db_index=True)

    class Meta:
        ordering = ["created_at"]
        indexes = [models.Index(fields=["payout", "created_at"], name="payout_event_idx")]

    def __str__(self) -> str:
        return f"{self.event_type} on payout {self.payout_id}"
