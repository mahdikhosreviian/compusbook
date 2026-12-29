from django.core.management.base import BaseCommand

from apps.reservations.services import expire_due_reservations


class Command(BaseCommand):
    help = "Expire overdue unpaid reservations and release listings."

    def handle(self, *args, **options):
        count = expire_due_reservations()
        self.stdout.write(self.style.SUCCESS(f"Expired {count} reservation(s)."))
