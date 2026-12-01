'use strict';

const { test, expect } = require('../fixtures');
const db = require('../helpers/db');

test('reordering a swimlane keeps the same active swimlanes', async ({ request, user, board }) => {
  const url = `/api/boards/${board.boardId}/swimlanes`;
  const headers = { Authorization: `Bearer ${user.token}` };
  const created = await request.post(url, { headers, data: { title: 'Second lane' } });
  expect(created.status()).toBe(200);
  const { _id } = await created.json();

  const moved = await request.post(`${url}/${_id}/move`, { headers, data: { position: 0 } });
  expect(moved.status()).toBe(200);
  const lanes = db.find('swimlanes', { boardId: board.boardId, archived: false });
  expect(lanes.sort((a, b) => a.sort - b.sort).map(lane => lane._id)).toEqual([_id, board.swimlaneId]);
});

test('cross-board moves replace the source swimlane only when it was the last one', async ({ request, user, board }) => {
  const destination = db.seedBoard({ ownerId: user.id });
  const headers = { Authorization: `Bearer ${user.token}` };
  try {
    const moved = await request.post(`/api/boards/${board.boardId}/swimlanes/${board.swimlaneId}/move`, {
      headers,
      data: { toBoardId: destination.boardId },
    });
    expect(moved.status()).toBe(200);
    expect(db.findOne('swimlanes', { _id: board.swimlaneId }).boardId).toBe(destination.boardId);
    expect(db.find('swimlanes', { boardId: board.boardId, archived: false })).toHaveLength(1);

    const returned = await request.post(`/api/boards/${destination.boardId}/swimlanes/${board.swimlaneId}/move`, {
      headers,
      data: { toBoardId: board.boardId },
    });
    expect(returned.status()).toBe(200);
    const remaining = db.find('swimlanes', { boardId: destination.boardId, archived: false });
    expect(remaining.map(lane => lane._id)).toEqual([destination.swimlaneId]);
  } finally {
    db.cleanup({ boardIds: [destination.boardId] });
  }
});

test('moving the last active swimlane preserves archived lanes and replaces a moved default', async ({ request, user, board }) => {
  const lane = db.findOne('swimlanes', { _id: board.swimlaneId });
  const archivedId = `${board.boardId}-default`;
  db.insertOne('swimlanes', { ...lane, _id: archivedId, archived: true });
  const archivedBeforeMove = db.findOne('swimlanes', { _id: archivedId });
  const destination = db.seedBoard({ ownerId: user.id });
  try {
    let laneId = board.swimlaneId;
    // Move the original lane, then move the replacement it leaves behind.
    for (let move = 0; move < 2; move++) {
      const response = await request.post(`/api/boards/${board.boardId}/swimlanes/${laneId}/move`, {
        headers: { Authorization: `Bearer ${user.token}` },
        data: { toBoardId: destination.boardId },
      });
      expect(response.status()).toBe(200);
      expect(db.findOne('swimlanes', { _id: laneId }).boardId).toBe(destination.boardId);
      const active = db.find('swimlanes', { boardId: board.boardId, archived: false });
      expect(active).toHaveLength(1);
      laneId = active[0]._id;
    }
    expect(db.findOne('swimlanes', { _id: archivedId })).toEqual(archivedBeforeMove);
  } finally {
    db.cleanup({ boardIds: [destination.boardId] });
  }
});

test('moving a swimlane keeps a legacy unarchived lane as the only source lane', async ({ request, user, board }) => {
  const lane = db.findOne('swimlanes', { _id: board.swimlaneId });
  delete lane.archived;
  const legacyId = `${board.boardId}-legacy`;
  db.insertOne('swimlanes', { ...lane, _id: legacyId });
  const destination = db.seedBoard({ ownerId: user.id });
  try {
    const response = await request.post(`/api/boards/${board.boardId}/swimlanes/${board.swimlaneId}/move`, {
      headers: { Authorization: `Bearer ${user.token}` },
      data: { toBoardId: destination.boardId },
    });
    expect(response.status()).toBe(200);
    expect(db.findOne('swimlanes', { _id: board.swimlaneId }).boardId).toBe(destination.boardId);
    expect(db.find('swimlanes', { boardId: board.boardId }).map(lane => lane._id)).toEqual([legacyId]);
  } finally {
    db.cleanup({ boardIds: [destination.boardId] });
  }
});
