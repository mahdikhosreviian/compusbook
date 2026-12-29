from __future__ import annotations

from django.shortcuts import get_object_or_404
from rest_framework import generics, status
from rest_framework.permissions import IsAdminUser, IsAuthenticated
from rest_framework.response import Response
from rest_framework.views import APIView

from .models import SellerPayoutAccount
from .serializers import (
    AdminBankAccountSerializer,
    BankAccountDecisionSerializer,
    BankAccountSuspendSerializer,
    SellerPayoutAccountCreateSerializer,
    SellerPayoutAccountSerializer,
)
from .services import (
    admin_decide_bank_account,
    create_payout_account,
    replace_payout_account,
    request_bank_verification,
    set_default_bank_account,
    suspend_bank_account,
)


class SellerBankAccountListCreateView(APIView):
    serializer_class = SellerPayoutAccountCreateSerializer
    permission_classes = [IsAuthenticated]

    def get(self, request):
        accounts = SellerPayoutAccount.objects.filter(user=request.user)
        return Response({"results": SellerPayoutAccountSerializer(accounts, many=True).data})

    def post(self, request):
        serializer = SellerPayoutAccountCreateSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        account = create_payout_account(
            user=request.user,
            iban=serializer.validated_data["iban"],
            account_holder_name=serializer.validated_data["account_holder_name"],
            bank_name=serializer.validated_data.get("bank_name", ""),
            request=request,
        )
        return Response(
            SellerPayoutAccountSerializer(account).data, status=status.HTTP_201_CREATED
        )


class SellerBankAccountVerificationView(APIView):
    serializer_class = SellerPayoutAccountSerializer
    permission_classes = [IsAuthenticated]
    throttle_scope = "sensitive"

    def post(self, request, pk):
        account = get_object_or_404(SellerPayoutAccount, pk=pk, user=request.user)
        account = request_bank_verification(account=account, actor=request.user, request=request)
        return Response(SellerPayoutAccountSerializer(account).data)


class SellerBankAccountDefaultView(APIView):
    serializer_class = SellerPayoutAccountSerializer
    permission_classes = [IsAuthenticated]

    def post(self, request, pk):
        account = get_object_or_404(SellerPayoutAccount, pk=pk, user=request.user)
        account = set_default_bank_account(account=account, actor=request.user, request=request)
        return Response(SellerPayoutAccountSerializer(account).data)


class SellerBankAccountReplaceView(APIView):
    serializer_class = SellerPayoutAccountCreateSerializer
    permission_classes = [IsAuthenticated]
    throttle_scope = "sensitive"

    def post(self, request, pk):
        account = get_object_or_404(SellerPayoutAccount, pk=pk, user=request.user)
        serializer = SellerPayoutAccountCreateSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        new_account = replace_payout_account(
            account=account,
            actor=request.user,
            iban=serializer.validated_data["iban"],
            account_holder_name=serializer.validated_data["account_holder_name"],
            bank_name=serializer.validated_data.get("bank_name", ""),
            request=request,
        )
        return Response(
            SellerPayoutAccountSerializer(new_account).data, status=status.HTTP_201_CREATED
        )


class AdminBankAccountListView(generics.ListAPIView):
    serializer_class = AdminBankAccountSerializer
    permission_classes = [IsAdminUser]
    queryset = SellerPayoutAccount.objects.select_related("user").prefetch_related(
        "verification_attempts", "verification_events"
    )
    filterset_fields = ["status", "is_default", "user"]
    search_fields = ["user__phone", "account_holder_name", "iban_masked_snapshot"]
    ordering_fields = ["created_at", "status"]


class AdminBankAccountDecisionView(APIView):
    serializer_class = BankAccountDecisionSerializer
    permission_classes = [IsAdminUser]
    throttle_scope = "sensitive"

    def post(self, request, pk):
        account = get_object_or_404(SellerPayoutAccount, pk=pk)
        serializer = BankAccountDecisionSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        account = admin_decide_bank_account(
            account=account,
            admin=request.user,
            approve=serializer.validated_data["decision"] == "APPROVE",
            note=serializer.validated_data["note"],
            request=request,
        )
        return Response(AdminBankAccountSerializer(account).data)


class AdminBankAccountSuspendView(APIView):
    serializer_class = BankAccountSuspendSerializer
    permission_classes = [IsAdminUser]

    def post(self, request, pk):
        account = get_object_or_404(SellerPayoutAccount, pk=pk)
        serializer = BankAccountSuspendSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        account = suspend_bank_account(
            account=account,
            admin=request.user,
            note=serializer.validated_data["note"],
            request=request,
        )
        return Response(AdminBankAccountSerializer(account).data)
