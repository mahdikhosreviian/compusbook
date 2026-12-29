from rest_framework.routers import DefaultRouter

from .views import BookEditionViewSet, BookViewSet, CategoryViewSet

router = DefaultRouter()
router.register("categories", CategoryViewSet, basename="category")
router.register("books", BookViewSet, basename="book")
router.register("book-editions", BookEditionViewSet, basename="book-edition")
urlpatterns = router.urls
