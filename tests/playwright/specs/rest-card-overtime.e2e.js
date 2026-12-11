'use strict';

const { putWithRevision } = require('../helpers/restRevision');

const { test, expect } = require('../fixtures');
const db = require('../helpers/db');
const { loginWithToken, openBoard } = require('../helpers/auth');
const BoardPage = require('../pages/BoardPage');
const CardPage = require('../pages/CardPage');
const { targetsWeLite, openWeLiteBoard } = require('../helpers/welite-auth');

const targetsWeddy = process.env.WEKAN_PLAYWRIGHT_TARGET === 'weddy';
const usesDurationBadge = targetsWeddy || process.env.WEKAN_PLAYWRIGHT_TARGET === 'welite-html5';

if (targetsWeLite) test.use({ javaScriptEnabled: false });

const headers = token => ({ Authorization: `Bearer ${token}` });
const cardPath = card => `/api/boards/${card.boardId}/lists/${card.listId}/cards/${card._id}`;

test('REST overtime persists and updates the open card for JSON and form edits', async ({ page, request, user, board }) => {
  if (process.env.WELITE_WKUI_BACKEND === 'cli') test.setTimeout(480_000);
  if (!targetsWeLite) {
    await loginWithToken(page, user.id, user.token);
    await openBoard(page, board.boardId, board.slug);
  }
  const card = db.findOne('cards', { boardId: board.boardId, title: 'Alpha Card' });
  db.updateOne('boards', { _id: board.boardId }, { $set: { allowsSpentTime: true } });
  db.updateOne('cards', { _id: card._id }, { $set: { spentTime: 2, isOvertime: false } });
  const bp = new BoardPage(page);
  const cp = new CardPage(page);
  if (targetsWeLite) {
    await openWeLiteBoard(page, user, board.boardId);
    await page.getByRole('link', { name: card.title, exact: true }).click();
  } else {
    await bp.clickCard(card.listId, card.title);
    await cp.waitForOpen();
  }
  const heading = targetsWeLite
    ? page.getByRole('heading', { name: /^(Spent time|Overtime)/ })
    : cp.root.locator('.card-details-item-spent .card-details-item-title');
  const expectOvertime = async enabled => {
    if (usesDurationBadge) {
      const badge = cp.root.locator('.card-time').filter({ hasText: '2h' });
      await expect(badge).toHaveClass(enabled ? /card-label-red/ : /card-label-green/);
    } else {
      await expect(heading).toContainText(enabled ? 'Overtime' : 'Spent time');
    }
  };
  await expectOvertime(false);

  for (const format of ['json', 'form']) {
    for (const isOverTime of [true, false]) {
      const response = await putWithRevision(request, cardPath(card), {
        headers: headers(user.token),
        ...(format === 'json' ? { data: { isOverTime } } : { form: { isOverTime: String(isOverTime) } }),
      });
      expect(response.status()).toBe(200);
      expect(await response.json()).toEqual({ _id: card._id });
      const stored = db.findOne('cards', { _id: card._id });
      expect(stored.isOvertime).toBe(isOverTime);
      expect(stored).not.toHaveProperty('isOverTime');
      expect(stored.spentTime).toBe(2);
      const read = await request.get(cardPath(card), { headers: headers(user.token) });
      expect(read.status()).toBe(200);
      expect((await read.json()).isOvertime).toBe(isOverTime);
      if (targetsWeLite) await page.reload();
      await expectOvertime(isOverTime);
    }
  }

  // Omitting the flag during another edit must preserve the saved value.
  const enable = await putWithRevision(request, cardPath(card), { headers: headers(user.token), data: { isOverTime: true } });
  expect(enable.status()).toBe(200);
  const edit = await putWithRevision(request, cardPath(card), { headers: headers(user.token), data: { description: 'Keep overtime' } });
  expect(edit.status()).toBe(200);
  expect(db.findOne('cards', { _id: card._id }).isOvertime).toBe(true);
  await page.reload();
  // Token-based fixture sessions may be memory-only. Authenticate the new
  // page before reopening the private board to check the persisted display.
  if (targetsWeLite) {
    expect(await page.context().cookies()).toEqual([]);
  } else {
    await loginWithToken(page, user.id, user.token);
    await openBoard(page, board.boardId, board.slug);
    await bp.clickCard(card.listId, card.title);
    await cp.waitForOpen();
  }
  await expectOvertime(true);
});

test('REST overtime rejects invalid, unauthenticated, unauthorized and incorrectly scoped edits without writes', async ({ request, user, user2, board }) => {
  const card = db.findOne('cards', { boardId: board.boardId, title: 'Alpha Card' });
  db.updateOne('cards', { _id: card._id }, { $set: { isOvertime: true } });
  const before = db.findOne('cards', { _id: card._id });
  for (const isOverTime of [null, 0, 'yes', {}, []]) {
    const response = await putWithRevision(request, cardPath(card), { headers: headers(user.token), data: { isOverTime, title: 'Renamed' } });
    expect(response.status()).toBe(400);
    expect(await response.json()).toEqual({ error: 'Invalid isOverTime' });
    expect(db.findOne('cards', { _id: card._id })).toEqual(before);
  }
  for (const auth of [{}, headers(user2.token)]) {
    const response = await putWithRevision(request, cardPath(card), { headers: auth, data: { isOverTime: false } });
    expect([401, 403]).toContain(response.status());
    expect(db.findOne('cards', { _id: card._id })).toEqual(before);
  }
  const otherBoard = db.seedBoard({ ownerId: user.id });
  try {
    for (const target of [
      { ...card, _id: db.uid('missing') },
      { ...card, listId: board.listIds[1] },
      { ...card, boardId: otherBoard.boardId },
    ]) {
      const response = await putWithRevision(request, cardPath(target), { headers: headers(user.token), data: { isOverTime: false } });
      expect(response.status()).toBe(404);
      expect(await response.json()).toEqual(targetsWeddy
        ? { error: 'no such card', statusCode: 404 }
        : { error: 'Card not found' });
      expect(db.findOne('cards', { _id: card._id })).toEqual(before);
    }
  } finally {
    db.cleanup({ boardIds: [otherBoard.boardId] });
  }
});
