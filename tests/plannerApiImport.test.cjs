'use strict';

const assert = require('node:assert/strict');
const { test } = require('node:test');
const credentials = { token: 'fixture' };
const plan = { id: 'Plan_1', title: 'Release' };
const task = { id: 'Task_1', planId: plan.id, title: 'First', bucketId: 'Bucket_1', percentComplete: 100,
  startDateTime: null, dueDateTime: '2026-12-11T09:00:00+02:00', hasDescription: true, checklistItemCount: 1 };

test('Planner imports plan tasks, buckets and details and retains stable IDs for Sync', async () => {
  const client = await import('../models/lib/apiImport/plannerapi.js');
  const { parsePlannerApi } = await import('../models/lib/plannerApiFormat.js');
  const { scopedExternalDocument } = await import('../models/lib/scopedExternalImport.js');
  const { selectSyncTextFields } = require('../models/lib/listSyncTextMerge.js');
  const request = async (target, options) => {
    assert.equal(options.headers.Authorization, 'Bearer fixture');
    const endpoint = new URL(target);
    assert.equal(endpoint.origin, 'https://graph.microsoft.com');
    switch (endpoint.pathname) {
      case '/v1.0/me/planner/plans': return { value: [plan] };
      case '/v1.0/planner/plans/Plan_1': return plan;
      case '/v1.0/planner/plans/Plan_1/buckets': return { value: [{ id: 'Bucket_1', planId: plan.id, name: 'Review' }] };
      case '/v1.0/planner/plans/Plan_1/tasks':
        return endpoint.search ? { value: [{ ...task, id: 'Task_2', dueDateTime: null, percentComplete: 0,
          hasDescription: false, checklistItemCount: 0 }] } : { value: [task],
          '@odata.nextLink': target + '?$skiptoken=next' };
      case '/v1.0/planner/tasks/Task_1/details':
        return { id: 'Task_1', description: 'Review [draft]', checklist: { item: { title: 'Read', isChecked: true } } };
      default: assert.fail(endpoint.pathname);
    }
  };
  assert.deepEqual(await client.list(credentials, request), [{ id: 'Plan_1', name: 'Release' }]);
  const raw = await client.fetch(credentials, plan.id, request, ['description', 'dates', 'checklists']);
  const parsed = parsePlannerApi(raw);
  assert.deepEqual(parsed.columns, [{ title: 'Review' }]);
  assert.deepEqual(parsed.tasks.map(task => task.externalId), ['Task_1', 'Task_2']);
  assert.equal(parsed.tasks[0].description, 'Review \\[draft\\]');
  assert.equal(parsed.tasks[1].description, '');
  assert.deepEqual(parsed.tasks[0].checklists, [{ title: 'Checklist', items: [{ title: 'Read', done: true }] }]);
  assert.equal(parsed.tasks[0].dueComplete, true);
  assert.equal(parsed.tasks[0].startDate, '');
  assert.equal(parsed.tasks[1].dueComplete, false);
  assert.equal(parsed.tasks[1].dueDate, '');
  const scope = scopedExternalDocument({ scopedApiSource: 'plannerapi', scopedApiDocument: raw });
  assert.equal(scope.cards[0].dueAt.toISOString(), '2026-12-11T07:00:00.000Z');
  assert.equal(scope.checklistItems[0].isFinished, true);
  const titleOnly = parsePlannerApi(await client.fetchForSync(credentials, plan.id, request, ['title']));
  assert.equal(titleOnly.tasks[0].description, undefined);
  assert.equal(selectSyncTextFields(titleOnly.tasks, ['title'])[0].dueComplete, undefined);
});

test('Planner rejects unscoped pagination and keeps inaccessible descriptions unavailable', async () => {
  const client = await import('../models/lib/apiImport/plannerapi.js');
  const { parsePlannerApi } = await import('../models/lib/plannerApiFormat.js');
  await assert.rejects(client.list(credentials, async () => ({
    value: [plan], '@odata.nextLink': 'https://graph.microsoft.com/v1.0/me/planner/tasks',
  })), /unexpected page address/);
  const request = async address => {
    if (address.endsWith('/Plan_1')) return plan;
    if (address.endsWith('/buckets')) return { value: [] };
    if (address.endsWith('/tasks')) return { value: [task] };
    throw Object.assign(new Error('Denied'), { status: 403 });
  };
  const raw = await client.fetchForSync(credentials, plan.id, request, ['description']);
  assert.equal(parsePlannerApi(raw).tasks[0].description, undefined);
  assert.match(parsePlannerApi(raw).warnings[0].reason, /unavailable/);
  await assert.rejects(client.fetch(credentials, plan.id, address =>
    address.endsWith('/tasks') ? { value: [{ ...task, planId: 'Other' }] } : request(address), ['title']), /Invalid or repeated/);
});

test('Planner imports and mirrors categories without clearing labels when plan details are hidden', async () => {
  const client = await import('../models/lib/apiImport/plannerapi.js');
  const { parsePlannerApi } = await import('../models/lib/plannerApiFormat.js');
  const { selectedIssueLabelNames, planIssueLabels } = require('../models/lib/listSyncIssueDetails.js');
  let denied = false;
  let catalogReads = 0;
  const request = async address => {
    if (address.endsWith('/Plan_1')) return plan;
    if (address.endsWith('/buckets')) return { value: [] };
    if (address.endsWith('/tasks')) return { value: [
      { ...task, appliedCategories: { category1: true, category17: true, category3: false } },
      { ...task, id: 'Task_2', appliedCategories: {} },
      { ...task, id: 'Task_3' },
    ] };
    assert.ok(address.endsWith('/Plan_1/details'));
    catalogReads++;
    if (denied) throw Object.assign(new Error('Denied'), { status: 403 });
    return { id: plan.id, categoryDescriptions: { category1: 'Launch', category17: null } };
  };
  const labelsFor = task => selectedIssueLabelNames(task, 'plannerapi');
  const raw = await client.fetch(credentials, plan.id, request, ['labels']);
  const parsed = parsePlannerApi(raw, ['labels']);
  assert.deepEqual(parsed.tasks.map(labelsFor), [['Launch', 'Planner category 17'], [], undefined]);
  const card = { labelIds: ['local', 'prior'], syncLabelIds: ['prior'] };
  const labelIds = new Map([['Launch', 'launch'], ['Planner category 17', 'default']]);
  assert.deepEqual(planIssueLabels(card, labelsFor(parsed.tasks[0]), labelIds).labelIds, ['local', 'launch', 'default']);
  assert.deepEqual(planIssueLabels(card, labelsFor(parsed.tasks[1]), labelIds).labelIds, ['local']);
  denied = true;
  const partial = parsePlannerApi(await client.fetchForSync(credentials, plan.id, request, ['labels']));
  assert.deepEqual(partial.tasks.map(labelsFor), [undefined, [], undefined]);
  assert.match(partial.warnings[0].reason, /unavailable/);
  const titleOnly = await client.fetchForSync(credentials, plan.id, request, ['title']);
  assert.equal(titleOnly.tasks[0].appliedCategories, undefined);
  assert.equal(catalogReads, 2);
});

test('Planner imports Graph reference links without sending a request to their destinations', async () => {
  const client = await import('../models/lib/apiImport/plannerapi.js');
  const { parsePlannerApi } = await import('../models/lib/plannerApiFormat.js');
  const { scopedExternalDocument } = await import('../models/lib/scopedExternalImport.js');
  const fields = ['description', 'attachments'];
  let detailsRead = 0;
  const request = async address => {
    const endpoint = new URL(address);
    assert.equal(endpoint.origin, 'https://graph.microsoft.com');
    if (address.endsWith('/Plan_1')) return plan;
    if (address.endsWith('/buckets')) return { value: [] };
    if (address.endsWith('/tasks')) return { value: [{ ...task, hasDescription: false, referenceCount: 1 }] };
    assert.ok(address.endsWith('/Task_1/details'));
    detailsRead++;
    return { id: 'Task_1', references: {
      'https%3A//docs%2Eexample%2Etest/Design%2520draft%2Epdf?x=1&y=2': { alias: 'Design [draft]' },
      'javascript%3Aalert(1)': { alias: 'Invalid' },
      'https%3A//person%40docs%2Eexample%2Etest/secret': { alias: 'Credentials' },
    } };
  };
  const raw = await client.fetch(credentials, plan.id, request, fields);
  const parsed = parsePlannerApi(raw, fields);
  const expected = '- [Design \\[draft\\]](<https://docs.example.test/Design%20draft.pdf?x=1&amp;y=2>)';
  assert.equal(parsed.tasks[0].description, expected);
  assert.match(parsed.warnings[0].reason, /links were invalid/);
  const scope = { scopedApiSource: 'plannerapi', scopedApiDocument: raw };
  assert.equal(scopedExternalDocument(scope, { importFields: fields }).cards[0].description, expected);
  assert.equal(scopedExternalDocument(scope, { importFields: ['description'] }).cards[0].description, '');
  const synced = await client.fetchForSync(credentials, plan.id, request, fields);
  assert.equal(parsePlannerApi(synced).tasks[0].description, '');
  assert.equal(detailsRead, 1);
});

test('Planner reads only assigned profiles and excludes mail from import results', async () => {
  const client = await import('../models/lib/apiImport/plannerapi.js');
  const { parsePlannerApi } = await import('../models/lib/plannerApiFormat.js');
  const { importedPeople } = await import('../models/lib/importMembersMode.js');
  const alex = '11111111-2222-4444-8888-555555555555';
  const drew = '11111111-2222-4444-8888-555555555556';
  const request = async (address, options) => {
    if (address.endsWith('/Plan_1')) return plan;
    if (address.endsWith('/buckets')) return { value: [] };
    if (address.endsWith('/tasks')) return { value: [
      { ...task, assignments: { [alex]: {}, [drew]: {} } },
      { ...task, id: 'Task_2', assignments: {} }, { ...task, id: 'Task_3' },
    ] };
    assert.ok(address.endsWith('/$batch'));
    assert.equal(options.method, 'POST');
    assert.deepEqual(options.body.requests.map(row => row.id), [alex, drew]);
    return { responses: [
      { id: drew, status: 403 },
      { id: alex, status: 200, body: { id: alex, displayName: 'Alex', mail: 'alex@example.test' } },
    ] };
  };
  const raw = await client.fetch(credentials, plan.id, request, ['people']);
  assert.doesNotMatch(JSON.stringify(raw), /alex@example/);
  const { tasks } = parsePlannerApi(raw, ['people']);
  assert.deepEqual(importedPeople(tasks), [
    { key: 'planner:' + alex, name: 'Alex' }, { key: 'planner:' + drew, name: 'planner:' + drew },
  ]);
  const sync = await client.fetchForSync(credentials, plan.id, request, ['plannerPeople']);
  assert.deepEqual([...sync.memberSnapshots], [
    ['Task_1', { emails: ['alex@example.test'], complete: false }], ['Task_2', { emails: [], complete: true }],
  ]);
  assert.equal(sync.people, undefined);
});

test('Planner checklist Sync exposes stable item IDs only from complete task details', async () => {
  const { parsePlannerApi } = await import('../models/lib/plannerApiFormat.js');
  const graphChecklist = {
    '00000000-0000-0000-0000-000000000002': { title: 'Second', isChecked: false, orderHint: 'b' },
    '00000000-0000-0000-0000-000000000001': { title: 'First', isChecked: true, orderHint: 'a' },
  };
  const rows = [
    { ...task, checklistItemCount: 2, details: { checklist: graphChecklist } },
    { ...task, id: 'Task_2', checklistItemCount: 3, details: { checklist: graphChecklist } },
    { ...task, id: 'Task_3', checklistItemCount: 0 },
    { ...task, id: 'Task_4', checklistItemCount: 1, detailsUnavailable: true },
  ];
  const parsed = parsePlannerApi({ plannerApi: true, plan, buckets: [], tasks: rows }, ['checklists']);
  assert.deepEqual(parsed.tasks[0].plannerChecklist, [
    { externalId: Object.keys(graphChecklist)[1], sort: 0, title: 'First', isFinished: true },
    { externalId: Object.keys(graphChecklist)[0], sort: 1, title: 'Second', isFinished: false },
  ]);
  assert.equal(parsed.tasks[1].plannerChecklist, undefined);
  assert.deepEqual(parsed.tasks[2].plannerChecklist, []);
  assert.equal(parsed.tasks[3].plannerChecklist, undefined);
  assert.match(parsed.warnings[0].reason, /partly read/);
});

test('Planner PATCH uses the current ETag, checks plan and local state, and verifies date clears', async () => {
  const { updatePlannerTask } = await import('../models/lib/apiImport/plannerapi.js');
  const current = { ...task, '@odata.etag': 'W/"version-1"' };
  const writes = [];
  let row = current;
  const request = async (target, options) => {
    assert.equal(target, 'https://graph.microsoft.com/v1.0/planner/tasks/Task_1');
    assert.equal(options.headers.Authorization, 'Bearer fixture');
    if (options.method === 'GET') return row;
    assert.equal(options.method, 'PATCH');
    assert.equal(options.headers['If-Match'], 'W/"version-1"');
    assert.equal(options.emptyStatus, 204);
    writes.push(options.body);
    row = { ...row, ...options.body, startDateTime: '2026-12-11T07:00:00Z' };
  };
  const changes = { title: 'Edited', dueComplete: false, dueDate: '', startDate: '2026-12-11T07:00:00.000Z' };
  assert.equal(await updatePlannerTask(credentials, plan.id, task, request, changes, async () => false), false);
  assert.equal(await updatePlannerTask(credentials, plan.id, { ...task, title: 'Old' }, request, changes, async () => true), false);
  assert.equal(writes.length, 0);
  assert.equal(await updatePlannerTask(credentials, plan.id, task, request, changes, async () => true), true);
  assert.deepEqual(writes, [{ title: 'Edited', percentComplete: 0, dueDateTime: null,
    startDateTime: '2026-12-11T07:00:00.000Z' }]);
  row = { ...current, planId: 'Other' };
  await assert.rejects(updatePlannerTask(credentials, plan.id, task, request, changes, async () => true), /confirm the task/);
  assert.equal(writes.length, 1);
});

test('Planner date Sync compares equivalent Graph and WeKan timestamps', () => {
  const { planSyncTextMerge } = require('../models/lib/listSyncTextMerge.js');
  const card = { _id: 'card', syncExternalId: 'Task_1', syncSourceType: 'plannerapi',
    dueDate: '2026-12-11T07:00:00.000Z', syncLastSource: { dueDate: task.dueDateTime } };
  const result = planSyncTextMerge([{ externalId: 'Task_1', dueDate: '2026-12-12T07:00:00Z' }], [card]);
  assert.deepEqual(result.conflicts, []);
  assert.equal(result.tasks[0].dueDate, '2026-12-12T07:00:00Z');
});

test('Planner description write-back uses the details ETag and accepts reversible plain text', async () => {
  const { plannerPlainDescription } = await import('../models/lib/plannerApiFormat.js');
  const { updatePlannerDescription } = await import('../models/lib/apiImport/plannerapi.js');
  assert.equal(plannerPlainDescription('Review \\[draft\\]\nNext line'), 'Review [draft]\nNext line');
  assert.equal(plannerPlainDescription(''), '');
  for (const formatted of ['**Bold**', '# Heading', '- item']) assert.equal(plannerPlainDescription(formatted), undefined);
  const remote = { ...task, details: { description: 'Original' } };
  let details = { id: task.id, description: 'Original', references: { keep: {} }, '@odata.etag': 'W/"details-3"' };
  const writes = [];
  const request = async (target, options) => {
    if (target.endsWith('/Task_1')) return remote;
    assert.ok(target.endsWith('/Task_1/details'));
    if (options.method === 'GET') return details;
    assert.equal(options.headers['If-Match'], 'W/"details-3"');
    assert.equal(options.emptyStatus, 204);
    writes.push(options.body);
    details = { ...details, ...options.body };
  };
  assert.equal(await updatePlannerDescription(credentials, plan.id, remote, request, 'Edited', async () => false), false);
  assert.equal(await updatePlannerDescription(credentials, plan.id, remote, request, 'Edited', async () => true), true);
  assert.deepEqual(writes, [{ description: 'Edited' }]);
  assert.deepEqual(details.references, { keep: {} });
  assert.equal(await updatePlannerDescription(credentials, plan.id, remote, request, 'Another edit', async () => true), false);
  assert.equal(writes.length, 1);
});

test('Planner API completion metadata, priority and source identifiers reach workbook export', async () => {
  const client = await import('../models/lib/apiImport/plannerapi.js');
  const { parsePlannerApi } = await import('../models/lib/plannerApiFormat.js');
  const { formatPlannerRows, PLANNER_COLUMNS } = await import('../models/lib/plannerFormat.js');
  const author = '11111111-2222-4444-8888-555555555555';
  const closer = '11111111-2222-4444-8888-555555555556';
  const fields = ['custom-fields', 'people', 'dates'];
  const request = async (address, options) => {
    if (address.endsWith('/Plan_1')) return plan;
    if (address.endsWith('/buckets')) return { value: [] };
    if (address.endsWith('/tasks')) return { value: [
      { ...task, priority: 1, createdBy: { user: { id: author } }, completedBy: { user: { id: closer } },
        completedDateTime: '2026-12-11T08:30:00Z' },
      { ...task, id: 'Task_2', priority: 7, percentComplete: 42 },
    ] };
    assert.ok(address.endsWith('/$batch'));
    assert.deepEqual(options.body.requests.map(request => request.id), [author, closer]);
    return { responses: [
      { id: closer, status: 200, body: { id: closer, displayName: 'Drew' } },
      { id: author, status: 200, body: { id: author, displayName: 'Alex' } },
    ] };
  };
  const { tasks } = parsePlannerApi(await client.fetch(credentials, plan.id, request, fields), fields);
  assert.deepEqual(tasks[0].custom_fields, { 'Planner task ID': 'Task_1', 'Planner progress (%)': 100,
    Progress: 'Completed', Priority: 'Urgent', 'Completed By': 'Drew' });
  assert.equal(tasks[0].requested_by, 'Alex');
  assert.equal(tasks[0].date_end, '2026-12-11T08:30:00Z');
  assert.equal(tasks[1].custom_fields['Planner progress (%)'], 42);
  assert.equal(tasks[1].custom_fields.Progress, 'In progress');
  assert.equal(tasks[1].custom_fields.Priority, 'Medium');
  const formatted = formatPlannerRows({ items: tasks.map(task => ({
    cardId: 'wekan-' + task.externalId, title: task.title, customFields: task.custom_fields, endAt: task.date_end,
    creator: 'Importer', requestedBy: task.requested_by,
  })) });
  const first = formatted.rows[5];
  for (const [field, value] of Object.entries({
    'Task ID': 'Task_1', Progress: 'Completed', Priority: 'Urgent', 'Completed By': 'Drew', 'Created By': 'Alex',
  })) assert.equal(first[PLANNER_COLUMNS.indexOf(field)], value);
  assert.ok(first[PLANNER_COLUMNS.indexOf('Completed Date')]);
});

test('Planner bucket Sync reads only the selected bucket and skips tasks that moved before write-back', async () => {
  const { fetchForSync, updatePlannerTask, updatePlannerDescription } = await import('../models/lib/apiImport/plannerapi.js');
  const scope = plan.id + '/' + task.bucketId;
  const writes = [];
  let currentBucket = 'Bucket_2';
  const request = async (target, options) => {
    const { pathname } = new URL(target);
    if (options.method === 'PATCH') {
      writes.push(pathname);
      return null;
    }
    const planPath = '/v1.0/planner/plans/' + plan.id;
    if (pathname === planPath) return plan;
    if (pathname === planPath + '/buckets') return { value: ['Bucket_1', 'Bucket_2']
      .map(id => ({ id, planId: plan.id, name: id })) };
    if (pathname === planPath + '/tasks') return { value: [task, { ...task, id: 'Task_2', bucketId: 'Bucket_2' }] };
    if (pathname.endsWith('/details')) return { id: task.id, description: '' };
    return { ...task, bucketId: currentBucket, '@odata.etag': 'W/"fixture"' };
  };
  const raw = await fetchForSync(credentials, scope, request, ['title']);
  assert.deepEqual(raw.tasks.map(row => row.id), [task.id]);
  assert.deepEqual(raw.buckets.map(row => row.id), [task.bucketId]);
  await assert.rejects(fetchForSync(credentials, plan.id + '/missing', request, ['title']), /selected bucket/);
  assert.equal(await updatePlannerTask(credentials, scope, task, request, { title: 'Edited' }, async () => true), false);
  currentBucket = task.bucketId;
  assert.equal(await updatePlannerDescription(credentials, scope, { ...task, hasDescription: false }, request, 'Edited',
    async () => { currentBucket = 'Bucket_2'; return true; }), false);
  assert.deepEqual(writes, []);
});

test('Planner import and bucket lookup keep same-name buckets distinct', async () => {
  const { listPlannerBuckets } = await import('../models/lib/apiImport/plannerapi.js');
  const { parsePlannerApi } = await import('../models/lib/plannerApiFormat.js');
  const buckets = [
    { id: 'Bucket_1', planId: plan.id, name: 'Review' },
    { id: 'Bucket_2', planId: plan.id, name: 'Review' },
    { id: 'Bucket_3', planId: plan.id, name: 'Review (Bucket_1)' },
  ];
  const request = async address => {
    const { pathname } = new URL(address);
    if (pathname === '/v1.0/planner/plans/Plan_1') return plan;
    assert.equal(pathname, '/v1.0/planner/plans/Plan_1/buckets');
    return { value: buckets };
  };
  const names = ['Review (Bucket_1) (2)', 'Review (Bucket_2)', 'Review (Bucket_1)'];
  assert.deepEqual(await listPlannerBuckets(credentials, plan.id, request),
    buckets.map((bucket, index) => ({ id: bucket.id, name: names[index] })));
  const parsed = parsePlannerApi({ plannerApi: true, plan, buckets, tasks: [task, { ...task, id: 'Task_2', bucketId: 'Bucket_2' }] });
  assert.deepEqual(parsed.columns, names.map(title => ({ title })));
  assert.deepEqual(parsed.tasks.map(card => card.column_name), names.slice(0, 2));
});

test('Planner suggests bucket IDs for same-name and empty lists and skips an ambiguous fallback', async () => {
  const { parsePlannerApi } = await import('../models/lib/plannerApiFormat.js');
  const { plannedApiImportSource } = require('../models/lib/listSyncSourceIdentity');
  const source = key => plannedApiImportSource('plannerapi', undefined, key);
  assert.deepEqual(source(plan.id), { type: 'plannerapi', url: 'https://graph.microsoft.com', projectKey: plan.id });
  for (const key of ['Plan_1/Bucket_1', 'Plan.1', '', 1]) assert.equal(source(key), undefined);
  const buckets = ['Review', 'Review', 'Imported'].map((name, i) => ({
    id: 'Bucket_' + (i + 1), name, planId: plan.id,
  }));
  const parse = tasks => parsePlannerApi({ plannerApi: true, plan, buckets, tasks }).importStatusIds;
  const reviews = { 'Review (Bucket_1)': 'Bucket_1', 'Review (Bucket_2)': 'Bucket_2' };
  assert.deepEqual(parse([task]), { ...reviews, Imported: 'Bucket_3' });
  assert.deepEqual(parse([task, { ...task, id: 'Task_2', bucketId: 'Unknown' }]), reviews);
});

test('Planner normalizes Graph timestamps before Sync and distinguishes invalid dates from clears', async () => {
  const { parsePlannerApi } = await import('../models/lib/plannerApiFormat.js');
  const { validateListSyncTasks } = await import('../models/lib/listSyncReconcile.js');
  const read = (startDateTime, dueDateTime) => {
    const { tasks } = parsePlannerApi({ plannerApi: true, plan, buckets: [{ id: task.bucketId, planId: plan.id, name: 'Review' }],
      tasks: [{ ...task, startDateTime, dueDateTime }] });
    validateListSyncTasks(tasks);
    return tasks[0];
  };
  const dated = read('2026-12-11T00:30:00+02:00', '2026-12-11T09:00:00.1234567Z');
  assert.equal(dated.startDate, '2026-12-10T22:30:00.000Z');
  assert.equal(dated.dueDate, '2026-12-11T09:00:00.123Z');
  const cleared = read('2026-12-11T07:00:00Z', null);
  assert.equal(cleared.startDate, '2026-12-11T07:00:00.000Z');
  assert.equal(cleared.dueDate, '');
  const invalid = read('2026-12-11T24:00:00Z', '2026-02-29T07:00:00Z');
  assert.equal(invalid.startDate, undefined);
  assert.equal(invalid.dueDate, undefined);
});

test('Planner live check compares paginated buckets and detects checklist changes', async () => {
  const { default: run } = await import('../releases/live-tests/plannerapi-import.mjs');
  const env = { WEKAN_LIVE_PLANNER_TOKEN: 'fixture', WEKAN_LIVE_PLANNER_PLAN: plan.id };
  let reads = 0;
  let changed = false;
  let otherBucket = 'Other';
  const request = async (target, options) => {
    const url = new URL(target);
    assert.equal(options.method, 'GET');
    assert.equal(options.headers.Authorization, 'Bearer fixture');
    const page = (first, last) => url.search ? { value: [last] }
      : { value: [first], '@odata.nextLink': target + '?$skiptoken=next' };
    switch (url.pathname) {
      case '/v1.0/me/planner/plans': return { value: [plan] };
      case '/v1.0/planner/plans/Plan_1': return plan;
      case '/v1.0/planner/plans/Plan_1/buckets': {
        const first = { id: task.bucketId, planId: plan.id, name: 'Review' };
        return page(first, { ...first, id: 'Other' });
      }
      case '/v1.0/planner/plans/Plan_1/tasks':
        return page({ ...task, appliedCategories: { category1: true } },
          { ...task, id: 'Task_2', bucketId: otherBucket, hasDescription: false, checklistItemCount: 0 });
      case '/v1.0/planner/plans/Plan_1/details':
        return { id: plan.id, categoryDescriptions: { category1: 'Planning' } };
      case '/v1.0/planner/tasks/Task_1/details':
        reads++;
        return { id: task.id, description: 'Private', checklist: {
          item: { title: 'Review', isChecked: changed && reads === 2, orderHint: '!' },
        } };
      default: assert.fail(url.pathname);
    }
  };
  const log = line => assert.match(line, /Bucket pages 2, task pages 2/);
  assert.equal(await run({ env, request, log }), 'passed');
  assert.equal(reads, 2);
  otherBucket = null;
  assert.equal(await run({ env, request, log }), 'passed');
  reads = 0;
  changed = true;
  await assert.rejects(run({ env, request, log }), /differs from the plan/);
});

test('Planner maps explicit null buckets separately and rechecks membership before writing', async () => {
  const { fetchForSync, listSyncPlannerBuckets, updatePlannerTask, updatePlannerDescription } =
    await import('../models/lib/apiImport/plannerapi.js');
  const { parsePlannerApi } = await import('../models/lib/plannerApiFormat.js');
  const { syncSourceKey, mappedListSourceKeyPattern } = require('../models/lib/listSyncSourceIdentity');
  const key = id => syncSourceKey({ type: 'plannerapi', projectKey: plan.id + '/' + id });
  assert.match(key('~'), new RegExp(mappedListSourceKeyPattern(key(task.bucketId))));
  assert.match(key(task.bucketId), new RegExp(mappedListSourceKeyPattern(key('~'))));
  const free = { ...task, id: 'Task_2', bucketId: null, hasDescription: false };
  const scope = plan.id + '/~';
  let latest = null;
  const request = async (url, options) => {
    assert.equal(options.method, 'GET');
    if (url.endsWith('/' + plan.id)) return plan;
    if (url.endsWith('/buckets')) return { value: [{ id: task.bucketId, planId: plan.id, name: 'bucketId=null' }] };
    if (url.endsWith('/tasks')) return { value: [task, free] };
    if (url.endsWith('/details')) return { id: free.id, description: '' };
    return { ...free, bucketId: latest, '@odata.etag': 'W/"fixture"' };
  };
  const choices = await listSyncPlannerBuckets(credentials, plan.id, request);
  assert.deepEqual(choices[0], { id: '~', name: 'bucketId=null (2)' });
  const read = target => fetchForSync(credentials, target, request, ['title']);
  const parsed = parsePlannerApi(await read(plan.id));
  assert.deepEqual(parsed.importStatusIds, { 'bucketId=null': task.bucketId, 'bucketId=null (2)': '~' });
  assert.deepEqual((await read(scope)).tasks.map(row => row.id), [free.id]);
  assert.deepEqual((await read(plan.id + '/' + task.bucketId)).tasks.map(row => row.id), [task.id]);
  assert.equal(await updatePlannerDescription(credentials, scope, free, request, 'Edit',
    async () => { latest = task.bucketId; return true; }), false);
  assert.equal(await updatePlannerTask(credentials, scope, free, request, { title: 'Edit' }, async () => true), false);
  for (const invalid of [undefined, '', '~', 1]) {
    free.bucketId = invalid;
    await assert.rejects(read(scope), /without a bucket/);
  }
});
