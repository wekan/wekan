'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const read = file => fs.readFileSync(path.join(__dirname, '..', file), 'utf8');

test('portable settings preserve storage names, visibility defaults and translation keys', () => {
  const { cardSettings } = require('../releases/core/card-settings.cjs');
  const data = JSON.parse(JSON.stringify(cardSettings()));
  const en = require('../imports/i18n/data/en.i18n.json');
  const keys = data.rows.map(row => row.key);
  assert.equal(keys.length, new Set(keys).size);
  assert.deepEqual(data.sections.flatMap(section => section.keys).sort(), [...keys].sort());
  assert.deepEqual(data.fields.map(f => f.key).sort(), Object.keys(require('../models/lib/core/card-data.json')).sort());
  for (const field of data.fields) {
    assert.ok(en[field.label] && en[field.sectionLabel], field.key);
    assert.ok(field.flag && field.anchor && field.path, field.key);
    assert.equal(typeof field.enabled, 'boolean');
  }
  assert.equal(data.rows.find(row => row.key === 'labelText').minicard.field, 'showLabelText');
  assert.equal(data.fields.find(field => field.key === 'receivedDate').path, 'receivedAt');
  assert.equal(data.fields.find(field => field.key === 'receivedDate').enabled, true);
  assert.equal(data.fields.find(field => field.key === 'scrumSprint').enabled, false);
  assert.equal(data.rows.find(row => row.key === 'listTitle').card.kind, 'personal');
});

test('API dates distinguish empty, invalid and epoch while CSV follows UTC days', async () => {
  const { csvDay, isoDate } = await import('../models/lib/transferDates.js');
  for (const empty of [null, undefined, '']) assert.equal(isoDate(empty), null);
  assert.equal(isoDate('invalid'), undefined);
  assert.equal(isoDate(0), '1970-01-01T00:00:00.000Z');
  assert.equal(csvDay(0), '');
  assert.equal(csvDay('invalid'), '');
  assert.equal(csvDay('2026-03-01T01:00:00+02:00'), '2026-02-28');
});

test('unknown export language falls back to English without losing the timezone', async () => {
  const { exportLocale } = require('../models/lib/exportPreferences');
  const req = { query: { lang: 'unknown', tz: 'Europe/Helsinki' } };
  const result = await exportLocale(req, null, { async loadLanguage() { throw Error('missing'); } });
  assert.deepEqual(result, { language: 'en', timezone: 'Europe/Helsinki', dateFormat: 'YYYY-MM-DD' });
});

test('shared export entry checks custom fields first, then the current board scope', async () => {
  let denied = true;
  let loads = 0;
  const board = { members: [], isVisibleBy: () => true };
  const dependencies = {
    '/server/lib/adminOnlyCustomFields': { async assertFieldExport(id, viewer) {
      assert.equal(id, 'board');
      assert.equal(viewer, 'reader');
      if (denied) throw Error('restricted');
    } },
    '/imports/reactiveCache': { ReactiveCache: { async getBoard() { loads++; return board; } } },
    '/models/lib/exportAccess': require('../models/lib/exportAccess'),
  };
  const { authorizeBoardExport, authorizeChartExport } = vm.runInNewContext(read('server/lib/boardExportAccess.js'), {
    module: {}, require: name => dependencies[name],
  });
  const exporter = { _boardId: 'board' };
  const user = { _id: 'reader' };
  await assert.rejects(authorizeBoardExport(exporter, user), /restricted/);
  assert.equal(loads, 0);
  denied = false;
  assert.equal(await authorizeBoardExport(exporter, user), true);
  assert.equal(exporter._customFieldViewerId, 'reader');
  board.members.push({ userId: 'reader', isActive: true, isReadAssignedOnly: true });
  exporter._chartKey = 'scrumSprint';
  assert.equal(await authorizeBoardExport(exporter, user), false);
  assert.equal(await authorizeChartExport(exporter, user), true);
  assert.equal(exporter.userId, user._id);
  exporter._chartKey = 'velocity';
  assert.equal(await authorizeChartExport(exporter, user), false);
  denied = true;
  await assert.rejects(authorizeChartExport(exporter, user), /restricted/);
});

test('compatibility requests preserve order, cap the result and ignore unavailable boards', async () => {
  const source = read('server/compatApi/core.js').replace(/^import .*;|^export default .*;/gm, '').replace(/^export /gm, '');
  const api = vm.runInNewContext(source + '\n({ inBatches, cardIds, myBoards, listCards })', { require: () => ({}) });
  await assert.rejects(api.inBatches([1], 0, x => x), /Invalid batch/);
  let active = 0, peak = 0;
  const results = await api.inBatches([1, 2, 3], 2, async x => {
    peak = Math.max(peak, ++active);
    await Promise.resolve();
    active--;
    return x;
  });
  assert.equal(peak, 2);
  assert.deepEqual([...results], [1, 2, 3]);
  const ctx = { async wekan(method, url) {
    assert.equal(method, 'GET');
    if (url === '/api/user') return { boards: ['a', 'b', 'c'].map(boardId => ({ boardId })) };
    if (url === '/api/boards/a') return { _id: 'a' };
    if (url === '/api/boards/b') return { archived: true };
    if (url.endsWith('/lists/big/cards')) return Array.from({ length: 2001 }, (_, i) => ({ _id: String(i) }));
    if (url.endsWith('/lists/small/cards')) return [{ _id: '1' }, { _id: '2' }];
    if (url === '/api/cards/1') return { _id: '1' };
    throw Error('unavailable');
  } };
  assert.deepEqual([...(await api.myBoards(ctx)).boards], [{ _id: 'a' }]);
  assert.equal((await api.cardIds(ctx, 'a', ['big', 'missing'])).length, 2000);
  await assert.rejects(api.cardIds(ctx, 'a', ['missing']), /unavailable/);
  assert.deepEqual([...await api.listCards(ctx, { _id: 'a' }, [{ _id: 'small' }])], [{ _id: '1' }]);
});

test('validation keeps required and optional text distinct', () => {
  const { plainObject, optionalText, requiredText } = require('../models/lib/inputValidation');
  assert.equal(optionalText(null, 5), '');
  assert.equal(requiredText('  ok ', 5), 'ok');
  assert.throws(() => requiredText(null, 5, 'missing'), /missing/);
  assert.throws(() => optionalText('abc\0', 5, 'invalid'), /invalid/);
  assert.throws(() => requiredText('abcdef', 5, 'long'), /long/);
  assert.throws(() => plainObject([], []), /Expected an object/);
  assert.throws(() => plainObject({ extra: 1 }, ['title']), /Unsupported field/);
  assert.deepEqual(plainObject({ title: 'a' }, ['title']), { title: 'a' });
});

test('XML and HTML share numeric character handling and retain distinct named entities', async () => {
  const { decodeXml, decodeHtml } = await import('../models/lib/importEntities.js');
  assert.equal(decodeXml('&nbsp;'), '&nbsp;');
  assert.equal(decodeHtml('&nbsp;'), ' ');
  for (const decode of [decodeXml, decodeHtml]) {
    assert.equal(decode('&amp;&#65;&#x41;&#x110000;&constructor;'), '&AA&#x110000;&constructor;');
  }
});

test('import timestamps require a valid calendar day and explicit zone', () => {
  const { zonedTimestamp } = require('../models/lib/listSyncIssueDueDates');
  const valid = '2024-02-29T13:00:00+02:00';
  assert.equal(zonedTimestamp(valid), valid);
  assert.equal(zonedTimestamp('2025-02-29T13:00:00Z'), undefined);
  assert.equal(zonedTimestamp('2024-02-29T13:00:00'), undefined);
});
