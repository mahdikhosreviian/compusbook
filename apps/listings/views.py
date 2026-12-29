from __future__ import annotations

from django.db.models import Count, Q
from django.shortcuts import get_object_or_404
from rest_framework import generics, status, viewsets
from rest_framework.decorators import action
from rest_framework.permissions import (
    AllowAny,
    IsAdminUser,
    IsAuthenticated,
    IsAuthenticatedOrReadOnly,
)
from rest_framework.response import Response
from rest_framework.views import APIView

from common.permissions import IsVerifiedStudent

from .models import Listing, ListingReport
from .serializers import (
    AdminListingModerationSerializer,
    AdminListingReportReviewSerializer,
    AdminListingReportSerializer,
    AdminListingSerializer,
    ListingDetailSerializer,
    ListingImageUploadSerializer,
    ListingReportCreateSerializer,
    ListingReportSerializer,
    ListingWriteSerializer,
)
from .services import (
    add_image,
    admin_moderate_listing,
    admin_review_listing_report,
    create_listing,
    deactivate_image,
    mark_unavailable,
    publish_listing,
    report_listing,
    update_listing,
)


class ListingViewSet(viewsets.GenericViewSet):
    serializer_class = ListingDetailSerializer
    permission_classes = [IsAuthenticatedOrReadOnly]
    filterset_fields = {
        "condition": ["exact"],
        "price_rial": ["gte", "lte"],
        "book_edition": ["exact"],
        "book_edition__book": ["exact"],
        "status": ["exact"],
    }
    search_fields = [
        "book_edition__book__title",
        "book_edition__book__author",
        "description",
    ]
    ordering_fields = ["created_at", "price_rial", "published_at"]

    def get_permissions(self):
        if self.action in {
            "create",
            "partial_update",
            "publish",
            "mark_unavailable",
            "images",
            "delete_image",
            "update",
        }:
            return [IsAuthenticated(), IsVerifiedStudent()]
        if self.action == "report":
            return [IsAuthenticated()]
        return [AllowAny()]

    def get_queryset(self):
        user = self.request.user
        qs = (
            Listing.objects.select_related(
                "seller__student_profile", "book_edition__book", "book_edition__book__category"
            )
            .prefetch_related("images")
            .all()
        )
        if user.is_authenticated and user.is_staff:
            return qs
        public = qs.filter(
            status__in=[Listing.Status.ACTIVE, Listing.Status.RESERVED],
            seller__is_active=True,
            book_edition__is_active=True,
            book_edition__book__is_active=True,
        )
        if user.is_authenticated:
            return (public | qs.filter(seller=user)).distinct()
        return public

    def _detail(self, listing, request):
        listing = self.get_queryset().get(pk=listing.pk)
        return ListingDetailSerializer(listing, context={"request": request}).data

    def list(self, request):
        queryset = self.filter_queryset(self.get_queryset())
        page = self.paginate_queryset(queryset)
        serializer = ListingDetailSerializer(page, many=True, context={"request": request})
        return self.get_paginated_response(serializer.data)

    def retrieve(self, request, pk=None):
        listing = self.get_object()
        return Response(
            ListingDetailSerializer(listing, context={"request": request}).data
        )

    def create(self, request):
        serializer = ListingWriteSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        data = serializer.validated_data
        listing = create_listing(
            seller=request.user,
            book_edition=data["book_edition"],
            condition=data["condition"],
            price_rial=data["price_rial"],
            description=data.get("description", ""),
            defects_description=data.get("defects_description", ""),
        )
        return Response(self._detail(listing, request), status=status.HTTP_201_CREATED)

    def partial_update(self, request, pk=None):
        listing = self.get_object()
        serializer = ListingWriteSerializer(listing, data=request.data, partial=True)
        serializer.is_valid(raise_exception=True)
        listing = update_listing(
            listing=listing, actor=request.user, **serializer.validated_data
        )
        return Response(self._detail(listing, request))

    @action(detail=True, methods=["post"])
    def publish(self, request, pk=None):
        listing = self.get_object()
        listing = publish_listing(listing=listing, actor=request.user)
        return Response(self._detail(listing, request))

    @action(detail=True, methods=["post"], url_path="mark-unavailable")
    def mark_unavailable(self, request, pk=None):
        listing = self.get_object()
        listing = mark_unavailable(listing=listing, actor=request.user)
        return Response(self._detail(listing, request))

    @action(detail=True, methods=["post"])
    def images(self, request, pk=None):
        listing = self.get_object()
        serializer = ListingImageUploadSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        image = add_image(
            listing=listing,
            actor=request.user,
            image=serializer.validated_data["image"],
            is_primary=serializer.validated_data["is_primary"],
            sort_order=serializer.validated_data["sort_order"],
        )
        return Response(
            {
                "id": image.pk,
                "is_primary": image.is_primary,
                "image": request.build_absolute_uri(image.image.url) if image.image else None,
            },
            status=status.HTTP_201_CREATED,
        )

    @action(
        detail=True,
        methods=["delete"],
        url_path=r"images/(?P<image_id>\d+)",
    )
    def delete_image(self, request, pk=None, image_id=None):
        listing = self.get_object()
        deactivate_image(listing=listing, actor=request.user, image_id=int(image_id))
        return Response(status=status.HTTP_204_NO_CONTENT)

    @action(detail=True, methods=["post"])
    def report(self, request, pk=None):
        listing = self.get_object()
        serializer = ListingReportCreateSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        report = report_listing(
            listing=listing,
            reporter=request.user,
            reason=serializer.validated_data["reason"],
            description=serializer.validated_data.get("description", ""),
        )
        return Response(
            ListingReportSerializer(report, context={"request": request}).data,
            status=status.HTTP_201_CREATED,
        )


class AdminListingListView(generics.ListAPIView):
    serializer_class = AdminListingSerializer
    permission_classes = [IsAdminUser]
    queryset = (
        Listing.objects.select_related("seller", "book_edition__book")
        .annotate(
            open_reports_count=Count(
                "reports",
                filter=Q(reports__status=ListingReport.Status.OPEN),
                distinct=True,
            )
        )
        .all()
    )
    filterset_fields = {
        "status": ["exact"],
        "condition": ["exact"],
        "seller": ["exact"],
    }
    search_fields = [
        "book_edition__book__title",
        "book_edition__book__author",
        "seller__full_name",
        "seller__phone",
    ]
    ordering_fields = ["created_at", "price_rial", "removed_at"]
    ordering = ["-created_at"]


class AdminListingModerationView(APIView):
    serializer_class = AdminListingModerationSerializer
    permission_classes = [IsAdminUser]
    throttle_scope = "sensitive"

    def post(self, request, pk: int):
        listing = get_object_or_404(Listing, pk=pk)
        serializer = AdminListingModerationSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        listing = admin_moderate_listing(
            listing=listing,
            admin=request.user,
            action=serializer.validated_data["action"],
            note=serializer.validated_data.get("note", ""),
            request=request,
        )
        return Response(
            AdminListingSerializer(
                Listing.objects.select_related("seller", "book_edition__book")
                .annotate(
                    open_reports_count=Count(
                        "reports",
                        filter=Q(reports__status=ListingReport.Status.OPEN),
                        distinct=True,
                    )
                )
                .get(pk=listing.pk),
                context={"request": request},
            ).data
        )


class AdminListingReportListView(generics.ListAPIView):
    serializer_class = AdminListingReportSerializer
    permission_classes = [IsAdminUser]
    queryset = ListingReport.objects.select_related(
        "listing__seller", "listing__book_edition__book", "reporter"
    ).all()
    filterset_fields = ["status", "reason"]
    search_fields = [
        "listing__book_edition__book__title",
        "listing__seller__full_name",
        "reporter__full_name",
        "reporter__phone",
    ]
    ordering_fields = ["created_at", "reviewed_at"]
    ordering = ["-created_at"]


class AdminListingReportReviewView(APIView):
    serializer_class = AdminListingReportReviewSerializer
    permission_classes = [IsAdminUser]
    throttle_scope = "sensitive"

    def post(self, request, pk: int):
        report = get_object_or_404(ListingReport, pk=pk)
        serializer = AdminListingReportReviewSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        report = admin_review_listing_report(
            report=report,
            admin=request.user,
            action=serializer.validated_data["action"],
            note=serializer.validated_data.get("note", ""),
            request=request,
        )
        refreshed = ListingReport.objects.select_related(
            "listing__seller", "listing__book_edition__book", "reporter"
        ).get(pk=report.pk)
        return Response(
            AdminListingReportSerializer(
                refreshed, context={"request": request}
            ).data
        )
