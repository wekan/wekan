'use strict';
// Regression coverage for LoginMetadataBleed.

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const read = file => fs.readFileSync(path.join(__dirname, '..', file), 'utf8');
const { notCurrentUser } = require('../server/lib/notCurrentUser');
const safeFields = Function('return ' + read('models/users.js').match(/Users\.safeFields = (\{[^;]+\});/)[1])();

test('miniprofiles resolve usernames and aliases without login metadata', async () => {
  const source = read('server/publications/users.js');
  const body = source.match(/Meteor\.publish\('user-miniprofile', ([\s\S]*?\n\})\);/)[1];
  const cache = { getUsers: (selector, { fields }) => ({ selector, fields }) };
  const publish = Function('Users', 'ReactiveCache', 'notCurrentUser', 'check',
    'return ' + body)({ safeFields }, cache, notCurrentUser, () => {});
  const names = ['other'];
  const { selector, fields } = await publish.call({ userId: 'self' }, names);
  assert.deepEqual(selector.$and, [
    { $or: [{ username: { $in: names } }, { importUsernames: { $in: names } }] },
    { _id: { $ne: 'self' } },
  ]);
  assert.equal(fields.username, 1);
  assert.equal(fields.importUsernames, 1);
  for (const projection of [safeFields, fields]) {
    assert.equal(projection.authenticationMethod, undefined);
    assert.equal(projection.lastConnectionDate, undefined);
  }
});

test('only scoped publications may project login metadata', () => {
  const counts = {};
  for (const file of fs.readdirSync(path.join(__dirname, '../server/publications'))) {
    if (!file.endsWith('.js')) continue;
    const source = read('server/publications/' + file);
    const matches = source.match(/\b(?:authenticationMethod|lastConnectionDate)\s*:\s*(?:1|true)\b/g);
    if (matches) counts[file] = matches.length;
  }
  // Imported placeholders, admin reports, and own-account publications.
  assert.deepEqual(counts, { 'boards.js': 1, 'impersonationReport.js': 1, 'people.js': 2, 'users.js': 3 });
});

test('#6508: only imported board members publish the Remap User marker', async () => {
  const pub = read('server/publications/boards.js');
  const start = pub.indexOf('...[false, true].map(imported =>');
  assert.ok(start >= 0);
  const children = pub.slice(start, pub.indexOf('\n    ]', start));
  const cache = { getUsers: (selector, { fields }) => ({ selector, fields }) };
  const cursors = Function('ReactiveCache', 'thisUserId', `return [${children}]`)(cache, 'self');
  const board = { members: [{ userId: 'self' }, { userId: 'other' }] };
  const [real, placeholder] = await Promise.all(cursors.map(c => c.find(board)));
  assert.deepEqual(real.selector.authenticationMethod, { $ne: 'imported' });
  assert.equal(real.fields.authenticationMethod, undefined);
  assert.equal(placeholder.selector.authenticationMethod, 'imported');
  assert.equal(placeholder.fields.authenticationMethod, 1);
  for (const { selector, fields } of [real, placeholder]) {
    assert.deepEqual(selector._id.$in, ['other']);
    assert.equal(fields.username, 1);
    assert.equal(fields.lastConnectionDate, undefined);
  }
});
