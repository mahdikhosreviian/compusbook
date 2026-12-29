from __future__ import annotations

from django.shortcuts import get_object_or_404
from rest_framework import mixins, status, viewsets
from rest_framework.decorators import action
from rest_framework.permissions import IsAdminUser, IsAuthenticated
from rest_framework.response import Response
from rest_framework.views import APIView

from apps.deliveries.services import confirm_in_person_delivery
from apps.deliveries.views import DeliverySerializer

from .models import CancellationRequest, Order
from .serializers import (
    AdminCancellationDecisionSerializer,
    CancellationRequestCreateSerializer,
    CancellationRequestSerializer,
    OrderCreateSerializer,
    OrderSerializer,
)
from .services import create_c2c_order, create_cancellation_request, decide_cancellation_request


class OrderViewSet(
    mixins.CreateModelMixin,
    mixins.ListModelMixin,
    mixins.RetrieveModelMixin,
    viewsets.GenericViewSet,
):
    serializer_class = OrderSerializer
    permission_classes = [IsAuthenticated]
    # Schema-generation fallback; request-time visibility is enforced in
    # get_queryset().
    queryset = Order.objects.none()
    filterset_fields = ["status", "kind", "delivery_method"]
    search_fields = ["item__title_snapshot", "id"]
    ordering_fields = ["created_at", "status", "total_amount_rial"]

    def get_queryset(self):
        user = self.request.user
        qs = (
            Order.objects.select_related(
                "buyer",
                "seller",
                "item",
                "commission",
                "listing",
                "sourcing_offer",
            )
            .prefetch_related("payments")
            .all()
        )
        if user.is_staff:
            return qs
        return qs.filter(buyer=user) | qs.filter(seller=user)

    def create(self, request, *args, **kwargs):
        serializer = OrderCreateSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        order = create_c2c_order(
            buyer=request.user,
            listing_id=serializer.validated_data["listing"].pk,
            request=request,
        )
        order = self.get_queryset().get(pk=order.pk)
        return Response(OrderSerializer(order, context={"request": request}).data, status=201)

    @action(detail=True, methods=["post"], url_path="cancel-request")
    def cancel_request(self, request, pk=None):
        order = self.get_object()
        serializer = CancellationRequestCreateSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        updated, cancellation = create_cancellation_request(
            order=order,
            actor=request.user,
            reason=serializer.validated_data["reason"],
            request=request,
        )
        updated = self.get_queryset().get(pk=updated.pk)
        payload = {"order": OrderSerializer(updated, context={"request": request}).data}
        payload["cancellation_request"] = (
            CancellationRequestSerializer(cancellation).data if cancellation else None
        )
        return Response(payload, status=status.HTTP_200_OK)

    @action(detail=True, methods=["post"], url_path="confirm-delivery")
    def confirm_delivery(self, request, pk=None):
        order = self.get_object()
        delivery, created = confirm_in_person_delivery(
            order=order,
            actor=request.user,
            note=(request.data.get("note") or "")[:2000],
            request=request,
        )
        order = self.get_queryset().get(pk=order.pk)
        return Response(
            {
                "order": OrderSerializer(order, context={"request": request}).data,
                "delivery": DeliverySerializer(delivery).data,
                "created": created,
            },
            status=status.HTTP_200_OK,
        )


class AdminCancellationListView(APIView):
    serializer_class = CancellationRequestSerializer
    permission_classes = [IsAdminUser]

    def get(self, request):
        qs = CancellationRequest.objects.select_related("order", "requested_by").order_by("-created_at")
        status_filter = request.query_params.get("status")
        if status_filter:
            qs = qs.filter(status=status_filter)
        return Response(
            {
                "count": qs.count(),
                "results": [CancellationRequestSerializer(obj).data for obj in qs],
            }
        )


class AdminCancellationDecisionView(APIView):
    serializer_class = AdminCancellationDecisionSerializer
    permission_classes = [IsAdminUser]

    def post(self, request, pk: int):
        cancellation = get_object_or_404(CancellationRequest, pk=pk)
        serializer = AdminCancellationDecisionSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        cancellation = decide_cancellation_request(
            cancellation=cancellation,
            admin=request.user,
            approve=serializer.validated_data["decision"] == "APPROVE",
            note=serializer.validated_data.get("note", ""),
            request=request,
        )
        return Response(CancellationRequestSerializer(cancellation).data)
