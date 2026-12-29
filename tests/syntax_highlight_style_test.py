"""Highlighted code keeps WCAG AA contrast (4.5:1) in light and dark mode.

Reads the SCSS source, because the compressed CSS replaces some of the hex colors by names.
"""

import re
from pathlib import Path

import pytest
from newsletter_style_test import DARK, LIGHT, contrast

SCSS = (
    Path(__file__).parents[1] / "cast_bootstrap5" / "static" / "cast_bootstrap5" / "scss" / "_syntax.scss"
).read_text()
LIGHT_COLORS, DARK_COLORS = (
    dict(re.findall(r"\.highlight \.(\w+) { color: (#\w{6})", part)) for part in SCSS.split('[data-bs-theme="dark"]')
)


@pytest.mark.parametrize(
    "colors, backgrounds",
    [
        # The theme's own background and those of the sites that set --cast-code-bg themselves.
        (LIGHT_COLORS, [LIGHT["--cast-code-bg"], "#e6e0d4", "#eeeef4"]),
        (DARK_COLORS, [DARK["--cast-code-bg"], "#1e293b", "#1a1a2e"]),
    ],
    ids=["light", "dark"],
)
def test_highlighted_code_contrast(colors, backgrounds):
    assert len(colors) > 60
    faint = {
        name: (color, background)
        for name, color in colors.items()
        for background in backgrounds
        if name != "w" and contrast(color, background) < 4.5  # "w" is whitespace, nothing to read
    }
    assert not faint
