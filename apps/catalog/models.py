from django.db import models

from common.models import TimeStampedModel


class Category(TimeStampedModel):
    name = models.CharField(max_length=120)
    slug = models.SlugField(max_length=140, unique=True)
    parent = models.ForeignKey(
        "self", on_delete=models.PROTECT, null=True, blank=True, related_name="children"
    )
    is_active = models.BooleanField(default=True, db_index=True)
    sort_order = models.PositiveIntegerField(default=0)

    class Meta:
        ordering = ["sort_order", "name"]
        verbose_name_plural = "categories"

    def __str__(self) -> str:
        return self.name


class Book(TimeStampedModel):
    title = models.CharField(max_length=250, db_index=True)
    author = models.CharField(max_length=180, db_index=True)
    isbn = models.CharField(max_length=20, unique=True, null=True, blank=True)
    category = models.ForeignKey(
        Category, on_delete=models.PROTECT, related_name="books", null=True, blank=True
    )
    description = models.TextField(blank=True)
    language = models.CharField(max_length=20, default="fa")
    is_active = models.BooleanField(default=True, db_index=True)

    class Meta:
        ordering = ["title"]
        indexes = [models.Index(fields=["title", "author"], name="book_title_author_idx")]

    def __str__(self) -> str:
        return f"{self.title} — {self.author}"


class BookEdition(TimeStampedModel):
    book = models.ForeignKey(Book, on_delete=models.PROTECT, related_name="editions")
    publisher = models.CharField(max_length=180, blank=True)
    edition_number = models.CharField(max_length=40, blank=True)
    print_year = models.PositiveSmallIntegerField(null=True, blank=True)
    language = models.CharField(max_length=20, default="fa")
    page_count = models.PositiveIntegerField(null=True, blank=True)
    isbn = models.CharField(max_length=20, blank=True)
    cover_type = models.CharField(max_length=40, blank=True)
    is_active = models.BooleanField(default=True, db_index=True)

    class Meta:
        ordering = ["book__title", "print_year"]
        indexes = [models.Index(fields=["book", "is_active"], name="edition_book_active_idx")]
        constraints = [
            models.CheckConstraint(
                condition=models.Q(print_year__isnull=True) | models.Q(print_year__gte=1200),
                name="edition_print_year_reasonable",
            )
        ]

    def __str__(self) -> str:
        suffix = f" ({self.edition_number})" if self.edition_number else ""
        return f"{self.book.title}{suffix}"
