'use strict';
// Regression coverage for ListDestinationBleed.
// Regression coverage for GroupGrantBleed.
// Regression coverage for BoardStyleBleed.
// Regression coverage for AssignedDeleteBleed.

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const read = file => fs.readFileSync(path.join(__dirname, '..', file), 'utf8');

test('board tiles keep stored URLs inside one CSS string', async () => {
  const { boardBackgroundStyle } = await import('../models/lib/boardBackground.js');
  for (const url of ['/wekan/image.jpg', 'https://example.org/a(b)?x=1&y=2']) {
    assert.equal(boardBackgroundStyle(url), "background-image:url('" + url + "');");
  }
  for (const url of [null, {}, '', "x');color:red;/*", 'x\\', 'x\ny', 'javascript:void(0)', 'data:text/html,test']) {
    assert.equal(boardBackgroundStyle(url), '');
  }
  const dir = 'client/components/boards/';
  assert.match(read(dir + 'boardsList.jade'), /style="{{tileBackgroundStyle}}"/);
  for (const file of ['boardsList.js', 'publicBoards.js']) {
    assert.match(read(dir + file), /boardBackgroundStyle\(\w+\.backgroundImageURL\)/);
  }
  for (const file of fs.readdirSync(path.join(__dirname, '../client'), { recursive: true })) {
    if (/\.(js|jade|html)$/.test(file)) {
      assert.doesNotMatch(read('client/' + file), /(?:^|[\s:])url\([^\n]*backgroundImageURL/i, file);
    }
  }
});

test('DDP denials override list grants for card removal and cover every swimlane write', async () => {
  const rules = read('server/listPermissions.js');
  const src = rules.slice(rules.indexOf('const { isAssignedOnlyMember }'), rules.indexOf('// Only the method'));
  const cards = {}, lanes = {}, events = [];
  let members;
  const load = name => name === '/models/lib/boardCardScope'
    ? require('../models/lib/boardCardScope') : { record: event => events.push(event) };
  new Function('require', 'Boards', 'Cards', 'Swimlanes', src)(load,
    { findOneAsync: async () => ({ members }) },
    { deny: rule => Object.assign(cards, rule) }, { deny: rule => Object.assign(lanes, rule) });
  for (const deny of [cards.remove, lanes.insert, lanes.update, lanes.remove]) {
    for (const role of ['isNormalAssignedOnly', 'isReadAssignedOnly', 'isCommentAssignedOnly']) {
      members = [{ userId: 'u', isActive: true, [role]: true }];
      assert.equal(await deny('u', { boardId: 'b' }), true);
    }
    members = [{ userId: 'u', isActive: true }];
    assert.equal(await deny('u', { boardId: 'b' }), false);
  }
  assert.equal(events.length, 12);
  assert.ok(events.every(event => event.key === 'authz.assigned-delete'));
});

test('REST checks the effective destination before reading or editing the card', async () => {
  const { normalizeMoveParams } = await import('../server/lib/restCardHelpers.js');
  const src = read('server/models/cards.js');
  const start = src.indexOf('async function updateRestCard(');
  const guard = src.slice(start, src.indexOf('const beforeEdit', start));
  const checks = [];
  const update = new Function('Authentication', 'ReactiveCache', 'normalizeMoveParams', 'assertListNotRefused',
    guard + '}\nreturn updateRestCard;')({ checkBoardWriteAccess() {} }, { getBoard: id => id }, normalizeMoveParams,
    async (user, board, list, capability, source, key) => {
      checks.push([board, list, capability]);
      if (list === 'locked') {
        assert.equal(key, 'authz.list-destination');
        throw new Error('Forbidden');
      }
    });
  const run = body => update({ userId: 'u', params: { boardId: 'b', listId: 'open' }, body }, r => r.code);
  await assert.rejects(run({ listId: 'locked', newListId: 'other' }), /Forbidden/);
  assert.deepEqual(checks.pop(), ['b', 'locked', 'moveCard']);
  assert.equal(await run({ listId: {} }), 400);
  await run({ listId: 'other' });
  assert.deepEqual(checks.pop(), ['b', 'other', 'moveCard']);
  await run({ listId: 'locked', newListId: 'full', newBoardId: 'dest', newSwimlaneId: 's' });
  assert.deepEqual(checks.pop(), ['dest', 'full', 'moveCard']);
});

test('upgrade repairs old removals and preserves direct, admin and remaining grants', async () => {
  const step = require('../server/lib/schemaUpgradeSteps').steps.find(s => s.name === 'stale-group-grants');
  const members = [
    { userId: 'direct', isActive: true },
    { userId: 'lost', isActive: true, grantedBy: ['team:old'] },
    { userId: 'admin', isActive: true, isAdmin: true, grantedBy: ['org:old'] },
    { userId: 'multi', isActive: true, grantedBy: ['org:old', 'team:current'] },
  ];
  const boards = {
    find: () => [{ _id: 'b', members }],
    updateOne(selector, { $set }) {
      assert.deepEqual(selector, { _id: 'b', members });
      assert.deepEqual(Object.keys($set), ['members.1', 'members.2', 'members.3']);
      for (const [key, value] of Object.entries($set)) members[key.split('.')[1]] = value;
      return { matchedCount: 1 };
    },
  };
  const users = { find: () => ({ toArray: () => members.map(m => ({ _id: m.userId, teams: [{ teamId: 'current' }] })) }) };
  const db = { collection: name => ({ boards, users })[name] };
  assert.equal((await step.run(db)).fixed, 1);
  assert.equal(members[1].isActive, false);
  assert.deepEqual(members[2], { userId: 'admin', isActive: true, isAdmin: true });
  assert.deepEqual(members[3].grantedBy, ['team:current']);
  assert.equal((await step.run(db)).fixed, 0);
});
