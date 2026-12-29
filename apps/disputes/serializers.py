from __future__ import annotations

from rest_framework import serializers

from apps.accounts.serializers import PublicUserSerializer

from .models import Dispute, DisputeAction


class DisputeActionSerializer(serializers.ModelSerializer):
    actor = PublicUserSerializer(read_only=True)

    class Meta:
        model = DisputeAction
        fields = ["id", "action", "actor", "note", "created_at"]
        read_only_fields = fields


class DisputeSerializer(serializers.ModelSerializer):
    order_id = serializers.UUIDField(read_only=True)
    opened_by = PublicUserSerializer(read_only=True)
    actions = DisputeActionSerializer(many=True, read_only=True)
    status_display = serializers.CharField(source="get_status_display", read_only=True)

    class Meta:
        model = Dispute
        fields = [
            "id",
            "order_id",
            "opened_by",
            "reason",
            "description",
            "status",
            "status_display",
            "resolution_note",
            "resolved_at",
            "settlement_hold",
            "actions",
            "created_at",
            "updated_at",
        ]
        read_only_fields = fields


class DisputeCreateSerializer(serializers.Serializer):
    reason = serializers.ChoiceField(choices=Dispute.Reason.choices)
    description = serializers.CharField(max_length=8000)


class DisputeActionCreateSerializer(serializers.Serializer):
    action = serializers.ChoiceField(
        choices=[DisputeAction.Action.COMMENT, DisputeAction.Action.EVIDENCE],
        default=DisputeAction.Action.COMMENT,
        required=False,
    )
    note = serializers.CharField(max_length=8000)


class AdminDisputeResolveSerializer(serializers.Serializer):
    decision = serializers.ChoiceField(choices=["BUYER", "SELLER", "REJECT", "CLOSE"])
    note = serializers.CharField(max_length=8000)
    issue_full_refund = serializers.BooleanField(default=False)

    def validate(self, attrs):
        if attrs.get("issue_full_refund") and attrs["decision"] != "BUYER":
            raise serializers.ValidationError(
                {"issue_full_refund": "Only a buyer-favourable decision may include a refund."}
            )
        return attrs
