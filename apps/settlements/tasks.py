from celery import shared_task

from .services import create_or_update_daily_batch


@shared_task(name="apps.settlements.tasks.create_daily_batch")
def create_daily_batch() -> str | None:
    batch = create_or_update_daily_batch()
    return str(batch.pk) if batch else None
