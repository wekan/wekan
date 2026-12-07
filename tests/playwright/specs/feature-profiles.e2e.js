'use strict';

// #6837 (decided 2026-11-18): feature profiles. A profile hides the features it
// names from the users, teams and organizations it is assigned to, and tells
// the user so in the member menu; a user with no profile sees everything.
const { test, expect } = require('../fixtures');
const db = require('../helpers/db');
const { loginWithToken, waitForMeteor, navigateInApp } = require('../helpers/auth');

const setting = () => db.findOne('settings', {}, { _id: 1, featureProfiles: 1 });
const restore = saved => db.updateOne('settings', { _id: saved._id }, saved.featureProfiles === undefined
  ? { $unset: { featureProfiles: '' } }
  : { $set: { featureProfiles: saved.featureProfiles } });
const openViewMenu = page => page.evaluate(() => Popup.open('boardChangeView')({
  currentTarget: document.body, target: document.body, preventDefault() {}, stopPropagation() {} }));
const profile = extra => ({ _id: 'e2eProfile', name: 'Starter', hidden: ['views-gantt'], teamIds: [], orgIds: [], ...extra });

test.describe('Feature profiles', { tag: '@site-wide' }, () => {
  test('a user\'s profile hides its features and says so; nobody else is affected', async ({ boardPage: page, user }) => {
    const saved = setting();
    try {
      db.updateOne('settings', { _id: saved._id }, { $set: { featureProfiles: [profile()] } });
      // Negative first: no profile assigned, everything is there and nothing is said.
      await openViewMenu(page);
      await expect(page.locator('.js-pop-over .js-open-gantt-view')).toBeVisible();
      await page.evaluate(() => Popup.close());
      await page.locator('.js-open-header-member-menu').first().click();
      await expect(page.locator('.feature-profile-notice')).toHaveCount(0);
      await page.evaluate(() => Popup.close());

      db.updateOne('users', { _id: user.id }, { $set: { featureProfileId: 'e2eProfile' } });
      await openViewMenu(page);
      await expect(page.locator('.js-pop-over .js-open-table-view')).toBeVisible();
      await expect(page.locator('.js-pop-over .js-open-gantt-view')).toHaveCount(0);
      await page.evaluate(() => Popup.close());
      await page.locator('.js-open-header-member-menu').first().click();
      await expect(page.locator('.feature-profile-notice')).toContainText('Starter');
    } finally {
      db.updateOne('users', { _id: user.id }, { $unset: { featureProfileId: '' } });
      restore(saved);
    }
  });

  test('a profile assigned to a team applies to its members', async ({ boardPage: page, user }) => {
    const saved = setting();
    const original = db.findOne('users', { _id: user.id }, { teams: 1 }).teams || [];
    try {
      db.updateOne('settings', { _id: saved._id }, { $set: { featureProfiles: [profile({ teamIds: ['e2eTeam'] })] } });
      db.updateOne('users', { _id: user.id }, { $set: { teams: [{ teamId: 'e2eTeam', teamDisplayName: 'E2E Team' }] } });
      await openViewMenu(page);
      await expect(page.locator('.js-pop-over .js-open-gantt-view')).toHaveCount(0);
    } finally {
      db.updateOne('users', { _id: user.id }, { $set: { teams: original } });
      restore(saved);
    }
  });

  test('the site admin creates a profile and assigns it from Visibility', async ({ page, adminUser, user }) => {
    const saved = setting();
    try {
      db.updateOne('settings', { _id: saved._id }, { $set: { featureProfiles: [] } });
      await loginWithToken(page, adminUser.id, adminUser.token);
      await navigateInApp(page, '/admin/settings/feature-profiles');
      await waitForMeteor(page);
      await page.locator('button.js-feature-profile-add').click();
      const row = page.locator('.js-feature-profile').first();
      await row.locator('.js-feature-profile-name').fill('Newcomers');
      await row.locator('.js-feature-profile-hide[data-feature="views-map"]').click();
      await row.locator('.js-feature-profile-users').fill(user.username);
      await page.locator('button.js-feature-profiles-save').click();
      await expect(page.locator('.js-feature-profiles-status')).not.toBeEmpty();
      await expect.poll(() => (setting().featureProfiles || []).map(p => [p.name, p.hidden])).toEqual([['Newcomers', ['views-map']]]);
      const id = setting().featureProfiles[0]._id;
      expect(db.findOne('users', { _id: user.id }, { featureProfileId: 1 }).featureProfileId).toBe(id);
      // Negative: an unknown username is reported, not silently dropped.
      await page.locator('.js-feature-profile-users').first().fill(`${user.username}, nobody-${Date.now()}`);
      await page.locator('button.js-feature-profiles-save').click();
      await expect(page.locator('.js-feature-profiles-status')).toContainText('nobody-');
    } finally {
      db.updateOne('users', { _id: user.id }, { $unset: { featureProfileId: '' } });
      restore(saved);
    }
  });
});

test('#6982: profile board template applies to browser, REST and imports', { tag: '@site-wide' }, async ({ page, request, adminUser, user, user2 }) => {
  const saved = setting();
  const source = db.seedBoard({ ownerId: adminUser.id, cardTitlesPerList: [['Source card']] });
  const created = [source.boardId];
  const auth = { Authorization: 'Bearer ' + user.token };
  const labels = [{ _id: 'sourceLabel', name: 'Review', color: 'green' }];
  db.updateOne('boards', { _id: source.boardId }, { $set: { labels, autoWidth: true, defaultListWidth: 350 } });
  db.insertOne('customFields', { _id: db.uid('field'), boardIds: [source.boardId], name: 'Order', type: 'text', settings: {} });
  try {
    db.updateOne('settings', { _id: saved._id }, { $set: { featureProfiles: [] } });
    await loginWithToken(page, adminUser.id, adminUser.token);
    await page.evaluate(() => {
      const callAsync = Meteor.callAsync;
      const gate = new Promise(resolve => {
        window.releaseFeatureProfiles = () => {
          Meteor.callAsync = callAsync;
          resolve();
        };
      });
      Meteor.callAsync = function (method, ...args) {
        const result = callAsync.call(this, method, ...args);
        return method === 'getFeatureProfiles' ? result.then(profiles => gate.then(() => profiles)) : result;
      };
    });
    await navigateInApp(page, '/admin/settings/feature-profiles');
    const addProfile = page.locator('.js-feature-profile-add');
    await expect(addProfile).toBeDisabled();
    await expect(page.locator('.js-feature-profiles-save')).toBeDisabled();
    await page.evaluate(() => window.releaseFeatureProfiles());
    await addProfile.click();
    await page.locator('.js-feature-profile-name').fill('Starter');
    await page.locator('.js-feature-profile-users').fill(user.username);
    await page.locator('.js-feature-profile-board-template').fill('missingBoard');
    await page.locator('.js-feature-profiles-save').click();
    await expect(page.locator('.js-feature-profiles-status')).toContainText('Board not found');
    expect(setting().featureProfiles).toEqual([]);
    await page.locator('.js-feature-profile-board-template').fill(source.boardId);
    await page.locator('.js-feature-profiles-save').click();
    await expect.poll(() => setting().featureProfiles[0]?.boardTemplateId).toBe(source.boardId);
    await expect.poll(() => db.findOne('users', { _id: user.id }).featureProfileId).toBeTruthy();

    await loginWithToken(page, user.id, user.token);
    await navigateInApp(page, '/');
    const title = 'Profile browser board ' + db.uid('');
    await page.locator('.js-create-board').first().click();
    const createPopup = page.locator('.js-pop-over');
    await createPopup.locator('.js-new-board-title').fill(title);
    await createPopup.locator('input[type="submit"]').click();
    let browserId;
    await expect.poll(() => {
      browserId = db.findOne('boards', { title })?._id;
      return browserId && db.countDocuments('lists', { boardId: browserId });
    }).toBe(3);
    created.push(browserId);
    const rest = await request.post('/api/boards', { headers: auth, data: { title: 'From REST' } });
    expect(rest.status()).toBe(200);
    const { _id: restId, defaultSwimlaneId } = await rest.json();
    created.push(restId);
    expect(db.findOne('swimlanes', { _id: defaultSwimlaneId }).boardId).toBe(restId);

    db.updateOne('boards', { _id: source.boardId }, { $set: { type: 'template-board' } });
    const imported = await request.post('/api/boards/import', {
      headers: auth, data: { board: { title: 'From import', defaultListWidth: 420, lists: [], cards: [], activities: [] } },
    });
    expect(imported.status(), await imported.text()).toBe(200);
    const { _id: importId } = await imported.json();
    created.push(importId);
    expect(db.findOne('boards', { _id: importId }).defaultListWidth).toBe(420);

    for (const id of [browserId, restId, importId]) {
      const board = db.findOne('boards', { _id: id });
      expect(board).toMatchObject({ autoWidth: true, permission: 'private' });
      expect(board.members.map(member => member.userId)).toEqual([user.id]);
      expect(board.labels).toEqual([{ _id: expect.any(String), name: 'Review', color: 'green' }]);
      expect(board.labels[0]._id).not.toBe(labels[0]._id);
      expect(db.find('lists', { boardId: id }).map(list => list.title).sort()).toEqual(['List A', 'List B', 'List C']);
      expect(db.find('customFields', { boardIds: id }).map(field => field.name)).toEqual(['Order']);
      expect(db.countDocuments('cards', { boardId: id })).toBe(0);
    }
    const unassigned = await request.post('/api/boards', {
      headers: { Authorization: 'Bearer ' + user2.token }, data: { title: 'No profile' },
    });
    expect(unassigned.status()).toBe(200);
    const { _id: blankId } = await unassigned.json();
    created.push(blankId);
    expect(db.countDocuments('lists', { boardId: blankId })).toBe(0);
    expect(db.findOne('boards', { _id: blankId }).autoWidth).not.toBe(true);
  } finally {
    restore(saved);
    db.cleanup({ boardIds: created });
  }
});
