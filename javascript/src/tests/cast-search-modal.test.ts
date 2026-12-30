import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import CastSearchModal, { buildOrderingPills, initModalFacetToggles, FACET_DEBOUNCE_MS } from "@/search/cast-search-modal";

// jsdom has no layout; browser/focus.e2e.ts covers native geometry.
function markVisible(element: HTMLElement): void {
  vi.spyOn(element, "getClientRects").mockReturnValue([{} as DOMRect] as unknown as DOMRectList);
}

type MarkupOptions = {
  dynamic?: boolean;
  suggestions?: boolean;
  valuedGroups?: boolean;
};

function buildModalMarkup(options: MarkupOptions = {}): string {
  const { dynamic = false, suggestions = false, valuedGroups = true } = options;
  const dynamicAttribute = dynamic ? ' data-cast-dynamic-facets-url="/api/facet_counts/1/"' : "";
  const suggestionsAttribute = suggestions
    ? ' data-cast-search-suggestions-url="/api/search-suggestions/1/"'
    : "";
  const tagGroupAttr = valuedGroups ? 'data-cast-facet-group="tag_facets"' : "data-cast-facet-group";
  const dateGroupAttr = valuedGroups ? 'data-cast-facet-group="date_facets"' : "data-cast-facet-group";
  const categoryGroupAttr = valuedGroups
    ? 'data-cast-facet-group="category_facets"'
    : "data-cast-facet-group";

  return `
    <button type="button" data-cast-search-trigger>Open</button>
    <cast-search-modal data-trigger="[data-cast-search-trigger]"${dynamicAttribute}${suggestionsAttribute}>
      <div class="cast-search-overlay" data-cast-search-overlay hidden>
        <div class="cast-search-modal">
          <form action="/blog/" method="get" class="cast-search-modal-form" data-cast-search-form>
            <input type="text" name="search" value="">
            <button type="button" data-cast-search-close>Close</button>
            <ul id="suggestions" data-cast-search-suggestions hidden></ul>
            <div data-cast-suggestion-status></div>
            <div data-cast-suggestion-loading hidden></div>

            <div class="cast-search-modal-body">
              <div data-cast-facet-loading hidden>Loading</div>
              <div data-cast-facet-status aria-live="polite"></div>

              <details class="cast-modal-filter-panel" data-cast-filter-panel="date_facets">
                <summary>Date</summary>
                <div>
                  <div ${dateGroupAttr} data-limit="5">
                    <div class="cast-date-facet-container">
                      <div class="cast-date-facet-item"><a href="/blog/?date_facets=2026-01">2026-01 (1)</a></div>
                      <div class="cast-date-facet-item"><a href="/blog/">All (3)</a></div>
                    </div>
                  </div>
                </div>
              </details>

              <details class="cast-modal-filter-panel" data-cast-filter-panel="tag_facets">
                <summary>Tags</summary>
                <div>
                  <div ${tagGroupAttr} data-limit="2">
                    <div class="cast-date-facet-container">
                      <div class="cast-date-facet-item"><a href="/blog/?tag_facets=python" class="selected">Python (2)</a></div>
                      <div class="cast-date-facet-item"><a href="/blog/?tag_facets=legacy">Legacy (1)</a></div>
                      <div class="cast-date-facet-item"><a href="/blog/">All (3)</a></div>
                    </div>
                  </div>
                  <button type="button" data-cast-facet-toggle hidden>
                    <span data-show-text>Show all</span>
                    <span data-hide-text hidden>Show fewer</span>
                  </button>
                </div>
              </details>

              <details class="cast-modal-filter-panel" data-cast-filter-panel="category_facets">
                <summary>Categories</summary>
                <div>
                  <div ${categoryGroupAttr} data-limit="5">
                    <div class="cast-date-facet-container">
                      <div class="cast-date-facet-item"><a href="/blog/?category_facets=til">Today I Learned (2)</a></div>
                      <div class="cast-date-facet-item"><a href="/blog/">All (3)</a></div>
                    </div>
                  </div>
                </div>
              </details>
            </div>

            <div class="cast-modal-ordering-panel" data-cast-filter-panel="o">
              <div id="div_id_o">
                <select name="o">
                  <option value="">Default</option>
                  <option value="-visible_date">Date desc</option>
                  <option value="visible_date">Date asc</option>
                </select>
              </div>
            </div>

            <a href="/blog/" class="cast-btn-clear">Clear</a>
            <div data-cast-no-results hidden>No results</div>
            <button type="submit">Search</button>
          </form>
        </div>
      </div>
    </cast-search-modal>
  `;
}

function getModalElement(): CastSearchModal {
  return document.querySelector("cast-search-modal") as CastSearchModal;
}

function jsonResponse(payload: unknown): Promise<Response> {
  return Promise.resolve(new Response(JSON.stringify(payload)));
}

function modalResponse(overrides: Partial<Record<"result_count", number>> = {}): object {
  return {
    mode: "modal",
    result_count: overrides.result_count ?? 2,
    groups: {
      date_facets: {
        selected: "",
        all_count: 2,
        options: [
          { slug: "2026-02", name: "2026-02", count: 1 },
          { slug: "2026-01", name: "2026-01", count: 1 },
        ],
      },
      tag_facets: {
        selected: "django",
        all_count: 5,
        options: [
          { slug: "python", name: "python", count: 2 },
          { slug: "django", name: "django", count: 1 },
          { slug: "newtag", name: "newtag", count: 0 },
          { slug: "python", name: "python", count: 2 },
        ],
      },
      category_facets: {
        selected: "til",
        all_count: 2,
        options: [
          { slug: "til", name: "Today I Learned", count: 2 },
          { slug: "weeknotes", name: "WeekNotes", count: 0 },
        ],
      },
    },
  };
}

describe("cast-search-modal", () => {
  beforeEach(() => {
    document.body.innerHTML = buildModalMarkup();
    markVisible(document.querySelector<HTMLElement>('[data-cast-search-trigger]')!);
    vi.unstubAllGlobals();
    vi.useRealTimers();
  });

  afterEach(async () => {
    document.body.replaceChildren();
    await Promise.resolve();
    document.body.style.overflow = "";
    vi.unstubAllGlobals();
    vi.useRealTimers();
  });

  it.each([false, true])("keeps a newer show after cancelled-show rollback (search owner: %s)", async searchOpen => {
    document.body.style.overflow = "scroll";
    const modal = document.createElement("div");
    modal.className = "modal";
    document.body.append(modal);
    modal.addEventListener("show.bs.modal", event => event.preventDefault(), { once: true });
    modal.dispatchEvent(new Event("show.bs.modal", { bubbles: true, cancelable: true }));
    modal.dispatchEvent(new Event("show.bs.modal", { bubbles: true, cancelable: true }));
    document.body.style.overflow = "hidden"; // Accepted Bootstrap show
    if (searchOpen) getModalElement().openModal();
    await Promise.resolve();
    if (searchOpen) getModalElement().closeModal();
    expect(document.body.style.overflow).toBe("hidden");
    modal.dispatchEvent(new Event("hidden.bs.modal", { bubbles: true }));
    expect(document.body.style.overflow).toBe("scroll");
  });

  it.each([false, true])("rolls back a lone cancelled show (search owner: %s)", async searchOpen => {
    document.body.style.overflow = "scroll";
    const modal = document.createElement("div");
    modal.className = "modal";
    document.body.append(modal);
    if (searchOpen) getModalElement().openModal();
    modal.addEventListener("show.bs.modal", event => event.preventDefault(), { once: true });
    modal.dispatchEvent(new Event("show.bs.modal", { bubbles: true, cancelable: true }));
    await Promise.resolve();
    expect(document.body.style.overflow).toBe(searchOpen ? "hidden" : "scroll");
    if (searchOpen) getModalElement().closeModal();
    expect(document.body.style.overflow).toBe("scroll");
  });

  it.each([false, true])("releases a removed Bootstrap scroll owner (search owner: %s)", async searchOpen => {
    document.body.style.overflow = "scroll";
    const modal = document.createElement("div");
    modal.className = "modal";
    document.body.append(modal);
    modal.dispatchEvent(new Event("show.bs.modal", { bubbles: true }));
    document.body.style.overflow = "hidden"; // Bootstrap's own show effect
    if (searchOpen) getModalElement().openModal();
    modal.remove(); // HTMX removes a shown owner without a hidden event
    await Promise.resolve();
    expect(document.body.style.overflow).toBe(searchOpen ? "hidden" : "scroll");
    if (searchOpen) getModalElement().closeModal();
    expect(document.body.style.overflow).toBe("scroll");
  });

  it("releases Bootstrap ownership at HTMX cleanup and preserves a second Bootstrap owner", () => {
    document.body.style.overflow = "scroll";
    const wrapper = document.createElement("div");
    wrapper.innerHTML = '<div class="modal"></div>';
    const second = document.createElement("div");
    second.className = "modal";
    document.body.append(wrapper, second);
    for (const modal of [wrapper.firstElementChild!, second]) {
      modal.dispatchEvent(new Event("show.bs.modal", { bubbles: true }));
      document.body.style.overflow = "hidden";
    }
    wrapper.dispatchEvent(new Event("htmx:beforeCleanupElement", { bubbles: true }));
    expect(document.body.style.overflow).toBe("hidden");
    second.dispatchEvent(new Event("hidden.bs.modal", { bubbles: true }));
    expect(document.body.style.overflow).toBe("scroll");
  });

  it("closing an older search preserves the newer overlay's focus", () => {
    const first = getModalElement();
    const second = first.cloneNode(true) as CastSearchModal;
    const trigger = document.querySelector<HTMLButtonElement>('[data-cast-search-trigger]')!;
    markVisible(trigger);
    document.body.append(second);
    first.openModal();
    second.openModal();
    const secondInput = second.querySelector('input')!;
    expect(document.activeElement).toBe(secondInput);
    first.closeModal();
    expect(document.activeElement).toBe(secondInput);
    second.closeModal();
    expect(document.activeElement).toBe(trigger);
  });

  it("does not return focus to a removed or disabled search trigger", () => {
    const modal = getModalElement();
    const trigger = document.querySelector<HTMLButtonElement>('[data-cast-search-trigger]')!;
    markVisible(trigger);
    modal.openModal();
    trigger.disabled = true;
    modal.closeModal();
    expect(document.activeElement).not.toBe(trigger);
    modal.openModal();
    trigger.remove();
    modal.closeModal();
    expect(document.activeElement).not.toBe(trigger);
  });

  it.each(["open", "cancelled", "closed"])("reconciles native reset when %s", async mode => {
    vi.useFakeTimers();
    document.body.innerHTML = buildModalMarkup({ dynamic: true, suggestions: true });
    const pending: { signal: AbortSignal; resolve: (value: Response) => void }[] = [];
    const fetchMock = vi.fn((_url: string, options: RequestInit) => new Promise<Response>(resolve => {
      pending.push({ signal: options.signal as AbortSignal, resolve });
    }));
    vi.stubGlobal("fetch", fetchMock);
    document.querySelector<HTMLButtonElement>('[data-cast-search-trigger]')!.click();
    const input = document.querySelector<HTMLInputElement>('[name="search"]')!;
    const form = input.form!;
    input.defaultValue = "default query";
    input.value = "obsolete";
    input.dispatchEvent(new Event("input"));
    await vi.advanceTimersByTimeAsync(300);
    expect(pending).toHaveLength(2);
    if (mode === "closed") document.querySelector<HTMLButtonElement>('[data-cast-search-close]')!.click();
    if (mode === "cancelled") form.addEventListener("reset", event => event.preventDefault(), { once: true });
    form.reset();
    await vi.advanceTimersByTimeAsync(0);
    expect(input.value).toBe(mode === "cancelled" ? "obsolete" : "default query");
    expect(pending.every(request => request.signal.aborted)).toBe(mode !== "cancelled");
    if (mode === "cancelled") return;
    const selected = document.querySelector<HTMLAnchorElement>('[data-cast-facet-group="tag_facets"] a.selected')!;
    expect(new URL(selected.href).searchParams.get("search")).toBe("default query");
    expect(new FormData(form).get("search")).toBe("default query");
    pending.forEach(request => request.resolve(new Response(JSON.stringify(modalResponse()))));
    await vi.advanceTimersByTimeAsync(0);
    expect(document.querySelector('[data-cast-facet-status]')!.textContent).not.toBe("Filters updated.");
    if (mode === "closed") {
      await vi.advanceTimersByTimeAsync(300);
      expect(fetchMock).toHaveBeenCalledTimes(2);
      document.querySelector<HTMLButtonElement>('[data-cast-search-trigger]')!.click();
    }
    await vi.advanceTimersByTimeAsync(300);
    expect(fetchMock).toHaveBeenCalledTimes(4);
    for (const [url] of fetchMock.mock.calls.slice(2)) expect(new URL(url).searchParams.get("search")).toBe("default query");
  });

  it("reset reconciles native hidden facets and ordering with submitted and fetched values", async () => {
    vi.useFakeTimers();
    document.body.innerHTML = buildModalMarkup({ dynamic: true, suggestions: true });
    const fetchMock = vi.fn((_url: string) => new Promise<Response>(() => undefined));
    vi.stubGlobal("fetch", fetchMock);
    document.querySelector<HTMLButtonElement>('[data-cast-search-trigger]')!.click();
    const form = document.querySelector<HTMLFormElement>('form')!;
    const input = form.querySelector<HTMLInputElement>('[name="search"]')!;
    input.defaultValue = "defaults";
    input.value = "dirty";
    form.querySelector<HTMLInputElement>('[name="tag_facets"]')!.value = "legacy";
    form.querySelector<HTMLSelectElement>('[name="o"]')!.value = "visible_date";
    form.reset();
    // A subsequent cancelled reset must not swallow the prior completed reset.
    form.addEventListener("reset", event => event.preventDefault(), { once: true });
    form.reset();
    await vi.advanceTimersByTimeAsync(0);
    const selected = form.querySelector<HTMLAnchorElement>('[data-cast-facet-group="tag_facets"] a.selected')!;
    expect(new URL(selected.href).searchParams.get("tag_facets")).toBe("legacy");
    expect(new FormData(form).get("tag_facets")).toBe("legacy");
    expect(form.querySelector('[data-order-value="visible_date"]')!.getAttribute("aria-pressed")).toBe("false");
    await vi.advanceTimersByTimeAsync(300);
    expect(fetchMock).toHaveBeenCalledTimes(2);
    for (const [url] of fetchMock.mock.calls) {
      const params = new URL(url).searchParams;
      expect(params.get("tag_facets")).toBe("legacy");
      expect(params.get("search")).toBe("defaults");
      expect(params.has("o")).toBe(false);
    }
  });

  it("registers the custom element", () => {
    expect(customElements.get("cast-search-modal")).toBe(CastSearchModal);
  });

  it("opens and closes the modal with trigger and close button", () => {
    const trigger = document.querySelector("[data-cast-search-trigger]") as HTMLButtonElement;
    const overlay = document.querySelector("[data-cast-search-overlay]") as HTMLElement;
    const closeButton = document.querySelector("[data-cast-search-close]") as HTMLButtonElement;

    trigger.click();
    expect(overlay.hidden).toBe(false);
    expect(document.body.style.overflow).toBe("hidden");

    closeButton.click();
    expect(overlay.hidden).toBe(true);
    expect(document.body.style.overflow).toBe("");
    expect(document.activeElement).toBe(trigger);
  });

  it("returns focus to the trigger after a backdrop click moved focus to body", () => {
    const trigger = document.querySelector("[data-cast-search-trigger]") as HTMLButtonElement;
    const overlay = document.querySelector("[data-cast-search-overlay]") as HTMLElement;

    trigger.click();
    expect(overlay.hidden).toBe(false);
    // A mousedown on the non-focusable backdrop blurs the modal's focus to <body>.
    (document.activeElement as HTMLElement | null)?.blur();
    expect(document.activeElement).toBe(document.body);
    overlay.dispatchEvent(new MouseEvent("click", { bubbles: true }));

    expect(overlay.hidden).toBe(true);
    expect(document.activeElement).toBe(trigger);
  });

  it("closes on Escape and returns focus to trigger", () => {
    const trigger = document.querySelector("[data-cast-search-trigger]") as HTMLButtonElement;
    const overlay = document.querySelector("[data-cast-search-overlay]") as HTMLElement;

    trigger.click();
    expect(overlay.hidden).toBe(false);

    document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));

    expect(overlay.hidden).toBe(true);
    expect(document.activeElement).toBe(trigger);
  });

  it.each([
    ["composition flag", { isComposing: true }, false, true],
    ["Safari commit key", { keyCode: 229 }, false, true],
    ["active composition session", {}, true, true],
    ["composition flag without typeahead", { isComposing: true }, false, false],
    ["Safari commit key without typeahead", { keyCode: 229 }, false, false],
  ])("keeps composing Escape inside the modal: %s", (_label, init, session, suggestions) => {
    document.body.innerHTML = buildModalMarkup({ suggestions });
    const trigger = document.querySelector("[data-cast-search-trigger]") as HTMLButtonElement;
    const overlay = document.querySelector("[data-cast-search-overlay]") as HTMLElement;
    const input = document.querySelector('input[name="search"]') as HTMLInputElement;
    trigger.click();
    if (session) input.dispatchEvent(new CompositionEvent("compositionstart"));
    const escape = new KeyboardEvent("keydown", { ...init, key: "Escape", bubbles: true, cancelable: true });
    input.dispatchEvent(escape);
    expect(escape.defaultPrevented).toBe(false);
    expect(overlay.hidden).toBe(false);
    expect(document.activeElement).toBe(input);
    if (session) input.dispatchEvent(new CompositionEvent("compositionend"));
    input.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
    expect(overlay.hidden).toBe(true);
  });

  it("gives one search instance the shortcut and only the active trap Escape", () => {
    const first = getModalElement();
    const second = first.cloneNode(true) as CastSearchModal;
    document.body.append(second);
    const key = (value: string, init: KeyboardEventInit = {}) =>
      document.dispatchEvent(new KeyboardEvent("keydown", { key: value, bubbles: true, cancelable: true, ...init }));
    const handled = new KeyboardEvent("keydown", { key: "k", ctrlKey: true, cancelable: true });
    handled.preventDefault();
    document.dispatchEvent(handled);
    expect(first.querySelector<HTMLElement>('[data-cast-search-overlay]')!.hidden).toBe(true);
    key("k", { ctrlKey: true });
    expect(first.querySelector<HTMLElement>('[data-cast-search-overlay]')!.hidden).toBe(false);
    expect(second.querySelector<HTMLElement>('[data-cast-search-overlay]')!.hidden).toBe(true);
    second.openModal();
    key("Escape");
    expect(first.querySelector<HTMLElement>('[data-cast-search-overlay]')!.hidden).toBe(false);
    expect(second.querySelector<HTMLElement>('[data-cast-search-overlay]')!.hidden).toBe(true);
    key("Escape");
    expect(first.querySelector<HTMLElement>('[data-cast-search-overlay]')!.hidden).toBe(true);
    first.remove();
    key("k", { metaKey: true });
    expect(second.querySelector<HTMLElement>('[data-cast-search-overlay]')!.hidden).toBe(false);
  });

  it.each(["facet", "clear"])("preserves native link gestures on %s links", kind => {
    const link = document.querySelector<HTMLAnchorElement>(kind === "clear" ? '.cast-btn-clear' : 'a[href*="tag_facets=legacy"]')!;
    const form = document.querySelector('form')!;
    const initial = new FormData(form).get('tag_facets');
    for (const init of [{ ctrlKey: true }, { metaKey: true }, { shiftKey: true }, { altKey: true }, { button: 1 }]) {
      const event = new MouseEvent("click", { bubbles: true, cancelable: true, ...init });
      link.dispatchEvent(event);
      expect(event.defaultPrevented).toBe(false);
      expect(new FormData(form).get('tag_facets')).toBe(initial);
    }
    for (const attribute of ['target', 'download']) {
      link.setAttribute(attribute, attribute === 'target' ? '_blank' : '');
      const event = new MouseEvent("click", { bubbles: true, cancelable: true });
      link.dispatchEvent(event);
      expect(event.defaultPrevented).toBe(false);
      expect(new FormData(form).get('tag_facets')).toBe(initial);
      link.removeAttribute(attribute);
    }
    link.setAttribute('aria-disabled', 'true');
    const disabled = new MouseEvent("click", { bubbles: true, cancelable: true, ctrlKey: true });
    link.dispatchEvent(disabled);
    expect(disabled.defaultPrevented).toBe(true);
    expect(new FormData(form).get('tag_facets')).toBe(initial);
    const middle = new MouseEvent("auxclick", { bubbles: true, cancelable: true, button: 1 });
    link.dispatchEvent(middle);
    expect(middle.defaultPrevented).toBe(true);
    link.removeAttribute('aria-disabled');
    const enabledMiddle = new MouseEvent("auxclick", { bubbles: true, cancelable: true, button: 1 });
    link.dispatchEvent(enabledMiddle);
    expect(enabledMiddle.defaultPrevented).toBe(false);
  });

  it("supports Cmd/Ctrl+K shortcut and ignores typing targets", () => {
    const overlay = document.querySelector("[data-cast-search-overlay]") as HTMLElement;
    const trigger = document.querySelector("[data-cast-search-trigger]") as HTMLButtonElement;
    const typingInput = document.createElement("input");
    document.body.appendChild(typingInput);

    document.dispatchEvent(new KeyboardEvent("keydown", { key: "k", metaKey: true, bubbles: true }));
    expect(overlay.hidden).toBe(false);

    document.dispatchEvent(new KeyboardEvent("keydown", { key: "k", metaKey: true, bubbles: true }));
    expect(overlay.hidden).toBe(false);

    trigger.focus();
    document.dispatchEvent(new KeyboardEvent("keydown", { key: "k", ctrlKey: true, bubbles: true }));
    expect(overlay.hidden).toBe(true);

    typingInput.focus();
    expect(document.activeElement).toBe(typingInput);
    document.dispatchEvent(new KeyboardEvent("keydown", { key: "k", metaKey: true, bubbles: true }));
    expect(overlay.hidden).toBe(true);
  });

  it("traps focus inside the modal", () => {
    const trigger = document.querySelector("[data-cast-search-trigger]") as HTMLButtonElement;
    const overlay = document.querySelector("[data-cast-search-overlay]") as HTMLElement;
    const searchInput = document.querySelector('input[name="search"]') as HTMLInputElement;
    const closeButton = document.querySelector("[data-cast-search-close]") as HTMLButtonElement;

    markVisible(searchInput);
    markVisible(closeButton);
    markVisible(trigger);

    trigger.click();
    expect(overlay.hidden).toBe(false);

    closeButton.focus();
    const event = new KeyboardEvent("keydown", { key: "Tab", bubbles: true });
    const preventDefaultSpy = vi.spyOn(event, "preventDefault");
    const modal = document.querySelector(".cast-search-modal") as HTMLElement;
    modal.dispatchEvent(event);

    expect(preventDefaultSpy).toHaveBeenCalled();
    expect(document.activeElement).toBe(searchInput);
  });

  it("intercepts facet clicks and syncs hidden inputs, including 'All' clear", () => {
    const form = document.querySelector("form") as HTMLFormElement;
    const allLink = document.querySelector(
      '[data-cast-facet-group="tag_facets"] a[href="/blog/"]'
    ) as HTMLAnchorElement;
    expect(allLink.classList.contains("cast-facet-all-option")).toBe(true);

    const initialHidden = form.querySelector('input[type="hidden"][name="tag_facets"]') as HTMLInputElement;
    expect(initialHidden.value).toBe("python");

    const legacyLink = document.querySelector('a[href="/blog/?tag_facets=legacy"]') as HTMLAnchorElement;
    const selectEvent = new MouseEvent("click", { bubbles: true, cancelable: true });
    legacyLink.dispatchEvent(selectEvent);

    expect(selectEvent.defaultPrevented).toBe(true);
    const switchedHidden = form.querySelector('input[type="hidden"][name="tag_facets"]') as HTMLInputElement;
    expect(switchedHidden.value).toBe("legacy");

    const clearLink = document.querySelector('[data-cast-facet-group="tag_facets"] a[href="/blog/"]') as HTMLAnchorElement;
    const clearEvent = new MouseEvent("click", { bubbles: true, cancelable: true });
    clearLink.dispatchEvent(clearEvent);

    expect(clearEvent.defaultPrevented).toBe(true);
    expect(form.querySelector('input[type="hidden"][name="tag_facets"]')).toBeNull();
  });

  it("keeps modal open and resets filters when clicking Clear all", () => {
    const trigger = document.querySelector("[data-cast-search-trigger]") as HTMLButtonElement;
    const overlay = document.querySelector("[data-cast-search-overlay]") as HTMLElement;
    const searchInput = document.querySelector('input[name="search"]') as HTMLInputElement;
    const form = document.querySelector("form") as HTMLFormElement;
    const orderingSelect = form.querySelector('select[name="o"]') as HTMLSelectElement;

    trigger.click();
    expect(overlay.hidden).toBe(false);

    searchInput.value = "django";
    const ascPill = document.querySelector('[data-order-value="visible_date"]') as HTMLButtonElement;
    ascPill.click();
    expect(orderingSelect.value).toBe("visible_date");

    const events: string[] = [];
    for (const type of ["input", "change"]) {
      form.addEventListener(type, (event) => {
        if (event.target === orderingSelect) events.push(type);
      });
    }
    const clearLink = document.querySelector(".cast-btn-clear") as HTMLAnchorElement;
    const clearEvent = new MouseEvent("click", { bubbles: true, cancelable: true });
    const dispatchResult = clearLink.dispatchEvent(clearEvent);

    expect(dispatchResult).toBe(false);
    expect(clearEvent.defaultPrevented).toBe(true);
    expect(overlay.hidden).toBe(false);
    expect(searchInput.value).toBe("");
    expect(orderingSelect.value).toBe("-visible_date");
    expect(ascPill.getAttribute("aria-pressed")).toBe("false");
    expect(ascPill.classList.contains("active")).toBe(false);
    const descPill = form.querySelector('[data-order-value="-visible_date"]')!;
    expect(descPill.getAttribute("aria-pressed")).toBe("true");
    expect(descPill.classList.contains("active")).toBe(true);
    expect(events).toEqual(["input", "change"]);
    clearLink.click();
    expect(events).toEqual(["input", "change"]);
    expect(form.querySelector('input[type="hidden"][name="date_facets"]')).toBeNull();
    expect(form.querySelector('input[type="hidden"][name="tag_facets"]')).toBeNull();
    expect(form.querySelector('input[type="hidden"][name="category_facets"]')).toBeNull();

    const tagAllLink = document.querySelector(
      '[data-cast-facet-group="tag_facets"] a.cast-facet-all-option'
    ) as HTMLAnchorElement;
    expect(tagAllLink.classList.contains("selected")).toBe(true);
  });

  it.each(["option", "optgroup"])("Clear all skips a disabled ordering default (%s)", (disabledAt) => {
    const defaultOption = '<option value="-visible_date">Date desc</option>';
    const unavailable = disabledAt === "option"
      ? '<option value="-visible_date" disabled>Date desc</option>'
      : `<optgroup disabled label="Unavailable">${defaultOption}</optgroup>`;
    document.body.innerHTML = buildModalMarkup().replace(defaultOption, unavailable);
    const form = document.querySelector("form")!;
    const select = form.querySelector("select")!;
    const ascPill = form.querySelector<HTMLButtonElement>('[data-order-value="visible_date"]')!;
    ascPill.click();
    expect(select.value).toBe("visible_date");
    const events: string[] = [];
    for (const type of ["input", "change"]) {
      form.addEventListener(type, (event) => {
        if (event.target === select) events.push(type);
      });
    }
    const clear = form.querySelector<HTMLAnchorElement>(".cast-btn-clear")!;
    clear.click();
    expect(select.value).toBe("");
    expect(form.querySelector('.cast-ordering-pills [aria-pressed="true"]')).toBeNull();
    expect(ascPill.classList.contains("active")).toBe(false);
    expect(events).toEqual(["input", "change"]);
    clear.click();
    expect(events).toEqual(["input", "change"]);
  });

  it("Clear all preserves a disabled ordering select without selection events", () => {
    const form = document.querySelector("form")!;
    const select = form.querySelector("select")!;
    const ascPill = form.querySelector<HTMLButtonElement>('[data-order-value="visible_date"]')!;
    ascPill.click();
    select.disabled = true;
    select.dispatchEvent(new Event("change", { bubbles: true }));
    const input = vi.fn();
    const change = vi.fn();
    select.addEventListener("input", input);
    select.addEventListener("change", change);
    form.querySelector<HTMLAnchorElement>(".cast-btn-clear")!.click();
    expect(select.value).toBe("visible_date");
    expect(ascPill.getAttribute("aria-pressed")).toBe("true");
    expect(ascPill.disabled).toBe(true);
    expect(input).not.toHaveBeenCalled();
    expect(change).not.toHaveBeenCalled();
  });

  it("builds ordering pills and syncs selected value", () => {
    const container = document.getElementById("div_id_o") as HTMLElement;
    const select = container.querySelector('select[name="o"]') as HTMLSelectElement;

    buildOrderingPills(container);

    const pills = container.querySelectorAll(".cast-ordering-pills .tag-pill");
    expect(pills).toHaveLength(2);
    expect(select.style.display).toBe("none");
    expect(select.value).toBe("-visible_date");

    const ascPill = container.querySelector('[data-order-value="visible_date"]') as HTMLButtonElement;
    ascPill.click();

    expect(select.value).toBe("visible_date");
    expect(ascPill.getAttribute("aria-pressed")).toBe("true");
  });

  it("retires ordering pills and their external form resets on modal disconnect", async () => {
    vi.useFakeTimers();
    const externalForm = document.createElement("form");
    externalForm.id = "external-ordering-form";
    document.body.append(externalForm);
    const addListener = vi.spyOn(externalForm, "addEventListener");
    const removeListener = vi.spyOn(externalForm, "removeEventListener");
    const template = document.createElement("template");
    template.innerHTML = buildModalMarkup();
    const modal = template.content.querySelector("cast-search-modal")!;
    const select = modal.querySelector<HTMLSelectElement>('select[name="o"]')!;
    select.setAttribute("form", externalForm.id);
    select.setAttribute("tabindex", "2");
    select.style.display = "inline-block";
    const oldPills: HTMLButtonElement[] = [];

    for (let cycle = 0; cycle < 3; cycle++) {
      document.body.append(modal);
      await vi.runAllTimersAsync();
      expect(select.form).toBe(externalForm);
      expect(select.value).toBe(cycle === 0 ? "-visible_date" : "");
      expect(modal.querySelectorAll(".cast-ordering-pills")).toHaveLength(1);
      const oldest = modal.querySelector<HTMLButtonElement>('[data-order-value="visible_date"]')!;
      select.value = "visible_date";
      select.dispatchEvent(new Event("change"));
      externalForm.reset();
      expect(vi.getTimerCount()).toBe(1);
      await vi.runAllTimersAsync();
      expect(select.value).toBe("");
      expect(oldest.getAttribute("aria-pressed")).toBe("false");
      expect(oldPills.every((pill) => pill.getAttribute("aria-pressed") === "true")).toBe(true);

      select.value = "visible_date";
      select.dispatchEvent(new Event("change"));
      externalForm.reset();
      const resetListener = addListener.mock.calls.at(-1)![1];
      modal.remove();
      expect(removeListener).toHaveBeenCalledWith("reset", resetListener);
      expect(vi.getTimerCount()).toBe(0);
      expect(modal.querySelector(".cast-ordering-pills")).toBeNull();
      expect(select.getAttribute("tabindex")).toBe("2");
      expect(select.getAttribute("aria-hidden")).toBeNull();
      expect(select.style.display).toBe("inline-block");
      externalForm.reset();
      await vi.runAllTimersAsync();
      oldest.click();
      expect(select.value).toBe("");
      expect(oldest.getAttribute("aria-pressed")).toBe("true");
      oldPills.push(oldest);
    }
    expect(addListener).toHaveBeenCalledTimes(3);
  });

  it("debounces dynamic facet requests and sends only one fetch for rapid clicks", async () => {
    vi.useFakeTimers();
    document.body.innerHTML = buildModalMarkup({ dynamic: true });

    const fetchMock = vi.fn().mockImplementation(() => jsonResponse(modalResponse()));
    vi.stubGlobal("fetch", fetchMock);

    const linkA = document.querySelector('a[href="/blog/?tag_facets=legacy"]') as HTMLAnchorElement;
    const linkB = document.querySelector('a[href="/blog/?date_facets=2026-01"]') as HTMLAnchorElement;

    linkA.click();
    linkB.click();

    await vi.advanceTimersByTimeAsync(FACET_DEBOUNCE_MS - 1);
    expect(fetchMock).not.toHaveBeenCalled();

    await vi.advanceTimersByTimeAsync(1);
    await Promise.resolve();

    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("recalculates dynamic facets after Clear all without leaving the modal", async () => {
    vi.useFakeTimers();
    document.body.innerHTML = buildModalMarkup({ dynamic: true });

    const fetchMock = vi.fn().mockImplementation(() => jsonResponse(modalResponse()));
    vi.stubGlobal("fetch", fetchMock);

    const trigger = document.querySelector("[data-cast-search-trigger]") as HTMLButtonElement;
    const overlay = document.querySelector("[data-cast-search-overlay]") as HTMLElement;
    const searchInput = document.querySelector('input[name="search"]') as HTMLInputElement;
    const clearLink = document.querySelector(".cast-btn-clear") as HTMLAnchorElement;

    trigger.click();
    searchInput.value = "django";

    const clearEvent = new MouseEvent("click", { bubbles: true, cancelable: true });
    clearLink.dispatchEvent(clearEvent);

    await vi.advanceTimersByTimeAsync(FACET_DEBOUNCE_MS + 10);
    await Promise.resolve();

    expect(clearEvent.defaultPrevented).toBe(true);
    expect(overlay.hidden).toBe(false);
    expect(fetchMock).toHaveBeenCalledTimes(1);

    const request = new URL(fetchMock.mock.calls[0][0] as string, "http://testserver");
    expect(request.searchParams.get("mode")).toBe("modal");
    expect(request.searchParams.get("search")).toBeNull();
    expect(request.searchParams.get("date_facets")).toBeNull();
    expect(request.searchParams.get("tag_facets")).toBeNull();
    expect(request.searchParams.get("category_facets")).toBeNull();
  });

  it("puts options that come back after a narrower filter in their place", async () => {
    vi.useFakeTimers();
    document.body.innerHTML = buildModalMarkup({ dynamic: true });
    const months = ["2026-04", "2026-03", "2026-02", "2026-01"];
    const tags = ["boat", "harbour", "python", "wood"];
    // The page lists the oldest month first, the endpoint the newest.
    document.querySelector('[data-cast-facet-group="date_facets"] .cast-date-facet-container')!.innerHTML =
      [...months].reverse().map(slug => `<div class="cast-date-facet-item"><a href="/blog/?date_facets=${slug}">${slug} (1)</a></div>`).join("");
    document.querySelector('[data-cast-facet-group="tag_facets"] .cast-date-facet-container')!.innerHTML =
      tags.map(slug => `<div class="cast-date-facet-item"><a href="/blog/?tag_facets=${slug}">${slug} (1)</a></div>`).join("");
    vi.stubGlobal("fetch", vi.fn((url: string) => {
      const narrow = new URL(url, "http://testserver").searchParams.get("search") === "narrow";
      const group = (slugs: string[], kept: string[]) => ({
        selected: "",
        all_count: 4,
        options: slugs.map(slug => ({ slug, name: slug, count: !narrow || kept.includes(slug) ? 1 : 0 })),
      });
      return jsonResponse({
        mode: "modal",
        result_count: 4,
        groups: { date_facets: group(months, ["2026-03"]), tag_facets: group(tags, ["python"]) },
      });
    }));
    const listed = (name: string) =>
      Array.from(document.querySelectorAll(`[data-cast-facet-group="${name}"] a:not(.cast-facet-all-option)`))
        .map(link => link.textContent!.replace(" (1)", ""));
    const searchInput = document.querySelector('input[name="search"]') as HTMLInputElement;
    const search = async (value: string) => {
      searchInput.value = value;
      searchInput.dispatchEvent(new Event("input", { bubbles: true }));
      await vi.advanceTimersByTimeAsync(FACET_DEBOUNCE_MS + 10);
    };
    document.querySelector<HTMLButtonElement>("[data-cast-search-trigger]")!.click();

    for (let round = 0; round < 2; round += 1) {
      await search("narrow");
      expect(listed("date_facets")).toEqual(["2026-03"]);
      expect(listed("tag_facets")).toEqual(["python"]);
      await search("");
      expect(listed("date_facets")).toEqual(["2026-01", "2026-02", "2026-03", "2026-04"]);
      expect(listed("tag_facets")).toEqual(tags);
    }
  });

  it("lists the newest month first when a page with a single month is widened", async () => {
    vi.useFakeTimers();
    document.body.innerHTML = buildModalMarkup({ dynamic: true });
    const months = ["2026-04", "2026-03", "2026-02", "2026-01"];
    document.querySelector('[data-cast-facet-group="date_facets"] .cast-date-facet-container')!.innerHTML =
      '<div class="cast-date-facet-item"><a class="selected" href="/blog/?date_facets=2026-02">2026-02 (1)</a></div>';
    vi.stubGlobal("fetch", vi.fn(() => jsonResponse({
      mode: "modal",
      result_count: 4,
      groups: {
        date_facets: { selected: "", all_count: 4, options: months.map(slug => ({ slug, name: slug, count: 1 })) },
      },
    })));
    const searchInput = document.querySelector('input[name="search"]') as HTMLInputElement;
    document.querySelector<HTMLButtonElement>("[data-cast-search-trigger]")!.click();

    // The second round reuses the direction remembered in the first one.
    for (const value of ["a", "b"]) {
      searchInput.value = value;
      searchInput.dispatchEvent(new Event("input", { bubbles: true }));
      await vi.advanceTimersByTimeAsync(FACET_DEBOUNCE_MS + 10);
      const links = document.querySelectorAll(
        '[data-cast-facet-group="date_facets"] a:not(.cast-facet-all-option)'
      );
      expect(Array.from(links, link => link.textContent!.replace(" (1)", ""))).toEqual(months);
    }
  });

  it("recalculates dynamic facets when search input changes and when it is cleared", async () => {
    vi.useFakeTimers();
    document.body.innerHTML = buildModalMarkup({ dynamic: true });

    const fetchMock = vi.fn().mockImplementation(() => jsonResponse(modalResponse()));
    vi.stubGlobal("fetch", fetchMock);

    const searchInput = document.querySelector('input[name="search"]') as HTMLInputElement;

    searchInput.value = "django";
    searchInput.dispatchEvent(new Event("input", { bubbles: true }));
    await vi.advanceTimersByTimeAsync(FACET_DEBOUNCE_MS + 10);
    await Promise.resolve();

    expect(fetchMock).toHaveBeenCalledTimes(1);
    const withSearch = new URL(fetchMock.mock.calls[0][0] as string, "http://testserver");
    expect(withSearch.searchParams.get("mode")).toBe("modal");
    expect(withSearch.searchParams.get("search")).toBe("django");

    searchInput.value = "";
    searchInput.dispatchEvent(new Event("search", { bubbles: true }));
    await vi.advanceTimersByTimeAsync(FACET_DEBOUNCE_MS + 10);
    await Promise.resolve();

    expect(fetchMock).toHaveBeenCalledTimes(2);
    const clearedSearch = new URL(fetchMock.mock.calls[1][0] as string, "http://testserver");
    expect(clearedSearch.searchParams.get("mode")).toBe("modal");
    expect(clearedSearch.searchParams.get("search")).toBeNull();
  });

  it("uses cached facet response for repeated request keys", async () => {
    vi.useFakeTimers();
    document.body.innerHTML = buildModalMarkup({ dynamic: true });

    document.querySelector("cast-search-modal")!.setAttribute("data-label-filters-updated", "Filter aktualisiert.");

    const cachedPayload = {
      mode: "modal" as const,
      result_count: 2,
      groups: {
        date_facets: {
          selected: "",
          all_count: 2,
          options: [{ slug: "2026-01", name: "2026-01", count: 1 }],
        },
        tag_facets: {
          selected: "legacy",
          all_count: 2,
          options: [
            { slug: "legacy", name: "legacy", count: 1 },
            { slug: "python", name: "python", count: 1 },
          ],
        },
        category_facets: {
          selected: "",
          all_count: 2,
          options: [{ slug: "til", name: "Today I Learned", count: 1 }],
        },
      },
    };
    const fetchMock = vi.fn().mockImplementation(() => jsonResponse(cachedPayload));
    vi.stubGlobal("fetch", fetchMock);

    const legacyLink = document.querySelector('a[href="/blog/?tag_facets=legacy"]') as HTMLAnchorElement;
    legacyLink.click();
    await vi.advanceTimersByTimeAsync(FACET_DEBOUNCE_MS + 10);
    await Promise.resolve();

    const status = document.querySelector("[data-cast-facet-status]") as HTMLElement;
    expect(status.textContent).toBe("Filter aktualisiert.");
    expect(fetchMock).toHaveBeenCalledTimes(1);

    const legacyLinkAgain = document.querySelector(
      '[data-cast-facet-group="tag_facets"] a[href*="tag_facets=legacy"]'
    ) as HTMLAnchorElement;
    legacyLinkAgain.click();
    await vi.advanceTimersByTimeAsync(FACET_DEBOUNCE_MS + 10);
    await Promise.resolve();

    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(status.textContent).toBe("Filter aktualisiert.");
  });

  it("re-renders groups from response, updates All(N), removes stale options, hides zero-count options, and de-dupes by slug", async () => {
    vi.useFakeTimers();
    document.body.innerHTML = buildModalMarkup({ dynamic: true });

    const fetchMock = vi.fn().mockImplementation(() => jsonResponse(modalResponse()));
    vi.stubGlobal("fetch", fetchMock);

    const searchInput = document.querySelector('input[name="search"]') as HTMLInputElement;
    searchInput.value = "typed";

    const legacyLink = document.querySelector('a[href="/blog/?tag_facets=legacy"]') as HTMLAnchorElement;
    legacyLink.click();

    await vi.advanceTimersByTimeAsync(FACET_DEBOUNCE_MS + 10);
    await Promise.resolve();

    const group = document.querySelector('[data-cast-facet-group="tag_facets"]') as HTMLElement;
    expect(group.querySelector(".cast-date-facet-container")).not.toBeNull();
    const allLink = group.querySelector(".cast-date-facet-item a") as HTMLAnchorElement;
    expect(allLink.textContent).toBe("All (5)");
    expect(allLink.classList.contains("cast-facet-all-option")).toBe(true);

    const newOption = group.querySelector('a[href*="tag_facets=newtag"]') as HTMLAnchorElement;
    expect(newOption).toBeNull();

    const pythonOptions = group.querySelectorAll('a[href*="tag_facets=python"]');
    expect(pythonOptions).toHaveLength(1);

    const removedLegacy = group.querySelector('a[href*="tag_facets=legacy"]');
    expect(removedLegacy).toBeNull();

    const dateGroup = document.querySelector('[data-cast-facet-group="date_facets"]') as HTMLElement;
    const dateSlugs = Array.from(dateGroup.querySelectorAll('a[href*="date_facets="]')).map((link) => {
      const href = link.getAttribute("href") ?? "";
      return new URL(href, "http://testserver").searchParams.get("date_facets");
    });
    expect(dateSlugs).toEqual(["2026-02", "2026-01"]);

    expect(fetchMock).toHaveBeenCalledTimes(1);
    const form = document.querySelector("form") as HTMLFormElement;
    const selectedHidden = form.querySelector('input[type="hidden"][name="tag_facets"]') as HTMLInputElement;
    expect(selectedHidden.value).toBe("django");
  });

  it("keeps selected zero-count option visible while hiding non-selected zero-count options", async () => {
    vi.useFakeTimers();
    document.body.innerHTML = buildModalMarkup({ dynamic: true });

    const payload = {
      mode: "modal" as const,
      result_count: 1,
      groups: {
        date_facets: {
          selected: "",
          all_count: 1,
          options: [{ slug: "2026-01", name: "2026-01", count: 1 }],
        },
        tag_facets: {
          selected: "python",
          all_count: 1,
          options: [
            { slug: "python", name: "python", count: 0 },
            { slug: "django", name: "django", count: 0 },
          ],
        },
        category_facets: {
          selected: "",
          all_count: 1,
          options: [{ slug: "til", name: "Today I Learned", count: 1 }],
        },
      },
    };
    const fetchMock = vi.fn().mockImplementation(() => jsonResponse(payload));
    vi.stubGlobal("fetch", fetchMock);

    const legacyLink = document.querySelector('a[href="/blog/?tag_facets=legacy"]') as HTMLAnchorElement;
    legacyLink.click();

    await vi.advanceTimersByTimeAsync(FACET_DEBOUNCE_MS + 10);
    await Promise.resolve();

    const group = document.querySelector('[data-cast-facet-group="tag_facets"]') as HTMLElement;
    const selectedZero = group.querySelector('a[href*="tag_facets=python"]') as HTMLAnchorElement;
    const hiddenZero = group.querySelector('a[href*="tag_facets=django"]') as HTMLAnchorElement | null;

    expect(selectedZero).not.toBeNull();
    expect(selectedZero.textContent).toBe("python (0)");
    expect(selectedZero.classList.contains("selected")).toBe(true);
    expect(hiddenZero).toBeNull();
  });

  it("shows no-results state without disabling ordinary search submission", async () => {
    vi.useFakeTimers();
    document.body.innerHTML = buildModalMarkup({ dynamic: true });

    const fetchMock = vi.fn().mockImplementation(() => jsonResponse(modalResponse({ result_count: 0 })));
    vi.stubGlobal("fetch", fetchMock);

    const tagLink = document.querySelector('a[href="/blog/?tag_facets=legacy"]') as HTMLAnchorElement;
    tagLink.click();

    await vi.advanceTimersByTimeAsync(FACET_DEBOUNCE_MS + 10);
    await Promise.resolve();
    await Promise.resolve();

    const noResults = document.querySelector("[data-cast-no-results]") as HTMLElement;
    const submitButton = document.querySelector('button[type="submit"]') as HTMLButtonElement;

    expect(noResults.hidden).toBe(false);
    expect(submitButton.disabled).toBe(false);
  });

  it("suppresses the full-text no-results message while title suggestions are open", async () => {
    vi.useFakeTimers();
    const fetchMock = vi.fn().mockImplementation((url: RequestInfo | URL) => {
      if (String(url).includes("search-suggestions")) {
        return jsonResponse({
          query: "py",
          suggestions: [
            {
              id: 1,
              title: "Python destination",
              url: "/blog/python-destination/",
              visible_date: "2026-07-16T10:00:00Z",
            },
          ],
        });
      }
      const facetPayload = modalResponse({ result_count: 0 }) as {
        groups: {
          tag_facets: { selected: string };
          category_facets: { selected: string };
        };
      };
      facetPayload.groups.tag_facets.selected = "python";
      facetPayload.groups.category_facets.selected = "";
      return jsonResponse(facetPayload);
    });
    vi.stubGlobal("fetch", fetchMock);
    document.body.innerHTML = buildModalMarkup({ dynamic: true, suggestions: true });

    const trigger = document.querySelector("[data-cast-search-trigger]") as HTMLButtonElement;
    const input = document.querySelector('input[name="search"]') as HTMLInputElement;
    const listbox = document.querySelector("[data-cast-search-suggestions]") as HTMLElement;
    const noResults = document.querySelector("[data-cast-no-results]") as HTMLElement;
    trigger.click();
    expect(document.activeElement).toBe(input);
    expect(input.getAttribute("role")).toBe("combobox");
    input.value = "py";
    input.dispatchEvent(new Event("input", { bubbles: true }));

    await vi.advanceTimersByTimeAsync(FACET_DEBOUNCE_MS);
    await Promise.resolve();
    await Promise.resolve();
    await Promise.resolve();
    await Promise.resolve();

    expect(fetchMock.mock.calls.map(([url]) => String(url))).toEqual([
      expect.stringContaining("search-suggestions"),
      expect.stringContaining("facet_counts"),
    ]);
    expect(document.activeElement).toBe(input);
    expect(document.querySelector("[data-cast-suggestion-status]")?.textContent).toBe("1 suggestion available.");
    expect(listbox.hidden).toBe(false);
    expect(noResults.hidden).toBe(true);

    input.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true, cancelable: true }));

    expect(listbox.hidden).toBe(true);
    expect(noResults.hidden).toBe(false);
  });

  it("does not restore a stale no-results count after a facet refresh fails", async () => {
    vi.useFakeTimers();
    let facetRequests = 0;
    const fetchMock = vi.fn().mockImplementation((url: RequestInfo | URL) => {
      if (String(url).includes("search-suggestions")) {
        return jsonResponse({
          query: "py",
          suggestions: [{ id: 1, title: "Python destination", url: "/blog/python-destination/" }],
        });
      }
      facetRequests += 1;
      if (facetRequests === 1) {
        return jsonResponse(modalResponse({ result_count: 0 }));
      }
      return Promise.resolve({ ok: false, status: 500 } as Response);
    });
    vi.stubGlobal("fetch", fetchMock);
    document.body.innerHTML = buildModalMarkup({ dynamic: true, suggestions: true });

    const noResults = document.querySelector("[data-cast-no-results]") as HTMLElement;
    const legacyLink = document.querySelector('a[href="/blog/?tag_facets=legacy"]') as HTMLAnchorElement;
    legacyLink.click();
    await vi.advanceTimersByTimeAsync(FACET_DEBOUNCE_MS + 10);
    await Promise.resolve();
    expect(noResults.hidden).toBe(false);

    const pythonLink = document.querySelector('a[href*="tag_facets=python"]') as HTMLAnchorElement;
    pythonLink.click();
    await vi.advanceTimersByTimeAsync(FACET_DEBOUNCE_MS + 10);
    await Promise.resolve();
    expect(noResults.hidden).toBe(true);

    const trigger = document.querySelector("[data-cast-search-trigger]") as HTMLButtonElement;
    const input = document.querySelector('input[name="search"]') as HTMLInputElement;
    trigger.click();
    input.value = "py";
    input.dispatchEvent(new Event("input", { bubbles: true }));
    await vi.advanceTimersByTimeAsync(225);
    await Promise.resolve();
    await Promise.resolve();
    await Promise.resolve();
    await Promise.resolve();

    input.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true, cancelable: true }));
    expect(noResults.hidden).toBe(true);
  });

  it("handles non-ok responses by preserving usability and announcing fallback status", async () => {
    vi.useFakeTimers();
    document.body.innerHTML = buildModalMarkup({ dynamic: true });

    const fetchMock = vi.fn().mockResolvedValue({
      ok: false,
      status: 500,
    } as Response);
    vi.stubGlobal("fetch", fetchMock);

    const submitButton = document.querySelector('button[type="submit"]') as HTMLButtonElement;
    const noResults = document.querySelector("[data-cast-no-results]") as HTMLElement;
    const status = document.querySelector("[data-cast-facet-status]") as HTMLElement;
    const loading = document.querySelector("[data-cast-facet-loading]") as HTMLElement;

    noResults.hidden = false;

    const tagLink = document.querySelector('a[href="/blog/?tag_facets=legacy"]') as HTMLAnchorElement;
    tagLink.click();

    await vi.advanceTimersByTimeAsync(FACET_DEBOUNCE_MS + 10);
    await Promise.resolve();

    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(submitButton.disabled).toBe(false);
    expect(noResults.hidden).toBe(true);
    expect(loading.hidden).toBe(true);
    expect(status.textContent).toBe("Could not refresh filters. You can still search.");
  });

  it("handles invalid payload responses by announcing fallback status", async () => {
    vi.useFakeTimers();
    document.body.innerHTML = buildModalMarkup({ dynamic: true });

    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({}),
    } as Response);
    vi.stubGlobal("fetch", fetchMock);

    const status = document.querySelector("[data-cast-facet-status]") as HTMLElement;
    const tagLink = document.querySelector('a[href="/blog/?tag_facets=legacy"]') as HTMLAnchorElement;
    tagLink.click();

    await vi.advanceTimersByTimeAsync(FACET_DEBOUNCE_MS + 10);
    await Promise.resolve();

    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(status.textContent).toBe("Could not refresh filters. You can still search.");
  });

  it("ignores a stale facet response that resolves during the next debounce", async () => {
    vi.useFakeTimers();
    document.body.innerHTML = buildModalMarkup({ dynamic: true });

    const firstSignalState: { value: AbortSignal | null } = { value: null };
    let resolveFirst: ((response: Response) => void) | undefined;
    const stalePayload = modalResponse() as { groups: { tag_facets: { selected: string } } };
    stalePayload.groups.tag_facets.selected = "legacy";
    const currentPayload = modalResponse() as { groups: { tag_facets: { selected: string } } };
    currentPayload.groups.tag_facets.selected = "python";
    const fetchMock = vi
      .fn()
      .mockImplementationOnce((_: string, init?: RequestInit) => {
        firstSignalState.value = init?.signal as AbortSignal;
        return new Promise<Response>((resolve) => {
          resolveFirst = resolve;
        });
      })
      .mockImplementationOnce(() => jsonResponse(currentPayload));
    vi.stubGlobal("fetch", fetchMock);

    const legacyLink = document.querySelector('a[href="/blog/?tag_facets=legacy"]') as HTMLAnchorElement;
    const pythonLink = document.querySelector('a[href="/blog/?tag_facets=python"]') as HTMLAnchorElement;
    legacyLink.click();
    await vi.advanceTimersByTimeAsync(FACET_DEBOUNCE_MS);

    pythonLink.click();
    expect(firstSignalState.value?.aborted).toBe(true);
    resolveFirst?.(new Response(JSON.stringify(stalePayload)));
    await Promise.resolve();
    await Promise.resolve();

    const form = document.querySelector("form") as HTMLFormElement;
    const selectedHidden = form.querySelector('input[name="tag_facets"]') as HTMLInputElement;
    expect(selectedHidden.value).toBe("python");

    await vi.advanceTimersByTimeAsync(FACET_DEBOUNCE_MS);
    await Promise.resolve();
    await Promise.resolve();

    expect(fetchMock).toHaveBeenCalledTimes(2);
    const currentRequest = new URL(fetchMock.mock.calls[1][0] as string, "http://testserver");
    expect(currentRequest.searchParams.get("tag_facets")).toBe("python");
    expect(selectedHidden.value).toBe("python");
  });

  it("aborts stale in-flight requests and applies only the newest response", async () => {
    vi.useFakeTimers();
    document.body.innerHTML = buildModalMarkup({ dynamic: true });

    const firstSignalState: { value: AbortSignal | null } = { value: null };
    const resolveSecondState: { value: ((value: Response) => void) | null } = { value: null };

    const fetchMock = vi
      .fn()
      .mockImplementationOnce((_: string, init?: RequestInit) => {
        firstSignalState.value = init?.signal as AbortSignal;
        return new Promise<Response>((_resolve, reject) => {
          (init?.signal as AbortSignal).addEventListener("abort", () => {
            reject(new DOMException("Aborted", "AbortError"));
          });
        });
      })
      .mockImplementationOnce(() => {
        return new Promise<Response>((resolve) => {
          resolveSecondState.value = resolve;
        });
      });

    vi.stubGlobal("fetch", fetchMock);

    const legacyLink = document.querySelector('a[href="/blog/?tag_facets=legacy"]') as HTMLAnchorElement;
    const dateLink = document.querySelector(
      '[data-cast-facet-group="date_facets"] a[href*="date_facets=2026-01"]'
    ) as HTMLAnchorElement;

    legacyLink.click();
    await vi.advanceTimersByTimeAsync(FACET_DEBOUNCE_MS + 10);

    dateLink.click();
    await vi.advanceTimersByTimeAsync(FACET_DEBOUNCE_MS + 10);

    expect(firstSignalState.value?.aborted).toBe(true);

    resolveSecondState.value?.(new Response(JSON.stringify(modalResponse())));
    await Promise.resolve();
    await Promise.resolve();

    await vi.advanceTimersByTimeAsync(0);
    expect(fetchMock).toHaveBeenCalledTimes(2);
    const form = document.querySelector("form") as HTMLFormElement;
    const selectedHidden = form.querySelector('input[type="hidden"][name="tag_facets"]') as HTMLInputElement;
    expect(selectedHidden.value).toBe("django");
  });

  it("aborts an in-flight request before applying cached responses", async () => {
    vi.useFakeTimers();
    document.body.innerHTML = buildModalMarkup({ dynamic: true });

    const cachedPayload = {
      mode: "modal" as const,
      result_count: 2,
      groups: {
        date_facets: {
          selected: "",
          all_count: 2,
          options: [{ slug: "2026-01", name: "2026-01", count: 1 }],
        },
        tag_facets: {
          selected: "legacy",
          all_count: 2,
          options: [
            { slug: "legacy", name: "legacy", count: 1 },
            { slug: "python", name: "python", count: 1 },
          ],
        },
        category_facets: {
          selected: "",
          all_count: 2,
          options: [{ slug: "til", name: "Today I Learned", count: 1 }],
        },
      },
    };

    const inFlightSignalState: { value: AbortSignal | null } = { value: null };
    const fetchMock = vi
      .fn()
      .mockImplementationOnce(() => jsonResponse(cachedPayload))
      .mockImplementationOnce((_: string, init?: RequestInit) => {
        inFlightSignalState.value = init?.signal as AbortSignal;
        return new Promise<Response>((_resolve, reject) => {
          (init?.signal as AbortSignal).addEventListener("abort", () => {
            reject(new DOMException("Aborted", "AbortError"));
          });
        });
      });
    vi.stubGlobal("fetch", fetchMock);

    const tagLegacyLink = document.querySelector('a[href="/blog/?tag_facets=legacy"]') as HTMLAnchorElement;
    tagLegacyLink.click();
    await vi.advanceTimersByTimeAsync(FACET_DEBOUNCE_MS + 10);
    await Promise.resolve();

    const dateLink = document.querySelector(
      '[data-cast-facet-group="date_facets"] a[href*="date_facets=2026-01"]'
    ) as HTMLAnchorElement;
    dateLink.click();
    await vi.advanceTimersByTimeAsync(FACET_DEBOUNCE_MS + 10);

    const dateAllLink = document.querySelector(
      '[data-cast-facet-group="date_facets"] a.cast-facet-all-option'
    ) as HTMLAnchorElement;
    dateAllLink.click();
    await vi.advanceTimersByTimeAsync(FACET_DEBOUNCE_MS + 10);
    await Promise.resolve();

    expect(inFlightSignalState.value?.aborted).toBe(true);
    expect(fetchMock).toHaveBeenCalledTimes(2);

    const form = document.querySelector("form") as HTMLFormElement;
    const tagHidden = form.querySelector('input[type="hidden"][name="tag_facets"]') as HTMLInputElement;
    const dateHidden = form.querySelector('input[type="hidden"][name="date_facets"]');
    expect(tagHidden.value).toBe("legacy");
    expect(dateHidden).toBeNull();
  });


  it.each(["fetch", "body"])("bounds a hanging facet %s and allows a later search", async (phase) => {
    vi.useFakeTimers();
    document.body.innerHTML = buildModalMarkup({ dynamic: true });
    const signals: AbortSignal[] = [];
    const fetchMock = vi.fn().mockImplementationOnce((_: string, init: RequestInit) => {
      signals.push(init.signal as AbortSignal);
      const pending = new Promise<Response>(() => undefined);
      return phase === "fetch" ? pending : Promise.resolve(new Response(new ReadableStream({ pull: () => new Promise(() => undefined) })));
    }).mockImplementation(() => jsonResponse(modalResponse()));
    vi.stubGlobal("fetch", fetchMock);
    const input = document.querySelector<HTMLInputElement>('input[name="search"]')!;
    const status = document.querySelector<HTMLElement>("[data-cast-facet-status]")!;
    const announcements: string[] = [];
    const observer = new MutationObserver(() => announcements.push(status.textContent ?? ""));
    observer.observe(status, { childList: true });
    input.value = "first";
    input.dispatchEvent(new Event("input"));
    await vi.advanceTimersByTimeAsync(FACET_DEBOUNCE_MS + 4999);
    expect(signals[0].aborted).toBe(false);
    expect(document.querySelector(".cast-search-modal-body")?.getAttribute("aria-busy")).toBe("true");
    await vi.advanceTimersByTimeAsync(1);
    expect(signals[0].aborted).toBe(true);
    expect(document.querySelector(".cast-search-modal-body")?.hasAttribute("aria-busy")).toBe(false);
    expect(document.querySelector<HTMLElement>("[data-cast-facet-loading]")!.hidden).toBe(true);
    expect(announcements).toEqual(["Could not refresh filters. You can still search."]);
    expect(document.querySelector<HTMLButtonElement>('button[type="submit"]')!.disabled).toBe(false);
    expect(vi.getTimerCount()).toBe(0);
    input.value = "second";
    input.dispatchEvent(new Event("input"));
    await vi.advanceTimersByTimeAsync(FACET_DEBOUNCE_MS);
    expect(status.textContent).toBe("Filters updated.");
    expect(fetchMock).toHaveBeenCalledTimes(2);
    // Let jsdom dispatch the details toggle events from the rendered panels.
    await vi.advanceTimersByTimeAsync(10);
    expect(vi.getTimerCount()).toBe(0);
    observer.disconnect();
  });

  it("cancels facet and suggestion debounces when closed and resumes once on reopen", async () => {
    vi.useFakeTimers();
    document.body.innerHTML = buildModalMarkup({ dynamic: true, suggestions: true });
    const unchangedFacets = modalResponse() as { groups: { tag_facets: { selected: string }; category_facets: { selected: string } } };
    unchangedFacets.groups.tag_facets.selected = "python";
    unchangedFacets.groups.category_facets.selected = "";
    const fetchMock = vi.fn().mockImplementation((url: string) => jsonResponse(
      url.includes("search-suggestions")
        ? { query: "py", suggestions: [{ id: 1, title: "Synthetic post", url: "/blog/synthetic/" }] }
        : unchangedFacets
    ));
    vi.stubGlobal("fetch", fetchMock);
    const modal = getModalElement();
    modal.openModal();
    const input = document.querySelector<HTMLInputElement>('input[name="search"]')!;
    input.value = "py";
    input.dispatchEvent(new Event("input"));
    modal.closeModal();
    await vi.advanceTimersByTimeAsync(6000);
    expect(fetchMock).not.toHaveBeenCalled();
    expect(vi.getTimerCount()).toBe(0);
    modal.openModal();
    modal.openModal();
    await vi.advanceTimersByTimeAsync(FACET_DEBOUNCE_MS);
    expect(fetchMock).toHaveBeenCalledTimes(2);
    const url = new URL(fetchMock.mock.calls.find(([url]) => url.includes("facet_counts"))![0]);
    expect(url.searchParams.get("tag_facets")).toBe("python");
    const listbox = document.querySelector<HTMLElement>("[data-cast-search-suggestions]")!;
    expect(listbox.hidden).toBe(false);
    modal.closeModal();
    expect(listbox.hidden).toBe(true);
    modal.openModal();
    // The same query/filter key restores settled suggestions from cache.
    expect(listbox.hidden).toBe(false);
    expect(input.getAttribute("aria-expanded")).toBe("true");
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it.each(["fetch", "body"])("ignores late facet and suggestion %s responses after close", async (phase) => {
    vi.useFakeTimers();
    document.body.innerHTML = buildModalMarkup({ dynamic: true, suggestions: true });
    const signals: AbortSignal[] = [];
    const complete: (() => void)[] = [];
    const cancelledBodies = vi.fn();
    vi.stubGlobal("fetch", vi.fn((url: string, init: RequestInit) => {
      signals.push(init.signal as AbortSignal);
      const payload = url.includes("search-suggestions")
        ? { query: "py", suggestions: [{ id: 1, title: "Synthetic post", url: "/blog/synthetic/" }] }
        : modalResponse();
      if (phase === "body") {
        let cancelled = false;
        return Promise.resolve(new Response(new ReadableStream({
          start(stream) {
            complete.push(() => {
              if (cancelled) return;
              stream.enqueue(new TextEncoder().encode(JSON.stringify(payload)));
              stream.close();
            });
          },
          cancel() { cancelled = true; cancelledBodies(); },
        })));
      }
      return new Promise((resolve) => complete.push(() => resolve(new Response(JSON.stringify(payload)))));
    }));
    const modal = getModalElement();
    modal.openModal();
    const input = document.querySelector<HTMLInputElement>('input[name="search"]')!;
    input.value = "py";
    input.dispatchEvent(new Event("input"));
    await vi.advanceTimersByTimeAsync(FACET_DEBOUNCE_MS + 200);
    expect(signals).toHaveLength(2);
    modal.closeModal();
    expect(signals.every((signal) => signal.aborted)).toBe(true);
    if (phase === "body") expect(cancelledBodies).toHaveBeenCalledTimes(2);
    const facets = document.querySelector(".cast-search-modal-body")!.innerHTML;
    const suggestionStatus = document.querySelector("[data-cast-suggestion-status]")!.textContent;
    complete.forEach((resolve) => resolve());
    await vi.advanceTimersByTimeAsync(6000);
    expect(document.querySelector(".cast-search-modal-body")!.innerHTML).toBe(facets);
    expect(document.querySelector("[data-cast-suggestion-status]")!.textContent).toBe(suggestionStatus);
    expect(document.querySelector<HTMLElement>("[data-cast-search-suggestions]")!.hidden).toBe(true);
    expect(input.getAttribute("aria-expanded")).toBe("false");
    expect(document.querySelector<HTMLInputElement>('input[name="tag_facets"]')!.value).toBe("python");
    expect(vi.getTimerCount()).toBe(0);
    const resumedFetch = vi.fn((url: string) => jsonResponse(url.includes("search-suggestions")
      ? { query: "py", suggestions: [] } : modalResponse()));
    vi.stubGlobal("fetch", resumedFetch);
    modal.openModal();
    await vi.advanceTimersByTimeAsync(FACET_DEBOUNCE_MS);
    expect(resumedFetch).toHaveBeenCalledTimes(2);
    expect(document.querySelector("[data-cast-facet-status]")!.textContent).toBe("Filters updated.");
  });


  it.each([
    ["missing options", { options: undefined }],
    ["null options", { options: null }],
    ["non-array options", { options: {} }],
    ["null option", { options: [null] }],
    ["non-string slug", { options: [{ slug: 1, name: "Synthetic", count: 1 }] }],
    ["reserved empty slug", { selected: "", options: [{ slug: "", name: "Duplicate All", count: 1 }] }],
    ["missing name", { options: [{ slug: "synthetic", count: 1 }] }],
    ["negative option count", { options: [{ slug: "synthetic", name: "Synthetic", count: -1 }] }],
    ["nonfinite option count", { options: [{ slug: "synthetic", name: "Synthetic", count: Infinity }] }],
    ["missing selected", { selected: undefined }],
    ["numeric selected", { selected: 1 }],
    ["null selected", { selected: null }],
    ["missing all count", { all_count: undefined }],
    ["negative all count", { all_count: -1 }],
    ["nonfinite all count", { all_count: NaN }],
  ])("rejects %s before changing any group, hidden input or cache", async (_label, invalidFields) => {
    vi.useFakeTimers();
    document.body.innerHTML = buildModalMarkup({ dynamic: true });
    const payload = {
      mode: "modal", result_count: 2,
      groups: {
        date_facets: { selected: "2026-02", all_count: 2, options: [{ slug: "2026-02", name: "February", count: 2 }] },
        tag_facets: { selected: "django", all_count: 2, options: [], ...invalidFields },
      },
    };
    const fetchMock = vi.fn().mockImplementationOnce(() => jsonResponse(payload))
      .mockImplementation(() => jsonResponse(modalResponse()));
    vi.stubGlobal("fetch", fetchMock);
    const groups = Array.from(document.querySelectorAll<HTMLElement>("[data-cast-facet-group]"));
    const beforeGroups = groups.map((group) => group.innerHTML);
    const form = document.querySelector<HTMLFormElement>("form")!;
    const beforeInputs = Array.from(new FormData(form).entries());
    const input = document.querySelector<HTMLInputElement>('input[name="search"]')!;
    input.dispatchEvent(new Event("input"));
    await vi.advanceTimersByTimeAsync(FACET_DEBOUNCE_MS);
    expect(groups.map((group) => group.innerHTML)).toEqual(beforeGroups);
    expect(Array.from(new FormData(form).entries())).toEqual(beforeInputs);
    expect(document.querySelector("[data-cast-facet-status]")!.textContent)
      .toBe("Could not refresh filters. You can still search.");
    input.dispatchEvent(new Event("input"));
    await vi.advanceTimersByTimeAsync(FACET_DEBOUNCE_MS);
    // An invalid response must not poison the cache for this identical request.
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(document.querySelector<HTMLInputElement>('input[name="tag_facets"]')!.value).toBe("django");
    expect(document.querySelector<HTMLInputElement>('input[name="category_facets"]')!.value).toBe("til");
    const dateGroup = document.querySelector('[data-cast-facet-group="date_facets"]')!;
    const allLinks = dateGroup.querySelectorAll("a.cast-facet-all-option");
    expect(allLinks).toHaveLength(1);
    expect(dateGroup.querySelectorAll("a.selected")).toEqual(allLinks);
    expect(form.querySelector('input[name="date_facets"]')).toBeNull();
    expect(document.querySelector("[data-cast-facet-status]")!.textContent).toBe("Filters updated.");
  });

  it.each([
    { result_count: NaN }, { result_count: Infinity }, { result_count: -1 },
    { groups: [] }, { groups: "invalid" }, { groups: { unknown_facets: {} } },
    { groups: { tag_facets: null } },
  ])("rejects invalid response envelopes: %j", async (invalidFields) => {
    vi.useFakeTimers();
    document.body.innerHTML = buildModalMarkup({ dynamic: true });
    vi.stubGlobal("fetch", vi.fn(() => jsonResponse({ ...modalResponse(), ...invalidFields })));
    const before = document.querySelector('[data-cast-facet-group="tag_facets"]')!.innerHTML;
    document.querySelector<HTMLInputElement>('input[name="search"]')!.dispatchEvent(new Event("input"));
    await vi.advanceTimersByTimeAsync(FACET_DEBOUNCE_MS);
    expect(document.querySelector('[data-cast-facet-group="tag_facets"]')!.innerHTML).toBe(before);
    expect(document.querySelector("[data-cast-facet-status]")!.textContent)
      .toBe("Could not refresh filters. You can still search.");
  });

  it("accepts a configured subset and uses all new selections in every facet URL", async () => {
    vi.useFakeTimers();
    document.body.innerHTML = buildModalMarkup({ dynamic: true });
    vi.stubGlobal("fetch", vi.fn(() => jsonResponse({
      mode: "modal", result_count: 1,
      groups: {
        date_facets: { selected: "2026-02", all_count: 1, options: [{ slug: "2026-02", name: "February", count: 1 }] },
        tag_facets: { selected: "django", all_count: 1, options: [{ slug: "django", name: "Django", count: 1 }] },
      },
    })));
    document.querySelector<HTMLInputElement>('input[name="search"]')!.dispatchEvent(new Event("input"));
    await vi.advanceTimersByTimeAsync(FACET_DEBOUNCE_MS);
    const dateLink = document.querySelector<HTMLAnchorElement>('[data-cast-facet-group="date_facets"] a.selected')!;
    expect(new URL(dateLink.href).searchParams.get("tag_facets")).toBe("django");
    expect(document.querySelector<HTMLInputElement>('input[name="date_facets"]')!.value).toBe("2026-02");
    expect(document.querySelector<HTMLInputElement>('input[name="tag_facets"]')!.value).toBe("django");
  });

  it("keeps selected overflow facets visible initially and after refresh, with working toggles and removal", async () => {
    vi.useFakeTimers();
    const options = Array.from({ length: 15 }, (_, index) => ({ slug: `tag${index}`, name: `Tag ${index}`, count: 1 }));
    const template = document.createElement("template");
    template.innerHTML = buildModalMarkup({ dynamic: true });
    const initialGroup = template.content.querySelector<HTMLElement>('[data-cast-facet-group="tag_facets"]')!;
    initialGroup.dataset.limit = "12";
    initialGroup.querySelector(".cast-date-facet-container")!.innerHTML =
      '<div class="cast-date-facet-item"><a href="/blog/">All (15)</a></div>' + options.map((option) =>
        `<div class="cast-date-facet-item"><a href="/blog/?tag_facets=${option.slug}" class="${option.slug === "tag13" ? "selected" : ""}">${option.name} (1)</a></div>`
      ).join("");
    document.body.replaceChildren(template.content);
    const group = document.querySelector<HTMLElement>('[data-cast-facet-group="tag_facets"]')!;
    const selectedItem = () => group.querySelector<HTMLElement>('a[href*="tag_facets=tag13"]')!.parentElement!;
    const ordinaryItem = () => group.querySelector<HTMLElement>('a[href*="tag_facets=tag14"]')!.parentElement!;
    expect(selectedItem().hidden).toBe(false);
    expect(ordinaryItem().hidden).toBe(true);
    const response = (selected: string) => ({ mode: "modal", result_count: 1, groups: { tag_facets: { selected, all_count: 15, options } } });
    vi.stubGlobal("fetch", vi.fn().mockImplementationOnce(() => jsonResponse(response("tag13")))
      .mockImplementation(() => jsonResponse(response(""))));
    document.querySelector<HTMLInputElement>('input[name="search"]')!.dispatchEvent(new Event("input"));
    await vi.advanceTimersByTimeAsync(FACET_DEBOUNCE_MS);
    expect(selectedItem().hidden).toBe(false);
    expect(ordinaryItem().hidden).toBe(true);
    const toggle = group.parentElement!.querySelector<HTMLButtonElement>("[data-cast-facet-toggle]")!;
    expect(toggle.getAttribute("aria-expanded")).toBe("false");
    expect(toggle.querySelector<HTMLElement>("[data-show-text]")!.hidden).toBe(false);
    toggle.click();
    expect(ordinaryItem().hidden).toBe(false);
    expect(toggle.getAttribute("aria-expanded")).toBe("true");
    expect(toggle.querySelector<HTMLElement>("[data-hide-text]")!.hidden).toBe(false);
    toggle.click();
    expect(selectedItem().hidden).toBe(false);
    expect(ordinaryItem().hidden).toBe(true);
    group.querySelector<HTMLAnchorElement>("a.cast-facet-all-option")!.click();
    expect(document.querySelector('input[name="tag_facets"]')).toBeNull();
    await vi.advanceTimersByTimeAsync(FACET_DEBOUNCE_MS);
    expect(selectedItem().querySelector("a")!.classList.contains("selected")).toBe(false);
    expect(selectedItem().hidden).toBe(true);
  });

  it("hides the expansion toggle when only selected items exceed the limit", () => {
    const root = document.createElement("div");
    root.innerHTML = `<div><div data-cast-facet-group data-limit="1">
      <div class="cast-date-facet-item"><a>All</a></div>
      <div class="cast-date-facet-item"><a class="selected">Selected</a></div>
    </div><button data-cast-facet-toggle><span data-show-text>Show all</span><span data-hide-text hidden>Show fewer</span></button></div>`;
    initModalFacetToggles(root);
    expect(root.querySelector<HTMLElement>("[data-cast-facet-toggle]")!.hidden).toBe(true);
    expect(Array.from(root.querySelectorAll<HTMLElement>(".cast-date-facet-item")).every((item) => !item.hidden)).toBe(true);
  });

  it.each(["debounce", "request"])("restarts an interrupted facet %s when the reconnected modal opens", async phase => {
    vi.useFakeTimers();
    document.body.innerHTML = buildModalMarkup({ dynamic: true });
    let finishRetiredRequest!: (response: Response) => void;
    const retiredResponse = new Promise<Response>(resolve => { finishRetiredRequest = resolve; });
    const fetchMock = vi.fn((_url: string, _init: RequestInit) => jsonResponse(modalResponse()));
    if (phase === "request") fetchMock.mockReturnValueOnce(retiredResponse);
    vi.stubGlobal("fetch", fetchMock);

    const modal = getModalElement();
    const input = modal.querySelector<HTMLInputElement>('input[name="search"]')!;
    const tags = modal.querySelector('[data-cast-facet-group="tag_facets"]')!;
    modal.openModal();
    input.value = "original";
    input.dispatchEvent(new Event("input"));
    const retiredRequests = phase === "request" ? 1 : 0;
    if (retiredRequests) await vi.advanceTimersByTimeAsync(FACET_DEBOUNCE_MS);
    expect(fetchMock).toHaveBeenCalledTimes(retiredRequests);

    modal.remove();
    if (retiredRequests) expect(fetchMock.mock.calls[0][1].signal?.aborted).toBe(true);
    document.body.append(modal);
    // Changed without an input event after reconnecting, before reopening.
    input.value = "current";
    await vi.advanceTimersByTimeAsync(FACET_DEBOUNCE_MS);
    expect(fetchMock).toHaveBeenCalledTimes(retiredRequests);

    modal.openModal();
    await vi.advanceTimersByTimeAsync(FACET_DEBOUNCE_MS);
    expect(fetchMock).toHaveBeenCalledTimes(retiredRequests + 1);
    const [url, init] = fetchMock.mock.calls[retiredRequests];
    expect(new URL(url).searchParams.get("search")).toBe("current");
    expect(init.signal?.aborted).toBe(false);
    expect(tags.textContent).toContain("django (1)");

    if (retiredRequests) {
      finishRetiredRequest(new Response(JSON.stringify({ mode: "modal", result_count: 0, groups: {
        tag_facets: { selected: "", all_count: 0, options: [] },
      } })));
      await vi.advanceTimersByTimeAsync(0);
      expect(tags.textContent).toContain("django (1)");
    }
  });

  it.each(["path", "query"])("scopes the reconnected facet cache by endpoint %s across ordering changes", async (scope) => {
    vi.useFakeTimers();
    const fixedParams = "&section=articles&section=episodes&mode=other&mode=duplicate&search=stale&tag_facets=stale&date_facets=stale&category_facets=stale&o=stale";
    const endpoint = (scopeValue: string) => `/api/facet_counts/1/?scope=${scopeValue}${fixedParams}#fragment`;
    const markup = buildModalMarkup({ dynamic: true });
    document.body.innerHTML = scope === "query"
      ? markup.replace("/api/facet_counts/1/", endpoint("original").replaceAll("&", "&amp;"))
        .replace('category_facets=til" class="selected"', 'category_facets=til"')
      : markup;
    const facets = (count: number) => ({ mode: "modal", result_count: count, groups: {
      tag_facets: { selected: "python", all_count: count, options: [{ slug: "python", name: "Python", count }] },
    } });
    let finishCurrentRequest!: (response: Response) => void;
    const fetchMock = vi.fn<(url: string) => Promise<Response>>()
      .mockImplementationOnce(() => jsonResponse(facets(7)))
      .mockImplementationOnce(() => new Promise(resolve => { finishCurrentRequest = resolve; }));
    vi.stubGlobal("fetch", fetchMock);

    const modal = getModalElement();
    const input = modal.querySelector<HTMLInputElement>('input[name="search"]')!;
    const ordering = modal.querySelector<HTMLSelectElement>('select[name="o"]')!;
    const tags = modal.querySelector('[data-cast-facet-group="tag_facets"]')!;
    const refresh = async () => {
      input.dispatchEvent(new Event("input"));
      await vi.advanceTimersByTimeAsync(FACET_DEBOUNCE_MS);
    };
    modal.openModal();
    input.value = "python";
    await refresh();
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(tags.textContent).toContain("Python (7)");

    modal.remove();
    modal.setAttribute("data-cast-dynamic-facets-url", scope === "query" ? endpoint("current") : "/api/facet_counts/2/");
    tags.querySelector("a.selected")!.textContent = "Python (3)";
    document.body.append(modal);
    modal.openModal();
    await refresh();
    expect(fetchMock).toHaveBeenCalledTimes(2);
    const originalUrl = new URL(fetchMock.mock.calls[0][0]);
    const currentUrl = new URL(fetchMock.mock.calls[1][0]);
    expect(originalUrl.pathname).toBe("/api/facet_counts/1/");
    if (scope === "query") {
      expect(currentUrl.pathname).toBe(originalUrl.pathname);
      expect(originalUrl.searchParams.get("scope")).toBe("original");
      expect(currentUrl.searchParams.get("scope")).toBe("current");
      for (const url of [originalUrl, currentUrl]) {
        expect(url.hash).toBe("");
        expect(url.searchParams.getAll("section")).toEqual(["articles", "episodes"]);
        expect(url.searchParams.getAll("mode")).toEqual(["modal"]);
        expect(url.searchParams.getAll("search")).toEqual(["python"]);
        expect(url.searchParams.getAll("tag_facets")).toEqual(["python"]);
        expect(url.searchParams.has("category_facets")).toBe(false);
        expect(url.searchParams.has("date_facets")).toBe(false);
        expect(url.searchParams.getAll("o")).toEqual([ordering.value]);
      }
    } else {
      expect(currentUrl.pathname).toBe("/api/facet_counts/2/");
      expect(currentUrl.search).toBe(originalUrl.search);
    }
    expect(tags.textContent).toContain("Python (3)");
    expect(tags.textContent).not.toContain("Python (7)");
    finishCurrentRequest(new Response(JSON.stringify(facets(11))));
    await vi.advanceTimersByTimeAsync(0);
    expect(tags.textContent).toContain("Python (11)");

    modal.remove();
    tags.querySelector("a.selected")!.textContent = "Python (3)";
    document.body.append(modal);
    modal.openModal();
    ordering.value = "visible_date";
    await refresh();
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(tags.textContent).toContain("Python (11)");
  });

  it("clears debounce timer and aborts request on disconnect", async () => {
    vi.useFakeTimers();
    document.body.innerHTML = buildModalMarkup({ dynamic: true });

    const activeSignalState: { value: AbortSignal | null } = { value: null };
    const fetchMock = vi.fn().mockImplementation((_: string, init?: RequestInit) => {
      activeSignalState.value = init?.signal as AbortSignal;
      return new Promise<Response>(() => {
        // keep pending to assert abort on disconnect
      });
    });
    vi.stubGlobal("fetch", fetchMock);

    const modal = getModalElement();
    const legacyLink = document.querySelector('a[href="/blog/?tag_facets=legacy"]') as HTMLAnchorElement;

    legacyLink.click();
    modal.remove();

    await vi.advanceTimersByTimeAsync(200);
    expect(fetchMock).not.toHaveBeenCalled();

    document.body.innerHTML = buildModalMarkup({ dynamic: true });
    const activeModal = getModalElement();
    const activeLink = document.querySelector('a[href="/blog/?tag_facets=legacy"]') as HTMLAnchorElement;

    activeLink.click();
    await vi.advanceTimersByTimeAsync(FACET_DEBOUNCE_MS + 10);
    expect(fetchMock).toHaveBeenCalledTimes(1);

    activeModal.remove();
    expect(activeSignalState.value?.aborted).toBe(true);

    const trigger = document.querySelector("[data-cast-search-trigger]") as HTMLButtonElement;
    trigger.click();
    expect(document.querySelector("[data-cast-search-overlay]")).toBeNull();
  });

  it("falls back to panel group name when data-cast-facet-group has no value", () => {
    document.body.innerHTML = buildModalMarkup({ valuedGroups: false });

    const form = document.querySelector("form") as HTMLFormElement;
    const legacyLink = document.querySelector('a[href="/blog/?tag_facets=legacy"]') as HTMLAnchorElement;
    legacyLink.click();

    const switchedHidden = form.querySelector('input[type="hidden"][name="tag_facets"]') as HTMLInputElement;
    expect(switchedHidden.value).toBe("legacy");
  });

  it("is a graceful no-op when required markup is absent", () => {
    document.body.innerHTML = "<cast-search-modal></cast-search-modal>";
    expect(() => {
      const element = document.querySelector("cast-search-modal") as CastSearchModal;
      document.body.appendChild(element);
    }).not.toThrow();
  });
});

describe('bounded facet refresh and focus', () => {
  afterEach(() => {
    document.body.replaceChildren();
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it("admits split Unicode at the exact facet byte ceiling and caches it", async () => {
    vi.useFakeTimers();
    document.body.innerHTML = buildModalMarkup({ dynamic: true });
    const payload = { mode: "modal", result_count: 1, groups: {
      tag_facets: { selected: "python", all_count: 1, options: [{ slug: "python", name: "😀", count: 1 }] },
    } };
    const text = JSON.stringify(payload);
    const input = document.querySelector<HTMLInputElement>('[name="search"]')!;
    const group = document.querySelector('[data-cast-facet-group="tag_facets"]')!;
    const encoded = new TextEncoder().encode(text);
    const bytes = new Uint8Array(262144).fill(32);
    bytes.set(encoded);
    const split = new TextEncoder().encode(text.slice(0, text.indexOf("😀"))).length + 1;
    const body = new ReadableStream<Uint8Array>({ start(stream) {
      stream.enqueue(bytes.slice(0, split));
      stream.enqueue(bytes.slice(split, split + 1));
      stream.enqueue(bytes.slice(split + 1));
      stream.close();
    } });
    const fetchMock = vi.fn().mockResolvedValue(new Response(body));
    vi.stubGlobal("fetch", fetchMock);
    input.value = "py";
    input.dispatchEvent(new Event("input"));
    await vi.advanceTimersByTimeAsync(FACET_DEBOUNCE_MS + 10);
    expect(group.textContent).toContain("😀");
    expect(body.locked).toBe(false);
    input.dispatchEvent(new Event("input"));
    await vi.advanceTimersByTimeAsync(FACET_DEBOUNCE_MS + 10);
    expect(fetchMock).toHaveBeenCalledOnce();
  });

  it.each(["utf8", "truncated-utf8", "http-error", "redirected", "foreign-url"])("refuses %s responses without caching", async (kind) => {
    vi.useFakeTimers();
    document.body.innerHTML = buildModalMarkup({ dynamic: true });
    const text = JSON.stringify(modalResponse());
    const bytes = new TextEncoder().encode(text);
    const index = text.indexOf('django');
    bytes[index] = kind === "truncated-utf8" ? 0xe2 : 0xff;
    if (kind === "truncated-utf8") bytes[index + 1] = 0x82;
    const cancel = vi.fn();
    const bad = new Response(kind.endsWith("utf8") ? bytes : new ReadableStream({ cancel }),
      { status: kind === "http-error" ? 500 : 200 });
    if (kind === "redirected") Object.defineProperty(bad, "redirected", { value: true });
    if (kind === "foreign-url") Object.defineProperty(bad, "url", { value: `${window.location.origin}/login/` });
    const fetchMock = vi.fn().mockResolvedValueOnce(bad).mockImplementation(() => jsonResponse(modalResponse()));
    vi.stubGlobal("fetch", fetchMock);
    const input = document.querySelector<HTMLInputElement>('[name="search"]')!;
    const group = document.querySelector('[data-cast-facet-group="tag_facets"]')!;
    const original = group.innerHTML;
    input.value = "py";
    input.dispatchEvent(new Event("input"));
    await vi.advanceTimersByTimeAsync(FACET_DEBOUNCE_MS + 10);
    expect(group.innerHTML).toBe(original);
    expect(document.querySelector('[data-cast-facet-status]')!.textContent).toContain("Could not refresh");
    if (!kind.endsWith("utf8")) expect(cancel).toHaveBeenCalledOnce();
    input.dispatchEvent(new Event("input"));
    await vi.advanceTimersByTimeAsync(FACET_DEBOUNCE_MS + 10);
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(group.textContent).toContain("django");
    expect(fetchMock.mock.calls[0][1]).toMatchObject({ redirect: "error" });
  });

  it.each([undefined, '1'])('caps actual streamed bytes despite Content-Length %s without caching', async (length) => {
    vi.useFakeTimers();
    document.body.innerHTML = buildModalMarkup({ dynamic: true });
    const cancel = vi.fn();
    const json = vi.fn();
    const fetchMock = vi.fn().mockImplementation(() => {
      const response = new Response(new ReadableStream({
        start(controller) {
          controller.enqueue(new TextEncoder().encode(' '.repeat(256 * 1024 + 1)));
        }, cancel,
      }), { headers: length ? { 'Content-Length': length } : {} });
      response.json = json;
      return Promise.resolve(response);
    });
    vi.stubGlobal('fetch', fetchMock);
    const input = document.querySelector<HTMLInputElement>('input[name="search"]')!;
    const group = document.querySelector('[data-cast-facet-group="tag_facets"]')!;
    const original = group.innerHTML;
    for (const query of ['same', 'other', 'same']) {
      input.value = query;
      input.dispatchEvent(new Event('input'));
      await vi.advanceTimersByTimeAsync(FACET_DEBOUNCE_MS + 10);
      expect(group.innerHTML).toBe(original);
      expect(document.querySelector('[data-cast-facet-status]')!.textContent).toContain('Could not refresh');
    }
    expect(cancel).toHaveBeenCalledTimes(3);
    expect(json).not.toHaveBeenCalled();
    expect(fetchMock).toHaveBeenCalledTimes(3);
    expect(document.querySelector<HTMLButtonElement>('[type="submit"]')!.disabled).toBe(false);
  });

  it.each(['group', 'total', 'boundary'])('admits %s option budget atomically', async (mode) => {
    vi.useFakeTimers();
    document.body.innerHTML = buildModalMarkup({ dynamic: true });
    const options = (n: number) => Array.from({ length: n }, (_, i) => ({ slug: `${i}`, name: `${i}`, count: 1 }));
    const group = (n: number) => ({ selected: '', all_count: 1, options: options(n) });
    const payload = { mode: 'modal', result_count: 1, groups: {
      date_facets: group(mode === 'group' ? 501 : 500),
      tag_facets: group(500), category_facets: group(mode === 'total' ? 1 : 0),
    } };
    vi.stubGlobal('fetch', vi.fn(() => jsonResponse(payload)));
    const groups = document.querySelectorAll('[data-cast-facet-group]');
    const before = Array.from(groups, el => el.innerHTML);
    const input = document.querySelector<HTMLInputElement>('input[name="search"]')!;
    input.value = 'budget'; input.dispatchEvent(new Event('input'));
    await vi.advanceTimersByTimeAsync(FACET_DEBOUNCE_MS + 10);
    if (mode === 'boundary') {
      expect(groups[0].querySelectorAll('a')).toHaveLength(501);
      expect(document.querySelector('[data-cast-facet-status]')!.textContent).toBe('Filters updated.');
    } else {
      expect(Array.from(groups, el => el.innerHTML)).toEqual(before);
      expect(document.querySelector<HTMLInputElement>('input[name="tag_facets"]')!.value).toBe('python');
      expect(document.querySelector('[data-cast-facet-status]')!.textContent).toContain('Could not refresh');
    }
  });

  it.each(["overflow", "fits", "focus moved"])("restores facet disclosure after refresh: %s", async (scenario) => {
    vi.useFakeTimers();
    document.body.innerHTML = buildModalMarkup({ dynamic: true });
    let finishRequest!: (response: Response) => void;
    vi.stubGlobal("fetch", vi.fn(() => new Promise<Response>(resolve => { finishRequest = resolve; })));

    const modal = getModalElement();
    modal.openModal();
    const group = modal.querySelector<HTMLElement>('[data-cast-facet-group="tag_facets"]')!;
    const getToggle = () => group.parentElement!.querySelector<HTMLButtonElement>("[data-cast-facet-toggle]")!;
    const input = modal.querySelector<HTMLInputElement>('input[name="search"]')!;
    input.value = "python";
    input.dispatchEvent(new Event("input"));
    await vi.advanceTimersByTimeAsync(FACET_DEBOUNCE_MS);

    const oldToggle = getToggle();
    oldToggle.focus();
    oldToggle.click();
    expect(oldToggle.getAttribute("aria-expanded")).toBe("true");
    if (scenario === "focus moved") input.focus();

    const options = [{ slug: "python", name: "Python", count: 1 }];
    if (scenario !== "fits") options.push({ slug: "legacy", name: "Legacy", count: 1 });
    finishRequest(await jsonResponse({ mode: "modal", result_count: 1, groups: {
      tag_facets: { selected: "python", all_count: 1, options },
    } }));
    await vi.advanceTimersByTimeAsync(0);

    const toggle = getToggle();
    expect(toggle).not.toBe(oldToggle);
    expect(group.querySelectorAll("[hidden]")).toHaveLength(0);
    if (scenario === "fits") {
      expect(toggle.hidden).toBe(true);
      expect(document.activeElement).toBe(group.querySelector(".cast-facet-all-option"));
    } else {
      expect(toggle.hidden).toBe(false);
      expect(toggle.getAttribute("aria-expanded")).toBe("true");
      expect(toggle.querySelector<HTMLElement>("[data-hide-text]")!.hidden).toBe(false);
      expect(document.activeElement).toBe(scenario === "focus moved" ? input : toggle);
      toggle.click();
      expect(toggle.getAttribute("aria-expanded")).toBe("false");
      expect(group.querySelectorAll("[hidden]")).toHaveLength(1);
    }
  });

  it.each(['kept', 'removed', 'moved'])('preserves owned facet focus: %s', async (mode) => {
    vi.useFakeTimers();
    document.body.innerHTML = buildModalMarkup({ dynamic: true });
    let resolve!: (response: Response) => void;
    vi.stubGlobal('fetch', vi.fn(() => new Promise<Response>(done => { resolve = done; })));
    getModalElement().openModal();
    const group = document.querySelector('[data-cast-facet-group="tag_facets"]')!;
    const link = group.querySelector<HTMLAnchorElement>('a')!;
    link.focus(); link.click();
    await vi.advanceTimersByTimeAsync(FACET_DEBOUNCE_MS);
    const input = document.querySelector<HTMLInputElement>('input[name="search"]')!;
    if (mode === 'moved') input.focus();
    const payload = { mode: 'modal', result_count: 1, groups: { tag_facets: {
      selected: '', all_count: 1, options: mode === 'removed' ? [] : [{ slug: 'python', name: 'Python', count: 1 }],
    } } };
    resolve(new Response(JSON.stringify(payload)));
    await vi.advanceTimersByTimeAsync(10);
    if (mode === 'moved') expect(document.activeElement).toBe(input);
    else {
      expect(document.activeElement?.isConnected).toBe(true);
      expect(group.contains(document.activeElement)).toBe(true);
      expect(new URL((document.activeElement as HTMLAnchorElement).href).searchParams.get('tag_facets')).toBe(mode === 'removed' ? null : 'python');
    }
  });
});

describe('search body scroll ownership', () => {
  afterEach(() => { document.body.replaceChildren(); document.body.removeAttribute('style'); vi.useRealTimers(); });
  it.each(['first', 'second', 'detach'])('restores prior scroll state after overlapping search instances: %s', (order) => {
    document.body.style.overflow = 'scroll';
    document.body.innerHTML = buildModalMarkup();
    const first = getModalElement();
    const second = first.cloneNode(true) as CastSearchModal;
    document.body.append(second);
    first.openModal(); second.openModal();
    expect(document.body.style.overflow).toBe('hidden');
    if (order === 'first') first.closeModal();
    else if (order === 'second') second.closeModal();
    else first.remove();
    expect(document.body.style.overflow).toBe('hidden');
    if (order === 'second') first.closeModal(); else second.closeModal();
    expect(document.body.style.overflow).toBe('scroll');
    first.closeModal(); second.closeModal();
    expect(document.body.style.overflow).toBe('scroll');
  });
  it('releases a shown Bootstrap modal that was detached without hiding', () => {
    document.body.style.overflow = 'scroll';
    document.body.innerHTML = buildModalMarkup();
    const search = getModalElement();
    const other = document.createElement('div');
    other.className = 'modal';
    document.body.append(other);
    search.openModal();
    other.dispatchEvent(new Event('show.bs.modal', { bubbles: true, cancelable: true }));
    other.remove();
    search.closeModal();
    expect(document.body.style.overflow).toBe('scroll');
  });
});
