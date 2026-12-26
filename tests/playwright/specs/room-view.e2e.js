'use strict';
const { test, expect } = require('../fixtures');
const db = require('../helpers/db');
const { loginWithToken, openBoard, navigateInApp, waitForMeteor } = require('../helpers/auth');
const { selectBoardView } = require('../helpers/boardView');

test('3D walls, walking, elevator order and private board rooms', async ({ page, user, board }) => {
  const other = db.seedBoard({ ownerId: user.id, title: 'Upstairs' });
  db.updateOne('users', { _id: user.id }, { $set: {
    'profile.boardWorkspacesTree': [{ id: 'a', name: 'Studio', children: [{ id: 'b', name: 'Design' }] }],
    'profile.boardWorkspaceAssignments': { [board.boardId]: 'a', [other.boardId]: 'b' },
  } });
  try {
    await loginWithToken(page, user.id, user.token);
    await openBoard(page, board.boardId, board.slug);
    await selectBoardView(page, '.js-open-3d-view');
    await expect(page.locator('.room-wall')).toHaveCount(4);
    await expect(page.locator('.room-person .room-pants')).toHaveCount(1);
    const frame = page.frameLocator('.is-front .room-screen');
    await expect(frame.locator('.js-minicard').first()).toBeVisible({ timeout: 15000 });
    await expect(frame.locator('.room-stage')).toHaveCount(0);
    await page.keyboard.press('ArrowUp');
    await expect(page.locator('.room-world')).toHaveAttribute('style', /63.75px/);
    await page.keyboard.press('ArrowRight');
    await expect(page.locator('.is-front .room-screen')).toHaveAttribute('data-view', 'board-view-cal');
    await page.locator('.is-front .room-choice').selectOption('board-view-table');
    await expect(page.locator('.is-front .room-screen')).toHaveAttribute('data-view', 'board-view-table');
    await page.keyboard.press('ArrowLeft');
    await expect(page.locator('.is-front .room-screen')).toHaveAttribute('data-view', 'board-view-swimlanes');
    await page.locator('.room-speech input').fill('Private draft');
    await page.locator('.room-shaft[data-lift="B"]').click();
    await expect(page.locator('.room-floor span')).toHaveText(['Studio', 'Design']);
    await expect(page.locator('.room-floor[aria-current="true"]')).toContainText('Studio');
    await page.locator('.room-floor').last().click();
    await expect(page).toHaveURL(new RegExp(other.boardId));
    await expect(page.locator('.is-front .room-trim strong')).toHaveText('Upstairs');
    await expect(page.locator('.room-speech input')).toHaveValue('');
    await page.locator('.room-shaft[data-lift="A"]').click();
    await expect(page.locator('.room-floor[aria-current="true"]')).toContainText('Design');
  } finally { db.cleanup({ boardIds: [other.boardId] }); }
});

test('two active members see distinct shirts, black pants and live cards', async ({ browser, page, user, user2, board }) => {
  const guest = await browser.newPage();
  try {
    await loginWithToken(guest, user2.id, user2.token);
    const visit = id => guest.evaluate(async boardId => {
      try { await Meteor.callAsync('roomPosition', boardId, 0, 0); }
      catch (err) { return err.error; }
    }, id);
    expect(await visit(board.boardId)).toBe('not-authorized');
    db.addBoardMember({ boardId: board.boardId, userId: user2.id, isAdmin: false });
    await loginWithToken(page, user.id, user.token);
    for (const p of [page, guest]) {
      await openBoard(p, board.boardId, board.slug);
      await selectBoardView(p, '.js-open-3d-view');
      await expect(p.locator('.room-stage')).toBeVisible();
    }
    await expect(page.locator('.room-person')).toHaveCount(2);
    const shirts = await page.locator('.room-shirt').evaluateAll(nodes => nodes.map(n => getComputedStyle(n).backgroundColor));
    expect(new Set(shirts).size).toBe(2);
    await expect(page.locator('.room-leg')).toHaveCount(4);
    await expect(page.locator('.room-name').first()).not.toBeEmpty();
    const input = page.locator('.room-speech input');
    const text = '<b>Terve!</b> 🙂';
    await input.fill(text);
    await input.press('Enter');
    await expect(input).toHaveValue('');
    const local = page.locator('.room-bubble');
    const remote = guest.locator('.room-bubble');
    await expect(remote.locator('span')).toHaveText(text);
    await expect(remote.locator('b')).toHaveCount(0);
    await page.keyboard.press('ArrowUp');
    await expect(local.locator('span')).toHaveText(text);
    await guest.locator('.room-dismiss').click();
    await expect(remote).toHaveCount(0);
    await expect(local).toHaveCount(1);
    // Repeating the same text creates a new, independently dismissible bubble.
    await input.fill(text);
    await page.locator('.room-speech button').click();
    await expect(remote.locator('span')).toHaveText(text);
    await page.locator('.room-dismiss').click();
    await expect(local).toHaveCount(0);
    await expect(remote).toHaveCount(0);
    await page.locator('.room-home').click();
    const screen = page.frameLocator('.is-front .room-screen');
    const card = screen.locator('.js-minicard').filter({ hasText: 'Alpha Card' }).first();
    await expect(card).toBeVisible();
    await expect(page.locator('.room-name').first()).toBeVisible();
    await card.click({ timeout: 8000 });
    await expect(screen.locator('.js-card-details').first()).toBeVisible();
    await page.locator('.is-front .room-zoom').click();
    await expect(screen.locator('.js-card-details').first()).toBeVisible();
    await page.locator('.room-back').click();
    await expect(page.locator('.room-stage')).not.toHaveClass(/is-zoom/);
  } finally { await guest.close(); }
});

test('3D can be disabled site-wide or with a feature profile', { tag: '@site-wide' }, async ({ page, user, adminUser, board, browser }) => {
  const saved = db.findOne('settings', {});
  const admin = await browser.newPage();
  const off = async () => {
    await openBoard(page, board.boardId, board.slug);
    await page.locator('.js-toggle-board-view').first().click();
    await expect(page.locator('.js-open-table-view')).toBeVisible();
    await expect(page.locator('.js-open-3d-view')).toHaveCount(0);
    const error = await page.evaluate(async id => {
      try { await Meteor.callAsync('roomPosition', id, 0, 0); }
      catch (err) { return err.error; }
    }, board.boardId);
    expect(error).toBe('feature-disabled');
  };
  try {
    await loginWithToken(page, user.id, user.token);
    await loginWithToken(admin, adminUser.id, adminUser.token);
    await navigateInApp(admin, '/admin/settings/features');
    await waitForMeteor(admin);
    const toggle = admin.locator('.js-feature-row[data-feature="views-3d"] .js-feature-enabled');
    await expect(toggle).toHaveClass(/is-checked/);
    await toggle.click();
    await admin.locator('button.js-visibility-features-save').click();
    await expect.poll(() => db.findOne('settings', {}).featureStates?.['views-3d']).toBe(false);
    await off();
    await toggle.click();
    await admin.locator('button.js-visibility-features-save').click();
    await expect.poll(() => db.findOne('settings', {}).featureStates?.['views-3d']).toBe(true);
    await navigateInApp(admin, '/admin/settings/feature-profiles');
    await admin.locator('.js-feature-profile-add').click();
    const row = admin.locator('.js-feature-profile').last();
    await row.locator('.js-feature-profile-name').fill('No rooms');
    await row.locator('.js-feature-profile-hide[data-feature="views-3d"]').click();
    await row.locator('.js-feature-profile-users').fill(user.username);
    await admin.locator('.js-feature-profiles-save').click();
    await expect.poll(() => db.findOne('users', { _id: user.id }).featureProfileId).toBeTruthy();
    await off();
  } finally {
    await admin.close();
    const $set = {}, $unset = {};
    for (const key of ['featureStates', 'featureApprovalRequired', 'featurePreviewAdmins', 'featureKnownKeys',
      'geographicMap', 'cardFieldStates', 'featureProfiles']) {
      if (saved[key] === undefined) $unset[key] = 1;
      else $set[key] = saved[key];
    }
    db.updateOne('settings', { _id: saved._id }, { $set, $unset });
  }
});
