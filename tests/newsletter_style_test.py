"""The newsletter buttons in the compiled cast.css keep WCAG AA contrast (4.5:1) in light and dark mode."""

import re
from pathlib import Path

import pytest

CSS = (
    Path(__file__).parents[1] / "cast_bootstrap5" / "static" / "cast_bootstrap5" / "css" / "bootstrap5" / "cast.css"
).read_text()
BUTTON = ":is(.cast-newsletter,.cast-newsletter-form) button[type=submit]"


def declarations(selector):
    """Merge the declarations of every rule with exactly this selector."""
    merged = {}
    for body in re.findall(r"(?:^|})" + re.escape(selector) + r"{([^}]*)}", CSS):
        for declaration in body.split(";"):
            name, _, value = declaration.partition(":")
            if name.strip():
                merged[name.strip()] = value.strip()
    assert merged, f"no rule for {selector}"
    return merged


def resolve(value, tokens):
    while match := re.fullmatch(r"var\((--[\w-]+)\)", value):
        value = tokens[match[1]]
    return value


def luminance(color):
    hex_digits = color.lstrip("#")
    if len(hex_digits) == 3:
        hex_digits = "".join(digit * 2 for digit in hex_digits)
    channels = [int(hex_digits[i : i + 2], 16) / 255 for i in (0, 2, 4)]
    r, g, b = (c / 12.92 if c <= 0.03928 else ((c + 0.055) / 1.055) ** 2.4 for c in channels)
    return 0.2126 * r + 0.7152 * g + 0.0722 * b


def contrast(first, second):
    lighter, darker = sorted([luminance(first), luminance(second)], reverse=True)
    return (lighter + 0.05) / (darker + 0.05)


LIGHT = declarations(":root")
DARK = {**LIGHT, **declarations("[data-bs-theme=dark]")}


@pytest.mark.parametrize(
    "tokens, rules",
    [
        (LIGHT, [BUTTON]),
        (LIGHT, [BUTTON, f"{BUTTON}:hover"]),
        (DARK, [BUTTON]),
        (DARK, [BUTTON, f"{BUTTON}:hover", f"[data-bs-theme=dark] {BUTTON}:hover"]),
    ],
    ids=["light", "light-hover", "dark", "dark-hover"],
)
def test_newsletter_button_contrast(tokens, rules):
    style = {}
    for rule in rules:
        style.update(declarations(rule))

    text = resolve(style["color"], tokens)
    background = resolve(style["background-color"], tokens)
    assert contrast(text, background) >= 4.5, (text, background)


@pytest.mark.parametrize("tokens", [LIGHT, DARK], ids=["light", "dark"])
def test_newsletter_email_field_outline_contrast(tokens):
    border = declarations(":is(.cast-newsletter,.cast-newsletter-form) input[type=email]")["border"]
    color = resolve(border.split()[-1], tokens)

    for background in ("--cast-bg", "--cast-surface"):
        assert contrast(color, tokens[background]) >= 3, (color, background)


def test_links_in_the_newsletter_note_are_underlined():
    assert declarations(".cast-newsletter-note a")["text-decoration"] == "underline"
