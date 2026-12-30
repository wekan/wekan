'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { test } = require('node:test');
const { publicErrorData } = require('../server/lib/apiResponseHelpers');

const source = fs.readFileSync(path.join(__dirname, '../server/models/users.js'), 'utf8');
const start = source.indexOf("WebApp.handlers.put('/api/users/:userId'");
const end = source.indexOf("WebApp.handlers.post('/api/boards/:boardId/members/:userId/add'", start);
assert.ok(start >= 0 && end > start);
const plain = value => JSON.parse(JSON.stringify(value));

function fixture({ missing = false, denied = false, boards = [] } = {}) {
  const calls = [];
  let handler;
  vm.runInNewContext(source.slice(start, end), {
    WebApp: { handlers: { put(route, callback) { handler = callback; } } },
    Authentication: { async checkUserId(userId) {
      calls.push(['authorize', userId]);
      if (denied) throw Object.assign(new Error('Forbidden'), { statusCode: 403 });
    } },
    ReactiveCache: {
      async getUser() { calls.push(['user']); return missing ? null : { _id: 'target' }; },
      async getBoards(selector, options) {
        calls.push(['boards', plain(selector), plain(options)]);
        // Require all criteria on ONE member. The live suite exercises this
        // query against MongoDB with a different administrator on the board.
        assert.deepEqual(plain(selector), { members: { $elemMatch: { userId: 'target', isActive: true, isAdmin: true } } });
        return boards;
      },
    },
    publicErrorData,
    sendJsonResult(res, result) { res.responses.push(plain(result)); },
  });
  return { calls, async put() {
    const res = { responses: [] };
    await handler({ userId: 'admin', params: { userId: 'target' }, body: { action: 'takeOwnership' } }, res);
    assert.equal(res.responses.length, 1);
    return res.responses[0];
  } };
}

test('ownership selection requires an active administrator membership for the target', async () => {
  const f = fixture();
  assert.deepEqual(await f.put(), { code: 200, data: [] });
  assert.deepEqual(f.calls, [
    ['authorize', 'admin'], ['user'],
    ['boards', { members: { $elemMatch: { userId: 'target', isActive: true, isAdmin: true } } }, { sort: { sort: 1 } }],
  ]);
});

test('ownership changes in one operation without first removing the recipient', async () => {
  const calls = [];
  const board = {
    _id: 'owned', title: 'Owned board',
    async changeOwnership(from, to) { calls.push(['changeOwnership', from, to]); return 1; },
  };
  const f = fixture({ boards: [board] });
  assert.deepEqual(await f.put(), { code: 200, data: [{ _id: 'owned', title: 'Owned board' }] });
  assert.deepEqual(calls, [['changeOwnership', 'target', 'admin']]);
});

test('a member add cannot grant a role to the former owner after a transfer', async () => {
  const before = [
    { userId: 'owner', isActive: true, isAdmin: true },
    { userId: 'recipient', isActive: false, isAdmin: false },
  ];
  const board = { _id: 'board', members: before };
  const stop = source.indexOf("WebApp.handlers.post('/api/boards/:boardId/members/:userId/remove'", end);
  let add;
  vm.runInNewContext(source.slice(end, stop), {
    WebApp: { handlers: { post(route, callback) { add = callback; } } },
    ReactiveCache: {
      getBoard: async () => board,
      getBoards: async () => [board],
      getUser: async () => ({ _id: 'recipient' }),
    },
    allowIsBoardAdmin: () => true,
    Boards: { async updateAsync(selector) {
      // The transfer has committed since getBoards returned the old positions.
      assert.deepEqual(plain(selector), { _id: board._id, members: before });
      return 0;
    } },
    publicErrorData,
    sendJsonResult(res, result) { res.code = result.code; },
  });
  const res = {};
  await add({ userId: 'admin', params: { boardId: board._id, userId: 'recipient' },
    body: { action: 'add', isAdmin: true } }, res);
  assert.equal(res.code, 409);
});

test('a pending invitation stops if the invitee no longer has a board entry', async () => {
  const start = source.indexOf('async inviteUserToBoard(');
  const end = source.indexOf('async impersonate(', start);
  assert.ok(start >= 0 && end > start);
  const invite = vm.runInNewContext(`({ ${source.slice(start, end)} }).inviteUserToBoard`, {
    check() {},
    ReactiveCache: {
      getCurrentUser: async () => ({ _id: 'inviter', isAdmin: true }),
      getBoard: async () => ({ _id: 'board', members: [{ userId: 'recipient', isActive: false }] }),
      getUser: async () => ({ _id: 'recipient' }),
    },
    Boards: { async updateAsync(selector, modifier) {
      // A transfer can put a different person in the old slot during getUser.
      assert.deepEqual(plain(selector), { _id: 'board', members: [{ userId: 'recipient', isActive: false }] });
      assert.equal(modifier.$set['members.0.isActive'], true);
      return 0;
    } },
    Meteor: { Error },
  });
  await assert.rejects(invite.call({ unblock() {} }, 'recipient', 'board'), /board-members-changed/);
});

test('a membership conflict identifies the board and reports only completed transfers', async () => {
  const f = fixture({ boards: [
    { _id: 'owned', title: 'Owned board', async changeOwnership() { return 1; } },
    { _id: 'changed', title: 'Changed board', async changeOwnership() { return 0; } },
    { _id: 'pending', title: 'Pending board', async changeOwnership() { assert.fail('transfer after conflict'); } },
  ] });
  assert.deepEqual(await f.put(), {
    code: 409,
    data: {
      error: 'Board members changed during ownership transfer',
      boardId: 'changed',
      transferred: [{ _id: 'owned', title: 'Owned board' }],
    },
  });
});

test('denied callers and missing users do not select boards', async () => {
  for (const [options, code] of [[{ denied: true }, 403], [{ missing: true }, 404]]) {
    const f = fixture(options);
    assert.equal((await f.put()).code, code);
    assert.ok(!f.calls.some(([name]) => name === 'boards'));
  }
});

test('ownership changes finish before the response, and their failures are reported', async () => {
  let finished = false;
  const board = {
    _id: 'owned', title: 'Owned board',
    async changeOwnership() { await new Promise(r => setImmediate(r)); finished = true; return 1; },
  };
  const f = fixture({ boards: [board] });
  assert.equal((await f.put()).code, 200);
  // The response used to be sent before the board update had run.
  assert.equal(finished, true);

  const failing = fixture({ boards: [{
    _id: 'owned', title: 'Owned board',
    async changeOwnership() { throw Object.assign(new Error('update failed'), { statusCode: 500 }); },
  }] });
  // Previously an unhandled rejection with a 200 reply; now a reported error.
  assert.notEqual((await failing.put()).code, 200);
});

test('every board ownership change in the server code is awaited', () => {
  const root = path.join(__dirname, '..');
  for (const dir of ['server', 'models']) {
    const walk = d => fs.readdirSync(d, { withFileTypes: true }).flatMap(e =>
      e.isDirectory() ? walk(path.join(d, e.name)) : e.name.endsWith('.js') ? [path.join(d, e.name)] : []);
    for (const file of walk(path.join(root, dir))) {
      const text = fs.readFileSync(file, 'utf8');
      for (const m of text.matchAll(/^.*\.changeOwnership\(.*$/gm)) {
        if (/async\s+changeOwnership\(/.test(m[0])) continue;
        assert.match(m[0], /\b(await|return)\s+\S*\.changeOwnership\(/, `${path.relative(root, file)}: ${m[0].trim()}`);
      }
    }
  }
});

test('stale member edits cannot change the user who inherited a slot', async () => {
  const model = fs.readFileSync('models/boards.js', 'utf8');
  const methods = model.slice(model.indexOf('  async changeOwnership('), model.indexOf('  async setAllowsSubtasks('));
  const members = [
    { userId: 'owner', isAdmin: true, isActive: true },
    { userId: 'recipient', isAdmin: false, isActive: false },
  ];
  let stored = members;
  const board = vm.runInNewContext(`({ ${methods} })`, {
    Meteor: { userId: () => 'admin' },
    ReactiveCache: { getUser: async id => ({ _id: id }) },
    Boards: { async updateAsync(selector, modifier) {
      assert.deepEqual(plain(selector), { _id: 'b', members });
      if (stored !== members) return 0;
      stored = plain(modifier.$set.members);
      return 1;
    } },
  });
  Object.assign(board, {
    _id: 'b', members,
    memberIndex: id => members.findIndex(m => m.userId === id),
    activeAdmins: () => members.filter(m => m.isActive && m.isAdmin),
  });
  assert.equal(await board.changeOwnership('owner', 'recipient'), 1);
  assert.equal(await board.addMember('recipient'), 0);
  assert.equal(await board.addMember('new'), 0);
  assert.equal(await board.removeMember('recipient'), 0);
  assert.equal(await board.setMemberPermission('owner', false), 0);
  assert.deepEqual(stored, [
    { userId: 'recipient', isActive: true, isAdmin: true },
    { userId: 'owner', isActive: false, isAdmin: false },
  ]);
});
