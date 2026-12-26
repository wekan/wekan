'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const { validStyle, validPoint, boardPoints, geoData, readOverlay, writeGpx } = require('../models/lib/geographicMap');

test('only HTTPS styles without credentials and finite WGS84 positions', () => {
  for (const style of ['', 'https://maps.example.org/liberty']) assert.ok(validStyle(style));
  for (const style of [null, 'data:,test', 'javascript:1', 'https://user:pass@example.org', 'http://example.org']) {
    assert.equal(validStyle(style), false);
  }
  assert.ok(validPoint([0, 0]));
  assert.ok(validPoint([-180, 90]));
  for (const point of [null, [181, 2], [NaN, 0], [1, -91], ['1', 1], []]) assert.equal(validPoint(point), false);
});

test('route follows lane, list, card and location order, including legacy points', () => {
  const card = (_id, lane, list, sort, ...points) => ({
    _id, title: _id, swimlaneId: lane, listId: list, sort,
    getLocations: () => points.map(longitude => ({ longitude, latitude: 0, _id: 'legacy', address: 'A & B' })),
  });
  const a = card('First', 'x', 'a', 2, 1, 2);
  a.labelIds = ['red'];
  a.assignees = ['me'];
  const cards = [card('last', 'y', 'a', 1, 5), card('other', 'x', 'b', 1, 4),
    card('empty', 'x', 'a', 0, Infinity), card('next', 'x', 'a', 3, 3), a];
  const project = filters => boardPoints(cards, [{ _id: 'a' }, { _id: 'b' }], [{ _id: 'x' }, { _id: 'y' }], filters);
  assert.deepEqual(project().points.map(p => p.coordinates[0]), [1, 2, 3, 4, 5]);
  assert.deepEqual(project().unplaced, [cards[2]]);
  const result = project({ label: 'red', lane: 'x', list: 'a', member: 'me', search: 'a & b' });
  assert.deepEqual(result.points.map(p => p.cardId), ['First', 'First']);
  assert.deepEqual(project({ search: 'empty' }).points, []);
  assert.equal(project({ member: 'other' }).points.length, 0);
});

test('files keep only geometry and plain names, escape markup and reject unsafe or oversized tracks', () => {
  const points = [{ coordinates: [24, 60], name: '<img> &', cardId: 'private' }];
  const lines = [[[24, 60], [25, 61]]];
  const json = JSON.stringify(geoData(points, lines));
  assert.ok(!json.includes('private'));
  assert.deepEqual(readOverlay(json), { points: [{ coordinates: [24, 60], name: '<img> &' }], lines });
  const gpx = writeGpx(points, lines);
  assert.match(gpx, /lat="60" lon="24"><name>&lt;img&gt; &amp;/);
  assert.match(gpx, /<trkpt lat="61" lon="25"/);
  for (const text of ['<!DOCTYPE gpx><gpx/>', '<!ENTITY foo "x">', '{}', 'null', '[]',
    '{"type":"LineString","coordinates":[[1,1]]}', '{"type":"Point","coordinates":[0,91]}',
    JSON.stringify({ type: 'LineString', coordinates: Array(50001).fill([0, 0]) })]) {
    assert.throws(() => readOverlay(text));
  }
});

function methods(options = {}) {
  const calls = [];
  let handlers;
  const source = fs.readFileSync(require.resolve('../server/methods/geographicMap.js'), 'utf8');
  const body = source.slice(source.indexOf('async function request'), source.indexOf('for (const name'));
  const api = {
    Meteor: { methods: value => { handlers = value; }, Error },
    check() {}, validPoint,
    boardForCardHelper: async () => options.hidden ? null : { members: [{ userId: 'member', isActive: true }] },
    featureOnFor: async () => !options.disabled,
    ReactiveCache: { getCurrentSetting: async () => ({ geographicMap: options }) },
    process: { env: { OPENROUTESERVICE_API_KEY: options.key } },
    fetch: async (url, params) => {
      calls.push({ url, params });
      return { ok: true, json: async () => ({ features: options.rows }) };
    },
  };
  Function(...Object.keys(api), body)(...Object.values(api));
  return { calls, route: handlers['geographicMap.route'], search: handlers['geographicMap.search'] };
}

test('no external calls without membership, field visibility, service opt-in and a server key', async () => {
  for (const flags of [{ disabled: true }, { hidden: true }, { routing: false }, { key: '' }, { userId: 'outsider' }]) {
    const { route, calls } = methods({ routing: true, key: 'secret', ...flags });
    await assert.rejects(route.call({ userId: flags.userId || 'member' }, 'board', 'foot-walking', [[1, 2], [3, 4]]));
    assert.equal(calls.length, 0);
  }
});

test('only validated coordinates or a URL-encoded search go to the fixed provider', async () => {
  const member = { userId: 'member' };
  const coords = [[1, 2], [3, 4]];
  const service = methods({ routing: true, key: 'secret', rows: [{ geometry: { coordinates: coords } }] });
  await assert.rejects(service.search.call(member, 'board', 'town'));
  await assert.rejects(service.route.call(member, 'board', '../other', coords));
  for (const bad of [[], Array(51).fill([0, 0]), [[1, 2, 3], [3, 4]], [[1, -91], [1, 2]]]) {
    await assert.rejects(service.route.call(member, 'board', 'driving-car', bad));
  }
  assert.equal(service.calls.length, 0);
  assert.deepEqual(await service.route.call(member, 'board', 'cycling-regular', coords), coords);
  assert.deepEqual(JSON.parse(service.calls[0].params.body), { coordinates: coords, instructions: false });
  assert.equal(service.calls[0].params.headers.Authorization, 'secret');
  const lookup = methods({ search: true, key: 'secret', rows: [{ geometry: { coordinates: [1, 2] }, properties: { label: 'Town' } }] });
  assert.deepEqual(await lookup.search.call(member, 'board', 'a&b'), [{ name: 'Town', coordinates: [1, 2] }]);
  assert.equal(lookup.calls[0].url, 'https://api.openrouteservice.org/geocode/search?size=5&text=a%26b');
});

test('hiding locations removes the view from the menu and the stored view falls back', () => {
  const { boardViewMenuEntries, resolveBoardView } = require('../models/lib/boardViewSettings');
  const board = { allowsLocation: false };
  const view = 'board-view-geographic-map';
  assert.ok(!boardViewMenuEntries(board).some(entry => entry.view === view));
  assert.notEqual(resolveBoardView(board, view), view);
});

test('each map translation preserves the English placeholders', () => {
  const { translationTokens } = require('../releases/translations/placeholder-tokens.mjs');
  const path = require('node:path');
  const dir = path.join(__dirname, '../imports/i18n/data');
  const en = require('../imports/i18n/data/en.i18n.json');
  const keys = Object.keys(en).filter(key => key.includes('geographic-map') || ['geo-route', 'geo-current'].includes(key));
  assert.equal(keys.length, 6);
  for (const file of fs.readdirSync(dir).filter(name => name.endsWith('.i18n.json'))) {
    const locale = JSON.parse(fs.readFileSync(path.join(dir, file), 'utf8'));
    for (const key of keys) {
      assert.ok(locale[key]?.trim(), file + ' ' + key);
      assert.deepEqual(translationTokens(locale[key]), translationTokens(en[key]), file + ' ' + key);
    }
  }
});
