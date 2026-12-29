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
