"""Seller payout account and bank verification audit models.

Only a VERIFIED account can receive settlement. A successful automated check is
evidence, not final approval: an administrator must record the final decision.
Provider errors/timeouts never verify an account.
"""

from __future__ import annotations

import uuid

from django.conf import settings
from django.db import models
from django.db.models import Q

from common.crypto import (
    decrypt_value,
    encrypt_value,
    fingerprint_value,
    is_encrypted_value,
)
from common.models import ImmutableModel, TimeStampedModel, UUIDModel
from common.validators import mask_iban


class SellerPayoutAccount(UUIDModel, TimeStampedModel):
    class Status(models.TextChoices):
        PENDING = "PENDING", "Pending verification"
        VERIFIED = "VERIFIED", "Verified; eligible for settlement"
        REJECTED = "REJECTED", "Rejected"
        SUSPENDED = "SUSPENDED", "Suspended"
        REPLACEMENT_PENDING = "REPLACEMENT_PENDING", "Replacement pending verification"

    user = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.PROTECT,
        related_name="payout_accounts",
    )
    # Ciphertext at rest. The plaintext is never stored in the database and is
    # only decrypted in memory for an approved operational action.
    iban = models.CharField(max_length=512)
    iban_fingerprint = models.CharField(max_length=64, blank=True, db_index=True)
    iban_masked_snapshot = models.CharField(max_length=32)
    account_holder_name = models.CharField(max_length=180)
    bank_name = models.CharField(max_length=120, blank=True)
    status = models.CharField(max_length=24, choices=Status.choices, default=Status.PENDING)
    is_default = models.BooleanField(default=False)
    verified_at = models.DateTimeField(null=True, blank=True)
    verified_by = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name="verified_payout_accounts",
    )
    rejection_reason = models.CharField(max_length=500, blank=True)
    provider_success_at = models.DateTimeField(null=True, blank=True)
    last_checked_at = models.DateTimeField(null=True, blank=True)

    class Meta:
        ordering = ["-created_at"]
        constraints = [
            models.UniqueConstraint(
                fields=["user", "iban_fingerprint"],
                condition=~Q(iban_fingerprint=""),
                name="uniq_user_iban_fingerprint",
            ),
            models.UniqueConstraint(
                fields=["user"],
                condition=Q(is_default=True),
                name="uniq_default_payout_account_per_user",
            ),
            models.CheckConstraint(
                condition=Q(is_default=False) | Q(status="VERIFIED"),
                name="default_payout_account_must_be_verified",
            ),
        ]
        indexes = [
            models.Index(fields=["user", "status"], name="bank_account_user_status_idx"),
            models.Index(fields=["status", "created_at"], name="bank_account_status_idx"),
        ]

    @property
    def iban_plaintext(self) -> str:
        """Decrypt in memory; legacy rows may still be plaintext until migrated."""

        try:
            return decrypt_value(self.iban)
        except Exception:
            # Never leak ciphertext or a key error through an API/admin page.
            return ""

    @property
    def iban_masked(self) -> str:
        plaintext = self.iban_plaintext
        if plaintext:
            return mask_iban(plaintext)
        return self.iban_masked_snapshot or mask_iban("")

    def save(self, *args, **kwargs):
        # Track derived fields so a caller using update_fields (for example an
        # admin status decision on a legacy plaintext row) still persists the
        # encryption and fingerprint side effects.
        derived_fields: list[str] = []
        if self.iban and not is_encrypted_value(self.iban):
            plaintext = self.iban
            self.iban = encrypt_value(plaintext)
            self.iban_fingerprint = fingerprint_value(plaintext)
            self.iban_masked_snapshot = mask_iban(plaintext)
            derived_fields = ["iban", "iban_fingerprint", "iban_masked_snapshot"]
        elif self.iban and not self.iban_fingerprint:
            plaintext = self.iban_plaintext
            if plaintext:
                self.iban_fingerprint = fingerprint_value(plaintext)
                self.iban_masked_snapshot = mask_iban(plaintext)
                derived_fields = ["iban_fingerprint", "iban_masked_snapshot"]
        update_fields = kwargs.get("update_fields")
        if update_fields is not None and derived_fields:
            kwargs["update_fields"] = list(
                dict.fromkeys([*update_fields, *derived_fields])
            )
        return super().save(*args, **kwargs)

    def __str__(self) -> str:
        return f"payout account {self.pk} ({self.status})"


class BankVerificationAttempt(ImmutableModel):
    class Status(models.TextChoices):
        STARTED = "STARTED", "Started"
        SUCCESS = "SUCCESS", "Provider success"
        FAILED = "FAILED", "Provider failure"
        TIMEOUT = "TIMEOUT", "Provider timeout"
        ERROR = "ERROR", "Provider error"
        DISABLED = "DISABLED", "Provider unavailable"

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    account = models.ForeignKey(
        SellerPayoutAccount, on_delete=models.PROTECT, related_name="verification_attempts"
    )
    provider = models.CharField(max_length=40)
    status = models.CharField(max_length=12, choices=Status.choices, default=Status.STARTED)
    provider_reference = models.CharField(max_length=160, blank=True)
    message = models.CharField(max_length=300, blank=True)
    response_summary = models.JSONField(default=dict, blank=True)
    requested_by = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name="bank_verification_attempts",
    )
    created_at = models.DateTimeField(auto_now_add=True, db_index=True)

    class Meta:
        ordering = ["-created_at"]
        indexes = [models.Index(fields=["account", "created_at"], name="bank_attempt_idx")]

    def __str__(self) -> str:
        return f"verification attempt {self.pk} ({self.status})"


class PayoutVerificationEvent(ImmutableModel):
    class Type(models.TextChoices):
        CREATED = "CREATED", "Account created"
        VERIFICATION_REQUESTED = "VERIFICATION_REQUESTED", "Verification requested"
        PROVIDER_SUCCESS = "PROVIDER_SUCCESS", "Provider reported success"
        PROVIDER_FAILURE = "PROVIDER_FAILURE", "Provider reported failure"
        ADMIN_APPROVED = "ADMIN_APPROVED", "Admin verified"
        ADMIN_REJECTED = "ADMIN_REJECTED", "Admin rejected"
        SUSPENDED = "SUSPENDED", "Account suspended"
        DEFAULT_SET = "DEFAULT_SET", "Set as default"
        REPLACEMENT_REQUESTED = "REPLACEMENT_REQUESTED", "Replacement requested"

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    account = models.ForeignKey(
        SellerPayoutAccount, on_delete=models.PROTECT, related_name="verification_events"
    )
    event_type = models.CharField(max_length=24, choices=Type.choices)
    actor = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name="payout_verification_events",
    )
    note = models.TextField(blank=True)
    metadata = models.JSONField(default=dict, blank=True)
    created_at = models.DateTimeField(auto_now_add=True, db_index=True)

    class Meta:
        ordering = ["created_at"]
        indexes = [models.Index(fields=["account", "created_at"], name="bank_event_idx")]

    def __str__(self) -> str:
        return f"{self.event_type} on account {self.account_id}"
