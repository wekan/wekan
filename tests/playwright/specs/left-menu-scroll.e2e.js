'use strict';

const { test, expect } = require('../fixtures');
const { loginWithToken, navigateInApp } = require('../helpers/auth');

test('switching panes keeps the position of each long left menu', async ({ page, adminUser }) => {
  await page.setViewportSize({ width: 1280, height: 440 });
  await loginWithToken(page, adminUser.id, adminUser.token);
  const menu = page.locator('.side-menu');
  async function select(id) {
    const item = menu.locator(`[data-id="${id}"]`);
    await item.evaluate(el => el.scrollIntoView({ block: 'center' }));
    const before = await menu.evaluate(el => el.scrollTop);
    expect(before).toBeGreaterThan(0);
    await item.click();
    await expect(menu.locator(`li.active [data-id="${id}"]`)).toBeVisible();
    await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
    expect(await menu.evaluate(el => el.scrollTop)).toBe(before);
  }
  await navigateInApp(page, '/admin/problems/maintenance');
  await select('report-database');
  await select('report-integrity');
  await navigateInApp(page, '/admin/settings/appearance');
  await expect(menu.locator('[data-id="webhook-setting"]')).toBeVisible();
  expect(await menu.evaluate(el => el.scrollTop)).toBe(0);
  await select('webhook-setting');
  await navigateInApp(page, '/admin/people');
  await select('passwordless-setting');
});

test('All Boards keeps its left menu offset across section URLs', async ({ page, user }) => {
  await loginWithToken(page, user.id, user.token);
  await navigateInApp(page, '/');
  // Simulate a long workspace list on a small screen.
  await page.addStyleTag({ content: '.boards-left-menu { max-height: 120px }' });
  const menu = page.locator('.boards-left-menu');
  const archive = menu.locator('[data-type="archive"]');
  await archive.evaluate(el => el.scrollIntoView({ block: 'center' }));
  const before = await menu.evaluate(el => el.scrollTop);
  expect(before).toBeGreaterThan(0);
  await archive.click();
  await expect(menu.locator('li.active [data-type="archive"]')).toBeVisible();
  expect(await menu.evaluate(el => el.scrollTop)).toBe(before);
});
