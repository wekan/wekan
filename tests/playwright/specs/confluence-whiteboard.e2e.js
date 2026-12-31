'use strict';

const { test, expect } = require('../fixtures');
const db = require('../helpers/db');
const { navigateInApp } = require('../helpers/auth');
const { selectFileMethod, waitForImportedBoard } = require('../helpers/import');

async function example(page) {
  if (process.env.WEKAN_WHITEBOARD_PDF) return process.env.WEKAN_WHITEBOARD_PDF;
  const jpeg = Buffer.from(await page.evaluate(() => {
    const canvas = document.createElement('canvas');
    canvas.width = 800;
    canvas.height = 500;
    const ctx = canvas.getContext('2d');
    ctx.fillStyle = '#fff';
    ctx.fillRect(0, 0, 800, 500);
    ctx.fillStyle = '#ffcb97';
    ctx.fillRect(100, 100, 80, 80);
    return canvas.toDataURL('image/jpeg').split(',')[1];
  }), 'base64');
  return { name: 'board.pdf', mimeType: 'application/pdf', buffer: Buffer.concat([
    Buffer.from('%PDF-1.3\n<< /Subtype /Image\n/Length ' + jpeg.length + '\n/Filter /DCTDecode >>\nstream\n'),
    jpeg, Buffer.from('\nendstream\n%%EOF'),
  ]) };
}

test('Confluence PDF opens as an editable whiteboard', async ({ loggedInPage: page }) => {
  let boardId;
  try {
    await navigateInApp(page, '/import/confluence');
    await selectFileMethod(page, 'confluence');
    await page.locator('#import-file').setInputFiles(await example(page));
    await page.locator('.js-import-without-mapping').click();
    await waitForImportedBoard(page);
    boardId = page.url().match(/\/b\/([^/]+)/)[1];
    await page.locator('.minicard .minicard-title').first().click();
    await expect(page.locator('.js-imported-whiteboard').first()).toBeVisible();
    await page.locator('.js-open-card-details-menu').first().click();
    await page.locator('.js-pop-over .js-card-drawing').click();
    await page.locator('.js-pop-over .js-edit-drawing').first().click();
    const wb = page.locator('.js-card-whiteboard');
    await expect(wb.locator('#wb-original')).toBeVisible();
    const note = wb.locator('.sheet-piece').first();
    const box = await note.boundingBox();
    const start = Number(await note.getAttribute('x'));
    const delta = await note.evaluate(el => Math.round(40 / el.getScreenCTM().a));
    await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
    await page.mouse.down();
    await page.mouse.move(box.x + box.width / 2 + 40, box.y + box.height / 2, { steps: 4 });
    await page.mouse.up();
    await expect(note).toHaveAttribute('x', String(start + delta));
    await wb.locator('.js-sheet-text').fill('Edited');
    await wb.locator('.js-sheet-write').click();
    await expect(wb.locator('svg text').first()).toBeVisible();
    await wb.locator('.js-whiteboard-close').click();
    if (!await page.locator('.js-card-details').count()) await page.locator('.minicard .minicard-title').first().click();
    await page.locator('.js-imported-whiteboard').first().click();
    await expect(wb.locator('svg text').first()).toBeVisible();
    await note.click();
    await expect(wb.locator('.js-sheet-text')).toHaveValue('Edited');
    await page.evaluate(() => {
      const original = HTMLCanvasElement.prototype.toBlob;
      HTMLCanvasElement.prototype.toBlob = function (...args) {
        if (this.width >= 800) {
          const data = this.getContext('2d').getImageData(0, 0, this.width, this.height).data;
          window.savedPixels = data.some((n, i) => i % 4 === 0 && n - data[i + 2] > 30);
        }
        return original.apply(this, args);
      };
    });
    await wb.locator('.js-whiteboard-save').click();
    await expect.poll(() => page.evaluate(() => window.savedPixels)).toBe(true);
    await expect(wb.locator('.js-whiteboard-save')).toBeEnabled();
    await wb.locator('.js-sheet-delete').click();
    await expect(wb.locator('.js-sheet-text')).toHaveCount(0);
    await wb.locator('.js-sheet-restore').click();
    await expect(note).toHaveAttribute('x', String(start));
    await wb.locator('.js-sheet-plus').click();
    await expect(wb.locator('.js-whiteboard-surface')).toHaveAttribute('style', /200%/);
  } finally { if (boardId) db.cleanup({ boardIds: [boardId] }); }
});
