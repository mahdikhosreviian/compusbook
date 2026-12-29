from __future__ import annotations

from rest_framework import serializers

from apps.accounts.serializers import PublicUserSerializer
from apps.listings.models import Listing
from apps.payments.models import Payment

from .models import CancellationRequest, Order, OrderItem, OrderStatusEvent


class OrderItemSerializer(serializers.ModelSerializer):
    listing_id = serializers.IntegerField(read_only=True, allow_null=True)
    sourcing_offer_id = serializers.IntegerField(read_only=True, allow_null=True)

    class Meta:
        model = OrderItem
        fields = [
            "source_type",
            "listing_id",
            "sourcing_offer_id",
            "title_snapshot",
            "unit_price_rial",
            "quantity",
        ]
        read_only_fields = fields


class CommissionSummarySerializer(serializers.Serializer):
    kind = serializers.CharField()
    rate_bps = serializers.IntegerField()
    base_rial = serializers.IntegerField()
    minimum_fee_rial = serializers.IntegerField(allow_null=True)
    amount_rial = serializers.IntegerField()
    rounding_policy = serializers.CharField()
    policy_note = serializers.CharField()


class OrderSerializer(serializers.ModelSerializer):
    buyer = PublicUserSerializer(read_only=True)
    seller = PublicUserSerializer(read_only=True, allow_null=True)
    buyer_phone = serializers.SerializerMethodField()
    seller_phone = serializers.SerializerMethodField()
    item = OrderItemSerializer(read_only=True)
    commission = CommissionSummarySerializer(read_only=True)
    payment_status = serializers.SerializerMethodField()

    class Meta:
        model = Order
        fields = [
            "id",
            "kind",
            "status",
            "buyer",
            "seller",
            "buyer_phone",
            "seller_phone",
            "item",
            "commission",
            "item_price_rial",
            "shipping_fee_rial",
            "total_amount_rial",
            "delivery_method",
            "payment_status",
            "reserved_at",
            "reservation_expires_at",
            "quote_expires_at",
            "paid_at",
            "ready_for_handover_at",
            "completed_at",
            "cancelled_at",
            "expired_at",
            "refunded_at",
            "created_at",
            "updated_at",
        ]
        read_only_fields = fields

    def _viewer(self):
        request = self.context.get("request")
        user = getattr(request, "user", None)
        if user and user.is_authenticated:
            return user
        return None

    def _contact_visible(self, obj) -> bool:
        """Share handover phone numbers only after a verified payment.

        Only the buyer, the seller and staff may read an order at all (the
        viewset filters by party). Payment proof is required before contact
        details are disclosed; unpaid or abandoned orders stay private.
        """
        if not obj.paid_at:
            return False
        viewer = self._viewer()
        if viewer is None:
            return False
        if viewer.is_staff or viewer.id in {obj.buyer_id, obj.seller_id}:
            return True
        return False

    def get_buyer_phone(self, obj) -> str | None:
        if not self._contact_visible(obj):
            return None
        return getattr(obj.buyer, "phone", None)

    def get_seller_phone(self, obj) -> str | None:
        if obj.seller_id is None or not self._contact_visible(obj):
            return None
        return getattr(obj.seller, "phone", None)

    def get_payment_status(self, obj) -> str | None:
        payments = list(obj.payments.all()) if hasattr(obj, "payments") else []
        if not payments:
            return None
        priority = {
            Payment.Status.VERIFIED: 0,
            Payment.Status.PARTIALLY_REFUNDED: 0,
            Payment.Status.REFUNDED: 0,
            Payment.Status.LATE_SUCCESS: 1,
            Payment.Status.PENDING: 2,
            Payment.Status.INITIATED: 3,
            Payment.Status.INITIATION_UNKNOWN: 4,
        }
        latest = sorted(payments, key=lambda p: (priority.get(p.status, 9), -p.created_at.timestamp()))[0]
        return latest.status


class OrderCreateSerializer(serializers.Serializer):
    listing = serializers.PrimaryKeyRelatedField(queryset=Listing.objects.all())


class CancellationRequestSerializer(serializers.ModelSerializer):
    order_id = serializers.UUIDField(read_only=True)
    requested_by = PublicUserSerializer(read_only=True)

    class Meta:
        model = CancellationRequest
        fields = [
            "id",
            "order_id",
            "requested_by",
            "reason",
            "status",
            "previous_order_status",
            "decision_reason",
            "decided_at",
            "created_at",
        ]
        read_only_fields = fields


class CancellationRequestCreateSerializer(serializers.Serializer):
    reason = serializers.CharField(max_length=2000)


class AdminCancellationDecisionSerializer(serializers.Serializer):
    decision = serializers.ChoiceField(choices=["APPROVE", "REJECT"])
    note = serializers.CharField(required=False, allow_blank=True, max_length=2000)


class OrderStatusEventSerializer(serializers.ModelSerializer):
    actor = PublicUserSerializer(read_only=True)

    class Meta:
        model = OrderStatusEvent
        fields = ["id", "from_status", "to_status", "actor", "reason", "created_at"]
        read_only_fields = fields
