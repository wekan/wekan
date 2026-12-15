'use strict';

const { test, expect } = require('../fixtures');
const db = require('../helpers/db');
const BoardPage = require('../pages/BoardPage');
const CardPage = require('../pages/CardPage');

test('a bad item rejects the entire checklist before any insert', async ({ request, user, board }) => {
  const card = db.findOne('cards', { boardId: board.boardId, title: 'Alpha Card' });
  const path = `/api/boards/${board.boardId}/cards/${card._id}/checklists`;
  const headers = { Authorization: `Bearer ${user.token}` };
  for (const items of [['First', {}], ['First', '  '], { title: 'First' }]) {
    const response = await request.post(path, { headers, data: { title: 'Tasks', items } });
    expect(response.status()).toBe(400);
  }
  expect(db.find('checklists', { cardId: card._id })).toEqual([]);
  expect(db.find('checklistItems', { cardId: card._id })).toEqual([]);

  const created = await request.post(path, { headers, data: { title: 'Tasks', items: ['First', 'Second'] } });
  expect(created.status()).toBe(200);
  const saved = await request.get(`${path}/${(await created.json())._id}`, { headers });
  expect((await saved.json()).items.map(item => item.title)).toEqual(['First', 'Second']);
});

test('a rejected item edit leaves the title, completion and deadline unchanged', async ({ request, user, board, boardPage }) => {
  const card = db.findOne('cards', { boardId: board.boardId, title: 'Alpha Card' });
  const path = `/api/boards/${board.boardId}/cards/${card._id}/checklists`;
  const headers = { Authorization: `Bearer ${user.token}` };
  const created = await request.post(path, { headers, data: { title: 'Tasks', items: 'Original' } });
  expect(created.status()).toBe(200);
  const checklist = `${path}/${(await created.json())._id}`;
  const readItem = async () => {
    const response = await request.get(checklist, { headers });
    expect(response.status()).toBe(200);
    return (await response.json()).items[0];
  };
  const original = await readItem();
  const edit = data => request.put(`${checklist}/items/${original._id}`, { headers, data });
  const dueAt = '2030-01-01T12:00:00.000Z';
  expect((await edit({ title: {}, isFinished: true, dueAt })).status()).toBe(400);
  expect(await readItem()).toEqual(original);

  await new BoardPage(boardPage).clickCard(board.listIds[0], 'Alpha Card');
  const cp = new CardPage(boardPage);
  await cp.waitForOpen();
  const item = cp.checklistItems('Tasks').filter({ hasText: 'Original' });
  await expect(item).toBeVisible();
  await expect(item).not.toHaveClass(/is-checked/);

  expect((await edit({ title: 'Done', isFinished: 'TRUE', dueAt })).status()).toBe(200);
  expect(await readItem()).toMatchObject({ title: 'Done', isFinished: true, dueAt });
  expect((await edit({ isFinished: 'unchecked' })).status()).toBe(200);
  expect(await readItem()).toMatchObject({ title: 'Done', isFinished: false, dueAt });
  expect((await edit({ isFinished: false, dueAt: null })).status()).toBe(200);
  expect(await readItem()).toMatchObject({ title: 'Done', isFinished: false, dueAt: null });
});
