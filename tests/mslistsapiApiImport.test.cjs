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

test('Microsoft Lists export authorizes its scope and rechecks access before each creation', async () => {
  const fs = require('node:fs');
  const vm = require('node:vm');
  const services = require('../models/lib/apiImportServices');
  const { externalExportScope } = require('../models/lib/exportFields');
  const client = await import('../models/lib/apiImport/mslistsapi.js');
  const scope = { listId: 'local-list' };
  const expectedSelector = { boardId: 'board', listId: scope.listId };
  const user = { _id: 'board-member', profile: {} };
  let methods;
  let authorized = true;
  let requests = 0;
  let settingChecks = 0;

  class Exporter {
    constructor(boardId, _id, options) {
      assert.equal(boardId, 'board');
      assert.equal(options.scope.listId, scope.listId);
      assert.equal(options.excludeArchived, true);
    }
    async canExport(actor) {
      return actor === user && authorized;
    }
    async _scopedCardSelector() {
      return expectedSelector;
    }
  }

  const source = fs.readFileSync(require.resolve('../server/apiImport.js'), 'utf8').replace(/^import .*;$/gm, '');
  vm.runInNewContext(source, {
    ...Object.fromEntries(services.API_IMPORT_SERVICES.map(({ key }) => [key, {}])),
    mslistsapi: client,
    Meteor: { Error, methods(value) { methods = value; } },
    DDPRateLimiter: { addRule() {} }, check() {}, Match: { Any: Symbol('any') },
    require: () => services, externalExportScope, Exporter,
    assertExportEnabled: async () => { settingChecks += 1; },
    anonymizeExportIdentities: async () => {}, secureTransfer: value => value,
    ReactiveCache: {
      getUser: async id => id === user._id ? user : null,
      getCards: async selector => {
        assert.equal(selector, expectedSelector);
        return [{ _id: 'one', title: 'First' }, { _id: 'two', title: 'Second' }];
      },
      getCard: async selector => {
        assert.equal(selector.$and[0], expectedSelector);
        assert.equal(selector.$and[1]._id, 'one');
        return { _id: 'one' };
      },
    },
    apiImportRequest: async (url, options) => {
      requests += 1;
      if (url === siteLookup) return { id: 'site-id' };
      if (url === selected + '?$select=id,displayName,list') {
        return { id: listId, displayName: 'Work', list: { template: 'genericList' } };
      }
      if (url === selected + '/columns') return { value: [
        { name: 'Title', displayName: 'Title', readOnly: false, text: {} },
      ] };
      assert.equal(url, selected + '/items');
      assert.equal(options.method, 'POST');
      assert.equal(options.body.fields.Title, 'First');
      authorized = false;
      return { id: '32' };
    },
  });
  const list = (userId, value) => methods.apiExportListMicrosoftLists.call({ userId }, 'board', value, credentials);
  const write = userId => methods.apiExportMicrosoftLists.call({ userId }, 'board', scope, credentials, listId, []);
  await assert.rejects(list(null, scope), /notAuthorized/);
  await assert.rejects(write('outside-board'), /notAuthorized/);
  await assert.rejects(list(user._id, { checklistId: 'foreign' }), /invalid-export-scope/);
  assert.equal(requests, 0);
  const result = await write(user._id);
  assert.deepEqual(JSON.parse(JSON.stringify(result)), {
    created: [{ cardId: 'one', id: '32' }], skippedDescriptions: 0, skippedDates: 0,
    stoppedAt: 'two', status: 403, outcome: 'rejected', remaining: 0,
  });
  assert.equal(requests, 4);
  assert.equal(settingChecks, 5);
});

test('write-back sends a guarded field patch and refuses concurrent or unsupported changes', async () => {
  const { prepareUpdates } = await import('../models/lib/apiImport/mslistsapi.js');
  const patches = [];
  let etag = '"draft,2"';
  let stale = false;
  const request = async (url, options) => {
    if (url === siteLookup) return { id: 'site-id' };
    if (url === selected + '?$select=id,displayName,list') {
      return { id: listId, displayName: 'Work', list: { template: 'genericList' } };
    }
    if (url === selected + '/columns') return { value: [
      { name: 'Title', displayName: 'Title', readOnly: false, text: {} },
      { name: 'Notes', displayName: 'Description', readOnly: false, text: { textType: 'plain' } },
      { name: 'Due', displayName: 'Due date', readOnly: false, required: false, dateTime: {} },
      { name: 'Start', displayName: 'Start date', readOnly: true, dateTime: {} },
    ] };
    if (url === selected + '/items?$expand=fields') return { value: [
      { id: '1', eTag: etag, fields: { Title: 'First', Due: '2026-12-14T06:00:00Z' } },
    ] };
    assert.equal(url, selected + '/items/1/fields');
    assert.equal(options.method, 'PATCH');
    assert.equal(options.headers['If-Match'], '"draft,2"');
    assert.equal(options.headers.Authorization, 'Bearer fixture');
    patches.push({ ...options.body });
    if (stale) throw Object.assign(new Error('Precondition failed'), { status: 412 });
    return options.body;
  };
  const writer = await prepareUpdates(credentials, listId, request);
  const changes = { title: 'Renamed', dueDate: '', startDate: '', description: '**Formatted**' };
  assert.equal(await writer.update('1', changes, () => true), 2);
  assert.deepEqual(patches, [{ Title: 'Renamed', Due: null }]);
  for (const dueDate of ['2026-02-30T12:00:00Z', '2026-12-10T12:00:00', null]) {
    assert.equal(await writer.update('1', { dueDate }, () => assert.fail('invalid date reached write-back')), 1);
  }
  assert.equal(await writer.update('1', { title: 'Stale local edit' }, () => false), 0);
  assert.equal(patches.length, 1);
  stale = true;
  await assert.rejects(writer.update('1', { title: 'Concurrent remote edit' }, () => true), { status: 412 });
  assert.equal(patches.length, 2);
  etag = '*';
  const invalidWriter = await prepareUpdates(credentials, listId, request);
  await assert.rejects(invalidWriter.update('1', { title: 'Must not send' }, () => true), /valid item ETag/);
  assert.equal(patches.length, 2);
});

test('Microsoft Lists choice Sync scopes items and write-back by column ID and exact value', async () => {
  const { fetchForSync, listSyncMsListsChoices, prepareUpdates } = await import('../models/lib/apiImport/mslistsapi.js');
  const { mappedListSourceKeyPattern } = require('../models/lib/listSyncSourceIdentity.js');
  const column = { id: '00000000-0000-0000-0000-000000000001', name: 'Progress', displayName: 'Status',
    choice: { displayAs: 'dropDownMenu', choices: ['Review', 'review'] } };
  const columns = [column, { ...column, id: '00000000-0000-0000-0000-000000000002', name: 'Other', displayName: 'Other' },
    { ...column, id: '00000000-0000-0000-0000-000000000003', name: 'Multi', choice: { displayAs: 'checkBoxes', choices: ['Review'] } }];
  const items = [
    { id: '1', fields: { Progress: 'Review', Other: 'review' } },
    { id: '2', fields: { Progress: 'review' } },
    { id: '3', fields: { Progress: null } },
    { id: '4', fields: {} },
  ];
  let secondPage = [];
  const next = selected + '/items?$skiptoken=page2';
  const request = async address => {
    if (address === siteLookup) return { id: 'site-id' };
    if (address === selected + '?$select=id,displayName,list') return { id: listId, displayName: 'Work', list: { template: 'genericList' } };
    if (address === selected + '/columns') return { value: columns };
    if (address === next) return { value: secondPage };
    assert.equal(address, selected + '/items?$expand=fields');
    return { value: items, '@odata.nextLink': next };
  };
  const targets = new Map((await listSyncMsListsChoices(credentials, listId, request)).map(row => [row.name, row.id]));
  assert.equal(targets.size, 6);
  const review = targets.get('Status / Review');
  const lower = targets.get('Status / review');
  const other = targets.get('Other / review');
  assert.deepEqual((await fetchForSync(credentials, review, request)).items, [items[0]]);
  assert.deepEqual((await prepareUpdates(credentials, lower, request)).snapshot.items, [items[1]]);
  assert.deepEqual((await fetchForSync(credentials, targets.get('Status / (empty)'), request)).items, [items[2]]);
  const key = projectKey => syncSourceKey({ type: 'mslistsapi', url: siteUrl, projectKey });
  const related = new RegExp(mappedListSourceKeyPattern(key(review)));
  assert.match(key(lower), related);
  assert.doesNotMatch(key(other), related);
  assert.doesNotMatch(key(listId), related);
  secondPage = [{ ...items[0], fields: { Progress: 'review' } }];
  await assert.rejects(fetchForSync(credentials, review, request), /repeated list item/);
  await assert.rejects(prepareUpdates(credentials, review, request), /repeated list item/);
  secondPage = [];
  column.choice.choices.shift();
  await assert.rejects(fetchForSync(credentials, review, request), /did not confirm/);
});

test('the Microsoft Lists live check compares scoped and unscoped item IDs with read-only requests', async () => {
  const { default: liveCheck } = await import('../releases/live-tests/mslistsapi-import.mjs');
  const column = { id: '00000000-0000-0000-0000-000000000001', name: 'Progress', displayName: 'Status',
    choice: { displayAs: 'dropDownMenu', choices: ['Review', 'review'] } };
  const env = {
    WEKAN_LIVE_MSLISTS_URL: siteUrl, WEKAN_LIVE_MSLISTS_TOKEN: 'fixture',
    WEKAN_LIVE_MSLISTS_LIST: listId, WEKAN_LIVE_MSLISTS_CHOICE_COLUMN: column.id,
  };
  const metadata = { id: listId, displayName: 'Work', list: { template: 'genericList' } };
  const next = selected + '/items?$skiptoken=page2';
  let reads = 0;
  let changed = false;
  let complete = false;
  const read = async (address, options) => {
    assert.equal(options.method, 'GET');
    assert.equal(options.headers.Authorization, 'Bearer fixture');
    if (address === siteLookup) return { id: 'site-id' };
    if (address === lists + '?$select=id,displayName,list,system') return { value: [metadata] };
    if (address === selected + '?$select=id,displayName,list') return metadata;
    if (address === selected + '/columns') return { value: [column] };
    if (address === next) return { value: [
      { id: '2', fields: { Title: 'Second', Progress: 'review' } },
      { id: '3', fields: { Title: 'Third', Progress: null } },
      { id: '4', fields: { Title: 'Fourth', ...(complete ? { Progress: 'Review' } : {}) } },
    ] };
    assert.equal(address, selected + '/items?$expand=fields');
    reads++;
    return { value: [{ id: '1', fields: { Title: 'First', Progress: changed && reads > 1 ? 'review' : 'Review' } }],
      '@odata.nextLink': next };
  };
  const log = () => {};
  assert.equal(await liveCheck({ env: {}, log, read }), 'skipped');
  assert.equal(reads, 0);
  assert.equal(await liveCheck({ env, log, read }), 'passed');
  assert.equal(reads, 4);
  complete = true;
  column.choice.choices.push('Unused');
  assert.equal(await liveCheck({ env, log, read }), 'passed');
  reads = 0;
  changed = true;
  await assert.rejects(liveCheck({ env, log, read }), /differ from the full-list read/);
});

test('Microsoft Lists import maps complete status catalogs and leaves uncertain items together', async () => {
  const { msListsImportMapping, listSyncMsListsChoices } = await import('../models/lib/apiImport/mslistsapi.js');
  const { parseMsListsApi } = await import('../models/lib/msListsApiFormat.js');
  const column = { id: '00000000-0000-0000-0000-000000000001', name: 'Progress', displayName: 'Status',
    choice: { displayAs: 'radioButtons', choices: ['Review', 'review', '(empty)', 'Done'] } };
  const snapshot = { msListsApi: true, name: 'Work', id: listId, columns: [column],
    items: ['Review', 'review', null, '(empty)'].map((Progress, i) => ({ id: String(i + 1), fields: { Progress } })) };
  const parsed = parseMsListsApi(snapshot);
  const mapped = msListsImportMapping(snapshot, parsed.tasks);
  assert.deepEqual(mapped.columns.map(row => row.title), ['Review', 'review', '(empty)', 'Done', '(empty) (2)']);
  assert.deepEqual(mapped.tasks.map(row => row.column_name), ['Review', 'review', '(empty) (2)', '(empty)']);
  assert.equal(mapped.tasks[1].custom_fields.Status, 'review');
  const targets = await listSyncMsListsChoices(credentials, listId, async address => {
    if (address === siteLookup) return { id: 'site-id' };
    if (address === selected + '/columns') return { value: snapshot.columns };
    return { id: listId, displayName: 'Work', list: { template: 'genericList' } };
  });
  assert.deepEqual(mapped.columns.map(({ title }) => listId + '/' + mapped.importStatusIds[title]),
    targets.map(row => row.id));
  for (const fields of [{}, { Progress: 'Unknown' }, { Progress: ['Review'] }]) {
    const items = [...snapshot.items, { id: '5', fields }];
    assert.equal(msListsImportMapping({ ...snapshot, items }, parseMsListsApi({ ...snapshot, items }).tasks), undefined);
  }
  for (const columns of [[column, column], [{ ...column, hidden: true }],
    [{ ...column, choice: { ...column.choice, displayAs: 'checkBoxes' } }]]) {
    assert.equal(msListsImportMapping({ ...snapshot, columns }, parsed.tasks), undefined);
  }
  assert.ok(parsed.tasks.every(task => task.column_name === 'Items'));
});

test('Microsoft Lists picker distinguishes empty values, same-name columns and truncated labels', async () => {
  const { listSyncMsListsChoices } = await import('../models/lib/apiImport/mslistsapi.js');
  const long = 'a'.repeat(290) + '😀';
  const columns = ['Progress', 'Approval'].map((name, index) => ({
    id: '00000000-0000-0000-0000-00000000000' + (index + 1), name, displayName: 'Status',
    choice: { displayAs: 'dropDownMenu', choices: ['(empty)', '(empty) value', '(empty) (2)', long + 'A', long + 'B', long + 'A' + long, long + 'B' + long] },
  }));
  const request = async address => {
    if (address === siteLookup) return { id: 'site-id' };
    if (address === selected + '/columns') return { value: columns };
    return { id: listId, displayName: 'Work', list: { template: 'genericList' } };
  };
  const choices = await listSyncMsListsChoices(credentials, listId, request);
  assert.equal(choices.length, 16);
  assert.equal(new Set(choices.map(row => row.name.slice(0, 300))).size, choices.length);
  for (const { id, name } of choices) {
    assert.ok(name.length <= 300 && name.isWellFormed());
    assert.ok(name.includes(id.includes(columns[0].id) ? 'Progress' : 'Approval'));
    if (id.endsWith('/~')) assert.ok(name.includes('(empty) (3)'));
  }
  columns.reverse();
  assert.deepEqual(new Map((await listSyncMsListsChoices(credentials, listId, request)).map(row => [row.id, row.name])),
    new Map(choices.map(row => [row.id, row.name])));
});

test('Microsoft Lists distinguishes invalid timestamps from explicit date clears during import and Sync', async () => {
  const { parseMsListsApi } = await import('../models/lib/msListsApiFormat.js');
  const columns = [{ name: 'Start', displayName: 'Start date', dateTime: {} },
    { name: 'Due', displayName: 'Due date', dateTime: {} }];
  for (const forSync of [false, true]) {
    const read = value => parseMsListsApi({ msListsApi: true, name: 'Work', columns,
      items: [{ id: '1', fields: { Title: 'First', Start: value, Due: value } }] }, { forSync }).tasks[0];
    for (const value of ['2026-02-30T12:00:00Z', '2026-12-10T12:00:00', '2026-12-10T24:00:00Z', '', undefined]) {
      const row = read(value);
      for (const field of ['startDate', 'dueDate', 'date_started', 'date_due']) {
        assert.equal(Object.hasOwn(row, field), false, String(value) + ' ' + field);
      }
    }
    const cleared = read(null);
    assert.equal(cleared.startDate, '');
    assert.equal(cleared.dueDate, '');
    const valid = read('2028-02-29T01:00:00.1234567+02:00');
    for (const field of ['startDate', 'dueDate', 'date_started', 'date_due']) {
      assert.equal(valid[field], '2028-02-28T23:00:00.123Z');
    }
  }
});

test('Microsoft Lists never redirects an edit to a secondary alias or ambiguously named column', async () => {
  const { createItems, prepareUpdates } = await import('../models/lib/apiImport/mslistsapi.js');
  const title = { name: 'Title', displayName: 'Title', text: {}, readOnly: false };
  const notes = { name: 'Notes', displayName: 'Description', text: {}, readOnly: false };
  const due = { name: 'Due', displayName: 'Due date', dateTime: {}, readOnly: false, required: false };
  const card = { cardId: 'c', title: 'Edited', description: 'Private notes', dueAt: new Date('2027-01-01T12:00:00Z') };
  let columns;
  const writes = [];
  const request = async (url, options) => {
    if (url === siteLookup) return { id: 'site-id' };
    if (url === selected + '?$select=id,displayName,list') return { id: listId, displayName: 'Work', list: { template: 'genericList' } };
    if (url === selected + '/columns') return { value: columns };
    if (url === selected + '/items?$expand=fields') return { value: [
      { id: '1', eTag: '"v1"', fields: { Title: 'Old', Notes: 'Old', Due: null } },
    ] };
    writes.push({ ...(options.method === 'POST' ? options.body.fields : options.body) });
    return { id: '2' };
  };
  const create = () => createItems(credentials, listId, [card], request, () => true);
  for (const extra of [
    [{ ...notes, readOnly: true }, { ...notes, name: 'Backup', displayName: 'Notes' },
      { ...due, readOnly: true }, { ...due, name: 'BackupDue', displayName: 'End date' }],
    [notes, { ...notes, name: 'Other', readOnly: true }, due, { ...due, name: 'OtherDue', readOnly: true }],
    [notes, { ...notes, displayName: 'Hidden', hidden: true }, due, { ...due, displayName: 'Other' }],
  ]) {
    columns = [title, ...extra];
    const result = await create();
    assert.equal(result.skippedDescriptions, 1);
    assert.equal(result.skippedDates, 1);
    const writer = await prepareUpdates(credentials, listId, request);
    assert.equal(await writer.update('1', { title: card.title, description: card.description,
      dueDate: card.dueAt.toISOString() }, () => true), 2);
    assert.deepEqual(writes.splice(0), [{ Title: 'Edited' }, { Title: 'Edited' }]);
  }
  columns = [{ ...title, readOnly: true }, { ...title, name: 'Other', displayName: 'Name' }];
  await assert.rejects(create(), /writable title/);
  assert.deepEqual(writes, []);
});

test('Microsoft Lists only clears descriptions when the column is explicitly optional', async () => {
  const { prepareUpdates } = await import('../models/lib/apiImport/mslistsapi.js');
  for (const required of [true, undefined, false]) {
    const patches = [];
    const writer = await prepareUpdates(credentials, listId, async (url, options) => {
      if (url === siteLookup) return { id: 'site-id' };
      if (url === selected + '?$select=id,displayName,list') return { id: listId, displayName: 'Work', list: { template: 'genericList' } };
      if (url === selected + '/columns') return { value: [
        { name: 'Title', displayName: 'Title', text: {}, readOnly: false },
        { name: 'Notes', displayName: 'Description', text: {}, readOnly: false, required },
      ] };
      if (url === selected + '/items?$expand=fields') return { value: [
        { id: '1', eTag: '"v1"', fields: { Title: 'Old', Notes: 'Old' } },
      ] };
      patches.push({ ...options.body });
    });
    const editable = required === false;
    assert.equal(await writer.update('1', { title: 'New', description: '' }, () => true), editable ? 0 : 1);
    assert.deepEqual(patches, [{ Title: 'New', ...(editable ? { Notes: '' } : {}) }]);
  }
});
