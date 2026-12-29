from django.conf import settings
from django.db import models

from common.models import TimeStampedModel


class DeliveryConfirmation(TimeStampedModel):
    class Method(models.TextChoices):
        IN_PERSON = "IN_PERSON", "In-person"
        POSTAL = "POSTAL", "Postal (not operational in MVP)"

    order = models.OneToOneField(
        "orders.Order", on_delete=models.PROTECT, related_name="delivery_confirmation"
    )
    method = models.CharField(max_length=16, choices=Method.choices, default=Method.IN_PERSON)
    confirmed_by = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.PROTECT,
        related_name="delivery_confirmations",
    )
    confirmed_at = models.DateTimeField()
    note = models.TextField(blank=True)
    ip_address = models.GenericIPAddressField(null=True, blank=True)

    class Meta:
        ordering = ["-confirmed_at"]

    def __str__(self) -> str:
        return f"delivery for order {self.order_id}"
