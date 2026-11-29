'use strict';
const { test, expect } = require('../fixtures');
const { loginWithToken, navigateInApp } = require('../helpers/auth');

test('admin can view live Meteor instrumentation while a regular user cannot', async ({ page, adminUser, user }) => {
  await loginWithToken(page, adminUser.id, adminUser.token);
  await navigateInApp(page, '/admin/problems/instrumentation');
  await expect(page.locator('.admin-pane-title')).toContainText('Instrumentation');
  await expect(page.locator('.table-page-table thead')).toContainText('Method or publication');
  await expect(page.locator('.table-page-status')).toContainText('DDP connections');

  const snapshot = await page.evaluate(() => window.Meteor.callAsync('getInstrumentationReport'));
  expect(snapshot.connections.opened).toBeGreaterThan(0);
  expect(snapshot.operations.some(row => row.kind === 'Method')).toBe(true);
  expect(JSON.stringify(snapshot)).not.toContain(adminUser.id);

  await loginWithToken(page, user.id, user.token);
  const denied = await page.evaluate(async () => {
    try { await window.Meteor.callAsync('getInstrumentationReport'); return null; }
    catch (error) { return error.error; }
  });
  expect(denied).toBe('not-authorized');
});

test('Problems exposes history status and aggregate CSVs to site administrators', async ({ page, adminUser, user }) => {
  await loginWithToken(page, adminUser.id, adminUser.token);
  await navigateInApp(page, '/admin/problems/security-report');
  const history = page.locator('.admin-problem-item').filter({ has: page.getByRole('heading', { name: 'History' }) });
  await expect(history.getByText('Last Run', { exact: false })).toBeVisible();
  await expect(history.getByRole('link', { name: 'Export CSV' })).toHaveAttribute('href', /history-integrity\.csv/);
  await navigateInApp(page, '/admin/problems/speed');
  await expect(page.locator('.js-table-page-csv')).toHaveAttribute('href', /problems-speed\.csv/);
  await navigateInApp(page, '/admin/problems/summary');
  await expect(page.getByRole('link', { name: 'Export CSV' })).toHaveAttribute('href', /problems-summary\.csv/);

  await loginWithToken(page, user.id, user.token);
  const codes = await page.evaluate(async () => {
    const calls = [
      ['historyIntegrityStatus'],
      ['dataHealthDetails', 'board-no-admin', 0],
      ['dataHealthPromoteBoardMember', 'missing-board', 'missing-member'],
    ];
    return Promise.all(calls.map(async ([method, ...args]) => {
      try { await window.Meteor.callAsync(method, ...args); return null; }
      catch (error) { return error.error; }
    }));
  });
  expect(codes).toEqual(['not-authorized', 'not-authorized', 'not-authorized']);
});
