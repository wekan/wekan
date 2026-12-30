'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const { allows } = require('../models/lib/securityCore');
const { canChangeWholeList } = require('../models/lib/listChangeAccess');
const { setInstanceEditingLookup, setCustomRoleLookup } = require('../models/lib/boardRoleCapabilities');

const editor = { role: 'editor', liveBoard: true, activeGrant: true };
const card = { ...editor, cardPermission: true, sourceListPermission: true };

test('Security Core denies missing, inherited, malformed or unknown grants', () => {
  for (const facts of [null, {}, false, [], Object.create(editor),
    { ...editor, role: 'constructor' }, { ...editor, liveBoard: 'true' },
    { ...editor, activeGrant: 1 }, { ...editor, activeGrant: false }]) {
    assert.equal(allows('writeBoard', facts), false);
  }
  for (const action of ['unknown', '__proto__', 'toString', null]) {
    assert.equal(allows(action, editor), false);
  }
  assert.equal(allows('readBoard', { liveBoard: true, role: 'none', visibleBoard: true }), true);
  assert.equal(allows('readBoard', { ...editor, role: 'assignedReader', visibleBoard: true }), false);
  assert.equal(allows('manageMembers', editor), false);
  assert.equal(allows('manageMembers', { ...editor, role: 'manager' }), true);
});

test('both lists, assignment and the resource must authorize a move', () => {
  const move = { ...card, role: 'assignedEditor', assigned: true, destinationListPermission: true };
  for (const key of Object.keys(move)) {
    assert.equal(allows('moveCard', { ...move, [key]: false }), false, key);
  }
  assert.equal(allows('moveCard', move), true);
  assert.equal(allows('deleteCard', { ...move, assigned: false }), false);
  assert.equal(allows('editCard', move), true);
  assert.equal(allows('readCard', { ...move, role: 'assignedReader' }), true);
  assert.equal(allows('editCard', { ...move, role: 'assignedReader' }), false);
  assert.equal(allows('deleteList', { ...move, allCardsAllowed: true }), false);
  assert.equal(allows('deleteList', { ...card, allCardsAllowed: true }), true);
  assert.equal(allows('exportBoard', editor), false);
  assert.equal(allows('exportBoard', { ...editor, allCardsAllowed: true }), true);
  assert.equal(allows('grantDomain', { ...editor, domainMatches: true }), false);
  assert.equal(allows('grantDomain', { ...editor, domainMatches: true, verifiedEmail: true }), true);
});

test('Meteor list changes honor active membership, custom scopes and instance editing', t => {
  t.after(() => {
    setCustomRoleLookup(null);
    setInstanceEditingLookup(null);
  });
  const user = 'member';
  const member = { userId: user, isActive: true };
  const board = { members: [member] };
  assert.equal(canChangeWholeList(user, board), true);
  assert.equal(canChangeWholeList(null, board), false);
  assert.equal(canChangeWholeList(user, null), false);
  assert.equal(canChangeWholeList(user, { ...board, archived: true }), false);
  assert.equal(canChangeWholeList(user, { ...board, deletedAt: new Date() }), false);
  member.customRoleId = 'custom';
  setCustomRoleLookup(() => ({ capabilities: { write: true, seesAllCards: false } }));
  assert.equal(canChangeWholeList(user, board), false);
  setCustomRoleLookup(() => ({ capabilities: { write: true, seesAllCards: true } }));
  assert.equal(canChangeWholeList(user, board), true);
  member.isReadAssignedOnly = true;
  assert.equal(canChangeWholeList(user, board), false);
  board.permission = 'instance';
  board.allowsInstanceEditing = true;
  setInstanceEditingLookup(() => true);
  member.isActive = false;
  assert.equal(canChangeWholeList(user, board), false);
  assert.equal(canChangeWholeList('another', board), true);
});

test('OpenDocument text budget includes every copy and fails closed on malformed counts', () => {
  const { allowsOdfText, MAX_ODF_TEXT } = require('../models/lib/securityCore');
  assert.equal(allowsOdfText(0, MAX_ODF_TEXT), true);
  assert.equal(allowsOdfText(MAX_ODF_TEXT - 6, 2, 3), true);
  assert.equal(allowsOdfText(MAX_ODF_TEXT - 5, 2, 3), false);
  for (const bad of [NaN, Infinity, -1, 0.1, '1', null]) {
    assert.equal(allowsOdfText(bad, 1), false);
    assert.equal(allowsOdfText(0, bad), false);
    assert.equal(allowsOdfText(0, 1, bad), false);
  }
  assert.equal(allowsOdfText(0, 1, 0), false);
});
