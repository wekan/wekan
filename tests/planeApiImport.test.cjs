'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');

const project = '00000000-0000-4000-8000-000000000001';
const state = '00000000-0000-4000-8000-000000000002';
const parent = '00000000-0000-4000-8000-000000000003';
const child = '00000000-0000-4000-8000-000000000004';
const label = '00000000-0000-4000-8000-000000000005';
const credentials = { url: 'https://plane.example.test/service/our-team', token: 'test-key' };
const page = (data, cursor = null) => ({ data, has_more: cursor !== null, next_cursor: cursor });

test('Plane API import selects a workspace project and reads all work item pages', async () => {
  const { list, fetch } = await import('../models/lib/apiImport/planeapi.js');
  const { parsePlaneApi } = await import('../models/lib/planeApiFormat.js');
  const { planImportedTask } = await import('../models/lib/importedTaskPlan.js');
  const projectInfo = { id: project, name: 'Roadmap', description_html: '<p>Board details</p>' };
  const makeItem = (id, name, extra) => ({ id, name, project_id: project, state_id: state, ...extra });
  let fault;
  const request = async (value, { method, headers }) => {
    const url = new URL(value);
    assert.equal(method, 'GET');
    assert.equal(headers['X-Api-Key'], 'test-key');
    assert.equal(url.origin, 'https://plane.example.test');
    assert.ok(url.pathname.startsWith('/service/api/v2/workspaces/our-team/projects/'));
    if (url.pathname.endsWith('/projects/')) return page([projectInfo]);
    if (url.pathname.endsWith('/' + project + '/')) return projectInfo;
    assert.equal(url.searchParams.get('paginate'), 'cursor');
    if (url.pathname.endsWith('/states/')) return page([{ id: state, name: 'Review', group: 'started' }]);
    assert.ok(url.pathname.endsWith('/work-items/'));
    assert.equal(url.searchParams.get('expand'), 'state,labels,assignees');
    assert.ok(url.searchParams.get('fields').split(',').includes('description_html'));
    if (!url.searchParams.has('cursor')) {
      return page([makeItem(parent, 'First', {
        description_html: '<p>Review <strong>this</strong></p>', completed_at: null,
        start_date: '2028-02-29', target_date: null, priority: 'high', label_ids: [label],
        labels: [{ id: label, name: 'Frontend' }],
      })], 'opaque+/=');
    }
    assert.equal(url.searchParams.get('cursor'), 'opaque+/=');
    return page([makeItem(child, 'Second', { parent_id: parent, label_ids: [],
      completed_at: '2028-03-01T04:05:06Z', ...(fault === 'scope' ? { project_id: label } : {}) })],
    fault === 'cursor' ? 'opaque+/=' : null);
  };
  assert.deepEqual(await list(credentials, request), [{ id: project, name: 'Roadmap' }]);
  const result = parsePlaneApi(await fetch(credentials, project, request));
  assert.deepEqual(result.board, { name: 'Roadmap', description: 'Board details' });
  assert.deepEqual(result.columns, [{ title: 'Review' }]);
  assert.deepEqual(result.tasks[0], {
    title: 'First', ref: parent, externalId: parent, column_name: 'Review', description: 'Review **this**',
    date_started: '2028-02-29', startDate: '2028-02-29T00:00:00.000Z', dueDate: '',
    due_complete: false, dueComplete: false, tags: ['Frontend'], custom_fields: { Priority: 'high' },
  });
  assert.equal(result.tasks[1].parent_ref, parent);
  assert.deepEqual(result.tasks[1].tags, []);
  assert.equal(result.tasks[1].dueComplete, true);
  const completed = planImportedTask(result.tasks[1], { source: 'planeapi' }).card;
  assert.equal(completed.dueAt, undefined);
  assert.equal(completed.dueComplete, true);
  fault = 'scope';
  await assert.rejects(fetch(credentials, project, request), /outside the selected project/);
  fault = 'cursor';
  await assert.rejects(fetch(credentials, project, request), /repeated cursor/);
});

test('Plane work items keep omitted or incomplete Sync fields untouched', async () => {
  const { parsePlaneApi } = await import('../models/lib/planeApiFormat.js');
  const row = { id: parent, name: 'Task', project_id: project, label_ids: [label],
    labels: [{ id: state, name: 'Other' }], start_date: '2027-02-29' };
  const raw = { project: { id: project, name: 'Project' }, states: [], tasks: [row] };
  const task = parsePlaneApi(raw).tasks[0];
  for (const field of ['tags', 'description', 'startDate', 'dueDate', 'dueComplete', 'parent_ref']) {
    assert.equal(Object.hasOwn(task, field), false, field);
  }
  assert.throws(() => parsePlaneApi({ ...raw, tasks: [row, row] }), /repeated/);
});

test('Plane assignee Sync joins expanded people by ID and distinguishes redaction from unassignment', async () => {
  const { fetchForSync } = await import('../models/lib/apiImport/planeapi.js');
  const email = 'member@example.test';
  const base = { id: parent, name: 'Task', project_id: project, assignee_ids: [child] };
  let task = { ...base, assignees: [{ id: label, email: 'unassigned@example.test' }, { id: child, email }] };
  const request = async address => {
    const url = new URL(address);
    if (url.pathname.endsWith('/' + project + '/')) return { id: project, name: 'Project' };
    if (url.pathname.endsWith('/states/')) return page([]);
    assert.ok(url.pathname.endsWith('/work-items/'));
    return url.searchParams.get('expand').includes('assignees') ? page([task]) : page([base]);
  };
  const read = async () => (await fetchForSync(credentials, project, request, ['planePeople'])).memberSnapshots.get(parent);
  assert.deepEqual(await read(), { emails: [email], complete: true });
  assert.equal((await fetchForSync(credentials, project, request, ['title'])).memberSnapshots, undefined);
  for (const assignees of [[{ id: child }], [{ id: label, email }], [{ id: child, email }, { id: child, email }]]) {
    task = { ...base, assignees };
    assert.deepEqual(await read(), { emails: [], complete: false });
  }
  task = { ...base, assignee_ids: [], assignees: [] };
  assert.deepEqual(await read(), { emails: [], complete: true });
});

test('Plane Community Edition API v1 shares the v2 item and assignee identities', async () => {
  const { list, fetchForSync } = await import('../models/lib/apiImport/planeapi.js');
  const { parsePlaneApi } = await import('../models/lib/planeApiFormat.js');
  const info = { id: project, name: 'Community project' };
  const pageV1 = (results, cursor = null) => ({ results, next_page_results: cursor !== null, next_cursor: cursor });
  const calls = [];
  let v2Error = 404, v2ListingExists = false;
  const request = async address => {
    const url = new URL(address);
    calls.push(url.pathname);
    if (url.pathname.includes('/v2/')) {
      if (v2ListingExists && url.pathname.endsWith('/projects/')) return page([info]);
      throw Object.assign(new Error('HTTP ' + v2Error), { status: v2Error });
    }
    assert.ok(url.pathname.startsWith('/service/api/v1/workspaces/our-team/projects/'));
    assert.equal(url.searchParams.has('paginate'), false);
    if (url.pathname.endsWith('/projects/')) return pageV1([info]);
    if (url.pathname.endsWith('/projects/' + project + '/')) return info;
    if (url.pathname.endsWith('/states/')) return pageV1([{ id: state, name: 'Review' }]);
    assert.ok(url.pathname.endsWith('/work-items/'));
    assert.ok(url.searchParams.get('fields').split(',').includes('assignees'));
    assert.ok(url.searchParams.get('fields').split(',').includes('project'));
    assert.equal(url.searchParams.get('expand'), 'state,labels,assignees');
    const item = { project, state: { id: state, name: 'Review' }, labels: [{ id: label, name: 'Frontend' }],
      assignees: [{ id: child, email: 'member@example.test' }], start_date: '2028-03-01' };
    if (!url.searchParams.has('cursor')) {
      return pageV1([{ ...item, id: parent, name: 'First', description_html: '<p>Draft <strong>steps</strong></p>' }], '50:1:0');
    }
    assert.equal(url.searchParams.get('cursor'), '50:1:0');
    return pageV1([{ ...item, id: child, name: 'Second', parent, assignees: [] }]);
  };
  assert.deepEqual(await list(credentials, request), [{ id: project, name: info.name }]);
  const raw = await fetchForSync(credentials, project, request, ['planePeople']);
  const parsed = parsePlaneApi(raw);
  assert.deepEqual(parsed.tasks.map(item => item.externalId), [parent, child]);
  assert.equal(parsed.tasks[0].description, 'Draft **steps**');
  assert.equal(parsed.tasks[1].parent_ref, parent);
  assert.deepEqual(parsed.tasks[0].tags, ['Frontend']);
  assert.deepEqual(raw.memberSnapshots.get(parent), { emails: ['member@example.test'], complete: true });
  assert.deepEqual(raw.memberSnapshots.get(child), { emails: [], complete: true });
  calls.length = 0;
  v2Error = 403;
  await assert.rejects(list(credentials, request), /HTTP 403/);
  assert.equal(calls.length, 1);
  v2Error = 404;
  v2ListingExists = true;
  calls.length = 0;
  await assert.rejects(fetchForSync(credentials, project, request, ['planePeople']), /HTTP 404/);
  assert.ok(calls.every(path => path.includes('/v2/')));
});

test('Plane Board Sync maps workflow states on v2 and Community Edition', async () => {
  const { fetchForSync, listSyncPlaneStates } = await import('../models/lib/apiImport/planeapi.js');
  const { parsePlaneApi } = await import('../models/lib/planeApiFormat.js');
  const matches = { id: parent, name: 'Selected', project_id: project, state_id: state, state: { id: state, name: 'Old name' } };
  const outside = { id: child, name: 'Other state', project_id: project, state_id: label };
  for (const version of [1, 2]) {
    let fault;
    const request = async address => {
      const url = new URL(address);
      if (version === 1 && url.pathname.includes('/v2/')) throw Object.assign(new Error('Unavailable'), { status: 404 });
      if (url.pathname.endsWith('/' + project + '/')) return { id: project, name: 'Project' };
      const wrap = rows => version === 1 ? { results: rows, next_page_results: false } : page(rows);
      if (url.pathname.endsWith('/states/')) {
        return wrap([
          { id: state, name: fault === 'unnamed' ? ' ' : 'Review', sequence: 20 },
          { id: label, name: 'Review', sequence: 10 },
        ]);
      }
      assert.ok(url.pathname.endsWith('/work-items/'));
      assert.equal(url.searchParams.get('state_id'), version === 2 ? state : null);
      const selected = fault === 'missing' ? { ...matches, state_id: undefined, state: undefined } : matches;
      return wrap([selected, outside].map(item => version === 1
        ? { id: item.id, name: item.name, project, state: item.state_id } : item));
    };
    assert.deepEqual(await listSyncPlaneStates(credentials, project, request), [
      { id: project + '/' + label, name: 'Review (' + label + ')' },
      { id: project + '/' + state, name: 'Review (' + state + ')' },
    ]);
    const scoped = await fetchForSync(credentials, project + '/' + state, request);
    assert.deepEqual(scoped.tasks.map(item => item.id), [parent]);
    const imported = parsePlaneApi(scoped);
    assert.deepEqual(imported.columns.map(column => column.title), ['Review (' + label + ')', 'Review (' + state + ')']);
    assert.deepEqual(imported.tasks.map(item => item.column_name), ['Review (' + state + ')']);
    assert.deepEqual(parsePlaneApi({ ...scoped, tasks: [matches, outside] }).tasks.map(item => item.column_name),
      ['Review (' + state + ')', 'Review (' + label + ')']);
    fault = 'missing';
    await assert.rejects(fetchForSync(credentials, project + '/' + state, request), /without a valid workflow state/);
    fault = 'unnamed';
    await assert.rejects(fetchForSync(credentials, project + '/' + state, request), /did not confirm the selected state/);
  }
});

test('Plane state-scoped Sync follows offset pagination without losing the state filter', async () => {
  const { fetchForSync } = await import('../models/lib/apiImport/planeapi.js');
  const offsets = [];
  let fault;
  const request = async address => {
    const url = new URL(address);
    if (url.pathname.endsWith('/' + project + '/')) return { id: project, name: 'Project' };
    if (url.pathname.endsWith('/states/')) return page([{ id: state, name: 'Review' }]);
    assert.ok(url.pathname.endsWith('/work-items/'));
    assert.equal(url.searchParams.get('state_id'), state);
    const offset = url.searchParams.get('offset');
    offsets.push(offset);
    const row = { id: offset ? child : parent, project_id: project, state_id: state, name: 'Task' };
    if (offset && fault === 'style') return page([row]);
    assert.equal(url.searchParams.get('paginate'), offset ? null : 'cursor');
    return { data: [row], next: offset ? null : fault === 'offset' ? 2 : 1, pagination: { style: 'offset' } };
  };
  const read = () => fetchForSync(credentials, project + '/' + state, request);
  assert.deepEqual((await read()).tasks.map(task => task.id), [parent, child]);
  assert.deepEqual(offsets, [null, '1']);
  fault = 'offset';
  await assert.rejects(read(), /invalid next offset/);
  fault = 'style';
  await assert.rejects(read(), /inconsistent pagination style/);
});

test('Plane live check verifies both states before and after a move with limited visibility', async () => {
  const { default: run } = await import('../releases/live-tests/planeapi-import.mjs');
  const env = {
    WEKAN_LIVE_PLANE_URL: credentials.url + '/',
    WEKAN_LIVE_PLANE_TOKEN: credentials.token,
    WEKAN_LIVE_PLANE_LIMITED_TOKEN: 'restricted',
    WEKAN_LIVE_PLANE_PROJECT: project,
    WEKAN_LIVE_PLANE_WORK_ITEM: child,
    WEKAN_LIVE_PLANE_STATE: state,
    WEKAN_LIVE_PLANE_OTHER_STATE: label,
  };
  const info = { id: project, name: 'Roadmap' };
  const states = [{ id: state, name: 'Review' }, { id: label, name: 'Ready' }];
  const item = (id, state_id) => ({ id, state_id, project_id: project, name: 'Work item' });
  let rows = [item(child, state), item(parent, state), item(label, label)];
  let failure;
  const readRequest = async (address, { method, headers }) => {
    const url = new URL(address);
    assert.equal(method, 'GET');
    assert.equal(url.origin, 'https://plane.example.test');
    assert.ok(url.pathname.startsWith('/service/api/v2/workspaces/our-team/projects/'));
    if (failure === 'v1') throw Object.assign(new Error('HTTP 404'), { status: 404 });
    if (url.pathname.endsWith('/projects/')) return page([info]);
    if (url.pathname.endsWith('/' + project + '/')) return info;
    if (url.pathname.endsWith('/states/')) return page(states);
    assert.ok(url.pathname.endsWith('/work-items/'));
    const target = url.searchParams.get('state_id');
    let selected = rows.filter(row => !target || row.state_id === target);
    if (headers['X-Api-Key'] === 'restricted' && failure !== 'visibility') selected = selected.filter(row => row.id !== child);
    if (target && failure === 'drift') selected = [];
    return page(selected);
  };
  const log = line => assert.ok(!line.includes(credentials.token));
  const check = () => run({ env, readRequest, log });
  assert.equal(await run({ env: {}, readRequest, log }), 'skipped');
  assert.equal(await check(), 'passed');
  states[1].name = 'Published';
  rows = [item(child, label), item(parent, state), item(label, label)];
  await assert.rejects(check(), /expected current state/);
  env.WEKAN_LIVE_PLANE_STATE = label;
  env.WEKAN_LIVE_PLANE_OTHER_STATE = state;
  assert.equal(await check(), 'passed');
  failure = 'visibility';
  await assert.rejects(check(), /limited token/);
  failure = 'drift';
  await assert.rejects(check(), /scoped read differs/);
  failure = 'v1';
  await assert.rejects(check(), /configured API v2 workspace/);
});

test('Plane import suggests stable state IDs and skips a mixed fallback column', async () => {
  const { parsePlaneApi } = await import('../models/lib/planeApiFormat.js');
  const { plannedApiImportSource } = require('../models/lib/listSyncSourceIdentity');
  const source = plannedApiImportSource('planeapi', credentials.url, project);
  assert.deepEqual(source, { type: 'planeapi', url: credentials.url, projectKey: project });
  assert.equal(plannedApiImportSource('planeapi', 'https://plane.example.test/', project), undefined);
  assert.equal(plannedApiImportSource('planeapi', credentials.url, project + '/' + state), undefined);
  const doc = {
    project: { id: project, name: 'Roadmap' },
    states: [{ id: state, name: 'To do' }, { id: label, name: 'Review' }],
    tasks: [{ id: parent, project_id: project, state_id: state, name: 'Assigned' }],
  };
  assert.deepEqual(parsePlaneApi(doc).importStatusIds, { 'To do': state, Review: label });
  doc.tasks.push({ id: child, project_id: project, name: 'Unknown state' });
  assert.deepEqual(parsePlaneApi(doc).importStatusIds, { Review: label });
  doc.states[1].name = 'To do';
  const duplicate = parsePlaneApi({ ...doc, tasks: [] });
  assert.equal(duplicate.columns.length, 2);
  assert.deepEqual(duplicate.columns.map(column => duplicate.importStatusIds[column.title]), [state, label]);
});
