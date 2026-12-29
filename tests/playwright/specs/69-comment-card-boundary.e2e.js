'use strict';
const { test, expect } = require('../fixtures');
const db = require('../helpers/db');
const { loginWithToken, openBoard, waitForMeteor } = require('../helpers/auth');
const BoardPage = require('../pages/BoardPage');
const CardPage = require('../pages/CardPage');
const BASE_URL = process.env.WEKAN_BASE_URL || 'http://localhost:3000';

const commentTest = test.extend({
  board: async ({ board }, use) => {
    try {
      await use(board);
    } finally {
      db.deleteMany('card_comments', { boardId: board.boardId });
    }
  },
});

function authHeaders(user) {
  return { Authorization: `Bearer ${user.token}` };
}

function commentsPath(board, cardId) {
  return `/api/boards/${board.boardId}/cards/${cardId}/comments`;
}

function ddpMessages(message) {
  const frame = message.toString();
  // SockJS wraps DDP messages in a JSON array and prefixes server batches with 'a'.
  if (frame.startsWith('a[')) return JSON.parse(frame.slice(1)).map(item => JSON.parse(item));
  if (frame.startsWith('[')) return JSON.parse(frame).map(item => JSON.parse(item));
  return frame.startsWith('{') ? [JSON.parse(frame)] : [];
}

async function deleteCard(request, board, cardId) {
  const response = await request.delete(`/api/boards/${board.boardId}/lists/${board.listIds[0]}/cards/${cardId}`, {
    headers: authHeaders(board.owner),
    data: { authorId: board.owner.id },
  });
  expect(response.status()).toBe(200);
  expect(db.getCard(cardId)).toBeNull();
}

commentTest('REST comment on a deleted card returns 404 and keeps the member signed in', async ({ request, user2, board }) => {
  db.addBoardMember({ boardId: board.boardId, userId: user2.id });
  const deletedCard = db.findCardIdByTitle({ boardId: board.boardId, title: 'Alpha Card' });
  const remainingCard = db.findCardIdByTitle({ boardId: board.boardId, title: 'Beta Card' });
  await deleteCard(request, board, deletedCard);

  const headers = authHeaders(user2);
  const missing = await request.post(commentsPath(board, deletedCard), {
    headers, data: { comment: 'Comment for a deleted card' },
  });
  expect(missing.status()).toBe(404);
  expect(await missing.json()).toEqual({ error: 'Card not found' });
  expect(db.find('card_comments', { cardId: deletedCard })).toHaveLength(0);

  const next = await request.post(commentsPath(board, remainingCard), {
    headers, data: { comment: 'Comment for an existing card' },
  });
  expect(next.status()).toBe(200);
  expect(db.findOne('users', { _id: user2.id }).loginDisabled).not.toBe(true);
  expect(db.findOne('card_comments', { _id: (await next.json())._id })).toMatchObject({
    cardId: remainingCard, userId: user2.id, text: 'Comment for an existing card',
  });
});

commentTest('comment submitted in the UI as a card is deleted keeps the member signed in', async ({ page, request, user2, board }) => {
  db.addBoardMember({ boardId: board.boardId, userId: user2.id });
  const deletedCard = db.findCardIdByTitle({ boardId: board.boardId, title: 'Alpha Card' });
  const remainingCard = db.findCardIdByTitle({ boardId: board.boardId, title: 'Beta Card' });
  let pendingComment;
  let commentError;
  await page.routeWebSocket('**/websocket', socket => {
    const server = socket.connectToServer();
    socket.onMessage(message => {
      const insert = ddpMessages(message).find(frame =>
        frame.method === '/card_comments/insert' && frame.params[0].cardId === deletedCard);
      if (insert) {
        pendingComment = { server, message, id: insert.id };
        return;
      }
      server.send(message);
    });
    server.onMessage(message => {
      const result = ddpMessages(message).find(frame => frame.msg === 'result' && frame.id === pendingComment?.id);
      if (result) commentError = result.error?.error;
      socket.send(message);
    });
  });
  await loginWithToken(page, user2.id, user2.token);
  await openBoard(page, board.boardId, board.slug);
  const boardPage = new BoardPage(page);
  const cardPage = new CardPage(page);
  await boardPage.clickCard(board.listIds[0], 'Alpha Card');
  await cardPage.addComment('Comment in flight');
  await expect.poll(() => pendingComment?.id).toBeTruthy();

  // Let the deletion reach the server before the comment already sent by the UI.
  await deleteCard(request, board, deletedCard);
  pendingComment.server.send(pendingComment.message);
  await expect.poll(() => commentError).toBe(403);
  expect(db.find('card_comments', { cardId: deletedCard })).toHaveLength(0);
  expect(db.findOne('users', { _id: user2.id }).loginDisabled).not.toBe(true);

  await page.reload();
  await boardPage.clickCard(board.listIds[1], 'Beta Card');
  await cardPage.addComment('Comment after deletion');
  await expect(cardPage.comments()).toContainText(['Comment after deletion']);
  await expect.poll(() => db.findOne('card_comments', { cardId: remainingCard, userId: user2.id }))
    .toMatchObject({ text: 'Comment after deletion' });
});

test('DDP cannot attach a comment to a foreign private-board card', async ({ page, user, user2, board }) => {
  const victim = db.seedBoard({ ownerId: user2.id, cardTitlesPerList: [['Private card']] });
  const card = db.find('cards', { boardId: victim.boardId })[0];
  const marker = `boundary-${Date.now()}`;
  try {
    await page.goto(`${BASE_URL}/sign-in`);
    await waitForMeteor(page);
    await loginWithToken(page, user.id, user.token);
    const result = await page.evaluate(async ({ boardId, cardId, userId, text }) => {
      try {
        await window.Meteor.callAsync('/card_comments/insert', { boardId, cardId, userId, text });
        return 'unexpected-success';
      } catch (error) { return error.error; }
    }, { boardId: board.boardId, cardId: card._id, userId: user.id, text: marker });
    expect(result).toBe(403);
    expect(db.find('card_comments', { text: marker })).toHaveLength(0);
  } finally {
    db.deleteMany('card_comments', { text: marker });
    db.cleanup({ boardIds: [victim.boardId] });
  }
});
