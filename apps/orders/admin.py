from django.contrib import admin

from .models import CancellationRequest, Order, OrderItem, OrderStatusEvent


class OrderItemInline(admin.TabularInline):
    model = OrderItem
    extra = 0
    readonly_fields = [field.name for field in OrderItem._meta.fields]
    can_delete = False


@admin.register(Order)
class OrderAdmin(admin.ModelAdmin):
    list_display = ["id", "kind", "status", "buyer", "seller", "total_amount_rial", "created_at"]
    list_filter = ["kind", "status", "delivery_method"]
    search_fields = ["id", "buyer__phone", "seller__phone"]
    inlines = [OrderItemInline]
    readonly_fields = [field.name for field in Order._meta.fields]

    def has_add_permission(self, request):
        return False

    def has_delete_permission(self, request, obj=None):
        return False


@admin.register(CancellationRequest)
class CancellationRequestAdmin(admin.ModelAdmin):
    list_display = ["id", "order", "requested_by", "status", "created_at", "decided_at"]
    list_filter = ["status"]
    readonly_fields = [field.name for field in CancellationRequest._meta.fields]

    def has_add_permission(self, request):
        return False

    def has_delete_permission(self, request, obj=None):
        return False


@admin.register(OrderStatusEvent)
class OrderStatusEventAdmin(admin.ModelAdmin):
    list_display = ["order", "from_status", "to_status", "actor", "created_at"]
    readonly_fields = [field.name for field in OrderStatusEvent._meta.fields]

    def has_add_permission(self, request):
        return False

    def has_delete_permission(self, request, obj=None):
        return False
