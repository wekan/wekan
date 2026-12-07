'use strict';
// #6748: Rules -> card actions -> "Set color to" was stuck on "green": picking
// another swatch in the color popup did nothing, so the saved action always set
// green. Pick red, save the rule, and check both the button and the stored
// action; a second rule that never opens the picker keeps the green default.
const { test, expect } = require('../fixtures');
const db = require('../helpers/db');
const { navigateInApp } = require('../helpers/auth');

async function startCardAction(page, board, title) {
  await navigateInApp(page, `/b/${board.boardId}/${board.slug}/rules`);
  await page.locator('.rules-page').waitFor({ timeout: 20_000 });
  await page.locator('#ruleTitle').fill(title);
  await page.locator('.js-goto-trigger').click();
  await page.locator('.js-add-create-trigger.js-goto-action').first().click();
  await page.locator('.js-set-card-actions').click();
}

function savedAction(board, title) {
  const rule = db.find('rules', { boardId: board.boardId, title })[0];
  return rule && db.find('actions', { _id: rule.actionId })[0];
}

test.describe('#6748 rule Set color action', () => {
  test.afterEach(({ board }) => {
    db.deleteMany('rules', { boardId: board.boardId });
    db.deleteMany('triggers', { boardId: board.boardId });
    db.deleteMany('actions', { boardId: board.boardId });
  });

  for (const language of ['en', 'ar', 'ar-DZ', 'ar-EG', 'co']) {
  test(`a color other than green can be picked and is saved in ${language}`, async ({ boardPage: page, board }) => {
    await page.evaluate(language => Meteor.callAsync('setLanguage', language), language);
    const strings = require(`../../../imports/i18n/data/${language}.i18n.json`);
    await startCardAction(page, board, 'Paint red');
    const colorButton = page.locator('#color-action');
    await expect(colorButton).toHaveClass(/card-details-green/);
    await expect(colorButton).toHaveText(strings['color-green']);
    await expect(colorButton.locator('..')).toContainText(strings['r-set-color']);

    await colorButton.click();
    const popup = page.locator('.pop-over');
    await popup.locator('.js-palette-color.card-details-red').click();
    await expect(popup.locator('.js-palette-color.card-details-red .fa-check')).toHaveCount(1);
    await expect(popup.locator('.js-palette-color.card-details-green .fa-check')).toHaveCount(0);
    await popup.locator('.js-submit').click();

    await expect(colorButton).toHaveClass(/card-details-red/);
    await expect(colorButton).toHaveText(strings['color-red']);
    await expect(colorButton).not.toHaveClass(/card-details-green/);
    await page.locator('.js-set-color-action.js-goto-rules').click();

    await expect.poll(() => savedAction(board, 'Paint red')?.selectedColor, { timeout: 15_000 }).toBe('red');
    expect(savedAction(board, 'Paint red').actionType).toBe('setColor');
  });

  }

  test('without picking, the action keeps the green default', async ({ boardPage: page, board }) => {
    await startCardAction(page, board, 'Paint default');
    await page.locator('.js-set-color-action.js-goto-rules').click();
    await expect.poll(() => savedAction(board, 'Paint default')?.selectedColor, { timeout: 15_000 }).toBe('green');
  });
});

test('a comment-triggered color rule respects the list’s write permission', async ({ page, board, user2 }) => {
  const BoardPage = require('../pages/BoardPage');
  const CardPage = require('../pages/CardPage');
  const { loginWithToken, openBoard } = require('../helpers/auth');
  const [lockedListId, openListId] = board.listIds;
  const locked = db.findOne('cards', { listId: lockedListId });
  const open = db.findOne('cards', { listId: openListId });
  const id = db.uid('list-lock-rule');
  db.addBoardMember({ boardId: board.boardId, userId: user2.id });
  db.updateOne('lists', { _id: lockedListId }, { $set: { roleExceptions: { normal: { write: false } } } });
  db.insertOne('triggers', { _id: id, boardId: board.boardId, activityType: 'addComment', userId: '*', cardTitle: '*' });
  db.insertOne('actions', { _id: id, boardId: board.boardId, actionType: 'setColor', selectedColor: 'red' });
  db.insertOne('rules', { _id: id, boardId: board.boardId, triggerId: id, actionId: id });
  try {
    await loginWithToken(page, user2.id, user2.token);
    await openBoard(page, board.boardId, board.slug);
    const bp = new BoardPage(page);
    const cp = new CardPage(page);
    await bp.clickCard(openListId, open.title);
    await cp.waitForOpen();
    await cp.addComment('Color rule on the open list');
    await expect.poll(() => db.findOne('cards', { _id: open._id }).color).toBe('red');
    await cp.close();

    await bp.clickCard(lockedListId, locked.title);
    await cp.waitForOpen();
    await cp.addComment('Color rule on the locked list');
    await expect(cp.comments().filter({ hasText: 'Color rule on the locked list' })).toBeVisible();
    await expect.poll(() => db.find('eventlog', { bleed: 'ListLockRule', source: 'rule:setColor' })
      .some(row => Object.values(row.actors || {}).some(actor => actor.value === user2.username))).toBe(true);
    expect(db.findOne('cards', { _id: locked._id }).color).toBe(locked.color);
  } finally {
    for (const collection of ['rules', 'triggers', 'actions']) db.deleteOne(collection, { _id: id });
  }
});
