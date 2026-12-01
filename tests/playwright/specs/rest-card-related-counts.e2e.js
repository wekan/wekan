'use strict';

const { test, expect } = require('../fixtures');
const db = require('../helpers/db');
const { solidPng } = require('../helpers/images');

test('card list summarizes comments and checklist completion for REST clients (#6962)', async ({
  request, user, board, page,
}) => {
  const card = db.findOne('cards', { boardId: board.boardId, title: 'Alpha Card' });
  const base = `/api/boards/${board.boardId}`;
  const cardUrl = `${base}/cards/${card._id}`;
  const options = { headers: { Authorization: `Bearer ${user.token}` } };
  const read = async () => {
    const response = await request.get(`${base}/lists/${card.listId}/cards`, options);
    expect(response.status()).toBe(200);
    return (await response.json()).find(item => item._id === card._id);
  };
  const post = async (url, data) => {
    const response = await request.post(url, { ...options, data });
    expect(response.status()).toBe(200);
    return (await response.json())._id;
  };

  expect(await read()).toMatchObject({
    commentsCount: 0, lastCommentAt: null, checklistItemsTotal: 0,
    checklistItemsFinished: 0, attachmentsCount: 0,
  });
  const commentId = await post(`${cardUrl}/comments`, { comment: 'New comment' });
  const checklistId = await post(`${cardUrl}/checklists`, { title: 'New checklist' });
  const items = `${cardUrl}/checklists/${checklistId}/items`;
  const itemId = await post(items, { title: 'First task' });
  expect((await request.put(`${items}/${itemId}`, {
    ...options, data: { isFinished: true },
  })).status()).toBe(200);
  const query = new URLSearchParams({
    boardId: board.boardId, swimlaneId: board.swimlaneId, listId: card.listId,
    cardId: card._id, fileName: 'summary.png', fileType: 'image/png',
  });
  const upload = await request.post(`/api/attachment/upload?${query}`, {
    headers: { ...options.headers, 'Content-Type': 'application/octet-stream' },
    data: await solidPng(page, 16, 16, '#3366aa'),
  });
  expect(upload.status()).toBe(200);
  const { attachmentId } = await upload.json();
  const expected = {
    commentsCount: 1, lastCommentAt: expect.any(String),
    checklistItemsTotal: 1, checklistItemsFinished: 1, attachmentsCount: 1,
  };
  expect(await read()).toMatchObject(expected);
  const swimlane = await request.get(`${base}/swimlanes/${board.swimlaneId}/cards`, options);
  expect(swimlane.status()).toBe(200);
  expect((await swimlane.json()).find(item => item._id === card._id)).toMatchObject(expected);

  expect((await request.delete(`${cardUrl}/comments/${commentId}`, options)).status()).toBe(200);
  expect((await request.delete(`${items}/${itemId}`, options)).status()).toBe(200);
  expect((await request.delete(`/api/attachment/delete/${attachmentId}`, options)).status()).toBe(200);
  expect(await read()).toMatchObject({
    commentsCount: 0, lastCommentAt: null, checklistItemsTotal: 0, checklistItemsFinished: 0,
    attachmentsCount: 0,
  });
});
