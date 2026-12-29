from django.db import migrations


def seed_university(apps, schema_editor):
    University = apps.get_model("universities", "University")
    University.objects.update_or_create(
        slug="bu-ali-sina",
        defaults={
            "name": "Bu-Ali Sina University",
            "city": "Hamedan",
            "is_active": True,
        },
    )


def unseed_university(apps, schema_editor):
    University = apps.get_model("universities", "University")
    University.objects.filter(slug="bu-ali-sina").delete()


class Migration(migrations.Migration):
    dependencies = [
        ("universities", "0001_initial"),
    ]

    operations = [
        migrations.RunPython(seed_university, unseed_university),
    ]
