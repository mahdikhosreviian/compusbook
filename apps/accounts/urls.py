from django.urls import path

from .views import (
    AdminUserListView,
    AdminUserStatusView,
    AdminVerificationDocumentView,
    AdminVerificationListView,
    AdminVerificationReviewView,
    MeView,
    StudentMeView,
    StudentVerificationCreateView,
    StudentVerificationStatusView,
)

urlpatterns = [
    path("users/me/", MeView.as_view(), name="users-me"),
    path("students/me/", StudentMeView.as_view(), name="students-me"),
    path(
        "students/verification-requests/",
        StudentVerificationCreateView.as_view(),
        name="student-verification-create",
    ),
    path(
        "students/verification-status/",
        StudentVerificationStatusView.as_view(),
        name="student-verification-status",
    ),
    path(
        "admin/student-verifications/",
        AdminVerificationListView.as_view(),
        name="admin-verifications",
    ),
    path(
        "admin/student-verifications/<int:pk>/review/",
        AdminVerificationReviewView.as_view(),
        name="admin-verification-review",
    ),
    path(
        "admin/student-verifications/<int:pk>/document/",
        AdminVerificationDocumentView.as_view(),
        name="admin-verification-document",
    ),
    path("admin/users/", AdminUserListView.as_view(), name="admin-users"),
    path(
        "admin/users/<int:pk>/status/",
        AdminUserStatusView.as_view(),
        name="admin-user-status",
    ),
]
