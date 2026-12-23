const { test, expect } = require('../fixtures');
const db = require('../helpers/db');
const { loginWithToken, openBoard } = require('../helpers/auth');

test('Bigboard keeps shared columns scoped to each lane when selecting and folding boards', async ({ page, user, board }) => {
  const other = db.seedBoard({ ownerId: user.id, title: 'Two lanes', listCount: 1,
    cardTitlesPerList: [['First task', 'Second task', 'Closed task']] });
  const { boardId, swimlaneId, listIds } = other;
  const laneId = db.uid('lane');
  try {
    db.insertOne('swimlanes', { ...db.findOne('swimlanes', { _id: swimlaneId }),
      _id: laneId, title: 'Second lane', sort: 1000 });
    db.updateOne('lists', { _id: listIds[0] }, { $unset: { swimlaneId: 1 } });
    db.updateOne('cards', { boardId, title: 'Second task' }, { $set: { swimlaneId: laneId } });
    db.updateOne('cards', { boardId, title: 'Closed task' }, { $set: { archived: true } });
    await loginWithToken(page, user.id, user.token);
    await openBoard(page, board.boardId, board.slug);
    await page.locator('.js-toggle-board-view').first().click();
    await page.locator('.pop-over .js-open-bigboard-view').click();
    const sections = page.locator('.bigboard-board');
    await expect(sections).toHaveCount(2);
    const section = page.locator(`.bigboard-board[data-board-id="${boardId}"]`);
    await expect(section.locator('.js-minicard')).toHaveCount(2);
    await expect(section.locator(`#swimlane-${swimlaneId}`)).toContainText('First task');
    await expect(section.locator(`#swimlane-${laneId}`)).toContainText('Second task');
    await page.locator('.js-bigboard-fold[data-open=false]').click();
    await expect(section.locator('.bigboard-board-lists')).toBeHidden();
    await page.locator('.js-bigboard-fold[data-open=true]').click();
    await expect(section.locator('.bigboard-board-lists')).toBeVisible();
    await page.locator('.bigboard-picker summary').click();
    await page.locator(`.js-bigboard-select[value="${boardId}"]`).uncheck();
    await expect(section).toHaveCount(0);
    await page.locator('.js-bigboard-none').click();
    await expect(sections).toHaveCount(0);
    await page.locator('.js-bigboard-all').click();
    await expect(sections).toHaveCount(2);
    await expect(section.locator('.js-minicard')).toHaveCount(2);
  } finally {
    db.cleanup({ boardIds: [boardId] });
  }
});
