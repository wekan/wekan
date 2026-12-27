'use strict';
const { test, expect } = require('../fixtures');

test('Board View Settings stays visible and supports title drag and resizing', async ({ boardPage: page }) => {
  // Tall enough to leave room below the panel: its content is about 1100px, and
  // in a shorter window it fills the height, where dragging down is (rightly)
  // clamped - checked at the end.
  const viewport = { width: 1280, height: 1300 };
  await page.setViewportSize(viewport);
  await page.evaluate(() => {
    Popup.close();
    const opener = document.querySelector('.js-open-board-view-settings') || document.body;
    Popup.open('boardViewSettings', { titleKey: 'board-view' })({
      currentTarget: opener, target: opener, preventDefault() {}, stopPropagation() {},
    });
  });
  const popup = page.locator('.pop-over[data-popup="boardViewSettingsPopup"]');
  await expect(popup).toBeVisible();
  const opened = await popup.boundingBox();
  expect(opened.x).toBeGreaterThanOrEqual(0);
  expect(opened.x + opened.width).toBeLessThanOrEqual(viewport.width);
  expect(opened.y + opened.height).toBeLessThanOrEqual(viewport.height);
  // The panel lists more views than when this was written and now fills even a
  // 1300px window (top 12, bottom 12), where a drag DOWN is - rightly - clamped
  // and the drag check below failed with y 12 -> 12. Make room under it first
  // with its own size grip (Up = 20px shorter), so the drag has somewhere to go.
  const sizeGrip = popup.locator('.js-date-popup-resize');
  for (let i = 0; i < 8; i += 1) await sizeGrip.press('ArrowUp');
  const initial = await popup.boundingBox();
  expect(initial.height).toBeLessThan(opened.height);
  expect(viewport.height - 12 - (initial.y + initial.height)).toBeGreaterThan(30);
  const title = await popup.locator('.header-title').boundingBox();
  await page.mouse.move(title.x + title.width / 2, title.y + title.height / 2);
  await page.mouse.down();
  await page.mouse.move(title.x + title.width / 2 - 100, title.y + title.height / 2 + 30);
  await page.mouse.up();
  const moved = await popup.boundingBox();
  expect(moved.x).toBeLessThan(initial.x);
  expect(moved.y).toBeGreaterThan(initial.y);
  const grip = popup.locator('.js-date-popup-resize');
  await expect(grip).toBeVisible();
  await grip.focus();
  await page.keyboard.press('ArrowRight');
  const resized = await popup.boundingBox();
  expect(resized.width).toBeGreaterThan(moved.width);
  const corner = await grip.boundingBox();
  await page.mouse.move(corner.x + 10, corner.y + 10);
  await page.mouse.down();
  await page.mouse.move(corner.x + 30, corner.y + 30);
  await page.mouse.up();
  expect((await popup.boundingBox()).width).toBeGreaterThan(resized.width);
  // Dragged far down, the panel stays entirely inside the window.
  const header = await popup.locator('.header-title').boundingBox();
  await page.mouse.move(header.x + 20, header.y + header.height / 2);
  await page.mouse.down();
  await page.mouse.move(header.x + 20, header.y + 2000, { steps: 5 });
  await page.mouse.up();
  const clamped = await popup.boundingBox();
  expect(clamped.y + clamped.height).toBeLessThanOrEqual(viewport.height);
  expect(clamped.y).toBeGreaterThanOrEqual(0);
  await popup.locator('.js-close-pop-over').click();
  await expect(popup).not.toBeVisible();
});

test('public 3D default and visibility are separate from member views', async ({ boardPage: page, board, browser }) => {
  const db = require('../helpers/db');
  db.updateOne('boards', { _id: board.boardId }, { $set: { permission: 'public' } });
  await page.evaluate(() => {
    Popup.close();
    Popup.open('boardViewSettings', { titleKey: 'board-view' })({
      currentTarget: document.body, target: document.body, preventDefault() {}, stopPropagation() {},
    });
  });
  const row = page.locator('.js-board-view-row[data-view="board-view-3d"]');
  const show = row.locator('.js-board-view-show[data-visibility="public"]');
  const defaultView = row.locator('.js-board-view-default[data-visibility="public"]');
  const read = () => db.findOne('boards', { _id: board.boardId });
  await show.click();
  await expect.poll(() => read().boardViewSettings?.['board-view-3d']?.showOnPublic).toBe(false);
  await defaultView.click();
  await expect.poll(() => read().defaultPublicBoardView).toBe('board-view-3d');
  await expect(show).toHaveClass(/is-checked/);
  await expect(row.locator('.js-board-view-default[data-visibility="private"]')).not.toHaveClass(/is-checked/);
  const guest = await browser.newPage();
  try {
    await guest.goto(page.url(), { waitUntil: 'commit' });
    await expect(guest.locator('.room-wall')).toHaveCount(4);
    await expect(guest.locator('.is-front .room-screen')).toContainText('Alpha Card');
    await expect(guest.locator('.room-speech, .room-screen .js-add-card')).toHaveCount(0);
    await show.click();
    await expect.poll(() => read().boardViewSettings?.['board-view-3d']?.showOnPublic).toBe(false);
    await expect(guest.locator('.room-wall')).toHaveCount(0);
    await guest.locator('.js-toggle-board-view').first().click();
    const menu = guest.locator('.pop-over[data-popup="boardChangeViewPopup"]');
    await expect(menu).toBeVisible();
    await expect(menu.locator('.js-open-3d-view')).toHaveCount(0);
    await show.click();
    await menu.locator('.js-open-3d-view').click();
    await expect(guest.locator('.room-wall')).toHaveCount(4);
    await show.click();
    await expect(guest.locator('.room-wall')).toHaveCount(0);
    await guest.reload({ waitUntil: 'commit' });
    await expect(guest.locator('.js-toggle-board-view')).toBeVisible();
    await expect(guest.locator('.room-wall')).toHaveCount(0);
    await expect(row.locator('.js-board-view-show[data-visibility="private"]')).toHaveClass(/is-checked/);
  } finally { await guest.close(); }
});
