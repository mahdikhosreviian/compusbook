"""Double-entry internal accounting.

This is NOT a wallet or a customer stored-value balance. It is the internal
accounting book for marketplace obligations and revenue. Balances are derived
from immutable lines.
"""

from __future__ import annotations

import uuid

from django.conf import settings
from django.core.validators import MinValueValidator
from django.db import models
from django.db.models import Q

from common.models import ImmutableModel


class LedgerAccount(models.Model):
    class Type(models.TextChoices):
        ASSET = "ASSET", "Asset"
        LIABILITY = "LIABILITY", "Liability"
        EQUITY = "EQUITY", "Equity"
        REVENUE = "REVENUE", "Revenue"
        EXPENSE = "EXPENSE", "Expense"

    code = models.CharField(max_length=40, unique=True)
    name = models.CharField(max_length=120)
    type = models.CharField(max_length=16, choices=Type.choices)
    is_active = models.BooleanField(default=True)

    class Meta:
        ordering = ["code"]

    def __str__(self) -> str:
        return f"{self.code} — {self.name}"


class JournalEntry(ImmutableModel):
    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    entry_type = models.CharField(max_length=40, db_index=True)
    reference_type = models.CharField(max_length=60)
    reference_id = models.CharField(max_length=80)
    description = models.CharField(max_length=300, blank=True)
    metadata = models.JSONField(default=dict, blank=True)
    created_by = models.ForeignKey(
        settings.AUTH_USER_MODEL, on_delete=models.SET_NULL, null=True, blank=True
    )
    created_at = models.DateTimeField(auto_now_add=True, db_index=True)

    class Meta:
        ordering = ["-created_at"]
        constraints = [
            models.UniqueConstraint(
                fields=["entry_type", "reference_type", "reference_id"],
                name="uniq_journal_entry_reference",
            )
        ]
        indexes = [
            models.Index(fields=["reference_type", "reference_id"], name="journal_reference_idx")
        ]

    def __str__(self) -> str:
        return f"{self.entry_type} for {self.reference_type}:{self.reference_id}"


class LedgerLine(ImmutableModel):
    entry = models.ForeignKey(JournalEntry, on_delete=models.PROTECT, related_name="lines")
    account = models.ForeignKey(LedgerAccount, on_delete=models.PROTECT, related_name="lines")
    debit_rial = models.PositiveBigIntegerField(default=0, validators=[MinValueValidator(0)])
    credit_rial = models.PositiveBigIntegerField(default=0, validators=[MinValueValidator(0)])
    memo = models.CharField(max_length=200, blank=True)
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ["id"]
        constraints = [
            models.CheckConstraint(
                condition=(
                    Q(debit_rial__gte=0)
                    & Q(credit_rial__gte=0)
                    & (
                        Q(debit_rial__gt=0, credit_rial=0)
                        | Q(credit_rial__gt=0, debit_rial=0)
                    )
                ),
                name="ledger_line_exactly_one_side_positive",
            )
        ]
        indexes = [models.Index(fields=["account", "created_at"], name="ledger_account_idx")]

    def __str__(self) -> str:
        return f"{self.account_id}: D{self.debit_rial} C{self.credit_rial}"
