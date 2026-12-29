from django.urls import path
from rest_framework.routers import DefaultRouter

from .views import (
    AdminCancellationDecisionView,
    AdminCancellationListView,
    OrderViewSet,
)

router = DefaultRouter()
router.register("orders", OrderViewSet, basename="order")
urlpatterns = router.urls + [
    path(
        "admin/cancellation-requests/",
        AdminCancellationListView.as_view(),
        name="admin-cancellations",
    ),
    path(
        "admin/cancellation-requests/<int:pk>/decision/",
        AdminCancellationDecisionView.as_view(),
        name="admin-cancellation-decision",
    ),
]
