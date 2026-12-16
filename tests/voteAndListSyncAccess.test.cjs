'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const scope = require('../models/lib/boardCardScope');
const source = file => fs.readFileSync(require.resolve('../' + file), 'utf8');
const Meteor = { Error: class extends Error {
  constructor(code) { super(code); this.error = code; }
} };
const caller = { userId: 'voter' };
const roles = ['isReadAssignedOnly', 'isCommentAssignedOnly', 'isNormalAssignedOnly'];

function method(text, signature, context) {
  const start = text.indexOf(signature);
  assert.ok(start >= 0);
  return vm.runInNewContext('({' + text.slice(start, text.indexOf('\n  },', start) + 4) + '})',
    { ...scope, Meteor, check() {}, ...context });
}

for (const [kind, name, question, choice] of [
  ['vote', 'cards.vote', 'Ready?', true],
  ['poker', 'cards.pokerVote', true, 'five'],
]) {
  test('VoteScopeBleed: ' + name + ' requires an open question and current card assignment, even for withdrawals', async () => {
    const text = source('server/models/cards.js');
    const card = { _id: 'card', boardId: 'board', assignees: [] };
    const board = { members: [] };
    const writes = [];
    const reports = [];
    const context = {
      require: id => {
        assert.equal(id, '/server/lib/securityLog');
        return { record: event => reports.push(event.key) };
      },
      ReactiveCache: { getCard: () => card, getBoard: () => board },
      Cards: { updateAsync: (...args) => writes.push(args) },
      allowIsBoardMember: () => true,
    };
    context.voteSelector = vm.runInNewContext(text.slice(text.indexOf('async function voteSelector'),
      text.indexOf('Meteor.methods({')) + '\nvoteSelector', { ...scope, Meteor, ...context });
    Object.assign(card, method(source('models/cards.js'), 'pokerModifier(userId, state)', {}));
    const handler = method(text, "async '" + name + "'", context)[name];
    const vote = state => handler.call(caller, card._id, state);
    for (const poll of [undefined, {}, { question: kind === 'vote' ? ' ' : false },
      { question, end: new Date(0) }, { question, end: new Date() }]) {
      card[kind] = poll;
      await assert.rejects(vote(choice), /vote-closed/);
      await assert.rejects(vote(null), /vote-closed/);
    }
    card[kind] = { question, allowNonBoardMembers: true, end: new Date(Date.now() + 60000) };
    for (const role of roles) {
      board.members = [{ ...caller, isActive: true, [role]: true }];
      await assert.rejects(vote(choice), /not-authorized/);
      await assert.rejects(vote(null), /not-authorized/);
    }
    assert.deepEqual(reports, Array(roles.length * 2).fill('authz.vote-scope'));
    assert.equal(writes.length, 0);
    card.assignees = [caller.userId];
    await vote(choice);
    assert.equal(writes.length, 1);
    const [selector, modifier] = writes[0];
    assert.equal(selector._id, card._id);
    assert.equal(selector.boardId, card.boardId);
    assert.equal(selector.assignees.$in[0], caller.userId);
    assert.equal(selector[kind + '.question'], question);
    assert.ok(selector.$or[1][kind + '.end'].$gt < card[kind].end);
    assert.equal(modifier.$addToSet[kind === 'vote' ? 'vote.positive' : 'poker.five'], caller.userId);
    card[kind].end = null;
    await vote(null);
    assert.equal(writes.length, 2);
    assert.equal(writes[1][1].$addToSet, undefined);
  });
}

test('ListSyncSourceBleed: list source changes require full access before leasing, inside the lease and at commit', async () => {
  const list = { _id: 'list', boardId: 'board' };
  let restrictedAt, checks, commits, leases;
  const board = () => ({ members: [{ ...caller, isActive: true, isNormalAssignedOnly: ++checks >= restrictedAt }] });
  const { setListSyncSource } = method(source('server/methods/listSync.js'), 'async setListSyncSource(', {
    Match: { Optional() {}, OneOf() {} }, SYNC_CAPABLE_SOURCES: [], LIST_SYNC_FIELDS: [],
    Lists: { findOneAsync: () => list }, ListSyncCredentials: {},
    assertListWriteAccess: board,
    assertConflictAccess: () => scope.assignedOnlyCardScope(board(), caller.userId),
    withListSyncLease: async (_, run) => { leases++; return run({ assertCurrent() {} }); },
    readSyncCredential: () => null,
    commitSyncConfiguration: async ({ assertCurrent }) => { await assertCurrent(); commits++; },
  });
  const save = config => setListSyncSource.call(caller, list._id, config);
  commits = leases = 0;
  for (restrictedAt of [1, 2, 3]) {
    checks = 0;
    await assert.rejects(save(null), /not-authorized/);
    if (restrictedAt === 1) {
      await assert.rejects(save({ type: 'github', projectKey: 'org/project' }), /not-authorized/);
      assert.equal(leases, 0);
    }
  }
  assert.equal(commits, 0);
  restrictedAt = Infinity;
  await save(null);
  assert.equal(commits, 1);
});

test('ListDeleteBleed: whole-list changes require unrestricted write access', async () => {
  const board = { members: [] };
  const list = { _id: 'list', boardId: 'board' };
  let writable = true;
  let rules;
  const writes = [];
  const context = {
    ...scope,
    require: id => {
      assert.equal(id, '/models/lib/boardCardScope');
      return scope;
    },
    Boards: { findOneAsync: () => board },
    ReactiveCache: { getBoard: () => board },
    Lists: {
      allow: value => { rules = value; }, deny() {},
      findOneAsync: () => list, updateAsync: () => writes.push('restore'),
    },
    hasBoardWriteAccess: () => writable,
    allowIsBoardMemberWithWriteAccess: () => writable,
    assertListsWritable() {},
    softRemoveList: () => writes.push('delete'),
    restoreModifier: () => ({}),
    ChangeHistory: { record() {} },
    UserPositionHistory: { trackChange() {} },
  };
  vm.runInNewContext(source('server/permissions/lists.js').replace(/^import .*$/gm, ''), context);
  const text = source('server/models/lists.js');
  for (const [name, action] of [['lists.softRemove', 'delete'], ['lists.restore', 'restore']]) {
    const handler = method(text, "async '" + name + "'", context)[name];
    const call = () => handler.call(caller, list._id);
    list.deletedAt = action === 'restore' ? new Date() : null;
    for (const role of [...roles, 'isReadOnly', 'normal']) {
      writable = role !== 'isReadOnly';
      board.members = [{ userId: caller.userId, isActive: true, [role]: true }];
      const allowed = role === 'normal';
      for (const op of ['update', 'remove']) {
        assert.equal(await rules[op](caller.userId, list), allowed, op + ' ' + role);
      }
      if (allowed) await call();
      else await assert.rejects(call, { error: 'not-authorized' });
      assert.deepEqual(writes.splice(0), allowed ? [action] : []);
    }
  }
  for (const match of text.matchAll(/await softRemoveList\(/g)) {
    const route = text.slice(0, match.index).split(/WebApp\.handlers\.|async 'lists\./).pop();
    assert.match(route, /isAssignedOnlyMember\(board, this.userId\)|Authentication.checkBoardWriteAccess\(/);
  }
});
