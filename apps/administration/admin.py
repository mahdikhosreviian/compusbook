from django.contrib import admin

from .models import SettingChangeLog, SystemSetting


@admin.register(SystemSetting)
class SystemSettingAdmin(admin.ModelAdmin):
    list_display = ["key", "value", "is_sensitive", "updated_by", "updated_at"]
    search_fields = ["key"]
    readonly_fields = ["key", "updated_by", "created_at", "updated_at"]

    def has_add_permission(self, request):
        return False

    def has_delete_permission(self, request, obj=None):
        return False


@admin.register(SettingChangeLog)
class SettingChangeLogAdmin(admin.ModelAdmin):
    list_display = ["setting_key", "old_value", "new_value", "changed_by", "changed_at"]
    list_filter = ["setting_key"]
    readonly_fields = [field.name for field in SettingChangeLog._meta.fields]

    def has_add_permission(self, request):
        return False

    def has_delete_permission(self, request, obj=None):
        return False
