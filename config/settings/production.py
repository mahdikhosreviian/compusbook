"""Production settings. No deployment is performed by this repository.

Secrets must come from the process environment. Sandbox providers are refused.
Payment initiation/refunds/payouts stay fail-closed until a provider is approved
and configured by the operator.
"""

from __future__ import annotations

from datetime import timedelta

from django.core.exceptions import ImproperlyConfigured

from common.env import env, env_bool, env_int, env_list

from .base import *  # noqa: F401,F403

DEBUG = False
SECRET_KEY = env("DJANGO_SECRET_KEY", required=True)
if (
    len(SECRET_KEY) < 50
    or len(set(SECRET_KEY)) < 5
    or SECRET_KEY.startswith("django-insecure-")
):
    raise ImproperlyConfigured(
        "DJANGO_SECRET_KEY must be a long random value with at least 50 characters "
        "and 5 unique characters; generated django-insecure keys are refused."
    )
ALLOWED_HOSTS = env_list("DJANGO_ALLOWED_HOSTS")
if not ALLOWED_HOSTS:
    raise ImproperlyConfigured("DJANGO_ALLOWED_HOSTS must be configured in production.")

API_DOCS_ENABLED = env_bool("API_DOCS_ENABLED", False)

if DB_ENGINE == "sqlite":  # noqa: F405
    raise ImproperlyConfigured("SQLite is not allowed in production; use PostgreSQL.")

ALLOW_SANDBOX_PROVIDERS = False
PAYMENT_PROVIDER_MODE = env("PAYMENT_PROVIDER_MODE", "disabled")
BANK_VERIFICATION_PROVIDER_MODE = env("BANK_VERIFICATION_PROVIDER_MODE", "disabled")
PAYOUT_PROVIDER_MODE = env("PAYOUT_PROVIDER_MODE", "disabled")
if any(
    mode == "sandbox"
    for mode in (PAYMENT_PROVIDER_MODE, BANK_VERIFICATION_PROVIDER_MODE, PAYOUT_PROVIDER_MODE)
):
    raise ImproperlyConfigured("Sandbox providers are forbidden in production.")
OTP_DEBUG_RETURN_CODE = False
SMS_PROVIDER_ENABLED = env_bool("SMS_PROVIDER_ENABLED", False)

if not IBAN_ENCRYPTION_KEY:  # noqa: F405
    raise ImproperlyConfigured(
        "IBAN_ENCRYPTION_KEY must be supplied by the production secret manager."
    )

CORS_ALLOWED_ORIGINS = env_list("CORS_ALLOWED_ORIGINS")
CSRF_TRUSTED_ORIGINS = env_list("CSRF_TRUSTED_ORIGINS")
CORS_ALLOW_CREDENTIALS = False
SECURE_SSL_REDIRECT = True
SECURE_PROXY_SSL_HEADER = ("HTTP_X_FORWARDED_PROTO", "https")
SESSION_COOKIE_SECURE = True
CSRF_COOKIE_SECURE = True
SECURE_HSTS_SECONDS = env_int("SECURE_HSTS_SECONDS", 31536000)  # noqa: F405
SECURE_HSTS_INCLUDE_SUBDOMAINS = True
SECURE_HSTS_PRELOAD = True
SECURE_CONTENT_TYPE_NOSNIFF = True
SECURE_REFERRER_POLICY = "same-origin"
X_FRAME_OPTIONS = "DENY"
SECURE_CROSS_ORIGIN_OPENER_POLICY = "same-origin"
SESSION_COOKIE_HTTPONLY = True
SESSION_COOKIE_SAMESITE = "Lax"
CSRF_COOKIE_HTTPONLY = False
CSRF_COOKIE_SAMESITE = "Lax"

CSRF_TRUSTED_ORIGINS = env_list("CSRF_TRUSTED_ORIGINS")
if not CSRF_TRUSTED_ORIGINS:
    raise ImproperlyConfigured("CSRF_TRUSTED_ORIGINS must be configured for HTTPS.")

LOGGING["handlers"]["console"]["formatter"] = "standard"  # noqa: F405
LOGGING["root"]["level"] = env("LOG_LEVEL", "WARNING")  # noqa: F405

EMAIL_BACKEND = env("EMAIL_BACKEND", "django.core.mail.backends.smtp.EmailBackend")
EMAIL_HOST = env("EMAIL_HOST", "localhost")
EMAIL_PORT = int(env("EMAIL_PORT", "587"))
EMAIL_USE_TLS = env_bool("EMAIL_USE_TLS", True)
EMAIL_HOST_USER = env("EMAIL_HOST_USER", "")
EMAIL_HOST_PASSWORD = env("EMAIL_HOST_PASSWORD", "")
DEFAULT_FROM_EMAIL = env("DEFAULT_FROM_EMAIL", "no-reply@campusbook.invalid")

# Never keep debug tokens in production.
OTP_DEBUG_RETURN_CODE = False
SIMPLE_JWT = {  # noqa: F405
    **SIMPLE_JWT,  # noqa: F405
    "ACCESS_TOKEN_LIFETIME": timedelta(minutes=10),
    "ROTATE_REFRESH_TOKENS": True,
    "BLACKLIST_AFTER_ROTATION": True,
}

CELERY_TASK_ALWAYS_EAGER = False
