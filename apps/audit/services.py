"""Central audit helper. Never accepts secrets, OTPs or full bank data."""

from __future__ import annotations

from .models import AuditLog


def record_audit(
    *,
    actor=None,
    action: str,
    entity=None,
    entity_type: str | None = None,
    entity_id: str | int | None = None,
    metadata: dict | None = None,
    request=None,
) -> AuditLog:
    from common.logging import get_client_ip

    if entity is not None:
        entity_type = entity_type or entity.__class__.__name__
        entity_id = entity_id if entity_id is not None else getattr(entity, "pk", "")
    return AuditLog.objects.create(
        actor=actor if getattr(actor, "is_authenticated", False) else None,
        action=action,
        entity_type=entity_type or "Unknown",
        entity_id=str(entity_id or ""),
        metadata=metadata or {},
        ip_address=get_client_ip(request),
    )
