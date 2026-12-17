'use strict';

const assert = require('node:assert/strict');
const { test } = require('node:test');
const { selectSyncTextFields } = require('../models/lib/listSyncTextMerge.js');

const url = 'https://work.kanbanize.com';
const credentials = { url, token: 'fixture' };
const board = { board_id: 12, name: 'Development', columns: { 3: { name: 'Review' } },
  lanes: { 5: { name: 'Engineering' } } };
const card = { card_id: 201, board_id: 12, column_id: 3, lane_id: 5, title: 'Review',
  section: 4, description: '<p>Review the change</p>', deadline: '2026-12-11T08:30:00+02:00' };
const page = (data, current_page = 1, all_pages = 1) =>
  ({ data: { pagination: { current_page, all_pages, results_per_page: 200 }, data } });

function fetchWithEmptyArchive(client, request, fields) {
  return client.fetch(credentials, '12', (address, options) => {
    const endpoint = new URL(address);
    if (endpoint.pathname === '/api/v2/cards' && endpoint.searchParams.get('state') === 'archived') return page([], 1, 0);
    return request(address, options);
  }, fields);
}

test('Businessmap API imports all active pages and List Sync uses stable card IDs', async () => {
  const client = await import('../models/lib/apiImport/businessmapapi.js');
  const { parseBusinessmapApi } = await import('../models/lib/businessmapApiFormat.js');
  const request = async (target, options) => {
    const endpoint = new URL(target);
    assert.equal(endpoint.origin, url);
    assert.deepEqual(options, { method: 'GET', headers: { apikey: 'fixture', Accept: 'application/json' } });
    if (endpoint.pathname === '/api/v2/boards') return { data: [board, { ...board, board_id: 15, is_archived: 1 }] };
    if (endpoint.pathname === '/api/v2/boards/12/currentStructure') return { data: board };
    assert.equal(endpoint.pathname, '/api/v2/cards');
    assert.equal(endpoint.searchParams.get('board_ids'), '12');
    assert.equal(endpoint.searchParams.get('state'), 'active');
    assert.ok(endpoint.searchParams.get('fields').split(',').includes('description'));
    return endpoint.searchParams.get('page') === '1'
      ? page(Array.from({ length: 200 }, (_, index) => ({ ...card, card_id: index + 1 })), 1, 2)
      : page([card, { ...card, card_id: 202, section: 3, deadline: null }], 2, 2);
  };
  assert.deepEqual(await client.list(credentials, request), [{ id: '12', name: 'Development' }]);
  const parsed = parseBusinessmapApi(await fetchWithEmptyArchive(client, request, ['dates', 'description']), ['dates', 'description']);
  assert.deepEqual(parsed.columns, [{ title: 'Review' }]);
  assert.deepEqual(parsed.swimlanes, [{ name: 'Engineering' }]);
  assert.equal(parsed.tasks.length, 202);
  const [last, reopened] = parsed.tasks.slice(-2);
  assert.deepEqual(last, { externalId: '201', ref: '201', title: 'Review', column_name: 'Review',
    swimlane_name: 'Engineering', description: 'Review the change', date_due: card.deadline,
    dueDate: '2026-12-11T06:30:00.000Z', due_complete: true, dueComplete: true });
  assert.equal(reopened.dueComplete, false);
  assert.equal(reopened.dueDate, '');
  const [titleOnly] = selectSyncTextFields([last], ['title']);
  assert.equal(titleOnly.externalId, '201');
  assert.equal(titleOnly.title, 'Review');
  assert.equal(titleOnly.description, undefined);
  assert.equal(titleOnly.dueDate, undefined);
  assert.equal(titleOnly.dueComplete, undefined);
});

test('Businessmap API rejects unexpected board IDs and malformed page snapshots', async () => {
  const client = await import('../models/lib/apiImport/businessmapapi.js');
  await assert.rejects(client.list({ ...credentials, url: url + '.example' }, () => assert.fail()), /address/);
  const fetchWith = response => fetchWithEmptyArchive(client, async target =>
    new URL(target).pathname.endsWith('/currentStructure') ? { data: board } : response, ['dates']);
  await assert.rejects(fetchWith(page([{ ...card, board_id: 14 }])), /invalid or repeated/i);
  await assert.rejects(fetchWith(page([card, card])), /invalid or repeated/i);
  await assert.rejects(fetchWith(page([card], 1, 2)), /pagination/);
  assert.deepEqual((await fetchWith(page([], 1, 0))).tasks, []);
});

test('Businessmap imports tag colors and preserves prior labels when tag details are missing', async () => {
  const client = await import('../models/lib/apiImport/businessmapapi.js');
  const { parseBusinessmapApi } = await import('../models/lib/businessmapApiFormat.js');
  const { selectedIssueLabelNames } = require('../models/lib/listSyncIssueDetails.js');
  const second = { ...card, card_id: 202 };
  for (const fields of [['labels'], ['title']]) {
    const paths = [];
    const raw = await fetchWithEmptyArchive(client, async target => {
      const endpoint = new URL(target);
      paths.push(endpoint.pathname);
      if (endpoint.pathname.endsWith('/currentStructure')) return { data: board };
      if (endpoint.pathname.endsWith('/cards')) {
        const labels = fields.includes('labels');
        assert.equal(endpoint.searchParams.get('expand'), labels ? 'tag_ids' : null);
        return labels ? page([{ ...card, tag_ids: [29] }, { ...second, tag_ids: [] },
          { ...card, card_id: 203, tag_ids: [29, 30] }]) : page([card, second]);
      }
      assert.equal(endpoint.pathname, '/api/v2/tags');
      assert.equal(endpoint.searchParams.get('tag_ids'), '29,30');
      return { data: [{ tag_id: 29, label: 'Customer', color: '12AB34' }] };
    }, fields);
    const parsed = parseBusinessmapApi(raw);
    if (fields.includes('labels')) {
      assert.deepEqual(parsed.tasks[0].tags, [{ name: 'Customer', color: '#12ab34' }]);
      assert.deepEqual(parsed.tasks.map(task => selectedIssueLabelNames(task, 'businessmapapi')),
        [['Customer'], [], undefined]);
      assert.match(parsed.warnings[0].reason, /tags were unavailable/);
    } else {
      assert.deepEqual(parsed.tasks.map(task => task.tags), [undefined, undefined]);
      assert.equal(paths.includes('/api/v2/tags'), false);
    }
  }
});

test('Businessmap refreshes plain comments by ID and preserves comments after an incomplete read', async () => {
  const client = await import('../models/lib/apiImport/businessmapapi.js');
  const { parseBusinessmapApi } = await import('../models/lib/businessmapApiFormat.js');
  const { planIssueComments } = require('../models/lib/listSyncIssueDetails.js');
  const existing = [{ _id: 'synced', syncCommentId: 'businessmap:2', text: 'Original' },
    { _id: 'local', text: 'Local note' }];
  const raw = await fetchWithEmptyArchive(client, async target => {
    const endpoint = new URL(target);
    if (endpoint.pathname.endsWith('/currentStructure')) return { data: board };
    if (endpoint.pathname.endsWith('/cards')) {
      assert.ok(endpoint.searchParams.get('fields').split(',').includes('comment_count'));
      return page([
        { ...card, comment_count: 2 }, { ...card, card_id: 202, comment_count: 0 },
        { ...card, card_id: 203, comment_count: 1 }, { ...card, card_id: 204, comment_count: 1 },
      ]);
    }
    if (endpoint.pathname.endsWith('/201/comments')) return { data: [
      { comment_id: 2, type: 'plain', text: '<p>Edited</p>', created_at: '2026-12-11T08:30:00+02:00' },
      { comment_id: 3, type: 'sent as email', text: 'Email body', recipients: { to: ['private'] } },
    ] };
    if (endpoint.pathname.endsWith('/203/comments')) throw Object.assign(new Error('Denied'), { status: 403 });
    assert.ok(endpoint.pathname.endsWith('/204/comments'));
    return { data: [] };
  }, ['comments']);
  assert.doesNotMatch(JSON.stringify(raw), /Email body|recipients|private/);
  const { tasks, warnings } = parseBusinessmapApi(raw);
  assert.deepEqual(tasks[0].comments, [{ externalId: 'businessmap:2', text: 'Edited', date: '2026-12-11T08:30:00+02:00' }]);
  assert.deepEqual(planIssueComments(tasks[0], existing, 'businessmapapi').updateComments,
    [{ _id: 'synced', text: 'Edited' }]);
  assert.deepEqual(planIssueComments(tasks[1], existing, 'businessmapapi').removeComments, [existing[0]]);
  for (const task of tasks.slice(2)) {
    assert.equal(task.comments, undefined);
    assert.deepEqual(planIssueComments(task, existing, 'businessmapapi').removeComments, []);
  }
  assert.equal(warnings.length, 2);
});

test('Businessmap subtasks import as ordered checklist items with due dates in board and scoped imports', async () => {
  const client = await import('../models/lib/apiImport/businessmapapi.js');
  const { parseBusinessmapApi } = await import('../models/lib/businessmapApiFormat.js');
  const { importedChecklists } = await import('../models/lib/importedTaskPlan.js');
  const { scopedExternalDocument } = await import('../models/lib/scopedExternalImport.js');
  const subtasks = [
    { subtask_id: 23, description: 'Second', finished_at: null, position: 2 },
    { subtask_id: 21, description: ' First ', finished_at: '2026-12-10T08:30:00Z', deadline: card.deadline, position: 0 },
    { subtask_id: 21, description: 'Repeated', position: 1 },
  ];
  const raw = await fetchWithEmptyArchive(client, async target => {
    const endpoint = new URL(target);
    if (endpoint.pathname.endsWith('/currentStructure')) return { data: board };
    assert.equal(endpoint.pathname, '/api/v2/cards');
    assert.equal(endpoint.searchParams.get('expand'), 'subtasks');
    return page([{ ...card, subtasks }]);
  }, ['checklists']);
  const parsed = parseBusinessmapApi(raw, ['checklists']);
  const [{ items }] = importedChecklists(parsed.tasks[0].checklists);
  assert.deepEqual(items.map(item => [item.title, item.isFinished, item.dueAt?.toISOString()]),
    [['First', true, '2026-12-11T06:30:00.000Z'], ['Second', false, undefined]]);
  assert.match(parsed.warnings[0].reason, /repeated Businessmap subtask/);
  const scope = { scopedApiSource: 'businessmapapi', scopedApiDocument: raw };
  const imported = scopedExternalDocument(scope, { importFields: ['checklists'] });
  assert.equal(imported.checklists[0].title, 'Subtasks');
  assert.deepEqual(imported.checklistItems.map(item => item.title), ['First', 'Second']);
  assert.deepEqual(scopedExternalDocument(scope, { importFields: ['description'] }).checklistItems, []);
  assert.equal(parseBusinessmapApi(raw, ['description']).tasks[0].checklists, undefined);
});

test('Businessmap subtask owners use the board and scoped import member maps', async () => {
  const client = await import('../models/lib/apiImport/businessmapapi.js');
  const { parseBusinessmapApi } = await import('../models/lib/businessmapApiFormat.js');
  const { importedPeople } = await import('../models/lib/importMembersMode.js');
  const { importedChecklists } = await import('../models/lib/importedTaskPlan.js');
  const { scopedExternalDocument } = await import('../models/lib/scopedExternalImport.js');
  const fields = ['checklists', 'people'];
  const raw = await fetchWithEmptyArchive(client, async target => {
    const endpoint = new URL(target);
    if (endpoint.pathname.endsWith('/currentStructure')) return { data: board };
    if (endpoint.pathname.endsWith('/cards')) return page([{ ...card, subtasks: [
      { subtask_id: 23, description: 'First', owner_user_id: 10, position: 0 },
      { subtask_id: 24, description: 'Second', owner_user_id: 11, position: 1 },
    ] }]);
    assert.equal(endpoint.pathname, '/api/v2/users');
    assert.equal(endpoint.searchParams.get('user_ids'), '10,11');
    assert.equal(endpoint.searchParams.get('fields'), 'user_id,username,realname');
    return { data: [{ user_id: 10, realname: 'Taylor', email: 'private@example.test' }] };
  }, fields);
  assert.doesNotMatch(JSON.stringify(raw), /private@example/);
  const { tasks } = parseBusinessmapApi(raw, fields);
  assert.deepEqual(importedPeople(tasks), [
    { key: 'businessmap:10', name: 'Taylor' }, { key: 'businessmap:11', name: 'businessmap:11' },
  ]);
  assert.deepEqual(importedChecklists(tasks[0].checklists, { 'businessmap:10': 'mapped' })[0].items
    .map(item => item.assigneeId), ['mapped', undefined]);
  const scope = { scopedApiSource: 'businessmapapi', scopedApiDocument: raw };
  assert.deepEqual(scopedExternalDocument(scope, { importFields: fields, previewPeople: true }).people, importedPeople(tasks));
  const options = { importFields: fields, peopleMapping: [{ source: 'businessmap:10', userId: 'mapped' }] };
  assert.deepEqual(scopedExternalDocument(scope, options).checklistItems.map(item => item.assigneeId), ['mapped', undefined]);
  assert.deepEqual(scopedExternalDocument(scope, { ...options, includePeople: false }).checklistItems
    .map(item => item.assigneeId), [undefined, undefined]);
});

test('Businessmap subtask attachment links come only from the selected account and field selection', async () => {
  const client = await import('../models/lib/apiImport/businessmapapi.js');
  const { parseBusinessmapApi } = await import('../models/lib/businessmapApiFormat.js');
  const { scopedExternalDocument } = await import('../models/lib/scopedExternalImport.js');
  const fields = ['description', 'attachments'];
  const file = { file_name: 'Design [draft].pdf', link: '/files/AB12_cd' };
  const raw = await fetchWithEmptyArchive(client, async target => {
    const endpoint = new URL(target);
    if (endpoint.pathname.endsWith('/currentStructure')) return { data: board };
    assert.equal(endpoint.pathname, '/api/v2/cards');
    assert.equal(endpoint.searchParams.get('expand'), 'subtasks');
    return page([{ ...card, subtasks: [
      { attachments: [file, { ...file, link: '//elsewhere.example/files/a' }, { ...file, link: '/files/../settings' }] },
      { attachments: [file] },
    ] }]);
  }, fields);
  const { tasks, warnings } = parseBusinessmapApi(raw, fields);
  const expected = 'Review the change\n\n- [Design \\[draft\\].pdf](<' + url + '/files/AB12_cd>)';
  assert.equal(tasks[0].description, expected);
  assert.equal(tasks[0].checklists, undefined);
  assert.equal(warnings.length, 2);
  assert.equal(parseBusinessmapApi({ ...raw, attachmentOrigin: 'https://elsewhere.example' }, fields).tasks[0].description,
    'Review the change');
  const scope = { scopedApiSource: 'businessmapapi', scopedApiDocument: raw };
  assert.equal(scopedExternalDocument(scope, { importFields: fields }).cards[0].description, expected);
  assert.equal(scopedExternalDocument(scope, { importFields: ['description'] }).cards[0].description, 'Review the change');
});

test('Businessmap checklist Sync previews and applies complete snapshots while preserving local edits', async () => {
  const { parseBusinessmapApi } = await import('../models/lib/businessmapApiFormat.js');
  const { createHash } = require('node:crypto');
  const { isDeepStrictEqual } = require('node:util');
  const { readFileSync } = require('node:fs');
  const { join } = require('node:path');
  const vm = require('node:vm');
  const matches = (row, selector) => Object.entries(selector).every(([key, value]) => {
    if (value && typeof value === 'object' && '$exists' in value) return (row[key] !== undefined) === value.$exists;
    if (value && typeof value === 'object' && '$nin' in value) return !value.$nin.includes(row[key]);
    if (value && typeof value === 'object' && '$eq' in value) return isDeepStrictEqual(row[key], value.$eq);
    return isDeepStrictEqual(row[key], value);
  });
  const collection = () => {
    const rows = new Map();
    const matching = selector => [...rows.values()].filter(row => matches(row, selector));
    const set = (row, field, value, unset = false) => {
      const [base, key] = field.split('.');
      const target = key ? row[base] : row;
      if (unset) delete target[key || base];
      else target[key || base] = value;
    };
    return { rows, find: selector => ({ fetchAsync: async () => matching(selector) }),
      findOneAsync: async selector => matching(selector)[0],
      direct: {
        upsertAsync: async (selector, { $setOnInsert }) => {
          if (matching(selector).length) return {};
          assert.equal(rows.has($setOnInsert._id), false);
          rows.set($setOnInsert._id, structuredClone($setOnInsert));
          return { insertedId: $setOnInsert._id };
        },
        updateAsync: async (selector, { $set, $unset }) => {
          const row = matching(selector)[0];
          if (!row) return 0;
          for (const [field, value] of Object.entries($set || {})) set(row, field, value);
          for (const field of Object.keys($unset || {})) set(row, field, undefined, true);
          return 1;
        },
        removeAsync: async selector => Number(rows.delete(matching(selector)[0]?._id)),
      } };
  };
  const Checklists = collection();
  const ChecklistItems = collection();
  const Cards = { findOneAsync: async () => ({ _id: 'card' }) };
  const source = readFileSync(join(__dirname, '../server/lib/listSyncChecklists.js'), 'utf8');
  const { sync, importedChecklistIdentity } = vm.runInNewContext(source.replace(/^import .*$/gm, '').replace(/^export /gm, '') +
    '\n({ sync: sourceChecklistSync.businessmapapi, importedChecklistIdentity })', { Checklists, ChecklistItems, Cards, Date, createHash, isDeepStrictEqual,
    syncPlankaChecklists: () => assert.fail('Unexpected Planka checklist Sync'),
    require: () => require('../models/lib/exactFieldSelector.js') });
  const from = (subtasks, count = subtasks.length) => parseBusinessmapApi({
    businessmapApi: true, board, tasks: [{ ...card, subtasks, finished_subtask_count: 0, unfinished_subtask_count: count }],
  }).tasks[0];
  const initial = [
    { subtask_id: 1, description: 'First', deadline: card.deadline, finished_at: null },
    { subtask_id: 2, description: 'Second', deadline: null, finished_at: null },
    { subtask_id: 3, description: 'Third', deadline: null, finished_at: null },
  ];
  const options = { card: { _id: 'card', syncExternalId: '201' },
    scope: { boardId: 'board', listId: 'list', syncSourceKey: 'key' }, assertCurrent: async () => {} };
  const apply = (task, dryRun = false) => sync({ ...options, task, dryRun });
  assert.equal(await apply(from(initial), true), true);
  assert.equal(Checklists.rows.size, 0);
  assert.equal(await apply(from(initial)), true);
  assert.equal(await apply(from(initial)), false);
  assert.equal(await apply(from([], 1)), false);
  const items = [...ChecklistItems.rows.values()];
  const { planImportedTask } = await import('../models/lib/importedTaskPlan.js');
  const snapshot = from(initial);
  const [checklist] = planImportedTask(snapshot, { source: 'businessmapapi' }).checklists;
  const identity = importedChecklistIdentity('businessmapapi', snapshot, 'key', 'card', checklist);
  assert.equal(identity.checklistId, items[0].checklistId);
  for (const item of checklist.items) {
    const fields = identity.itemFields(item);
    const synced = ChecklistItems.rows.get(fields._id);
    assert.equal(fields.businessmapSyncSourceKey, synced.businessmapSyncSourceKey);
    assert.deepEqual(structuredClone(fields.businessmapSyncBaseline), synced.businessmapSyncBaseline);
  }
  assert.equal(importedChecklistIdentity('businessmapapi', from(initial, 4), 'key', 'card', checklist), undefined);
  items[0].title = 'My title';
  items[2].assigneeId = 'local-member';
  assert.equal(await apply(from([
    { ...initial[0], description: 'Remote rename', deadline: null, finished_at: '2026-12-11T08:30:00Z' },
  ])), true);
  assert.equal(items[0].title, 'My title');
  assert.equal(items[0].dueAt, undefined);
  assert.equal(items[0].isFinished, true);
  assert.equal(ChecklistItems.rows.has(items[1]._id), false);
  assert.equal(ChecklistItems.rows.get(items[2]._id).assigneeId, 'local-member');
  assert.equal(await apply(from([])), false);
});

test('Businessmap import preserves card order, color, blocking and selected custom fields', async () => {
  const client = await import('../models/lib/apiImport/businessmapapi.js');
  const { parseBusinessmapApi } = await import('../models/lib/businessmapApiFormat.js');
  const { planImportedTask } = await import('../models/lib/importedTaskPlan.js');
  const { scopedExternalDocument } = await import('../models/lib/scopedExternalImport.js');
  const fields = ['description', 'custom-fields'];
  const raw = await fetchWithEmptyArchive(client, async target => {
    const endpoint = new URL(target);
    if (endpoint.pathname.endsWith('/currentStructure')) return { data: { ...board, description: '<p>Release board</p>', workflows: { 10: { name: 'Core' } } } };
    const selected = endpoint.searchParams.get('fields').split(',');
    for (const field of ['position', 'color', 'is_blocked', 'block_reason', 'custom_id', 'priority', 'size', 'workflow_id']) {
      assert.ok(selected.includes(field), field);
    }
    return page([
      { ...card, position: 2, priority: 8, size: 2.5 },
      { ...card, card_id: 205, title: 'First', position: 0, color: '34a97b', is_blocked: 1,
        block_reason: { comment: 'Waiting for review' }, custom_id: 'CASE-1', size: 0, priority: null, workflow_id: 10 },
    ]);
  }, fields);
  const parsed = parseBusinessmapApi(raw, fields);
  assert.deepEqual(parsed.board, { name: 'Development', description: 'Release board' });
  assert.deepEqual(parsed.tasks.map(task => task.externalId), ['205', '201']);
  assert.deepEqual(parsed.tasks[0].custom_fields, {
    'Card ID': 205, 'Custom Card ID': 'CASE-1', Size: 0, Priority: 'average', 'Workflow name': 'Core',
  });
  assert.deepEqual(parsed.tasks[1].custom_fields, { 'Card ID': 201, Size: 2.5, Priority: 'low' });
  const planned = planImportedTask(parsed.tasks[0], { source: 'businessmapapi' }).card;
  assert.equal(planned.color, '#34a97b');
  assert.deepEqual(planned.flow, { blocked: true, blockedReason: 'Waiting for review' });
  const scope = { scopedApiSource: 'businessmapapi', scopedApiDocument: raw };
  const imported = scopedExternalDocument(scope, { importFields: fields });
  assert.equal(imported.cards[0].color, planned.color);
  assert.deepEqual(imported.cards[0].flow, planned.flow);
  assert.equal(parseBusinessmapApi(raw, ['description']).tasks[0].custom_fields, undefined);
});

test('Businessmap owner lookup uses distinct import and Sync fields and retains redacted ownership', async () => {
  const client = await import('../models/lib/apiImport/businessmapapi.js');
  const { parseBusinessmapApi } = await import('../models/lib/businessmapApiFormat.js');
  const { importedPeople } = await import('../models/lib/importMembersMode.js');
  const request = async address => {
    const endpoint = new URL(address);
    if (endpoint.pathname.endsWith('/currentStructure')) return { data: board };
    if (endpoint.pathname.endsWith('/cards')) return page([
      { ...card, owner_user_id: 10 }, { ...card, card_id: 202, owner_user_id: 11 },
      { ...card, card_id: 203, owner_user_id: null }, { ...card, card_id: 204 },
    ]);
    assert.equal(endpoint.pathname, '/api/v2/users');
    assert.equal(endpoint.searchParams.get('user_ids'), '10,11');
    return { data: [
      { user_id: 10, username: 'taylor', email: 'visible@example.test', is_enabled: 1, is_confirmed: 1 },
      { user_id: 11, username: 'alex', email: 'unconfirmed@example.test', is_enabled: 1, is_confirmed: 0 },
    ] };
  };
  const raw = await fetchWithEmptyArchive(client, request, ['people']);
  assert.doesNotMatch(JSON.stringify(raw), /@example/);
  assert.deepEqual(importedPeople(parseBusinessmapApi(raw, ['people']).tasks), [
    { key: 'businessmap:10', name: 'taylor' }, { key: 'businessmap:11', name: 'alex' },
  ]);
  const sync = await client.fetchForSync(credentials, '12', request, ['businessmapPeople']);
  assert.deepEqual([...sync.memberSnapshots], [
    ['201', { emails: ['visible@example.test'], complete: true }],
    ['202', { emails: [], complete: false }], ['203', { emails: [], complete: true }],
  ]);
  assert.equal(sync.people, undefined);
});

test('Businessmap API cards export to workbook columns with both IDs intact', async () => {
  const { parseBusinessmapApi } = await import('../models/lib/businessmapApiFormat.js');
  const { formatBusinessmapSheets, parseBusinessmapSheets } = await import('../models/lib/businessmapFormat.js');
  const [task] = parseBusinessmapApi({
    businessmapApi: true, board: { ...board, workflows: { 7: { name: 'Core' } } },
    tasks: [{ ...card, custom_id: 'CASE-1', size: 0, priority: 1, workflow_id: 7 }],
  }, ['custom-fields']).tasks;
  const built = formatBusinessmapSheets({ board: { title: board.name }, items: [
    { cardId: 'local-1', title: task.title, listTitle: task.column_name, customFields: task.custom_fields },
    { cardId: 'local-2', title: 'Legacy', listTitle: task.column_name, customFields: {
      'Businessmap card ID': 'CASE-2', 'Businessmap size': 2.5, 'Businessmap priority': 'Average',
    } },
    { cardId: 'local-3', title: 'New local card', listTitle: task.column_name },
  ] });
  const [first, legacy, local] = parseBusinessmapSheets(built.sheets).tasks;
  assert.equal(first.ref, '201');
  assert.deepEqual({ ...first.custom_fields }, {
    'Card ID': 201, 'Custom Card ID': 'CASE-1', 'Workflow name': 'Core', Priority: 'critical', Size: 0,
  });
  assert.deepEqual({ ...legacy.custom_fields }, { 'Custom Card ID': 'CASE-2', Priority: 'average', Size: 2.5 });
  assert.equal(local.custom_fields?.['Card ID'], undefined);
});

test('Businessmap imports card parents and dependency directions and skips incomplete snapshots', async () => {
  const client = await import('../models/lib/apiImport/businessmapapi.js');
  const { parseBusinessmapApi } = await import('../models/lib/businessmapApiFormat.js');
  const { planImportedLinks } = await import('../models/lib/importedTaskPlan.js');
  const fields = ['subtasks', 'dependencies'];
  const raw = await fetchWithEmptyArchive(client, async address => {
    const endpoint = new URL(address);
    if (endpoint.pathname.endsWith('/currentStructure')) return { data: board };
    assert.equal(endpoint.searchParams.get('expand'), 'linked_cards');
    return page([
      { ...card, linked_cards: [{ card_id: 202, link_type: 'child' }, { card_id: 202, link_type: 'successor' }] },
      { ...card, card_id: 202, linked_cards: [{ card_id: 201, link_type: 'parent' },
        { card_id: 201, link_type: 'predecessor' }, { card_id: 203, link_type: 'relative' }] },
      { ...card, card_id: 203, linked_cards: [{ card_id: 201, link_type: 'unknown' }] },
      { ...card, card_id: 204, linked_cards: [{ card_id: 205, link_type: 'parent' }] },
      { ...card, card_id: 206, linked_cards: [] },
      { ...card, card_id: 207 },
    ]);
  }, fields);
  const { tasks, warnings } = parseBusinessmapApi(raw, fields);
  assert.equal(tasks[0].parent_ref, null);
  assert.deepEqual(tasks[0].dependencies, [{ ref: '202', type: 'blocks' }]);
  assert.equal(tasks[1].parent_ref, '201');
  assert.deepEqual(tasks[1].dependencies, [{ ref: '201', type: 'is-blocked-by' }, { ref: '203', type: 'related-to' }]);
  assert.deepEqual(planImportedLinks(tasks).parents, [{ index: 1, parent: 0 }]);
  assert.equal(tasks[2].dependencies, undefined);
  assert.equal(tasks[3].parent_ref, undefined);
  assert.deepEqual(tasks[4].dependencies, []);
  assert.equal(tasks[5].dependencies, undefined);
  assert.equal(warnings.length, 2);
  assert.equal(parseBusinessmapApi(raw, ['title']).tasks[1].parent_ref, undefined);
});

test('Businessmap imports archived cards into their last known lane and list while Sync reads active cards', async () => {
  const client = await import('../models/lib/apiImport/businessmapapi.js');
  const { parseBusinessmapApi } = await import('../models/lib/businessmapApiFormat.js');
  const { planImportedTask } = await import('../models/lib/importedTaskPlan.js');
  const { scopedExternalDocument } = await import('../models/lib/scopedExternalImport.js');
  const states = [];
  let archiveDenied = false;
  const request = async address => {
    const endpoint = new URL(address);
    if (endpoint.pathname.endsWith('/currentStructure')) return { data: board };
    const state = endpoint.searchParams.get('state');
    states.push(state);
    if (state === 'active') return page([card]);
    assert.equal(state, 'archived');
    const fields = endpoint.searchParams.get('fields').split(',');
    assert.ok(fields.includes('last_column_id') && fields.includes('last_lane_id'));
    if (archiveDenied) throw Object.assign(new Error('Denied'), { status: 403 });
    return page([{ ...card, card_id: 902, column_id: null, lane_id: null, last_column_id: 3, last_lane_id: 5 }]);
  };
  const raw = await client.fetch(credentials, '12', request, ['description']);
  assert.deepEqual(states, ['active', 'archived']);
  const [active, archived] = parseBusinessmapApi(raw).tasks;
  assert.equal(active.archived, undefined);
  assert.equal(archived.archived, true);
  assert.equal(archived.column_name, 'Review');
  assert.equal(archived.swimlane_name, 'Engineering');
  assert.equal(planImportedTask(archived, { source: 'businessmapapi' }).card.archived, true);
  const scope = { scopedApiSource: 'businessmapapi', scopedApiDocument: raw };
  assert.deepEqual(scopedExternalDocument(scope).cards.map(card => card.archived), [false, true]);
  archiveDenied = true;
  const partial = parseBusinessmapApi(await client.fetch(credentials, '12', request, ['description']));
  assert.equal(partial.tasks.length, 1);
  assert.match(partial.warnings[0].reason, /archived cards/);
  states.length = 0;
  assert.equal((await client.fetchForSync(credentials, '12', request, ['title'])).tasks.length, 1);
  assert.deepEqual(states, ['active']);
});

test('Businessmap Board Sync maps distinct column IDs across swimlanes', async () => {
  const { fetchForSync, listSyncBusinessmapColumns } = await import('../models/lib/apiImport/businessmapapi.js');
  const { parseBusinessmapApi } = await import('../models/lib/businessmapApiFormat.js');
  const structure = { ...board, columns: { ...board.columns, 4: { name: 'Review' }, 7: { name: 'Review (3)' } } };
  const request = async address => {
    const endpoint = new URL(address);
    if (endpoint.pathname === '/api/v2/boards/12/currentStructure') return { data: structure };
    assert.equal(endpoint.pathname, '/api/v2/cards');
    assert.equal(endpoint.searchParams.get('board_ids'), '12');
    return page([card, { ...card, card_id: 202, lane_id: 6 }, { ...card, card_id: 203, column_id: 4 }]);
  };
  assert.deepEqual(await listSyncBusinessmapColumns(credentials, '12', request), [
    { id: '12/3', name: 'Review (3) (2)' }, { id: '12/4', name: 'Review (4)' }, { id: '12/7', name: 'Review (3)' },
  ]);
  assert.deepEqual((await fetchForSync(credentials, '12/3', request)).tasks.map(item => item.card_id), [201, 202]);
  assert.deepEqual((await fetchForSync(credentials, '12/4', request)).tasks.map(item => item.card_id), [203]);
  const whole = await fetchForSync(credentials, '12', request);
  assert.deepEqual(parseBusinessmapApi(whole).tasks.map(item => item.column_name),
    ['Review (3) (2)', 'Review (3) (2)', 'Review (4)']);
  await assert.rejects(() => fetchForSync(credentials, '12/5', request), /did not confirm the column/);
  await assert.rejects(() => fetchForSync(credentials, '12/3/6', request), /Choose a Businessmap board/);
});

test('Businessmap import maps same-name columns by board and keeps the fallback unlinked', async () => {
  const { parseBusinessmapApi } = await import('../models/lib/businessmapApiFormat.js');
  const { plannedApiImportSource } = require('../models/lib/listSyncSourceIdentity');
  const source = (key, site = url) => plannedApiImportSource('businessmapapi', site, key);
  assert.deepEqual(source('12', url + '/'), { type: 'businessmapapi', url, projectKey: '12' });
  for (const key of ['12/3', '0', 12]) assert.equal(source(key), undefined);
  for (const site of ['https://example.org', url + '/board', url + '?query']) assert.equal(source('12', site), undefined);
  const columns = { 3: { name: 'Review' }, 4: { name: 'Review' }, 5: { name: 'Imported' } };
  const parse = tasks => parseBusinessmapApi({ businessmapApi: true, board: { ...board, columns }, tasks });
  const reviews = { 'Review (3)': '3', 'Review (4)': '4' };
  assert.deepEqual(parse([card]).importStatusIds, { ...reviews, Imported: '5' });
  assert.deepEqual(parse([{ ...card, archived: true, last_column_id: 99 }]).importStatusIds, reviews);
});

test('Businessmap keeps source deadlines for export and sends UTC milliseconds to Sync', async () => {
  const { parseBusinessmapApi } = await import('../models/lib/businessmapApiFormat.js');
  const { validateListSyncTasks } = await import('../models/lib/listSyncReconcile.js');
  for (const [deadline, expected] of [
    ['2027-01-03T00:30:00+02:00', '2027-01-02T22:30:00.000Z'],
    ['2027-01-03T00:30:00.123456Z', '2027-01-03T00:30:00.123Z'],
    ['2027-01-03T00:30:00Z', '2027-01-03T00:30:00.000Z'],
    [null, ''], [undefined, undefined], ['2027-02-29T00:00:00Z', undefined],
    ['2027-01-03T24:00:00Z', undefined],
  ]) {
    const { tasks } = parseBusinessmapApi({ businessmapApi: true, board, tasks: [{ ...card, deadline }] });
    validateListSyncTasks(tasks);
    assert.equal(tasks[0].dueDate, expected);
    assert.equal(tasks[0].date_due, expected ? deadline : undefined);
  }
});

test('Businessmap live comparison checks second-page checklist edits across same-name columns', async () => {
  const { default: run } = await import('../releases/live-tests/businessmapapi-import.mjs');
  const env = { WEKAN_LIVE_BUSINESSMAP_URL: url, WEKAN_LIVE_BUSINESSMAP_TOKEN: 'fixture', WEKAN_LIVE_BUSINESSMAP_BOARD: '12' };
  const structure = { ...board, columns: { ...board.columns, 4: { name: 'Review' } },
    lanes: { ...board.lanes, 6: { name: 'Operations' } } };
  const base = { ...card, comment_count: 0, tag_ids: [], linked_cards: [], subtasks: [] };
  let reads;
  let changed = false;
  const request = async (target, options) => {
    const endpoint = new URL(target);
    assert.equal(endpoint.origin, url);
    assert.equal(options.method, 'GET');
    assert.equal(options.headers.apikey, 'fixture');
    if (endpoint.pathname.endsWith('/boards')) return { data: [structure] };
    if (endpoint.pathname.endsWith('/currentStructure')) return { data: structure };
    if (endpoint.pathname.endsWith('/tags')) return { data: [{ tag_id: 29, label: 'Customer' }] };
    if (endpoint.pathname.endsWith('/201/comments')) return { data: [{ comment_id: 9, type: 'plain', text: 'Private' }] };
    assert.equal(endpoint.pathname, '/api/v2/cards');
    if (endpoint.searchParams.get('state') === 'archived') {
      return page([{ ...base, card_id: 202, last_column_id: 3, last_lane_id: 5 }]);
    }
    if (endpoint.searchParams.get('page') === '1') {
      reads++;
      return page(Array.from({ length: 200 }, (_, index) => ({ ...base, card_id: index + 1 })), 1, 2);
    }
    return page([{ ...base, column_id: 4, lane_id: 6, tag_ids: [29], comment_count: 1,
      linked_cards: [{ card_id: 1, link_type: 'parent' }, { card_id: 1, link_type: 'predecessor' }],
      subtasks: [{ subtask_id: 5, description: changed && reads === 3 ? 'Edited' : 'Review draft' }] }], 2, 2);
  };
  const check = () => {
    reads = 0;
    return run({ env, request, log: line => assert.doesNotMatch(line, /Private|fixture|kanbanize/) });
  };
  assert.equal(await check(), 'passed');
  assert.equal(reads, 3);
  changed = true;
  await assert.rejects(check(), /differs from the board/);
});
