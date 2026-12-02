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

test('card REST edits apply all supplied fields under one revision', async ({ request, user, board }) => {
  const card = db.findOne('cards', { boardId: board.boardId, title: 'Alpha Card' });
  const readUrl = '/api/cards/' + card._id;
  const url = '/api/boards/' + board.boardId + '/lists/' + card.listId + '/cards/' + card._id;
  const auth = { Authorization: 'Bearer ' + user.token };
  const read = await request.get(readUrl, { headers: auth });
  const initial = await read.json();
  const etag = read.headers().etag;
  expect(read.status()).toBe(200);
  expect(etag).toBe('"' + initial.revision + '"');
  expect((await request.put(url, { headers: auth, data: { title: 'Missing revision' } })).status()).toBe(428);
  const headers = { ...auth, 'If-Match': etag };
  expect((await request.put(url, { headers, data: { title: 'Invalid partial change', spentTime: -1 } })).status()).toBe(400);
  const results = await Promise.all(['One', 'Two'].map(title =>
    request.put(url, { headers, data: { title, description: title + ' details', dueAt: '2026-12-03T11:00:00Z' } })));
  expect(results.map(response => response.status()).sort()).toEqual([200, 412]);
  const stored = await (await request.get(url, { headers: auth })).json();
  const winner = results[0].ok() ? 'One' : 'Two';
  expect(stored).toMatchObject({ title: winner, description: winner + ' details', dueAt: '2026-12-03T11:00:00.000Z' });
  expect(stored.revision).not.toBe(initial.revision);
  const latest = '"' + stored.revision + '"';
  const moved = await request.put(url, {
    headers: { ...auth, 'If-Match': latest },
    data: { listId: board.listIds[1], description: 'Moved with both fields' },
  });
  expect(moved.status()).toBe(200);
  expect(await (await request.get(readUrl, { headers: auth })).json()).toMatchObject({
    listId: board.listIds[1], description: 'Moved with both fields',
  });
  const fieldId = db.uid('field');
  db.insertOne('customFields', {
    _id: fieldId, boardIds: [board.boardId], name: 'Revision test', type: 'text', settings: {},
  });
  db.updateOne('cards', { _id: card._id }, { $set: { customFields: [{ _id: fieldId, value: 'Old' }] } });
  const fieldUrl = '/api/boards/' + board.boardId + '/lists/' + board.listIds[1] + '/cards/' + card._id + '/customFields/' + fieldId;
  expect((await request.post(fieldUrl, { headers: auth, data: { value: 'Without revision' } })).status()).toBe(428);
  const fieldEtag = (await request.get(readUrl, { headers: auth })).headers().etag;
  const fieldHeaders = { ...auth, 'If-Match': fieldEtag };
  expect((await request.post(fieldUrl, { headers: fieldHeaders, data: { value: 'New' } })).status()).toBe(200);
  expect((await request.post(fieldUrl, { headers: fieldHeaders, data: { value: 'Stale' } })).status()).toBe(412);
  expect(db.findOne('cards', { _id: card._id }).customFields).toEqual([{ _id: fieldId, value: 'New' }]);
});

test('#6974: share REST-created lists or bind them to an active swimlane', async ({ request, user, board }) => {
  const boardUrl = '/api/boards/' + board.boardId;
  const listsUrl = boardUrl + '/lists';
  const auth = { Authorization: 'Bearer ' + user.token };
  const create = data => request.post(listsUrl, { headers: auth, data });
  for (const [title, options, expected] of [
    ['Default lane', {}, board.swimlaneId],
    ['Shared empty', { swimlaneId: '' }, ''],
    ['Shared null', { swimlaneId: null }, ''],
  ]) {
    const created = await create({ title, ...options });
    expect(created.status()).toBe(200);
    const { _id } = await created.json();
    const list = await (await request.get(listsUrl + '/' + _id, { headers: auth })).json();
    expect(list.swimlaneId ?? '').toBe(expected);
  }

  expect((await create({ title: 'Invalid lane', swimlaneId: 'missing-lane' })).status()).toBe(400);

  const otherLane = await request.post(boardUrl + '/swimlanes', {
    headers: auth, data: { title: 'Destination' },
  });
  expect(otherLane.status()).toBe(200);
  const { _id: destination } = await otherLane.json();
  const url = listsUrl + '/' + board.listIds[0];
  const initial = await request.get(url, { headers: auth });
  const firstHeaders = { ...auth, 'If-Match': initial.headers().etag };
  expect((await request.put(url, {
    headers: firstHeaders, data: { swimlaneId: 'missing-lane' },
  })).status()).toBe(400);
  for (const swimlaneId of ['', null]) {
    const current = await request.get(url, { headers: auth });
    const moved = await request.put(url, {
      headers: { ...auth, 'If-Match': current.headers().etag }, data: { swimlaneId: destination },
    });
    expect(moved.status()).toBe(200);
    expect(db.findOne('cards', { listId: board.listIds[0] }).swimlaneId).toBe(destination);
    const bound = await request.get(url, { headers: auth });
    const shared = await request.put(url, {
      headers: { ...auth, 'If-Match': bound.headers().etag }, data: { swimlaneId },
    });
    expect(shared.status()).toBe(200);
    expect((await (await request.get(url, { headers: auth })).json()).swimlaneId ?? '').toBe('');
    expect(db.findOne('cards', { listId: board.listIds[0] }).swimlaneId).toBe(destination);
  }
});
