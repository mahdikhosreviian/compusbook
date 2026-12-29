from django.contrib import admin

from .models import BankVerificationAttempt, PayoutVerificationEvent, SellerPayoutAccount


class BankAttemptInline(admin.TabularInline):
    model = BankVerificationAttempt
    extra = 0
    can_delete = False
    readonly_fields = [field.name for field in BankVerificationAttempt._meta.fields]

    def has_add_permission(self, request, obj=None):
        return False


class PayoutEventInline(admin.TabularInline):
    model = PayoutVerificationEvent
    extra = 0
    can_delete = False
    readonly_fields = [field.name for field in PayoutVerificationEvent._meta.fields]

    def has_add_permission(self, request, obj=None):
        return False


@admin.register(SellerPayoutAccount)
class SellerPayoutAccountAdmin(admin.ModelAdmin):
    list_display = ["id", "user", "iban_masked_snapshot", "status", "is_default", "created_at"]
    list_filter = ["status", "is_default"]
    search_fields = ["user__phone", "account_holder_name", "iban_masked_snapshot"]
    inlines = [BankAttemptInline, PayoutEventInline]
    fields = [
        "id",
        "user",
        "iban_masked_display",
        "account_holder_name",
        "bank_name",
        "status",
        "is_default",
        "verified_at",
        "verified_by",
        "rejection_reason",
        "provider_success_at",
        "last_checked_at",
        "created_at",
        "updated_at",
    ]
    readonly_fields = fields

    @admin.display(description="IBAN (masked)")
    def iban_masked_display(self, obj):
        return obj.iban_masked

    def has_add_permission(self, request):
        return False

    def has_delete_permission(self, request, obj=None):
        return False


@admin.register(BankVerificationAttempt)
class BankVerificationAttemptAdmin(admin.ModelAdmin):
    list_display = ["id", "account", "provider", "status", "created_at"]
    list_filter = ["provider", "status"]
    readonly_fields = [field.name for field in BankVerificationAttempt._meta.fields]

    def has_add_permission(self, request):
        return False

    def has_delete_permission(self, request, obj=None):
        return False


@admin.register(PayoutVerificationEvent)
class PayoutVerificationEventAdmin(admin.ModelAdmin):
    list_display = ["id", "account", "event_type", "actor", "created_at"]
    list_filter = ["event_type"]
    readonly_fields = [field.name for field in PayoutVerificationEvent._meta.fields]

    def has_add_permission(self, request):
        return False

    def has_delete_permission(self, request, obj=None):
        return False
