'use strict';

const { test, expect } = require('../fixtures');
const db = require('../helpers/db');
const { navigateInApp } = require('../helpers/auth');
const { waitForImportedBoard } = require('../helpers/import');

async function example() {
  if (process.env.WEKAN_FREEFORM_PDF) return process.env.WEKAN_FREEFORM_PDF;
  const PDFDocument = require('pdfkit');
  const doc = new PDFDocument({ size: [800, 600] });
  const result = require('node:stream/consumers').buffer(doc);
  doc.rect(100, 100, 180, 180).fill('#ffe16c');
  doc.fillColor('black').fontSize(18).text('Note', 155, 180);
  doc.text('12', 450, 120);
  doc.end();
  return { name: 'freeform.pdf', mimeType: 'application/pdf', buffer: await result };
}

test('Apple Freeform PDF text becomes editable on the imported card', async ({ loggedInPage: page }) => {
  let boardId;
  try {
    await navigateInApp(page, '/import/applefreeform');
    await page.locator('#import-file').setInputFiles(await example());
    await page.locator('.js-import-without-mapping').click();
    await waitForImportedBoard(page);
    boardId = page.url().match(/\/b\/([^/]+)/)[1];
    await page.locator('.minicard .minicard-title').first().click();
    await page.locator('.js-imported-whiteboard').first().click();
    const wb = page.locator('.js-card-whiteboard');
    const regions = wb.locator('.sheet-piece');
    await expect(regions.first()).toBeVisible();
    const pieces = db.findOne('cards', { boardId }).drawings[0].sheet.pieces;
    const values = pieces.map(p => p.originalText);
    const note = values.findIndex(v => v && !/^\d+$/.test(v));
    expect(note).toBeGreaterThanOrEqual(0);
    await regions.nth(note).click();
    await expect(wb.locator('.js-sheet-text')).toHaveValue(values[note]);
    await wb.locator('.js-sheet-text').fill('Edited');
    await wb.locator('.js-sheet-write').click();
    await expect(wb.locator('svg text').first()).toBeVisible();
    await regions.nth(values.indexOf('12')).click();
    await expect(wb.locator('.js-sheet-text')).toHaveValue('12');
    await wb.locator('.js-sheet-text').fill('77');
    await wb.locator('.js-sheet-write').click();
    await expect(wb.locator('svg text').filter({ hasText: '77' })).toBeVisible();
  } finally { if (boardId) db.cleanup({ boardIds: [boardId] }); }
});
