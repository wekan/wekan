'use strict';
const { test, expect } = require('../fixtures');
const db = require('../helpers/db');
const { selectBoardView } = require('../helpers/boardView');
const { loginWithToken, openBoard, navigateInApp, waitForMeteor } = require('../helpers/auth');
const fs = require('node:fs');

async function localStyle(page) {
  await page.addInitScript(() => {
    const fetch = window.fetch;
    window.fetch = function (request, ...rest) {
      if (request.url === 'https://tiles.openfreemap.org/styles/liberty') {
        return Promise.resolve(Response.json({ version: 8, sources: {}, layers: [{ id: 'plain', type: 'background' }] }));
      }
      return fetch.call(this, request, ...rest);
    };
  });
}

test('geographic map places cards, filters and exchanges tracks', { tag: '@site-wide' }, async ({ page, board, user }) => {
  const saved = db.findOne('settings', {});
  const key = 'featureStates.views-geographic-map';
  const query = title => ({ boardId: board.boardId, title });
  await localStyle(page);
  try {
    db.updateOne('settings', { _id: saved._id }, { $set: { [key]: true } });
    db.updateOne('cards', query('Alpha Card'), { $set: { locationLatitude: 60.17, locationLongitude: 24.94 } });
    db.updateOne('cards', query('Beta Card'), { $set: { locations: [{ _id: 'p', latitude: 61, longitude: 25.8 }] } });
    await loginWithToken(page, user.id, user.token);
    await openBoard(page, board.boardId, board.slug);
    await expect(page.locator('.geo-view')).toHaveCount(0);
    await selectBoardView(page, '.js-open-geographic-map-view');
    await expect(page.locator('.geo-view')).toBeVisible({ timeout: 15000 });
    await expect(page.locator('.geo-open')).toHaveCount(2);
    await expect(page.locator('.maplibregl-ctrl-geolocate')).toBeVisible();
    await expect(page.locator('.geo-pin')).toHaveCount(2, { timeout: 15000 });
    await page.locator('input.geo-filter').fill('beta');
    await expect(page.locator('.geo-open')).toHaveText('Beta Card');
    await page.locator('input.geo-filter').clear();
    await page.locator('.geo-route').click();
    const download = page.waitForEvent('download');
    await page.locator('.geo-export').click();
    const json = JSON.parse(fs.readFileSync(await (await download).path(), 'utf8'));
    expect(json.features.at(-1).geometry.coordinates).toEqual([[24.94, 60.17], [25.8, 61]]);
    await page.locator('.geo-place').click();
    const canvas = page.locator('.geo-canvas canvas');
    await canvas.click({ position: { x: 120, y: 120 } });
    await expect.poll(() => db.findOne('cards', query('Gamma Card')).locations?.length).toBe(1);
    await canvas.click({ position: { x: 250, y: 180 } });
    await page.locator('.geo-create input').fill('New place');
    await page.locator('.geo-create button.primary').click();
    await expect.poll(() => db.findOne('cards', query('New place'))?.locations?.length).toBe(1);
    const pin = page.locator('.geo-pin[title="Beta Card"]');
    await pin.dragTo(canvas, { targetPosition: { x: 180, y: 200 } });
    await expect.poll(() => db.findOne('cards', query('Beta Card')).locations[0].latitude).not.toBe(61);
    await page.locator('.geo-file').setInputFiles({ name: 'route.gpx', mimeType: 'application/gpx+xml',
      buffer: Buffer.from('<gpx><trk><trkseg><trkpt lat="60" lon="24"/><trkpt lat="61" lon="25"/></trkseg></trk></gpx>') });
    await page.locator('.geo-clear').click();
    await page.locator('.geo-fit').click();
    await pin.click();
    await expect(page).toHaveURL(new RegExp(db.findOne('cards', query('Beta Card'))._id));
  } finally {
    const original = saved.featureStates?.['views-geographic-map'];
    db.updateOne('settings', { _id: saved._id }, original === undefined ? { $unset: { [key]: 1 } } : { $set: { [key]: original } });
  }
});

test('admin enables the map and saves independent provider settings', { tag: '@site-wide' }, async ({ page, adminUser }) => {
  const saved = db.findOne('settings', {});
  try {
    await loginWithToken(page, adminUser.id, adminUser.token);
    await navigateInApp(page, '/admin/settings/features');
    await waitForMeteor(page);
    const row = page.locator('.js-feature-row[data-feature="views-geographic-map"]');
    const toggle = row.locator('.js-feature-enabled');
    await expect(toggle).not.toHaveClass(/is-checked/);
    await toggle.click();
    await expect(toggle).toHaveClass(/is-checked/);
    await row.locator('#geo-style').fill('https://maps.example.org/style.json');
    await row.locator('#geo-routing').check();
    await expect(toggle).toHaveClass(/is-checked/);
    await page.locator('button.js-visibility-features-save').click();
    await expect.poll(() => db.findOne('settings', {}).geographicMap).toEqual({
      style: 'https://maps.example.org/style.json', search: false, routing: true,
    });
    expect(db.findOne('settings', {}).featureStates['views-geographic-map']).toBe(true);
    await page.reload();
    await expect(row.locator('#geo-routing')).toBeChecked();
  } finally {
    const $set = {}, $unset = {};
    for (const key of ['featureStates', 'featureApprovalRequired', 'featurePreviewAdmins', 'featureKnownKeys',
      'geographicMap', 'cardFieldStates']) {
      if (saved[key] === undefined) $unset[key] = 1;
      else $set[key] = saved[key];
    }
    db.updateOne('settings', { _id: saved._id }, { $set, $unset });
  }
});

test('read-only members can see grouped locations but cannot place cards', { tag: '@site-wide' }, async ({ page, board, user2 }) => {
  const saved = db.findOne('settings', {});
  const key = 'featureStates.views-geographic-map';
  await localStyle(page);
  try {
    db.updateOne('settings', { _id: saved._id }, { $set: { [key]: true } });
    db.addBoardMember({ boardId: board.boardId, userId: user2.id, isAdmin: false });
    const index = db.findOne('boards', { _id: board.boardId }).members.findIndex(m => m.userId === user2.id);
    db.updateOne('boards', { _id: board.boardId }, { $set: { [`members.${index}.isReadOnly`]: true } });
    db.updateOne('cards', { boardId: board.boardId, title: 'Alpha Card' }, { $set: { locations: [
      { _id: 'p', latitude: 61, longitude: 25 }, { _id: 'q', latitude: 61, longitude: 25 },
    ] } });
    await loginWithToken(page, user2.id, user2.token);
    await openBoard(page, board.boardId, board.slug);
    await selectBoardView(page, '.js-open-geographic-map-view');
    await expect(page.locator('.geo-cluster')).toHaveText('2', { timeout: 15000 });
    await expect(page.locator('.geo-open')).toHaveCount(2);
    await expect(page.locator('.geo-place, .geo-new, .geo-calculate, .geo-address')).toHaveCount(0);
    await page.locator('.geo-canvas canvas').click({ position: { x: 80, y: 80 } });
    await expect(page.locator('.geo-create')).toHaveCount(0);
    const error = await page.evaluate(async id => {
      try { await Meteor.callAsync('geographicMap.search', id, 'test'); }
      catch (e) { return e.error; }
    }, board.boardId);
    expect(error).toBe('feature-disabled');
    await page.locator('.geo-open').first().click();
    await expect(page.locator('.card-locations .card-location')).toHaveCount(2);
    await expect(page.locator('.card-location-handle')).toHaveCount(0);
  } finally {
    const original = saved.featureStates?.['views-geographic-map'];
    db.updateOne('settings', { _id: saved._id }, original === undefined ? { $unset: { [key]: 1 } } : { $set: { [key]: original } });
  }
});

test('device location is saved only on request and the card route excludes other cards', { tag: '@site-wide' }, async ({ page, board, user, context }) => {
  const BoardPage = require('../pages/BoardPage');
  const CardPage = require('../pages/CardPage');
  const saved = db.findOne('settings', {});
  const key = 'featureStates.views-geographic-map';
  const query = { boardId: board.boardId, title: 'Alpha Card' };
  await localStyle(page);
  await context.grantPermissions(['geolocation']);
  await context.setGeolocation({ latitude: 60.17, longitude: 24.94, accuracy: 10 });
  try {
    db.updateOne('settings', { _id: saved._id }, { $set: { [key]: true } });
    db.updateMany('cards', { boardId: board.boardId }, { $set: { locationLatitude: 61, locationLongitude: 25 } });
    await loginWithToken(page, user.id, user.token);
    await openBoard(page, board.boardId, board.slug);
    await new BoardPage(page).clickCard(board.listIds[0], 'Alpha Card');
    await new CardPage(page).waitForOpen();
    await expect(page.locator('.geo-card-route')).toHaveCount(0);
    await expect(page.locator('.card-location-handle')).toHaveCount(0);
    await page.locator('.geo-save-current').click({ timeout: 8000 });
    await expect.poll(() => db.findOne('cards', query).locations?.length).toBe(2);
    const locations = () => db.findOne('cards', query).locations.map(l => [l.longitude, l.latitude]);
    expect(locations()).toEqual([[25, 61], [24.94, 60.17]]);
    const handles = page.locator('.card-location-handle');
    await expect(handles).toHaveCount(2);
    await handles.first().scrollIntoViewIfNeeded();
    const start = await handles.first().boundingBox();
    const end = await handles.last().boundingBox();
    await page.mouse.move(start.x + start.width / 2, start.y + start.height / 2);
    await page.mouse.down();
    await page.mouse.move(end.x + end.width / 2, end.y + end.height * 0.8, { steps: 12 });
    await page.mouse.up();
    const reversed = [[24.94, 60.17], [25, 61]];
    await expect.poll(locations).toEqual(reversed);
    await openBoard(page, board.boardId, board.slug);
    await new BoardPage(page).clickCard(board.listIds[0], 'Alpha Card');
    await new CardPage(page).waitForOpen();
    const rows = page.locator('.card-locations .card-location');
    await expect(rows.first()).toContainText('60.17000, 24.94000');
    await expect(rows.last()).toContainText('61.00000, 25.00000');
    await page.locator('.geo-card-route').click();
    const dialog = page.locator('.geo-dialog');
    await expect(dialog.locator('.geo-pin')).toHaveCount(2, { timeout: 10000 });
    await expect(dialog.locator('.geo-route')).toHaveAttribute('aria-pressed', 'true');
    await context.setGeolocation({ latitude: 60.5, longitude: 25.1, accuracy: 15 });
    await dialog.locator('.maplibregl-ctrl-geolocate').click({ timeout: 5000 });
    await expect(dialog.locator('.maplibregl-user-location-dot')).toBeVisible();
    const download = page.waitForEvent('download', { timeout: 6000 });
    await dialog.locator('.geo-export').click();
    const json = JSON.parse(fs.readFileSync(await (await download).path(), 'utf8'));
    expect(json.features).toHaveLength(3);
    expect(json.features[2].geometry.coordinates).toEqual(reversed);
    expect(locations()).toEqual(reversed);
    await dialog.locator('.geo-close-route').click();
    await expect(dialog).toHaveCount(0);

    await handles.last().press('ArrowUp');
    await expect.poll(locations).toEqual([[25, 61], [24.94, 60.17]]);

    // Permission denial must leave existing points alone.
    await page.evaluate(() => {
      Object.defineProperty(navigator.geolocation, 'getCurrentPosition', {
        configurable: true, value: (success, reject) => reject({ code: 1 }),
      });
    });
    await page.locator('.geo-save-current').click();
    await expect(page.locator('.geo-card-tools [role=status]')).toContainText('Disabled');
    expect(locations()).toEqual([[25, 61], [24.94, 60.17]]);
    db.updateOne('settings', { _id: saved._id }, { $set: { [key]: false } });
    await openBoard(page, board.boardId, board.slug);
    await new BoardPage(page).clickCard(board.listIds[0], 'Alpha Card');
    await new CardPage(page).waitForOpen();
    await expect(page.locator('.js-add-location')).toBeVisible({ timeout: 15000 });
    await expect(page.locator('.geo-card-tools')).toHaveCount(0);
  } finally {
    const original = saved.featureStates?.['views-geographic-map'];
    db.updateOne('settings', { _id: saved._id }, original === undefined ? { $unset: { [key]: 1 } } : { $set: { [key]: original } });
  }
});
