from django.urls import path
from rest_framework.routers import DefaultRouter

from .views import (
    AdminListingListView,
    AdminListingModerationView,
    AdminListingReportListView,
    AdminListingReportReviewView,
    ListingViewSet,
)

router = DefaultRouter()
router.register("listings", ListingViewSet, basename="listing")

urlpatterns = [
    path("admin/listings/", AdminListingListView.as_view(), name="admin-listings"),
    path(
        "admin/listings/<int:pk>/moderate/",
        AdminListingModerationView.as_view(),
        name="admin-listing-moderate",
    ),
    path(
        "admin/listing-reports/",
        AdminListingReportListView.as_view(),
        name="admin-listing-reports",
    ),
    path(
        "admin/listing-reports/<int:pk>/review/",
        AdminListingReportReviewView.as_view(),
        name="admin-listing-report-review",
    ),
    *router.urls,
]
