'use strict';

const { test, expect } = require('../fixtures');
const db = require('../helpers/db');
const { writeWithRevision } = require('../helpers/restRevision');

test('saving an unattached custom field reports a conflict and writes no value (#6958)', async ({
  request, user, board,
}) => {
  const card = db.findOne('cards', { boardId: board.boardId, title: 'Alpha Card' });
  const base = `/api/boards/${board.boardId}`;
  const headers = { Authorization: `Bearer ${user.token}` };
  const creation = await request.post(`${base}/custom-fields`, {
    headers, data: { name: 'Manual field', type: 'text', settings: {}, showOnCard: true, automaticallyOnCard: false },
  });
  expect(creation.status()).toBe(200);
  const { _id } = await creation.json();
  const field = `${base}/lists/${card.listId}/cards/${card._id}/customFields/${_id}`;
  try {
    const refused = await writeWithRevision(request, 'POST', field, { headers, data: { value: 'New value' } }, '/api/cards/' + card._id);
    expect(refused.status()).toBe(409);
    expect(db.getCard(card._id).customFields).toEqual([]);

    db.updateOne('cards', { _id: card._id }, { $set: { customFields: [{ _id, value: 'Previous value' }] } });
    expect((await writeWithRevision(request, 'POST', field, { headers, data: { value: 'New value' } }, '/api/cards/' + card._id)).status()).toBe(200);
    expect(db.getCard(card._id).customFields).toEqual([{ _id, value: 'New value' }]);
  } finally {
    db.deleteOne('customFields', { _id });
  }
});
