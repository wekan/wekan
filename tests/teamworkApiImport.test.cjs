'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');

test('Teamwork API project import uses bounded pagination, stable task IDs and task-list names', async () => {
  const { fetch, list } = await import('../models/lib/apiImport/teamworkapi.js');
  const { parseTeamworkApi } = await import('../models/lib/teamworkApiFormat.js');
  const credentials = { url: 'https://example.teamwork.com', token: 'fixture' };
  const page = (offset, hasMore) => ({ page: { pageOffset: offset, hasMore } });
  const task = { id: 72, projectId: 70, tasklistId: 71, name: 'Task', description: '<b>body</b>',
    startDate: '2026-12-01', dueDate: null, status: 'completed' };
  let fail = false;
  const request = async (value, { method, headers }) => {
    const url = new URL(value);
    assert.equal(url.origin, credentials.url);
    assert.equal(method, 'GET');
    assert.equal(headers.Authorization, 'Basic ' + Buffer.from('fixture:').toString('base64'));
    assert.equal(url.searchParams.has('token'), false);
    if (url.pathname.endsWith('/projects.json')) return { projects: [{ id: 70, name: 'Project' }], meta: page(0, false) };
    if (url.pathname.endsWith('/70.json')) return { project: { id: 70, name: 'Project' } };
    if (url.pathname.endsWith('/tasklists')) {
      assert.equal(url.searchParams.get('projectIds'), '70');
      return { tasklists: [{ id: 71, projectId: 70, name: 'Milestones' }, { id: 74, projectId: 70, name: 'Empty' }],
        meta: page(0, false) };
    }
    assert.equal(url.pathname, '/projects/api/v3/projects/70/tasks.json');
    assert.equal(url.searchParams.get('includeCompletedTasks'), 'true');
    if (url.searchParams.get('page') === '1') return { tasks: [task], meta: page(0, true) };
    return { tasks: [{ ...task, id: fail ? 72 : 73, parentTaskId: 72 }], meta: page(1, false) };
  };
  assert.deepEqual(await list(credentials, request), [{ id: '70', name: 'Project' }]);
  const imported = parseTeamworkApi(await fetch(credentials, '70', request));
  assert.deepEqual(imported.columns, [{ title: 'Milestones' }, { title: 'Empty' }]);
  assert.deepEqual(imported.tasks.map(task => task.externalId), ['72', '73']);
  assert.equal(imported.tasks[1].parent_ref, '72');
  assert.equal(imported.tasks[0].startDate, '2026-12-01');
  assert.equal(imported.tasks[0].dueDate, '');
  assert.equal(imported.tasks[0].dueComplete, true);
  assert.equal(imported.tasks[0].description, 'body');
  fail = true;
  await assert.rejects(() => fetch(credentials, '70', request), /repeated Teamwork tasks/);
  await assert.rejects(() => fetch({ ...credentials, url: 'http://example.teamwork.com' }, '70', request), /site URL/);
});
