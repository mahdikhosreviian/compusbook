from __future__ import annotations

from rest_framework import serializers

from .models import Refund


class RefundSerializer(serializers.ModelSerializer):
    order_id = serializers.UUIDField(read_only=True)
    payment_id = serializers.UUIDField(read_only=True)
    status_display = serializers.CharField(source="get_status_display", read_only=True)
    method_display = serializers.CharField(source="get_method_display", read_only=True)

    class Meta:
        model = Refund
        fields = [
            "id",
            "order_id",
            "payment_id",
            "origin",
            "amount_rial",
            "reason",
            "method",
            "method_display",
            "status",
            "status_display",
            "decision_note",
            "provider_refund_id",
            "failure_reason",
            "processed_at",
            "created_at",
            "updated_at",
        ]
        read_only_fields = fields


class RefundRequestSerializer(serializers.Serializer):
    amount_rial = serializers.IntegerField(min_value=1, required=False, allow_null=True)
    reason = serializers.CharField(max_length=4000)


class RefundDecisionSerializer(serializers.Serializer):
    decision = serializers.ChoiceField(choices=["APPROVE", "REJECT"])
    note = serializers.CharField(required=False, allow_blank=True, max_length=4000)


class AdminFullRefundSerializer(serializers.Serializer):
    reason = serializers.CharField(max_length=4000)
