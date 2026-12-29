from django.contrib import admin

from .models import DeliveryConfirmation


@admin.register(DeliveryConfirmation)
class DeliveryConfirmationAdmin(admin.ModelAdmin):
    list_display = ["order", "method", "confirmed_by", "confirmed_at"]
    readonly_fields = [field.name for field in DeliveryConfirmation._meta.fields]

    def has_add_permission(self, request):
        return False

    def has_delete_permission(self, request, obj=None):
        return False
