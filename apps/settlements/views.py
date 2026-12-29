from __future__ import annotations

from django.shortcuts import get_object_or_404
from drf_spectacular.utils import extend_schema
from rest_framework import generics, status
from rest_framework.permissions import IsAdminUser, IsAuthenticated
from rest_framework.response import Response
from rest_framework.views import APIView

from .models import SellerPayout, SettlementBatch, SettlementHold
from .serializers import (
    SellerPayoutSerializer,
    SettlementBatchCreateSerializer,
    SettlementBatchDetailSerializer,
    SettlementBatchSerializer,
    SettlementHoldReleaseSerializer,
    SettlementHoldSerializer,
)
from .services import create_or_update_daily_batch, finalize_batch, process_payout, release_hold


class SellerPayoutListView(generics.ListAPIView):
    serializer_class = SellerPayoutSerializer
    permission_classes = [IsAuthenticated]
    queryset = SellerPayout.objects.none()
    filterset_fields = ["status", "batch"]
    ordering_fields = ["created_at", "paid_at", "amount_rial"]

    def get_queryset(self):
        return SellerPayout.objects.filter(seller=self.request.user).select_related(
            "batch", "order"
        ).prefetch_related("events")


class SellerPayoutDetailView(generics.RetrieveAPIView):
    serializer_class = SellerPayoutSerializer
    permission_classes = [IsAuthenticated]

    def get_queryset(self):
        return SellerPayout.objects.filter(seller=self.request.user).select_related(
            "batch", "order"
        ).prefetch_related("events")


class AdminSettlementBatchListCreateView(APIView):
    serializer_class = SettlementBatchCreateSerializer
    permission_classes = [IsAdminUser]

    @extend_schema(operation_id="v1_admin_settlement_batches_list")
    def get(self, request):
        batches = SettlementBatch.objects.all()
        return Response({"results": SettlementBatchSerializer(batches, many=True).data})

    def post(self, request):
        serializer = SettlementBatchCreateSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        batch = create_or_update_daily_batch(
            batch_date=serializer.validated_data.get("batch_date"),
            actor=request.user,
            request=request,
        )
        batch = SettlementBatch.objects.prefetch_related("payouts__events").get(pk=batch.pk)
        return Response(
            SettlementBatchDetailSerializer(batch).data, status=status.HTTP_201_CREATED
        )


class AdminSettlementBatchDetailView(generics.RetrieveAPIView):
    serializer_class = SettlementBatchDetailSerializer
    permission_classes = [IsAdminUser]
    queryset = SettlementBatch.objects.prefetch_related("payouts__events").all()


class AdminSettlementBatchFinalizeView(APIView):
    serializer_class = SettlementBatchSerializer
    permission_classes = [IsAdminUser]

    def post(self, request, pk):
        batch = get_object_or_404(SettlementBatch, pk=pk)
        batch = finalize_batch(batch=batch, admin=request.user, request=request)
        return Response(SettlementBatchSerializer(batch).data)


class AdminPayoutListView(generics.ListAPIView):
    serializer_class = SellerPayoutSerializer
    permission_classes = [IsAdminUser]
    queryset = SellerPayout.objects.select_related("batch", "order", "seller").prefetch_related("events")
    filterset_fields = ["status", "batch", "seller"]
    search_fields = ["id", "order__id", "seller__phone", "provider_reference"]
    ordering_fields = ["created_at", "amount_rial", "status"]


class AdminPayoutProcessView(APIView):
    serializer_class = SellerPayoutSerializer
    permission_classes = [IsAdminUser]
    throttle_scope = "sensitive"

    def post(self, request, pk):
        payout = get_object_or_404(SellerPayout, pk=pk)
        payout = process_payout(payout=payout, admin=request.user, request=request)
        return Response(SellerPayoutSerializer(payout).data)


class AdminSettlementHoldListView(generics.ListAPIView):
    serializer_class = SettlementHoldSerializer
    permission_classes = [IsAdminUser]
    queryset = SettlementHold.objects.select_related("order", "seller").all()
    filterset_fields = ["is_active", "source_type", "order", "seller"]
    ordering_fields = ["created_at", "is_active"]


class AdminSettlementHoldReleaseView(APIView):
    serializer_class = SettlementHoldReleaseSerializer
    permission_classes = [IsAdminUser]

    def post(self, request, pk):
        hold = get_object_or_404(SettlementHold, pk=pk)
        serializer = SettlementHoldReleaseSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        hold = release_hold(
            hold=hold,
            admin=request.user,
            note=serializer.validated_data["note"],
            request=request,
        )
        return Response(SettlementHoldSerializer(hold).data)
