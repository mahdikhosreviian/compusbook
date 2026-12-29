from django.contrib import admin
from django.contrib.auth.admin import UserAdmin as BaseUserAdmin

from .models import OTPCode, StudentDocument, StudentProfile, StudentVerificationRequest, User


@admin.register(User)
class UserAdmin(BaseUserAdmin):
    ordering = ["phone"]
    list_display = ["phone", "full_name", "is_phone_verified", "is_staff", "is_active"]
    search_fields = ["phone", "full_name"]
    fieldsets = (
        (None, {"fields": ("phone", "password")}),
        ("Personal info", {"fields": ("full_name", "email")}),
        (
            "Permissions",
            {
                "fields": (
                    "is_active",
                    "is_staff",
                    "is_superuser",
                    "is_phone_verified",
                    "groups",
                    "user_permissions",
                )
            },
        ),
        ("Important dates", {"fields": ("last_login", "date_joined", "phone_verified_at")}),
    )
    add_fieldsets = (
        (
            None,
            {
                "classes": ("wide",),
                "fields": ("phone", "full_name", "password1", "password2", "is_staff"),
            },
        ),
    )


@admin.register(StudentProfile)
class StudentProfileAdmin(admin.ModelAdmin):
    list_display = ["user", "university", "verification_status", "student_number", "verified_at"]
    list_filter = ["verification_status", "university"]
    search_fields = ["user__phone", "user__full_name", "student_number"]
    readonly_fields = ["verified_at", "verified_by"]


@admin.register(StudentVerificationRequest)
class StudentVerificationRequestAdmin(admin.ModelAdmin):
    list_display = ["id", "profile", "status", "submitted_at", "reviewed_by", "reviewed_at"]
    list_filter = ["status"]
    readonly_fields = ["reviewed_at", "reviewed_by", "submitted_at"]


@admin.register(StudentDocument)
class StudentDocumentAdmin(admin.ModelAdmin):
    list_display = ["id", "profile", "original_name", "content_type", "size", "is_active"]
    readonly_fields = ["original_name", "content_type", "size", "created_at"]


@admin.register(OTPCode)
class OTPCodeAdmin(admin.ModelAdmin):
    list_display = ["id", "phone", "purpose", "expires_at", "attempts", "consumed_at", "created_at"]
    list_filter = ["purpose"]
    readonly_fields = [
        "user",
        "phone",
        "purpose",
        "code_hash",
        "expires_at",
        "attempts",
        "max_attempts",
        "consumed_at",
        "created_at",
        "updated_at",
    ]

    def has_add_permission(self, request):
        return False
