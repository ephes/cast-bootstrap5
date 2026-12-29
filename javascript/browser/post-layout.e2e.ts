import { expect, test } from "@playwright/test";
import { resolve } from "node:path";

const styles = resolve("../cast_bootstrap5/static/cast_bootstrap5/css/bootstrap5");

for (const theme of ["light", "dark"]) {
  test(`post content and cards fit narrow viewports in ${theme} mode`, async ({ page }) => {
    await page.setContent(`<!doctype html>
      <html lang="de" data-bs-theme="${theme}">
      <main class="container">
        <article class="post-content cast-reading">
          <article class="post-detail">
            <h1 class="post-title"><a href="/">Entwicklungsumgebung</a></h1>
            <section class="block-paragraph">
              <p><a>Johannes</a>,&nbsp;<a>Dominik</a>&nbsp;und&nbsp;<a>Jochen</a>&nbsp;unterhalten&nbsp;sich</p>
              <iframe title="Video" width="560" height="315"></iframe>
            </section>
          </article>
          <div class="comment-text"><p>${"3".repeat(120)}</p></div>
        </article>
        <article class="post-card">
          <h2 class="post-card-title"><a href="/">${"W".repeat(40)}</a></h2>
        </article>
      </main></html>`);
    for (const file of ["bootstrap.min.css", "cast.css"]) {
      await page.addStyleTag({ path: resolve(styles, file) });
    }

    for (const width of [390, 375, 320]) {
      await page.setViewportSize({ width, height: 812 });
      const dimensions = await page.evaluate(() => {
        const { scrollWidth, clientWidth } = document.documentElement;
        const overflowing = Array.from(document.querySelectorAll("article, p, h1, h2"))
          .filter(element => element.scrollWidth > element.clientWidth)
          .map(element => element.className || element.tagName);
        return { scrollWidth, clientWidth, overflowing };
      });
      expect(dimensions).toEqual({ scrollWidth: width, clientWidth: width, overflowing: [] });
    }
  });
}

test("long words in page headings fit phones", async ({ page }) => {
  await page.setContent(`<!doctype html>
    <html lang="de">
    <main class="container">
      <h1>Zugriff verweigert!</h1>
      <div class="cast-reading"><h1>Abonnieren – Python Podcast</h1></div>
      <div class="cast-select-theme"><h1>Theme auswählen</h1></div>
    </main></html>`);
  for (const file of ["bootstrap.min.css", "cast.css"]) {
    await page.addStyleTag({ path: resolve(styles, file) });
  }

  for (const width of [430, 390, 320]) {
    await page.setViewportSize({ width, height: 812 });
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(width);
  }

  // Without the limit Safari hyphenates words that fit ("nicht ge-funden"); Chromium does not.
  for (const [width, limit] of [[390, "9"], [375, "8"]] as const) {
    await page.setViewportSize({ width, height: 812 });
    await expect(page.locator("main > h1")).toHaveCSS("hyphenate-limit-chars", limit);
  }
});

test("long names fit narrow screens outside of posts", async ({ page }) => {
  const word = "Donaudampfschifffahrtsgesellschaftskapitaenspatentpruefungskommission";
  await page.setContent(`<!doctype html>
    <html lang="de">
    <nav class="navbar navbar-expand-lg"><div class="container-fluid">
      <div class="collapse navbar-collapse show"><ul class="navbar-nav">
        <li class="nav-item"><a class="nav-link" href="/">${word}</a></li>
      </ul></div>
    </div></nav>
    <header class="cast-hero"><div class="cast-hero-content">
      <h1 class="blog-title">${word}</h1>
      <div class="intro lead"><p>Mehr: <a href="/">https://example.com/${word}</a></p></div>
    </div></header>
    <main class="container">
      <div class="cast-reading">
        <h1>Feeds – ${word}</h1>
        <nav class="cast-active-filters"><ul class="cast-filter-tags"><li class="cast-filter-tag">
          <span class="text-body-secondary">Schlagwort:</span>
          <span class="fw-semibold">${word}${word} (3)</span>
          <a href="/" class="cast-filter-tag-remove">✕</a>
        </li></ul></nav>
      </div>
      <div class="cast-date-facet-container">
        <div class="cast-date-facet-item"><a href="/">${word} (3)</a></div>
      </div>
      <article class="transcript cast-reading">
        <h1 class="h3">Transkript: ${word}</h1>
        <div class="transcript-segment border rounded p-3 mb-3">
          <div class="d-flex flex-wrap align-items-center gap-2 small">
            <span class="badge text-bg-secondary">${word}${word}</span>
            <time>00:00:05.000</time>
          </div>
          <p class="transcript-text mb-0">${word}${word}</p>
        </div>
      </article>
    </main></html>`);
  for (const file of ["bootstrap.min.css", "cast.css"]) {
    await page.addStyleTag({ path: resolve(styles, file) });
  }

  for (const width of [768, 390, 320]) {
    await page.setViewportSize({ width, height: 812 });
    // The hero cuts off what is too wide, so the page width alone does not show it.
    const outside = await page.evaluate(() =>
      Array.from(document.querySelectorAll("body *"))
        .filter(element => {
          const { left, right } = element.getBoundingClientRect();
          return left < 0 || right > innerWidth || element.scrollWidth > innerWidth;
        })
        .map(element => element.className || element.tagName));
    expect(outside).toEqual([]);
    // Only the name gives way, not the label in front of it.
    const label = page.locator(".cast-filter-tag .text-body-secondary");
    expect(await label.evaluate(element => element.getClientRects().length)).toBe(1);
    expect((await label.boundingBox())?.height).toBeLessThan(30);
  }
});
