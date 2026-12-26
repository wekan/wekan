'use strict';

const { test, expect } = require('../fixtures');
const db = require('../helpers/db');
const { loginWithToken, navigateInApp } = require('../helpers/auth');
const unzipper = require('unzipper');

test('only site admins can generate, page through and download anonymized problem ZIPs', async ({ page, user, adminUser }) => {
  test.skip(process.env.WEKAN_DISPOSABLE_DB !== '1', 'Fix all requires an isolated disposable database');
  test.setTimeout(90000);
  const marker = db.uid('private-password');
  const orphan = db.uid('orphan');
  const get = (href, token) => page.request.get(new URL(href, page.url()).href,
    { headers: { Authorization: 'Bearer ' + token } });
  const button = kind => page.locator('.js-start-report[data-kind="' + kind + '"]');
  const latest = kind => page.locator('.problem-run').filter({ has: button(kind) }).locator('.js-problem-zip');
  db.insertOne('eventlog', { _id: marker, stream: 'security', at: new Date(), username: marker,
    source: marker, category: marker, ip: '192.0.2.42', message: marker, bleed: 'HistoryIntegrity', count: 87654 });
  db.insertOne('checklistItems', { _id: orphan, checklistId: marker, title: marker });
  try {
    await loginWithToken(page, adminUser.id, adminUser.token);
    await navigateInApp(page, '/admin/problems/summary');
    await expect(button('check')).toBeEnabled();
    const previous = await latest('check').count() ? await latest('check').getAttribute('href') : '';
    await button('check').click();
    await expect(button('check')).toBeEnabled({ timeout: 20000 });
    if (previous) await expect(latest('check')).not.toHaveAttribute('href', previous, { timeout: 20000 });
    await expect(latest('check')).toBeVisible({ timeout: 20000 });
    const href = await latest('check').getAttribute('href');
    expect((await get(href, user.token)).status()).toBe(403);
    const response = await get(href, adminUser.token);
    expect(response.status()).toBe(200);
    const archive = await unzipper.Open.buffer(await response.body());
    const files = {};
    for (const entry of archive.files) {
      const body = (await entry.buffer()).toString();
      expect(body).not.toContain(marker);
      expect(body).not.toContain('192.0.2.42');
      expect(body).not.toContain(adminUser.username);
      files[entry.path] = JSON.parse(body);
    }
    expect(files['events/security.json'].rows).toContainEqual(expect.objectContaining({ kind: 'HistoryIntegrity', count: 87654 }));
    expect(files['manifest.json'].reports.filter(r => r.failed)).toEqual([]);
    expect(files['data-health.json'].checks.length).toBeGreaterThan(30);
    const previousRepair = await latest('repair').count() ? await latest('repair').getAttribute('href') : '';
    await button('repair').click();
    await expect(button('repair')).toBeEnabled({ timeout: 20000 });
    if (previousRepair) await expect(latest('repair')).not.toHaveAttribute('href', previousRepair, { timeout: 20000 });
    await expect(latest('repair')).toBeVisible({ timeout: 20000 });
    expect(db.findOne('checklistItems', { _id: orphan })).toBeTruthy();
    await page.locator('.js-include-removals').check();
    page.once('dialog', dialog => dialog.accept());
    const before = await latest('repair').getAttribute('href');
    await button('repair').click();
    await expect(button('repair')).toBeEnabled({ timeout: 20000 });
    await expect(latest('repair')).not.toHaveAttribute('href', before, { timeout: 20000 });
    expect(db.findOne('checklistItems', { _id: orphan })).toBeFalsy();
    const changes = db.findOne('problemReports', { kind: 'changes', checkId: 'checklist-item-orphan', state: 'ready' });
    expect(changes).toBeTruthy();
    await page.evaluate(id => window.Meteor.callAsync('boardArchiveAction', 'recover', id, true), changes._id);
    await expect.poll(() => db.countDocuments('checklistItems', { _id: orphan })).toBe(1);
    await page.locator('.js-all-problem-logs').click();
    await expect(page).toHaveURL(/admin\/problems\/all-logs/);
    const table = page.locator('.table-page-table');
    await expect(table).toContainText(adminUser.username);
    await expect(table.locator('.js-problem-zip')).toContainText([/Kaikki_korjattu_logit_/]);
    const search = page.locator('.js-table-page-search');
    await search.fill('Kokonaistilanne');
    await search.press('Enter');
    await expect(table).not.toContainText('Kaikki_korjattu_logit_');
    await expect(table).toContainText('Kokonaistilanne_');
    await loginWithToken(page, user.id, user.token);
    expect(await page.evaluate(async () => Promise.all([
      ['problemReportStatus'], ['problemReportPage', 1, ''], ['startProblemReport', 'repair', true],
    ].map(async args => {
      try { await window.Meteor.callAsync(...args); return null; } catch (e) { return e.error; }
    })))).toEqual(Array(3).fill('not-authorized'));
  } finally {
    db.deleteOne('eventlog', { _id: marker });
    db.deleteOne('checklistItems', { _id: orphan });
  }
});

test('private copy backups preserve board IDs, enforce grants, restore both variants and log purge', async ({ page, user, user2, adminUser }) => {
  test.skip(process.env.WEKAN_DISPOSABLE_DB !== '1', 'Uses permanent deletion on a disposable DB');
  test.setTimeout(120000);
  const { boardId, listIds, swimlaneId } = db.seedBoard({ ownerId: user.id, title: 'Private snapshot' });
  const doc = { _id: db.uid('original'), userId: user.id, title: 'Original card', description: 'private text',
    boardId, swimlaneId, listId: listIds[0], type: 'cardType-card', sort: 1, archived: false, customFields: [], labelIds: [] };
  const duplicate = { ...doc, _id: db.uid('copy'), archived: true, _wekanSalgArchiveRun: '20261226T162130Z-1234',
    modifiedAt: new Date(), dateLastActivity: new Date() };
  db.insertMany('cards', [doc, duplicate]);
  const orgId = db.uid('org');
  db.updateOne('boards', { _id: boardId }, { $set: { orgs: [{ orgId, isActive: true }] } });
  db.setUserGroups({ userId: user2.id, orgs: [{ orgId, isAdmin: true }] });
  const call = (name, ...args) => page.evaluate(([n, a]) => window.Meteor.callAsync(n, ...a), [name, args]);
  const wait = async () => {
    await expect.poll(async () => (await call('problemReportStatus')).current?.state,
      { timeout: 25000 }).not.toBe('running');
    const status = (await call('problemReportStatus')).current;
    expect(status, JSON.stringify(status)).toMatchObject({ state: 'completed' });
  };
  const run = async (action, id) => {
    await call('boardArchiveAction', action, id, true);
    await wait();
  };
  await loginWithToken(page, adminUser.id, adminUser.token);
  await navigateInApp(page, '/admin/problems/all-logs');
  await page.locator('.js-archive-board-id').fill(boardId);
  page.once('dialog', dialog => dialog.accept());
  await page.locator('.problem-board-form [type="submit"]').click();
  await expect.poll(async () => (await call('problemReportStatus')).current?.boardId).toBe(boardId);
  await wait();
  const source = (await call('problemReportPage', 1, boardId)).docs[0];
  expect(source.count).toBe(1);
  const url = new URL('/admin-download/problem-logs/' + source._id, page.url()).href;
  await expect(call('problemDownloadGrant', source._id, false)).rejects.toThrow();
  const grant = await call('problemDownloadGrant', source._id, true);
  const response = await page.request.post(url, { form: { grant }, headers: { 'cf-ipcountry': 'FI', 'cf-ipcity': 'Helsinki' } });
  expect(response.status()).toBe(200);
  expect((await page.request.post(url, { form: { grant } })).status()).toBe(401);
  const zip = await unzipper.Open.buffer(await response.body());
  for (const [file, count] of [['with-duplicates.json', 2], ['without-duplicates.json', 1]]) {
    const data = JSON.parse((await zip.files.find(f => f.path === file).buffer()).toString());
    expect(data.cards).toHaveLength(count);
    expect(data._format).toBe('wekan-board-1.0.0');
    expect(data.cards[0].description).toBe('private text');
    expect(data.users.map(u => u.username)).toContain(user.username);
  }
  await page.reload();
  const row = page.locator('.table-page-table tr').filter({ hasText: boardId }).first();
  page.once('dialog', dialog => dialog.dismiss());
  await row.locator('.js-problem-zip').click();
  expect(db.countDocuments('problemReportDownloads', { archiveId: source._id })).toBe(1);
  page.once('dialog', dialog => dialog.accept());
  const download = page.waitForEvent('download');
  await row.locator('.js-problem-zip').click();
  expect((await download).suggestedFilename()).toBe(source.filename);
  await row.locator('.js-view-downloads').click();
  await expect(page.locator('dialog.problem-downloads')).toContainText('Helsinki');
  await expect(page.locator('dialog.problem-downloads')).toContainText('🇫🇮');
  await page.locator('.js-close-downloads').click();
  await loginWithToken(page, user2.id, user2.token);
  const eligible = await call('problemReportPage', 1, boardId);
  expect(eligible.docs.map(row => row._id)).toContain(source._id);
  const orgGrant = await call('problemDownloadGrant', source._id, true);
  expect((await page.request.post(url, { form: { grant: orgGrant } })).status()).toBe(200);
  const revoked = await call('problemDownloadGrant', source._id, true);
  db.setUserGroups({ userId: user2.id, orgs: [{ orgId: db.uid('unrelated'), isAdmin: true }] });
  expect((await page.request.post(url, { form: { grant: revoked } })).status()).toBe(403);
  expect((await call('problemReportPage', 1, boardId)).docs).toHaveLength(0);
  await expect(call('boardArchiveAction', 'remove', source._id, true)).rejects.toThrow();
  await loginWithToken(page, adminUser.id, adminUser.token);
  await run('remove', source._id);
  expect(db.countDocuments('cards', { boardId })).toBe(1);
  db.updateOne('cards', { _id: doc._id }, { $set: { title: 'New work' } });
  await run('with', source._id);
  expect(db.countDocuments('cards', { boardId })).toBe(2);
  expect(db.findOne('cards', { _id: doc._id }).title).toBe(doc.title);
  const undo = (await call('problemReportPage', 1, boardId)).docs[0];
  expect(undo._id).not.toBe(source._id);
  await run('without', source._id);
  expect(db.countDocuments('cards', { boardId })).toBe(1);
  await run('with', undo._id);
  expect(db.findOne('cards', { _id: doc._id }).title).toBe('New work');
  await call('setPermanentDeleteEnabled', false);
  await expect(call('purgeProblemArchives', true)).rejects.toThrow();
  await call('setPermanentDeleteEnabled', true);
  try {
    expect(await call('purgeProblemArchives', true)).toBeGreaterThan(0);
    expect(db.countDocuments('problemArchives.files', {})).toBe(0);
    expect(db.countDocuments('problemArchives.chunks', {})).toBe(0);
    expect(db.findOne('recoveryEvents', { type: 'problem-archives-deleted', done: true, username: adminUser.username }).username).toBe(adminUser.username);
    expect(db.countDocuments('problemReportDownloads', { archiveId: source._id })).toBe(3);
  } finally {
    await call('setPermanentDeleteEnabled', false);
    db.cleanup({ boardIds: [boardId] });
  }
});
