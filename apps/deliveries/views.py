from rest_framework import generics, serializers
from rest_framework.permissions import IsAuthenticated

from .models import DeliveryConfirmation


class DeliverySerializer(serializers.ModelSerializer):
    order_id = serializers.UUIDField(read_only=True)

    class Meta:
        model = DeliveryConfirmation
        fields = ["id", "order_id", "method", "confirmed_at", "note"]
        read_only_fields = fields


class DeliveryDetailView(generics.RetrieveAPIView):
    serializer_class = DeliverySerializer
    permission_classes = [IsAuthenticated]

    def get_queryset(self):
        user = self.request.user
        qs = DeliveryConfirmation.objects.select_related("order")
        if user.is_staff:
            return qs
        return qs.filter(order__buyer=user) | qs.filter(order__seller=user)
