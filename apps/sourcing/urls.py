from django.urls import path
from rest_framework.routers import SimpleRouter

from .views import (
    AdminBookRequestListView,
    AdminInventoryDetailView,
    AdminInventoryListView,
    AdminInventoryStatusView,
    AdminSourcingOfferDetailView,
    AdminSourcingOfferListCreateView,
    AdminSupplierPurchaseCostView,
    AdminSupplierPurchaseCreateView,
    AdminSupplierPurchaseDetailView,
    AdminSupplierPurchaseFailView,
    AdminSupplierPurchaseListView,
    AdminSupplierPurchaseReceiveView,
    AdminSupplierViewSet,
    BookRequestCancelView,
    BookRequestDetailView,
    BookRequestListCreateView,
    SourcingOfferAcceptView,
    SourcingOfferListView,
)

router = SimpleRouter()
router.register("admin/suppliers", AdminSupplierViewSet, basename="admin-supplier")

urlpatterns = router.urls + [
    path("book-requests/", BookRequestListCreateView.as_view(), name="book-requests"),
    path("book-requests/<int:pk>/", BookRequestDetailView.as_view(), name="book-request-detail"),
    path(
        "book-requests/<int:pk>/cancel/",
        BookRequestCancelView.as_view(),
        name="book-request-cancel",
    ),
    path("sourcing-offers/", SourcingOfferListView.as_view(), name="sourcing-offers"),
    path(
        "sourcing-offers/<int:pk>/accept/",
        SourcingOfferAcceptView.as_view(),
        name="sourcing-offer-accept",
    ),
    path("admin/book-requests/", AdminBookRequestListView.as_view(), name="admin-book-requests"),
    path(
        "admin/sourcing-offers/",
        AdminSourcingOfferListCreateView.as_view(),
        name="admin-sourcing-offers",
    ),
    path(
        "admin/sourcing-offers/<int:pk>/",
        AdminSourcingOfferDetailView.as_view(),
        name="admin-sourcing-offer-detail",
    ),
    path(
        "admin/supplier-purchases/",
        AdminSupplierPurchaseListView.as_view(),
        name="admin-supplier-purchases",
    ),
    path(
        "admin/supplier-purchases/create/",
        AdminSupplierPurchaseCreateView.as_view(),
        name="admin-supplier-purchase-create",
    ),
    path(
        "admin/supplier-purchases/<int:pk>/",
        AdminSupplierPurchaseDetailView.as_view(),
        name="admin-supplier-purchase-detail",
    ),
    path(
        "admin/supplier-purchases/<int:pk>/receive/",
        AdminSupplierPurchaseReceiveView.as_view(),
        name="admin-supplier-purchase-receive",
    ),
    path(
        "admin/supplier-purchases/<int:pk>/costs/",
        AdminSupplierPurchaseCostView.as_view(),
        name="admin-supplier-purchase-costs",
    ),
    path(
        "admin/supplier-purchases/<int:pk>/fail/",
        AdminSupplierPurchaseFailView.as_view(),
        name="admin-supplier-purchase-fail",
    ),
    path("admin/inventory/", AdminInventoryListView.as_view(), name="admin-inventory"),
    path("admin/inventory/<int:pk>/", AdminInventoryDetailView.as_view(), name="admin-inventory-detail"),
    path(
        "admin/inventory/<int:pk>/status/",
        AdminInventoryStatusView.as_view(),
        name="admin-inventory-status",
    ),
]
