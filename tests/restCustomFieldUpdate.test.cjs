'use strict';

// Execute the registered REST handler; live schema/database coverage is in Playwright.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { test } = require('node:test');
const { collectionWriteSucceeded } = require('../server/lib/collectionWriteOutcome');

const route = '/api/boards/:boardId/custom-fields/:customFieldId';
const plain = value => JSON.parse(JSON.stringify(value));

function fixture({ deny = false } = {}) {
  const calls = [];
  const document = { _id: 'field', boardIds: ['board'], name: 'Original', type: 'text', settings: {}, showOnCard: true };
  let handler, afterUpdate;
  const context = {
    collectionWriteSucceeded,
    WebApp: { handlers: Object.fromEntries(['get', 'post', 'put', 'delete'].map(verb => [verb, (url, fn) => {
      if (verb === 'put' && url === route) handler = fn;
    }])) },
    Authentication: { async checkBoardWriteAccess(userId, boardId) {
      calls.push(['access', userId, boardId]);
      if (deny) throw new Error('Forbidden');
    } },
    // The handler looks the field up on the board first, so a field that is not
    // there is 404 rather than a 200 for an update that matched nothing.
    ReactiveCache: { async getCustomField(selector) {
      calls.push(['find', plain(selector)]);
      return selector._id === document._id && selector.boardIds.$in.some(id => document.boardIds.includes(id)) ? document : undefined;
    } },
    CustomFields: {
      after: { update(fn) { afterUpdate = fn; } },
      async updateAsync(selector, modifier) {
        calls.push(['update', plain(selector), plain(modifier)]);
        const fields = plain(modifier.$set);
        if ('settings' in fields && typeof fields.settings !== 'object') throw new Error('Invalid settings');
        if ('type' in fields && !['text', 'number'].includes(fields.type)) throw new Error('Invalid type');
        if (selector._id !== document._id || !selector.boardIds.$in.some(id => document.boardIds.includes(id))) return 0;
        const previous = plain(document);
        Object.assign(document, fields);
        await afterUpdate.call({ previous, affected: 1 }, 'member', document);
        return 1;
      },
      async addToAllCards(field) {
        await new Promise(resolve => setImmediate(resolve));
        calls.push(['populate', field._id, plain(field.boardIds)]);
      },
    },
    sendJsonResult(res, result) { res.responses.push(plain(result)); },
  };
  const source = fs.readFileSync(path.join(__dirname, '../server/models/customFields.js'), 'utf8');
  vm.runInNewContext(source.slice(source.indexOf('CustomFields.after.update('), source.indexOf('CustomFields.before.remove(')), context);
  vm.runInNewContext(source.slice(source.indexOf('WebApp.handlers.get(')), context);
  assert.equal(typeof handler, 'function');
  return {
    calls, document, afterUpdate,
    async put(body, params = {}) {
      const res = { responses: [] };
      await handler({ userId: 'member', params: { boardId: 'board', customFieldId: 'field', ...params }, body }, res);
      assert.equal(res.responses.length, 1);
      return res.responses[0];
    },
  };
}

for (const invalid of [{ settings: 'invalid' }, { type: 'invalid' }]) {
  test(`a rejected ${Object.keys(invalid)[0]} update leaves accompanying fields unchanged`, async () => {
    const f = fixture();
    const before = plain(f.document);
    await assert.rejects(f.put({ name: 'Changed', alwaysOnCard: true, ...invalid }), /Invalid/);
    assert.equal(f.calls.some(([op]) => op === 'populate'), false);
    assert.deepEqual(f.document, before);
  });
}

test('updates wait for missing fields on all linked boards while alwaysOnCard is enabled', async () => {
  const f = fixture();
  f.document.boardIds.push('shared');
  await f.put({ alwaysOnCard: true, boardIds: ['other'] });
  await f.put({ name: 'Renamed' });
  await f.put({ alwaysOnCard: false });
  assert.deepEqual(f.calls.filter(([op]) => op === 'populate'), [
    ['populate', 'field', ['board', 'shared']],
    ['populate', 'field', ['board', 'shared']],
  ]);
});

test('a write that lost its board match does not populate cards on the remaining boards', async () => {
  const f = fixture();
  const previous = { ...f.document, boardIds: ['board', 'shared'], alwaysOnCard: true };
  // Collection hooks can still read the field by ID after it was unlinked.
  await f.afterUpdate.call({ previous, affected: 0 }, 'member', { ...previous, boardIds: ['shared'] });
  assert.deepEqual(f.calls, []);
});

test('accepted fields are saved together, including false values, with the existing response', async () => {
  const f = fixture();
  const body = {
    name: 'Changed', type: 'number', settings: {}, showOnCard: false,
    automaticallyOnCard: false, alwaysOnCard: false, showLabelOnMiniCard: false, showSumAtTopOfList: false,
  };
  assert.deepEqual(await f.put(body), { code: 200, data: { _id: 'field' } });
  assert.deepEqual(f.document, { _id: 'field', boardIds: ['board'], ...body });
  assert.deepEqual(f.calls, [
    ['access', 'member', 'board'],
    ['find', { _id: 'field', boardIds: { $in: ['board'] } }],
    ['update', { _id: 'field', boardIds: { $in: ['board'], $eq: ['board'] } }, { $set: body }],
  ]);
});

test('empty or unsupported updates retain the successful response without a write', async () => {
  for (const body of [{}, { boardIds: ['other'], adminOnly: true, readOnly: true, unexpected: 'value' }]) {
    const f = fixture();
    const before = plain(f.document);
    assert.deepEqual(await f.put(body), { code: 200, data: { _id: 'field' } });
    assert.deepEqual(f.document, before);
    assert.deepEqual(f.calls, [['access', 'member', 'board'], ['find', { _id: 'field', boardIds: { $in: ['board'] } }]]);
  }
});

test('only own properties are accepted', async () => {
  const f = fixture();
  const body = Object.assign(Object.create({ name: 'Inherited', type: 'number' }), { showOnCard: false });
  await f.put(body);
  assert.equal(f.document.name, 'Original');
  assert.equal(f.document.type, 'text');
  assert.equal(f.document.showOnCard, false);
});

test('the update stays scoped to its board and field', async () => {
  for (const params of [{ boardId: 'other' }, { customFieldId: 'missing' }]) {
    const f = fixture();
    const before = plain(f.document);
    assert.deepEqual(await f.put({ name: 'Changed' }, params), { code: 404, data: { error: 'Custom field not found' } });
    assert.deepEqual(f.document, before);
    assert.equal(f.calls.some(([op]) => op === 'update'), false, 'nothing is written');
  }
});

test('authorization runs before any write', async () => {
  const f = fixture({ deny: true });
  await assert.rejects(f.put({ name: 'Changed', settings: 'invalid' }), /Forbidden/);
  assert.deepEqual(f.calls, [['access', 'member', 'board']]);
  assert.equal(f.document.name, 'Original');
});

test('detaching a shared always-on field never backfills values on remaining boards', async () => {
  const f = fixture();
  await f.afterUpdate.call({ affected: 1 }, 'member', { ...f.document, alwaysOnCard: true,
    boardIds: ['other'] }, ['boardIds'], { $pull: { boardIds: 'board' } });
  assert.deepEqual(f.calls, []);
});
