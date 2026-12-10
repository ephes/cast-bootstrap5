"""Newsletter signup form for theme pages that also works with older django-cast releases."""

from typing import Any

from django import template
from django.template import Context
from django.utils.html import format_html

register = template.Library()


@register.simple_tag(takes_context=True)
def bootstrap5_newsletter_signup_form(context: Context, blog: Any = None) -> str:
    """Render django-cast's newsletter signup form; empty while it is unavailable.

    django-cast ships the ``newsletter_signup_form`` tag from 0.2.71 on. It is
    imported when the tag runs, so the theme keeps working with older releases;
    there, as with the newsletter switched off, the output is empty. The form is
    written in the newsletter's language, which may differ from the page's, so
    its wrapper carries that ``lang``.
    """
    try:
        from cast.templatetags.cast_newsletter import newsletter_signup_form
    except ModuleNotFoundError as error:
        if error.name != "cast.templatetags.cast_newsletter":
            raise
        return ""
    from cast.newsletter.mail import enabled_newsletter_site_for

    blog = blog or context.get("blog")
    form = newsletter_signup_form(context, blog)
    if not form:
        return ""
    return format_html('<div lang="{}">{}</div>', enabled_newsletter_site_for(blog).language, form)
