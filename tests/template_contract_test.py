import gettext
import json
import re
import tomllib
from datetime import UTC, datetime
from pathlib import Path
from types import SimpleNamespace

import cast
import pytest
from bs4 import BeautifulSoup
from django.conf import settings
from django.template import Context, Engine

if not settings.configured:
    settings.configure(USE_I18N=False, USE_TZ=True)

ROOT = Path(__file__).parents[1]
TEMPLATE_DIR = ROOT / "cast_bootstrap5" / "templates" / "cast" / "bootstrap5"
DJANGO_CAST_TEMPLATE_DIR = Path(cast.__file__).parent / "templates"


def test_django_cast_dependency_includes_post_view_transition_release():
    project = tomllib.loads((ROOT / "pyproject.toml").read_text())

    assert "django-cast>=0.2.67" in project["project"]["dependencies"]


def test_base_loads_core_post_view_transition_script_in_head():
    template = (TEMPLATE_DIR / "base.html").read_text()
    script = "<script src=\"{% static 'cast/js/post-view-transition.js' %}\"></script>"
    head = template[: template.index("</head>")]

    # Synchronous and outside any block, so pagereveal is registered before the
    # first render and templates extending base.html inherit it.
    assert script in head
    assert head.index("{% endblock css %}") < head.index(script) < head.index("{% block headerscript %}")
    assert (Path(cast.__file__).parent / "static" / "cast" / "js" / "post-view-transition.js").is_file()


def test_cross_document_transitions_use_core_cast_page_type():
    scss = (ROOT / "cast_bootstrap5" / "static" / "cast_bootstrap5" / "scss" / "_components.scss").read_text()
    opt_in = re.search(r"@media \(prefers-reduced-motion: no-preference\) \{\s*@view-transition \{([^}]*)\}", scss)

    assert opt_in is not None
    assert "navigation: auto;" in opt_in.group(1)
    assert "types: cast-page;" in opt_in.group(1)
    assert scss.count("@view-transition") == 1
    assert "html:active-view-transition-type(cast-page)::view-transition-group(cast-post-title)" in scss
    # The post list must render on the first frame so a post can morph back into it.
    assert "html:active-view-transition-type(cast-page) & {\n    content-visibility: visible;" in scss


def test_search_modal_progressively_uses_core_suggestion_url():
    template = (TEMPLATE_DIR / "_search_modal.html").read_text()

    assert 'data-cast-search-suggestions-url="{{ page.search_suggestions_api_url }}"' in template
    assert 'role="listbox"' in template
    assert 'data-cast-suggestion-status class="visually-hidden" aria-live="polite"' in template
    assert "data-cast-suggestion-many=\"{% translate '{count} suggestions available.' %}\"" in template


def test_post_delegates_social_metadata_to_django_cast():
    template = (TEMPLATE_DIR / "post.html").read_text()

    assert '{% include "cast/includes/post_social_meta.html" %}' in template
    assert '<link rel="canonical" href="{{ absolute_page_url }}">' in template


def test_audio_episode_reuses_shared_metadata_with_player_contract():
    template = (TEMPLATE_DIR / "episode.html").read_text()

    assert "{% if episode.podcast_audio and social_cover_image_url %}" in template
    assert 'twitter_card="player" structured_data_type="PodcastEpisode"' in template
    assert '<meta name="twitter:player" content="{{ player_url }}">' in template
    assert '<meta name="twitter:player:stream" content="{{ podcast_audio_url }}">' in template
    assert '<meta property="og:audio" content="{{ podcast_audio_url }}">' in template
    assert "{% elif episode.podcast_audio %}" in template


def render_episode_social_block(*, has_audio, cover_url):
    source = (TEMPLATE_DIR / "episode.html").read_text()
    start = source.index("{% block social_meta %}")
    end = source.index("{% endblock social_meta %}") + len("{% endblock social_meta %}")
    template_source = '{% extends "parent.html" %}\n' + source[start:end]
    engine = Engine(
        dirs=[DJANGO_CAST_TEMPLATE_DIR],
        loaders=[
            (
                "django.template.loaders.locmem.Loader",
                {
                    "parent.html": "{% block social_meta %}PARENT METADATA{% endblock social_meta %}",
                    "episode.html": template_source,
                },
            ),
            "django.template.loaders.filesystem.Loader",
        ],
    )
    timestamp = datetime(2026, 7, 9, tzinfo=UTC)
    context = Context(
        {
            "absolute_page_url": "https://example.com/episode/",
            "blog": SimpleNamespace(title="Example", author_name="Author"),
            "cover_alt_text": "Cover",
            "episode": SimpleNamespace(podcast_audio=object() if has_audio else None),
            "page": SimpleNamespace(
                title="Episode title",
                seo_title="",
                search_description="",
                first_published_at=timestamp,
                last_published_at=timestamp,
                visible_date=timestamp,
            ),
            "player_url": "https://example.com/player/",
            "podcast_audio_url": "https://example.com/audio.m4a",
            "social_cover_image_height": 630,
            "social_cover_image_url": cover_url,
            "social_cover_image_width": 1200,
        },
        use_l10n=False,
        use_tz=False,
    )
    return engine.get_template("episode.html").render(context)


def test_rendered_audio_episode_selects_player_only_with_cover():
    covered = render_episode_social_block(has_audio=True, cover_url="https://example.com/cover.jpg")
    coverless = render_episode_social_block(has_audio=True, cover_url="")

    assert '<meta name="twitter:card" content="player">' in covered
    assert '<meta name="twitter:player" content="https://example.com/player/">' in covered
    assert '<meta name="twitter:card" content="summary">' in coverless
    assert '<meta name="twitter:player"' not in coverless
    assert '<meta property="og:audio" content="https://example.com/audio.m4a">' in coverless

    match = re.search(r'<script type="application/ld\+json">\s*(.*?)\s*</script>', coverless, re.DOTALL)
    assert match is not None
    assert json.loads(match.group(1))["@type"] == "PodcastEpisode"


def test_rendered_episode_without_audio_uses_parent_metadata():
    rendered = render_episode_social_block(has_audio=False, cover_url="")

    assert "PARENT METADATA" in rendered
    assert "twitter:player" not in rendered


def test_styleguide_color_mode_toggle_is_driven_by_the_shared_theme_switcher():
    template = (TEMPLATE_DIR / "styleguide" / "index.html").read_text()

    # One controller owns the color mode: a second inline one would not know a
    # choice that could not be persisted and would reset it on system changes.
    assert "localStorage" not in template
    assert "prefers-color-scheme" not in template
    assert "data-cast-theme-switcher" in template
    assert "data-cast-theme-label" in template
    for mode in ("auto", "light", "dark"):
        assert f'data-cast-theme-icon="{mode}"' in template
        assert f'data-cast-theme-value="mode:{mode}" data-cast-theme-mode="{mode}"' in template
    assert "{{ block.super }}" in template[template.index("{% block javascript %}") :]
    assert "src/theme/theme-switcher.ts" in (TEMPLATE_DIR / "base.html").read_text()


def render_base_html_tag():
    source = (TEMPLATE_DIR / "base.html").read_text()
    opening = source[source.index("{% get_current_language") : source.index("<head>")]
    engine = Engine(libraries={"i18n": "django.templatetags.i18n"})
    return engine.from_string("{% load i18n %}" + opening).render(Context()).strip().splitlines()[-1]


def test_base_html_lang_follows_active_language(monkeypatch):
    from django.utils import translation

    monkeypatch.setattr(translation, "get_language", lambda: "de")

    assert render_base_html_tag() == '<html lang="de">'


def test_base_html_lang_falls_back_to_language_code_without_i18n():
    assert render_base_html_tag() == f'<html lang="{settings.LANGUAGE_CODE}">'


def test_inline_script_translation_is_javascript_escaped():
    template = (TEMPLATE_DIR / "post.html").read_text()

    # A translation inside a JavaScript string literal needs escapejs, not only
    # HTML autoescaping (quotes, backslashes, newlines, U+2028).
    assert '{% trans "Link copied" as cast_link_copied %}{{ cast_link_copied|escapejs }}' in template
    assert "'{% trans \"Link copied\" %}'" not in template
    engine = Engine(libraries={"i18n": "django.templatetags.i18n"})
    rendered = engine.from_string("'{% load i18n %}{% trans \"It's\" as label %}{{ label|escapejs }}'").render(
        Context()
    )
    assert rendered == "'It\\u0027s'"


LOCALE_DIR = ROOT / "cast_bootstrap5" / "locale"
ERROR_PAGES = ["400.html", "403.html", "403_csrf.html", "404.html", "500.html"]
ERROR_TEXTS_EN = {
    "Something in your request was just not right.",
    "Authorization failed.",
    "CSRF verification failed. Request aborted.",
    "This is not the page you were looking for.",
    "Looks like something went wrong!",
}
# Stands in for base.html, which needs the full django-cast app setup; it keeps
# the blocks the page templates fill.
STUB_BASE = (
    "<html><head><title>{% block title %}{% endblock title %}</title>"
    '{% block meta %}<meta charset="utf-8">{% endblock meta %}</head>'
    "<body>{% block content %}{% endblock content %}</body></html>"
)


def like_trans_real(gettext_function):
    """Keep template literals safe after translation, as django's trans_real does."""
    from django.utils.safestring import SafeData, mark_safe

    def translate(message):
        result = gettext_function(message)
        return mark_safe(result) if isinstance(message, SafeData) else result

    return translate


@pytest.fixture
def german(monkeypatch):
    """Render templates with the theme's compiled German catalog."""
    from django.utils import translation

    catalog = gettext.translation("django", localedir=LOCALE_DIR, languages=["de"])
    monkeypatch.setattr(translation._trans, "gettext", like_trans_real(catalog.gettext))


def render_page(template_name, context=None):
    engine = Engine(
        loaders=[
            ("django.template.loaders.locmem.Loader", {"cast/bootstrap5/base.html": STUB_BASE}),
            ("django.template.loaders.filesystem.Loader", [ROOT / "cast_bootstrap5" / "templates"]),
        ],
        libraries={"i18n": "django.templatetags.i18n"},
    )
    rendered = engine.get_template(f"cast/bootstrap5/{template_name}").render(Context(context or {}))
    return BeautifulSoup(rendered, "html.parser")


@pytest.mark.parametrize("template_name", ERROR_PAGES)
def test_error_pages_have_exactly_one_noindex(template_name):
    soup = render_page(template_name)

    robots = soup.find_all("meta", attrs={"name": "robots"})
    assert [meta["content"] for meta in robots] == ["noindex, nofollow"]
    assert soup.title.get_text(strip=True)
    assert soup.h1.get_text(strip=True)


@pytest.mark.parametrize(
    "template_name, title, heading",
    [
        ("400.html", "Ungültige Anfrage", "Ungültige Anfrage!"),
        ("403.html", "Zugriff verweigert", "Zugriff verweigert!"),
        ("403_csrf.html", "Verboten (403)", "Verboten (403)"),
        ("404.html", "Seite nicht gefunden", "Seite nicht gefunden"),
        ("500.html", "Serverfehler", "Hoppla! Fehler 500"),
    ],
)
def test_german_error_pages_are_translated(german, template_name, title, heading):
    soup = render_page(template_name)

    assert soup.title.get_text(strip=True) == title
    assert soup.h1.get_text(strip=True) == heading
    assert soup.p.get_text(strip=True)
    assert not ERROR_TEXTS_EN & set(soup.stripped_strings)


def test_german_404_page_body_is_translated(german):
    soup = render_page("404.html")

    assert soup.p.get_text(strip=True) == "Diese Seite gibt es nicht."


@pytest.mark.parametrize(
    "template_name, context",
    [
        ("transcript.html", {"transcript": {"transcripts": []}, "episode": None}),
        ("feed_detail.html", {"is_podcast": False}),
    ],
)
@pytest.mark.parametrize("noindex", [True, False])
def test_transcript_and_feed_detail_follow_blog_noindex(template_name, context, noindex):
    blog = SimpleNamespace(noindex=noindex, title="Blog")
    soup = render_page(template_name, {**context, "blog": blog})

    robots = [meta["content"] for meta in soup.find_all("meta", attrs={"name": "robots"})]
    assert robots == (["noindex"] if noindex else [])
    # The theme's base meta block is kept.
    assert soup.find("meta", attrs={"charset": "utf-8"})


def test_transcript_without_blog_is_indexable():
    soup = render_page("transcript.html", {"transcript": {"transcripts": []}, "episode": None})

    assert not soup.find_all("meta", attrs={"name": "robots"})


def test_german_pagination_label_is_translated(german):
    engine = Engine(dirs=[ROOT / "cast_bootstrap5" / "templates"], libraries={"i18n": "django.templatetags.i18n"})
    rendered = engine.get_template("cast/bootstrap5/pagination.html").render(
        Context(
            {"is_paginated": True, "page_range": [1, 2], "page_number": 1, "has_next": True, "next_page_number": 2}
        )
    )
    soup = BeautifulSoup(rendered, "html.parser")

    assert soup.nav["aria-label"] == "Seitennavigation"
    assert soup.select_one(".page-control a").get_text(strip=True) == "Weiter"


def test_base_navigation_labels_are_translatable():
    template = (TEMPLATE_DIR / "base.html").read_text()

    assert "{% translate 'Toggle navigation' as toggle_nav_label %}{{ toggle_nav_label|force_escape }}" in template
    assert "{% translate 'Navbar layout preview' as nav_layout_label %}{{ nav_layout_label|force_escape }}" in template
    assert 'aria-label="Toggle navigation"' not in template


def test_german_navigation_labels_escape_quotes(monkeypatch):
    from django.utils import translation

    monkeypatch.setattr(translation._trans, "gettext", like_trans_real(lambda message: f'{message} "x"'))
    engine = Engine(dirs=[ROOT / "cast_bootstrap5" / "templates"], libraries={"i18n": "django.templatetags.i18n"})
    rendered = engine.get_template("cast/bootstrap5/pagination.html").render(
        Context({"is_paginated": True, "page_range": [1], "page_number": 1})
    )

    assert BeautifulSoup(rendered, "html.parser").nav["aria-label"] == 'Page navigation "x"'
