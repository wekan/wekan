'use strict';

const { test, expect } = require('../fixtures');
const db = require('../helpers/db');

test('lists attachments within the requested board, swimlane, list and card', async ({ request, user, board }) => {
  const headers = { Authorization: `Bearer ${user.token}` };
  const [first, second] = db.find('cards', { boardId: board.boardId });

  const firstId = db.uid('attachment');
  const secondId = db.uid('attachment');
  db.insertMany('attachments', [
    { _id: firstId, name: 'imported.txt', meta: { boardId: board.boardId, cardId: first._id, source: 'import' } },
    { _id: secondId, name: 'uploaded.txt', meta: {
      boardId: board.boardId, cardId: second._id, listId: second.listId, swimlaneId: second.swimlaneId,
    } },
  ]);
  const path = `/api/attachment/list/${board.boardId}`;
  for (const [suffix, expected] of [
    ['', [firstId, secondId]],
    [`/${board.swimlaneId}`, [firstId, secondId]],
    ['/missing-swimlane', []],
    [`/${board.swimlaneId}/${first.listId}`, [firstId]],
    [`/${board.swimlaneId}/${first.listId}/${first._id}`, [firstId]],
    [`/${board.swimlaneId}/${first.listId}/${second._id}`, []],
    [`/null/null/${second._id}`, [secondId]],
  ]) {
    const response = await request.get(path + suffix, { headers });
    expect(response.status()).toBe(200);
    const { attachments, count } = await response.json();
    expect.soft(attachments.map(file => file.attachmentId).sort(), suffix).toEqual(expected.sort());
    expect.soft(count, suffix).toBe(expected.length);
  }

  const missingCard = await request.get(`${path}/${board.swimlaneId}/${first.listId}/missing-card`, { headers });
  expect(missingCard.status()).toBe(404);
});

test('lists a legacy card attachment only within its card location', async ({ request, user, board }) => {
  const [first, second] = db.find('cards', { boardId: board.boardId });
  const id = db.uid('legacy');
  const collection = 'cfs.attachments.filerecord';
  db.insertOne(collection, {
    _id: id, boardId: board.boardId, cardId: first._id, original: { name: 'legacy.txt', type: 'text/plain', size: 1 },
  });
  try {
    for (const [listId, expected] of [[first.listId, [id]], [second.listId, []]]) {
      const response = await request.get(`/api/attachment/list/${board.boardId}/${board.swimlaneId}/${listId}/${first._id}`, {
        headers: { Authorization: `Bearer ${user.token}` },
      });
      expect(response.status()).toBe(200);
      expect.soft((await response.json()).attachments.map(file => file.attachmentId)).toEqual(expected);
    }
  } finally {
    db.deleteOne(collection, { _id: id });
  }
});
