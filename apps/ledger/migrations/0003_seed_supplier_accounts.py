from django.db import migrations

ACCOUNTS = {
    "INVENTORY": ("Inventory", "ASSET"),
    "SUPPLIED_DIRECT_COSTS": ("Supplied direct costs", "EXPENSE"),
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
        ("ledger", "0002_seed_chart_of_accounts"),
    ]

    operations = [
        migrations.RunPython(seed_accounts, unseed_accounts),
    ]
