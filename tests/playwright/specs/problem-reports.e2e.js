'use strict';

const { test, expect } = require('../fixtures');
const db = require('../helpers/db');
const { loginWithToken, navigateInApp } = require('../helpers/auth');
const unzipper = require('unzipper');

test('only site admins can generate, page through and download anonymized problem ZIPs', async ({ page, user, adminUser }) => {
  test.skip(process.env.WEKAN_DISPOSABLE_DB !== '1', 'Fix all requires an isolated disposable database');
  test.setTimeout(90000);
  const marker = db.uid('private-password');
  const fs = require('node:fs');
  const attachment = db.uid('attachment');
  const file = process.env.WEKAN_TEST_FILES && require('node:path').join(process.env.WEKAN_TEST_FILES, 'attachments', attachment);
  if (file) fs.writeFileSync(file, 'private bytes', { flag: 'wx' });
  const orphan = db.uid('orphan');
  const { boardId, listIds, swimlaneId } = db.seedBoard({ ownerId: user.id, title: marker });
  const base = { boardId, listId: listIds[0], swimlaneId, archived: false, title: marker,
    type: 'cardType-card', sort: 1, cardNumber: 5, userId: user.id };
  db.insertMany('cards', [{ ...base, _id: marker + 'a' }, { ...base, _id: marker + 'b',
    type: 'cardType-linkedCard', linkedId: marker }, { ...base, archived: true, cardNumber: 8,
    _id: marker + 'c', _wekanSalgArchiveRun: '20261226T162130Z-1234' }]);
  db.insertOne('card_comments', { _id: marker, boardId, cardId: marker, text: marker });
  db.insertOne('checklists', { _id: orphan, boardId, cardId: marker, title: marker });
  db.insertOne('checklistItems', { _id: marker, checklistId: orphan, cardId: marker, title: marker });
  if (file) db.insertOne('attachments', { _id: attachment, name: marker, path: file, size: 13,
    meta: { boardId, cardId: marker }, versions: { original: { path: file, size: 13, storage: 'fs' } } });
  db.insertOne('attachments', { _id: marker, meta: { boardId, cardId: marker } });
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
    expect(files['file-status.json'].samples.some(row => row.metric === 'missing-parent-record')).toBe(true);
    expect(files['current-resources.json'].node.heapLimit).toBeGreaterThan(0);
    expect(files['file-status.json'].state).toMatch(/completed|partial/);
    expect(files['findings/archived-cards.json'].rows.some(r => r.scriptMarked)).toBeTruthy();
    expect(files['findings/card-duplicate-number.json'].rows.some(r => r.cards.length === 2)).toBeTruthy();
    expect(files['data-health.json'].checks.length).toBeGreaterThan(30);
    const previousRepair = await latest('repair').count() ? await latest('repair').getAttribute('href') : '';
    await button('repair').click();
    await expect(button('repair')).toBeEnabled({ timeout: 20000 });
    if (previousRepair) await expect(latest('repair')).not.toHaveAttribute('href', previousRepair, { timeout: 20000 });
    await expect(latest('repair')).toBeVisible({ timeout: 20000 });
    expect(db.findOne('checklistItems', { _id: orphan })).toBeTruthy();
    expect(db.findOne('cards', { _id: marker + 'b' }).cardNumber).toBe(5);
    expect(db.findOne('card_comments', { _id: marker })).toBeTruthy();
    await page.locator('.js-include-removals').check();
    page.once('dialog', dialog => dialog.accept());
    const before = await latest('repair').getAttribute('href');
    await button('repair').click();
    await expect(button('repair')).toBeEnabled({ timeout: 20000 });
    await expect(latest('repair')).not.toHaveAttribute('href', before, { timeout: 20000 });
    expect(db.findOne('checklistItems', { _id: orphan })).toBeFalsy();
    expect(db.findOne('cards', { _id: marker + 'b' })).toMatchObject({ cardNumber: 9, type: 'cardType-card' });
    expect(db.findOne('card_comments', { _id: marker })).toBeFalsy();
    expect(db.findOne('checklists', { _id: orphan })).toBeFalsy();
    expect(db.findOne('checklistItems', { _id: marker })).toBeFalsy();
    expect(db.findOne('attachments', { _id: marker }).deletedAt).toBeFalsy();
    if (file) expect(db.findOne('attachments', { _id: attachment }).deletedAt).toBeTruthy();
    const changes = db.findOne('problemReports', { kind: 'changes', checkId: 'checklist-item-orphan', state: 'ready' });
    expect(changes).toBeTruthy();
    await page.evaluate(id => window.Meteor.callAsync('boardArchiveAction', 'recover', id, true), changes._id);
    await expect.poll(() => db.countDocuments('checklistItems', { _id: orphan })).toBe(1);
    async function recover(checkId, test) {
      const job = db.findOne('problemReports', { kind: 'changes', checkId, state: 'ready' });
      await expect.poll(async () => page.evaluate(async id => {
        try { await window.Meteor.callAsync('boardArchiveAction', 'recover', id, true); return true; }
        catch (e) { return e.error; }
      }, job._id)).toBe(true);
      await expect.poll(test).toBeTruthy();
    }
    await recover('card-duplicate-number', () => db.findOne('cards', { _id: marker + 'b' }).cardNumber === 5);
    await recover('card-link-gone', () => db.findOne('cards', { _id: marker + 'b' }).linkedId === marker);
    await recover('checklist-card-gone', () => db.findOne('checklists', { _id: orphan }));
    expect(db.findOne('checklistItems', { _id: marker })).toBeTruthy();
    if (file) {
      db.deleteOne('attachments', { _id: attachment });
      await recover('attachment-card-gone', () => db.findOne('attachments', { _id: attachment }));
      const restored = db.findOne('attachments', { _id: attachment });
      expect(fs.readFileSync(restored.path, 'utf8')).toBe('private bytes');
      fs.unlinkSync(restored.path);
    }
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
    if (file) fs.unlinkSync(file);
    db.deleteOne('attachments', { _id: attachment });
    db.deleteOne('checklistItems', { _id: marker });
    db.deleteOne('checklists', { _id: orphan });
    db.deleteOne('attachments', { _id: marker });
    db.deleteOne('card_comments', { _id: marker });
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

test('site admin can promote an active member or assign a searched user only to missing admins of one type', async ({ page, user, adminUser }) => {
  test.skip(process.env.WEKAN_DISPOSABLE_DB !== '1', 'Bulk role changes require disposable DB');
  const prefix = db.uid('Missing');
  const ids = ['board', 'template-board', 'template-container'].map(type => {
    const { boardId } = db.seedBoard({ ownerId: user.id, title: prefix + type });
    db.updateOne('boards', { _id: boardId }, { $set: { type, 'members.0.isAdmin': false } });
    return boardId;
  });
  const granted = i => db.findOne('boards', { _id: ids[i] }).members.some(m => m.isAdmin && m.isActive);
  await loginWithToken(page, user.id, user.token);
  expect(await page.evaluate(async id => {
    try { await window.Meteor.callAsync('assignMissingBoardAdmin', 'board', id, null, 'all', true); }
    catch (e) { return e.error; }
  }, user.id)).toBe('not-authorized');
  await loginWithToken(page, adminUser.id, adminUser.token);
  await navigateInApp(page, '/admin/problems/boards-without-admin');
  const panel = page.locator('.missing-board-admins');
  const row = panel.locator('tr').filter({ hasText: prefix + 'board' });
  await expect(row.locator('.js-promote-member')).toHaveAttribute('title', new RegExp(user.username));
  page.once('dialog', d => d.accept());
  await row.locator('.js-promote-member').click();
  await expect.poll(() => granted(0)).toBe(true);
  await panel.locator('.js-board-type').selectOption('template');
  await panel.locator('.js-admin-query').fill(adminUser.username);
  await panel.locator('.js-select-admin').first().click();
  page.once('dialog', d => d.accept());
  await panel.locator('.js-promote-all').click();
  await expect.poll(() => granted(1)).toBe(true);
  expect(granted(2)).toBe(false);
  await panel.locator('.js-board-type').selectOption('templateContainer');
  page.once('dialog', d => d.accept());
  await panel.locator('tr').filter({ hasText: prefix + 'template-container' }).locator('.js-promote-selected').click();
  await expect.poll(() => granted(2)).toBe(true);
});
