'use strict';

const { test, expect } = require('../fixtures');
const db = require('../helpers/db');

test('#6977: board members can look up names and roles without email addresses', async ({ request, user, user2, board }) => {
  const inactive = db.seedUser();
  const outsider = db.seedUser();
  const missingId = db.uid('missing-member');
  const path = '/api/boards/' + board.boardId + '/members';
  const authorization = token => ({ headers: { Authorization: 'Bearer ' + token } });
  try {
    db.updateOne('boards', { _id: board.boardId }, {
      $set: { permission: 'public' },
      $push: { members: { $each: [
        { userId: user2.id, isActive: true, isReadOnly: true },
        { userId: inactive.id, isActive: false, isWorker: true },
        { userId: missingId, isActive: true },
      ] } },
    });
    db.updateOne('users', { _id: user2.id }, {
      $set: { 'profile.fullname': 'Directory Member', 'profile.initials': 'DM' },
    });
    const unauthenticated = await request.get(path);
    expect(unauthenticated.status()).toBe(401);
    for (const token of [outsider.token, inactive.token]) {
      const denied = await request.get(path, authorization(token));
      expect(denied.status()).toBe(403);
      expect(JSON.stringify(await denied.json())).not.toContain('Directory Member');
    }
    const missing = await request.get('/api/boards/' + db.uid('missing-board') + '/members', authorization(user2.token));
    expect(missing.status()).toBe(404);

    const response = await request.get(path, authorization(user2.token));
    expect(response.status()).toBe(200);
    expect(response.headers()['cache-control']).toContain('no-store');
    const members = await response.json();
    const expected = (id, isActive, role, fullname, initials) => ({
      userId: id,
      username: db.findOne('users', { _id: id })?.username ?? null,
      fullname, initials, isActive, role,
    });
    expect(members).toEqual([
      expected(user.id, true, 'board-admin', 'E2E Test User', null),
      expected(user2.id, true, 'read-only', 'Directory Member', 'DM'),
      expected(inactive.id, false, null, 'E2E Test User', null),
      expected(missingId, true, 'normal', null, null),
    ]);
  } finally {
    db.cleanup({ userIds: [inactive.id, outsider.id] });
  }
});
