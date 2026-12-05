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
