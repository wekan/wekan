'use strict';

const { test, expect } = require('../fixtures');
const { loginWithToken, navigateInApp } = require('../helpers/auth');

test('Version shows the package and server storage paths to administrators', async ({ page, adminUser }) => {
  await loginWithToken(page, adminUser.id, adminUser.token);
  await navigateInApp(page, '/admin/settings/version');
  const table = page.locator('.info-table');
  await expect(table).toContainText('WRITABLE_PATH');
  const paths = await page.evaluate(() => Meteor.callAsync('getAttachmentStoragePaths'));
  for (const dir of [paths.attachments, paths.avatars]) await expect(table).toContainText(dir);
  if (process.env.WEKAN_TEST_PACKAGE) await expect(table).toContainText(process.env.WEKAN_TEST_PACKAGE);
  if (process.env.WEKAN_TEST_SQLITE) await expect(table).toContainText(process.env.WEKAN_TEST_SQLITE);
});

test('Version does not disclose server paths to members', async ({ loggedInPage: page }) => {
  expect(await page.evaluate(() => Meteor.callAsync('getStatistics'))).toBe(false);
});
