import ast
import gettext
from pathlib import Path

LOCALE_DIR = Path(__file__).parents[1] / "cast_bootstrap5" / "locale"
GERMAN = LOCALE_DIR / "de" / "LC_MESSAGES"


def read_po_translations(path):
    """Return {msgid: msgstr} for translated, non-fuzzy singular entries."""
    entries, current, field, fuzzy = {}, {}, None, False

    references = []

    def flush():
        msgid, msgstr = current.get("msgid"), current.get("msgstr")
        if msgid and (not references or any("/styleguide/" not in ref for ref in references)):
            assert msgstr and not fuzzy, f"Missing German translation for {msgid!r}: {references}"
        if msgid and msgstr and not fuzzy:
            entries[msgid] = msgstr

    for line in path.read_text(encoding="utf-8").splitlines() + [""]:
        if not line.strip():
            flush()
            references.clear()
            current, field, fuzzy = {}, None, False
        elif line.startswith("#:"):
            references.extend(line[2:].split())
        elif line.startswith("#,"):
            fuzzy = fuzzy or "fuzzy" in line
        elif line.startswith("#"):
            continue
        elif line.startswith('"'):
            current[field] += ast.literal_eval(line)
        else:
            field, value = line.split(" ", 1)
            assert field in ("msgid", "msgstr"), f"unsupported .po field {field!r}"
            current[field] = ast.literal_eval(value)
    return entries


def test_german_catalog_is_compiled_from_current_po():
    po = read_po_translations(GERMAN / "django.po")
    with (GERMAN / "django.mo").open("rb") as fp:
        compiled = gettext.GNUTranslations(fp)

    catalog = {key: value for key, value in compiled._catalog.items() if key}
    assert po
    assert catalog == po, "django.mo is stale: run `just messages` and commit the result"


def test_german_catalog_translates_theme_strings():
    german = gettext.translation("django", localedir=LOCALE_DIR, languages=["de"])

    assert german.gettext("Skip to content") == "Zum Inhalt springen"
    assert german.gettext("Transcript: %(title)s") == "Transkript: %(title)s"


def test_german_catalog_translates_error_pages_and_gallery():
    german = gettext.translation("django", localedir=LOCALE_DIR, languages=["de"])

    assert german.gettext("Page not found") == "Seite nicht gefunden"
    assert german.gettext("Ooops!!! 500") == "Hoppla! Fehler 500"
    assert german.gettext("Close") == "Schließen"
    assert german.gettext("Previous") == "Zurück"
    assert german.gettext("Open image: %(alt_text)s") == "Bild öffnen: %(alt_text)s"
    assert german.gettext("Page navigation") == "Seitennavigation"
    assert german.gettext("Toggle navigation") == "Navigation umschalten"


def test_german_catalog_translates_newsletter_heading():
    german = gettext.translation("django", localedir=LOCALE_DIR, languages=["de"])

    assert german.gettext("By email") == "Per E-Mail"


def test_home_links_and_gallery_placeholders():
    from bs4 import BeautifulSoup

    templates = LOCALE_DIR.parent / "templates" / "cast" / "bootstrap5"
    german = gettext.translation("django", localedir=LOCALE_DIR, languages=["de"])
    assert german.gettext("Home") == "Startseite"
    home_links = [line for line in (templates / "base.html").read_text().splitlines() if "{% url 'home' %}" in line]
    assert len(home_links) == 3
    assert all('{% translate "Home" %}' in link for link in home_links)
    for name in ("gallery.html", "gallery_htmx.html"):
        placeholder = BeautifulSoup((templates / name).read_text(), "html.parser").select_one("img.modal-image")
        assert placeholder["alt"] == ""
