'use strict';

const fs = require('node:fs/promises');
const { test, expect } = require('../fixtures');
const db = require('../helpers/db');
const { loginWithToken, openBoard } = require('../helpers/auth');
const BoardPage = require('../pages/BoardPage');
const ExcelJS = require('../../../node_modules/@wekanteam/exceljs');
const Papa = require('../../../node_modules/papaparse');

const formats = [
  { name: 'board CSV', delimiter: ',' },
  { name: 'board TSV', delimiter: '\t' },
  { name: 'board Excel' },
  { name: 'card Excel', cardOnly: true },
];

function exportPath(board, card, { delimiter, cardOnly }) {
  const prefix = `/api/boards/${board.boardId}`;
  if (delimiter) return `${prefix}/export/csv?${new URLSearchParams({ delimiter })}`;
  if (cardOnly) return `${prefix}/lists/${card.listId}/cards/${card._id}/exportExcel`;
  return `${prefix}/exportExcel`;
}

function bearer(user) {
  return { headers: { Authorization: `Bearer ${user.token}` } };
}

async function readRows(bytes, delimiter) {
  if (delimiter) {
    const result = Papa.parse(bytes.toString('utf8'), { delimiter, skipEmptyLines: true });
    expect(result.errors).toEqual([]);
    return result.data;
  }

  const workbook = new ExcelJS.Workbook();
  await workbook.xlsx.load(bytes);
  const rows = [];
  workbook.eachSheet(sheet => sheet.eachRow(row => rows.push(row.values)));
  return rows;
}

for (const format of formats) {
  test(`a private board member can export ${format.name} via the menu and Bearer`, async ({ page, request, board, user2 }) => {
    const { boardId, slug } = board;
    db.addBoardMember({ boardId, userId: user2.id });
    await loginWithToken(page, user2.id, user2.token);
    await openBoard(page, boardId, slug);

    const boardPage = new BoardPage(page);
    const popup = page.locator('.js-pop-over');
    const card = db.findOne('cards', { boardId, title: 'Alpha Card' });
    if (format.cardOnly) {
      await boardPage.clickCard(card.listId, card.title);
      await page.locator('.card-details .js-open-card-details-menu:visible').first().click();
      await popup.locator('.js-export-card').click();
    } else {
      await boardPage.openSidebar();
      await page.locator('.board-sidebar .js-open-board-menu').click();
      await popup.locator('.js-export-board').click();
    }

    const expected = new URL(exportPath(board, card, format), page.url());
    const links = popup.locator(`a[href*="${expected.pathname}?"]`);
    const link = format.delimiter
      ? links.and(popup.locator(`a[href*="${expected.searchParams}"]`))
      : links;
    await expect(link).toBeVisible();
    const url = new URL(await link.getAttribute('href'), page.url());
    expect(url.searchParams.get('delimiter')).toBe(expected.searchParams.get('delimiter'));
    expect(url.searchParams.has('authToken')).toBe(true);

    const [download] = await Promise.all([page.waitForEvent('download'), link.click()]);
    const rows = await readRows(await fs.readFile(await download.path()), format.delimiter);
    const contents = JSON.stringify(rows);
    expect(contents).toContain('Alpha Card');
    if (format.cardOnly) expect(contents).not.toContain('Beta Card');
    else expect(contents).toContain('Beta Card');

    url.searchParams.delete('authToken');
    const response = await request.get(url.href, bearer(user2));
    expect(response.status()).toBe(200);
    expect(await readRows(await response.body(), format.delimiter)).toEqual(rows);
  });
}

test('private table exports deny anonymous, unrelated and assigned-only users', async ({ request, board, user2 }) => {
  const { boardId } = board;
  const card = db.findOne('cards', { boardId, title: 'Alpha Card' });
  const urls = formats.map(format => exportPath(board, card, format));
  for (const url of urls) {
    expect((await request.get(url)).status()).toBe(401);
    expect((await request.get(url, bearer(user2))).status()).toBe(403);
  }

  db.updateOne('boards', { _id: boardId }, {
    $push: { members: { userId: user2.id, isActive: true, isNormalAssignedOnly: true } },
  });
  db.updateOne('cards', { _id: card._id }, { $set: { assignees: [user2.id] } });
  for (const url of urls) {
    expect((await request.get(url, bearer(user2))).status()).toBe(403);
  }
});
