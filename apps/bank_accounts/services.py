"""Seller payout account verification workflow."""

from __future__ import annotations

import re

from django.db import IntegrityError, transaction
from django.utils import timezone
from rest_framework.exceptions import PermissionDenied

from apps.audit.services import record_audit
from common.crypto import fingerprint_value
from common.exceptions import BusinessError, ConflictError, ProviderDisabled
from common.validators import mask_iban, normalize_iban

from .models import BankVerificationAttempt, PayoutVerificationEvent, SellerPayoutAccount
from .providers import get_bank_verification_provider

NAME_REPLACEMENTS = str.maketrans({"ي": "ی", "ك": "ک", "\u200c": " "})


def normalize_person_name(value: str) -> str:
    value = (value or "").translate(NAME_REPLACEMENTS).casefold()
    return re.sub(r"\s+", " ", value).strip()


def _require_verified_seller(user) -> None:
    if user.is_staff:
        return
    profile = getattr(user, "student_profile", None)
    if not profile or profile.verification_status != "VERIFIED":
        raise PermissionDenied("Only verified students can register a payout account.")


def _add_event(account, event_type, actor=None, note="", metadata=None):
    return PayoutVerificationEvent.objects.create(
        account=account,
        event_type=event_type,
        actor=actor,
        note=note[:4000],
        metadata=metadata or {},
    )


def create_payout_account(
    *,
    user,
    iban: str,
    account_holder_name: str,
    bank_name: str = "",
    request=None,
) -> SellerPayoutAccount:
    _require_verified_seller(user)
    try:
        normalized_iban = normalize_iban(iban)
    except Exception as exc:
        raise BusinessError(str(exc), code="invalid_iban") from exc
    holder = (account_holder_name or "").strip()
    if not holder:
        raise BusinessError("Account holder name is required.", code="holder_name_required")
    profile = getattr(user, "student_profile", None)
    if not profile or normalize_person_name(profile.full_name) != normalize_person_name(holder):
        raise BusinessError(
            "The bank account holder name must match the verified student identity.",
            code="holder_name_mismatch",
        )
    try:
        with transaction.atomic():
            iban_fingerprint = fingerprint_value(normalized_iban)
            existing = (
                SellerPayoutAccount.objects.select_for_update()
                .filter(user=user, iban_fingerprint=iban_fingerprint)
                .first()
            )
            if existing is None:
                # Legacy rows may be plaintext with no fingerprint, or may have
                # been fingerprinted with an older HMAC key during rotation.
                # Compare decrypted values as a bounded, per-user fallback.
                for candidate in SellerPayoutAccount.objects.select_for_update().filter(
                    user=user
                ):
                    if candidate.iban_plaintext == normalized_iban:
                        existing = candidate
                        break
            if existing:
                if existing.status == SellerPayoutAccount.Status.VERIFIED:
                    return existing
                if existing.status == SellerPayoutAccount.Status.PENDING:
                    raise ConflictError(
                        "This account is already pending verification.",
                        code="verification_pending",
                    )
                if existing.status == SellerPayoutAccount.Status.SUSPENDED:
                    raise ConflictError(
                        "This suspended account requires administrator review.",
                        code="account_suspended",
                    )
                # Rejected account can be re-submitted. Attempt history remains.
                existing.status = SellerPayoutAccount.Status.PENDING
                existing.rejection_reason = ""
                existing.account_holder_name = holder
                existing.bank_name = bank_name[:120]
                existing.iban_fingerprint = iban_fingerprint
                existing.save()
                account = existing
            else:
                account = SellerPayoutAccount.objects.create(
                    user=user,
                    iban=normalized_iban,
                    iban_fingerprint=iban_fingerprint,
                    iban_masked_snapshot=mask_iban(normalized_iban),
                    account_holder_name=holder,
                    bank_name=bank_name[:120],
                    status=SellerPayoutAccount.Status.PENDING,
                )
            _add_event(account, PayoutVerificationEvent.Type.CREATED, actor=user)
            record_audit(
                actor=user,
                action="payout_account.created",
                entity=account,
                metadata={"iban_masked": mask_iban(normalized_iban)},
                request=request,
            )
    except IntegrityError as exc:
        raise ConflictError("This bank account is already registered.", code="duplicate_iban") from exc
    return account


def replace_payout_account(
    *,
    account: SellerPayoutAccount,
    actor,
    iban: str,
    account_holder_name: str,
    bank_name: str = "",
    request=None,
) -> SellerPayoutAccount:
    """Request an IBAN change.

    The old destination is suspended immediately (no new payouts can target it)
    and the new account stays unverified until the full workflow completes.
    Existing payouts keep their immutable snapshot.
    """

    if account.user_id != actor.id:
        raise PermissionDenied("Only the account owner can replace this account.")
    with transaction.atomic():
        old = SellerPayoutAccount.objects.select_for_update().get(pk=account.pk)
        new_account = create_payout_account(
            user=actor,
            iban=iban,
            account_holder_name=account_holder_name,
            bank_name=bank_name,
            request=request,
        )
        if new_account.pk == old.pk:
            raise ConflictError("The replacement IBAN is identical.", code="same_iban")
        new_account.status = SellerPayoutAccount.Status.REPLACEMENT_PENDING
        new_account.save(update_fields=["status", "updated_at"])
        if old.status == SellerPayoutAccount.Status.VERIFIED:
            old.status = SellerPayoutAccount.Status.SUSPENDED
            old.is_default = False
            old.save(update_fields=["status", "is_default", "updated_at"])
        _add_event(
            old,
            PayoutVerificationEvent.Type.REPLACEMENT_REQUESTED,
            actor=actor,
            metadata={"new_account_id": str(new_account.pk)},
        )
        record_audit(
            actor=actor,
            action="payout_account.replacement_requested",
            entity=old,
            metadata={
                "old_iban_masked": old.iban_masked,
                "new_iban_masked": new_account.iban_masked,
            },
            request=request,
        )
    return new_account


def request_bank_verification(*, account: SellerPayoutAccount, actor, request=None) -> SellerPayoutAccount:
    if account.user_id != actor.id and not actor.is_staff:
        raise PermissionDenied("Only the account owner can request verification.")
    if account.status == SellerPayoutAccount.Status.VERIFIED:
        raise ConflictError("The account is already verified.", code="already_verified")
    if account.status == SellerPayoutAccount.Status.SUSPENDED:
        raise ConflictError("Suspended accounts require administrator review.", code="account_suspended")
    provider = get_bank_verification_provider()
    _add_event(
        account,
        PayoutVerificationEvent.Type.VERIFICATION_REQUESTED,
        actor=actor,
    )
    try:
        result = provider.verify_ownership(account, account.account_holder_name)
    except ProviderDisabled as exc:
        BankVerificationAttempt.objects.create(
            account=account,
            provider=provider.code,
            status=BankVerificationAttempt.Status.DISABLED,
            message="Provider disabled.",
            requested_by=actor,
        )
        raise ProviderDisabled(
            "Bank verification provider is not configured. The account remains pending manual review.",
            code="bank_provider_disabled",
        ) from exc
    except TimeoutError:
        BankVerificationAttempt.objects.create(
            account=account,
            provider=provider.code,
            status=BankVerificationAttempt.Status.TIMEOUT,
            message="Provider timeout.",
            requested_by=actor,
        )
        raise BusinessError(
            "Bank verification timed out; the account remains pending manual review.",
            code="bank_verification_timeout",
        ) from None
    except Exception as exc:  # provider contract boundary
        BankVerificationAttempt.objects.create(
            account=account,
            provider=provider.code,
            status=BankVerificationAttempt.Status.ERROR,
            message=f"Provider error: {type(exc).__name__}",
            requested_by=actor,
        )
        raise BusinessError(
            "Bank verification provider error; the account remains pending manual review.",
            code="bank_verification_error",
        ) from exc

    now = timezone.now()
    with transaction.atomic():
        account = SellerPayoutAccount.objects.select_for_update().select_related("user").get(pk=account.pk)
        attempt = BankVerificationAttempt.objects.create(
            account=account,
            provider=provider.code,
            status=(
                BankVerificationAttempt.Status.SUCCESS
                if result.success
                else BankVerificationAttempt.Status.FAILED
            ),
            provider_reference=result.provider_reference[:160],
            message=result.message[:300],
            response_summary=result.response_summary or {},
            requested_by=actor,
        )
        account.last_checked_at = now
        if result.success:
            # Provider success is not final approval. Account stays PENDING.
            account.provider_success_at = now
            account.save(update_fields=["provider_success_at", "last_checked_at", "updated_at"])
            _add_event(
                account,
                PayoutVerificationEvent.Type.PROVIDER_SUCCESS,
                actor=actor,
                note=result.message,
                metadata={"attempt_id": str(attempt.pk), "provider": provider.code},
            )
        else:
            account.status = SellerPayoutAccount.Status.REJECTED
            account.rejection_reason = result.message[:500] or "Provider ownership check failed."
            account.save(update_fields=["status", "rejection_reason", "last_checked_at", "updated_at"])
            _add_event(
                account,
                PayoutVerificationEvent.Type.PROVIDER_FAILURE,
                actor=actor,
                note=result.message,
                metadata={"attempt_id": str(attempt.pk), "provider": provider.code},
            )
        record_audit(
            actor=actor,
            action="payout_account.verification_attempted",
            entity=account,
            metadata={
                "attempt_id": str(attempt.pk),
                "provider_status": attempt.status,
                "iban_masked": account.iban_masked,
            },
            request=request,
        )
    return account


def admin_decide_bank_account(
    *,
    account: SellerPayoutAccount,
    admin,
    approve: bool,
    note: str,
    request=None,
) -> SellerPayoutAccount:
    if not admin.is_staff:
        raise PermissionDenied("Only an administrator can make a bank account decision.")
    if not (note or "").strip():
        raise BusinessError(
            "An administrator note is required for a bank account decision.",
            code="decision_note_required",
        )
    with transaction.atomic():
        account = (
            SellerPayoutAccount.objects.select_for_update()
            .select_related("user__student_profile")
            .get(pk=account.pk)
        )
        if account.status == SellerPayoutAccount.Status.VERIFIED and approve:
            return account
        if account.status == SellerPayoutAccount.Status.SUSPENDED:
            raise ConflictError("A suspended account cannot be decided; reactivate separately.", code="account_suspended")
        now = timezone.now()
        if approve:
            profile = getattr(account.user, "student_profile", None)
            if not profile or profile.verification_status != "VERIFIED":
                raise BusinessError(
                    "The seller identity is not verified.", code="seller_identity_unverified"
                )
            if normalize_person_name(profile.full_name) != normalize_person_name(account.account_holder_name):
                raise BusinessError(
                    "Account holder does not match the verified identity.",
                    code="holder_name_mismatch",
                )
            was_default = account.is_default
            if not was_default:
                SellerPayoutAccount.objects.filter(
                    user_id=account.user_id, is_default=True
                ).update(is_default=False)
            account.status = SellerPayoutAccount.Status.VERIFIED
            account.is_default = True
            account.verified_at = now
            account.verified_by = admin
            account.rejection_reason = ""
            account.save()
            _add_event(
                account,
                PayoutVerificationEvent.Type.ADMIN_APPROVED,
                actor=admin,
                note=note,
                metadata={"manual": account.provider_success_at is None},
            )
            record_audit(
                actor=admin,
                action="payout_account.verified",
                entity=account,
                metadata={"iban_masked": account.iban_masked, "manual": account.provider_success_at is None},
                request=request,
            )
        else:
            account.status = SellerPayoutAccount.Status.REJECTED
            account.is_default = False
            account.rejection_reason = note[:500]
            account.verified_at = None
            account.verified_by = None
            account.save()
            _add_event(
                account,
                PayoutVerificationEvent.Type.ADMIN_REJECTED,
                actor=admin,
                note=note,
            )
            record_audit(
                actor=admin,
                action="payout_account.rejected",
                entity=account,
                metadata={"iban_masked": account.iban_masked},
                request=request,
            )
        from apps.notifications.services import notify

        notify(
            account.user,
            type="SETTLEMENT",
            title="Bank account verified" if approve else "Bank account rejected",
            body=note,
            metadata={"payout_account_id": str(account.pk)},
        )
    return account


def suspend_bank_account(*, account: SellerPayoutAccount, admin, note: str, request=None) -> SellerPayoutAccount:
    if not admin.is_staff:
        raise PermissionDenied("Only an administrator can suspend a bank account.")
    if not (note or "").strip():
        raise BusinessError("A suspension reason is required.", code="suspension_reason_required")
    with transaction.atomic():
        account = SellerPayoutAccount.objects.select_for_update().get(pk=account.pk)
        account.status = SellerPayoutAccount.Status.SUSPENDED
        account.is_default = False
        account.rejection_reason = note[:500]
        account.save(update_fields=["status", "is_default", "rejection_reason", "updated_at"])
        _add_event(account, PayoutVerificationEvent.Type.SUSPENDED, actor=admin, note=note)
        record_audit(
            actor=admin,
            action="payout_account.suspended",
            entity=account,
            metadata={"iban_masked": account.iban_masked},
            request=request,
        )
    return account


def set_default_bank_account(*, account: SellerPayoutAccount, actor, request=None) -> SellerPayoutAccount:
    if account.user_id != actor.id:
        raise PermissionDenied("Only the account owner can select a default account.")
    with transaction.atomic():
        account = SellerPayoutAccount.objects.select_for_update().get(pk=account.pk)
        if account.status != SellerPayoutAccount.Status.VERIFIED:
            raise ConflictError("Only a verified account can be the payout default.", code="account_not_verified")
        SellerPayoutAccount.objects.filter(user_id=account.user_id, is_default=True).update(is_default=False)
        account.is_default = True
        account.save(update_fields=["is_default", "updated_at"])
        _add_event(account, PayoutVerificationEvent.Type.DEFAULT_SET, actor=actor)
        record_audit(
            actor=actor,
            action="payout_account.default_set",
            entity=account,
            metadata={"iban_masked": account.iban_masked},
            request=request,
        )
    return account


def verified_default_account_for(user) -> SellerPayoutAccount | None:
    return SellerPayoutAccount.objects.filter(
        user=user, status=SellerPayoutAccount.Status.VERIFIED, is_default=True
    ).first()
