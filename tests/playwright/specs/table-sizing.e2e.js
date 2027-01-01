'use strict';
const { test, expect } = require('../fixtures');
const db = require('../helpers/db');
const { openLazyBoard } = require('../helpers/lazyBoard');

async function drag(page, grip, dx, dy) {
  const box = await grip.boundingBox();
  const x = box.x + Math.min(box.width / 2, 30);
  const y = box.y + box.height / 2;
  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.mouse.move(x + dx, y + dy, { steps: 8 });
  await page.mouse.up();
}

test('Table sizes columns by content and saves resized columns and rows on the board', async ({ loggedInPage: page, user }) => {
  await page.setViewportSize({ width: 1060, height: 620 });
  const board = db.seedBoard({ ownerId: user.id, cardTitlesPerList: [Array.from({ length: 27 }, (_, i) => 'Card ' + i + ' with a long title '.repeat(7))] });
  const settings = () => db.findOne('boards', { _id: board.boardId });
  try {
    await openLazyBoard(page, board);
    await page.locator('.js-toggle-board-view').first().click();
    await page.locator('.pop-over .js-open-table-view').click();
    const rows = page.locator('tr.js-table-view-row');
    await expect(rows).toHaveCount(25);
    const title = page.locator('.table-view-table th').nth(1);
    const grip = title.locator('.table-column-grip');
    await expect(grip).toBeVisible();
    const width = (await title.boundingBox()).width;
    expect(width).toBeGreaterThan(300);
    const scroll = page.locator('.table-view-scroll');
    expect(await scroll.evaluate(el => el.scrollWidth > el.clientWidth && el.scrollHeight > el.clientHeight)).toBe(true);
    const pan = page.locator('.table-view-pan');
    const nativeTrack = await scroll.evaluate(el => el.offsetHeight > el.clientHeight);
    const track = nativeTrack ? scroll : pan;
    await expect(track).toBeVisible();
    expect(await track.evaluate(el => el.getBoundingClientRect().bottom)).toBeCloseTo(620, 0);
    if (!nativeTrack) {
      await drag(page, pan, 120, 0);
      await expect.poll(() => scroll.evaluate(el => el.scrollLeft)).toBeGreaterThan(0);
      // Scroll events are asynchronous. Wait for the thumb to follow before pressing Home.
      await expect.poll(() => pan.evaluate(el => el.valueAsNumber)).toBeGreaterThan(0);
      await pan.press('Home');
      await expect.poll(() => scroll.evaluate(el => el.scrollLeft)).toBe(0);
    }
    await drag(page, grip, -80, 0);
    await expect.poll(() => settings().tableColumnWidths?.title).toBeCloseTo(width - 80, 0);
    const first = rows.first();
    const height = (await first.boundingBox()).height;
    await drag(page, first.locator('.table-row-grip'), 0, 40);
    await expect.poll(() => Object.values(settings().tableRowHeights || {})[0]).toBeCloseTo(height + 40, 0);
    await page.reload();
    await expect(rows).toHaveCount(25);
    await expect.poll(async () => (await title.boundingBox()).width).toBeCloseTo(width - 80, 0);
    await expect.poll(async () => (await first.boundingBox()).height).toBeCloseTo(height + 40, 0);
    await grip.dblclick();
    await expect.poll(() => settings().tableColumnWidths?.title).toBeUndefined();
  } finally { db.cleanup({ boardIds: [board.boardId] }); }
});
