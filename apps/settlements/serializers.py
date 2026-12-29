from __future__ import annotations

from rest_framework import serializers

from .models import PayoutEvent, SellerPayout, SettlementBatch, SettlementHold


class PayoutEventSerializer(serializers.ModelSerializer):
    class Meta:
        model = PayoutEvent
        fields = ["id", "event_type", "note", "metadata", "created_at"]
        read_only_fields = fields


class SellerPayoutSerializer(serializers.ModelSerializer):
    order_id = serializers.UUIDField(read_only=True)
    status_display = serializers.CharField(source="get_status_display", read_only=True)
    events = PayoutEventSerializer(many=True, read_only=True)

    class Meta:
        model = SellerPayout
        fields = [
            "id",
            "order_id",
            "batch",
            "amount_rial",
            "commission_rial",
            "bank_account_holder_snapshot",
            "iban_masked_snapshot",
            "bank_name_snapshot",
            "status",
            "status_display",
            "provider_reference",
            "paid_at",
            "failure_reason",
            "hold_reason",
            "events",
            "created_at",
            "updated_at",
        ]
        read_only_fields = fields


class SettlementBatchSerializer(serializers.ModelSerializer):
    class Meta:
        model = SettlementBatch
        fields = [
            "id",
            "batch_date",
            "status",
            "total_amount_rial",
            "payout_count",
            "run_at",
            "completed_at",
            "notes",
            "created_at",
        ]
        read_only_fields = fields


class SettlementBatchCreateSerializer(serializers.Serializer):
    batch_date = serializers.DateField(required=False)


class SettlementBatchDetailSerializer(SettlementBatchSerializer):
    payouts = SellerPayoutSerializer(many=True, read_only=True)

    class Meta(SettlementBatchSerializer.Meta):
        fields = SettlementBatchSerializer.Meta.fields + ["payouts"]
        read_only_fields = fields


class SettlementHoldSerializer(serializers.ModelSerializer):
    class Meta:
        model = SettlementHold
        fields = [
            "id",
            "order",
            "seller",
            "source_type",
            "source_id",
            "reason",
            "is_active",
            "released_at",
            "release_note",
            "created_at",
        ]
        read_only_fields = fields


class SettlementHoldReleaseSerializer(serializers.Serializer):
    note = serializers.CharField(max_length=4000)
