import { expect, test } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

const assets = (path: string) => resolve('../cast_bootstrap5/static/cast_bootstrap5', path);
const template = readFileSync(resolve('../cast_bootstrap5/templates/cast/bootstrap5/gallery_modal.html'), 'utf8');
const [previousKeys, nextKeys] = [...template.matchAll(/data-hx-trigger="[^"]+"(?:\s+data-cast-gallery-key="[^"]+")?/g)]
  .map(match => match[0]);

for (const [policy, headers] of [
  ['without a CSP', {}],
  ['under a CSP without unsafe-eval', { 'Content-Security-Policy': "script-src 'self'" }],
] as const) {
  test(`arrow keys page the HTMX gallery only while its modal is open, ${policy}`, async ({ page }) => {
    const requests: string[] = [];
    const violations: string[] = [];
    page.on('console', message => {
      if (/Content.Security.Policy|unsafe-eval|syntax:error/i.test(message.text())) violations.push(message.text());
    });
    const content = (index: number) => `<div class="modal-dialog"><div class="modal-content">
      <button type="button" data-bs-dismiss="modal">Close</button><p>Image ${index}</p>
      <input id="field" aria-label="Field">
      <button id="data-prev" type="button" data-hx-get="/image/${index - 1}" ${previousKeys} data-hx-target="#modal">Previous</button>
      <button id="data-next" type="button" data-hx-get="/image/${index + 1}" ${nextKeys} data-hx-target="#modal">Next</button>
      </div></div>`;
    await page.route('**/image/*', route => {
      const path = new URL(route.request().url()).pathname;
      requests.push(path);
      return route.fulfill({ contentType: 'text/html', body: content(Number(path.split('/').pop())) });
    });
    await page.route('**/theme/**', route => route.fulfill({
      path: assets(new URL(route.request().url()).pathname.replace('/theme/', '')),
    }));
    await page.route('**/htmx-gallery', route => route.fulfill({
      contentType: 'text/html',
      headers,
      body: `<!doctype html><link rel="stylesheet" href="/theme/css/bootstrap5/bootstrap.min.css">
        <button id="open" type="button" data-bs-toggle="modal" data-bs-target="#modal">Open</button>
        <textarea id="comment"></textarea>
        <div class="modal" tabindex="-1">${content(8)}</div>
        <div class="modal" id="modal" tabindex="-1">${content(1)}</div>
        <script type="module" src="/src/gallery/image-gallery-bs5.ts"></script>
        <script defer src="/theme/js/bootstrap5/bootstrap.bundle.min.js"></script>
        <script defer src="/theme/js/htmx.min.js"></script>`,
    }));
    await page.goto('/htmx-gallery');
    // htmx wires the new buttons when the swap settles, shortly after they are visible.
    const pressAndSettle = async (key: string) => {
      const settled = page.evaluate(() => new Promise<void>(done => {
        document.addEventListener('htmx:afterSettle', () => done(), { once: true });
      }));
      await page.keyboard.press(key);
      await settled;
    };
    const modal = page.locator('#modal');

    await page.locator('#open').click();
    await expect(modal.getByText('Image 1')).toBeVisible();
    await page.keyboard.press('x');
    await pressAndSettle('ArrowRight');
    await expect(modal.getByText('Image 2')).toBeVisible();
    await pressAndSettle('ArrowLeft');
    await expect(modal.getByText('Image 1')).toBeVisible();
    await page.waitForTimeout(100);
    expect(requests).toEqual(['/image/2', '/image/1']);

    // Clicking keeps the focus on the button, from where the keys go on paging.
    await modal.getByRole('button', { name: 'Next' }).click();
    await expect(modal.getByText('Image 2')).toBeVisible();
    await page.waitForTimeout(100);
    await pressAndSettle('ArrowRight');
    await expect(modal.getByText('Image 3')).toBeVisible();
    expect(requests.splice(0)).toEqual(['/image/2', '/image/1', '/image/2', '/image/3']);

    await modal.locator('#field').fill('Hello');
    await page.keyboard.press('ArrowLeft');
    await modal.getByRole('button', { name: 'Close' }).click();
    await expect(modal).toBeHidden();
    await page.locator('#comment').fill('Hello');
    for (const key of ['ArrowLeft', 'ArrowRight', 'x']) await page.keyboard.press(key);
    await page.waitForTimeout(100);
    expect(requests).toEqual([]);
    expect(violations).toEqual([]);
  });
}
