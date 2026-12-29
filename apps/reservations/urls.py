from django.urls import path

from .views import ReservationStatusView

urlpatterns = [
    path(
        "listings/<int:pk>/reservation-status/",
        ReservationStatusView.as_view(),
        name="listing-reservation-status",
    )
]
