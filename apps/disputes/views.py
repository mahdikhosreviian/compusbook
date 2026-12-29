from __future__ import annotations

from django.shortcuts import get_object_or_404
from rest_framework import generics, status
from rest_framework.permissions import IsAdminUser, IsAuthenticated
from rest_framework.response import Response
from rest_framework.views import APIView

from apps.orders.models import Order

from .models import Dispute
from .serializers import (
    AdminDisputeResolveSerializer,
    DisputeActionCreateSerializer,
    DisputeCreateSerializer,
    DisputeSerializer,
)
from .services import add_dispute_action, open_dispute, resolve_dispute


def _visible_disputes(user):
    qs = Dispute.objects.select_related("order", "opened_by").prefetch_related("actions__actor")
    if user.is_staff:
        return qs
    return qs.filter(order__buyer=user) | qs.filter(order__seller=user)


class OrderDisputeCreateView(APIView):
    serializer_class = DisputeCreateSerializer
    permission_classes = [IsAuthenticated]
    throttle_scope = "sensitive"

    def post(self, request, pk):
        order = get_object_or_404(Order, pk=pk)
        serializer = DisputeCreateSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        dispute = open_dispute(
            order=order,
            actor=request.user,
            reason=serializer.validated_data["reason"],
            description=serializer.validated_data["description"],
            request=request,
        )
        return Response(DisputeSerializer(dispute).data, status=status.HTTP_201_CREATED)


class DisputeListView(generics.ListAPIView):
    serializer_class = DisputeSerializer
    permission_classes = [IsAuthenticated]
    queryset = Dispute.objects.none()
    filterset_fields = ["status", "reason", "order"]
    ordering_fields = ["created_at", "status"]

    def get_queryset(self):
        return _visible_disputes(self.request.user)


class DisputeDetailView(generics.RetrieveAPIView):
    serializer_class = DisputeSerializer
    permission_classes = [IsAuthenticated]

    def get_queryset(self):
        return _visible_disputes(self.request.user)


class DisputeActionCreateView(APIView):
    serializer_class = DisputeActionCreateSerializer
    permission_classes = [IsAuthenticated]

    def post(self, request, pk):
        dispute = get_object_or_404(Dispute.objects.select_related("order"), pk=pk)
        if (
            not request.user.is_staff
            and request.user.id not in {dispute.order.buyer_id, dispute.order.seller_id}
        ):
            from rest_framework.exceptions import PermissionDenied

            raise PermissionDenied("You are not a party to this dispute.")
        serializer = DisputeActionCreateSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        entry = add_dispute_action(
            dispute=dispute,
            actor=request.user,
            note=serializer.validated_data["note"],
            action=serializer.validated_data["action"],
            request=request,
        )
        dispute.refresh_from_db()
        from .serializers import DisputeActionSerializer

        return Response(DisputeActionSerializer(entry).data, status=status.HTTP_201_CREATED)


class AdminDisputeListView(generics.ListAPIView):
    serializer_class = DisputeSerializer
    permission_classes = [IsAdminUser]
    queryset = Dispute.objects.select_related("order", "opened_by").prefetch_related("actions__actor")
    filterset_fields = ["status", "reason", "order"]
    search_fields = ["id", "order__id", "description"]
    ordering_fields = ["created_at", "status"]


class AdminDisputeResolveView(APIView):
    serializer_class = AdminDisputeResolveSerializer
    permission_classes = [IsAdminUser]
    throttle_scope = "sensitive"

    def post(self, request, pk):
        dispute = get_object_or_404(Dispute, pk=pk)
        serializer = AdminDisputeResolveSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        dispute = resolve_dispute(
            dispute=dispute,
            admin=request.user,
            decision=serializer.validated_data["decision"],
            note=serializer.validated_data["note"],
            request=request,
        )
        refund = None
        if serializer.validated_data.get("issue_full_refund"):
            from apps.refunds.serializers import RefundSerializer
            from apps.refunds.services import admin_full_refund

            refund = admin_full_refund(
                order=dispute.order,
                admin=request.user,
                reason=f"Dispute {dispute.pk} resolved for buyer: {serializer.validated_data['note']}",
                request=request,
            )
        payload = DisputeSerializer(dispute).data
        if refund is not None:
            payload["refund"] = RefundSerializer(refund).data
        return Response(payload)
