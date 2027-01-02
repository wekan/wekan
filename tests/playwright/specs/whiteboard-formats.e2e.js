'use strict';

const { test, expect } = require('../fixtures');
const db = require('../helpers/db');
const { navigateInApp } = require('../helpers/auth');
const { waitForImportedBoard } = require('../helpers/import');

test('import SVG, edit a note and download the whiteboard as SVG and PDF', async ({ loggedInPage: page }) => {
  let boardId;
  try {
    await navigateInApp(page, '/import/whiteboard');
    await page.locator('#import-file').setInputFiles({
      name: 'board.svg', mimeType: 'image/svg+xml',
      buffer: Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" width="600" height="300">' +
        '<rect x="20" y="20" width="140" height="80" fill="yellow"/>' +
        '<text x="40" y="65" font-size="18">Test</text></svg>'),
    });
    await page.locator('.js-import-without-mapping').click();
    await waitForImportedBoard(page);
    boardId = page.url().match(/\/b\/([^/]+)/)[1];
    await page.locator('.minicard .minicard-title').first().click();
    await page.locator('.js-imported-whiteboard').first().click();
    const wb = page.locator('.js-card-whiteboard');
    const regions = wb.locator('.sheet-piece');
    await expect(regions.first()).toBeVisible();
    await regions.first().click();
    await wb.locator('.js-sheet-text').fill('Revised');
    await wb.locator('.js-sheet-write').click();
    await expect(wb.locator('svg text').filter({ hasText: 'Revised' })).toBeVisible();
    for (const format of ['svg', 'pdf']) {
      const download = page.waitForEvent('download');
      await wb.locator('.js-whiteboard-export[data-format="' + format + '"]').click();
      const file = await download;
      expect(file.suggestedFilename().endsWith('.' + format)).toBe(true);
      expect(await file.failure()).toBeNull();
    }
  } finally { if (boardId) db.cleanup({ boardIds: [boardId] }); }
});
