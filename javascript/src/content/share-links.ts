/**
 * Share links below a post. Clicks are handled on the document, so posts put
 * into the page later work without another setup.
 *
 * Only links inside `data-cast-share` are handled: a site's post.html copied from
 * an earlier version has no such element and brings its own inline script.
 */
import { getConnectedSwapRoot } from "@/utils/htmx-swap-root";

const INSTANCE_KEY = "cast-mastodon-instance";
const CONTAINER = "[data-cast-share]";
const COPIED_MS = 2000;
const resetTimers = new WeakMap<Element, number>();

function mastodonInstance(link: HTMLElement): string {
  let instance: string | null = null;
  try { instance = localStorage.getItem(INSTANCE_KEY); } catch { /* storage is blocked */ }
  instance ||= window.prompt(link.dataset.labelInstance ?? "Enter your Mastodon instance (e.g. mastodon.social)");
  return (instance ?? "").trim().replace(/^https?:\/\//, "").replace(/^@/, "").replace(/\/+$/, "");
}

function shareOnFediverse(link: HTMLElement): void {
  const instance = mastodonInstance(link);
  if (!instance) return;
  try { localStorage.setItem(INSTANCE_KEY, instance); } catch { /* storage is blocked */ }
  const text = `${link.dataset.shareTitle ?? ""}\n${link.dataset.shareUrl ?? ""}`;
  window.open(`https://${instance}/share?text=${encodeURIComponent(text)}`, "_blank", "noopener,noreferrer");
}

function showCopied(button: HTMLElement): void {
  const setStatus = (text: string): void => {
    const status = document.getElementById("cast-copy-status");
    if (status) status.textContent = text;
  };
  window.clearTimeout(resetTimers.get(button));
  button.classList.add("copied");
  setStatus(button.dataset.labelCopied ?? "Link copied");
  resetTimers.set(button, window.setTimeout(() => {
    button.classList.remove("copied");
    setStatus("");
  }, COPIED_MS));
}

function onClick(event: MouseEvent): void {
  if (!(event.target instanceof Element)) return;
  const link = event.target.closest<HTMLElement>(
    "[data-cast-share-fediverse], [data-cast-copy-link], [data-cast-web-share]",
  );
  if (!link?.closest(CONTAINER)) return;
  if (link.matches("[data-cast-share-fediverse]")) {
    event.preventDefault();
    shareOnFediverse(link);
  } else if (link.matches("[data-cast-copy-link]")) {
    navigator.clipboard?.writeText(link.dataset.url ?? "").then(() => showCopied(link), () => undefined);
  } else {
    // Rejects when the reader closes the share sheet.
    navigator.share?.({ title: link.dataset.title, url: link.dataset.url }).catch(() => undefined);
  }
}

// Offer only what this browser supports.
export function showSupportedShareLinks(root: ParentNode = document): void {
  root.querySelectorAll<HTMLElement>(`${CONTAINER} [data-cast-copy-link]`).forEach((button) => {
    button.hidden = !navigator.clipboard;
  });
  root.querySelectorAll<HTMLElement>(`${CONTAINER} [data-cast-web-share]`).forEach((button) => {
    button.hidden = !navigator.share;
  });
}

if (typeof document !== "undefined") {
  // A module runs after the page is parsed.
  showSupportedShareLinks();
  document.addEventListener("click", onClick);
  document.addEventListener("htmx:afterSwap", (event) => {
    const root = getConnectedSwapRoot(event);
    if (root) showSupportedShareLinks(root);
  });
}
