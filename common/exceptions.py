"""Business exceptions and a consistent API error envelope."""

from __future__ import annotations

from typing import Any

from rest_framework import status
from rest_framework.exceptions import APIException
from rest_framework.views import exception_handler


class BusinessError(APIException):
    status_code = status.HTTP_400_BAD_REQUEST
    default_code = "business_rule_violation"
    default_detail = "The requested operation violates a business rule."

    def __init__(self, detail: str | None = None, *, code: str | None = None) -> None:
        if code:
            self.default_code = code
        super().__init__(detail or self.default_detail)


class InvalidStateTransition(BusinessError):
    status_code = status.HTTP_409_CONFLICT
    default_code = "invalid_state_transition"
    default_detail = "The requested state transition is not allowed."


class ConflictError(BusinessError):
    status_code = status.HTTP_409_CONFLICT
    default_code = "conflict"


class ProviderDisabled(BusinessError):
    status_code = status.HTTP_503_SERVICE_UNAVAILABLE
    default_code = "provider_disabled"
    default_detail = "This external provider is disabled until a contractual provider is approved."


class ProviderError(BusinessError):
    status_code = status.HTTP_502_BAD_GATEWAY
    default_code = "provider_error"
    default_detail = "The external provider failed to process the request."


class NotFoundError(BusinessError):
    status_code = status.HTTP_404_NOT_FOUND
    default_code = "not_found"
    default_detail = "The requested resource was not found."


class RateLimited(BusinessError):
    status_code = status.HTTP_429_TOO_MANY_REQUESTS
    default_code = "rate_limited"
    default_detail = "Too many requests. Try again later."


def api_exception_handler(exc, context) -> Any:
    """Wrap DRF errors in a stable envelope.

    Shape:
        {"error": {"code": "...", "message": "...", "details": {...}|null}}
    """
    response = exception_handler(exc, context)
    if response is None:
        return None

    data = response.data
    code = getattr(exc, "default_code", "error")
    if isinstance(data, dict) and "detail" in data and len(data) == 1:
        message = str(data["detail"])
        details = None
    elif isinstance(data, dict):
        message = "Validation failed." if response.status_code == 400 else str(code)
        details = data
    elif isinstance(data, list):
        message = "Validation failed." if response.status_code == 400 else str(code)
        details = data
    else:
        message = str(data)
        details = None

    response.data = {"error": {"code": code, "message": message, "details": details}}
    return response
