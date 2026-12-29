from django.urls import path

from .views import (
    AdminPaymentDetailView,
    AdminPaymentListView,
    AdminPaymentVerifyView,
    OrderPaymentInitiateView,
    PaymentDetailView,
    PaymentWebhookView,
)

urlpatterns = [
    path("orders/<uuid:pk>/payments/", OrderPaymentInitiateView.as_view(), name="order-payment-initiate"),
    path("payments/webhooks/<str:provider>/", PaymentWebhookView.as_view(), name="payment-webhook"),
    path("payments/<uuid:pk>/", PaymentDetailView.as_view(), name="payment-detail"),
    path("payments/<uuid:pk>/verify/", AdminPaymentVerifyView.as_view(), name="payment-admin-verify"),
    path("admin/payments/", AdminPaymentListView.as_view(), name="admin-payments"),
    path("admin/payments/<uuid:pk>/", AdminPaymentDetailView.as_view(), name="admin-payment-detail"),
]
