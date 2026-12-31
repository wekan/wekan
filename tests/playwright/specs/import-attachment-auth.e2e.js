'use strict';

// The import page's "Attachment files" fields (models/lib/importAttachmentAuth.js):
// the address, user and token each of Jira, Nextcloud Deck, OpenProject,
// Asana and GitLab needs, and none for a source whose export carries its files
// or names none. A Jira import with a sign-in for an address the SSRF guard
// refuses imports without the file, reports why, and the token is gone from
// the page.

const { test, expect } = require('../fixtures');
const db = require('../helpers/db');
const { navigateInApp } = require('../helpers/auth');
const { selectFileMethod, waitForImportedBoard } = require('../helpers/import');

const FIELDS = {
  jira: [true, true], deck: [true, true], openproject: [true, false], asana: [false, false], gitlab: [true, false],
};

test('Attachment files: the fields each service needs', async ({ loggedInPage: page }) => {
  for (const [source, [url, username]] of Object.entries(FIELDS)) {
    await navigateInApp(page, `/import/${source}`);
    await selectFileMethod(page, source);
    const box = page.locator('fieldset.import-attachment-auth');
    await expect(box).toBeVisible();
    await expect(box.locator('legend')).toHaveText('Attachment files');
    await expect(box.locator('.js-import-attachment-url')).toHaveCount(url ? 1 : 0);
    await expect(box.locator('.js-import-attachment-username')).toHaveCount(username ? 1 : 0);
    await expect(box.locator('.js-import-attachment-token')).toHaveAttribute('type', 'password');
  }
  // Negative: Trello and Zenkit get no such fields.
  for (const source of ['trello', 'zenkit']) {
    await navigateInApp(page, `/import/${source}`);
    await selectFileMethod(page, source);
    await expect(page.locator('.js-import-json, #import-textarea').first()).toBeVisible();
    await expect(page.locator('fieldset.import-attachment-auth')).toHaveCount(0);
  }
});

test('Attachment files: a refused address is reported, the token is cleared', async ({ loggedInPage: page }) => {
  const name = `Jira files ${db.uniqueSuffix()}`;
  const source = { board: { name }, issues: [{ key: 'F-1', fields: { summary: 'With a file', status: { name: 'To Do' },
    attachment: [{ id: '1', filename: 'spec.pdf', content: 'http://127.0.0.1:9/rest/api/3/attachment/content/1' }] } }] };
  let boardId;
  try {
    await navigateInApp(page, '/import/jira');
    await page.locator('.js-jira-file').check();
    await page.locator('#import-textarea').fill(JSON.stringify(source));
    await page.locator('.js-import-attachment-url').fill('http://127.0.0.1:9');
    await page.locator('.js-import-attachment-username').fill('me@example.test');
    await page.locator('.js-import-attachment-token').fill('jira-token-e2e');
    await page.locator('.js-import-without-mapping').click();
    await waitForImportedBoard(page);
    boardId = page.url().match(/\/b\/([^/]+)/)[1];
    expect(db.find('attachments', { 'meta.boardId': boardId })).toHaveLength(0);
    const report = db.find('recoveryEvents', { boardIds: boardId }).map(e => e.detail).join('\n');
    expect(report).toMatch(/spec\.pdf: not downloaded \(/);
    expect(report).not.toContain('jira-token-e2e');
    expect(await page.content()).not.toContain('jira-token-e2e');
  } finally {
    if (boardId) db.cleanup({ boardIds: [boardId] });
  }
});

test('Jira method choice separates files and uses one Cloud login for project and attachments', async ({ loggedInPage: page }) => {
  await navigateInApp(page, '/import/jira');
  const api = page.locator('.js-jira-api');
  const file = page.locator('.js-jira-file');
  const fileFields = page.locator('.js-import-file, .js-import-many-files, .import-attachment-auth');
  await expect(api).not.toBeChecked();
  await expect(file).not.toBeChecked();
  await expect(page.locator('.api-import-fetch, #import-textarea')).toHaveCount(0);
  await expect(fileFields).toHaveCount(0);
  await file.check();
  await page.locator('#import-textarea').fill('old text');
  await page.locator('#import-attachment-token').fill('file-token');
  await api.check();
  await expect(fileFields).toHaveCount(0);
  await expect(page.locator('#import-textarea')).toHaveCount(0);
  await expect(page.locator('.import-page input[type=password]')).toHaveCount(1);
  await expect(page.locator('label[for="api-import-username"]')).toContainText('Email');
  await page.locator('#api-import-token').fill('old-token');
  await file.check();
  await expect(page.locator('#import-attachment-token')).toBeEmpty();
  await expect(page.locator('#import-textarea')).toBeEmpty();
  await expect(page.locator('.api-import-fetch')).toHaveCount(0);
  await api.check();
  await expect(page.locator('#api-import-token')).toBeEmpty();
  await page.evaluate(() => {
    const call = Meteor.call;
    Meteor.call = function(name, ...args) {
      if (name === 'apiImportList') return args.at(-1)(null, [{ id: 'MBA', name: 'Mobile' }]);
      if (name === 'apiImportFetch') return args.at(-1)(null, { issues: [
        { key: 'MBA-1', fields: { summary: 'Test issue', status: { name: 'Done' } } },
      ] });
      if (name === 'importBoard') {
        window.jiraOptions = args[1];
        return args.at(-1)({ error: 'test-stop' });
      }
      return call.call(this, name, ...args);
    };
  });
  const url = 'https://example.atlassian.net';
  const username = 'test@example.test';
  await page.locator('#api-import-url').fill(url + '/jira/software/projects/MBA/boards/1');
  await page.locator('#api-import-username').fill(username);
  await page.locator('#api-import-token').fill('cloud-token');
  await page.locator('.js-api-import-list').click();
  await page.locator('.js-api-import-item').selectOption('MBA');
  await page.locator('.js-api-import-fetch').click();
  await expect(page.locator('#import-textarea')).toHaveValue(/Test issue/);
  await expect(fileFields).toHaveCount(0);
  await expect(page.locator('.import-page input[type=password]')).toHaveCount(0);
  await page.locator('.js-import-without-mapping').click();
  expect(await page.evaluate(() => window.jiraOptions)).toMatchObject({
    attachmentAuth: { url, username, token: 'cloud-token' }, apiImportProject: 'MBA',
  });
});

test('Jira ignores late API results after switching to file import', async ({ loggedInPage: page }) => {
  await navigateInApp(page, '/import/jira');
  await page.locator('.js-jira-api').check();
  await page.evaluate(() => {
    const call = Meteor.call;
    Meteor.call = function(name, ...args) {
      if (name === 'apiImportList') return args.at(-1)(null, [{ id: 'TEST', name: 'Test' }]);
      if (name === 'apiImportFetch') {
        window.completeJiraFetch = args.at(-1);
        return;
      }
      return call.call(this, name, ...args);
    };
  });
  await page.locator('#api-import-url').fill('https://example.atlassian.net');
  await page.locator('#api-import-token').fill('test-token');
  await page.locator('.js-api-import-list').click();
  await page.locator('.js-api-import-item').selectOption('TEST');
  await page.locator('.js-api-import-fetch').click();
  await page.locator('.js-jira-file').check();
  await page.locator('#import-textarea').fill('file content');
  await page.evaluate(() => window.completeJiraFetch(null, { issues: [] }));
  await expect(page.locator('#import-textarea')).toHaveValue('file content');
  await expect(page.locator('#import-attachment-token')).toBeEmpty();
  await expect(page.locator('.js-jira-back')).toHaveCount(0);
});
