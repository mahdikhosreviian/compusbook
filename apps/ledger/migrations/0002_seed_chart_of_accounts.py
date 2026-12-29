from django.db import migrations

ACCOUNTS = {
    "PROVIDER_CLEARING": ("Provider clearing", "ASSET"),
    "BANK_CASH": ("Bank cash", "ASSET"),
    "SELLER_PAYABLE": ("Seller payable", "LIABILITY"),
    "SUPPLIER_PAYABLE": ("Supplier payable", "LIABILITY"),
    "CUSTOMER_REFUND_PAYABLE": ("Customer refund payable", "LIABILITY"),
    "COMMISSION_REVENUE": ("C2C commission revenue", "REVENUE"),
    "SUPPLIED_SALES_REVENUE": ("Supplied sales revenue", "REVENUE"),
    "SUPPLIED_COGS": ("Supplied cost of goods", "EXPENSE"),
    "REFUND_ADJUSTMENT": ("Refund adjustment", "EXPENSE"),
    "RETAINED_EARNINGS": ("Retained earnings", "EQUITY"),
}


def seed_accounts(apps, schema_editor):
    LedgerAccount = apps.get_model("ledger", "LedgerAccount")
    for code, (name, account_type) in ACCOUNTS.items():
        LedgerAccount.objects.get_or_create(
            code=code,
            defaults={"name": name, "type": account_type, "is_active": True},
        )


def unseed_accounts(apps, schema_editor):
    LedgerAccount = apps.get_model("ledger", "LedgerAccount")
    LedgerAccount.objects.filter(code__in=list(ACCOUNTS)).delete()


class Migration(migrations.Migration):
    dependencies = [
        ("ledger", "0001_initial"),
    ]

    operations = [
        migrations.RunPython(seed_accounts, unseed_accounts),
    ]
