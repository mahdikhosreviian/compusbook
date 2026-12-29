"""Private storage for identity documents.

Files are stored outside the public MEDIA_ROOT and no public URL is generated.
Access must be mediated by an admin-only backend endpoint or the Django admin.
"""

from django.conf import settings
from django.core.files.storage import FileSystemStorage


class PrivateFileSystemStorage(FileSystemStorage):
    def __init__(self, *args, **kwargs):
        kwargs.setdefault("location", settings.PRIVATE_MEDIA_ROOT)
        kwargs.setdefault("base_url", None)
        super().__init__(*args, **kwargs)


private_storage = PrivateFileSystemStorage()
