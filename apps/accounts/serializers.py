from __future__ import annotations

from django.conf import settings
from django.contrib.auth import get_user_model
from django.core.exceptions import ValidationError as DjangoValidationError
from rest_framework import serializers
from rest_framework.exceptions import AuthenticationFailed
from rest_framework_simplejwt.serializers import TokenObtainPairSerializer

from apps.universities.models import University
from common.validators import mask_phone, normalize_phone

from .models import (
    OTPCode,
    StudentDocument,
    StudentProfile,
    StudentVerificationRequest,
)

UserModel = get_user_model()


class UserSelfSerializer(serializers.ModelSerializer):
    profile_status = serializers.SerializerMethodField()
    university = serializers.SerializerMethodField()

    class Meta:
        model = UserModel
        fields = [
            "id",
            "phone",
            "full_name",
            "email",
            "is_phone_verified",
            "is_staff",
            "profile_status",
            "university",
            "date_joined",
        ]
        read_only_fields = [
            "id",
            "phone",
            "is_phone_verified",
            "is_staff",
            "date_joined",
            "profile_status",
            "university",
        ]

    def get_profile_status(self, obj) -> str | None:
        profile = getattr(obj, "student_profile", None)
        return profile.verification_status if profile else None

    def get_university(self, obj) -> dict | None:
        profile = getattr(obj, "student_profile", None)
        if not profile:
            return None
        return {"id": profile.university_id, "name": profile.university.name}


class PublicUserSerializer(serializers.ModelSerializer):
    display_name = serializers.CharField(source="full_name", read_only=True)
    is_verified_student = serializers.BooleanField(read_only=True)

    class Meta:
        model = UserModel
        fields = ["id", "display_name", "is_verified_student"]


class StudentProfileSerializer(serializers.ModelSerializer):
    university = serializers.SerializerMethodField()
    phone = serializers.CharField(source="user.phone", read_only=True)

    class Meta:
        model = StudentProfile
        fields = [
            "id",
            "phone",
            "full_name",
            "student_number",
            "university",
            "verification_status",
            "verified_at",
            "rejection_reason",
            "created_at",
            "updated_at",
        ]
        read_only_fields = [
            "id",
            "phone",
            "university",
            "verification_status",
            "verified_at",
            "rejection_reason",
            "created_at",
            "updated_at",
        ]

    def get_university(self, obj) -> dict:
        return {"id": obj.university_id, "name": obj.university.name, "city": obj.university.city}

    def validate(self, attrs):
        instance = self.instance
        if instance and instance.is_verified:
            identity_fields = {"full_name", "student_number"}
            if any(field in attrs for field in identity_fields):
                raise serializers.ValidationError(
                    {"detail": "Identity fields cannot be changed after verification."}
                )
        return attrs


class RegisterSerializer(serializers.Serializer):
    phone = serializers.CharField(max_length=20)
    password = serializers.CharField(write_only=True, trim_whitespace=False, max_length=128)
    password_confirm = serializers.CharField(
        write_only=True, trim_whitespace=False, max_length=128
    )
    full_name = serializers.CharField(max_length=150)
    university = serializers.PrimaryKeyRelatedField(
        queryset=University.objects.filter(is_active=True), required=False, allow_null=True
    )
    student_number = serializers.CharField(max_length=40, required=False, allow_blank=True)

    def validate_phone(self, value):
        try:
            return normalize_phone(value)
        except DjangoValidationError as exc:
            raise serializers.ValidationError(exc.messages) from exc

    def validate(self, attrs):
        if attrs["password"] != attrs.pop("password_confirm"):
            raise serializers.ValidationError({"password_confirm": "Passwords do not match."})
        return attrs


class RegisterOTPRequestSerializer(serializers.Serializer):
    phone = serializers.CharField(max_length=20)

    def validate_phone(self, value):
        try:
            return normalize_phone(value)
        except DjangoValidationError as exc:
            raise serializers.ValidationError(exc.messages) from exc


class RegisterCompleteSerializer(RegisterSerializer):
    """Create an account after proving ownership of the phone with an OTP."""

    code = serializers.RegexField(r"^\d{6}$")


class RequestOTPSerializer(serializers.Serializer):
    phone = serializers.CharField(max_length=20)
    purpose = serializers.ChoiceField(
        choices=OTPCode.Purpose.choices, default=OTPCode.Purpose.LOGIN, required=False
    )

    def validate_phone(self, value):
        try:
            return normalize_phone(value)
        except DjangoValidationError as exc:
            raise serializers.ValidationError(exc.messages) from exc


class VerifyOTPSerializer(serializers.Serializer):
    phone = serializers.CharField(max_length=20)
    code = serializers.RegexField(r"^\d{6}$")
    purpose = serializers.ChoiceField(
        choices=OTPCode.Purpose.choices, default=OTPCode.Purpose.LOGIN, required=False
    )

    def validate_phone(self, value):
        try:
            return normalize_phone(value)
        except DjangoValidationError as exc:
            raise serializers.ValidationError(exc.messages) from exc


class PhoneTokenObtainPairSerializer(TokenObtainPairSerializer):
    username_field = "phone"

    def validate(self, attrs):
        try:
            attrs["phone"] = normalize_phone(attrs.get("phone", ""))
        except DjangoValidationError as exc:
            raise serializers.ValidationError({"phone": exc.messages}) from exc
        data = super().validate(attrs)
        if not self.user.is_phone_verified:
            raise AuthenticationFailed(
                "Phone number is not verified. Complete OTP verification first.",
                code="phone_not_verified",
            )
        if not self.user.is_active:
            raise AuthenticationFailed("Account is inactive.", code="account_inactive")
        data["user"] = UserSelfSerializer(self.user).data
        return data


class LogoutSerializer(serializers.Serializer):
    refresh = serializers.CharField()


class PasswordChangeSerializer(serializers.Serializer):
    current_password = serializers.CharField(
        write_only=True, trim_whitespace=False, max_length=128
    )
    new_password = serializers.CharField(
        write_only=True, trim_whitespace=False, max_length=128
    )
    new_password_confirm = serializers.CharField(
        write_only=True, trim_whitespace=False, max_length=128
    )

    def validate_current_password(self, value):
        user = self.context["request"].user
        if not user.check_password(value):
            raise serializers.ValidationError(
                "The current password is incorrect.", code="invalid_current_password"
            )
        return value

    def validate(self, attrs):
        if attrs["new_password"] != attrs["new_password_confirm"]:
            raise serializers.ValidationError(
                {"new_password_confirm": "Passwords do not match."},
                code="password_mismatch",
            )
        if attrs["new_password"] == attrs["current_password"]:
            raise serializers.ValidationError(
                {"new_password": "The new password must be different from the current password."},
                code="password_unchanged",
            )
        return attrs


class VerificationDocumentSerializer(serializers.ModelSerializer):
    class Meta:
        model = StudentDocument
        fields = ["id", "original_name", "content_type", "size", "created_at"]
        read_only_fields = fields


def _validate_document_magic(file_obj) -> None:
    header = file_obj.read(8)
    file_obj.seek(0)
    if header.startswith(b"%PDF"):
        file_obj.name = "document.pdf"
        return
    if header.startswith(b"\xff\xd8\xff"):
        file_obj.name = "document.jpg"
        return
    if header.startswith(b"\x89PNG\r\n\x1a\n"):
        file_obj.name = "document.png"
        return
    raise serializers.ValidationError("Document content is not a valid PDF, JPEG or PNG file.")


class StudentVerificationCreateSerializer(serializers.Serializer):
    document = serializers.FileField()
    note = serializers.CharField(required=False, allow_blank=True, max_length=1000)

    def validate_document(self, value):
        if value.size > settings.MAX_VERIFICATION_DOC_BYTES:
            raise serializers.ValidationError("Verification document is too large.")
        if value.content_type not in {"application/pdf", "image/jpeg", "image/png"}:
            raise serializers.ValidationError("Only PDF, JPEG and PNG documents are accepted.")
        _validate_document_magic(value)
        return value


class VerificationRequestSerializer(serializers.ModelSerializer):
    document = VerificationDocumentSerializer(read_only=True)
    status_display = serializers.CharField(source="get_status_display", read_only=True)

    class Meta:
        model = StudentVerificationRequest
        fields = [
            "id",
            "status",
            "status_display",
            "note",
            "admin_note",
            "document",
            "submitted_at",
            "reviewed_at",
        ]
        read_only_fields = fields


class VerificationStatusSerializer(serializers.Serializer):
    verification_status = serializers.CharField()
    latest_request = VerificationRequestSerializer(allow_null=True)


class AdminVerificationSerializer(serializers.ModelSerializer):
    user_id = serializers.IntegerField(source="profile.user_id", read_only=True)
    phone = serializers.CharField(source="profile.user.phone", read_only=True)
    full_name = serializers.CharField(source="profile.full_name", read_only=True)
    university = serializers.CharField(source="profile.university.name", read_only=True)
    student_number = serializers.CharField(source="profile.student_number", read_only=True)
    document = VerificationDocumentSerializer(read_only=True)
    document_url = serializers.SerializerMethodField()

    class Meta:
        model = StudentVerificationRequest
        fields = [
            "id",
            "user_id",
            "phone",
            "full_name",
            "university",
            "student_number",
            "status",
            "note",
            "admin_note",
            "document",
            "document_url",
            "submitted_at",
            "reviewed_at",
        ]
        read_only_fields = fields

    def get_document_url(self, obj) -> str | None:
        if not obj.document_id:
            return None
        request = self.context.get("request")
        path = f"/api/v1/admin/student-verifications/{obj.pk}/document/"
        return request.build_absolute_uri(path) if request else path


class AdminVerificationReviewSerializer(serializers.Serializer):
    decision = serializers.ChoiceField(choices=["APPROVE", "REJECT"])
    note = serializers.CharField(required=False, allow_blank=True, max_length=2000)


class AdminUserSerializer(serializers.ModelSerializer):
    profile_status = serializers.SerializerMethodField()
    university = serializers.SerializerMethodField()
    student_number = serializers.SerializerMethodField()
    listings_count = serializers.SerializerMethodField()
    orders_count = serializers.SerializerMethodField()

    class Meta:
        model = UserModel
        fields = [
            "id",
            "phone",
            "full_name",
            "email",
            "is_active",
            "is_staff",
            "is_superuser",
            "is_phone_verified",
            "profile_status",
            "university",
            "student_number",
            "listings_count",
            "orders_count",
            "date_joined",
        ]
        read_only_fields = fields

    def get_profile_status(self, obj) -> str | None:
        profile = getattr(obj, "student_profile", None)
        return profile.verification_status if profile else None

    def get_university(self, obj) -> str | None:
        profile = getattr(obj, "student_profile", None)
        return profile.university.name if profile else None

    def get_student_number(self, obj) -> str | None:
        profile = getattr(obj, "student_profile", None)
        return profile.student_number if profile else None

    def get_listings_count(self, obj) -> int:
        annotated = getattr(obj, "listings_count", None)
        return annotated if annotated is not None else obj.listings.count()

    def get_orders_count(self, obj) -> int:
        annotated = getattr(obj, "orders_count", None)
        return annotated if annotated is not None else obj.purchases.count()


class AdminUserStatusSerializer(serializers.Serializer):
    action = serializers.ChoiceField(choices=["SUSPEND", "REACTIVATE"])
    reason = serializers.CharField(allow_blank=False, max_length=2000)


class MaskedPhoneSerializer(serializers.Serializer):
    phone_masked = serializers.CharField()

    def to_representation(self, instance):
        return {"phone_masked": mask_phone(getattr(instance, "phone", ""))}
