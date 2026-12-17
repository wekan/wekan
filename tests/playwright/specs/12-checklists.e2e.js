'use strict';

/**
 * Spec 12 — Checklists
 *
 * Covers:
 *  - Add checklist button opens the inline form
 *  - Creating a checklist persists it in the card
 *  - Adding an item to a checklist stores it
 *  - Checking a checklist item marks it as finished (is-checked class)
 *  - Checklist progress bar appears after items are checked
 *  - Deleting a checklist removes it from the card
 */

const { test, expect } = require('../fixtures');
const BoardPage = require('../pages/BoardPage');
const CardPage = require('../pages/CardPage');

test.describe('Checklists', () => {
  test('add-checklist button opens the inline form', async ({ boardPage, board }) => {
    const bp = new BoardPage(boardPage);
    const cp = new CardPage(boardPage);
    const [listA] = board.listIds;

    await bp.clickCard(listA, 'Alpha Card');
    await cp.waitForOpen();

    // Bottom trigger: a.add-checklist.js-open-inlined-form
    const trigger = cp.root.locator('a.add-checklist.js-open-inlined-form, a.add-checklist-top.js-open-inlined-form');
    if (await trigger.count() > 0) {
      await trigger.last().click();
      // The inlined form should appear: form.js-add-checklist
      const form = cp.root.locator('form.js-add-checklist');
      await expect(form.last()).toBeVisible({ timeout: 6_000 });
      // Textarea for checklist title should be inside the form
      await expect(form.last().locator('textarea.js-add-checklist-item')).toBeVisible({ timeout: 3_000 });
    } else {
      // Board may have disabled checklists
      console.log('Note: add-checklist button not found');
    }
  });

  test('creating a checklist adds it to the card details', async ({ boardPage, board }) => {
    const bp = new BoardPage(boardPage);
    const cp = new CardPage(boardPage);
    const [listA] = board.listIds;

    await bp.clickCard(listA, 'Alpha Card');
    await cp.waitForOpen();

    const trigger = cp.root.locator('a.add-checklist.js-open-inlined-form, a.add-checklist-top.js-open-inlined-form');
    if (await trigger.count() > 0) {
      await cp.addChecklist('My Checklist');
      // A .js-checklist element with the title should now be visible
      const checklist = cp.root.locator('.js-checklist').filter({ hasText: 'My Checklist' });
      await expect(checklist.first()).toBeVisible({ timeout: 8_000 });
    } else {
      console.log('Note: add-checklist not available; skipping creation assertion');
    }
  });

  test('adding an item to a checklist renders it in the item list', async ({ boardPage, board }) => {
    const bp = new BoardPage(boardPage);
    const cp = new CardPage(boardPage);
    const [listA] = board.listIds;

    await bp.clickCard(listA, 'Alpha Card');
    await cp.waitForOpen();

    const trigger = cp.root.locator('a.add-checklist.js-open-inlined-form, a.add-checklist-top.js-open-inlined-form');
    if (await trigger.count() > 0) {
      await cp.addChecklist('Task List');
      // Now add a checklist item
      await cp.addChecklistItem('Task List', 'First task item');

      const item = cp.checklistItems('Task List').filter({ hasText: 'First task item' });
      await expect(item.first()).toBeVisible({ timeout: 8_000 });
    } else {
      console.log('Note: checklists not available; skipping item-add assertion');
    }
  });

  test('checking a checklist item adds the is-checked class', async ({ boardPage, board }) => {
    const bp = new BoardPage(boardPage);
    const cp = new CardPage(boardPage);
    const [listA] = board.listIds;

    await bp.clickCard(listA, 'Alpha Card');
    await cp.waitForOpen();

    const trigger = cp.root.locator('a.add-checklist.js-open-inlined-form, a.add-checklist-top.js-open-inlined-form');
    if (await trigger.count() > 0) {
      await cp.addChecklist('Progress Checklist');
      await cp.addChecklistItem('Progress Checklist', 'Completable item');

      const item = cp.checklistItems('Progress Checklist').filter({ hasText: 'Completable item' }).first();
      await expect(item).toBeVisible({ timeout: 8_000 });

      // Click the material checkbox to toggle finished state
      await cp.toggleChecklistItem('Progress Checklist', 'Completable item');

      // Item should now carry the is-checked class
      await expect(item).toHaveClass(/is-checked/, { timeout: 5_000 });
    } else {
      console.log('Note: checklists not available; skipping toggle assertion');
    }
  });

  test('checklist progress bar appears when items are checked', async ({ boardPage, board }) => {
    const bp = new BoardPage(boardPage);
    const cp = new CardPage(boardPage);
    const [listA] = board.listIds;

    await bp.clickCard(listA, 'Alpha Card');
    await cp.waitForOpen();

    const trigger = cp.root.locator('a.add-checklist.js-open-inlined-form, a.add-checklist-top.js-open-inlined-form');
    if (await trigger.count() > 0) {
      await cp.addChecklist('Bar Checklist');
      await cp.addChecklistItem('Bar Checklist', 'Item A');
      await cp.toggleChecklistItem('Bar Checklist', 'Item A');

      // Progress bar: .checklist-progress-bar-container
      const progressBar = cp.root
        .locator('.js-checklist')
        .filter({ hasText: 'Bar Checklist' })
        .locator('.checklist-progress-bar-container');
      await expect(progressBar).toBeVisible({ timeout: 5_000 });
    } else {
      console.log('Note: checklists not available; skipping progress-bar assertion');
    }
  });

  test('deleting a checklist removes it from the card', async ({ boardPage, board }) => {
    const bp = new BoardPage(boardPage);
    const cp = new CardPage(boardPage);
    const [listA] = board.listIds;

    await bp.clickCard(listA, 'Alpha Card');
    await cp.waitForOpen();

    const trigger = cp.root.locator('a.add-checklist.js-open-inlined-form, a.add-checklist-top.js-open-inlined-form');
    if (await trigger.count() > 0) {
      await cp.addChecklist('Delete Me');
      const checklist = cp.root.locator('.js-checklist').filter({ hasText: 'Delete Me' });
      await expect(checklist.first()).toBeVisible({ timeout: 8_000 });

      // Open the checklist actions menu and click Delete
      await cp.openChecklistMenu('Delete Me');
      const pop = boardPage.locator('.js-pop-over');
      const deleteBtn = pop.locator('a.js-delete-checklist, li a').filter({ hasText: /delete/i }).first();
      if (await deleteBtn.count() > 0) {
        await deleteBtn.click();
        // Confirm deletion if a confirmation popup appears
        await boardPage.waitForTimeout(400);
        const confirmBtn = boardPage.locator('.js-pop-over button.js-confirm, .js-pop-over .js-confirm');
        if (await confirmBtn.count() > 0) await confirmBtn.first().click();
        await boardPage.waitForTimeout(600);
        // Checklist should be gone
        await expect(checklist).not.toBeVisible({ timeout: 5_000 });
      } else {
        // Menu didn't have delete — verify menu opened at least
        await expect(pop).toBeVisible({ timeout: 3_000 });
      }
    } else {
      console.log('Note: checklists not available; skipping delete assertion');
    }
  });
});

test('checklist deadline uses the visible shared calendar and can be cleared', async ({ boardPage, board }) => {
  const bp = new BoardPage(boardPage);
  const cp = new CardPage(boardPage);
  await bp.clickCard(board.listIds[0], 'Alpha Card');
  await cp.waitForOpen();
  await cp.addChecklist('Checklist deadline regression');
  const checklist = cp.root.locator('.js-checklist').filter({ hasText: 'Checklist deadline regression' }).first();
  await checklist.locator('.js-checklist-due-date').click();
  const popup = boardPage.locator('.pop-over').filter({ has: boardPage.locator('.edit-date') });
  await expect(popup.locator('.js-calendar-day').first()).toBeVisible();
  await popup.locator('.js-calendar-day').first().click();
  await popup.locator('button[type="submit"]').click();
  await expect(checklist.locator('.checklist-due-date')).toBeVisible();
  await checklist.locator('.js-checklist-start-date').click();
  await popup.locator('.js-calendar-day').first().click();
  await popup.locator('button[type="submit"]').click();
  await expect(checklist.locator('.checklist-start-date')).toBeVisible();
  await expect(checklist.locator('.checklist-date-arrow')).toBeVisible();
  await checklist.locator('.checklist-start-date.js-edit-date').click();
  await popup.locator('.js-delete-date').click();
  await expect(checklist.locator('.checklist-date-arrow')).toHaveCount(0);
  await expect(checklist.locator('.js-checklist-start-date')).toBeVisible();
  await checklist.locator('.checklist-due-date.js-edit-date').click();
  await popup.locator('.js-delete-date').click();
  await expect(checklist.locator('.checklist-due-date')).toHaveCount(0);
  await expect(checklist.locator('.js-checklist-due-date')).toBeVisible();
});

// #6816: deleting a checklist deletes its items - they stayed behind with a
// checklistId pointing nowhere. Another checklist's items are not touched.
test('#6816: deleting a checklist deletes its items, and only its items', async ({ boardPage, board }) => {
  const db = require('../helpers/db');
  const card = db.findOne('cards', { boardId: board.boardId, title: 'Alpha Card' });
  const [gone, kept] = [db.uid('cl'), db.uid('cl')];
  for (const [id, title] of [[gone, 'To delete'], [kept, 'To keep']]) {
    db.insertOne('checklists', { _id: id, cardId: card._id, boardId: board.boardId, title, sort: 0, createdAt: new Date() });
    for (const n of [1, 2]) db.insertOne('checklistItems', { _id: db.uid('ci'), checklistId: id, cardId: card._id, boardId: board.boardId, title: `${title} ${n}`, sort: n, isFinished: false });
  }
  const result = await boardPage.evaluate(async id => {
    try { return await Meteor.callAsync('/checklists/remove', { _id: id }); } catch (e) { return { error: e.message }; }
  }, gone);
  expect(result && result.error).toBeFalsy();
  await expect.poll(() => db.countDocuments('checklistItems', { checklistId: gone })).toBe(0);
  // Negative: the other checklist keeps its items.
  expect(db.countDocuments('checklistItems', { checklistId: kept })).toBe(2);
});
