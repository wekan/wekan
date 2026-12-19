const http = require('node:http');
const { test, expect } = require('../fixtures');
const { listenReachable } = require('../helpers/reachable-server.cjs');
const db = require('../helpers/db');
const { loginWithToken, openBoard } = require('../helpers/auth');
const call = (page, name, ...args) => page.evaluate(async ({ name, args }) => {
  try { return await Meteor.callAsync(name, ...args); }
  catch (error) { throw new Error(error.reason || error.message); }
}, { name, args });
let server, base, fields, openProjectFields, openProjectCostSummary;
let openProjectAgenda;
const agendaPath = '/api/v3/work_packages/14/meeting_agenda_items';
const costsPath = '/api/v3/work_packages/14/summarized_costs_by_type';
const costFixtureBase = '/openproject';
test.beforeAll(async () => {
  server = http.createServer((req, res) => {
    if (req.url === costFixtureBase + agendaPath && openProjectAgenda !== undefined) {
      res.writeHead(openProjectAgenda ? 200 : 403, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify(openProjectAgenda || {}));
      return;
    }
    if (req.url === costFixtureBase + costsPath) {
      res.writeHead(openProjectCostSummary ? 200 : 403, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify(openProjectCostSummary || {}));
      return;
    }
    res.writeHead(200, { 'Content-Type': 'application/json' });
    const workPackages = '/api/v3/projects/time/work_packages?';
    if (req.url.startsWith(workPackages) || req.url.startsWith(costFixtureBase + workPackages)) {
      res.end(JSON.stringify({ total: 1, _embedded: { elements: [{ id: 14, subject: 'Planned work', ...openProjectFields }] } }));
      return;
    }
    res.end(JSON.stringify({ startAt: 0, total: 1, issues: [{ key: 'TIME-1', fields: { summary: 'Time estimates', security: null, ...fields } }] }));
  });
  // Where WeKan can reach it, in Docker on macOS too (helpers/reachable-server.cjs).
  base = await listenReachable(server);
});
test.afterAll(async () => { await new Promise(resolve => server.close(resolve)); });

test('Jira original and remaining hours sync together and review local edits in the popup', async ({ page, user, board }) => {
  const listId = board.listIds[0], ids = ['original', 'remaining'].map(key => `${listId}-${key}`);
  for (const [index, key] of ['original', 'remaining'].entries()) db.insertOne('customFields', {
    _id: ids[index], boardIds: [board.boardId], type: 'number', name: `Jira ${key} hours`, settings: { jiraTimeField: key },
  });
  try {
    await loginWithToken(page, user.id, user.token); await openBoard(page, board.boardId, board.slug);
    const config = { type: 'jira', url: base, projectKey: 'TIME', token: 'local-test-token' };
    await call(page, 'setListSyncSource', listId, config);
    await page.evaluate(list => {
      Popup.close(); Popup.open('listSync', { dataContext: list })({ currentTarget: document.body,
        target: document.body, preventDefault() {}, stopPropagation() {} });
    }, db.findOne('lists', { _id: listId }));
    await page.locator('.js-toggle-sync-field[data-field="originalEstimate"]').click();
    await page.locator('.js-toggle-sync-field[data-field="remainingEstimate"]').click();
    await expect(page.locator('.js-pop-over')).toContainText('Exactly one matching field');
    await page.locator('.js-list-sync-save').click();
    await expect.poll(() => db.findOne('lists', { _id: listId }).syncSource.fields).toContain('remainingEstimate');
    fields = { timetracking: { originalEstimateSeconds: 7200, remainingEstimateSeconds: 0 } };
    const preview = await call(page, 'previewListSync', listId);
    expect(preview.error).toBeFalsy(); expect(preview.preview.items[0].fields).toContain('originalEstimate');
    await page.locator('.js-list-sync-now').click();
    await expect.poll(() => db.findOne('cards', { listId, syncExternalId: 'TIME-1' })?.customFields).toEqual([
      { _id: ids[0], value: 2 }, { _id: ids[1], value: 0 },
    ]);
    // The card is written before that sync lets go of the list's reservation
    // (server/lib/syncLease.js releases it last); a sync asked for in between
    // is refused as busy, rightly. The next one waits for it to finish.
    await expect.poll(() => db.findOne('listSyncLeases', { _id: listId })).toBeFalsy();
    const card = db.findOne('cards', { listId, syncExternalId: 'TIME-1' });
    fields = { timetracking: { originalEstimateSeconds: 10800, remainingEstimateSeconds: 3600 } };
    expect((await call(page, 'syncListNow', listId)).error).toBeFalsy();
    expect(db.findOne('cards', { _id: card._id }).customFields).toEqual([{ _id: ids[0], value: 3 }, { _id: ids[1], value: 1 }]);
    db.updateOne('cards', { _id: card._id }, { $set: { customFields: [
      { _id: ids[0], value: 3 }, { _id: ids[1], value: 7 }, { _id: 'other', value: false },
    ] } });
    fields = { timetracking: { originalEstimateSeconds: 10800, remainingEstimateSeconds: 7200 } };
    await page.locator('.js-list-sync-now').click();
    const conflict = page.locator('.list-sync-conflict').filter({ hasText: 'Remaining time estimate' });
    await expect(conflict).toBeVisible();
    await conflict.locator('[data-choice="source"]').click();
    await expect.poll(() => db.findOne('cards', { _id: card._id }).customFields).toContainEqual({ _id: ids[1], value: 2 });
    await expect.poll(() => db.findOne('listSyncLeases', { _id: listId })).toBeFalsy();
    fields = { timetracking: { originalEstimateSeconds: null, remainingEstimateSeconds: 0 } };
    expect((await call(page, 'syncListNow', listId)).error).toBeFalsy();
    expect(db.findOne('cards', { _id: card._id }).customFields).toEqual([{ _id: ids[1], value: 0 }, { _id: 'other', value: false }]);
    expect(db.findOne('cards', { _id: card._id }).syncLastSource.originalEstimate).toBeNull();
    fields = {};
    expect((await call(page, 'syncListNow', listId)).error).toBeFalsy();
    expect(db.findOne('cards', { _id: card._id }).customFields).toContainEqual({ _id: ids[1], value: 0 });
    fields = { timeestimate: 1800, timeoriginalestimate: 3600 };
    expect((await call(page, 'syncListNow', listId)).error).toBeFalsy();
    expect(db.findOne('cards', { _id: card._id }).customFields).toContainEqual({ _id: ids[1], value: 0.5 });
    const before = db.findOne('cards', { _id: card._id }).customFields;
    fields = { timeestimate: '3600' };
    expect((await call(page, 'syncListNow', listId)).error).toBeTruthy();
    expect(db.findOne('cards', { _id: card._id }).customFields).toEqual(before);
    db.updateOne('customFields', { _id: ids[1] }, { $set: { type: 'text' } });
    expect((await call(page, 'syncListNow', listId)).error).toContain('exactly one');
    expect(db.findOne('cards', { _id: card._id }).customFields).toEqual(before);
  } finally { db.deleteMany('customFields', { _id: { $in: ids } }); }
});

test('time estimate settings reject missing, foreign and ambiguous mappings', async ({ page, user, board }) => {
  const listId = board.listIds[0], id = db.uid('time-field');
  await loginWithToken(page, user.id, user.token);
  const config = { type: 'jira', url: base, projectKey: 'TIME', token: 'local-test-token', fields: ['originalEstimate'] };
  await expect(call(page, 'setListSyncSource', listId, config)).rejects.toThrow('exactly one');
  db.insertOne('customFields', { _id: id, boardIds: ['foreign-board'], type: 'number', name: 'Foreign', settings: { jiraTimeField: 'original' } });
  try {
    await expect(call(page, 'setListSyncSource', listId, config)).rejects.toThrow('exactly one');
    db.updateOne('customFields', { _id: id }, { $set: { boardIds: [board.boardId] } });
    await call(page, 'setListSyncSource', listId, config);
    db.insertOne('customFields', { _id: `${id}-duplicate`, boardIds: [board.boardId], type: 'number', name: 'Duplicate', settings: { jiraTimeField: 'original' } });
    await expect(call(page, 'setListSyncSource', listId, config)).rejects.toThrow('exactly one');
    expect((await call(page, 'syncListNow', listId)).error).toContain('exactly one');
  } finally { db.deleteMany('customFields', { _id: { $in: [id, `${id}-duplicate`] } }); }
});

test('OpenProject syncs estimated and remaining work in hours', async ({ page, user, board }) => {
  const listId = board.listIds[0], ids = ['estimate', 'remaining'].map(key => `${listId}-${key}`);
  for (const [index, name] of ['Estimated time (hours)', 'Remaining time (hours)'].entries()) {
    db.insertOne('customFields', { _id: ids[index], boardIds: [board.boardId], type: 'number', name });
  }
  db.updateOne('boards', { _id: board.boardId }, { $set: { syncEffectsEnabled: true } });
  try {
    await loginWithToken(page, user.id, user.token);
    await openBoard(page, board.boardId, board.slug);
    const config = { type: 'openproject', url: base, projectKey: 'time', token: 'local-test-token' };
    await call(page, 'setListSyncSource', listId, config);
    await page.evaluate(list => {
      Popup.close(); Popup.open('listSync', { dataContext: list })({ currentTarget: document.body,
        target: document.body, preventDefault() {}, stopPropagation() {} });
    }, db.findOne('lists', { _id: listId }));
    await page.locator('.js-toggle-sync-field[data-field="originalEstimate"]').click();
    await page.locator('.js-toggle-sync-field[data-field="remainingEstimate"]').click();
    await page.locator('.js-list-sync-save').click();
    await expect.poll(() => db.findOne('lists', { _id: listId }).syncSource.fields).toContain('remainingEstimate');
    const card = () => db.findOne('cards', { listId, syncExternalId: '14' });
    openProjectFields = { estimatedTime: 'PT2H30M', remainingTime: 'PT0S' };
    expect((await call(page, 'previewListSync', listId)).preview.items[0].fields)
      .toEqual(expect.arrayContaining(['originalEstimate', 'remainingEstimate']));
    expect(await call(page, 'syncListNow', listId)).toMatchObject({ created: 1, durable: true });
    expect(card().customFields).toEqual([{ _id: ids[0], value: 2.5 }, { _id: ids[1], value: 0 }]);
    openProjectFields = { remainingTime: 'PT45M' };
    expect(await call(page, 'syncListNow', listId)).toMatchObject({ updated: 1, durable: true });
    expect(card().customFields).toEqual([{ _id: ids[0], value: 2.5 }, { _id: ids[1], value: 0.75 }]);
    openProjectFields = { estimatedTime: null, remainingTime: 'PTNotValid' };
    expect(await call(page, 'syncListNow', listId)).toMatchObject({ error: expect.stringContaining('ISO 8601') });
    expect(card().customFields).toEqual([{ _id: ids[0], value: 2.5 }, { _id: ids[1], value: 0.75 }]);
    openProjectFields = { estimatedTime: null };
    expect(await call(page, 'syncListNow', listId)).toMatchObject({ updated: 1, durable: true });
    expect(card().customFields).toEqual([{ _id: ids[1], value: 0.75 }]);
  } finally {
    openProjectFields = undefined;
    db.deleteMany('customFields', { _id: { $in: ids } });
    db.deleteMany('listSyncCredentials', { listId });
  }
});

test('OpenProject syncs percentage progress into a numeric board field', async ({ page, user, board }) => {
  const listId = board.listIds[0], id = `${listId}-progress`;
  db.insertOne('customFields', { _id: id, boardIds: [board.boardId], type: 'number', name: 'Progress (%)' });
  db.updateOne('boards', { _id: board.boardId }, { $set: { syncEffectsEnabled: true } });
  try {
    await loginWithToken(page, user.id, user.token);
    await openBoard(page, board.boardId, board.slug);
    const config = { type: 'openproject', url: base, projectKey: 'time', token: 'local-test-token' };
    await call(page, 'setListSyncSource', listId, config);
    await page.evaluate(list => {
      Popup.close(); Popup.open('listSync', { dataContext: list })({ currentTarget: document.body,
        target: document.body, preventDefault() {}, stopPropagation() {} });
    }, db.findOne('lists', { _id: listId }));
    await page.locator('.js-toggle-sync-field[data-field="progress"]').click();
    await page.locator('.js-list-sync-save').click();
    await expect.poll(() => db.findOne('lists', { _id: listId }).syncSource.fields).toContain('progress');
    const card = () => db.findOne('cards', { listId, syncExternalId: '14' });
    openProjectFields = { percentageDone: 0 };
    expect((await call(page, 'previewListSync', listId)).preview.items[0].fields).toContain('progress');
    expect(await call(page, 'syncListNow', listId)).toMatchObject({ created: 1, durable: true });
    expect(card().customFields).toContainEqual({ _id: id, value: 0 });
    openProjectFields = { percentageDone: 75 };
    expect(await call(page, 'syncListNow', listId)).toMatchObject({ updated: 1, durable: true });
    expect(card().customFields).toContainEqual({ _id: id, value: 75 });
    openProjectFields = {};
    expect(await call(page, 'syncListNow', listId)).toMatchObject({ updated: 0 });
    expect(card().customFields).toContainEqual({ _id: id, value: 75 });
    openProjectFields = { percentageDone: null };
    expect(await call(page, 'syncListNow', listId)).toMatchObject({ updated: 1, durable: true });
    expect(card().customFields || []).toEqual([]);
  } finally {
    openProjectFields = undefined;
    db.deleteOne('customFields', { _id: id });
    db.deleteMany('listSyncCredentials', { listId });
  }
});

test('OpenProject syncs story points into a chosen board field', async ({ page, user, board }) => {
  const listId = board.listIds[0], id = `${listId}-points`;
  db.insertOne('customFields', { _id: id, boardIds: [board.boardId], type: 'number', name: 'Story points' });
  db.updateOne('boards', { _id: board.boardId }, { $set: { syncEffectsEnabled: true } });
  try {
    await loginWithToken(page, user.id, user.token);
    await openBoard(page, board.boardId, board.slug);
    const config = { type: 'openproject', url: base, projectKey: 'time', token: 'local-test-token' };
    await call(page, 'setListSyncSource', listId, config);
    await page.evaluate(list => {
      Popup.close(); Popup.open('listSync', { dataContext: list })({ currentTarget: document.body,
        target: document.body, preventDefault() {}, stopPropagation() {} });
    }, db.findOne('lists', { _id: listId }));
    await page.locator('.js-toggle-sync-field[data-field="estimate"]').click();
    await page.locator('.js-list-sync-estimate-field').selectOption(id);
    await page.locator('.js-list-sync-save').click();
    await expect.poll(() => db.findOne('lists', { _id: listId }).syncSource.estimateCustomFieldId).toBe(id);
    const card = () => db.findOne('cards', { listId, syncExternalId: '14' });
    openProjectFields = { storyPoints: 0 };
    expect((await call(page, 'previewListSync', listId)).preview.items[0].fields).toContain('estimate');
    expect(await call(page, 'syncListNow', listId)).toMatchObject({ created: 1, durable: true });
    expect(card().customFields).toContainEqual({ _id: id, value: 0 });
    openProjectFields = { storyPoints: 8 };
    expect(await call(page, 'syncListNow', listId)).toMatchObject({ updated: 1, durable: true });
    expect(card().customFields).toContainEqual({ _id: id, value: 8 });
    openProjectFields = {};
    expect(await call(page, 'syncListNow', listId)).toMatchObject({ updated: 0 });
    expect(card().customFields).toContainEqual({ _id: id, value: 8 });
    openProjectFields = { storyPoints: null };
    expect(await call(page, 'syncListNow', listId)).toMatchObject({ updated: 1, durable: true });
    expect(card().customFields || []).toEqual([]);
  } finally {
    openProjectFields = undefined;
    db.deleteOne('customFields', { _id: id });
    db.deleteMany('listSyncCredentials', { listId });
  }
});

test('OpenProject syncs descendant totals and dates into board fields', async ({ page, request, user, board }) => {
  const listId = board.listIds[0];
  const names = {
    derivedEstimatedTime: 'Total estimated time (hours)',
    derivedRemainingTime: 'Total remaining time (hours)',
    derivedPercentageDone: 'Total progress (%)',
    derivedStartDate: 'Derived start date',
    derivedDueDate: 'Derived due date',
  };
  const ids = Object.fromEntries(Object.keys(names).map(field => [field, `${listId}-${field}`]));
  for (const [field, name] of Object.entries(names)) {
    db.insertOne('customFields', { _id: ids[field], boardIds: [board.boardId], type: field.endsWith('Date') ? 'date' : 'number', name });
  }
  db.updateOne('boards', { _id: board.boardId }, { $set: { syncEffectsEnabled: true } });
  try {
    await loginWithToken(page, user.id, user.token);
    await openBoard(page, board.boardId, board.slug);
    const config = { type: 'openproject', url: base, projectKey: 'time', token: 'local-test-token' };
    await call(page, 'setListSyncSource', listId, config);
    await page.evaluate(list => {
      Popup.close(); Popup.open('listSync', { dataContext: list })({ currentTarget: document.body,
        target: document.body, preventDefault() {}, stopPropagation() {} });
    }, db.findOne('lists', { _id: listId }));
    for (const [field, name] of Object.entries(names)) {
      const choice = page.locator(`.js-toggle-sync-field[data-field="${field}"]`);
      await expect(choice).toHaveText(name);
      await choice.click();
    }
    await page.locator('.js-list-sync-save').click();
    await expect.poll(() => db.findOne('lists', { _id: listId }).syncSource.fields)
      .toEqual(expect.arrayContaining(Object.keys(names)));

    openProjectFields = { derivedEstimatedTime: 'PT5H30M', derivedRemainingTime: 'PT0S', derivedPercentageDone: 100,
      derivedStartDate: '2028-02-29', derivedDueDate: '2028-03-02' };
    const preview = await call(page, 'previewListSync', listId);
    expect(preview.error, 'Sync preview error').toBeUndefined();
    expect(preview.preview.items[0].fields).toEqual(expect.arrayContaining(Object.keys(names)));
    expect(await call(page, 'syncListNow', listId)).toMatchObject({ created: 1, durable: true });
    const values = () => db.findOne('cards', { listId, syncExternalId: '14' }).customFields;
    expect(values()).toEqual(expect.arrayContaining([
      { _id: ids.derivedEstimatedTime, value: 5.5 },
      { _id: ids.derivedRemainingTime, value: 0 },
      { _id: ids.derivedPercentageDone, value: 100 },
      { _id: ids.derivedStartDate, value: '2028-02-29T00:00:00.000Z' },
      { _id: ids.derivedDueDate, value: '2028-03-02T00:00:00.000Z' },
    ]));

    openProjectFields = { derivedRemainingTime: null, derivedPercentageDone: 75, derivedDueDate: null };
    expect(await call(page, 'syncListNow', listId)).toMatchObject({ updated: 1, durable: true });
    expect(values()).toHaveLength(3);
    expect(values()).toEqual(expect.arrayContaining([
      { _id: ids.derivedEstimatedTime, value: 5.5 },
      { _id: ids.derivedPercentageDone, value: 75 },
      { _id: ids.derivedStartDate, value: '2028-02-29T00:00:00.000Z' },
    ]));
    const response = await request.get(`/api/boards/${board.boardId}/export/openproject?fields=custom-fields&authToken=${encodeURIComponent(user.token)}`);
    expect(response.status(), response.ok() ? undefined : await response.text()).toBe(200);
    const exported = await response.json();
    const card = db.findOne('cards', { listId, syncExternalId: '14' });
    expect(exported._embedded.elements.find(item => item.subject === card.title)).toMatchObject({
      derivedRemainingTime: null, derivedDueDate: null, derivedPercentageDone: 75, derivedStartDate: '2028-02-29',
    });
  } finally {
    openProjectFields = undefined;
    db.deleteMany('customFields', { _id: { $in: Object.values(ids) } });
    db.deleteMany('listSyncCredentials', { listId });
  }
});

test('OpenProject cost summaries survive denied reads and clear on a complete empty report', async ({ page, request, user, board }) => {
  const listId = board.listIds[0], fieldId = db.uid('cost-summary');
  const costs = { overallCosts: '16,50 €', laborCosts: '12,00 €', materialCosts: '4,50 €' };
  const totalNames = { overallCosts: 'OpenProject overall costs', laborCosts: 'OpenProject labor costs',
    materialCosts: 'OpenProject unit costs' };
  const costIds = Object.fromEntries(Object.keys(costs).map(key => [key, db.uid(key)]));
  for (const [key, name] of Object.entries(totalNames)) db.insertOne('customFields', {
    _id: costIds[key], boardIds: [board.boardId], type: 'text', name,
  });
  const sourceRow = { _type: 'AggregatedCostEntry', spentUnits: 1.25,
    _links: { costType: { href: '/api/v3/cost_types/8', title: 'Travel' } } };
  const report = elements => ({ _type: 'Collection', total: elements.length, count: elements.length,
    _embedded: { elements: elements.map(row => ({ ...row, _links: {
      costType: { ...row._links.costType, href: costFixtureBase + row._links.costType.href },
    } })) }, _links: { self: { href: costFixtureBase + costsPath } } });
  db.insertOne('customFields', { _id: fieldId, boardIds: [board.boardId], type: 'text',
    name: 'OpenProject summarized costs by type' });
  openProjectFields = { ...costs, _links: { costsByType: { href: costFixtureBase + costsPath } } };
  openProjectCostSummary = report([sourceRow]);
  try {
    await loginWithToken(page, user.id, user.token);
    await openBoard(page, board.boardId, board.slug);
    await call(page, 'setListSyncSource', listId, { type: 'openproject', url: base + costFixtureBase, projectKey: 'time',
      token: 'local-test-token', fields: ['title', 'costSummaryRecords', ...Object.keys(costs)] });
    expect((await call(page, 'syncListNow', listId)).error).toBeFalsy();
    const card = db.findOne('cards', { listId, syncExternalId: '14' });
    const saved = () => db.findOne('cards', { _id: card._id }).customFields.find(item => item._id === fieldId).value;
    expect(JSON.parse(saved())).toEqual([sourceRow]);
    expect(card.syncLastSource.costSummaryRecords).toBe(saved());
    expect(card.syncLastSource).toMatchObject(costs);
    const savedTotals = () => Object.fromEntries(Object.entries(costIds).map(([field, id]) => [
      field, db.findOne('cards', { _id: card._id }).customFields.find(item => item._id === id)?.value,
    ]));
    expect(savedTotals()).toEqual(costs);

    const response = await request.get(`/api/boards/${board.boardId}/export/openproject?fields=custom-fields&authToken=${encodeURIComponent(user.token)}`);
    expect(response.ok()).toBe(true);
    const exported = (await response.json())._embedded.elements.find(item => item.subject === 'Planned work');
    expect(JSON.parse(exported.costSummaryRecords)).toEqual([sourceRow]);
    expect(exported).toMatchObject(costs);

    delete openProjectFields.overallCosts;
    openProjectFields.laborCosts = '0,00 €';
    openProjectFields.materialCosts = null;
    openProjectCostSummary = undefined;
    expect((await call(page, 'syncListNow', listId)).error).toBeFalsy();
    expect(JSON.parse(saved())).toEqual([sourceRow]);
    expect(savedTotals()).toEqual({ ...costs, laborCosts: '0,00 €' });
    openProjectCostSummary = report([]);
    expect((await call(page, 'syncListNow', listId)).error).toBeFalsy();
    expect(saved()).toBe('[]');
  } finally {
    openProjectFields = undefined;
    openProjectCostSummary = undefined;
    db.deleteMany('customFields', { _id: { $in: [fieldId, ...Object.values(costIds)] } });
  }
});

test('OpenProject meeting agenda records sync and export from the same work package', async ({ page, request, user, board }) => {
  const listId = board.listIds[0], fieldId = db.uid('meeting-agenda');
  const row = { _type: 'MeetingAgendaItem', id: 7, itemType: 'work_package', title: 'Planning',
    _links: { self: { href: '/api/v3/meeting_agenda_items/7' },
      meeting: { href: '/api/v3/meetings/3' }, workPackage: { href: '/api/v3/work_packages/14' } } };
  const report = rows => ({ _type: 'Collection', total: rows.length, count: rows.length,
    _links: { self: { href: costFixtureBase + agendaPath } }, _embedded: { elements: rows } });
  db.insertOne('customFields', { _id: fieldId, boardIds: [board.boardId], type: 'text',
    name: 'OpenProject meeting agenda items' });
  openProjectFields = { _links: { meetings: { href: costFixtureBase + '/work_packages/14/tabs/meetings' } } };
  openProjectAgenda = report([row]);
  try {
    await loginWithToken(page, user.id, user.token);
    await openBoard(page, board.boardId, board.slug);
    await call(page, 'setListSyncSource', listId, { type: 'openproject', url: base + costFixtureBase, projectKey: 'time',
      token: 'local-test-token', fields: ['title', 'meetingAgendaRecords'] });
    expect((await call(page, 'syncListNow', listId)).error).toBeFalsy();
    const card = db.findOne('cards', { listId, syncExternalId: '14' });
    const saved = () => db.findOne('cards', { _id: card._id }).customFields.find(item => item._id === fieldId).value;
    expect(JSON.parse(saved())).toEqual([row]);
    expect(card.syncLastSource.meetingAgendaRecords).toBe(saved());
    const response = await request.get(`/api/boards/${board.boardId}/export/openproject?fields=custom-fields&authToken=${encodeURIComponent(user.token)}`);
    expect(response.ok()).toBe(true);
    const exported = (await response.json())._embedded.elements.find(item => item.subject === 'Planned work');
    expect(JSON.parse(exported.meetingAgendaRecords)).toEqual([row]);
    openProjectAgenda = null;
    expect((await call(page, 'syncListNow', listId)).error).toBeFalsy();
    expect(JSON.parse(saved())).toEqual([row]);
    openProjectAgenda = report([]);
    expect((await call(page, 'syncListNow', listId)).error).toBeFalsy();
    expect(saved()).toBe('[]');
  } finally {
    openProjectFields = undefined;
    openProjectAgenda = undefined;
    db.deleteMany('customFields', { _id: fieldId });
  }
});

test('OpenProject calculated-field recovery removes only the corrected error', async ({ page, user, board }) => {
  const listId = board.listIds[0], fieldId = db.uid('openproject-objects');
  const errors = [{ code: 'ERROR_MATHEMATICAL', message: 'Cannot calculate' }];
  const other = { amount: 12, unit: 'EUR' };
  db.insertOne('customFields', { _id: fieldId, boardIds: [board.boardId], type: 'text',
    name: 'OpenProject source custom field objects' });
  openProjectFields = { customField7: null, customField7Errors: errors, customField8: other };
  try {
    await loginWithToken(page, user.id, user.token);
    await openBoard(page, board.boardId, board.slug);
    await call(page, 'setListSyncSource', listId, { type: 'openproject', url: base, projectKey: 'time',
      token: 'local-test-token', fields: ['title', 'customFieldObjects'] });
    expect((await call(page, 'syncListNow', listId)).error).toBeFalsy();
    const card = db.findOne('cards', { listId, syncExternalId: '14' });
    const readCard = () => db.findOne('cards', { _id: card._id });
    const saved = () => JSON.parse(readCard().customFields.find(item => item._id === fieldId).value);
    expect(saved()).toEqual({ customField7Errors: errors, customField8: other });

    openProjectFields = { customField7: null };
    expect((await call(page, 'syncListNow', listId)).error).toBeFalsy();
    expect(saved()).toEqual({ customField7Errors: errors, customField8: other });

    openProjectFields = { customField7: 0 };
    expect((await call(page, 'syncListNow', listId)).error).toBeFalsy();
    expect(saved()).toEqual({ customField8: other });
    expect(JSON.parse(readCard().syncLastSource.customFieldObjects)).toEqual({ customField8: other });
  } finally {
    openProjectFields = undefined;
    db.deleteMany('customFields', { _id: fieldId });
  }
});

test('OpenProject typed custom-field arrays survive List Sync and JSON export', async ({ page, request, user, board }) => {
  const listId = board.listIds[0], fieldId = db.uid('openproject-typed-array');
  const first = [0, false, null, '0', 'false', 1.25, true];
  const updated = [null, false, 0, -2.5, '0', true];
  const other = { amount: 12, unit: 'EUR' };
  db.insertOne('customFields', { _id: fieldId, boardIds: [board.boardId], type: 'text',
    name: 'OpenProject source custom field objects' });
  openProjectFields = { customField8: first, customField9: other };
  try {
    await loginWithToken(page, user.id, user.token);
    await openBoard(page, board.boardId, board.slug);
    await call(page, 'setListSyncSource', listId, { type: 'openproject', url: base, projectKey: 'time',
      token: 'local-test-token', fields: ['title', 'customFieldObjects'] });
    await page.evaluate(list => {
      Popup.close(); Popup.open('listSync', { dataContext: list })({ currentTarget: document.body,
        target: document.body, preventDefault() {}, stopPropagation() {} });
    }, db.findOne('lists', { _id: listId }));
    const card = () => db.findOne('cards', { listId, syncExternalId: '14' });
    const saved = () => {
      const value = card()?.customFields?.find(item => item._id === fieldId)?.value;
      return value === undefined ? undefined : JSON.parse(value);
    };
    const sync = async expected => {
      await page.locator('.js-list-sync-now').click();
      await expect.poll(saved).toEqual(expected);
      await expect.poll(() => db.findOne('listSyncLeases', { _id: listId })).toBeFalsy();
    };
    await sync({ customField8: first, customField9: other });
    expect(JSON.parse(card().syncLastSource.customFieldObjects)).toEqual({ customField8: first, customField9: other });

    openProjectFields = { customField8: updated };
    await sync({ customField8: updated, customField9: other });
    const response = await request.get(`/api/boards/${board.boardId}/export/openproject?fields=custom-fields&authToken=${encodeURIComponent(user.token)}`);
    expect(response.ok()).toBe(true);
    const exported = (await response.json())._embedded.elements.find(item => item.subject === 'Planned work');
    expect(JSON.parse(exported.customFieldObjects)).toEqual({ customField8: updated, customField9: other });

    openProjectFields = { customField8: [] };
    await sync({ customField9: other });
    expect(JSON.parse(card().syncLastSource.customFieldObjects)).toEqual({ customField9: other });
  } finally {
    openProjectFields = undefined;
    db.deleteMany('customFields', { _id: fieldId });
    db.deleteMany('listSyncCredentials', { listId });
  }
});

test('real OpenProject work package changes sync through the list popup', async ({ page, user, board }) => {
  const { WEKAN_LIVE_OPENPROJECT_URL: url, WEKAN_LIVE_OPENPROJECT_TOKEN: token,
    WEKAN_LIVE_OPENPROJECT_PROJECT: project, WEKAN_LIVE_OPENPROJECT_UI_WORK_PACKAGE: workPackage } = process.env;
  test.skip(!workPackage, 'Set the live OpenProject UI test variables.');
  expect(url && token && /^[1-9]\d*$/.test(project || '') && /^[1-9]\d*$/.test(workPackage || ''),
    'Set the URL, token, numeric project and numeric scratch work package ID.').toBeTruthy();
  test.setTimeout(180000);
  const listId = board.listIds[0];
  const endpoint = `${url.replace(/\/+$/, '')}/api/v3/work_packages/${workPackage}`;
  const headers = { Authorization: `Basic ${Buffer.from(`apikey:${token}`).toString('base64')}`,
    'Content-Type': 'application/json' };
  const read = async () => {
    const response = await fetch(endpoint, { headers, redirect: 'error', signal: AbortSignal.timeout(30000) });
    if (!response.ok) throw new Error(`OpenProject work package read failed: HTTP ${response.status}`);
    return response.json();
  };
  const update = async (lockVersion, subject) => {
    const response = await fetch(endpoint, { method: 'PATCH', headers, redirect: 'error', signal: AbortSignal.timeout(30000),
      body: JSON.stringify({ lockVersion, subject }) });
    if (!response.ok) throw new Error(`OpenProject work package update failed: HTTP ${response.status}`);
  };
  const original = await read();
  expect(new URL(original._links.project.href, url).pathname)
    .toBe(new URL(`${url.replace(/\/+$/, '')}/api/v3/projects/${project}`).pathname);
  const projectResponse = await fetch(`${url.replace(/\/+$/, '')}/api/v3/projects/${project}/work_packages?pageSize=1`,
    { headers, redirect: 'error', signal: AbortSignal.timeout(30000) });
  if (!projectResponse.ok) throw new Error(`OpenProject project read failed: HTTP ${projectResponse.status}`);
  expect((await projectResponse.json()).total, 'Use a scratch project with one work package.').toBe(1);
  const changedTitle = `${original.subject} WeKan UI sync`;
  let changed = false;
  try {
    db.updateOne('boards', { _id: board.boardId }, { $set: { syncEffectsEnabled: true } });
    await loginWithToken(page, user.id, user.token);
    await openBoard(page, board.boardId, board.slug);
    await call(page, 'setListSyncSource', listId, { type: 'openproject', url, projectKey: project,
      token, fields: ['title'] });
    await page.evaluate(list => {
      Popup.close(); Popup.open('listSync', { dataContext: list })({ currentTarget: document.body,
        target: document.body, preventDefault() {}, stopPropagation() {} });
    }, db.findOne('lists', { _id: listId }));
    await page.locator('.js-list-sync-now').click();
    const card = () => db.findOne('cards', { listId, syncExternalId: workPackage });
    await expect.poll(() => card()?.title, { timeout: 90000 }).toBe(original.subject);
    expect(card().archived, 'Use an open scratch work package.').not.toBe(true);
    await expect.poll(() => db.findOne('listSyncLeases', { _id: listId })).toBeFalsy();
    changed = true;
    await update((await read()).lockVersion, changedTitle);
    await page.locator('.js-list-sync-now').click();
    await expect.poll(() => card()?.title, { timeout: 90000 }).toBe(changedTitle);
    await expect.poll(() => db.findOne('listSyncLeases', { _id: listId })).toBeFalsy();
    await expect(page.getByRole('region', { name: 'List: List A' }).getByText(changedTitle, { exact: true })).toBeVisible();
  } finally {
    try {
      if (changed) {
        const current = await read();
        if (current.subject === changedTitle) await update(current.lockVersion, original.subject);
        else if (current.subject !== original.subject) throw new Error('Scratch work package changed externally; not restoring it.');
      }
    } finally {
      db.deleteMany('listSyncCredentials', { listId });
    }
  }
});
