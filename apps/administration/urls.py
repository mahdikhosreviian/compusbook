from django.urls import path

from .views import AdminAnalyticsView, AdminSettingDetailView, AdminSettingsView

urlpatterns = [
    path("admin/analytics/", AdminAnalyticsView.as_view(), name="admin-analytics"),
    path("admin/settings/", AdminSettingsView.as_view(), name="admin-settings"),
    path("admin/settings/<str:key>/", AdminSettingDetailView.as_view(), name="admin-setting-detail"),
]
