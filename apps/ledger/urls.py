from django.urls import path

from .views import (
    AdminJournalEntryDetailView,
    AdminJournalEntryListView,
    AdminLedgerAccountListView,
    AdminTrialBalanceView,
)

urlpatterns = [
    path("admin/ledger/accounts/", AdminLedgerAccountListView.as_view(), name="admin-ledger-accounts"),
    path(
        "admin/ledger/trial-balance/",
        AdminTrialBalanceView.as_view(),
        name="admin-ledger-trial-balance",
    ),
    path(
        "admin/ledger/journal-entries/",
        AdminJournalEntryListView.as_view(),
        name="admin-journal-entries",
    ),
    path(
        "admin/ledger/journal-entries/<uuid:pk>/",
        AdminJournalEntryDetailView.as_view(),
        name="admin-journal-entry-detail",
    ),
]
