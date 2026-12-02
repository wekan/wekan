'use strict';

const { test, expect } = require('../fixtures');
const db = require('../helpers/db');

test('bulk card creation reports a missing swimlane and continues with the next card', async ({ request, user, board }) => {
  const listId = board.listIds[0];
  const response = await request.post(`/api/boards/${board.boardId}/lists/${listId}/cards/bulk`, {
    headers: { Authorization: `Bearer ${user.token}` },
    data: {
      cards: [
        { title: 'First card', swimlaneId: board.swimlaneId },
        { title: 'Missing swimlane' },
        { title: 'Last card', swimlaneId: board.swimlaneId },
      ],
    },
  });

  const saved = title => db.findOne('cards', { boardId: board.boardId, listId, title });
  const first = saved('First card');
  const last = saved('Last card');
  expect.soft(response.status()).toBe(200);
  expect(first).toMatchObject({ swimlaneId: board.swimlaneId });
  expect(saved('Missing swimlane')).toBeNull();
  expect(last).toMatchObject({ swimlaneId: board.swimlaneId });
  expect(await response.json()).toEqual([
    { index: 0, _id: first._id },
    { index: 1, error: 'swimlaneId is required' },
    { index: 2, _id: last._id },
  ]);
});

test('bulk cards inherit the request swimlane and validate an explicit override', async ({ request, user, board }) => {
  const listId = board.listIds[0];
  const response = await request.post(`/api/boards/${board.boardId}/lists/${listId}/cards/bulk`, {
    headers: { Authorization: `Bearer ${user.token}` },
    data: {
      swimlaneId: board.swimlaneId,
      cards: [{ title: 'Inherited swimlane' }, { title: 'Unknown swimlane', swimlaneId: db.uid('absent') }],
    },
  });
  expect(response.status()).toBe(200);
  const card = db.findOne('cards', { boardId: board.boardId, listId, title: 'Inherited swimlane' });
  expect(card).toMatchObject({ swimlaneId: board.swimlaneId });
  expect(await response.json()).toEqual([
    { index: 0, _id: card._id },
    { index: 1, error: 'swimlaneId does not belong to this board.' },
  ]);
  expect(db.findOne('cards', { boardId: board.boardId, title: 'Unknown swimlane' })).toBeNull();
});

test('bulk card creation reports a non-string swimlane default as invalid', async ({ request, user, board }) => {
  const listId = board.listIds[0];
  for (const swimlaneId of [false, 0]) {
    const response = await request.post(`/api/boards/${board.boardId}/lists/${listId}/cards/bulk`, {
      headers: { Authorization: `Bearer ${user.token}` },
      data: { swimlaneId, cards: [{ title: 'Invalid default' }] },
    });
    expect(response.status()).toBe(200);
    expect(await response.json()).toEqual([{ index: 0, error: 'swimlaneId does not belong to this board.' }]);
  }
  expect(db.findOne('cards', { boardId: board.boardId, title: 'Invalid default' })).toBeNull();
});
