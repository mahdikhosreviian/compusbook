"""Accounts, OTP and student-verification tests."""

from __future__ import annotations

from datetime import timedelta

import pytest
from django.conf import settings
from django.contrib.auth import get_user_model
from django.core.files.uploadedfile import SimpleUploadedFile
from django.utils import timezone

from apps.accounts.models import OTPCode, StudentProfile, StudentVerificationRequest
from apps.accounts.services import (
    register_user,
    request_otp,
    submit_student_verification,
    verify_otp,
)
from common.exceptions import BusinessError, ConflictError, ProviderError, RateLimited

User = get_user_model()
pytestmark = pytest.mark.django_db


def test_register_normalizes_phone_and_creates_unverified_profile(university):
    user, profile = register_user(
        phone="+98 912 123 4567",
        password="StrongPass!2345",
        full_name="Sara Ahmadi",
        university=university,
    )
    assert user.phone == "09121234567"
    assert profile.verification_status == StudentProfile.VerificationStatus.UNVERIFIED
    assert profile.full_name == "Sara Ahmadi"


def test_register_rejects_duplicate_phone(university):
    register_user(
        phone="09121234567",
        password="StrongPass!2345",
        full_name="Sara Ahmadi",
        university=university,
    )
    with pytest.raises(ConflictError):
        register_user(
            phone="+989121234567",
            password="StrongPass!2345",
            full_name="Other Name",
            university=university,
        )


def test_register_rejects_invalid_phone():
    from django.core.exceptions import ValidationError

    with pytest.raises(ValidationError):
        register_user(
            phone="12345",
            password="StrongPass!2345",
            full_name="Bad Phone",
        )


def test_register_requires_full_name(university):
    with pytest.raises(BusinessError):
        register_user(
            phone="09121234567",
            password="StrongPass!2345",
            full_name="   ",
            university=university,
        )


def test_register_api_ignores_privilege_fields(api_client, university):
    response = api_client.post(
        "/api/v1/auth/register/",
        {
            "phone": "09121234567",
            "password": "StrongPass!2345",
            "password_confirm": "StrongPass!2345",
            "full_name": "API User",
            "is_staff": True,
            "is_superuser": True,
        },
        format="json",
    )
    assert response.status_code == 201
    user = User.objects.get(phone="09121234567")
    assert user.is_staff is False
    assert user.is_superuser is False


def test_register_api_password_mismatch(api_client):
    response = api_client.post(
        "/api/v1/auth/register/",
        {
            "phone": "09121234567",
            "password": "StrongPass!2345",
            "password_confirm": "Different!2345",
            "full_name": "API User",
        },
        format="json",
    )
    assert response.status_code == 400
    assert "error" in response.json()


def test_otp_plaintext_is_not_stored_and_can_be_verified(student):
    result = request_otp(phone=student.phone, purpose=OTPCode.Purpose.LOGIN)
    assert result.debug_code and len(result.debug_code) == 6
    otp = OTPCode.objects.get(pk=result.otp.pk)
    assert result.debug_code not in otp.code_hash
    user = verify_otp(phone=student.phone, code=result.debug_code)
    assert user.pk == student.pk
    assert user.is_phone_verified is True


def test_otp_is_single_use(student):
    result = request_otp(phone=student.phone, purpose=OTPCode.Purpose.LOGIN)
    verify_otp(phone=student.phone, code=result.debug_code)
    with pytest.raises(BusinessError):
        verify_otp(phone=student.phone, code=result.debug_code)


def test_wrong_otp_increments_attempts(student):
    result = request_otp(phone=student.phone, purpose=OTPCode.Purpose.LOGIN)
    with pytest.raises(BusinessError):
        verify_otp(phone=student.phone, code="000000")
    otp = OTPCode.objects.get(pk=result.otp.pk)
    assert otp.attempts == 1
    assert otp.consumed_at is None


def test_otp_max_attempts_locks_code(student):
    result = request_otp(phone=student.phone, purpose=OTPCode.Purpose.LOGIN)
    code = result.debug_code
    for _ in range(5):
        with pytest.raises(BusinessError):
            verify_otp(phone=student.phone, code="000000")
    with pytest.raises(RateLimited):
        verify_otp(phone=student.phone, code=code)


def test_expired_otp_is_rejected(student):
    result = request_otp(phone=student.phone, purpose=OTPCode.Purpose.LOGIN)
    OTPCode.objects.filter(pk=result.otp.pk).update(
        expires_at=timezone.now() - timedelta(seconds=1)
    )
    with pytest.raises(BusinessError):
        verify_otp(phone=student.phone, code=result.debug_code)


def test_otp_resend_cooldown(make_user):
    from django.test import override_settings

    user = make_user()
    with override_settings(OTP_RESEND_COOLDOWN_SECONDS=60):
        first = request_otp(phone=user.phone, purpose=OTPCode.Purpose.LOGIN)
        with pytest.raises(RateLimited):
            request_otp(phone=user.phone, purpose=OTPCode.Purpose.LOGIN)
    # The service invalidates any older unconsumed code when a new one is issued;
    # with cooldown disabled we can verify that behaviour.
    with override_settings(OTP_RESEND_COOLDOWN_SECONDS=0):
        second = request_otp(phone=user.phone, purpose=OTPCode.Purpose.LOGIN)
    assert second.otp.pk != first.otp.pk


def test_otp_sms_call_is_outside_transaction_and_failure_consumes_code(
    monkeypatch, make_user
):
    from contextlib import contextmanager
    from types import SimpleNamespace

    from apps.accounts import services as account_services

    user = make_user()
    observed = {}
    depth = {"open": 0}
    real_atomic = account_services.transaction.atomic

    @contextmanager
    def tracked_atomic():
        depth["open"] += 1
        try:
            with real_atomic():
                yield
        finally:
            depth["open"] -= 1

    monkeypatch.setattr(
        account_services, "transaction", SimpleNamespace(atomic=tracked_atomic)
    )

    class FailingSmsProvider:
        def send_otp(self, phone, code, purpose):
            observed["open_transactions"] = depth["open"]
            observed["phone"] = phone
            raise RuntimeError("SMS gateway is unavailable")

    monkeypatch.setattr(account_services, "get_sms_provider", lambda: FailingSmsProvider())
    with pytest.raises(ProviderError) as exc:
        request_otp(phone=user.phone, purpose=OTPCode.Purpose.LOGIN)
    assert exc.value.default_code == "otp_delivery_failed"
    assert observed["open_transactions"] == 0

    otp = OTPCode.objects.get(user=user)
    assert otp.consumed_at is not None
    with pytest.raises(BusinessError) as verify_exc:
        verify_otp(phone=user.phone, code="000000")
    assert verify_exc.value.default_code == "otp_invalid"


def test_otp_hourly_rate_limit(make_user):
    from django.test import override_settings

    user = make_user()
    with override_settings(OTP_RESEND_COOLDOWN_SECONDS=0, OTP_MAX_PER_HOUR=1):
        request_otp(phone=user.phone, purpose=OTPCode.Purpose.LOGIN)
        with pytest.raises(RateLimited):
            request_otp(phone=user.phone, purpose=OTPCode.Purpose.LOGIN)


def test_registration_otp_flow_creates_verified_phone_account(api_client, university):
    request_response = api_client.post(
        "/api/v1/auth/register/request-otp/",
        {"phone": "09121112233"},
        format="json",
    )
    assert request_response.status_code == 200
    code = request_response.json()["debug_code"]

    complete_response = api_client.post(
        "/api/v1/auth/register/complete/",
        {
            "phone": "09121112233",
            "code": code,
            "password": "StrongPass!2345",
            "password_confirm": "StrongPass!2345",
            "full_name": "New Student",
            "university": university.pk,
        },
        format="json",
    )
    assert complete_response.status_code == 201
    payload = complete_response.json()
    assert payload["access"] and payload["refresh"]
    assert payload["user"]["phone"] == "09121112233"
    assert payload["user"]["is_phone_verified"] is True
    assert payload["user"]["is_staff"] is False
    assert StudentProfile.objects.filter(user__phone="09121112233").exists()


def test_registration_otp_rejects_existing_phone(api_client, student):
    response = api_client.post(
        "/api/v1/auth/register/request-otp/",
        {"phone": student.phone},
        format="json",
    )
    assert response.status_code == 409
    assert response.json()["error"]["code"] == "phone_exists"


def test_registration_complete_rejects_wrong_code(api_client, university):
    api_client.post(
        "/api/v1/auth/register/request-otp/",
        {"phone": "09121112244"},
        format="json",
    )
    response = api_client.post(
        "/api/v1/auth/register/complete/",
        {
            "phone": "09121112244",
            "code": "000000",
            "password": "StrongPass!2345",
            "password_confirm": "StrongPass!2345",
            "full_name": "Wrong Code",
            "university": university.pk,
        },
        format="json",
    )
    assert response.status_code == 400
    assert not User.objects.filter(phone="09121112244").exists()


def test_unknown_phone_does_not_reveal_account_or_store_otp(api_client, db):
    response = api_client.post(
        "/api/v1/auth/request-otp/",
        {"phone": "09129999999", "purpose": "LOGIN"},
        format="json",
    )
    assert response.status_code == 200
    payload = response.json()
    assert payload["expires_in"] == settings.OTP_TTL_SECONDS
    assert "debug_code" not in payload
    assert OTPCode.objects.count() == 0


def test_otp_api_full_login_flow(api_client, student):
    request_response = api_client.post(
        "/api/v1/auth/request-otp/",
        {"phone": student.phone, "purpose": "LOGIN"},
        format="json",
    )
    assert request_response.status_code == 200
    code = request_response.json()["debug_code"]
    verify_response = api_client.post(
        "/api/v1/auth/verify-otp/",
        {"phone": student.phone, "code": code, "purpose": "LOGIN"},
        format="json",
    )
    assert verify_response.status_code == 200
    assert verify_response.json()["access"]
    token_response = api_client.post(
        "/api/v1/auth/token/",
        {"phone": student.phone, "password": "StrongPass!2345"},
        format="json",
    )
    assert token_response.status_code == 200
    assert token_response.json()["access"]


def test_token_rejected_before_phone_verification(api_client, make_user):
    user = make_user()
    User.objects.filter(pk=user.pk).update(is_phone_verified=False)
    response = api_client.post(
        "/api/v1/auth/token/",
        {"phone": user.phone, "password": "StrongPass!2345"},
        format="json",
    )
    assert response.status_code == 401


def test_password_change_revokes_old_refresh_and_keeps_device_signed_in(
    api_client, student
):
    from rest_framework_simplejwt.tokens import RefreshToken

    old_refresh = RefreshToken.for_user(student)
    api_client.force_authenticate(user=student)
    response = api_client.post(
        "/api/v1/auth/password/change/",
        {
            "current_password": "StrongPass!2345",
            "new_password": "NewStrongPass!2345",
            "new_password_confirm": "NewStrongPass!2345",
        },
        format="json",
    )
    assert response.status_code == 200
    payload = response.json()
    assert payload["access"] and payload["refresh"]

    student.refresh_from_db()
    assert student.check_password("NewStrongPass!2345")

    old_refresh_response = api_client.post(
        "/api/v1/auth/token/refresh/",
        {"refresh": str(old_refresh)},
        format="json",
    )
    assert old_refresh_response.status_code == 401

    new_refresh_response = api_client.post(
        "/api/v1/auth/token/refresh/",
        {"refresh": payload["refresh"]},
        format="json",
    )
    assert new_refresh_response.status_code == 200


def test_password_change_rejects_wrong_current_password(auth_client):
    response = auth_client.post(
        "/api/v1/auth/password/change/",
        {
            "current_password": "WrongPassword!2345",
            "new_password": "NewStrongPass!2345",
            "new_password_confirm": "NewStrongPass!2345",
        },
        format="json",
    )
    assert response.status_code == 400
    assert "current_password" in response.json()["error"]["details"]


def test_password_change_rejects_weak_and_mismatched_passwords(auth_client):
    weak = auth_client.post(
        "/api/v1/auth/password/change/",
        {
            "current_password": "StrongPass!2345",
            "new_password": "123",
            "new_password_confirm": "123",
        },
        format="json",
    )
    assert weak.status_code == 400

    mismatch = auth_client.post(
        "/api/v1/auth/password/change/",
        {
            "current_password": "StrongPass!2345",
            "new_password": "NewStrongPass!2345",
            "new_password_confirm": "OtherStrongPass!2345",
        },
        format="json",
    )
    assert mismatch.status_code == 400
    assert "new_password_confirm" in mismatch.json()["error"]["details"]


def test_unverified_student_cannot_create_listing(api_client, make_user, book_edition):
    user = make_user(verified=False)
    api_client.force_authenticate(user=user)
    response = api_client.post(
        "/api/v1/listings/",
        {
            "book_edition": book_edition.pk,
            "condition": "GOOD",
            "price_rial": 500_000,
        },
        format="json",
    )
    assert response.status_code == 403


def test_student_verification_submit_and_admin_approval(
    api_client, admin_client, make_user
):
    student = make_user(full_name="Unverified Student", verified=False)
    profile = student.student_profile
    document = SimpleUploadedFile(
        "student-card.pdf", b"%PDF-1.4 fake verification doc", content_type="application/pdf"
    )
    api_client.force_authenticate(user=student)
    submit_response = api_client.post(
        "/api/v1/students/verification-requests/",
        {"document": document, "note": "Student card attached."},
        format="multipart",
    )
    assert submit_response.status_code == 201
    verification = StudentVerificationRequest.objects.get(profile=profile)
    assert verification.status == StudentVerificationRequest.Status.PENDING
    assert profile.verification_status == StudentProfile.VerificationStatus.PENDING
    assert verification.document.file.storage.__class__.__name__ == "PrivateFileSystemStorage"
    assert not verification.document.file.name.startswith("media/")

    review_response = admin_client.post(
        f"/api/v1/admin/student-verifications/{verification.pk}/review/",
        {"decision": "APPROVE", "note": "Identity checked."},
        format="json",
    )
    assert review_response.status_code == 200
    profile.refresh_from_db()
    assert profile.verification_status == StudentProfile.VerificationStatus.VERIFIED


def test_verification_rejects_non_document_content(api_client, student):
    api_client.force_authenticate(user=student)
    fake = SimpleUploadedFile("id.pdf", b"not-a-pdf", content_type="application/pdf")
    response = api_client.post(
        "/api/v1/students/verification-requests/",
        {"document": fake},
        format="multipart",
    )
    assert response.status_code == 400


def test_rejected_verification_requires_reason(make_user, admin_user):
    student = make_user(full_name="Unverified Student", verified=False)
    profile = student.student_profile
    verification = submit_student_verification(
        profile=profile,
        document_file=SimpleUploadedFile("id.pdf", b"%PDF-1.4", content_type="application/pdf"),
    )
    from apps.accounts.services import review_student_verification

    with pytest.raises(BusinessError):
        review_student_verification(
            verification=verification, admin=admin_user, approve=False, note=""
        )


def test_verified_profile_identity_is_frozen_via_api(api_client, student):
    student.student_profile.full_name = "Verified Name"
    student.student_profile.save(update_fields=["full_name"])
    api_client.force_authenticate(user=student)
    response = api_client.patch(
        "/api/v1/students/me/",
        {"full_name": "Changed Name", "student_number": "NEW-1"},
        format="json",
    )
    assert response.status_code == 400
    student.student_profile.refresh_from_db()
    assert student.student_profile.full_name == "Verified Name"


def test_me_endpoint_does_not_expose_other_users(api_client, student, other_student):
    api_client.force_authenticate(user=student)
    response = api_client.get("/api/v1/users/me/")
    assert response.status_code == 200
    assert response.json()["phone"] == student.phone
    assert response.json()["id"] == student.pk
    assert response.json()["id"] != other_student.pk
