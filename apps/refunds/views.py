from __future__ import annotations

from django.shortcuts import get_object_or_404
from rest_framework import generics, status
from rest_framework.permissions import IsAdminUser, IsAuthenticated
from rest_framework.response import Response
from rest_framework.views import APIView

from apps.orders.models import Order
from common.exceptions import NotFoundError

from .models import Refund
from .serializers import (
    AdminFullRefundSerializer,
    RefundDecisionSerializer,
    RefundRequestSerializer,
    RefundSerializer,
)
from .services import admin_full_refund, decide_refund, process_approved_refund, request_refund


def _visible_refunds(user):
    qs = Refund.objects.select_related("order", "payment")
    if user.is_staff:
        return qs
    return qs.filter(order__buyer=user) | qs.filter(order__seller=user)


class OrderRefundRequestView(APIView):
    serializer_class = RefundRequestSerializer
    permission_classes = [IsAuthenticated]
    throttle_scope = "sensitive"

    def post(self, request, pk):
        order = get_object_or_404(Order, pk=pk)
        serializer = RefundRequestSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        refund = request_refund(
            order=order,
            actor=request.user,
            amount_rial=serializer.validated_data.get("amount_rial"),
            reason=serializer.validated_data["reason"],
            idempotency_key=request.headers.get("Idempotency-Key", ""),
            request=request,
        )
        return Response(RefundSerializer(refund).data, status=status.HTTP_201_CREATED)


class RefundListView(generics.ListAPIView):
    serializer_class = RefundSerializer
    permission_classes = [IsAuthenticated]
    queryset = Refund.objects.none()
    filterset_fields = ["status", "method", "order"]
    ordering_fields = ["created_at", "amount_rial"]

    def get_queryset(self):
        return _visible_refunds(self.request.user)


class RefundDetailView(generics.RetrieveAPIView):
    serializer_class = RefundSerializer
    permission_classes = [IsAuthenticated]

    def get_queryset(self):
        return _visible_refunds(self.request.user)


class AdminRefundListView(generics.ListAPIView):
    serializer_class = RefundSerializer
    permission_classes = [IsAdminUser]
    queryset = Refund.objects.select_related("order", "payment").all()
    filterset_fields = ["status", "method", "origin", "order"]
    search_fields = ["id", "order__id", "reason"]
    ordering_fields = ["created_at", "amount_rial", "status"]


class AdminRefundDecisionView(APIView):
    serializer_class = RefundDecisionSerializer
    permission_classes = [IsAdminUser]
    throttle_scope = "sensitive"

    def post(self, request, pk):
        refund = get_object_or_404(Refund, pk=pk)
        serializer = RefundDecisionSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        refund = decide_refund(
            refund=refund,
            admin=request.user,
            approve=serializer.validated_data["decision"] == "APPROVE",
            note=serializer.validated_data.get("note", ""),
            request=request,
        )
        return Response(RefundSerializer(refund).data)


class AdminRefundProcessView(APIView):
    serializer_class = RefundSerializer
    permission_classes = [IsAdminUser]

    def post(self, request, pk):
        refund = get_object_or_404(Refund, pk=pk)
        refund = process_approved_refund(refund=refund, admin=request.user, request=request)
        return Response(RefundSerializer(refund).data)


class AdminOrderFullRefundView(APIView):
    serializer_class = AdminFullRefundSerializer
    permission_classes = [IsAdminUser]
    throttle_scope = "sensitive"

    def post(self, request, pk):
        order = get_object_or_404(Order, pk=pk)
        serializer = AdminFullRefundSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        refund = admin_full_refund(
            order=order,
            admin=request.user,
            reason=serializer.validated_data["reason"],
            request=request,
        )
        if refund is None:
            raise NotFoundError("No successful payment exists for this order.")
        return Response(RefundSerializer(refund).data)
