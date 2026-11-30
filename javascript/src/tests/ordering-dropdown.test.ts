import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import "@testing-library/jest-dom/vitest";

import { initOrderingDropdowns } from "@/ordering/ordering-dropdown";

function buildOrderingMarkup(withLabelId = false): string {
  return `
    <div id="div_id_o">
      <label for="id_o" ${withLabelId ? 'id="custom-order-label"' : ""}>Order</label>
      <select id="id_o" name="o">
        <option value="">Default</option>
        <option value="-visible_date" selected>Date desc</option>
        <option value="visible_date">Date asc</option>
      </select>
    </div>
  `;
}

describe("ordering-dropdown", () => {
  beforeEach(() => {
    vi.stubGlobal("bootstrap", { Dropdown: { getInstance: () => null } });
  });

  afterEach(() => vi.unstubAllGlobals());

  it("reconciles live option identities, labels, order and disabled groups", async () => {
    document.body.innerHTML = `<form>${buildOrderingMarkup()}</form>`;
    initOrderingDropdowns();
    const select = document.querySelector('select')!;
    const retired = document.querySelector<HTMLButtonElement>('[data-order-value="visible_date"]')!;
    select.innerHTML = '<optgroup disabled><option value="new">New</option></optgroup><option value="last" selected>Last</option>';
    retired.dispatchEvent(new MouseEvent('click', { bubbles: true }));
    expect(select.value).toBe('last');
    await Promise.resolve();
    expect(Array.from(document.querySelectorAll('.dropdown-item'), el => el.textContent)).toEqual(['New', 'Last']);
    expect(document.querySelector<HTMLButtonElement>('[data-order-value="new"]')!.disabled).toBe(true);
    select.querySelector('optgroup')!.disabled = false;
    select.options[0].label = 'Renamed';
    select.append(select.options[0]);
    await Promise.resolve();
    expect(Array.from(document.querySelectorAll('.dropdown-item'), el => el.textContent)).toEqual(['Last', 'Renamed']);
    document.querySelector<HTMLButtonElement>('[data-order-value="new"]')!.click();
    expect(select.selectedIndex).toBe(1);
    expect(new FormData(document.querySelector('form')!).get('o')).toBe('new');
  });

  it("releases listeners and pending reset work on HTMX cleanup and reenhances once", async () => {
    vi.useFakeTimers();
    document.body.innerHTML = `<form>${buildOrderingMarkup()}</form>`;
    initOrderingDropdowns();
    const container = document.getElementById('div_id_o')!;
    const select = document.querySelector('select')!;
    const remove = vi.spyOn(document.querySelector('form')!, 'removeEventListener');
    document.querySelector('form')!.reset();
    expect(vi.getTimerCount()).toBe(1);
    container.dispatchEvent(new CustomEvent('htmx:beforeCleanupElement', { bubbles: true, detail: { elt: container } }));
    expect(vi.getTimerCount()).toBe(0);
    expect(remove).toHaveBeenCalledWith('reset', expect.any(Function));
    expect(select.style.display).toBe('');
    initOrderingDropdowns();
    initOrderingDropdowns();
    expect(container.querySelectorAll('.dropdown')).toHaveLength(1);
    document.querySelector('form')!.reset();
    expect(vi.getTimerCount()).toBe(1);
    vi.runAllTimers();
    vi.useRealTimers();
  });

  it("restores the native display declaration and its priority on HTMX cleanup", () => {
    document.body.innerHTML = `
      <style>#id_o:not([aria-hidden="true"]) { display: block !important; }</style>
      ${buildOrderingMarkup()}
    `;
    const select = document.querySelector("select")!;
    select.style.setProperty("display", "inline-block", "important");
    expect(getComputedStyle(select).display).toBe("inline-block");

    initOrderingDropdowns();
    expect(getComputedStyle(select).display).toBe("none");
    select.dispatchEvent(new CustomEvent("htmx:beforeCleanupElement", { bubbles: true }));

    expect(select.style.getPropertyValue("display")).toBe("inline-block");
    expect(getComputedStyle(select).display).toBe("inline-block");
    expect(select.style.getPropertyPriority("display")).toBe("important");
  });

  it("names the button with the field label and current value through change and reset", async () => {
    document.body.innerHTML = `<form>${buildOrderingMarkup()}</form>`;
    initOrderingDropdowns();
    const button = document.querySelector<HTMLButtonElement>(".dropdown-toggle")!;
    const value = button.querySelector("span")!;
    expect(button).toHaveAccessibleName("Order Date desc");
    document.querySelector<HTMLButtonElement>('[data-order-value="visible_date"]')!.click();
    expect(button).toHaveAccessibleName("Order Date asc");
    const select = document.querySelector("select")!;
    select.value = "";
    select.dispatchEvent(new Event("input"));
    expect(button).toHaveAccessibleName("Order Default");
    select.value = "visible_date";
    select.dispatchEvent(new Event("change"));
    expect(button).toHaveAccessibleName("Order Date asc");
    document.querySelector("form")!.reset();
    await new Promise(resolve => setTimeout(resolve, 0));
    expect(button).toHaveAccessibleName("Order Date desc");
    expect(button.querySelector("span")).toBe(value);
    initOrderingDropdowns();
    expect(document.querySelectorAll(".dropdown-toggle")).toHaveLength(1);
    expect(new Set(Array.from(document.querySelectorAll("[id]"), node => node.id)).size)
      .toBe(document.querySelectorAll("[id]").length);
  });

  it("leaves disabled native controls visible, including disabled fieldsets", () => {
    for (const markup of [buildOrderingMarkup().replace('<select ', '<select disabled '),
      `<fieldset disabled>${buildOrderingMarkup()}</fieldset>`]) {
      document.body.innerHTML = markup;
      initOrderingDropdowns();
      expect(document.querySelector('.dropdown')).toBeNull();
      expect(document.querySelector('select')?.getAttribute('aria-hidden')).toBeNull();
    }
  });

  it("refuses disabled options and optgroups, including synthetic clicks", () => {
    document.body.innerHTML = buildOrderingMarkup().replace(
      '<option value="visible_date">Date asc</option>',
      '<option value="visible_date" disabled>Date asc</option><optgroup disabled><option value="group">Group</option></optgroup>');
    initOrderingDropdowns();
    const select = document.querySelector('select') as HTMLSelectElement;
    for (const value of ['visible_date', 'group']) {
      const item = document.querySelector(`[data-order-value="${value}"]`) as HTMLButtonElement;
      expect(item.disabled).toBe(true);
      item.click();
      item.dispatchEvent(new MouseEvent('click', { bubbles: true }));
      expect(select.value).toBe('-visible_date');
    }
  });

  it("emits bubbling input/change once only for real changes and preserves submission", () => {
    document.body.innerHTML = `<form>${buildOrderingMarkup()}</form>`;
    initOrderingDropdowns();
    initOrderingDropdowns();
    const form = document.querySelector('form')!;
    const events: string[] = [];
    for (const type of ['input', 'change']) form.addEventListener(type, () => events.push(type));
    const item = document.querySelector('[data-order-value="visible_date"]') as HTMLButtonElement;
    item.click();
    item.click();
    expect(events).toEqual(['input', 'change']);
    expect(new FormData(form).get('o')).toBe('visible_date');
  });

  it.each([true, false])("skips change when input replaces the select (HTMX cleanup: %s)", (cleanup) => {
    document.body.innerHTML = buildOrderingMarkup();
    initOrderingDropdowns();
    const select = document.querySelector("select")!;
    const change = vi.fn();
    select.addEventListener("change", change);
    select.addEventListener("input", () => {
      if (cleanup) {
        select.dispatchEvent(new CustomEvent("htmx:beforeCleanupElement", { bubbles: true }));
      }
      document.body.innerHTML = buildOrderingMarkup();
      initOrderingDropdowns();
    }, { once: true });

    document.querySelector<HTMLButtonElement>('[data-order-value="visible_date"]')!.click();

    expect(select.isConnected).toBe(false);
    expect(change).not.toHaveBeenCalled();
    const replacement = document.querySelector("select")!;
    const events: string[] = [];
    for (const type of ["input", "change"]) {
      replacement.addEventListener(type, event => events.push(event.type));
    }
    document.querySelector<HTMLButtonElement>('[data-order-value="visible_date"]')!.click();
    expect(events).toEqual(["input", "change"]);
  });

  it("skips change when input retires an enhancement and reuses the same select", () => {
    document.body.innerHTML = buildOrderingMarkup();
    initOrderingDropdowns();
    const select = document.querySelector("select")!;
    const change = vi.fn();
    select.addEventListener("change", change);
    select.addEventListener("input", () => {
      select.dispatchEvent(new CustomEvent("htmx:beforeCleanupElement", { bubbles: true }));
      initOrderingDropdowns();
    }, { once: true });

    document.querySelector<HTMLButtonElement>('[data-order-value="visible_date"]')!.click();

    expect(select.isConnected).toBe(true);
    expect(change).not.toHaveBeenCalled();
    expect(document.querySelectorAll(".dropdown-toggle")).toHaveLength(1);
  });

  it("syncs external changes and resets after the native reset completes", async () => {
    document.body.innerHTML = `<form>${buildOrderingMarkup()}</form>`;
    initOrderingDropdowns();
    const select = document.querySelector('select') as HTMLSelectElement;
    select.value = 'visible_date';
    select.dispatchEvent(new Event('change', { bubbles: true }));
    expect(document.querySelector('.dropdown-toggle')?.textContent).toBe('Date asc');
    expect(document.querySelector('.active')?.getAttribute('data-order-value')).toBe('visible_date');
    const form = document.querySelector('form')!;
    form.reset();
    await new Promise(resolve => setTimeout(resolve, 0));
    expect(select.value).toBe('-visible_date');
    expect(document.querySelector('.dropdown-toggle')?.textContent).toBe('Date desc');
    expect(document.querySelector('.active')?.getAttribute('data-order-value')).toBe('-visible_date');
    select.value = 'visible_date';
    select.dispatchEvent(new Event('change'));
    form.addEventListener('reset', event => event.preventDefault());
    form.reset();
    await new Promise(resolve => setTimeout(resolve, 0));
    expect(document.querySelector('.dropdown-toggle')?.textContent).toBe('Date asc');
  });
  it("refreshes disabled attributes on native change and guards clicks immediately", () => {
    document.body.innerHTML = buildOrderingMarkup();
    initOrderingDropdowns();
    const select = document.querySelector('select') as HTMLSelectElement;
    select.disabled = true;
    (document.querySelector('[data-order-value="visible_date"]') as HTMLButtonElement).click();
    expect(select.value).toBe('-visible_date');
    select.dispatchEvent(new Event('change'));
    expect((document.querySelector('.dropdown-toggle') as HTMLButtonElement).disabled).toBe(true);
    select.disabled = false;
    select.dispatchEvent(new Event('change'));
    expect((document.querySelector('.dropdown-toggle') as HTMLButtonElement).disabled).toBe(false);
  });

  it("is a no-op when markup is missing", () => {
    document.body.innerHTML = "<div>No ordering</div>";
    expect(() => initOrderingDropdowns()).not.toThrow();
  });

  it("builds dropdown from select options and hides select", () => {
    document.body.innerHTML = buildOrderingMarkup();

    initOrderingDropdowns();

    const dropdown = document.querySelector("#div_id_o .dropdown");
    const select = document.querySelector('select[name="o"]') as HTMLSelectElement;
    const button = document.querySelector("#div_id_o .dropdown-toggle") as HTMLButtonElement;
    const items = document.querySelectorAll("#div_id_o .dropdown-item");

    expect(dropdown).not.toBeNull();
    expect(items).toHaveLength(3);
    expect(button.textContent).toBe("Date desc");
    expect(select.style.display).toBe("none");
    expect(select.getAttribute("aria-hidden")).toBe("true");
  });

  it("syncs dropdown selection back to select element", () => {
    document.body.innerHTML = buildOrderingMarkup();

    initOrderingDropdowns();

    const select = document.querySelector('select[name="o"]') as HTMLSelectElement;
    const ascButton = document.querySelector('[data-order-value="visible_date"]') as HTMLButtonElement;
    ascButton.click();

    expect(select.value).toBe("visible_date");
    expect(ascButton.classList.contains("active")).toBe(true);
    const activeItems = document.querySelectorAll(".dropdown-item.active");
    expect(activeItems).toHaveLength(1);
  });

  it("maintains aria labelling and creates fallback label id", () => {
    document.body.innerHTML = buildOrderingMarkup(false);

    initOrderingDropdowns();

    const label = document.querySelector('label[for="id_o"]') as HTMLLabelElement;
    const button = document.querySelector("#div_id_o .dropdown-toggle") as HTMLButtonElement;

    expect(label.id).toBe("ordering-label");
    expect(button.getAttribute("aria-labelledby")).toBe(`ordering-label ${button.querySelector("span")!.id}`);
  });

  it("respects existing label id", () => {
    document.body.innerHTML = buildOrderingMarkup(true);

    initOrderingDropdowns();

    const button = document.querySelector("#div_id_o .dropdown-toggle") as HTMLButtonElement;
    expect(button.getAttribute("aria-labelledby")).toBe(`custom-order-label ${button.querySelector("span")!.id}`);
  });

  it("skips containers inside search modal", () => {
    document.body.innerHTML = `<div class="cast-search-modal">${buildOrderingMarkup()}</div>`;

    initOrderingDropdowns();

    expect(document.querySelector(".dropdown")).toBeNull();
    expect((document.querySelector("#div_id_o") as HTMLElement).dataset.castOrderingEnhanced).toBeUndefined();
  });

  it("is idempotent when initialized repeatedly", () => {
    document.body.innerHTML = buildOrderingMarkup();

    initOrderingDropdowns();
    initOrderingDropdowns();

    expect(document.querySelectorAll("#div_id_o .dropdown")).toHaveLength(1);
  });
});
