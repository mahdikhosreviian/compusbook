from django.db import migrations, models


def backfill_cost_recognized(apps, schema_editor):
    """Mark the order-linked copy that historically posted COGS at receipt.

    Before this migration every received order-linked purchase expensed exactly
    one copy (copy number 1) to ``SUPPLIED_COGS`` when it was received, even if
    the linked order later became inactive. Extra copies and manual purchases
    were capitalized to ``INVENTORY``.
    """

    InventoryItem = apps.get_model("sourcing", "InventoryItem")
    InventoryItem.objects.filter(
        purchase__order_id__isnull=False,
        copy_number=1,
    ).update(cost_recognized_at_receipt=True)


def unbackfill_cost_recognized(apps, schema_editor):
    InventoryItem = apps.get_model("sourcing", "InventoryItem")
    InventoryItem.objects.update(cost_recognized_at_receipt=False)


class Migration(migrations.Migration):
    dependencies = [
        ("sourcing", "0003_inventoryitem_allocated_order_and_more"),
    ]

    operations = [
        migrations.AddField(
            model_name="inventoryitem",
            name="cost_recognized_at_receipt",
            field=models.BooleanField(
                default=False,
                help_text=(
                    "True when this copy's unit cost was expensed to "
                    "SUPPLIED_COGS at supplier receipt. Such a copy must never "
                    "post inventory COGS again."
                ),
            ),
        ),
        migrations.RunPython(
            backfill_cost_recognized, unbackfill_cost_recognized
        ),
    ]
