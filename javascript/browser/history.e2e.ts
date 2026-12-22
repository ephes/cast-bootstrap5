import { expect, test, type Page } from '@playwright/test';
import { resolve } from 'node:path';

const js = (path: string) => resolve('../cast_bootstrap5/static/cast_bootstrap5/js', path);
const NEXT = '<a id="next" href="?page=2" hx-get="/page-2" hx-target="#paging-area" hx-swap="innerHTML transition:true" hx-push-url="?page=2">Next</a>';

// Load a list page in htmx's history element, as blog_list_of_posts.html renders it.
async function openList(page: Page, fixture: string, posts: string) {
  await page.route('**/page-2', route => route.fulfill({ contentType: 'text/html', body: '<p>Page two</p>' }));
  await page.goto(fixture);
  await expect(page.locator('body')).toHaveAttribute('data-ready', 'true');
  await page.evaluate(html => {
    document.body.insertAdjacentHTML('beforeend', `<div id="paging-area" hx-history-elt>${html}</div>`);
  }, posts + NEXT);
  await page.addScriptTag({ path: js('bootstrap5/bootstrap.bundle.min.js') });
  await page.addScriptTag({ path: js('htmx.min.js') });
}

async function nextPageAndBack(page: Page) {
  await page.locator('#next').click();
  await expect(page.locator('#paging-area')).toHaveText('Page two');
  await page.goBack();
  await expect(page.locator('#next')).toBeVisible();
}

test('a gallery opened before paging still opens after Back', async ({ page }) => {
  const pixel = 'data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///ywAAAAAAQABAAACAUwAOw==';
  await openList(page, '/browser/enhancements.html', `<image-gallery-bs5 id="gallery-1"><div class="cast-gallery-container">
    <a href="/original.jpg" data-full="/original.jpg" data-bs-toggle="modal" data-bs-target="#gallery-modal"><picture><source>
    <img id="img0" alt="Thumbnail" width="80" height="80" src="${pixel}" data-prev="false" data-next="false" data-modal-src="${pixel}"></picture></a>
    <div id="gallery-modal" class="modal" tabindex="-1"><div class="modal-dialog"><div class="modal-content">
    <button type="button" data-bs-dismiss="modal">Close</button>
    <div class="modal-body"><a><picture><source><img></picture></a></div><div class="modal-footer"></div></div></div></div></div></image-gallery-bs5>`);
  await page.addStyleTag({ path: resolve('../cast_bootstrap5/static/cast_bootstrap5/css/bootstrap5/bootstrap.min.css') });
  const address = page.url();
  const modal = page.locator('#gallery-modal');
  const thumbnail = page.locator('#img0');
  await thumbnail.click();
  await expect(modal).toBeVisible();
  await page.getByRole('button', { name: 'Close' }).click();
  await expect(modal).toBeHidden();

  await nextPageAndBack(page);
  await expect(modal).toHaveCount(1);
  await thumbnail.click();
  await expect(modal).toBeVisible();
  expect(page.url()).toBe(address);
});

test('a player loaded before paging comes back once after Back', async ({ page }) => {
  await page.addInitScript(() => {
    (window as any).podlovePlayer = (host: HTMLElement) => {
      const frame = document.createElement('iframe');
      frame.srcdoc = '<p>Player</p>';
      host.append(frame);
    };
  });
  await openList(page, '/browser/podlove.html', `<podlove-player id="audio_1" data-url="/audio/1/" data-load-mode="facade">
    <div class="podlove-player-container podlove-facade"><div class="podlove-facade-inner">
    <button type="button" class="podlove-facade-play" aria-label="Play">Play</button></div></div></podlove-player>`);
  const player = page.locator('podlove-player');
  await player.hover();
  await expect(player.locator('iframe')).toHaveCount(1);
  await expect(player.locator('.podlove-facade-play')).toHaveCount(0);

  await nextPageAndBack(page);
  await player.hover();
  await expect(player.locator('iframe')).toHaveCount(1);
  await expect(player.locator('.podlove-player-host')).toHaveCount(1);
});
