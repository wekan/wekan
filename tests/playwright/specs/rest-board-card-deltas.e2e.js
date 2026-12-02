'use strict';

const { putWithRevision } = require('../helpers/restRevision');

const { test, expect } = require('../fixtures');
const db = require('../helpers/db');

test('board card sync returns changed cards, departures and conditional responses (#6960)', async ({
  request, user, user2, board,
}) => {
  const base = `/api/boards/${board.boardId}`;
  const headers = { Authorization: `Bearer ${user.token}` };
  const path = card => `${base}/lists/${card.listId}/cards/${card._id}`;
  const listing = await request.get(`${base}/cards`, { headers });
  expect(listing.status()).toBe(200);
  const items = await listing.json();
  expect(items).toHaveLength(3);
  for (const card of items) {
    expect(card).toMatchObject({
      boardId: board.boardId,
      listId: expect.any(String),
      swimlaneId: board.swimlaneId,
      createdAt: expect.any(String),
      userId: user.id,
      commentsCount: 0,
    });
  }
  for (const endpoint of [`${base}/cards`, `${base}/lists`, `${base}/lists/${board.listIds[0]}/cards`,
    `${base}/swimlanes/${board.swimlaneId}/cards`]) {
    const full = await request.get(endpoint, { headers });
    const etag = full.headers().etag;
    expect(etag).toBeTruthy();
    const unchanged = await request.get(endpoint, { headers: { ...headers, 'If-None-Match': `W/${etag}` } });
    expect(unchanged.status()).toBe(304);
    expect(await unchanged.text()).toBe('');
  }
  expect((await request.get(`${base}/cards?modifiedSince=bad`, { headers })).status()).toBe(400);
  const denied = await request.get(`${base}/cards`, {
    headers: { Authorization: `Bearer ${user2.token}`, 'If-None-Match': listing.headers().etag },
  });
  expect(denied.status()).toBeGreaterThanOrEqual(400);

  const [archived, deleted, moved] = items;
  const destination = db.seedBoard({ ownerId: user.id });
  try {
    const since = new Date().toISOString();
    const delta = `${base}/cards?modifiedSince=${encodeURIComponent(since)}`;
    expect((await request.post(`${path(archived)}/archive`, { headers })).status()).toBe(200);
    expect((await request.delete(path(deleted), { headers })).status()).toBe(200);
    expect((await putWithRevision(request, path(moved), { headers, data: {
      newBoardId: destination.boardId,
      newListId: destination.listIds[0],
      newSwimlaneId: destination.swimlaneId,
    } })).status()).toBe(200);
    const changed = await request.get(delta, { headers });
    expect(changed.status()).toBe(200);
    expect(await changed.json()).toEqual({ cards: [], removedIds: items.map(card => card._id).sort() });

    expect((await request.post(`${path(archived)}/unarchive`, { headers })).status()).toBe(200);
    const restored = await request.get(delta, { headers: { ...headers, 'If-None-Match': changed.headers().etag } });
    expect(restored.status()).toBe(200);
    expect(await restored.json()).toMatchObject({
      cards: [expect.objectContaining({ _id: archived._id })],
      removedIds: [deleted._id, moved._id].sort(),
    });
  } finally {
    db.cleanup({ boardIds: [destination.boardId] });
  }
});
