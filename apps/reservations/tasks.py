from celery import shared_task

from .services import expire_due_reservations


@shared_task(name="apps.reservations.tasks.expire_reservations")
def expire_reservations() -> int:
    return expire_due_reservations()
