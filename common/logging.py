"""Log redaction and request utilities."""

from __future__ import annotations

import logging
import re

PHONE_PATTERN = re.compile(r"(?<!\d)(\+?98|0)?9\d{9}(?!\d)")
IBAN_PATTERN = re.compile(r"\bIR\d{24}\b", re.IGNORECASE)


class SensitiveDataFilter(logging.Filter):
    """Defense-in-depth redaction for phone numbers and IBANs in logs."""

    def filter(self, record: logging.LogRecord) -> bool:
        try:
            message = record.getMessage()
        except Exception:  # pragma: no cover - defensive
            return True
        message = IBAN_PATTERN.sub("IR<redacted>", message)
        message = PHONE_PATTERN.sub("<phone-redacted>", message)
        record.msg = message
        record.args = ()
        return True


def get_client_ip(request) -> str | None:
    if request is None:
        return None
    forwarded = request.META.get("HTTP_X_FORWARDED_FOR")
    if forwarded:
        return forwarded.split(",")[0].strip()
    return request.META.get("REMOTE_ADDR")
