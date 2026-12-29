from django.urls import path

from .views import (
    ChangePasswordView,
    LogoutView,
    PhoneTokenObtainPairView,
    PhoneTokenRefreshView,
    RegisterCompleteView,
    RegisterOTPRequestView,
    RegisterView,
    RequestOTPView,
    VerifyOTPView,
)

urlpatterns = [
    path("register/", RegisterView.as_view(), name="auth-register"),
    path(
        "register/request-otp/",
        RegisterOTPRequestView.as_view(),
        name="auth-register-request-otp",
    ),
    path(
        "register/complete/",
        RegisterCompleteView.as_view(),
        name="auth-register-complete",
    ),
    path("request-otp/", RequestOTPView.as_view(), name="auth-request-otp"),
    path("verify-otp/", VerifyOTPView.as_view(), name="auth-verify-otp"),
    path("token/", PhoneTokenObtainPairView.as_view(), name="token-obtain"),
    path("token/refresh/", PhoneTokenRefreshView.as_view(), name="token-refresh"),
    path("logout/", LogoutView.as_view(), name="auth-logout"),
    path("password/change/", ChangePasswordView.as_view(), name="auth-password-change"),
]
