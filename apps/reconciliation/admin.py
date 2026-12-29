from django.contrib import admin

from .models import (
    DiscrepancyAction,
    ExternalTransaction,
    FinancialDiscrepancy,
    ReconciliationBatch,
    ReconciliationItem,
)


class ReconciliationItemInline(admin.TabularInline):
    model = ReconciliationItem
    extra = 0
    can_delete = False
    readonly_fields = [field.name for field in ReconciliationItem._meta.fields]

    def has_add_permission(self, request, obj=None):
        return False


class FinancialDiscrepancyInline(admin.TabularInline):
    model = FinancialDiscrepancy
    extra = 0
    can_delete = False
    readonly_fields = [field.name for field in FinancialDiscrepancy._meta.fields]

    def has_add_permission(self, request, obj=None):
        return False


@admin.register(ReconciliationBatch)
class ReconciliationBatchAdmin(admin.ModelAdmin):
    list_display = ["id", "provider", "batch_date", "status", "matched_count", "discrepancy_count"]
    list_filter = ["status", "provider"]
    inlines = [ReconciliationItemInline, FinancialDiscrepancyInline]
    readonly_fields = [field.name for field in ReconciliationBatch._meta.fields]

    def has_add_permission(self, request):
        return False

    def has_delete_permission(self, request, obj=None):
        return False


@admin.register(ExternalTransaction)
class ExternalTransactionAdmin(admin.ModelAdmin):
    list_display = ["id", "provider", "external_reference", "transaction_type", "amount_rial", "occurred_at"]
    list_filter = ["provider", "transaction_type"]
    search_fields = ["external_reference", "description"]
    readonly_fields = [field.name for field in ExternalTransaction._meta.fields]

    def has_add_permission(self, request):
        return False

    def has_delete_permission(self, request, obj=None):
        return False


class DiscrepancyActionInline(admin.TabularInline):
    model = DiscrepancyAction
    extra = 0
    can_delete = False
    readonly_fields = [field.name for field in DiscrepancyAction._meta.fields]

    def has_add_permission(self, request, obj=None):
        return False


@admin.register(FinancialDiscrepancy)
class FinancialDiscrepancyAdmin(admin.ModelAdmin):
    list_display = ["id", "batch", "type", "status", "expected_amount_rial", "actual_amount_rial", "created_at"]
    list_filter = ["type", "status"]
    search_fields = ["id", "description"]
    inlines = [DiscrepancyActionInline]
    readonly_fields = [field.name for field in FinancialDiscrepancy._meta.fields]

    def has_add_permission(self, request):
        return False

    def has_delete_permission(self, request, obj=None):
        return False


@admin.register(ReconciliationItem)
class ReconciliationItemAdmin(admin.ModelAdmin):
    list_display = ["id", "batch", "internal_type", "internal_id", "match_status", "created_at"]
    list_filter = ["match_status", "internal_type"]
    readonly_fields = [field.name for field in ReconciliationItem._meta.fields]

    def has_add_permission(self, request):
        return False

    def has_delete_permission(self, request, obj=None):
        return False
