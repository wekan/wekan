'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');

test('ClickUp lists nested and folderless lists and reads all task pages', async () => {
  const { list, fetch } = await import('../models/lib/apiImport/clickupapi.js');
  const { parseClickUpApi } = await import('../models/lib/clickupApiFormat.js');
  const credentials = { token: 'pk_fixture' };
  const request = async (url, { headers }) => {
    const { origin, pathname, searchParams } = new URL(url);
    assert.equal(origin, 'https://api.clickup.com');
    assert.equal(headers.Authorization, credentials.token);
    assert.ok(!url.includes(credentials.token));
    const fixtures = {
      '/api/v2/team': { teams: [{ id: '1', name: 'Team' }] },
      '/api/v2/team/1/space': { spaces: [{ id: '2', name: 'Space' }] },
      '/api/v2/space/2/list': { lists: [{ id: '3', name: 'Loose' }] },
      '/api/v2/space/2/folder': { folders: [{ id: '4', name: 'Folder' }] },
      '/api/v2/folder/4/list': { lists: [{ id: '5', name: 'Pumps' }] },
      '/api/v2/list/5': { id: '5', name: 'Pumps' },
    };
    if (fixtures[pathname]) return fixtures[pathname];
    assert.equal(pathname, '/api/v2/list/5/task');
    assert.equal(searchParams.get('include_closed'), 'true');
    assert.equal(searchParams.get('subtasks'), 'true');
    if (searchParams.get('page') === '0') return {
      tasks: [{ id: 'pump', name: 'Check pump', status: { status: 'Doing' }, markdown_description: '**Check**' }],
      last_page: false,
    };
    assert.equal(searchParams.get('page'), '1');
    return { tasks: [{ id: 'valve', parent: 'pump', name: 'Open valve', date_created: '1000' }], last_page: true };
  };
  assert.deepEqual(await list(credentials, request), [
    { id: '3', name: 'Team / Space / Loose' }, { id: '5', name: 'Team / Space / Folder / Pumps' },
  ]);
  const imported = parseClickUpApi(await fetch(credentials, '5', request, ['description', 'dates', 'subtasks']));
  assert.equal(imported.board.name, 'Pumps');
  assert.equal(imported.tasks[0].description, '**Check**');
  assert.equal(imported.tasks[1].parent_ref, 'pump');
  assert.equal(imported.tasks[1].date_creation, '1970-01-01T00:00:01.000Z');
  assert.deepEqual(imported.tasks.map(task => task.externalId), ['pump', 'valve']);
  await assert.rejects(fetch(credentials, '../5', request), /Invalid ClickUp list ID/);
  await assert.rejects(fetch(credentials, '5', async url => new URL(url).pathname.endsWith('/task')
    ? { last_page: false, tasks: [] } : { id: '5', name: 'Pumps' }), /pagination did not finish/);
});

test('ClickUp custom fields use native value types and report unmapped details', async () => {
  const { parseClickUpApi } = await import('../models/lib/clickupApiFormat.js');
  const { planImportedCustomFields } = await import('../models/lib/importedTaskPlan.js');
  const document = { list: { name: 'Pumps' }, tasks: [{ id: 'pump', name: 'Check pump', custom_fields: [
    { name: 'Verified', type: 'checkbox', value: false },
    { name: 'Count', type: 'number', value: '0' },
    { name: 'Inspection', type: 'date', value: '1000' },
    { name: 'Priority', type: 'drop_down', value: 1, type_config: { options: [{ orderindex: '1', name: 'High' }] } },
    { name: 'Areas', type: 'labels', value: ['a'], type_config: { options: [{ id: 'a', label: 'Wet' }] } },
    { name: 'Broken dropdown', type: 'drop_down', value: 'unknown' },
    { name: 'People', type: 'users', value: [{ id: 5 }] },
  ] }] };
  const result = parseClickUpApi(document);
  assert.deepEqual(result.tasks[0].custom_fields, {
    Verified: false, Count: 0, Inspection: '1970-01-01T00:00:01.000Z', Priority: 'High', Areas: ['Wet'],
  });
  assert.deepEqual(planImportedCustomFields(result.tasks).fields.map(({ type }) => type),
    ['checkbox', 'number', 'date', 'dropdown', 'dropdownMultiSelect']);
  assert.equal(result.unsupported.length, 2);
  const selected = parseClickUpApi(document, ['description']);
  assert.equal(selected.tasks[0].custom_fields, undefined);
  assert.deepEqual(selected.unsupported, []);
});

test('ClickUp fetches earlier comment pages and preserves threaded replies', async () => {
  const { fetch, fetchForSync } = await import('../models/lib/apiImport/clickupapi.js');
  const { parseClickUpApi } = await import('../models/lib/clickupApiFormat.js');
  const comments = Array.from({ length: 25 }, (_, i) => ({
    id: String(50 - i), date: String(2000 - i), comment_text: 'Comment ' + i,
    ...(i === 0 ? { reply_count: 1 } : {}),
  }));
  let readDetails = true;
  const request = async url => {
    const { pathname, searchParams } = new URL(url);
    if (pathname.endsWith('/list/5')) return { id: '5', name: 'Pumps' };
    if (pathname.endsWith('/list/5/task')) return { tasks: [{ id: 'pump', name: 'Check pump' }], last_page: true };
    assert.ok(readDetails, 'List Sync does not request comments');
    if (pathname.endsWith('/comment/50/reply')) {
      return { comments: [{ id: '70', date: '3000', comment_text: 'Reply', user: { username: 'Pat' } }] };
    }
    assert.ok(pathname.endsWith('/task/pump/comment'));
    if (!searchParams.has('start')) return { comments };
    assert.equal(searchParams.get('start'), '1976');
    assert.equal(searchParams.get('start_id'), '26');
    return { comments: [{ id: '25', date: '1000', comment_text: 'Earlier' }] };
  };
  const credentials = { token: 'pk_fixture' };
  const result = parseClickUpApi(await fetch(credentials, '5', request, ['comments']));
  assert.equal(result.tasks[0].comments.length, 27);
  assert.deepEqual(result.tasks[0].comments.find(comment => comment.ref === '70'), {
    ref: '70', text: 'Reply', author: 'Pat', date: '1970-01-01T00:00:03.000Z', reply_to: '50',
  });
  assert.equal(result.tasks[0].comments.at(-1).text, 'Earlier');
  readDetails = false;
  await fetchForSync(credentials, '5', request);
  await fetch(credentials, '5', request, ['description']);
});

test('ClickUp reads attachment metadata for the selected task only when requested', async () => {
  const { fetch, fetchForSync } = await import('../models/lib/apiImport/clickupapi.js');
  const { parseClickUpApi } = await import('../models/lib/clickupApiFormat.js');
  const calls = [];
  const url = 'https://attachments.clickup.example/report.txt';
  const request = async address => {
    const { pathname } = new URL(address);
    calls.push(pathname);
    if (pathname.endsWith('/list/5')) return { id: '5', name: 'Pumps' };
    if (pathname.endsWith('/list/5/task')) return { tasks: [{ id: 'pump', name: 'Check pump' }], last_page: true };
    assert.equal(pathname, '/api/v2/task/pump');
    return { id: 'pump', attachments: [{ title: 'Report.txt', url }, { title: 'Missing URL' }] };
  };
  const credentials = { token: 'pk_fixture' };
  const result = parseClickUpApi(await fetch(credentials, '5', request, ['attachments']));
  assert.deepEqual(result.tasks[0].attachments, [{ name: 'Report.txt', url }]);
  assert.equal(result.unsupported.length, 1);
  assert.equal(calls.at(-1), '/api/v2/task/pump');
  await fetchForSync(credentials, '5', request);
  assert.equal(calls.filter(path => path === '/api/v2/task/pump').length, 1);
});

test('ClickUp Sync dates distinguish omitted, cleared and invalid timestamps', async () => {
  const { addClickUpSyncDates } = await import('../models/lib/clickupApiFormat.js');
  const tasks = [{ externalId: 'a' }];
  const fields = ['startDate', 'dueDate'];
  const raw = { tasks: [{ id: 'a', start_date: null, due_date: String(Date.parse('2028-03-01T14:25:00Z')) }] };
  assert.deepEqual(addClickUpSyncDates(raw, tasks, fields),
    [{ externalId: 'a', startDate: '', dueDate: '2028-03-01T14:25:00.000Z' }]);
  delete raw.tasks[0].start_date;
  raw.tasks[0].due_date = [];
  assert.deepEqual(addClickUpSyncDates(raw, tasks, ['startDate']), tasks);
  assert.throws(() => addClickUpSyncDates(raw, tasks, fields), /invalid due date/);
});

test('ClickUp maps list statuses by ID and retains whole-list Sync', async () => {
  const { fetchForSync, listSyncClickUpStatuses } = await import('../models/lib/apiImport/clickupapi.js');
  const { parseClickUpApi } = await import('../models/lib/clickupApiFormat.js');
  const credentials = { token: 'fixture' };
  const review = { id: 'p100_review', status: 'Review' };
  const shipped = { id: 'p100_done', status: 'Review' };
  const includeShared = [];
  const request = async address => {
    const url = new URL(address);
    if (url.pathname.endsWith('/list/100')) return { id: '100', name: 'Project', statuses: [review, shipped] };
    assert.ok(url.pathname.endsWith('/list/100/task'));
    assert.equal(url.searchParams.get('include_closed'), 'true');
    includeShared.push(url.searchParams.get('include_timl'));
    return { last_page: true, tasks: [
      { id: 'taskA', name: 'First', status: { ...review, status: 'Old name' } },
      { id: 'taskB', name: 'Second', status: shipped },
      { id: 'taskShared', name: 'Shared with inherited status', status: review, list: { id: '200' } },
      { id: 'taskC', name: 'Same label elsewhere', status: { ...review, id: 'p200_review' } },
    ] };
  };
  assert.deepEqual(await listSyncClickUpStatuses(credentials, '100', request),
    [{ id: '100/p100_review', name: 'Review (p100_review)' }, { id: '100/p100_done', name: 'Review (p100_done)' }]);
  assert.deepEqual((await fetchForSync(credentials, '100/p100_review', request)).tasks.map(task => task.id), ['taskA']);
  assert.deepEqual((await fetchForSync(credentials, '100/p100_done', request)).tasks.map(task => task.id), ['taskB']);
  const whole = await fetchForSync(credentials, '100', request);
  assert.deepEqual(parseClickUpApi(whole).tasks.map(task => task.column_name),
    ['Review (p100_review)', 'Review (p100_done)', 'Review (p100_review)', 'Review (p200_review)']);
  assert.deepEqual(includeShared, ['false', 'false', 'true']);
  await assert.rejects(() => fetchForSync(credentials, '100/p200_review', request), /did not confirm the selected status/);
});

test('ClickUp import suggests only confirmed home-list statuses for the entire column', async () => {
  const { parseClickUpApi } = await import('../models/lib/clickupApiFormat.js');
  const { listSyncClickUpStatuses } = await import('../models/lib/apiImport/clickupapi.js');
  const { plannedApiImportSource } = require('../models/lib/listSyncSourceIdentity.js');
  const open = { id: 's_open', status: 'Review' };
  const closed = { id: 's_done', status: 'Review', type: 'closed' };
  const list = { id: 100, name: 'Team', statuses: [open, closed] };
  const local = { id: 'A', name: 'Parent', list: { id: '100' }, status: open };
  const child = { id: 'B', name: 'Child', parent: 'A', list: { id: 100 }, status: { ...closed, status: 'Old name' } };
  const shared = { ...local, id: 'C', list: { id: '200' } };
  const hints = tasks => parseClickUpApi({ list, tasks }).importStatusIds;
  assert.deepEqual(hints([local, child]), { 'Review (s_open)': 's_open', 'Review (s_done)': 's_done' });
  for (const tasks of [[local, shared, child], [shared, local, child]]) {
    assert.deepEqual(hints(tasks), { 'Review (s_done)': 's_done' });
    assert.equal(parseClickUpApi({ list, tasks }).tasks.length, 3);
  }
  assert.deepEqual(hints([{ ...local, list: undefined }]), {});
  assert.deepEqual(hints([{ ...local, status: { id: 'other', status: 'Other' } }]), {});
  for (const statuses of [undefined, [open, open], [open, { id: 'bad/id', status: 'Bad' }]]) {
    const invalid = { ...list, statuses };
    assert.deepEqual(parseClickUpApi({ list: invalid, tasks: [local] }).importStatusIds, {});
    await assert.rejects(listSyncClickUpStatuses({ token: 'fixture' }, '100', async () => invalid), /status catalog/);
  }
  assert.equal(plannedApiImportSource('clickupapi', undefined, '100').url, 'https://api.clickup.com');
  assert.equal(plannedApiImportSource('clickupapi', undefined, '100/s_open'), undefined);
});

test('ClickUp import preserves cleared dates without selecting them for Sync', async () => {
  const { parseClickUpApi, addClickUpSyncDates } = await import('../models/lib/clickupApiFormat.js');
  const raw = { list: { id: '5', name: 'Work' }, tasks: [
    { id: 'a', name: 'Task', start_date: null, due_date: '1000' },
    { id: 'b', name: 'Other', due_date: 'invalid' },
  ] };
  const [task, other] = parseClickUpApi(raw, ['dates']).tasks;
  assert.equal(task.startDate, '');
  assert.equal(task.dueDate, '1970-01-01T00:00:01.000Z');
  assert.equal(other.startDate, undefined);
  assert.equal(other.dueDate, undefined);
  assert.equal(parseClickUpApi(raw, ['description']).tasks[0].startDate, undefined);
  const parsed = parseClickUpApi(raw, undefined, { forSync: true });
  const [selected] = addClickUpSyncDates(raw, parsed.tasks, ['startDate']);
  assert.equal(selected.startDate, '');
  assert.equal(selected.dueDate, undefined);
});
