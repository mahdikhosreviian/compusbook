"""Validation and masking helpers (phone, IBAN, files)."""

from __future__ import annotations

import re
from pathlib import Path

from django.conf import settings
from django.core.exceptions import ValidationError

PHONE_RE = re.compile(r"^09\d{9}$")
IBAN_IR_RE = re.compile(r"^IR\d{24}$")
SAFE_FILENAME_RE = re.compile(r"[^A-Za-z0-9._-]+")


def normalize_phone(raw: str) -> str:
    """Normalize Iranian mobile numbers to canonical ``09XXXXXXXXX`` form.

    Accepts ``09...``, ``9...``, ``+989...``, ``00989...`` and common separators.
    Raises ValidationError for anything that does not form a valid mobile number.
    """
    if raw is None:
        raise ValidationError("Phone number is required.")
    value = re.sub(r"[\s\-()]", "", str(raw)).strip()
    if value.startswith("+98"):
        value = "0" + value[3:]
    elif value.startswith("0098"):
        value = "0" + value[4:]
    elif value.startswith("98") and len(value) == 12:
        value = "0" + value[2:]
    elif value.startswith("9") and len(value) == 10:
        value = "0" + value
    if not PHONE_RE.match(value):
        raise ValidationError("Enter a valid Iranian mobile number (09XXXXXXXXX).")
    return value


def mask_phone(phone: str) -> str:
    if not phone:
        return ""
    return f"{phone[:4]}***{phone[-2:]}" if len(phone) >= 6 else "***"


def normalize_iban(raw: str) -> str:
    value = re.sub(r"[\s\-]", "", (raw or "")).upper()
    if not value.startswith("IR"):
        raise ValidationError("IBAN must start with IR.")
    if not IBAN_IR_RE.match(value):
        raise ValidationError("Iranian IBAN must contain IR followed by 24 digits.")
    rearranged = value[4:] + value[:4]
    numeric = "".join(str(int(char, 36)) for char in rearranged)
    if int(numeric) % 97 != 1:
        raise ValidationError("Invalid IBAN checksum.")
    return value


def mask_iban(iban: str) -> str:
    if not iban or len(iban) < 10:
        return "IR************************"
    return f"{iban[:6]}**************{iban[-4:]}"


def safe_filename(filename: str) -> str:
    stem = Path(filename or "file").stem[:80]
    suffix = Path(filename or "").suffix[:10].lower()
    return SAFE_FILENAME_RE.sub("_", stem) + suffix


def validate_upload_size(file_obj, max_bytes: int | None = None, label: str = "file") -> None:
    limit = max_bytes or settings.MAX_LISTING_IMAGE_BYTES
    if getattr(file_obj, "size", 0) > limit:
        raise ValidationError(f"{label} exceeds the maximum allowed size.")


def validate_verification_document(file_obj) -> None:
    allowed = {"application/pdf", "image/jpeg", "image/png"}
    content_type = getattr(file_obj, "content_type", "")
    if content_type not in allowed:
        raise ValidationError("Only PDF, JPEG and PNG documents are accepted.")
    validate_upload_size(file_obj, settings.MAX_VERIFICATION_DOC_BYTES, "verification document")
