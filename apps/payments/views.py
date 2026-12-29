"""Payment API: buyer initiation, signed webhook, admin verification."""

from __future__ import annotations

import json
from datetime import timezone as dt_timezone

from django.shortcuts import get_object_or_404
from django.utils import timezone
from rest_framework import generics, status
from rest_framework.permissions import AllowAny, IsAdminUser, IsAuthenticated
from rest_framework.response import Response
from rest_framework.views import APIView

from apps.orders.models import Order
from common.exceptions import BusinessError, NotFoundError

from .models import Payment
from .serializers import (
    AdminPaymentSerializer,
    PaymentInitiationSerializer,
    PaymentSerializer,
    PaymentWebhookSerializer,
)
from .services import (
    handle_failed_webhook,
    handle_webhook,
    initiate_payment,
    verify_payment_server_side,
)

SUCCESS_STATUSES = {"SUCCESS", "SUCCEEDED", "VERIFIED", "PAID", "CAPTURED"}


class OrderPaymentInitiateView(APIView):
    serializer_class = PaymentInitiationSerializer
    permission_classes = [IsAuthenticated]
    throttle_scope = "payment"

    def post(self, request, pk):
        order = get_object_or_404(Order, pk=pk)
        idempotency_key = request.headers.get("Idempotency-Key", "")
        payment = initiate_payment(
            order=order,
            actor=request.user,
            idempotency_key=idempotency_key,
            request=request,
        )
        return Response(
            PaymentSerializer(payment).data,
            status=status.HTTP_201_CREATED,
        )


class PaymentDetailView(APIView):
    serializer_class = PaymentSerializer
    permission_classes = [IsAuthenticated]

    def get(self, request, pk):
        qs = Payment.objects.select_related("order")
        if not request.user.is_staff:
            qs = qs.filter(initiated_by=request.user)
        payment = qs.filter(pk=pk).first()
        if payment is None:
            raise NotFoundError("Payment not found.")
        return Response(PaymentSerializer(payment).data)


class PaymentWebhookView(APIView):
    serializer_class = PaymentWebhookSerializer
    permission_classes = [AllowAny]
    authentication_classes = []
    throttle_scope = "payment"

    def post(self, request, provider: str):
        raw_body = request.body
        try:
            data = json.loads(raw_body.decode("utf-8"))
        except (UnicodeDecodeError, json.JSONDecodeError) as exc:
            raise BusinessError("Invalid JSON payload.", code="invalid_json") from exc
        serializer = PaymentWebhookSerializer(data=data)
        serializer.is_valid(raise_exception=True)
        payload = serializer.validated_data
        signature = request.headers.get("X-Webhook-Signature", "")
        occurred_at = payload["occurred_at"]
        if timezone.is_naive(occurred_at):
            occurred_at = timezone.make_aware(occurred_at, dt_timezone.utc)
        if payload["status"].upper() in SUCCESS_STATUSES:
            payment, duplicate = handle_webhook(
                provider_code=provider,
                raw_body=raw_body,
                signature=signature,
                payload_data={**payload, "status": payload["status"].upper()},
                occurred_at=occurred_at,
                request=request,
            )
        else:
            payment, duplicate = handle_failed_webhook(
                provider_code=provider,
                raw_body=raw_body,
                signature=signature,
                payload_data={**payload, "status": payload["status"].upper()},
                occurred_at=occurred_at,
                request=request,
            )
        return Response(
            {
                "received": True,
                "duplicate": duplicate,
                "payment_id": str(payment.pk),
                "payment_status": payment.status,
            },
            status=status.HTTP_200_OK,
        )


class AdminPaymentListView(generics.ListAPIView):
    serializer_class = AdminPaymentSerializer
    permission_classes = [IsAdminUser]
    queryset = Payment.objects.select_related("order").prefetch_related("events").all()
    filterset_fields = ["status", "provider", "order"]
    search_fields = ["id", "provider_reference", "provider_transaction_id", "order__id"]
    ordering_fields = ["created_at", "amount_rial", "status"]


class AdminPaymentVerifyView(APIView):
    serializer_class = PaymentSerializer
    permission_classes = [IsAdminUser]
    throttle_scope = "payment"

    def post(self, request, pk):
        payment = get_object_or_404(Payment, pk=pk)
        payment = verify_payment_server_side(
            payment=payment, actor=request.user, request=request
        )
        return Response(PaymentSerializer(payment).data)


class AdminPaymentDetailView(generics.RetrieveAPIView):
    serializer_class = AdminPaymentSerializer
    permission_classes = [IsAdminUser]
    queryset = Payment.objects.select_related("order").prefetch_related("events").all()
