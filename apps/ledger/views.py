from rest_framework import generics
from rest_framework.permissions import IsAdminUser
from rest_framework.response import Response
from rest_framework.views import APIView

from .models import JournalEntry, LedgerAccount
from .serializers import JournalEntrySerializer, LedgerAccountSerializer, TrialBalanceSerializer
from .services import trial_balance


class AdminLedgerAccountListView(generics.ListAPIView):
    serializer_class = LedgerAccountSerializer
    permission_classes = [IsAdminUser]
    queryset = LedgerAccount.objects.all()
    filterset_fields = ["type", "is_active"]
    search_fields = ["code", "name"]


class AdminTrialBalanceView(APIView):
    serializer_class = TrialBalanceSerializer
    permission_classes = [IsAdminUser]

    def get(self, request):
        rows = trial_balance()
        return Response(
            {
                "currency": "IRR",
                "total_debit_rial": sum(max(0, row["balance_rial"]) for row in rows),
                "accounts": rows,
            }
        )


class AdminJournalEntryListView(generics.ListAPIView):
    serializer_class = JournalEntrySerializer
    permission_classes = [IsAdminUser]
    queryset = JournalEntry.objects.prefetch_related("lines__account").all()
    filterset_fields = ["entry_type", "reference_type"]
    search_fields = ["reference_id", "description"]
    ordering_fields = ["created_at"]


class AdminJournalEntryDetailView(generics.RetrieveAPIView):
    serializer_class = JournalEntrySerializer
    permission_classes = [IsAdminUser]
    queryset = JournalEntry.objects.prefetch_related("lines__account").all()
