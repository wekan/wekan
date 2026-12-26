'use strict';
const { test, expect } = require('../fixtures');
const db = require('../helpers/db');
const { loginWithToken, navigateInApp } = require('../helpers/auth');

const csvGet = (page, url, token) => page.request.get(url, {
  headers: { Authorization: `Bearer ${token}` },
});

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
  const response = await csvGet(page, url.href, adminUser.token);
  expect(response.ok()).toBeTruthy();
  const body = await response.text();
  expect(body).toContain('connections opened,connections closed,connections active');
  expect(body).toContain(',DDP,');
  expect(body).toContain(',Method,');
  expect(body).not.toContain(adminUser.id);
  expect((await csvGet(page, url.href, user.token)).status()).toBe(403);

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
  await expect(page.locator('.js-table-page-csv')).toHaveAttribute('href', /speed-events\.csv/);
  await navigateInApp(page, '/admin/problems/summary');
  await expect(page.locator('a[href*="problems-summary.csv"]')).toBeVisible();

  await loginWithToken(page, user.id, user.token);
  const codes = await page.evaluate(async () => {
    const calls = [
      ['historyIntegrityStatus'],
      ['dataHealthDetails', 'board-no-admin', 0],
      ['dataHealthDetails', 'comment-card-gone', 0],
      ['dataHealthPromoteBoardMember', 'missing-board', 'missing-member'],
    ];
    return Promise.all(calls.map(async ([method, ...args]) => {
      try { await window.Meteor.callAsync(method, ...args); return null; }
      catch (error) { return error.error; }
    }));
  });
  expect(codes).toEqual(Array(4).fill('not-authorized'));
});

test('Performance links to Speed and Instrumentation CSV exports', async ({ page, adminUser, user }) => {
  await loginWithToken(page, adminUser.id, adminUser.token);
  await navigateInApp(page, '/admin/problems/performance');
  await expect(page.locator('.admin-pane-title')).toContainText('Performance');
  const headers = {
    'speed-events': 'kind,category,severity',
    instrumentation: 'started at,as of,kind,operation',
  };
  for (const [dataset, header] of Object.entries(headers)) {
    const link = page.locator(`a[data-dataset="${dataset}"]`);
    await expect(link).toBeVisible();
    const url = new URL(await link.getAttribute('href'), page.url());
    const response = await csvGet(page, url.href, adminUser.token);
    expect(response.ok()).toBeTruthy();
    expect(await response.text()).toContain(header);
    expect((await csvGet(page, url.href, user.token)).status()).toBe(403);
  }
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
    const response = await csvGet(page, url.href, adminUser.token);
    expect(response.ok()).toBeTruthy();
    const content = await response.text();
    expect(content).toContain(`${broken},Broken CSV fixture,,fixture-list,fixture-lane,cardType-card,`);
    expect(content).not.toContain(healthy);
    expect(content).not.toContain('PRIVATE-CARD-BODY');
    expect((await csvGet(page, url.href, user.token)).status()).toBe(403);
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
      const response = await csvGet(page, new URL(await link.getAttribute('href'), page.url()).href, adminUser.token);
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
      const response = await csvGet(page, new URL(await link.getAttribute('href'), page.url()).href, adminUser.token);
      expect(response.ok()).toBeTruthy();
      const body = await response.text();
      expect(body.split('\r\n')).toContain(expected);
      expect(body).not.toContain('PRIVATE-');
    }
  } finally {
    for (const { collection } of cases) db.deleteMany(collection, { _id: id });
  }
});

test('Data health CSV exports scan counts and live findings separately', async ({ page, adminUser, user }) => {
  const previous = db.findOne('dataHealth', { _id: 'scan' });
  const at = new Date();
  const boardId = db.uid('csv-health-board');
  const cardIds = [`${boardId}-first`, `${boardId}-second`];
  const missing = `${boardId}-missing`;
  const fixture = { at, durationMs: 25, results: [
    { id: 'card-parent-gone', count: 0 },
    { id: 'card-duplicate-number', count: 2, examples: ['PRIVATE-SAMPLE-ID'] },
    { id: 'board-no-admin', count: 1 },
    { id: 'card-link-gone', count: 2 },
    { id: 'checklist-card-gone', count: 1 },
    { id: 'comment-card-gone', count: 1 },
    { id: 'attachment-card-gone', count: 1 },
  ] };
  try {
    db.insertOne('boards', { _id: boardId, title: 'CSV board', type: 'board',
      members: [{ userId: user.id, isActive: true, isAdmin: false },
        { userId: user.id, isActive: false, isAdmin: true },
        { userId: missing, isActive: true, isAdmin: true }] });
    for (const id of cardIds) db.insertOne('cards', {
      _id: id, boardId, archived: false, cardNumber: 17, title: '=CSV card',
    });
    db.insertOne('checklists', { _id: missing, cardId: missing, boardId, title: 'PRIVATE CHECKLIST' });
    db.insertOne('card_comments', { _id: missing, cardId: missing, boardId, text: 'PRIVATE COMMENT' });
    db.insertOne('attachments', { _id: missing, meta: { cardId: missing, boardId }, name: 'PRIVATE FILE' });
    db.insertOne('attachments', { _id: `${missing}-deleted`, meta: { cardId: missing, boardId }, deletedAt: at });
    db.insertOne('attachments', { _id: `${missing}-live-card`, meta: { cardId: cardIds[0], boardId } });
    db.insertOne('lists', { _id: `${missing}-foreign-list`, boardId: missing });
    db.insertOne('swimlanes', { _id: `${missing}-foreign-lane`, boardId: missing });
    db.insertOne('lists', { _id: `${missing}-bound`, boardId, swimlaneId: missing, sort: Infinity });
    db.insertOne('lists', { _id: `${missing}-foreign-bound`, boardId, swimlaneId: `${missing}-foreign-lane` });
    db.insertOne('cards', { _id: `${missing}-no-archive`, boardId });
    db.updateOne('cards', { _id: cardIds[0] }, { $set: { parentId: missing, listId: missing, swimlaneId: missing } });
    db.updateOne('cards', { _id: cardIds[1] }, { $set: { type: 'cardType-linkedCard', linkedId: missing,
      listId: `${missing}-foreign-list`, swimlaneId: `${missing}-foreign-lane` } });
    db.insertOne('cards', { _id: `${missing}-link`, boardId, type: 'cardType-linkedBoard', linkedId: missing, archived: true });
    db.insertOne('checklistItems', { _id: missing, boardId, cardId: cardIds[0], checklistId: missing, title: 'PRIVATE ITEM' });
    db.insertOne('checklistItems', { _id: `${missing}-orphan`, boardId, cardId: cardIds[0], checklistId: `${missing}-gone` });
    db.insertOne('card_comments', { _id: `${missing}-wrong-board`, cardId: cardIds[0], boardId: missing, text: 'PRIVATE COMMENT' });
    db.insertOne('users', { _id: `${missing}-user-a`, username: `${missing}-user-a`, emails: [{ address: `${missing}@example.invalid` }] });
    db.insertOne('users', { _id: `${missing}-user-b`, username: `${missing}-user-b`, emails: [{ address: `${missing}@EXAMPLE.INVALID` }] });
    db.insertOne('customFields', { _id: `${missing}-field-empty`, boardIds: [] });
    db.insertOne('customFields', { _id: `${missing}-field-deleted`, boardIds: [missing] });
    db.insertOne('customFields', { _id: `${missing}-field-mixed`, boardIds: [missing, boardId] });
    db.updateOne('cards', { _id: cardIds[0] }, { $set: { customFields: [
      { _id: `${missing}-field-deleted`, value: 'PRIVATE FIELD VALUE' },
      { _id: `${missing}-field-mixed`, value: 'VALID FIELD VALUE' },
    ] } });
    if (previous) db.updateOne('dataHealth', { _id: 'scan' }, { $set: fixture });
    else db.insertOne('dataHealth', { _id: 'scan', ...fixture });
    await loginWithToken(page, adminUser.id, adminUser.token);
    await navigateInApp(page, '/admin/problems/summary');
    const link = page.locator('.js-data-health-csv');
    const url = new URL(await link.getAttribute('href'), page.url());
    const csv = await csvGet(page, url.href, adminUser.token);
    expect(csv.status()).toBe(200);
    const body = await csv.text();
    expect(body).toContain(`${at.toISOString()},25,card-parent-gone,0`);
    expect(body).toContain(`${at.toISOString()},25,card-duplicate-number,2`);
    expect(body).not.toContain('PRIVATE-SAMPLE-ID');
    expect((await csvGet(page, url.href, user.token)).status()).toBe(403);
    for (const id of ['comment-card-gone', 'attachment-card-gone', 'checklist-card-gone', 'card-link-gone']) {
      await page.locator(`.js-health-details[data-check="${id}"]`).click();
      const list = page.locator('.admin-health-details');
      await expect(list).toContainText(missing);
      await expect(list).toContainText('CSV board');
      await expect(list).not.toContainText(/PRIVATE|wrong-board|live-card|-deleted/);
      if (id === 'card-link-gone') {
        await expect(list.locator(`a[href*="${cardIds[1]}"]`)).toBeVisible();
        await expect(list.locator(`a[href*="${missing}-link"]`)).toBeVisible();
      }
      const detail = page.locator(`.js-data-health-detail-csv[href*="data-health-${id}.csv"]`);
      const href = new URL(await detail.getAttribute('href'), page.url()).href;
      const response = await csvGet(page, href, adminUser.token);
      expect(response.status()).toBe(200);
      const rows = (await response.text()).trim().split('\r\n').slice(1);
      expect(rows.some(row => row.includes(missing))).toBeTruthy();
      expect(rows.every(row => row.startsWith(id + ','))).toBeTruthy();
      expect((await csvGet(page, href, user.token)).status()).toBe(403);
    }
    const findings = page.locator('.js-data-health-finding-csv');
    await findings.locator('summary').click();
    const findingLink = name => findings.locator(`a[data-dataset="data-health-${name}"]`);
    const orphansLink = findingLink('orphan-records');
    await expect(orphansLink).toBeVisible();
    const orphansUrl = new URL(await orphansLink.getAttribute('href'), page.url());
    const orphans = await csvGet(page, orphansUrl.href, adminUser.token);
    expect(orphans.status()).toBe(200);
    const orphanCsv = await orphans.text();
    for (const id of ['checklist-card-gone', 'comment-card-gone', 'attachment-card-gone']) {
      expect(orphanCsv).toContain(`${id},${missing},${missing},${boardId}`);
    }
    expect(orphanCsv).not.toMatch(/PRIVATE (CHECKLIST|COMMENT|FILE)/);
    expect(orphanCsv).toContain(`comment-wrong-board,${missing}-wrong-board,${cardIds[0]},${missing},${boardId}`);
    expect(orphanCsv).not.toContain(`${missing}-deleted`);
    expect(orphanCsv).not.toContain(`${missing}-live-card`);
    expect((await csvGet(page, orphansUrl.href, user.token)).status()).toBe(403);
    const referenceLink = findingLink('broken-references');
    const referenceUrl = new URL(await referenceLink.getAttribute('href'), page.url());
    const references = await csvGet(page, referenceUrl.href, adminUser.token);
    expect(references.status()).toBe(200);
    const referenceCsv = await references.text();
    expect(referenceCsv).toContain(`card-parent-gone,${cardIds[0]},${cardIds[0]},${boardId},card,${missing}`);
    expect(referenceCsv).toContain(`card-link-gone,${cardIds[1]},${cardIds[1]},${boardId},card,${missing}`);
    expect(referenceCsv).toContain(`card-link-gone,${missing}-link,${missing}-link,${boardId},board,${missing}`);
    expect(referenceCsv).toContain(`checklist-item-other-card,${missing},${cardIds[0]},${boardId},checklist,${missing},${missing}`);
    expect(referenceCsv).not.toContain('PRIVATE ITEM');
    expect(referenceCsv).toContain(`checklist-item-orphan,${missing}-orphan,${cardIds[0]},${boardId},checklist,${missing}-gone,`);
    expect((await csvGet(page, referenceUrl.href, user.token)).status()).toBe(403);
    const placementLink = findingLink('card-placement');
    const placementUrl = new URL(await placementLink.getAttribute('href'), page.url());
    const placement = await csvGet(page, placementUrl.href, adminUser.token);
    expect(placement.status()).toBe(200);
    const placementCsv = await placement.text();
    for (const kind of ['list', 'swimlane']) {
      expect(placementCsv).toContain(`card-missing-${kind},${cardIds[0]},${boardId},${missing},${missing},`);
      expect(placementCsv).toContain(`card-foreign-${kind},${cardIds[1]},${boardId},${missing}-foreign-list,${missing}-foreign-lane,${missing}`);
    }
    expect(placementCsv).not.toContain('=CSV card');
    expect((await csvGet(page, placementUrl.href, user.token)).status()).toBe(403);
    const membershipLink = findingLink('board-membership');
    const membershipUrl = new URL(await membershipLink.getAttribute('href'), page.url());
    const membership = await csvGet(page, membershipUrl.href, adminUser.token);
    expect(membership.status()).toBe(200);
    const membershipCsv = await membership.text();
    expect(membershipCsv).toContain(`board-duplicate-member,${boardId},${user.id},2,1,0`);
    expect(membershipCsv).toContain(`board-ghost-member,${boardId},${missing},1,1,1`);
    expect(membershipCsv).not.toContain(user.email);
    expect((await csvGet(page, membershipUrl.href, user.token)).status()).toBe(403);
    const fieldLink = findingLink('custom-fields');
    const fieldUrl = new URL(await fieldLink.getAttribute('href'), page.url());
    const fields = await csvGet(page, fieldUrl.href, adminUser.token);
    expect(fields.status()).toBe(200);
    const fieldCsv = await fields.text();
    expect(fieldCsv).toContain(`customfield-no-board,${missing}-field-empty,,`);
    expect(fieldCsv).toContain(`customfield-boards-deleted,${missing}-field-deleted,${missing},`);
    expect(fieldCsv).toContain(`customfield-dead-board,${missing}-field-mixed,${missing},`);
    expect(fieldCsv).toContain(`card-dead-field-values,${missing}-field-deleted,${boardId},${cardIds[0]}`);
    expect(fieldCsv).not.toContain(`card-dead-field-values,${missing}-field-mixed`);
    expect(fieldCsv).not.toMatch(/PRIVATE FIELD VALUE|VALID FIELD VALUE/);
    expect((await csvGet(page, fieldUrl.href, user.token)).status()).toBe(403);
    const structureLink = findingLink('board-structure');
    const structureUrl = new URL(await structureLink.getAttribute('href'), page.url());
    const structure = await csvGet(page, structureUrl.href, adminUser.token);
    expect(structure.status()).toBe(200);
    const structureCsv = await structure.text();
    expect(structureCsv).toContain(`swimlane-no-board,swimlane,${missing}-foreign-lane,${missing}`);
    expect(structureCsv).toContain(`list-no-board,list,${missing}-foreign-list,${missing}`);
    expect(structureCsv).toContain(`list-missing-swimlane,list,${missing}-bound,${boardId},${missing},`);
    expect(structureCsv).toContain(`list-foreign-swimlane,list,${missing}-foreign-bound,${boardId},${missing}-foreign-lane,${missing}`);
    expect(structureCsv).toContain(`sort-not-a-number,list,${missing}-bound,${boardId}`);
    expect(structureCsv).toContain(`card-no-archived-flag,card,${missing}-no-archive,${boardId}`);
    expect((await csvGet(page, structureUrl.href, user.token)).status()).toBe(403);
    const emailLink = findingLink('duplicate-email');
    const emailUrl = new URL(await emailLink.getAttribute('href'), page.url());
    const emails = await csvGet(page, emailUrl.href, adminUser.token);
    expect(emails.status()).toBe(200);
    const emailCsv = await emails.text();
    expect(emailCsv).toMatch(new RegExp(`${missing}-user-[ab],${missing}-user-[ab]`));
    expect(emailCsv.toLowerCase()).not.toContain(`${missing}@example.invalid`);
    expect((await csvGet(page, emailUrl.href, user.token)).status()).toBe(403);
    for (const [dataset, expected] of [
      ['board-no-admin', [`${boardId},CSV board`]],
      ['card-duplicate-number', cardIds.map(id => `${boardId},CSV board,17,${id},'=CSV card`)],
    ]) {
      await page.locator(`.js-health-details[data-check="${dataset}"]`).click();
      const list = page.locator('.admin-health-details');
      await expect(list).toContainText(boardId);
      if (dataset === 'card-duplicate-number') {
        for (const id of cardIds) await expect(list).toContainText(id);
      } else {
        await expect(list.locator(`option[value="${user.id}"]`)).toHaveCount(1);
      }
      const detail = page.locator(`.js-data-health-detail-csv[href*="data-health-${dataset}.csv"]`);
      const detailUrl = new URL(await detail.getAttribute('href'), page.url());
      const result = await csvGet(page, detailUrl.href, adminUser.token);
      expect(result.ok()).toBeTruthy();
      const lines = (await result.text()).split('\r\n');
      for (const row of expected) expect(lines).toContain(row);
      expect((await csvGet(page, detailUrl.href, user.token)).status()).toBe(403);
    }
  } finally {
    db.deleteMany('attachments', { 'meta.boardId': boardId });
    db.deleteOne('card_comments', { _id: missing });
    db.deleteOne('checklists', { _id: missing });
    db.deleteOne('checklistItems', { _id: missing });
    db.deleteOne('checklistItems', { _id: `${missing}-orphan` });
    db.deleteOne('card_comments', { _id: `${missing}-wrong-board` });
    db.deleteMany('users', { _id: { $in: [`${missing}-user-a`, `${missing}-user-b`] } });
    db.deleteMany('customFields', { _id: { $in: ['empty', 'deleted', 'mixed'].map(kind => `${missing}-field-${kind}`) } });
    db.deleteOne('lists', { _id: `${missing}-foreign-list` });
    db.deleteMany('lists', { _id: { $in: [`${missing}-bound`, `${missing}-foreign-bound`] } });
    db.deleteOne('swimlanes', { _id: `${missing}-foreign-lane` });
    db.deleteMany('cards', { boardId });
    db.deleteOne('boards', { _id: boardId });
    if (!previous) db.deleteOne('dataHealth', { _id: 'scan' });
    else {
      const set = {}, unset = {};
      for (const key of Object.keys(fixture)) {
        if (Object.hasOwn(previous, key)) set[key] = previous[key];
        else unset[key] = '';
      }
      db.updateOne('dataHealth', { _id: 'scan' }, {
        ...(Object.keys(set).length ? { $set: set } : {}),
        ...(Object.keys(unset).length ? { $unset: unset } : {}),
      });
    }
  }
});

test('Sign-in refusals CSV summarizes counts without account names or addresses', async ({ page, adminUser, user }) => {
  const id = db.uid('csv-refusal');
  const now = new Date();
  try {
    for (const [suffix, count] of [['first', 5], ['second', 7]]) {
      db.insertOne('eventlog', { _id: `${id}-${suffix}`, stream: 'security', source: 'login:bad-password',
        username: 'PRIVATE-REFUSAL-NAME', ip: '192.0.2.11', firstAt: now, at: now, count });
    }
    await loginWithToken(page, adminUser.id, adminUser.token);
    await navigateInApp(page, '/admin/problems/summary');
    const url = new URL(await page.locator('.js-login-refusals-csv').getAttribute('href'), page.url());
    const csv = await csvGet(page, url.href, adminUser.token);
    expect(csv.ok()).toBeTruthy();
    const body = await csv.text();
    const row = body.split('\r\n').find(line => line.startsWith('bad-password,'));
    expect(Number(row.split(',')[1])).toBeGreaterThanOrEqual(12);
    expect(body).not.toContain('PRIVATE-REFUSAL-NAME');
    expect(body).not.toContain('192.0.2.11');
    expect((await csvGet(page, url.href, user.token)).status()).toBe(403);
  } finally { db.deleteMany('eventlog', { _id: { $in: [`${id}-first`, `${id}-second`] } }); }
});

test('Backup history exports run metadata as CSV', async ({ page, adminUser, user }) => {
  const id = db.uid('csv-backup');
  const startedAt = new Date(Date.now() - 25 * 3600000);
  db.insertOne('backupRuns', { _id: id, startedAt, status: 'running', trigger: 'scheduled', storage: 'filesystem',
    host: 'PRIVATE-BACKUP-HOST', file: 'PRIVATE-BACKUP-PATH', error: 'PRIVATE-BACKUP-ERROR' });
  try {
    await loginWithToken(page, adminUser.id, adminUser.token);
    await navigateInApp(page, '/admin/problems/backup');
    const link = page.locator('.js-backup-runs-csv');
    const url = new URL(await link.getAttribute('href'), page.url());
    const response = await csvGet(page, url.href, adminUser.token);
    expect(response.ok()).toBeTruthy();
    const body = await response.text();
    expect(body).toContain(`${id},${startedAt.toISOString()},,scheduled,,filesystem,failed,,`);
    expect(body).not.toContain('PRIVATE-BACKUP');
    expect((await csvGet(page, url.href, user.token)).status()).toBe(403);
  } finally { db.deleteOne('backupRuns', { _id: id }); }
});

test('API usage exports counts grouped by endpoint as CSV', async ({ page, adminUser, user }) => {
  const id = db.uid('api-usage-csv');
  const endpoint = 'GET /api/csv-test/:boardId';
  const firstAt = new Date(Date.now() - 10000);
  const at = new Date();
  try {
    db.insertOne('eventlog', { _id: `${id}-a`, stream: 'api', api: endpoint, username: 'PRIVATE-API-USER',
      count: 5, firstAt, at: firstAt, ip: '203.0.113.201', detail: 'PRIVATE-API-DETAIL' });
    db.insertOne('eventlog', { _id: `${id}-b`, stream: 'api', api: endpoint, username: 'PRIVATE-API-USER-TWO',
      count: 7, firstAt: at, at });
    await loginWithToken(page, adminUser.id, adminUser.token);
    await navigateInApp(page, '/admin/problems/api');
    const link = page.locator('a[href*="api-usage.csv"]');
    const url = new URL(await link.getAttribute('href'), page.url());
    const response = await csvGet(page, url.href, adminUser.token);
    expect(response.ok()).toBeTruthy();
    const body = await response.text();
    expect(body).toContain(`${endpoint},12,${firstAt.toISOString()},${at.toISOString()}`);
    expect(body).not.toContain('PRIVATE-API-USER');
    expect((await csvGet(page, url.href, user.token)).status()).toBe(403);
    const detailLink = page.locator('a[data-dataset="api-usage-details"]');
    await expect(detailLink).toBeVisible();
    const detailUrl = new URL(await detailLink.getAttribute('href'), page.url());
    const details = await csvGet(page, detailUrl.href, adminUser.token);
    expect(details.ok()).toBeTruthy();
    const detailCsv = await details.text();
    expect(detailCsv).toContain(`PRIVATE-API-USER,${endpoint},5,${firstAt.toISOString()},${firstAt.toISOString()},203.0.113.201`);
    expect(detailCsv).not.toContain('PRIVATE-API-DETAIL');
    expect((await csvGet(page, detailUrl.href, user.token)).status()).toBe(403);
  } finally { db.deleteMany('eventlog', { _id: { $in: [`${id}-a`, `${id}-b`] } }); }
});

test('Security CSV summary groups findings without account or address details', async ({ page, adminUser, user }) => {
  const id = db.uid('security-summary-csv');
  const at = new Date();
  try {
    for (const [suffix, count] of [['first', 4], ['second', 6]]) {
      db.insertOne('eventlog', { _id: `${id}-${suffix}`, stream: 'security', bleed: 'HistoryIntegrity',
        category: id, severity: 'low', firstAt: at, at, count, source: 'fixture',
        detail: 'PRIVATE-SECURITY-DETAIL', username: 'PRIVATE-SECURITY-USER', ip: '203.0.113.199' });
    }
    await loginWithToken(page, adminUser.id, adminUser.token);
    await navigateInApp(page, '/admin/problems/security-report');
    await expect(page.locator('a[data-dataset="security"]')).toBeVisible();
    const link = page.locator('a[data-dataset="security-events"]');
    await expect(link).toBeVisible();
    const url = new URL(await link.getAttribute('href'), page.url());
    const response = await csvGet(page, url.href, adminUser.token);
    expect(response.ok()).toBeTruthy();
    const body = await response.text();
    expect(body).toContain(`HistoryIntegrity,${id},low,2,10,${at.toISOString()},${at.toISOString()}`);
    expect(body).not.toMatch(/PRIVATE-SECURITY|203\.0\.113\.199/);
    expect((await csvGet(page, url.href, user.token)).status()).toBe(403);
  } finally {
    db.deleteMany('eventlog', { _id: { $in: [`${id}-first`, `${id}-second`] } });
  }
});

test('Speed CSV groups slow requests by kind and category', async ({ page, adminUser, user }) => {
  const id = db.uid('speed-csv');
  const at = new Date();
  const category = 'test-csv-speed';
  try {
    for (const [suffix, bleed, count] of [['legacy', 'SlowBleed', 5], ['current', 'SlowRequest', 7]]) {
      db.insertOne('eventlog', { _id: `${id}-${suffix}`, stream: 'speed', bleed, category,
        severity: 'low', firstAt: at, at, count, source: 'http', detail: 'PRIVATE-SPEED-DETAIL' });
    }
    await loginWithToken(page, adminUser.id, adminUser.token);
    await navigateInApp(page, '/admin/problems/speed');
    const link = page.locator('a[href*="speed-events.csv"]');
    const url = new URL(await link.getAttribute('href'), page.url());
    const response = await csvGet(page, url.href, adminUser.token);
    expect(response.ok()).toBeTruthy();
    const body = await response.text();
    expect(body).toContain(`SlowRequest,${category},low,2,12,${at.toISOString()},${at.toISOString()}`);
    expect(body).not.toContain('PRIVATE-SPEED-DETAIL');
    expect((await csvGet(page, url.href, user.token)).status()).toBe(403);
  } finally { db.deleteMany('eventlog', { _id: { $in: [`${id}-legacy`, `${id}-current`] } }); }
});

test('Resource and email reports export event breakdowns as CSVs', async ({ page, adminUser, user }) => {
  const id = db.uid('event-breakdown');
  const at = new Date();
  const reports = [
    { pane: 'cpu', stream: 'cpu', kind: 'CpuHigh' },
    { pane: 'ram', stream: 'ram', kind: 'RamHigh' },
    { pane: 'disk', stream: 'disk', kind: 'DiskHigh' },
    { pane: 'database', stream: 'database', kind: 'DatabaseError' },
    { pane: 'integrity', stream: 'integrity', kind: 'FileChanged' },
    { pane: 'tests', stream: 'tests', kind: 'TestFailed' },
    { pane: 'mail', stream: 'mail', kind: 'MailRefused' },
  ];
  try {
    for (const { stream, kind } of reports) db.insertOne('eventlog', {
      _id: `${id}-${stream}`, stream, bleed: kind, category: 'csv-fixture', severity: 'warning',
      firstAt: at, at, count: 3, detail: 'PRIVATE-EVENT-DETAIL',
    });
    await loginWithToken(page, adminUser.id, adminUser.token);
    for (const { pane, stream, kind } of reports) {
      await navigateInApp(page, `/admin/problems/${pane}`);
      const link = page.locator(`a[href*="${stream}-events.csv"]`);
      const response = await csvGet(page, new URL(await link.getAttribute('href'), page.url()).href, adminUser.token);
      expect(response.ok()).toBeTruthy();
      const body = await response.text();
      expect(body).toContain(`${kind},csv-fixture,warning,1,3,${at.toISOString()},${at.toISOString()}`);
      expect(body).not.toContain('PRIVATE-EVENT-DETAIL');
      if (['cpu', 'ram', 'disk'].includes(stream)) {
        const snapshotLink = page.locator(`a[data-dataset="${stream}-current"]`);
        await expect(snapshotLink).toBeVisible();
        const url = new URL(await snapshotLink.getAttribute('href'), page.url());
        const snapshot = await csvGet(page, url.href, adminUser.token);
        expect(snapshot.status()).toBe(200);
        const [header, firstRow] = (await snapshot.text()).trim().split('\r\n');
        expect(header).toContain({ cpu: 'exported at,CPU percent,cores', ram: 'exported at,RAM percent,RAM used bytes',
          disk: 'exported at,path,roles,used percent' }[stream]);
        if (stream !== 'disk' || firstRow) expect(firstRow).toMatch(/^\d{4}-\d{2}-\d{2}T/);
        expect((await csvGet(page, url.href, user.token)).status()).toBe(403);
      }
    }
  } finally { db.deleteMany('eventlog', { _id: { $in: reports.map(({ stream }) => `${id}-${stream}`) } }); }
});
