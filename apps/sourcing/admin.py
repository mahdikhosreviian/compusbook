from django.contrib import admin

from .models import BookRequest, InventoryItem, SourcingOffer, Supplier, SupplierPurchase


@admin.register(BookRequest)
class BookRequestAdmin(admin.ModelAdmin):
    list_display = ["id", "title", "author", "requester", "status", "created_at"]
    list_filter = ["status"]
    search_fields = ["title", "author", "isbn", "requester__phone"]
    readonly_fields = ["requester", "created_at", "updated_at"]


@admin.register(Supplier)
class SupplierAdmin(admin.ModelAdmin):
    list_display = ["name", "contact_name", "phone", "email", "is_active"]
    list_filter = ["is_active"]
    search_fields = ["name", "contact_name", "phone", "email"]


@admin.register(SourcingOffer)
class SourcingOfferAdmin(admin.ModelAdmin):
    list_display = ["id", "title_snapshot", "book_request", "supplier", "sale_price_rial", "status", "expires_at"]
    list_filter = ["status", "supplier"]
    search_fields = ["title_snapshot", "supplier__name"]
    readonly_fields = ["created_by", "created_at", "updated_at"]


@admin.register(SupplierPurchase)
class SupplierPurchaseAdmin(admin.ModelAdmin):
    list_display = [
        "id",
        "order",
        "offer",
        "supplier",
        "quantity",
        "unit_cost_rial",
        "status",
        "received_at",
    ]
    list_filter = ["status", "supplier"]
    search_fields = ["offer__title_snapshot", "invoice_reference", "supplier__name"]
    readonly_fields = ["order", "supplier", "created_at", "updated_at"]
    list_select_related = ["order", "offer", "supplier"]


@admin.register(InventoryItem)
class InventoryItemAdmin(admin.ModelAdmin):
    list_display = [
        "id",
        "book_edition",
        "copy_number",
        "purchase",
        "allocated_order",
        "condition",
        "cost_rial",
        "status",
        "created_at",
    ]
    list_filter = ["status", "condition"]
    search_fields = ["book_edition__book__title", "book_edition__book__author"]
    # Status changes go through the audited service/API transition rules.
    readonly_fields = ["status", "created_at", "updated_at"]
    list_select_related = ["book_edition", "purchase", "allocated_order"]
