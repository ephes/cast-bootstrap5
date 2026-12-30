# Changelog

## Unreleased

- List the newest month first in the search modal also when it was opened on a page
  filtered to a single month. Going back to all months put the oldest first.

- Show the image of an HTMX gallery that is opened in a post list. It opened
  below its own backdrop: the page went grey, no image was visible, and only
  the Escape key closed it. Going back with such a gallery open now closes it;
  the backdrop stayed over the list and blocked it.

- Follow a pagination link as an ordinary link when its HTMX request fails.
  Without a connection or after a server error, tapping it did nothing.

- Keep months, tags and categories in order in the search modal. After a filter
  was removed again, the options it had hidden came back at the end of the list.

- Keep the theme selection page within the screen on phones. Its heading was
  wider than the screen in German.

- Blur the page behind the sticky navigation bar in Safari before 18, where it
  showed through the open menu.

- Page the HTMX gallery with the arrow keys under the documented
  Content-Security-Policy. Without `unsafe-eval`, every key pressed on the page
  loaded the previous and the next image, also with the gallery closed. The
  gallery bundle handles the keys now, for buttons with
  `data-cast-gallery-key`. A site's own `gallery_modal.html` keeps its
  behavior; to take over the fix, copy the two triggers from the theme.

- Correct the installation steps in the README. They named `crispy_forms` a second
  time, which stops Django, and left out the `DJANGO_VITE` entry of the theme, without
  which every page in the theme answers with an error 500.

- Give the syntax highlighting of code blocks a contrast of at least 4.5:1 in
  light and dark mode. Comments, exceptions and other parts of the code were too
  faint. The hues stay the same. The colors also hold on the code backgrounds of
  wersdoerfer.de and python-podcast.de.

- Break words that are wider than the screen. Long page titles in the menu of
  narrow screens, search terms, tags and categories in the active filters, blog
  titles on the feed page, and titles, text and speaker names on the transcript
  page made the whole page scroll sideways. The page header cut off long blog
  titles and descriptions, and long tags and categories ran out of the search
  modal.

- Say so when a post list is empty: "No posts match the current filter
  combination." for a search or filter without a match, "No posts yet." for a
  blog or podcast without posts, both also in German. The page showed nothing
  below its heading.

- Update dependencies, among them undici 8.14.1 and tldts 7.6.10, which only the
  JavaScript tests use.

- Keep the feed, newsletter and error pages within the screen on phones. One
  long word in the page heading ("Abonnieren", "Newsletter") was wider than the
  screen, and the whole page scrolled sideways. Such words are hyphenated now.

- Arrow keys no longer page a closed HTMX gallery. After closing it, every left
  or right arrow key on the page, also while writing a comment, loaded the
  gallery modal again.

- Leave out the "Podcast Feeds" table on the feed page of a podcast without
  episodes. It had no rows.

- Update Vite to 7.3.8, parse5 to 8.1.1 and postcss-selector-parser to 7.2.1 for
  their advisories. The shipped bundles are unchanged.

- Remove the static files `js/image-gallery-bs5.js`,
  `js/image-gallery-bs5_with_prefetch.js` and `js/jquery/jquery-3.7.1.min.js`.
  No template loads them; the gallery is part of the Vite bundle. A site
  template that still loads one of them needs its own copy.

- Report the right `cast_bootstrap5.__version__`; it still said 0.0.77.

- Name the date, tag and category filter groups in the search modal for screen
  readers: each group of links is now a `role="group"` labelled by its panel
  heading.

- Publish the hash of the inline color-mode script as
  `cast_bootstrap5.csp.COLOR_MODE_SCRIPT_HASH`, computed from the shipped
  script, so a Content-Security-Policy can allow it without a nonce.

- Move the share links of a post from an inline script into the
  `post-content-enhancements` bundle. The text after copying comes from
  `data-label-copied`. A site's own `post.html` keeps working with its copy of
  the inline script; with `data-cast-share` around the links it can drop it
  (see the README).

- Underline links in the small print of the newsletter form. They differed from
  the text only by color.

- Back shows the right page after switching here from cast-vue or cast-react.
  Entries those themes had made only changed the address, and the page of the
  switch stayed on screen. The page is now loaded for them.

- Open the gallery again after paging and Back. The opened modal lives at the
  end of the body, so the list htmx stored for Back had a gallery without its
  modal, and a click left the page for the JPEG. The modal now returns to its
  gallery before htmx stores the page.

- Show a Podlove player that was loaded in the list only once after paging and
  Back. The stored list contained the loaded player, which came back as an empty
  box above the new one; htmx now stores the placeholder with its play button.

- Name the media type of the stream in the Twitter player card
  (`podcast_audio_mime_type`, django-cast 0.2.71+) instead of always
  `audio/mp4`, and leave out the player card and `og:audio` of an episode
  without a stream.

- Render pages on sites without a URL named `home`: the Home link then points to
  the root page of the Wagtail site. Before, every page failed with a server
  error.

- Give the blog index a title (the page's SEO title or title).

- Keep long titles, links, comments and fixed-width rich text iframes within
  the post or list card on narrow screens.

- Open the right modal for galleries whose StreamField block has no id (for
  example blocks written by django-cast's editor API before it assigned ids).
  Such blocks rendered `imageGalleryModal-None` in every gallery, so a click
  in the second or later gallery fell through to the JPEG. `gallery.html` and
  `gallery_htmx.html` now take their DOM ids from the new
  `bootstrap5_gallery_id` tag (`cast_bootstrap5_gallery`), which keeps the
  block id and otherwise derives a stable `auto-…` id from the gallery's
  position in the body loops and its images and captions.
  `gallery_thumbnail.html` falls back to `block.id` for overridden gallery
  templates that do not set `gallery_id`. The gallery script also picks its
  own modal when several elements match a thumbnail's `data-bs-target`.

- Complete the German theme catalog, including post sharing, the Mastodon
  prompt, search and filter announcements, and Podlove playback and retry
  controls. Omit the author and separating comma on posts without an owner.

- Support CSP nonces for the inline color-mode script, use the
  post teaser for search descriptions when django-cast supplies it, and include
  feed links when its autodiscovery tag is available. Translate the Home link in all navbar layouts and give
  decorative gallery placeholders empty alternative text.
- Update the development lock to Wagtail 8.0.2.

- Render django-cast's newsletter pages (signup, confirmation, unsubscribe) in
  the theme layout through `cast/bootstrap5/newsletter/base.html`, with navbar,
  skip link and a single `noindex` robots tag. `cast.css` styles the newsletter
  form; the submit button has dark text on the accent color for at least 4.5:1
  contrast in light and dark mode, and the email field outline has 3:1.

- Show the newsletter signup form in a "By email" section ("Per E-Mail") on
  the feed detail page while the newsletter is enabled. The new
  `bootstrap5_newsletter_signup_form` tag in `cast_bootstrap5_newsletter`
  renders nothing with django-cast releases before 0.2.71, which have no
  signup form tag, and gives the form the `lang` of the template it renders
  (the newsletter's language, or English as django-cast's fallback).

- Translate the error pages (400, 403, CSRF 403, 404, 500) and give each one a
  single `noindex, nofollow` robots tag. Gallery labels, the navbar toggle and
  layout preview and the pagination landmark are translatable too, with German
  translations. The JavaScript gallery takes its previous/next, loading and
  error texts from `data-label-*` attributes rendered by `gallery.html`.

- Add the blog `noindex` robots tag to the transcript and feed detail pages.

- Relock the development environment on django-cast `develop` (0.2.71), which
  brings Pillow 13.0.0 and Soup Sieve 4.1.4, and raise filelock to 4.4.2,
  virtualenv to 21.17.2 and tornado to 6.6.2 for their advisories. The lockfile
  now covers Python 3.11.5 and newer, matching django-cast's floor; published
  metadata still says `requires-python = ">=3.11"`.

- Update the development lockfile to Django 5.2.20 on Python 3.11 and
  Django 6.1.4 on Python 3.12 and newer.

- Preserve search response errors and decoded results if stream reader cleanup
  fails.

- Release the paging mask promptly when HTMX retargets a paging response
  outside the paging area.

- Keep recently reused typeahead suggestions in the cache when it fills up.

- Preserve fixed endpoint query parameters in typeahead suggestion requests.

- Keep facet groups expanded during modal refreshes and restore keyboard focus
  to the expansion toggle or the group's “All” link when the toggle is hidden.

- Preserve fixed endpoint query parameters in search facet requests and scope
  cached counts to those parameters.

- Refresh standalone facet overflow and its count when the group's
  `data-limit` changes in place.

- Keep the standalone ordering select usable when Bootstrap's Dropdown plugin
  is unavailable.

- Scope cached search facet counts to the current endpoint after reconnecting.

- Resume interrupted facet updates when a reconnected search modal is reopened.

- Follow a new color mode stored by another tab after a failed write in this
  tab, once storage is readable again.

- Synchronize theme controls when HTMX replaces only the menu or an option
  inside a surviving theme switcher.

- Synchronize replacement theme switchers after HTMX `outerHTML` swaps.

- Merge quote runs around content inserted by HTMX `outerHTML` swaps, and
  merge top-level quotes inserted by `innerHTML`, `afterbegin` and `beforeend`
  swaps once HTMX settles.

- Restore the standalone ordering select's inline `display` value and
  `!important` priority during HTMX cleanup.

- Skip the search-modal ordering select's `change` event when its `input`
  handler retires the select or pill group.

- Keep a shared focus trap's fallback `tabindex` until the final trap on the
  container deactivates, preserving author-supplied values.

- Submit template-theme choices only when the form has an enabled hidden
  `template_base_dir` field. Preserve the default action for unwired choices.

- Release the paging mask on abort, network error or timeout even if the HTMX
  request trigger has been detached.

- Mask mounted players and bypass the view transition for current HTMX responses
  retargeted into the paging area.

- Skip the ordering select's `change` event when an `input` handler retires
  the select or its enhancement.

- Dispose the Bootstrap dropdown instance when HTMX retires an ordering control.

- Release the paging mask when a host vetoes an HTMX response using
  `htmx:before-swap`, preserving any newer request's mask.

- Keep color choices made with blocked storage when the theme switcher is
  destroyed and reinitialized on the same page.

- Allow a bounded post-link prefetch retry after an owned prefetch link is
  detached, reusing any live matching link.

- Restart the Podlove reveal fallback for a surviving masked iframe when
  the replacement iframe is removed.

- Keep the Podlove loading mask in place until the replacement iframe loads
  or reaches its fallback timeout when an older iframe still has a pending reveal.

- Submit template-theme changes through the native form event so host pages
  can intercept the POST.

- Refresh scroll-to-top visibility and keyboard availability when content
  changes the page height at a fixed scroll position.

- Release the paging mask when an HTMX `beforeOnLoad` veto cancels response
  processing, preserving the mask for any newer paging request.

- Discard failed post-link prefetch insertions and allow one user-triggered
  retry while preserving ordinary link interactions.

- Retire gallery opening listeners and pending image loading when Bootstrap
  throws during modal opening, so a later thumbnail activation starts a fresh
  gallery attempt.

- Restore gallery focus to the thumbnail that opened the modal when Bootstrap
  ignores another thumbnail click during closing.

- Release the original paging mask and refresh player presence when an HTMX
  paging response settles on a different target.

- Release the Podlove paging mask when HTMX completes a response without
  swapping, including HTTP 204 under the default response rules.

- Release search-modal ordering pill listeners and pending form reset work when
  the modal is removed. Reconnecting restores one set of ordering pills.

- Reject dynamic facet responses that use the reserved empty slug in an
  ordinary option, preserving the current filters and the single “All” choice.

- Release the scroll-to-top button's temporary tabindex immediately when its
  destination declines focus. The page still scrolls to the top.

- Renew the temporary Podlove iframe mask when pagination requests overlap,
  preserving the loading mask for iframes awaiting their first reveal.

- Preserve Podlove configuration URL encoding and fragments when selecting a
  color scheme, leaving URLs with an explicit `color_scheme` intact.

- Cancel pending typeahead work when Tab dismisses suggestions, so late responses
  cannot reopen the list while focus stays on the search input.

- Clear displayed suggestions on disconnect so a reconnected search field
  cannot select options from a previous query.

- Merge a plain blockquote targeted by an HTMX swap with its contiguous plain
  siblings on either side.

- Skip blockquote enhancement for HTMX swap targets that have been detached.

- Preserve translation publication errors and recovery paths when backup cleanup
  fails, and continue removing the other obsolete copies.

- Detect permission changes during translation generation, and keep later
  catalog permission changes when publication rollback restores the original
  catalog bytes.

- Keep facet and ordering enhancements active for HTMX swaps after a body
  replacement, with teardown removing the swap listener from the document.

- Mask the paging list and player iframes only when HTMX is about to send
  the request, so late cancellation preserves the current paging state.

- Reuse matching prefetch links with mixed-case or multiple relation tokens,
  while preserving externally owned hints during teardown.

- Skip new post-link prefetches while the browser reports Save-Data enabled.

- Stage only fingerprinted translation sources and catalogs, so unrelated
  package files are excluded from translation builds.

- Reject non-regular translation inputs with a path-specific error so named
  pipes cannot block catalog checks or updates.

- Stream translation source fingerprints and reject oversized inputs before
  staging, with an 8 MiB file limit and a 64 MiB total limit per pass.

- Retain and report the original catalog when rollback of an owned translation
  publication fails or its ownership cannot be verified.

- Release the scroll-to-top focus tabindex on blur and teardown while preserving
  later changes to its value; a still-focused destination keeps it until blur.

- Keep theme switching active after a body replacement and remove delegated
  document listeners on teardown.

- Keep a newer Bootstrap modal show locked when an earlier cancelled show of the
  same element rolls back, preserving shared search locks and removal cleanup.

- Cancel unread suggestion and facet response bodies when rejecting their status
  or endpoint, without waiting for cancellation or replacing the original failure.

- Batch Podlove observer rebinding across synchronous player removals, keeping
  list cleanup linear while preserving queued sibling records and fencing stale
  deliveries across reconnection.
- Offer the deliberate Play control when IntersectionObserver is unavailable or
  its constructor is refused, retaining keyboard activation, retry and clean
  disconnect/reconnect behavior without automatic playback. A source change
  while playing in that fallback restarts without leaving an inert Play button.
- Index native radio groups once per Tab keypress to avoid quadratic focus work,
  preserving focused/checked/fallback order, external checked members and form
  and shadow-root ownership.

- Serialize catalog checks/updates and refuse stale source generations before
  publication; roll back only outputs still owned by the failed attempt so
  concurrent translator saves survive generation and publication failures.

- Rebuild purged Bootstrap CSS from the pristine, exactly pinned 5.3.8 package
  input so newly used classes return on subsequent runs without restoring files.

- Release removed Bootstrap modal scroll owners at HTMX cleanup or DOM removal,
  retaining other owners and disconnecting unused removal observation.
- Preserve newer search overlay focus when closing older instances and restore
  focus only to an eligible connected trigger within the remaining trap.
- Preserve native facet/Clear link gestures and give search shortcuts and Escape
  one eligible overlay owner, respecting already handled key events. Disabled
  links also ignore middle clicks (auxclick), and a backdrop click that moved
  focus to the page body still returns focus to the trigger.
- Reset connected Podlove players once for synchronous source/config/template/embed
  changes, fencing old initialization and iframe work while retaining the
  document's embed implementation identity. Attributes delivered during
  custom-element upgrade are the initial source, not a change.
- Retire stale player intersection deliveries across removal/reconnection while
  preserving queued records and observation for other players.

- Keep named radio groups to one effective modal Tab stop, respecting form
  ownership, checked state, eligibility and positive tabindex order; preserve
  native arrow-key selection and independent unnamed radios. Tab from a focused
  unchecked member leaves its group, and traps inside a shadow root read the
  checked member and the focused control from that shadow root.
- Give overlapping theme focus traps one active keyboard owner; closing the
  current trap resumes the previous connected container without older traps
  stealing Tab or retaining listeners after deactivation.

- Reconcile native search-form resets after defaults apply, cancel obsolete work
  and defer refresh while closed; preserve cancelled resets.
- Preserve gallery footer controls and keyboard focus through navigation and
  loading failures, with native disabled controls and endpoint focus fallback.

- Bind suggestions to Cast-normalized queries and retire pending publications on
  Escape; deliberate input or arrow navigation can resume suggestions. Arrow keys
  never restart a pending debounce or in-flight request for the current query.

- Reject malformed UTF-8 and redirected or foreign-endpoint search responses before
  caching suggestions or changing facets; keep ordinary form search available.

- Preserve initialized Podlove playback through theme changes, retaining the
  instance's original skin; bind script loading/retries to one canonical embed
  URL per document and show a retryable error for conflicting implementations.
- Fence delayed player observation by connection generation and remove retired
  iframe hosts on disconnect so reconnect starts with one fresh instance;
  revealed facade players restore their original facade markup and play button.
- Refresh facet ownership after inner swaps, release old listeners, and keep all
  native links visible when a usable toggle is absent or removed.
- Preserve unwrapped tails of partially enhanced blockquotes during merging.
- Generate translation catalogs in isolation: checks never modify source PO/MO
  files, and updates stage the complete set before publication with rollback on
  caught publication failures.

- Fence HTMX paging masks and transitions by request identity, including replaced
  paging elements and late errors or settle timers; requests cancelled in
  `htmx:beforeRequest` do not take ownership.
- Keep enhanced ordering menus synchronized with live native options and release
  their listeners, observers and reset work during HTMX cleanup.
- Preserve gallery image loading when Bootstrap hide is vetoed, isolate retiring
  modal nodes on reconnect, and respect native arrow-key ownership.
- Bound facet responses to 256 KiB, 500 options per group and 1,000 total before
  caching or changing filters, and preserve keyboard focus across facet refresh.
- Preserve ordinary gallery links for unusable markup or modal targets, resolve
  image navigation IDs literally within their gallery, and share search/Bootstrap
  body scroll ownership while restoring the prior inline overflow value; shown
  modals removed without hiding no longer keep the page scroll locked.
