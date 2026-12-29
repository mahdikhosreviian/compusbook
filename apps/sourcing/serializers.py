from __future__ import annotations

from django.utils import timezone
from drf_spectacular.utils import extend_schema_serializer
from rest_framework import serializers

from apps.catalog.models import BookEdition

from .models import BookRequest, InventoryItem, SourcingOffer, Supplier, SupplierPurchase


@extend_schema_serializer(component_name="SourcingBookRequest")
class BookRequestSerializer(serializers.ModelSerializer):
    requester = serializers.IntegerField(source="requester_id", read_only=True)

    class Meta:
        model = BookRequest
        fields = [
            "id",
            "requester",
            "title",
            "author",
            "isbn",
            "edition_notes",
            "max_budget_rial",
            "status",
            "admin_note",
            "created_at",
            "updated_at",
        ]
        read_only_fields = ["id", "requester", "status", "admin_note", "created_at", "updated_at"]


class BookRequestCreateSerializer(serializers.ModelSerializer):
    edition_notes = serializers.CharField(required=False, allow_blank=True, max_length=2000)

    class Meta:
        model = BookRequest
        fields = ["title", "author", "isbn", "edition_notes", "max_budget_rial"]


class SupplierSerializer(serializers.ModelSerializer):
    class Meta:
        model = Supplier
        fields = ["id", "name", "contact_name", "phone", "email", "notes", "is_active", "created_at"]
        read_only_fields = ["id", "created_at"]


class SourcingOfferPublicSerializer(serializers.ModelSerializer):
    book_edition_title = serializers.CharField(
        source="book_edition.book.title", read_only=True, allow_null=True
    )

    class Meta:
        model = SourcingOffer
        fields = [
            "id",
            "book_request",
            "book_edition",
            "book_edition_title",
            "title_snapshot",
            "sale_price_rial",
            "quantity_available",
            "expires_at",
            "status",
            "notes",
            "created_at",
        ]
        read_only_fields = fields


class AdminSourcingOfferSerializer(serializers.ModelSerializer):
    supplier_name = serializers.CharField(source="supplier.name", read_only=True)
    expected_margin_rial = serializers.SerializerMethodField()

    class Meta:
        model = SourcingOffer
        fields = [
            "id",
            "book_request",
            "supplier",
            "supplier_name",
            "book_edition",
            "title_snapshot",
            "sale_price_rial",
            "supply_cost_rial",
            "direct_cost_rial",
            "expected_margin_rial",
            "quantity_available",
            "expires_at",
            "status",
            "notes",
            "created_by",
            "created_at",
            "updated_at",
        ]
        read_only_fields = [
            "id",
            "supplier_name",
            "expected_margin_rial",
            "created_by",
            "created_at",
            "updated_at",
        ]

    def get_expected_margin_rial(self, obj) -> int:
        return (
            int(obj.sale_price_rial)
            - int(obj.supply_cost_rial)
            - int(obj.direct_cost_rial)
        )


class SourcingOfferCreateSerializer(serializers.Serializer):
    book_request = serializers.PrimaryKeyRelatedField(queryset=BookRequest.objects.all())
    supplier = serializers.PrimaryKeyRelatedField(queryset=Supplier.objects.filter(is_active=True))
    book_edition = serializers.PrimaryKeyRelatedField(
        queryset=BookEdition.objects.all(), required=False, allow_null=True
    )
    title_snapshot = serializers.CharField(max_length=250, required=False, allow_blank=True)
    sale_price_rial = serializers.IntegerField(min_value=1)
    supply_cost_rial = serializers.IntegerField(min_value=0)
    direct_cost_rial = serializers.IntegerField(min_value=0, default=0)
    quantity_available = serializers.IntegerField(min_value=1, max_value=100, default=1)
    expires_at = serializers.DateTimeField()
    notes = serializers.CharField(required=False, allow_blank=True)

    def validate_expires_at(self, value):
        if value <= timezone.now():
            raise serializers.ValidationError("Offer expiry must be in the future.")
        return value


class SupplierPurchaseSerializer(serializers.ModelSerializer):
    supplier_name = serializers.CharField(source="supplier.name", read_only=True)
    offer_title = serializers.CharField(source="offer.title_snapshot", read_only=True)
    total_cost_rial = serializers.IntegerField(read_only=True)
    margin_rial = serializers.IntegerField(read_only=True)

    class Meta:
        model = SupplierPurchase
        fields = [
            "id",
            "order",
            "offer",
            "offer_title",
            "supplier",
            "supplier_name",
            "quantity",
            "unit_cost_rial",
            "direct_cost_rial",
            "total_cost_rial",
            "margin_rial",
            "status",
            "invoice_reference",
            "purchased_at",
            "received_at",
            "notes",
            "created_at",
            "updated_at",
        ]
        read_only_fields = [
            "id",
            "order",
            "supplier",
            "supplier_name",
            "offer_title",
            "total_cost_rial",
            "margin_rial",
            "created_at",
            "updated_at",
        ]


class SupplierPurchaseCreateSerializer(serializers.Serializer):
    offer = serializers.PrimaryKeyRelatedField(queryset=SourcingOffer.objects.all())
    quantity = serializers.IntegerField(min_value=1, max_value=100)
    unit_cost_rial = serializers.IntegerField(min_value=0)
    direct_cost_rial = serializers.IntegerField(min_value=0, default=0)
    invoice_reference = serializers.CharField(required=False, allow_blank=True, max_length=120)


class PurchaseReceiveSerializer(serializers.Serializer):
    invoice_reference = serializers.CharField(required=False, allow_blank=True, max_length=120)


class PurchaseFailSerializer(serializers.Serializer):
    reason = serializers.CharField(max_length=4000)


class PurchaseCostUpdateSerializer(serializers.Serializer):
    unit_cost_rial = serializers.IntegerField(min_value=0, required=False)
    direct_cost_rial = serializers.IntegerField(min_value=0, required=False)
    invoice_reference = serializers.CharField(required=False, allow_blank=True, max_length=120)
    notes = serializers.CharField(required=False, allow_blank=True)

    def validate(self, attrs):
        if not attrs:
            raise serializers.ValidationError("At least one field is required.")
        return attrs


class InventoryItemSerializer(serializers.ModelSerializer):
    book_title = serializers.CharField(source="book_edition.book.title", read_only=True)
    purchase = serializers.IntegerField(read_only=True, allow_null=True)

    class Meta:
        model = InventoryItem
        fields = [
            "id",
            "book_edition",
            "book_title",
            "purchase",
            "allocated_order",
            "copy_number",
            "condition",
            "cost_rial",
            "status",
            "notes",
            "created_at",
            "updated_at",
        ]
        read_only_fields = fields


class InventoryStatusSerializer(serializers.Serializer):
    status = serializers.ChoiceField(choices=InventoryItem.Status.choices)
    notes = serializers.CharField(required=False, allow_blank=True)
