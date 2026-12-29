'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const { test } = require('node:test');
const vm = require('node:vm');
const { Readable } = require('node:stream');
const { formatLinearCsv } = require('../models/lib/linearCsvFormat.js');
const { formatQuireCsv } = require('../models/lib/quireCsvFormat.js');
const { exportLabel, formatExcelDate, streamToBuffer } = require('../models/server/exportHelpers.js');
const { mapImportedLabels, uniquePlaceholderUsername } = require('../models/lib/importIdentity.js');

function load(file, context) {
  const source = fs.readFileSync(require.resolve('../' + file), 'utf8')
    .replace(/^import .*;$/gm, '').replace(/^export /gm, '');
  vm.runInNewContext(source, context, { filename: file });
  return context;
}

test('recovery checks the current account and role lookups keep their boolean contract', async () => {
  const admin = { isAdmin: true };
  const { assertAdmin, callerIsAdmin } = load('server/lib/adminAccess', {
    Meteor: { Error, users: { findOneAsync: id => id === 'admin' && admin } },
    ReactiveCache: { getUser: ({ _id }) => _id === 'admin' && admin },
  });
  assert.equal(await assertAdmin('admin'), admin);
  admin.loginDisabled = true;
  await assert.rejects(assertAdmin('admin'), /not-authorized/);
  assert.equal(await callerIsAdmin('admin'), true);
  admin.loginDisabled = false;
  admin.isAdmin = false;
  for (const id of [null, 'missing', 'admin']) {
    await assert.rejects(assertAdmin(id), /not-authorized/);
    assert.equal(await callerIsAdmin(id), false);
  }
});

test('checklist hooks derive the board on insertion and on a change of parent card', async () => {
  const { registerChecklistBoardHooks } = load('server/lib/checklistBoard', {
    ReactiveCache: { getCard: id => ({ boardId: 'board-' + id }) },
  });
  let insert, update;
  registerChecklistBoardHooks({ before: {
    insert(fn) { insert = fn; },
    update(fn) { update = fn; },
  } });
  const doc = { cardId: 'a', boardId: 'wrong' };
  await insert(null, doc);
  assert.equal(doc.boardId, 'board-a');
  const move = { $set: { cardId: 'b' } };
  await update(null, doc, [], move);
  assert.equal(move.$set.boardId, 'board-b');
  const edit = { $set: { title: 'edited' } };
  await update(null, doc, [], edit);
  assert.equal(edit.$set.boardId, undefined);
});

test('Linear and Quire retain their own prefix sets and escape CSV quotes', () => {
  const data = { items: [{ title: '∑sum' }, { title: '=x,"y"' }] };
  const linear = formatLinearCsv(data);
  const quire = formatQuireCsv(data);
  assert.ok(linear.includes(",'∑sum,"));
  assert.ok(quire.includes(',∑sum,'));
  for (const csv of [linear, quire]) assert.ok(csv.includes('"\x27=x,""y"""'));
});

test('imports reuse existing labels and choose the first free placeholder name', async () => {
  const labels = {};
  mapImportedLabels([{ id: 'a', name: 'one' }, { id: 'b', name: 'two' }], {
    getLabel: name => name === 'one' && { _id: 'existing' },
    pushLabel: name => 'new-' + name,
  }, labels);
  assert.deepEqual(labels, { a: 'existing', b: 'new-two' });
  const users = { findOneAsync: ({ username }) => ['test', 'test-1'].includes(username) };
  assert.equal(await uniquePlaceholderUsername(' test ', users), 'test-2');
  assert.equal(await uniquePlaceholderUsername(' ', users), 'imported');
});

test('exports retain request language, fallback text, explicit UTC and stream errors', async () => {
  const translate = { __: (key, params, language) => language === 'fi' ? 'Kortti' : key };
  assert.equal(exportLabel(translate, 'fi', 'card', 'Card'), 'Kortti');
  assert.equal(exportLabel(translate, 'en', 'card', 'Card'), 'Card');
  assert.equal(exportLabel(null, 'fi', 'card', 'Card'), 'Card');
  const format = (value, pattern, time, zone) => zone === 'UTC' ? '12' : '14';
  assert.equal(formatExcelDate(1, null, '', format), '12 UTC');
  assert.equal(formatExcelDate(1, 'Europe/Helsinki', '', format), '14');
  assert.equal((await streamToBuffer(Readable.from(['a', 'b']))).toString(), 'ab');
  await assert.rejects(streamToBuffer(new Readable({ read() { this.destroy(Error('read')); } })), /read/);
});

test('report search consumes Enter once and the pager stops at the last page', () => {
  const { searchReport, nextReportPage } = load('client/lib/reportControls', {
    pageInfo: require('../models/lib/tablePage.js').pageInfo,
  });
  let page = 2, searches = 0, stopped = 0;
  const tmpl = {
    page: { get: () => page, set: value => { page = value; } },
    total: { get: () => 11 }, search: { set: value => assert.equal(value, 'abc') },
    load: () => searches++,
  };
  const event = { keyCode: 13, currentTarget: { value: 'abc' },
    preventDefault() {}, stopPropagation() { stopped++; } };
  searchReport({ ...event, shiftKey: true }, tmpl);
  assert.equal(searches, 0);
  searchReport(event, tmpl);
  assert.equal(stopped, 1);
  assert.equal(page, 1);
  nextReportPage(10)(event, tmpl);
  nextReportPage(10)(event, tmpl);
  assert.equal(page, 2);
  assert.equal(searches, 2);
});

test('file cleanup removes every version through the factory selected by the collection', () => {
  const source = fs.readFileSync(require.resolve('../models/lib/fileStoreStrategy'), 'utf8');
  const remove = vm.runInNewContext('(' + source.match(/export (function removeStoredVersions[\s\S]*?\n\})/)[1] + ')');
  const calls = [];
  const file = { _id: 'file', versions: { original: {}, thumbnail: {} } };
  for (const name of ['avatars', 'attachments']) {
    const factory = {
      getFileStrategy(doc, version) {
        assert.equal(doc, file);
        return { onAfterRemove() { calls.push([name, version]); } };
      },
    };
    remove([null, {}, file], factory);
  }
  assert.deepEqual(calls, [
    ['avatars', 'original'], ['avatars', 'thumbnail'],
    ['attachments', 'original'], ['attachments', 'thumbnail'],
  ]);
});
