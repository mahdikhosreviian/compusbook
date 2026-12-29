from __future__ import annotations

from django.db import IntegrityError, transaction
from django.utils import timezone
from rest_framework.exceptions import PermissionDenied

from apps.audit.services import record_audit
from common.exceptions import BusinessError, ConflictError

from .models import Listing, ListingImage, ListingReport


def _ensure_owner(listing: Listing, user) -> None:
    if listing.seller_id != user.id and not user.is_staff:
        raise PermissionDenied("Only the listing owner may perform this action.")


def create_listing(*, seller, book_edition, condition: str, price_rial: int, **fields) -> Listing:
    if not getattr(seller, "is_verified_student", False):
        raise PermissionDenied("Only verified students can create listings.")
    with transaction.atomic():
        listing = Listing.objects.create(
            seller=seller,
            book_edition=book_edition,
            condition=condition,
            price_rial=price_rial,
            status=Listing.Status.DRAFT,
            description=fields.get("description", ""),
            defects_description=fields.get("defects_description", ""),
        )
        record_audit(
            actor=seller,
            action="listing.created",
            entity=listing,
            metadata={"book_edition_id": book_edition.pk, "price_rial": price_rial},
        )
    return listing


def update_listing(*, listing: Listing, actor, **fields) -> Listing:
    _ensure_owner(listing, actor)
    with transaction.atomic():
        listing = Listing.objects.select_for_update().get(pk=listing.pk)
        if listing.status in {
            Listing.Status.RESERVED,
            Listing.Status.SOLD,
            Listing.Status.REMOVED,
        }:
            raise ConflictError(
                "A reserved, sold or removed listing cannot be edited.", code="listing_frozen"
            )
        if "price_rial" in fields and fields["price_rial"] <= 0:
            raise BusinessError("Price must be positive.", code="invalid_price")
        for field, value in fields.items():
            setattr(listing, field, value)
        listing.save()
        record_audit(actor=actor, action="listing.updated", entity=listing)
    return listing


def publish_listing(*, listing: Listing, actor) -> Listing:
    _ensure_owner(listing, actor)
    if not getattr(actor, "is_verified_student", False):
        raise PermissionDenied("Only verified students can publish listings.")
    with transaction.atomic():
        listing = Listing.objects.select_for_update().get(pk=listing.pk)
        if listing.status not in {Listing.Status.DRAFT, Listing.Status.UNAVAILABLE}:
            raise ConflictError("Only draft or unavailable listings can be published.", code="invalid_listing_state")
        listing.status = Listing.Status.ACTIVE
        listing.published_at = listing.published_at or timezone.now()
        listing.save(update_fields=["status", "published_at", "updated_at"])
        record_audit(actor=actor, action="listing.published", entity=listing)
    return listing


def mark_unavailable(*, listing: Listing, actor) -> Listing:
    _ensure_owner(listing, actor)
    with transaction.atomic():
        listing = Listing.objects.select_for_update().get(pk=listing.pk)
        if listing.status not in {Listing.Status.ACTIVE, Listing.Status.UNAVAILABLE}:
            raise ConflictError("The listing cannot be marked unavailable in its current state.", code="invalid_listing_state")
        listing.status = Listing.Status.UNAVAILABLE
        listing.save(update_fields=["status", "updated_at"])
        record_audit(actor=actor, action="listing.unavailable", entity=listing)
    return listing


def add_image(*, listing: Listing, actor, image, is_primary: bool = False, sort_order: int = 0):
    _ensure_owner(listing, actor)
    if listing.status in {Listing.Status.SOLD, Listing.Status.REMOVED}:
        raise ConflictError("Images cannot be added to a sold or removed listing.", code="invalid_listing_state")
    with transaction.atomic():
        listing = Listing.objects.select_for_update().get(pk=listing.pk)
        active_count = listing.images.filter(is_active=True).count()
        from django.conf import settings

        if active_count >= settings.MAX_LISTING_IMAGES:
            raise BusinessError(
                f"At most {settings.MAX_LISTING_IMAGES} images are allowed.", code="image_limit"
            )
        if listing.images.filter(is_primary=True, is_active=True).exists():
            is_primary = False
        if is_primary or active_count == 0:
            is_primary = True
        if is_primary:
            listing.images.filter(is_active=True, is_primary=True).update(is_primary=False)
        image_obj = ListingImage.objects.create(
            listing=listing,
            image=image,
            is_primary=is_primary,
            sort_order=sort_order,
        )
        record_audit(actor=actor, action="listing.image_added", entity=image_obj)
    return image_obj


def deactivate_image(*, listing: Listing, actor, image_id: int) -> ListingImage:
    _ensure_owner(listing, actor)
    with transaction.atomic():
        image_obj = listing.images.select_for_update().filter(pk=image_id, is_active=True).first()
        if image_obj is None:
            raise BusinessError("Image not found.", code="image_not_found")
        image_obj.is_active = False
        image_obj.is_primary = False
        image_obj.save(update_fields=["is_active", "is_primary", "updated_at"])
        record_audit(actor=actor, action="listing.image_deactivated", entity=image_obj)
    return image_obj


def report_listing(*, listing: Listing, reporter, reason: str, description: str = ""):
    if listing.seller_id == reporter.id:
        raise BusinessError("You cannot report your own listing.", code="own_listing_report")
    try:
        with transaction.atomic():
            report = ListingReport.objects.create(
                listing=listing, reporter=reporter, reason=reason, description=description
            )
            record_audit(actor=reporter, action="listing.reported", entity=report)
        return report
    except IntegrityError as exc:
        raise ConflictError("You already have an open report for this listing.", code="duplicate_report") from exc


def _notify_seller(listing: Listing, *, title: str, body: str, metadata: dict) -> None:
    from apps.notifications.services import notify

    notify(listing.seller, type="SECURITY", title=title, body=body, metadata=metadata)


def admin_moderate_listing(
    *, listing: Listing, admin, action: str, note: str = "", request=None
) -> Listing:
    """Remove or restore a listing from the staff moderation queue."""
    with transaction.atomic():
        listing = (
            Listing.objects.select_for_update()
            .select_related("seller", "book_edition")
            .get(pk=listing.pk)
        )
        if action == "REMOVE":
            if listing.status == Listing.Status.REMOVED:
                raise ConflictError("This listing is already removed.", code="already_removed")
            if listing.status in {Listing.Status.RESERVED, Listing.Status.SOLD}:
                raise ConflictError(
                    "A reserved or sold listing cannot be removed; resolve the order instead.",
                    code="listing_has_order",
                )
            listing.status = Listing.Status.REMOVED
            listing.removed_at = timezone.now()
            listing.admin_note = note
            listing.save(
                update_fields=["status", "removed_at", "admin_note", "updated_at"]
            )
            record_audit(
                actor=admin,
                action="admin.listing_removed",
                entity=listing,
                metadata={"reason": note},
                request=request,
            )
            _notify_seller(
                listing,
                title="Listing removed by moderation",
                body=note,
                metadata={"listing_id": listing.pk},
            )
        elif action == "RESTORE":
            if listing.status != Listing.Status.REMOVED:
                raise ConflictError("Only removed listings can be restored.", code="not_removed")
            if not listing.seller.is_active:
                raise ConflictError(
                    "The seller account is suspended; reactivate it first.",
                    code="seller_inactive",
                )
            if not listing.book_edition.is_active:
                raise ConflictError(
                    "The book edition is inactive; restore it in the catalog first.",
                    code="edition_inactive",
                )
            listing.status = Listing.Status.ACTIVE
            listing.removed_at = None
            listing.admin_note = note
            listing.published_at = listing.published_at or timezone.now()
            listing.save(
                update_fields=[
                    "status",
                    "removed_at",
                    "admin_note",
                    "published_at",
                    "updated_at",
                ]
            )
            record_audit(
                actor=admin,
                action="admin.listing_restored",
                entity=listing,
                metadata={"reason": note},
                request=request,
            )
            _notify_seller(
                listing,
                title="Listing restored",
                body=note,
                metadata={"listing_id": listing.pk},
            )
        else:
            raise BusinessError("Unknown moderation action.", code="invalid_action")
    return listing


def admin_review_listing_report(
    *, report: ListingReport, admin, action: str, note: str = "", request=None
) -> ListingReport:
    """Resolve an open report, optionally removing the reported listing."""
    with transaction.atomic():
        report = (
            ListingReport.objects.select_for_update()
            .select_related("listing", "listing__seller", "listing__book_edition")
            .get(pk=report.pk)
        )
        if report.status != ListingReport.Status.OPEN:
            raise ConflictError("This report is already reviewed.", code="already_reviewed")
        now = timezone.now()
        listing = report.listing
        if action == "REMOVE":
            if listing.status in {Listing.Status.RESERVED, Listing.Status.SOLD}:
                raise ConflictError(
                    "A reserved or sold listing cannot be removed; resolve the order instead.",
                    code="listing_has_order",
                )
            if listing.status != Listing.Status.REMOVED:
                listing.status = Listing.Status.REMOVED
                listing.removed_at = now
                listing.admin_note = note
                listing.save(
                    update_fields=["status", "removed_at", "admin_note", "updated_at"]
                )
                record_audit(
                    actor=admin,
                    action="admin.listing_removed",
                    entity=listing,
                    metadata={"reason": note, "report_id": report.pk},
                    request=request,
                )
                _notify_seller(
                    listing,
                    title="Listing removed by moderation",
                    body=note,
                    metadata={"listing_id": listing.pk, "report_id": report.pk},
                )
            report.status = ListingReport.Status.REVIEWED
        elif action == "DISMISS":
            report.status = ListingReport.Status.DISMISSED
        else:
            raise BusinessError("Unknown report action.", code="invalid_action")
        report.admin_note = note
        report.reviewed_at = now
        report.reviewed_by = admin
        report.save(update_fields=["status", "admin_note", "reviewed_at", "reviewed_by", "updated_at"])
        record_audit(
            actor=admin,
            action=(
                "admin.listing_report_removed"
                if action == "REMOVE"
                else "admin.listing_report_dismissed"
            ),
            entity=report,
            metadata={"listing_id": listing.pk, "reason": note},
            request=request,
        )
    return report
