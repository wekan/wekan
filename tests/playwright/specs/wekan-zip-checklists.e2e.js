'use strict';

const JSZip = require('jszip');
const { test, expect } = require('../fixtures');
const db = require('../helpers/db');
const BoardPage = require('../pages/BoardPage');
const CardPage = require('../pages/CardPage');

test('ZIP import beside a checklist adds only checklists and items to its card', async ({ boardPage: page, board, user, user2 }) => {
  const { boardId } = board;
  const cardId = db.findCardIdByTitle({ boardId, title: 'Alpha Card' });
  const checklistId = db.uid('checklist');
  const nextId = db.uid('checklist');
  db.insertMany('checklists', [
    { _id: checklistId, boardId, cardId, title: 'Before', sort: 1, createdAt: new Date() },
    { _id: nextId, boardId, cardId, title: 'After', sort: 1, createdAt: new Date() },
  ]);
  try {
    const doc = {
      _format: 'wekan-board-1.0.0',
      swimlanes: [{ _id: 'lane', title: 'Source lane' }],
      lists: [{ _id: 'list', swimlaneId: 'lane', title: 'Source list' }],
      cards: [{ _id: 'card', swimlaneId: 'lane', listId: 'list', title: 'Source card' }],
      checklists: [
        { _id: 'release', cardId: 'card', title: 'Publish', sort: 20 },
        { _id: 'tasks', cardId: 'card', title: 'Review', sort: 10 },
      ],
      checklistItems: [{ _id: 'item', cardId: 'card', checklistId: 'tasks', title: 'Read draft', sort: 0 }],
    };
    const data = await new JSZip().file('wekan.json', JSON.stringify(doc)).generateAsync({ type: 'nodebuffer' });
    const upload = params => page.request.post('/api/import/zip', {
      params: { boardId, authToken: user.token, checklistId, ...params },
      headers: { 'Content-Type': 'application/zip' }, data,
    });
    // Copies can share a sort value, and repeated insertions can exhaust the gap.
    expect((await upload()).status()).toBe(400);
    db.updateOne('checklists', { _id: nextId }, { $set: { sort: 1 + Number.EPSILON } });
    expect((await upload()).status()).toBe(400);
    expect(db.countDocuments('checklists', { cardId })).toBe(2);
    expect(db.countDocuments('checklistItems', { cardId })).toBe(0);

    db.updateOne('checklists', { _id: nextId }, { $set: { sort: 2 } });
    const result = await upload();
    expect(result.status()).toBe(200);
    expect((await result.json()).counts).toMatchObject({ swimlanes: 0, lists: 0, cards: 0, checklists: 2 });
    expect((await upload({ checklistId: 'missing' })).status()).toBe(400);
    expect((await upload({ checklistId: 'bad id' })).status()).toBe(400);
    const filtered = await upload({ fields: 'comments' });
    expect(filtered.status()).toBe(200);
    expect((await filtered.json()).counts.checklists).toBe(0);

    db.addBoardMember({ boardId, userId: user2.id });
    db.updateOne('lists', { _id: board.listIds[0] }, { $set: { 'roleExceptions.normal.write': false } });
    expect((await upload({ authToken: user2.token })).status()).toBe(403);
    db.updateOne('lists', { _id: board.listIds[0] }, { $unset: { roleExceptions: '' } });
    db.updateOne('boards', { _id: boardId, 'members.userId': user2.id },
      { $set: { 'members.$.isNormalAssignedOnly': true } });
    expect((await upload({ authToken: user2.token })).status()).toBe(403);

    expect(db.countDocuments('checklists', { boardId })).toBe(4);
    expect(db.countDocuments('swimlanes', { boardId })).toBe(1);
    expect(db.countDocuments('lists', { boardId })).toBe(board.listIds.length);
    expect(db.countDocuments('cards', { boardId })).toBe(3);
    const copy = db.findOne('checklists', { boardId, cardId, title: 'Review' });
    expect(copy.sort).toBeGreaterThan(1);
    expect(copy.sort).toBeLessThan(2);
    expect(db.findOne('checklistItems', { checklistId: copy._id })).toMatchObject({ boardId, cardId, title: 'Read draft' });

    await new BoardPage(page).clickCard(board.listIds[0], 'Alpha Card');
    const card = new CardPage(page);
    await card.waitForOpen();
    await expect(card.root.locator('.js-checklist .checklist-title')).toHaveText(['Before', 'Review', 'Publish', 'After']);
    await expect(card.checklistItems('Review')).toContainText('Read draft');
  } finally {
    db.deleteMany('checklistItems', { boardId });
    db.deleteMany('checklists', { boardId });
  }
});
