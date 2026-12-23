'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');

test('Deck fills an empty attachment list from the v1.1 endpoint only when requested', async () => {
  const { fetch } = await import('../models/lib/apiImport/deck.js');
  const login = { url: 'https://server.example/cloud', username: 'operator', token: 'test-key' };
  let reads = 0;
  let cardId = 9;
  const request = async address => {
    if (address.endsWith('/boards/4')) return { id: 4, title: 'Board' };
    if (address.endsWith('/stacks')) return [{ id: 7, boardId: 4, cards: [
      { id: 9, stackId: 7, title: 'Card', attachments: [], attachmentCount: 1 },
    ] }];
    reads++;
    assert.equal(address, login.url + '/index.php/apps/deck/api/v1.1/boards/4/stacks/7/cards/9/attachments');
    return [{ cardId, id: 1, type: 'file', data: 'test.txt' }];
  };
  await fetch(login, '4', request, ['title']);
  assert.equal(reads, 0);
  const board = await fetch(login, '4', request);
  assert.equal(board.stacks[0].cards[0].attachments[0].data, 'test.txt');
  assert.equal(reads, 1);
  cardId = 10;
  await assert.rejects(fetch(login, '4', request), /Invalid Nextcloud Deck attachment list/);
});

test('Vikunja accepts an uncounted virtual project but rejects a missing real project', async () => {
  const { list } = await import('../models/lib/apiImport/vikunjaapi.js');
  const login = { url: 'https://server.example', token: 'test-key' };
  const page = { data: [{ id: 2, title: 'Tasks' }, { id: -2, title: 'My Open Tasks' }], resultCount: 1, totalPages: 1 };
  assert.deepEqual(await list(login, async () => page), [{ id: '2', name: 'Tasks' }]);
  const pages = [2, 3].map(id => ({
    data: [{ id, title: 'Project ' + id }, { id: -2, title: 'My Open Tasks' }], resultCount: 1, totalPages: 2,
  }));
  assert.deepEqual((await list(login, async () => pages.shift())).map(row => row.id), ['2', '3']);
  page.resultCount = 3;
  await assert.rejects(list(login, async () => page), /incomplete/);
});

test('API stream deadlines depend on the presence of files', async () => {
  const { importDeadlineFor } = await import('../models/lib/importDeadline.js');
  for (const [source, attachment] of [
    ['deck', { deck: { id: 4 } }], ['redmineapi', { redmineId: '4' }], ['vikunjaapi', { vikunjaId: '4' }],
  ]) {
    const attachments = [attachment];
    assert.equal(importDeadlineFor(100, { tasks: [{ attachments }] }, source), 0);
    assert.equal(importDeadlineFor(100, { attachments }, source), 0);
    assert.ok(importDeadlineFor(100, { tasks: [{ attachments: [] }] }, source) >= 100);
  }
});
