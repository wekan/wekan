'use strict';

const { test, expect } = require('../fixtures');
const db = require('../helpers/db');

for (const { name, sourceIndex, position, prepare, expectedOrder } of [
  { name: 'places a newly created list last', sourceIndex: 2, position: 2, expectedOrder: ['List A', 'List B', 'List C'] },
  { name: 'places a matching list first', sourceIndex: 1, position: 0, expectedOrder: ['List B', 'List A'] },
  { name: 'keeps a matching list in place without a position', sourceIndex: 1, expectedOrder: ['List A', 'List B'] },
  { name: 'appends for a nonnumeric position', sourceIndex: 0, position: { toString: null }, expectedOrder: ['List B', 'List A'] },
  {
    name: 'inserts before a list with no sort', sourceIndex: 2, position: 0,
    prepare: ([first]) => db.updateOne('lists', { _id: first }, { $unset: { sort: '' } }),
    expectedOrder: ['List C', 'List A', 'List B'],
  },
  {
    name: 'inserts between lists with equal sorts', sourceIndex: 2, position: 1,
    prepare: (ids) => db.updateMany('lists', { _id: { $in: ids } }, { $set: { sort: 1 } }),
  },
  {
    name: 'counts only visible lists', sourceIndex: 2, position: 1,
    prepare: ([first]) => db.updateOne('lists', { _id: first }, { $set: { deletedAt: new Date() } }),
    expectedOrder: ['List B', 'List C'],
  },
  {
    name: 'creates a visible replacement for a soft-deleted matching list', sourceIndex: 0, position: 1,
    prepare: ([first]) => db.updateOne('lists', { _id: first }, { $set: { deletedAt: new Date() } }),
    expectedOrder: ['List B', 'List A'],
  },
]) {
  test(`a cross-board list move ${name}`, async ({ request, user, board }) => {
    const destination = db.seedBoard({ ownerId: user.id, listCount: 2 });
    try {
      if (prepare) prepare(destination.listIds);
      const sourceId = board.listIds[sourceIndex];
      const source = db.findOne('lists', { _id: sourceId });
      const card = db.findOne('cards', { listId: sourceId });
      const existing = db.findOne('lists', {
        boardId: destination.boardId, title: source.title, archived: false, deletedAt: null,
      });
      const response = await request.post(`/api/boards/${board.boardId}/lists/${sourceId}/move`, {
        headers: { Authorization: `Bearer ${user.token}` },
        data: { toBoardId: destination.boardId, toSwimlaneId: destination.swimlaneId, position },
      });
      expect(response.status()).toBe(200);
      const lists = db.find('lists', { boardId: destination.boardId, archived: false, deletedAt: null });
      for (const list of lists) expect(Number.isFinite(list.sort)).toBe(true);
      lists.sort((a, b) => a.sort - b.sort);
      if (expectedOrder) {
        expect(lists.map(list => list.title)).toEqual(expectedOrder);
      } else {
        expect(lists).toHaveLength(3);
        expect(lists[1].title).toBe('List C');
        expect(lists[0].sort).toBeLessThan(lists[1].sort);
        expect(lists[1].sort).toBeLessThan(lists[2].sort);
      }
      const target = lists.find(list => list.title === source.title);
      expect(target).toBeDefined();
      if (existing) expect(target._id).toBe(existing._id);
      expect(db.findOne('cards', { _id: card._id })).toMatchObject({
        boardId: destination.boardId, swimlaneId: destination.swimlaneId, listId: target._id,
      });
    } finally {
      db.cleanup({ boardIds: [destination.boardId] });
    }
  });
}
