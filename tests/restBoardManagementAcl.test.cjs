'use strict';
// Hall of Fame regression coverage: ManageBoardBleed.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const read = name => fs.readFileSync(path.join(__dirname, '..', name), 'utf8');

function boardAdminGuard({ isAdmin = false, siteAdmin = false, isActive = true } = {}) {
  const text = read('server/authentication.js');
  const at = text.indexOf('  async checkBoardAdmin(');
  const end = text.indexOf('\n  },', at) + 4;
  const load = new Function('Authentication', 'ReactiveCache', 'require', `return ({${text.slice(at, end)}}).checkBoardAdmin;`);
  const logs = [];
  const board = {
    members: [{ userId: 'u', isActive, isAdmin }],
    hasMember: id => id === 'u' && isActive,
  };
  const checkBoardAdmin = load({
    checkLoggedIn() {}, checkBoardExists() {},
    async checkAdminOrCondition(id, allowed) { if (!allowed && !siteAdmin) throw Object.assign(Error('Forbidden'), { statusCode: 403 }); },
  }, { getBoard: async () => board }, () => ({ record: event => logs.push(event) }));
  return { checkBoardAdmin, logs };
}

test('actual board-admin guard denies normal members and accepts board/site admins', async () => {
  for (const [isAdmin, siteAdmin] of [[false, false], [true, false], [false, true]]) {
    const { checkBoardAdmin, logs } = boardAdminGuard({ isAdmin, siteAdmin });
    const call = checkBoardAdmin('u', 'b');
    if (isAdmin || siteAdmin) await call;
    else await assert.rejects(call, { statusCode: 403 });
    assert.equal(logs.length, isAdmin || siteAdmin ? 0 : 1);
    if (logs.length) assert.notEqual(logs[0].blocksAccount, false);
  }
});

test('only active members are exempt from account blocking when a route opts out', async () => {
  for (const [id, isActive] of [['u', true], ['u', false], ['outsider', true]]) {
    const { checkBoardAdmin, logs } = boardAdminGuard({ isActive });
    await assert.rejects(checkBoardAdmin(id, 'b', { blockMemberAccounts: false }), { statusCode: 403 });
    assert.equal(logs.length, 1);
    assert.equal(logs[0].key, 'authz.manage-board');
    assert.equal(logs[0].action, 'blocked');
    assert.equal(logs[0].blocksAccount === false, id === 'u' && isActive);
  }
});

test('negative inventory: REST board management and all rule mutations require admin', () => {
  for (const file of ['server/models/boards.js', 'server/models/rules.js']) {
    assert.doesNotMatch(read(file), /Authentication\.checkBoardWriteAccess\(/, file);
  }
  const boards = read('server/models/boards.js');
  for (const route of ['title', 'cardSettings']) {
    const at = boards.indexOf(`WebApp.handlers.put('/api/boards/:boardId/${route}'`);
    const body = boards.slice(at, boards.indexOf('\n});', at));
    assert.match(body, /Authentication\.checkBoardAdmin\(/);
    const write = body.search(/Boards\.direct\.updateAsync|writeRevision\(res, Boards/);
    assert.ok(write > body.indexOf('checkBoardAdmin'), route);
  }
  assert.equal((read('server/models/rules.js').match(/Authentication\.checkBoardAdmin\(/g) || []).length, 3);
});

// ManageBoardBleed sibling (2026-10-02): POST /api/boards/:boardId/copy had a
// hand-written admin check without isActive, so a removed former admin could
// still copy the board. Negative: no REST handler hand-writes the admin check.
test('board copy uses the shared admin check, and no handler hand-writes one', () => {
  const boards = read('server/models/boards.js');
  const at = boards.indexOf("WebApp.handlers.post('/api/boards/:boardId/copy'");
  const body = boards.slice(at, boards.indexOf('\nWebApp.handlers.', at + 10));
  assert.ok(body.indexOf('Authentication.checkBoardAdmin(req.userId, id)') < body.indexOf('copy.copy()'));
  const fs = require('node:fs'), path = require('node:path');
  const root = path.join(__dirname, '..');
  const walk = dir => fs.readdirSync(path.join(root, dir), { withFileTypes: true }).flatMap(e => {
    if (e.name === 'tests' || e.name.startsWith('_build')) return [];
    const rel = `${dir}/${e.name}`;
    return e.isDirectory() ? walk(rel) : (rel.endsWith('.js') ? [rel] : []);
  });
  const offenders = walk('server').filter(f => /members\.some\(e => e\.userId === req\.userId && e\.isAdmin\)/.test(read(f)));
  assert.deepEqual(offenders, []);
});
