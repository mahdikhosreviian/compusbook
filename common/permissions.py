"""Reusable DRF permissions."""

from __future__ import annotations

from rest_framework.permissions import SAFE_METHODS, BasePermission


class IsVerifiedStudent(BasePermission):
    message = "A verified student profile is required for this operation."

    def has_permission(self, request, view) -> bool:
        user = request.user
        if not (user and user.is_authenticated and user.is_active):
            return False
        if user.is_staff:
            return True
        profile = getattr(user, "student_profile", None)
        return bool(profile and profile.verification_status == "VERIFIED")


class IsOwnerOrAdmin(BasePermission):
    """Object permission using an ``owner_field`` attribute on the view."""

    def has_object_permission(self, request, view, obj) -> bool:
        if request.user.is_staff:
            return True
        owner_field = getattr(view, "owner_field", "user")
        return getattr(obj, owner_field, None) == request.user


class IsOwnerOrReadOnly(BasePermission):
    def has_object_permission(self, request, view, obj) -> bool:
        if request.method in SAFE_METHODS:
            return True
        if request.user.is_staff:
            return True
        return getattr(obj, "seller_id", getattr(obj, "user_id", None)) == request.user.id


class IsAdminOrReadOnly(BasePermission):
    def has_permission(self, request, view) -> bool:
        if request.method in SAFE_METHODS:
            return True
        return bool(request.user and request.user.is_authenticated and request.user.is_staff)
