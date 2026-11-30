'use strict';
// #2906: archive and restore a list through the REST API; another user's
// token is refused.
const { test, expect } = require('../fixtures');
const db = require('../helpers/db');

const headers = token => ({ Authorization: `Bearer ${token}` });

test('a list is archived and restored by REST, and not by someone without access', async ({ request, user, user2, board }) => {
  const listId = board.listIds[0];
  const base = `/api/boards/${board.boardId}/lists/${listId}`;
  const refused = await request.post(`${base}/archive`, { headers: headers(user2.token) });
  expect(refused.status()).not.toBe(200);
  expect(db.findOne('lists', { _id: listId }).archived).toBe(false);

  expect((await request.post(`${base}/archive`, { headers: headers(user.token) })).status()).toBe(200);
  expect(db.findOne('lists', { _id: listId }).archived).toBe(true);
  // Archiving again: the list is no longer live.
  expect((await request.post(`${base}/archive`, { headers: headers(user.token) })).status()).toBe(404);

  expect((await request.post(`${base}/unarchive`, { headers: headers(user.token) })).status()).toBe(200);
  expect(db.findOne('lists', { _id: listId }).archived).toBe(false);
});

test('soft-deleted lists and their cards are hidden from REST reads (#6957)', async ({ request, user, board }) => {
  const card = db.findOne('cards', { boardId: board.boardId, title: 'Alpha Card' });
  const lists = `/api/boards/${board.boardId}/lists`;
  const list = `${lists}/${card.listId}`;
  const options = { headers: headers(user.token) };

  expect((await request.get(list, options)).status()).toBe(200);
  expect(await (await request.get(`${list}/cards`, options)).json()).toEqual(
    expect.arrayContaining([expect.objectContaining({ _id: card._id })]),
  );
  expect((await request.delete(list, options)).status()).toBe(200);

  expect((await request.get(list, options)).status()).toBe(404);
  expect(await (await request.get(lists, options)).json()).not.toContainEqual(
    expect.objectContaining({ _id: card.listId }),
  );
  expect(await (await request.get(`${list}/cards`, options)).json()).toEqual([]);
  expect(await (await request.get(`${list}/cards_count`, options)).json()).toEqual({ list_cards_count: 0 });
  expect((await request.get(`${list}/cards/${card._id}`, options)).status()).toBe(404);
  expect((await request.get(`/api/cards/${card._id}`, options)).status()).toBe(404);
});
