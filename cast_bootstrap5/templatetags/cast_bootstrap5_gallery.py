"""DOM ids that tie a gallery's thumbnails to its modal."""

import re
from uuid import uuid4

from django import template

register = template.Library()

# django-cast's gallery modal view only accepts block ids of this shape.
GALLERY_ID_PATTERN = re.compile(r"[A-Za-z0-9_-]{1,64}")


@register.simple_tag
def bootstrap5_gallery_id(block_id: object) -> str:
    """
    Return the StreamField block id, or a fresh one if the block has none.

    Body blocks written without an id (for example by django-cast's editor API
    before it assigned them) render ``block.id`` as ``None``. Every such gallery
    on a page would then share ``imageGalleryModal-None`` and open the first
    gallery's modal, so each rendering gets its own id instead.
    """
    if isinstance(block_id, str) and GALLERY_ID_PATTERN.fullmatch(block_id):
        return block_id
    return f"auto-{uuid4().hex}"
