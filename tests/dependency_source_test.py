"""Check the theme's development dependency contracts."""

import tomllib
from pathlib import Path

import pytest
from packaging.markers import Marker
from packaging.specifiers import SpecifierSet

import cast_bootstrap5

ROOT = Path(__file__).parents[1]


def test_django_cast_source_matches_develop_consumers():
    project = tomllib.loads((ROOT / "pyproject.toml").read_text())

    assert project["tool"]["uv"]["sources"]["django-cast"] == {
        "git": "https://github.com/ephes/django-cast",
        "branch": "develop",
    }


def test_package_reports_the_released_version():
    project = tomllib.loads((ROOT / "pyproject.toml").read_text())

    assert cast_bootstrap5.__version__ == project["project"]["version"]


def test_lock_covers_django_cast_develop_python_floor():
    # django-cast develop requires Python >=3.11.5 (Soup Sieve 4.1); the published
    # requires-python stays >=3.11, only the development lockfile is narrowed.
    project = tomllib.loads((ROOT / "pyproject.toml").read_text())
    lock = tomllib.loads((ROOT / "uv.lock").read_text())

    assert project["project"]["requires-python"] == ">=3.11"
    assert project["tool"]["uv"]["environments"] == ["python_full_version >= '3.11.5'"]
    assert lock["supported-markers"] == ["python_full_version >= '3.11.5'"]


@pytest.mark.parametrize(
    ("python_version", "django_requirement"),
    [
        ("3.11.5", "~=5.2.20"),
        ("3.12.0", "~=6.1.4"),
        ("3.14.0", "~=6.1.4"),
        ("3.15.0", "~=6.1.4"),
    ],
)
def test_locked_django_for_python(python_version, django_requirement):
    lock = tomllib.loads((ROOT / "uv.lock").read_text())
    environment = {"python_full_version": python_version, "python_version": python_version.rsplit(".", 1)[0]}
    versions = [
        package["version"]
        for package in lock["package"]
        if package["name"] == "django"
        and (
            "resolution-markers" not in package
            or any(Marker(marker).evaluate(environment) for marker in package["resolution-markers"])
        )
    ]

    assert len(versions) == 1
    assert versions[0] in SpecifierSet(django_requirement)
