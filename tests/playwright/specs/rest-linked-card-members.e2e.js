'use strict';

const { test, expect } = require('../fixtures');
const db = require('../helpers/db');
const { openBoard } = require('../helpers/auth');
const CardPage = require('../pages/CardPage');

const headers = user => ({ Authorization: `Bearer ${user.token}` });

async function linkCard(request, user, board, source) {
  const cards = `/api/boards/${board.boardId}/lists/${board.listIds[1]}/cards`;
  const response = await request.post(cards, {
    headers: headers(user),
    data: { authorId: user.id, swimlaneId: board.swimlaneId, linkedId: source._id },
  });
  expect(response.status()).toBe(200);
  const { _id } = await response.json();
  return { _id, path: `${cards}/${_id}` };
}

test('linked card assignment responses match the source and the open card', async ({
  loggedInPage: page, request, board, user, user2,
}) => {
  db.addBoardMember({ boardId: board.boardId, userId: user2.id });
  const source = db.findOne('cards', { boardId: board.boardId, title: 'Alpha Card' });
  const link = await linkCard(request, user, board, source);
  await openBoard(page, board.boardId, board.slug);
  await page.locator(`.js-minicard[data-card-id="${link._id}"]`).click();
  const details = new CardPage(page);
  await details.waitForOpen();
  const members = details.root.locator('.card-details-item-members .js-member');
  const assignees = details.root.locator('.card-details-item-assignees .js-assignee');

  for (const [method, field, recipient, expectedMembers, expectedAssignees] of [
    ['post', 'members', user2, [user2.id], []],
    ['post', 'assignees', user, [user2.id], [user.id]],
    ['delete', 'members', user2, [], [user.id]],
    ['delete', 'assignees', user, [], []],
  ]) {
    const result = await request[method](`${link.path}/${field}/${recipient.id}`, { headers: headers(user) });
    expect(result.status()).toBe(200);
    const expected = { members: expectedMembers, assignees: expectedAssignees };
    expect(db.getCard(source._id)).toMatchObject(expected);
    expect(db.getCard(link._id)).toMatchObject({ members: [], assignees: [] });
    await expect(members).toHaveCount(expectedMembers.length);
    await expect(assignees).toHaveCount(expectedAssignees.length);
    if (expectedMembers.length) await expect(members).toHaveAttribute('title', new RegExp(user2.username));
    if (expectedAssignees.length) await expect(assignees).toHaveAttribute('title', new RegExp(user.username));
    expect(await result.json()).toEqual({ _id: link._id, ...expected });
  }
});

test('a writer with comments disabled can assign members through a linked card', async ({
  request, board, user, user2,
}) => {
  db.addBoardMember({ boardId: board.boardId, userId: user2.id });
  db.updateOne('boards', { _id: board.boardId, 'members.userId': user2.id },
    { $set: { 'members.$.isNoComments': true } });
  const source = db.findOne('cards', { boardId: board.boardId, title: 'Alpha Card' });
  const link = await linkCard(request, user, board, source);
  const add = await request.post(`${link.path}/members/${user.id}`, { headers: headers(user2) });
  expect(add.status()).toBe(200);
  expect(await add.json()).toEqual({ _id: link._id, members: [user.id], assignees: [] });
  expect(db.getCard(source._id).members).toEqual([user.id]);
});

test('site admins can assign through a link while source list restrictions still apply', async ({
  request, board, user, adminUser,
}) => {
  const source = db.findOne('cards', { boardId: board.boardId, title: 'Alpha Card' });
  const link = await linkCard(request, user, board, source);
  const endpoint = `${link.path}/assignees/${user.id}`;
  const add = await request.post(endpoint, { headers: headers(adminUser) });
  expect(add.status()).toBe(200);
  expect(await add.json()).toEqual({ _id: link._id, members: [], assignees: [user.id] });

  db.addBoardMember({ boardId: board.boardId, userId: adminUser.id });
  db.updateOne('lists', { _id: source.listId }, { $set: { roleExceptions: { normal: { write: false } } } });
  const denied = await request.delete(endpoint, { headers: headers(adminUser) });
  expect(denied.status()).toBe(403);
  expect(db.getCard(source._id).assignees).toEqual([user.id]);
});

test('a Worker on the source board can only change their own assignment through a link', async ({
  request, board, user, user2,
}) => {
  const origin = db.seedBoard({ ownerId: user.id, cardTitlesPerList: [['Source']] });
  try {
    db.addBoardMember({ boardId: board.boardId, userId: user2.id });
    db.addBoardMember({ boardId: origin.boardId, userId: user2.id });
    db.updateOne('boards', { _id: origin.boardId, 'members.userId': user2.id },
      { $set: { 'members.$.isWorker': true } });
    const source = db.findOne('cards', { boardId: origin.boardId });
    const link = await linkCard(request, user, board, source);
    const options = { headers: headers(user2) };
    const endpoint = `${link.path}/assignees/${user2.id}`;
    const add = await request.post(endpoint, options);
    expect(add.status()).toBe(200);
    expect(await add.json()).toEqual({ _id: link._id, members: [], assignees: [user2.id] });
    expect((await request.post(`${link.path}/assignees/${user.id}`, options)).status()).toBe(403);
    expect((await request.post(`${link.path}/members/${user2.id}`, options)).status()).toBe(403);
    const remove = await request.delete(endpoint, options);
    expect(remove.status()).toBe(200);
    expect(await remove.json()).toEqual({ _id: link._id, members: [], assignees: [] });

    db.updateOne('lists', { _id: source.listId }, { $set: { roleExceptions: { worker: { write: false } } } });
    expect((await request.post(endpoint, options)).status()).toBe(403);
    expect(db.getCard(source._id)).toMatchObject({ members: [], assignees: [] });

    // Worker actions must still respect the assigned-only visibility flags.
    db.updateOne('lists', { _id: source.listId }, { $unset: { roleExceptions: 1 } });
    db.updateOne('boards', { _id: origin.boardId, 'members.userId': user2.id },
      { $set: { 'members.$.isReadAssignedOnly': true } });
    db.updateOne('cards', { _id: source._id }, { $set: { assignees: [user2.id] } });
    expect((await request.delete(endpoint, options)).status()).toBe(200);
    expect((await request.delete(endpoint, options)).status()).toBe(403);
    expect((await request.post(endpoint, options)).status()).toBe(403);
    expect(db.getCard(source._id).assignees).toEqual([]);
  } finally {
    db.cleanup({ boardIds: [origin.boardId] });
  }
});

test('deleting the list containing a link stops assignments through that link', async ({
  request, board, user,
}) => {
  const source = db.findOne('cards', { boardId: board.boardId, title: 'Alpha Card' });
  const link = await linkCard(request, user, board, source);
  const options = { headers: headers(user) };
  const remove = await request.delete(`/api/boards/${board.boardId}/lists/${board.listIds[1]}`, options);
  expect(remove.status()).toBe(200);
  expect(db.getCard(link._id).deletedAt).toBeTruthy();
  const add = await request.post(`${link.path}/members/${user.id}`, options);
  expect(add.status()).toBe(404);
  expect(await add.json()).toEqual({ error: 'Card not found' });
  expect(db.getCard(source._id).members).toEqual([]);
});

test('cross-board assignments still require membership on the board containing the link', async ({
  request, board, user, user2,
}) => {
  const sourceBoard = db.seedBoard({ ownerId: user.id, cardTitlesPerList: [['Source']] });
  try {
    const source = db.findOne('cards', { boardId: sourceBoard.boardId });
    const link = await linkCard(request, user, board, source);
    const endpoint = `${link.path}/members/${user2.id}`;
    db.addBoardMember({ boardId: sourceBoard.boardId, userId: user2.id });
    const rejected = await request.post(endpoint, { headers: headers(user) });
    expect(rejected.status()).toBe(400);
    expect(db.getCard(source._id).members).toEqual([]);

    db.addBoardMember({ boardId: board.boardId, userId: user2.id });
    db.updateOne('boards', { _id: sourceBoard.boardId }, { $pull: { members: { userId: user2.id } } });
    const add = await request.post(endpoint, { headers: headers(user) });
    expect(add.status()).toBe(200);
    expect(db.getCard(source._id).members).toEqual([user2.id]);
    expect(await add.json()).toEqual({ _id: link._id, members: [user2.id], assignees: [] });

    for (const change of [
      { $set: { 'members.$.isAdmin': false, 'members.$.isReadOnly': true } },
      { $pull: { members: { userId: user.id } } },
    ]) {
      db.updateOne('boards', { _id: sourceBoard.boardId, 'members.userId': user.id }, change);
      const denied = await request.delete(endpoint, { headers: headers(user) });
      expect(denied.status()).toBe(403);
      expect(db.getCard(source._id).members).toEqual([user2.id]);
    }

    // A live link delegates edits again once the source is visible.
    db.updateOne('boards', { _id: sourceBoard.boardId }, { $set: { permission: 'public' } });
    const remove = await request.delete(endpoint, { headers: headers(user) });
    expect(remove.status()).toBe(200);
    expect(await remove.json()).toEqual({ _id: link._id, members: [], assignees: [] });
    expect(db.getCard(source._id).members).toEqual([]);

    db.deleteOne('cards', { _id: source._id });
    const missing = await request.delete(endpoint, { headers: headers(user) });
    expect(missing.status()).toBe(404);
    expect(await missing.json()).toEqual({ error: 'Card not found' });
  } finally {
    db.cleanup({ boardIds: [sourceBoard.boardId] });
  }
});
