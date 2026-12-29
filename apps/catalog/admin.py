from django.contrib import admin

from .models import Book, BookEdition, Category


@admin.register(Category)
class CategoryAdmin(admin.ModelAdmin):
    list_display = ["name", "slug", "parent", "is_active", "sort_order"]
    list_filter = ["is_active"]
    search_fields = ["name", "slug"]


@admin.register(Book)
class BookAdmin(admin.ModelAdmin):
    list_display = ["title", "author", "isbn", "category", "is_active"]
    list_filter = ["is_active", "category"]
    search_fields = ["title", "author", "isbn"]


@admin.register(BookEdition)
class BookEditionAdmin(admin.ModelAdmin):
    list_display = ["book", "publisher", "edition_number", "print_year", "is_active"]
    list_filter = ["is_active", "language"]
    search_fields = ["book__title", "publisher", "isbn"]
