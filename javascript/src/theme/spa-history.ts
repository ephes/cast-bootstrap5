/**
 * Back and Forward after switching here from a single-page theme.
 *
 * cast-vue and cast-react switch the theme by reloading the current page. The
 * other history entries they made still belong to the same tab session: going
 * to one changes only the address, and nothing here renders that page. Reload
 * then. Entries of other scripts stay theirs.
 */
const withoutHash = (href: string): string => href.split("#")[0];

let displayed = withoutHash(window.location.href);
let pagedHere = false;

// vue-router stores `position` in each entry, cast-react's router `key`.
function isSpaEntry(state: object): boolean {
  return "position" in state || "key" in state;
}

// Path and filters: what the pages of one list have in common.
function listOf(href: string): string {
  const url = new URL(href);
  url.searchParams.delete("page");
  return url.pathname + url.search;
}

// A list entry htmx made before such a reload. Its snapshot holds only the posts
// and paging, so it fits no other page: neither a post nor the list with other filters.
function isUnusableHtmxEntry(state: object): boolean {
  return "htmx" in state && !pagedHere && listOf(window.location.href) !== listOf(displayed);
}

function onPopState(event: PopStateEvent): void {
  const state: unknown = event.state;
  if (typeof state !== "object" || state === null || withoutHash(window.location.href) === displayed) return;
  if (isSpaEntry(state) || isUnusableHtmxEntry(state)) {
    event.stopImmediatePropagation();
    window.location.reload();
  }
}

// Capture: decide before htmx's own popstate handler restores anything.
window.addEventListener("popstate", onPopState, true);
// htmx pagination moves the address together with the content.
["htmx:pushedIntoHistory", "htmx:replacedInHistory", "htmx:historyRestore"].forEach((name) => {
  document.addEventListener(name, () => {
    displayed = withoutHash(window.location.href);
    pagedHere = true;
  });
});

export {};
