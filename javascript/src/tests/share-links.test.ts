import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { showSupportedShareLinks } from "@/content/share-links";

const CONTROLS = `
  <a href="#" data-cast-share-fediverse data-label-instance="Instanz?" data-share-url="https://example.com/a/" data-share-title="Tom &amp; Tim"><svg></svg></a>
  <button data-cast-copy-link data-label-copied="Link kopiert" data-url="https://example.com/a/"><svg></svg></button>
  <button data-cast-web-share data-url="https://example.com/a/" data-title="Tom &amp; Tim" hidden></button>`;
const LINKS = `<nav data-cast-share>${CONTROLS}</nav><span id="cast-copy-status"></span>`;

function click(selector: string): MouseEvent {
  const event = new MouseEvent("click", { bubbles: true, cancelable: true });
  document.querySelector(selector)!.dispatchEvent(event);
  return event;
}

function support(name: "clipboard" | "share", value: unknown): void {
  Object.defineProperty(navigator, name, { configurable: true, value });
}

describe("share links", () => {
  const stored = new Map<string, string>();

  beforeEach(() => {
    stored.clear();
    vi.stubGlobal("localStorage", {
      getItem: (key: string) => stored.get(key) ?? null,
      setItem: (key: string, value: string) => stored.set(key, value),
    });
    document.body.innerHTML = LINKS;
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
    support("clipboard", undefined);
    support("share", undefined);
  });

  it("asks for the Mastodon instance once and shares title and address there", () => {
    const prompt = vi.spyOn(window, "prompt").mockReturnValue(" https://@mastodon.example/ ");
    const open = vi.spyOn(window, "open").mockReturnValue(null);
    expect(click("[data-cast-share-fediverse] svg").defaultPrevented).toBe(true);
    click("[data-cast-share-fediverse]");
    expect(prompt).toHaveBeenCalledExactlyOnceWith("Instanz?");
    expect(open).toHaveBeenCalledTimes(2);
    expect(open).toHaveBeenLastCalledWith(
      `https://mastodon.example/share?text=${encodeURIComponent("Tom & Tim\nhttps://example.com/a/")}`,
      "_blank",
      "noopener,noreferrer",
    );
  });

  it("opens nothing when the instance prompt is cancelled", () => {
    vi.spyOn(window, "prompt").mockReturnValue(null);
    const open = vi.spyOn(window, "open").mockReturnValue(null);
    expect(click("[data-cast-share-fediverse]").defaultPrevented).toBe(true);
    expect(open).not.toHaveBeenCalled();
    expect(stored.size).toBe(0);
  });

  it("leaves the links of an older post.html to its own inline script", () => {
    document.body.innerHTML = CONTROLS;
    const open = vi.spyOn(window, "open").mockReturnValue(null);
    const writeText = vi.fn().mockResolvedValue(undefined);
    const share = vi.fn().mockResolvedValue(undefined);
    support("clipboard", { writeText });
    support("share", share);
    stored.set("cast-mastodon-instance", "mastodon.example");
    showSupportedShareLinks();
    expect(document.querySelector<HTMLElement>("[data-cast-web-share]")!.hidden).toBe(true);
    click("[data-cast-share-fediverse]");
    click("[data-cast-copy-link]");
    click("[data-cast-web-share]");
    for (const action of [open, writeText, share]) expect(action).not.toHaveBeenCalled();
  });

  it("copies the link and confirms it for two seconds", async () => {
    vi.useFakeTimers();
    const writeText = vi.fn().mockResolvedValue(undefined);
    support("clipboard", { writeText });
    click("[data-cast-copy-link] svg");
    await vi.advanceTimersByTimeAsync(0);
    const button = document.querySelector("[data-cast-copy-link]")!;
    const status = document.getElementById("cast-copy-status")!;
    expect(writeText).toHaveBeenCalledWith("https://example.com/a/");
    expect(button.classList.contains("copied")).toBe(true);
    expect(status.textContent).toBe("Link kopiert");
    await vi.advanceTimersByTimeAsync(2000);
    expect(button.classList.contains("copied")).toBe(false);
    expect(status.textContent).toBe("");
  });

  it("offers copying and the share sheet only where the browser supports them", () => {
    const copy = document.querySelector<HTMLElement>("[data-cast-copy-link]")!;
    const share = document.querySelector<HTMLElement>("[data-cast-web-share]")!;
    showSupportedShareLinks();
    expect([copy.hidden, share.hidden]).toEqual([true, true]);
    support("clipboard", { writeText: vi.fn() });
    support("share", vi.fn());
    document.body.dispatchEvent(new CustomEvent("htmx:afterSwap", { bubbles: true, detail: { target: document.body } }));
    expect([copy.hidden, share.hidden]).toEqual([false, false]);
  });

  it("opens the share sheet and ignores that the reader closed it", async () => {
    const share = vi.fn().mockRejectedValue(new DOMException("", "AbortError"));
    support("share", share);
    click("[data-cast-web-share]");
    await Promise.resolve();
    expect(share).toHaveBeenCalledWith({ title: "Tom & Tim", url: "https://example.com/a/" });
  });
});
