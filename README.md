# Installing Bootstrap5 Theme for Django-Cast

This document provides the instructions on how to install the Bootstrap5 theme for Django-Cast. Please follow the steps below.

## Installation

### 1. Install the theme

To install the Bootstrap5 theme, you will need to run the following command in your command line:

```shell
pip install cast-bootstrap5
```

### 2. Add the theme to your settings

Your project needs a working django-cast, see its
[installation guide](https://django-cast.readthedocs.io/en/develop/installation.html).
`CAST_APPS` of django-cast already contains `crispy_forms`; a second entry stops
Django with "Application labels aren't unique". Add this at the end of your
settings, after `INSTALLED_APPS` and `DJANGO_VITE`:

```python
INSTALLED_APPS += ["crispy_bootstrap5", "cast_bootstrap5.apps.CastBootstrap5Config"]

CRISPY_TEMPLATE_PACK = "bootstrap5"
CRISPY_ALLOWED_TEMPLATE_PACKS = "bootstrap5"

# The JavaScript of the theme, next to the "cast" entry of django-cast
DJANGO_VITE["cast-bootstrap5"] = {"static_url_prefix": "cast_bootstrap5/vite/"}
```

Without the `DJANGO_VITE` entry every page in the `bootstrap5` theme answers with an
error 500 ("Cannot find cast-bootstrap5 in DJANGO_VITE settings").

Then collect the static files, also for `runserver`, because django-vite reads
the manifest of the theme from `STATIC_ROOT`, and restart the server:

```shell
python manage.py collectstatic
```

### 3. Set the theme in Wagtail admin

Select `bootstrap5` under **Settings → Template base directory** for the
complete site, or in the field **Template base dir** of a single blog.

### End

That's it! You have successfully installed and set up the Bootstrap5 theme
for [`django-cast`](https://github.com/ephes/django-cast).

The metadata-sharing template contract requires django-cast 0.2.62 or newer.
Release and deploy django-cast before upgrading cast-bootstrap5; older versions
do not ship `cast/includes/post_social_meta.html`.

With django-cast 0.2.64 or newer, the search modal progressively enhances the
existing GET search form with recent-first title suggestions. The destination
list supports pointer, touch, and keyboard navigation and leaves ordinary form
submission available when JavaScript or the suggestion endpoint fails, or when
the current filter combination has no matching posts. While destinations are
visible, they take visual priority over the live full-text no-results message.
When a longer query refreshes an open list, the settled destinations remain
visible but temporarily non-selectable until the matching response arrives.
Escape dismisses an open list. Tab and Shift+Tab dismiss suggestions while
allowing normal focus movement. Dismissal cancels queued and in-flight suggestion
work, so late responses cannot reopen the list or announce results. New input or
an arrow key can deliberately request suggestions again and reuse cached results.
An arrow key leaves any pending debounce or request running. Returned queries
must match Cast's normalization, which removes NUL, folds whitespace and ASCII
hyphens to spaces, trims, then caps at 500 Unicode code points and removes trailing
spaces. A mismatched query is unavailable and is never cached.
IME input is supported: suggestions wait until composition ends, and composition
keys retain their input-method behavior. This also means keyboards that keep
Latin words in an active composition session show suggestions after the word
is committed (for example, by a space), rather than while composing it.
Plain suggestion clicks open in the
current page; Ctrl/Meta and middle clicks open a new tab, and Shift clicks request
a separate window (the browser controls the final presentation).
Suggestion destinations must resolve against the current origin to HTTP(S) URLs
on that same origin, without credentials. Relative post links remain supported;
invalid destinations (including executable schemes and foreign origins) reject
the whole response before caching or rendering, leaving ordinary search usable.
Suggestion IDs must be positive safe integers and unique within each response,
so keyboard focus always identifies exactly one option. Invalid identities reject
the whole response before caching or rendering.
Suggestion and dynamic-facet endpoints must be same-origin HTTP(S) URLs without
credentials. Redirects, including same-origin login redirects, fail back to ordinary
form search; configure the final endpoint directly. Responses rejected for their
status, redirect or final URL have their unread bodies cancelled immediately.
Cleanup is not awaited and cannot delay or replace the ordinary search fallback.
Suggestion requests preserve fixed query parameters on the configured endpoint,
including repeated values. Typeahead supplies `search`, `date_facets`,
`tag_facets` and `category_facets` from the form and removes any of those
parameters whose value is empty.
Both readers require valid UTF-8, including across stream chunks. Invalid bytes or a truncated character
reject the whole response before caching or changing the page.
Each suggestion request accumulates at most 64 KiB of response-body bytes through a
standard stream reader before JSON parsing, independently of Content-Length
(including absent or understated lengths). Exceeding the budget cancels the body
and uses the same unavailable/fallback behavior; oversized responses are never
cached. This also bounds large suggestion titles and each cached response.
Each suggestion request has a five-second total deadline, including reading the
JSON response. Cancellation also attempts to cancel the body reader. For both
suggestions and facets, reader cleanup preserves the original read error or
the decoded result. A timeout clears the loading indicator and announces that
suggestions are unavailable; ordinary Enter and submit-button searches remain
usable. Superseded requests are cancelled silently. Removing the modal element from
the page disconnects typeahead and cancels its request and deadline timer.
Disconnecting clears the rendered options, active selection and status message.
After reconnecting, cached suggestions can be reused for a matching query and
filter selection. The cache holds up to 50 responses. Reusing a response makes
it the most recently used entry. When the cache is full, a new response evicts
the least recently used entry.
Closing the modal cancels queued and in-flight facet and suggestion requests,
clears loading indicators and closes the suggestion list. Late responses cannot
change filters or announce results. Reopening reconnects suggestions once and
preserves the current query and selected filters. Interrupted facet updates and
suggestions refresh on reopening without needing another input event. Suggestion status messages are
announced only while the search input has focus. As with other endpoint failures,
two consecutive timeouts suspend suggestions until the modal is reopened.
With an older django-cast version the endpoint URL is absent and the modal
keeps its submit-only search behavior.

## Content Security Policy

The theme has one inline script: `base.html` sets the color mode before the
first paint. Allow it by its hash, which also works for cached pages (here with
the settings of Django 6.0+):

```python
from cast_bootstrap5.csp import COLOR_MODE_SCRIPT_HASH
from django.utils.csp import CSP

SECURE_CSP = {"script-src": [CSP.SELF, COLOR_MODE_SCRIPT_HASH]}
```

The hash is computed from the installed script, so it follows theme updates.
Alternatively, supply the request’s `csp_nonce` in the template context (on
Django 6.0+ the built-in `csp` context processor does this; its lazy nonce is
generated on use; older Django versions need their own CSP integration).

The share links of a post are handled by the `post-content-enhancements`
bundle, inside an element with `data-cast-share`:

| Link | Attributes |
|---|---|
| `data-cast-share-fediverse` | `data-share-url`, `data-share-title`, `data-label-instance` (question for the Mastodon instance) |
| `data-cast-copy-link` | `data-url`, `data-label-copied` (announced in the live region `#cast-copy-status`) |
| `data-cast-web-share` | `data-url`, `data-title` |

A site’s own `post.html` copied from an earlier version keeps working with its
inline script. To drop that script, take over `data-cast-share` and the
attributes above.

## Page metadata

When the installed django-cast exposes a plain-text post teaser, the theme
uses that value first, matching the social preview. django-cast builds the
teaser from the editor’s search description when filled in. With an older
core or a page without a teaser, the theme uses the search description,
then the title.

When django-cast provides the `cast_feed_alternates` tag, the theme includes
its feed discovery links in the head. Site overrides of `additionalheaders`
can keep these links with `{{ block.super }}` or supply their own. Overrides
calling `bootstrap5_feed_alternates` directly must load both libraries with
`{% load cast_extras cast_bootstrap5_feeds %}`.

## Gallery captions

Gallery thumbnails display an optional plain-text caption for each gallery entry,
using semantic `figure`/`figcaption` markup with HTML escaping. Both the JavaScript
and HTMX gallery templates accept django-cast’s `gallery_entries` context
(`image` and `caption` per entry), while continuing to render the legacy `images`
context without captions. The core must supply `gallery_entries`, `images`, and
`image_pks` in the same order and length, retaining duplicate occurrences; HTMX
uses each entry’s position to select its modal image, and passes django-cast’s
signed `gallery_token` with every modal request (required since django-cast
0.2.61; the modal endpoint answers 400 without it). Repeated uses of one image can have different captions;
the shared image itself is unchanged. Captions appear below thumbnails, not in
the enlarged-image modal.

The left and right arrow keys page the open HTMX gallery. The gallery bundle
(`src/gallery/image-gallery-bs5.ts`), which the post and list pages load, clicks
the button of the open modal whose `data-cast-gallery-key` names the key. A key
filter in `data-hx-trigger` would need `'unsafe-eval'` in the site’s
Content-Security-Policy; without it htmx reacts to every key.

The gallery labels (close button, modal heading, thumbnail and full-size links,
previous/next buttons) are translatable. The JavaScript gallery creates its
previous/next buttons and its loading and error messages itself; `gallery.html`
passes their translated texts as `data-label-previous`, `data-label-next`,
`data-label-loading`, `data-label-load-error`, `data-label-retry` and
`data-label-open-original` on `<image-gallery-bs5>`. Without these attributes
(an overridden template) the script keeps its English defaults.

Each gallery derives its DOM ids (`gallery-…`, `imageGalleryModal-…`,
`img-…-N`, `caption-…-N`) and the HTMX `block_id` from the StreamField block
id via `{% bootstrap5_gallery_id block as gallery_id %}` from
`cast_bootstrap5_gallery`. Blocks stored without an id, or with one that
django-cast's modal endpoint would reject, get an `auto-…` id derived from the
counters of the enclosing `{% for %}` loops (the body sections and blocks of
`post_body.html`) and the gallery's `image_pks` and captions. It is the same on
every rendering, so cached and fresh pages agree, and several such galleries on
one page, even identical ones, still open their own modal.
`gallery_thumbnail.html` uses `gallery_id` and falls back to `block.id` for
overridden gallery templates that do not set it. An override of
`gallery_thumbnail.html` itself has to use `gallery_id` too: one that still
renders `{{ block.id }}` targets `imageGalleryModal-None` for a block without
an id, which no longer exists, and its thumbnails open the image instead of
the modal. Identical galleries without block ids that an overridden
`post_body.html` renders at the same loop counters, for example in two
separate loops, share their fallback id.

## Page transitions

With django-cast 0.2.67 or newer (the minimum this theme requires), ordinary
same-origin page loads use cross-document view transitions of the `cast-page`
type shared with django-cast's built-in themes. The page crossfades while the
sticky navbar stays in place, and a post's title and first overview image morph
between the post list and its detail page in both directions. The theme loads
django-cast's `cast/js/post-view-transition.js` in the `<head>` of `base.html`
for the morph; audio player cover art is never used as the post image. The post
list is rendered during these transitions so a post can morph back into it
despite `content-visibility: auto`.

Readers who prefer reduced motion, and browsers without cross-document view
transitions, get plain page loads. HTMX pagination keeps its own fade. Sites
that override `post_body.html` keep the morph as long as each post is an
`<article>` whose direct `<header>` contains a heading and a link to the post,
and whose overview section has the `block-overview` class; see django-cast's
frontend documentation for the full contract.

## German interface

The theme ships German translations for post sharing, search and filter controls,
and Podlove player actions and errors. Custom search templates can pass filter
announcements via `data-label-filters-cleared`, `data-label-filters-updated` and
`data-label-filters-error` on `<cast-search-modal>`. Its `data-label-all` supplies the label when a refreshed
facet group has no existing “All” link. The theme supplies
`data-label-player-play`, `data-label-player-retry` and `data-label-player-error`
on the body because django-cast renders the player elements. Without these
attributes the components use their English defaults.

## Podlove player loading and retry

The shared embed script load has a ten-second deadline. If it times out, fails
to load or register, or the player initializer throws synchronously,
the loading indicator clears, a visible failure message is announced, and the
player offers a button labelled “Retry
loading player”. Activate it with a pointer or keyboard to try again; hover and
focus do not automatically retry failed loads while the facade remains connected.
Keyboard focus returns to the retry action when its button triggered the load
and focus has not moved to another element in the meantime; focus is never
taken away from elsewhere on the page. Both facade modes allow one
initialization at a time. Failed or unusable embed scripts are discarded so the
next attempt can fetch them again. A timeout fails every waiting player and
removes the attempt's script and event handlers; late events from it cannot
settle or remove a retry's script. A failed initializer discards its partial
player host, and recovery from an older attempt cannot reset a newer player.

Color-mode changes preserve the current iframe, playhead and playing/paused
state, including while it is being revealed. The embed skin stays at its initial
color mode for that instance; the next player load uses the current theme.
The theme does not attempt to replace an embed to update its cosmetics.

If the embed adds a replacement iframe during loading, the reveal waits for
the replacement's load or fallback timeout, even while the older iframe
remains in the player. If the replacement is removed, a surviving iframe
still waiting for its first reveal gets a fresh fallback timeout.

If `data-config` already includes `color_scheme`, the player receives the URL
verbatim. Otherwise the theme appends `color_scheme` before any fragment when
it has a light or dark mode to pass, preserving the existing query encoding.
For externally signed URLs that cover the query, include `color_scheme` before
signing the URL so the theme leaves the signed URL intact.

A document accepts one canonical `data-embed` implementation URL. Relative URLs
resolve against the document base and fragments are ignored; paths and query
strings remain distinct. Matching requests share pending script loads and retries.
A conflicting URL gets the same visible, retryable player failure and never uses
the other implementation. Correct its `data-embed` to the accepted URL before
retrying, or navigate to a new document to select another implementation. A
preinstalled global initializer is associated with the first requested URL (or an
existing marked embed script's URL); sites must configure that URL consistently.

Changing a connected player's `data-url`, `data-config`, `data-template` or
`data-embed` retires its previous initialization, host and iframe. Synchronous
attribute updates coalesce into one reset using the final values. A player that
had started loading starts the replacement once; an untouched facade remains
lazy. Pending completions are invalidated immediately and cannot initialize the
old source after a change. The document's canonical embed implementation remains
binding across these resets; a conflicting `data-embed` still offers a retryable
error. Source changes do not preserve playback.

Intersection observation belongs to the current connection. Removal retires
queued entries for that player and invalidates the shared observer immediately,
so an old delivery cannot change detached markup or unobserve a reconnected
player. Pending records for other players are delivered before retirement.
Remaining players rebind once in a microtask after synchronous sibling removals,
keeping mount/removal observation work linear for a paginated list. A player
reconnected in that turn can acquire the new observer immediately.

If IntersectionObserver is missing or its constructor is refused by the browser,
non-facade players expose the same keyboard-accessible “Play” button without
waiting for intersection. Focus and hover leave playback idle; activating the
button starts initialization. Removal retires the button and pending work;
reconnection offers a fresh control. Loading failures retain the normal retry
behavior.

Removing a player invalidates pending load callbacks and removes its embed host
and iframe browsing context. Reconnecting creates a fresh host and instance;
playback does not survive removal. A facade player that was already revealed gets
its original server-rendered facade (cover, title, play button) back on removal,
so the reattached player can be started again by keyboard. Window-load observation belongs only to the
current connection, so a detached player cannot be observed by a late callback.

## HTMX pagination with Podlove players

On HTMX history restoration, the theme queues a scroll to the top after HTMX's
own deferred saved-position scroll. A later restoration cancels the previous
theme scroll, and `destroyPagingContentVisibility()` cancels it during teardown.
The callback only scrolls while its original paging area is still connected and
current in the same initialized lifecycle; removing or replacing that area
makes the queued callback a no-op.

While an HTMX pagination request for `#paging-area` is running, a list that
contains Podlove players is masked so the players do not flash during the swap.
The list and its visible player iframes are masked at `htmx:beforeSend`.
Cancelling `htmx:beforeRequest` leaves the current paging state intact, even
when a listener registered after the theme cancels the request.
If another pagination request starts while a player iframe is temporarily
masked, its restore timer restarts. Iframes still waiting for their first
reveal keep their own loading mask.
The mask and the fade state are removed again when the new content has settled.
When HTMX skips the swap, as with a default HTTP 204 response, the existing
content is unmasked immediately. Custom response rules that enable a swap
keep the mask until the normal settle cleanup.
If a listener cancels response processing at `htmx:beforeOnLoad` or
`htmx:beforeSwap`, the current content is unmasked after the event finishes
dispatching. The kebab-case aliases `htmx:before-on-load` and `htmx:before-swap`
have the same cleanup behavior.
Each request owns its state through HTMX's public `detail.xhr` identity.
When `HX-Retarget` directs a current response into `#paging-area`, the theme
masks mounted players before the swap and skips the view transition. A newer
paging navigation takes precedence even after it has settled.
When `HX-Retarget` or a `htmx:beforeSwap` listener directs a response outside
the paging area, the theme releases the original paging mask after dispatch
and refreshes player presence without waiting for the other target to settle.
A target that contains the paging area replaces it, so the mask stays until
that swap settles.
A late transition, settle, error or unmask timer from an
older request cannot clear the newer request's state, even after the paging
element is replaced.

If the request does not complete, the current content is restored at once: the
mask, the fade state and the pending unmask timer are cleared for an HTTP error
response, a network failure (`htmx:sendError`), a timeout (`htmx:timeout`), an
aborted request and a failed swap. After an HTTP error response, a network
failure or a timeout, a link in the pagination is then followed as an ordinary
link, so the browser or the server shows what went wrong. If the reader is
already leaving the page, that navigation wins. Aborts, network errors and
timeouts also release the mask if the request trigger was removed while the
request was pending. Transport failures release only their own paging state.

## Post link prefetching

Links marked `data-cast-prefetch` request a speculative document fetch on hover,
focus or touch. The theme checks the browser's Save-Data preference on each
interaction and skips new prefetches while the browser reports it as enabled.
Browsers without this signal continue to prefetch. Only same-origin HTTP(S)
URLs without a username or password are eligible. The current page is excluded.
Prefetch identity ignores fragments, while paths and query strings remain
distinct. The theme reuses matching links with a `prefetch` relation token,
regardless of case or additional relation tokens.
Anchor destinations, including fragments, and ordinary browser
navigation are unchanged. The theme retains at most 32 owned prefetch nodes/cache
entries across HTMX swaps, evicting the oldest entry before admitting a new URL.
Eviction and teardown remove only theme-owned nodes; foreign head links stay in
place and are reused without adding cache entries. Revisiting an evicted URL may
prefetch it again. If an insertion or fetch fails, or an owned link is detached,
the next interaction can prefetch that URL again if no matching live link
exists. Each URL gets up to two attempts until eviction or teardown resets its
budget. There is no automatic retry.
The focused regressions run with
`cd javascript && npx vitest run src/tests/post-link-prefetch.test.ts src/tests/paging-content-visibility.test.ts src/tests/htmx-lifecycle.test.ts`.

## Dynamic search facets

Dynamic facet requests have a five-second total deadline covering both fetch and
JSON body reading and parsing. Facets share the suggestion stream reader, with
an independent 256 KiB limit on actual response bytes, regardless of
Content-Length. Oversized or cancelled bodies are cancelled before JSON parsing
and never cached. Expiry clears loading and announces “Could not refresh filters.
You can still search.” The current filters and ordinary form submission remain
usable, and a later filter or query change can retry. Superseding a request,
closing the modal or removing it cancels pending work silently.
If the same modal element is reconnected, reopening it restarts an interrupted
facet update using the current form values.
Facet requests preserve fixed query parameters on the configured endpoint,
including repeated values. The modal controls `mode` (always `modal`),
`search`, `date_facets`, `tag_facets`, `category_facets` and `o`, removing
unused values for those keys. Cached counts are scoped to the effective facet
URL, including its fixed query parameters.
Changing only the result ordering still allows the modal to reuse cached counts.

Native form resets reconcile search text, ordering, facet selections and links
with the controls after the browser applies their defaults. Hidden facet values
follow native hidden-input semantics (their current value is also their default).
Reset retires obsolete facet and suggestion work; a cancelled reset leaves that
work alone. While closed, reset updates state without requesting data; reopening
refreshes the reset state. Ordinary GET submission uses those same control values.

Before caching or changing any filter selection, the modal validates the entire
response: `mode` must be `"modal"`, `result_count` must be finite and nonnegative,
and `groups` must be an object containing only `date_facets`, `tag_facets` and
`category_facets` (configured subsets, including an empty object, are supported).
Each group requires a string `selected`, a finite nonnegative `all_count`, and an
`options` array whose entries have a nonempty string `slug`, a string `name` and
a finite nonnegative `count`. An empty `selected` value represents an unfiltered
group and selects the “All” link generated by the modal. An invalid response
leaves every group and hidden form input unchanged,
is never cached, and uses the same failure announcement. Valid responses update
all selections before building facet links so the links share the new state.
Responses may contain at most 500 options per group and 1,000 options total,
counting duplicate, zero-count and otherwise hidden rows before normalization.
These limits are checked before caching, changing selections or building DOM.
A refused update retains all current filters and ordinary form search; it does
not silently truncate the result. A refreshed facet link keeps keyboard focus
when that group still owns focus at commit. If the option disappears, focus
returns to its “All” link. Refreshed groups retain their expanded or collapsed
state. If the disclosure toggle had focus, focus moves to the refreshed toggle
or to the group's “All” link when all options fit. Focus moved to search or
another control is preserved.

Collapsed facet groups keep selected options visible even past the configured
limit (twelve by default), including after a dynamic refresh. Use “All” to remove
the group's selected filter. “Show all” / “Show fewer” controls only the remaining
overflow options, with matching `aria-expanded`; the toggle is hidden when no
options need collapsing.

Outside the search modal, re-enhancement (including an inner HTMX swap target)
refreshes the group's current items and toggle and releases the old click handler.
A mutation observer also refreshes replaced items or toggles and recalculates
overflow and its count after an in-place change to the group's `data-limit`.
Selected links stay visible, and an expanded group stays open while it can
still collapse. Removing the limit restores all links. Collapsing requires an
enabled, non-inert `button type="button"` marked `data-cast-facet-toggle`.
All facet links are visible while the toggle is absent or unusable. Inserting
a usable toggle enables enhancement later. HTMX cleanup releases the observer
and handler.

Search overlays acquire and release a shared body scroll lock. The first owner
saves the previous inline overflow value; closing or disconnecting releases only
that instance. Overlapping search instances and Bootstrap modals keep scrolling
locked until the last owner closes, then restore the saved value. Bootstrap
coordination uses its public `show.bs.modal` and `hidden.bs.modal` lifecycle;
Bootstrap continues to own its backdrops, scrollbar padding and focus traps.
Each show attempt owns its own acquisition. A cancelled show releases only that
attempt, so its deferred rollback cannot unlock a newer show of the same modal.
HTMX cleanup retires removed Bootstrap owners immediately; a DOM removal observer
also releases shown modals removed without a hidden event. The observer disconnects
when no Bootstrap owners remain, and other open owners keep their scroll lock.

Facet and Clear links enhance only an unmodified primary click in the current
browsing context. Ctrl/Meta/Shift/Alt clicks, non-primary clicks, download links
and other targets keep native navigation using their complete filter URLs.
Disabled facet and Clear links stay inert for primary, modified and middle clicks;
only a context-menu "open in new tab" still follows their `href`.

## Keyboard focus in the search modal

While the search modal is open, Tab and Shift+Tab stay inside it and wrap
between its first and last control. The controls that count are the visible,
enabled `input` (except `type="hidden"`), `button`, `select` and `textarea`
elements, links with an `href`, `summary` elements and elements with a
non-negative `tabindex`. Hidden controls, disabled controls (including those
inside a disabled `fieldset`) and controls with a negative `tabindex` are
skipped, along with inert descendants and CSS visibility-hidden controls. Visible
fixed-position controls are included. Positive tabindex values come first in
ascending order (ties retain DOM order), then zero/default controls. When positive
values or named radio groups are present, every Tab step follows this modal-local order so outside
controls cannot intrude. Named radio groups share one Tab stop, grouped by their
native form owner and literal name. A focused member owns that stop, so Tab
and Shift+Tab leave the group from there (as in Chromium), even when another
member is checked. Otherwise an eligible checked member owns it, or the first
eligible member in Tab order. Checked members and the focused control are read
from the trap's own document or shadow root, so traps inside a shadow root
follow focus there. An eligible checked member outside the trap suppresses that
group’s unchecked entry stops inside it, unless an inside member currently has
focus. Each Tab keypress builds one group index by root, form owner and name;
group resolution takes linear work in the candidate and checked radio counts.
Radios without a nonempty name remain
independent stops. Arrow keys retain native radio selection. Controls in closed
details content are skipped. The trap
rechecks layout, disabled state and tabindex on each keypress. A template override may therefore
end the modal with any of these controls, including a textarea. This is a bounded
control set, not a general focus manager for shadow DOM or embedded documents.
If replacement, hiding, or disabling leaves focus outside the current set, the
next Tab enters the first control (Shift+Tab enters the last). If no supported
stops remain, Tab stays on the modal container until controls return. The trap
makes a container without `tabindex` temporarily focusable. Traps on the same
container share the injected `tabindex="-1"` until the last one deactivates.
Any original attribute or later change to its value is preserved. Focus on
the dialog background restarts at the first/last control on the next Tab/Shift+Tab.

When theme focus traps overlap, only the most recently activated connected
container handles Tab. Closing it restores the previous connected trap;
deactivating an older trap leaves the current owner alone. Repeated activation
or deactivation is idempotent. Disconnected containers are skipped, and the
shared keyboard listener is removed when the last trap deactivates. This
coordination covers theme traps; Bootstrap retains its own focus management.
Closing an older search never moves focus away from the current trap. Closing the
focused owner returns focus only to a connected, visible, enabled trigger within
any remaining trap; otherwise a remaining trap receives focus. Removed, hidden,
inert or disabled triggers are skipped, and focus already moved elsewhere stays
there. Ctrl/Cmd-K has one search owner (the active search, or the first connected
eligible instance); Escape closes only the active overlay. Already handled and
composing key events retain their current behavior, as do shortcuts while typing.

## Newsletter

django-cast's newsletter pages (signup, "check your inbox", confirmation and
unsubscribe) render in the theme layout, with navbar and skip link, through
`cast/bootstrap5/newsletter/base.html`. The shell sets a single `noindex`
robots tag and wraps the page content in `.cast-reading .cast-newsletter`.

The feed detail page ("Subscribe" / "Feeds") shows the signup form in a "By
email" section while the newsletter is enabled for the blog's site. The
`bootstrap5_newsletter_signup_form` tag (`{% load cast_bootstrap5_newsletter %}`)
wraps django-cast's `newsletter_signup_form`, which exists from django-cast
0.2.71 on. It imports it only when it runs, so with older django-cast
releases, as with the newsletter switched off, the tag renders nothing and the
section is left out. The form is written in the newsletter's language, or in
English when django-cast has no form template for that language, so the tag
wraps it in an element with the language of the template that renders it. Sites that override
`feed_detail.html` are unaffected; they can use the same tag:

```django
{% load cast_bootstrap5_newsletter %}
{% bootstrap5_newsletter_signup_form blog as newsletter_signup %}
{% if newsletter_signup %}{{ newsletter_signup }}{% endif %}
```

`cast.css` styles the form fields and buttons of `.cast-newsletter` and
`.cast-newsletter-form`. The email field's outline has at least 3:1 contrast
against the page, and the submit button uses dark text on the accent color
(5.5:1 in light mode, 10.5:1 in dark mode) and white text on the darker
light-mode hover color (5:1).

## Development
### Install javascript dependencies

All javascript stuff lives in the `javascript` folder. So the first thing
to do is to change to that folder.
```shell
cd javascript
```

Use Node.js 24.15 or newer in the 24.x line, matching CI, then install the
locked dependencies:

```shell
npm ci
npm run audit  # full locked tree, including developer dependencies; moderate or higher fails
```

TypeScript is pinned in `javascript/package.json`. The strict typecheck uses
bundler module resolution to match Vite, includes Vitest globals and Node types,
and checks dependency declarations without `skipLibCheck`. Run it before
committing frontend changes; it does not emit or rebuild assets.

### Build javascript

```shell
npx vite build
```

After that you have to copy the contents of the `dist` folder
to the `cast_bootstrap5/static/cast_bootstrap5/vite` folder. Including
the manifest file from `dist/.vite/manifest.json`.

```shell
cp dist/* ../cast_bootstrap5/static/cast_bootstrap5/vite
cp dist/.vite/manifest.json ../cast_bootstrap5/static/cast_bootstrap5/vite
```

### Purge unused Bootstrap CSS

PurgeCSS always reads the pristine `bootstrap@5.3.8` stylesheet installed by
`npm ci` (exact package version plus lockfile integrity). It writes a separate
generated stylesheet; repeated runs can restore classes newly used by templates.
After changing template usage, rebuild from `javascript/`:

```shell
npm run purge:bootstrap
```

This scans templates and JS from cast-bootstrap5 plus sibling repos to
determine which Bootstrap classes are actually used. Requirements:

- **Required**: `../django-cast` must be cloned alongside cast-bootstrap5
- **Optional**: `../homepage` and `../python-podcast` — if missing, a warning
  is printed (classes only used in those repos may be incorrectly purged)

The generated CSS is written to
`cast_bootstrap5/static/cast_bootstrap5/css/bootstrap5/bootstrap.min.css`.
To restore/rebuild it, run `npm ci` and `npm run purge:bootstrap`; no Git restore
or download is needed between purge runs. Never edit or purge the input at
`javascript/node_modules/bootstrap/dist/css/bootstrap.min.css`. To upgrade
Bootstrap, update its exact devDependency and lockfile together, then rebuild
with the same sibling checkouts and review the generated CSS. Optional sibling
content still affects the output, so use all consumer checkouts for publication;
`just check-assets` checks Vite and `cast.css`, not this sibling-dependent purge.

### Run tests

```shell
just test                   # strict TypeScript, JavaScript and Python/template tests
just js-audit               # full-lock moderate/high/critical advisory gate
just js-browser-test        # native Chromium keyboard/layout regressions
# First install the browser: cd javascript && npx playwright install chromium
just js-typecheck           # strict sources, tests and Vite config (tsc --noEmit)
# Or, from javascript/: npm run typecheck
uv run --extra test pytest  # Python/template contract tests only
npx vitest run              # JavaScript tests once
npx vitest watch            # JavaScript tests in watch mode
just check-assets           # rebuild Vite bundle and cast.css, fail on drift
# Testing against a sibling django-cast worktree instead of the develop branch:
PYTHONPATH=../django-cast/src uv run --extra test pytest
```

The theme's development lockfile selects Django 5.2 on Python 3.11 and
Django 6.1 on Python 3.12 and newer. django-cast `develop` requires Python
3.11.5 or newer (Soup Sieve 4.1), so `[tool.uv] environments` limits the
lockfile to `python_full_version >= '3.11.5'`; Python 3.11.0 to 3.11.4 cannot
use it. The published `requires-python = ">=3.11"` is unchanged. After
updating Django or django-cast in `uv.lock`, verify the selected versions and
render the template fixtures on both paths:

```shell
(
set -e
for py in '>=3.11.5,<3.12' 3.14; do
    uv run --locked --python "$py" --extra test python -m django --version
    uv run --locked --python "$py" --extra test pytest -q \
        tests/dependency_source_test.py tests/template_contract_test.py tests/gallery_caption_test.py
done
)
```

The theme is developed against unreleased django-cast, so `[tool.uv.sources]` in
`pyproject.toml` tracks the django-cast `develop` branch for uv, matching the
source used by homepage and python-podcast. A commit-specific source here
conflicts with those consumers' branch source when uv resolves Git dependencies.
Published package metadata keeps the plain `django-cast>=0.2.67` requirement.
Update the locked commit with `uv lock --upgrade-package django-cast`.

Sites can upgrade the theme by setting their cast-bootstrap5 Git `rev` to the
new theme commit and running `uv lock --upgrade-package cast-bootstrap5`; keep
their django-cast source at `branch = "develop"`.

CI (`.github/workflows/ci.yml`) runs `just js-audit` immediately after the locked
install, then `just js-typecheck`, `just js-test`, `just check-assets`,
`just js-browser-test`, the pytest suite and `just check-messages` when started
manually (`workflow_dispatch`; it does not run on push or pull request).

The audit includes build/test dependencies, even packages that never ship in the
browser bundle. Registry or scanner failures also fail the job; no lockfile is
rewritten by the audit. The tooling refresh requires Vitest 4.1.12 or newer and jsdom 30.1.3 or newer;
the lock resolves mocker 4.1.12 and undici 8.12.4. The unused Vue test utilities
were removed, including their vulnerable formatting dependencies; this theme
uses Vitest and DOM fixtures. The audit addresses development tooling exposure.

Rendered metadata behavior and JSON-LD parsing are covered by django-cast's
post and episode detail tests; this theme's tests guard the shared-template and
minimum-version contract.

### Translations

The theme ships a German catalog in `cast_bootstrap5/locale/de/LC_MESSAGES/`.
Both `django.po` and the compiled `django.mo` are committed and included in the
package, so sites with `USE_I18N = True` and a German active language render the
translated theme strings without running `compilemessages` themselves. Strings
without a German translation fall back to English.

The error pages (`400.html`, `403.html`, `403_csrf.html`, `404.html`,
`500.html`) are translated and carry exactly one
`<meta name="robots" content="noindex, nofollow">`. Blog list, post, episode,
transcript and feed detail pages add `<meta name="robots" content="noindex">`
when the blog has `noindex` set. Transcripts without an episode get the `blog`
context only from django-cast 0.2.71 on; with older versions they render
without the tag. The tag only reaches pages rendered by these templates; a site that overrides one of them needs its own tag (or a
django-cast version that sends the `X-Robots-Tag` header for `noindex` blogs).

The `<html lang>` attribute of `base.html` follows the active language
(`get_current_language`), so a German request renders `lang="de"`. With
`USE_I18N = False` it is the site's `LANGUAGE_CODE`.

After adding or changing `{% translate %}` / `{% blocktranslate %}` strings in
the templates, regenerate the catalog with GNU gettext installed:

```shell
just messages        # makemessages + compilemessages for the theme package
just check-messages  # compare the generated PO/MO pair without modifying sources (CI)
```

Both commands extract and compile in a temporary tree containing only the
fingerprinted HTML, text and Python sources and the working PO/MO catalogs.
Static assets and Python caches are excluded. Each copied file is checked
against its admitted fingerprint as it is staged.
`just check-messages` compares both PO and MO bytes with the working catalogs and
never writes to them, including on extraction/compilation failure or interruption.
The existing POT creation timestamp is retained before compiling for deterministic
comparison; translator edits are compared as part of the current source catalog.
`just messages` keeps existing translations, adds new msgids untranslated (no
fuzzy guesses) and drops strings the templates no longer use. Only after the full
catalog set compiles does it publish each file with an atomic replacement.
Checks and updates share an advisory process lock at `.cache/messages.lock`,
held from the source snapshot through publication/rollback; do not delete this
lock file while commands may be running. Catalog and extraction source fingerprints
include file identity, size, modification time, permission bits and a content digest.
They are rechecked along with the extracted HTML/text/Python inventory after
generation, before each replacement and after the final replacement.
The checks stream SHA-256 fingerprints in 64 KiB chunks. Each fingerprint pass
allows up to 8 MiB per file and 64 MiB total for extraction sources and the
tracked PO/MO catalogs. Both commands require regular files for these inputs and
report the path of a special file such as a named pipe without waiting for it.
Oversized inputs are rejected before staging starts.
A concurrent save refuses the stale result; rerun `just messages` after finishing
the edit. A caught publication error or interruption restores only files still
owned by that attempt, preserving later translator saves, including atomic
saves of identical bytes. A permission change alone keeps the file owned: its
original bytes are restored with the new permission bits. A translator save may leave a PO needing
recompilation, so review and regenerate the pair before committing. If restoring
an owned catalog fails or its ownership cannot be verified during rollback, the
error reports its original copy under `.cache/messages-recovery-*/`.
Failures while removing obsolete backup copies are attached to the original
error with their paths, and cleanup still attempts the other obsolete copies.
Review the retained original against subsequent translator edits before restoring it.
The lock coordinates these commands; unrelated editors must use the same lock
for strict exclusion, since an unsynchronized save can still race the final
check and rename. Avoid editing during publication. An uncatchable process
termination during publication can also require rerunning `just messages`.
The pytest suite checks that `django.mo` matches the translated
entries in `django.po`.

### Run development server

```shell
npx vite
```

## Ordering dropdown outside the search modal

Outside the search modal, the native ordering select stays visible and usable
when Bootstrap's Dropdown plugin is unavailable at initialization. The default
templates load the deferred Bootstrap bundle before the filter module initializes.
Custom templates should keep that order to enable the enhanced dropdown.
The enhanced dropdown preserves the native select's disabled options
and disabled optgroups. Disabled selects (including those in disabled fieldsets)
remain visible as native controls when disabled at initialization. The dropdown
observes live option/optgroup additions,
removals, reordering, labels, values, selected attributes and disabled attributes.
It also rechecks native option node identity before every selection, so a stale
menu item cannot select a replacement option. Programmatic selectedIndex/value
changes still require native `input` or `change` events. Changes to an enclosing
fieldset's disabled state are rechecked on native events and before selection.
A changed selection emits bubbling `input` followed by `change` while the
enhancement still owns the connected select. An input handler that replaces the
select or retires the enhancement ends the sequence after `input`.
A select disabled at initialization stays native until
enhancement is run again.
Search-modal ordering pills share the same disabled-option policy and native
event/reset synchronization. A disabled select remains native at initialization;
after enhancement, disabled attributes are refreshed through native `input` or
`change` events, and click handling always checks the current disabled state.
Establish the option list before enhancement. An empty native value defaults to
newest first only when that option is enabled. Clear all also preserves disabled
selects and skips unavailable reset choices. Enabled selections retain ordinary form
submission and emit bubbling `input` followed by `change` for a changed selection.
If an input handler removes or replaces the select or removes the pill group
from its ordering container, the sequence ends after `input`. External changes
dispatched through `input` or `change`, and form resets, synchronize the displayed
label and active option. Initialization is idempotent. Removing the modal
releases its ordering pill listeners, including
the reset listener on an associated external form, and cancels pending reset
updates. Reconnecting builds one set of pills from the current select value.
The replacement button's accessible name includes both the field
label and the current selected value, including after selection changes and reset.

`initFilterEnhancementsBootstrap()` owns one pending DOMContentLoaded callback
and one document-level listener for bubbling HTMX swaps. The listener keeps
enhancing swap targets after the body is replaced.
`destroyFilterEnhancementsBootstrap()` cancels pending initialization and removes
the document listener, leaving already rendered controls in place.
Reinitialization is supported after teardown.
Each ordering enhancement separately owns an `htmx:beforeCleanupElement`
listener. HTMX cleanup disconnects its observer, removes form/control/menu
listeners, cancels pending reset work, disposes any Bootstrap dropdown instance
and restores the native select. The standalone dropdown restores the select's
original inline `display` declaration and its priority. Reusing the container
can then enhance it exactly once.

## Enlarged gallery images

Ordinary primary clicks and keyboard activation open the enlarged-image modal.
Enhancement first requires an owned thumbnail image/source and an owned modal
with body, footer, source, image and original-image link. Missing or malformed
markup, missing targets and invalid target selectors preserve ordinary link
navigation without changing the last valid modal. Explicit Bootstrap target
selectors must resolve to this gallery's modal; if several elements match (for
example duplicate IDs from blocks without an id), the gallery uses the one it
owns. Previous/next image references
are literal IDs scoped to the gallery, including punctuation and leading digits.
Unmodified, noncomposing Left/Right keys navigate only from gallery-owned
noninteractive content. A successful move prevents native scrolling; editing,
interactive controls, modified keys and end-of-gallery keys retain native behavior.
Modified clicks, non-primary clicks, cancelled events, and links with a download
or another browsing target keep their native browser behavior. After Escape or
the close button finishes hiding the modal, focus returns to the opening
thumbnail if it is still connected. Focus follows the thumbnail whose opening
Bootstrap accepts. Clicks ignored during closing and cancelled opening attempts
leave focus restoration with the accepted opener. Removing the gallery clears
that focus ownership. Another active modal keeps its focus.

Previous/next footer buttons retain their DOM identity during image changes.
Keyboard focus stays on the activated button, moves to the available opposite
button at an endpoint, or falls back to the modal if neither direction remains.
Image-load failures do not move it, and navigation never takes focus from another
control. Unavailable directions use native disabled buttons.

Each enlarged image has a ten-second loading deadline. A failed or timed-out
load clears the spinner and busy state and announces “Could not load image.”
Use “Retry loading image” to try the selected image again, or “Open original
image” to follow its full-size link. Switching images, closing the modal, or
removing the gallery cancels pending listeners and deadlines; old attempts cannot
change a later image's state. A vetoed Bootstrap hide keeps the pending load,
spinner and deadline active, so error recovery remains available.
If Bootstrap throws while opening the modal, the gallery cancels the pending
image load, removes the opening listeners and reports the original error.
Activating a thumbnail again starts a fresh gallery attempt; whether the modal
then opens depends on Bootstrap's own modal state after its failure.

The enlarged image copies the selected thumbnail's full-size image metadata,
including empty alternative text. Attributes absent from the selected image are
removed from the shared modal, so navigation cannot reuse another image's
alternative text or responsive sources. Image loading and aspect-ratio sizing
continue to follow the selected thumbnail.

Removing a gallery (including an HTMX swap) closes its owned Bootstrap modal
through the public hide lifecycle, waits for an opening or closing transition
to finish, then disposes the instance and removes the modal. Its backdrop and
focus trap are released and Bootstrap restores scrolling. Without Bootstrap,
the gallery removes its fallback modal and clears the body lock when no other
modal is active. Teardown preserves an active modal's body lock. Reconnecting
during retirement
uses a fresh modal node; the old transition's callbacks only dispose its retired
node and cannot remove the new instance.

## Scroll to top

Activating the scroll-to-top button focuses the first main-content heading,
falling back to the main landmark. It reads the current reduced-motion preference
at activation: reduced motion jumps immediately; otherwise it scrolls smoothly.
Template overrides using a link keep native link navigation. Ordinary scrolling
never moves focus, and a focused scroll-to-top button stays visible and exposed
to assistive technology until focus leaves it.
With ResizeObserver, content height changes such as late-loading images or
expanded disclosures refresh the visibility threshold and tab order even at
a fixed scroll position. Scroll, viewport resize and content resize updates
share one pending animation frame. Teardown or button replacement disconnects
the observer and cancels and invalidates that frame.
If the destination declines focus, scrolling still happens and the button
immediately removes its temporary focus `tabindex`. A focused destination
keeps the attribute until blur, even after button replacement or teardown, so
focus stays in place. Later changes to the value are preserved.

## Post content enhancements

Post detail pages and list cards wrap long words and links when they exceed
the available line width. This also covers titles and comments. Rich text
iframes shrink to fit the paragraph block, keeping their configured height.
Preformatted code still scrolls inside its own block.

On phones, the page headings of the feed, newsletter and error pages hyphenate
words that are wider than the screen: nine letters or more, on phones up to
384px wide eight letters or more.

Consecutive plain blockquotes merge into one quote with lines in their original
order. Only blockquotes without semantic attributes, separated by ASCII HTML whitespace,
are eligible. Partially enhanced quotes retain existing line wrappers and wrap
all remaining nodes, including appended text, paragraphs, links, images and
comments, before merging; repeated enhancement preserves those nodes. The editor’s
`data-block-key` and the enhancement’s own
`data-cast-blockquote-merged` marker are allowed; intervening prose, comments, and other quote attributes (including cite,
id, class, and language) keep quotes separate and preserve attribution and anchors.

`initPostContentEnhancements()` initializes once, waiting for DOMContentLoaded
when necessary, and enhances connected HTMX swap roots. For `outerHTML` swaps,
the inserted element is enhanced when the original target has been detached.
Quotes that HTMX inserts at the top level of the swap (a direct `outerHTML`
replacement or the children added by `innerHTML`, `afterbegin` and `beforeend`
swaps) are checked again once HTMX removes its transient `htmx-added` and
`htmx-settling` classes. The empty class attribute that cleanup leaves on a
swap root does not split the run. Quotes that `beforebegin` and `afterend`
swaps insert next to the target join a run only when the target is itself a
plain blockquote.
When the swap root is a plain blockquote, enhancement starts at the first quote
in its contiguous sibling run and keeps the surrounding semantic and text
boundaries. Repeated calls are idempotent.
`destroyPostContentEnhancements()` cancels pending initialization and removes the
swap listener; it leaves already rendered content in place. Initialization can
be called again after teardown.

## Theme preference

Selecting a template theme emits a native `submit` event when the enclosing
form owns an enabled, hidden `template_base_dir` input. By default the form
posts the selected theme, CSRF token and return URL. Host pages can handle the
submit event and call `preventDefault()` to keep the current page open.
Incomplete fragments and unrecognized choices retain the clicked control's
default action. Auto, Light and Dark apply locally, including outside a form.

The color mode (Auto, Light, or Dark) is stored in localStorage under
`cast-theme`. If the browser refuses the write (private or restricted contexts,
exceeded quota), the choice still applies for the rest of the page session,
including system color-scheme changes and HTMX swaps; the next full page load
falls back to the stored value, or Auto when none is readable. Other open tabs
synchronize on localStorage changes (including clearing storage), updating the
root and all switchers. A denied-write session choice remains authoritative
until a later write succeeds or another tab stores a new preference that this
tab can read back; unreadable storage, clears and stale events keep it.
Delegated clicks and bubbling HTMX swap events use the document, so replacing
the body keeps the new switchers synchronized and interactive. An `outerHTML`
swap also updates the replacement switcher's label, icon and pressed state to
match the current color mode. Swapping only the menu or a single option inside
a switcher that stays on the page synchronizes that enclosing switcher too, so
new controls show the current mode. Destroying the switcher unregisters those handlers
and storage synchronization. Reinitializing it on the same page restores the
session choice until a preference write succeeds.

Every element marked `data-cast-theme-switcher` (the navigation menu and the
styleguide's floating toggle) is driven by `src/theme/theme-switcher.ts`, so all
of them show the same mode. Do not add a second script that reads `cast-theme`.
