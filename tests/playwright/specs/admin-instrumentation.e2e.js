'use strict';
const { test, expect } = require('../fixtures');
const db = require('../helpers/db');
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
  const link = page.locator('a[href*="export/instrumentation.csv"]');
  const url = new URL(await link.getAttribute('href'), page.url());
  const response = await page.request.get(url.href);
  expect(response.ok()).toBeTruthy();
  const body = await response.text();
  expect(body).toContain('connections opened,connections closed,connections active');
  expect(body).toContain(',DDP,');
  expect(body).toContain(',Method,');
  expect(body).not.toContain(adminUser.id);
  url.searchParams.set('authToken', user.token);
  expect((await page.request.get(url.href)).status()).toBe(403);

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

test('Broken Cards exports the report selection as CSV', async ({ page, adminUser, user }) => {
  const stamp = Date.now();
  const broken = `csv-broken-${stamp}`;
  const healthy = `csv-healthy-${stamp}`;
  const shared = { listId: 'fixture-list', swimlaneId: 'fixture-lane', type: 'cardType-card', createdAt: new Date() };
  db.insertOne('cards', { _id: broken, ...shared, title: 'Broken CSV fixture', description: 'PRIVATE-CARD-BODY' });
  db.insertOne('cards', { _id: healthy, ...shared, boardId: 'fixture-board', title: 'Healthy CSV fixture' });
  try {
    await loginWithToken(page, adminUser.id, adminUser.token);
    await navigateInApp(page, '/admin/problems/broken-cards');
    await expect(page.getByRole('heading', { name: 'Broken Cards' })).toBeVisible();
    const link = page.locator('a[href*="broken-cards.csv"]');
    const url = new URL(await link.getAttribute('href'), page.url());
    const response = await page.request.get(url.href);
    expect(response.ok()).toBeTruthy();
    const content = await response.text();
    expect(content).toContain(`${broken},Broken CSV fixture,,fixture-list,fixture-lane,cardType-card,`);
    expect(content).not.toContain(healthy);
    expect(content).not.toContain('PRIVATE-CARD-BODY');
    url.searchParams.set('authToken', user.token);
    expect((await page.request.get(url.href)).status()).toBe(403);
  } finally {
    db.deleteMany('cards', { _id: { $in: [broken, healthy] } });
  }
});

test('Cards, Files and Rules reports export metadata CSVs', async ({ page, adminUser }) => {
  const id = `problems-export-${Date.now()}`;
  const cases = [
    { report: 'cards', collection: 'cards', document: { title: 'CSV card', boardId: 'board', members: ['member'], description: 'PRIVATE-BODY' },
      expected: `${id},CSV card,board,,,member,` },
    { report: 'files', collection: 'attachments', document: { name: 'CSV%20file.txt', size: 12, type: 'text/plain', meta: { cardId: 'card' }, path: 'PRIVATE-PATH' },
      expected: `${id},CSV file.txt,12,text/plain,,card` },
    { report: 'rules', collection: 'rules', document: { title: 'CSV rule', boardId: 'board', actionId: 'action', triggerId: 'trigger', extraActionIds: ['other'] },
      expected: `${id},CSV rule,board,trigger,action other` },
  ];
  try {
    for (const { collection, document } of cases) db.insertOne(collection, { _id: id, ...document });
    await loginWithToken(page, adminUser.id, adminUser.token);
    for (const { report, expected } of cases) {
      await navigateInApp(page, `/admin/problems/${report}`);
      const link = page.locator(`a[href*="export/${report}.csv"]`);
      const response = await page.request.get(new URL(await link.getAttribute('href'), page.url()).href);
      expect(response.ok()).toBeTruthy();
      const body = await response.text();
      expect(body.split('\r\n')).toContain(expected);
      expect(body).not.toContain('PRIVATE-');
    }
  } finally {
    for (const { collection } of cases) db.deleteMany(collection, { _id: id });
  }
});

test('Impersonation and Webhooks reports export metadata CSVs', async ({ page, adminUser }) => {
  const id = `problems-export-${Date.now()}`;
  const cases = [
    { report: 'impersonation', collection: 'impersonatedUsers',
      document: { adminId: adminUser.id, userId: 'target', reason: 'emergency', note: 'PRIVATE-NOTE' },
      expected: `${id},,${adminUser.id},target,,,emergency` },
    { report: 'webhooks', collection: 'integrations',
      document: { title: 'CSV webhook', boardId: '_global', enabled: false, type: 'outgoing-webhooks',
        activities: ['createCard'], token: 'PRIVATE-TOKEN', url: 'https://example.test/PRIVATE-URL' },
      expected: `${id},CSV webhook,_global,,outgoing-webhooks,no,createCard,` },
  ];
  try {
    for (const { collection, document } of cases) db.insertOne(collection, { _id: id, ...document });
    await loginWithToken(page, adminUser.id, adminUser.token);
    for (const { report, expected } of cases) {
      await navigateInApp(page, `/admin/problems/${report}`);
      const link = page.locator(`a[href*="export/${report}.csv"]`);
      const response = await page.request.get(new URL(await link.getAttribute('href'), page.url()).href);
      expect(response.ok()).toBeTruthy();
      const body = await response.text();
      expect(body.split('\r\n')).toContain(expected);
      expect(body).not.toContain('PRIVATE-');
    }
  } finally {
    for (const { collection } of cases) db.deleteMany(collection, { _id: id });
  }
});
