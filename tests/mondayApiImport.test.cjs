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
