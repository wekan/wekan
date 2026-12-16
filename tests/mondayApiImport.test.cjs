'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');

const credential = { token: 'fixture' };
const board = { id: '90', name: 'Release project', groups: [{ id: 'todo', title: 'To do' }], columns: [
  { id: 'due', title: 'Due Date', type: 'date' }, { id: 'status', title: 'Status', type: 'status' },
] };
const item = { id: '901', name: 'Prepare release', group: { id: 'todo' },
  column_values: [{ id: 'due', date: '2026-12-03' }, { id: 'status', is_done: true }],
  subitems: [{ id: '902', name: 'Publish', parent_item: { id: '901' } }],
};

test('reads the selected board and cursors using versioned read-only requests', async () => {
  const { fetch, list } = await import('../models/lib/apiImport/mondayapi.js');
  const { parseMondayApi } = await import('../models/lib/mondayApiFormat.js');
  const request = async (url, opts) => {
    assert.equal(url, 'https://api.monday.com/v2');
    assert.equal(opts.headers.Authorization, 'fixture');
    assert.equal(opts.headers['API-Version'], '2026-10');
    assert.equal(opts.method, 'POST');
    assert.match(opts.body.query, /^query /);
    if (opts.body.query.includes('WeKanBoards')) return { data: { boards: [board] } };
    if (opts.body.query.includes('WeKanBoard(')) {
      assert.deepEqual(opts.body.variables.ids, ['90']);
      return { data: { boards: [{ ...board, items_page: { cursor: 'opaque', items: [item] } }] } };
    }
    assert.equal(opts.body.variables.cursor, 'opaque');
    return { data: { next_items_page: { cursor: null,
      items: [{ id: '903', name: 'Follow up', group: { id: 'todo' }, column_values: [{ id: 'due', date: null }] }],
    } } };
  };
  assert.deepEqual(await list(credential, request), [{ id: '90', name: 'Release project' }]);
  const result = parseMondayApi(await fetch(credential, '90', request));
  assert.deepEqual(result.tasks.map(task => [task.externalId, task.parent_ref, task.dueDate, task.dueComplete]), [
    ['901', null, '2026-12-03', true], ['902', '901', undefined, undefined], ['903', undefined, '', undefined],
  ]);
});

test('rejects GraphQL partial errors and repeated items before a snapshot can be used', async () => {
  const { fetch } = await import('../models/lib/apiImport/mondayapi.js');
  await assert.rejects(() => fetch(credential, '90', async () => ({ data: { boards: [board] }, errors: [{ message: 'partial' }] })),
    /complete API response/);
  await assert.rejects(() => fetch(credential, '90', async (url, { body }) => body.variables.ids
    ? { data: { boards: [{ ...board, items_page: { cursor: 'next', items: [item] } }] } }
    : { data: { next_items_page: { cursor: null, items: [item] } } }), /repeated monday\.com item/);
});

test('keeps subitem IDs in Sync snapshots even when the subtask field is off', async () => {
  const { fetch, fetchForSync } = await import('../models/lib/apiImport/mondayapi.js');
  const read = expected => async (url, opts) => {
    assert.equal(opts.body.query.includes('subitems {'), expected);
    return { data: { boards: [{ ...board, items_page: { cursor: null, items: [] } }] } };
  };
  await fetch(credential, '90', read(false), ['title']);
  await fetchForSync(credential, '90', read(true), ['title']);
});

test('monday.com resolves People columns across item pages and subitems without expanding teams', async () => {
  const { fetchForSync } = await import('../models/lib/apiImport/mondayapi.js');
  const owner = { id: 'owner', title: 'Owner', type: 'people' };
  const reviewer = { id: 'reviewer', title: 'Reviewer', type: 'people' };
  const known = { id: '20', kind: 'person' };
  const userQueries = [];
  const request = async (_address, { body }) => {
    if (body.query.includes('WeKanAssignees')) {
      userQueries.push(body.variables);
      return { data: { users: [{ id: '20', email: 'member@example.test' }] } };
    }
    assert.match(body.query, /subitems \{ .*board \{ columns \{ id type \} \}.*PeopleValue/);
    const values = (...persons_and_teams) => [{ id: 'owner', persons_and_teams }];
    if (body.query.includes('WeKanBoard(')) return { data: { boards: [{
      ...board, columns: [owner, reviewer], items_page: { cursor: 'next', items: [{ ...item,
        column_values: values(known, { id: '25', kind: 'team' }),
        subitems: [{ ...item.subitems[0], board: { columns: [owner] }, column_values: values(known) }],
      }] },
    }] } };
    return { data: { next_items_page: { cursor: null, items: [{ ...item, id: '903', subitems: [],
      column_values: [...values({ id: '21', kind: 'person' }), { id: 'reviewer', persons_and_teams: [] }],
    }, { ...item, id: '904', subitems: [], column_values: [...values(), { id: 'reviewer', persons_and_teams: [] }] }] } } };
  };
  const result = await fetchForSync(credential, '90', request, ['title', 'mondayPeople']);
  assert.deepEqual(userQueries, [{ ids: ['20', '21'], limit: 2 }]);
  assert.deepEqual(result.memberSnapshots, new Map([
    ['901', { emails: ['member@example.test'], complete: false }],
    ['902', { emails: ['member@example.test'], complete: true }],
    ['903', { emails: [], complete: false }],
    ['904', { emails: [], complete: true }],
  ]));
});

test('monday.com Board Sync scopes group pages by ID and retains subitems', async () => {
  const { fetchForSync, listSyncMondayGroups } = await import('../models/lib/apiImport/mondayapi.js');
  const { parseMondayApi } = await import('../models/lib/mondayApiFormat.js');
  const moved = { ...item, id: '903', group: { id: 'next' }, subitems: [] };
  const groups = [...board.groups, { id: 'next', title: 'To do' }, { id: 'old', title: 'Old', archived: true }];
  const request = async (_url, { body }) => {
    if (body.query.includes('WeKanGroups')) {
      assert.deepEqual(body.variables.ids, ['90']);
      return { data: { boards: [{ ...board, groups }] } };
    }
    if (body.query.includes('WeKanNextItems')) {
      assert.equal(body.variables.cursor, 'group-next');
      return { data: { next_items_page: { cursor: null, items: [moved] } } };
    }
    if (body.variables.group) {
      assert.match(body.query, /selectedGroups: groups\(ids: \[\$group\]\)/);
      const group = groups.find(group => group.id === body.variables.group);
      const selectedGroups = group ? [{ ...group, items_page: { cursor: 'group-next', items: [item] } }] : [];
      return { data: { boards: [{ ...board, groups, selectedGroups }] } };
    }
    return { data: { boards: [{ ...board, groups, items_page: { cursor: null, items: [item, moved] } }] } };
  };
  assert.deepEqual(await listSyncMondayGroups(credential, '90', request),
    [{ id: '90/todo', name: 'To do (todo)' }, { id: '90/next', name: 'To do (next)' }]);
  const result = await fetchForSync(credential, '90/todo', request);
  assert.deepEqual(result.items.map(row => row.id), ['901']);
  assert.equal(result.items[0].subitems[0].id, '902');
  const whole = await fetchForSync(credential, '90', request);
  const imported = parseMondayApi(whole);
  assert.deepEqual(imported.importStatusIds, { 'To do (todo)': 'todo', 'To do (next)': 'next' });
  assert.deepEqual(imported.tasks.map(task => imported.importStatusIds[task.column_name]), ['todo', 'todo', 'next']);
  const inactive = [{ id: 'gone', title: 'Deleted', deleted: true }, { id: 'bad/id', title: 'Invalid' }];
  assert.deepEqual(parseMondayApi({ board: { ...board, groups: inactive }, items: [] }).importStatusIds, {});
  const { plannedApiImportSource } = require('../models/lib/listSyncSourceIdentity.js');
  const source = plannedApiImportSource('mondayapi', 'https://other.example.test', '90');
  assert.equal(source.url, 'https://api.monday.com');
  assert.equal(source.projectKey, '90');
  for (const invalid of ['90/next', '0', 'abc', null]) {
    assert.equal(plannedApiImportSource('mondayapi', undefined, invalid), undefined);
  }
  assert.deepEqual(imported.tasks.map(task => [task.externalId, task.column_name]),
    [['901', 'To do (todo)'], ['902', 'To do (todo)'], ['903', 'To do (next)']]);
  await assert.rejects(() => fetchForSync(credential, '90/missing', request), /did not confirm the selected active group/);
  await assert.rejects(() => fetchForSync(credential, '90/old', request), /did not confirm the selected active group/);
});
