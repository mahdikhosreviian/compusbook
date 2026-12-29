"""Small public views: health check and JSON error handlers."""

from __future__ import annotations

from django.db import connection
from django.http import JsonResponse
from rest_framework import serializers, status
from rest_framework.permissions import AllowAny
from rest_framework.response import Response
from rest_framework.views import APIView


class HealthSerializer(serializers.Serializer):
    status = serializers.CharField()
    database = serializers.CharField()


class HealthView(APIView):
    serializer_class = HealthSerializer
    permission_classes = [AllowAny]
    authentication_classes = []

    def get(self, request):
        database_ok = True
        try:
            with connection.cursor() as cursor:
                cursor.execute("SELECT 1")
                cursor.fetchone()
        except Exception:
            database_ok = False
        payload = {
            "status": "ok" if database_ok else "degraded",
            "database": "ok" if database_ok else "unavailable",
        }
        return Response(payload, status=status.HTTP_200_OK if database_ok else 503)


def _error(code: str, message: str, status_code: int) -> JsonResponse:
    return JsonResponse(
        {"error": {"code": code, "message": message, "details": None}},
        status=status_code,
    )


def permission_denied(request, exception=None):
    return _error("permission_denied", "Permission denied.", 403)


def page_not_found(request, exception=None):
    return _error("not_found", "The requested resource was not found.", 404)


def server_error(request):
    return _error("server_error", "An unexpected error occurred.", 500)
