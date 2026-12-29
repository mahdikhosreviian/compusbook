from drf_spectacular.utils import extend_schema
from rest_framework import status
from rest_framework.permissions import IsAdminUser
from rest_framework.response import Response
from rest_framework.views import APIView

from .serializers import (
    AdminAnalyticsSerializer,
    SystemSettingSerializer,
    SystemSettingUpdateSerializer,
)
from .services import all_settings, dashboard_metrics, set_setting


class AdminAnalyticsView(APIView):
    serializer_class = AdminAnalyticsSerializer
    permission_classes = [IsAdminUser]

    @extend_schema(operation_id="v1_admin_analytics")
    def get(self, request):
        return Response(AdminAnalyticsSerializer(dashboard_metrics()).data)


class AdminSettingsView(APIView):
    serializer_class = SystemSettingSerializer
    permission_classes = [IsAdminUser]

    @extend_schema(operation_id="v1_admin_settings_list")
    def get(self, request):
        return Response({"settings": all_settings()})


class AdminSettingDetailView(APIView):
    serializer_class = SystemSettingUpdateSerializer
    permission_classes = [IsAdminUser]

    @extend_schema(operation_id="v1_admin_settings_retrieve")
    def get(self, request, key: str):
        for setting in all_settings():
            if setting["key"] == key:
                return Response(setting)
        return Response({"error": {"code": "not_found", "message": "Setting not found."}}, status=404)

    def patch(self, request, key: str):
        serializer = SystemSettingUpdateSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        setting = set_setting(
            key=key,
            value=serializer.validated_data["value"],
            actor=request.user,
            reason=serializer.validated_data.get("reason", ""),
            request=request,
        )
        return Response(
            {
                "key": setting.key,
                "value": setting.value,
                "description": setting.description,
                "is_sensitive": setting.is_sensitive,
                "updated_at": setting.updated_at,
            },
            status=status.HTTP_200_OK,
        )
