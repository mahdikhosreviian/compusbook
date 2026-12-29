from django.contrib import admin

from .models import PayoutEvent, SellerPayout, SettlementBatch, SettlementHold


class PayoutEventInline(admin.TabularInline):
    model = PayoutEvent
    extra = 0
    can_delete = False
    readonly_fields = [field.name for field in PayoutEvent._meta.fields]

    def has_add_permission(self, request, obj=None):
        return False


@admin.register(SettlementBatch)
class SettlementBatchAdmin(admin.ModelAdmin):
    list_display = ["id", "batch_date", "status", "total_amount_rial", "payout_count", "run_at"]
    list_filter = ["status"]
    readonly_fields = [field.name for field in SettlementBatch._meta.fields]

    def has_add_permission(self, request):
        return False

    def has_delete_permission(self, request, obj=None):
        return False


@admin.register(SellerPayout)
class SellerPayoutAdmin(admin.ModelAdmin):
    list_display = ["id", "batch", "seller", "order", "amount_rial", "status", "paid_at"]
    list_filter = ["status"]
    search_fields = ["id", "order__id", "seller__phone", "iban_masked_snapshot"]
    inlines = [PayoutEventInline]
    readonly_fields = [field.name for field in SellerPayout._meta.fields]

    def has_add_permission(self, request):
        return False

    def has_delete_permission(self, request, obj=None):
        return False


@admin.register(SettlementHold)
class SettlementHoldAdmin(admin.ModelAdmin):
    list_display = ["id", "order", "seller", "source_type", "reason", "is_active", "created_at"]
    list_filter = ["is_active", "source_type"]
    readonly_fields = [field.name for field in SettlementHold._meta.fields]

    def has_add_permission(self, request):
        return False

    def has_delete_permission(self, request, obj=None):
        return False


@admin.register(PayoutEvent)
class PayoutEventAdmin(admin.ModelAdmin):
    list_display = ["id", "payout", "event_type", "actor", "created_at"]
    list_filter = ["event_type"]
    readonly_fields = [field.name for field in PayoutEvent._meta.fields]

    def has_add_permission(self, request):
        return False

    def has_delete_permission(self, request, obj=None):
        return False
