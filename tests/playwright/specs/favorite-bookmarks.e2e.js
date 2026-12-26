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
    await expect(viewport).not.toContainText('Page 60');
    await expect(page.locator('.js-import-bookmarks')).toHaveCount(0);
    await viewport.evaluate(el => { el.scrollTop = el.scrollHeight; });
    await expect(viewport).toContainText('Page 60');
    await expect(search).toBeInViewport();
    await expect(search.locator('..')).toHaveCSS('position', 'sticky');
    await search.fill('/test/0');
    await search.press('Enter');
    await expect(viewport).toHaveText(/Page 0/);
    await expect(viewport.locator('.favorite-node')).toHaveCount(1);
    await search.clear();
    await enable(true);
    await expect(page.locator('.js-import-bookmarks')).toBeVisible();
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
    await expect(folders.first()).toHaveText(/\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}.* UTC/);
    await expect(viewport.locator('.favorite-node').first()).toContainText('UTC');
    await expect(viewport.locator('.favorite-node').nth(1)).toContainText('Page 0');
    await folders.first().click();
    await expect(folders.nth(1)).toContainText('Work');
    await folders.nth(1).click();
    await expect(viewport).toContainText('Remote');
    await folders.first().click();
    await page.locator('.js-open-starred-boards:visible').first().click();
    const menu = page.locator('.pop-over[data-popup="starredBoardsPopup"]');
    const menuSearch = menu.locator('.js-table-page-search');
    await menuSearch.fill('test.example');
    await menuSearch.press('Enter');
    await expect(menu.locator('.js-open-favorite-url')).toHaveText('Remote');
    await menu.locator('.js-close-pop-over').click();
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
    await navigateInApp(page, '/allboards/starred');
    const tiles = page.locator('.bookmark-tiles');
    await expect(tiles).toContainText('Page 0');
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
