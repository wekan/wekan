const assert = require('node:assert/strict');
const { test } = require('node:test');

test('Vikunja API import and Sync read every page from an unfiltered project view', async () => {
  const { list, fetch } = await import('../models/lib/apiImport/vikunjaapi.js');
  const { parseVikunjaApi } = await import('../models/lib/vikunjaFormat.js');
  const credentials = { url: 'https://vikunja.example.test/service', token: 'test-token' };
  const views = [
    { id: 3, project_id: 12, view_kind: 'list', filter: { filter: 'done = false' } },
    { id: 5, project_id: 12, view_kind: 'kanban', filter: null },
    { id: 6, project_id: 12, view_kind: 'table', filter: null },
  ];
  const tasks = [
    { id: 21, project_id: 12, title: 'Open', description: '<p>Draft</p>', done: false,
      start_date: '2027-01-02T03:04:05+02:00', due_date: '0001-01-01T00:00:00Z' },
    { id: 22, project_id: 12, title: 'Done', done: true, due_date: '2027-01-03T03:04:05Z' },
  ];
  const gets = [];
  const page = (data, totalPages) => ({ data, totalPages, resultCount: data.length });
  let invalid;
  const request = async (address, options) => {
    const url = new URL(address);
    assert.equal(url.origin, 'https://vikunja.example.test');
    assert.ok(!address.includes(credentials.token));
    assert.equal(options.headers.Authorization, 'Bearer test-token');
    assert.equal(options.method, 'GET');
    const pageNumber = Number(url.searchParams.get('page'));
    gets.push([url.pathname, pageNumber, options.pagination]);
    if (url.pathname === '/service/api/v1/projects') {
      return page(pageNumber === 1 ? [{ id: -1 }, { id: 12, title: 'Project' }] : [{ id: 13, is_archived: true }], 2);
    }
    if (url.pathname === '/service/api/v1/projects/12') {
      return { id: 12, title: 'Project', views: invalid === 'filtered' ? views.slice(0, 2) : views };
    }
    assert.equal(url.pathname, '/service/api/v1/projects/12/views/6/tasks');
    if (invalid === 'wrong-project') return page([{ ...tasks[0], project_id: 99 }], 1);
    if (invalid === 'unconfirmed') return { data: [] };
    if (invalid === 'repeat') return page([tasks[0]], 2);
    return page([tasks[pageNumber - 1]], 2);
  };
  assert.deepEqual(await list(credentials, request), [{ id: '12', name: 'Project' }]);
  const raw = await fetch(credentials, '12', request, ['description']);
  const parsed = parseVikunjaApi(raw);
  assert.deepEqual(parsed.tasks.map(task => task.externalId), ['21', '22']);
  assert.equal(parsed.tasks[0].description, 'Draft');
  assert.equal(parsed.tasks[0].startDate, '2027-01-02T01:04:05.000Z');
  assert.equal(parsed.tasks[0].dueDate, '');
  assert.equal(parsed.tasks[0].dueComplete, false);
  assert.equal(parsed.tasks[1].dueComplete, true);
  assert.equal(parsed.tasks[1].startDate, undefined);
  assert.deepEqual(gets.slice(-2).map(([, pageNumber, pagination]) => [pageNumber, pagination]), [[1, true], [2, true]]);
  for (const [mode, error] of [['wrong-project', /out-of-scope/], ['unconfirmed', /invalid collection/],
    ['repeat', /repeated/], ['filtered', /unfiltered/]]) {
    invalid = mode;
    await assert.rejects(fetch(credentials, '12', request, ['description']), error);
  }
  await assert.rejects(fetch(credentials, '../12', request), /Choose a Vikunja project/);
});

test('Vikunja Sync checks selected label and relation snapshots before clearing relationships', async () => {
  const { fetchForSync } = await import('../models/lib/apiImport/vikunjaapi.js');
  const { parseVikunjaApi } = await import('../models/lib/vikunjaFormat.js');
  const credentials = { url: 'https://vikunja.example.test', token: 'test-token' };
  const views = [{ id: 5, project_id: 12, view_kind: 'table' }];
  const first = { id: 21, project_id: 12, title: 'First', position: 99, labels: null,
    related_tasks: { blocking: [{ id: 22 }], subtask: [{ id: 22 }] } };
  const second = { id: 22, project_id: 12, title: 'Second', position: 1, labels: [{ title: 'Needed' }],
    related_tasks: { blocked: [{ id: 21 }], parenttask: [{ id: 21 }] } };
  const request = async address => address.endsWith('/projects/12')
    ? { id: 12, title: 'Project', views } : { data: [second, first], totalPages: 1, resultCount: 2 };
  const fields = ['labels', 'subtasks', 'dependencies'];
  const read = () => fetchForSync(credentials, '12', request, fields);
  const { tasks } = parseVikunjaApi(await read());
  assert.deepEqual(tasks.map(task => [task.externalId, task.parent_ref, task.dependencies, task.tags]), [
    ['21', null, [{ ref: '22', type: 'blocks' }], []],
    ['22', '21', [], ['Needed']],
  ]);
  delete first.labels;
  await assert.rejects(read(), /incomplete task labels/);
  first.labels = [];
  delete first.related_tasks;
  await assert.rejects(read(), /incomplete task relations/);
  first.related_tasks = { subtask: [{ id: '../22' }] };
  await assert.rejects(read(), /incomplete task relations/);
  first.related_tasks = second.related_tasks = {};
  assert.ok(parseVikunjaApi(await read()).tasks.every(task =>
    task.parent_ref === null && task.dependencies.length === 0));
});

test('Vikunja reads complete comment pages and preserves inaccessible comment snapshots', async () => {
  const { fetch, fetchForSync } = await import('../models/lib/apiImport/vikunjaapi.js');
  const { parseVikunjaApi } = await import('../models/lib/vikunjaFormat.js');
  const credentials = { url: 'https://vikunja.example.test', token: 'test-token' };
  const views = [{ id: 5, project_id: 12, view_kind: 'table' }];
  const tasks = [21, 22, 23].map(id => ({
    id, project_id: 12, title: 'Task ' + id, comments: [{ id: 99, comment: 'Embedded and incomplete' }],
  }));
  const requests = [];
  const page = (data, totalPages) => ({ data, totalPages, resultCount: data.length });
  let repeated = false;
  const request = async address => {
    const url = new URL(address);
    if (url.pathname === '/api/v1/projects/12') return { id: 12, title: 'Project', views };
    if (url.pathname === '/api/v1/projects/12/views/5/tasks') return page(tasks, 1);
    const number = Number(url.searchParams.get('page'));
    requests.push([url.pathname, number]);
    if (url.pathname === '/api/v1/tasks/22/comments') throw Object.assign(new Error('Forbidden'), { status: 403 });
    if (url.pathname === '/api/v1/tasks/23/comments') return page([], 0);
    assert.equal(url.pathname, '/api/v1/tasks/21/comments');
    return page([{ id: repeated ? 1 : number, comment: '<p>Note ' + number + '</p>',
      author: { username: 'pat' }, created: '2027-01-03T03:04:05Z' }], 2);
  };
  const noComments = await fetchForSync(credentials, '12', request, ['title']);
  assert.ok(noComments.tasks.every(task => !Object.hasOwn(task, 'comments')));
  assert.deepEqual(requests, []);
  const parsed = parseVikunjaApi(await fetch(credentials, '12', request, ['comments']));
  assert.deepEqual(parsed.tasks[0].comments, [1, 2].map(number => ({
    externalId: 'vikunja:' + number, author: 'pat', text: 'Note ' + number, date: '2027-01-03T03:04:05.000Z',
  })));
  assert.equal(parsed.tasks[1].comments, undefined);
  assert.deepEqual(parsed.tasks[2].comments, []);
  assert.ok(requests.some(([path, pageNumber]) => path.endsWith('/21/comments') && pageNumber === 2));
  repeated = true;
  await assert.rejects(fetchForSync(credentials, '12', request, ['comments']), /repeated/);
});

test('Vikunja v2 write-back patches only selected fields and checks the task identity and previous values', async () => {
  const { updateTask } = await import('../models/lib/apiImport/vikunjaapi.js');
  const credentials = { url: 'https://vikunja.example.test/service', token: 'test-token' };
  const old = { id: 21, project_id: 12, title: 'Old', due_date: '2027-01-03T03:04:05Z' };
  let checked = false;
  const calls = [];
  const request = async (url, options) => {
    assert.equal(url, 'https://vikunja.example.test/service/api/v2/tasks/21');
    assert.equal(options.headers.Authorization, 'Bearer test-token');
    assert.equal(options.method, 'PATCH');
    assert.equal(options.jsonPatch, true);
    assert.equal(checked, true);
    calls.push(options.body);
    return { ...old, title: 'New', due_date: '0001-01-01T00:00:00Z' };
  };
  await updateTask(credentials, '12', old, request, { title: 'New', dueDate: '' }, async () => { checked = true; });
  assert.deepEqual(calls, [[
    { op: 'test', path: '/id', value: 21 },
    { op: 'test', path: '/project_id', value: 12 },
    { op: 'test', path: '/title', value: 'Old' },
    { op: 'test', path: '/due_date', value: '2027-01-03T03:04:05Z' },
    { op: 'replace', path: '/title', value: 'New' },
    { op: 'replace', path: '/due_date', value: '0001-01-01T00:00:00Z' },
  ]]);
  await assert.rejects(updateTask(credentials, '13', old, request, { title: 'New' }, assert.fail), /Invalid Vikunja task or project/);
  await assert.rejects(updateTask(credentials, '12', old, request, { project_id: 13 }, assert.fail), /Invalid Vikunja task changes/);
  await assert.rejects(updateTask(credentials, '12', old, request, { title: 'New' }, async () => {
    throw new Error('Card changed');
  }), /Card changed/);
  assert.equal(calls.length, 1);
  await assert.rejects(updateTask(credentials, '12', old, async () => old, { title: 'New' }, async () => {}),
    /did not confirm/);
});

test('Vikunja completion patches test recurrence and verify the resulting boolean', async () => {
  const { updateTask } = await import('../models/lib/apiImport/vikunjaapi.js');
  const credentials = { url: 'https://vikunja.example.test', token: 'test-token' };
  const existing = { id: 21, project_id: 12, done: true, repeat_after: 0, repeat_mode: 0 };
  const ready = async () => {};
  await updateTask(credentials, '12', existing, async (_address, { body }) => {
    assert.deepEqual(body.slice(2), [
      { op: 'test', path: '/done', value: true },
      { op: 'test', path: '/repeat_after', value: 0 },
      { op: 'test', path: '/repeat_mode', value: 0 },
      { op: 'replace', path: '/done', value: false },
    ]);
    return { ...existing, done: false };
  }, { dueComplete: false }, ready);
  for (const repeat of [{ repeat_after: 86400 }, { repeat_mode: 1 }, { repeat_mode: undefined }]) {
    await assert.rejects(updateTask(credentials, '12', { ...existing, ...repeat }, assert.fail,
      { dueComplete: false }, ready), /Invalid Vikunja task changes/);
  }
  await assert.rejects(updateTask(credentials, '12', existing, async () => existing, { dueComplete: false }, ready),
    /did not confirm/);
});

test('Vikunja description patches escape text and retain the existing checklist when clearing prose', async () => {
  const { updateTask } = await import('../models/lib/apiImport/vikunjaapi.js');
  const credentials = { url: 'https://vikunja.example.test', token: 'test-token' };
  const checklist = '<ul data-type="taskList"><li data-checked="true" data-type="taskItem"><p>Review</p></li></ul>';
  const before = { id: 21, project_id: 12, description: '<p>Draft</p>' + checklist };
  const ready = async () => {};
  const request = async (_address, { body }) => {
    assert.deepEqual(body[2], { op: 'test', path: '/description', value: before.description });
    assert.equal(body[3].path, '/description');
    assert.equal(body[3].op, 'replace');
    return { ...before, description: body[3].value };
  };
  const edited = await updateTask(credentials, '12', before, request, { description: 'Code <tag> & notes' }, ready);
  assert.equal(edited.description, '<p>Code &lt;tag&gt; &amp; notes</p>' + checklist);
  const cleared = await updateTask(credentials, '12', before, request, { description: '' }, ready);
  assert.equal(cleared.description, checklist);
  await assert.rejects(updateTask(credentials, '12', before, async () => ({ ...before, description: '' }),
    { description: '' }, ready), /did not confirm/);
});

test('Vikunja maps manual Kanban buckets and refuses write-back to a task moved out of scope', async () => {
  const { fetchForSync, listSyncVikunjaBuckets, updateTask } = await import('../models/lib/apiImport/vikunjaapi.js');
  const credentials = { url: 'https://vikunja.example.test', token: 'fixture' };
  const views = [
    { id: 5, project_id: 12, title: 'Workflow', view_kind: 'kanban', bucket_configuration_mode: 'manual' },
    { id: 6, project_id: 12, title: 'Filters', view_kind: 'kanban', bucket_configuration_mode: 'filter', bucket_configuration: [] },
  ];
  const bucket = { id: 20, title: 'Review', project_view_id: 5 };
  const other = { ...bucket, id: 21, title: 'Done' };
  const task = { id: 30, project_id: 12, title: 'Task', buckets: [bucket] };
  let wrongBucket = false;
  let moved = false;
  let duplicateBucket = false;
  const request = async (address, options) => {
    const url = new URL(address);
    if (options.method === 'PATCH') {
      assert.equal(url.pathname, '/api/v2/tasks/30');
      assert.equal(moved, false);
      return { ...task, title: 'Changed' };
    }
    assert.equal(options.method, 'GET');
    if (url.pathname === '/api/v1/projects/12') return { id: 12, title: 'Project', views };
    if (url.pathname === '/api/v1/projects/12/views/5/buckets') return [bucket, other];
    if (url.pathname === '/api/v2/tasks/30') {
      assert.equal(url.searchParams.get('expand'), 'buckets');
      return { ...task, buckets: [moved ? other : bucket] };
    }
    assert.equal(url.pathname, '/api/v1/projects/12/views/5/tasks');
    assert.equal(url.searchParams.get('filter'), 'bucket_id = 20');
    assert.equal(url.searchParams.get('expand'), 'buckets');
    assert.equal(options.pagination, true);
    return { data: [{ ...task, buckets: duplicateBucket ? [bucket, other] : [wrongBucket ? other : bucket] }], totalPages: 1, resultCount: 1 };
  };
  assert.deepEqual(await listSyncVikunjaBuckets(credentials, '12', request), [
    { id: '12/5/20', name: 'Workflow · Review' }, { id: '12/5/21', name: 'Workflow · Done' },
  ]);
  assert.deepEqual((await fetchForSync(credentials, '12/5/20', request)).tasks.map(row => row.id), [30]);
  await assert.rejects(() => fetchForSync(credentials, '12/6/20', request), /did not confirm the selected manual Kanban view/);
  const updated = await updateTask(credentials, '12/5/20', task, request, { title: 'Changed' }, () => true);
  assert.equal(updated.title, 'Changed');
  moved = true;
  await assert.rejects(() => updateTask(credentials, '12/5/20', task, request, { title: 'Changed' }, () => true), /moved out/);
  duplicateBucket = true;
  await assert.rejects(() => fetchForSync(credentials, '12/5/20', request), /out-of-scope item/);
  duplicateBucket = false;
  wrongBucket = true;
  await assert.rejects(() => fetchForSync(credentials, '12/5/20', request), /out-of-scope item/);
});

test('Vikunja move scope includes only manual buckets of one view', () => {
  const { mappedListSourceKeyPattern, syncDetailSourceKey, syncSourceKey } = require('../models/lib/listSyncSourceIdentity.js');
  const key = projectKey => syncSourceKey({ type: 'vikunjaapi', url: 'https://vikunja.example.test', projectKey });
  const ready = key('12/5/20');
  const filter = key('12/5/rule-' + 'a'.repeat(64));
  assert.equal(mappedListSourceKeyPattern(filter), undefined);
  assert.equal(syncDetailSourceKey(ready, key('12/5/21')), key('12/5/21'));
  for (const other of [filter, key('12/6/20'), key('13/5/20'), key('12')]) {
    assert.equal(syncDetailSourceKey(ready, other), ready);
  }
});

test('Vikunja filter bucket mappings survive reordering and reject ambiguous or changed scopes', async () => {
  const { fetchForSync, listSyncVikunjaBuckets, updateTask } = await import('../models/lib/apiImport/vikunjaapi.js');
  const credentials = { url: 'https://vikunja.example.test', token: 'fixture' };
  const rule = { title: 'Review', filter: { filter: 'priority > 1', s: 'draft' } };
  const other = { title: 'Done', filter: { filter: 'done = true' } };
  const view = { id: 5, project_id: 12, title: 'Workflow', view_kind: 'kanban',
    bucket_configuration_mode: 'filter', bucket_configuration: [rule, other], filter: { filter: 'done = false' } };
  const task = { id: 30, project_id: 12, title: 'Draft task' };
  let matches = true;
  let changeViewOnRead = false;
  let writes = 0;
  const request = async (address, options) => {
    const { pathname, searchParams } = new URL(address);
    if (pathname === '/api/v1/projects/12') return { id: 12, title: 'Project', views: [view] };
    if (options.method === 'PATCH') {
      assert.equal(pathname, '/api/v2/tasks/30');
      writes++;
      return { ...task, title: 'Updated draft' };
    }
    assert.equal(pathname, '/api/v2/projects/12/tasks');
    const filter = searchParams.get('filter');
    assert.ok(['(done = false) && (priority > 1)', '(done = false) && (priority > 1) && id = 30'].includes(filter));
    assert.equal(searchParams.get('q'), 'draft');
    assert.equal(searchParams.get('sort_by'), 'id');
    if (changeViewOnRead) view.filter = { filter: 'done = true' };
    const items = matches ? [task] : [];
    return { items, total: items.length, page: 1, per_page: 50, total_pages: items.length };
  };
  const choices = () => listSyncVikunjaBuckets(credentials, '12', request);
  const [first] = await choices();
  assert.match(first.id, /^12\/5\/rule-[a-f0-9]{64}$/);
  view.bucket_configuration = [other, { ...rule, title: 'Renamed' }];
  assert.deepEqual((await choices())[1], { id: first.id, name: 'Workflow · Renamed' });
  assert.deepEqual((await fetchForSync(credentials, first.id, request)).tasks, [task]);
  const write = () => updateTask(credentials, first.id, task, request, { title: 'Updated draft' }, () => true);
  assert.equal((await write()).title, 'Updated draft');
  matches = false;
  await assert.rejects(write, /moved out/);
  changeViewOnRead = true;
  await assert.rejects(() => fetchForSync(credentials, first.id, request), /scope changed/);
  view.bucket_configuration.push(rule);
  assert.equal((await choices()).some(choice => choice.id === first.id), false);
  await assert.rejects(write, /missing or ambiguous/);
  assert.equal(writes, 1);
});

test('Vikunja imports confirmed manual buckets without narrowing the project task query', async () => {
  const { fetch, fetchForSync } = await import('../models/lib/apiImport/vikunjaapi.js');
  const { parseVikunjaApi } = await import('../models/lib/vikunjaFormat.js');
  const { plannedApiImportSource } = require('../models/lib/listSyncSourceIdentity');
  const credentials = { url: 'https://vikunja.example.test/service', token: 'fixture' };
  const source = id => plannedApiImportSource('vikunjaapi', credentials.url, id);
  assert.equal(source('12').projectKey, '12');
  for (const id of ['12/5/20', '0', '01', '1234567890123456']) assert.equal(source(id), undefined);
  const manual = { id: 5, project_id: 12, view_kind: 'kanban', bucket_configuration_mode: 'manual' };
  const project = { id: 12, title: 'Board', views: [
    { ...manual, id: 4, filter: { filter: 'done = false' } }, manual,
    { id: 6, project_id: 12, view_kind: 'table' },
  ] };
  const buckets = [
    { id: 20, title: 'Review', project_view_id: 5, position: 2, limit: 3 },
    { id: 21, title: 'Review', project_view_id: 5, position: 1 },
  ];
  const task = { id: 30, title: 'Issue', project_id: 12, done: true, buckets: [buckets[0]] };
  let mode;
  const request = async address => {
    const url = new URL(address);
    if (url.pathname.endsWith('/projects/12')) return project;
    if (url.pathname.endsWith('/views/5/buckets')) {
      if (mode === 'denied') throw Object.assign(new Error('Forbidden'), { status: 403 });
      return buckets;
    }
    assert.ok(url.pathname.endsWith('/views/6/tasks'));
    assert.equal(url.searchParams.has('filter'), false);
    if (mode === 'legacy' && url.searchParams.has('expand')) throw Object.assign(new Error(), { status: 400 });
    assert.equal(url.searchParams.get('expand'), ['legacy', 'sync'].includes(mode) ? null : 'buckets');
    return { data: [task], resultCount: 1, totalPages: 1 };
  };
  const read = async () => parseVikunjaApi(await fetch(credentials, '12', request, ['title']));
  const parsed = await read();
  assert.deepEqual(parsed.columns, [{ title: 'Review (21)' }, { title: 'Review (20)', task_limit: 3 }]);
  assert.equal(parsed.tasks[0].column_name, 'Review (20)');
  assert.deepEqual(parsed.importStatusIds, { 'Review (20)': '5/20', 'Review (21)': '5/21' });
  assert.equal(parsed.tasks[0].dueComplete, true);
  for (const value of ['legacy', 'denied']) {
    mode = value;
    assert.equal((await read()).importStatusIds, undefined);
  }
  mode = 'sync';
  assert.equal((await fetchForSync(credentials, '12', request, ['title'])).layout, undefined);
  mode = 'incomplete';
  for (const values of [[], buckets, [{ project_view_id: 5, id: 99 }]]) {
    task.buckets = values;
    const fallback = await read();
    assert.equal(fallback.importStatusIds, undefined);
    assert.equal(fallback.tasks[0].column_name, 'Done');
  }
});
