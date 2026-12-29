"""Aggregated versioned API routes."""

from django.urls import include, path

urlpatterns = [
    path("auth/", include("apps.accounts.urls_auth")),
    path("", include("apps.accounts.urls")),
    path("", include("apps.universities.urls")),
    path("", include("apps.catalog.urls")),
    path("", include("apps.listings.urls")),
    path("", include("apps.orders.urls")),
    path("", include("apps.reservations.urls")),
    path("", include("apps.sourcing.urls")),
    path("", include("apps.payments.urls")),
    path("", include("apps.refunds.urls")),
    path("", include("apps.disputes.urls")),
    path("", include("apps.deliveries.urls")),
    path("", include("apps.bank_accounts.urls")),
    path("", include("apps.settlements.urls")),
    path("", include("apps.ledger.urls")),
    path("", include("apps.reconciliation.urls")),
    path("", include("apps.administration.urls")),
    path("", include("apps.notifications.urls")),
    path("", include("apps.audit.urls")),
]
