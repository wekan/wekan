'use strict';
// Regression coverage for ListRestoreBleed.
// Regression coverage for CommentAccessBleed.
// Regression coverage for AssignedRenameBleed.

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const read = file => fs.readFileSync(require.resolve('../' + file), 'utf8');
const load = (text, args) => Function(...Object.keys(args), text)(...Object.values(args));
const local = name => require('..' + name);
const Meteor = { Error };
const member = { userId: 'owner', isActive: true };
const board = { _id: 'board', members: [member] };

test('comment authors must retain comment permission and access to the current card', async () => {
  const fn = read('models/cardComments.js').match(/async function assertCanMutateComment[\s\S]*?\n\}/)[0];
  const policy = read('models/cardComments.js').match(/function canEditComment[\s\S]*?\n\}/)[0];
  const role = { ...member };
  const card = { boardId: 'board', assignees: [] };
  const check = load(policy + '\nreturn ' + fn, {
    Meteor, Boards: { findOneAsync: () => ({ ...board, members: [role], hasAdmin: () => false }) },
    ReactiveCache: { getCard: () => card },
    require: name => name.endsWith('listPermissionGate') ? { assertListNotRefused() {} } : local(name),
  });
  const doc = { userId: 'owner', boardId: 'board', cardId: 'card' };
  const denied = err => err.statusCode === 403;
  await check('owner', doc);
  role.isActive = false;
  await assert.rejects(check('owner', doc), denied);
  role.isActive = true;
  role.isReadOnly = true;
  await assert.rejects(check('owner', doc), denied);
  role.isReadOnly = false;
  role.isNormalAssignedOnly = true;
  await assert.rejects(check('owner', doc), denied);
  card.assignees.push('owner');
  await check('owner', doc);
  card.boardId = 'other';
  await assert.rejects(check('owner', doc), denied);
});

test('list history checks current list exceptions and admin-only fields separately', async () => {
  const src = read('server/models/changeHistory.js');
  const fn = src.slice(src.indexOf('async function assertRowListsWritable'), src.indexOf('async function applyRow('));
  let locked = true, admin = false;
  const gate = { assertListsWritable(user, current, ids) {
    assert.equal(current._id, 'board');
    assert.deepEqual(ids, ['live']);
    if (locked) throw new Error('locked');
  } };
  const check = load('return ' + fn, {
    Meteor, Boards: { findOneAsync: () => ({ ...board, hasAdmin: () => admin }) },
    Lists: { findOneAsync: () => ({ _id: 'live', boardId: 'board' }) },
    require: name => name.endsWith('listPermissionGate') ? gate : local(name),
  });
  const apply = content => check({ entityType: 'list', entityId: 'live' }, content, 'owner');
  await assert.rejects(apply({ deleted: true }), /locked/);
  locked = false;
  await apply({ field: 'title' });
  for (const field of ['wipLimit', 'wipLimit.value']) await assert.rejects(apply({ field }), /not-authorized/);
  admin = true;
  await apply({ field: 'wipLimit' });
});

test('attachment rename checks the current assignment before any write', async () => {
  const src = read('models/attachments.server.js');
  const fn = src.slice(src.indexOf('  async renameAttachment('), src.indexOf('    // FileNameBleed', src.indexOf('  async renameAttachment(')));
  const card = { boardId: 'board', assignees: [] };
  const current = { ...board, members: [{ ...member, isNormalAssignedOnly: true }] };
  const helpers = read('server/lib/assignedOnlyAttachments.js').replace(/^import .*;$/gm, '').replace(/^export /gm, '');
  const mayWriteCardAttachment = load(helpers + '\nreturn mayWriteCardAttachment;', { require: local });
  const rename = load('return ({' + fn + '\nreturn true; }}).renameAttachment;', {
    Meteor, check() {}, requireBoardMutation() {},
    ReactiveCache: { getAttachment: () => ({ meta: { boardId: 'board', cardId: 'card' } }),
      getCard: () => card, getBoard: () => current },
    require: () => ({ mayWriteCardAttachment, mayWriteInCardList: () => !card.locked }),
  }).bind({ userId: 'owner' });
  await assert.rejects(rename('file', 'title'), /not-authorized/);
  card.assignees.push('owner');
  assert.equal(await rename('file', 'title'), true);
  card.locked = true;
  await assert.rejects(rename('file', 'title'), /not-authorized/);
  card.locked = false;
  card.boardId = 'other';
  await assert.rejects(rename('file', 'title'), /not-authorized/);
});
