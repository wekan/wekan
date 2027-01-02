'use strict';

const { test, expect } = require('../fixtures');
const { navigateInApp } = require('../helpers/auth');

test('News.Lunduke.com offers all stories or one topic without a feed URL', async ({ loggedInPage: page }) => {
  await navigateInApp(page, '/import/lunduke');
  const topic = page.locator('#lunduke-category');
  await expect(topic).toHaveValue('all');
  await expect(topic.locator('option')).toHaveCount(12);
  await expect(page.locator('#rss-url')).toHaveCount(0);
  await topic.selectOption({ label: 'Retro' });
  await expect(topic).toHaveValue('retro');
  await expect(page.locator('.js-rss-import button[type=submit]')).toBeEnabled();
  await navigateInApp(page, '/import/rss');
  await expect(page.locator('#rss-url')).toBeVisible();
  await expect(topic).toHaveCount(0);
});
