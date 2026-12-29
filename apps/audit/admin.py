from django.contrib import admin

from .models import AuditLog


@admin.register(AuditLog)
class AuditLogAdmin(admin.ModelAdmin):
    list_display = ["id", "actor", "action", "entity_type", "entity_id", "created_at"]
    list_filter = ["action", "entity_type"]
    search_fields = ["action", "entity_type", "entity_id", "actor__phone"]
    readonly_fields = [field.name for field in AuditLog._meta.fields]

    def has_add_permission(self, request):
        return False

    def has_delete_permission(self, request, obj=None):
        return False
