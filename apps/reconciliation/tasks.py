from celery import shared_task
from django.utils import timezone

from .services import get_or_create_batch, run_reconciliation


@shared_task(name="apps.reconciliation.tasks.create_reconciliation_batch")
def create_reconciliation_batch(provider: str = "sandbox") -> str | None:
    batch = get_or_create_batch(provider=provider, batch_date=timezone.now().date())
    run_reconciliation(batch)
    return str(batch.pk)
