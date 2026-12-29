from celery import shared_task

from .services import expire_supplied_quote_orders


@shared_task(name="apps.orders.tasks.expire_supplied_quotes")
def expire_supplied_quotes() -> int:
    return expire_supplied_quote_orders()
