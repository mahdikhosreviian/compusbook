from __future__ import annotations

from rest_framework import serializers

from .models import (
    DiscrepancyAction,
    ExternalTransaction,
    FinancialDiscrepancy,
    ReconciliationBatch,
    ReconciliationItem,
)


class ExternalTransactionSerializer(serializers.ModelSerializer):
    class Meta:
        model = ExternalTransaction
        fields = [
            "id",
            "provider",
            "external_reference",
            "transaction_type",
            "amount_rial",
            "currency",
            "occurred_at",
            "description",
            "created_at",
        ]
        read_only_fields = fields


class ReconciliationItemSerializer(serializers.ModelSerializer):
    external_reference = serializers.CharField(
        source="external_transaction.external_reference", read_only=True, allow_null=True
    )

    class Meta:
        model = ReconciliationItem
        fields = [
            "id",
            "external_reference",
            "internal_type",
            "internal_id",
            "match_status",
            "note",
            "created_at",
        ]
        read_only_fields = fields


class DiscrepancyActionSerializer(serializers.ModelSerializer):
    class Meta:
        model = DiscrepancyAction
        fields = ["id", "action", "note", "metadata", "created_at"]
        read_only_fields = fields


class FinancialDiscrepancySerializer(serializers.ModelSerializer):
    actions = DiscrepancyActionSerializer(many=True, read_only=True)
    status_display = serializers.CharField(source="get_status_display", read_only=True)
    type_display = serializers.CharField(source="get_type_display", read_only=True)

    class Meta:
        model = FinancialDiscrepancy
        fields = [
            "id",
            "batch",
            "type",
            "type_display",
            "status",
            "status_display",
            "external_transaction",
            "order",
            "payment",
            "refund",
            "payout",
            "expected_amount_rial",
            "actual_amount_rial",
            "description",
            "settlement_hold",
            "resolution_note",
            "resolved_at",
            "actions",
            "created_at",
            "updated_at",
        ]
        read_only_fields = fields


class ReconciliationBatchSerializer(serializers.ModelSerializer):
    class Meta:
        model = ReconciliationBatch
        fields = [
            "id",
            "provider",
            "batch_date",
            "status",
            "source",
            "source_file_name",
            "imported_count",
            "matched_count",
            "discrepancy_count",
            "external_total_rial",
            "run_at",
            "notes",
            "created_at",
            "updated_at",
        ]
        read_only_fields = fields


class ReconciliationBatchDetailSerializer(ReconciliationBatchSerializer):
    items = ReconciliationItemSerializer(many=True, read_only=True)
    discrepancies = FinancialDiscrepancySerializer(many=True, read_only=True)
    external_transactions = ExternalTransactionSerializer(many=True, read_only=True)

    class Meta(ReconciliationBatchSerializer.Meta):
        fields = ReconciliationBatchSerializer.Meta.fields + [
            "items",
            "discrepancies",
            "external_transactions",
        ]
        read_only_fields = fields


class ReconciliationBatchCreateSerializer(serializers.Serializer):
    provider = serializers.CharField(max_length=40)
    batch_date = serializers.DateField(required=False)


class ReconciliationImportSerializer(serializers.Serializer):
    transactions = serializers.ListField(child=serializers.DictField(), allow_empty=False)
    run_after_import = serializers.BooleanField(default=True)


class ReconciliationCSVImportSerializer(serializers.Serializer):
    file = serializers.FileField()
    run_after_import = serializers.BooleanField(default=True)


class ReconciliationDryRunSerializer(serializers.Serializer):
    provider = serializers.CharField(max_length=40)
    transactions = serializers.ListField(child=serializers.DictField(), allow_empty=False)


class DiscrepancyStatusSerializer(serializers.Serializer):
    status = serializers.ChoiceField(choices=FinancialDiscrepancy.Status.choices)
    note = serializers.CharField(max_length=8000)


class DiscrepancyNoteSerializer(serializers.Serializer):
    note = serializers.CharField(max_length=8000)
