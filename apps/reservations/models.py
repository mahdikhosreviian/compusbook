from __future__ import annotations

from django.conf import settings
from django.db import models
from django.db.models import Q
from django.utils import timezone

from common.models import TimeStampedModel


class ListingReservation(TimeStampedModel):
    class Status(models.TextChoices):
        ACTIVE = "ACTIVE", "Active"
        EXPIRED = "EXPIRED", "Expired"
        CONSUMED = "CONSUMED", "Consumed by successful payment"
        CANCELLED = "CANCELLED", "Cancelled"

    listing = models.ForeignKey(
        "listings.Listing", on_delete=models.PROTECT, related_name="reservations"
    )
    order = models.OneToOneField(
        "orders.Order", on_delete=models.PROTECT, related_name="listing_reservation"
    )
    buyer = models.ForeignKey(
        settings.AUTH_USER_MODEL, on_delete=models.PROTECT, related_name="reservations"
    )
    status = models.CharField(max_length=12, choices=Status.choices, default=Status.ACTIVE)
    reserved_at = models.DateTimeField(default=timezone.now)
    reservation_expires_at = models.DateTimeField()
    ended_at = models.DateTimeField(null=True, blank=True)

    class Meta:
        ordering = ["-reserved_at"]
        constraints = [
            models.UniqueConstraint(
                fields=["listing"],
                condition=Q(status="ACTIVE"),
                name="uniq_active_reservation_per_listing",
            ),
            models.CheckConstraint(
                condition=Q(reservation_expires_at__gt=models.F("reserved_at")),
                name="reservation_expiry_after_start",
            ),
        ]
        indexes = [
            models.Index(
                fields=["status", "reservation_expires_at"], name="reservation_expiry_idx"
            ),
            models.Index(fields=["buyer", "status"], name="reservation_buyer_idx"),
        ]

    def __str__(self) -> str:
        return f"reservation {self.pk} ({self.status})"
