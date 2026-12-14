const assert = require('node:assert/strict');
const { test } = require('node:test');
const { plannedApiImportSource, syncSourceKey } = require('../models/lib/listSyncSourceIdentity.js');

const siteUrl = 'https://contoso.sharepoint.com/sites/Projects';
const listId = '12345678-1234-1234-1234-123456789abc';
const base = 'https://graph.microsoft.com/v1.0/sites/';
const siteLookup = base + 'contoso.sharepoint.com:/sites/Projects';
const lists = base + 'site-id/lists';
const selected = lists + '/' + listId;
const credentials = { url: siteUrl, token: 'fixture' };

test('discover and fetch a Microsoft List across multiple Graph pages', async () => {
  const { list, fetch } = await import('../models/lib/apiImport/mslistsapi.js');
  const { parseMsListsApi } = await import('../models/lib/msListsApiFormat.js');
  const next = selected + '/items?$skiptoken=page2';
  const metadata = { id: listId, displayName: 'Work', list: { template: 'genericList' } };
  const responses = new Map([
    [siteLookup, { id: 'site-id' }],
    [lists + '?$select=id,displayName,list,system', { value: [
      metadata, { ...metadata, displayName: 'System list', system: {} },
      { ...metadata, displayName: 'Documents', list: { template: 'documentLibrary' } },
    ] }],
    [selected + '?$select=id,displayName,list', metadata],
    [selected + '/columns', { value: [
      { name: 'Title', displayName: 'Title', text: {} },
      { name: 'Notes', displayName: 'Description', text: { textType: 'plain' } },
      { name: 'Progress', displayName: 'Status', choice: {} },
      { name: 'Due', displayName: 'Due date', dateTime: {} },
    ] }],
    [selected + '/items?$expand=fields', { '@odata.nextLink': next, value: [
      { id: '1', fields: { Title: 'First', Notes: 'Details', Progress: 'Doing', Due: '2026-12-14T06:00:00Z' } },
    ] }],
    [next, { value: [{ id: '2', fields: { Title: 'Second', Notes: null, Due: null } }] }],
  ]);
  const request = async (url, options) => {
    assert.equal(options.method, 'GET');
    assert.equal(options.headers.Authorization, 'Bearer fixture');
    assert.ok(responses.has(url), url);
    return responses.get(url);
  };
  assert.deepEqual(await list(credentials, request), [{ id: listId, name: 'Work' }]);
  const result = await fetch(credentials, listId.toUpperCase(), request);
  assert.deepEqual(plannedApiImportSource('mslistsapi', result.siteUrl, result.id), {
    type: 'mslistsapi', url: siteUrl, projectKey: listId,
  });
  assert.equal(syncSourceKey(plannedApiImportSource('mslistsapi', siteUrl + '/', listId.toUpperCase())),
    syncSourceKey(plannedApiImportSource('mslistsapi', siteUrl, listId)));
  const board = parseMsListsApi(result);
  assert.deepEqual(board.tasks.map(task => [task.externalId, task.title, task.description, task.dueDate]), [
    ['1', 'First', 'Details', '2026-12-14T06:00:00.000Z'],
    ['2', 'Second', '', ''],
  ]);
  assert.deepEqual(board.tasks[0].custom_fields, { Status: 'Doing' });
  assert.deepEqual(board.columns, [{ title: 'Items' }]);
  const { planListSyncReconcile } = await import('../models/lib/listSyncReconcile.js');
  const current = [{ _id: 'same-card', syncExternalId: '1', title: 'First',
    description: 'Details', dueDate: '2026-12-14T06:00:00.000Z' }];
  const updated = parseMsListsApi({ ...result, items: [
    { id: '1', fields: { Title: 'Renamed', Due: null } },
  ] }, { forSync: true });
  assert.deepEqual(planListSyncReconcile({ externalTasks: updated.tasks, existingCards: current }), {
    toCreate: [], toArchive: [], toUpdate: [{ cardId: 'same-card', changes: { title: 'Renamed', dueDate: '' } }],
  });
  assert.throws(() => parseMsListsApi({ ...result, items: [result.items[0], result.items[0]] }), /repeated/);
});

test('reject invalid site addresses and list IDs without sending the token', async () => {
  const { list, fetch } = await import('../models/lib/apiImport/mslistsapi.js');
  const request = async () => assert.fail('invalid credentials or ID reached the request');
  await assert.rejects(list({ ...credentials, url: 'https://contoso.sharepoint.com.evil.example/' }, request), /SharePoint site/);
  await assert.rejects(fetch(credentials, '../another-list', request), /by its ID/);
});

test('export creates items in the chosen list and stops at an ambiguous response', async () => {
  const { createItems } = await import('../models/lib/apiImport/mslistsapi.js');
  const posts = [];
  const checked = [];
  const request = async (url, options) => {
    assert.equal(options.headers.Authorization, 'Bearer fixture');
    if (url === siteLookup) return { id: 'site-id' };
    if (url === selected + '?$select=id,displayName,list') {
      return { id: listId, displayName: 'Work', list: { template: 'genericList' } };
    }
    if (url === selected + '/columns') return { value: [
      { name: 'Title', displayName: 'Title', readOnly: false, text: {} },
      { name: 'Notes', displayName: 'Description', readOnly: false, text: { textType: 'plain' } },
      { name: 'Due', displayName: 'Due date', readOnly: false, dateTime: {} },
      { name: 'Start', displayName: 'Start date', readOnly: true, dateTime: {} },
    ] };
    assert.equal(url, selected + '/items');
    assert.equal(options.method, 'POST');
    posts.push({ ...options.body.fields });
    return posts.length === 1 ? { id: '32' } : {};
  };
  const date = new Date('2026-12-14T06:00:00Z');
  const cards = [
    { cardId: 'local-1', title: 'First', description: 'Plain note', dueAt: date, startAt: date },
    { cardId: 'local-2', title: 'Second', description: '**Formatted**' },
    { cardId: 'local-3', title: 'Third' },
  ];
  const result = await createItems(credentials, listId, cards, request, id => { checked.push(id); return true; });
  assert.deepEqual(posts, [{ Title: 'First', Notes: 'Plain note', Due: date.toISOString() }, { Title: 'Second' }]);
  assert.deepEqual(checked, ['local-1', 'local-2']);
  assert.deepEqual(result, { created: [{ cardId: 'local-1', id: '32' }], skippedDescriptions: 0,
    skippedDates: 1, stoppedAt: 'local-2', status: 0, outcome: 'unknown', remaining: 1 });
  const denied = await createItems(credentials, listId, cards, request, () => false);
  assert.equal(denied.outcome, 'rejected');
  assert.equal(posts.length, 2);
});
