from django.urls import path

from .views import (
    AdminBankAccountDecisionView,
    AdminBankAccountListView,
    AdminBankAccountSuspendView,
    SellerBankAccountDefaultView,
    SellerBankAccountListCreateView,
    SellerBankAccountReplaceView,
    SellerBankAccountVerificationView,
)

urlpatterns = [
    path("seller/bank-accounts/", SellerBankAccountListCreateView.as_view(), name="seller-bank-accounts"),
    path(
        "seller/bank-accounts/<uuid:pk>/verification/",
        SellerBankAccountVerificationView.as_view(),
        name="seller-bank-account-verification",
    ),
    path(
        "seller/bank-accounts/<uuid:pk>/default/",
        SellerBankAccountDefaultView.as_view(),
        name="seller-bank-account-default",
    ),
    path(
        "seller/bank-accounts/<uuid:pk>/replace/",
        SellerBankAccountReplaceView.as_view(),
        name="seller-bank-account-replace",
    ),
    path("admin/bank-accounts/", AdminBankAccountListView.as_view(), name="admin-bank-accounts"),
    path(
        "admin/bank-accounts/<uuid:pk>/decision/",
        AdminBankAccountDecisionView.as_view(),
        name="admin-bank-account-decision",
    ),
    path(
        "admin/bank-accounts/<uuid:pk>/suspend/",
        AdminBankAccountSuspendView.as_view(),
        name="admin-bank-account-suspend",
    ),
]
