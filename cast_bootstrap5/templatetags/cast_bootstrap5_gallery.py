"""DOM ids that tie a gallery's thumbnails to its modal."""

import hashlib
import json
import re
from collections.abc import Mapping

from django import template
from django.template import Context

register = template.Library()

# django-cast's gallery modal view only accepts block ids of this shape.
GALLERY_ID_PATTERN = re.compile(r"[A-Za-z0-9_-]{1,64}")


def loop_positions(context: Context) -> list[int]:
    """Return the counters of the enclosing ``{% for %}`` loops, innermost first."""
    positions = []
    loop = context.get("forloop")
    while isinstance(loop, Mapping) and "counter0" in loop:
        positions.append(loop["counter0"])
        loop = loop.get("parentloop")
    return positions


@register.simple_tag(takes_context=True)
def bootstrap5_gallery_id(context: Context, block: object) -> str:
    """
    Return the StreamField block id, or one derived from the gallery's place and content.

    Body blocks written without an id (for example by django-cast's editor API
    before it assigned them) render ``block.id`` as ``None``. Every such gallery
    on a page would then share ``imageGalleryModal-None`` and open the first
    gallery's modal. Those galleries get an id from their position in the body
    loops and their images and captions instead, which stays the same between
    renderings of the page.
    """
    block_id = block.get("id") if isinstance(block, Mapping) else getattr(block, "id", None)
    if isinstance(block_id, str) and GALLERY_ID_PATTERN.fullmatch(block_id):
        return block_id
    entries = context.get("gallery_entries") or []
    captions = [str(entry.get("caption") or "") for entry in entries if isinstance(entry, Mapping)]
    content = json.dumps([loop_positions(context), str(context.get("image_pks", "")), captions])
    return f"auto-{hashlib.sha256(content.encode()).hexdigest()[:16]}"


@register.simple_tag(takes_context=True)
def bootstrap5_thumbnail_gallery_id(context: Context) -> str:
    """
    Return the including gallery's ``gallery_id``, or ``block.id`` as before.

    Overrides of ``gallery.html`` written before ``gallery_id`` existed render
    their modal ids from ``{{ block.id }}`` (``None`` for blocks without an id),
    so the thumbnails they include must render the same value.
    """
    if gallery_id := context.get("gallery_id"):
        return str(gallery_id)
    try:
        return str(template.Variable("block.id").resolve(context))
    except template.VariableDoesNotExist:
        return context.template.engine.string_if_invalid if context.template else ""
