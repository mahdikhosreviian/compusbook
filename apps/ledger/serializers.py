from rest_framework import serializers

from .models import JournalEntry, LedgerAccount, LedgerLine


class TrialBalanceRowSerializer(serializers.Serializer):
    code = serializers.CharField()
    name = serializers.CharField()
    type = serializers.CharField()
    balance_rial = serializers.IntegerField()


class TrialBalanceSerializer(serializers.Serializer):
    currency = serializers.CharField()
    total_debit_rial = serializers.IntegerField()
    accounts = TrialBalanceRowSerializer(many=True)


class LedgerAccountSerializer(serializers.ModelSerializer):
    class Meta:
        model = LedgerAccount
        fields = ["id", "code", "name", "type", "is_active"]
        read_only_fields = fields


class LedgerLineSerializer(serializers.ModelSerializer):
    account_code = serializers.CharField(source="account.code", read_only=True)
    account_name = serializers.CharField(source="account.name", read_only=True)
    account_type = serializers.CharField(source="account.type", read_only=True)

    class Meta:
        model = LedgerLine
        fields = ["id", "account_code", "account_name", "account_type", "debit_rial", "credit_rial", "memo"]
        read_only_fields = fields


class JournalEntrySerializer(serializers.ModelSerializer):
    lines = LedgerLineSerializer(many=True, read_only=True)
    total_debit_rial = serializers.SerializerMethodField()
    total_credit_rial = serializers.SerializerMethodField()

    class Meta:
        model = JournalEntry
        fields = [
            "id",
            "entry_type",
            "reference_type",
            "reference_id",
            "description",
            "metadata",
            "lines",
            "total_debit_rial",
            "total_credit_rial",
            "created_at",
        ]
        read_only_fields = fields

    def get_total_debit_rial(self, obj) -> int:
        return sum(int(line.debit_rial) for line in obj.lines.all())

    def get_total_credit_rial(self, obj) -> int:
        return sum(int(line.credit_rial) for line in obj.lines.all())
