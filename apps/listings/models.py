"""C2C listings: a physical copy offered by one student seller."""

from __future__ import annotations

import uuid
from pathlib import Path

from django.conf import settings
from django.core.validators import MinValueValidator
from django.db import models
from django.db.models import Q

from common.models import TimeStampedModel
from common.validators import safe_filename


class Listing(TimeStampedModel):
    class Condition(models.TextChoices):
        NEW = "NEW", "New"
        LIKE_NEW = "LIKE_NEW", "Like new"
        GOOD = "GOOD", "Good"
        FAIR = "FAIR", "Fair"
        POOR = "POOR", "Poor"

    class Status(models.TextChoices):
        DRAFT = "DRAFT", "Draft"
        ACTIVE = "ACTIVE", "Active"
        RESERVED = "RESERVED", "Reserved"
        SOLD = "SOLD", "Sold"
        UNAVAILABLE = "UNAVAILABLE", "Unavailable"
        REMOVED = "REMOVED", "Removed by admin"

    seller = models.ForeignKey(
        settings.AUTH_USER_MODEL, on_delete=models.PROTECT, related_name="listings"
    )
    book_edition = models.ForeignKey(
        "catalog.BookEdition", on_delete=models.PROTECT, related_name="listings"
    )
    condition = models.CharField(max_length=16, choices=Condition.choices)
    description = models.TextField(blank=True)
    defects_description = models.TextField(blank=True)
    price_rial = models.PositiveBigIntegerField(validators=[MinValueValidator(1)])
    status = models.CharField(max_length=16, choices=Status.choices, default=Status.DRAFT)
    published_at = models.DateTimeField(null=True, blank=True)
    sold_at = models.DateTimeField(null=True, blank=True)
    removed_at = models.DateTimeField(null=True, blank=True)
    admin_note = models.TextField(blank=True)

    class Meta:
        ordering = ["-created_at"]
        indexes = [
            models.Index(fields=["status", "-created_at"], name="listing_status_created_idx"),
            models.Index(fields=["seller", "status"], name="listing_seller_status_idx"),
            models.Index(
                fields=["book_edition", "status"], name="listing_edition_status_idx"
            ),
            models.Index(fields=["price_rial"], name="listing_price_idx"),
        ]
        constraints = [
            models.CheckConstraint(condition=Q(price_rial__gt=0), name="listing_price_positive"),
        ]

    def __str__(self) -> str:
        return f"listing {self.pk} ({self.status})"


def listing_image_path(instance: "ListingImage", filename: str) -> str:
    suffix = Path(safe_filename(filename)).suffix or ".jpg"
    return f"listings/{instance.listing_id}/{uuid.uuid4().hex}{suffix}"


class ListingImage(TimeStampedModel):
    listing = models.ForeignKey(Listing, on_delete=models.CASCADE, related_name="images")
    image = models.ImageField(upload_to=listing_image_path)
    is_primary = models.BooleanField(default=False)
    is_active = models.BooleanField(default=True)
    sort_order = models.PositiveSmallIntegerField(default=0)

    class Meta:
        ordering = ["-is_primary", "sort_order", "created_at"]
        constraints = [
            models.UniqueConstraint(
                fields=["listing"],
                condition=Q(is_primary=True, is_active=True),
                name="uniq_primary_active_image_per_listing",
            )
        ]
        indexes = [models.Index(fields=["listing", "is_active"], name="image_listing_active_idx")]

    def __str__(self) -> str:
        return f"image {self.pk} of listing {self.listing_id}"


class ListingReport(TimeStampedModel):
    class Reason(models.TextChoices):
        WRONG_INFO = "WRONG_INFO", "Wrong information"
        FRAUD = "FRAUD", "Suspected fraud"
        PROHIBITED = "PROHIBITED", "Prohibited content"
        OTHER = "OTHER", "Other"

    class Status(models.TextChoices):
        OPEN = "OPEN", "Open"
        REVIEWED = "REVIEWED", "Reviewed"
        DISMISSED = "DISMISSED", "Dismissed"

    listing = models.ForeignKey(Listing, on_delete=models.CASCADE, related_name="reports")
    reporter = models.ForeignKey(
        settings.AUTH_USER_MODEL, on_delete=models.PROTECT, related_name="listing_reports"
    )
    reason = models.CharField(max_length=20, choices=Reason.choices)
    description = models.TextField(blank=True)
    status = models.CharField(max_length=12, choices=Status.choices, default=Status.OPEN)
    admin_note = models.TextField(blank=True)
    reviewed_at = models.DateTimeField(null=True, blank=True)
    reviewed_by = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name="reviewed_listing_reports",
    )

    class Meta:
        ordering = ["-created_at"]
        constraints = [
            models.UniqueConstraint(
                fields=["listing", "reporter"],
                condition=Q(status="OPEN"),
                name="uniq_open_report_per_user_listing",
            )
        ]
        indexes = [models.Index(fields=["status", "created_at"], name="report_status_idx")]

    def __str__(self) -> str:
        return f"report {self.pk} on listing {self.listing_id}"
