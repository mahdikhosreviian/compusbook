from django.contrib import admin

from .models import JournalEntry, LedgerAccount, LedgerLine


class LedgerLineInline(admin.TabularInline):
    model = LedgerLine
    extra = 0
    can_delete = False
    readonly_fields = [field.name for field in LedgerLine._meta.fields]

    def has_add_permission(self, request, obj=None):
        return False


@admin.register(LedgerAccount)
class LedgerAccountAdmin(admin.ModelAdmin):
    list_display = ["code", "name", "type", "is_active"]
    list_filter = ["type", "is_active"]
    search_fields = ["code", "name"]


@admin.register(JournalEntry)
class JournalEntryAdmin(admin.ModelAdmin):
    list_display = ["id", "entry_type", "reference_type", "reference_id", "created_at"]
    list_filter = ["entry_type", "reference_type"]
    search_fields = ["reference_id", "description"]
    inlines = [LedgerLineInline]
    readonly_fields = [field.name for field in JournalEntry._meta.fields]

    def has_add_permission(self, request):
        return False

    def has_delete_permission(self, request, obj=None):
        return False


@admin.register(LedgerLine)
class LedgerLineAdmin(admin.ModelAdmin):
    list_display = ["id", "entry", "account", "debit_rial", "credit_rial"]
    list_filter = ["account"]
    readonly_fields = [field.name for field in LedgerLine._meta.fields]

    def has_add_permission(self, request):
        return False

    def has_delete_permission(self, request, obj=None):
        return False
