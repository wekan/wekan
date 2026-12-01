'use strict';

const { test, expect } = require('../fixtures');
const db = require('../helpers/db');
const { navigateInApp } = require('../helpers/auth');

test('board settings, card entry and REST agree on personal effort totals (#6959)', async ({
  boardPage: page, board, user, user2, request,
}) => {
  const card = db.findOne('cards', { boardId: board.boardId, title: 'Alpha Card' });
  db.addBoardMember({ boardId: board.boardId, userId: user2.id });
  db.updateOne('cards', { _id: card._id }, { $set: { assignees: [user.id, user2.id] } });
  const base = `/api/boards/${board.boardId}`;
  const effortPath = id => `${base}/cards/${card._id}/assignee-effort/${id}`;
  const options = token => ({ headers: { Authorization: `Bearer ${token}` } });
  const put = (id, token, data) => request.put(effortPath(id), { ...options(token), data });

  expect((await put(user.id, user.token, { estimated: 15, remaining: 4 })).status()).toBe(409);
  expect(await (await request.get(`/api/cards/${card._id}`, options(user.token))).json())
    .not.toHaveProperty('assigneeEffort');

  await page.evaluate(() => {
    Popup.open('boardCardSettings').call({ currentData: () => ({}) }, {
      currentTarget: document.body, target: document.body, preventDefault() {}, stopPropagation() {},
    });
  });
  const settings = page.locator('.js-assignee-effort-settings');
  await settings.locator('[name=enabled]').check();
  await settings.locator('[name=unit]').selectOption('days');
  await settings.locator('[name=writers]').selectOption('self');
  await settings.locator('button[type=submit]').click();
  await expect.poll(() => db.findOne('boards', { _id: board.boardId }).assigneeEffortSettings)
    .toMatchObject({ enabled: true, unit: 'days', writers: 'self' });

  expect((await put(user2.id, user.token, { estimated: 8, remaining: 4 })).status()).toBe(403);
  expect((await put(user2.id, user2.token, { estimated: 5, remaining: -1 })).status()).toBe(400);
  expect((await put(user2.id, user2.token, { estimated: 5, remaining: 0 })).status()).toBe(200);

  await page.evaluate(() => Popup.close());
  await navigateInApp(page, `/b/${board.boardId}/${board.slug}/${card._id}`);
  const mine = page.locator(`.js-assignee-effort-row[data-assignee-id="${user.id}"]`);
  await mine.locator('[name=estimated]').fill('15');
  await mine.locator('[name=remaining]').fill('4');
  await mine.locator('.primary').click();
  await expect.poll(async () => {
    const response = await request.get(`/api/cards/${card._id}`, options(user.token));
    return (await response.json()).assigneeEffort?.totals;
  }).toEqual({ estimated: 20, remaining: 4 });
  const other = page.locator(`.js-assignee-effort-row[data-assignee-id="${user2.id}"]`);
  await expect(other.locator('[name=remaining]')).toBeDisabled();
  await expect(other.locator('[name=remaining]')).toHaveValue('0');

  const listing = await request.get(`${base}/lists/${card.listId}/cards`, options(user.token));
  expect(listing.status()).toBe(200);
  expect((await listing.json()).find(item => item._id === card._id).assigneeEffort).toMatchObject({
    unit: 'days', totals: { estimated: 20, remaining: 4 },
  });

  const loads = await page.evaluate(async ({ boardId, ids }) => {
    const report = await Meteor.callAsync('workloadReport', {
      boardIds: [boardId], from: new Date().toISOString().slice(0, 10), weeks: 1,
    });
    return ids.map(id => report.people.find(person => person.userId === id).unscheduledHours);
  }, { boardId: board.boardId, ids: [user.id, user2.id] });
  expect(loads).toEqual([32, 0]);

  const saveSettings = writers => page.evaluate(({ boardId, writers }) =>
    Meteor.callAsync('assigneeEffort.settings', boardId, { enabled: true, unit: 'hours', writers }),
  { boardId: board.boardId, writers });
  await saveSettings('admins');
  expect((await put(user2.id, user2.token, { estimated: 40, remaining: 2 })).status()).toBe(403);
  expect((await put(user2.id, user.token, { estimated: 40, remaining: 2 })).status()).toBe(200);
  await saveSettings('members');
  expect((await put(user.id, user2.token, { clear: true })).status()).toBe(200);
  const updated = await request.get(`/api/cards/${card._id}`, options(user.token));
  expect((await updated.json()).assigneeEffort).toMatchObject({
    unit: 'hours', totals: { estimated: 40, remaining: 2 },
  });
});

test('native board backup restores per-assignee effort with the selected member mapping', async ({ boardPage: page, board, user, user2, request }) => {
  const card = db.findOne('cards', { boardId: board.boardId, title: 'Alpha Card' });
  db.addBoardMember({ boardId: board.boardId, userId: user2.id });
  const settings = { enabled: true, unit: 'days', writers: 'admins' };
  db.updateOne('boards', { _id: board.boardId }, { $set: { assigneeEffortSettings: settings } });
  db.updateOne('cards', { _id: card._id }, { $set: {
    assignees: [user2.id],
    assigneeEffort: { [Buffer.from(user2.id).toString('hex')]: { userId: user2.id, estimatedHours: 16, remainingHours: 0 } },
  } });
  let restoredId;
  try {
    const response = await request.get(`/api/boards/${board.boardId}/export?authToken=${encodeURIComponent(user.token)}`);
    expect(response.status()).toBe(200);
    const document = await response.json();
    expect(document.cards.find(row => row._id === card._id).assigneeEffort).toBeDefined();
    restoredId = await page.evaluate(input => Meteor.callAsync('importBoard', input, { membersMode: 'me' }, 'wekan'), document);
    const restoredBoard = db.findOne('boards', { _id: restoredId });
    const restoredCard = db.findOne('cards', { boardId: restoredId, title: 'Alpha Card' });
    expect(restoredBoard.assigneeEffortSettings).toEqual(settings);
    expect(restoredCard.assignees).toEqual([user.id]);
    expect(restoredCard.assigneeEffort).toEqual({
      [Buffer.from(user.id).toString('hex')]: { userId: user.id, estimatedHours: 16, remainingHours: 0 },
    });
  } finally {
    if (restoredId) db.cleanup({ boardIds: [restoredId] });
  }
});
