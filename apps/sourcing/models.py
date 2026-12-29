"""Demand-driven sourcing for CampusBook-supplied (SUPPLIED) orders."""

from __future__ import annotations

from django.conf import settings
from django.core.validators import MinValueValidator
from django.db import models
from django.db.models import Q
from django.utils import timezone

from common.models import TimeStampedModel


class BookRequest(TimeStampedModel):
    class Status(models.TextChoices):
        OPEN = "OPEN", "Open"
        QUOTED = "QUOTED", "Quoted"
        ACCEPTED = "ACCEPTED", "Accepted"
        FULFILLED = "FULFILLED", "Fulfilled"
        CANCELLED = "CANCELLED", "Cancelled"
        EXPIRED = "EXPIRED", "Expired"

    requester = models.ForeignKey(
        settings.AUTH_USER_MODEL, on_delete=models.PROTECT, related_name="book_requests"
    )
    title = models.CharField(max_length=250)
    author = models.CharField(max_length=180, blank=True)
    isbn = models.CharField(max_length=20, blank=True)
    edition_notes = models.TextField(blank=True)
    max_budget_rial = models.PositiveBigIntegerField(null=True, blank=True)
    status = models.CharField(max_length=12, choices=Status.choices, default=Status.OPEN)
    admin_note = models.TextField(blank=True)

    class Meta:
        ordering = ["-created_at"]
        indexes = [
            models.Index(fields=["requester", "status"], name="book_request_user_idx"),
            models.Index(fields=["status", "created_at"], name="book_request_status_idx"),
        ]

    def __str__(self) -> str:
        return f"book request {self.pk}: {self.title}"


class Supplier(TimeStampedModel):
    name = models.CharField(max_length=180, unique=True)
    contact_name = models.CharField(max_length=150, blank=True)
    phone = models.CharField(max_length=30, blank=True)
    email = models.EmailField(blank=True)
    notes = models.TextField(blank=True)
    is_active = models.BooleanField(default=True, db_index=True)

    class Meta:
        ordering = ["name"]

    def __str__(self) -> str:
        return self.name


class SourcingOffer(TimeStampedModel):
    class Status(models.TextChoices):
        ACTIVE = "ACTIVE", "Active"
        ACCEPTED = "ACCEPTED", "Accepted"
        EXPIRED = "EXPIRED", "Expired"
        CANCELLED = "CANCELLED", "Cancelled"

    book_request = models.ForeignKey(
        BookRequest, on_delete=models.PROTECT, related_name="offers"
    )
    supplier = models.ForeignKey(Supplier, on_delete=models.PROTECT, related_name="offers")
    book_edition = models.ForeignKey(
        "catalog.BookEdition",
        on_delete=models.PROTECT,
        null=True,
        blank=True,
        related_name="sourcing_offers",
    )
    title_snapshot = models.CharField(max_length=250)
    sale_price_rial = models.PositiveBigIntegerField(validators=[MinValueValidator(1)])
    supply_cost_rial = models.PositiveBigIntegerField(validators=[MinValueValidator(0)])
    direct_cost_rial = models.PositiveBigIntegerField(default=0)
    quantity_available = models.PositiveSmallIntegerField(default=1)
    expires_at = models.DateTimeField(db_index=True)
    status = models.CharField(max_length=12, choices=Status.choices, default=Status.ACTIVE)
    notes = models.TextField(blank=True)
    created_by = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name="created_sourcing_offers",
    )

    class Meta:
        ordering = ["-created_at"]
        indexes = [
            models.Index(fields=["status", "expires_at"], name="offer_status_expiry_idx"),
            models.Index(fields=["book_request", "status"], name="offer_request_status_idx"),
        ]
        constraints = [
            models.CheckConstraint(
                condition=models.Q(sale_price_rial__gt=0), name="offer_sale_price_positive"
            )
        ]

    @property
    def is_expired(self) -> bool:
        return self.expires_at <= timezone.now()

    def __str__(self) -> str:
        return f"offer {self.pk} for request {self.book_request_id}"


class SupplierPurchase(TimeStampedModel):
    class Status(models.TextChoices):
        DRAFT = "DRAFT", "Draft"
        ORDERED = "ORDERED", "Ordered"
        RECEIVED = "RECEIVED", "Received"
        CANCELLED = "CANCELLED", "Cancelled"
        FAILED_SUPPLY = "FAILED_SUPPLY", "Supplier could not supply"

    order = models.OneToOneField(
        "orders.Order",
        on_delete=models.PROTECT,
        null=True,
        blank=True,
        related_name="supplier_purchase",
        help_text="The single paid order this fulfillment purchase belongs to.",
    )
    offer = models.ForeignKey(
        SourcingOffer, on_delete=models.PROTECT, related_name="purchases"
    )
    supplier = models.ForeignKey(
        Supplier, on_delete=models.PROTECT, related_name="purchases"
    )
    quantity = models.PositiveSmallIntegerField(default=1)
    unit_cost_rial = models.PositiveBigIntegerField()
    direct_cost_rial = models.PositiveBigIntegerField(default=0)
    status = models.CharField(max_length=16, choices=Status.choices, default=Status.DRAFT)
    invoice_reference = models.CharField(max_length=120, blank=True)
    purchased_at = models.DateTimeField(null=True, blank=True)
    received_at = models.DateTimeField(null=True, blank=True)
    notes = models.TextField(blank=True)

    class Meta:
        ordering = ["-created_at"]
        indexes = [
            models.Index(fields=["status", "created_at"], name="purchase_status_idx"),
            models.Index(fields=["offer", "status"], name="purchase_offer_status_idx"),
        ]
        constraints = [
            models.CheckConstraint(
                condition=models.Q(quantity__gte=1), name="purchase_quantity_positive"
            ),
        ]

    @property
    def total_cost_rial(self) -> int:
        return (self.unit_cost_rial + self.direct_cost_rial) * self.quantity

    @property
    def margin_rial(self) -> int:
        return self.offer.sale_price_rial * self.quantity - self.total_cost_rial

    def __str__(self) -> str:
        return f"purchase {self.pk} ({self.status})"


class InventoryItem(TimeStampedModel):
    class Status(models.TextChoices):
        AVAILABLE = "AVAILABLE", "Available"
        RESERVED = "RESERVED", "Reserved"
        SOLD = "SOLD", "Sold"
        DAMAGED = "DAMAGED", "Damaged"

    book_edition = models.ForeignKey(
        "catalog.BookEdition", on_delete=models.PROTECT, related_name="inventory_items"
    )
    purchase = models.ForeignKey(
        SupplierPurchase,
        on_delete=models.PROTECT,
        null=True,
        blank=True,
        related_name="inventory_items",
        help_text="Purchase that physically supplied this copy.",
    )
    allocated_order = models.ForeignKey(
        "orders.Order",
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name="allocated_inventory_items",
        help_text="Order currently reserving or owning this physical copy.",
    )
    copy_number = models.PositiveSmallIntegerField(
        default=1, help_text="1-based copy number within the supplier purchase."
    )
    condition = models.CharField(max_length=40, default="GOOD")
    cost_rial = models.PositiveBigIntegerField(default=0)
    status = models.CharField(max_length=12, choices=Status.choices, default=Status.AVAILABLE)
    cost_recognized_at_receipt = models.BooleanField(
        default=False,
        help_text=(
            "True when this copy's unit cost was expensed to SUPPLIED_COGS at "
            "supplier receipt. Such a copy must never post inventory COGS again."
        ),
    )
    notes = models.TextField(blank=True)

    class Meta:
        ordering = ["-created_at"]
        indexes = [
            models.Index(fields=["status", "book_edition"], name="inventory_status_idx"),
            models.Index(
                fields=["allocated_order", "status"], name="inventory_order_status_idx"
            ),
        ]
        constraints = [
            models.UniqueConstraint(
                fields=["purchase", "copy_number"],
                condition=Q(purchase__isnull=False),
                name="uniq_inventory_purchase_copy",
            ),
            models.CheckConstraint(
                condition=Q(copy_number__gte=1), name="inventory_copy_number_positive"
            ),
        ]

    @property
    def is_stock_inventory(self) -> bool:
        """True when the copy is stock, not pre-sold through an order purchase."""

        return self.purchase_id is None or self.purchase.order_id is None

    def __str__(self) -> str:
        return f"inventory {self.pk} ({self.status})"
