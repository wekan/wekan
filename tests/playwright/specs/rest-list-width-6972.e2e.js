'use strict';

const { test, expect } = require('../fixtures');
const db = require('../helpers/db');
const { openBoard } = require('../helpers/auth');
const { putWithRevision } = require('../helpers/restRevision');

test('#6972: REST board view width settings reach the rendered lists', async ({ loggedInPage: page, request, user, user2, board }) => {
  const url = '/api/boards/' + board.boardId + '/boardViewSettings';
  const headers = { Authorization: 'Bearer ' + user.token };
  const update = data => putWithRevision(request, url, { headers, data });
  db.updateOne('lists', { _id: board.listIds[0] }, { $set: { width: 220 } });
  await openBoard(page, board.boardId, board.slug);
  const first = page.locator('#js-list-' + board.listIds[0]).first();
  const fixed = await update({ autoWidth: false, defaultListWidth: 350 });
  expect(fixed.status()).toBe(200);
  expect(await fixed.json()).toMatchObject({ autoWidth: false, defaultListWidth: 350 });
  await expect(first).toHaveAttribute('style', /--list-width:\s*350px/);
  const automatic = await update({ autoWidth: true });
  expect(automatic.status()).toBe(200);
  expect(await automatic.json()).toMatchObject({ autoWidth: true, defaultListWidth: 350 });
  await expect(first).toHaveClass(/list-auto-width/);
  expect((await update({ defaultListWidth: 199 })).status()).toBe(400);
  db.addBoardMember({ boardId: board.boardId, userId: user2.id });
  const denied = await putWithRevision(request, url, {
    headers: { Authorization: 'Bearer ' + user2.token }, data: { autoWidth: false },
  });
  expect(denied.status()).toBe(403);
  const read = await request.get(url, { headers });
  expect(await read.json()).toMatchObject({ autoWidth: true, defaultListWidth: 350 });
});
