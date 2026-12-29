from __future__ import annotations

from uuid import uuid4

from django.conf import settings
from PIL import Image, UnidentifiedImageError
from rest_framework import serializers

from apps.accounts.serializers import PublicUserSerializer
from apps.catalog.serializers import BookEditionSerializer

from .models import Listing, ListingImage, ListingReport

IMAGE_FORMATS = {
    "JPEG": ".jpg",
    "PNG": ".png",
    "WEBP": ".webp",
}


class ListingImageSerializer(serializers.ModelSerializer):
    class Meta:
        model = ListingImage
        fields = ["id", "image", "is_primary", "sort_order", "created_at"]
        read_only_fields = ["id", "created_at"]


class ListingDetailSerializer(serializers.ModelSerializer):
    seller = PublicUserSerializer(read_only=True)
    book_edition = BookEditionSerializer(read_only=True)
    images = serializers.SerializerMethodField()
    book_title = serializers.CharField(source="book_edition.book.title", read_only=True)
    author = serializers.CharField(source="book_edition.book.author", read_only=True)

    class Meta:
        model = Listing
        fields = [
            "id",
            "seller",
            "book_edition",
            "book_title",
            "author",
            "condition",
            "description",
            "defects_description",
            "price_rial",
            "status",
            "images",
            "published_at",
            "sold_at",
            "created_at",
            "updated_at",
        ]
        read_only_fields = fields

    def get_images(self, obj) -> list[dict]:
        images = [image for image in obj.images.all() if image.is_active]
        return ListingImageSerializer(images, many=True, context=self.context).data


class ListingWriteSerializer(serializers.ModelSerializer):
    description = serializers.CharField(required=False, allow_blank=True, max_length=5000)
    defects_description = serializers.CharField(
        required=False, allow_blank=True, max_length=2000
    )

    class Meta:
        model = Listing
        fields = ["book_edition", "condition", "description", "defects_description", "price_rial"]

    def validate_price_rial(self, value):
        if value < 1:
            raise serializers.ValidationError("Price must be at least 1 rial.")
        if value > 10**13:
            raise serializers.ValidationError("Price is unreasonably large.")
        return value

    def validate_book_edition(self, value):
        if not value.is_active:
            raise serializers.ValidationError("This book edition is inactive.")
        return value


class ListingImageUploadSerializer(serializers.Serializer):
    image = serializers.ImageField()
    is_primary = serializers.BooleanField(default=False)
    sort_order = serializers.IntegerField(min_value=0, max_value=100, default=0)

    def validate_image(self, value):
        if value.size > settings.MAX_LISTING_IMAGE_BYTES:
            raise serializers.ValidationError("Image is too large.")
        allowed = {"image/jpeg", "image/png", "image/webp"}
        if getattr(value, "content_type", "") not in allowed:
            raise serializers.ValidationError("Only JPEG, PNG and WebP images are accepted.")

        # Verify the binary payload, enforce sane dimensions and derive the
        # stored extension from the detected format rather than the client's
        # filename. This blocks polyglot uploads and misleading extensions.
        try:
            with Image.open(value) as probe:
                probe.verify()
            value.seek(0)
            with Image.open(value) as probe:
                image_format = (probe.format or "").upper()
                width, height = probe.size
        except (
            UnidentifiedImageError,
            Image.DecompressionBombError,
            OSError,
            ValueError,
        ):
            raise serializers.ValidationError("The uploaded file is not a valid image.")
        finally:
            value.seek(0)

        extension = IMAGE_FORMATS.get(image_format)
        if extension is None:
            raise serializers.ValidationError("Only JPEG, PNG and WebP images are accepted.")
        if (
            width < 50
            or height < 50
            or width > settings.MAX_LISTING_IMAGE_SIDE
            or height > settings.MAX_LISTING_IMAGE_SIDE
            or width * height > settings.MAX_LISTING_IMAGE_PIXELS
        ):
            raise serializers.ValidationError(
                "Image dimensions are outside the allowed range."
            )
        value.name = f"{uuid4().hex}{extension}"
        return value


class ListingReportCreateSerializer(serializers.Serializer):
    reason = serializers.ChoiceField(choices=ListingReport.Reason.choices)
    description = serializers.CharField(required=False, allow_blank=True, max_length=2000)


class ListingReportSerializer(serializers.ModelSerializer):
    reporter = PublicUserSerializer(read_only=True)

    class Meta:
        model = ListingReport
        fields = ["id", "listing", "reporter", "reason", "description", "status", "created_at"]
        read_only_fields = fields


class AdminListingSerializer(serializers.ModelSerializer):
    seller = PublicUserSerializer(read_only=True)
    seller_phone = serializers.CharField(source="seller.phone", read_only=True)
    book_title = serializers.CharField(source="book_edition.book.title", read_only=True)
    author = serializers.CharField(source="book_edition.book.author", read_only=True)
    open_reports_count = serializers.SerializerMethodField()

    class Meta:
        model = Listing
        fields = [
            "id",
            "seller",
            "seller_phone",
            "book_title",
            "author",
            "price_rial",
            "condition",
            "status",
            "open_reports_count",
            "published_at",
            "sold_at",
            "removed_at",
            "admin_note",
            "created_at",
        ]
        read_only_fields = fields

    def get_open_reports_count(self, obj) -> int:
        annotated = getattr(obj, "open_reports_count", None)
        if annotated is not None:
            return annotated
        return obj.reports.filter(status=ListingReport.Status.OPEN).count()


class AdminListingReportSerializer(serializers.ModelSerializer):
    listing = AdminListingSerializer(read_only=True)
    reporter = PublicUserSerializer(read_only=True)

    class Meta:
        model = ListingReport
        fields = [
            "id",
            "listing",
            "reporter",
            "reason",
            "description",
            "status",
            "admin_note",
            "reviewed_at",
            "created_at",
        ]
        read_only_fields = fields


class AdminListingModerationSerializer(serializers.Serializer):
    action = serializers.ChoiceField(choices=["REMOVE", "RESTORE"])
    note = serializers.CharField(required=False, allow_blank=True, max_length=2000)

    def validate(self, attrs):
        if attrs["action"] == "REMOVE" and not (attrs.get("note") or "").strip():
            raise serializers.ValidationError(
                {"note": "A reason is required when removing a listing."}
            )
        return attrs


class AdminListingReportReviewSerializer(serializers.Serializer):
    action = serializers.ChoiceField(choices=["REMOVE", "DISMISS"])
    note = serializers.CharField(required=False, allow_blank=True, max_length=2000)

    def validate(self, attrs):
        if attrs["action"] == "REMOVE" and not (attrs.get("note") or "").strip():
            raise serializers.ValidationError(
                {"note": "A reason is required when removing a listing."}
            )
        return attrs
