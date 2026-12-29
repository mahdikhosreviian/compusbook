from django.urls import path

from .views import AdminAuditLogDetailView, AdminAuditLogListView

urlpatterns = [
    path("admin/audit-logs/", AdminAuditLogListView.as_view(), name="admin-audit-logs"),
    path("admin/audit-logs/<int:pk>/", AdminAuditLogDetailView.as_view(), name="admin-audit-log-detail"),
]
