'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { anonymizer, eventRow, finding, filename } = require('../server/lib/problemReports');
const { failureReason } = require('../server/lib/problemFailure');
const { copyIndex, marker } = require('../server/lib/archivedCopies');
const { compactSqlite } = require('../server/lib/compactSqlite');

test('problem archives correlate opaque IDs only inside a single ZIP', () => {
  const alias = anonymizer();
  const raw = { source: 'secret', api: 'secret', bleed: 'secret', password: 'secret',
    username: 'secret', boardId: 'secret', cards: [{ _id: 'secret' }], count: 7 };
  const event = eventRow(raw, alias);
  const record = finding(raw, alias);
  assert.equal(event.count, 7);
  assert.equal(record.cards[0], event.source);
  assert.notEqual(record.boardId, anonymizer()(raw.boardId));
  assert.doesNotMatch(JSON.stringify([event, record]), /secret/);
  const at = new Date('2026-12-26T14:00:01Z');
  assert.equal(filename('check', at), 'Kokonaistilanne_2026-12-26_14-00-01.zip');
  assert.equal(filename('repair', at), 'Kaikki_korjattu_logit_2026-12-26_14-00-01.zip');
});

test('failure classifications distinguish disk and permission errors without exposing raw messages', () => {
  assert.equal(failureReason({ cause: { code: 'EDQUOT' } }), 'EDQUOT');
  assert.equal(failureReason({ codeName: 'OutOfDiskSpace' }), 'ENOSPC');
  assert.equal(failureReason({ code: 13 }), 'database-access-denied');
  assert.equal(failureReason(new Error('private data')), 'unknown-error');
});

test('copy index skips unrelated cards and rejects changed or linked copies', () => {
  const run = '20261226T162130Z-1234';
  const copy = { _id: 'id', listId: 'list', boardId: 'board', archived: true, [marker]: run };
  const index = copyIndex(':memory:', 'board', run, { stringify: doc => JSON.stringify(doc) });
  try {
    index.add({ ...copy, boardId: 'other' });
    index.add({ ...copy, archived: false });
    index.add({ ...copy, [marker]: 'other' });
    assert.equal(index.count, 0);
    assert.throws(() => index.add({ ...copy, members: ['user'] }), /archive-changed/);
    index.add(copy);
    index.finish();
    assert.ok(index.matches(copy));
    assert.ok(!index.matches({ ...copy, title: 'edited' }));
  } finally {
    index.close();
  }
});

test('SQLite compaction runs once only on a recognized SQLite backend', async () => {
  const calls = [];
  const db = { command: async command => { calls.push(command); return {}; } };
  await assert.rejects(compactSqlite(db), /not-sqlite/);
  db.command = async command => { calls.push(command); return { ferretdbVersion: '1' }; };
  db.admin = () => ({ command: async () => ({ log: [JSON.stringify({
    id: 42000, msg: 'Powered by FerretDB 1 and SQLite 3',
  })] }) });
  await compactSqlite(db);
  assert.deepEqual(calls.filter(c => c.compact), [{ compact: 'boards', force: true }]);
});

test('problem and SQLite labels preserve placeholders across catalogs', () => {
  const dir = path.join(__dirname, '../imports/i18n/data');
  const en = require(path.join(dir, 'en.i18n.json'));
  const keys = Object.keys(en).filter(k => /^(problem-|sqlite-compact|boards-without-admin)/.test(k));
  const tokens = value => (value.match(/__\w+?__|%(?:\d+\$)?[a-z]/gi) || []).sort();
  for (const file of fs.readdirSync(dir).filter(name => name.endsWith('.i18n.json'))) {
    const locale = JSON.parse(fs.readFileSync(path.join(dir, file), 'utf8'));
    for (const key of keys) {
      assert.ok(locale[key]?.trim(), file + ' ' + key);
      assert.deepEqual(tokens(locale[key]), tokens(en[key]), file + ' ' + key);
    }
  }
});

test('all duplicate groups and every card stream into valid anonymized JSON even when a cursor fails', async () => {
  const { detailJson } = require('../server/lib/problemDetails');
  async function* rows() {
    for (let i = 1; i <= 1002; i++) {
      for (let j = 0; j < (i === 1 ? 103 : 2); j++) {
        yield { _id: 'private-' + i + '-' + j, boardId: 'private-board', cardNumber: i };
      }
    }
    throw Object.assign(new Error('private-error'), { code: 50 });
  }
  let failed = false, json = '';
  const db = { collection: () => ({ find: rows }) };
  for await (const chunk of detailJson(db, 'card-duplicate-number', anonymizer(), finding, () => { failed = true; })) {
    json += chunk;
  }
  const parsed = JSON.parse(json);
  assert.equal(parsed.rows.length, 1002);
  assert.equal(parsed.rows[0].cards.length, 103);
  assert.equal(parsed.truncated, true);
  assert.equal(parsed.reason, 'database-timeout');
  assert.equal(failed, true);
  assert.doesNotMatch(json, /private/);
});

test('instrumentation keeps classified error counts and timestamps only', () => {
  const { createInstrumentationSummary } = require('../server/lib/instrumentationSummary.cjs');
  const summary = createInstrumentationSummary({ now: () => 55 });
  for (const error of [{ error: 403 }, { code: 'ENOSPC' }, { message: 'private' }]) {
    summary.record({ type: 'method.error', name: 'read', error });
  }
  const [row] = summary.snapshot().operations;
  assert.equal(row.lastErrorAt, 55);
  assert.deepEqual(row.reasons, { 'Meteor-403': 1, ENOSPC: 1, 'unknown-error': 1 });
  assert.doesNotMatch(JSON.stringify(row), /private/);
});

test('a built-in board admin replaces restrictions and keeps other members unchanged', () => {
  const { promoted } = require('../server/lib/missingBoardAdmins');
  const old = [{ userId: 'a', isReadOnly: true, customRoleId: 'role' }, { userId: 'b' }];
  const updated = promoted(old, 'a');
  assert.equal(updated.length, 2);
  assert.equal(updated[0].isAdmin && updated[0].isActive, true);
  assert.equal(updated[0].isReadOnly, false);
  assert.equal(updated[0].customRoleId, undefined);
  assert.deepEqual(updated[1], old[1]);
  assert.equal(promoted([], 'new')[0].isAdmin, true);
});
