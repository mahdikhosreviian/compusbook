from __future__ import annotations

from django.contrib.auth import get_user_model

from .models import Notification


def notify(user, *, type: str, title: str, body: str = "", metadata: dict | None = None):
    if user is None:
        return None
    return Notification.objects.create(
        user=user,
        type=type,
        title=title,
        body=body,
        metadata=metadata or {},
    )


def notify_admins(*, type: str, title: str, body: str = "", metadata: dict | None = None):
    User = get_user_model()
    created = []
    for admin in User.objects.filter(is_staff=True, is_active=True).only("id"):
        created.append(
            Notification.objects.create(
                user_id=admin.id, type=type, title=title, body=body, metadata=metadata or {}
            )
        )
    return created
