"""Application-level encryption and keyed fingerprints for sensitive fields.

IBANs are encrypted before they reach the database. Lookup is performed with a
keyed HMAC fingerprint, never with the ciphertext (Fernet is non-deterministic).
Keys come from the environment; local/test may derive an ephemeral key from
``SECRET_KEY`` when no explicit key is configured.
"""

from __future__ import annotations

import base64
import hashlib
import hmac
from functools import lru_cache

from cryptography.fernet import Fernet, InvalidToken, MultiFernet
from django.conf import settings
from django.core.exceptions import ImproperlyConfigured

ENCRYPTED_PREFIX = "enc:v1:"
FINGERPRINT_DOMAIN = "campusbook-iban-v1"
KEY_DERIVATION_DOMAIN = "campusbook-field-key-v1"


def _configured_keys() -> list[str]:
    primary = getattr(settings, "IBAN_ENCRYPTION_KEY", "") or ""
    fallbacks = getattr(settings, "IBAN_ENCRYPTION_KEY_FALLBACKS", []) or []
    keys = [primary, *fallbacks]
    keys = [key for key in keys if key]
    if keys:
        return keys
    # Local/test convenience only. Production settings require an explicit key.
    return [f"{KEY_DERIVATION_DOMAIN}:{settings.SECRET_KEY}"]


def _fernet_key(material: str) -> bytes:
    digest = hashlib.sha256(material.encode("utf-8")).digest()
    return base64.urlsafe_b64encode(digest)


@lru_cache(maxsize=4)
def _fernet_for(material: str) -> Fernet:
    return Fernet(_fernet_key(material))


def _primary_fernet() -> Fernet:
    return _fernet_for(_configured_keys()[0])


def _multi_fernet() -> MultiFernet:
    return MultiFernet([_fernet_for(key) for key in _configured_keys()])


def is_encrypted_value(value: str | None) -> bool:
    return bool(value) and str(value).startswith(ENCRYPTED_PREFIX)


def encrypt_value(value: str) -> str:
    """Encrypt a non-empty string with the primary key."""

    if not value:
        return ""
    token = _primary_fernet().encrypt(str(value).encode("utf-8")).decode("ascii")
    return f"{ENCRYPTED_PREFIX}{token}"


def decrypt_value(value: str) -> str:
    """Decrypt a value, tolerating legacy plaintext rows during migration."""

    if not value:
        return ""
    if not is_encrypted_value(value):
        return str(value)
    token = str(value)[len(ENCRYPTED_PREFIX) :]
    try:
        return _multi_fernet().decrypt(token.encode("ascii")).decode("utf-8")
    except (InvalidToken, ValueError) as exc:
        raise ImproperlyConfigured(
            "A stored encrypted value could not be decrypted. Check IBAN_ENCRYPTION_KEY "
            "and any configured fallback keys."
        ) from exc


def fingerprint_value(value: str, *, domain: str = FINGERPRINT_DOMAIN) -> str:
    """Return a stable keyed HMAC fingerprint for exact-match lookup."""

    if not value:
        return ""
    key = getattr(settings, "IBAN_HMAC_KEY", "") or _configured_keys()[0]
    message = f"{domain}:{value}".encode("utf-8")
    return hmac.new(key.encode("utf-8"), message, hashlib.sha256).hexdigest()


def clear_key_cache() -> None:
    """Clear derived-key caches (used by tests and key-rotation commands)."""

    _fernet_for.cache_clear()
