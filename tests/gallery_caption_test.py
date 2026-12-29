import gettext
import re
from pathlib import Path
from types import SimpleNamespace
from unittest.mock import patch
from urllib.parse import parse_qs, urlsplit

import pytest
from bs4 import BeautifulSoup
from django.conf import settings
from django.template import Context, Engine

from cast_bootstrap5.templatetags.cast_bootstrap5_gallery import bootstrap5_gallery_id

if not settings.configured:
    settings.configure(USE_I18N=False, USE_TZ=True)

TEMPLATES = Path(__file__).parents[1] / "cast_bootstrap5" / "templates"
LOCALE_DIR = Path(__file__).parents[1] / "cast_bootstrap5" / "locale"
LIBRARIES = {
    "i18n": "django.templatetags.i18n",
    "cast_bootstrap5_gallery": "cast_bootstrap5.templatetags.cast_bootstrap5_gallery",
}
# Signed tokens can contain characters that must be URL-encoded.
GALLERY_TOKEN = "7,3:abc+/="
MISSING = object()


def render_gallery(template_name, *, captions=None, string_if_invalid="", block=None):
    image_pks = [7, 3, 7] if captions is not None and len(captions) == 3 else [7, 7]
    rendition = {"src": {"jpeg": "/full.jpg"}, "srcset": {}, "width": 200, "height": 100}
    image = SimpleNamespace(pk=7, default_alt_text="Alt text", modal=rendition, thumbnail=rendition)
    other = SimpleNamespace(pk=3, default_alt_text="Other image", modal=rendition, thumbnail=rendition)
    images = [image if pk == 7 else other for pk in image_pks]
    context = {
        "images": images,
        "image_pks": ",".join(map(str, image_pks)),
        "gallery_token": GALLERY_TOKEN,
    }
    if block is not MISSING:
        context["block"] = {"id": "example"} if block is None else block
    if captions is not None:
        context["gallery_entries"] = [
            {"image": current, "caption": caption} for current, caption in zip(images, captions)
        ]
    image.caption = "Global caption must not leak"
    image.image = "Global image attribute must not replace the legacy image"
    engine = Engine(dirs=[TEMPLATES], string_if_invalid=string_if_invalid, libraries=LIBRARIES)
    with patch("django.urls.reverse", return_value="/gallery/modal/"):
        rendered = engine.get_template(f"cast/bootstrap5/{template_name}").render(Context(context))
    assert image.caption == "Global caption must not leak"
    return BeautifulSoup(rendered, "html.parser")


@pytest.mark.parametrize("template_name", ["gallery.html", "gallery_htmx.html"])
@pytest.mark.parametrize("captions", [None, ["", ""]])
@pytest.mark.parametrize("string_if_invalid", ["", "INVALID"])
def test_legacy_and_empty_captions_preserve_gallery_links(template_name, captions, string_if_invalid):
    soup = render_gallery(template_name, captions=captions, string_if_invalid=string_if_invalid)
    links = soup.select(".cast-gallery-container > a.cast-image-gallery-thumbnail")
    assert len(links) == 2
    assert all(link["href"] == "/full.jpg" for link in links)
    assert not soup.select("figure, figcaption")
    assert links[0].img["data-next"] == "img-example-1"
    assert links[1].img["data-prev"] == "img-example-0"
    assert links[1].img["data-next"] == "false"
    if template_name == "gallery_htmx.html":
        assert "current_image_index=1" in links[1]["data-hx-get"]


@pytest.mark.parametrize("template_name", ["gallery.html", "gallery_htmx.html"])
def test_duplicate_image_has_distinct_escaped_captions(template_name):
    captions = ['First <script>alert("x")</script>', "Second & different"]
    soup = render_gallery(template_name, captions=captions)
    links = soup.select(".cast-gallery-container > a.cast-image-gallery-thumbnail")
    assert [link.figcaption.get_text() for link in links] == captions
    assert all(link.figure.picture.img for link in links)
    assert all(link["aria-describedby"] == link.figcaption["id"] for link in links)
    assert not soup.select("script")
    assert links[0].img["id"] == "img-example-0"
    assert links[1].img["id"] == "img-example-1"
    assert links[0].img["src"] == links[1].img["src"]


def test_htmx_indices_select_matching_image_pks_including_duplicates():
    soup = render_gallery("gallery_htmx.html", captions=["First image", "Different image", "First reused"])
    for index, link in enumerate(soup.select(".cast-gallery-container > a")):
        query = parse_qs(urlsplit(link["data-hx-get"]).query)
        ids = query["image_pks"][0].split(",")
        assert ids == ["7", "3", "7"]
        assert int(query["current_image_index"][0]) == index
        assert query["gallery_token"] == [GALLERY_TOKEN]
        selected_pk = int(ids[int(query["current_image_index"][0])])
        assert link.img["alt"] == ("Other image" if selected_pk == 3 else "Alt text")


@pytest.mark.parametrize("template_name", ["gallery.html", "gallery_htmx.html"])
@pytest.mark.parametrize("block", [{"id": None}, {"id": ""}, {}, MISSING], ids=["none", "empty", "no-id", "no-block"])
@pytest.mark.parametrize("string_if_invalid", ["", "INVALID"])
def test_galleries_without_block_id_get_distinct_ids(template_name, block, string_if_invalid):
    # Blocks saved without an id rendered imageGalleryModal-None in every gallery on the page.
    galleries = [
        str(
            render_gallery(
                template_name, captions=["", f"Gallery {index}"], block=block, string_if_invalid=string_if_invalid
            )
        )
        for index in range(3)
    ]
    page = BeautifulSoup("".join(galleries), "html.parser")
    ids = [tag["id"] for tag in page.select("[id]")]
    assert len(ids) == len(set(ids))
    containers = page.select(".cast-gallery-container")
    assert len(containers) == 3
    for container in containers:
        modal = container.select_one(".modal")
        gallery_id = modal["id"].removeprefix("imageGalleryModal-")
        # django-cast's gallery modal view only accepts block ids of this shape.
        assert re.fullmatch(r"[A-Za-z0-9_-]{1,64}", gallery_id)
        assert modal["aria-labelledby"] == f"galleryModalLabel-{gallery_id}"
        links = container.select(":scope > a")
        assert [link.img["id"] for link in links] == [f"img-{gallery_id}-0", f"img-{gallery_id}-1"]
        assert links[0].img["data-next"] == f"img-{gallery_id}-1"
        assert all(link["data-bs-target"] == f"#{modal['id']}" for link in links)
        if template_name == "gallery_htmx.html":
            assert all(link["data-hx-target"] == f"#{modal['id']}" for link in links)
            assert all(parse_qs(urlsplit(link["data-hx-get"]).query)["block_id"] == [gallery_id] for link in links)
        else:
            assert container.parent["id"] == f"gallery-{gallery_id}"


@pytest.mark.parametrize("template_name", ["gallery.html", "gallery_htmx.html"])
def test_gallery_without_block_id_keeps_its_id_between_renderings(template_name):
    # Cached and freshly rendered pages must agree, so the fallback is not random.
    first, second = (render_gallery(template_name, block={"id": None}).select_one(".modal")["id"] for _ in range(2))
    assert first == second


@pytest.mark.parametrize("template_name", ["gallery.html", "gallery_htmx.html"])
def test_identical_galleries_without_block_id_in_a_body_loop_target_their_own_modal(template_name):
    # post_body.html renders each content block inside nested {% for %} loops.
    rendition = {"src": {"jpeg": "/full.jpg"}, "srcset": {}, "width": 200, "height": 100}
    image = SimpleNamespace(pk=7, default_alt_text="Alt text", modal=rendition, thumbnail=rendition)
    engine = Engine(dirs=[TEMPLATES], libraries=LIBRARIES)
    body = engine.from_string(
        "{% for section in sections %}{% for block in section %}"
        f'{{% include "cast/bootstrap5/{template_name}" %}}'
        "{% endfor %}{% endfor %}"
    )
    context = {"sections": [[{"id": None}, {"id": None}], [{"id": None}]], "images": [image], "image_pks": "7"}
    with patch("django.urls.reverse", return_value="/gallery/modal/"):
        rendered = body.render(Context(context))
        assert body.render(Context(context)) == rendered
    page = BeautifulSoup(rendered, "html.parser")
    modals = page.select(".modal")
    assert len({modal["id"] for modal in modals}) == 3
    for container, modal in zip(page.select(".cast-gallery-container"), modals):
        links = container.select(":scope > a")
        targets = {link.get(attr) for link in links for attr in ("data-bs-target", "data-hx-target")}
        assert targets - {None} == {f"#{modal['id']}"}


@pytest.mark.parametrize(
    "block",
    [None, {"id": None}, {"id": ""}, {"id": 7}, {"id": "a" * 65}, {"id": 'x" onclick="alert(1)'}, "INVALID"],
)
def test_gallery_id_replaces_ids_the_modal_view_would_reject(block):
    context = Context({"image_pks": "7,3", "gallery_entries": [{"caption": ""}, {"caption": "Second"}]})
    gallery_id = bootstrap5_gallery_id(context, block)
    assert re.fullmatch(r"auto-[0-9a-f]{16}", gallery_id)
    assert bootstrap5_gallery_id(context, block) == gallery_id
    assert bootstrap5_gallery_id(Context({"image_pks": "7,4"}), block) != gallery_id
    assert (
        bootstrap5_gallery_id(Context({"image_pks": "7,3", "gallery_entries": [{"caption": "Other"}]}), block)
        != gallery_id
    )


@pytest.mark.parametrize(
    "make_block", [lambda block_id: {"id": block_id}, lambda block_id: SimpleNamespace(id=block_id)]
)
def test_gallery_id_keeps_streamfield_block_ids(make_block):
    block_id = "0b8f6a3e-3f0e-4c55-9a59-0f7f4a8c2d11"
    assert bootstrap5_gallery_id(Context(), make_block(block_id)) == block_id


@pytest.mark.parametrize("block", [{"id": "example"}, {"id": None}, MISSING], ids=["id", "none", "no-block"])
@pytest.mark.parametrize("string_if_invalid", ["", "INVALID"])
def test_thumbnail_partial_matches_older_overrides(block, string_if_invalid):
    # An overridden gallery.html that predates gallery_id still includes the shipped partial.
    rendition = {"src": {"jpeg": "/full.jpg"}, "srcset": {}, "width": 200, "height": 100}
    image = SimpleNamespace(pk=7, default_alt_text="Alt text", modal=rendition, thumbnail=rendition)
    engine = Engine(dirs=[TEMPLATES], libraries=LIBRARIES, string_if_invalid=string_if_invalid)
    override = engine.from_string(
        '{% for entry in images %}{% include "cast/bootstrap5/gallery_thumbnail.html" with image=entry caption="" %}'
        '{% endfor %}<div class="modal" id="imageGalleryModal-{{ block.id }}"></div>'
    )
    context = {"images": [image]} if block is MISSING else {"images": [image], "block": block}
    soup = BeautifulSoup(override.render(Context(context)), "html.parser")
    modal_id = soup.select_one(".modal")["id"]
    assert soup.a["data-bs-target"] == f"#{modal_id}"
    assert soup.img["id"] == f"img-{modal_id.removeprefix('imageGalleryModal-')}-0"


def render_gallery_modal():
    rendition = {"src": {"jpeg": "/full.jpg"}, "srcset": {}, "width": 200, "height": 100}
    image = SimpleNamespace(pk=7, default_alt_text="Alt text", modal=rendition, gallery_index=1)
    neighbour = SimpleNamespace(pk=3, default_alt_text="Other", modal=rendition, gallery_index=0)
    context = {
        "current_image": image,
        "prev_image": neighbour,
        "next_image": SimpleNamespace(pk=5, default_alt_text="Next", modal=rendition, gallery_index=2),
        "image_pks": "3,7,5",
        "block_id": "example",
        "gallery_token": GALLERY_TOKEN,
    }
    engine = Engine(dirs=[TEMPLATES], libraries=LIBRARIES)
    with patch("django.urls.reverse", return_value="/gallery/modal/"):
        rendered = engine.get_template("cast/bootstrap5/gallery_modal.html").render(Context(context))
    return BeautifulSoup(rendered, "html.parser")


def test_modal_navigation_carries_the_signed_gallery_token():
    soup = render_gallery_modal()

    for button_id, index in [("data-prev", "0"), ("data-next", "2")]:
        query = parse_qs(urlsplit(soup.find(id=button_id)["data-hx-get"]).query)
        assert query == {
            "image_pks": ["3,7,5"],
            "current_image_index": [index],
            "block_id": ["example"],
            "gallery_token": [GALLERY_TOKEN],
        }


def test_modal_navigation_needs_no_script_evaluation():
    soup = render_gallery_modal()

    # htmx evaluates a [filter] as code. A CSP without 'unsafe-eval' blocks that,
    # and htmx then sends the request for every key.
    for button_id, key in [("data-prev", "ArrowLeft"), ("data-next", "ArrowRight")]:
        button = soup.find(id=button_id)
        assert button["data-hx-trigger"] == "click"
        assert button["data-cast-gallery-key"] == key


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


def test_gallery_labels_default_to_english():
    soup = render_gallery("gallery.html")
    links = soup.select(".cast-gallery-container > a.cast-image-gallery-thumbnail")
    assert links[0]["aria-label"] == "Open image: Alt text"
    assert soup.select_one("image-gallery-bs5")["data-label-previous"] == "Previous"
    modal = render_gallery_modal()
    assert modal.find(id="data-prev").get_text(strip=True) == "Previous"
    assert modal.select_one(".btn-close")["aria-label"] == "Close"


def test_german_gallery_modal_is_translated(german):
    soup = render_gallery_modal()

    assert soup.find(id="data-prev").get_text(strip=True) == "Zurück"
    assert soup.find(id="data-next").get_text(strip=True) == "Weiter"
    assert soup.select_one(".btn-close")["aria-label"] == "Schließen"


@pytest.mark.parametrize("template_name", ["gallery.html", "gallery_htmx.html"])
def test_german_gallery_is_translated(german, template_name):
    soup = render_gallery(template_name)

    assert soup.select_one(".sr-only").get_text() == "Bildergalerie"
    assert soup.select_one(".btn-close")["aria-label"] == "Schließen"
    assert soup.select_one(".modal-body a")["aria-label"] == "Bild in voller Größe öffnen"
    links = soup.select(".cast-gallery-container > a.cast-image-gallery-thumbnail")
    assert links[0]["aria-label"] == "Bild öffnen: Alt text"


def test_german_gallery_passes_translated_labels_to_the_script(german):
    gallery = render_gallery("gallery.html").select_one("image-gallery-bs5")

    # image-gallery-bs5.ts reads these for the controls it creates itself.
    assert gallery["data-label-previous"] == "Zurück"
    assert gallery["data-label-next"] == "Weiter"
    assert gallery["data-label-loading"] == "Bild wird geladen"
    assert gallery["data-label-load-error"] == "Das Bild konnte nicht geladen werden."
    assert gallery["data-label-retry"] == "Bild erneut laden"
    assert gallery["data-label-open-original"] == "Originalbild öffnen"


def test_german_gallery_modal_fragment_keeps_heading_and_full_size_label(german):
    # The HTMX response replaces the modal contents, so it carries the dialog's
    # aria-labelledby target and the full-size link label itself.
    soup = render_gallery_modal()

    assert soup.find(id="galleryModalLabel-example").get_text() == "Bildergalerie"
    assert soup.select_one(".modal-body a")["aria-label"] == "Bild in voller Größe öffnen"


@pytest.fixture
def quoting_catalog(monkeypatch):
    """A catalog whose translations contain markup-significant characters."""
    from django.utils import translation

    monkeypatch.setattr(translation._trans, "gettext", like_trans_real(lambda message: f'{message} "<&>"'))


def test_translated_attribute_values_are_escaped(quoting_catalog):
    soup = render_gallery("gallery.html")
    gallery = soup.select_one("image-gallery-bs5")

    assert gallery["data-label-previous"] == 'Previous "<&>"'
    assert gallery["data-label-open-original"] == 'Open original image "<&>"'
    assert soup.select_one(".btn-close")["aria-label"] == 'Close "<&>"'
    assert soup.select_one(".modal-body a")["aria-label"] == 'Open full-size image "<&>"'
    links = soup.select(".cast-gallery-container > a.cast-image-gallery-thumbnail")
    assert links[0]["aria-label"] == 'Open image: Alt text "<&>"'
    assert not soup.find(attrs={"<&>": True})
    modal = render_gallery_modal()
    assert modal.select_one(".btn-close")["aria-label"] == 'Close "<&>"'
    assert modal.select_one(".modal-body a")["aria-label"] == 'Open full-size image "<&>"'


def test_thumbnail_label_escapes_alt_text_once():
    rendition = {"src": {"jpeg": "/full.jpg"}, "srcset": {}, "width": 200, "height": 100}
    image = SimpleNamespace(pk=7, default_alt_text='Tom & "Jerry" <3', modal=rendition, thumbnail=rendition)
    engine = Engine(dirs=[TEMPLATES], libraries=LIBRARIES)
    rendered = engine.get_template("cast/bootstrap5/gallery.html").render(
        Context({"images": [image], "block": {"id": "example"}, "image_pks": "7", "gallery_token": GALLERY_TOKEN})
    )

    assert 'aria-label="Open image: Tom &amp; &quot;Jerry&quot; &lt;3"' in rendered
