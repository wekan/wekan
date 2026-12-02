'use strict';

const { test, expect } = require('../fixtures');
const db = require('../helpers/db');

test('board, list and swimlane REST writes require a current resource revision', async ({ request, user, board }) => {
  const boardUrl = '/api/boards/' + board.boardId;
  const lane = db.findOne('swimlanes', { boardId: board.boardId });
  const auth = { Authorization: 'Bearer ' + user.token };
  const endpoints = [
    [boardUrl, boardUrl + '/title'],
    [boardUrl + '/lists/' + board.listIds[0]],
    [boardUrl + '/swimlanes/' + lane._id],
  ];
  for (const [url, writeUrl = url] of endpoints) {
    const read = await request.get(url, { headers: auth });
    expect(read.status()).toBe(200);
    const original = await read.json();
    const etag = read.headers().etag;
    expect(etag).toBe('"' + original.revision + '"');
    expect((await request.put(writeUrl, { headers: auth, data: { title: 'Missing revision' } })).status()).toBe(428);
    expect((await request.put(writeUrl, {
      headers: { ...auth, 'If-Match': '*' }, data: { title: 'Invalid revision' },
    })).status()).toBe(400);
    const results = await Promise.all(['One', 'Two'].map(title =>
      request.put(writeUrl, { headers: { ...auth, 'If-Match': etag }, data: { title } })));
    expect(results.map(response => response.status()).sort()).toEqual([200, 412]);
    const updated = await (await request.get(url, { headers: auth })).json();
    expect(updated.title).toBe(results[0].ok() ? 'One' : 'Two');
    expect(updated.revision).not.toBe(original.revision);
  }
});

test('revision-protected settings and label deletion update only the expected board', async ({ request, user, board }) => {
  const boardUrl = '/api/boards/' + board.boardId;
  const settings = boardUrl + '/boardViewSettings';
  const label = { _id: db.uid('label'), name: 'Remove me', color: 'green' };
  const card = db.findOne('cards', { boardId: board.boardId });
  db.updateOne('boards', { _id: board.boardId }, { $push: { labels: label } });
  db.updateOne('cards', { _id: card._id }, { $push: { labelIds: label._id } });
  const auth = { Authorization: 'Bearer ' + user.token };
  const before = await request.get(settings, { headers: auth });
  expect(before.ok()).toBe(true);
  const old = before.headers().etag;
  const adjusted = await request.put(settings, {
    headers: { ...auth, 'If-Match': old }, data: { autoWidth: true, defaultListWidth: 350 },
  });
  expect(adjusted.status()).toBe(200);
  expect(await adjusted.json()).toMatchObject({ autoWidth: true, defaultListWidth: 350 });
  const labelUrl = boardUrl + '/labels/' + label._id;
  expect((await request.delete(labelUrl, { headers: { ...auth, 'If-Match': old } })).status()).toBe(412);
  const current = adjusted.headers().etag;
  expect((await request.delete(labelUrl, { headers: { ...auth, 'If-Match': current } })).status()).toBe(200);
  await expect.poll(() => db.findOne('cards', { _id: card._id }).labelIds).not.toContain(label._id);
});
