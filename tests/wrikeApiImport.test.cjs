'use strict';

const assert = require('node:assert/strict');
const { test } = require('node:test');

const credentials = { url: 'https://app-eu.wrike.com', token: 'fixture' };
const folder = { id: 'Folder1', title: 'Release project' };
const first = { id: 'Task1', title: 'Prepare release', status: 'Active', description: '<b>Plan</b>',
  dates: { type: 'Planned', start: '2026-12-01T22:00:00', due: '2026-12-03T22:00:00' }, superTaskIds: [] };
const second = { id: 'Task2', title: 'Publish', status: 'Completed', superTaskIds: ['Task1'], dates: { type: 'Backlog' } };

test('reads paginated Wrike folders and tasks with stable IDs and selected fields', async () => {
  const { fetch, list } = await import('../models/lib/apiImport/wrikeapi.js');
  const { parseWrikeApi } = await import('../models/lib/wrikeApiFormat.js');
  const request = async (target, options) => {
    const url = new URL(target);
    assert.equal(url.origin, credentials.url);
    assert.equal(options.headers.Authorization, 'Bearer fixture');
    const page = url.searchParams.get('nextPageToken');
    if (url.pathname === '/api/v4/folders') {
      assert.equal(url.searchParams.get('descendants'), 'false');
      return { kind: 'folders', data: page ? [{ id: 'Folder2', title: 'Recycle', scope: 'Rb' }] : [folder],
        ...(page ? {} : { nextPageToken: 'folder page' }) };
    }
    if (url.pathname === '/api/v4/folders/Folder1') return { kind: 'folders', data: [folder] };
    assert.equal(url.pathname, '/api/v4/folders/Folder1/tasks');
    assert.equal(url.searchParams.get('subTasks'), 'true');
    assert.deepEqual(JSON.parse(url.searchParams.get('fields')), ['description', 'superTaskIds']);
    return { kind: 'tasks', data: page ? [second] : [first], ...(page ? {} : { nextPageToken: 'task page' }) };
  };
  assert.deepEqual(await list(credentials, request), [{ id: folder.id, name: folder.title }]);
  const { tasks } = parseWrikeApi(await fetch(credentials, folder.id, request, ['description', 'subtasks']));
  assert.deepEqual(tasks.map(task => [task.externalId, task.parent_ref, task.startDate, task.dueDate, task.dueComplete]),
    [['Task1', null, '2026-12-01', '2026-12-03', false], ['Task2', 'Task1', '', '', true]]);
  assert.equal(tasks[0].description, 'Plan');
});

test('rejects duplicate Wrike records, a repeated cursor and a dot-segment project ID', async () => {
  const { fetch } = await import('../models/lib/apiImport/wrikeapi.js');
  await assert.rejects(() => fetch(credentials, '..', () => assert.fail('Unexpected request')), /Choose a Wrike folder/);
  for (const [id, error] of [['Task1', /repeated Wrike record/], ['Task2', /pagination/]]) {
    await assert.rejects(() => fetch(credentials, folder.id, async target => {
      const url = new URL(target);
      if (url.pathname.endsWith('/Folder1')) return { kind: 'folders', data: [folder] };
      return { kind: 'tasks', nextPageToken: 'again', data: [{ id: url.searchParams.has('nextPageToken') ? id : 'Task1' }] };
    }), error);
  }
});

test('requests child IDs in Wrike Sync snapshots even when the subtask field is off', async () => {
  const { fetch, fetchForSync } = await import('../models/lib/apiImport/wrikeapi.js');
  const read = expected => async target => {
    const url = new URL(target);
    if (url.pathname.endsWith('/Folder1')) return { kind: 'folders', data: [folder] };
    assert.equal(url.searchParams.get('subTasks'), String(expected));
    assert.equal(JSON.parse(url.searchParams.get('fields')).includes('superTaskIds'), expected);
    return { kind: 'tasks', data: [] };
  };
  await fetch(credentials, folder.id, read(false), ['title']);
  await fetchForSync(credentials, folder.id, read(true), ['title']);
});

test('Wrike resolves only requested responsible people using their task account profiles', async () => {
  const { fetchForSync } = await import('../models/lib/apiImport/wrikeapi.js');
  const requested = [];
  const task = { ...first, accountId: 'Account1', responsibleIds: ['Contact1', 'Contact2', 'Contact3'] };
  const request = async address => {
    const { pathname, searchParams } = new URL(address);
    if (pathname === '/api/v4/folders/Folder1') return { kind: 'folders', data: [folder] };
    if (pathname === '/api/v4/folders/Folder1/tasks') {
      requested.push(JSON.parse(searchParams.get('fields')));
      return { kind: 'tasks', data: [task, { ...second, responsibleIds: [] }, { ...second, id: 'Task3' }] };
    }
    assert.equal(pathname, '/api/v4/contacts/Contact1,Contact2,Contact3');
    return { kind: 'contacts', data: [
      { id: 'Contact1', type: 'Person', profiles: [
        { accountId: 'Other', email: 'other@example.test' },
        { accountId: 'Account1', email: 'member@example.test' },
      ] },
      { id: 'Contact2', type: 'Person', profiles: [{ accountId: 'Other', email: 'wrong@example.test' }] },
    ] };
  };
  const plain = await fetchForSync(credentials, 'Folder1', request, ['title']);
  assert.equal(plain.memberSnapshots, undefined);
  const selected = await fetchForSync(credentials, 'Folder1', request, ['title', 'wrikePeople']);
  assert.deepEqual(requested, [['superTaskIds'], ['superTaskIds', 'responsibleIds']]);
  assert.deepEqual(selected.memberSnapshots, new Map([
    ['Task1', { emails: ['member@example.test'], complete: false }],
    ['Task2', { emails: [], complete: true }],
  ]));
});

test('Wrike maps custom workflow statuses and validates the paginated results', async () => {
  const { fetchForSync, listSyncWrikeStatuses } = await import('../models/lib/apiImport/wrikeapi.js');
  const review = 'AAAAAAAAAAAAAAAA';
  const spaceStatus = 'BBBBBBBBBBBBBBBB';
  const task = { ...first, customStatusId: review };
  const observed = { ...second, customStatusId: spaceStatus };
  let wrongStatus = false;
  const request = async address => {
    const url = new URL(address);
    if (url.pathname.endsWith('/folders/Folder1')) return { kind: 'folders', data: [folder] };
    if (url.pathname.endsWith('/workflows')) return { kind: 'workflows', data: [
      { name: 'Release workflow', customStatuses: [{ id: review, name: 'Review' }] },
    ] };
    assert.ok(url.pathname.endsWith('/folders/Folder1/tasks'));
    const filter = url.searchParams.get('customStatuses');
    if (!filter) {
      assert.equal(url.searchParams.get('descendants'), 'true');
      return url.searchParams.get('nextPageToken') === 'observed'
        ? { kind: 'tasks', data: [observed] }
        : { kind: 'tasks', data: [task], nextPageToken: 'observed' };
    }
    const [status] = JSON.parse(filter);
    assert.ok([review, spaceStatus].includes(status));
    if (url.searchParams.get('nextPageToken') === 'next') {
      return { kind: 'tasks', data: [{ ...second, customStatusId: wrongStatus ? 'CCCCCCCCCCCCCCCC' : status }] };
    }
    return { kind: 'tasks', data: [{ ...task, customStatusId: status }], nextPageToken: 'next' };
  };
  assert.deepEqual(await listSyncWrikeStatuses(credentials, 'Folder1', request),
    [
      { id: 'Folder1/' + review, name: 'Release workflow · Review' },
      { id: 'Folder1/' + spaceStatus, name: 'Completed (' + spaceStatus + ')' },
    ]);
  assert.deepEqual((await fetchForSync(credentials, 'Folder1/' + review, request)).tasks.map(row => row.id), ['Task1', 'Task2']);
  assert.equal((await fetchForSync(credentials, 'Folder1/' + spaceStatus, request)).tasks.length, 2);
  assert.equal((await fetchForSync(credentials, 'Folder1', request)).tasks.length, 2);
  wrongStatus = true;
  await assert.rejects(() => fetchForSync(credentials, 'Folder1/' + review, request), /outside the selected status/);
});

test('Wrike imports separate custom statuses and leave ambiguous tasks in the standard list', async () => {
  const { parseWrikeApi } = await import('../models/lib/wrikeApiFormat.js');
  const { plannedApiImportSource } = require('../models/lib/listSyncSourceIdentity');
  const source = (key, url = credentials.url) => plannedApiImportSource('wrikeapi', url, key);
  assert.deepEqual(source(folder.id), { type: 'wrikeapi', url: credentials.url, projectKey: folder.id });
  for (const key of ['Folder1/AAAAAAAAAAAAAAAA', '..', 'Folder1 ', 7]) assert.equal(source(key), undefined);
  assert.equal(source(folder.id, credentials.url + '?query'), undefined);
  const a = 'AAAAAAAAAAAAAAAA';
  const b = 'BBBBBBBBBBBBBBBB';
  const parse = tasks => parseWrikeApi({ folder: { id: folder.id, name: folder.title }, tasks });
  const active = { ...first, customStatusId: a };
  const reviewed = { ...second, status: 'Active', customStatusId: b };
  assert.deepEqual(parse([active]).importStatusIds, { Active: a });
  const mixed = parse([active, reviewed, { ...first, id: 'Task3', customStatusId: 'invalid' }]);
  assert.deepEqual(mixed.tasks.map(task => task.column_name), ['Active (' + a + ')', 'Active (' + b + ')', 'Active']);
  assert.deepEqual(mixed.importStatusIds, { ['Active (' + a + ')']: a, ['Active (' + b + ')']: b });
  assert.equal(mixed.tasks[1].parent_ref, first.id);
  assert.deepEqual(parse([active, { ...second, customStatusId: a }]).importStatusIds, {});
});
