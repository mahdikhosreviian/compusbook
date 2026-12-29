from __future__ import annotations

from rest_framework import serializers

from .models import Payment, PaymentEvent


class PaymentSerializer(serializers.ModelSerializer):
    order_id = serializers.UUIDField(read_only=True)
    remaining_refundable_rial = serializers.SerializerMethodField()

    class Meta:
        model = Payment
        fields = [
            "id",
            "order_id",
            "provider",
            "provider_reference",
            "amount_rial",
            "currency",
            "status",
            "checkout_url",
            "failure_reason",
            "refunded_amount_rial",
            "remaining_refundable_rial",
            "verified_at",
            "failed_at",
            "late_success_at",
            "created_at",
            "updated_at",
        ]
        read_only_fields = fields

    def get_remaining_refundable_rial(self, obj) -> int:
        return max(0, int(obj.amount_rial) - int(obj.refunded_amount_rial or 0))


class PaymentInitiationSerializer(serializers.Serializer):
    """The client may not send amount, currency, provider or order identifiers."""

    pass


class PaymentWebhookSerializer(serializers.Serializer):
    event_id = serializers.CharField(max_length=120)
    provider_reference = serializers.CharField(max_length=120)
    provider_transaction_id = serializers.CharField(max_length=160, required=False, allow_blank=True)
    amount_rial = serializers.IntegerField(min_value=1)
    currency = serializers.CharField(max_length=3, default="IRR")
    status = serializers.CharField(max_length=20)
    occurred_at = serializers.DateTimeField()
    failure_reason = serializers.CharField(max_length=300, required=False, allow_blank=True)


class PaymentEventSerializer(serializers.ModelSerializer):
    class Meta:
        model = PaymentEvent
        fields = [
            "id",
            "provider",
            "provider_event_id",
            "event_type",
            "signature_verified",
            "accepted",
            "rejection_reason",
            "payment_status_after",
            "payload",
            "created_at",
        ]
        read_only_fields = fields


class AdminPaymentSerializer(PaymentSerializer):
    events = PaymentEventSerializer(many=True, read_only=True)
    buyer_id = serializers.IntegerField(source="order.buyer_id", read_only=True)
    order_status = serializers.CharField(source="order.status", read_only=True)

    class Meta(PaymentSerializer.Meta):
        fields = PaymentSerializer.Meta.fields + ["buyer_id", "order_status", "events"]
        read_only_fields = fields
