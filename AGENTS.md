# Repository Guidelines

## Project Overview

Cast Bootstrap 5 is a Bootstrap 5 theme for django-cast. It provides templates, SCSS styles, and JavaScript modules (TypeScript, built with Vite) for the blogging/podcasting UI. For development, uv installs django-cast from its `develop` branch (`[tool.uv.sources]` in `pyproject.toml`); the README's Development section covers testing against a sibling django-cast worktree.

## Project Structure

- `javascript/src/` — TypeScript source (Vite entry points)
- `javascript/src/tests/` — Vitest tests; `javascript/browser/` — Playwright browser tests
- `javascript/dist/` — Vite build output (gitignored)
- `cast_bootstrap5/static/cast_bootstrap5/vite/` — Synced JS bundles (committed, deployed)
- `cast_bootstrap5/static/cast_bootstrap5/css/` — Compiled CSS (committed, deployed)
- `cast_bootstrap5/static/cast_bootstrap5/scss/` — SCSS source
- `cast_bootstrap5/templates/cast/bootstrap5/` — Django/Wagtail templates
- `cast_bootstrap5/locale/` — German translation catalog (`scripts/messages.py`)
- `tests/` — Python template/contract tests (`*_test.py`)

## Commands

```bash
just js-install       # npm ci in javascript/
just js-build-sync    # build the Vite bundle and sync it into the Django static directory
just scss             # compile SCSS to CSS (minified, no source map)
just js-typecheck     # strict TypeScript (sources, tests and Vite config)
just js-test          # Vitest
just js-browser-test  # Playwright/Chromium keyboard and layout regressions (first: `cd javascript && npx playwright install chromium`)
just js-audit         # npm audit incl. dev dependencies, fails on moderate or higher
just py-test          # Python template tests (uv run --extra test pytest)
just test             # js-typecheck + js-test + py-test
just check-assets     # rebuild Vite bundle and cast.css, fail if committed assets drift
just messages         # update the German .po from templates and compile django.mo (GNU gettext)
just check-messages   # fail if the committed .po no longer matches the templates
```

CI (`.github/workflows/ci.yml`, manual `workflow_dispatch`) runs `just js-audit`, `just js-typecheck`, `just js-test`, `just js-browser-test`, `just check-assets`, the pytest suite and the messages check. Python hooks (black, isort, flake8, pyupgrade, django-upgrade, djhtml) are configured in `.pre-commit-config.yaml`.

## Critical: Syncing Built Assets

The Django static directory (`cast_bootstrap5/static/cast_bootstrap5/vite/`) serves the production JS bundles. The Vite build output (`javascript/dist/`) is gitignored and NOT deployed directly.

**After every TypeScript change, you MUST run `just js-build-sync`** to copy the built bundle into the Django static directory. Without this step, the deployed JS will be stale — the CSS and JS will be out of sync.

Similarly, **after every SCSS change, you MUST run `just scss`** to compile the updated CSS into `cast_bootstrap5/static/cast_bootstrap5/css/bootstrap5/cast.css`.

`just check-assets` verifies both. This applies to all default themes (cast-bootstrap5, cast-vue, etc.) that follow this pattern.

## Changelog

Record user-visible changes in `CHANGELOG.md` under `## Unreleased`.
