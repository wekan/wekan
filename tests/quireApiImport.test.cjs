'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');

const credentials = { token: 'fixture' };
const project = { oid: 'Project_1', id: 'release-notes', name: 'Release notes' };
const root = { oid: 'Root_1', id: 8, name: 'Review', childCount: 1 };
const child = { oid: 'Child_1', id: 12, name: 'Read changelog', childCount: 0 };
const last = { oid: 'Root_2', id: 13, name: 'Confirm checklist', childCount: 0 };

test('reads Quire projects and paginated tasks with stable IDs and parent links', async () => {
  const { fetch, list } = await import('../models/lib/apiImport/quireapi.js');
  const calls = [];
  const request = async (address, options) => {
    const url = new URL(address);
    calls.push(url.pathname);
    assert.equal(url.origin, 'https://quire.io');
    assert.equal(options.headers.Authorization, 'Bearer fixture');
    if (url.pathname === '/api/project/list') return [project];
    if (url.pathname === '/api/project/Project_1') return project;
    assert.equal(url.searchParams.get('limit'), '100');
    if (url.pathname.endsWith('/release-notes/8')) return [child];
    assert.equal(url.pathname, '/api/task/list/id/release-notes');
    const cursor = url.searchParams.get('cursor');
    if (cursor === null) return [{ ...root, cursor: 'next & page' }];
    assert.equal(cursor, 'next & page');
    return [last];
  };
  assert.deepEqual(await list(credentials, request), [{ id: project.oid, name: project.name }]);
  assert.deepEqual((await fetch(credentials, project.oid, request, ['titles'])).tasks,
    [{ ...root, parentOid: null }, { ...last, parentOid: null }, { ...child, parentOid: root.oid }]);
  assert.equal(calls.length, 5);
});

test('rejects duplicate task identities and incomplete pagination', async () => {
  const { fetch } = await import('../models/lib/apiImport/quireapi.js');
  for (const [secondPage, error] of [
    [[root], /repeated Quire task/],
    [[{ ...last, cursor: 'first' }], /repeated Quire task cursor/],
    [null, /Invalid Quire task page/],
  ]) {
    await assert.rejects(() => fetch(credentials, project.oid, async address => {
      const url = new URL(address);
      if (url.pathname.startsWith('/api/project/')) return project;
      return url.searchParams.get('cursor') ? secondPage : [{ ...root, cursor: 'first' }];
    }), error);
  }
});

test('maps Quire task moves and renames without changing identity', async () => {
  const { parseQuireApi } = await import('../models/lib/quireApiFormat.js');
  const before = parseQuireApi({ project, tasks: [{ ...child, parentOid: root.oid, name: 'Old name',
    status: { name: 'Done', value: 110 }, due: '2028-04-04', start: '2028-03-31T23:59:00-03:00',
    predecessorRefs: [{ oid: root.oid }], tags: [{ name: 'Review' }],
  }] }).tasks[0];
  const after = parseQuireApi({ project, tasks: [{ ...child, parentOid: last.oid, name: 'New name',
    status: { name: 'Review', value: 30 }, due: null,
  }] }).tasks[0];
  assert.equal(before.ref, after.ref);
  assert.equal(before.externalId, after.externalId);
  assert.equal(before.parent_ref, root.oid);
  assert.equal(after.parent_ref, last.oid);
  assert.equal(after.title, 'New name');
  assert.equal(before.dueComplete, true);
  assert.equal(after.dueComplete, false);
  assert.equal(before.dueDate, '2028-04-04T00:00:00.000Z');
  assert.equal(before.startDate, '2028-04-01T02:59:00.000Z');
  assert.equal(before.date_started, before.startDate);
  assert.equal(after.dueDate, '');
  assert.equal(after.startDate, undefined);
  assert.deepEqual(before.dependencies, [{ ref: root.oid, type: 'is-blocked-by' }]);
  const { planListSyncReconcile } = await import('../models/lib/listSyncReconcile.js');
  const plan = planListSyncReconcile({ externalTasks: [after], existingCards: [{
    _id: 'Card_1', syncExternalId: before.externalId, title: before.title, description: before.description,
    dueDate: before.dueDate, dueComplete: before.dueComplete, column_name: before.column_name,
  }] });
  assert.deepEqual(plan.toCreate, []);
  assert.deepEqual(plan.toArchive, []);
  assert.deepEqual(plan.toUpdate, [{ cardId: 'Card_1',
    changes: { title: 'New name', column_name: 'Review', dueDate: '', dueComplete: false },
  }]);
});

test('Quire comments are read on request, keep stable IDs, and omit unavailable discussions', async () => {
  const { fetch } = await import('../models/lib/apiImport/quireapi.js');
  const { parseQuireApi } = await import('../models/lib/quireApiFormat.js');
  const { planIssueComments } = require('../models/lib/listSyncIssueDetails');
  const comment = { oid: 'Comment_1', owner: { oid: last.oid }, description: '**Reviewed**',
    createdAt: '2028-04-04T10:00:00Z', createdBy: { name: 'Casey' } };
  const raw = await fetch(credentials, project.oid, async address => {
    const path = new URL(address).pathname;
    if (path === '/api/project/Project_1') return project;
    if (path === '/api/task/list/id/release-notes') return [last, { ...child, childCount: 0 }];
    if (path === '/api/comment/list/id/release-notes/12') throw Object.assign(new Error('Forbidden'), { status: 403 });
    assert.equal(path, '/api/comment/list/id/release-notes/13');
    return [comment];
  }, ['comments']);
  const { tasks, warnings } = parseQuireApi(raw);
  assert.deepEqual(tasks[0].comments, [{ externalId: 'quire:Comment_1', text: '**Reviewed**',
    date: '2028-04-04T10:00:00.000Z', author: 'Casey' }]);
  assert.equal(tasks[1].comments, undefined);
  assert.equal(warnings.length, 1);
  const { planImportedTask } = await import('../models/lib/importedTaskPlan.js');
  const [imported] = planImportedTask(tasks[0], { source: 'quireapi' }).comments;
  assert.equal(imported.syncCommentId, 'quire:Comment_1');
  assert.equal(planImportedTask(tasks[0], { source: 'quire' }).comments[0].syncCommentId, undefined);
  for (const externalId of ['quire:', 'quire:.bad', 'quire:bad/id', 'quire:' + 'x'.repeat(129), 'planka:Comment_1']) {
    const task = { ...tasks[0], comments: [{ ...tasks[0].comments[0], externalId }] };
    assert.equal(planImportedTask(task, { source: 'quireapi' }).comments[0].syncCommentId, undefined);
  }
  const plan = planIssueComments(tasks[0], [{ ...imported, _id: 'Existing', text: 'Old' }], 'quireapi');
  assert.equal(plan.insertComments.length, 0);
  assert.match(plan.updateComments[0].text, /Reviewed/);
});

test('Quire keeps logged hours and the estimate while leaving hidden or invalid time logs unknown', async () => {
  const { parseQuireApi } = await import('../models/lib/quireApiFormat.js');
  const { planImportedTask, planImportedCustomFields } = await import('../models/lib/importedTaskPlan.js');
  const timestamp = (start, end) => ({ start: '2028-04-04T' + start + ':00Z', end: '2028-04-04T' + end + ':00Z' });
  const task = values => parseQuireApi({ project, tasks: [{ ...child, ...values }] }).tasks[0];
  const saved = task({ etc: 5400, timelogs: [timestamp('09:00', '09:30'), timestamp('11:00', '12:00')] });
  assert.equal(saved.spentTime, 1.5);
  assert.equal(planImportedTask(saved, { source: 'quireapi' }).card.spentTime, 1.5);
  assert.deepEqual(saved.custom_fields, { 'Quire estimated hours': 1.5 });
  assert.deepEqual(planImportedCustomFields([saved]).fields, [{ name: 'Quire estimated hours', type: 'number' }]);
  assert.equal(task({ etc: 0 }).custom_fields['Quire estimated hours'], 0);
  assert.equal(task({ timelogs: [] }).spentTime, 0);
  assert.equal(task({}).spentTime, undefined);
  assert.equal(task({ timelogs: [timestamp('11:00', '09:00')] }).spentTime, undefined);
});

test('Quire records completed time logs with their day, owner and note', async () => {
  const { parseQuireApi } = await import('../models/lib/quireApiFormat.js');
  const { jiraTimeEntries } = require('../models/lib/jiraTimeEntries');
  const item = { ...child, timelogs: [{
    start: '2028-04-04T23:30:00-03:00', end: '2028-04-05T00:00:00-03:00',
    user: { oid: 'User_1', name: 'Casey' }, note: 'Reviewed release notes',
  }] };
  const full = parseQuireApi({ project, tasks: [item] }).tasks[0];
  assert.deepEqual(jiraTimeEntries(full.worklogs, { User_1: 'member' }, full.spentTime), [
    { date: '2028-04-04', hours: 0.5, note: 'Reviewed release notes', source: 'manual', userId: 'member' },
  ]);
  assert.deepEqual(parseQuireApi({ project, tasks: [item] }, ['dates']).tasks[0].worklogs, [
    { day: '2028-04-04', seconds: 1800 },
  ]);
  assert.equal(parseQuireApi({ project, tasks: [item] }, ['titles']).tasks[0].worklogs, undefined);
});

test('Quire Sync retains labels when tags are unavailable and accepts an explicit clear', async () => {
  const { parseQuireApi } = await import('../models/lib/quireApiFormat.js');
  const { selectedIssueLabelNames, planIssueLabels } = require('../models/lib/listSyncIssueDetails');
  const selected = values => selectedIssueLabelNames(
    parseQuireApi({ project, tasks: [{ ...child, ...values }] }).tasks[0], 'quireapi',
  );
  assert.equal(selected({}), undefined);
  assert.equal(selected({ tags: null }), undefined);
  assert.equal(selected({ tags: [{ name: 'Review' }, {}] }), undefined);
  assert.deepEqual(selected({ tags: [{ name: ' Review ' }] }), ['Review']);
  assert.deepEqual(planIssueLabels({ labelIds: ['local', 'owned'], syncLabelIds: ['owned'] },
    selected({ tags: [] }), new Map()), { labelIds: ['local'], syncLabelIds: [] });
});

test('Quire Sync retains dependencies in each incomplete direction', async () => {
  const { parseQuireApi } = await import('../models/lib/quireApiFormat.js');
  const { planSyncedDependencies } = await import('../models/lib/listSyncDependencies.js');
  const card = { _id: 'Card', cardDependencies: [], syncDependencyKeys: [] };
  const ids = new Map([[root.oid, 'Root'], [last.oid, 'Last']]);
  const sync = (existing, values) => {
    const [task] = parseQuireApi({ project, tasks: [{ ...child, ...values }] }).tasks;
    return planSyncedDependencies(existing, task.dependencies, ids, new Set(), task.incompleteDependencyTypes);
  };
  Object.assign(card, sync(card, { predecessorRefs: [{ oid: root.oid }], successorRefs: [{ oid: last.oid }] }));
  assert.equal(card.cardDependencies.length, 2);
  assert.equal(sync(card, {}), null);
  const partial = sync(card, { predecessorRefs: [], successorRefs: [{}, { oid: root.oid }] });
  assert.deepEqual(partial.cardDependencies.map(({ cardId, type }) => [cardId, type]),
    [['Last', 'blocks'], ['Root', 'blocks']]);
  assert.deepEqual(sync({ ...card, ...partial }, { predecessorRefs: [], successorRefs: [] }),
    { cardDependencies: [], syncDependencyKeys: [] });
});

test('Quire reports task count differences without dropping available nested tasks', async () => {
  const { fetch } = await import('../models/lib/apiImport/quireapi.js');
  const { parseQuireApi } = await import('../models/lib/quireApiFormat.js');
  const grandchild = { oid: 'Nested_1', id: 21, name: 'Check the source', childCount: 0 };
  const raw = await fetch(credentials, project.oid, async address => {
    const path = new URL(address).pathname;
    if (path === '/api/project/Project_1') return { ...project, rootCount: 2 };
    if (path === '/api/task/list/id/release-notes') return [{ ...root, childCount: 2 }];
    if (path === '/api/task/list/id/release-notes/8') return [{ ...child, childCount: 1 }];
    assert.equal(path, '/api/task/list/id/release-notes/12');
    return [grandchild];
  }, ['title']);
  const parsed = parseQuireApi(raw);
  assert.deepEqual(parsed.tasks.map(task => [task.externalId, task.parent_ref]),
    [[root.oid, null], [child.oid, root.oid], [grandchild.oid, child.oid]]);
  assert.deepEqual(parsed.warnings.map(warning => warning.path), ['/tasks', '/tasks/8/subtasks']);
});

test('Quire keeps direct attachment links alongside the task description', async () => {
  const { parseQuireApi } = await import('../models/lib/quireApiFormat.js');
  const url = 'https://quire.io/att/Ta/Folder_1/File_1/notes%20final.pdf';
  const [task] = parseQuireApi({ project, tasks: [{ ...child, description: 'Read this.',
    attachments: [url, url, url + '?token=private', 'https://quire.io.other/att/Ta/external', 'https://quire.io/att/%2e%2e/external'].map(url => ({ url })),
  }] }).tasks;
  assert.equal(task.description, 'Read this.\n\n' + url);
  assert.equal(task.attachments, undefined);
});

test('Quire board Sync distinguishes completed status values and finds matching subtasks', async () => {
  const { fetchForSync, listSyncQuireStatuses } = await import('../models/lib/apiImport/quireapi.js');
  const { parseQuireApi } = await import('../models/lib/quireApiFormat.js');
  const statuses = [{ value: 0, name: 'Open' }, { value: 100, name: 'Completed' }, { value: 110, name: 'Completed' }];
  const request = async address => {
    const { pathname } = new URL(address);
    if (pathname === '/api/project/Project_1') return project;
    if (pathname === '/api/status/list/Project_1') return statuses;
    if (pathname === '/api/task/list/id/release-notes/8') return [{ ...child, status: statuses[2] }];
    assert.equal(pathname, '/api/task/list/id/release-notes');
    return [{ ...root, status: statuses[0] }, { ...last, status: statuses[1] }];
  };
  assert.deepEqual(await listSyncQuireStatuses(credentials, 'Project_1', request),
    [
      { id: 'Project_1/0', name: 'Open' }, { id: 'Project_1/100', name: 'Completed (100)' },
      { id: 'Project_1/110', name: 'Completed (110)' },
    ]);
  const selected = await fetchForSync(credentials, 'Project_1/110', request, ['title']);
  assert.deepEqual(selected.tasks.map(task => [task.oid, task.parentOid]), [[child.oid, root.oid]]);
  assert.deepEqual((await fetchForSync(credentials, 'Project_1/100', request, ['title'])).tasks.map(task => task.oid), [last.oid]);
  assert.deepEqual((await fetchForSync(credentials, 'Project_1/0', request, ['title'])).tasks.map(task => task.oid), [root.oid]);
  const whole = await fetchForSync(credentials, 'Project_1', request, ['title']);
  const parsed = parseQuireApi(whole);
  assert.deepEqual(parsed.importStatusIds, { Open: '0', 'Completed (100)': '100', 'Completed (110)': '110' });
  assert.deepEqual(parsed.tasks.filter(task => task.dueComplete).map(task => task.column_name).sort(),
    ['Completed (100)', 'Completed (110)']);
  await assert.rejects(() => fetchForSync(credentials, 'Project_1/101', request), /did not confirm the selected status/);
});

test('Quire import only suggests unambiguous status values within the fetched project', async () => {
  const { parseQuireApi } = await import('../models/lib/quireApiFormat.js');
  const { plannedApiImportSource } = require('../models/lib/listSyncSourceIdentity');
  const plan = key => plannedApiImportSource('quireapi', undefined, key);
  assert.deepEqual(plan('Project_1'), { type: 'quireapi', url: 'https://quire.io', projectKey: 'Project_1' });
  for (const key of ['Project_1/0', '..', '', 1]) assert.equal(plan(key), undefined);
  const parse = value => parseQuireApi({ project: { name: 'Release' }, tasks: [
    { oid: 'a', name: 'First', status: { name: 'Ready', value: 0 } },
    { oid: 'b', name: 'Second', status: { name: 'Ready', value } },
    { oid: 'c', name: 'Third', status: { name: 'Done', value: 110 } },
  ] }).importStatusIds;
  assert.deepEqual(parse(0), { Ready: '0', Done: '110' });
  for (const value of [undefined, null, '0', -1, 1.5, Number.MAX_SAFE_INTEGER + 1]) {
    assert.deepEqual(parse(value), { Done: '110' });
  }
});

test('Quire live comparison checks a reopened subtask discussion and dependencies without exposing content', async () => {
  const { default: run } = await import('../releases/live-tests/quireapi-import.mjs');
  const env = { WEKAN_LIVE_QUIRE_TOKEN: 'fixture', WEKAN_LIVE_QUIRE_PROJECT: project.oid,
    WEKAN_LIVE_QUIRE_SUBTASK_OID: 'Nested' };
  const statuses = [100, 101, 0].map(value => ({ value, name: String(value) }));
  let mode;
  let scan;
  const readRequest = async (address, options) => {
    assert.equal(options.method, 'GET');
    const { pathname, searchParams } = new URL(address);
    if (pathname === '/api/project/list') return [project];
    if (pathname === '/api/project/Project_1') return project;
    if (pathname === '/api/status/list/Project_1') return statuses;
    if (pathname === '/api/task/list/id/release-notes') {
      if (searchParams.has('cursor')) return [{ ...last, status: statuses[1] }];
      scan++;
      return [{ ...root, status: statuses[0], cursor: 'next' }];
    }
    if (pathname.endsWith('/release-notes/14')) {
      return [{ oid: 'note', description: scan > 1 && mode === 'edit' ? 'Changed' : 'Private' }];
    }
    if (pathname.startsWith('/api/comment/')) return [];
    if (pathname.endsWith('/8')) return [{ ...child, childCount: 1, status: statuses[0] }];
    assert.ok(pathname.endsWith('/12'));
    return [{ id: 14, oid: 'Nested', name: 'Nested task', status: statuses[2], childCount: 0,
      predecessorRefs: scan > 1 && mode === 'unlink' ? [] : [{ oid: root.oid }], successorRefs: [] }];
  };
  const check = () => {
    scan = 0;
    return run({ env, readRequest, log: line => assert.doesNotMatch(line, /Private|fixture|Nested/) });
  };
  assert.equal(await check(), 'passed');
  for (mode of ['edit', 'unlink']) await assert.rejects(check(), /discussion or dependencies differ/);
});
