'use strict';

const { test, expect } = require('../fixtures');
const db = require('../helpers/db');
const { dragCardOnto } = require('../helpers/dragSort');
const { putWithRevision } = require('../helpers/restRevision');

test('list entry rules prompt on card drop and refuse REST moves with missing fields', async ({ boardPage: page, board, request, user }) => {
  const [from, to] = board.listIds;
  const card = db.findOne('cards', { listId: from });
  const field = db.uid('field');
  db.insertOne('customFields', { _id: field, boardIds: [board.boardId], name: 'Waiting for', type: 'text', settings: {} });
  await page.locator('#js-list-' + to + ' .js-open-list-menu').click();
  await page.locator('.js-list-entry-requirements').click();
  const form = page.locator('.js-list-entry-requirements-form');
  await form.locator('input[value="dueAt"]').check();
  await form.locator('input[value="custom:' + field + '"]').check();
  await form.locator('button').click();
  await expect.poll(() => db.findOne('lists', { _id: to }).entryRequirements).toEqual(['dueAt', 'custom:' + field]);
  await page.evaluate(() => Popup.close());

  const cardIn = (id, name) => page.locator('#js-list-' + id + ' .js-minicard', { hasText: name });
  const dialogs = [];
  page.on('dialog', async dialog => { dialogs.push(dialog.message()); await dialog.accept(); });
  await dragCardOnto(page, cardIn(from, 'Alpha Card'), cardIn(to, 'Beta Card'));
  await expect.poll(() => dialogs[0]).toContain('Waiting for');
  expect(db.findOne('cards', { _id: card._id }).listId).toBe(from);

  const url = '/api/boards/' + board.boardId + '/lists/' + from + '/cards/' + card._id;
  const put = data => putWithRevision(request, url, { headers: { Authorization: 'Bearer ' + user.token }, data });
  const refused = await put({ listId: to });
  expect(refused.status(), await refused.text()).toBe(422);
  expect((await refused.json()).missingFields.map(item => item.id)).toEqual(['dueAt', 'custom:' + field]);
  const accepted = await put({ listId: to, dueAt: '2026-12-08T10:00:00Z', customFields: [{ _id: field, value: 'Customer' }] });
  expect(accepted.status(), await accepted.text()).toBe(200);
  expect(db.findOne('cards', { _id: card._id }).listId).toBe(to);
});

test('native board export and import preserve list entry rules with new custom field IDs', async ({ request, board, user }) => {
  const headers = { Authorization: 'Bearer ' + user.token };
  const oldList = db.findOne('lists', { _id: board.listIds[0] });
  const field = db.uid('field');
  db.insertOne('customFields', { _id: field, boardIds: [board.boardId], name: 'Waiting for', type: 'text', settings: {} });
  db.updateOne('lists', { _id: oldList._id }, { $set: { entryRequirements: ['dueAt', 'custom:' + field] } });
  const exported = await request.get('/api/boards/' + board.boardId + '/export', { headers });
  expect(exported.status()).toBe(200);
  const document = await exported.json();
  expect(document.lists.find(list => list._id === oldList._id).entryRequirements).toEqual(['dueAt', 'custom:' + field]);
  const imported = await request.post('/api/boards/import', { headers, data: { board: document } });
  expect(imported.status(), await imported.text()).toBe(200);
  const { _id: boardId } = await imported.json();
  try {
    const newField = db.findOne('customFields', { boardIds: boardId, name: 'Waiting for' });
    expect(newField._id).not.toBe(field);
    const list = db.findOne('lists', { boardId, title: oldList.title });
    expect(list.entryRequirements).toEqual(['dueAt', 'custom:' + newField._id]);
  } finally {
    db.cleanup({ boardIds: [boardId] });
  }
});
