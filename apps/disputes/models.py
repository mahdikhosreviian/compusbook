"""Buyer/seller disputes and an immutable action trail.

An open dispute blocks settlement eligibility. Only an administrator can
resolve a dispute; resolution never releases money by itself. A refund path is
recorded as a separate, audited refund decision.
"""

from __future__ import annotations

import uuid

from django.conf import settings
from django.db import models
from django.db.models import Q

from common.models import ImmutableModel, TimeStampedModel, UUIDModel


class Dispute(UUIDModel, TimeStampedModel):
    class Reason(models.TextChoices):
        FRAUD = "FRAUD", "Suspected fraud"
        HIDDEN_DEFECT = "HIDDEN_DEFECT", "Hidden defect"
        NON_DELIVERY = "NON_DELIVERY", "Book not delivered"
        BREACH = "BREACH", "Provable breach of agreement"
        OTHER = "OTHER", "Other exceptional reason"

    class Status(models.TextChoices):
        OPEN = "OPEN", "Open"
        UNDER_REVIEW = "UNDER_REVIEW", "Under review"
        RESOLVED_BUYER = "RESOLVED_BUYER", "Resolved in favour of buyer"
        RESOLVED_SELLER = "RESOLVED_SELLER", "Resolved in favour of seller"
        REJECTED = "REJECTED", "Rejected"
        CLOSED = "CLOSED", "Closed"

    order = models.ForeignKey(
        "orders.Order", on_delete=models.PROTECT, related_name="disputes"
    )
    opened_by = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.PROTECT,
        related_name="opened_disputes",
    )
    reason = models.CharField(max_length=24, choices=Reason.choices)
    description = models.TextField()
    status = models.CharField(max_length=20, choices=Status.choices, default=Status.OPEN)
    resolution_note = models.TextField(blank=True)
    resolved_by = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name="resolved_disputes",
    )
    resolved_at = models.DateTimeField(null=True, blank=True)
    settlement_hold = models.BooleanField(default=True)
    refund = models.ForeignKey(
        "refunds.Refund",
        on_delete=models.PROTECT,
        null=True,
        blank=True,
        related_name="disputes",
    )

    class Meta:
        ordering = ["-created_at"]
        constraints = [
            models.UniqueConstraint(
                fields=["order"],
                condition=Q(status__in=["OPEN", "UNDER_REVIEW"]),
                name="uniq_open_dispute_per_order",
            )
        ]
        indexes = [
            models.Index(fields=["status", "created_at"], name="dispute_status_idx"),
            models.Index(fields=["order", "status"], name="dispute_order_status_idx"),
        ]

    @property
    def is_open(self) -> bool:
        return self.status in {self.Status.OPEN, self.Status.UNDER_REVIEW}

    def __str__(self) -> str:
        return f"dispute {self.pk} for order {self.order_id} ({self.status})"


class DisputeAction(ImmutableModel):
    class Action(models.TextChoices):
        OPENED = "OPENED", "Opened"
        COMMENT = "COMMENT", "Comment"
        EVIDENCE = "EVIDENCE", "Evidence submitted"
        UNDER_REVIEW = "UNDER_REVIEW", "Marked under review"
        RESOLVED_BUYER = "RESOLVED_BUYER", "Resolved for buyer"
        RESOLVED_SELLER = "RESOLVED_SELLER", "Resolved for seller"
        REJECTED = "REJECTED", "Rejected"
        CLOSED = "CLOSED", "Closed"
        HOLD_RELEASED = "HOLD_RELEASED", "Settlement hold released"

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    dispute = models.ForeignKey(
        Dispute, on_delete=models.PROTECT, related_name="actions"
    )
    actor = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name="dispute_actions",
    )
    action = models.CharField(max_length=24, choices=Action.choices)
    note = models.TextField(blank=True)
    metadata = models.JSONField(default=dict, blank=True)
    created_at = models.DateTimeField(auto_now_add=True, db_index=True)

    class Meta:
        ordering = ["created_at"]
        indexes = [models.Index(fields=["dispute", "created_at"], name="dispute_action_idx")]

    def __str__(self) -> str:
        return f"{self.action} on dispute {self.dispute_id}"
