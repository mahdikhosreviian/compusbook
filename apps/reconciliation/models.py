"""Provider/bank statement import, matching and discrepancy workflow.

External statement rows are append-only. A reconciliation item records the
matching decision. Unknown transactions are never attached to an order
automatically. Discrepancies are separate, audited cases and may create a
settlement hold.
"""

from __future__ import annotations

import uuid

from django.conf import settings
from django.db import models
from django.db.models import Q

from common.models import ImmutableModel, TimeStampedModel, UUIDModel


class ReconciliationBatch(UUIDModel, TimeStampedModel):
    class Status(models.TextChoices):
        OPEN = "OPEN", "Open"
        RUNNING = "RUNNING", "Running"
        COMPLETED = "COMPLETED", "Completed"
        FAILED = "FAILED", "Failed"

    provider = models.CharField(max_length=40)
    batch_date = models.DateField()
    status = models.CharField(max_length=12, choices=Status.choices, default=Status.OPEN)
    source = models.CharField(max_length=40, default="API_IMPORT")
    source_file_name = models.CharField(max_length=180, blank=True)
    imported_count = models.PositiveIntegerField(default=0)
    matched_count = models.PositiveIntegerField(default=0)
    discrepancy_count = models.PositiveIntegerField(default=0)
    external_total_rial = models.BigIntegerField(default=0)
    created_by = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name="created_reconciliation_batches",
    )
    run_at = models.DateTimeField(null=True, blank=True)
    notes = models.TextField(blank=True)

    class Meta:
        ordering = ["-batch_date", "-created_at"]
        constraints = [
            models.UniqueConstraint(fields=["provider", "batch_date"], name="uniq_recon_batch_provider_day")
        ]
        indexes = [models.Index(fields=["status", "batch_date"], name="recon_batch_status_idx")]

    def __str__(self) -> str:
        return f"reconciliation {self.provider} {self.batch_date}"


class ExternalTransaction(ImmutableModel):
    class Type(models.TextChoices):
        PAYMENT = "PAYMENT", "Payment"
        REFUND = "REFUND", "Refund"
        PAYOUT = "PAYOUT", "Payout"

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    batch = models.ForeignKey(
        ReconciliationBatch, on_delete=models.PROTECT, related_name="external_transactions"
    )
    provider = models.CharField(max_length=40)
    external_reference = models.CharField(max_length=160)
    transaction_type = models.CharField(max_length=12, choices=Type.choices)
    amount_rial = models.BigIntegerField()
    currency = models.CharField(max_length=3, default="IRR")
    occurred_at = models.DateTimeField()
    description = models.CharField(max_length=300, blank=True)
    raw_data = models.JSONField(default=dict, blank=True)
    created_at = models.DateTimeField(auto_now_add=True, db_index=True)

    class Meta:
        ordering = ["occurred_at", "created_at"]
        constraints = [
            models.UniqueConstraint(
                fields=["provider", "external_reference"], name="uniq_external_txn_reference"
            ),
            models.CheckConstraint(condition=Q(amount_rial__gt=0), name="external_txn_amount_positive"),
        ]
        indexes = [
            models.Index(fields=["batch", "transaction_type"], name="external_batch_type_idx"),
            models.Index(fields=["provider", "occurred_at"], name="external_provider_time_idx"),
        ]

    def __str__(self) -> str:
        return f"{self.provider}:{self.external_reference}"


class ReconciliationItem(TimeStampedModel):
    class MatchStatus(models.TextChoices):
        MATCHED = "MATCHED", "Matched"
        MISMATCH = "MISMATCH", "Matched with amount discrepancy"
        UNMATCHED = "UNMATCHED", "Unmatched external transaction"
        MISSING = "MISSING", "Internal transaction missing externally"
        DUPLICATE = "DUPLICATE", "Duplicate external reference"

    class InternalType(models.TextChoices):
        PAYMENT = "PAYMENT", "Payment"
        REFUND = "REFUND", "Refund"
        PAYOUT = "PAYOUT", "Seller payout"
        NONE = "NONE", "None"

    batch = models.ForeignKey(
        ReconciliationBatch, on_delete=models.PROTECT, related_name="items"
    )
    external_transaction = models.ForeignKey(
        ExternalTransaction,
        on_delete=models.PROTECT,
        null=True,
        blank=True,
        related_name="reconciliation_items",
    )
    internal_type = models.CharField(max_length=12, choices=InternalType.choices, default=InternalType.NONE)
    internal_id = models.CharField(max_length=80, blank=True)
    match_status = models.CharField(max_length=12, choices=MatchStatus.choices)
    note = models.CharField(max_length=300, blank=True)

    class Meta:
        ordering = ["-created_at"]
        indexes = [
            models.Index(fields=["batch", "match_status"], name="recon_item_status_idx"),
            models.Index(fields=["internal_type", "internal_id"], name="recon_item_internal_idx"),
        ]

    def __str__(self) -> str:
        return f"recon item {self.pk} ({self.match_status})"


class FinancialDiscrepancy(UUIDModel, TimeStampedModel):
    class Type(models.TextChoices):
        MISSING_PAYMENT = "MISSING_PAYMENT", "Missing payment"
        DUPLICATE_PAYMENT = "DUPLICATE_PAYMENT", "Duplicate payment"
        AMOUNT_MISMATCH = "AMOUNT_MISMATCH", "Payment amount mismatch"
        UNMATCHED_TRANSACTION = "UNMATCHED_TRANSACTION", "Unmatched transaction"
        PAYOUT_MISSING = "PAYOUT_MISSING", "Payout missing"
        PAYOUT_AMOUNT_MISMATCH = "PAYOUT_AMOUNT_MISMATCH", "Payout amount mismatch"
        REFUND_MISMATCH = "REFUND_MISMATCH", "Refund mismatch"

    class Status(models.TextChoices):
        OPEN = "OPEN", "Open"
        INVESTIGATING = "INVESTIGATING", "Investigating"
        WAITING_PROVIDER = "WAITING_PROVIDER", "Waiting for provider"
        RESOLVED = "RESOLVED", "Resolved"
        CONFIRMED_LOSS = "CONFIRMED_LOSS", "Confirmed loss"
        CLOSED = "CLOSED", "Closed"

    batch = models.ForeignKey(
        ReconciliationBatch, on_delete=models.PROTECT, related_name="discrepancies"
    )
    type = models.CharField(max_length=24, choices=Type.choices)
    status = models.CharField(max_length=20, choices=Status.choices, default=Status.OPEN)
    external_transaction = models.ForeignKey(
        ExternalTransaction,
        on_delete=models.PROTECT,
        null=True,
        blank=True,
        related_name="discrepancies",
    )
    order = models.ForeignKey(
        "orders.Order",
        on_delete=models.PROTECT,
        null=True,
        blank=True,
        related_name="financial_discrepancies",
    )
    payment = models.ForeignKey(
        "payments.Payment",
        on_delete=models.PROTECT,
        null=True,
        blank=True,
        related_name="financial_discrepancies",
    )
    refund = models.ForeignKey(
        "refunds.Refund",
        on_delete=models.PROTECT,
        null=True,
        blank=True,
        related_name="financial_discrepancies",
    )
    payout = models.ForeignKey(
        "settlements.SellerPayout",
        on_delete=models.PROTECT,
        null=True,
        blank=True,
        related_name="financial_discrepancies",
    )
    expected_amount_rial = models.BigIntegerField(null=True, blank=True)
    actual_amount_rial = models.BigIntegerField(null=True, blank=True)
    description = models.TextField()
    settlement_hold = models.ForeignKey(
        "settlements.SettlementHold",
        on_delete=models.PROTECT,
        null=True,
        blank=True,
        related_name="discrepancies",
    )
    resolved_by = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name="resolved_discrepancies",
    )
    resolved_at = models.DateTimeField(null=True, blank=True)
    resolution_note = models.TextField(blank=True)

    class Meta:
        ordering = ["-created_at"]
        indexes = [
            models.Index(fields=["status", "created_at"], name="discrepancy_status_idx"),
            models.Index(fields=["batch", "type"], name="discrepancy_batch_type_idx"),
            models.Index(fields=["order"], name="discrepancy_order_idx"),
        ]
        constraints = [
            models.CheckConstraint(
                condition=Q(expected_amount_rial__isnull=True) | Q(expected_amount_rial__gte=0),
                name="discrepancy_expected_nonnegative",
            ),
            models.CheckConstraint(
                condition=Q(actual_amount_rial__isnull=True) | Q(actual_amount_rial__gte=0),
                name="discrepancy_actual_nonnegative",
            ),
        ]

    def __str__(self) -> str:
        return f"discrepancy {self.pk} ({self.type}/{self.status})"


class DiscrepancyAction(ImmutableModel):
    class Action(models.TextChoices):
        CREATED = "CREATED", "Created"
        INVESTIGATING = "INVESTIGATING", "Investigating"
        WAITING_PROVIDER = "WAITING_PROVIDER", "Waiting for provider"
        RESOLVED = "RESOLVED", "Resolved"
        CONFIRMED_LOSS = "CONFIRMED_LOSS", "Confirmed loss"
        CLOSED = "CLOSED", "Closed"
        HOLD_CREATED = "HOLD_CREATED", "Settlement hold created"
        HOLD_RELEASED = "HOLD_RELEASED", "Settlement hold released"
        NOTE = "NOTE", "Note"

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    discrepancy = models.ForeignKey(
        FinancialDiscrepancy, on_delete=models.PROTECT, related_name="actions"
    )
    actor = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name="discrepancy_actions",
    )
    action = models.CharField(max_length=20, choices=Action.choices)
    note = models.TextField(blank=True)
    metadata = models.JSONField(default=dict, blank=True)
    created_at = models.DateTimeField(auto_now_add=True, db_index=True)

    class Meta:
        ordering = ["created_at"]
        indexes = [models.Index(fields=["discrepancy", "created_at"], name="discrepancy_action_idx")]

    def __str__(self) -> str:
        return f"{self.action} on discrepancy {self.discrepancy_id}"
