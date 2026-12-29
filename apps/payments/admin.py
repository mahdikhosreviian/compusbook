from django.contrib import admin

from .models import Payment, PaymentEvent


class PaymentEventInline(admin.TabularInline):
    model = PaymentEvent
    extra = 0
    can_delete = False
    readonly_fields = [field.name for field in PaymentEvent._meta.fields]

    def has_add_permission(self, request, obj=None):
        return False


@admin.register(Payment)
class PaymentAdmin(admin.ModelAdmin):
    list_display = ["id", "order", "provider", "status", "amount_rial", "created_at"]
    list_filter = ["status", "provider", "currency"]
    search_fields = ["id", "provider_reference", "provider_transaction_id", "order__id"]
    inlines = [PaymentEventInline]
    readonly_fields = [field.name for field in Payment._meta.fields]

    def has_add_permission(self, request):
        return False

    def has_delete_permission(self, request, obj=None):
        return False


@admin.register(PaymentEvent)
class PaymentEventAdmin(admin.ModelAdmin):
    list_display = ["id", "payment", "provider", "event_type", "signature_verified", "accepted", "created_at"]
    list_filter = ["provider", "event_type", "signature_verified", "accepted"]
    readonly_fields = [field.name for field in PaymentEvent._meta.fields]

    def has_add_permission(self, request):
        return False

    def has_delete_permission(self, request, obj=None):
        return False
