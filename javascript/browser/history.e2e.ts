import { expect, test, type Page, type Route } from '@playwright/test';
import { resolve } from 'node:path';

const js = (path: string) => resolve('../cast_bootstrap5/static/cast_bootstrap5/js', path);
const NEXT = '<a id="next" href="?page=2" hx-get="/page-2" hx-target="#paging-area" hx-swap="innerHTML transition:true" hx-push-url="?page=2">Next</a>';

// Load a list page in htmx's history element, as blog_list_of_posts.html renders it.
async function openList(page: Page, fixture: string, posts: string) {
  // htmx caches pages under the pushed address, so Forward needs the full path.
  const next = NEXT.replace('hx-push-url="', `hx-push-url="${fixture}`);
  await page.route('**/page-2', route => route.fulfill({ contentType: 'text/html', body: '<p>Page two</p>' }));
  await page.goto(fixture);
  await expect(page.locator('body')).toHaveAttribute('data-ready', 'true');
  await page.evaluate(html => {
    document.body.insertAdjacentHTML('beforeend', `<div id="paging-area" hx-history-elt>${html}</div>`);
  }, posts + next);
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

test('the HTMX gallery opens above the list, and Back closes it', async ({ page }) => {
  const styles = resolve('../cast_bootstrap5/static/cast_bootstrap5/css/bootstrap5');
  await openList(page, '/browser/enhancements.html', `<p style="height: 1500px">Post</p>
    <a id="open" href="/original.jpg" data-bs-toggle="modal" data-bs-target="#htmx-modal">Thumbnail</a>
    <div id="htmx-modal" class="modal fade" tabindex="-1"><div class="modal-dialog"><div class="modal-content">
    <button type="button" data-bs-dismiss="modal">Close</button></div></div></div>`);
  for (const file of ['bootstrap.min.css', 'cast.css']) await page.addStyleTag({ path: resolve(styles, file) });
  const modal = page.locator('#htmx-modal');
  const backdrop = page.locator('.modal-backdrop');

  await page.locator('#open').click();
  await page.getByRole('button', { name: 'Close' }).click();
  await expect(modal).toBeHidden();
  await expect(backdrop).toHaveCount(0);

  // Page one, page two and back with buttons, then leave page one with its gallery open.
  await nextPageAndBack(page);
  await page.locator('#open').click();
  await expect(modal).toBeVisible();
  await page.goForward();
  await expect(page.locator('#paging-area')).toHaveText('Page two');
  await expect(backdrop).toHaveCount(0);
  await expect(page.locator('body')).not.toHaveClass(/modal-open/);
  await expect(page.locator('body')).toHaveCSS('overflow', 'visible');
  await page.goBack();
  await expect(page.locator('#open')).toBeVisible();
  await expect(modal).toBeHidden();
  await page.locator('#open').click();
  await page.getByRole('button', { name: 'Close' }).click();
  await expect(modal).toBeHidden();
});

for (const [failure, fail] of [
  ['no connection', { abort: 'connectionfailed' }],
  ['a server error', { status: 502 }],
] as const) {
  test(`a paging link works as an ordinary link after ${failure}`, async ({ page }) => {
    let requests = 0;
    await page.route(url => url.pathname === '/paging-failure', route => {
      const listing = '<div class="pagination"><a id="next" href="?page=2" hx-get="?page=2" hx-target="#paging-area" hx-push-url="true">Next</a></div>';
      if (route.request().headers()['hx-request']) {
        requests += 1;
        return 'abort' in fail ? route.abort(fail.abort) : route.fulfill({ status: fail.status, body: 'Bad gateway' });
      }
      return route.fulfill({ contentType: 'text/html', body: route.request().url().includes('page=2')
        ? '<h1>Page two</h1>'
        : `<h1>Page one</h1><div id="paging-area" hx-history-elt>${listing}</div>
          <script type="module" src="/src/theme/paging-content-visibility.ts"></script>` });
    });
    await page.goto('/paging-failure');
    await page.addScriptTag({ path: js('htmx.min.js') });
    await page.locator('#next').click();
    await expect(page.locator('h1')).toHaveText('Page two');
    expect(requests).toBe(1);
    await page.goBack();
    await expect(page.locator('h1')).toHaveText('Page one');
  });
}

for (const unload of [true, false]) {
  test(`a link clicked while paging loads wins over the paging request ${unload ? 'with' : 'without'} unload events`, async ({ page }) => {
    // Safari on iOS has no beforeunload.
    if (!unload) await page.addInitScript(() => {
      for (const name of ['beforeunload', 'pagehide']) window.addEventListener(name, event => event.stopImmediatePropagation(), true);
    });
    let paging: Route | undefined;
    await page.route('**/leave/**', async route => {
      if (route.request().headers()['hx-request']) {
        paging = route; // fails while the post loads
        return;
      }
      const post = route.request().url().endsWith('/post');
      if (post) {
        await paging!.abort('connectionfailed');
        await new Promise(done => setTimeout(done, 300));
      }
      return route.fulfill({ contentType: 'text/html', body: post ? '<h1>Post</h1>' : `<h1>List</h1>
        <div id="paging-area" hx-history-elt><a id="post" href="/leave/post">Post</a>
        <div class="pagination"><a id="next" href="?page=2" hx-get="?page=2" hx-target="#paging-area">Next</a></div></div>
        <script type="module" src="/src/theme/paging-content-visibility.ts"></script>` });
    });
    await page.goto('/leave/list');
    await page.addScriptTag({ path: js('htmx.min.js') });
    await Promise.all([page.waitForRequest(request => 'hx-request' in request.headers()), page.locator('#next').click()]);
    await page.locator('#post').click();
    await expect(page.locator('h1')).toHaveText('Post');
    await page.waitForTimeout(300);
    await expect(page.locator('h1')).toHaveText('Post');
  });
}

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

// cast-vue and cast-react switch the theme by reloading the page they show. Their
// older history entries stay in the session of the page that comes back.
for (const [theme, entry] of [['cast-vue', { position: 0 }], ['cast-react', { key: 'entry-1' }]] as const) {
  test(`Back to an entry of ${theme} after switching the theme shows its page`, async ({ page }) => {
    let spa = true;
    for (const name of ['list', 'post']) {
      await page.route(`**/theme-switch/${name}`, route => route.fulfill({
        contentType: 'text/html',
        body: spa ? '<h1>App</h1>' : `<h1>${name}</h1><a href="#part">Part</a><p id="part">Part</p>
          <script type="module" src="/src/theme/spa-history.ts"></script>`,
      }));
    }
    const heading = page.locator('h1');
    await page.goto('/theme-switch/list');
    await page.evaluate(state => {
      history.replaceState(state, '');
      history.pushState({ ...state }, '', '/theme-switch/post');
    }, entry);
    spa = false;
    await page.reload();
    await expect(heading).toHaveText('post');

    // A jump link on the page and Back stay without a reload.
    await page.evaluate(() => { (window as any).sameDocument = true; });
    await page.getByRole('link', { name: 'Part' }).click();
    await page.goBack();
    expect(page.url()).toMatch(/\/theme-switch\/post$/);
    expect(await page.evaluate(() => (window as any).sameDocument)).toBe(true);

    await page.goBack();
    await expect(heading).toHaveText('list');
    expect(page.url()).toMatch(/\/theme-switch\/list$/);
    await page.goForward();
    await expect(heading).toHaveText('post');
  });
}

// The entry before the list is a post, or the same list with other filters.
for (const [before, earlier, title] of [['a post', '/theme-switch/post', 'Post'], ['the unfiltered list', '/theme-switch/list', 'Archive']] as const) {
  test(`Forward from ${before} to a list paged after such a switch shows that list in full`, async ({ page }) => {
    let spa = true;
    await page.route(url => /^\/theme-switch\/(list|post)$/.test(url.pathname), route => {
      const url = new URL(route.request().url());
      const search = url.searchParams.get('search') ?? '';
      const listing = `<p id="shown">Page ${url.searchParams.get('page') ?? 1} of "${search}"</p>
        <a id="next" href="?page=2&search=${search}" hx-get="?page=2&search=${search}" hx-target="#paging-area" hx-push-url="true">2</a>`;
      const body = url.pathname.endsWith('/list')
        ? `<h1>Archive</h1><p id="filter">${search || 'none'}</p><div id="paging-area" hx-history-elt>${listing}</div>`
        : '<h1>Post</h1><p id="filter">none</p>';
      return route.fulfill({
        contentType: 'text/html',
        body: spa ? '<h1>App</h1>' : route.request().headers()['hx-request'] ? listing
          : `${body}<script type="module" src="/src/theme/spa-history.ts"></script><script defer src="/test-htmx.js"></script>`,
      });
    });
    await page.route('**/test-htmx.js', route => route.fulfill({ contentType: 'text/javascript', path: js('htmx.min.js') }));
    const expectList = async (number: number) => {
      await expect(page.locator('#shown')).toHaveText(`Page ${number} of "x"`);
      await expect(page.locator('#filter')).toHaveText('x');
      await expect(page.locator('h1')).toHaveText('Archive');
    };

    await page.goto(earlier);
    await page.evaluate(() => {
      history.replaceState({ position: 0 }, '');
      history.pushState({ position: 1 }, '', '/theme-switch/list?search=x');
    });
    spa = false;
    await page.reload();
    await expectList(1);
    await page.locator('#next').click();
    await expectList(2);
    await page.goBack();
    await expectList(1);
    await page.goBack();
    await expect(page.locator('h1')).toHaveText(title);
    await expect(page.locator('#filter')).toHaveText('none');

    await page.goForward();
    await expectList(1);
    await page.goForward();
    await expectList(2);
  });
}

test('Back to an entry of another script is left to that script', async ({ page }) => {
  await page.route('**/theme-switch/*', route => route.fulfill({
    contentType: 'text/html', body: '<h1>Page</h1><script type="module" src="/src/theme/spa-history.ts"></script>',
  }));
  await page.goto('/theme-switch/one');
  await page.evaluate(() => {
    (window as any).sameDocument = true;
    history.replaceState({ castNav: true }, '');
    history.pushState({ castNav: true }, '', '/theme-switch/two');
  });
  await page.goBack();
  expect(page.url()).toMatch(/\/theme-switch\/one$/);
  expect(await page.evaluate(() => (window as any).sameDocument)).toBe(true);
});
