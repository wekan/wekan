'use strict';

const { test, expect } = require('../fixtures');
const db = require('../helpers/db');
const { loginWithToken, navigateInApp } = require('../helpers/auth');

test('search beyond the first window and exchange personal bookmark HTML', async ({ page, adminUser }) => {
  const setting = db.findOne('settings', {});
  const enable = value => page.evaluate(flag => Meteor.callAsync('saveFavoritesCustomUrlEnabled', flag), value);
  await loginWithToken(page, adminUser.id, adminUser.token);
  try {
    await enable(false);
    await page.evaluate(async () => {
      for (let i = 0; i < 61; i++) await Meteor.callAsync('toggleStarredPage', '/test/' + i, 'Page ' + i);
    });
    await navigateInApp(page, '/starred-items');
    const search = page.locator('.js-table-page-search:visible').first();
    const viewport = page.locator('.js-bookmark-viewport:visible').first();
    await expect(viewport).toContainText('Page 0');
    await expect(page.locator('.starred-items-page .pop-over-list-title')).toHaveText('Bookmarks');
    await expect(viewport).not.toContainText('Page 60');
    await expect(page.locator('.js-import-bookmarks')).toHaveCount(0);
    const checkBottom = async () => {
      await expect.poll(() => viewport.evaluate(el => {
        const { left, width } = el.getBoundingClientRect();
        const bottom = document.elementFromPoint(left + width / 2, window.innerHeight - 2);
        return Boolean(bottom?.closest('.favorite-node'));
      })).toBe(true);
    };
    const originalSize = page.viewportSize();
    await checkBottom();
    await page.setViewportSize({ width: 1280, height: 980 });
    await checkBottom();
    await page.setViewportSize(originalSize);
    await checkBottom();
    await page.locator('#content').evaluate(el => { el.scrollTop = el.scrollHeight; });
    await expect(viewport.getByText('Page 60', { exact: true })).toBeInViewport();
    await expect(search).toBeInViewport();
    await expect(search.locator('..')).toHaveCSS('position', 'sticky');
    const pageBackground = await page.evaluate(() => getComputedStyle(document.body).backgroundColor);
    await expect(search.locator('..')).toHaveCSS('background-color', pageBackground);
    await search.fill('/test/0');
    await search.press('Enter');
    await expect(viewport).toHaveText(/Page 0/);
    await expect(viewport.locator('.favorite-node')).toHaveCount(1);
    await search.clear();
    await enable(true);
    await expect(page.locator('.js-import-bookmarks')).toBeVisible();
    await checkBottom();
    const field = await search.boundingBox();
    await expect(page.locator('.favorite-file-actions')).toHaveCSS('background-color', pageBackground);
    const toolbar = await search.locator('..').boundingBox();
    expect(toolbar.height).toBeLessThanOrEqual(field.height + 2);
    for (const button of await page.locator('.favorite-file-actions button').all()) {
      const box = await button.boundingBox();
      expect(box.x).toBeGreaterThan(field.x + field.width);
      expect(Math.abs(box.y - field.y)).toBeLessThan(2);
    }
    await page.locator('.js-bookmark-file').setInputFiles({
      name: 'bookmarks.html', mimeType: 'text/html',
      buffer: Buffer.from('<DL><DT><H3>Work</H3><DL><DT><A HREF="https://test.example/">Remote</A></DL>' +
        Array.from({ length: 70 }, (_, i) => '<DT><A HREF="https://example.org/' + i + '">Site ' + i + '</A>').join('') +
        '<DT><A HREF="https://test.example/">Duplicate</A><DT><A HREF="place:query">Private</A></DL>'),
    });
    await expect(page.locator('.js-bookmark-status')).toContainText('71');
    await expect(page.locator('.js-bookmark-status')).toContainText('Skipped 2');
    await expect(page.locator('.js-bookmark-status')).toContainText('Duplicate URL (1)');
    await expect(page.locator('.js-bookmark-status')).toContainText('place: — Not allowed (1)');
    const folders = viewport.locator('.js-toggle-bookmark-folder');
    await expect(folders).toHaveCount(1);
    await expect(folders.first()).toHaveAttribute('title', /\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}.* UTC/);
    await expect(viewport.locator('.favorite-node').first()).toContainText('UTC');
    await expect(viewport.locator('.favorite-node').nth(1)).toContainText('Page 0');
    await folders.first().click();
    await expect(folders.nth(1)).toHaveAttribute('title', 'Work');
    await folders.nth(1).click();
    await expect(viewport).toContainText('Remote');
    await expect(viewport.locator('.favorite-link-handle, .js-edit-favorite')).toHaveCount(0);
    const selected = viewport.locator('.js-favorite-link.is-selected');
    await viewport.locator('.js-select-bookmark[title="Work"]').click();
    await expect(selected.locator('.js-add-bookmark-folder')).toHaveCount(1);
    await viewport.locator('.js-select-bookmark[title="Remote"]').click();
    await expect(selected).toHaveCount(1);
    await expect(selected.locator('.js-select-bookmark')).toHaveText('Remote');
    await expect(viewport.locator('.js-edit-favorite')).toHaveCount(1);
    await expect(viewport.locator('.favorite-link-handle')).toHaveCount(1);
    await expect(viewport.locator('.js-add-bookmark-folder')).toHaveCount(0);
    await expect(viewport.locator('.bookmark-branches .elbow').first()).toBeVisible();
    await expect(selected.locator('.js-edit-favorite')).toBeVisible();
    await expect(selected.locator('.js-remove-favorite')).toBeVisible();
    await folders.first().click();
    await page.locator('.js-open-starred-boards:visible').first().click();
    const menu = page.locator('.pop-over[data-popup="starredBoardsPopup"]');
    await expect(menu.locator('.js-toggle-bookmark-folder .fa-folder').first()).toBeVisible();
    await expect(menu.locator('.favorite-node .fa-star').first()).toBeVisible();
    await expect(menu.locator('a[href$="/starred-items"]')).toHaveText('Manage bookmarks');
    await expect(page.locator('.js-open-starred-boards:visible').first()).toHaveAttribute('title', 'Bookmarks');
    const menuSearch = menu.locator('.js-table-page-search');
    await menuSearch.fill('test.example');
    await menuSearch.press('Enter');
    const remote = menu.locator('.js-open-favorite-url');
    await expect(remote).toHaveText('Remote');
    await expect(remote.locator('.fa-link')).toBeVisible();
    await expect(remote.locator('.fa-server')).toHaveCount(0);
    await page.context().route('https://test.example/**', route => route.fulfill({
      contentType: 'text/html', body: '<body>Remote</body>',
    }));
    await remote.click();
    await expect(page.frameLocator('iframe.favorite-website').locator('body')).toHaveText('Remote');
    await page.locator('.js-close-pop-over:visible').last().click();
    if (await menu.isVisible()) await menu.locator('.js-close-pop-over').click();
    await search.fill('remote');
    await search.press('Enter');
    await expect(viewport).toContainText('Remote');
    const ready = page.waitForEvent('download');
    await page.locator('.js-export-bookmarks').click();
    const download = await ready;
    const source = require('node:fs').readFileSync(await download.path(), 'utf8');
    expect(source).toContain('<H3>Work</H3>');
    expect(source).toContain('Site 69');
    expect(source.indexOf('Site 69')).toBeLessThan(source.indexOf('Page 0'));
    expect(source).toContain('https://test.example/');
    expect(source).toContain('Page 60');
    const ticket = await page.evaluate(() => Meteor.callAsync('exportBookmarks'));
    const ticketUrl = new URL('/bookmarks/download/' + ticket, page.url()).href;
    await enable(false);
    expect((await page.request.get(ticketUrl)).status()).toBe(403);
    await expect(page.locator('.js-export-bookmarks')).toHaveCount(0);
    await expect(page.locator('.js-open-favorite-url')).toHaveCount(0);
    await expect(page.locator('.js-bookmark-viewport .favorite-node')).toHaveCount(0);
    await search.clear();
    await expect(viewport).toContainText('Page 0');
    await viewport.locator('.js-select-bookmark[title="Page 0"]').click();
    await expect(viewport.locator('.bookmark-selectable > a:has(.fa-link)')).toHaveAttribute('href', '/test/0');
    await navigateInApp(page, '/allboards/starred');
    await expect(page).toHaveTitle(/All Boards \/ Bookmarks/);
    const tiles = page.locator('.bookmark-tiles');
    await expect(tiles).toContainText('Page 0');
    // Wait for the first measured grid after the initial single tile.
    await expect(tiles.locator('.js-bookmark').nth(1)).toBeAttached();
    await tiles.evaluate(el => { el.scrollTop = el.scrollHeight; });
    await expect(tiles).toContainText('Page 60');
  } finally {
    db.updateOne('settings', { _id: setting._id }, setting.favoritesCustomUrlEnabled === undefined
      ? { $unset: { favoritesCustomUrlEnabled: '' } }
      : { $set: { favoritesCustomUrlEnabled: setting.favoritesCustomUrlEnabled } });
    db.deleteMany('userBookmarks', { userId: adminUser.id });
  }
});

test('Favorites fits a short list and scrolls a large grid under a pinned search', async ({ page, user }) => {
  await page.setViewportSize({ width: 1280, height: 720 });
  await loginWithToken(page, user.id, user.token);
  const open = page.locator('.js-open-starred-boards:visible').first();
  const popup = page.locator('.pop-over[data-popup="starredBoardsPopup"]');
  const grid = popup.locator('.js-bookmark-viewport');
  const add = (start, end) => page.evaluate(async ([first, last]) => {
    for (let i = first; i < last; i++) await Meteor.callAsync('toggleStarredPage', '/test/' + i, 'Page ' + i);
  }, [start, end]);
  try {
    await add(0, 3);
    await open.click();
    await expect(grid).toContainText('Page 2');
    await expect(popup).not.toHaveClass(/favorites-full/);
    await popup.locator('.js-close-pop-over').click();
    await add(3, 110);
    await open.click();
    await expect(popup).toHaveClass(/favorites-full/);
    await expect.poll(() => grid.evaluate(el => getComputedStyle(el).gridTemplateColumns.split(' ').length)).toBe(4);
    await expect(grid).not.toContainText('Page 109');
    const scroller = popup.locator('.content-wrapper');
    await scroller.evaluate(el => { el.scrollTop = el.scrollHeight; });
    await expect(grid).toContainText('Page 109');
    const search = popup.locator('.js-table-page-search');
    await expect(search).toBeInViewport();
    await search.fill('/test/108');
    await search.press('Enter');
    await expect(grid.locator('.favorite-node')).toHaveCount(1);
    await expect(grid).toContainText('Page 108');
    await search.clear();
    await expect(grid).toContainText('Page 0');
    await expect(popup.locator('.js-remove-favorite')).toHaveCount(0);
    // A wide screen can display more items than a single server window.
    await page.setViewportSize({ width: 1920, height: 1080 });
    await expect(grid.locator('.favorite-node')).toHaveCount(110);
    await expect(search).toBeInViewport();
  } finally {
    db.deleteMany('userBookmarks', { userId: user.id });
  }
});

test('selected rows support handle-only dragging and folder deletion choices', async ({ page, adminUser }) => {
  const setting = db.findOne('settings', {});
  await loginWithToken(page, adminUser.id, adminUser.token);
  try {
    await page.evaluate(async () => {
      await Meteor.callAsync('saveFavoritesCustomUrlEnabled', true);
      await Meteor.callAsync('importBookmarks', [
        { folders: ['Parent', 'Child'], title: 'Preview', url: 'https://bookmark.test/' },
        { folders: ['Parent', 'Child', 'Nested'], title: 'Local', url: '/local' },
        { folders: [], title: 'Outside', url: '/allboards/starred' },
      ]);
    });
    await navigateInApp(page, '/starred-items');
    const view = page.locator('.js-bookmark-viewport:visible').first();
    const select = title => view.locator('.js-select-bookmark[title="' + title + '"]').click();
    const dialog = page.locator('.bookmark-delete-dialog');
    const trash = view.locator('.js-remove-folder');
    await expect(trash).toHaveCount(0);
    const openLink = view.locator('.bookmark-selectable > a:has(.fa-link)');
    await expect(openLink).toHaveCount(0);
    await select('Parent');
    await expect(openLink).toHaveCount(0);
    await expect(trash.locator('.fa-trash')).toBeVisible();
    await trash.click();
    await expect(dialog).toContainText('Parent');
    await dialog.locator('.js-cancel-folder-removal').click();
    await expect(dialog).not.toBeVisible();
    await expect(view).toContainText('Parent');
    await trash.click();
    await dialog.locator('.js-promote-bookmarks').click();
    await expect(view).not.toContainText('Parent');
    await expect(view.locator('.js-select-bookmark').first()).toHaveText('Child');
    await view.locator('.js-toggle-bookmark-folder').first().click();
    await page.evaluate(() => {
      window.bookmarkMessages = [];
      window.addEventListener('message', event => {
        if (typeof event.data === 'string' && event.data.startsWith('bookmark-test:')) {
          window.bookmarkMessages.push(event.data);
        }
      }, true);
    });
    await page.route('https://bookmark.test/**', route => route.fulfill({
      contentType: 'text/html',
      body: `<body><script>
        // The WeKan file collection reads document.cookie during startup.
        document.body.dataset.cookies = typeof document.cookie;
        parent.postMessage('bookmark-test:preview', '*');
        try { parent.document.title; } catch (error) { document.body.textContent = error.name; }
      </script><iframe srcdoc="<body><script>top.postMessage('bookmark-test:nested', '*');document.body.textContent='sent'</script>"></iframe></body>`,
    }));
    const checkPopup = async target => {
      await target.click();
      const frame = page.frameLocator('iframe.favorite-website');
      await expect(frame.locator('body')).toHaveAttribute('data-cookies', 'string');
      await expect(frame.locator('body')).toContainText('SecurityError');
      await expect(frame.frameLocator('iframe').locator('body')).toHaveText('sent');
      await expect(page.locator('.favorite-embedding-note')).toContainText('allows embedding');
      await page.locator('.js-close-pop-over:visible').last().click();
    };
    const unselectedLink = view.locator('.bookmark-selectable:not(.is-selected) > .js-open-favorite-url');
    await expect(unselectedLink.locator('.fa-link')).toBeVisible();
    await expect(view.locator('.fa-server')).toHaveCount(0);
    await checkPopup(unselectedLink);
    await select('Preview');
    await expect(view.locator('.js-remove-favorite .fa-trash')).toBeVisible();
    await expect(openLink.locator('.fa-link')).toBeVisible();
    await expect(view.locator('.is-selected > a + .favorite-link-handle')).toBeVisible();
    await expect(view.locator('.is-selected .fa-server')).toHaveCount(0);
    const icon = await openLink.boundingBox();
    const grip = await view.locator('.favorite-link-handle').boundingBox();
    expect(icon.x + icon.width).toBeLessThanOrEqual(grip.x);
    await checkPopup(openLink);
    await page.evaluate(() => window.postMessage('bookmark-test:local', location.origin));
    await expect.poll(() => page.evaluate(() => window.bookmarkMessages)).toEqual(['bookmark-test:local']);
    const preview = view.locator('.js-select-bookmark[title="Preview"]');
    const nested = view.locator('.js-select-bookmark[title="Nested"]');
    const lookup = name => db.findOne('userBookmarks', { userId: adminUser.id, name });
    const destination = lookup('Nested')._id;
    const handle = view.locator('.favorite-link-handle');
    await select('Preview');
    await expect(handle).toBeVisible();
    await preview.dragTo(nested);
    expect(lookup('Preview').parent).toBe(lookup('Child')._id);
    await handle.dragTo(nested);
    await expect.poll(() => lookup('Preview').parent).toBe(destination);
    await expect(preview).toBeVisible();
    await select('Child');
    await trash.click();
    await dialog.locator('.js-delete-bookmark-tree').click();
    await expect(view).not.toContainText('Child');
    await expect(view.locator('.js-select-bookmark')).toHaveText('Outside');
    expect(db.find('userBookmarks', { userId: adminUser.id }).map(item => item.url)).toEqual(['/allboards/starred']);
    await select('Outside');
    await expect(view.locator('.is-selected > a + .favorite-link-handle')).toBeVisible();
    await openLink.click();
    await expect(page).toHaveURL(/\/allboards\/starred$/);
    await expect(page.locator('.bookmark-tiles')).toContainText('Outside');
  } finally {
    db.updateOne('settings', { _id: setting._id }, setting.favoritesCustomUrlEnabled === undefined
      ? { $unset: { favoritesCustomUrlEnabled: '' } }
      : { $set: { favoritesCustomUrlEnabled: setting.favoritesCustomUrlEnabled } });
    db.deleteMany('userBookmarks', { userId: adminUser.id });
  }
});

test('two website previews stay independent and close when disabled', async ({ page, adminUser }) => {
  const setting = db.findOne('settings', {});
  await loginWithToken(page, adminUser.id, adminUser.token);
  try {
    await page.evaluate(async () => {
      await Meteor.callAsync('saveFavoritesCustomUrlEnabled', true);
      await Meteor.callAsync('importBookmarks', ['one', 'two'].map(title => ({
        folders: [], title, url: 'https://' + title + '.example/',
      })));
    });
    await navigateInApp(page, '/starred-items');
    await page.evaluate(() => {
      window.previewMessages = [];
      window.addEventListener('message', event => {
        if (event.data === 'preview') window.previewMessages.push(event.origin);
      });
    });
    for (const site of ['one', 'two']) {
      const url = 'https://' + site + '.example/';
      await page.route(url, route => route.fulfill({
        contentType: 'text/html',
        body: `<form><button>Sign in</button></form>
          <script>
            document.querySelector('form').onsubmit = event => {
              event.preventDefault();
              document.body.textContent = typeof document.cookie;
            };
          </script>`,
      }));
      await page.locator('.js-bookmark-viewport .js-open-favorite-url[href="' + url + '"]').click();
      const preview = page.frameLocator('iframe.favorite-website[src="' + url + '"]');
      await preview.locator('button').click();
      await expect(preview.locator('body')).toHaveText('string');
    }
    const previews = page.locator('.bookmark-preview');
    await expect(previews).toHaveCount(2);
    const frames = page.frames().filter(frame => frame.url().endsWith('.example/'));
    expect(frames).toHaveLength(2);
    for (const frame of frames) {
      await frame.evaluate(() => window.parent.postMessage('preview', '*'));
    }
    await previews.last().locator('.js-close-pop-over').click();
    await expect(previews).toHaveCount(1);
    expect(frames.find(frame => frame.url().includes('one.example')).isDetached()).toBe(false);
    expect(await page.evaluate(() => window.previewMessages)).toEqual([]);
    await page.evaluate(() => Meteor.callAsync('saveFavoritesCustomUrlEnabled', false));
    await expect(previews).toHaveCount(0);
  } finally {
    db.updateOne('settings', { _id: setting._id }, setting.favoritesCustomUrlEnabled === undefined
      ? { $unset: { favoritesCustomUrlEnabled: '' } }
      : { $set: { favoritesCustomUrlEnabled: setting.favoritesCustomUrlEnabled } });
    db.deleteMany('userBookmarks', { userId: adminUser.id });
  }
});

test('YouTube preview embeds the video and keeps the original bookmark', async ({ page, adminUser }) => {
  const setting = db.findOne('settings', {});
  const original = 'https://youtu.be/aBC_123-xYz?t=1m5s&si=tracking';
  const player = 'https://www.youtube-nocookie.com/embed/aBC_123-xYz?start=65';
  await loginWithToken(page, adminUser.id, adminUser.token);
  try {
    await page.evaluate(async url => {
      await Meteor.callAsync('saveFavoritesCustomUrlEnabled', true);
      await Meteor.callAsync('addFavoriteUrl', 'Video', url);
    }, original);
    await navigateInApp(page, '/starred-items');
    let referer;
    await page.route('https://www.youtube-nocookie.com/**', route => {
      referer = route.request().headers().referer;
      return route.fulfill({ contentType: 'text/html', body: '<body>Video player</body>' });
    });
    const link = page.locator('.js-bookmark-viewport:visible .js-open-favorite-url').first();
    await expect(link).toHaveAttribute('href', original);
    await link.click();
    await expect(page.locator('.favorite-external')).toHaveAttribute('href', original);
    await expect(page.locator('iframe.favorite-website')).toHaveAttribute('src', player);
    await expect(page.frameLocator('iframe.favorite-website').locator('body')).toHaveText('Video player');
    expect(referer).toBe(new URL(page.url()).origin + '/');
  } finally {
    db.updateOne('settings', { _id: setting._id }, setting.favoritesCustomUrlEnabled === undefined
      ? { $unset: { favoritesCustomUrlEnabled: '' } }
      : { $set: { favoritesCustomUrlEnabled: setting.favoritesCustomUrlEnabled } });
    db.deleteMany('userBookmarks', { userId: adminUser.id });
  }
});
