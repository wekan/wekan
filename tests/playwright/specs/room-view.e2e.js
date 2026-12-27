'use strict';
const { test, expect } = require('../fixtures');
const db = require('../helpers/db');
const { loginWithToken, openBoard, navigateInApp, waitForMeteor } = require('../helpers/auth');
const { selectBoardView } = require('../helpers/boardView');

test('3D walls, walking, elevator order and private board rooms', async ({ page, user, board }) => {
  db.updateOne('boards', { _id: board.boardId }, { $set: { title: 'Ala' } });
  const longName = 'Alakerran pitkä taulun nimi ' + 'x'.repeat(48);
  const extra = db.seedBoard({ ownerId: user.id, title: longName });
  const other = db.seedBoard({ ownerId: user.id, title: 'Ylä', cardTitlesPerList: [['Upper card']] });
  db.updateOne('users', { _id: user.id }, { $set: {
    'profile.dateFormatOverride': true,
    'profile.dateFormat': 'DD-MM-YYYY-date-only',
    'profile.boardWorkspacesTree': [{ id: 'b', name: 'Yläkerta', children: [{ id: 'a', name: 'Alakerta' }] }],
    'profile.boardWorkspaceAssignments': { [board.boardId]: 'a', [other.boardId]: 'b', [extra.boardId]: 'a' },
  } });
  try {
    await loginWithToken(page, user.id, user.token);
    await openBoard(page, board.boardId, board.slug);
    await selectBoardView(page, '.js-open-3d-view');
    await expect(page.locator('.room-wall')).toHaveCount(4);
    const sunlitWalls = () => page.locator('.room-tall-window').evaluateAll(panes =>
      panes.filter(pane => getComputedStyle(pane, '::before').content !== 'none')
        .map(pane => pane.closest('.room-wall').dataset.wall));
    await expect.poll(sunlitWalls).toEqual(['0']);
    await expect(page.locator('.room-wall:has(.room-glass-table:visible)')).toHaveAttribute('data-wall', '0');
    const lift = page.locator('.room-nav .room-lift');
    const location = lift.locator('.room-location span');
    const trim = page.locator('.is-front .room-trim');
    const checkLocation = async (number, title, workspace) => {
      const parts = [number, title, workspace];
      await expect(trim.locator('.room-face, .room-titles > *')).toHaveText(parts);
      await expect(location).toHaveText(parts);
      await expect(lift).toHaveAttribute('title', parts.join(' · '));
      await expect(lift).toHaveAccessibleName(parts.join(' · '));
    };
    await checkLocation('01', 'Ala', 'Alakerta');
    await expect(page.locator('.room-clock')).not.toContainText('Alakerta');
    await expect(trim.locator('.room-workspace-name')).toHaveCSS('color', 'rgb(255, 255, 255)');
    await expect(page.locator('.room-clock strong')).toHaveCSS('color', 'rgb(255, 255, 255)');
    const wallTitle = page.locator('.is-front .room-trim strong');
    await expect(wallTitle).toHaveCSS('color', 'rgb(113, 245, 161)');
    await expect(page.locator('.room-clock span')).toHaveText(/^\d{2}-\d{2}-\d{4}$/);
    await expect(page.locator('.room-person .room-pants')).toHaveCount(1);
    const surface = page.locator('.is-front .room-screen');
    await expect(surface.locator('.js-minicard').first()).toBeVisible({ timeout: 15000 });
    await expect(surface.locator('.room-stage')).toHaveCount(0);
    await page.keyboard.press('ArrowUp');
    await expect(page.locator('.room-world')).toHaveAttribute('style', /63.75px/);
    await page.keyboard.press('ArrowRight');
    await checkLocation('02', 'Ala', 'Alakerta');
    await expect.poll(sunlitWalls).toEqual(['1']);
    await expect(page.locator('.room-wall:has(.room-glass-table:visible)')).toHaveAttribute('data-wall', '1');
    await expect(page.locator('.is-front .room-screen')).toHaveAttribute('data-view', 'board-view-cal');
    await page.locator('.is-front .room-choice').selectOption('board-view-table');
    await expect(page.locator('.is-front .room-screen')).toHaveAttribute('data-view', 'board-view-table');
    await page.keyboard.press('ArrowLeft');
    await expect.poll(sunlitWalls).toEqual(['0']);
    await expect(page.locator('.room-wall:has(.room-glass-table:visible)')).toHaveAttribute('data-wall', '0');
    await expect(page.locator('.is-front .room-screen')).toHaveAttribute('data-view', 'board-view-swimlanes');
    await page.locator('.room-speech input').fill('Private draft');
    await page.locator('.room-exit[data-door="right"]').click();
    await expect(page.locator('.hall-end[data-end=front]')).toBeVisible();
    await page.locator('.hall-end[data-end=front] .room-shaft[data-lift="B"]').click();
    const heading = page.locator('.room-elevator-panel header strong');
    await expect(heading.locator('i.fa-sort')).toBeVisible();
    await expect(heading).toHaveText(/^\s*B · /);
    await expect(page.locator('.room-floor-select span')).toHaveText(['Yläkerta', 'Alakerta']);
    await expect(page.locator('.room-floor b')).toHaveText(['2', '1']);
    const shafts = page.locator('.hall-end[data-end=front] .room-shaft');
    await expect(shafts).toHaveText(['Workspaces', 'Workspaces']);
    await expect(page.locator('.room-floor[aria-current="true"]')).toContainText('Alakerta');
    const lower = page.getByRole('group', { name: 'Alakerta', exact: true });
    const upper = page.getByRole('group', { name: 'Yläkerta', exact: true });
    const lowerDoor = lower.getByRole('button', { name: 'Ala', exact: true });
    await expect(lowerDoor).toBeVisible();
    await expect(lower.locator('.room-door')).toHaveCount(2);
    await expect(lower.getByRole('button', { name: longName })).toBeVisible();
    await expect(upper.locator('.room-door bdi')).toHaveText(['Ylä']);
    await expect(upper.locator('.room-lift-signal')).toHaveCount(0);
    await expect(lowerDoor.locator('.room-lift-signal')).toHaveCount(0);
    const viewport = page.viewportSize();
    for (const size of [viewport, { width: 360, height: 720 }]) {
      await page.setViewportSize(size);
      await expect.poll(() => lower.evaluate(row => row.scrollWidth <= row.clientWidth)).toBe(true);
      const count = lower.locator('.room-floor-select small');
      await expect(count).toBeVisible();
      await expect(count).toHaveText('2');
      const workspace = await lower.locator('.room-floor-select').boundingBox();
      const rooms = await lower.locator('.room-doors').boundingBox();
      expect(rooms.y).toBeGreaterThanOrEqual(workspace.y + workspace.height);
      expect(rooms.x).toBeCloseTo(workspace.x, 0);
      expect(rooms.width).toBeCloseTo(workspace.width, 0);
    }
    await page.setViewportSize(viewport);
    await upper.locator('.room-floor-select').click();
    const hall = page.locator('.room-world.in-hall');
    await expect(hall.locator('.hall-end strong')).toHaveText(['Yläkerta', 'Yläkerta']);
    await expect(page.locator('.hall-back, .hall-back-door')).toHaveCount(0);
    const rear = hall.locator('.hall-end[data-end=rear]');
    await expect(rear).toBeHidden();
    await page.keyboard.press('ArrowRight');
    await page.keyboard.press('ArrowRight');
    await expect(rear).toBeVisible();
    await expect(rear.locator('.room-shaft')).toHaveText(['Workspaces', 'Workspaces']);
    await rear.locator('[data-lift="B"]').click();
    await expect(heading).toHaveText(/^\s*B · /);
    await page.keyboard.press('Escape');
    await page.keyboard.press('ArrowUp');
    await expect(heading).toHaveText(/^\s*A · /);
    await page.keyboard.press('Escape');
    await expect(hall.locator('.hall-end[data-end=front]')).toBeHidden();
    await expect(shafts).toHaveText(['Workspaces', 'Workspaces']);
    await expect(location).toHaveText(['Yläkerta']);
    await expect(page.locator('.room-wall')).toHaveCount(0);
    await expect(page.locator('.room-screen')).toHaveCount(0);
    const workspaceBoard = hall.locator('.hall-door');
    await expect(workspaceBoard).toHaveText(['Ylä']);
    await page.keyboard.press('Escape');
    await checkLocation('01', 'Ala', 'Alakerta');
    await lift.click();
    await upper.locator('.room-floor-select').click();
    await expect(workspaceBoard).toHaveText(['Ylä']);
    await page.keyboard.press('ArrowLeft');
    await expect(hall).toHaveAttribute('style', /rotateY\(-90deg\)/);
    await workspaceBoard.click();
    await expect(page).toHaveURL(new RegExp(other.boardId));
    await expect(page.locator('.room-transit')).toHaveCount(0);
    await expect(wallTitle).toHaveText('Ylä');
    await expect(wallTitle).toHaveCSS('color', 'rgb(113, 245, 161)');
    await checkLocation('01', 'Ylä', 'Yläkerta');
    await expect(page.locator('.room-speech input')).toHaveValue('');
    await expect(surface.locator('.js-minicard').first()).toContainText('Upper card');
    await page.locator('.room-exit[data-door="right"]').click();
    await expect(shafts).toHaveText(['Workspaces', 'Workspaces']);
    await expect(lift.locator('i.fa-sort')).toBeVisible();
    await expect(lift).toHaveAccessibleName('Ylä · Yläkerta');
    await expect(location).toHaveText(['Ylä', 'Yläkerta']);
    await expect(location.first()).toHaveCSS('color', 'rgb(113, 245, 161)');
    await expect(location.last()).not.toHaveCSS('color', 'rgb(113, 245, 161)');
    await expect(page.locator('.room-nav .room-door')).toHaveCount(0);
    await page.locator('.hall-end[data-end=front] .room-shaft[data-lift="A"]').click();
    await expect(heading.locator('i.fa-sort')).toBeVisible();
    await expect(heading).toHaveText(/^\s*A · /);
    await expect(page.locator('.room-floor[aria-current="true"]')).toContainText('Yläkerta');
    await expect(upper.locator('.room-door bdi')).toHaveText(['Ylä']);
    const activeBoard = page.locator('.room-levels .room-door[aria-current="true"]');
    await expect(activeBoard.locator('bdi')).toHaveText(['Ylä']);
    await expect(activeBoard).toHaveCSS('color', 'rgb(113, 245, 161)');
    await lowerDoor.click();
    await expect(page).toHaveURL(new RegExp(board.boardId));
    await checkLocation('01', 'Ala', 'Alakerta');
    await expect(shafts).toHaveCount(0);
    await expect(page.locator('.room-nav .room-door')).toHaveCount(0);
    await expect(wallTitle).toHaveText('Ala');
    await expect(surface.locator('.js-minicard').first()).toContainText('Alpha Card');
    await lift.click();
    await expect(lower).toHaveAttribute('aria-current', 'true');
    await expect(lower.locator('b')).toHaveText('1');
    await expect(upper.locator('b')).toHaveText('2');
    await expect(activeBoard.locator('bdi')).toHaveText(['Ala']);
    await expect(activeBoard.locator('.room-lift-signal')).toHaveText('1');
    await expect(upper.locator('.room-lift-signal')).toHaveCount(0);
    await expect(lowerDoor).toHaveCSS('color', 'rgb(113, 245, 161)');
    await expect(upper.locator('.room-door')).not.toHaveCSS('color', 'rgb(113, 245, 161)');
    await lower.getByRole('button', { name: longName }).click();
    await checkLocation('01', longName, 'Alakerta');
    await page.locator('.room-exit[data-door="right"]').click();
    await expect(shafts).toHaveText(['Workspaces', 'Workspaces']);
    await page.locator('.room-home').click();
    await expect(shafts).toHaveCount(0);
    await lift.click();
    await expect(activeBoard.locator('bdi')).toHaveText([longName]);
    await expect(lowerDoor).not.toHaveCSS('color', 'rgb(113, 245, 161)');
  } finally { db.cleanup({ boardIds: [other.boardId, extra.boardId] }); }
});

test('the room window stays below the clock while corridor logos follow the header', { tag: '@site-wide' }, async ({ page, user, board }) => {
  const saved = db.findOne('settings', {});
  const selector = { _id: saved._id };
  try {
    db.updateOne('settings', selector, { $set: { hideLogo: false, customTopLeftCornerLogoImageUrl: '' } });
    await loginWithToken(page, user.id, user.token);
    await openBoard(page, board.boardId, board.slug);
    await selectBoardView(page, '.js-open-3d-view');
    const logos = page.locator('.room-brand-logo');
    const header = page.locator('#header-quick-access .header-logo img, #header-quick-access img.header-logo');
    const checkLogos = async expected => {
      await expect(header).toHaveAttribute('src', expected);
      const src = await header.getAttribute('src');
      await expect(logos).toHaveCount(0);
      const sky = page.locator('.room-window');
      await expect(sky).toBeVisible();
      await expect(sky).toHaveCSS('background-image', /radial-gradient/);
      const box = await sky.boundingBox();
      const clock = await page.locator('.room-clock').boundingBox();
      expect(clock.y + clock.height).toBeLessThan(box.y);
      const door = await page.locator('.room-exit').boundingBox();
      expect(box.y + box.height).toBeLessThan(door.y);
      expect(Math.abs(box.x - clock.x)).toBeLessThan(2);
      await page.locator('.room-exit').click();
      await expect(logos).toHaveCount(2);
      for (const logo of await logos.all()) {
        await expect(logo).toHaveAttribute('src', src);
        await logo.evaluate(img => img.decode());
      }
    };
    await checkLogos(/\/logo-header\.png$/);
    const front = page.locator('.hall-end[data-end=front]');
    const logo = await front.locator('.room-brand-logo').boundingBox();
    const workspace = await front.locator('strong').boundingBox();
    expect(logo.y + logo.height).toBeLessThan(workspace.y);
    await page.locator('.room-home').click();
    const custom = '/android-chrome-192x192.png';
    db.updateOne('settings', selector, { $set: { customTopLeftCornerLogoImageUrl: custom } });
    await checkLogos(custom);
    db.updateOne('settings', selector, { $set: { hideLogo: true } });
    await expect(logos).toHaveCount(0);
    await expect(front.locator('strong')).toBeVisible();
    await page.locator('.room-home').click();
    await expect(page.locator('.room-clock strong')).toBeVisible();
    await expect(page.locator('.room-window')).toBeVisible();
    await expect(logos).toHaveCount(0);
  } finally {
    const $set = {}, $unset = {};
    for (const key of ['hideLogo', 'customTopLeftCornerLogoImageUrl']) {
      if (saved[key] === undefined) $unset[key] = '';
      else $set[key] = saved[key];
    }
    db.updateOne('settings', selector, { $set, $unset });
  }
});

test('3D direction pad keeps the cube between the four movement buttons', async ({ boardPage: page }) => {
  await selectBoardView(page, '.js-open-3d-view');
  const pad = page.locator('.room-pad');
  const arrow = dir => pad.locator(`[data-key="Arrow${dir}"]`);
  const home = pad.locator('.room-home');
  await expect(home).toBeVisible();
  await expect(arrow('Left')).toHaveText('←');
  await expect(arrow('Right')).toHaveText('→');
  for (const width of [1280, 360]) {
    await page.setViewportSize({ width, height: 720 });
    const centre = await home.boundingBox();
    const cube = await home.locator('.fa-cube').boundingBox();
    expect(Math.abs(cube.x + cube.width / 2 - centre.x - centre.width / 2)).toBeLessThan(1);
    expect(Math.abs(cube.y + cube.height / 2 - centre.y - centre.height / 2)).toBeLessThan(1);
    for (const [dir, x, y] of [['Up', 0, -1], ['Left', -1, 0], ['Right', 1, 0], ['Down', 0, 1]]) {
      const box = await arrow(dir).boundingBox();
      expect(Math.sign(box.x - centre.x)).toBe(x);
      expect(Math.sign(box.y - centre.y)).toBe(y);
    }
    const nav = page.locator('.room-nav');
    expect(await nav.evaluate(el => el.scrollWidth <= el.clientWidth)).toBe(true);
  }
  const world = page.locator('.room-world');
  const start = await world.getAttribute('style');
  await arrow('Up').click();
  await expect(world).toHaveAttribute('style', /63.75px/);
  await arrow('Down').click();
  await expect(world).toHaveAttribute('style', start);
  await arrow('Right').click();
  await expect(page.locator('.is-front')).toHaveAttribute('data-wall', '1');
  await arrow('Left').click();
  await expect(page.locator('.is-front')).toHaveAttribute('data-wall', '0');
  await arrow('Down').click();
  await home.click();
  await expect(world).toHaveAttribute('style', start);
});

test('two active members see distinct shirts, black pants and live cards', async ({ browser, page, user, user2, board }) => {
  db.updateOne('users', { _id: user.id }, { $set: { 'profile.avatarUrl': '/android-chrome-192x192.png' } });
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
    const names = page.locator('.room-shirt .room-name');
    await expect(names).toHaveCount(2);
    await expect(names.first()).not.toBeEmpty();
    expect(await names.evaluateAll(nodes => nodes.every(node => {
      const shirt = node.parentElement.getBoundingClientRect();
      const name = node.getBoundingClientRect();
      return name.top >= shirt.top && name.bottom <= shirt.bottom;
    }))).toBe(true);
    const photo = page.locator('.room-head img.avatar-image').first();
    await expect(photo).toBeVisible();
    await photo.evaluate(img => img.decode());
    // Check the visible photo and initials against the V-neck, not the head container.
    // The portrait is zoomed and clipped within the visible head bounds.
    const avatars = page.locator('.room-head .member');
    await expect(avatars).toHaveCount(2);
    const positions = await avatars.evaluateAll(nodes => nodes.map(node => {
      const avatar = node.getBoundingClientRect();
      const shirt = node.closest('.room-person').querySelector('.room-shirt').getBoundingClientRect();
      return {
        centre: Math.abs(avatar.x + avatar.width / 2 - shirt.x - shirt.width / 2),
        overlap: (avatar.bottom - shirt.top) / shirt.height,
      };
    }));
    for (const { centre, overlap } of positions) {
      expect(centre).toBeLessThan(1);
      expect(overlap).toBeGreaterThanOrEqual(0.09);
      expect(overlap).toBeLessThan(0.15);
    }
    const input = page.locator('.room-speech input');
    const text = '<b>Terve!</b> 🙂';
    await input.fill(text);
    await input.press('Enter');
    await expect(input).toHaveValue('');
    const local = page.locator('.room-bubble');
    const remote = guest.locator('.room-bubble');
    await expect(remote.locator('span')).toHaveText(text);
    await expect(remote.locator('b')).toHaveCount(0);
    await expect.poll(async () => {
      const bubble = await local.boundingBox();
      const head = await photo.boundingBox();
      return bubble.y + bubble.height < head.y;
    }).toBe(true);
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
    const screen = page.locator('.is-front .room-screen');
    const card = screen.locator('.js-minicard').filter({ hasText: 'Alpha Card' }).first();
    await expect(card).toBeVisible();
    await expect(page.locator('.room-name').first()).toBeVisible();
    await card.click({ timeout: 8000 });
    await expect(page.locator('.js-card-details').first()).toBeVisible();
    // Card details now open over the room in the shared application.
    await page.locator('.js-card-details .js-close-card-details:visible').first().click();
    await expect(page.locator('.js-card-details')).toHaveCount(0);
    await page.locator('.is-front .room-zoom').click();
    await expect(page.locator('.room-window')).toBeHidden();
    await expect(page.locator('.room-tall-window:visible, .room-glass-table:visible')).toHaveCount(0);
    await expect(page.locator('.room-clock')).toBeHidden();
    await expect(page.locator('.room-exit')).toBeHidden();
    await card.click();
    await expect(page.locator('.js-card-details').first()).toBeVisible();
    await page.locator('.js-card-details .js-close-card-details:visible').first().click();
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

test('wall controls work at projected coordinates and the fourth wall shows Chat', async ({ boardPage: page }) => {
  await selectBoardView(page, '.js-open-3d-view');
  const wall = page.locator('.is-front .room-screen');
  await expect(wall.locator('.js-minicard').first()).toBeVisible();
  await expect(page.locator('[data-wall="3"] .room-preview')).toContainText('Chat');
  // A short lane can put the height grip at exactly the same Y as a card.
  const lane = wall.locator('.js-swimlane').first();
  const grip = lane.locator('.js-swimlane-resize-handle');
  await expect(grip).toBeVisible();
  const offset = await lane.evaluate(el => {
    const card = el.querySelector('.js-minicard').getBoundingClientRect();
    const handle = el.querySelector('.js-swimlane-resize-handle').getBoundingClientRect();
    const delta = card.y + card.height / 2 - handle.y - handle.height / 2;
    const height = (parseFloat(getComputedStyle(el).height) + delta * el.offsetHeight / el.getBoundingClientRect().height) + 'px';
    for (const prop of ['height', 'min-height', 'max-height']) {
      el.style.setProperty(prop, height, 'important');
    }
    const grip = el.querySelector('.js-swimlane-resize-handle').getBoundingClientRect();
    return Math.abs(card.y + card.height / 2 - grip.y - grip.height / 2);
  });
  expect(offset).toBeLessThan(2);
  // Click where the control is painted on the unexpanded, front-facing wall.
  await wall.locator('.js-minicard').first().click();
  await expect(page.locator('.js-card-details').first()).toBeVisible();
});

test('wall controls allow adding cards from the list menu', async ({ boardPage: page }) => {
  await selectBoardView(page, '.js-open-3d-view');
  const wall = page.locator('.is-front .room-screen');
  await wall.locator('.js-open-list-menu').first().click();
  await expect(page.locator('.js-pop-over')).toBeVisible();
  await page.locator('.js-pop-over .js-add-card.list-header-plus-bottom').click();
  await wall.locator('.js-inlined-form textarea.js-card-title').first().fill('Added from the wall');
  await wall.locator('.js-inlined-form button[type=submit]').first().click();
  await expect(wall.locator('.js-minicard').filter({ hasText: 'Added from the wall' })).toBeVisible();
});

test('corridor doors respond to distance and entering a board leaves space for active members', async ({ browser, page, user, user2, board }) => {
  const other = db.seedBoard({ ownerId: user.id, title: 'Destination' });
  // Five doors give the smallest window on the left and a wider one on the right.
  const extras = ['Third', 'Fourth', 'Fifth'].map(title =>
    db.seedBoard({ ownerId: user.id, title: title + ' room' }));
  const guest = await browser.newPage();
  try {
    db.addBoardMember({ boardId: other.boardId, userId: user2.id, isAdmin: false });
    await loginWithToken(guest, user2.id, user2.token);
    await openBoard(guest, other.boardId, other.slug);
    await selectBoardView(guest, '.js-open-3d-view');
    await expect(guest.locator('.room-stage')).toBeVisible();
    await loginWithToken(page, user.id, user.token);
    await openBoard(page, board.boardId, board.slug);
    await selectBoardView(page, '.js-open-3d-view');
    const door = page.locator('.room-exit[data-door="right"]');
    await expect(door).toBeVisible();
    await expect(page.locator('.room-exit')).toHaveCount(1);
    const clock = page.locator('.room-clock');
    await expect(clock).toBeVisible();
    await expect(clock).toHaveCSS('background-image', /repeating-radial-gradient/);
    await expect(clock.locator('strong')).toHaveCSS('color', 'rgb(255, 255, 255)');
    const weekday = await clock.locator('time').evaluate(el =>
      new Date(el.dateTime).toLocaleDateString('en', { weekday: 'long' }));
    await expect(clock.locator('strong')).toHaveText(weekday);
    await expect(clock.locator('span')).toHaveText(/\d{4}-\d{2}-\d{2} \d{2}:\d{2}/);
    const wall = page.locator('.room-wall.is-front');
    await expect(wall.locator('.room-screen').locator('.js-minicard').first()).toBeVisible();
    const wallBox = await wall.boundingBox();
    const clockBox = await clock.boundingBox();
    const panel = await wall.locator('.room-panel').boundingBox();
    const exit = await door.boundingBox();
    const sky = wall.locator('.room-tall-window');
    await expect(sky).toHaveCSS('background-image', /radial-gradient/);
    const sun = await sky.evaluate(el => {
      const disc = getComputedStyle(el, '::before');
      return {
        width: parseFloat(disc.width),
        height: parseFloat(disc.height),
        bottom: parseFloat(disc.top) + parseFloat(disc.height),
        paneHeight: el.clientHeight,
      };
    });
    expect(sun.width).toBeGreaterThan(0);
    expect(sun.height).toBe(sun.width);
    expect(sun.bottom).toBeLessThan(sun.paneHeight / 4);
    const glassTable = wall.locator('.room-glass-table');
    await glassTable.evaluate(img => img.decode());
    const pane = await sky.boundingBox();
    const tableBox = await glassTable.boundingBox();
    expect(pane.height).toBeGreaterThan(wallBox.height * 0.85);
    expect(pane.x + pane.width).toBeLessThan(panel.x);
    expect(tableBox.x).toBeGreaterThan(wallBox.x);
    expect(tableBox.x + tableBox.width).toBeLessThan(panel.x);
    expect(tableBox.y).toBeGreaterThan(pane.y + pane.height / 2);
    expect(tableBox.y).toBeLessThan(pane.y + pane.height);
    // The bottom of the pedestal, excluding its shadow, meets the floor
    // just in front of the wall, below the door and baseboard.
    const base = tableBox.y + tableBox.height * (331 / 340);
    expect(base).toBeGreaterThanOrEqual(wallBox.y + wallBox.height);
    expect(base).toBeLessThan(wallBox.y + wallBox.height * 1.03);
    expect(panel.width).toBeGreaterThan(wallBox.width * 0.65);
    expect(panel.x + panel.width).toBeLessThan(clockBox.x);
    expect(Math.abs(panel.y + panel.height - exit.y - exit.height)).toBeLessThan(2);
    const screen = await wall.locator('.room-screen').boundingBox();
    expect(screen.height).toBeGreaterThan(wallBox.height * 0.74);
    await expect(page.locator('.room-wall[data-wall="2"]')).toBeHidden();
    expect(clockBox.y + clockBox.height).toBeLessThan(exit.y);
    expect(Math.abs(clockBox.x + clockBox.width / 2 - exit.x - exit.width / 2)).toBeLessThan(2);
    const passage = () => door.evaluate(el => getComputedStyle(el, '::before').visibility);
    await expect.poll(passage).toBe('hidden');
    await expect(door.locator('.room-leaf')).toHaveCSS('transform', 'none');
    await expect(door.locator('.room-handle')).toBeVisible();
    const walk = async steps => {
      for (let i = 0; i < steps; i++) await page.keyboard.press('ArrowUp');
    };
    await page.keyboard.press('ArrowRight');
    await walk(5);
    await page.keyboard.press('ArrowLeft');
    await walk(4);
    await expect(door).toHaveClass(/is-open/);
    await expect.poll(passage).toBe('visible');
    const leaf = door.locator('.room-leaf');
    await expect.poll(async () => (await leaf.boundingBox()).width / (await door.boundingBox()).width).toBeLessThan(0.5);
    await page.keyboard.press('ArrowDown');
    await expect(door).not.toHaveClass(/is-open/);
    await expect.poll(passage).toBe('hidden');
    await expect.poll(async () => (await leaf.boundingBox()).width / (await door.boundingBox()).width).toBeGreaterThan(0.8);
    await walk(3);
    await expect(page.locator('.hall-end[data-end=front]')).toBeVisible();
    const world = page.locator('.room-world');
    const destination = page.locator('.hall-door', { hasText: 'Destination' });
    const turn = dir => page.locator(`.room-pad [data-key="Arrow${dir}"]`).click();
    await expect(page.locator('.hall-door')).toHaveCount(5);
    const windows = world.locator('.hall-window');
    await expect(windows).toHaveCount(4);
    const checkLeftWindow = async () => {
      const sun = windows.locator('.hall-sun:visible');
      await expect(sun).toHaveCount(1);
      const kitchen = windows.locator('.hall-kitchen:visible');
      await expect(kitchen).toHaveCount(1);
      await expect(windows.locator('.hall-sun:visible + .hall-kitchen')).toBeVisible();
      await expect(windows.locator('.hall-sun:visible ~ .hall-plant-table')).toBeHidden();
      await expect(windows.locator('.hall-plant-table:visible').first()).toBeVisible();
      await kitchen.evaluate(img => img.decode());
      expect(await kitchen.evaluate(img => img.offsetWidth <= img.parentElement.clientWidth)).toBe(true);
      await expect(kitchen).toHaveCSS('pointer-events', 'none');
      await expect.poll(async () => {
        const box = await sun.boundingBox();
        return box && box.x >= 0 && box.x + box.width < page.viewportSize().width / 2;
      }).toBe(true);
    };
    await checkLeftWindow();
    const tables = windows.locator('.hall-plant-table:visible');
    await expect(tables).toHaveCount(3);
    for (const table of await tables.all()) {
      await table.locator('.hall-plants').evaluate(img => img.decode());
      // Measure on the side wall before the perspective transform.
      const bounds = await table.evaluate(el => {
        const plants = el.querySelector('.hall-plants');
        return {
          glassBottom: el.parentElement.clientHeight,
          paneWidth: el.parentElement.clientWidth,
          tableTop: el.offsetTop,
          tableWidth: el.offsetWidth,
          foliageTop: el.offsetTop + plants.offsetTop,
          potBase: plants.offsetTop + plants.offsetHeight,
          surfaceHeight: parseFloat(getComputedStyle(el, '::after').height),
        };
      });
      expect(bounds.tableWidth).toBeLessThanOrEqual(bounds.paneWidth);
      expect(bounds.tableTop).toBeGreaterThan(bounds.glassBottom);
      expect(bounds.foliageTop).toBeLessThan(bounds.glassBottom);
      expect(bounds.potBase).toBeGreaterThan(0);
      expect(bounds.potBase).toBeLessThan(bounds.surfaceHeight);
    }
    const windowWidth = side => world.locator('.hall-side.' + side + ' .hall-window.front')
      .evaluate(el => el.offsetWidth);
    const leftWidth = await windowWidth('left');
    // The unpaired fifth door occupies space only on the left.
    expect(leftWidth).toBeGreaterThan(0);
    expect(await windowWidth('right')).toBeGreaterThan(leftWidth);
    await expect(windows.first()).toHaveCSS('pointer-events', 'none');
    await page.keyboard.press('ArrowDown');
    await expect(world).toHaveClass(/in-hall/);
    await turn('Left');
    await expect(world).toHaveAttribute('style', /rotateY\(-90deg\)/);
    await expect(world.locator('.hall-side.left .hall-window.front')).toBeVisible();
    await checkLeftWindow();
    await expect(world).toHaveClass(/in-hall/);
    await page.keyboard.press('ArrowRight');
    await expect(world).toHaveAttribute('style', /rotateY\(0deg\)/);
    const positions = () => page.locator('.room-stage').evaluate(stage => {
      const depth = selector => {
        const transform = getComputedStyle(stage.querySelector(selector)).transform;
        return new DOMMatrixReadOnly(transform).m43;
      };
      return ['.room-ground', '.room-ceiling', '.hall-side.left', '.hall-side.right',
        '.hall-end[data-end=front]', '.hall-end[data-end=rear]', '.hall-door', '.room-person'].map(depth);
    });
    await expect.poll(positions).toEqual([-500, -500, -500, -500, -2600, 1600, 0, 0]);
    const frontLift = world.locator('.hall-end[data-end=front]');
    const before = await frontLift.boundingBox();
    await walk(1);
    await expect.poll(positions).toEqual([0, 0, 0, 0, -2100, 2100, 500, 0]);
    expect((await frontLift.boundingBox()).width).toBeGreaterThan(before.width);
    expect(await windowWidth('left')).toBe(leftWidth);
    await turn('Right');
    await checkLeftWindow();
    await turn('Right');
    await expect(world).toHaveAttribute('style', /rotateY\(180deg\)/);
    await checkLeftWindow();
    await walk(1);
    await expect(world).toHaveAttribute('style', /--hall-offset:-500px/);
    await expect(world).toHaveClass(/in-hall/);
    await expect(page).toHaveURL(new RegExp(board.boardId));
    await turn('Left');
    await turn('Left');
    const row = await page.locator('.hall-door').evaluateAll(nodes =>
      nodes.findIndex(node => node.textContent.includes('Destination')));
    await walk(Math.floor(row / 2));
    await turn(row % 2 ? 'Right' : 'Left');
    await expect.poll(() => destination.evaluate(el => {
      const offset = getComputedStyle(el).getPropertyValue('--hall-offset');
      return parseFloat(el.style.getPropertyValue('--depth')) + parseFloat(offset);
    })).toBe(0);
    await destination.click({ trial: true });
    await walk(1);
    await expect(world).toHaveClass(/in-hall/);
    await expect(page).toHaveURL(new RegExp(board.boardId));
    await walk(4);
    await expect(page).toHaveURL(new RegExp(other.boardId));
    await expect(page.locator('.room-transit')).toHaveCount(0);
    await expect(page.locator('.room-world')).toHaveAttribute('style', /-142.5px/);
    await expect(guest.locator('.room-person[data-player="' + user.id + '"]')).toHaveAttribute('style', /190px/);
  } finally {
    await guest.close();
    db.cleanup({ boardIds: [other.boardId, ...extras.map(b => b.boardId)] });
  }
});

test('flower pots stay in view when facing either corridor door', async ({ boardPage: page, user }) => {
  const other = db.seedBoard({ ownerId: user.id, title: 'Opposite room' });
  const third = db.seedBoard({ ownerId: user.id, title: 'Next room' });
  try {
    await selectBoardView(page, '.js-open-3d-view');
    await page.locator('.room-exit[data-door="right"]').click();
    const hall = page.locator('.room-world.in-hall');
    await expect(hall.locator('.hall-door')).toHaveCount(3);
    for (const side of ['left', 'right']) {
      await page.keyboard.press('ArrowLeft');
      if (side === 'right') await page.keyboard.press('ArrowLeft');
      const plants = hall.locator('.hall-side.' + side + ' .hall-plants:visible');
      // Ladybird clips a mirrored image inside the 3D wall even when its
      // bounding box is fully on screen.
      await expect(plants).toHaveCSS('transform', 'none');
      await plants.evaluate(img => img.decode());
      // Two quick turns can replace a running transition.
      await expect.poll(() => plants.evaluate(img =>
        img.closest('.hall-side').getAnimations().length)).toBe(0);
      const stage = await page.locator('.room-stage').boundingBox();
      const box = await plants.boundingBox();
      expect(box.x).toBeGreaterThan(stage.x + stage.width / 2);
      expect(box.x + box.width).toBeLessThanOrEqual(stage.x + stage.width);
    }
  } finally {
    db.cleanup({ boardIds: [other.boardId, third.boardId] });
  }
});

test('3D keeps one live wall across turns and reloads on a phone', async ({ boardPage: page }) => {
  await page.setViewportSize({ width: 375, height: 812 });
  await selectBoardView(page, '.js-open-3d-view');
  const screens = page.locator('.room-screen');
  const active = page.locator('.is-front .room-screen');
  await expect(active.locator('.js-minicard').first()).toBeVisible();
  await expect(screens).toHaveCount(1);
  await expect(page.locator('iframe.room-screen, .room-screen iframe[src*="/b/"]')).toHaveCount(0);
  for (const [width, height] of [[375,812], [812,375], [1100,576], [820,1024]]) {
    await page.setViewportSize({width, height});
    await expect.poll(async () => Math.round((await page.locator('#header-quick-access').boundingBox()).y)).toBe(0);
    await expect.poll(async () => {
      const room = await page.locator('.room-stage').boundingBox();
      return Math.round(room.y + room.height);
    }).toBe(height);
    // WebKit's IntersectionObserver reports zero for children of the
    // zero-size camera even when the projected control is clickable.
    await page.locator('.is-front .room-choice').click({ trial: true, timeout: 5000 });
    for (const control of await page.locator('.room-nav button, .room-nav input').all()) {
      await expect(control).toBeInViewport({ratio: 1});
    }
  }
  await expect.poll(() => page.evaluate(() => Object.keys(sessionStorage).some(k => k.includes('roomReload')))).toBe(false);
  await page.reload();
  await expect(active.locator('.js-minicard').first()).toBeVisible();
  const originalBody = await page.locator('body').elementHandle();
  await page.locator('.room-pad [data-key="ArrowLeft"]').click();
  await expect(active.locator('.chat-view')).toBeAttached();
  await expect(screens).toHaveCount(1);
  expect(await originalBody.evaluate(el => el === document.body)).toBe(true);
  await page.locator('.room-exit').click();
  await expect(page.locator('.room-world.in-hall .hall-end[data-end=front]')).toBeVisible();
  await expect(screens).toHaveCount(0);
});

test('3D reload loop stops before mounting, permits one retry and offers ordinary views', async ({ boardPage: page }) => {
  test.setTimeout(90000);
  await page.setViewportSize({ width: 375, height: 812 });
  await selectBoardView(page, '.js-open-3d-view');
  const wall = page.locator('.is-front .room-screen');
  const retry = page.getByRole('button', { name: 'Try to reload 3D view anyway' });
  await expect(wall).toBeAttached();
  await page.reload();
  await expect(page.getByRole('alert').filter({ hasText: '3D view could not be loaded' })).toBeVisible();
  await expect(page.locator('.room-stage, .room-screen')).toHaveCount(0);
  await expect(page.locator('.room-alternative[data-view="board-view-3d"]')).toHaveCount(0);
  await retry.click();
  await expect(wall.locator('.js-minicard').first()).toBeVisible();
  await page.reload();
  await expect(retry).toBeVisible();
  await expect(page.locator('.room-screen')).toHaveCount(0);
  await page.locator('.room-alternative[data-view="board-view-swimlanes"]').click();
  await expect(page.locator('.js-minicard').first()).toBeVisible();
  await expect(page.locator('.room-entry')).toHaveCount(0);
});

test('corridor door colours and images follow each destination board', async ({ boardPage: page, user }) => {
  const boards = [];
  const seed = (title, theme) => {
    const { boardId } = db.seedBoard({ ownerId: user.id, title });
    boards.push(boardId);
    db.updateOne('boards', { _id: boardId }, { $set: theme });
  };
  try {
    seed('Light door', { color: 'cleanlight' });
    seed('Gradient door', { color: 'clearblue' });
    seed('Custom door', { color: 'belize', customThemeColors: ['#440055'] });
    seed('Photo door', { color: 'pomegranate', backgroundImageURL: '/android-chrome-192x192.png' });
    seed('Fallback door', { color: 'nephritis', backgroundImageURL: "bad');color:red;" });
    await selectBoardView(page, '.js-open-3d-view');
    await page.locator('.room-exit').click();
    const door = title => page.locator('.hall-door').filter({ hasText: title });
    await expect(door('Light door')).toHaveCSS('background-color', 'rgb(190, 190, 190)');
    await expect(door('Light door').locator('span').first()).toHaveCSS('color', 'rgb(0, 0, 0)');
    await expect(door('Gradient door')).toHaveCSS('background-image', /linear-gradient/);
    await expect(door('Custom door')).toHaveCSS('background-color', 'rgb(68, 0, 85)');
    await expect(door('Custom door')).toHaveCSS('color', 'rgb(255, 255, 255)');
    await expect(door('Photo door')).toHaveCSS('background-image', /android-chrome-192x192/);
    await expect(door('Photo door')).toHaveCSS('background-size', 'cover');
    const label = door('Photo door').locator('span').first();
    await expect(label).toHaveCSS('background-color', 'rgb(192, 57, 43)');
    await expect(label).toHaveCSS('-webkit-text-stroke-color', 'rgb(0, 0, 0)');
    await expect(door('Fallback door')).toHaveCSS('background-image', 'none');
    await expect(door('Fallback door')).toHaveCSS('background-color', 'rgb(33, 125, 73)');
  } finally {
    db.cleanup({ boardIds: boards });
  }
});

test('3D calendar width follows the wall after turns, navigation and resizing', async ({ boardPage: page }) => {
  await page.setViewportSize({ width: 1180, height: 664 });
  await selectBoardView(page, '.js-open-3d-view');
  await page.locator('.room-pad [data-key="ArrowRight"]').click();
  const screen = page.locator('.is-front .room-screen');
  const calendar = screen.locator('.fc');
  const checkWidth = async (grid = '.fc-daygrid-body') => {
    await expect(calendar.locator(grid).first()).toBeVisible();
    await expect.poll(() => screen.evaluate((el, selector) => {
      const nodes = el.querySelectorAll('.fc-col-header, ' + selector + ', ' + selector + ' table');
      return Math.min(...Array.from(nodes, node => node.offsetWidth / el.clientWidth));
    }, grid), { timeout: 5000 }).toBeGreaterThan(0.95);
  };
  await checkWidth();
  const title = calendar.locator('.fc-toolbar-title');
  const month = await title.innerText();
  await calendar.locator('.fc-next-button').click();
  await expect(title).not.toHaveText(month);
  await checkWidth();
  await calendar.locator('.fc-timeGridWeek-button').click();
  await checkWidth('.fc-timegrid-body');
  await calendar.locator('.fc-dayGridMonth-button').click();
  await page.setViewportSize({ width: 820, height: 1024 });
  await checkWidth();
  await page.locator('.is-front .room-zoom').click();
  await checkWidth();
  await page.locator('.room-back').click();
  await checkWidth();
  await page.locator('.is-front .room-choice').selectOption('board-view-multiboard-cal');
  await expect(screen.locator('.multiboard-calendar-view')).toBeVisible();
  await checkWidth();
});

test('a long corridor keeps distant doors while walking and turning', async ({ boardPage: page, user }) => {
  const boards = [];
  try {
    for (let i = 0; i < 20; i++) {
      boards.push(db.seedBoard({ ownerId: user.id, title: 'Door ' + i, listCount: 0 }).boardId);
    }
    await selectBoardView(page, '.js-open-3d-view');
    await page.locator('.room-exit').click();
    const hall = page.locator('.room-world.in-hall');
    const doors = hall.locator('.hall-door');
    await expect(doors).toHaveCount(21);
    const original = await doors.elementHandles();
    for (let i = 0; i < 5; i++) await page.keyboard.press('ArrowUp');
    await expect(hall).toHaveAttribute('style', /--hall-offset:0px/);
    for (const facing of [1, 2, 3, 0]) {
      await page.keyboard.press('ArrowRight');
      await expect(hall).toHaveAttribute('data-facing', String(facing));
      await expect(doors).toHaveCount(21);
      await expect.poll(() => doors.first().evaluate(el => el.getAnimations().length)).toBe(0);
      if (facing % 2) {
        const side = facing === 1 ? 'right' : 'left';
        const visible = hall.locator('.hall-door[data-side="' + side + '"]');
        await expect(visible.nth(1)).toBeInViewport();
        await expect(visible.nth(9)).toBeInViewport();
      }
    }
    expect(await page.evaluate(nodes => nodes.every(el => el.isConnected), original)).toBe(true);
  } finally {
    db.cleanup({ boardIds: boards });
  }
});

test('meeting signal and attendance follow members between the room and corridor', async ({ browser, page, user, user2, board }) => {
  const other = await browser.newPage();
  const count = p => p.locator('.room-meeting strong');
  const light = (p, color) => p.locator('.room-light[data-signal="' + color + '"]');
  try {
    db.addBoardMember({ boardId: board.boardId, userId: user2.id, isAdmin: false });
    for (const [tab, person] of [[page, user], [other, user2]]) {
      await loginWithToken(tab, person.id, person.token);
      await openBoard(tab, board.boardId, board.slug);
      await selectBoardView(tab, '.js-open-3d-view');
      await expect(light(tab, 'green')).toHaveAttribute('aria-pressed', 'true');
    }
    await expect(page.locator('.room-visibility')).toContainText('Private');
    await expect(count(page)).toHaveText('2');
    await expect(count(other)).toHaveText('2');
    await page.locator('.room-nav .room-lift').click();
    const indicator = page.locator('.room-doors .room-lift-signal');
    await expect(indicator).toHaveCount(1);
    await expect(indicator).toHaveText('2');
    await expect(indicator).toHaveCSS('background-color', 'rgb(80, 237, 146)');
    await expect(page.locator('.room-doors .room-door')).toHaveAccessibleDescription('green 2 at meeting');
    const name = await page.locator('.room-doors bdi').boundingBox();
    const circle = await indicator.boundingBox();
    expect(circle.x).toBeGreaterThan(name.x + name.width);
    expect(circle.width).toBeCloseTo(circle.height, 0);
    await light(other, 'yellow').click();
    await expect(indicator).toHaveCSS('background-color', 'rgb(255, 227, 75)');
    await light(other, 'red').click();
    await expect(indicator).toHaveCSS('background-color', 'rgb(255, 98, 98)');
    await expect(indicator).toHaveText('2');
    await page.locator('.room-close').click();
    await light(page, 'red').click();
    await expect(light(other, 'red')).toHaveAttribute('aria-pressed', 'true');
    await page.locator('.room-exit').click();
    const label = page.locator('.hall-door .hall-meeting');
    await expect(count(other)).toHaveText('1');
    await expect(label).toHaveText('1 at meeting');
    await expect(label).toHaveCSS('color', 'rgb(255, 98, 98)');
    const door = await page.locator('.hall-door').boundingBox();
    const sign = await label.boundingBox();
    expect(sign.y + sign.height / 2).toBeLessThan(door.y);
    const lights = await other.locator('.room-lights').boundingBox();
    const table = await other.locator('.room-glass-table').boundingBox();
    expect(lights.y + lights.height).toBeLessThan(table.y);
    await light(other, 'yellow').click();
    await expect(label).toHaveCSS('color', 'rgb(255, 227, 75)');
    await light(other, 'green').click();
    await expect(label).toHaveCSS('color', 'rgb(80, 237, 146)');
    await light(other, 'red').click();
    await expect(label).toHaveAttribute('data-signal', 'red');
    await page.locator('.room-nav .room-lift').click();
    await expect(indicator).toHaveText('1');
    await other.locator('.room-exit').click();
    await expect(indicator).toHaveCount(0);
    await expect(page.locator('.room-doors .room-door')).toHaveText(await page.locator('.room-doors bdi').innerText());
    await page.locator('.room-close').click();
    await expect(label).toHaveCount(0);
    await page.locator('.room-home').click();
    await expect(count(page)).toHaveText('1');
    await expect(light(page, 'green')).toHaveAttribute('aria-pressed', 'true');
  } finally { await other.close(); }
});

test('red light keeps new members facing the door and yellow admits them directly', async ({ browser, page, user, user2, board }) => {
  const entrant = await browser.newPage();
  const lamp = color => page.locator('.room-light[data-signal="' + color + '"]');
  const notice = page.locator('.room-knock');
  const count = page.locator('.room-meeting strong');
  const hall = entrant.locator('.room-world.in-hall');
  const door = hall.locator('.hall-door');
  try {
    db.addBoardMember({ boardId: board.boardId, userId: user2.id, isAdmin: false });
    db.updateOne('users', { _id: user2.id }, { $set: { 'profile.fullname': 'Taylor Visitor' } });
    await loginWithToken(page, user.id, user.token);
    await openBoard(page, board.boardId, board.slug);
    await selectBoardView(page, '.js-open-3d-view');
    await lamp('red').click();
    await expect(lamp('red')).toHaveAttribute('aria-pressed', 'true');
    await loginWithToken(entrant, user2.id, user2.token);
    await openBoard(entrant, board.boardId, board.slug);
    await selectBoardView(entrant, '.js-open-3d-view');
    await expect(hall).toHaveAttribute('data-facing', '3');
    await expect(door).toHaveAttribute('data-side', 'left');
    await expect(door.locator('.hall-meeting')).toHaveAttribute('data-signal', 'red');
    await expect(entrant.locator('.room-wall, .room-speech')).toHaveCount(0);
    await expect(notice).toHaveCount(0);
    await door.click();
    await expect(notice).toContainText('Taylor Visitor');
    await expect(notice).toContainText('Enter on green or yellow.');
    await expect(count).toHaveText('1');
    await expect(hall).toBeAttached();
    await lamp('yellow').click();
    await expect(notice).toHaveCount(0);
    await door.click();
    await expect(count).toHaveText('2');
    await lamp('red').click();
    await expect(entrant.locator('.room-light[data-signal="red"]')).toHaveAttribute('aria-pressed', 'true');
    await selectBoardView(entrant, '.js-open-table-view');
    await expect(count).toHaveText('1');
    await lamp('yellow').click();
    await expect(lamp('yellow')).toHaveAttribute('aria-pressed', 'true');
    await selectBoardView(entrant, '.js-open-3d-view');
    await expect(entrant.locator('.room-wall')).toHaveCount(4);
    await expect(count).toHaveText('2');
    await expect(hall).toHaveCount(0);
  } finally { await entrant.close(); }
});

test('the red door also applies to a public 3D default without exposing attendees', async ({ boardPage: page, browser, board }) => {
  const guest = await browser.newPage();
  try {
    db.updateOne('boards', { _id: board.boardId }, { $set: {
      permission: 'public', defaultPublicBoardView: 'board-view-3d',
    } });
    await selectBoardView(page, '.js-open-3d-view');
    const red = page.locator('.room-light[data-signal="red"]');
    await red.click();
    await expect(red).toHaveAttribute('aria-pressed', 'true');
    const sign = page.locator('.room-visibility');
    await expect(sign).toContainText('Public');
    await expect(sign).toContainText('Corridor and door only');
    await sign.click();
    const details = page.locator('.room-public-views');
    await expect(details).toContainText('Default on Public Board · 3D');
    await expect(details.locator('[data-view="board-view-3d"]')).toHaveCount(1);
    await page.keyboard.press('Escape');
    await expect(details).toHaveCount(0);
    await guest.goto(page.url(), { waitUntil: 'commit' });
    const hall = guest.locator('.room-world.in-hall');
    await expect(hall).toHaveAttribute('data-facing', '3');
    await expect(hall.locator('.hall-door')).toHaveCount(1);
    await expect(hall.locator('.hall-door')).toHaveAttribute('data-side', 'left');
    await expect(guest.locator('.room-wall, .hall-meeting, .room-nav, .room-person, .room-lift, .room-elevator-panel')).toHaveCount(0);
    for (const key of ['ArrowRight', 'ArrowUp', 'ArrowLeft', 'Escape']) await guest.keyboard.press(key);
    await expect(hall).toHaveAttribute('data-facing', '3');
    await expect(page.locator('.room-knock')).toHaveCount(0);
    await guest.locator('.hall-door').click();
    await expect(page.locator('.room-knock')).toContainText('Public');
    const notice = await page.locator('.room-knock').boundingBox();
    const plaque = await sign.boundingBox();
    const lamps = await page.locator('.room-lights').boundingBox();
    expect(notice.y + notice.height).toBeLessThan(plaque.y);
    expect(plaque.y + plaque.height).toBeLessThan(lamps.y);
    await expect(guest.locator('.room-wall')).toHaveCount(0);
    await page.locator('.room-light[data-signal="green"]').click();
    await expect(page.locator('.room-knock')).toHaveCount(0);
    await expect(sign).toContainText('Read Only');
    await guest.locator('.hall-door').click();
    await expect(guest.locator('.room-wall')).toHaveCount(4);
    await expect(guest.locator('.room-nav')).toBeVisible();
    await expect(guest.locator('.room-meeting, .room-speech')).toHaveCount(0);
    db.updateOne('boards', { _id: board.boardId }, { $set: {
      defaultPublicBoardView: 'board-view-swimlanes', 'boardViewSettings.board-view-3d.showOnPublic': false,
    } });
    await expect(sign).toContainText('3D · No');
    await sign.click();
    await expect(details).toContainText('Default on Public Board · Swimlanes');
    await expect(details.locator('[data-view="board-view-3d"]')).toHaveCount(0);
  } finally { await guest.close(); }
});
