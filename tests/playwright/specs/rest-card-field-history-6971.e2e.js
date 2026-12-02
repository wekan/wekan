'use strict';

const { test, expect } = require('../fixtures');
const db = require('../helpers/db');

test('#6971: read card deadline and list history through REST', async ({ request, user, user2, board }) => {
  const card = db.findOne('cards', { boardId: board.boardId, title: 'Alpha Card' });
  const url = '/api/boards/' + board.boardId + '/cards/' + card._id + '/history';
  const auth = token => ({ headers: { Authorization: 'Bearer ' + token } });
  const date = new Date('2026-12-01T10:00:00Z');
  const before = new Date('2026-12-02T10:00:00Z');
  const after = new Date('2026-12-03T10:00:00Z');
  const base = { boardId: board.boardId, cardId: card._id, entityType: 'card', entityId: card._id,
    changeType: 'edited', userId: user.id, createdAt: date };
  try {
    db.insertOne('changeHistory', { ...base, _id: db.uid('history'), group: 'dates',
      previousContent: { field: 'dueAt', value: before.getTime(), isDate: true },
      newContent: { field: 'dueAt', value: after.getTime(), isDate: true },
    });
    db.insertOne('changeHistory', { ...base, _id: db.uid('history'), group: 'position',
      previousContent: { boardId: board.boardId, listId: card.listId },
      newContent: { boardId: board.boardId, listId: board.listIds[1] },
    });
    expect((await request.get(url + '?field=dueAt')).status()).toBe(401);
    expect((await request.get(url + '?field=dueAt', auth(user2.token))).status()).toBe(403);
    const response = await request.get(url + '?field=dueAt', auth(user.token));
    expect(response.status()).toBe(200);
    expect(await response.json()).toEqual([{
      date: date.toISOString(), userId: user.id, oldValue: before.toISOString(), newValue: after.toISOString(),
    }]);
    const positions = await request.get(url + '?field=listId', auth(user.token));
    expect(positions.status()).toBe(200);
    expect(await positions.json()).toEqual([{
      date: date.toISOString(), userId: user.id, oldValue: card.listId, newValue: board.listIds[1],
    }]);
    const empty = await request.get(url + '?field=dueAt&limit=1&offset=1', auth(user.token));
    expect(await empty.json()).toEqual([]);
    expect((await request.get(url + '?field=description', auth(user.token))).status()).toBe(400);
  } finally {
    db.deleteMany('changeHistory', { boardId: board.boardId, entityId: card._id });
  }
});
