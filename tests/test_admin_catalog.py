"""Admin catalog management: staff CRUD, audit trail and safe deletion."""

from __future__ import annotations

import pytest

from apps.audit.models import AuditLog
from apps.catalog.models import Book, BookEdition, Category

pytestmark = pytest.mark.django_db


def test_catalog_writes_require_staff(api_client, student, book_edition):
    api_client.force_authenticate(user=student)
    response = api_client.post(
        "/api/v1/categories/",
        {"name": "Forbidden", "slug": "forbidden"},
        format="json",
    )
    assert response.status_code == 403
    assert (
        api_client.patch(
            f"/api/v1/books/{book_edition.book_id}/",
            {"title": "Changed"},
            format="json",
        ).status_code
        == 403
    )
    assert api_client.delete(f"/api/v1/book-editions/{book_edition.pk}/").status_code == 403


def test_staff_can_create_update_and_deactivate_catalog_records(admin_client, api_client):
    category_response = admin_client.post(
        "/api/v1/categories/",
        {"name": "Computer Science", "slug": "computer-science", "sort_order": 4},
        format="json",
    )
    assert category_response.status_code == 201
    category_id = category_response.json()["id"]

    book_response = admin_client.post(
        "/api/v1/books/",
        {
            "title": "Introduction to Algorithms",
            "author": "Cormen",
            "isbn": "978-0-262-03384-8",
            "category": category_id,
            "language": "en",
        },
        format="json",
    )
    assert book_response.status_code == 201
    book_payload = book_response.json()
    assert book_payload["isbn"] == "9780262033848"
    book_id = book_payload["id"]

    edition_response = admin_client.post(
        "/api/v1/book-editions/",
        {
            "book": book_id,
            "publisher": "MIT Press",
            "edition_number": "3",
            "print_year": 2009,
            "language": "en",
            "page_count": 1292,
            "isbn": "9780262033848",
            "cover_type": "Hardcover",
        },
        format="json",
    )
    assert edition_response.status_code == 201
    edition_id = edition_response.json()["id"]

    update_response = admin_client.patch(
        f"/api/v1/books/{book_id}/",
        {"description": "Reference textbook.", "is_active": False},
        format="json",
    )
    assert update_response.status_code == 200
    assert update_response.json()["is_active"] is False

    hidden = api_client.get("/api/v1/books/", {"search": "Introduction to Algorithms"})
    assert hidden.json()["count"] == 0
    visible_to_staff = admin_client.get("/api/v1/books/", {"search": "Introduction to Algorithms"})
    assert visible_to_staff.json()["count"] == 1

    actions = set(
        AuditLog.objects.filter(
            entity_id__in=[str(category_id), str(book_id), str(edition_id)]
        ).values_list("action", flat=True)
    )
    assert {
        "catalog.category.created",
        "catalog.book.created",
        "catalog.book.updated",
        "catalog.edition.created",
    }.issubset(actions)


def test_referenced_catalog_items_cannot_be_deleted(admin_client, book_edition, listing):
    edition_delete = admin_client.delete(f"/api/v1/book-editions/{book_edition.pk}/")
    assert edition_delete.status_code == 400
    assert edition_delete.json()["error"]["code"] == "catalog_in_use"

    book_delete = admin_client.delete(f"/api/v1/books/{book_edition.book_id}/")
    assert book_delete.status_code == 400
    assert book_delete.json()["error"]["code"] == "catalog_in_use"

    category_delete = admin_client.delete(f"/api/v1/categories/{book_edition.book.category_id}/")
    assert category_delete.status_code == 400
    assert category_delete.json()["error"]["code"] == "catalog_in_use"

    assert Book.objects.filter(pk=book_edition.book_id).exists()
    assert BookEdition.objects.filter(pk=book_edition.pk).exists()


def test_unused_catalog_item_can_be_deleted_and_is_audited(admin_client):
    response = admin_client.post(
        "/api/v1/categories/",
        {"name": "Temporary", "slug": "temporary"},
        format="json",
    )
    category_id = response.json()["id"]

    delete_response = admin_client.delete(f"/api/v1/categories/{category_id}/")
    assert delete_response.status_code == 204
    assert not Category.objects.filter(pk=category_id).exists()
    assert AuditLog.objects.filter(
        action="catalog.category.deleted", entity_id=str(category_id)
    ).exists()


def test_category_cannot_be_its_own_ancestor(admin_client):
    parent = Category.objects.create(name="Parent", slug="parent")
    child = Category.objects.create(name="Child", slug="child", parent=parent)

    self_parent = admin_client.patch(
        f"/api/v1/categories/{parent.pk}/",
        {"parent": parent.pk},
        format="json",
    )
    assert self_parent.status_code == 400

    cycle = admin_client.patch(
        f"/api/v1/categories/{parent.pk}/",
        {"parent": child.pk},
        format="json",
    )
    assert cycle.status_code == 400
