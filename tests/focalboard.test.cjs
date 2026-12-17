'use strict';
// Focalboard (Mattermost Boards) archive text (models/lib/focalboardFormat.js).
// Run: node tests/focalboard.test.cjs
const { test } = require('node:test');
const assert = require('node:assert/strict');
let parseFocalboard, formatFocalboard;
test.before(async () => ({ parseFocalboard, formatFocalboard } = await import('../models/lib/focalboardFormat.js')));

const line = (type, data) => JSON.stringify({ type, data });
const statusOptions = [{ id: 'o1', value: 'Not started' }, { id: 'o2', value: 'Done' }];
const archive = [
  JSON.stringify({ version: 1, date: 1 }),
  line('board', { id: 'b1', title: 'Plant', description: 'Pumps', cardProperties: [
    { id: 'pStatus', name: 'Status', type: 'select', options: statusOptions },
    { id: 'pPri', name: 'Priority', type: 'select', options: [{ id: 'h', value: 'High' }] },
    { id: 'pTags', name: 'Tags', type: 'multiSelect', options: [{ id: 't1', value: 'shop' }, { id: 't2', value: 'urgent' }] },
    { id: 'pDate', name: 'Dates', type: 'date' }, { id: 'pEst', name: 'Estimate', type: 'number' },
    { id: 'pWho', name: 'Owner', type: 'person' }, { id: 'pMade', name: 'Created', type: 'createdTime' }] }),
  line('block', { id: 'v1', parentId: 'b1', boardId: 'b1', type: 'view', title: 'Board',
    fields: { viewType: 'board', groupById: 'pStatus' } }),
  line('block', { id: 'c1', parentId: 'b1', boardId: 'b1', type: 'card', title: 'Order valves', createAt: Date.UTC(2026, 8, 1),
    fields: { contentOrder: ['x2', ['x1']], properties: { pStatus: 'o1', pPri: 'h', pTags: ['t1', 't2'],
      pDate: JSON.stringify({ from: Date.UTC(2026, 9, 1), to: Date.UTC(2026, 9, 10) }), pEst: '3', pWho: 'u9' } } }),
  line('block', { id: 'x1', parentId: 'c1', boardId: 'b1', type: 'checkbox', title: 'Call vendor', fields: { value: true } }),
  line('block', { id: 'x2', parentId: 'c1', boardId: 'b1', type: 'text', title: 'Two of them', fields: {} }),
  line('block', { id: 'm1', parentId: 'c1', boardId: 'b1', type: 'comment', title: 'Ordered', createAt: Date.UTC(2026, 8, 2) }),
  line('block', { id: 'i1', parentId: 'c1', boardId: 'b1', type: 'image', title: '', fields: { fileId: 'f.png' } }),
  line('block', { id: 'c2', parentId: 'b1', boardId: 'b1', type: 'card', title: 'Finished', fields: { properties: { pStatus: 'o2' } } }),
  line('block', { id: 'c3', parentId: 'b1', boardId: 'b1', type: 'card', title: 'Gone', deleteAt: 5, fields: {} }),
  line('block', { id: 'c4', parentId: 'b1', boardId: 'b1', type: 'card', title: 'Template', fields: { isTemplate: true } }),
  line('boardMember', { boardId: 'b1', userId: 'u9' }),
].join('\n');

test('the Focalboard API import discovers boards and reads their complete block collection', async () => {
  const { list, fetch, fetchForSync, listSyncFocalboardColumns } = await import('../models/lib/apiImport/focalboardapi.js');
  const { parseFocalboardApi } = await import('../models/lib/focalboardFormat.js');
  const rows = archive.split('\n').map(line => JSON.parse(line));
  const board = { ...rows.find(row => row.type === 'board').data, teamId: 'team1' };
  const blocks = rows.filter(row => row.type === 'block').map(row => row.data);
  const responses = new Map([
    ['/plugin/api/v2/teams', [{ id: 'team1' }]],
    ['/plugin/api/v2/teams/team1/boards', [board, { ...board, id: 'template', isTemplate: true }]],
    ['/plugin/api/v2/boards/b1', board],
    ['/plugin/api/v2/boards/b1/blocks?all=true', blocks],
  ]);
  const credentials = { url: 'https://boards.example.test/plugin', token: 'fixture' };
  const request = async (target, options) => {
    const url = new URL(target);
    assert.equal(url.origin, 'https://boards.example.test');
    assert.equal(options.method, 'GET');
    assert.equal(options.headers.Authorization, 'Bearer fixture');
    assert.equal(options.headers['X-Requested-With'], 'XMLHttpRequest');
    assert.ok(responses.has(url.pathname + url.search));
    return responses.get(url.pathname + url.search);
  };
  assert.deepEqual(await list(credentials, request), [{ id: 'b1', name: 'Plant' }]);
  assert.deepEqual(parseFocalboardApi(await fetch(credentials, 'b1', request)).tasks, parseFocalboard(archive).tasks);
  const { planListSyncReconcile } = await import('../models/lib/listSyncReconcile.js');
  const synced = parseFocalboardApi({ board, blocks: [{ ...blocks.find(block => block.id === 'c1'), title: 'Renamed' }] });
  const result = planListSyncReconcile({
    externalTasks: synced.tasks,
    existingCards: [{ _id: 'same-card', syncExternalId: 'c1', title: 'Original' }],
  });
  assert.equal(result.toCreate.length, 0);
  assert.equal(result.toUpdate[0].cardId, 'same-card');

  assert.deepEqual(await listSyncFocalboardColumns(credentials, 'b1', request), [
    { id: 'b1/pStatus/o1', name: 'Not started' }, { id: 'b1/pStatus/o2', name: 'Done' },
    { id: 'b1/pStatus/~', name: 'No Status' },
    { id: 'b1/pPri/h', name: 'Priority · High' }, { id: 'b1/pPri/~', name: 'No Priority' },
    { id: 'b1/pTags/t1', name: 'Tags · shop' }, { id: 'b1/pTags/t2', name: 'Tags · urgent' },
    { id: 'b1/pTags/~', name: 'No Tags' },
  ]);
  board.cardProperties[0].options[0].value = 'Done';
  const scoped = await fetchForSync(credentials, 'b1/pStatus/o1', request);
  assert.deepEqual(parseFocalboardApi(scoped).tasks.map(task => task.externalId), ['c1']);
  const tagged = await fetchForSync(credentials, 'b1/pTags/t2', request);
  assert.deepEqual(parseFocalboardApi(tagged).tasks.map(task => task.externalId), ['c1']);
  assert.equal(parseFocalboardApi(scoped).tasks[0].exclusiveMappedChoice, true);
  assert.equal(parseFocalboardApi(tagged).tasks[0].exclusiveMappedChoice, false);
  const missingProperties = { id: 'hidden', boardId: 'b1', parentId: 'b1', type: 'card', title: 'Partial read' };
  const blank = parseFocalboardApi({ ...scoped, blocks: [...blocks, missingProperties], columnTarget: ['pStatus', '~'] });
  assert.equal(blank.tasks.find(task => task.externalId === missingProperties.id).exclusiveMappedChoice, false);
  const priority = await fetchForSync(credentials, 'b1/pPri/h', request);
  board.cardProperties[1].name = 'Renamed priority';
  assert.deepEqual(parseFocalboardApi(priority).tasks.map(task => task.externalId), ['c1']);
  assert.throws(() => parseFocalboardApi({ ...scoped, columnTarget: ['pDate', 'h'] }), /no longer available/);
  await assert.rejects(fetchForSync(credentials, 'b1/o1', request), /column target/);
  const unassigned = { id: 'c5', boardId: 'b1', parentId: 'b1', type: 'card', title: 'Unassigned' };
  const unknownOption = { ...unassigned, id: 'c6', fields: { properties: { pStatus: 'unknown' } } };
  responses.set('/plugin/api/v2/boards/b1/blocks?all=true', [...blocks, unassigned, unknownOption]);
  const namesakes = (await listSyncFocalboardColumns(credentials, 'b1', request))
    .filter(({ id }) => /^b1\/pStatus\/o[12]$/.test(id));
  assert.deepEqual(namesakes, [
    { id: 'b1/pStatus/o1', name: 'Done (pStatus/o1)' }, { id: 'b1/pStatus/o2', name: 'Done (pStatus/o2)' },
  ]);

  const { default: liveCheck } = await import('../releases/live-tests/focalboardapi-import.mjs');
  const env = { WEKAN_LIVE_FOCALBOARD_URL: credentials.url, WEKAN_LIVE_FOCALBOARD_TOKEN: credentials.token,
    WEKAN_LIVE_FOCALBOARD_BOARD: 'b1' };
  assert.equal(await liveCheck({ env, readRequest: request, log() {} }), 'passed');

  const emptyColumn = await fetchForSync(credentials, 'b1/pStatus/~', request);
  assert.deepEqual(parseFocalboardApi(emptyColumn).tasks.map(task => task.externalId), ['c5']);

  await assert.rejects(fetch(credentials, '../outside', request), /board ID/);
  responses.set('/plugin/api/v2/boards/b1/blocks?all=true', [{ ...blocks[0], boardId: 'other' }]);
  await assert.rejects(fetch(credentials, 'b1', request), /Focalboard block/);
});

test('Focalboard Sync uses the primary date property and distinguishes clears from omissions', async () => {
  const { parseFocalboardApi } = await import('../models/lib/focalboardFormat.js');
  const board = { title: 'Board', cardProperties: [
    { id: 'due', name: 'Schedule', type: 'date' },
    { id: 'other', name: 'Review', type: 'date' },
  ] };
  const from = Date.UTC(2026, 8, 1);
  const to = Date.UTC(2026, 8, 4);
  const read = properties => {
    const [task] = parseFocalboardApi({
      board, blocks: [{ id: 'card', title: 'Card', type: 'card', fields: { properties } }],
    }, { syncFields: ['dueDate', 'startDate'] }).tasks;
    return [task.startDate, task.dueDate];
  };
  assert.deepEqual(read({ due: { from, to } }), ['2026-09-01T00:00:00.000Z', '2026-09-04T00:00:00.000Z']);
  assert.deepEqual(read({ due: { from } }), ['', '2026-09-01T00:00:00.000Z']);
  assert.deepEqual(read({ due: null, other: { from } }), ['', '']);
  assert.deepEqual(read({ other: { from } }), [undefined, undefined]);
  assert.deepEqual(read({ due: { from, to: 'invalid' } }), [undefined, undefined]);
  assert.deepEqual(read({ due: { from: 8640000000000001 } }), [undefined, undefined]);
});

test('Focalboard Sync mirrors complete label options without changing local ownership', async () => {
  const { parseFocalboardApi } = await import('../models/lib/focalboardFormat.js');
  const { selectedIssueLabelNames, planIssueLabels } = require('../models/lib/listSyncIssueDetails.js');
  const board = { title: 'Board', cardProperties: [
    { id: 'status', name: 'Status', type: 'select', options: statusOptions },
    { id: 'labels', name: 'Labels', type: 'multiSelect', options: [{ id: 'remote', value: 'Remote' }] },
  ] };
  const labels = value => {
    const [task] = parseFocalboardApi({
      board, blocks: [{ id: 'card', title: 'Card', type: 'card', fields: { properties: { status: 'o1', labels: value } } }],
    }, { syncFields: ['labels'] }).tasks;
    return selectedIssueLabelNames(task, 'focalboardapi');
  };
  assert.deepEqual(labels(['remote']), ['Remote']);
  assert.equal(labels(['unknown']), undefined);
  assert.equal(labels(undefined), undefined);
  assert.deepEqual(labels([]), []);
  assert.deepEqual(planIssueLabels({ labelIds: ['source', 'local'], syncLabelIds: ['source'] }, labels([]), new Map(), true),
    { labelIds: ['local'], syncLabelIds: [] });
});

test('Focalboard checklist Sync uses stable checkbox IDs and skips incomplete content', async () => {
  const { parseFocalboardApi } = await import('../models/lib/focalboardFormat.js');
  const board = { title: 'Board' };
  const read = (contentOrder, blocks) => parseFocalboardApi({
    board, blocks: [{ id: 'card', title: 'Card', type: 'card', fields: { contentOrder } }, ...blocks],
  }, { syncFields: ['checklists'] }).tasks[0].focalboardChecklist;
  const checkbox = { id: 'checkbox', parentId: 'card', type: 'checkbox', title: 'Work', fields: { value: false } };
  assert.deepEqual(read(['checkbox', 'checkbox'], [checkbox]),
    [{ externalId: 'checkbox', title: 'Work', sort: 0, isFinished: false }]);
  assert.deepEqual(read(['checkbox'], [{ ...checkbox, title: 'Renamed', fields: { value: true } }]),
    [{ externalId: 'checkbox', title: 'Renamed', sort: 0, isFinished: true }]);
  assert.equal(read(['checkbox'], []), undefined);
  assert.equal(read(['checkbox'], [{ ...checkbox, fields: {} }]), undefined);
  assert.deepEqual(read([], []), []);
});

test('a board.jsonl maps to lists, labels, dates, description, checklist and comments', () => {
  const parsed = parseFocalboard(archive);
  assert.deepEqual([parsed.board.name, parsed.columns.map(c => c.title)], ['Plant', ['Not started', 'Done']]);
  const [card, done] = parsed.tasks;
  assert.equal(parsed.tasks.length, 2, 'deleted cards and templates are not imported');
  assert.deepEqual(parsed.tasks.map(task => task.externalId), ['c1', 'c2']);
  const [renamed] = parseFocalboard(archive.replace('Order valves', 'Order replacement valves')).tasks;
  assert.equal(renamed.externalId, card.externalId);

  assert.deepEqual([card.title, card.column_name, card.description], ['Order valves', 'Not started', 'Two of them']);
  assert.deepEqual(card.tags, ['Priority:High', 'Tags:shop', 'Tags:urgent']);
  assert.deepEqual([card.date_started.slice(0, 10), card.date_due.slice(0, 10)], ['2026-10-01', '2026-10-10']);
  assert.deepEqual(card.checklists, [{ title: 'Checklist', items: [{ title: 'Call vendor', done: true }] }]);
  assert.deepEqual(card.comments.map(c => c.text), ['Ordered']);
  assert.deepEqual(card.custom_fields, { Estimate: '3' });
  assert.equal(done.column_name, 'Done');
  const reasons = parsed.unsupported.map(u => u.reason).join('\n');
  for (const text of ['person property Owner', 'a Focalboard image', 'card template', 'Focalboard member'])
    assert.ok(reasons.includes(text), text);
});

test('older archives: the board as the first block; no group-by view uses the first select', () => {
  const old = [line('block', { id: 'b1', type: 'board', title: 'Old', fields: { cardProperties: [
    { id: 'p', name: 'Stage', type: 'select', options: [{ id: 'a', value: 'Doing' }] }] } }),
  line('block', { id: 'c', parentId: 'b1', type: 'card', title: 'Card', fields: { properties: { p: 'a' } } }),
  line('block', { id: 'd', parentId: 'b1', type: 'card', title: 'No stage', fields: {} })].join('\n');
  const parsed = parseFocalboard(old);
  assert.deepEqual(parsed.tasks.map(t => t.column_name), ['Doing', 'No Stage']);
});

test('negative: not an archive', () => {
  assert.throws(() => parseFocalboard('not json'), /not JSON/);
  assert.throws(() => parseFocalboard(line('block', { id: 'c', type: 'card' })), /no board line/);
  assert.throws(() => parseFocalboard('{"foo":1}\n{"bar":2}'), /not an archive line/);
});

test('export writes what the import reads back', () => {
  const text = formatFocalboard({ board: { _id: 'w', title: 'WeKan board' }, lists: [{ title: 'To Do' }, { title: 'Done' }],
    items: [{ cardId: 'k1', title: 'Pump', description: 'Two', listTitle: 'To Do', labels: ['shop'],
      dueAt: '2026-10-10T00:00:00.000Z', startAt: '2026-10-01T00:00:00.000Z', createdAt: '2026-09-01T00:00:00.000Z',
      checklists: [{ title: 'Steps', items: [{ title: 'Cut', done: true }] }], comments: [{ text: 'Noted', author: 'xet7' }],
      customFields: { Estimate: 3 } },
    { cardId: 'k2', title: 'Shipped', listTitle: 'Done', labels: [] }] }, { now: 1000 });
  assert.equal(JSON.parse(text.split('\n')[0]).version, 1, 'Focalboard\'s header line');
  const back = parseFocalboard(text);
  assert.deepEqual(back.columns.map(c => c.title), ['To Do', 'Done']);
  const [pump, shipped] = back.tasks;
  assert.deepEqual([pump.title, pump.column_name, pump.description, pump.tags], ['Pump', 'To Do', 'Two', ['shop']]);
  assert.deepEqual([pump.date_started.slice(0, 10), pump.date_due.slice(0, 10)], ['2026-10-01', '2026-10-10']);
  assert.deepEqual(pump.checklists[0].items, [{ title: 'Cut', done: true }]);
  assert.deepEqual(pump.comments.map(c => c.text), ['xet7: Noted']);
  assert.deepEqual(pump.custom_fields, { Estimate: '3' });
  assert.equal(shipped.column_name, 'Done');
  assert.equal(formatFocalboard({ board: { _id: 'w' }, items: [] }, { now: 1 }),
    formatFocalboard({ board: { _id: 'w' }, items: [] }, { now: 1 }), 'deterministic');
});

test('Focalboard Sync updates a comment by block ID and preserves local and missing comments', async () => {
  const { parseFocalboardApi } = await import('../models/lib/focalboardFormat.js');
  const { planIssueComments } = require('../models/lib/listSyncIssueDetails.js');
  const data = {
    board: { id: 'board', title: 'Board' },
    blocks: [
      { id: 'card', type: 'card', title: 'Card' },
      { id: 'remote', type: 'comment', parentId: 'card', title: 'Revised' },
    ],
  };
  const existing = [
    { _id: 'stored', syncCommentId: 'focalboard:remote', text: 'Original' },
    { _id: 'missing', syncCommentId: 'focalboard:missing', text: 'Earlier' },
    { _id: 'local', text: 'Original' },
  ];
  const [task] = parseFocalboardApi(data, { syncFields: ['comments'] }).tasks;
  assert.equal(parseFocalboardApi(data).tasks[0].comments[0].externalId, undefined);
  assert.equal(planIssueComments(task).insertComments[0].syncCommentId, 'focalboard:remote');
  assert.deepEqual(planIssueComments(task, existing), {
    insertComments: [], updateComments: [{ _id: 'stored', text: 'Revised' }], removeComments: [],
  });
});

test('linked imports use the board view, including duplicate option names and empty selections', async () => {
  const { parseFocalboardApi } = await import('../models/lib/focalboardFormat.js');
  const { plannedApiImportSource } = require('../models/lib/listSyncSourceIdentity');
  const url = 'https://boards.example.test/site';
  const plan = key => plannedApiImportSource('focalboardapi', url + '/api/v2/', key);
  assert.deepEqual(plan('board'), { type: 'focalboardapi', url, projectKey: 'board' });
  for (const id of ['board/stage/one', 'a'.repeat(101), 7, '']) assert.equal(plan(id), undefined);
  const stage = { id: 'stage', name: 'Stage', type: 'select', options: [
    { id: 'one', value: 'Review' }, { id: 'two', value: 'Review' }, { id: 'unused', value: 'Cards' },
  ] };
  const board = { id: 'board', title: 'Board', cardProperties: [
    { id: 'other', name: 'Other', type: 'select', options: statusOptions }, stage,
  ] };
  const blocks = [{ id: 'view', type: 'view', fields: { viewType: 'board', groupById: 'stage' } },
    ...[{ stage: 'two' }, { stage: 'one' }, {}, { stage: 'unknown' }, undefined].map((properties, index) =>
      ({ id: 'card' + index, type: 'card', title: 'Task', fields: { properties } }))];
  const linked = () => parseFocalboardApi({ board, blocks }, { linkedImport: true });
  const result = linked();
  assert.deepEqual(result.tasks.map(task => result.importStatusIds[task.column_name]),
    ['stage/two', 'stage/one', 'stage/~', undefined, undefined]);
  assert.equal(result.importStatusIds.Cards, 'stage/unused');
  assert.equal(parseFocalboardApi({ board, blocks }).importStatusIds, undefined);
  stage.options.push({ id: 'one', value: 'Duplicate' });
  assert.equal(linked().importStatusIds, undefined);
});
