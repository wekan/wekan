'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const { createHash } = require('node:crypto');
const { readFileSync } = require('node:fs');
const { newFeedCredential, feedVerifier, verifyFeedCredential } = require('../server/lib/calendarFeedCredentials');

test('calendar feed credentials have independent salts and reject incorrect or malformed inputs', async () => {
  const { secret, hash } = await newFeedCredential();
  assert.match(secret, /^[A-Za-z0-9_-]{43}$/);
  assert.match(hash, /^scrypt-v1:[a-f0-9]{32}:[a-f0-9]{64}$/);
  assert.notEqual(hash, await feedVerifier(secret));
  assert.equal(await verifyFeedCredential(secret, hash), true);
  const other = (await newFeedCredential()).secret;
  for (const invalid of [other, '', [secret], null, secret + 'x', ' '.repeat(43)]) {
    assert.equal(await verifyFeedCredential(invalid, hash), false);
  }
  const legacy = createHash('sha256').update(secret).digest('hex');
  assert.equal(await verifyFeedCredential(secret, legacy), true);
  assert.equal(await verifyFeedCredential(other, legacy), false);
  for (const invalid of [null, hash.slice(1), 'scrypt-v1:' + legacy, legacy + '00', 'z'.repeat(64)]) {
    assert.equal(await verifyFeedCredential(secret, invalid), false);
  }
});

test('both feed transports verify before authorization and upgrade only the matched subscription', () => {
  const src = readFileSync(require.resolve('../server/lib/calendarDelivery.js'), 'utf8');
  assert.match(src, /await newFeedCredential\(\)/);
  assert.doesNotMatch(src, /digest\(password\)|update\(password\)/);
  assert.match(src, /secret = credentials\.slice[\s\S]*if \(!await verifyFeedCredential\(secret, feed.hash\)\) deny\(\);\s+const user = await authorize[\s\S]*updateOne\(\{ _id: id, hash: feed.hash \}/);
});

test('existing URL and Basic feeds upgrade only after a valid, authorized request', async () => {
  const src = readFileSync(require.resolve('../server/lib/calendarDelivery.js'), 'utf8');
  const route = src.slice(src.indexOf("WebApp.handlers.get('/calendar-feed/"));
  const id = require('node:crypto').randomUUID();
  const { secret } = await newFeedCredential();
  const legacy = createHash('sha256').update(secret).digest('hex');
  for (const basic of [true, false]) {
    const feed = { _id: id, basic, hash: legacy, scope: 'multi', userId: 'owner' };
    let handler, allowed = false, writes = 0;
    require('node:vm').runInNewContext(route, {
      WebApp: { handlers: { get(url, fn) { handler = fn; } } },
      Buffer, verifyFeedCredential, feedVerifier,
      feeds: () => ({
        findOne: async () => feed,
        async updateOne(filter, changes) {
          assert.equal(filter._id, id);
          assert.equal(filter.hash, legacy);
          writes++;
          feed.hash = changes.$set.hash;
        },
      }),
      addressOfRequest: () => '127.0.0.1', addressAllowed: () => true,
      deny() { throw new Error('denied'); },
      authorize() { if (!allowed) throw new Error('revoked'); return { _id: 'owner' }; },
      DAY: 86400000, eventsFor: () => [], calendarText: () => 'calendar', recordTransfer() {},
    });
    async function request(value) {
      const authorization = 'Basic ' + Buffer.from(id + ':' + value).toString('base64');
      const req = { params: { id }, headers: { authorization }, query: { key: basic ? secret : value } };
      const res = { setHeader() {}, writeHead(code) { this.statusCode = code; }, end() {} };
      await handler(req, res);
      return res.statusCode;
    }
    assert.equal(await request(secret), 401);
    allowed = true;
    assert.equal(await request('X'.repeat(43)), 401);
    assert.equal(writes, 0);
    assert.equal(await request(secret), 200);
    assert.match(feed.hash, /^scrypt-v1:/);
    assert.equal(await request(secret), 200);
    assert.equal(writes, 1);
  }
});
