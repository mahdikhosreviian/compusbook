from django.urls import path

from .views import DeliveryDetailView

urlpatterns = [
    path("deliveries/<int:pk>/", DeliveryDetailView.as_view(), name="delivery-detail"),
]
