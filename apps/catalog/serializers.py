from rest_framework import serializers

from .models import Book, BookEdition, Category


class CategorySerializer(serializers.ModelSerializer):
    class Meta:
        model = Category
        fields = ["id", "name", "slug", "parent", "is_active", "sort_order"]
        read_only_fields = ["id"]

    def validate_parent(self, value):
        if value is None or self.instance is None:
            return value
        node = value
        seen: set[int] = set()
        while node is not None and node.pk not in seen:
            if node.pk == self.instance.pk:
                raise serializers.ValidationError("A category cannot be its own ancestor.")
            seen.add(node.pk)
            node = node.parent
        return value


class BookEditionSerializer(serializers.ModelSerializer):
    book_title = serializers.CharField(source="book.title", read_only=True)

    class Meta:
        model = BookEdition
        fields = [
            "id",
            "book",
            "book_title",
            "publisher",
            "edition_number",
            "print_year",
            "language",
            "page_count",
            "isbn",
            "cover_type",
            "is_active",
        ]
        read_only_fields = ["id", "book_title"]


class BookSerializer(serializers.ModelSerializer):
    editions = BookEditionSerializer(many=True, read_only=True)
    category_name = serializers.CharField(source="category.name", read_only=True)

    class Meta:
        model = Book
        fields = [
            "id",
            "title",
            "author",
            "isbn",
            "category",
            "category_name",
            "description",
            "language",
            "is_active",
            "editions",
            "created_at",
        ]
        read_only_fields = ["id", "created_at", "category_name"]

    def validate_isbn(self, value):
        if not value:
            return None
        normalized = value.replace("-", "").replace(" ", "")
        if len(normalized) not in {10, 13} or not normalized.isdigit():
            raise serializers.ValidationError("ISBN must have 10 or 13 digits.")
        return normalized
