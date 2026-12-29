import { fetchSearchResponse } from "@/utils/search-response";
import { acquireBodyScroll, observeBootstrapScroll } from "@/utils/body-scroll";
import { readBoundedJson } from "@/utils/bounded-json";
import { isOrderingOptionDisabled } from "@/utils/ordering-options";
import { activeFocusTrap, isFocusDestination, createFocusTrap, type FocusTrapController } from "@/utils/focus-trap";
import CastSearchTypeahead from "@/search/cast-search-typeahead";

const connectedSearchModals = new Set<CastSearchModal>();
const initializedOrderingSelects = new WeakSet<HTMLSelectElement>();

const DEFAULT_TRIGGER_SELECTOR = "[data-cast-search-trigger]";
const ORDERING_DEFAULT = "-visible_date";
export const FACET_DEBOUNCE_MS = 300;
const FACET_MAX_RESPONSE_BYTES = 256 * 1024;
const FACET_MAX_GROUP_OPTIONS = 500;
const FACET_MAX_TOTAL_OPTIONS = 1000;
const FACET_CACHE_MAX_ENTRIES = 50;
const FACET_REQUEST_DEADLINE_MS = 5000;
const FACET_GROUP_NAMES = ["date_facets", "tag_facets", "category_facets"] as const;

type FacetGroupName = (typeof FACET_GROUP_NAMES)[number];

type FacetState = Record<FacetGroupName, string>;

type ModalFacetOption = {
  slug: string;
  name: string;
  count: number;
};

type ModalFacetGroup = {
  selected: string;
  all_count: number;
  options: ModalFacetOption[];
};

type ModalFacetResponse = {
  mode: "modal";
  result_count: number;
  groups: Partial<Record<FacetGroupName, ModalFacetGroup>>;
};

type ModalState = {
  selected: FacetState;
  search: string;
  ordering: string;
  inFlight: AbortController | null;
  requestSeq: number;
  debounceTimer: ReturnType<typeof setTimeout> | null;
  loadingTimer: ReturnType<typeof setTimeout> | null;
  cache: Map<string, ModalFacetResponse>;
};

function findOrderingContainers(root: ParentNode | Element): HTMLElement[] {
  const containers: HTMLElement[] = [];
  if (root instanceof Element && root.id === "div_id_o") {
    containers.push(root as HTMLElement);
  }
  containers.push(...Array.from(root.querySelectorAll<HTMLElement>("#div_id_o")));
  return containers;
}

function isFacetGroupName(value: string | null): value is FacetGroupName {
  return value !== null && FACET_GROUP_NAMES.includes(value as FacetGroupName);
}

function getFacetPanelName(group: HTMLElement): string | null {
  const panel = group.closest<HTMLElement>("[data-cast-filter-panel]");
  const name = panel?.getAttribute("data-cast-filter-panel");
  if (!name || name === "o") {
    return null;
  }
  return name;
}

function getFacetGroupName(group: HTMLElement): FacetGroupName | null {
  const fromAttribute = group.getAttribute("data-cast-facet-group");
  if (isFacetGroupName(fromAttribute)) {
    return fromAttribute;
  }

  const fromPanel = getFacetPanelName(group);
  if (isFacetGroupName(fromPanel)) {
    return fromPanel;
  }

  return null;
}

function findFacetGroupElement(modal: HTMLElement, groupName: FacetGroupName): HTMLElement | null {
  const byAttribute = modal.querySelector<HTMLElement>(`[data-cast-facet-group="${groupName}"]`);
  if (byAttribute) {
    return byAttribute;
  }

  const panel = modal.querySelector<HTMLElement>(`[data-cast-filter-panel="${groupName}"]`);
  return panel?.querySelector<HTMLElement>("[data-cast-facet-group]") ?? null;
}

export function buildOrderingPills(root: ParentNode | Element): void {
  connectOrderingPills(root);
}

function connectOrderingPills(root: ParentNode | Element): () => void {
  const disposers: Array<() => void> = [];
  findOrderingContainers(root).forEach((orderContainer) => {
    if (orderContainer.dataset.castOrderingPills === "true") return;
    const select = orderContainer.querySelector<HTMLSelectElement>('select[name="o"]');
    if (!select || select.matches(":disabled")) return;

    const options = Array.from(select.options).filter((option) => option.value !== "");
    if (options.length === 0) return;
    const defaultOption = options.find((option) => option.value === ORDERING_DEFAULT);
    if (!initializedOrderingSelects.has(select) && select.value === "" &&
        defaultOption && !isOrderingOptionDisabled(select, defaultOption)) {
      select.value = defaultOption.value;
    }
    initializedOrderingSelects.add(select);

    const listeners = new AbortController();
    const { signal } = listeners;
    const pillsDiv = document.createElement("div");
    pillsDiv.className = "cast-ordering-pills";
    const pills: HTMLButtonElement[] = [];
    const sync = (): void => {
      pills.forEach((pill, index) => {
        pill.disabled = isOrderingOptionDisabled(select, options[index]);
        pill.classList.toggle("active", options[index].selected);
        pill.setAttribute("aria-pressed", String(options[index].selected));
      });
    };

    options.forEach((option) => {
      const pill = document.createElement("button");
      pill.type = "button";
      pill.className = "tag-pill";
      pill.textContent = option.textContent;
      pill.setAttribute("data-order-value", option.value);
      pills.push(pill);
      pill.addEventListener("click", () => {
        const index = Array.from(select.options).indexOf(option);
        if (index < 0 || isOrderingOptionDisabled(select, option) || select.selectedIndex === index) return;
        select.selectedIndex = index;
        sync();
        select.dispatchEvent(new Event("input", { bubbles: true }));
        if (select.isConnected && orderContainer.contains(select) && orderContainer.contains(pillsDiv)) {
          select.dispatchEvent(new Event("change", { bubbles: true }));
        }
      }, { signal });
      pillsDiv.appendChild(pill);
    });

    select.addEventListener("input", sync, { signal });
    select.addEventListener("change", sync, { signal });
    const form = select.form;
    let resetTimer: ReturnType<typeof setTimeout> | undefined;
    const onReset = (): void => {
      if (!select.isConnected) {
        form?.removeEventListener("reset", onReset);
        return;
      }
      // Native reset restores the selection after dispatching the event.
      clearTimeout(resetTimer);
      resetTimer = setTimeout(() => {
        resetTimer = undefined;
        sync();
      }, 0);
    };
    form?.addEventListener("reset", onReset);
    const priorAttributes = ["tabindex", "aria-hidden"].map(name => [name, select.getAttribute(name)] as const);
    const display = select.style.getPropertyValue("display");
    const displayPriority = select.style.getPropertyPriority("display");
    sync();
    select.setAttribute("tabindex", "-1");
    select.setAttribute("aria-hidden", "true");
    select.style.display = "none";
    orderContainer.appendChild(pillsDiv);
    orderContainer.dataset.castOrderingPills = "true";
    disposers.push(() => {
      listeners.abort();
      form?.removeEventListener("reset", onReset);
      clearTimeout(resetTimer);
      pillsDiv.remove();
      for (const [name, value] of priorAttributes) {
        if (value === null) select.removeAttribute(name);
        else select.setAttribute(name, value);
      }
      select.style.setProperty("display", display, displayPriority);
      delete orderContainer.dataset.castOrderingPills;
    });
  });
  return () => disposers.forEach(dispose => dispose());
}

export function initModalFacetToggles(modal: HTMLElement): void {
  modal.querySelectorAll<HTMLElement>("[data-cast-facet-group]").forEach((group) => {
    if (group.dataset.castFacetToggleReady === "true") {
      return;
    }

    const limit = Number.parseInt(group.dataset.limit ?? "12", 10);
    const items = Array.from(group.querySelectorAll<HTMLElement>(".cast-date-facet-item, .tag-pill"));

    if (!Number.isFinite(limit) || items.length <= limit) {
      group.dataset.castFacetToggleReady = "true";
      return;
    }

    const toggle = group.parentElement?.querySelector<HTMLElement>("[data-cast-facet-toggle]");
    if (!toggle) {
      group.dataset.castFacetToggleReady = "true";
      return;
    }

    const canHide = (item: HTMLElement, index: number): boolean =>
      index >= limit && !item.matches(".selected") && !item.querySelector("a.selected");

    const applyExpandedState = (expanded: boolean): void => {
      items.forEach((item, index) => {
        item.hidden = !expanded && canHide(item, index);
      });
      toggle.setAttribute("aria-expanded", String(expanded));

      const showText = toggle.querySelector<HTMLElement>("[data-show-text]");
      const hideText = toggle.querySelector<HTMLElement>("[data-hide-text]");
      if (showText) {
        showText.hidden = expanded;
      }
      if (hideText) {
        hideText.hidden = !expanded;
      }
    };

    applyExpandedState(toggle.getAttribute("aria-expanded") === "true");
    toggle.hidden = !items.some(canHide);

    toggle.addEventListener("click", () => {
      const expanded = toggle.getAttribute("aria-expanded") === "true";
      applyExpandedState(!expanded);
    });

    group.dataset.castFacetToggleReady = "true";
  });
}

function isTypingTarget(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) {
    return false;
  }

  return (
    target.tagName === "INPUT" ||
    target.tagName === "TEXTAREA" ||
    target.tagName === "SELECT" ||
    target.isContentEditable
  );
}

function getFacetValueFromLink(link: HTMLAnchorElement, paramName: string): string {
  const href = link.getAttribute("href");
  if (!href) {
    return "";
  }

  try {
    const url = new URL(href, window.location.href);
    return url.searchParams.get(paramName) ?? "";
  } catch {
    return "";
  }
}

function findManagedHiddenInputs(form: HTMLFormElement, paramName: string): HTMLInputElement[] {
  return Array.from(form.querySelectorAll<HTMLInputElement>('input[type="hidden"]')).filter(
    (input) => input.name === paramName
  );
}

export function syncFacetHiddenInput(form: HTMLFormElement, paramName: string, value: string): void {
  findManagedHiddenInputs(form, paramName).forEach((input) => input.remove());

  if (!value) {
    return;
  }

  const input = document.createElement("input");
  input.type = "hidden";
  input.name = paramName;
  input.value = value;
  input.setAttribute("data-cast-facet-hidden", "true");
  form.appendChild(input);
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

function isFacetCount(value: unknown): value is number {
  return typeof value === "number" && Number.isFinite(value) && value >= 0;
}

function parseModalFacetResponse(payload: unknown): ModalFacetResponse | null {
  if (!isRecord(payload) || payload.mode !== "modal" || !isFacetCount(payload.result_count) || !isRecord(payload.groups)) {
    return null;
  }

  const groups: ModalFacetResponse["groups"] = {};
  let totalOptions = 0;
  for (const [name, group] of Object.entries(payload.groups)) {
    if (!isFacetGroupName(name) || !isRecord(group) || typeof group.selected !== "string" ||
        !isFacetCount(group.all_count) || !Array.isArray(group.options)) {
      return null;
    }
    totalOptions += group.options.length;
    if (group.options.length > FACET_MAX_GROUP_OPTIONS || totalOptions > FACET_MAX_TOTAL_OPTIONS) return null;
    const options: ModalFacetOption[] = [];
    for (const option of group.options) {
      if (!isRecord(option) || typeof option.slug !== "string" || option.slug === "" ||
          typeof option.name !== "string" || !isFacetCount(option.count)) {
        return null;
      }
      options.push({ slug: option.slug, name: option.name, count: option.count });
    }
    groups[name] = { selected: group.selected, all_count: group.all_count, options };
  }
  return { mode: "modal", result_count: payload.result_count, groups };
}

function createEmptyFacetState(): FacetState {
  return {
    date_facets: "",
    tag_facets: "",
    category_facets: "",
  };
}

function dedupeFacetOptions(options: ModalFacetOption[]): ModalFacetOption[] {
  const seen = new Set<string>();
  return options.filter((option) => {
    if (seen.has(option.slug)) {
      return false;
    }
    seen.add(option.slug);
    return true;
  });
}

function isDisabledLink(link: HTMLAnchorElement): boolean {
  return link.getAttribute("aria-disabled") === "true" || link.classList.contains("is-disabled");
}

export default class CastSearchModal extends HTMLElement {
  private releaseBodyScroll: (() => void) | null = null;
  private disposeOrderingPills: (() => void) | null = null;
  private trigger: HTMLElement | null;
  private overlay: HTMLElement | null;
  private modal: HTMLElement | null;
  private modalBody: HTMLElement | null;
  private closeButton: HTMLElement | null;
  private searchInput: HTMLInputElement | null;
  private form: HTMLFormElement | null;
  private loadingElement: HTMLElement | null;
  private statusElement: HTMLElement | null;
  private noResultsElement: HTMLElement | null;
  private dynamicFacetsUrl: string | null;
  private typeahead: CastSearchTypeahead | null;
  private suggestionsOpen: boolean;
  private latestResultCount: number | null;
  private focusTrap: FocusTrapController | null;
  private listenersBound: boolean;
  private refreshFacetsOnOpen = false;
  private readonly resetTimers = new Set<ReturnType<typeof setTimeout>>();
  private readonly state: ModalState;
  // Whether the page lists the options of a group in the endpoint's reverse order.
  private readonly reversedFacetGroups = new Map<FacetGroupName, boolean>();
  private boundTriggerClick: () => void;
  private boundOverlayClick: (event: Event) => void;
  private boundCloseClick: () => void;
  private boundDocumentKeydown: (event: KeyboardEvent) => void;
  private boundModalClick: (event: Event) => void;
  private boundSearchInput: () => void;

  constructor() {
    super();
    this.trigger = null;
    this.overlay = null;
    this.modal = null;
    this.modalBody = null;
    this.closeButton = null;
    this.searchInput = null;
    this.form = null;
    this.loadingElement = null;
    this.statusElement = null;
    this.noResultsElement = null;
    this.dynamicFacetsUrl = null;
    this.typeahead = null;
    this.suggestionsOpen = false;
    this.latestResultCount = null;
    this.focusTrap = null;
    this.listenersBound = false;
    this.state = {
      selected: createEmptyFacetState(),
      search: "",
      ordering: "",
      inFlight: null,
      requestSeq: 0,
      debounceTimer: null,
      loadingTimer: null,
      cache: new Map<string, ModalFacetResponse>(),
    };

    this.boundTriggerClick = this.openModal.bind(this);
    this.boundOverlayClick = this.handleOverlayClick.bind(this);
    this.boundCloseClick = this.closeModal.bind(this);
    this.boundDocumentKeydown = this.handleDocumentKeydown.bind(this);
    this.boundModalClick = this.handleModalClick.bind(this);
    this.boundSearchInput = this.handleSearchInput.bind(this);
  }

  static register(tagName = "cast-search-modal"): void {
    if (!("customElements" in window)) {
      return;
    }

    if (!customElements.get(tagName)) {
      customElements.define(tagName, CastSearchModal);
    }
  }

  connectedCallback(): void {
    observeBootstrapScroll();
    this.resolveElements();
    if (!this.overlay || !this.modal) {
      return;
    }

    this.focusTrap = createFocusTrap(this.modal);
    initModalFacetToggles(this.modal);
    this.disposeOrderingPills = connectOrderingPills(this.modal);
    this.initializeFacetInputsFromSelection();
    this.captureStateFromForm();
    this.markAllFacetLinks();
    this.expandActivePanels();
    this.bindListeners();
    this.typeahead?.connect();
  }

  disconnectedCallback(): void {
    if (this.overlay && !this.overlay.hidden) {
      this.overlay.hidden = true;
    }
    this.releaseBodyScroll?.();
    this.releaseBodyScroll = null;
    this.refreshFacetsOnOpen ||= this.state.debounceTimer !== null || this.state.inFlight !== null;
    this.clearDebounceTimer();
    this.clearLoadingTimer();
    this.state.requestSeq += 1;
    this.abortInFlightRequest();
    this.typeahead?.disconnect();
    this.disposeOrderingPills?.();
    this.disposeOrderingPills = null;
    this.setLoading(false);
    this.unbindListeners();
    this.focusTrap?.deactivate();
    this.focusTrap = null;
  }

  openModal(): void {
    if (!this.overlay || !this.overlay.hidden) {
      return;
    }

    this.overlay.hidden = false;
    this.releaseBodyScroll = acquireBodyScroll();
    this.typeahead?.connect();
    this.typeahead?.resume();
    this.focusTrap?.activate();
    this.searchInput?.focus();
    this.typeahead?.facetStateChanged();
    if (this.refreshFacetsOnOpen) {
      this.refreshFacetsOnOpen = false;
      // The form may have changed without input events while the modal was closed.
      this.captureStateFromForm();
      this.scheduleFacetRecalculation();
    }
  }

  closeModal(): void {
    if (!this.overlay || this.overlay.hidden) {
      return;
    }

    // Focus inside the modal, or focus that fell to <body> (e.g. a backdrop
    // mousedown), still belongs to this trap; focus moved elsewhere stays there.
    const active = document.activeElement;
    const ownedFocus = activeFocusTrap() === this.modal &&
      (active === null || active === document.body || !!this.modal?.contains(active));
    this.refreshFacetsOnOpen ||= this.state.debounceTimer !== null || this.state.inFlight !== null;
    this.clearDebounceTimer();
    this.state.requestSeq += 1;
    this.abortInFlightRequest();
    this.typeahead?.disconnect();
    this.overlay.hidden = true;
    this.releaseBodyScroll?.();
    this.releaseBodyScroll = null;
    this.focusTrap?.deactivate();
    const remainingTrap = activeFocusTrap();
    if (ownedFocus && this.trigger && isFocusDestination(this.trigger) &&
        (!remainingTrap || remainingTrap.contains(this.trigger))) {
      this.trigger.focus();
    } else if (ownedFocus && remainingTrap) {
      remainingTrap.focus();
    }
  }

  private resolveElements(): void {
    const triggerSelector = this.getAttribute("data-trigger") ?? DEFAULT_TRIGGER_SELECTOR;
    this.trigger = document.querySelector<HTMLElement>(triggerSelector);
    this.overlay = this.querySelector<HTMLElement>("[data-cast-search-overlay]");
    this.modal = this.overlay?.querySelector<HTMLElement>(".cast-search-modal") ?? null;
    this.modalBody = this.overlay?.querySelector<HTMLElement>(".cast-search-modal-body") ?? null;
    this.closeButton = this.overlay?.querySelector<HTMLElement>("[data-cast-search-close]") ?? null;
    this.searchInput = this.overlay?.querySelector<HTMLInputElement>('input[name="search"]') ?? null;
    this.form =
      this.overlay?.querySelector<HTMLFormElement>("form[data-cast-search-form]") ??
      this.overlay?.querySelector<HTMLFormElement>("form") ??
      null;
    this.loadingElement = this.overlay?.querySelector<HTMLElement>("[data-cast-facet-loading]") ?? null;
    this.statusElement = this.overlay?.querySelector<HTMLElement>("[data-cast-facet-status]") ?? null;
    this.noResultsElement = this.overlay?.querySelector<HTMLElement>("[data-cast-no-results]") ?? null;
    this.dynamicFacetsUrl = this.getAttribute("data-cast-dynamic-facets-url");
    const suggestionsUrl = this.getAttribute("data-cast-search-suggestions-url");
    const suggestionsList = this.overlay?.querySelector<HTMLElement>("[data-cast-search-suggestions]") ?? null;
    const suggestionsStatus = this.overlay?.querySelector<HTMLElement>("[data-cast-suggestion-status]") ?? null;
    const suggestionsLoading = this.overlay?.querySelector<HTMLElement>("[data-cast-suggestion-loading]") ?? null;
    this.typeahead?.disconnect();
    this.typeahead = null;
    if (suggestionsUrl && this.searchInput && this.form && suggestionsList && suggestionsStatus) {
      this.typeahead = new CastSearchTypeahead(
        suggestionsUrl,
        {
          input: this.searchInput,
          form: this.form,
          listbox: suggestionsList,
          status: suggestionsStatus,
          loading: suggestionsLoading,
        },
        {
          onOpenChange: (open) => this.handleSuggestionsOpenChange(open),
          messages: {
            noSuggestions: this.getAttribute("data-cast-suggestion-none") ?? undefined,
            unavailable: this.getAttribute("data-cast-suggestion-unavailable") ?? undefined,
            oneAvailable: this.getAttribute("data-cast-suggestion-one") ?? undefined,
            manyAvailable: this.getAttribute("data-cast-suggestion-many") ?? undefined,
          },
        }
      );
      if (this.isConnected) {
        this.typeahead.connect();
      }
    }
  }

  private bindListeners(): void {
    if (this.listenersBound) {
      return;
    }

    this.trigger?.addEventListener("click", this.boundTriggerClick);
    this.overlay?.addEventListener("click", this.boundOverlayClick);
    this.closeButton?.addEventListener("click", this.boundCloseClick);
    this.modal?.addEventListener("click", this.boundModalClick);
    this.modal?.addEventListener("auxclick", this.handleModalAuxClick);
    this.searchInput?.addEventListener("input", this.boundSearchInput);
    this.searchInput?.addEventListener("search", this.boundSearchInput);
    this.form?.addEventListener("reset", this.handleFormReset);
    document.addEventListener("keydown", this.boundDocumentKeydown);

    connectedSearchModals.add(this);
    this.listenersBound = true;
  }

  private unbindListeners(): void {
    if (!this.listenersBound) {
      return;
    }

    this.trigger?.removeEventListener("click", this.boundTriggerClick);
    this.overlay?.removeEventListener("click", this.boundOverlayClick);
    this.closeButton?.removeEventListener("click", this.boundCloseClick);
    this.modal?.removeEventListener("click", this.boundModalClick);
    this.modal?.removeEventListener("auxclick", this.handleModalAuxClick);
    this.searchInput?.removeEventListener("input", this.boundSearchInput);
    this.searchInput?.removeEventListener("search", this.boundSearchInput);
    this.form?.removeEventListener("reset", this.handleFormReset);
    this.resetTimers.forEach(timer => clearTimeout(timer));
    this.resetTimers.clear();
    document.removeEventListener("keydown", this.boundDocumentKeydown);

    connectedSearchModals.delete(this);
    this.listenersBound = false;
  }

  private readonly handleFormReset = (event: Event): void => {
    // Wait a task: a microtask from a native reset listener can run before the
    // browser applies defaults or another listener cancels the reset.
    const timer = setTimeout(() => {
      this.resetTimers.delete(timer);
      if (event.defaultPrevented || !this.isConnected || !this.form || !this.modal) return;
      this.clearDebounceTimer();
      this.state.requestSeq += 1;
      this.abortInFlightRequest();
      this.captureStateFromForm();
      this.syncHiddenInputsFromState();
      FACET_GROUP_NAMES.forEach(name => {
        const group = findFacetGroupElement(this.modal!, name);
        group?.querySelectorAll<HTMLAnchorElement>("a[href]").forEach(link => {
          const slug = getFacetValueFromLink(link, name);
          link.classList.toggle("selected", slug === this.state.selected[name]);
          link.href = this.buildFacetHref(name, slug);
        });
        if (group) this.resetFacetToggleForGroup(group);
      });
      initModalFacetToggles(this.modal);
      this.expandActivePanels();
      this.latestResultCount = null;
      this.updateNoResultsVisibility();
      this.announceStatus("");
      const open = this.overlay?.hidden === false;
      this.typeahead?.facetStateChanged(open);
      if (open) this.scheduleFacetRecalculation();
      else this.refreshFacetsOnOpen = Boolean(this.dynamicFacetsUrl);
    }, 0);
    this.resetTimers.add(timer);
  };

  private handleOverlayClick(event: Event): void {
    if (event.target === this.overlay) {
      this.closeModal();
    }
  }

  private handleDocumentKeydown(event: KeyboardEvent): void {
    if (event.defaultPrevented || event.isComposing || event.keyCode === 229) {
      return;
    }
    if (!this.overlay) {
      return;
    }

    const activeTrap = activeFocusTrap();
    if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "k") {
      const shortcutOwner = activeTrap
        ? Array.from(connectedSearchModals).find(instance => instance.modal === activeTrap)
        : Array.from(connectedSearchModals).find(instance => instance.isConnected);
      if (shortcutOwner !== this || isTypingTarget(document.activeElement)) {
        return;
      }

      event.preventDefault();
      if (this.overlay.hidden) {
        this.openModal();
      } else {
        this.closeModal();
      }
      return;
    }

    if (event.key === "Escape" && !this.overlay.hidden && activeTrap === this.modal) {
      event.preventDefault();
      this.closeModal();
    }
  }

  private handleSearchInput(): void {
    this.state.search = this.searchInput?.value ?? "";
    this.state.ordering = this.getOrderingValue();
    this.scheduleFacetRecalculation();
  }

  private handleModalClick(event: Event): void {
    if (!this.modal || !this.form) {
      return;
    }

    const target = event.target;
    if (!(target instanceof Element)) {
      return;
    }

    const clearLink = target.closest<HTMLAnchorElement>(".cast-btn-clear");
    if (clearLink && this.modal.contains(clearLink)) {
      if (!this.shouldHandleLink(event, clearLink)) return;
      event.preventDefault();
      this.clearAllFilters();
      return;
    }

    const link = target.closest<HTMLAnchorElement>("[data-cast-facet-group] a[href]");
    if (!link || !this.modal.contains(link)) {
      return;
    }

    if (!this.shouldHandleLink(event, link)) return;

    const group = link.closest<HTMLElement>("[data-cast-facet-group]");
    if (!group) {
      return;
    }

    const groupName = getFacetGroupName(group);
    if (!groupName) {
      return;
    }

    event.preventDefault();

    group.querySelectorAll("a.selected").forEach((selectedLink) => {
      selectedLink.classList.remove("selected");
    });
    link.classList.add("selected");

    const value = getFacetValueFromLink(link, groupName);
    this.state.selected[groupName] = value;
    syncFacetHiddenInput(this.form, groupName, value);

    const panel = group.closest("details");
    if (panel) {
      panel.open = true;
    }

    this.state.search = this.searchInput?.value ?? "";
    this.state.ordering = this.getOrderingValue();

    this.scheduleFacetRecalculation();
    this.typeahead?.facetStateChanged();
  }

  // Browsers send middle clicks as auxclick, not click: keep disabled links inert.
  private readonly handleModalAuxClick = (event: Event): void => {
    const target = event.target;
    if (!(target instanceof Element) || !this.modal) return;
    const link = target.closest<HTMLAnchorElement>(".cast-btn-clear, [data-cast-facet-group] a[href]");
    if (link && this.modal.contains(link) && isDisabledLink(link)) event.preventDefault();
  };

  private shouldHandleLink(event: Event, link: HTMLAnchorElement): boolean {
    if (isDisabledLink(link)) {
      event.preventDefault();
      return false;
    }
    const click = event as MouseEvent;
    return !event.defaultPrevented && !(click.button > 0) &&
      !click.metaKey && !click.ctrlKey && !click.shiftKey && !click.altKey &&
      !link.hasAttribute("download") && (!link.target || link.target.toLowerCase() === "_self");
  }

  private clearAllFilters(): void {
    if (!this.modal || !this.form) {
      return;
    }

    if (this.searchInput) {
      this.searchInput.value = "";
    }
    this.state.search = "";

    FACET_GROUP_NAMES.forEach((groupName) => {
      this.state.selected[groupName] = "";
      syncFacetHiddenInput(this.form as HTMLFormElement, groupName, "");

      const group = findFacetGroupElement(this.modal as HTMLElement, groupName);
      if (!group) {
        return;
      }

      const links = Array.from(group.querySelectorAll<HTMLAnchorElement>("a[href]"));
      links.forEach((link) => link.classList.remove("selected"));
      const allLink = links.find((link) => getFacetValueFromLink(link, groupName) === "");
      allLink?.classList.add("selected");
    });

    const orderingSelect = this.form.querySelector<HTMLSelectElement>('select[name="o"]');
    if (orderingSelect) {
      const available = Array.from(orderingSelect.options).filter(
        (option) => !isOrderingOptionDisabled(orderingSelect, option)
      );
      const resetOption = available.find((option) => option.value === ORDERING_DEFAULT) ?? available[0];
      if (resetOption && orderingSelect.selectedIndex !== resetOption.index) {
        orderingSelect.selectedIndex = resetOption.index;
        orderingSelect.dispatchEvent(new Event("input", { bubbles: true }));
        orderingSelect.dispatchEvent(new Event("change", { bubbles: true }));
      }
      this.state.ordering = orderingSelect.value;
    } else {
      this.state.ordering = "";
    }

    this.applyNoResultsState(1);
    this.markAllFacetLinks();
    this.expandActivePanels();
    this.announceStatus(this.dataset.labelFiltersCleared || "Filters cleared.");
    this.scheduleFacetRecalculation();
    this.typeahead?.facetStateChanged();
  }

  private initializeFacetInputsFromSelection(): void {
    if (!this.modal || !this.form) {
      return;
    }

    const form = this.form;
    this.modal.querySelectorAll<HTMLElement>("[data-cast-facet-group]").forEach((group) => {
      const groupName = getFacetGroupName(group);
      if (!groupName) {
        return;
      }

      const selectedLink = group.querySelector<HTMLAnchorElement>("a.selected[href]");
      if (!selectedLink) {
        this.state.selected[groupName] = "";
        syncFacetHiddenInput(form, groupName, "");
        return;
      }

      const value = getFacetValueFromLink(selectedLink, groupName);
      this.state.selected[groupName] = value;
      syncFacetHiddenInput(form, groupName, value);
    });
  }

  private captureStateFromForm(): void {
    this.state.search = this.searchInput?.value ?? "";
    this.state.ordering = this.getOrderingValue();
    FACET_GROUP_NAMES.forEach(name => {
      this.state.selected[name] = this.form ? findManagedHiddenInputs(this.form, name)[0]?.value ?? "" : "";
    });
  }

  private scheduleFacetRecalculation(): void {
    if (!this.dynamicFacetsUrl) {
      return;
    }

    this.clearDebounceTimer();
    this.abortInFlightRequest();
    const sequence = ++this.state.requestSeq;
    const requestKey = this.buildRequestKey();
    this.state.debounceTimer = setTimeout(() => {
      this.state.debounceTimer = null;
      void this.refreshDynamicFacets(sequence, requestKey);
    }, FACET_DEBOUNCE_MS);
  }

  private clearDebounceTimer(): void {
    if (this.state.debounceTimer === null) {
      return;
    }
    clearTimeout(this.state.debounceTimer);
    this.state.debounceTimer = null;
  }

  private clearLoadingTimer(): void {
    if (this.state.loadingTimer === null) {
      return;
    }
    clearTimeout(this.state.loadingTimer);
    this.state.loadingTimer = null;
  }

  private abortInFlightRequest(): void {
    this.state.inFlight?.abort();
    this.state.inFlight = null;
    this.setLoading(false);
  }

  private async refreshDynamicFacets(sequence: number, requestKey: string): Promise<void> {
    if (!this.dynamicFacetsUrl) {
      return;
    }

    if (sequence !== this.state.requestSeq || requestKey !== this.buildRequestKey()) {
      return;
    }

    const cached = this.state.cache.get(requestKey);
    if (cached) {
      this.setLoading(false);
      this.applyFacetResponse(cached);
      this.announceStatus(this.dataset.labelFiltersUpdated || "Filters updated.");
      return;
    }

    const controller = new AbortController();
    this.state.inFlight = controller;

    this.setLoading(true);

    let timedOut = false;
    let rejectAborted: (reason: DOMException) => void = () => undefined;
    const aborted = new Promise<never>((_resolve, reject) => {
      rejectAborted = reject;
    });
    const onAbort = () => rejectAborted(new DOMException("Aborted", "AbortError"));
    controller.signal.addEventListener("abort", onAbort, { once: true });
    const deadlineTimer = setTimeout(() => {
      timedOut = true;
      controller.abort();
    }, FACET_REQUEST_DEADLINE_MS);

    try {
      // Bound fetch and body parsing even if either ignores the abort signal.
      const payload: unknown = await Promise.race([
        (async () => {
          const response = await fetchSearchResponse(this.buildRequestUrl(true).href, controller.signal);
          return readBoundedJson(response, controller.signal, FACET_MAX_RESPONSE_BYTES);
        })(),
        aborted,
      ]);
      const normalized = parseModalFacetResponse(payload);
      if (!normalized) {
        throw new Error("Invalid modal facet response");
      }

      if (sequence !== this.state.requestSeq || requestKey !== this.buildRequestKey()) {
        return;
      }

      this.setCacheEntry(requestKey, normalized);
      this.applyFacetResponse(normalized);
      this.announceStatus(this.dataset.labelFiltersUpdated || "Filters updated.");
    } catch (error) {
      if (!timedOut && error instanceof DOMException && error.name === "AbortError") {
        return;
      }
      if (sequence !== this.state.requestSeq || requestKey !== this.buildRequestKey()) {
        return;
      }
      this.latestResultCount = null;
      this.updateNoResultsVisibility();
      this.announceStatus(this.dataset.labelFiltersError || "Could not refresh filters. You can still search.");
    } finally {
      controller.signal.removeEventListener("abort", onAbort);
      clearTimeout(deadlineTimer);
      if (this.state.inFlight === controller) {
        this.state.inFlight = null;
        this.setLoading(false);
      }
    }
  }

  private buildRequestUrl(includeOrdering: boolean): URL {
    const url = new URL(this.dynamicFacetsUrl ?? "", window.location.href);
    url.hash = "";
    const fields = {
      mode: "modal",
      search: this.state.search,
      ...this.state.selected,
      o: includeOrdering ? this.state.ordering : "",
    };
    for (const [name, value] of Object.entries(fields)) {
      if (value) {
        url.searchParams.set(name, value);
      } else {
        url.searchParams.delete(name);
      }
    }
    return url;
  }

  private buildRequestKey(): string {
    try {
      // Ordering changes result order, but does not affect facet counts.
      return this.buildRequestUrl(false).href;
    } catch {
      // Keep malformed endpoints on the existing request failure path.
      return "";
    }
  }

  private setCacheEntry(key: string, value: ModalFacetResponse): void {
    this.state.cache.delete(key);
    this.state.cache.set(key, value);
    if (this.state.cache.size <= FACET_CACHE_MAX_ENTRIES) {
      return;
    }
    const oldestKey = this.state.cache.keys().next().value;
    if (oldestKey !== undefined) {
      this.state.cache.delete(oldestKey);
    }
  }

  private getOrderingValue(): string {
    if (!this.form) {
      return "";
    }
    const select = this.form.querySelector<HTMLSelectElement>('select[name="o"]');
    if (!select) {
      return "";
    }
    return select.value;
  }

  private applyFacetResponse(payload: ModalFacetResponse): void {
    if (!this.modal || !this.form) {
      return;
    }

    const focused = document.activeElement;
    const ownedFocus = this.modal.contains(focused) ? focused : null;
    const focusedLink = ownedFocus instanceof HTMLAnchorElement ? ownedFocus : null;
    const focusedToggle = ownedFocus?.matches("[data-cast-facet-toggle]");
    const focusedGroup = focusedToggle
      ? ownedFocus?.parentElement?.querySelector<HTMLElement>("[data-cast-facet-group]")
      : focusedLink?.closest<HTMLElement>("[data-cast-facet-group]");
    const focusedName = focusedGroup ? getFacetGroupName(focusedGroup) : null;
    const focusedSlug = focusedLink && focusedName ? getFacetValueFromLink(focusedLink, focusedName) : null;

    Object.entries(payload.groups).forEach(([groupName, groupData]) => {
      if (!isFacetGroupName(groupName) || !groupData) {
        return;
      }

      this.state.selected[groupName] = groupData.selected;
    });
    // Every rendered URL must use the same complete set of new selections.
    Object.entries(payload.groups).forEach(([groupName, groupData]) => {
      if (isFacetGroupName(groupName) && groupData) {
        this.renderFacetGroup(groupName, groupData);
      }
    });

    this.syncHiddenInputsFromState();
    this.markAllFacetLinks();
    initModalFacetToggles(this.modal);
    this.expandActivePanels();
    this.applyNoResultsState(payload.result_count);
    // Restore only focus lost by this commit, after collapsed options are known.
    if (ownedFocus && !ownedFocus.isConnected && focusedName && document.activeElement === document.body) {
      const group = findFacetGroupElement(this.modal, focusedName);
      const toggle = focusedToggle
        ? group?.parentElement?.querySelector<HTMLElement>("[data-cast-facet-toggle]")
        : null;
      const links = Array.from(group?.querySelectorAll<HTMLAnchorElement>("a[href]") ?? [])
        .filter(link => !link.closest("[hidden]"));
      const replacement = toggle && !toggle.closest("[hidden]")
        ? toggle
        : links.find(link => getFacetValueFromLink(link, focusedName) === focusedSlug)
          ?? links.find(link => getFacetValueFromLink(link, focusedName) === "");
      replacement?.focus({ preventScroll: true });
    }
  }

  private renderFacetGroup(groupName: FacetGroupName, groupData: ModalFacetGroup): void {
    if (!this.modal || !this.form) {
      return;
    }

    const group = findFacetGroupElement(this.modal, groupName);
    if (!group) {
      return;
    }

    const panel = group.closest("details");
    const panelWasOpen = panel?.open ?? false;
    const allLabel = this.getAllLabel(group, groupName);
    const existingOptionsContainer = group.querySelector<HTMLElement>(".cast-date-facet-container");
    const optionsContainerClassName = existingOptionsContainer?.className ?? "cast-date-facet-container";

    const fragment = document.createDocumentFragment();
    const allItem = this.createFacetOptionItem({
      groupName,
      slug: "",
      name: allLabel,
      count: groupData.all_count,
      selected: groupData.selected === "",
    });
    if (allItem) {
      fragment.appendChild(allItem);
    }

    const normalizedOptions = this.orderOptions(groupName, group, dedupeFacetOptions(groupData.options));
    normalizedOptions.forEach((option) => {
      const optionItem = this.createFacetOptionItem({
        groupName,
        slug: option.slug,
        name: option.name,
        count: option.count,
        selected: option.slug === groupData.selected,
      });
      if (optionItem) {
        fragment.appendChild(optionItem);
      }
    });

    const optionsContainer = document.createElement("div");
    optionsContainer.className = optionsContainerClassName;
    optionsContainer.appendChild(fragment);
    group.replaceChildren(optionsContainer);
    this.resetFacetToggleForGroup(group, true);

    if (panel) {
      panel.open = panelWasOpen;
    }

  }

  private createFacetOptionItem({
    groupName,
    slug,
    name,
    count,
    selected,
  }: {
    groupName: FacetGroupName;
    slug: string;
    name: string;
    count: number;
    selected: boolean;
  }): HTMLElement | null {
    if (slug !== "" && count === 0 && !selected) {
      return null;
    }

    const item = document.createElement("div");
    item.className = "cast-date-facet-item";

    const link = document.createElement("a");
    link.href = this.buildFacetHref(groupName, slug);
    link.textContent = `${name} (${count})`;
    if (slug === "") {
      link.classList.add("cast-facet-all-option");
    }

    if (selected) {
      link.classList.add("selected");
    }

    item.appendChild(link);
    return item;
  }

  private markAllFacetLinks(): void {
    if (!this.modal) {
      return;
    }

    this.modal.querySelectorAll<HTMLElement>("[data-cast-facet-group]").forEach((group) => {
      const groupName = getFacetGroupName(group);
      if (!groupName) {
        return;
      }

      group.querySelectorAll<HTMLAnchorElement>("a[href]").forEach((link) => {
        if (getFacetValueFromLink(link, groupName) === "") {
          link.classList.add("cast-facet-all-option");
        }
      });
    });
  }

  /**
   * Keep the endpoint's order: it always lists every option, while options without
   * posts are left out of the DOM and must return to their place. Only the direction
   * follows the page, which lists the oldest month first and the endpoint the newest.
   */
  private orderOptions(
    groupName: FacetGroupName,
    group: HTMLElement,
    options: ModalFacetOption[]
  ): ModalFacetOption[] {
    let reversed = this.reversedFacetGroups.get(groupName);
    if (reversed === undefined) {
      const rendered = Array.from(group.querySelectorAll<HTMLAnchorElement>("a[href]"))
        .map((link) => getFacetValueFromLink(link, groupName))
        .map((slug) => options.findIndex((option) => option.slug === slug))
        .filter((index) => index >= 0);
      if (rendered.length > 1) {
        reversed = rendered[0] > rendered[rendered.length - 1];
      } else {
        // A filtered page may list one month only: put the oldest first, as it does.
        reversed = groupName === "date_facets" && options.length > 1
          && options[0].slug > options[options.length - 1].slug;
      }
      if (options.length > 1) this.reversedFacetGroups.set(groupName, reversed);
    }
    return reversed ? [...options].reverse() : options;
  }

  private buildFacetHref(groupName: FacetGroupName, candidateValue: string): string {
    if (!this.form) {
      return "#";
    }

    const actionUrl = new URL(this.form.action, window.location.href);
    const params = new URLSearchParams();

    if (this.state.search) {
      params.set("search", this.state.search);
    }

    FACET_GROUP_NAMES.forEach((name) => {
      const value = name === groupName ? candidateValue : this.state.selected[name];
      if (value) {
        params.set(name, value);
      }
    });

    if (this.state.ordering) {
      params.set("o", this.state.ordering);
    }

    const query = params.toString();
    return query ? `${actionUrl.pathname}?${query}` : actionUrl.pathname;
  }

  private resetFacetToggleForGroup(group: HTMLElement, preserveExpansion = false): void {
    group.dataset.castFacetToggleReady = "";

    const toggle = group.parentElement?.querySelector<HTMLElement>("[data-cast-facet-toggle]");
    if (!toggle) {
      return;
    }

    const cleanedToggle = toggle.cloneNode(true) as HTMLElement;
    cleanedToggle.hidden = true;
    if (!preserveExpansion) {
      cleanedToggle.removeAttribute("aria-expanded");
      const showText = cleanedToggle.querySelector<HTMLElement>("[data-show-text]");
      const hideText = cleanedToggle.querySelector<HTMLElement>("[data-hide-text]");
      if (showText) {
        showText.hidden = false;
      }
      if (hideText) {
        hideText.hidden = true;
      }
    }

    toggle.replaceWith(cleanedToggle);
  }

  private syncHiddenInputsFromState(): void {
    if (!this.form) {
      return;
    }

    FACET_GROUP_NAMES.forEach((groupName) => {
      syncFacetHiddenInput(this.form as HTMLFormElement, groupName, this.state.selected[groupName]);
    });
  }

  private getAllLabel(group: HTMLElement, groupName: FacetGroupName): string {
    const fallback = this.dataset.labelAll || "All";
    const links = Array.from(group.querySelectorAll<HTMLAnchorElement>("a[href]"));
    const allLink = links.find((link) => getFacetValueFromLink(link, groupName) === "");
    if (!allLink?.textContent) {
      return fallback;
    }

    const [rawLabel] = allLink.textContent.split("(");
    const label = rawLabel.trim();
    return label || fallback;
  }

  private applyNoResultsState(resultCount: number): void {
    this.latestResultCount = resultCount;
    this.updateNoResultsVisibility();
  }

  private handleSuggestionsOpenChange(open: boolean): void {
    this.suggestionsOpen = open;
    this.updateNoResultsVisibility();
  }

  private updateNoResultsVisibility(): void {
    if (this.noResultsElement) {
      this.noResultsElement.hidden =
        this.suggestionsOpen || this.latestResultCount === null || this.latestResultCount > 0;
    }
  }

  private setLoading(isLoading: boolean): void {
    if (this.modalBody) {
      if (isLoading) {
        this.modalBody.setAttribute("aria-busy", "true");
      } else {
        this.modalBody.removeAttribute("aria-busy");
      }
    }

    if (this.loadingElement) {
      if (isLoading) {
        this.clearLoadingTimer();
        this.state.loadingTimer = setTimeout(() => {
          if (this.loadingElement) {
            this.loadingElement.hidden = false;
          }
          this.state.loadingTimer = null;
        }, 180);
      } else {
        this.clearLoadingTimer();
        this.loadingElement.hidden = true;
      }
    }
  }

  private announceStatus(message: string): void {
    if (!this.statusElement) {
      return;
    }
    this.statusElement.textContent = message;
  }

  private expandActivePanels(): void {
    if (!this.modal || !this.form) {
      return;
    }

    this.modal.querySelectorAll<HTMLElement>("[data-cast-filter-panel]").forEach((panel) => {
      if (!(panel instanceof HTMLDetailsElement)) {
        return;
      }

      const name = panel.getAttribute("data-cast-filter-panel");
      if (!isFacetGroupName(name)) {
        return;
      }

      const hasHiddenValue = findManagedHiddenInputs(this.form as HTMLFormElement, name).some(
        (input) => input.value !== ""
      );
      if (hasHiddenValue) {
        panel.open = true;
      }
    });
  }
}

CastSearchModal.register("cast-search-modal");
