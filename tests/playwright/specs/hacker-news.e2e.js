'use strict';

const { test, expect } = require('../fixtures');
const db = require('../helpers/db');
const { navigateInApp } = require('../helpers/auth');
const { waitForImportedBoard } = require('../helpers/import');

test('Hacker News reports URL errors and imports a saved discussion in order', async ({ loggedInPage: page }) => {
  let boardId;
  try {
    await navigateInApp(page, '/import/hackernews');
    await page.locator('.js-method-url').check();
    await page.locator('.js-hackernews-url').fill('https://news.ycombinator.com.example.invalid/');
    const submit = page.locator('.js-hackernews input[type=submit]');
    await submit.click();
    await expect(page.locator('.js-hackernews-error')).toContainText('.html');
    await page.locator('.js-method-file').check();
    const story = n => '<tr class="athing submission" id="' + n + '"><td><span class="titleline"><a href="item?id=' + n + '">Story ' + n + '</a></span></td></tr>';
    const comments = [0, 1, 2].map(n => '<tr class="athing comtr" id="1' + n +
      '"><td class="ind" indent="' + n + '"></td><td><div class="commtext">Message ' + n + '</div></td></tr>').join('');
    await page.locator('.js-import-file').setInputFiles({ name: 'hn.html', mimeType: 'text/html',
      buffer: Buffer.from('<table>' + story(3) + comments + story(1) + '</table>') });
    await submit.click();
    await waitForImportedBoard(page);
    boardId = page.url().match(/\/b\/([^/]+)/)[1];
    const cards = db.find('cards', { boardId }).sort((a, b) => a.sort - b.sort);
    expect(cards.map(c => c.title)).toEqual(['Story 3', 'Story 1']);
    const rows = db.find('card_comments', { cardId: cards[0]._id }).sort((a, b) => a.importedOrder - b.importedOrder);
    expect(rows).toHaveLength(3);
    expect(rows[2].parentId).toBe(rows[1]._id);
    await page.locator('.minicard .minicard-title').first().click();
    await expect(page.locator('.comment').filter({ hasText: 'Message 2' }).last()).toHaveAttribute('style', /--comment-depth:\s*2/);
  } finally { if (boardId) db.cleanup({ boardIds: [boardId] }); }
});
