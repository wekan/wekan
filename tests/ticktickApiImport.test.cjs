'use strict';

const assert = require('node:assert/strict');
const { test } = require('node:test');
const { listSyncProvider, apiSyncItemCount, listSyncFields } = require('../models/lib/apiSyncSources');

test('TickTick lists active projects and imports a project using its stable task IDs', async () => {
  const { list, fetch } = await import('../models/lib/apiImport/ticktickapi.js');
  const { parseTickTickApi } = await import('../models/lib/ticktickApiFormat.js');
  const project = { id: 'list-1', name: 'Planning' };
  const task = { id: 'task-8', projectId: project.id, title: 'Release', content: 'Notes',
    status: 2, isAllDay: true, dueDate: '2026-12-13T23:00:00-1200', startDate: null,
    columnId: 'done-1', items: [{ id: 'row-1', title: 'Review', status: 1 }] };
  const credentials = { token: 'fixture' };
  const request = async (address, options) => {
    assert.equal(new URL(address).origin, 'https://api.ticktick.com');
    assert.equal(options.headers.Authorization, 'Bearer fixture');
    assert.equal(options.method, 'GET');
    if (new URL(address).pathname === '/open/v1/project') {
      return [project, { id: 'archive', name: 'Closed', closed: true }];
    }
    assert.equal(new URL(address).pathname, '/open/v1/project/list-1/data');
    return { project, tasks: [task], columns: [{ id: 'done-1', name: 'Done' }] };
  };
  assert.deepEqual(await list(credentials, request), [project]);
  const data = await fetch(credentials, project.id, request);
  const [parsed] = parseTickTickApi(data).tasks;
  assert.equal(parsed.externalId, 'task-8');
  assert.equal(parsed.column_name, 'Done');
  assert.equal(parsed.dueDate, '2026-12-13T00:00:00.000Z');
  assert.equal(parsed.startDate, '');
  assert.equal(parsed.dueComplete, true);
  assert.deepEqual(parsed.checklists[0].items, [{ title: 'Review', isFinished: true }]);
  assert.equal(apiSyncItemCount('ticktickapi', data), 1);
  assert.equal(listSyncProvider('ticktickapi').archiveMissing, false);
  assert.ok(listSyncFields('ticktickapi').includes('dueComplete'));
  await assert.rejects(fetch(credentials, '../outside', request), /project ID/);
  await assert.rejects(fetch(credentials, project.id, async () => ({ ...data, tasks: [task, task] })), /repeated TickTick task/);
  await assert.rejects(fetch(credentials, project.id, async () => ({ ...data, tasks: [{ ...task, projectId: 'another-project' }] })), /TickTick task/);
  await assert.rejects(fetch(credentials, project.id, async () => ({ ...data, project: { ...project, id: 'different' } })), /different project/);
});
