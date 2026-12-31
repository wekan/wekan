'use strict';

const { test, expect } = require('../fixtures');
const db = require('../helpers/db');
const { loginWithToken, navigateInApp } = require('../helpers/auth');

test('Jira PostgreSQL import is admin-only and imports every listed project', async ({ page, user, adminUser }) => {
  const boardIds = [];
  try {
    await loginWithToken(page, user.id, user.token);
    await navigateInApp(page, '/import/jira');
    await expect(page.locator('.js-jira-postgres')).toHaveCount(0);
    await expect(page.locator('.js-select-import-source[data-source="jirapostgres"]')).toHaveCount(0);
    const denied = await page.evaluate(async () => {
      try {
        await Meteor.callAsync('apiImportList', 'jirapostgres', {});
        return null;
      } catch (error) {
        return error.error;
      }
    });
    expect(denied).toBe('error-notAuthorized');

    await loginWithToken(page, adminUser.id, adminUser.token);
    expect(await page.evaluate(() => Meteor.user()?.isAdmin)).toBe(true);
    await navigateInApp(page, '/import/jira');
    await expect(page.locator('.js-select-import-source[data-source="jirapostgres"]')).toHaveCount(0);
    await page.locator('.js-jira-postgres').check();
    await expect(page.locator('.js-api-import-notice')).toContainText('read-only PostgreSQL');
    await expect(page.locator('.js-api-import-field')).toHaveCount(0);
    await page.locator('.js-api-import-list').click();
    const projects = page.locator('.js-api-import-item option');
    const message = page.locator('.js-api-import-message');
    const configurationNotice = page.getByText(/Configure JIRA_POSTGRESQL_URL/);
    const emptyNotice = page.getByText(/nothing to import/i);
    await expect.poll(async () => (await projects.count()) > 0 || (await message.allTextContents()).some(text => text.length > 0) ||
      await configurationNotice.isVisible() || await emptyNotice.isVisible())
      .toBe(true);
    if (await projects.count() === 0) {
      const text = (await message.allTextContents()).join(' ');
      if (await configurationNotice.isVisible()) {
        test.skip(true, 'Jira PostgreSQL is not configured in this test environment');
      }
      if (await emptyNotice.isVisible() || text?.includes('api-import-nothing') || text?.toLowerCase().includes('nothing to import')) {
        test.skip(true, 'The configured Jira PostgreSQL database has no projects');
      }
    }
    await expect.poll(() => projects.count()).toBeGreaterThan(0);
    const projectCount = await projects.count();
    await page.locator('.js-api-import-select-all').click();
    await page.locator('.js-api-import-projects').click();
    const results = page.locator('.js-import-many-results .import-report-row');
    await expect(results).toHaveCount(projectCount, { timeout: 120_000 });
    await expect(page.locator('.js-import-many-results .is-failed')).toHaveCount(0);
    const boardLinks = page.locator('.js-import-many-results a[href*="/b/"]');
    for (const href of await boardLinks.evaluateAll(links => links.map(link => link.getAttribute('href')))) {
      const match = href.match(/\/b\/([^/]+)/);
      expect(match).not.toBeNull();
      boardIds.push(match[1]);
    }
    expect(boardIds).toHaveLength(projectCount);
    expect(boardIds.reduce((total, boardId) => total + db.countDocuments('cards', { boardId }), 0)).toBeGreaterThan(0);
    const imported = db.findOne('boards', { _id: boardIds[0] });
    expect(imported.jiraProjectIdentity.roles.length).toBeGreaterThan(0);
    await boardLinks.first().click();
    await expect(page.locator('.js-import-report')).toContainText('Jira database imports bypass Jira permissions');
    await page.locator('.js-open-imported-board').click();
    await page.locator('.js-toggle-page-sidebar').click();
    await expect(page.locator('.jira-project-roles').filter({ hasText: imported.jiraProjectIdentity.roles[0].name }).first())
      .toBeVisible();
  } finally {
    db.deleteMany('customFields', { boardIds: { $in: boardIds } });
    db.cleanup({ boardIds });
  }
});

test('one Jira source offers four isolated methods for admins and supports old bookmarks', async ({ page, adminUser }) => {
  await loginWithToken(page, adminUser.id, adminUser.token);
  await navigateInApp(page, '/import/jira');
  await expect(page.locator('.js-select-import-source[data-source^="jira"]')).toHaveCount(1);
  await expect(page.locator('.jira-import-method label')).toHaveText([
    'File', 'Jira Cloud API', 'Jira Data Center 12.0.0 API', 'Jira Data Center 12.0.0 PostgreSQL',
  ]);
  await expect(page.locator('.jira-import-method input:checked')).toHaveCount(0);
  await page.locator('.js-jira-api').check();
  await page.locator('#api-import-token').fill('cloud-test');
  await page.locator('#api-import-username').fill('cloud@example.test');
  await page.locator('.js-jira-dc').check();
  await expect(page.locator('#api-import-token')).toBeEmpty();
  await expect(page.locator('#api-import-username')).toBeEmpty();
  await expect(page.locator('label[for="api-import-username"]')).toContainText('Username');
  await expect(page.locator('label[for="api-import-token"]')).toContainText('Password');
  await page.locator('#api-import-token').fill('dc-test');
  await page.locator('.js-jira-postgres').check();
  await expect(page.locator('.js-api-import-notice')).toContainText('read-only PostgreSQL');
  await expect(page.locator('.js-api-import-field, .js-import-file, .import-attachment-auth')).toHaveCount(0);
  await page.evaluate(() => {
    const call = Meteor.call;
    Meteor.call = function(name, ...args) {
      if (name === 'apiImportList' || name === 'apiImportFetch') {
        if (args[0] !== 'jirapostgres' || Object.keys(args[1]).length) throw new Error('Wrong Jira connection');
        return args.at(-1)(null, name === 'apiImportList' ? [{ id: 'TEST', name: 'Test' }] :
          { issues: [], jiraPostgresExport: true });
      }
      return call.call(this, name, ...args);
    };
  });
  await page.locator('.js-api-import-list').click();
  await page.locator('.js-api-import-item').selectOption('TEST');
  await page.locator('.js-api-import-fetch').click();
  await expect(page.locator('#import-textarea')).toHaveValue(/jiraPostgresExport/);
  await expect(page.locator('.js-import-file, .import-attachment-auth')).toHaveCount(0);
  await page.locator('.js-jira-back').click();
  await expect(page.locator('.js-jira-postgres')).toBeChecked();
  await page.locator('.js-jira-file').check();
  await navigateInApp(page, '/import/jirapostgres');
  await expect(page.locator('.js-jira-postgres')).toBeChecked();
  await expect(page.locator('.js-api-import-notice')).toContainText('read-only PostgreSQL');
});
