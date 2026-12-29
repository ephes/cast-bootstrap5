import gettext
import json
import re
import sys
import tomllib
from base64 import b64encode
from datetime import UTC, datetime
from hashlib import sha256
from pathlib import Path
from types import SimpleNamespace

import cast
import pytest
from bs4 import BeautifulSoup
from django.conf import settings
from django.template import Context, Engine
from django.utils.safestring import mark_safe

from cast_bootstrap5.csp import COLOR_MODE_SCRIPT_HASH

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

    assert "{% if podcast_audio_url and social_cover_image_url %}" in template
    assert 'twitter_card="player" structured_data_type="PodcastEpisode"' in template
    assert '<meta name="twitter:player" content="{{ player_url }}">' in template
    assert '<meta name="twitter:player:stream" content="{{ podcast_audio_url }}">' in template
    assert '<meta property="og:audio" content="{{ podcast_audio_url }}">' in template
    assert "{% elif episode.podcast_audio %}" in template


def render_episode_social_block(*, has_audio, cover_url, stream=None):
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
            **({"podcast_audio_url": "https://example.com/audio.m4a"} if stream is None else stream),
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


@pytest.mark.parametrize(
    ("stream", "expected"),
    [
        ({"podcast_audio_url": "/only.mp3", "podcast_audio_mime_type": "audio/mpeg"}, "audio/mpeg"),
        ({"podcast_audio_url": "/episode.m4a", "podcast_audio_mime_type": "audio/mp4"}, "audio/mp4"),
        # django-cast 0.2.70 and older name only an M4A stream and no type.
        ({"podcast_audio_url": "/episode.m4a"}, "audio/mp4"),
    ],
)
def test_player_card_names_the_type_of_its_stream(stream, expected):
    rendered = render_episode_social_block(has_audio=True, cover_url="/cover.jpg", stream=stream)

    assert f'<meta name="twitter:player:stream" content="{stream["podcast_audio_url"]}">' in rendered
    assert f'<meta name="twitter:player:stream:content_type" content="{expected}">' in rendered


@pytest.mark.parametrize("cover_url", ["", "/cover.jpg"])
def test_link_preview_without_a_stream_has_no_audio_tags(cover_url):
    rendered = render_episode_social_block(has_audio=True, cover_url=cover_url, stream={})

    assert "twitter:player" not in rendered
    assert "og:audio" not in rendered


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


@pytest.mark.parametrize(
    ("home_route", "site", "expected"),
    [
        ("/start/", SimpleNamespace(root_page="/en/"), "/start/"),
        (None, SimpleNamespace(root_page="/en/"), "/en/"),
        (None, None, "/"),
    ],
)
def test_home_link_falls_back_to_the_site_root_page(monkeypatch, home_route, site, expected):
    from django.template import Library
    from django.urls import NoReverseMatch

    def reverse(name, *args, **kwargs):
        if name == "home" and home_route:
            return home_route
        raise NoReverseMatch(name)

    monkeypatch.setattr("django.urls.reverse", reverse)
    # Stand in for wagtailcore_tags, which needs the full app setup.
    wagtail = Library()
    wagtail.simple_tag(lambda: site, name="wagtail_site")
    wagtail.simple_tag(lambda page, fallback=None: page or fallback, name="pageurl")
    engine = Engine(libraries={"i18n": "django.templatetags.i18n"})
    engine.template_libraries["wagtailcore_tags"] = wagtail
    source = (TEMPLATE_DIR / "base.html").read_text()
    assert source.count("{% url 'home'") == 1
    start = source.index("{% url 'home' as home_url %}")
    end = source.index("{% with nav_layout=")
    link = re.search(r'<a class="nav-link" href="[^"]*home[^"]*">.*?</a>', source).group()
    html = engine.from_string("{% load i18n wagtailcore_tags %}" + source[start:end] + link).render(Context())

    assert BeautifulSoup(html, "html.parser").a["href"] == expected


@pytest.mark.parametrize(("seo_title", "expected"), [("", "Synthetic blog"), ("Search title", "Search title")])
def test_blog_index_has_a_title(seo_title, expected):
    source = (TEMPLATE_DIR / "blog_list_of_posts.html").read_text()
    title = re.search(r"{% block title %}.*?{% endblock title %}", source)

    assert title is not None
    page = SimpleNamespace(title="Synthetic blog", seo_title=seo_title)
    assert Engine().from_string(title.group()).render(Context({"page": page})) == expected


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


def test_color_mode_is_the_only_inline_script_and_matches_the_published_hash():
    engine = Engine(dirs=[ROOT / "cast_bootstrap5" / "templates"])
    inline = {}
    for path in TEMPLATE_DIR.rglob("*.html"):
        for script in re.findall(
            r"<script\b(?![^>]*\b(?:src=|application/))[^>]*>.*?</script>", path.read_text(), re.S
        ):
            inline[path.name] = script
    assert list(inline) == ["base.html"]

    # `{% include "./…" %}` needs the name of the including template.
    source = inline["base.html"].replace('"./', '"cast/bootstrap5/')
    script = re.search(r">(.*)</script>", engine.from_string(source).render(Context()), re.S).group(1)
    assert "localStorage.getItem('cast-theme')" in script
    digest = b64encode(sha256(script.encode()).digest()).decode()
    assert COLOR_MODE_SCRIPT_HASH == f"'sha256-{digest}'"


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
    '{% block meta %}<meta charset="utf-8">{% endblock meta %}'
    "{% block additionalheaders %}{% endblock additionalheaders %}</head>"
    "<body>{% block content %}{% endblock content %}</body></html>"
)
NEWSLETTER_TAG_MODULE = "cast.templatetags.cast_newsletter"
NEWSLETTER_MAIL_MODULE = "cast.newsletter.mail"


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


@pytest.fixture(autouse=True)
def newsletter_tag(monkeypatch):
    """Stand in for django-cast's signup form tag, which needs the full app setup.

    Without a newsletter it renders nothing; tests set ``form`` (and ``language``,
    the newsletter's) to switch it on. ``enabled`` overrides whether the
    newsletter site lookup finds an enabled newsletter.
    """
    from cast_bootstrap5.templatetags import cast_bootstrap5_newsletter

    fake = SimpleNamespace(form="", language="en", enabled=None, calls=[])
    form_templates = {"cast/newsletter/en/form.html", "cast/newsletter/de/form.html"}

    def newsletter_signup_form(context, blog=None):
        fake.calls.append(blog or context.get("blog"))
        return fake.form

    def enabled_newsletter_site_for(blog):
        enabled = bool(fake.form) if fake.enabled is None else fake.enabled
        return SimpleNamespace(language=fake.language) if enabled else None

    def newsletter_template_names(language, name):
        return [f"cast/newsletter/{language}/{name}", f"cast/newsletter/en/{name}"]

    def select_template(names):
        name = next(name for name in names if name in form_templates)
        return SimpleNamespace(origin=SimpleNamespace(template_name=name))

    monkeypatch.setattr(cast_bootstrap5_newsletter, "select_template", select_template)

    monkeypatch.setitem(
        sys.modules, NEWSLETTER_TAG_MODULE, SimpleNamespace(newsletter_signup_form=newsletter_signup_form)
    )
    monkeypatch.setitem(
        sys.modules,
        NEWSLETTER_MAIL_MODULE,
        SimpleNamespace(
            enabled_newsletter_site_for=enabled_newsletter_site_for,
            newsletter_template_names=newsletter_template_names,
        ),
    )
    return fake


def render_page(template_name, context=None):
    return render_template(f"cast/bootstrap5/{template_name}", context)


def render_template(template_name, context=None):
    engine = Engine(
        loaders=[
            ("django.template.loaders.locmem.Loader", {"cast/bootstrap5/base.html": STUB_BASE}),
            (
                "django.template.loaders.filesystem.Loader",
                [ROOT / "cast_bootstrap5" / "templates", DJANGO_CAST_TEMPLATE_DIR],
            ),
        ],
        libraries={
            "i18n": "django.templatetags.i18n",
            "cast_bootstrap5_newsletter": "cast_bootstrap5.templatetags.cast_bootstrap5_newsletter",
        },
    )
    rendered = engine.get_template(template_name).render(Context(context or {}))
    return BeautifulSoup(rendered, "html.parser")


def test_german_post_sharing_and_byline(german):
    engine = Engine(libraries={"i18n": "django.templatetags.i18n"})
    page = {"title": "Ein Beitrag"}
    source = (TEMPLATE_DIR / "post.html").read_text()
    sharing = source[source.index("{% with share_url=") : source.index("{% endwith %}") + len("{% endwith %}")]
    context = Context({"page": page, "absolute_page_url": "/beitrag/"})
    html = engine.from_string("{% load i18n %}" + sharing).render(context)
    soup = BeautifulSoup(html, "html.parser")
    assert soup.nav["aria-label"] == "Diesen Beitrag teilen"
    # share-links.ts handles only links inside this element.
    assert soup.nav.has_attr("data-cast-share")
    assert soup.select_one("[data-cast-share-fediverse]")["data-label-instance"].startswith(
        "Mastodon-Instanz eingeben"
    )
    copy_link = soup.select_one("[data-cast-copy-link]")
    assert copy_link["aria-label"] == "Link kopieren"
    assert copy_link["data-label-copied"] == "Link kopiert"
    assert soup.select_one(".return-to-blog").get_text(strip=True) == "Zurück zum Blog"

    source = (TEMPLATE_DIR / "post_body.html").read_text()
    meta = source[source.index('<div class="post-card-meta">') : source.index("</header>")]
    template = engine.from_string(meta)
    soup = BeautifulSoup(template.render(context), "html.parser")
    assert soup.select_one(".author") is None
    assert "," not in soup.get_text()
    page["owner"] = {"username": "anna"}
    soup = BeautifulSoup(template.render(context), "html.parser")
    assert soup.select_one(".author").get_text() == "Anna"
    assert soup.a.get_text().endswith(",")


def test_german_search_modal(german):
    from django.template import Library

    engine = Engine(dirs=[TEMPLATE_DIR], libraries={"i18n": "django.templatetags.i18n"})
    # Render the theme around the form fields supplied by django-cast.
    crispy = Library()
    crispy.filter("as_crispy_field", lambda field: field)
    engine.template_libraries["crispy_forms_tags"] = crispy
    context = Context({"filterset": {"form": {"search": "", "fields": ["date_facets"]}}})
    soup = BeautifulSoup(engine.get_template("_search_modal.html").render(context), "html.parser")
    modal = soup.find("cast-search-modal")
    assert modal["data-label-filters-updated"] == "Filter aktualisiert."
    assert modal["data-cast-suggestion-many"] == "{count} Vorschläge verfügbar."
    assert modal.select_one("[role=dialog]")["aria-label"] == "Beiträge suchen und filtern"
    assert modal.summary.get_text(strip=True) == "Datum"
    assert modal.select_one("[type=submit]").get_text(strip=True) == "Suche"


def test_search_modal_facet_groups_are_named_by_their_summary():
    from django.template import Library

    engine = Engine(dirs=[TEMPLATE_DIR], libraries={"i18n": "django.templatetags.i18n"})
    crispy = Library()
    crispy.filter("as_crispy_field", lambda field: field)
    engine.template_libraries["crispy_forms_tags"] = crispy
    names = {"date_facets": "Date", "tag_facets": "Tags", "category_facets": "Categories"}
    context = Context({"filterset": {"form": {"fields": list(names)}}, "page": {"pk": 7}})
    soup = BeautifulSoup(engine.get_template("_search_modal.html").render(context), "html.parser")

    groups = {group["data-cast-facet-group"]: group for group in soup.select("[data-cast-facet-group]")}
    assert groups.keys() == names.keys()
    for name, label in names.items():
        group = groups[name]
        assert group.get("role") == "group"
        # The widget is a div with links, so a label element could not name it.
        named_by = soup.find_all(id=group["aria-labelledby"])
        assert len(named_by) == 1
        assert named_by[0].get_text(strip=True) == label
        # Exclude the disclosure arrow generated by summary::after.
        assert named_by[0].parent is group.find_parent("details").summary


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


def test_feed_detail_lists_podcast_feeds_only_when_there_are_some():
    # django-cast leaves out formats without an episode, so a new podcast has no feed to list.
    context = {"is_podcast": True, "blog": SimpleNamespace(noindex=False, title="Blog")}
    feed = {"format_label": "MP3", "rss_url": "/feed/mp3/rss.xml", "atom_url": "/feed/mp3/atom.xml"}

    soup = render_page("feed_detail.html", {**context, "podcast_feeds": [feed]})
    assert [link["href"] for link in soup.select("table a")] == ["/feed/mp3/rss.xml", "/feed/mp3/atom.xml"]
    assert "Podcast Feeds" in [heading.get_text() for heading in soup.find_all("h2")]

    soup = render_page("feed_detail.html", {**context, "podcast_feeds": []})
    assert not soup.find("table")
    assert "Podcast Feeds" not in [heading.get_text() for heading in soup.find_all("h2")]


def test_transcript_without_blog_is_indexable():
    soup = render_page("transcript.html", {"transcript": {"transcripts": []}, "episode": None})

    assert not soup.find_all("meta", attrs={"name": "robots"})


def render_post_list(template_name, posts, all_posts):
    """Render the list part of a template with stand-ins for posts and their filterset."""
    source = (TEMPLATE_DIR / template_name).read_text()
    post_list = source[source.index('<div class="post-list">') : source.index("<footer>")]
    engine = Engine(
        loaders=[
            (
                "django.template.loaders.locmem.Loader",
                {"cast/bootstrap5/list.html": post_list, "cast/bootstrap5/post_body.html": "<article></article>"},
            ),
            ("django.template.loaders.filesystem.Loader", [ROOT / "cast_bootstrap5" / "templates"]),
        ],
        libraries={"i18n": "django.templatetags.i18n"},
    )
    filterset = {"queryset": SimpleNamespace(exists=lambda: bool(all_posts))}
    rendered = engine.get_template("cast/bootstrap5/list.html").render(
        Context({"posts": posts, "filterset": filterset})
    )
    return BeautifulSoup(rendered, "html.parser")


# The page and the part that HTMX paging swaps in.
POST_LIST_TEMPLATES = ("blog_list_of_posts.html", "_list_of_posts_and_paging_controls.html")


@pytest.mark.parametrize("template_name", POST_LIST_TEMPLATES)
@pytest.mark.parametrize(
    ("all_posts", "message"),
    [(["post"], "No posts match the current filter combination."), ([], "No posts yet.")],
)
def test_empty_post_list_says_why(template_name, all_posts, message):
    soup = render_post_list(template_name, [], all_posts)

    assert soup.get_text(" ", strip=True) == message


@pytest.mark.parametrize("template_name", POST_LIST_TEMPLATES)
@pytest.mark.parametrize(
    ("all_posts", "message"),
    [(["post"], "Keine Beiträge entsprechen den gewählten Filtern."), ([], "Noch keine Beiträge.")],
)
def test_german_empty_post_list_says_why(german, template_name, all_posts, message):
    soup = render_post_list(template_name, [], all_posts)

    assert soup.get_text(" ", strip=True) == message


@pytest.mark.parametrize("template_name", POST_LIST_TEMPLATES)
def test_post_list_with_posts_has_no_empty_message(template_name):
    soup = render_post_list(template_name, ["post"], ["post"])

    assert len(soup.select("article")) == 1
    assert soup.get_text(strip=True) == ""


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


NEWSLETTER_SHELL = "cast/bootstrap5/newsletter/base.html"


def newsletter_form_stub(value=""):
    return SimpleNamespace(email=SimpleNamespace(value=lambda: value, errors=[]))


@pytest.mark.skipif(
    not (DJANGO_CAST_TEMPLATE_DIR / "cast" / "newsletter").is_dir(), reason="django-cast < 0.2.71 has no newsletter"
)
@pytest.mark.parametrize("language, title", [("en", "Newsletter – Blog"), ("de", "Newsletter – Blog")])
def test_newsletter_pages_render_in_the_theme_shell(language, title):
    # django-cast renders its own page templates, which extend the shell it selects.
    soup = render_template(
        f"cast/newsletter/{language}/subscribe.html",
        {
            "newsletter_base_template": NEWSLETTER_SHELL,
            "blog": SimpleNamespace(title="Blog", is_podcast=False, noindex=False),
            "form": newsletter_form_stub(),
            "newsletter_form_template": f"cast/newsletter/{language}/form.html",
            "subscribe_url": "/newsletter/blog/",
        },
    )

    robots = [meta["content"] for meta in soup.find_all("meta", attrs={"name": "robots"})]
    assert robots == ["noindex"]
    assert soup.title.get_text(strip=True) == title
    wrapper = soup.select_one("div.cast-reading.cast-newsletter")
    assert wrapper.h1.get_text(strip=True) == title
    assert wrapper.select_one("form.cast-newsletter-form")["action"] == "/newsletter/blog/"
    # The theme's base meta block is kept.
    assert soup.find("meta", attrs={"charset": "utf-8"})


def test_newsletter_shell_keeps_the_theme_navigation_and_skip_link():
    # base.html needs the full django-cast app setup; the shell must extend it and
    # leave the blocks with the skip link and the navbar alone.
    shell = (TEMPLATE_DIR / "newsletter" / "base.html").read_text()
    base = (TEMPLATE_DIR / "base.html").read_text()

    assert shell.startswith('{% extends "cast/bootstrap5/base.html" %}')
    assert set(re.findall(r"{% block (\w+) %}", shell)) == {
        "title",
        "newsletter_title",
        "additionalheaders",
        "content",
        "newsletter_content",
    }
    assert "skip-link" in base and 'class="navbar' in base
    assert "robots" not in base


SIGNUP_FORM = '<form class="cast-newsletter-form" method="post" action="/newsletter/blog/"></form>'


@pytest.mark.parametrize("is_podcast", [True, False])
def test_feed_detail_shows_newsletter_signup_when_enabled(newsletter_tag, is_podcast):
    newsletter_tag.form = mark_safe(SIGNUP_FORM)
    blog = SimpleNamespace(noindex=False, title="Blog")
    soup = render_page("feed_detail.html", {"is_podcast": is_podcast, "blog": blog, "podcast_feeds": []})

    section = soup.select_one("section.cast-newsletter-section")
    assert section["aria-labelledby"] == "cast-newsletter-heading"
    assert section.h2["id"] == "cast-newsletter-heading"
    assert section.h2.get_text(strip=True) == "By email"
    assert section.select_one("form.cast-newsletter-form")["action"] == "/newsletter/blog/"
    assert newsletter_tag.calls == [blog]


@pytest.mark.parametrize("newsletter_language, form_language", [("de", "de"), ("en", "en"), ("fr", "en")])
def test_feed_detail_newsletter_form_carries_its_language(newsletter_tag, newsletter_language, form_language):
    # Without a French form template django-cast renders the English one.
    newsletter_tag.form = mark_safe(SIGNUP_FORM)
    newsletter_tag.language = newsletter_language
    soup = render_page("feed_detail.html", {"is_podcast": False, "blog": SimpleNamespace(noindex=False, title="Blog")})

    assert soup.select_one(".cast-newsletter-section form.cast-newsletter-form").parent["lang"] == form_language


def test_feed_detail_has_no_newsletter_section_while_newsletter_is_off(newsletter_tag):
    soup = render_page("feed_detail.html", {"is_podcast": False, "blog": SimpleNamespace(noindex=False, title="Blog")})

    assert not soup.select(".cast-newsletter-section, .cast-newsletter-form")


def test_feed_detail_newsletter_switched_off_while_rendering(newsletter_tag):
    # The newsletter was enabled for the theme's lookup, then django-cast's tag no longer renders a form.
    newsletter_tag.enabled = True
    soup = render_page("feed_detail.html", {"is_podcast": False, "blog": SimpleNamespace(noindex=False, title="Blog")})

    assert len(newsletter_tag.calls) == 1
    assert not soup.select(".cast-newsletter-section")


def test_feed_detail_without_django_cast_newsletter_support(monkeypatch):
    # django-cast < 0.2.71 has no cast_newsletter tag library.
    monkeypatch.setitem(sys.modules, NEWSLETTER_TAG_MODULE, None)
    soup = render_page("feed_detail.html", {"is_podcast": False, "blog": SimpleNamespace(noindex=False, title="Blog")})

    assert soup.h1.get_text(strip=True) == "Feeds – Blog"
    assert not soup.select(".cast-newsletter-section")


class BrokenTagLibraryFinder:
    """Import the tag library as if one of its own imports were missing."""

    def find_spec(self, name, path=None, target=None):
        if name == NEWSLETTER_TAG_MODULE:
            raise ModuleNotFoundError("No module named 'cast.newsletter.mail'", name="cast.newsletter.mail")
        return None


def test_newsletter_tag_does_not_hide_other_import_errors(monkeypatch):
    from cast_bootstrap5.templatetags.cast_bootstrap5_newsletter import bootstrap5_newsletter_signup_form

    monkeypatch.delitem(sys.modules, NEWSLETTER_TAG_MODULE)
    monkeypatch.setattr(sys, "meta_path", [BrokenTagLibraryFinder(), *sys.meta_path])

    with pytest.raises(ModuleNotFoundError) as error:
        bootstrap5_newsletter_signup_form(Context({}))
    assert error.value.name == "cast.newsletter.mail"


def test_german_newsletter_heading_is_translated(german, newsletter_tag):
    newsletter_tag.form = mark_safe(SIGNUP_FORM)
    soup = render_page("feed_detail.html", {"is_podcast": False, "blog": SimpleNamespace(noindex=False, title="Blog")})

    assert soup.select_one(".cast-newsletter-section h2").get_text(strip=True) == "Per E-Mail"


@pytest.mark.parametrize("nonce_kind", ["string", "django_lazy", "absent", "empty"])
def test_theme_inline_scripts_render_the_request_nonce(nonce_kind):
    # Django 6.0+ ships the CSP context processor; older supported versions get the nonce elsewhere.
    lazy_nonce = pytest.importorskip("django.utils.csp").LazyNonce if nonce_kind == "django_lazy" else None
    engine = Engine()
    inline_templates = set()
    for path in TEMPLATE_DIR.rglob("*.html"):
        for opening in re.findall(r"<script\b[^>]*>", path.read_text(), re.IGNORECASE):
            if re.search(r"\bsrc=", opening):
                continue
            # Django's context processor supplies an unevaluated LazyNonce, which is falsy until read.
            nonce = {"string": "request-123", "empty": ""}.get(nonce_kind) if lazy_nonce is None else lazy_nonce()
            context = {} if nonce_kind == "absent" else {"csp_nonce": nonce}
            rendered = engine.from_string(opening).render(Context(context))
            script = BeautifulSoup(rendered, "html.parser").script
            if script.get("type") == "application/ld+json":
                continue
            if nonce_kind in {"absent", "empty"}:
                assert not script.has_attr("nonce"), path
            else:
                assert script.get("nonce") == str(nonce), path
                assert script["nonce"], path
            inline_templates.add(path.name)
    assert inline_templates == {"base.html"}


@pytest.mark.parametrize(
    "fields,expected",
    [
        ({"teaser": 'One <two> & "three"', "search_description": "Older"}, 'One <two> & "three"'),
        ({"search_description": "<p>Search</p>"}, "Search"),
        ({}, "Title"),
    ],
)
def test_base_page_description(fields, expected):
    base = (TEMPLATE_DIR / "base.html").read_text()
    block = base[base.index("{% block meta %}") : base.index("{% endblock meta %}") + len("{% endblock meta %}")]
    rendered = Engine().from_string(block).render(Context({"page": {"title": "Title", **fields}}))
    assert BeautifulSoup(rendered, "html.parser").select_one('meta[name="description"]')["content"] == expected


@pytest.mark.parametrize("available", [True, False])
def test_feed_alternates_follow_installed_core_tag(available):
    from django.template import Library

    engine = Engine(libraries={"cast_bootstrap5_feeds": "cast_bootstrap5.templatetags.cast_bootstrap5_feeds"})
    extras = Library()
    if available:

        @extras.simple_tag(takes_context=True)
        def cast_feed_alternates(context):
            return context["feed"]

    engine.template_libraries["cast_extras"] = extras
    base = (TEMPLATE_DIR / "base.html").read_text()
    loads = next(line for line in base.splitlines() if "load cast_extras" in line)
    head = base.split("<head>")[1].split("</head>")[0]
    block = head.split("{% block additionalheaders %}")[1].split("{% endblock additionalheaders %}")[0]
    rendered = engine.from_string(loads + block).render(Context({"feed": mark_safe('<link rel="alternate">')}))
    assert rendered.strip() == ('<link rel="alternate">' if available else "")
