'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { test } = require('node:test');
const { createHash } = require('node:crypto');

const read = file => fs.readFileSync(path.join(__dirname, '..', file), 'utf8');
const source = read('server/lib/restBoardCardChanges.js');
const { parseModifiedSince, removedBoardCardIds } = vm.runInNewContext(
  source.replace(/^export /gm, '') + '\n({ parseModifiedSince, removedBoardCardIds })',
);

test('the sync cursor requires an ISO timestamp with an explicit zone', () => {
  assert.equal(parseModifiedSince('2026-11-30T16:05:55+02:00').toISOString(), '2026-11-30T14:05:55.000Z');
  for (const invalid of ['', '2026-11-30', '2026-11-30T14:05:55', '2026-13-01T00:00:00Z', ['2026-11-30T14:05:55Z']]) {
    assert.equal(parseModifiedSince(invalid), null);
  }
});

test('removed IDs include archived, deleted and moved cards, excluding restored cards', async () => {
  const since = new Date();
  const selectors = [];
  const cache = {
    getCards(selector) {
      selectors.push(selector);
      return selector._id ? [{ _id: 'restored' }] : [{ _id: 'archived' }];
    },
    getActivities(selector) {
      assert.equal(selector.createdAt.$gte, since);
      assert.equal(selector.$or[0].boardId, 'board');
      assert.equal(selector.$or[1].oldBoardId, 'board');
      return [{ cardId: 'moved' }, { cardId: 'restored' }, { cardId: 'deleted' }, { cardId: 'archived' }, {}];
    },
  };
  assert.deepEqual(Array.from(await removedBoardCardIds(cache, 'board', since)), ['archived', 'deleted', 'moved']);
  assert.equal(selectors[1].boardId, 'board');
  assert.equal(selectors[1].archived, false);
  assert.equal(selectors[1].deletedAt, null);
});

test('conditional tags describe the redacted representation and give a bodyless 304', async () => {
  const middleware = read('server/apiMiddleware.js');
  const handlers = middleware.slice(middleware.indexOf('function sendJsonResult('),
    middleware.indexOf('// GHSA-', middleware.indexOf('function writeJsonResult(')));
  const send = vm.runInNewContext(handlers + '\nsendJsonResult', {
    createHash,
    process,
    safeJsonStringify: JSON.stringify,
    require: name => name === '/models/lib/adminOnlyCustomFields'
      ? { containsFields: () => true }
      : { redactFields: async (data, userId) => userId === 'admin' ? data : { customFields: [] } },
  });
  async function response(userId, validator) {
    const headers = {};
    const res = {
      req: { userId, headers: { 'if-none-match': validator } },
      setHeader(name, value) { headers[name] = value; },
      removeHeader(name) { delete headers[name]; },
      write(body) { this.body = body; },
      end() {},
    };
    await send(res, { code: 200, etag: true, data: { customFields: [{ value: 'private' }] } });
    return { res, headers };
  }
  const admin = await response('admin');
  const member = await response('member', admin.headers.ETag);
  assert.equal(member.res.statusCode, 200);
  assert.notEqual(member.headers.ETag, admin.headers.ETag);
  assert.match(member.headers['Cache-Control'], /^private/);
  const unchanged = await response('member', `W/${member.headers.ETag}`);
  assert.equal(unchanged.res.statusCode, 304);
  assert.equal(unchanged.res.body, undefined);
});
