from django.urls import path

from .views import (
    AdminDisputeListView,
    AdminDisputeResolveView,
    DisputeActionCreateView,
    DisputeDetailView,
    DisputeListView,
    OrderDisputeCreateView,
)

urlpatterns = [
    path("orders/<uuid:pk>/disputes/", OrderDisputeCreateView.as_view(), name="order-dispute-create"),
    path("disputes/", DisputeListView.as_view(), name="dispute-list"),
    path("disputes/<uuid:pk>/", DisputeDetailView.as_view(), name="dispute-detail"),
    path("disputes/<uuid:pk>/actions/", DisputeActionCreateView.as_view(), name="dispute-action-create"),
    path("admin/disputes/", AdminDisputeListView.as_view(), name="admin-disputes"),
    path(
        "admin/disputes/<uuid:pk>/resolve/",
        AdminDisputeResolveView.as_view(),
        name="admin-dispute-resolve",
    ),
]
