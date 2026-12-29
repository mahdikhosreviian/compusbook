"""Validated, audited system settings and read-only admin metrics."""

from __future__ import annotations

from django.contrib.auth import get_user_model
from django.db import transaction
from django.db.models import Sum
from django.utils import timezone

from apps.accounts.models import StudentProfile, StudentVerificationRequest
from apps.audit.services import record_audit
from apps.catalog.models import Book, BookEdition
from apps.commissions.models import CommissionSnapshot
from apps.disputes.models import Dispute
from apps.listings.models import Listing, ListingReport
from apps.orders.models import CancellationRequest, Order
from apps.refunds.models import Refund
from common.exceptions import BusinessError

from .models import SettingChangeLog, SystemSetting

User = get_user_model()

DEFAULT_SETTINGS: dict[str, object] = {
    "BOOK_RESERVATION_HOURS": 24,
    "C2C_COMMISSION_RATE_BPS": 500,
    "C2C_MINIMUM_COMMISSION_RIAL": None,
    "SETTLEMENT_FREQUENCY": "DAILY",
    "DEFAULT_UNIVERSITY": "Bu-Ali Sina University",
    "IN_PERSON_HANDOVER_ENABLED": True,
    "POSTAL_DELIVERY_ENABLED": False,
    "STORE_CREDIT_ENABLED": False,
    "REAL_C2C_PAYMENT_ENABLED": False,
    "REAL_PAYOUT_ENABLED": False,
    "SMS_PROVIDER_ENABLED": False,
}

SENSITIVE_KEYS = {
    "C2C_COMMISSION_RATE_BPS",
    "C2C_MINIMUM_COMMISSION_RIAL",
    "REAL_C2C_PAYMENT_ENABLED",
    "REAL_PAYOUT_ENABLED",
    "SMS_PROVIDER_ENABLED",
}

DESCRIPTIONS = {
    "BOOK_RESERVATION_HOURS": "C2C reservation duration in hours (product decision: 24).",
    "C2C_COMMISSION_RATE_BPS": "C2C commission rate in basis points (product decision: 500 = 5%).",
    "C2C_MINIMUM_COMMISSION_RIAL": (
        "Minimum C2C commission in rial. Product decision pending; NULL means no minimum."
    ),
    "SETTLEMENT_FREQUENCY": "Settlement eligibility batch frequency (DAILY).",
    "DEFAULT_UNIVERSITY": "Initial university for the MVP.",
    "IN_PERSON_HANDOVER_ENABLED": "In-person handover is enabled in MVP.",
    "POSTAL_DELIVERY_ENABLED": "Postal delivery is designed but disabled in MVP.",
    "STORE_CREDIT_ENABLED": "Store credit is disabled in MVP.",
    "REAL_C2C_PAYMENT_ENABLED": "Real C2C payment requires an approved provider.",
    "REAL_PAYOUT_ENABLED": "Real seller payout requires an approved provider.",
    "SMS_PROVIDER_ENABLED": "Real SMS delivery requires a configured provider.",
}


def get_setting(key: str, default=None):
    if key not in DEFAULT_SETTINGS:
        return default
    row = SystemSetting.objects.filter(key=key).only("value").first()
    if row is None:
        return DEFAULT_SETTINGS[key]
    return row.value


def get_reservation_hours() -> int:
    value = get_setting("BOOK_RESERVATION_HOURS", 24)
    try:
        hours = int(value)
    except (TypeError, ValueError):
        hours = 24
    return min(max(hours, 1), 168)


def get_commission_rate_bps() -> int:
    # Product decision: the C2C commission is fixed at 5% (500 bps). The
    # setting exists for audit/display, but no other rate is valid in the MVP.
    return 500


def get_minimum_commission_rial():
    # Product decision is still pending; no minimum fee may be inferred. The
    # setting must remain NULL until an explicit, approved business decision.
    return None


def _validate(key: str, value):
    if key not in DEFAULT_SETTINGS:
        raise BusinessError(f"Unknown setting: {key}", code="unknown_setting")
    expected = DEFAULT_SETTINGS[key]
    if key in {"BOOK_RESERVATION_HOURS", "C2C_COMMISSION_RATE_BPS", "C2C_MINIMUM_COMMISSION_RIAL"}:
        if value is None and key == "C2C_MINIMUM_COMMISSION_RIAL":
            return None
        if isinstance(value, bool) or not isinstance(value, int):
            raise BusinessError("Value must be an integer.", code="invalid_setting_value")
        if key == "BOOK_RESERVATION_HOURS" and not 1 <= value <= 168:
            raise BusinessError("Reservation hours must be between 1 and 168.", code="invalid_setting_value")
        if key == "C2C_COMMISSION_RATE_BPS" and value != 500:
            raise BusinessError(
                "The C2C commission rate is fixed at 500 bps (5%) for the MVP.",
                code="commission_rate_fixed",
            )
        if key == "C2C_MINIMUM_COMMISSION_RIAL" and value is not None:
            raise BusinessError(
                "Minimum commission must remain unset until an approved business decision.",
                code="minimum_commission_not_decided",
            )
        return value
    if isinstance(expected, bool):
        if not isinstance(value, bool):
            raise BusinessError("Value must be a boolean.", code="invalid_setting_value")
        if key == "REAL_C2C_PAYMENT_ENABLED" and value:
            if not (
                getattr(__import__("django.conf", fromlist=["settings"]).settings, "PAYMENT_PROVIDER_APPROVED", False)
                and getattr(__import__("django.conf", fromlist=["settings"]).settings, "PAYMENT_PROVIDER_MODE", "disabled")
                not in {"disabled", "sandbox"}
            ):
                raise BusinessError(
                    "Real C2C payment cannot be enabled until an approved provider is configured.",
                    code="provider_not_approved",
                )
        if key == "REAL_PAYOUT_ENABLED" and value:
            from django.conf import settings

            if not (
                settings.PAYOUT_PROVIDER_APPROVED
                and settings.PAYOUT_PROVIDER_MODE not in {"disabled", "sandbox"}
            ):
                raise BusinessError(
                    "Real payout cannot be enabled until an approved provider is configured.",
                    code="provider_not_approved",
                )
        if key == "SMS_PROVIDER_ENABLED" and value:
            from django.conf import settings

            if settings.SMS_PROVIDER in {"disabled", "console"}:
                raise BusinessError(
                    "SMS cannot be enabled without a real configured provider.",
                    code="provider_not_approved",
                )
        return value
    if isinstance(expected, str):
        if not isinstance(value, str) or not value.strip():
            raise BusinessError("Value must be a non-empty string.", code="invalid_setting_value")
        if key == "SETTLEMENT_FREQUENCY" and value != "DAILY":
            raise BusinessError("Only DAILY settlement is supported in MVP.", code="invalid_setting_value")
        return value.strip()
    return value


def set_setting(*, key: str, value, actor, reason: str = "", request=None) -> SystemSetting:
    value = _validate(key, value)
    with transaction.atomic():
        setting = SystemSetting.objects.select_for_update().filter(key=key).first()
        old_value = setting.value if setting else DEFAULT_SETTINGS.get(key)
        if setting is None:
            setting = SystemSetting(
                key=key,
                value=value,
                description=DESCRIPTIONS.get(key, ""),
                is_sensitive=key in SENSITIVE_KEYS,
                updated_by=actor,
            )
            setting.save()
        else:
            setting.value = value
            setting.updated_by = actor
            setting.save(update_fields=["value", "updated_by", "updated_at"])
        SettingChangeLog.objects.create(
            setting_key=key,
            old_value=old_value,
            new_value=value,
            reason=(reason or "")[:500],
            changed_by=actor,
        )
        record_audit(
            actor=actor,
            action="system_setting.changed",
            entity=setting,
            metadata={"old_value": old_value, "new_value": value, "reason": reason},
            request=request,
        )
    return setting


def all_settings() -> list[dict]:
    rows = {row.key: row for row in SystemSetting.objects.all()}
    result = []
    for key, default in DEFAULT_SETTINGS.items():
        row = rows.get(key)
        result.append(
            {
                "key": key,
                "value": row.value if row else default,
                "default": default,
                "description": (row.description if row else DESCRIPTIONS.get(key, "")),
                "is_sensitive": key in SENSITIVE_KEYS,
                "updated_at": row.updated_at if row else None,
            }
        )
    return result


def _sum(queryset, field: str) -> int:
    return int(queryset.aggregate(total=Sum(field))["total"] or 0)


def dashboard_metrics() -> dict:
    """Aggregate real marketplace state for the staff dashboard.

    Every number comes from an existing table. The endpoint is intentionally
    read-only and never derives revenue from demo or fabricated data.
    """
    paid_orders = Order.objects.filter(paid_at__isnull=False)
    completed_refunds = Refund.objects.filter(status=Refund.Status.COMPLETED)
    gmv_rial = _sum(paid_orders, "total_amount_rial")
    refunded_rial = _sum(completed_refunds, "amount_rial")
    commission_rial = _sum(
        CommissionSnapshot.objects.filter(order__paid_at__isnull=False),
        "amount_rial",
    )

    return {
        "generated_at": timezone.now(),
        "users": {
            "total": User.objects.count(),
            "active": User.objects.filter(is_active=True).count(),
            "staff": User.objects.filter(is_staff=True).count(),
            "verified_students": StudentProfile.objects.filter(
                verification_status=StudentProfile.VerificationStatus.VERIFIED
            ).count(),
        },
        "catalog": {
            "books": Book.objects.count(),
            "active_books": Book.objects.filter(is_active=True).count(),
            "editions": BookEdition.objects.count(),
            "active_editions": BookEdition.objects.filter(is_active=True).count(),
        },
        "listings": {
            "total": Listing.objects.count(),
            "active": Listing.objects.filter(status=Listing.Status.ACTIVE).count(),
            "reserved": Listing.objects.filter(status=Listing.Status.RESERVED).count(),
            "sold": Listing.objects.filter(status=Listing.Status.SOLD).count(),
            "removed": Listing.objects.filter(status=Listing.Status.REMOVED).count(),
            "open_reports": ListingReport.objects.filter(
                status=ListingReport.Status.OPEN
            ).count(),
        },
        "orders": {
            "total": Order.objects.count(),
            "paid": paid_orders.count(),
            "completed": Order.objects.filter(status=Order.Status.COMPLETED).count(),
            "cancelled": Order.objects.filter(status=Order.Status.CANCELLED).count(),
            "disputed": Order.objects.filter(status=Order.Status.DISPUTED).count(),
            "refund_pending": Order.objects.filter(
                status=Order.Status.REFUND_PENDING
            ).count(),
            "refunded": Order.objects.filter(status=Order.Status.REFUNDED).count(),
            "gmv_rial": gmv_rial,
            "commission_rial": commission_rial,
            "refunds_completed_rial": refunded_rial,
            "net_paid_rial": max(gmv_rial - refunded_rial, 0),
        },
        "queues": {
            "pending_verifications": StudentVerificationRequest.objects.filter(
                status=StudentVerificationRequest.Status.PENDING
            ).count(),
            "pending_cancellations": CancellationRequest.objects.filter(
                status=CancellationRequest.Status.PENDING
            ).count(),
            "open_disputes": Dispute.objects.filter(
                status__in=[Dispute.Status.OPEN, Dispute.Status.UNDER_REVIEW]
            ).count(),
            "open_listing_reports": ListingReport.objects.filter(
                status=ListingReport.Status.OPEN
            ).count(),
            "pending_refunds": Refund.objects.filter(
                status__in=[
                    Refund.Status.REQUESTED,
                    Refund.Status.ADMIN_APPROVED,
                    Refund.Status.PROCESSING,
                ]
            ).count(),
        },
    }
