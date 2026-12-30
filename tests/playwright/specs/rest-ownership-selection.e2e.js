'use strict';
const { test, expect } = require('../fixtures');
const db = require('../helpers/db');
const { loginWithToken, openBoard } = require('../helpers/auth');
const { targetsWeLite, openWeLiteBoard } = require('../helpers/welite-auth');

if (targetsWeLite) test.use({ javaScriptEnabled: false });

test('ownership transfer leaves ordinary memberships unchanged and transfers administered boards', async ({ page, request, adminUser, user, user2 }) => {
  const owned = db.seedBoard({ ownerId: user.id, title: 'Owned board' });
  db.addBoardMember({ boardId: owned.boardId, userId: user2.id });
  const memberBefore = db.getBoard(owned.boardId).members[1];
  const ordinary = db.seedBoard({ ownerId: user2.id, title: 'Ordinary membership', cardTitlesPerList: [['Retained card']] });
  const absent = db.seedBoard({ ownerId: user2.id, title: 'Unrelated board' });
  db.addBoardMember({ boardId: ordinary.boardId, userId: user.id });
  db.addBoardMember({ boardId: ordinary.boardId, userId: adminUser.id });
  const ordinaryBefore = db.findOne('boards', { _id: ordinary.boardId });
  const absentBefore = db.findOne('boards', { _id: absent.boardId });
  try {
    if (targetsWeLite) {
      await openWeLiteBoard(page, user, ordinary.boardId);
    } else {
      await loginWithToken(page, user.id, user.token);
      await openBoard(page, ordinary.boardId, ordinary.slug);
    }
    const retainedCard = targetsWeLite
      ? page.getByRole('link', { name: 'Retained card', exact: true })
      : page.locator('.minicard-title').filter({ hasText: 'Retained card' });
    await expect(retainedCard).toBeVisible();
    const response = await request.put(`/api/users/${user.id}`, {
      headers: { Authorization: `Bearer ${adminUser.token}` }, data: { action: 'takeOwnership' },
    });
    expect(response.status()).toBe(200);
    expect(await response.json()).toEqual([{ _id: owned.boardId, title: 'Owned board' }]);
    await expect.poll(() => db.findOne('boards', { _id: owned.boardId }).members.some(m => m.userId === adminUser.id && m.isAdmin)).toBe(true);
    expect(db.findOne('boards', { _id: owned.boardId }).members.some(m => m.userId === user.id)).toBe(false);
    // The transfer preserves unrelated members and their positions.
    expect(db.getBoard(owned.boardId).members[1]).toEqual(memberBefore);
    expect(db.findOne('boards', { _id: ordinary.boardId })).toEqual(ordinaryBefore);
    expect(db.findOne('boards', { _id: absent.boardId })).toEqual(absentBefore);
    const repeated = await request.put(`/api/users/${user.id}`, {
      headers: { Authorization: `Bearer ${adminUser.token}` }, data: { action: 'takeOwnership' },
    });
    expect(repeated.status()).toBe(200);
    expect(await repeated.json()).toEqual([]);
    expect(db.findOne('boards', { _id: ordinary.boardId })).toEqual(ordinaryBefore);
    await page.reload();
    await expect(retainedCard).toBeVisible();
    if (targetsWeLite) expect(await page.context().cookies()).toEqual([]);
  } finally {
    db.cleanup({ boardIds: [owned.boardId, ordinary.boardId, absent.boardId] });
  }
});

test('taking ownership back gives the returning owner the active board admin role', async ({ page, request, adminUser }) => {
  const otherAdmin = db.seedUser({ isAdmin: true });
  const board = db.seedBoard({ ownerId: otherAdmin.id, title: 'Shared board' });
  try {
    db.addBoardMember({ boardId: board.boardId, userId: adminUser.id, isAdmin: true });
    for (const [from, to] of [[adminUser, otherAdmin], [otherAdmin, adminUser]]) {
      const response = await request.put(`/api/users/${from.id}`, {
        headers: { Authorization: `Bearer ${to.token}` }, data: { action: 'takeOwnership' },
      });
      expect(response.status()).toBe(200);
      expect(await response.json()).toEqual([{ _id: board.boardId, title: 'Shared board' }]);
      const members = db.getBoard(board.boardId).members;
      expect(members.filter(m => m.userId === to.id)).toMatchObject([{ isActive: true, isAdmin: true }]);
      expect(members.filter(m => m.userId === from.id)).toMatchObject([{ isActive: false, isAdmin: false }]);
    }

    if (targetsWeLite) {
      await openWeLiteBoard(page, adminUser, board.boardId);
      await expect(page.getByText('Shared board', { exact: true }).first()).toBeVisible();
    } else {
      await loginWithToken(page, adminUser.id, adminUser.token);
      await openBoard(page, board.boardId, board.slug);
      await page.locator('.board-header-controls .js-change-visibility').click();
      await expect(page.locator('.js-select-visibility .fa-lock')).toBeVisible();
    }
  } finally {
    db.cleanup({ boardIds: [board.boardId], userIds: [otherAdmin.id] });
  }
});

test('ownership transfer handles old duplicate entries and preserves other members', async ({ request, adminUser, user, user2, board }) => {
  const [owner] = db.getBoard(board.boardId).members;
  const inactive = { ...owner, isActive: false, isAdmin: false };
  const other = { ...owner, userId: user2.id };
  db.updateOne('boards', { _id: board.boardId }, { $set: {
    members: [inactive, owner, other, { ...inactive, userId: adminUser.id }],
  } });

  const response = await request.put(`/api/users/${user.id}`, {
    headers: { Authorization: `Bearer ${adminUser.token}` }, data: { action: 'takeOwnership' },
  });
  expect(response.status()).toBe(200);
  expect((await response.json()).map(b => b._id)).toEqual([board.boardId]);
  const members = db.getBoard(board.boardId).members;
  expect(members[2]).toEqual(other);
  expect(members.filter(m => m.userId === adminUser.id)).toMatchObject([{ isActive: true, isAdmin: true }]);
  expect(members.some(m => m.userId === user.id && (m.isActive || m.isAdmin))).toBe(false);
});

test('taking ownership from yourself preserves board membership', async ({ request, adminUser, board }) => {
  db.addBoardMember({ boardId: board.boardId, userId: adminUser.id, isAdmin: true });
  const before = db.findOne('boards', { _id: board.boardId }).members;
  const response = await request.put(`/api/users/${adminUser.id}`, {
    headers: { Authorization: `Bearer ${adminUser.token}` }, data: { action: 'takeOwnership' },
  });
  expect(response.status()).toBe(200);
  expect(db.findOne('boards', { _id: board.boardId }).members).toEqual(before);
  expect(await response.json()).toEqual([]);
});

test('ordinary users cannot request ownership transfer', async ({ request, user, user2, board }) => {
  const before = db.findOne('boards', { _id: board.boardId });
  for (const headers of [{}, { Authorization: `Bearer ${user2.token}` }]) {
    const response = await request.put(`/api/users/${user.id}`, { headers, data: { action: 'takeOwnership' } });
    expect([401, 403]).toContain(response.status());
    expect(db.findOne('boards', { _id: board.boardId })).toEqual(before);
  }
});

test('accepting an old invitation after a transfer cannot restore the former owner', async ({
  page, request, adminUser, user, board,
}) => {
  test.skip(targetsWeLite, 'Exercises the Meteor invitation method');
  db.addBoardMember({ boardId: board.boardId, userId: adminUser.id });
  db.updateOne('users', { _id: user.id }, { $addToSet: { 'profile.invitedBoards': board.boardId } });
  await loginWithToken(page, user.id, user.token);
  const response = await request.put(`/api/users/${user.id}`, {
    headers: { Authorization: `Bearer ${adminUser.token}` }, data: { action: 'takeOwnership' },
  });
  expect(response.status()).toBe(200);
  const before = db.getBoard(board.boardId).members;
  expect(before.find(m => m.userId === user.id)).toMatchObject({ isActive: false, isAdmin: false });
  expect(await page.evaluate(id => window.Meteor.callAsync('acceptInvite', id), board.boardId)).toBe(false);
  expect(db.getBoard(board.boardId).members).toEqual(before);
  expect(db.findOne('users', { _id: user.id }).profile.invitedBoards).not.toContain(board.boardId);
});
