from __future__ import annotations

from django.shortcuts import get_object_or_404
from drf_spectacular.utils import extend_schema
from rest_framework import generics, status, viewsets
from rest_framework.permissions import IsAdminUser, IsAuthenticated
from rest_framework.response import Response
from rest_framework.views import APIView

from .models import BookRequest, InventoryItem, SourcingOffer, Supplier, SupplierPurchase
from .serializers import (
    AdminSourcingOfferSerializer,
    BookRequestCreateSerializer,
    BookRequestSerializer,
    InventoryItemSerializer,
    InventoryStatusSerializer,
    PurchaseCostUpdateSerializer,
    PurchaseFailSerializer,
    PurchaseReceiveSerializer,
    SourcingOfferCreateSerializer,
    SourcingOfferPublicSerializer,
    SupplierPurchaseCreateSerializer,
    SupplierPurchaseSerializer,
    SupplierSerializer,
)
from .services import (
    accept_sourcing_offer,
    cancel_book_request,
    create_book_request,
    create_manual_purchase,
    create_sourcing_offer,
    fail_supply,
    mark_purchase_received,
    update_inventory_status,
    update_purchase_costs,
)


class BookRequestListCreateView(generics.ListCreateAPIView):
    serializer_class = BookRequestSerializer
    permission_classes = [IsAuthenticated]
    queryset = BookRequest.objects.none()
    filterset_fields = ["status"]
    ordering_fields = ["created_at"]

    def get_queryset(self):
        qs = BookRequest.objects.all()
        if self.request.user.is_staff:
            return qs
        return qs.filter(requester=self.request.user)

    def create(self, request, *args, **kwargs):
        serializer = BookRequestCreateSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        book_request = create_book_request(requester=request.user, **serializer.validated_data)
        return Response(BookRequestSerializer(book_request).data, status=status.HTTP_201_CREATED)


class BookRequestDetailView(generics.RetrieveAPIView):
    serializer_class = BookRequestSerializer
    permission_classes = [IsAuthenticated]

    def get_queryset(self):
        if self.request.user.is_staff:
            return BookRequest.objects.all()
        return BookRequest.objects.filter(requester=self.request.user)


class BookRequestCancelView(APIView):
    serializer_class = BookRequestSerializer
    permission_classes = [IsAuthenticated]

    def post(self, request, pk):
        book_request = get_object_or_404(BookRequest, pk=pk)
        book_request = cancel_book_request(
            book_request=book_request,
            actor=request.user,
            reason=request.data.get("reason", ""),
            request=request,
        )
        return Response(BookRequestSerializer(book_request).data)


class SourcingOfferListView(generics.ListAPIView):
    serializer_class = SourcingOfferPublicSerializer
    permission_classes = [IsAuthenticated]
    queryset = SourcingOffer.objects.none()
    filterset_fields = ["status", "book_request"]
    ordering_fields = ["created_at", "expires_at"]

    def get_queryset(self):
        qs = SourcingOffer.objects.select_related("book_request", "book_edition__book")
        if self.request.user.is_staff:
            return qs
        return qs.filter(book_request__requester=self.request.user)


class SourcingOfferAcceptView(APIView):
    serializer_class = SourcingOfferPublicSerializer
    permission_classes = [IsAuthenticated]
    throttle_scope = "sensitive"

    def post(self, request, pk):
        offer = get_object_or_404(SourcingOffer, pk=pk)
        order = accept_sourcing_offer(offer=offer, buyer=request.user, request=request)
        return Response(
            {
                "order_id": str(order.pk),
                "order_status": order.status,
                "quote_expires_at": order.quote_expires_at,
                "total_amount_rial": order.total_amount_rial,
            },
            status=status.HTTP_201_CREATED,
        )


class AdminBookRequestListView(generics.ListAPIView):
    serializer_class = BookRequestSerializer
    permission_classes = [IsAdminUser]
    queryset = BookRequest.objects.select_related("requester").all()
    filterset_fields = ["status", "requester"]
    search_fields = ["title", "author", "isbn", "requester__phone"]
    ordering_fields = ["created_at"]


class AdminSourcingOfferListCreateView(APIView):
    serializer_class = SourcingOfferCreateSerializer
    permission_classes = [IsAdminUser]

    @extend_schema(operation_id="v1_admin_sourcing_offers_list")
    def get(self, request):
        qs = SourcingOffer.objects.select_related("supplier", "book_request", "book_edition")
        return Response({"results": AdminSourcingOfferSerializer(qs, many=True).data})

    def post(self, request):
        serializer = SourcingOfferCreateSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        offer = create_sourcing_offer(
            actor=request.user,
            book_request=serializer.validated_data.pop("book_request"),
            **serializer.validated_data,
        )
        return Response(AdminSourcingOfferSerializer(offer).data, status=status.HTTP_201_CREATED)


class AdminSourcingOfferDetailView(generics.RetrieveAPIView):
    serializer_class = AdminSourcingOfferSerializer
    permission_classes = [IsAdminUser]
    queryset = SourcingOffer.objects.select_related("supplier", "book_request", "book_edition").all()


class AdminSupplierViewSet(viewsets.ModelViewSet):
    serializer_class = SupplierSerializer
    permission_classes = [IsAdminUser]
    queryset = Supplier.objects.all()
    filterset_fields = ["is_active"]
    search_fields = ["name", "contact_name", "phone", "email"]


class AdminSupplierPurchaseListView(generics.ListAPIView):
    serializer_class = SupplierPurchaseSerializer
    permission_classes = [IsAdminUser]
    queryset = SupplierPurchase.objects.select_related("order", "offer", "supplier").all()
    filterset_fields = ["status", "supplier", "offer"]
    search_fields = ["offer__title_snapshot", "invoice_reference", "supplier__name"]
    ordering_fields = ["created_at", "received_at"]


class AdminSupplierPurchaseDetailView(generics.RetrieveAPIView):
    serializer_class = SupplierPurchaseSerializer
    permission_classes = [IsAdminUser]
    queryset = SupplierPurchase.objects.select_related("order", "offer", "supplier").all()


class AdminSupplierPurchaseCreateView(APIView):
    serializer_class = SupplierPurchaseCreateSerializer
    permission_classes = [IsAdminUser]

    def post(self, request):
        serializer = SupplierPurchaseCreateSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        purchase = create_manual_purchase(
            offer=serializer.validated_data["offer"],
            actor=request.user,
            quantity=serializer.validated_data["quantity"],
            unit_cost_rial=serializer.validated_data["unit_cost_rial"],
            direct_cost_rial=serializer.validated_data.get("direct_cost_rial", 0),
            invoice_reference=serializer.validated_data.get("invoice_reference", ""),
            request=request,
        )
        return Response(SupplierPurchaseSerializer(purchase).data, status=status.HTTP_201_CREATED)


class AdminSupplierPurchaseReceiveView(APIView):
    serializer_class = PurchaseReceiveSerializer
    permission_classes = [IsAdminUser]

    def post(self, request, pk):
        purchase = get_object_or_404(SupplierPurchase, pk=pk)
        serializer = PurchaseReceiveSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        purchase = mark_purchase_received(
            purchase=purchase,
            admin=request.user,
            invoice_reference=serializer.validated_data.get("invoice_reference", ""),
        )
        return Response(SupplierPurchaseSerializer(purchase).data)


class AdminSupplierPurchaseCostView(APIView):
    serializer_class = PurchaseCostUpdateSerializer
    permission_classes = [IsAdminUser]

    def patch(self, request, pk):
        purchase = get_object_or_404(SupplierPurchase, pk=pk)
        serializer = PurchaseCostUpdateSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        purchase = update_purchase_costs(
            purchase=purchase, actor=request.user, **serializer.validated_data
        )
        return Response(SupplierPurchaseSerializer(purchase).data)


class AdminSupplierPurchaseFailView(APIView):
    serializer_class = PurchaseFailSerializer
    permission_classes = [IsAdminUser]
    throttle_scope = "sensitive"

    def post(self, request, pk):
        purchase = get_object_or_404(SupplierPurchase, pk=pk)
        serializer = PurchaseFailSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        purchase = fail_supply(
            purchase=purchase,
            admin=request.user,
            reason=serializer.validated_data["reason"],
            request=request,
        )
        return Response(SupplierPurchaseSerializer(purchase).data)


class AdminInventoryListView(generics.ListAPIView):
    serializer_class = InventoryItemSerializer
    permission_classes = [IsAdminUser]
    queryset = InventoryItem.objects.select_related(
        "book_edition__book", "purchase", "allocated_order"
    ).all()
    filterset_fields = ["status", "book_edition", "condition", "purchase", "allocated_order"]
    search_fields = ["book_edition__book__title", "book_edition__book__author"]
    ordering_fields = ["created_at", "cost_rial"]


class AdminInventoryDetailView(generics.RetrieveAPIView):
    serializer_class = InventoryItemSerializer
    permission_classes = [IsAdminUser]
    queryset = InventoryItem.objects.select_related(
        "book_edition__book", "purchase", "allocated_order"
    ).all()


class AdminInventoryStatusView(APIView):
    serializer_class = InventoryStatusSerializer
    permission_classes = [IsAdminUser]

    def post(self, request, pk):
        item = get_object_or_404(InventoryItem, pk=pk)
        serializer = InventoryStatusSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        item = update_inventory_status(
            item=item,
            actor=request.user,
            status=serializer.validated_data["status"],
            notes=serializer.validated_data.get("notes", ""),
        )
        return Response(InventoryItemSerializer(item).data)
