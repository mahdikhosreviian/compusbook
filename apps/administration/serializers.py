from rest_framework import serializers

from .models import SystemSetting


class SystemSettingSerializer(serializers.ModelSerializer):
    class Meta:
        model = SystemSetting
        fields = ["key", "value", "description", "is_sensitive", "updated_at"]
        read_only_fields = fields


class SystemSettingUpdateSerializer(serializers.Serializer):
    value = serializers.JSONField()
    reason = serializers.CharField(required=False, allow_blank=True, max_length=500)


class AnalyticsUsersSerializer(serializers.Serializer):
    total = serializers.IntegerField()
    active = serializers.IntegerField()
    staff = serializers.IntegerField()
    verified_students = serializers.IntegerField()


class AnalyticsCatalogSerializer(serializers.Serializer):
    books = serializers.IntegerField()
    active_books = serializers.IntegerField()
    editions = serializers.IntegerField()
    active_editions = serializers.IntegerField()


class AnalyticsListingsSerializer(serializers.Serializer):
    total = serializers.IntegerField()
    active = serializers.IntegerField()
    reserved = serializers.IntegerField()
    sold = serializers.IntegerField()
    removed = serializers.IntegerField()
    open_reports = serializers.IntegerField()


class AnalyticsOrdersSerializer(serializers.Serializer):
    total = serializers.IntegerField()
    paid = serializers.IntegerField()
    completed = serializers.IntegerField()
    cancelled = serializers.IntegerField()
    disputed = serializers.IntegerField()
    refund_pending = serializers.IntegerField()
    refunded = serializers.IntegerField()
    gmv_rial = serializers.IntegerField()
    commission_rial = serializers.IntegerField()
    refunds_completed_rial = serializers.IntegerField()
    net_paid_rial = serializers.IntegerField()


class AnalyticsQueuesSerializer(serializers.Serializer):
    pending_verifications = serializers.IntegerField()
    pending_cancellations = serializers.IntegerField()
    open_disputes = serializers.IntegerField()
    open_listing_reports = serializers.IntegerField()
    pending_refunds = serializers.IntegerField()


class AdminAnalyticsSerializer(serializers.Serializer):
    generated_at = serializers.DateTimeField()
    users = AnalyticsUsersSerializer()
    catalog = AnalyticsCatalogSerializer()
    listings = AnalyticsListingsSerializer()
    orders = AnalyticsOrdersSerializer()
    queues = AnalyticsQueuesSerializer()
