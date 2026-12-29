"""Test settings.

SQLite is the default for fast local runs. A real PostgreSQL run is executed by
setting ``TEST_DB=postgres`` and the DB_* variables; concurrency tests are
skipped unless a real PostgreSQL backend is in use.
"""

from __future__ import annotations

import os
from pathlib import Path

os.environ.setdefault("DJANGO_SECRET_KEY", "test-only-secret-key-not-for-production")
os.environ.setdefault("DJANGO_ALLOWED_HOSTS", "testserver,localhost,127.0.0.1")
# Base settings default to PostgreSQL. The test profile must choose SQLite
# before importing base so no production database password is required.
if os.environ.get("TEST_DB") != "postgres":
    os.environ.setdefault("DB_ENGINE", "sqlite")

from .base import *  # noqa: E402,F403

DEBUG = False
SECRET_KEY = "test-only-secret-key-not-for-production"
ALLOWED_HOSTS = ["testserver", "localhost", "127.0.0.1"]

if os.environ.get("TEST_DB") == "postgres":
    DATABASES = {
        "default": {
            "ENGINE": "django.db.backends.postgresql",
            "NAME": os.environ.get("DB_NAME", "campusbook"),
            "USER": os.environ.get("DB_USER", "campusbook"),
            "PASSWORD": os.environ.get("DB_PASSWORD", "campusbook"),
            "HOST": os.environ.get("DB_HOST", "127.0.0.1"),
            "PORT": os.environ.get("DB_PORT", "5432"),
            "TEST": {"NAME": os.environ.get("DB_TEST_NAME", "test_campusbook")},
        }
    }
else:
    DATABASES = {
        "default": {
            "ENGINE": "django.db.backends.sqlite3",
            "NAME": BASE_DIR / "test-db.sqlite3",  # noqa: F405
            "OPTIONS": {"timeout": 20},
        }
    }

PASSWORD_HASHERS = ["django.contrib.auth.hashers.MD5PasswordHasher"]
EMAIL_BACKEND = "django.core.mail.backends.locmem.EmailBackend"
CACHES = {"default": {"BACKEND": "django.core.cache.backends.locmem.LocMemCache"}}
MEDIA_ROOT = Path(BASE_DIR) / "test-media"  # noqa: F405
PRIVATE_MEDIA_ROOT = Path(BASE_DIR) / "test-private-media"  # noqa: F405
STATIC_ROOT = Path(BASE_DIR) / "test-static"  # noqa: F405

OTP_DEBUG_RETURN_CODE = True
OTP_RESEND_COOLDOWN_SECONDS = 0
OTP_MAX_PER_HOUR = 1000
API_DOCS_ENABLED = True
SMS_PROVIDER = "console"
SMS_PROVIDER_ENABLED = True
ALLOW_SANDBOX_PROVIDERS = True
PAYMENT_PROVIDER_MODE = "sandbox"
PAYMENT_SANDBOX_SECRET = "test-sandbox-webhook-secret"
PAYMENT_PROVIDER_APPROVED = False
BANK_VERIFICATION_PROVIDER_MODE = "sandbox"
PAYOUT_PROVIDER_MODE = "sandbox"
PAYOUT_PROVIDER_APPROVED = False

CELERY_TASK_ALWAYS_EAGER = True
REST_FRAMEWORK = {
    **REST_FRAMEWORK,  # noqa: F405
    "DEFAULT_THROTTLE_RATES": {
        "anon": "10000/min",
        "user": "10000/min",
        "otp": "10000/min",
        "auth": "10000/min",
        "payment": "10000/min",
        "sensitive": "10000/min",
    },
}
