from django.urls import path

from .views import (
    AdminPayoutListView,
    AdminPayoutProcessView,
    AdminSettlementBatchDetailView,
    AdminSettlementBatchFinalizeView,
    AdminSettlementBatchListCreateView,
    AdminSettlementHoldListView,
    AdminSettlementHoldReleaseView,
    SellerPayoutDetailView,
    SellerPayoutListView,
)

urlpatterns = [
    path("seller/payouts/", SellerPayoutListView.as_view(), name="seller-payouts"),
    path("seller/payouts/<uuid:pk>/", SellerPayoutDetailView.as_view(), name="seller-payout-detail"),
    path(
        "admin/settlement-batches/",
        AdminSettlementBatchListCreateView.as_view(),
        name="admin-settlement-batches",
    ),
    path(
        "admin/settlement-batches/<uuid:pk>/",
        AdminSettlementBatchDetailView.as_view(),
        name="admin-settlement-batch-detail",
    ),
    path(
        "admin/settlement-batches/<uuid:pk>/finalize/",
        AdminSettlementBatchFinalizeView.as_view(),
        name="admin-settlement-batch-finalize",
    ),
    path("admin/payouts/", AdminPayoutListView.as_view(), name="admin-payouts"),
    path(
        "admin/payouts/<uuid:pk>/process/",
        AdminPayoutProcessView.as_view(),
        name="admin-payout-process",
    ),
    path(
        "admin/settlement-holds/",
        AdminSettlementHoldListView.as_view(),
        name="admin-settlement-holds",
    ),
    path(
        "admin/settlement-holds/<uuid:pk>/release/",
        AdminSettlementHoldReleaseView.as_view(),
        name="admin-settlement-hold-release",
    ),
]
