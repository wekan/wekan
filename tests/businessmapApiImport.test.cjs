'use strict';

const assert = require('node:assert/strict');
const { test } = require('node:test');
const { selectSyncTextFields } = require('../models/lib/listSyncTextMerge.js');

const url = 'https://work.kanbanize.com';
const credentials = { url, token: 'fixture' };
const board = { board_id: 12, name: 'Development', columns: { 3: { name: 'Review' } },
  lanes: { 5: { name: 'Engineering' } } };
const card = { card_id: 201, board_id: 12, column_id: 3, lane_id: 5, title: 'Review',
  section: 4, description: '<p>Review the change</p>', deadline: '2026-12-11T08:30:00+02:00' };
const page = (data, current_page = 1, all_pages = 1) =>
  ({ data: { pagination: { current_page, all_pages, results_per_page: 200 }, data } });

test('Businessmap API imports all active pages and List Sync uses stable card IDs', async () => {
  const client = await import('../models/lib/apiImport/businessmapapi.js');
  const { parseBusinessmapApi } = await import('../models/lib/businessmapApiFormat.js');
  const request = async (target, options) => {
    const endpoint = new URL(target);
    assert.equal(endpoint.origin, url);
    assert.deepEqual(options, { method: 'GET', headers: { apikey: 'fixture', Accept: 'application/json' } });
    if (endpoint.pathname === '/api/v2/boards') return { data: [board, { ...board, board_id: 15, is_archived: 1 }] };
    if (endpoint.pathname === '/api/v2/boards/12/currentStructure') return { data: board };
    assert.equal(endpoint.pathname, '/api/v2/cards');
    assert.equal(endpoint.searchParams.get('board_ids'), '12');
    assert.equal(endpoint.searchParams.get('state'), 'active');
    assert.ok(endpoint.searchParams.get('fields').split(',').includes('description'));
    return endpoint.searchParams.get('page') === '1'
      ? page(Array.from({ length: 200 }, (_, index) => ({ ...card, card_id: index + 1 })), 1, 2)
      : page([card, { ...card, card_id: 202, section: 3, deadline: null }], 2, 2);
  };
  assert.deepEqual(await client.list(credentials, request), [{ id: '12', name: 'Development' }]);
  const parsed = parseBusinessmapApi(await client.fetch(credentials, '12', request));
  assert.deepEqual(parsed.columns, [{ title: 'Review' }]);
  assert.deepEqual(parsed.swimlanes, [{ name: 'Engineering' }]);
  assert.equal(parsed.tasks.length, 202);
  const [last, reopened] = parsed.tasks.slice(-2);
  assert.deepEqual(last, { externalId: '201', ref: '201', title: 'Review', column_name: 'Review',
    swimlane_name: 'Engineering', description: 'Review the change', date_due: card.deadline,
    dueDate: card.deadline, due_complete: true, dueComplete: true });
  assert.equal(reopened.dueComplete, false);
  assert.equal(reopened.dueDate, '');
  const [titleOnly] = selectSyncTextFields([last], ['title']);
  assert.equal(titleOnly.externalId, '201');
  assert.equal(titleOnly.title, 'Review');
  assert.equal(titleOnly.description, undefined);
  assert.equal(titleOnly.dueDate, undefined);
  assert.equal(titleOnly.dueComplete, undefined);
});

test('Businessmap API rejects unexpected board IDs and malformed page snapshots', async () => {
  const client = await import('../models/lib/apiImport/businessmapapi.js');
  await assert.rejects(client.list({ ...credentials, url: url + '.example' }, () => assert.fail()), /address/);
  const fetchWith = response => client.fetch(credentials, '12', async target =>
    new URL(target).pathname.endsWith('/currentStructure') ? { data: board } : response);
  await assert.rejects(fetchWith(page([{ ...card, board_id: 14 }])), /invalid or repeated/i);
  await assert.rejects(fetchWith(page([card, card])), /invalid or repeated/i);
  await assert.rejects(fetchWith(page([card], 1, 2)), /pagination/);
  assert.deepEqual((await fetchWith(page([], 1, 0))).tasks, []);
});
