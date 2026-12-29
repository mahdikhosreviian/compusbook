"""One-time legacy IBAN encryption and key-rotation support.

The command never prints a plaintext IBAN. Run it after deploying the encryption
settings and before declaring the legacy migration complete.
"""

from __future__ import annotations

from django.core.management.base import BaseCommand
from django.db import IntegrityError, transaction

from apps.bank_accounts.models import SellerPayoutAccount
from common.crypto import (
    encrypt_value,
    fingerprint_value,
    is_encrypted_value,
)
from common.validators import mask_iban


class Command(BaseCommand):
    help = "Encrypt legacy plaintext IBANs and populate keyed lookup fingerprints."

    def add_arguments(self, parser):
        parser.add_argument(
            "--dry-run",
            action="store_true",
            help="Report how many rows would change without writing.",
        )
        parser.add_argument(
            "--rotate",
            action="store_true",
            help="Re-encrypt every row with the primary key (key rotation).",
        )
        parser.add_argument("--batch-size", type=int, default=500)

    def handle(self, *args, **options):
        dry_run = options["dry_run"]
        rotate = options["rotate"]
        batch_size = max(1, options["batch_size"])
        changed = 0
        skipped = 0
        errors = 0

        queryset = SellerPayoutAccount.objects.all().order_by("pk")
        for account in queryset.iterator(chunk_size=batch_size):
            plaintext = account.iban_plaintext
            if not plaintext:
                skipped += 1
                self.stderr.write(
                    f"account {account.pk}: no decryptable IBAN; left unchanged."
                )
                continue
            needs_encryption = not is_encrypted_value(account.iban)
            needs_fingerprint = not account.iban_fingerprint
            if not (needs_encryption or needs_fingerprint or rotate):
                skipped += 1
                continue

            fingerprint = fingerprint_value(plaintext)
            ciphertext = encrypt_value(plaintext) if (needs_encryption or rotate) else account.iban
            if dry_run:
                changed += 1
                continue
            try:
                with transaction.atomic():
                    account.iban = ciphertext
                    account.iban_fingerprint = fingerprint
                    account.iban_masked_snapshot = mask_iban(plaintext)
                    account.save(
                        update_fields=[
                            "iban",
                            "iban_fingerprint",
                            "iban_masked_snapshot",
                            "updated_at",
                        ]
                    )
                changed += 1
            except IntegrityError:
                errors += 1
                self.stderr.write(
                    f"account {account.pk}: duplicate IBAN fingerprint; resolve manually."
                )

        prefix = "Would update" if dry_run else "Updated"
        self.stdout.write(
            self.style.SUCCESS(
                f"{prefix} {changed} account(s); skipped {skipped}; errors {errors}."
            )
        )
