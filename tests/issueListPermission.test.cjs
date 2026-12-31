'use strict';
// Regression coverage for IssueListBleed.

const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');

test('close and reopen check the target before any card write, including restore', async () => {
  const source = fs.readFileSync(require.resolve('../server/versionControlView.js'), 'utf8');
  const board = { _id: 'board' };
  const writes = [];
  let methods, locked = true;
  const card = { _id: 'card', boardId: board._id, archived: true, restore: () => writes.push('restore') };
  vm.runInNewContext(source.replace(/^import .*;$/gm, ''), {
    Meteor: { methods: value => { methods = value; }, Error },
    check() {}, Match: { OneOf() {} }, requireFeature() {},
    allowIsBoardMemberWithWriteAccess: () => true, canEditCardOrLinkedCard: () => true,
    ReactiveCache: { getBoard: () => board, getCard: () => card, getLists: () => [] },
    Cards: { updateAsync: (id, changes) => writes.push(changes.$set.listId) },
    require: name => name.endsWith('versionControlView') ? {
      stateTarget: (_, state) => ({ listId: state }), isSyncedIssue: () => false,
    } : {
      assertListsWritable(user, target, ids, capability) {
        assert.equal(user, 'member');
        assert.equal(target, board);
        assert.equal(capability, 'moveCard');
        if (locked && ids.includes(card.listId === 'open' ? 'closed' : 'open')) throw Error('locked');
      },
    },
  });
  const move = state => methods.vcsSetIssueState.call({ userId: 'member' }, card._id, state);
  for (const state of ['open', 'closed']) {
    card.listId = state === 'open' ? 'closed' : 'open';
    locked = true;
    await assert.rejects(move(state), /locked/);
    assert.deepEqual(writes, []);
    locked = false;
    await move(state);
    assert.deepEqual(writes.splice(0), state === 'open' ? ['restore', 'open'] : ['closed']);
  }
});
