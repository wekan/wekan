'use strict';

const { test, expect } = require('../fixtures');
const db = require('../helpers/db');

test('REST lists comment timestamps and preserves nested replies on the same card (#6961)', async ({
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
    expect.objectContaining({ _id: nestedId, parentId: replyId }),
  ]));
  for (const comment of comments) {
    expect(Number.isFinite(Date.parse(comment.createdAt))).toBe(true);
    expect(Number.isFinite(Date.parse(comment.modifiedAt))).toBe(true);
  }
});

test('board comment sync includes edited comments and excludes comments from other boards (#6961)', async ({
  request, user, user2, board,
}) => {
  const card = db.findOne('cards', { boardId: board.boardId, title: 'Alpha Card' });
  const base = `/api/boards/${board.boardId}`;
  const options = { headers: { Authorization: `Bearer ${user.token}` } };
  const path = `${base}/cards/${card._id}/comments`;
  const create = await request.post(path, { ...options, data: { comment: 'Original' } });
  expect(create.status()).toBe(200);
  const { _id } = await create.json();
  const foreign = db.seedBoard({ ownerId: user2.id, cardTitlesPerList: [['Foreign Card']] });
  try {
    const other = db.findOne('cards', { boardId: foreign.boardId });
    const response = await request.post(`/api/boards/${foreign.boardId}/cards/${other._id}/comments`, {
      headers: { Authorization: `Bearer ${user2.token}` }, data: { comment: 'Foreign' },
    });
    expect(response.status()).toBe(200);
    const all = await request.get(`${base}/comments`, options);
    expect(all.status()).toBe(200);
    expect(await all.json()).toEqual([expect.objectContaining({ _id, cardId: card._id })]);
    const since = new Date(Date.now() + 1).toISOString();
    const delta = `${base}/comments?since=${encodeURIComponent(since)}`;
    expect(await (await request.get(delta, options)).json()).toEqual([]);
    const edit = await request.put(`${path}/${_id}`, { ...options, data: { comment: 'Revised' } });
    expect(edit.status()).toBe(200);
    const updated = await request.get(delta, options);
    expect(updated.status()).toBe(200);
    expect(await updated.json()).toEqual([expect.objectContaining({ _id, cardId: card._id, comment: 'Revised' })]);
    expect((await request.get(`${base}/comments?since=invalid`, options)).status()).toBe(400);
    expect((await request.get(delta, { headers: { Authorization: `Bearer ${user2.token}` } })).status())
      .toBeGreaterThanOrEqual(400);
  } finally {
    db.cleanup({ boardIds: [foreign.boardId] });
  }
});
