from __future__ import annotations

from django.conf import settings
from django.shortcuts import get_object_or_404
from django.utils import timezone
from drf_spectacular.utils import extend_schema
from rest_framework import generics, status
from rest_framework.parsers import FormParser, MultiPartParser
from rest_framework.permissions import IsAdminUser
from rest_framework.response import Response
from rest_framework.views import APIView

from common.exceptions import BusinessError

from .models import ExternalTransaction, FinancialDiscrepancy, ReconciliationBatch
from .serializers import (
    DiscrepancyStatusSerializer,
    ExternalTransactionSerializer,
    FinancialDiscrepancySerializer,
    ReconciliationBatchCreateSerializer,
    ReconciliationBatchDetailSerializer,
    ReconciliationBatchSerializer,
    ReconciliationCSVImportSerializer,
    ReconciliationDryRunSerializer,
    ReconciliationImportSerializer,
)
from .services import (
    dry_run,
    get_or_create_batch,
    import_external_transactions,
    parse_csv_bytes,
    run_reconciliation,
    update_discrepancy_status,
)


class AdminReconciliationBatchListCreateView(APIView):
    serializer_class = ReconciliationBatchCreateSerializer
    permission_classes = [IsAdminUser]

    @extend_schema(operation_id="v1_admin_reconciliation_batches_list")
    def get(self, request):
        batches = ReconciliationBatch.objects.all()
        return Response({"results": ReconciliationBatchSerializer(batches, many=True).data})

    def post(self, request):
        serializer = ReconciliationBatchCreateSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        batch = get_or_create_batch(
            provider=serializer.validated_data["provider"],
            batch_date=serializer.validated_data.get("batch_date") or timezone.now().date(),
            actor=request.user,
        )
        return Response(ReconciliationBatchDetailSerializer(batch).data, status=status.HTTP_201_CREATED)


class AdminReconciliationBatchDetailView(generics.RetrieveAPIView):
    serializer_class = ReconciliationBatchDetailSerializer
    permission_classes = [IsAdminUser]
    queryset = ReconciliationBatch.objects.prefetch_related(
        "items", "discrepancies__actions", "external_transactions"
    ).all()


class AdminReconciliationImportView(APIView):
    serializer_class = ReconciliationImportSerializer
    permission_classes = [IsAdminUser]
    throttle_scope = "sensitive"

    def post(self, request, pk):
        batch = get_object_or_404(ReconciliationBatch, pk=pk)
        serializer = ReconciliationImportSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        result = import_external_transactions(
            batch=batch,
            rows=serializer.validated_data["transactions"],
            actor=request.user,
            request=request,
        )
        batch = result["batch"]
        if serializer.validated_data.get("run_after_import", True):
            run_reconciliation(batch, actor=request.user, request=request)
        batch.refresh_from_db()
        return Response(
            {
                "batch": ReconciliationBatchDetailSerializer(batch).data,
                "imported": result["imported"],
                "duplicates": result["duplicates"],
            }
        )


class AdminReconciliationCSVImportView(APIView):
    serializer_class = ReconciliationCSVImportSerializer
    permission_classes = [IsAdminUser]
    parser_classes = [MultiPartParser, FormParser]
    throttle_scope = "sensitive"

    def post(self, request, pk):
        batch = get_object_or_404(ReconciliationBatch, pk=pk)
        serializer = ReconciliationCSVImportSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        upload = serializer.validated_data["file"]
        if upload.size > settings.MAX_RECONCILIATION_FILE_BYTES:
            raise BusinessError("CSV file is too large.", code="file_too_large")
        rows = parse_csv_bytes(upload.read())
        result = import_external_transactions(
            batch=batch,
            rows=rows,
            actor=request.user,
            file_name=upload.name,
            request=request,
        )
        batch = result["batch"]
        if serializer.validated_data.get("run_after_import", True):
            run_reconciliation(batch, actor=request.user, request=request)
        batch.refresh_from_db()
        return Response(
            {
                "batch": ReconciliationBatchDetailSerializer(batch).data,
                "imported": result["imported"],
                "duplicates": result["duplicates"],
            }
        )


class AdminReconciliationRunView(APIView):
    serializer_class = ReconciliationBatchDetailSerializer
    permission_classes = [IsAdminUser]

    def post(self, request, pk):
        batch = get_object_or_404(ReconciliationBatch, pk=pk)
        report = run_reconciliation(batch, actor=request.user, request=request)
        return Response(report)


class AdminReconciliationDryRunView(APIView):
    serializer_class = ReconciliationDryRunSerializer
    permission_classes = [IsAdminUser]

    def post(self, request):
        serializer = ReconciliationDryRunSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        report = dry_run(
            provider=serializer.validated_data["provider"],
            rows=serializer.validated_data["transactions"],
        )
        return Response(report)


class AdminDiscrepancyListView(generics.ListAPIView):
    serializer_class = FinancialDiscrepancySerializer
    permission_classes = [IsAdminUser]
    queryset = FinancialDiscrepancy.objects.select_related(
        "batch", "order", "payment", "refund", "payout", "settlement_hold"
    ).prefetch_related("actions")
    filterset_fields = ["status", "type", "batch", "order"]
    search_fields = ["id", "description", "external_transaction__external_reference"]
    ordering_fields = ["created_at", "status", "type"]


class AdminDiscrepancyDetailView(generics.RetrieveAPIView):
    serializer_class = FinancialDiscrepancySerializer
    permission_classes = [IsAdminUser]
    queryset = FinancialDiscrepancy.objects.select_related(
        "batch", "order", "payment", "refund", "payout", "settlement_hold"
    ).prefetch_related("actions")


class AdminDiscrepancyStatusView(APIView):
    serializer_class = DiscrepancyStatusSerializer
    permission_classes = [IsAdminUser]
    throttle_scope = "sensitive"

    def post(self, request, pk):
        discrepancy = get_object_or_404(FinancialDiscrepancy, pk=pk)
        serializer = DiscrepancyStatusSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        discrepancy = update_discrepancy_status(
            discrepancy=discrepancy,
            admin=request.user,
            status=serializer.validated_data["status"],
            note=serializer.validated_data["note"],
            request=request,
        )
        return Response(FinancialDiscrepancySerializer(discrepancy).data)


class AdminExternalTransactionListView(generics.ListAPIView):
    serializer_class = ExternalTransactionSerializer
    permission_classes = [IsAdminUser]
    queryset = ExternalTransaction.objects.select_related("batch").all()
    filterset_fields = ["batch", "provider", "transaction_type"]
    search_fields = ["external_reference", "description"]
    ordering_fields = ["occurred_at", "amount_rial"]
