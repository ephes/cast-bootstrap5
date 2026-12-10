"""Feed autodiscovery for templates that load django-cast's cast_extras library."""

from django import template
from django.template.base import Parser, TextNode, Token

register = template.Library()


@register.tag
def bootstrap5_feed_alternates(parser: Parser, token: Token) -> template.Node:
    # Let django-cast compile its own tag, including its context and template.
    compile_tag = parser.tags.get("cast_feed_alternates")
    return compile_tag(parser, token) if compile_tag else TextNode("")
