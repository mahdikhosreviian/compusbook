from django.db import migrations

DEFAULTS = {
    "BOOK_RESERVATION_HOURS": (
        24,
        "C2C reservation duration in hours (product decision: 24).",
        True,
    ),
    "C2C_COMMISSION_RATE_BPS": (
        500,
        "C2C commission rate in basis points (product decision: 500 = 5%).",
        False,
    ),
    "C2C_MINIMUM_COMMISSION_RIAL": (
        None,
        "Minimum C2C commission in rial. Product decision pending; NULL means no minimum.",
        False,
    ),
    "SETTLEMENT_FREQUENCY": (
        "DAILY",
        "Settlement eligibility batch frequency (DAILY).",
        True,
    ),
    "DEFAULT_UNIVERSITY": (
        "Bu-Ali Sina University",
        "Initial university for the MVP.",
        True,
    ),
    "IN_PERSON_HANDOVER_ENABLED": (
        True,
        "In-person handover is enabled in MVP.",
        False,
    ),
    "POSTAL_DELIVERY_ENABLED": (
        False,
        "Postal delivery is designed but disabled in MVP.",
        False,
    ),
    "STORE_CREDIT_ENABLED": (
        False,
        "Store credit is disabled in MVP.",
        True,
    ),
    "REAL_C2C_PAYMENT_ENABLED": (
        False,
        "Real C2C payment requires an approved provider.",
        True,
    ),
    "REAL_PAYOUT_ENABLED": (
        False,
        "Real seller payout requires an approved provider.",
        True,
    ),
    "SMS_PROVIDER_ENABLED": (
        False,
        "Real SMS delivery requires a configured provider.",
        True,
    ),
}

SENSITIVE_KEYS = {
    "C2C_COMMISSION_RATE_BPS",
    "C2C_MINIMUM_COMMISSION_RIAL",
    "REAL_C2C_PAYMENT_ENABLED",
    "REAL_PAYOUT_ENABLED",
    "SMS_PROVIDER_ENABLED",
}


def seed_settings(apps, schema_editor):
    SystemSetting = apps.get_model("administration", "SystemSetting")
    for key, (value, description, _reservation_only) in DEFAULTS.items():
        SystemSetting.objects.get_or_create(
            key=key,
            defaults={
                "value": value,
                "description": description,
                "is_sensitive": key in SENSITIVE_KEYS,
            },
        )


def unseed_settings(apps, schema_editor):
    SystemSetting = apps.get_model("administration", "SystemSetting")
    SystemSetting.objects.filter(key__in=list(DEFAULTS)).delete()


class Migration(migrations.Migration):
    dependencies = [
        ("administration", "0001_initial"),
    ]

    operations = [
        migrations.RunPython(seed_settings, unseed_settings),
    ]
