from rest_framework import serializers


class ReservationStatusSerializer(serializers.Serializer):
    is_reserved = serializers.BooleanField()
    reservation_expires_at = serializers.DateTimeField(allow_null=True)
    is_expired = serializers.BooleanField(required=False)
