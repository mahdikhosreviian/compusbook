"""Commission policy calculation and order-time snapshot."""

from __future__ import annotations

from django.db import models

from common.models import ImmutableModel


class CommissionSnapshot(ImmutableModel):
    class Kind(models.TextChoices):
        C2C = "C2C", "Student to student"
        SUPPLIED = "SUPPLIED", "CampusBook supplied"

    order = models.OneToOneField(
        "orders.Order", on_delete=models.PROTECT, related_name="commission"
    )
    kind = models.CharField(max_length=12, choices=Kind.choices)
    rate_bps = models.PositiveIntegerField()
    base_rial = models.PositiveBigIntegerField()
    minimum_fee_rial = models.PositiveBigIntegerField(null=True, blank=True)
    amount_rial = models.PositiveBigIntegerField()
    rounding_policy = models.CharField(max_length=120, default="FLOOR_INTEGER")
    policy_note = models.CharField(max_length=300, blank=True)
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ["-created_at"]
        constraints = [
            models.CheckConstraint(
                condition=models.Q(rate_bps__lte=10000), name="commission_rate_max_10000"
            )
        ]

    def __str__(self) -> str:
        return f"commission for order {self.order_id}"
