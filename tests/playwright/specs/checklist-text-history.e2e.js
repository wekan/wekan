'use strict';

const { test, expect } = require('../fixtures');
const db = require('../helpers/db');
const BoardPage = require('../pages/BoardPage');
const CardPage = require('../pages/CardPage');
const { loginWithToken, openBoard } = require('../helpers/auth');

function seedChecklist(board, user) {
  const cardId = db.findCardIdByTitle({ boardId: board.boardId, title: 'Alpha Card' });
  const checklistId = db.uid('checklist');
  const scope = { boardId: board.boardId, cardId, checklistId };
  const keepId = db.uid('item');
  const dropId = db.uid('item');
  const dueAt = new Date('2027-01-03T10:00:00.000Z');
  db.insertOne('checklists', { _id: checklistId, boardId: board.boardId, cardId, title: 'Text review', sort: 0 });
  db.insertMany('checklistItems', [
    { ...scope, _id: keepId, title: 'Keep me', sort: 5, isFinished: false, dueAt },
    { ...scope, _id: dropId, title: 'Remove me', sort: 8, isFinished: false, assigneeId: user.id },
  ]);
  return { checklistId, keepId, dropId, dueAt, scope };
}

function call(page, method, ...args) {
  return page.evaluate(({ method, args }) => Meteor.callAsync(method, ...args), { method, args });
}

test('Checklist text preview, stale confirmation, and one-step undo and redo', async ({ page, board, user }) => {
  const { checklistId, keepId, dropId, dueAt, scope } = seedChecklist(board, user);
  const items = () => db.find('checklistItems', scope);
  const rows = { entityId: checklistId, 'newContent.field': 'checklistItemsAsText' };
  db.updateOne('users', { _id: user.id }, { $set: { 'profile.keyboardShortcuts': true } });
  await loginWithToken(page, user.id, user.token);
  await openBoard(page, board.boardId, board.slug);
  const card = new CardPage(page);
  await new BoardPage(page).clickCard(board.listIds[0], 'Alpha Card');
  await card.waitForOpen();
  const openEditor = async () => {
    await card.root.locator('.js-open-checklist-details-menu').click();
    await page.locator('.js-edit-checklist-items-as-text').click();
  };
  const form = page.locator('.js-edit-checklist-items-as-text-form');
  const draft = '[ ] New item\n[x] Keep me';

  await openEditor();
  await form.locator('textarea').fill(draft);
  await form.getByRole('button', { name: 'Preview', exact: true }).click();
  await expect(form.locator('li')).toContainText('Remove me');
  await expect(form.locator('li')).toContainText('Assignee');
  expect(items()).toHaveLength(2);
  expect(db.countDocuments('changeHistory', rows)).toBe(0);
  await form.getByRole('button', { name: 'Back', exact: true }).click();
  await expect(form.locator('textarea')).toHaveValue(draft);
  await form.getByRole('button', { name: 'Preview', exact: true }).click();
  await form.getByRole('button', { name: 'Cancel', exact: true }).click();
  await expect(form).toHaveCount(0);
  expect(db.findOne('checklistItems', { _id: dropId })).toBeTruthy();

  await page.locator('.js-edit-checklist-items-as-text').click();
  await form.locator('textarea').fill(draft);
  await form.getByRole('button', { name: 'Preview', exact: true }).click();
  await expect(form.locator('li')).toContainText('Remove me');
  db.updateOne('checklistItems', { _id: dropId }, { $set: { dueAt } });
  await form.getByRole('button', { name: 'Confirm', exact: true }).click();
  await expect(form.getByRole('alert')).toBeVisible();
  await expect(form.locator('li')).toContainText('Due');
  expect(items()).toHaveLength(2);
  expect(db.countDocuments('changeHistory', rows)).toBe(0);
  await form.getByRole('button', { name: 'Confirm', exact: true }).click();
  await expect(form).toHaveCount(0);
  expect(db.countDocuments('changeHistory', rows)).toBe(1);
  const originalRow = db.findOne('changeHistory', rows);
  const created = db.findOne('checklistItems', { ...scope, title: 'New item' });
  expect(created.sort).toBe(0);
  expect(db.findOne('checklistItems', { _id: keepId })).toMatchObject({
    sort: 1, isFinished: true, dueAt: dueAt.toISOString(),
  });
  expect(db.findOne('checklistItems', { _id: dropId })).toBeNull();

  expect(await call(page, 'changeHistory.undoLast', board.boardId)).toMatchObject({ undone: true });
  expect(db.findOne('checklistItems', { _id: created._id })).toBeNull();
  expect(db.findOne('checklistItems', { _id: keepId })).toMatchObject({ sort: 5, isFinished: false });
  expect(db.findOne('checklistItems', { _id: dropId })).toMatchObject({
    sort: 8, assigneeId: user.id, dueAt: dueAt.toISOString(),
  });
  expect(await call(page, 'changeHistory.redoLast', board.boardId)).toMatchObject({ redone: true });
  expect(db.findOne('checklistItems', { _id: created._id })).toBeTruthy();
  expect(db.findOne('checklistItems', { _id: dropId })).toBeNull();

  await page.locator('body').click({ position: { x: 5, y: 5 } });
  await page.keyboard.press('Control+z');
  await expect.poll(() => db.findOne('checklistItems', { _id: dropId })).toBeTruthy();
  expect(await call(page, 'changeHistory.restore', [originalRow._id])).toMatchObject({ restored: 1 });
  expect(db.findOne('checklistItems', { _id: created._id })).toBeTruthy();
  expect(db.findOne('checklistItems', { _id: dropId })).toBeNull();

  // An intervening item edit must not be overwritten by undoing the bulk save.
  db.updateOne('checklistItems', { _id: created._id }, { $set: { dueAt } });
  expect(await call(page, 'changeHistory.undoLast', board.boardId)).toMatchObject({ undone: false });
  expect(db.findOne('checklistItems', { _id: created._id })).toMatchObject({ dueAt: dueAt.toISOString() });
});

test('A user outside the board cannot preview or confirm a checklist edit', async ({ page, board, user, user2 }) => {
  const { checklistId, scope } = seedChecklist(board, user);
  await loginWithToken(page, user2.id, user2.token);
  for (const token of ['', 'a'.repeat(64)]) {
    const error = await page.evaluate(async ({ checklistId, token }) => {
      try {
        await Meteor.callAsync('checklists.editItemsAsText', checklistId, '', token);
      } catch (error) {
        return error.error;
      }
    }, { checklistId, token });
    expect(error).toBe('error-notAllowed');
  }
  expect(db.countDocuments('checklistItems', scope)).toBe(2);
});
