from django.contrib import admin

from .models import Refund


@admin.register(Refund)
class RefundAdmin(admin.ModelAdmin):
    list_display = ["id", "order", "payment", "origin", "amount_rial", "method", "status", "created_at"]
    list_filter = ["status", "method", "origin"]
    search_fields = ["id", "order__id", "payment__id", "reason"]
    readonly_fields = [field.name for field in Refund._meta.fields]

    def has_add_permission(self, request):
        return False

    def has_delete_permission(self, request, obj=None):
        return False
