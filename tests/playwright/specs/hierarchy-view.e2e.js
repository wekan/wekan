'use strict';
const { test, expect } = require('../fixtures');
const db = require('../helpers/db');

test('Hierarchy shows issue types, folds nested tasks and opens a card', async ({ boardPage: page, board }) => {
  const cards = db.find('cards', { boardId: board.boardId });
  const types = ['Epic', 'Task', 'Subtask'];
  const ids = board.listIds.map(listId => cards.find(c => c.listId === listId)._id);
  ids.forEach((id, i) => db.updateOne('cards', { _id: id }, { $set: {
    parentId: ids[i - 1] || '', 'scrum.issueType': types[i],
  } }));
  await page.locator('.js-toggle-board-view').first().click();
  await page.locator('.pop-over .js-open-hierarchy-view').click();
  const rows = page.locator('.hierarchy-row');
  await expect(rows.locator('.hierarchy-type')).toHaveText(types);
  await expect(rows.locator('.hierarchy-title')).toHaveText(['Alpha Card', 'Beta Card', 'Gamma Card']);
  const task = rows.nth(1).locator('button');
  await task.press('Enter');
  await expect(rows).toHaveCount(2);
  await expect(task).toHaveAttribute('aria-expanded', 'false');
  await page.locator('.js-hierarchy-collapse').click();
  await expect(rows).toHaveCount(1);
  await rows.first().locator('button').click();
  await expect(rows).toHaveCount(2);
  await page.locator('.js-hierarchy-expand').click();
  await expect(rows).toHaveCount(3);
  await page.setViewportSize({ width: 375, height: 800 });
  await expect(rows.first().locator('.hierarchy-status')).toBeVisible();
  expect(await page.locator('.hierarchy-view').evaluate(el => el.scrollWidth <= el.clientWidth)).toBe(true);
  await rows.last().locator('.hierarchy-title').click();
  await expect(page.locator('.card-details').first()).toContainText('Gamma Card');
});
