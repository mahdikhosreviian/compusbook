"""Authentication, account and admin verification endpoints."""

from __future__ import annotations

from django.conf import settings
from django.db.models import Count
from django.http import FileResponse
from django.shortcuts import get_object_or_404
from drf_spectacular.types import OpenApiTypes
from drf_spectacular.utils import extend_schema
from rest_framework import generics, status
from rest_framework.parsers import FormParser, JSONParser, MultiPartParser
from rest_framework.permissions import AllowAny, IsAdminUser, IsAuthenticated
from rest_framework.response import Response
from rest_framework.views import APIView
from rest_framework_simplejwt.exceptions import TokenError
from rest_framework_simplejwt.tokens import RefreshToken
from rest_framework_simplejwt.views import TokenObtainPairView, TokenRefreshView

from common.exceptions import BusinessError

from .models import StudentVerificationRequest, User
from .serializers import (
    AdminUserSerializer,
    AdminUserStatusSerializer,
    AdminVerificationReviewSerializer,
    AdminVerificationSerializer,
    LogoutSerializer,
    PhoneTokenObtainPairSerializer,
    PasswordChangeSerializer,
    RegisterCompleteSerializer,
    RegisterOTPRequestSerializer,
    RegisterSerializer,
    RequestOTPSerializer,
    StudentProfileSerializer,
    StudentVerificationCreateSerializer,
    UserSelfSerializer,
    VerificationDocumentSerializer,
    VerificationRequestSerializer,
    VerificationStatusSerializer,
    VerifyOTPSerializer,
)
from .services import (
    change_password,
    register_user,
    register_user_with_otp,
    request_otp,
    request_registration_otp,
    review_student_verification,
    set_user_active,
    submit_student_verification,
    verify_otp,
)


def issue_tokens(user) -> dict:
    refresh = RefreshToken.for_user(user)
    return {"refresh": str(refresh), "access": str(refresh.access_token)}


class RegisterView(APIView):
    serializer_class = RegisterSerializer
    permission_classes = [AllowAny]
    authentication_classes = []
    throttle_scope = "auth"

    def post(self, request):
        serializer = RegisterSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        data = serializer.validated_data
        user, profile = register_user(
            phone=data["phone"],
            password=data["password"],
            full_name=data["full_name"],
            university=data.get("university"),
            student_number=data.get("student_number", ""),
        )
        return Response(
            {
                "user": UserSelfSerializer(user).data,
                "profile": StudentProfileSerializer(profile).data,
                "detail": "Account created. Verify your phone number via OTP before login.",
            },
            status=status.HTTP_201_CREATED,
        )


class RegisterOTPRequestView(APIView):
    serializer_class = RegisterOTPRequestSerializer
    permission_classes = [AllowAny]
    authentication_classes = []
    throttle_scope = "otp"

    def post(self, request):
        serializer = RegisterOTPRequestSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        result = request_registration_otp(
            phone=serializer.validated_data["phone"], request=request
        )
        payload = {
            "detail": "Verification code sent. Complete your profile after entering the code.",
            "expires_in": settings.OTP_TTL_SECONDS,
        }
        if result.debug_code:
            payload["debug_code"] = result.debug_code
            payload["warning"] = "Development/test only. Never enable OTP_DEBUG_RETURN_CODE in production."
        return Response(payload, status=status.HTTP_200_OK)


class RegisterCompleteView(APIView):
    serializer_class = RegisterCompleteSerializer
    permission_classes = [AllowAny]
    authentication_classes = []
    throttle_scope = "otp"

    def post(self, request):
        serializer = RegisterCompleteSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        data = serializer.validated_data
        user, profile = register_user_with_otp(
            phone=data["phone"],
            code=data["code"],
            password=data["password"],
            full_name=data["full_name"],
            university=data.get("university"),
            student_number=data.get("student_number", ""),
            request=request,
        )
        tokens = issue_tokens(user)
        return Response(
            {
                **tokens,
                "user": UserSelfSerializer(user).data,
                "profile": StudentProfileSerializer(profile).data,
                "detail": "Account created and phone verified.",
            },
            status=status.HTTP_201_CREATED,
        )


class RequestOTPView(APIView):
    serializer_class = RequestOTPSerializer
    permission_classes = [AllowAny]
    authentication_classes = []
    throttle_scope = "otp"

    def post(self, request):
        serializer = RequestOTPSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        result = request_otp(
            phone=serializer.validated_data["phone"],
            purpose=serializer.validated_data["purpose"],
            request=request,
        )
        payload = {
            "detail": "If the phone number is registered, an OTP was sent.",
            "expires_in": settings.OTP_TTL_SECONDS,
        }
        if result.debug_code:
            payload["debug_code"] = result.debug_code
            payload["warning"] = "Development/test only. Never enable OTP_DEBUG_RETURN_CODE in production."
        return Response(payload, status=status.HTTP_200_OK)


class VerifyOTPView(APIView):
    serializer_class = VerifyOTPSerializer
    permission_classes = [AllowAny]
    authentication_classes = []
    throttle_scope = "otp"

    def post(self, request):
        serializer = VerifyOTPSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        user = verify_otp(
            phone=serializer.validated_data["phone"],
            code=serializer.validated_data["code"],
            purpose=serializer.validated_data["purpose"],
        )
        tokens = issue_tokens(user)
        return Response(
            {
                **tokens,
                "user": UserSelfSerializer(user).data,
            },
            status=status.HTTP_200_OK,
        )


class PhoneTokenObtainPairView(TokenObtainPairView):
    serializer_class = PhoneTokenObtainPairSerializer
    permission_classes = [AllowAny]
    authentication_classes = []
    throttle_scope = "auth"


class PhoneTokenRefreshView(TokenRefreshView):
    permission_classes = [AllowAny]
    authentication_classes = []
    throttle_scope = "auth"


class LogoutView(APIView):
    serializer_class = LogoutSerializer
    permission_classes = [IsAuthenticated]

    def post(self, request):
        serializer = LogoutSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        try:
            RefreshToken(serializer.validated_data["refresh"]).blacklist()
        except TokenError as exc:
            raise BusinessError("Invalid or expired refresh token.", code="invalid_refresh_token") from exc
        return Response(status=status.HTTP_204_NO_CONTENT)


class ChangePasswordView(APIView):
    serializer_class = PasswordChangeSerializer
    permission_classes = [IsAuthenticated]
    throttle_scope = "sensitive"

    def post(self, request):
        serializer = PasswordChangeSerializer(
            data=request.data, context={"request": request}
        )
        serializer.is_valid(raise_exception=True)
        change_password(
            user=request.user,
            current_password=serializer.validated_data["current_password"],
            new_password=serializer.validated_data["new_password"],
        )
        tokens = issue_tokens(request.user)
        return Response(
            {
                **tokens,
                "detail": "Password changed. Other sessions were signed out.",
            },
            status=status.HTTP_200_OK,
        )


class MeView(generics.RetrieveUpdateAPIView):
    serializer_class = UserSelfSerializer
    permission_classes = [IsAuthenticated]
    http_method_names = ["get", "patch", "head", "options"]

    def get_object(self):
        return self.request.user


class StudentMeView(generics.RetrieveUpdateAPIView):
    serializer_class = StudentProfileSerializer
    permission_classes = [IsAuthenticated]
    http_method_names = ["get", "patch", "head", "options"]

    def get_object(self):
        profile = getattr(self.request.user, "student_profile", None)
        if profile is None:
            raise BusinessError("Student profile is not available for this account.", code="no_student_profile")
        return profile


class StudentVerificationCreateView(APIView):
    serializer_class = StudentVerificationCreateSerializer
    permission_classes = [IsAuthenticated]
    parser_classes = [MultiPartParser, FormParser, JSONParser]
    throttle_scope = "sensitive"

    def post(self, request):
        profile = getattr(request.user, "student_profile", None)
        if profile is None:
            raise BusinessError("Student profile is not available.", code="no_student_profile")
        serializer = StudentVerificationCreateSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        verification = submit_student_verification(
            profile=profile,
            document_file=serializer.validated_data["document"],
            note=serializer.validated_data.get("note", ""),
            request=request,
        )
        return Response(
            VerificationRequestSerializer(verification).data,
            status=status.HTTP_201_CREATED,
        )


class StudentVerificationStatusView(APIView):
    serializer_class = VerificationStatusSerializer
    permission_classes = [IsAuthenticated]

    def get(self, request):
        profile = getattr(request.user, "student_profile", None)
        if profile is None:
            raise BusinessError("Student profile is not available.", code="no_student_profile")
        latest = (
            StudentVerificationRequest.objects.filter(profile=profile)
            .select_related("document")
            .order_by("-submitted_at")
            .first()
        )
        return Response(
            {
                "verification_status": profile.verification_status,
                "latest_request": VerificationRequestSerializer(latest).data if latest else None,
            }
        )


class AdminVerificationListView(generics.ListAPIView):
    serializer_class = AdminVerificationSerializer
    permission_classes = [IsAdminUser]
    queryset = StudentVerificationRequest.objects.select_related(
        "profile", "profile__user", "profile__university", "document"
    ).all()
    filterset_fields = ["status"]
    search_fields = ["profile__user__phone", "profile__full_name", "profile__student_number"]
    ordering_fields = ["submitted_at", "reviewed_at"]


class AdminVerificationReviewView(APIView):
    serializer_class = AdminVerificationReviewSerializer
    permission_classes = [IsAdminUser]
    throttle_scope = "sensitive"

    def post(self, request, pk: int):
        verification = get_object_or_404(StudentVerificationRequest, pk=pk)
        serializer = AdminVerificationReviewSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        verification = review_student_verification(
            verification=verification,
            admin=request.user,
            approve=serializer.validated_data["decision"] == "APPROVE",
            note=serializer.validated_data.get("note", ""),
            request=request,
        )
        return Response(
            AdminVerificationSerializer(verification, context={"request": request}).data,
            status=status.HTTP_200_OK,
        )


class AdminVerificationDocumentView(APIView):
    """Stream a private identity document to staff for manual review."""

    serializer_class = VerificationDocumentSerializer
    permission_classes = [IsAdminUser]

    @extend_schema(responses={200: OpenApiTypes.BINARY})
    def get(self, request, pk: int):
        verification = get_object_or_404(
            StudentVerificationRequest.objects.select_related("document"), pk=pk
        )
        document = verification.document
        if document is None or not document.file:
            raise BusinessError("No document is attached to this verification.", code="document_missing")
        try:
            document.file.open("rb")
        except FileNotFoundError as exc:
            raise BusinessError("The stored document is missing.", code="document_missing") from exc
        response = FileResponse(
            document.file,
            content_type=document.content_type or "application/octet-stream",
            as_attachment=False,
            filename=document.original_name or "document",
        )
        response["Cache-Control"] = "private, no-store"
        response["X-Content-Type-Options"] = "nosniff"
        return response


class AdminUserListView(generics.ListAPIView):
    serializer_class = AdminUserSerializer
    permission_classes = [IsAdminUser]
    queryset = (
        User.objects.select_related("student_profile", "student_profile__university")
        .annotate(
            listings_count=Count("listings", distinct=True),
            orders_count=Count("purchases", distinct=True),
        )
        .all()
    )
    filterset_fields = {
        "is_active": ["exact"],
        "is_staff": ["exact"],
        "student_profile__verification_status": ["exact"],
    }
    search_fields = ["phone", "full_name", "student_profile__student_number"]
    ordering_fields = ["date_joined", "full_name", "last_login"]
    ordering = ["-date_joined"]


class AdminUserStatusView(APIView):
    serializer_class = AdminUserStatusSerializer
    permission_classes = [IsAdminUser]
    throttle_scope = "sensitive"

    def post(self, request, pk: int):
        user = get_object_or_404(User, pk=pk)
        serializer = AdminUserStatusSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        user = set_user_active(
            user=user,
            admin=request.user,
            active=serializer.validated_data["action"] == "REACTIVATE",
            reason=serializer.validated_data["reason"],
            request=request,
        )
        return Response(
            AdminUserSerializer(user, context={"request": request}).data,
            status=status.HTTP_200_OK,
        )
