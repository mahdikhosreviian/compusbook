"""Accounts, OTP, student identity and manual verification."""

from __future__ import annotations

import uuid
from pathlib import Path

from django.conf import settings
from django.contrib.auth.models import AbstractBaseUser, BaseUserManager, PermissionsMixin
from django.core.exceptions import ValidationError
from django.db import models
from django.db.models import Q
from django.utils import timezone

from common.models import TimeStampedModel
from common.storage import private_storage
from common.validators import safe_filename


class UserManager(BaseUserManager):
    use_in_migrations = True

    def _create_user(self, phone: str, password: str | None, **extra_fields):
        if not phone:
            raise ValueError("A phone number is required.")
        from common.validators import normalize_phone

        phone = normalize_phone(phone)
        user = self.model(phone=phone, **extra_fields)
        if password:
            user.set_password(password)
        else:
            user.set_unusable_password()
        user.save(using=self._db)
        return user

    def create_user(self, phone: str, password: str | None = None, **extra_fields):
        extra_fields.setdefault("is_staff", False)
        extra_fields.setdefault("is_superuser", False)
        return self._create_user(phone, password, **extra_fields)

    def create_superuser(self, phone: str, password: str | None = None, **extra_fields):
        extra_fields.setdefault("is_staff", True)
        extra_fields.setdefault("is_superuser", True)
        extra_fields.setdefault("is_active", True)
        extra_fields.setdefault("is_phone_verified", True)
        extra_fields.setdefault("phone_verified_at", timezone.now())
        if extra_fields.get("is_staff") is not True:
            raise ValueError("Superuser must have is_staff=True.")
        if extra_fields.get("is_superuser") is not True:
            raise ValueError("Superuser must have is_superuser=True.")
        return self._create_user(phone, password, **extra_fields)


class User(AbstractBaseUser, PermissionsMixin):
    phone = models.CharField(max_length=13, unique=True)
    full_name = models.CharField(max_length=150, blank=True)
    email = models.EmailField(blank=True)
    is_active = models.BooleanField(default=True)
    is_staff = models.BooleanField(default=False)
    is_phone_verified = models.BooleanField(default=False)
    phone_verified_at = models.DateTimeField(null=True, blank=True)
    date_joined = models.DateTimeField(default=timezone.now)
    updated_at = models.DateTimeField(auto_now=True)

    objects = UserManager()

    USERNAME_FIELD = "phone"
    REQUIRED_FIELDS: list[str] = []

    class Meta:
        ordering = ["-date_joined"]
        indexes = [models.Index(fields=["full_name"], name="user_fullname_idx")]

    def clean(self):
        from common.validators import normalize_phone

        try:
            self.phone = normalize_phone(self.phone)
        except ValidationError as exc:
            raise ValidationError({"phone": exc.messages}) from exc

    def save(self, *args, **kwargs):
        from common.validators import normalize_phone

        if self.phone:
            self.phone = normalize_phone(self.phone)
        super().save(*args, **kwargs)

    def get_full_name(self) -> str:
        return self.full_name.strip()

    def get_short_name(self) -> str:
        return self.full_name.split(" ")[0] if self.full_name else self.phone

    @property
    def is_verified_student(self) -> bool:
        profile = getattr(self, "student_profile", None)
        return bool(profile and profile.verification_status == StudentProfile.VerificationStatus.VERIFIED)

    def __str__(self) -> str:
        from common.validators import mask_phone

        return f"{self.full_name or 'User'} ({mask_phone(self.phone)})"


class StudentProfile(TimeStampedModel):
    class VerificationStatus(models.TextChoices):
        UNVERIFIED = "UNVERIFIED", "Unverified"
        PENDING = "PENDING", "Pending review"
        VERIFIED = "VERIFIED", "Verified"
        REJECTED = "REJECTED", "Rejected"
        SUSPENDED = "SUSPENDED", "Suspended"

    user = models.OneToOneField(
        settings.AUTH_USER_MODEL, on_delete=models.CASCADE, related_name="student_profile"
    )
    university = models.ForeignKey(
        "universities.University", on_delete=models.PROTECT, related_name="student_profiles"
    )
    student_number = models.CharField(max_length=40, blank=True)
    full_name = models.CharField(max_length=150, blank=True)
    verification_status = models.CharField(
        max_length=16, choices=VerificationStatus.choices, default=VerificationStatus.UNVERIFIED
    )
    verified_at = models.DateTimeField(null=True, blank=True)
    verified_by = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name="verified_student_profiles",
    )
    rejection_reason = models.TextField(blank=True)

    class Meta:
        constraints = [
            models.UniqueConstraint(
                fields=["university", "student_number"],
                condition=~Q(student_number=""),
                name="uniq_student_number_per_university",
            )
        ]
        indexes = [models.Index(fields=["verification_status"], name="student_status_idx")]

    @property
    def is_verified(self) -> bool:
        return self.verification_status == self.VerificationStatus.VERIFIED

    def __str__(self) -> str:
        return f"{self.user_id}:{self.verification_status}"


def verification_document_path(instance: "StudentDocument", filename: str) -> str:
    suffix = Path(safe_filename(filename)).suffix or ".bin"
    return f"verification/{instance.profile_id}/{uuid.uuid4().hex}{suffix}"


class StudentDocument(TimeStampedModel):
    profile = models.ForeignKey(
        StudentProfile, on_delete=models.CASCADE, related_name="documents"
    )
    file = models.FileField(upload_to=verification_document_path, storage=private_storage)
    original_name = models.CharField(max_length=180)
    content_type = models.CharField(max_length=80)
    size = models.PositiveIntegerField()
    is_active = models.BooleanField(default=True)

    class Meta:
        indexes = [models.Index(fields=["profile", "is_active"], name="doc_profile_active_idx")]

    def __str__(self) -> str:
        return f"document {self.pk} for profile {self.profile_id}"


class StudentVerificationRequest(TimeStampedModel):
    class Status(models.TextChoices):
        PENDING = "PENDING", "Pending"
        APPROVED = "APPROVED", "Approved"
        REJECTED = "REJECTED", "Rejected"

    profile = models.ForeignKey(
        StudentProfile, on_delete=models.CASCADE, related_name="verification_requests"
    )
    document = models.ForeignKey(
        StudentDocument,
        on_delete=models.PROTECT,
        null=True,
        blank=True,
        related_name="verification_requests",
    )
    status = models.CharField(max_length=12, choices=Status.choices, default=Status.PENDING)
    note = models.TextField(blank=True)
    admin_note = models.TextField(blank=True)
    submitted_at = models.DateTimeField(default=timezone.now)
    reviewed_at = models.DateTimeField(null=True, blank=True)
    reviewed_by = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name="reviewed_student_verifications",
    )

    class Meta:
        ordering = ["-submitted_at"]
        constraints = [
            models.UniqueConstraint(
                fields=["profile"],
                condition=Q(status="PENDING"),
                name="uniq_pending_verification_per_profile",
            )
        ]
        indexes = [models.Index(fields=["status", "submitted_at"], name="verif_status_idx")]

    def __str__(self) -> str:
        return f"verification {self.pk} ({self.status})"


class OTPCode(TimeStampedModel):
    class Purpose(models.TextChoices):
        LOGIN = "LOGIN", "Login / phone verification"
        PHONE_VERIFICATION = "PHONE_VERIFICATION", "Phone verification"

    user = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.CASCADE,
        null=True,
        blank=True,
        related_name="otp_codes",
    )
    phone = models.CharField(max_length=13)
    purpose = models.CharField(max_length=20, choices=Purpose.choices, default=Purpose.LOGIN)
    code_hash = models.CharField(max_length=160)
    expires_at = models.DateTimeField()
    attempts = models.PositiveSmallIntegerField(default=0)
    max_attempts = models.PositiveSmallIntegerField(default=5)
    consumed_at = models.DateTimeField(null=True, blank=True)
    requester_ip = models.GenericIPAddressField(null=True, blank=True)

    class Meta:
        ordering = ["-created_at"]
        indexes = [
            models.Index(fields=["phone", "purpose", "created_at"], name="otp_lookup_idx"),
            models.Index(fields=["expires_at", "consumed_at"], name="otp_expiry_idx"),
        ]
        constraints = [
            models.CheckConstraint(
                condition=Q(attempts__gte=0), name="otp_attempts_non_negative"
            )
        ]

    def is_expired(self) -> bool:
        return timezone.now() >= self.expires_at

    def __str__(self) -> str:
        return f"otp {self.pk} ({self.purpose})"
