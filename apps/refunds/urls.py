from django.urls import path

from .views import (
    AdminOrderFullRefundView,
    AdminRefundDecisionView,
    AdminRefundListView,
    AdminRefundProcessView,
    OrderRefundRequestView,
    RefundDetailView,
    RefundListView,
)

urlpatterns = [
    path("orders/<uuid:pk>/refund-requests/", OrderRefundRequestView.as_view(), name="order-refund-request"),
    path("refunds/", RefundListView.as_view(), name="refund-list"),
    path("refunds/<uuid:pk>/", RefundDetailView.as_view(), name="refund-detail"),
    path("admin/refunds/", AdminRefundListView.as_view(), name="admin-refunds"),
    path(
        "admin/refunds/<uuid:pk>/decision/",
        AdminRefundDecisionView.as_view(),
        name="admin-refund-decision",
    ),
    path(
        "admin/refunds/<uuid:pk>/process/",
        AdminRefundProcessView.as_view(),
        name="admin-refund-process",
    ),
    path(
        "admin/orders/<uuid:pk>/full-refund/",
        AdminOrderFullRefundView.as_view(),
        name="admin-order-full-refund",
    ),
]
