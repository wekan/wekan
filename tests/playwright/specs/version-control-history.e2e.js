'use strict';

const { test, expect } = require('../fixtures');
const db = require('../helpers/db');
const { navigateInApp } = require('../helpers/auth');

test('Version Control history renders Markdown links, emphasis and emoji in change details', async ({ boardPage: page, board, user }) => {
  const id = db.uid('hist');
  const value = 'GH issue: [#2280](https://github.com/wekan/wekan/issues/2280) **fixed** :tada: [unsafe](javascript:alert(1))';
  db.insertOne('changeHistory', {
    _id: id, boardId: board.boardId, entityType: 'board', entityId: board.boardId,
    group: 'title', changeType: 'edited', userId: user.id, createdAt: new Date(),
    newContent: { field: 'title', value },
  });
  try {
    await page.evaluate(id => Meteor.callAsync('setBoardView', 'board-view-version-control', id), board.boardId);
    await navigateInApp(page, `/b/${board.boardId}/${board.slug}`);
    await page.locator('.vcs-tabs .js-vcs-tab[data-tab="history"]').click();
    const details = page.locator('.history-content').filter({ hasText: 'GH issue' });
    await expect(details.locator('a[href="https://github.com/wekan/wekan/issues/2280"]')).toHaveText('#2280');
    await expect(details.locator('strong')).toHaveText('fixed');
    await expect(details).toContainText('🎉');
    await expect(details.locator('a[href^="javascript:"]')).toHaveCount(0);
    expect(db.findOne('changeHistory', { _id: id }).newContent.value).toBe(value);
  } finally {
    db.deleteOne('changeHistory', { _id: id });
  }
});
