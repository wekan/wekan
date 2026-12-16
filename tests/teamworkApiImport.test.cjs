'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');

test('Teamwork API project import uses bounded pagination, stable task IDs and task-list names', async () => {
  const { fetch, list } = await import('../models/lib/apiImport/teamworkapi.js');
  const { parseTeamworkApi } = await import('../models/lib/teamworkApiFormat.js');
  const credentials = { url: 'https://example.teamwork.com', token: 'fixture' };
  const page = (offset, hasMore) => ({ page: { pageOffset: offset, hasMore } });
  const task = { id: 72, projectId: 70, tasklistId: 71, name: 'Task', description: '<b>body</b>',
    startDate: '2026-12-01', dueDate: null, status: 'completed', priority: 'high', estimateMinutes: 31, tagIds: [6, 8], assigneeUserIds: [21, 22] };
  let fail = false;
  const request = async (value, { method, headers }) => {
    const url = new URL(value);
    assert.equal(url.origin, credentials.url);
    assert.equal(method, 'GET');
    assert.equal(headers.Authorization, 'Basic ' + Buffer.from('fixture:').toString('base64'));
    assert.equal(url.searchParams.has('token'), false);
    if (url.pathname.endsWith('/projects.json')) return { projects: [{ id: 70, name: 'Project' }], meta: page(0, false) };
    if (url.pathname.endsWith('/70.json')) return { project: { id: 70, name: 'Project' } };
    if (url.pathname === '/projects/api/v3/tasklists.json') {
      assert.equal(url.searchParams.get('projectIds'), '70');
      return { tasklists: [{ id: 71, projectId: 70, name: 'Milestones' }, { id: 74, projectId: 70, name: 'Empty' }],
        meta: page(0, false) };
    }
    assert.equal(url.pathname, '/projects/api/v3/projects/70/tasks.json');
    assert.equal(url.searchParams.get('includeCompletedTasks'), 'true');
    assert.equal(url.searchParams.get('include'), 'tags,users');
    if (url.searchParams.get('page') === '1') return { tasks: [task], meta: page(0, true),
      included: { tags: { 6: { id: 6, name: 'Urgent' } }, users: { 21: { id: 21, firstName: 'Jo', lastName: 'Lee' } } } };
    return { tasks: [{ ...task, id: fail ? 72 : 73, parentTaskId: 72, tagIds: [] }], meta: page(1, false),
      included: { tags: { 8: { id: 8, name: 'Planning' } } } };
  };
  assert.deepEqual(await list(credentials, request), [{ id: '70', name: 'Project' }]);
  const document = await fetch(credentials, '70', request);
  const imported = parseTeamworkApi(document);
  assert.deepEqual(imported.columns, [{ title: 'Milestones' }, { title: 'Empty' }]);
  assert.deepEqual(imported.tasks.map(task => task.externalId), ['72', '73']);
  assert.equal(imported.tasks[1].parent_ref, '72');
  assert.equal(Object.hasOwn(imported.tasks[0], 'parent_ref'), false);
  for (const value of [0, '0', null]) {
    const topLevel = parseTeamworkApi({ ...document, tasks: [{ ...task, parentTaskId: value }] });
    assert.equal(topLevel.tasks[0].parent_ref, null);
  }
  assert.equal(imported.tasks[0].startDate, '2026-12-01');
  assert.equal(imported.tasks[0].dueDate, '');
  assert.equal(imported.tasks[0].dueComplete, true);
  assert.equal(imported.tasks[0].description, 'body');
  assert.deepEqual(imported.tasks[0].tags, ['Urgent', 'Planning']);
  assert.deepEqual(imported.tasks[0].assignees, ['teamwork-user:21', 'teamwork-user:22']);
  assert.deepEqual(imported.tasks[0].assigneeNames, { 'teamwork-user:21': 'Jo Lee' });
  assert.equal(parseTeamworkApi(document, ['labels']).tasks[0].assignees, undefined);
  const { importedPeople } = await import('../models/lib/importMembersMode.js');
  assert.deepEqual(importedPeople(imported.tasks), [
    { key: 'teamwork-user:21', name: 'Jo Lee' }, { key: 'teamwork-user:22', name: 'teamwork-user:22' },
  ]);
  assert.deepEqual(imported.tasks[1].teamworkLabels, []);
  assert.equal(parseTeamworkApi(document, ['dates']).tasks[0].tags, undefined);
  const partial = parseTeamworkApi({ ...document, tags: { 6: 'Urgent' } });
  assert.deepEqual(partial.tasks[0].tags, ['Urgent']);
  assert.equal(partial.tasks[0].teamworkLabels, undefined);
  assert.equal(partial.unsupported.length, 1);
  assert.deepEqual(imported.tasks[0].custom_fields, { Priority: 'High', 'Estimated time (hours)': 31 / 60 });
  assert.equal(parseTeamworkApi(document, ['dates']).tasks[0].custom_fields, undefined);
  const zeroEstimate = parseTeamworkApi({ ...document, tasks: [{ ...task, priority: 'none', estimateMinutes: 0 }] });
  assert.deepEqual(zeroEstimate.tasks[0].custom_fields, { 'Estimated time (hours)': 0 });
  const invalidEstimate = parseTeamworkApi({ ...document, tasks: [{ ...task, priority: 'unknown', estimateMinutes: -1 }] });
  assert.equal(invalidEstimate.tasks[0].custom_fields, undefined);
  fail = true;
  await assert.rejects(() => fetch(credentials, '70', request), /repeated Teamwork tasks/);
  await assert.rejects(() => fetch({ ...credentials, url: 'http://example.teamwork.com' }, '70', request), /site URL/);
});

test('Teamwork leaves the label snapshot incomplete when a tag name is unavailable on either page', async () => {
  const { fetchForSync } = await import('../models/lib/apiImport/teamworkapi.js');
  const { parseTeamworkApi } = await import('../models/lib/teamworkApiFormat.js');
  const credentials = { url: 'https://example.teamwork.com', token: 'fixture' };
  const page = (offset, hasMore) => ({ page: { pageOffset: offset, hasMore } });
  for (const unnamedPage of [1, 2]) {
    const request = async value => {
      const url = new URL(value);
      if (url.pathname.endsWith('/70.json')) return { project: { id: 70, name: 'Project' } };
      if (url.pathname.endsWith('/tasklists.json')) {
        return { tasklists: [{ id: 71, projectId: 70, name: 'List' }], meta: page(0, false) };
      }
      const number = Number(url.searchParams.get('page'));
      return {
        tasks: [{ id: 71 + number, projectId: 70, tasklistId: 71, name: 'Task', tagIds: [6] }],
        meta: page(number - 1, number === 1),
        included: { tags: { 6: { id: 6, ...(number !== unnamedPage ? { name: 'Urgent' } : {}) } } },
      };
    };
    const source = await fetchForSync(credentials, '70/71', request, ['labels']);
    const { tasks, unsupported } = parseTeamworkApi(source, ['labels']);
    assert.deepEqual(tasks.map(task => task.teamworkLabels), [undefined, undefined]);
    assert.deepEqual(unsupported.map(item => item.path), ['/tasks/72/tags', '/tasks/73/tags']);
  }
});

test('Teamwork dates preserve source days and explicit clears without accepting malformed values', async () => {
  const { parseTeamworkApi } = await import('../models/lib/teamworkApiFormat.js');
  const project = { id: 70, name: 'Project' };
  const tasklists = [{ id: 71, projectId: 70, name: 'List' }];
  const task = { id: 72, projectId: 70, tasklistId: 71, name: 'Task' };
  const parse = (startDate, dueDate) => parseTeamworkApi({ project, tasklists,
    tasks: [{ ...task, startDate, dueDate }],
  }).tasks[0];
  const malformed = parse('2028-02-29garbage', '2028-02-29T24:00:00Z');
  assert.equal(malformed.startDate, undefined);
  assert.equal(malformed.dueDate, undefined);
  const valid = parse('2028-02-29T23:59:59-03:00', null);
  assert.equal(valid.startDate, '2028-02-29');
  assert.equal(valid.dueDate, '');
});

test('Teamwork Sync reads assignee emails only for Members and preserves incomplete snapshots', async () => {
  const { fetchForSync } = await import('../models/lib/apiImport/teamworkapi.js');
  const { planSyncMembers, verifiedMemberIds } = require('../models/lib/notionSyncMembers.js');
  const credentials = { url: 'https://example.teamwork.com', token: 'fixture' };
  const task = { id: 72, projectId: 70, tasklistId: 71, name: 'Task' };
  const meta = { page: { pageOffset: 0, hasMore: false } };
  let fields;
  const request = async value => {
    const url = new URL(value);
    if (url.pathname.endsWith('/70.json')) return { project: { id: 70, name: 'Project' } };
    if (url.pathname.endsWith('/tasklists.json')) {
      return { meta, tasklists: [{ id: 71, projectId: 70, name: 'List' }] };
    }
    fields = url.searchParams.get('fields[users]');
    return { meta, tasks: [
      { ...task, assigneeUserIds: [21, 22] },
      { ...task, id: 73, assigneeUsers: [{ id: 21 }] },
      { ...task, id: 74, assigneeUserIds: [] },
      { ...task, id: 75 },
      { ...task, id: 76, assigneeUserIds: [21, 23] },
    ], included: { users: { 21: { id: 21, email: ' Jo@Example.test ' }, 23: { id: 23, email: 'Private email' } } } };
  };
  const titleOnly = await fetchForSync(credentials, '70', request, ['title']);
  assert.equal(fields, null);
  assert.equal(titleOnly.memberSnapshots, undefined);
  const { memberSnapshots } = await fetchForSync(credentials, '70', request, ['title', 'teamworkPeople']);
  assert.equal(fields, 'id,email');
  assert.deepEqual(memberSnapshots, new Map([
    ['72', { emails: ['jo@example.test'], complete: false }],
    ['73', { emails: ['jo@example.test'], complete: true }],
    ['74', { emails: [], complete: true }],
    ['76', { emails: ['jo@example.test'], complete: false }],
  ]));
  const membersByEmail = verifiedMemberIds([
    { _id: 'jo', emails: [{ address: 'jo@example.test', verified: true }] },
    { _id: 'other', emails: [{ address: 'jo@example.test', verified: false }] },
  ]);
  const card = { members: ['local', 'previous'], teamworkSyncedMemberIds: ['previous'] };
  assert.deepEqual(planSyncMembers(card, memberSnapshots.get('72'), membersByEmail, 'teamworkSyncedMemberIds'), {
    members: ['local', 'previous', 'jo'], teamworkSyncedMemberIds: ['previous', 'jo'],
  });
  assert.deepEqual(planSyncMembers(card, memberSnapshots.get('74'), membersByEmail, 'teamworkSyncedMemberIds'), {
    members: ['local'], teamworkSyncedMemberIds: [],
  });
});

test('Teamwork treats an assignee email redacted on either page as unavailable', async () => {
  const { fetchForSync } = await import('../models/lib/apiImport/teamworkapi.js');
  const credentials = { url: 'https://example.teamwork.com', token: 'fixture' };
  const task = { projectId: 70, tasklistId: 71, name: 'Task', assigneeUserIds: [21] };
  const onePage = { meta: { page: { pageOffset: 0, hasMore: false } } };
  for (const redactedPage of [1, 2]) {
    const { memberSnapshots } = await fetchForSync(credentials, '70', async address => {
      const url = new URL(address);
      if (url.pathname.endsWith('/70.json')) return { project: { id: 70, name: 'Project' } };
      if (url.pathname.endsWith('/tasklists.json')) {
        return { ...onePage, tasklists: [{ id: 71, projectId: 70, name: 'List' }] };
      }
      const page = Number(url.searchParams.get('page'));
      return {
        meta: { page: { pageOffset: page - 1, hasMore: page === 1 } },
        tasks: [{ ...task, id: 71 + page }],
        included: { users: { 21: { id: 21, email: page === redactedPage ? null : 'jo@example.test' } } },
      };
    }, ['teamworkPeople']);
    assert.deepEqual([...memberSnapshots.values()], [
      { emails: [], complete: false }, { emails: [], complete: false },
    ]);
  }
});

test('Teamwork write-back rechecks task identity and skips a stale or revoked edit', async () => {
  const { updateTask } = await import('../models/lib/apiImport/teamworkapi.js');
  const credentials = { url: 'https://example.teamwork.com', token: 'fixture' };
  const task = { id: 72, projectId: 70, tasklistId: 71, name: 'Original', status: 'active' };
  let remote = { ...task };
  const methods = [];
  const request = async (value, { method, body }) => {
    methods.push(method);
    if (method === 'PATCH') remote.name = body.task.name;
    return { task: remote };
  };
  remote.tasklistId = 99;
  assert.equal(await updateTask(credentials, 70, task, request, { title: 'Edited' }, async () => true), false);
  remote = { ...task, name: 'Remote edit' };
  assert.equal(await updateTask(credentials, 70, task, request, { title: 'Edited' }, async () => true), false);
  remote = { ...task };
  assert.equal(await updateTask(credentials, 70, task, request, { title: 'Edited' }, async () => false), false);
  assert.deepEqual(methods, ['GET', 'GET', 'GET']);
  assert.equal(await updateTask(credentials, 70, task, request, { title: 'Edited' }, async () => true), true);
  assert.deepEqual(methods.slice(3), ['GET', 'PATCH', 'GET']);
  assert.equal(remote.name, 'Edited');
});

test('Teamwork estimate write-back sends whole minutes after checking the remote value', async () => {
  const { updateTask } = await import('../models/lib/apiImport/teamworkapi.js');
  const credentials = { url: 'https://example.teamwork.com', token: 'fixture' };
  const task = { id: 72, projectId: 70, tasklistId: 71, estimateMinutes: 30 };
  let remote = { ...task, estimateMinutes: 45 };
  let writes = 0;
  const request = async (value, { method, body }) => {
    if (method === 'GET') return { task: remote };
    assert.equal(method, 'PUT');
    assert.equal(new URL(value).pathname, '/tasks/72/estimatedtime.json');
    assert.deepEqual(body, { taskId: 72, taskEstimatedMinutes: 31 });
    writes += 1;
    remote.estimateMinutes = body.taskEstimatedMinutes;
    return { STATUS: 'OK' };
  };
  const update = (estimate, current = true) => updateTask(credentials, 70, task, request, { estimate }, async () => current);
  assert.equal(await update(31 / 60), false);
  remote = { ...task };
  assert.equal(await update(31 / 60, false), false);
  await assert.rejects(() => update(0.01), /Invalid Teamwork task update/);
  await assert.rejects(() => updateTask(credentials, 70, { ...task, id: '9007199254740993' }, () => {
    assert.fail('A task ID that cannot be represented exactly must not be sent.');
  }, { estimate: 31 / 60 }, async () => true), /Invalid Teamwork task update/);
  assert.equal(writes, 0);
  assert.equal(await update(31 / 60), true);
  assert.equal(writes, 1);
});

test('Teamwork maps named task lists and rejects write-back after a task moves', async () => {
  const { fetchForSync, listSyncTeamworkTaskLists, updateTask } = await import('../models/lib/apiImport/teamworkapi.js');
  const { parseTeamworkApi } = await import('../models/lib/teamworkApiFormat.js');
  const credentials = { url: 'https://example.teamwork.com', token: 'fixture' };
  const task = { id: 72, projectId: 70, tasklistId: 71, name: 'Task', status: 'active' };
  const completed = { ...task, id: 73, tasklistId: 74, status: 'completed' };
  const page = { meta: { page: { pageOffset: 0, hasMore: false } } };
  let wrongList = false;
  const request = async address => {
    const url = new URL(address);
    if (url.pathname.endsWith('/projects/70.json')) return { project: { id: 70, name: 'Project' } };
    if (url.pathname.endsWith('/tasklists.json')) {
      assert.equal(url.searchParams.get('getEmptyLists'), 'true');
      return { ...page, tasklists: [{ id: 71, projectId: 70, name: 'Review' }, { id: 74, projectId: 70, name: 'Review' },
        { id: 76, projectId: 70, name: 'Review (71)' }] };
    }
    assert.ok(url.pathname.endsWith('/projects/70/tasks.json'));
    assert.equal(url.searchParams.get('includeCompletedTasks'), 'true');
    const filter = url.searchParams.get('tasklistIds');
    return { ...page, tasks: [task, completed].filter(row => !filter || wrongList || String(row.tasklistId) === filter) };
  };
  assert.deepEqual(await listSyncTeamworkTaskLists(credentials, '70', request),
    [{ id: '70/71', name: 'Review (71) (2)' }, { id: '70/74', name: 'Review (74)' },
      { id: '70/76', name: 'Review (71)' }]);
  assert.deepEqual((await fetchForSync(credentials, '70/71', request)).tasks.map(row => row.id), [72]);
  assert.deepEqual((await fetchForSync(credentials, '70/74', request)).tasks.map(row => row.id), [73]);
  const whole = await fetchForSync(credentials, '70', request);
  assert.deepEqual(parseTeamworkApi(whole).importStatusIds,
    { 'Review (71) (2)': '71', 'Review (74)': '74', 'Review (71)': '76' });
  assert.deepEqual(parseTeamworkApi(whole).tasks.map(row => row.column_name), ['Review (71) (2)', 'Review (74)']);
  await assert.rejects(() => fetchForSync(credentials, '70/75', request), /did not confirm the selected task list/);
  wrongList = true;
  await assert.rejects(() => fetchForSync(credentials, '70/71', request), /outside the selected task list/);
  assert.equal(await updateTask(credentials, '70', task, async (_address, { method }) => {
    assert.equal(method, 'GET');
    return { task: { ...task, tasklistId: 74 } };
  }, { title: 'Updated' }, () => true), false);
});

test('Teamwork import suggests Sync only for a project at a site root', () => {
  const { plannedApiImportSource } = require('../models/lib/listSyncSourceIdentity');
  const url = 'https://example.teamwork.com';
  const plan = (key, site = url) => plannedApiImportSource('teamworkapi', site, key);
  assert.deepEqual(plan('70', url + '/'), { type: 'teamworkapi', url, projectKey: '70' });
  for (const key of ['0', '70/71', '70 ', '']) assert.equal(plan(key), undefined);
  for (const site of ['http://example.teamwork.com', url + '/projects', url + '?query', 'https://user@example.teamwork.com', '']) {
    assert.equal(plan('70', site), undefined);
  }
});
