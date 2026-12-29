"""Local development settings.

The local environment may use SQLite and sandbox providers. Neither is a
production configuration; production refuses sandbox providers.
"""

from __future__ import annotations

import os
import secrets
from pathlib import Path

from common.env import load_dotenv

ROOT = Path(__file__).resolve().parents[2]
load_dotenv(ROOT / ".env")

os.environ.setdefault("DJANGO_DEBUG", "true")
os.environ.setdefault("DJANGO_SECRET_KEY", secrets.token_urlsafe(60))
os.environ.setdefault("DJANGO_ALLOWED_HOSTS", "localhost,127.0.0.1,[::1]")
os.environ.setdefault("DB_ENGINE", "sqlite")
os.environ.setdefault("ALLOW_SANDBOX_PROVIDERS", "true")
os.environ.setdefault("PAYMENT_PROVIDER_MODE", "sandbox")
os.environ.setdefault("PAYMENT_SANDBOX_SECRET", secrets.token_urlsafe(40))
os.environ.setdefault("BANK_VERIFICATION_PROVIDER_MODE", "sandbox")
os.environ.setdefault("PAYOUT_PROVIDER_MODE", "sandbox")
os.environ.setdefault("SMS_PROVIDER", "console")
# Local-only no-op SMS stub. It never sends or logs an OTP; local development
# reads the code from the OTP response via OTP_DEBUG_RETURN_CODE below.
os.environ.setdefault("SMS_PROVIDER_ENABLED", "true")
os.environ.setdefault("OTP_DEBUG_RETURN_CODE", "true")
os.environ.setdefault("CELERY_TASK_ALWAYS_EAGER", "true")
os.environ.setdefault(
    "CORS_ALLOWED_ORIGINS",
    "http://localhost:3000,http://127.0.0.1:3000,http://localhost:5173,http://127.0.0.1:5173",
)
os.environ.setdefault("CSRF_TRUSTED_ORIGINS", "http://localhost:3000,http://127.0.0.1:3000")

from .base import *  # noqa: E402,F403

DEBUG = True
ALLOWED_HOSTS = ["localhost", "127.0.0.1", "[::1]", "testserver"]
REST_FRAMEWORK = {
    **REST_FRAMEWORK,  # noqa: F405
    "DEFAULT_RENDERER_CLASSES": (
        "rest_framework.renderers.JSONRenderer",
        "rest_framework.renderers.BrowsableAPIRenderer",
    ),
}
EMAIL_BACKEND = "django.core.mail.backends.console.EmailBackend"
