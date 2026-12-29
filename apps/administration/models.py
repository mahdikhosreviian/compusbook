from __future__ import annotations

from django.conf import settings
from django.db import models

from common.models import ImmutableModel, TimeStampedModel


class SystemSetting(TimeStampedModel):
    """Versioned operational setting.

    Financial values are snapshotted into orders at creation time, so changing a
    setting never mutates historical orders.
    """

    key = models.CharField(max_length=100, unique=True)
    value = models.JSONField(null=True)
    description = models.CharField(max_length=300, blank=True)
    is_sensitive = models.BooleanField(default=False)
    updated_by = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name="updated_system_settings",
    )

    class Meta:
        ordering = ["key"]

    def __str__(self) -> str:
        return self.key


class SettingChangeLog(ImmutableModel):
    setting_key = models.CharField(max_length=100, db_index=True)
    old_value = models.JSONField(null=True)
    new_value = models.JSONField(null=True)
    reason = models.CharField(max_length=500, blank=True)
    changed_by = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name="setting_changes",
    )
    changed_at = models.DateTimeField(auto_now_add=True, db_index=True)

    class Meta:
        ordering = ["-changed_at"]

    def __str__(self) -> str:
        return f"{self.setting_key}: {self.old_value} -> {self.new_value}"
