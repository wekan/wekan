'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const { personalApiRequest } = require('../models/lib/personalApiTokenScope');

test('personal API tokens constrain methods, board IDs and fields independently', () => {
  const read = { scope: 'read', boards: ['allowed'] };
  const write = { ...read, scope: 'write' };
  const card = '/api/boards/allowed/lists/list/cards/card';
  assert.deepEqual(personalApiRequest(read, 'GET', card), { boardId: 'allowed', action: 'Card' });
  assert.equal(personalApiRequest(read, 'PUT', card, { title: 'Updated' }), null);
  assert.deepEqual(personalApiRequest(write, 'PUT', card, { title: 'Updated' }),
    { boardId: 'allowed', action: 'Edit card' });
  assert.equal(personalApiRequest(write, 'PUT', card, { title: 'Updated', newBoardId: 'other' }), null);
  assert.equal(personalApiRequest(read, 'GET', '/api/boards/other'), null);
  assert.equal(personalApiRequest(read, 'GET', '/api/boards/allowed?access_token=extra'), null);
  assert.equal(personalApiRequest(read, 'GET', '/api/users'), null);
  assert.equal(personalApiRequest(read, 'GET', '/api/boards/allowed/export'), null);
});

test('card assignments require the admin opt-in and an in-scope write token', () => {
  const write = { scope: 'write', boards: ['allowed'] };
  const read = { ...write, scope: 'read' };
  const cards = '/api/boards/allowed/lists/list/cards';
  const people = { members: ['member'], assignees: ['assignee'] };
  for (const [method, url, action] of [
    ['POST', cards, 'Create card'],
    ['PUT', cards + '/card', 'Edit card'],
  ]) {
    assert.equal(personalApiRequest(write, method, url, people), null);
    assert.equal(personalApiRequest(write, method, url, people, false), null);
    assert.equal(personalApiRequest(write, method, url, people, 'true'), null);
    assert.deepEqual(personalApiRequest(write, method, url, people, true),
      { boardId: 'allowed', action });
    assert.equal(personalApiRequest(read, method, url, people, true), null);
    assert.equal(personalApiRequest(write, method, url.replace('/allowed/', '/other/'), people, true), null);
    assert.equal(personalApiRequest(write, method, url, { ...people, authorId: 'other' }, true), null);
  }
  assert.equal(personalApiRequest(write, 'POST', cards + '/card/archive', people, true), null);
});

test('personal API audit records IPv4 and IPv6 and accepts geo data only behind the proxy', () => {
  const { resolveAuditOrigin } = require('../server/lib/personalApiAudit');
  const req = {
    socket: { remoteAddress: '::ffff:192.0.2.9' },
    headers: {
      'x-forwarded-for': '2001:db8::1',
      'x-geoip-country': 'FI',
      'x-geoip-latitude': '60.17',
      'x-geoip-longitude': '24.94',
    },
  };
  assert.deepEqual(resolveAuditOrigin(req, 0), { ip: '192.0.2.9', location: {} });
  assert.deepEqual(resolveAuditOrigin(req, 1),
    { ip: '2001:db8::1', location: { country: 'FI', latitude: 60.17, longitude: 24.94 } });
});

test('audit grouping preserves stored usage keys and distinguishes requests', () => {
  const { auditUsageId } = require('../server/lib/personalApiAudit');
  const previous = require('node:crypto').createHash('sha256')
    .update(JSON.stringify(['digest', '192.0.2.9', '', 'board', 'Card', 200])).digest('hex');
  assert.equal(auditUsageId('digest', '192.0.2.9', undefined, 'board', 'Card', 200), previous);
  assert.notEqual(auditUsageId('digest', '192.0.2.9', undefined, 'board', 'Card', 403), previous);
});

test('late audit writes leave no usage row after token erasure', async () => {
  const fs = require('node:fs');
  const vm = require('node:vm');
  const source = fs.readFileSync(require.resolve('../server/personalApiTokens.js'), 'utf8');
  const start = source.indexOf('async function recordUsage(');
  const end = source.indexOf('export async function authenticatePersonalApiToken', start);
  assert.ok(start >= 0 && end > start);
  const { auditUsageId, resolveAuditOrigin } = require('../server/lib/personalApiAudit');
  const token = { _id: 'digest', publicId: 'public', userId: 'user', name: 'token' };
  const request = { socket: { remoteAddress: '192.0.2.9' }, headers: {} };
  const action = { boardId: 'board', action: 'Card' };
  for (const matchedCount of [0, 1]) {
    const rows = new Map();
    const usage = {
      async updateOne({ _id }, row) { rows.set(_id, row.$setOnInsert); },
      async deleteOne({ _id }) { rows.delete(_id); },
    };
    const record = vm.runInNewContext(source.slice(start, end) + '\nrecordUsage', {
      Usage: { rawCollection: () => usage },
      Tokens: { rawCollection: () => ({ async updateOne() { return { matchedCount }; } }) },
      auditUsageId, resolveAuditOrigin, process: { env: {} },
    });
    await record(token, action, request, 200, new Date());
    assert.equal(rows.size, matchedCount);
  }
});
