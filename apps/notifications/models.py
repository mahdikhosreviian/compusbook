from django.conf import settings
from django.db import models

from common.models import TimeStampedModel


class Notification(TimeStampedModel):
    class Type(models.TextChoices):
        ORDER = "ORDER", "Order"
        PAYMENT = "PAYMENT", "Payment"
        REFUND = "REFUND", "Refund"
        DISPUTE = "DISPUTE", "Dispute"
        SETTLEMENT = "SETTLEMENT", "Settlement"
        VERIFICATION = "VERIFICATION", "Verification"
        SECURITY = "SECURITY", "Security"

    user = models.ForeignKey(
        settings.AUTH_USER_MODEL, on_delete=models.CASCADE, related_name="notifications"
    )
    type = models.CharField(max_length=20, choices=Type.choices, default=Type.ORDER)
    title = models.CharField(max_length=180)
    body = models.TextField(blank=True)
    metadata = models.JSONField(default=dict, blank=True)
    read_at = models.DateTimeField(null=True, blank=True)

    class Meta:
        ordering = ["-created_at"]
        indexes = [
            models.Index(fields=["user", "read_at", "created_at"], name="notif_user_read_idx")
        ]

    def __str__(self) -> str:
        return f"{self.type}:{self.title}"
