"""Base settings shared by every environment.

All secrets are read from environment variables. No real credential belongs in
this repository.
"""

from __future__ import annotations

from datetime import timedelta
from pathlib import Path

from common.env import env, env_bool, env_int, env_list

BASE_DIR = Path(__file__).resolve().parents[2]

DEBUG = env_bool("DJANGO_DEBUG", False)
SECRET_KEY = env("DJANGO_SECRET_KEY", required=True)
ALLOWED_HOSTS = env_list("DJANGO_ALLOWED_HOSTS")

INSTALLED_APPS = [
    "django.contrib.admin",
    "django.contrib.auth",
    "django.contrib.contenttypes",
    "django.contrib.sessions",
    "django.contrib.messages",
    "django.contrib.staticfiles",
    # third-party
    "rest_framework",
    "rest_framework_simplejwt.token_blacklist",
    "corsheaders",
    "django_filters",
    "drf_spectacular",
    # local domains
    "apps.accounts",
    "apps.audit",
    "apps.universities",
    "apps.catalog",
    "apps.listings",
    "apps.reservations",
    "apps.orders",
    "apps.commissions",
    "apps.sourcing",
    "apps.payments",
    "apps.refunds",
    "apps.disputes",
    "apps.deliveries",
    "apps.bank_accounts",
    "apps.settlements",
    "apps.ledger",
    "apps.reconciliation",
    "apps.administration",
    "apps.notifications",
]

MIDDLEWARE = [
    "django.middleware.security.SecurityMiddleware",
    "corsheaders.middleware.CorsMiddleware",
    "django.contrib.sessions.middleware.SessionMiddleware",
    "django.middleware.common.CommonMiddleware",
    "django.middleware.csrf.CsrfViewMiddleware",
    "django.contrib.auth.middleware.AuthenticationMiddleware",
    "django.contrib.messages.middleware.MessageMiddleware",
    "django.middleware.clickjacking.XFrameOptionsMiddleware",
]

ROOT_URLCONF = "config.urls"
WSGI_APPLICATION = "config.wsgi.application"
ASGI_APPLICATION = "config.asgi.application"

TEMPLATES = [
    {
        "BACKEND": "django.template.backends.django.DjangoTemplates",
        "DIRS": [BASE_DIR / "templates"],
        "APP_DIRS": True,
        "OPTIONS": {
            "context_processors": [
                "django.template.context_processors.request",
                "django.contrib.auth.context_processors.auth",
                "django.contrib.messages.context_processors.messages",
            ],
        },
    },
]

# ---------------------------------------------------------------------------
# Database
# ---------------------------------------------------------------------------
DB_ENGINE = env("DB_ENGINE", "postgresql")
if DB_ENGINE == "sqlite":
    DATABASES = {
        "default": {
            "ENGINE": "django.db.backends.sqlite3",
            "NAME": env("SQLITE_PATH", str(BASE_DIR / "db.sqlite3")),
            "OPTIONS": {"timeout": 20},
        }
    }
elif DB_ENGINE in {"postgresql", "postgres"}:
    DATABASES = {
        "default": {
            "ENGINE": "django.db.backends.postgresql",
            "NAME": env("DB_NAME", "campusbook"),
            "USER": env("DB_USER", "campusbook"),
            "PASSWORD": env("DB_PASSWORD", required=True),
            "HOST": env("DB_HOST", "localhost"),
            "PORT": env("DB_PORT", "5432"),
            "CONN_MAX_AGE": env_int("DB_CONN_MAX_AGE", 60),
            "OPTIONS": {"connect_timeout": 10},
            "ATOMIC_REQUESTS": False,
        }
    }
else:  # pragma: no cover - misconfiguration
    raise RuntimeError("DB_ENGINE must be 'postgresql' or 'sqlite'.")

DEFAULT_AUTO_FIELD = "django.db.models.BigAutoField"
AUTH_USER_MODEL = "accounts.User"

AUTH_PASSWORD_VALIDATORS = [
    {"NAME": "django.contrib.auth.password_validation.UserAttributeSimilarityValidator"},
    {"NAME": "django.contrib.auth.password_validation.MinimumLengthValidator"},
    {"NAME": "django.contrib.auth.password_validation.CommonPasswordValidator"},
    {"NAME": "django.contrib.auth.password_validation.NumericPasswordValidator"},
]

LANGUAGE_CODE = "en-us"
TIME_ZONE = "UTC"
USE_I18N = True
USE_TZ = True

STATIC_URL = "static/"
STATIC_ROOT = BASE_DIR / "staticfiles"
MEDIA_URL = "media/"
MEDIA_ROOT = Path(env("MEDIA_ROOT", str(BASE_DIR / "media")))
PRIVATE_MEDIA_ROOT = Path(env("PRIVATE_MEDIA_ROOT", str(BASE_DIR / "private-media")))

STORAGES = {
    "default": {"BACKEND": "django.core.files.storage.FileSystemStorage"},
    "staticfiles": {"BACKEND": "django.contrib.staticfiles.storage.StaticFilesStorage"},
}

FILE_UPLOAD_PERMISSIONS = 0o640
FILE_UPLOAD_DIRECTORY_PERMISSIONS = 0o750
DATA_UPLOAD_MAX_MEMORY_SIZE = 8 * 1024 * 1024
FILE_UPLOAD_MAX_MEMORY_SIZE = 8 * 1024 * 1024

# Upload policy, validated again in serializers/services.
MAX_LISTING_IMAGE_BYTES = env_int("MAX_LISTING_IMAGE_BYTES", 3 * 1024 * 1024)
MAX_LISTING_IMAGE_PIXELS = env_int("MAX_LISTING_IMAGE_PIXELS", 40_000_000)
MAX_LISTING_IMAGE_SIDE = env_int("MAX_LISTING_IMAGE_SIDE", 8000)
MAX_VERIFICATION_DOC_BYTES = env_int("MAX_VERIFICATION_DOC_BYTES", 5 * 1024 * 1024)
MAX_RECONCILIATION_FILE_BYTES = env_int("MAX_RECONCILIATION_FILE_BYTES", 2 * 1024 * 1024)
MAX_LISTING_IMAGES = env_int("MAX_LISTING_IMAGES", 5)

# ---------------------------------------------------------------------------
# Django REST Framework
# ---------------------------------------------------------------------------
REST_FRAMEWORK = {
    "DEFAULT_AUTHENTICATION_CLASSES": (
        "rest_framework_simplejwt.authentication.JWTAuthentication",
    ),
    "DEFAULT_PERMISSION_CLASSES": ("rest_framework.permissions.IsAuthenticated",),
    "DEFAULT_PAGINATION_CLASS": "common.pagination.StandardPagination",
    "PAGE_SIZE": 20,
    "DEFAULT_FILTER_BACKENDS": (
        "django_filters.rest_framework.DjangoFilterBackend",
        "rest_framework.filters.SearchFilter",
        "rest_framework.filters.OrderingFilter",
    ),
    "DEFAULT_THROTTLE_CLASSES": (
        "rest_framework.throttling.AnonRateThrottle",
        "rest_framework.throttling.UserRateThrottle",
        "rest_framework.throttling.ScopedRateThrottle",
    ),
    "DEFAULT_THROTTLE_RATES": {
        "anon": env("THROTTLE_ANON", "60/min"),
        "user": env("THROTTLE_USER", "300/min"),
        "otp": env("THROTTLE_OTP", "5/min"),
        "auth": env("THROTTLE_AUTH", "10/min"),
        "payment": env("THROTTLE_PAYMENT", "20/min"),
        "sensitive": env("THROTTLE_SENSITIVE", "30/min"),
    },
    "EXCEPTION_HANDLER": "common.exceptions.api_exception_handler",
    "DEFAULT_SCHEMA_CLASS": "drf_spectacular.openapi.AutoSchema",
    "DEFAULT_PARSER_CLASSES": (
        "rest_framework.parsers.JSONParser",
        "rest_framework.parsers.MultiPartParser",
        "rest_framework.parsers.FormParser",
    ),
    "DEFAULT_RENDERER_CLASSES": ("rest_framework.renderers.JSONRenderer",),
    "TEST_REQUEST_DEFAULT_FORMAT": "json",
}

SIMPLE_JWT = {
    "ACCESS_TOKEN_LIFETIME": timedelta(minutes=env_int("JWT_ACCESS_MINUTES", 15)),
    "REFRESH_TOKEN_LIFETIME": timedelta(days=env_int("JWT_REFRESH_DAYS", 7)),
    "ROTATE_REFRESH_TOKENS": True,
    "BLACKLIST_AFTER_ROTATION": True,
    "UPDATE_LAST_LOGIN": True,
    "ALGORITHM": "HS256",
    "SIGNING_KEY": SECRET_KEY,
    "AUTH_HEADER_TYPES": ("Bearer",),
    "AUTH_TOKEN_CLASSES": ("rest_framework_simplejwt.tokens.AccessToken",),
    "TOKEN_OBTAIN_SERIALIZER": "apps.accounts.serializers.PhoneTokenObtainPairSerializer",
}

SPECTACULAR_SETTINGS = {
    "TITLE": "CampusBook API",
    "DESCRIPTION": (
        "CampusBook is a university second-hand book marketplace for Bu-Ali Sina "
        "University. C2C payments and seller payouts are disabled until a formally "
        "approved provider is configured. Sandbox providers are for local/test only."
    ),
    "VERSION": "1.0.0",
    "SERVE_INCLUDE_SCHEMA": False,
    "COMPONENT_SPLIT_REQUEST": True,
    "SORT_OPERATIONS": True,
    "ENUM_NAME_OVERRIDES": {
        "OrderKindEnum": "apps.orders.models.Order.Kind",
        "OrderStatusEnum": "apps.orders.models.Order.Status",
        "PaymentStatusEnum": "apps.payments.models.Payment.Status",
        "RefundStatusEnum": "apps.refunds.models.Refund.Status",
        "DisputeStatusEnum": "apps.disputes.models.Dispute.Status",
        "PayoutStatusEnum": "apps.settlements.models.SellerPayout.Status",
        "StudentVerificationStatusEnum": (
            "apps.accounts.models.StudentVerificationRequest.Status"
        ),
        "ListingStatusEnum": "apps.listings.models.Listing.Status",
        "ListingConditionEnum": "apps.listings.models.Listing.Condition",
        "ListingReportReasonEnum": "apps.listings.models.ListingReport.Reason",
        "DisputeReasonEnum": "apps.disputes.models.Dispute.Reason",
        "ListingReportStatusEnum": "apps.listings.models.ListingReport.Status",
        "BookRequestStatusEnum": "apps.sourcing.models.BookRequest.Status",
        "SellerPayoutAccountStatusEnum": "apps.bank_accounts.models.SellerPayoutAccount.Status",
        "SourcingOfferStatusEnum": "apps.sourcing.models.SourcingOffer.Status",
        "InventoryStatusEnum": "apps.sourcing.models.InventoryItem.Status",
        "SettlementBatchStatusEnum": "apps.settlements.models.SettlementBatch.Status",
        "DiscrepancyStatusEnum": "apps.reconciliation.models.FinancialDiscrepancy.Status",
        "AdminDecisionEnum": ["APPROVE", "REJECT"],
    },
}

# ---------------------------------------------------------------------------
# Authentication, OTP and SMS
# ---------------------------------------------------------------------------
SMS_PROVIDER = env("SMS_PROVIDER", "disabled")
SMS_PROVIDER_ENABLED = env_bool("SMS_PROVIDER_ENABLED", False)
OTP_TTL_SECONDS = env_int("OTP_TTL_SECONDS", 300)
OTP_MAX_ATTEMPTS = env_int("OTP_MAX_ATTEMPTS", 5)
OTP_RESEND_COOLDOWN_SECONDS = env_int("OTP_RESEND_COOLDOWN_SECONDS", 60)
OTP_MAX_PER_HOUR = env_int("OTP_MAX_PER_HOUR", 5)
OTP_DEBUG_RETURN_CODE = env_bool("OTP_DEBUG_RETURN_CODE", False)
OTP_HASH_ITERATIONS = env_int("OTP_HASH_ITERATIONS", 120_000)

# ---------------------------------------------------------------------------
# Payment / bank / payout providers
# ---------------------------------------------------------------------------
PAYMENT_PROVIDER_MODE = env("PAYMENT_PROVIDER_MODE", "disabled")
PAYMENT_SANDBOX_SECRET = env("PAYMENT_SANDBOX_SECRET", "")
PAYMENT_SANDBOX_WEBHOOK_TOLERANCE_SECONDS = env_int(
    "PAYMENT_SANDBOX_WEBHOOK_TOLERANCE_SECONDS", 600
)
BANK_VERIFICATION_PROVIDER_MODE = env("BANK_VERIFICATION_PROVIDER_MODE", "disabled")
PAYOUT_PROVIDER_MODE = env("PAYOUT_PROVIDER_MODE", "disabled")
ALLOW_SANDBOX_PROVIDERS = env_bool("ALLOW_SANDBOX_PROVIDERS", False)
PAYMENT_PROVIDER_APPROVED = env_bool("PAYMENT_PROVIDER_APPROVED", False)
PAYOUT_PROVIDER_APPROVED = env_bool("PAYOUT_PROVIDER_APPROVED", False)

# ---------------------------------------------------------------------------
# Sensitive-field encryption (IBAN at rest)
# ---------------------------------------------------------------------------
# Local/test may derive an ephemeral key from SECRET_KEY when unset. Production
# requires IBAN_ENCRYPTION_KEY. Fallbacks allow decrypting old data during a
# planned rotation; the first key is always used for new ciphertext.
IBAN_ENCRYPTION_KEY = env("IBAN_ENCRYPTION_KEY", "")
IBAN_ENCRYPTION_KEY_FALLBACKS = env_list("IBAN_ENCRYPTION_KEY_FALLBACKS")
IBAN_HMAC_KEY = env("IBAN_HMAC_KEY", "")

# Product policy (snapshot at order time).
BOOK_RESERVATION_HOURS_DEFAULT = 24
C2C_COMMISSION_RATE_BPS = 500
C2C_MINIMUM_COMMISSION_RIAL = None
SETTLEMENT_FREQUENCY = "DAILY"

# ---------------------------------------------------------------------------
# CORS / CSRF
# ---------------------------------------------------------------------------
CORS_ALLOWED_ORIGINS = env_list("CORS_ALLOWED_ORIGINS")
CORS_ALLOW_CREDENTIALS = False
CORS_ALLOW_HEADERS = (
    "accept",
    "authorization",
    "content-type",
    "user-agent",
    "x-csrftoken",
    "x-requested-with",
    "idempotency-key",
)
CSRF_TRUSTED_ORIGINS = env_list("CSRF_TRUSTED_ORIGINS")
X_FRAME_OPTIONS = "DENY"
SECURE_CONTENT_TYPE_NOSNIFF = True
SECURE_REFERRER_POLICY = "same-origin"

# API schema/docs are convenient in local/test environments but are not part of
# the public production surface. Enable explicitly only when required.
API_DOCS_ENABLED = env_bool("API_DOCS_ENABLED", DEBUG)

# ---------------------------------------------------------------------------
# Celery
# ---------------------------------------------------------------------------
CELERY_BROKER_URL = env("CELERY_BROKER_URL", "redis://localhost:6379/0")
CELERY_RESULT_BACKEND = env("CELERY_RESULT_BACKEND", "redis://localhost:6379/1")
CELERY_TASK_ALWAYS_EAGER = env_bool("CELERY_TASK_ALWAYS_EAGER", False)
CELERY_TASK_EAGER_PROPAGATES = True
CELERY_TIMEZONE = "UTC"
CELERY_BEAT_SCHEDULE = {
    "expire-reservations-every-5-minutes": {
        "task": "apps.reservations.tasks.expire_reservations",
        "schedule": 300.0,
    },
    "expire-supplied-quotes-every-5-minutes": {
        "task": "apps.orders.tasks.expire_supplied_quotes",
        "schedule": 300.0,
    },
    "expire-sourcing-offers-every-10-minutes": {
        "task": "apps.sourcing.tasks.expire_sourcing_offers",
        "schedule": 600.0,
    },
    "daily-settlement-batch": {
        "task": "apps.settlements.tasks.create_daily_batch",
        "schedule": 60.0 * 60 * 2,
    },
    "daily-reconciliation": {
        "task": "apps.reconciliation.tasks.create_reconciliation_batch",
        "schedule": 60.0 * 60 * 3,
    },
}

# ---------------------------------------------------------------------------
# Logging
# ---------------------------------------------------------------------------
LOGGING = {
    "version": 1,
    "disable_existing_loggers": False,
    "filters": {
        "sensitive": {"()": "common.logging.SensitiveDataFilter"},
    },
    "formatters": {
        "standard": {
            "format": "%(asctime)s %(levelname)s %(name)s %(message)s",
        }
    },
    "handlers": {
        "console": {
            "class": "logging.StreamHandler",
            "formatter": "standard",
            "filters": ["sensitive"],
        }
    },
    "root": {"handlers": ["console"], "level": env("LOG_LEVEL", "INFO")},
    "loggers": {
        "django.request": {
            "handlers": ["console"],
            "level": "ERROR",
            "propagate": False,
        },
        "apps": {"handlers": ["console"], "level": env("APP_LOG_LEVEL", "INFO")},
    },
}

DEFAULT_FROM_EMAIL = env("DEFAULT_FROM_EMAIL", "no-reply@campusbook.local")
EMAIL_BACKEND = "django.core.mail.backends.console.EmailBackend"
