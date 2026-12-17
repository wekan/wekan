'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');

test('Asana lists projects and imports each page into the selected project sections', async () => {
  const { list, fetch, fetchForSync } = await import('../models/lib/apiImport/asana.js');
  const { parseAsana } = await import('../models/lib/externalParsers.js');
  const credentials = { token: 'asana-test-token' };
  const detailRequests = [];
  const request = async (url, { headers }) => {
    const { origin, searchParams, pathname } = new URL(url);
    assert.equal(origin, 'https://app.asana.com');
    assert.equal(headers.Authorization, 'Bearer asana-test-token');
    assert.ok(!url.includes(credentials.token));
    if (pathname.endsWith('/workspaces')) return { data: [{ gid: '10' }], next_page: null };
    if (pathname.endsWith('/projects')) {
      assert.equal(searchParams.get('workspace'), '10');
      return { data: [{ gid: '20', name: 'Pumps' }], next_page: null };
    }
    if (pathname.endsWith('/projects/20')) return { data: { gid: '20', name: 'Pumps' } };
    if (pathname.endsWith('/stories')) {
      detailRequests.push(pathname);
      assert.equal(searchParams.get('resource_subtype'), 'comment_added');
      return { data: [
        { gid: '31', comment_gid: '41', anchor_gid: '21', resource_subtype: 'comment_added', text: 'Ready' },
        { gid: '32', comment_gid: '42', anchor_gid: '41', resource_subtype: 'comment_added', text: 'Thanks' },
      ], next_page: null };
    }
    if (pathname.endsWith('/attachments')) {
      detailRequests.push(pathname);
      assert.ok(['21', '22'].includes(searchParams.get('parent')));
      return { data: [{ gid: '51', host: 'asana', name: 'report.txt' }], next_page: null };
    }
    assert.equal(pathname, '/api/1.0/projects/20/tasks');
    assert.equal(searchParams.get('limit'), '100');
    if (searchParams.get('offset') === 'page-two') return { data: [{ gid: '22', name: 'Valve', num_subtasks: 0 }], next_page: null };
    return {
      data: [{ gid: '21', name: 'Pump', num_subtasks: 0, notes: 'Inspect', memberships: [
        { project: { gid: '99' }, section: { name: 'Elsewhere' } },
        { project: { gid: '20' }, section: { name: 'Inspection' } },
      ] }],
      next_page: { offset: 'page-two', uri: 'https://other.example' },
    };
  };
  assert.deepEqual(await list(credentials, request), [{ id: '20', name: 'Pumps' }]);
  const result = parseAsana(await fetch(credentials, '20', request));
  assert.equal(result.board.name, 'Pumps');
  assert.deepEqual(result.tasks.map(task => task.externalId), ['21', '22']);
  assert.equal(result.tasks[0].column_name, 'Inspection');
  assert.equal(result.tasks[0].description, 'Inspect');
  assert.deepEqual(result.tasks[0].attachments, [{ name: 'report.txt', asanaGid: '51' }]);
  assert.equal(result.tasks[0].comments[0].ref, '41');
  assert.equal(result.tasks[0].comments[1].reply_to, '41');
  assert.equal(detailRequests.length, 4);
  await fetchForSync(credentials, '20', request);
  assert.equal(detailRequests.length, 4, 'List Sync does not fetch task details');
  await fetch(credentials, '20', request, ['description']);
  assert.equal(detailRequests.length, 4, 'excluded import sections are not requested');
  await assert.rejects(fetch(credentials, '../20', request), /Invalid Asana project ID/);
  await assert.rejects(list(credentials,
    async () => ({ data: [], next_page: { offset: 'unchanged' } })), /pagination did not finish/);
});

test('Asana traverses nested subtasks and keeps project-listed children only once', async () => {
  const { fetch, fetchForSync } = await import('../models/lib/apiImport/asana.js');
  const { parseAsana } = await import('../models/lib/externalParsers.js');
  const paths = [];
  const request = async url => {
    const { pathname, searchParams } = new URL(url);
    paths.push(pathname);
    if (pathname.endsWith('/projects/20')) return { data: { gid: '20', name: 'Pumps' } };
    assert.match(searchParams.get('opt_fields'), /num_subtasks/);
    const root = { gid: '21', name: 'Pump', num_subtasks: 1 };
    const child = { gid: '22', name: 'Valve', num_subtasks: 1, parent: { gid: '21' } };
    const grandchild = { gid: '23', name: 'Seal', num_subtasks: 0 };
    const collections = {
      '/api/1.0/projects/20/tasks': [root, child],
      '/api/1.0/tasks/21/subtasks': [child],
      '/api/1.0/tasks/22/subtasks': [grandchild],
    };
    assert.ok(collections[pathname], pathname);
    return { data: collections[pathname], next_page: null };
  };
  const imported = parseAsana(await fetch({ token: 'test' }, '20', request, ['subtasks']));
  assert.deepEqual(imported.tasks.map(task => [task.ref, task.parent_ref]), [
    ['21', undefined], ['22', '21'], ['23', '22'],
  ]);
  assert.deepEqual(paths.slice(-2), ['/api/1.0/tasks/21/subtasks', '/api/1.0/tasks/22/subtasks']);
  const synced = parseAsana(await fetchForSync({ token: 'test' }, '20', request, ['subtasks']));
  assert.deepEqual(synced.tasks.map(task => [task.ref, task.parent_ref]),
    imported.tasks.map(task => [task.ref, task.parent_ref]));
  const inconsistent = async url => {
    const result = await request(url);
    if (new URL(url).pathname.endsWith('/tasks/22/subtasks')) {
      result.data[0].parent = { gid: '99' };
    }
    return result;
  };
  await assert.rejects(fetch({ token: 'test' }, '20', inconsistent, ['subtasks']), /inconsistent subtask hierarchy/);
  const conflictingDuplicate = async url => {
    const result = await request(url);
    if (new URL(url).pathname.endsWith('/tasks/21/subtasks')) {
      result.data[0].parent = { gid: '99' };
    }
    return result;
  };
  await assert.rejects(fetch({ token: 'test' }, '20', conflictingDuplicate, ['subtasks']), /inconsistent subtask hierarchy/);

  const cyclic = async url => {
    const { pathname } = new URL(url);
    if (pathname.endsWith('/tasks/23/subtasks')) {
      return { data: [{ gid: '21', name: 'Pump' }], next_page: null };
    }
    const result = await request(url);
    if (pathname.endsWith('/tasks/22/subtasks')) result.data[0].num_subtasks = 1;
    return result;
  };
  await assert.rejects(fetch({ token: 'test' }, '20', cyclic, ['subtasks']), /cyclic subtask hierarchy/);
});

test('Asana Sync supports UTC times, date-only values and partially omitted date fields', () => {
  const { addAsanaSyncDates } = require('../models/lib/listSyncIssueDueDates');
  const tasks = [{ externalId: '21' }];
  const fields = ['startDate', 'dueDate'];
  const raw = { data: [{ gid: '21', start_on: '2028-02-29', due_at: '2028-02-29T14:25:00+00:00' }] };
  assert.deepEqual(addAsanaSyncDates(raw, tasks, fields),
    [{ externalId: '21', startDate: '2028-02-29T00:00:00.000Z', dueDate: '2028-02-29T14:25:00.000Z' }]);
  Object.assign(raw.data[0], { start_on: null, due_at: null, due_on: null });
  assert.deepEqual(addAsanaSyncDates(raw, tasks, fields), [{ externalId: '21', dueDate: '' }]);
  raw.data[0].due_at = '2028-02-30T14:25:00Z';
  assert.throws(() => addAsanaSyncDates(raw, tasks, fields), /invalid due date/);
});

test('Asana requests assignee email only when member Sync is selected', async () => {
  const { fetchForSync } = await import('../models/lib/apiImport/asana.js');
  const fieldLists = [];
  const request = async address => {
    const { pathname, searchParams } = new URL(address);
    if (pathname.endsWith('/projects/20')) return { data: { gid: '20', name: 'Pumps' } };
    fieldLists.push(searchParams.get('opt_fields').split(','));
    return { data: [{ gid: '21', name: 'Pump', assignee: { email: 'member@example.test' } }], next_page: null };
  };
  await fetchForSync({ token: 'fixture' }, '20', request, ['title']);
  const result = await fetchForSync({ token: 'fixture' }, '20', request, ['title', 'asanaPeople']);
  assert.ok(!fieldLists[0].includes('assignee.email'));
  assert.ok(fieldLists[1].includes('assignee.email'));
  assert.equal(result.data[0].assignee.email, 'member@example.test');
});

test('Asana section Sync follows selected-project memberships and keeps nested tasks', async () => {
  const { fetchForSync, listSyncAsanaSections } = await import('../models/lib/apiImport/asana.js');
  const { parseAsana } = await import('../models/lib/externalParsers.js');
  const credentials = { token: 'fixture' };
  const membership = (project, section) => ({ project: { gid: project }, section: { gid: section, name: 'Review' } });
  const task = { gid: '21', name: 'Selected', memberships: [membership('20', '81')], num_subtasks: 2 };
  const other = { gid: '22', name: 'Other', memberships: [membership('20', '82'), membership('19', '81')], num_subtasks: 0 };
  const inherited = { gid: '23', name: 'Nested', memberships: [], num_subtasks: 0 };
  const page = data => ({ data, next_page: null });
  let childMemberships = [];
  const request = async address => {
    const url = new URL(address);
    if (url.pathname.endsWith('/projects/20')) return { data: { gid: '20', name: 'Project' } };
    if (url.pathname.endsWith('/projects/20/sections')) return page([
      { gid: '81', name: 'Review' }, { gid: '82', name: 'Review' },
    ]);
    if (url.pathname.endsWith('/tasks/21/subtasks')) return page([{ ...inherited }, { ...other, memberships: childMemberships }]);
    assert.ok(url.pathname.endsWith('/projects/20/tasks'));
    return page([{ ...task }, { ...other }]);
  };
  assert.deepEqual(await listSyncAsanaSections(credentials, '20', request),
    [{ id: '20/81', name: 'Review (81)' }, { id: '20/82', name: 'Review (82)' }, { id: '20/~', name: 'section=null' }]);
  assert.deepEqual((await fetchForSync(credentials, '20/81', request, ['subtasks'])).data.map(row => row.gid), ['21', '23']);
  assert.deepEqual((await fetchForSync(credentials, '20/82', request)).data.map(row => row.gid), ['22']);
  const nested = parseAsana(await fetchForSync(credentials, '20', request, ['subtasks']));
  assert.deepEqual(nested.tasks.map(task => [task.externalId, nested.importStatusIds[task.column_name]]),
    [['21', '81'], ['22', '82'], ['23', '81']]);
  const whole = await fetchForSync(credentials, '20', request);
  assert.deepEqual(parseAsana(whole).tasks.map(task => task.column_name), ['Review (81)', 'Review (82)']);
  await assert.rejects(() => fetchForSync(credentials, '20/89', request), /did not confirm the selected section/);
  childMemberships = [membership('20', '81')];
  await assert.rejects(() => fetchForSync(credentials, '20/81', request, ['subtasks']), /inconsistent section memberships/);
  task.memberships = [membership('20', '81'), membership('20', '82')];
  await assert.rejects(() => fetchForSync(credentials, '20/81', request), /multiple memberships/);
});

test('Asana import follows the nearest membership in the selected project, independent of task order', async () => {
  const { parseAsana } = await import('../models/lib/externalParsers.js');
  const { plannedApiImportSource } = require('../models/lib/listSyncSourceIdentity.js');
  const parse = data => parseAsana({ project: { gid: '20', name: 'Selected' }, data });
  const membership = (project, gid, name) => ({ project: { gid: project }, section: { gid, name } });
  const ready = membership('20', '81', 'Ready');
  const other = membership('19', '82', 'Elsewhere');
  const child = (gid, parent, ...memberships) => ({ gid, name: gid, parent: { gid: parent }, memberships });
  const root = { gid: '1', name: 'Parent', memberships: [other, ready] };
  const imported = parse([child('3', '2'), child('2', '1', other), root,
    child('4', '1', other, membership('20', '83', 'Review')),
    child('5', '1', { project: { gid: '20' }, section: null }),
    child('6', '7'), child('7', '6'), child('8', '99', other)]);
  assert.deepEqual(imported.tasks.map(task => task.column_name),
    ['Ready', 'Ready', 'Ready', 'Review', 'In Progress', 'In Progress', 'In Progress', 'In Progress']);
  assert.deepEqual(imported.importStatusIds, { Ready: '81', Review: '83' });
  assert.deepEqual(parse([root, child('4', '1', membership('20', '84', 'Ready'))]).importStatusIds, {});
  assert.deepEqual(parse([child('2', '1', ready, ready), child('3', '2')]).importStatusIds, {});
  const source = plannedApiImportSource('asana', 'https://other.example.test', '20');
  assert.equal(source.url, 'https://app.asana.com');
  assert.equal(source.projectKey, '20');
  assert.equal(plannedApiImportSource('asana', undefined, '20/81'), undefined);
});

test('Asana unsectioned Sync requires explicit null in the selected project and follows inherited subtasks', async () => {
  const { fetchForSync, listSyncAsanaSections } = await import('../models/lib/apiImport/asana.js');
  const { parseAsana } = await import('../models/lib/externalParsers.js');
  const { normalizeSyncSource, mappedListSourceKeyPattern, syncSourceKey } = require('../models/lib/listSyncSourceIdentity.js');
  const key = projectKey => syncSourceKey(normalizeSyncSource({ type: 'asana', projectKey }));
  assert.match(key('20/~'), new RegExp(mappedListSourceKeyPattern(key('20/81'))));
  assert.match(key('20/81'), new RegExp(mappedListSourceKeyPattern(key('20/~'))));
  assert.doesNotMatch(key('19/81'), new RegExp(mappedListSourceKeyPattern(key('20/~'))));
  assert.throws(() => key('20/~~'));
  const empty = { project: { gid: '20' }, section: null };
  const elsewhere = { project: { gid: '19' }, section: null };
  const assigned = { project: { gid: '20' }, section: { gid: '81', name: 'Review' } };
  const missing = { project: { gid: '20' } };
  const task = (gid, ...memberships) => ({ gid, name: gid, memberships, num_subtasks: 0 });
  const root = { ...task('1', elsewhere, empty), num_subtasks: 3 };
  const page = data => ({ data: structuredClone(data), next_page: null });
  const credentials = { token: 'fixture' };
  const request = async address => {
    const { pathname, searchParams } = new URL(address);
    if (pathname.endsWith('/projects/20')) return { data: { gid: '20', name: 'Project' } };
    if (pathname.endsWith('/sections')) return page([{ gid: '81', name: 'section=null' }]);
    if (pathname.endsWith('/tasks/1/subtasks')) return page([task('6', elsewhere), task('7', assigned), task('8', missing)]);
    assert.ok(pathname.endsWith('/projects/20/tasks'));
    return searchParams.has('offset') ? page([root]) : {
      data: [task('2', missing), task('3', elsewhere), task('4', elsewhere, assigned),
        task('5', { ...empty, section: { gid: '~' } })], next_page: { offset: 'next' },
    };
  };
  assert.deepEqual(await listSyncAsanaSections(credentials, '20', request), [
    { id: '20/81', name: 'section=null (81)' }, { id: '20/~', name: 'section=null (~)' },
  ]);
  const result = await fetchForSync(credentials, '20/~', request, ['subtasks']);
  assert.deepEqual(result.data.map(row => row.gid), ['1', '6']);
  assert.deepEqual(parseAsana(result).importStatusIds, { 'In Progress': '~' });
  const hints = extra => parseAsana({ project: result.project, data: [...result.data, extra] }).importStatusIds;
  assert.deepEqual(hints(task('9', missing)), {});
  assert.deepEqual(hints({ ...task('9', empty), completed: true }), {});
  assert.deepEqual(hints(task('9', assigned)), { 'In Progress': '~', Review: '81' });
});
