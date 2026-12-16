'use strict';

/**
 * Spec 31 — All Boards / Templates redesign (#2339, #5850, commit 6dd360ad).
 *
 * The Templates container board is no longer auto-created at signup; it is
 * created lazily by the `ensureTemplatesBoard` Meteor method right before a
 * template is first saved/copied (server/models/users.js). The All Boards page
 * gained URL-addressable left-menu sub-views (config/router.js):
 *   - /templates (name 'allboards-templates') lists only type:'template-container'
 *     boards,
 *   - /remaining (name 'allboards-remaining') lists only regular boards not
 *     assigned to a workspace.
 *
 * These tests exercise:
 *   1. ensureTemplatesBoard creates the container and is idempotent,
 *   2. /templates shows template-container boards and hides regular boards,
 *   3. /remaining shows regular boards and hides template-container boards,
 *   4. the member-menu "Templates" link navigates to /templates,
 *   5. opening /templates does NOT auto-create an empty Template Container,
 *   6. the "Add Template Container" flow (createBoardWithInitialSwimlanes with
 *      type 'template-container') wires the user's profile pointers so templates
 *      can actually be added, and
 *   7. deleting a Template Container clears those profile pointers.
 */

const { test, expect } = require('../fixtures');
const db = require('../helpers/db');
const { loginWithToken, navigateInApp } = require('../helpers/auth');

const BASE_URL = process.env.WEKAN_BASE_URL || 'http://localhost:3000';

function callMethod(page, name, ...args) {
  return page.evaluate(
    ({ name, args }) =>
      new Promise(resolve => {
        Meteor.call(name, ...args, (err, res) =>
          resolve(err ? { error: err.reason || err.error || err.message } : { result: res ?? null }),
        );
      }),
    { name, args },
  );
}

// Read the visible board titles in the All Boards grid. The list renders after
// its subscription settles, so callers wrap this in expect.poll.
async function boardListNames(page) {
  return page.$$eval('li.js-board .board-list-item-name', els =>
    els.map(el => (el.textContent || '').trim()).filter(Boolean),
  );
}

test.describe('#2339 #5850 All Boards / Templates redesign', () => {
  test('#6628: Table view can open board creation where Lists can', async ({ page, user }) => {
    await page.addInitScript(() => {
      window.localStorage.setItem('wekan-all-boards-view', 'table');
    });
    await loginWithToken(page, user.id, user.token);
    await navigateInApp(page, '/allboards/remaining');

    const add = page.locator('.table-page-controls .js-add-board');
    await expect(add).toBeVisible({ timeout: 15_000 });
    await add.click();
    await expect(page.locator('.pop-over form').first()).toBeVisible({
      timeout: 10_000,
    });
  });

  test('#6628 negative: Table view does not create boards in Archive or Home', async ({ page, user }) => {
    await page.addInitScript(() => {
      window.localStorage.setItem('wekan-all-boards-view', 'table');
    });
    await loginWithToken(page, user.id, user.token);
    for (const section of ['archive', 'home']) {
      await navigateInApp(page, `/allboards/${section}`);
      await expect(page.locator('.boards-right-grid')).toBeVisible({
        timeout: 15_000,
      });
      await expect(
        page.locator('.table-page-controls .js-add-board'),
      ).toHaveCount(0);
    }
  });

  test('#6643: Archive shows an archived subtasks helper board', async ({ page, user }) => {
    const helper = db.seedBoard({
      ownerId: user.id,
      title: '^Subtasks for archived card^',
      cardTitlesPerList: [[]],
    });
    db.updateOne('boards', { _id: helper.boardId }, {
      $set: { archived: true, archivedAt: new Date() },
    });

    await page.addInitScript(() => {
      window.localStorage.setItem('wekan-all-boards-view', 'lists');
    });
    await loginWithToken(page, user.id, user.token);
    await navigateInApp(page, '/allboards/archive');

    await expect
      .poll(() => boardListNames(page), { timeout: 15_000 })
      .toContain('^Subtasks for archived card^');
  });

  test('TemplatePointerBleed: a client cannot redirect template saves', async ({ page, user }) => {
    await loginWithToken(page, user.id, user.token);
    const denied = await page.evaluate(async () => {
      try {
        await Meteor.users.updateAsync(Meteor.userId(), { $set: { 'profile.templatesBoardId': 'other' } });
        return false;
      } catch (error) {
        return error.error === 403;
      }
    });
    expect(denied).toBe(true);
    expect(db.findOne('users', { _id: user.id }).profile.templatesBoardId).toBeFalsy();
  });

  test('TemplatePointerBleed: saving a card ignores a foreign profile destination', async ({ page, user, user2 }) => {
    const source = db.seedBoard({ ownerId: user.id, cardTitlesPerList: [['Original']] });
    const foreign = db.seedBoard({ ownerId: user2.id, listCount: 0 });
    try {
      // Simulate profile data stored before the server protected these fields.
      db.updateOne('users', { _id: user.id }, { $set: {
        'profile.templatesBoardId': foreign.boardId,
        'profile.cardTemplatesSwimlaneId': foreign.swimlaneId,
      } });
      await loginWithToken(page, user.id, user.token);
      const card = db.findOne('cards', { boardId: source.boardId });
      const saved = await callMethod(page, 'saveCardAsTemplate', card._id);
      expect(saved.error).toBeUndefined();
      expect(db.find('lists', { boardId: foreign.boardId })).toHaveLength(0);
      expect(db.find('cards', { boardId: foreign.boardId })).toHaveLength(0);
      const own = db.findOne('boards', { type: 'template-container', 'members.userId': user.id });
      expect(db.findOne('cards', { boardId: own._id, title: card.title })).toBeTruthy();
    } finally {
      const owned = db.find('boards', { type: 'template-container', 'members.userId': user.id });
      db.cleanup({ boardIds: [source.boardId, foreign.boardId, ...owned.map(b => b._id)] });
    }
  });

  test('ensureTemplatesBoard creates the templates container and is idempotent', async ({ page, user }) => {
    let templatesBoardId;
    try {
      await loginWithToken(page, user.id, user.token);

      // No templates container exists yet for a freshly-seeded user.
      const before = db.findOne('users', { _id: user.id }, { 'profile.templatesBoardId': 1 });
      expect(before.profile && before.profile.templatesBoardId).toBeFalsy();

      const r1 = await callMethod(page, 'ensureTemplatesBoard');
      expect(r1.error).toBeUndefined();
      templatesBoardId = r1.result;
      expect(templatesBoardId).toBeTruthy();

      // The container board now exists and is type 'template-container'.
      const board = db.findOne('boards', { _id: templatesBoardId });
      expect(board).toBeTruthy();
      expect(board.type).toBe('template-container');
      expect(board.members.some(m => m.userId === user.id)).toBe(true);

      // profile.templatesBoardId points at it.
      let u = db.findOne('users', { _id: user.id }, { 'profile.templatesBoardId': 1 });
      expect(u.profile.templatesBoardId).toBe(templatesBoardId);

      // Exactly one template-container board owns by this user.
      const containers = db.find('boards', {
        type: 'template-container',
        'members.userId': user.id,
      });
      expect(containers.length).toBe(1);

      // Idempotent: a second call returns the same id and creates no duplicate.
      const r2 = await callMethod(page, 'ensureTemplatesBoard');
      expect(r2.error).toBeUndefined();
      expect(r2.result).toBe(templatesBoardId);

      u = db.findOne('users', { _id: user.id }, { 'profile.templatesBoardId': 1 });
      expect(u.profile.templatesBoardId).toBe(templatesBoardId);
      expect(
        db.find('boards', { type: 'template-container', 'members.userId': user.id }).length,
      ).toBe(1);
    } finally {
      if (templatesBoardId) {
        db.deleteMany('boards', { _id: templatesBoardId });
        db.deleteMany('swimlanes', { boardId: templatesBoardId });
        db.deleteMany('lists', { boardId: templatesBoardId });
        db.deleteMany('cards', { boardId: templatesBoardId });
      }
      // Catch any container created under this owner even if the method's
      // return value was lost.
      db.deleteMany('boards', { type: 'template-container', 'members.userId': user.id });
    }
  });

  test('/templates shows template-container boards and hides regular boards', async ({ page, user }) => {
    const regularTitle = db.uid('Regular');
    const templateTitle = db.uid('Template');
    const regular = db.seedBoard({ ownerId: user.id, title: regularTitle, listCount: 1 });
    const template = db.seedBoard({ ownerId: user.id, title: templateTitle, listCount: 1 });
    db.updateOne('boards', { _id: template.boardId }, { $set: { type: 'template-container' } });
    try {
      await loginWithToken(page, user.id, user.token);
      await navigateInApp(page, '/templates');

      await expect
        .poll(() => boardListNames(page), { timeout: 15000 })
        .toContain(templateTitle);
      const names = await boardListNames(page);
      expect(names).not.toContain(regularTitle);
    } finally {
      db.cleanup({ boardIds: [regular.boardId, template.boardId] });
    }
  });

  test('/remaining shows regular boards and hides template-container boards', async ({ page, user }) => {
    const regularTitle = db.uid('Regular');
    const templateTitle = db.uid('Template');
    const regular = db.seedBoard({ ownerId: user.id, title: regularTitle, listCount: 1 });
    const template = db.seedBoard({ ownerId: user.id, title: templateTitle, listCount: 1 });
    db.updateOne('boards', { _id: template.boardId }, { $set: { type: 'template-container' } });
    try {
      await loginWithToken(page, user.id, user.token);
      await navigateInApp(page, '/remaining');

      await expect
        .poll(() => boardListNames(page), { timeout: 15000 })
        .toContain(regularTitle);
      const names = await boardListNames(page);
      expect(names).not.toContain(templateTitle);
    } finally {
      db.cleanup({ boardIds: [regular.boardId, template.boardId] });
    }
  });

  test('member-menu Templates link navigates to the Templates section', async ({ page, user }) => {
    await loginWithToken(page, user.id, user.token);

    // Open the member (user) menu in the header.
    await page.locator('.js-open-header-member-menu').first().click();

    // Click the Templates entry (an anchor whose href is the /templates route).
    await page.locator('.pop-over a[href$="/templates"]').first().click();

    // `/templates` redirects: every All Boards section has an address of its
    // own now and Templates is `/allboards/templates`, so the old bare path
    // lands there rather than staying put. docs/Features/All-Boards/URLs.md
    await expect.poll(() => new URL(page.url()).pathname, { timeout: 15000 })
      .toBe('/allboards/templates');
  });

  test('opening /templates does NOT auto-create an empty Template Container', async ({ page, user }) => {
    try {
      // Freshly-seeded user has no templates container.
      const before = db.findOne('users', { _id: user.id }, { 'profile.templatesBoardId': 1 });
      expect(before.profile && before.profile.templatesBoardId).toBeFalsy();

      await loginWithToken(page, user.id, user.token);
      await navigateInApp(page, '/templates');

      // Wait until the All Boards grid has settled (the "Add board" entry is the
      // template-container add button in this sub-view) so any (removed) autorun
      // would have had the chance to fire.
      await expect(page.locator('li.js-add-board')).toBeVisible({ timeout: 15000 });

      // No container board was created for the user just by visiting the view,
      // and the profile pointer stays unset. Poll briefly to defeat any async
      // creation racing behind the render.
      await expect
        .poll(
          () =>
            db.find('boards', { type: 'template-container', 'members.userId': user.id }).length,
          { timeout: 5000 },
        )
        .toBe(0);
      const after = db.findOne('users', { _id: user.id }, { 'profile.templatesBoardId': 1 });
      expect(after.profile && after.profile.templatesBoardId).toBeFalsy();
    } finally {
      db.deleteMany('boards', { type: 'template-container', 'members.userId': user.id });
    }
  });

  test('Add Template Container wires the user\'s templates profile pointers', async ({ page, user }) => {
    let boardId;
    try {
      await loginWithToken(page, user.id, user.token);

      // Mirror the client "Add Template Container" flow (boardHeader.js
      // createBoardSubmit): create a type:'template-container' board with the
      // three role-tagged template swimlanes.
      const r = await callMethod(page, 'createBoardWithInitialSwimlanes', {
        title: 'My Templates',
        slug: 'my-templates',
        permission: 'private',
        type: 'template-container',
        migrationVersion: 1,
        swimlanes: [
          { title: 'Card Templates', sort: 1, type: 'template-container', role: 'card' },
          { title: 'List Templates', sort: 2, type: 'template-container', role: 'list' },
          { title: 'Board Templates', sort: 3, type: 'template-container', role: 'board' },
        ],
      });
      expect(r.error).toBeUndefined();
      boardId = r.result;
      expect(boardId).toBeTruthy();

      const board = db.findOne('boards', { _id: boardId });
      expect(board.type).toBe('template-container');

      // The created swimlanes, keyed by title.
      const swimlanes = db.find('swimlanes', { boardId });
      const byTitle = Object.fromEntries(swimlanes.map(s => [s.title, s._id]));

      // The user's profile now points at this container and each role swimlane,
      // which is what swimlane.isCardTemplatesSwimlane()/... checks so that
      // Card/List/Swimlane/Board templates can be added to it.
      const u = db.findOne('users', { _id: user.id }, {
        'profile.templatesBoardId': 1,
        'profile.cardTemplatesSwimlaneId': 1,
        'profile.listTemplatesSwimlaneId': 1,
        'profile.boardTemplatesSwimlaneId': 1,
      });
      expect(u.profile.templatesBoardId).toBe(boardId);
      expect(u.profile.cardTemplatesSwimlaneId).toBe(byTitle['Card Templates']);
      expect(u.profile.listTemplatesSwimlaneId).toBe(byTitle['List Templates']);
      expect(u.profile.boardTemplatesSwimlaneId).toBe(byTitle['Board Templates']);
    } finally {
      if (boardId) {
        db.deleteMany('swimlanes', { boardId });
        db.deleteOne('boards', { _id: boardId });
      }
      db.deleteMany('boards', { type: 'template-container', 'members.userId': user.id });
    }
  });

  test('deleting a Template Container clears the templates profile pointers', async ({ page, user }) => {
    let boardId;
    try {
      await loginWithToken(page, user.id, user.token);

      const r = await callMethod(page, 'createBoardWithInitialSwimlanes', {
        title: 'My Templates',
        slug: 'my-templates',
        permission: 'private',
        type: 'template-container',
        migrationVersion: 1,
        swimlanes: [
          { title: 'Card Templates', sort: 1, type: 'template-container', role: 'card' },
          { title: 'List Templates', sort: 2, type: 'template-container', role: 'list' },
          { title: 'Board Templates', sort: 3, type: 'template-container', role: 'board' },
        ],
      });
      boardId = r.result;
      expect(boardId).toBeTruthy();
      expect(
        db.findOne('users', { _id: user.id }, { 'profile.templatesBoardId': 1 }).profile.templatesBoardId,
      ).toBe(boardId);

      // Delete the container the same way the board sidebar does. The client
      // calls Boards.remove(id), which over DDP is the '/boards/remove' method;
      // call it directly since collections are not exposed as window globals in
      // this build. It still triggers the server before.remove hook (boardRemover).
      const del = await page.evaluate(
        id =>
          new Promise(resolve => {
            Meteor.call('/boards/remove', { _id: id }, err =>
              resolve(err ? { error: err.reason || err.error || err.message } : { result: 'ok' }),
            );
          }),
        boardId,
      );
      expect(del.error).toBeUndefined();

      // The board is gone and all four template profile pointers were unset.
      await expect.poll(() => db.findOne('boards', { _id: boardId }), { timeout: 5000 }).toBeNull();
      const u = db.findOne('users', { _id: user.id }, {
        'profile.templatesBoardId': 1,
        'profile.cardTemplatesSwimlaneId': 1,
        'profile.listTemplatesSwimlaneId': 1,
        'profile.boardTemplatesSwimlaneId': 1,
      });
      expect(u.profile.templatesBoardId).toBeFalsy();
      expect(u.profile.cardTemplatesSwimlaneId).toBeFalsy();
      expect(u.profile.listTemplatesSwimlaneId).toBeFalsy();
      expect(u.profile.boardTemplatesSwimlaneId).toBeFalsy();
    } finally {
      if (boardId) {
        db.deleteMany('swimlanes', { boardId });
        db.deleteOne('boards', { _id: boardId });
      }
      db.deleteMany('boards', { type: 'template-container', 'members.userId': user.id });
    }
  });

  test('#3070 top bar lists current board templates and copies custom fields', async ({ page, user }) => {
    const seeded = db.seedTemplatesBoard({
      ownerId: user.id,
      templateTitles: ['Deleted Template', 'Std Template'],
    });
    const [deletedTemplate, stdTemplate] = seeded.templateBoards;
    const customFieldId = db.uid('customfield');
    const newTitle = `Board from Std ${db.uid('copy')}`;
    let copiedBoardId;

    db.updateOne(
      'cards',
      { _id: deletedTemplate.cardId },
      { $set: { archived: true } },
    );
    db.insertOne('customFields', {
      _id: customFieldId,
      boardIds: [stdTemplate.linkedBoardId],
      name: 'Template priority',
      type: 'text',
      settings: {},
      showOnCard: true,
      automaticallyOnCard: false,
      alwaysOnCard: false,
      showLabelOnMiniCard: false,
      showSumAtTopOfList: false,
      createdAt: new Date(),
      modifiedAt: new Date(),
    });

    try {
      await loginWithToken(page, user.id, user.token);
      await page.goto(BASE_URL, { waitUntil: 'domcontentloaded' });
      await page.waitForFunction(
        expected =>
          Meteor.user()?.profile?.templatesBoardId === expected,
        seeded.containerId,
      );

      await page.locator('.js-create-board').click();
      await page.locator('.js-pop-over .js-board-template').click();
      const picker = page.locator('.js-pop-over');
      await expect(picker.locator('.js-minicard')).toHaveCount(1, {
        timeout: 15_000,
      });
      await expect(picker).toContainText('Std Template');
      await expect(picker).not.toContainText('Deleted Template');
      await expect(picker).not.toContainText('Alpha Card');

      const titleInput = picker.locator('.js-element-title');
      await expect(titleInput).toBeFocused();
      await titleInput.fill(newTitle);
      await expect(titleInput).toHaveValue(newTitle);
      await expect(picker.locator('[name=searchTerm]')).toHaveValue('');
      await picker.locator('.js-minicard').click();

      await expect.poll(() => {
        const copied = db.findOne('boards', { title: newTitle, type: 'board' });
        copiedBoardId = copied?._id;
        return copiedBoardId || null;
      }, { timeout: 15_000 }).not.toBeNull();
      await expect.poll(() =>
        db.findOne('customFields', {
          name: 'Template priority',
          boardIds: copiedBoardId,
        })?._id || null,
      ).not.toBeNull();
    } finally {
      if (copiedBoardId) {
        db.cleanup({ boardIds: [copiedBoardId] });
        db.deleteMany('customFields', { boardIds: copiedBoardId });
      }
      db.deleteMany('customFields', {
        boardIds: { $in: [stdTemplate.linkedBoardId] },
      });
      db.cleanup({ boardIds: [seeded.containerId] });
      db.deleteMany('boards', {
        _id: { $in: seeded.templateBoards.map(template => template.linkedBoardId) },
      });
      db.updateOne('users', { _id: user.id }, {
        $unset: {
          'profile.templatesBoardId': '',
          'profile.cardTemplatesSwimlaneId': '',
          'profile.listTemplatesSwimlaneId': '',
          'profile.boardTemplatesSwimlaneId': '',
        },
      });
    }
  });
});

test('Corsican template container action shows corrected wording', async ({ page, user }) => {
  await loginWithToken(page, user.id, user.token);
  await page.evaluate(() => Meteor.callAsync('setLanguage', 'co'));
  await navigateInApp(page, '/templates');
  const action = page.locator('a.board-list-item.is-template-container[title="Aghjunghje un cuntenitore di mudelli"]');
  await expect(action).toBeVisible();
  await expect(action).toContainText('Aghjunghje un cuntenitore di mudelli');
  await expect(action).not.toContainText('contenitore di Template');
});
