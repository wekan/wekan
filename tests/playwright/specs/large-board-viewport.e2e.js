'use strict';

const { test, expect } = require('../fixtures');
const db = require('../helpers/db');
const { openBoard } = require('../helpers/auth');

const sizes = [1000, 5000, 10000, 50000, 100000];
const budget = 30000;

function seed(ownerId, total, listCount = 1) {
  const board = db.seedBoard({ ownerId, listCount, cardTitlesPerList: [['Row 1']] });
  const card = db.findOne('cards', { boardId: board.boardId });
  for (let start = 2; start <= total; start += 5000) {
    const batch = [];
    for (let i = start; i <= total && i < start + 5000; i++) {
      batch.push({ ...card, _id: db.uid('row'), title: 'Row ' + i,
        listId: board.listIds[(i - 1) % listCount], sort: i * 100, cardNumber: i });
    }
    db.insertMany('cards', batch);
  }
  return board;
}

function loaded(page, selector) {
  return page.evaluate(filter => Meteor.connection._stores.cards
    ._getCollection().find(filter).count(), selector);
}

for (const size of sizes) {
  test('large board viewport with ' + size + ' cards', async ({ loggedInPage: page, user }) => {
    test.setTimeout(180000);
    const board = seed(user.id, size);
    try {
      const start = Date.now();
      await openBoard(page, board.boardId, board.slug);
      const body = page.locator('.js-list .list-body').first();
      const rows = body.locator('.js-minicard');
      await expect(rows).toHaveCount(30, { timeout: budget });
      await expect(body.locator('.card-window-space')).toHaveCount(1, { timeout: budget });
      const opened = Date.now();
      await body.evaluate(el => { el.scrollTop = el.scrollHeight; });
      await expect(rows.last()).toContainText('Row ' + size, { timeout: budget });
      await expect(rows.last()).toBeInViewport();
      await expect.poll(() => loaded(page, { boardId: board.boardId })).toBe(30);
      const end = Date.now();
      await body.evaluate(el => { el.scrollTop = 0; });
      await expect(rows.first()).toHaveText(/Row 1\b/, { timeout: budget });
      await expect(rows.first()).toBeInViewport();
      await expect.poll(() => loaded(page, { boardId: board.boardId })).toBe(30);
      console.log({ size, openMs: opened - start, jumpMs: end - opened, backMs: Date.now() - end });
      expect(opened - start).toBeLessThan(budget);
      expect(end - opened).toBeLessThan(budget);
      expect(Date.now() - end).toBeLessThan(budget);
    } finally {
      db.cleanup({ boardIds: [board.boardId] });
    }
  });
}

test('horizontal scrolling releases the previous list and restores its position', async ({ loggedInPage: page, user }) => {
  const board = seed(user.id, 1200, 12);
  try {
    await openBoard(page, board.boardId, board.slug);
    const first = page.locator('#js-list-' + board.listIds[0] + ' .list-body');
    const last = page.locator('#js-list-' + board.listIds[11] + ' .list-body');
    await expect(first.locator('.js-minicard')).toHaveCount(30);
    await expect(last).toHaveCount(0);
    await first.evaluate(el => { el.scrollTop = el.scrollHeight; });
    await expect(first.locator('.js-minicard').last()).toContainText('Row 1189');
    const lane = page.locator('.js-lists').first();
    await lane.evaluate(el => { el.scrollLeft = el.scrollWidth; });
    await expect(last.locator('.js-minicard')).toHaveCount(30);
    await expect(first).toHaveCount(0);
    await expect.poll(() => loaded(page, { listId: board.listIds[0] })).toBe(0);
    await expect.poll(() => page.evaluate(id => Meteor.connection._stores.boardListCardCounts
      ._getCollection().find().fetch().some(doc => doc._id.startsWith(id + '::')),
    board.listIds[0])).toBe(false);
    await lane.evaluate(el => { el.scrollLeft = 0; });
    await expect(first.locator('.js-minicard').last()).toContainText('Row 1189');
    await expect(first.locator('.js-minicard').last()).toBeInViewport();
  } finally {
    db.cleanup({ boardIds: [board.boardId] });
  }
});

test('vertical scrolling releases offscreen swimlanes', async ({ page, user }) => {
  const { loginWithToken } = require('../helpers/auth');
  const board = seed(user.id, 600);
  try {
    db.updateOne('users', { _id: user.id }, { $set: { 'profile.boardView': 'board-view-swimlanes' } });
    const lane = db.findOne('swimlanes', { _id: board.swimlaneId });
    const list = db.findOne('lists', { _id: board.listIds[0] });
    const card = db.findOne('cards', { boardId: board.boardId });
    const lanes = Array.from({ length: 14 }, (_, i) =>
      ({ ...lane, _id: db.uid('lane'), title: 'Lane ' + i, sort: i + 1, height: 250 }));
    const lists = lanes.map(l => ({ ...list, _id: db.uid('list'), swimlaneId: l._id }));
    db.insertMany('swimlanes', lanes);
    db.insertMany('lists', lists);
    db.insertMany('cards', lists.map(l => ({ ...card, _id: db.uid('card'),
      swimlaneId: l.swimlaneId, listId: l._id })));
    await loginWithToken(page, user.id, user.token);
    await openBoard(page, board.boardId, board.slug);
    const first = page.locator('#swimlane-' + board.swimlaneId);
    const last = page.locator('#swimlane-' + lanes.at(-1)._id);
    await expect(first.locator('.js-minicard')).toHaveCount(30);
    await expect(last.locator('.js-list')).toHaveCount(0);
    await last.scrollIntoViewIfNeeded();
    await expect(last.locator('.js-minicard')).toHaveCount(1);
    await expect(first.locator('.js-list')).toHaveCount(0);
    await expect.poll(() => loaded(page, { listId: board.listIds[0] })).toBe(0);
  } finally {
    db.cleanup({ boardIds: [board.boardId] });
  }
});

test('prefetch preserves the visible row and evicts the preceding page', async ({ loggedInPage: page, user }) => {
  const board = seed(user.id, 600);
  try {
    await openBoard(page, board.boardId, board.slug);
    const body = page.locator('.js-list .list-body').first();
    const rows = body.locator('.js-minicard');
    await expect(rows).toHaveCount(30);
    await expect(body.locator('.card-window-space')).toHaveCount(1);
    const anchor = rows.filter({ hasText: /Row 21\b/ });
    const before = await anchor.evaluate(el => {
      const body = el.closest('.list-body');
      body.scrollTop += el.getBoundingClientRect().top - body.getBoundingClientRect().top + 2;
      return el.getBoundingClientRect().top;
    });
    await expect(rows.first()).toContainText('Row 11');
    await expect(rows.last()).toContainText('Row 40');
    await expect.poll(() => loaded(page, { boardId: board.boardId })).toBe(30);
    await expect(anchor).toBeInViewport();
    const after = await anchor.evaluate(el => el.getBoundingClientRect().top);
    expect(Math.abs(after - before)).toBeLessThan(2);
  } finally {
    db.cleanup({ boardIds: [board.boardId] });
  }
});
