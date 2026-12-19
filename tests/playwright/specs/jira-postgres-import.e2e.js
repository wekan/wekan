'use strict';

const { test, expect } = require('../fixtures');
const db = require('../helpers/db');
const { loginWithToken, navigateInApp } = require('../helpers/auth');

test('Jira PostgreSQL import is admin-only and imports every listed project', async ({ page, user, adminUser }) => {
  const boardIds = [];
  try {
    await loginWithToken(page, user.id, user.token);
    await navigateInApp(page, '/import');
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
    await navigateInApp(page, '/import/jirapostgres');
    await expect(page.locator('.js-api-import-notice')).toContainText('read-only PostgreSQL');
    await expect(page.locator('.js-api-import-field')).toHaveCount(0);
    await page.locator('.js-api-import-list').click();
    const projects = page.locator('.js-api-import-item option');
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
