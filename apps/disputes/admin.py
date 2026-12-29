from django.contrib import admin

from .models import Dispute, DisputeAction


class DisputeActionInline(admin.TabularInline):
    model = DisputeAction
    extra = 0
    can_delete = False
    readonly_fields = [field.name for field in DisputeAction._meta.fields]

    def has_add_permission(self, request, obj=None):
        return False


@admin.register(Dispute)
class DisputeAdmin(admin.ModelAdmin):
    list_display = ["id", "order", "opened_by", "reason", "status", "settlement_hold", "created_at"]
    list_filter = ["status", "reason", "settlement_hold"]
    search_fields = ["id", "order__id", "description"]
    inlines = [DisputeActionInline]
    readonly_fields = [field.name for field in Dispute._meta.fields]

    def has_add_permission(self, request):
        return False

    def has_delete_permission(self, request, obj=None):
        return False


@admin.register(DisputeAction)
class DisputeActionAdmin(admin.ModelAdmin):
    list_display = ["id", "dispute", "action", "actor", "created_at"]
    list_filter = ["action"]
    readonly_fields = [field.name for field in DisputeAction._meta.fields]

    def has_add_permission(self, request):
        return False

    def has_delete_permission(self, request, obj=None):
        return False
