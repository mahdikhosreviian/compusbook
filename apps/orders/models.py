"""Orders, order items, cancellation requests and immutable status events."""

from __future__ import annotations

from django.conf import settings
from django.core.validators import MinValueValidator
from django.db import models
from django.db.models import F, Q

from common.models import ImmutableModel, TimeStampedModel, UUIDModel


class Order(UUIDModel, TimeStampedModel):
    class Kind(models.TextChoices):
        C2C = "C2C", "Student to student"
        SUPPLIED = "SUPPLIED", "CampusBook supplied"

    class Status(models.TextChoices):
        PENDING = "PENDING", "Pending"
        ACCEPTED = "ACCEPTED", "Accepted"
        AWAITING_PAYMENT = "AWAITING_PAYMENT", "Awaiting payment"
        PAID = "PAID", "Paid"
        READY_FOR_HANDOVER = "READY_FOR_HANDOVER", "Ready for handover"
        COMPLETED = "COMPLETED", "Completed"
        CANCELLATION_REVIEW = "CANCELLATION_REVIEW", "Cancellation review"
        CANCELLED = "CANCELLED", "Cancelled"
        DISPUTED = "DISPUTED", "Disputed"
        REFUND_PENDING = "REFUND_PENDING", "Refund pending"
        REFUNDED = "REFUNDED", "Refunded"
        EXPIRED = "EXPIRED", "Expired"

    class DeliveryMethod(models.TextChoices):
        IN_PERSON = "IN_PERSON", "In-person"
        POSTAL = "POSTAL", "Postal (disabled in MVP)"

    buyer = models.ForeignKey(
        settings.AUTH_USER_MODEL, on_delete=models.PROTECT, related_name="purchases"
    )
    seller = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.PROTECT,
        null=True,
        blank=True,
        related_name="sales",
    )
    kind = models.CharField(max_length=12, choices=Kind.choices)
    status = models.CharField(
        max_length=24, choices=Status.choices, default=Status.AWAITING_PAYMENT
    )
    listing = models.ForeignKey(
        "listings.Listing",
        on_delete=models.PROTECT,
        null=True,
        blank=True,
        related_name="orders",
    )
    sourcing_offer = models.ForeignKey(
        "sourcing.SourcingOffer",
        on_delete=models.PROTECT,
        null=True,
        blank=True,
        related_name="orders",
    )
    item_price_rial = models.PositiveBigIntegerField(validators=[MinValueValidator(1)])
    shipping_fee_rial = models.PositiveBigIntegerField(default=0)
    total_amount_rial = models.PositiveBigIntegerField(validators=[MinValueValidator(1)])
    delivery_method = models.CharField(
        max_length=16, choices=DeliveryMethod.choices, default=DeliveryMethod.IN_PERSON
    )
    reserved_at = models.DateTimeField(null=True, blank=True)
    reservation_expires_at = models.DateTimeField(null=True, blank=True, db_index=True)
    quote_expires_at = models.DateTimeField(null=True, blank=True)
    paid_at = models.DateTimeField(null=True, blank=True)
    ready_for_handover_at = models.DateTimeField(null=True, blank=True)
    completed_at = models.DateTimeField(null=True, blank=True)
    cancelled_at = models.DateTimeField(null=True, blank=True)
    expired_at = models.DateTimeField(null=True, blank=True)
    refunded_at = models.DateTimeField(null=True, blank=True)
    notes = models.TextField(blank=True)

    class Meta:
        ordering = ["-created_at"]
        indexes = [
            models.Index(fields=["buyer", "status", "-created_at"], name="order_buyer_status_idx"),
            models.Index(fields=["seller", "status", "-created_at"], name="order_seller_status_idx"),
            models.Index(fields=["status", "created_at"], name="order_status_created_idx"),
            models.Index(
                fields=["status", "completed_at"], name="order_settlement_idx"
            ),
        ]
        constraints = [
            models.CheckConstraint(
                condition=Q(total_amount_rial=F("item_price_rial") + F("shipping_fee_rial")),
                name="order_total_matches_prices",
            ),
            models.CheckConstraint(
                condition=Q(item_price_rial__gt=0), name="order_item_price_positive"
            ),
            models.CheckConstraint(
                condition=(
                    Q(kind="C2C", listing__isnull=False, seller__isnull=False, sourcing_offer__isnull=True)
                    | Q(
                        kind="SUPPLIED",
                        listing__isnull=True,
                        seller__isnull=True,
                        sourcing_offer__isnull=False,
                    )
                ),
                name="order_source_matches_kind",
            ),
        ]

    @property
    def is_paid(self) -> bool:
        return self.paid_at is not None and self.status not in {
            self.Status.CANCELLED,
            self.Status.EXPIRED,
        }

    def __str__(self) -> str:
        return f"order {self.pk} ({self.kind}/{self.status})"


class OrderItem(TimeStampedModel):
    class SourceType(models.TextChoices):
        C2C = "C2C", "Listing"
        SUPPLIED = "SUPPLIED", "Sourcing offer"

    order = models.OneToOneField(Order, on_delete=models.PROTECT, related_name="item")
    source_type = models.CharField(max_length=12, choices=SourceType.choices)
    listing = models.ForeignKey(
        "listings.Listing",
        on_delete=models.PROTECT,
        null=True,
        blank=True,
        related_name="order_items",
    )
    sourcing_offer = models.ForeignKey(
        "sourcing.SourcingOffer",
        on_delete=models.PROTECT,
        null=True,
        blank=True,
        related_name="order_items",
    )
    title_snapshot = models.CharField(max_length=300)
    unit_price_rial = models.PositiveBigIntegerField(validators=[MinValueValidator(1)])
    quantity = models.PositiveSmallIntegerField(default=1)

    class Meta:
        constraints = [
            models.CheckConstraint(condition=Q(quantity=1), name="mvp_single_item_quantity"),
            models.CheckConstraint(
                condition=(
                    Q(source_type="C2C", listing__isnull=False, sourcing_offer__isnull=True)
                    | Q(source_type="SUPPLIED", listing__isnull=True, sourcing_offer__isnull=False)
                ),
                name="order_item_source_consistency",
            ),
        ]

    def __str__(self) -> str:
        return f"item of order {self.order_id}"


class OrderStatusEvent(ImmutableModel):
    order = models.ForeignKey(Order, on_delete=models.PROTECT, related_name="status_events")
    from_status = models.CharField(max_length=24, blank=True)
    to_status = models.CharField(max_length=24)
    actor = models.ForeignKey(
        settings.AUTH_USER_MODEL, on_delete=models.SET_NULL, null=True, blank=True
    )
    reason = models.CharField(max_length=500, blank=True)
    metadata = models.JSONField(default=dict, blank=True)
    created_at = models.DateTimeField(auto_now_add=True, db_index=True)

    class Meta:
        ordering = ["created_at"]
        indexes = [models.Index(fields=["order", "created_at"], name="order_event_idx")]

    def __str__(self) -> str:
        return f"{self.order_id}: {self.from_status} -> {self.to_status}"


class CancellationRequest(TimeStampedModel):
    class Status(models.TextChoices):
        PENDING = "PENDING", "Pending"
        APPROVED = "APPROVED", "Approved"
        REJECTED = "REJECTED", "Rejected"
        WITHDRAWN = "WITHDRAWN", "Withdrawn"

    order = models.ForeignKey(Order, on_delete=models.PROTECT, related_name="cancellation_requests")
    requested_by = models.ForeignKey(
        settings.AUTH_USER_MODEL, on_delete=models.PROTECT, related_name="cancellation_requests"
    )
    reason = models.TextField()
    status = models.CharField(max_length=12, choices=Status.choices, default=Status.PENDING)
    previous_order_status = models.CharField(max_length=24)
    decided_by = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name="decided_cancellation_requests",
    )
    decided_at = models.DateTimeField(null=True, blank=True)
    decision_reason = models.TextField(blank=True)

    class Meta:
        ordering = ["-created_at"]
        constraints = [
            models.UniqueConstraint(
                fields=["order"],
                condition=Q(status="PENDING"),
                name="uniq_pending_cancellation_per_order",
            )
        ]
        indexes = [models.Index(fields=["status", "created_at"], name="cancel_request_status_idx")]

    def __str__(self) -> str:
        return f"cancellation {self.pk} for {self.order_id} ({self.status})"
