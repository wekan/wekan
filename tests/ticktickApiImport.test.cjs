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

test('TickTick column lookup and Sync keep the project identity and scope tasks by column ID', async () => {
  const { fetchForSync, listSyncTickTickColumns } = await import('../models/lib/apiImport/ticktickapi.js');
  const { parseTickTickApi } = await import('../models/lib/ticktickApiFormat.js');
  const { syncSourceKey, plannedApiImportSource } = require('../models/lib/listSyncSourceIdentity');
  const project = { id: 'list-1', name: 'Planning' };
  const columns = [{ id: 'ready', name: 'Ready now' }, { id: 'done', name: 'Done' }];
  const task = { id: 'task-8', projectId: project.id, title: 'Release' };
  const tasks = [{ ...task, columnId: 'ready' }, { ...task, id: 'task-9', columnId: 'done' }];
  const data = { project, columns, tasks };
  const credentials = { token: 'fixture' };
  const request = async address => {
    assert.equal(new URL(address).pathname, '/open/v1/project/list-1/data');
    return data;
  };
  assert.deepEqual(await listSyncTickTickColumns(credentials, project.id, request), [
    { id: 'list-1/ready', name: 'Ready now' }, { id: 'list-1/done', name: 'Done' },
    { id: 'list-1/~', name: 'columnId=null/empty' },
  ]);
  assert.deepEqual(await fetchForSync(credentials, 'list-1/ready', request),
    { project, columns: [columns[0]], tasks: [tasks[0]] });
  assert.equal(await fetchForSync(credentials, project.id, request), data);
  assert.equal(syncSourceKey(plannedApiImportSource('ticktickapi', '', project.id)),
    syncSourceKey({ type: 'ticktickapi', projectKey: 'list-1/ready' }));
  await assert.rejects(fetchForSync(credentials, 'list-1/deleted', request), /no longer available/);
  await assert.rejects(fetchForSync(credentials, 'list-1/ready', async () => ({ ...data, tasks: [task] })),
    /did not provide task column assignments/);
  const unassigned = { ...task, columnId: null };
  assert.deepEqual((await fetchForSync(credentials, 'list-1/ready', async () => ({
    ...data, tasks: [unassigned, { ...unassigned, id: 'task-9', columnId: '' }],
  }))).tasks, []);
  const empty = { ...task, id: 'empty', columnId: '' };
  const omitted = { ...task, id: 'omitted' };
  const cleared = await fetchForSync(credentials, 'list-1/~', async () => ({
    ...data, tasks: [unassigned, empty, omitted, tasks[1]],
  }));
  assert.deepEqual(cleared.tasks, [unassigned, empty]);
  assert.deepEqual(parseTickTickApi(cleared).tasks.map(row => row.column_name), ['Tasks', 'Tasks']);
  assert.equal(syncSourceKey({ type: 'ticktickapi', projectKey: 'list-1/~' }),
    syncSourceKey({ type: 'ticktickapi', projectKey: 'list-1/ready' }));
  await assert.rejects(fetchForSync(credentials, 'list-1/~', async () => ({ ...data, columns: [] })),
    /no longer available/);
  await assert.rejects(fetchForSync(credentials, 'list-1/~~', request), /Invalid TickTick column/);
  const unknownColumn = { ...data, tasks: [{ ...task, columnId: 'stale-column' }] };
  await assert.rejects(fetchForSync(credentials, 'list-1/ready', async () => unknownColumn), /unknown column/);
  await assert.rejects(fetchForSync(credentials, 'list-1/~', async () => unknownColumn), /unknown column/);
  const imported = parseTickTickApi(unknownColumn);
  assert.equal(imported.tasks[0].column_name, 'Tasks');
  assert.equal(imported.unsupported[0].path, '/tasks/0/columnId');
  await assert.rejects(listSyncTickTickColumns(credentials, project.id, async () => ({
    ...data, columns: [{ ...columns[0], projectId: 'another-project' }],
  })), /Invalid or repeated TickTick column/);
});

test('TickTick column hints follow duplicate titles and exclude the unassigned Tasks list', async () => {
  const { parseTickTickApi } = await import('../models/lib/ticktickApiFormat.js');
  const project = { id: 'release-project', name: 'Release project' };
  const columns = [{ id: 'first', name: 'Tasks' }, { id: 'second', name: 'Tasks' }];
  const tasks = ['second', 'first', null, 'missing'].map((columnId, index) => ({
    id: 'task-' + index, projectId: project.id, title: 'Release', columnId,
  }));
  const imported = parseTickTickApi({ project, columns, tasks });
  assert.deepEqual(imported.importStatusIds, { 'Tasks (2)': 'first', 'Tasks (3)': 'second' });
  assert.deepEqual(imported.tasks.map(task => imported.importStatusIds[task.column_name]),
    ['second', 'first', undefined, undefined]);
});

test('TickTick API import keeps completion without a due date', async () => {
  const { parseTickTickApi } = await import('../models/lib/ticktickApiFormat.js');
  const { planImportedTask } = await import('../models/lib/importedTaskPlan.js');
  const project = { id: 'release-project', name: 'Release project' };
  const makeTask = status => ({ id: 't1', projectId: project.id, title: 'Release', status });
  for (const [status, complete] of [[0, false], [2, true], [undefined, undefined]]) {
    const [task] = parseTickTickApi({ project, tasks: [makeTask(status)] }).tasks;
    const { card } = planImportedTask(task, { source: 'ticktickapi' });
    assert.equal(card.dueAt, undefined);
    assert.equal(card.dueComplete, complete);
  }
});

test('TickTick live check imports the parser with its on-disk capitalization', async () => {
  const fs = require('node:fs');
  const path = require('node:path');
  const script = path.join(__dirname, '../releases/live-tests/ticktickapi-import.mjs');
  const relativeParser = /import \{ parseTickTickApi \} from '([^']+)'/.exec(fs.readFileSync(script, 'utf8'))[1];
  const parser = path.resolve(path.dirname(script), relativeParser);
  assert.ok(fs.readdirSync(path.dirname(parser)).includes(path.basename(parser)));
  const { default: run } = await import('../releases/live-tests/ticktickapi-import.mjs');
  assert.equal(typeof run, 'function');
});

test('TickTick live check verifies undated completion in the selected column', async () => {
  const { default: run } = await import('../releases/live-tests/ticktickapi-import.mjs');
  const project = { id: 'list-1', name: 'Planning' };
  const columns = ['first', 'second', 'third'].map(id => ({ id, name: id }));
  const tasks = [...columns.map(({ id }) => ({
    id, projectId: project.id, title: id, columnId: id, status: 2,
  })), { id: 'unassigned', projectId: project.id, title: 'Unassigned' }];
  const env = {
    WEKAN_LIVE_TICKTICK_TOKEN: 'fixture', WEKAN_LIVE_TICKTICK_PROJECT: project.id,
    WEKAN_LIVE_TICKTICK_UNDATED_COMPLETED_TASK: 'third',
  };
  let reads = 0;
  let changed = false;
  const readRequest = async address => {
    if (new URL(address).pathname === '/open/v1/project') return [project];
    reads += 1;
    return { project, columns, tasks: tasks.map(task =>
      changed && reads === 3 && task.id === 'third' ? { ...task, status: 0 } : task) };
  };
  assert.equal(await run({ env, readRequest, log() {} }), 'passed');
  tasks.push({ ...tasks[0], id: 'cleared', columnId: null });
  assert.equal(await run({ env, readRequest, log() {} }), 'passed');
  reads = 0;
  changed = true;
  await assert.rejects(run({ env, readRequest, log() {} }), /import as completed without a due date/);
});

test('TickTick rejects malformed timed and all-day dates without treating them as clears', async () => {
  const { parseTickTickApi } = await import('../models/lib/ticktickApiFormat.js');
  const project = { id: 'list-1', name: 'Planning' };
  const task = { id: 'task-8', projectId: project.id, title: 'Release' };
  for (const isAllDay of [true, false]) {
    const { tasks: [parsed], unsupported } = parseTickTickApi({ project, tasks: [
      { ...task, isAllDay, startDate: '2028-02-29T24:00:00Z', dueDate: '2028-02-29garbage' },
    ] });
    assert.equal(parsed.startDate, undefined);
    assert.equal(parsed.dueDate, undefined);
    assert.deepEqual(unsupported.map(item => item.path), ['/tasks/0/startDate', '/tasks/0/dueDate']);
  }
  const { tasks: [valid] } = parseTickTickApi({ project, tasks: [
    { ...task, startDate: '2028-02-29T23:00:00-1200', dueDate: null },
  ] });
  assert.equal(valid.startDate, '2028-03-01T11:00:00.000Z');
  assert.equal(valid.dueDate, '');
});

test('TickTick completion Sync compares the current card and preserves unavailable values', async () => {
  const { readFileSync } = require('node:fs');
  const { parseTickTickApi } = await import('../models/lib/ticktickApiFormat.js');
  const { planListSyncReconcile } = await import('../models/lib/listSyncReconcile.js');
  const syncRunner = readFileSync(require.resolve('../server/listSync.js'), 'utf8');
  assert.match(syncRunner, /\[([^\]\n]*'ticktickapi'[^\]\n]*)\]\.includes\(source.type\) && source.fields\?\.includes\('dueComplete'\) \? \{ dueComplete: c.dueComplete \}/);
  const project = { id: 'list-1', name: 'Planning' };
  const task = { id: 'task-8', projectId: project.id, title: 'Release' };
  for (const [status, dueComplete, updates] of [
    [2, false, [{ cardId: 'local', changes: { dueComplete: true } }]],
    [2, true, []],
    [0, true, [{ cardId: 'local', changes: { dueComplete: false } }]],
    [undefined, true, []],
  ]) {
    const { tasks } = parseTickTickApi({ project, tasks: [{ ...task, status }] });
    const [external] = tasks;
    const existing = { ...external, _id: 'local', syncExternalId: task.id, dueComplete };
    assert.deepEqual(planListSyncReconcile({ externalTasks: tasks, existingCards: [existing] }), {
      toCreate: [], toArchive: [], toUpdate: updates,
    });
  }
});
