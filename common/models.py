"""Shared abstract models and immutability guardrails."""

from __future__ import annotations

import uuid

from django.core.exceptions import ValidationError
from django.db import models


class TimeStampedModel(models.Model):
    created_at = models.DateTimeField(auto_now_add=True, db_index=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        abstract = True


class UUIDModel(models.Model):
    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)

    class Meta:
        abstract = True


class ImmutableQuerySet(models.QuerySet):
    """Block bulk mutation paths that bypass ``Model.save``/``Model.delete``."""

    def update(self, **kwargs):
        raise ValidationError("Immutable records cannot be updated.")

    def delete(self):
        raise ValidationError("Immutable records cannot be deleted.")

    def bulk_create(self, objs, *args, **kwargs):
        if kwargs.get("update_conflicts"):
            raise ValidationError("Immutable records cannot be created with update_conflicts.")
        return super().bulk_create(objs, *args, **kwargs)

    def bulk_update(self, objs, fields, *args, **kwargs):
        raise ValidationError("Immutable records cannot be updated.")


class ImmutableManager(models.Manager.from_queryset(ImmutableQuerySet)):
    pass


class ImmutableModel(models.Model):
    """Append-only model.

    Financial records, audit logs and event histories must never be edited or
    hard-deleted. Application guards cover instance and queryset mutation. The
    database role/trigger controls in ``scripts/postgres_append_only.sql`` are
    required as defense in depth and must be tested on PostgreSQL before any
    production claim.
    """

    objects = ImmutableManager()

    class Meta:
        abstract = True

    def save(self, *args, **kwargs):  # noqa: D401
        if not self._state.adding and self.pk is not None:
            raise ValidationError("Immutable records cannot be modified.")
        return super().save(*args, **kwargs)

    def delete(self, *args, **kwargs):
        raise ValidationError("Immutable records cannot be deleted.")
