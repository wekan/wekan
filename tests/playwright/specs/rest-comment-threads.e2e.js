'use strict';

const { test, expect } = require('../fixtures');
const db = require('../helpers/db');

test('REST lists comment timestamps and flattens replies on the same card (#6961)', async ({
  request, user, board,
}) => {
  const card = db.findOne('cards', { boardId: board.boardId, title: 'Alpha Card' });
  const base = `/api/boards/${board.boardId}/cards/${card._id}/comments`;
  const headers = { Authorization: `Bearer ${user.token}` };
  const post = data => request.post(base, { headers, data });

  const root = await post({ comment: 'Root comment' });
  expect(root.status()).toBe(200);
  const rootId = (await root.json())._id;
  const reply = await post({ comment: 'First reply', parentId: rootId });
  expect(reply.status()).toBe(200);
  const replyId = (await reply.json())._id;
  const nested = await post({ comment: 'Reply to a reply', parentId: replyId });
  expect(nested.status()).toBe(200);
  const nestedId = (await nested.json())._id;

  expect((await post({ comment: 'No parent', parentId: 'missing' })).status()).toBe(404);
  expect((await post({ comment: 'Invalid parent', parentId: {} })).status()).toBe(400);
  const response = await request.get(base, { headers });
  expect(response.status()).toBe(200);
  const comments = await response.json();
  expect(comments).toHaveLength(3);
  expect(comments).toEqual(expect.arrayContaining([
    expect.objectContaining({ _id: rootId, parentId: '' }),
    expect.objectContaining({ _id: replyId, parentId: rootId }),
    expect.objectContaining({ _id: nestedId, parentId: rootId }),
  ]));
  for (const comment of comments) {
    expect(Number.isFinite(Date.parse(comment.createdAt))).toBe(true);
    expect(Number.isFinite(Date.parse(comment.modifiedAt))).toBe(true);
  }
});
