from django.contrib import admin

from .models import Listing, ListingImage, ListingReport


class ListingImageInline(admin.TabularInline):
    model = ListingImage
    extra = 0
    readonly_fields = ["image", "is_primary", "is_active", "sort_order", "created_at"]


@admin.register(Listing)
class ListingAdmin(admin.ModelAdmin):
    list_display = ["id", "book_edition", "seller", "condition", "price_rial", "status"]
    list_filter = ["status", "condition"]
    search_fields = ["book_edition__book__title", "seller__phone"]
    inlines = [ListingImageInline]
    readonly_fields = ["seller", "published_at", "sold_at", "created_at", "updated_at"]


@admin.register(ListingReport)
class ListingReportAdmin(admin.ModelAdmin):
    list_display = ["id", "listing", "reporter", "reason", "status", "created_at"]
    list_filter = ["status", "reason"]
    readonly_fields = ["listing", "reporter", "reason", "description", "created_at"]
