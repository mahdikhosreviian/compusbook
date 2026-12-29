from rest_framework.permissions import AllowAny
from rest_framework.response import Response
from rest_framework.views import APIView

from apps.listings.models import Listing
from common.exceptions import NotFoundError

from .serializers import ReservationStatusSerializer
from .services import reservation_status_for_listing


class ReservationStatusView(APIView):
    serializer_class = ReservationStatusSerializer
    permission_classes = [AllowAny]
    authentication_classes = []

    def get(self, request, pk: int):
        if not Listing.objects.filter(pk=pk).exists():
            raise NotFoundError("Listing not found.")
        return Response(reservation_status_for_listing(pk))
