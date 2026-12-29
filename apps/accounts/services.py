"""Account, OTP and student verification services."""

from __future__ import annotations

import hashlib
import hmac
import logging
import secrets
from dataclasses import dataclass
from datetime import timedelta

from django.conf import settings
from django.contrib.auth import get_user_model
from django.contrib.auth.password_validation import validate_password
from django.core.exceptions import ValidationError as DjangoValidationError
from django.db import IntegrityError, transaction
from django.utils import timezone
from django.utils.text import slugify

from apps.audit.services import record_audit
from common.exceptions import (
    BusinessError,
    ConflictError,
    ProviderDisabled,
    ProviderError,
    RateLimited,
)
from common.validators import normalize_phone

from .models import OTPCode, StudentDocument, StudentProfile, StudentVerificationRequest
from .sms import get_sms_provider

logger = logging.getLogger(__name__)
User = get_user_model()


@dataclass(frozen=True)
class OTPIssueResult:
    otp: OTPCode | None
    debug_code: str | None
    expires_at: object | None
    user_exists: bool


def _hash_otp(code: str) -> str:
    salt = secrets.token_hex(16)
    digest = hmac.new(
        settings.SECRET_KEY.encode("utf-8"),
        f"{salt}:{code}".encode("utf-8"),
        hashlib.sha256,
    ).hexdigest()
    return f"hmac_sha256${salt}${digest}"


def _check_otp(code: str, stored: str) -> bool:
    try:
        algorithm, salt, digest = stored.split("$", 2)
    except ValueError:
        return False
    if algorithm != "hmac_sha256":
        return False
    candidate = hmac.new(
        settings.SECRET_KEY.encode("utf-8"),
        f"{salt}:{code}".encode("utf-8"),
        hashlib.sha256,
    ).hexdigest()
    return hmac.compare_digest(candidate, digest)


def register_user(*, phone: str, password: str, full_name: str, university=None, student_number: str = ""):
    from apps.universities.models import University

    phone = normalize_phone(phone)
    full_name = (full_name or "").strip()
    if not full_name:
        raise BusinessError("Full name is required.", code="full_name_required")
    if User.objects.filter(phone=phone).exists():
        raise ConflictError("An account with this phone number already exists.", code="phone_exists")

    if university is None:
        university = (
            University.objects.filter(is_active=True, slug="bu-ali-sina").first()
            or University.objects.filter(is_active=True).order_by("id").first()
        )
    if university is None or not university.is_active:
        raise BusinessError("A valid active university is required.", code="invalid_university")

    user = User(phone=phone, full_name=full_name)
    try:
        validate_password(password, user=user)
    except DjangoValidationError as exc:
        raise BusinessError(" ".join(exc.messages), code="weak_password") from exc

    try:
        with transaction.atomic():
            user.set_password(password)
            user.save()
            profile = StudentProfile.objects.create(
                user=user,
                university=university,
                student_number=(student_number or "").strip(),
                full_name=full_name,
            )
            record_audit(
                actor=None,
                action="account.registered",
                entity=user,
                metadata={"profile_id": profile.pk, "university_id": university.pk},
            )
    except IntegrityError as exc:
        raise ConflictError(
            "The phone number or student number is already registered.",
            code="duplicate_account",
        ) from exc
    return user, profile


def revoke_refresh_tokens(user) -> None:
    """Blacklist every outstanding refresh token for an account."""
    # Imported here to avoid loading the blacklist app during settings/bootstrap.
    from rest_framework_simplejwt.token_blacklist.models import (
        BlacklistedToken,
        OutstandingToken,
    )

    for token in OutstandingToken.objects.filter(user=user):
        BlacklistedToken.objects.get_or_create(token=token)


def change_password(*, user, current_password: str, new_password: str):
    """Change an authenticated user's password and revoke old refresh tokens.

    The caller receives a fresh token pair after this function returns so the
    current device stays signed in while every other refresh token is invalid.
    """
    if not user.check_password(current_password):
        raise BusinessError(
            "The current password is incorrect.", code="invalid_current_password"
        )
    try:
        validate_password(new_password, user=user)
    except DjangoValidationError as exc:
        raise BusinessError(" ".join(exc.messages), code="weak_password") from exc

    with transaction.atomic():
        user.set_password(new_password)
        user.save(update_fields=["password", "updated_at"])
        revoke_refresh_tokens(user)
        record_audit(
            actor=user,
            action="account.password_changed",
            entity=user,
            metadata={},
        )
    return user


def set_user_active(*, user, admin, active: bool, reason: str, request=None):
    """Suspend or reactivate a regular account from the admin panel.

    The endpoint is deliberately defensive: staff cannot lock themselves out,
    superusers are protected, and every change requires a written reason and
    revokes outstanding refresh tokens.
    """
    if user.pk == admin.pk:
        raise BusinessError(
            "You cannot change the status of your own account.", code="self_status_change"
        )
    if user.is_superuser:
        raise BusinessError(
            "Superuser accounts cannot be suspended from this endpoint.",
            code="protected_account",
        )
    if not (reason or "").strip():
        raise BusinessError("A reason is required.", code="reason_required")

    with transaction.atomic():
        user = User.objects.select_for_update().get(pk=user.pk)
        if user.is_active == active:
            raise ConflictError(
                "The account already has the requested status.", code="account_status_unchanged"
            )
        user.is_active = active
        user.save(update_fields=["is_active", "updated_at"])
        if not active:
            revoke_refresh_tokens(user)
        record_audit(
            actor=admin,
            action="admin.user_reactivated" if active else "admin.user_suspended",
            entity=user,
            metadata={"reason": reason},
            request=request,
        )
        from apps.notifications.services import notify

        notify(
            user,
            type="SECURITY",
            title="Account reactivated" if active else "Account suspended",
            body=reason,
            metadata={"reason": reason},
        )
    return user


def request_otp(*, phone: str, purpose: str, request=None) -> OTPIssueResult:
    phone = normalize_phone(phone)
    now = timezone.now()
    user = User.objects.filter(phone=phone, is_active=True).first()

    if not settings.SMS_PROVIDER_ENABLED and not settings.OTP_DEBUG_RETURN_CODE:
        raise ProviderDisabled(
            "OTP delivery is unavailable until an SMS provider is configured.",
            code="sms_provider_disabled",
        )

    cooldown = timedelta(seconds=settings.OTP_RESEND_COOLDOWN_SECONDS)
    last = OTPCode.objects.filter(phone=phone, purpose=purpose).order_by("-created_at").first()
    if last and last.created_at > now - cooldown:
        raise RateLimited("Please wait before requesting another OTP.", code="otp_cooldown")
    hourly_count = OTPCode.objects.filter(
        phone=phone, created_at__gte=now - timedelta(hours=1)
    ).count()
    if hourly_count >= settings.OTP_MAX_PER_HOUR:
        raise RateLimited("OTP request limit reached for this phone.", code="otp_rate_limited")

    # Do not reveal whether an unknown phone is registered. No code is stored or
    # delivered for an unknown/inactive phone.
    if user is None:
        return OTPIssueResult(otp=None, debug_code=None, expires_at=None, user_exists=False)

    code = f"{secrets.randbelow(1_000_000):06d}"
    expires_at = now + timedelta(seconds=settings.OTP_TTL_SECONDS)
    with transaction.atomic():
        OTPCode.objects.filter(
            phone=phone, purpose=purpose, consumed_at__isnull=True
        ).update(consumed_at=now)
        otp = OTPCode.objects.create(
            user=user,
            phone=phone,
            purpose=purpose,
            code_hash=_hash_otp(code),
            expires_at=expires_at,
            max_attempts=settings.OTP_MAX_ATTEMPTS,
            requester_ip=getattr(request, "META", {}).get("REMOTE_ADDR") if request else None,
        )
        record_audit(
            actor=user,
            action="otp.requested",
            entity=otp,
            metadata={"purpose": purpose},
            request=request,
        )

    # The SMS provider call is an external network operation. It must never run
    # while a database transaction or row lock is held: a slow provider would
    # otherwise hold the connection and block OTP writes for this phone.
    try:
        get_sms_provider().send_otp(phone, code, purpose)
    except Exception as exc:
        OTPCode.objects.filter(pk=otp.pk, consumed_at__isnull=True).update(consumed_at=now)
        record_audit(
            actor=user,
            action="otp.delivery_failed",
            entity=otp,
            metadata={"purpose": purpose},
            request=request,
        )
        raise ProviderError(
            "OTP delivery failed; please try again later.",
            code="otp_delivery_failed",
        ) from exc

    debug_code = code if settings.OTP_DEBUG_RETURN_CODE else None
    return OTPIssueResult(
        otp=otp, debug_code=debug_code, expires_at=expires_at, user_exists=True
    )


def request_registration_otp(*, phone: str, request=None) -> OTPIssueResult:
    """Send a pre-registration OTP to a phone that has no account yet.

    This is deliberately separate from ``request_otp`` so the login endpoint
    keeps its privacy-preserving behaviour for unknown phones while the
    multi-step registration flow can prove phone ownership before asking for
    profile data.
    """

    phone = normalize_phone(phone)
    now = timezone.now()

    if User.objects.filter(phone=phone).exists():
        raise ConflictError(
            "An account with this phone number already exists.", code="phone_exists"
        )
    if not settings.SMS_PROVIDER_ENABLED and not settings.OTP_DEBUG_RETURN_CODE:
        raise ProviderDisabled(
            "OTP delivery is unavailable until an SMS provider is configured.",
            code="sms_provider_disabled",
        )

    cooldown = timedelta(seconds=settings.OTP_RESEND_COOLDOWN_SECONDS)
    last = (
        OTPCode.objects.filter(phone=phone, purpose=OTPCode.Purpose.PHONE_VERIFICATION)
        .order_by("-created_at")
        .first()
    )
    if last and last.created_at > now - cooldown:
        raise RateLimited("Please wait before requesting another OTP.", code="otp_cooldown")
    hourly_count = OTPCode.objects.filter(
        phone=phone, created_at__gte=now - timedelta(hours=1)
    ).count()
    if hourly_count >= settings.OTP_MAX_PER_HOUR:
        raise RateLimited("OTP request limit reached for this phone.", code="otp_rate_limited")

    code = f"{secrets.randbelow(1_000_000):06d}"
    expires_at = now + timedelta(seconds=settings.OTP_TTL_SECONDS)
    with transaction.atomic():
        OTPCode.objects.filter(
            phone=phone,
            purpose=OTPCode.Purpose.PHONE_VERIFICATION,
            consumed_at__isnull=True,
        ).update(consumed_at=now)
        otp = OTPCode.objects.create(
            user=None,
            phone=phone,
            purpose=OTPCode.Purpose.PHONE_VERIFICATION,
            code_hash=_hash_otp(code),
            expires_at=expires_at,
            max_attempts=settings.OTP_MAX_ATTEMPTS,
            requester_ip=getattr(request, "META", {}).get("REMOTE_ADDR") if request else None,
        )
        record_audit(
            actor=None,
            action="otp.requested",
            entity=otp,
            metadata={"purpose": "REGISTER"},
            request=request,
        )

    try:
        get_sms_provider().send_otp(phone, code, OTPCode.Purpose.PHONE_VERIFICATION)
    except Exception as exc:
        OTPCode.objects.filter(pk=otp.pk, consumed_at__isnull=True).update(consumed_at=now)
        record_audit(
            actor=None,
            action="otp.delivery_failed",
            entity=otp,
            metadata={"purpose": "REGISTER"},
            request=request,
        )
        raise ProviderError(
            "OTP delivery failed; please try again later.",
            code="otp_delivery_failed",
        ) from exc

    return OTPIssueResult(
        otp=otp,
        debug_code=code if settings.OTP_DEBUG_RETURN_CODE else None,
        expires_at=expires_at,
        user_exists=False,
    )


def register_user_with_otp(
    *,
    phone: str,
    code: str,
    password: str,
    full_name: str,
    university=None,
    student_number: str = "",
    request=None,
):
    """Verify a pre-registration OTP and create a phone-verified account."""

    from apps.universities.models import University

    phone = normalize_phone(phone)
    full_name = (full_name or "").strip()
    if not full_name:
        raise BusinessError("Full name is required.", code="full_name_required")
    if User.objects.filter(phone=phone).exists():
        raise ConflictError(
            "An account with this phone number already exists.", code="phone_exists"
        )

    if university is None:
        university = (
            University.objects.filter(is_active=True, slug="bu-ali-sina").first()
            or University.objects.filter(is_active=True).order_by("id").first()
        )
    if university is None or not university.is_active:
        raise BusinessError("A valid active university is required.", code="invalid_university")

    # Validate the password before spending the OTP so a weak password does not
    # force the user to request another code.
    probe_user = User(phone=phone, full_name=full_name)
    try:
        validate_password(password, user=probe_user)
    except DjangoValidationError as exc:
        raise BusinessError(" ".join(exc.messages), code="weak_password") from exc

    now = timezone.now()
    profile = None
    with transaction.atomic():
        otp = (
            OTPCode.objects.select_for_update()
            .filter(
                phone=phone,
                purpose=OTPCode.Purpose.PHONE_VERIFICATION,
                consumed_at__isnull=True,
            )
            .order_by("-created_at")
            .first()
        )
        if otp is None or otp.expires_at <= now:
            raise BusinessError("OTP is invalid or expired.", code="otp_invalid")
        if otp.attempts >= otp.max_attempts:
            raise RateLimited("Too many incorrect OTP attempts.", code="otp_attempts_exceeded")

        otp.attempts += 1
        otp.save(update_fields=["attempts", "updated_at"])
        if _check_otp(code, otp.code_hash):
            otp.consumed_at = now
            otp.save(update_fields=["consumed_at", "updated_at"])
            user, profile = register_user(
                phone=phone,
                password=password,
                full_name=full_name,
                university=university,
                student_number=student_number,
            )
            user.is_phone_verified = True
            user.phone_verified_at = now
            user.save(update_fields=["is_phone_verified", "phone_verified_at", "updated_at"])
            record_audit(
                actor=user,
                action="otp.verified",
                entity=otp,
                metadata={"purpose": "REGISTER"},
                request=request,
            )

    if profile is None:
        # The attempt increment must survive the request: raise after the
        # transaction so brute-force protection stays effective.
        raise BusinessError("OTP is invalid or expired.", code="otp_invalid")

    return User.objects.get(pk=profile.user_id), profile


def verify_otp(*, phone: str, code: str, purpose: str = OTPCode.Purpose.LOGIN):
    phone = normalize_phone(phone)
    now = timezone.now()
    verified_user = None
    with transaction.atomic():
        otp = (
            OTPCode.objects.select_for_update()
            .filter(phone=phone, purpose=purpose, consumed_at__isnull=True)
            .order_by("-created_at")
            .first()
        )
        if otp is None or otp.expires_at <= now:
            raise BusinessError("OTP is invalid or expired.", code="otp_invalid")
        if otp.attempts >= otp.max_attempts:
            raise RateLimited("Too many incorrect OTP attempts.", code="otp_attempts_exceeded")
        otp.attempts += 1
        otp.save(update_fields=["attempts", "updated_at"])
        if _check_otp(code, otp.code_hash):
            otp.consumed_at = now
            otp.save(update_fields=["consumed_at", "updated_at"])
            verified_user = otp.user or User.objects.filter(phone=phone, is_active=True).first()
            if verified_user is None or not verified_user.is_active:
                # A correct code for an unusable account is rejected without
                # consuming it; this still rolls back the attempt increment.
                raise BusinessError("Account is not available.", code="account_unavailable")
            if not verified_user.is_phone_verified:
                verified_user.is_phone_verified = True
                verified_user.phone_verified_at = now
                verified_user.save(
                    update_fields=["is_phone_verified", "phone_verified_at", "updated_at"]
                )
            record_audit(
                actor=verified_user,
                action="otp.verified",
                entity=otp,
                metadata={"purpose": purpose},
            )
    # Exit the transaction before raising so the failed-attempt counter is
    # committed. Rolling it back would make brute-force protection ineffective.
    if verified_user is None:
        raise BusinessError("OTP is invalid or expired.", code="otp_invalid")
    return verified_user


def submit_student_verification(
    *, profile: StudentProfile, document_file, note: str = "", request=None
):
    if profile.verification_status == StudentProfile.VerificationStatus.VERIFIED:
        raise ConflictError("Student profile is already verified.", code="already_verified")
    if profile.verification_status == StudentProfile.VerificationStatus.PENDING:
        raise ConflictError("A verification request is already pending.", code="verification_pending")
    if profile.verification_status == StudentProfile.VerificationStatus.SUSPENDED:
        raise BusinessError("Suspended profiles cannot submit verification.", code="profile_suspended")
    full_name = (profile.full_name or profile.user.full_name or "").strip()
    if not full_name:
        raise BusinessError("A full name is required for verification.", code="full_name_required")

    with transaction.atomic():
        document = StudentDocument.objects.create(
            profile=profile,
            file=document_file,
            original_name=(getattr(document_file, "name", "document") or "document")[:180],
            content_type=getattr(document_file, "content_type", "application/octet-stream")[:80],
            size=getattr(document_file, "size", 0),
        )
        verification = StudentVerificationRequest.objects.create(
            profile=profile,
            document=document,
            note=note,
            status=StudentVerificationRequest.Status.PENDING,
        )
        profile.verification_status = StudentProfile.VerificationStatus.PENDING
        profile.rejection_reason = ""
        profile.full_name = full_name
        profile.save(update_fields=["verification_status", "rejection_reason", "full_name", "updated_at"])
        record_audit(
            actor=profile.user,
            action="student_verification.submitted",
            entity=verification,
            metadata={"document_id": document.pk},
            request=request,
        )
        from apps.notifications.services import notify_admins

        notify_admins(
            type="VERIFICATION",
            title="New student verification request",
            body=f"Verification request {verification.pk} is awaiting review.",
            metadata={"verification_request_id": verification.pk},
        )
    return verification


def review_student_verification(
    *, verification: StudentVerificationRequest, admin, approve: bool, note: str, request=None
):
    if not approve and not (note or "").strip():
        raise BusinessError("A rejection reason is required.", code="rejection_reason_required")
    with transaction.atomic():
        verification = (
            StudentVerificationRequest.objects.select_for_update()
            .select_related("profile", "profile__user")
            .get(pk=verification.pk)
        )
        if verification.status != StudentVerificationRequest.Status.PENDING:
            raise ConflictError("This verification request is already reviewed.", code="already_reviewed")
        now = timezone.now()
        profile = verification.profile
        verification.reviewed_at = now
        verification.reviewed_by = admin
        verification.admin_note = note
        if approve:
            verification.status = StudentVerificationRequest.Status.APPROVED
            profile.verification_status = StudentProfile.VerificationStatus.VERIFIED
            profile.verified_at = now
            profile.verified_by = admin
            profile.rejection_reason = ""
        else:
            verification.status = StudentVerificationRequest.Status.REJECTED
            profile.verification_status = StudentProfile.VerificationStatus.REJECTED
            profile.verified_at = None
            profile.verified_by = None
            profile.rejection_reason = note
        verification.save()
        profile.save()
        record_audit(
            actor=admin,
            action="student_verification.approved" if approve else "student_verification.rejected",
            entity=verification,
            metadata={"profile_id": profile.pk},
            request=request,
        )
        from apps.notifications.services import notify

        notify(
            profile.user,
            type="VERIFICATION",
            title="Student verification approved" if approve else "Student verification rejected",
            body=note or "",
            metadata={"verification_request_id": verification.pk},
        )
    return verification


def default_university_name() -> str:
    return "Bu-Ali Sina University"


def default_university_slug() -> str:
    return slugify(default_university_name())
