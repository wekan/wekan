'use strict';

const { test, expect } = require('../fixtures');
const db = require('../helpers/db');
const { navigateInApp } = require('../helpers/auth');
const { selectFileMethod, waitForImportedBoard } = require('../helpers/import');

for (const [ext, content] of Object.entries({
  csv: '\uFEFFProfiilikuva,Nimi,Rooli,Sähköposti\r\ncover,,Editor,a@example.org',
  html: '<table class="confluenceTable"><tr><th>Nimi</th><th>Rooli</th><th>Sähköposti</th></tr>' +
    '<tr><td>Unlicensed user</td><td>Editor</td><td>a@example.org</td></tr></table>',
})) {
  test('Confluence database file creates a card from ' + ext, async ({ loggedInPage: page }) => {
    let boardId;
    try {
      await navigateInApp(page, '/import/confluence');
      await selectFileMethod(page, 'confluence');
      await page.locator('#import-file').setInputFiles({ name: 'database.' + ext, mimeType: 'text/' + ext, buffer: Buffer.from(content) });
      await page.locator('.js-import-without-mapping').click();
      await waitForImportedBoard(page);
      boardId = page.url().match(/\/b\/([^/]+)/)[1];
      const card = db.findOne('cards', { boardId });
      expect(card.title).toBe('a@example.org');
      expect(card.description).toContain('Editor');
    } finally { if (boardId) db.cleanup({ boardIds: [boardId] }); }
  });
}
