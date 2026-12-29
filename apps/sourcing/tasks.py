from celery import shared_task

from .services import expire_due_offers


@shared_task(name="apps.sourcing.tasks.expire_sourcing_offers")
def expire_sourcing_offers() -> int:
    return expire_due_offers()
