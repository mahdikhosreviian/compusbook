from django.db.models import ProtectedError
from rest_framework import status, viewsets
from rest_framework.response import Response

from apps.audit.services import record_audit
from common.exceptions import BusinessError
from common.permissions import IsAdminOrReadOnly

from .models import Book, BookEdition, Category
from .serializers import BookEditionSerializer, BookSerializer, CategorySerializer


class AuditedCatalogViewSet(viewsets.ModelViewSet):
    """Staff writes are audited; referenced rows cannot be hard-deleted."""

    audit_entity = "catalog.item"

    def perform_create(self, serializer):
        instance = serializer.save()
        record_audit(
            actor=self.request.user,
            action=f"{self.audit_entity}.created",
            entity=instance,
            metadata={"label": str(instance)},
        )

    def perform_update(self, serializer):
        instance = serializer.save()
        record_audit(
            actor=self.request.user,
            action=f"{self.audit_entity}.updated",
            entity=instance,
            metadata={
                "label": str(instance),
                "fields": sorted(serializer.validated_data.keys()),
            },
        )

    def destroy(self, request, *args, **kwargs):
        instance = self.get_object()
        label = str(instance)
        entity_id = instance.pk
        try:
            self.perform_destroy(instance)
        except ProtectedError as exc:
            raise BusinessError(
                "This catalog item is referenced by other records. "
                "Deactivate it instead of deleting.",
                code="catalog_in_use",
            ) from exc
        record_audit(
            actor=request.user,
            action=f"{self.audit_entity}.deleted",
            entity_type=instance.__class__.__name__,
            entity_id=entity_id,
            metadata={"label": label},
        )
        return Response(status=status.HTTP_204_NO_CONTENT)


class CategoryViewSet(AuditedCatalogViewSet):
    queryset = Category.objects.select_related("parent").all()
    serializer_class = CategorySerializer
    permission_classes = [IsAdminOrReadOnly]
    audit_entity = "catalog.category"
    filterset_fields = ["is_active", "parent"]
    search_fields = ["name"]
    ordering_fields = ["sort_order", "name"]

    def get_queryset(self):
        qs = super().get_queryset()
        user = self.request.user
        if user.is_authenticated and user.is_staff:
            return qs
        return qs.filter(is_active=True)


class BookViewSet(AuditedCatalogViewSet):
    queryset = Book.objects.select_related("category").prefetch_related("editions").all()
    serializer_class = BookSerializer
    permission_classes = [IsAdminOrReadOnly]
    audit_entity = "catalog.book"
    filterset_fields = ["is_active", "category", "language"]
    search_fields = ["title", "author", "isbn"]
    ordering_fields = ["title", "author", "created_at"]

    def get_queryset(self):
        qs = super().get_queryset()
        user = self.request.user
        if user.is_authenticated and user.is_staff:
            return qs
        return qs.filter(is_active=True)


class BookEditionViewSet(AuditedCatalogViewSet):
    queryset = BookEdition.objects.select_related("book").all()
    serializer_class = BookEditionSerializer
    permission_classes = [IsAdminOrReadOnly]
    audit_entity = "catalog.edition"
    filterset_fields = ["is_active", "book", "language", "print_year"]
    search_fields = ["book__title", "book__author", "publisher", "isbn"]
    ordering_fields = ["print_year", "created_at"]

    def get_queryset(self):
        qs = super().get_queryset()
        user = self.request.user
        if user.is_authenticated and user.is_staff:
            return qs
        return qs.filter(is_active=True, book__is_active=True)
