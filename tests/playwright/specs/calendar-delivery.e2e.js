'use strict';

const { test, expect } = require('../fixtures');
const db = require('../helpers/db');
const { loginWithToken, navigateInApp } = require('../helpers/auth');

const call = (page, ...args) => page.evaluate(args => Meteor.callAsync(...args), args);
const denied = (page, ...args) => page.evaluate(args =>
  Meteor.callAsync(...args).then(() => 'ok', e => e.error), args);

async function download(page) {
  const [file] = await Promise.all([
    page.waitForEvent('download', { timeout: 8000 }),
    page.locator('.js-calendar-download').click(),
  ]);
  return require('fs').readFileSync(await file.path(), 'utf8');
}

test('calendar files, scoped subscriptions and revocation', async ({ boardPage: page, board }) => {
  const target = { scope: 'board', boardId: board.boardId };
  const now = new Date();
  const card = db.findOne('cards', { boardId: board.boardId });
  db.updateOne('cards', { _id: card._id }, { $set: { dueAt: now, title: 'Calendar sample' } });
  await page.locator('.js-toggle-board-view').first().click();
  await page.locator('.pop-over .js-open-calendar-mode-view').click();
  await page.locator('.js-calendar-mode-range[data-range=day]').click();
  expect(await download(page)).toContain('Calendar sample');
  const range = [new Date(+now - 86400000), new Date(+now + 86400000)];
  for (const [format, header] of Object.entries({ pdf: '%PDF', xlsx: 'PK', vcs: 'BEGIN:VCALENDAR\r\nVERSION:1.0', ics: 'BEGIN:VCALENDAR\r\nVERSION:2.0' })) {
    const data = await call(page, 'calendarDownload', target, ...range, format, null);
    expect(Buffer.from(data, 'base64').toString().startsWith(header)).toBe(true);
  }
  expect(await denied(page, 'createCalendarSubscription', { scope: 'problems', boardId: '' }, '', false)).toBe('not-authorized');
  expect(await denied(page, 'transferPermissions')).toBe('not-authorized');
  await page.locator('.js-calendar-feed').click();
  await page.locator('.js-create-feed').click();
  const url = await page.locator('.calendar-feed-settings input[readonly]').inputValue();
  const response = await page.request.get(url);
  expect(response.status()).toBe(200);
  expect(await response.text()).toContain('Calendar sample');
  await page.locator('.js-revoke-feed').first().click();
  await expect(page.locator('.js-revoke-feed')).toHaveCount(0);
  expect((await page.request.get(url)).status()).toBe(401);
  const blocked = await call(page, 'createCalendarSubscription', target, '192.0.2.1', false);
  expect((await page.request.get(blocked.url)).status()).toBe(401);
  const auth = await call(page, 'createCalendarSubscription', target, '', true);
  expect((await page.request.get(auth.url)).status()).toBe(401);
  const authorization = 'Basic ' + Buffer.from(auth.username + ':' + auth.password).toString('base64');
  expect((await page.request.get(auth.url, { headers: { authorization } })).status()).toBe(200);
  for (const feed of await call(page, 'calendarSubscriptions')) await call(page, 'revokeCalendarSubscription', feed._id);
});

test('security tabs retain drafts and server policy applies to existing feeds', async ({ page, adminUser }) => {
  await loginWithToken(page, adminUser.id, adminUser.token);
  await navigateInApp(page, '/admin/settings/security');
  await page.locator('[data-tab=r-import-export]').click();
  const rule = page.locator('.transfer-rule[data-key=feed]');
  await rule.locator('select').selectOption('users');
  await rule.locator('input').fill('draft');
  await page.locator('[data-tab=cloud-allowed-addresses]').click();
  await expect(rule).toBeHidden();
  await page.locator('[data-tab=r-import-export]').click();
  await expect(rule.locator('input')).toHaveValue('draft');
  const feed = await call(page, 'createCalendarSubscription', { scope: 'problems', boardId: '' }, '', false);
  try {
    expect((await page.request.get(feed.url)).status()).toBe(200);
    await rule.locator('select').selectOption('none');
    await rule.locator('button').click();
    await expect(rule.locator('[role=status]')).toHaveText('Saved.');
    expect((await page.request.get(feed.url)).status()).toBe(401);
    await navigateInApp(page, '/admin/problems/calendar');
    const text = await download(page);
    expect(text).toContain('calendar-feed');
    expect(text).toContain(adminUser.username);
    await page.locator('.js-view[data-view=day]').click();
    await page.locator('.problem-toolbar .js-date').fill('2020-01-01');
    await page.locator('.problem-toolbar .js-date').blur();
    await expect(page.locator('.problem-toolbar strong')).toContainText('2020-01-01');
    expect(await download(page)).not.toContain('calendar-feed');
  } finally {
    await call(page, 'saveTransferPermission', 'feed', 'all', '');
    await call(page, 'revokeCalendarSubscription', feed.url.split('/').pop().split('.')[0]);
  }
});

for (const view of ['cal', 'multiboard-cal']) {
  test(view + ' downloads the visible period', async ({ boardPage: page, board }) => {
    const card = db.findOne('cards', { boardId: board.boardId });
    db.updateOne('cards', { _id: card._id }, { $set: { dueAt: new Date(), title: 'Board calendar sample' } });
    await page.locator('.js-toggle-board-view').first().click();
    await page.locator('.pop-over .js-open-' + view + '-view').click();
    await expect(page.locator('.fc')).toBeVisible();
    expect(await download(page)).toContain('Board calendar sample');
    await page.locator('.fc-next-button').click();
    expect(await download(page)).not.toContain('Board calendar sample');
  });
}

test('named permissions, ICS imports and their calendar history', async ({ boardPage: page, board, user, adminUser }) => {
  const { boardId } = board;
  const { listId, swimlaneId } = db.findOne('cards', { boardId });
  const ics = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'BEGIN:VEVENT', 'UID:check@local',
    'DTSTART:20270102T110000Z', 'SUMMARY:Import sample', 'END:VEVENT', 'END:VCALENDAR', ''].join('\r\n');
  const args = ['importIcsToBoard', boardId, listId, swimlaneId, ics];
  await loginWithToken(page, adminUser.id, adminUser.token);
  try {
    expect(await denied(page, 'saveTransferPermission', 'calendarImport', 'users', 'missing_' + user.id)).toBe('user-not-found');
    await call(page, 'saveTransferPermission', 'calendarImport', 'admins', '');
    await loginWithToken(page, user.id, user.token);
    expect(await denied(page, ...args)).toBe('not-authorized');
    await loginWithToken(page, adminUser.id, adminUser.token);
    await call(page, 'saveTransferPermission', 'calendarImport', 'users', user.username);
    await loginWithToken(page, user.id, user.token);
    expect((await call(page, ...args)).created).toBe(1);
    await loginWithToken(page, adminUser.id, adminUser.token);
    const today = new Date().toISOString().slice(0, 10);
    const { events } = await call(page, 'problemsCalendar', today, 'day', 0);
    expect(events.some(row => row.stream === 'import' && row.detail.includes(user.username)
      && row.detail.includes(boardId) && row.detail.includes('import-ics'))).toBe(true);
  } finally {
    await loginWithToken(page, adminUser.id, adminUser.token);
    await call(page, 'saveTransferPermission', 'calendarImport', 'all', '');
  }
});

test('each long pane has working section controls', async ({ page, adminUser }) => {
  await loginWithToken(page, adminUser.id, adminUser.token);
  for (const [path, key] of [['settings/features', 'card-field-visibility'],
    ['settings/appearance', 'settings-group-logo'], ['people/email', 'email-templates-title']]) {
    await navigateInApp(page, '/admin/' + path);
    const tab = page.locator('[data-tab="' + key + '"]');
    await tab.click();
    await expect(tab).toHaveAttribute('aria-pressed', 'true');
    await expect(page.locator('[data-section="' + key + '"]')).toBeVisible();
    await expect(page.locator('li.admin-section-hidden').first()).toBeHidden();
    await page.locator('[data-tab=problems-filter-all]').click();
    await expect(page.locator('li.admin-section-hidden')).toHaveCount(0);
  }
});
