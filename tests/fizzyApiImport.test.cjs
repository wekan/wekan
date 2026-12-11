'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');

const credentials = { url: 'https://fizzy.example.test/42/', token: 'fixture' };
const board = { id: 'board1', name: 'Fizzy board' };
const columns = [{ id: 'qa', name: 'QA' }, { id: 'shipped', name: 'Shipped' }];
const origin = new URL(credentials.url).origin;

function requestFixture(changeNext = url => url.href) {
  const calls = [];
  const request = async (target, options) => {
    const url = new URL(target);
    calls.push(url);
    assert.equal(url.origin, origin);
    assert.equal(options.headers.Authorization, 'Bearer fixture');
    assert.equal(options.method, 'GET');
    if (url.pathname === '/42/boards') return { data: [board] };
    if (url.pathname === '/42/boards/board1') return board;
    if (url.pathname === '/42/boards/board1/columns') return { data: columns };
    assert.equal(url.pathname, '/42/cards');
    assert.deepEqual(url.searchParams.getAll('board_ids[]'), ['board1']);
    const state = url.searchParams.get('indexed_by');
    if (state === 'all' && !url.searchParams.has('page')) {
      const next = new URL(url);
      next.searchParams.set('page', '2');
      return { data: [{ id: 'cardA', title: 'Review', board, column: columns[0], description: '<b>**literal**</b>',
        tags: ['needs QA'], closed: false, created_at: '2026-10-01T10:00:00Z' }],
        link: `<${changeNext(next)}>; rel="next"` };
    }
    const card = state === 'all' ? { id: 'cardB', title: 'Write', board } :
      state === 'closed' ? { id: 'cardC', title: 'Ship', board, closed: true, column: columns[0] } :
        { id: 'cardD', title: 'Defer', board, postponed: true, closed: false };
    return { data: [card] };
  };
  return { request, calls };
}

test('Fizzy imports all visible card states and uses stable card IDs', async () => {
  const provider = await import('../models/lib/apiImport/fizzyapi.js');
  const { parseFizzyApi } = await import('../models/lib/fizzyApiFormat.js');
  const { request } = requestFixture();
  assert.deepEqual(await provider.list(credentials, request), [board]);
  const normalized = parseFizzyApi(await provider.fetch(credentials, board.id, request));
  assert.equal(normalized.board.name, board.name);
  assert.deepEqual(normalized.columns.map(column => column.title), ['Maybe?', 'QA', 'Shipped', 'Not now', 'Done']);
  assert.deepEqual(normalized.tasks.map(task => task.externalId), ['cardA', 'cardB', 'cardC', 'cardD']);
  assert.equal(normalized.tasks[0].description, '&lt;b&gt;\\*\\*literal\\*\\*&lt;/b&gt;');
  assert.deepEqual(normalized.tasks[0].tags, ['needs QA']);
  assert.equal(normalized.tasks[0].date_creation, '2026-10-01T10:00:00Z');
  assert.equal(normalized.tasks[0].dueComplete, false);
  assert.equal(normalized.tasks[1].dueComplete, undefined);
  assert.equal(normalized.tasks[2].dueComplete, true);
  assert.equal(normalized.tasks[2].column_name, 'Done');
});

test('Fizzy pagination rejects changes to the account, board filter or sequence', async () => {
  const provider = await import('../models/lib/apiImport/fizzyapi.js');
  for (const change of [
    url => { url.hostname = 'other.example.test'; return url.href; },
    url => { url.pathname = '/99/cards'; return url.href; },
    url => { url.searchParams.delete('board_ids[]'); return url.href; },
    url => { url.searchParams.append('board_ids[]', 'other'); return url.href; },
    url => { url.searchParams.set('page', '1'); return url.href; },
  ]) {
    const { request, calls } = requestFixture(change);
    await assert.rejects(() => provider.fetch(credentials, board.id, request), /Fizzy pagination/);
    assert.equal(calls.length, 3);
  }
  await assert.rejects(() => provider.list({ ...credentials, url: origin }, assert.fail), /account URL/);
});

test('Fizzy rejects cards from another board and repeated IDs before import or Sync', async () => {
  const provider = await import('../models/lib/apiImport/fizzyapi.js');
  for (const card of [
    { id: 'cardA', title: 'Repeated', board },
    { id: 'different', title: 'Other board', board: { id: 'other' } },
  ]) {
    const { request } = requestFixture();
    await assert.rejects(() => provider.fetch(credentials, board.id, (url, options) =>
      new URL(url).searchParams.has('page') ? { data: [card] } : request(url, options)), /out-of-board Fizzy card/);
  }
});
