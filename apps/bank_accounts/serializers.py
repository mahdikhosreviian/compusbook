from __future__ import annotations

from rest_framework import serializers

from .models import BankVerificationAttempt, PayoutVerificationEvent, SellerPayoutAccount


class BankVerificationAttemptSerializer(serializers.ModelSerializer):
    class Meta:
        model = BankVerificationAttempt
        fields = ["id", "provider", "status", "provider_reference", "message", "created_at"]
        read_only_fields = fields


class PayoutVerificationEventSerializer(serializers.ModelSerializer):
    class Meta:
        model = PayoutVerificationEvent
        fields = ["id", "event_type", "note", "created_at"]
        read_only_fields = fields


class SellerPayoutAccountSerializer(serializers.ModelSerializer):
    iban_masked = serializers.CharField(read_only=True)
    status_display = serializers.CharField(source="get_status_display", read_only=True)

    class Meta:
        model = SellerPayoutAccount
        fields = [
            "id",
            "iban_masked",
            "account_holder_name",
            "bank_name",
            "status",
            "status_display",
            "is_default",
            "verified_at",
            "rejection_reason",
            "provider_success_at",
            "last_checked_at",
            "created_at",
        ]
        read_only_fields = fields


class SellerPayoutAccountCreateSerializer(serializers.Serializer):
    iban = serializers.CharField(max_length=40, write_only=True)
    account_holder_name = serializers.CharField(max_length=180)
    bank_name = serializers.CharField(max_length=120, required=False, allow_blank=True)


class BankAccountDecisionSerializer(serializers.Serializer):
    decision = serializers.ChoiceField(choices=["APPROVE", "REJECT"])
    note = serializers.CharField(max_length=4000)


class BankAccountSuspendSerializer(serializers.Serializer):
    note = serializers.CharField(max_length=4000)


class AdminBankAccountSerializer(SellerPayoutAccountSerializer):
    user_id = serializers.IntegerField(read_only=True)
    phone = serializers.CharField(source="user.phone", read_only=True)
    attempts = BankVerificationAttemptSerializer(many=True, read_only=True)
    events = PayoutVerificationEventSerializer(many=True, read_only=True)

    class Meta(SellerPayoutAccountSerializer.Meta):
        fields = SellerPayoutAccountSerializer.Meta.fields + [
            "user_id",
            "phone",
            "attempts",
            "events",
        ]
        read_only_fields = fields
