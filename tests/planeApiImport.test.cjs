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
