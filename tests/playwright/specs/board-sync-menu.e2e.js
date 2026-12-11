'use strict';

const { test, expect } = require('../fixtures');
const db = require('../helpers/db');
const BoardPage = require('../pages/BoardPage');

test('Board Settings Sync opens the selected writable list', async ({ boardPage: page, board, user }) => {
  const [selectedId, lockedId, archivedId] = board.listIds;
  const currentBoard = db.findOne('boards', { _id: board.boardId });
  db.updateOne('boards', { _id: board.boardId }, { $set: {
    members: currentBoard.members.map(member => member.userId === user.id ? { ...member, isAdmin: false } : member),
  } });
  db.updateOne('lists', { _id: selectedId }, { $set: {
    title: 'Writable Sync list',
    syncSource: { type: 'jira', projectKey: 'PICKED', url: 'https://jira.example.test', enabled: false },
  } });
  db.updateOne('lists', { _id: lockedId }, { $set: {
    title: 'Locked Sync list', roleExceptions: { normal: { write: false } },
  } });
  db.updateOne('lists', { _id: archivedId }, { $set: {
    title: 'Archived Sync list', archived: true,
  } });
  await page.reload();
  await new BoardPage(page).openSidebar();
  await page.locator('.board-sidebar .js-open-board-menu').click();
  await page.locator('.js-pop-over .js-open-board-sync').click();

  const picker = page.locator('.pop-over[data-popup="boardSyncPopup"]');
  const choices = picker.locator('.js-open-board-list-sync');
  await expect(picker.locator('.js-run-board-sync')).toHaveCount(0);
  await expect(choices).toHaveCount(1);
  await expect(choices.first()).toContainText('Writable Sync list');
  await choices.first().click();

  const settings = page.locator('.pop-over[data-popup="listSyncPopup"]');
  await expect(settings.locator('.js-list-sync-project-key')).toHaveValue('PICKED');
});
