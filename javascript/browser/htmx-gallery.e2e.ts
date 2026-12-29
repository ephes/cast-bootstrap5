import { expect, test } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

const assets = (path: string) => resolve('../cast_bootstrap5/static/cast_bootstrap5', path);
const template = readFileSync(resolve('../cast_bootstrap5/templates/cast/bootstrap5/gallery_modal.html'), 'utf8');
const [previousKeys, nextKeys] = [...template.matchAll(/data-hx-trigger="([^"]+)"/g)].map(match => match[1]);

test('arrow keys page the HTMX gallery only while its modal is open', async ({ page }) => {
  const requests: string[] = [];
  const content = (index: number) => `<div class="modal-dialog"><div class="modal-content">
    <button type="button" data-bs-dismiss="modal">Close</button><p>Image ${index}</p>
    <button id="data-prev" type="button" data-hx-get="/image/${index - 1}" data-hx-trigger="${previousKeys}" data-hx-target="#modal">Previous</button>
    <button id="data-next" type="button" data-hx-get="/image/${index + 1}" data-hx-trigger="${nextKeys}" data-hx-target="#modal">Next</button>
    </div></div>`;
  await page.route('**/image/*', route => {
    const path = new URL(route.request().url()).pathname;
    requests.push(path);
    return route.fulfill({ contentType: 'text/html', body: content(Number(path.split('/').pop())) });
  });
  await page.goto('/browser/focus.html');
  await page.setContent(`<button id="open" type="button" data-bs-toggle="modal" data-bs-target="#modal">Open</button>
    <textarea id="comment"></textarea><div class="modal" id="modal" tabindex="-1">${content(1)}</div>`);
  await page.addStyleTag({ path: assets('css/bootstrap5/bootstrap.min.css') });
  await page.addScriptTag({ path: assets('js/bootstrap5/bootstrap.bundle.min.js') });
  await page.addScriptTag({ path: assets('js/htmx.min.js') });
  // htmx wires the new buttons when the swap settles, shortly after they are visible.
  const pressAndSettle = async (key: string) => {
    const settled = page.evaluate(() => new Promise<void>(done => {
      document.addEventListener('htmx:afterSettle', () => done(), { once: true });
    }));
    await page.keyboard.press(key);
    await settled;
  };

  await page.locator('#open').click();
  await expect(page.getByText('Image 1')).toBeVisible();
  await pressAndSettle('ArrowRight');
  await expect(page.getByText('Image 2')).toBeVisible();
  await pressAndSettle('ArrowLeft');
  await expect(page.getByText('Image 1')).toBeVisible();
  expect(requests).toEqual(['/image/2', '/image/1']);

  await page.getByRole('button', { name: 'Close' }).click();
  await expect(page.locator('#modal')).toBeHidden();
  await page.locator('#comment').fill('Hello');
  await page.keyboard.press('ArrowLeft');
  await page.keyboard.press('ArrowRight');
  await page.waitForTimeout(100);
  expect(requests).toHaveLength(2);
});
