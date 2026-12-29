"""Seller payout account verification and replacement tests."""

from __future__ import annotations

from io import StringIO

import pytest
from django.core.management import call_command
from django.test import override_settings
from rest_framework.exceptions import PermissionDenied

from apps.accounts.models import StudentProfile
from apps.bank_accounts.models import (
    BankVerificationAttempt,
    SellerPayoutAccount,
)
from apps.bank_accounts.serializers import SellerPayoutAccountSerializer
from apps.bank_accounts.services import (
    admin_decide_bank_account,
    create_payout_account,
    replace_payout_account,
    request_bank_verification,
    set_default_bank_account,
    suspend_bank_account,
    verified_default_account_for,
)
from common.exceptions import BusinessError, ConflictError, ProviderDisabled
from tests.conftest import valid_iban

pytestmark = pytest.mark.django_db


def _create(user, number=2):
    return create_payout_account(
        user=user,
        iban=valid_iban(number),
        account_holder_name=user.student_profile.full_name,
        bank_name="Bank Melli",
    )


def test_only_verified_seller_can_register_payout_account(make_user):
    unverified = make_user(full_name="Unverified Seller", verified=False)
    with pytest.raises(PermissionDenied):
        _create(unverified)


def test_invalid_iban_is_rejected(seller):
    with pytest.raises(BusinessError) as exc:
        create_payout_account(
            user=seller,
            iban="IR000000000000000000000000",
            account_holder_name=seller.student_profile.full_name,
        )
    assert exc.value.default_code == "invalid_iban"


def test_holder_name_must_match_verified_identity(seller):
    with pytest.raises(BusinessError) as exc:
        create_payout_account(
            user=seller,
            iban=valid_iban(4),
            account_holder_name="Completely Different Person",
        )
    assert exc.value.default_code == "holder_name_mismatch"


def test_holder_name_normalizes_arabic_yeh_and_kaf(seller):
    seller.student_profile.full_name = "علي كريم"
    seller.student_profile.save(update_fields=["full_name"])
    account = create_payout_account(
        user=seller,
        iban=valid_iban(5),
        account_holder_name="علی کریم",
    )
    assert account.status == SellerPayoutAccount.Status.PENDING


def test_new_account_is_pending_with_masked_iban(seller):
    account = _create(seller)
    assert account.status == SellerPayoutAccount.Status.PENDING
    assert account.is_default is False
    assert account.iban_masked_snapshot.startswith("IR")
    assert "**************" in account.iban_masked
    assert account.iban_plaintext not in account.iban_masked


def test_duplicate_pending_account_is_conflict(seller):
    account = _create(seller)
    with pytest.raises(ConflictError) as exc:
        create_payout_account(
            user=seller,
            iban=account.iban_plaintext,
            account_holder_name=seller.student_profile.full_name,
        )
    assert exc.value.default_code == "verification_pending"


def test_sandbox_provider_success_keeps_account_pending(seller):
    account = _create(seller, number=2)
    account = request_bank_verification(account=account, actor=seller)
    assert account.status == SellerPayoutAccount.Status.PENDING
    assert account.provider_success_at is not None
    attempt = account.verification_attempts.get()
    assert attempt.status == BankVerificationAttempt.Status.SUCCESS
    assert attempt.provider == "bank-sandbox"
    assert verified_default_account_for(seller) is None


def test_sandbox_provider_failure_rejects_account(seller):
    account = _create(seller, number=1)
    account = request_bank_verification(account=account, actor=seller)
    assert account.status == SellerPayoutAccount.Status.REJECTED
    assert account.provider_success_at is None
    assert account.rejection_reason
    assert account.verification_attempts.get().status == BankVerificationAttempt.Status.FAILED


@override_settings(BANK_VERIFICATION_PROVIDER_MODE="disabled")
def test_disabled_provider_leaves_account_pending(seller):
    account = _create(seller, number=2)
    with pytest.raises(ProviderDisabled) as exc:
        request_bank_verification(account=account, actor=seller)
    assert exc.value.default_code == "bank_provider_disabled"
    account.refresh_from_db()
    assert account.status == SellerPayoutAccount.Status.PENDING
    assert account.verification_attempts.get().status == BankVerificationAttempt.Status.DISABLED


def test_admin_decision_requires_note(seller, admin_user):
    account = _create(seller)
    with pytest.raises(BusinessError) as exc:
        admin_decide_bank_account(account=account, admin=admin_user, approve=True, note="  ")
    assert exc.value.default_code == "decision_note_required"


def test_only_admin_can_decide(seller):
    account = _create(seller)
    with pytest.raises(PermissionDenied):
        admin_decide_bank_account(
            account=account, admin=seller, approve=True, note="Self-approval attempt."
        )


def test_admin_approval_verifies_and_sets_default(seller, admin_user):
    account = _create(seller)
    account = admin_decide_bank_account(
        account=account,
        admin=admin_user,
        approve=True,
        note="Identity documents checked.",
    )
    assert account.status == SellerPayoutAccount.Status.VERIFIED
    assert account.is_default is True
    assert account.verified_by_id == admin_user.id
    assert account.verified_at is not None
    assert verified_default_account_for(seller).pk == account.pk

    # Idempotent approval.
    again = admin_decide_bank_account(
        account=account, admin=admin_user, approve=True, note="Re-checked."
    )
    assert again.pk == account.pk
    assert again.status == SellerPayoutAccount.Status.VERIFIED


def test_admin_cannot_approve_unverified_identity(seller, admin_user):
    account = _create(seller)
    StudentProfile.objects.filter(user=seller).update(
        verification_status=StudentProfile.VerificationStatus.UNVERIFIED
    )
    with pytest.raises(BusinessError) as exc:
        admin_decide_bank_account(
            account=account, admin=admin_user, approve=True, note="Forged approval."
        )
    assert exc.value.default_code == "seller_identity_unverified"
    account.refresh_from_db()
    assert account.status == SellerPayoutAccount.Status.PENDING


def test_admin_rejection_clears_default(seller, admin_user, make_verified_bank_account):
    default = make_verified_bank_account(seller, number=6)
    assert default.is_default is True
    second = _create(seller, number=8)
    second = admin_decide_bank_account(
        account=second,
        admin=admin_user,
        approve=False,
        note="Name mismatch on the bank record.",
    )
    assert second.status == SellerPayoutAccount.Status.REJECTED
    assert second.is_default is False
    default.refresh_from_db()
    assert default.is_default is True


def test_rejected_account_can_be_resubmitted(seller, admin_user):
    account = _create(seller)
    admin_decide_bank_account(
        account=account, admin=admin_user, approve=False, note="Documents unclear."
    )
    resubmitted = create_payout_account(
        user=seller,
        iban=account.iban_plaintext,
        account_holder_name=seller.student_profile.full_name,
    )
    assert resubmitted.pk == account.pk
    assert resubmitted.status == SellerPayoutAccount.Status.PENDING
    assert resubmitted.rejection_reason == ""


def test_set_default_requires_verified_account(seller):
    account = _create(seller)
    with pytest.raises(ConflictError) as exc:
        set_default_bank_account(account=account, actor=seller)
    assert exc.value.default_code == "account_not_verified"


def test_set_default_only_owner(seller, other_student, make_verified_bank_account):
    account = make_verified_bank_account(seller, number=10)
    with pytest.raises(PermissionDenied):
        set_default_bank_account(account=account, actor=other_student)


def test_replacement_suspends_old_verified_account(seller, admin_user):
    old = _create(seller, number=12)
    old = admin_decide_bank_account(
        account=old, admin=admin_user, approve=True, note="Initial verification."
    )
    new = replace_payout_account(
        account=old,
        actor=seller,
        iban=valid_iban(14),
        account_holder_name=seller.student_profile.full_name,
        bank_name="Bank Sepah",
    )
    old.refresh_from_db()
    assert old.status == SellerPayoutAccount.Status.SUSPENDED
    assert old.is_default is False
    assert new.status == SellerPayoutAccount.Status.REPLACEMENT_PENDING
    assert new.is_default is False
    assert verified_default_account_for(seller) is None


def test_replacement_with_same_iban_is_rejected(seller, admin_user):
    old = _create(seller, number=16)
    old = admin_decide_bank_account(
        account=old, admin=admin_user, approve=True, note="Initial verification."
    )
    with pytest.raises(ConflictError) as exc:
        replace_payout_account(
            account=old,
            actor=seller,
            iban=old.iban_plaintext,
            account_holder_name=seller.student_profile.full_name,
        )
    assert exc.value.default_code == "same_iban"


def test_suspend_requires_note_and_clears_default(seller, admin_user, make_verified_bank_account):
    account = make_verified_bank_account(seller, number=18)
    with pytest.raises(BusinessError):
        suspend_bank_account(account=account, admin=admin_user, note="")
    account = suspend_bank_account(
        account=account, admin=admin_user, note="Suspected account takeover."
    )
    assert account.status == SellerPayoutAccount.Status.SUSPENDED
    assert account.is_default is False
    with pytest.raises(ConflictError):
        request_bank_verification(account=account, actor=seller)


def test_registration_api_returns_masked_iban(api_client, seller):
    api_client.force_authenticate(user=seller)
    response = api_client.post(
        "/api/v1/seller/bank-accounts/",
        {
            "iban": valid_iban(20),
            "account_holder_name": seller.student_profile.full_name,
            "bank_name": "Bank Mellat",
        },
        format="json",
    )
    assert response.status_code == 201
    payload = response.json()
    assert payload["status"] == SellerPayoutAccount.Status.PENDING
    assert payload["iban_masked"].startswith("IR")
    assert "iban" not in payload


def test_unverified_seller_registration_api_is_forbidden(api_client, make_user):
    unverified = make_user(full_name="Unverified API Seller", verified=False)
    api_client.force_authenticate(user=unverified)
    response = api_client.post(
        "/api/v1/seller/bank-accounts/",
        {
            "iban": valid_iban(22),
            "account_holder_name": unverified.student_profile.full_name,
        },
        format="json",
    )
    assert response.status_code == 403
    assert SellerPayoutAccount.objects.filter(user=unverified).count() == 0


def test_admin_decision_api_verifies_account(admin_client, seller):
    account = _create(seller)
    response = admin_client.post(
        f"/api/v1/admin/bank-accounts/{account.pk}/decision/",
        {"decision": "APPROVE", "note": "Checked against national ID."},
        format="json",
    )
    assert response.status_code == 200
    assert response.json()["status"] == SellerPayoutAccount.Status.VERIFIED
    account.refresh_from_db()
    assert account.status == SellerPayoutAccount.Status.VERIFIED


def test_non_admin_cannot_list_admin_bank_accounts(api_client, seller):
    api_client.force_authenticate(user=seller)
    response = api_client.get("/api/v1/admin/bank-accounts/")
    assert response.status_code == 403


def test_iban_is_encrypted_at_rest_and_never_serialized(seller, api_client):
    account = _create(seller, number=28)
    plaintext = account.iban_plaintext
    assert plaintext.startswith("IR")
    assert account.iban.startswith("enc:v1:")
    assert plaintext not in account.iban
    assert len(account.iban_fingerprint) == 64
    assert account.iban_fingerprint != account.iban

    payload = SellerPayoutAccountSerializer(account).data
    assert "iban" not in payload
    assert "iban_fingerprint" not in payload
    assert plaintext not in str(payload)
    assert account.iban not in str(payload)
    assert payload["iban_masked"].startswith("IR")

    api_client.force_authenticate(user=seller)
    response = api_client.get("/api/v1/seller/bank-accounts/")
    assert response.status_code == 200
    body = response.content.decode()
    assert plaintext not in body
    assert account.iban not in body
    assert account.iban_fingerprint not in body


def test_encrypt_ibans_command_migrates_legacy_plaintext_rows(seller):
    plaintext = valid_iban(30)
    legacy = SellerPayoutAccount(
        user=seller,
        iban=plaintext,
        iban_masked_snapshot="IR**************************",
        account_holder_name=seller.student_profile.full_name,
        status=SellerPayoutAccount.Status.PENDING,
    )
    SellerPayoutAccount.objects.bulk_create([legacy])
    stored = SellerPayoutAccount.objects.get(pk=legacy.pk)
    assert stored.iban == plaintext
    assert stored.iban_fingerprint == ""

    call_command("encrypt_ibans", "--batch-size", "10", stdout=StringIO())
    stored.refresh_from_db()
    assert stored.iban.startswith("enc:v1:")
    assert stored.iban_plaintext == plaintext
    assert len(stored.iban_fingerprint) == 64
    assert stored.iban_masked_snapshot.startswith("IR")

    call_command("encrypt_ibans", "--dry-run", stdout=StringIO())
    assert SellerPayoutAccount.objects.get(pk=legacy.pk).iban == stored.iban


def test_legacy_plaintext_row_is_encrypted_on_partial_save(seller):
    plaintext = valid_iban(31)
    legacy = SellerPayoutAccount(
        user=seller,
        iban=plaintext,
        iban_masked_snapshot="IR**************************",
        account_holder_name=seller.student_profile.full_name,
        status=SellerPayoutAccount.Status.PENDING,
    )
    SellerPayoutAccount.objects.bulk_create([legacy])
    stored = SellerPayoutAccount.objects.get(pk=legacy.pk)

    stored.rejection_reason = "Legacy row touched by an admin decision."
    stored.save(update_fields=["rejection_reason", "updated_at"])

    stored.refresh_from_db()
    assert stored.iban.startswith("enc:v1:")
    assert stored.iban_plaintext == plaintext
    assert len(stored.iban_fingerprint) == 64
    assert stored.iban_masked_snapshot.startswith("IR")


def test_account_owner_sees_only_own_accounts(api_client, seller, other_student):
    _create(seller, number=24)
    _create(other_student, number=26)
    api_client.force_authenticate(user=seller)
    response = api_client.get("/api/v1/seller/bank-accounts/")
    assert response.status_code == 200
    results = response.json()["results"]
    assert len(results) == 1
    assert results[0]["account_holder_name"] == seller.student_profile.full_name
