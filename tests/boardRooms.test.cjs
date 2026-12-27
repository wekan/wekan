'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const { building, corridor, step, side, doorway, wallChoices, LIMIT } = require('../models/lib/boardRooms');

test('workspace tree order, including empty floors, orphan assignments and remaining boards', () => {
  const floors = building({
    boardWorkspacesTree: [{ id: 'B', children: [{ id: 'C' }] }, { id: 'A' }],
    boardWorkspaceAssignments: { b: 'C', gone: 'C', c: 'removed' },
  }, [{ _id: 'c' }, { _id: 'b' }, { _id: 'a' }], 'Remaining');
  assert.deepEqual(floors.map(f => f.number), [4, 3, 2, 1]);
  assert.deepEqual(floors.map(f => [f.id, f.depth, f.rooms.map(r => r.id)]),
    [['B', 0, []], ['C', 1, ['b']], ['A', 0, []], ['', 0, ['c', 'a']]]);
});
test('the bottom floor is always 1, with or without unassigned boards', () => {
  const profile = { boardWorkspacesTree: [{ id: 'upper' }, { id: 'lower' }] };
  assert.deepEqual(building(profile, [], 'Remaining').map(f => [f.id, f.number]),
    [['upper', 2], ['lower', 1]]);
  assert.equal(building({}, [], 'Remaining')[0].number, 1);
});
test('board walls have only a right exit', () => {
  for (const turn of [-1, 0, 1, 2]) {
    let p = { x: 0, z: 0, turn };
    for (let i = 0; i < 4; i++) p = step(p, 'ArrowUp');
    assert.equal(doorway(p), null);
    for (const [direction, key] of [['left', 'ArrowLeft'], ['right', 'ArrowRight']]) {
      let q = step(p, key);
      for (let i = 0; i < 4; i++) q = step(q, 'ArrowUp');
      q.turn = turn;
      assert.equal(doorway(q), direction === 'right' ? 'right' : null);
      assert.equal(doorway(step(q, 'ArrowDown')), null);
    }
  }
});
test('movement is relative to the facing wall and bounded on both axes', () => {
  let p = { x: 0, z: 0, turn: 0 };
  for (const [x, z] of [[0, -LIMIT], [-LIMIT, -LIMIT], [-LIMIT, LIMIT], [LIMIT, LIMIT]]) {
    for (let i = 0; i < 14; i++) p = step(p, 'ArrowUp');
    assert.deepEqual([p.x, p.z], [x, z]);
    p = step(p, 'ArrowLeft');
  }
  assert.equal(side(p.turn), 0);
  assert.equal(step(step(p, 'ArrowRight'), 'ArrowDown').x, LIMIT - 85);
});
test('wall defaults, saved choices and unavailable views never nest another room', () => {
  const views = ['swimlanes', 'cal', 'gantt', 'chat', 'table', '3d'].map(name => ({ view: 'board-view-' + name }));
  assert.deepEqual(wallChoices(views).map(w => w.view), views.slice(0, 4).map(v => v.view));
  assert.equal(wallChoices(views, [null, null, null, 'board-view-table'])[3].view, 'board-view-table');
  const noChat = views.filter(v => v.view !== 'board-view-chat');
  assert.equal(wallChoices([{ view: 'board-view-lists' }, ...noChat])[3].view, 'board-view-table');
  const walls = wallChoices(noChat.slice(2), ['board-view-table', 'board-view-cal', 'board-view-3d']);
  assert.equal(walls[0].view, 'board-view-table');
  assert.ok(walls.every(w => ['board-view-table', 'board-view-gantt'].includes(w.view)));
  assert.ok(wallChoices(views.slice(-1)).every(w => !w.view));
});
test('room presence rejects nonmembers, revoked access, bad positions and disabled rooms', async () => {
  const src = fs.readFileSync(require.resolve('../server/methods/roomView.js'), 'utf8');
  let method, methods, now = 0;
  const board = { _id: 'board', members: ['a','b','c'].map(userId => ({ userId, isActive: true })) };
  const Meteor = { Error, setInterval() {}, methods(obj) { methods = obj; method = obj.roomPosition; } };
  let serial = 0;
  const Match = { Optional() {}, OneOf() {} };
  const Random = { id: () => String(++serial) };
  Function('Match','Random','Meteor','ReactiveCache','check','canReadBoard','isBoardViewShown','LIMIT','Date','requireFeature',
    src.slice(src.indexOf('const rooms'), src.indexOf('DDPRateLimiter.addRule')))(
    Match, Random, Meteor, { getBoard: async () => board, getBoards: async () => [board] }, () => {}, () => !board.revoked, () => !board.hidden, LIMIT, { now: () => now }, async () => { if (board.disabled) throw new Error('feature-disabled'); });
  const visit = (userId, x = 0) => method.call({ userId }, 'board', x, 0);
  for (const id of [null, 'd']) await assert.rejects(visit(id));
  for (const x of [NaN, Infinity, LIMIT + 1, 0.1]) await assert.rejects(visit('a', x));
  const first = (await visit('a'))[0];
  const summary = userId => methods.roomMeetings.call({ userId }, ['board']);
  const signal = (userId, value) => method.call({ userId }, 'board', 0, 0, { signal: value });
  assert.equal(first.signal, 'green');
  await assert.rejects(summary(null));
  await assert.rejects(methods.roomMeetings.call({ userId: 'a' }, Array(201).fill('board')));
  assert.deepEqual(await summary('d'), []);
  await assert.rejects(signal('b', 'yellow'), /not-authorized/);
  await assert.rejects(signal('a', 'purple'), /invalid-signal/);
  await signal('a', 'red');
  const secondTab = { userId: 'a', connection: { id: 'tab2' } };
  await method.call(secondTab, 'board', 0, 0);
  assert.deepEqual(await summary('b'), [{ boardId: 'board', count: 1, signal: 'red' }]);
  methods.roomLeave.call(secondTab, 'board');
  assert.equal((await summary('b'))[0].count, 1);
  await assert.rejects(method.call(secondTab, 'board', 0, 0, { signal: 'green' }));
  for (const key of ['archived', 'hidden', 'revoked']) {
    board[key] = true;
    assert.deepEqual(await summary('b'), []);
    board[key] = false;
  }
  board.disabled = true;
  await assert.rejects(summary('b'), /feature-disabled/);
  board.disabled = false;
  const arrive = userId => method.call({ userId }, 'board', 0, 0, { arrive: true });
  await assert.rejects(arrive('d'));
  await assert.rejects(visit('b'), /room-closed/);
  await assert.rejects(method.call({ userId: 'b' }, 'board', 0, 0, { text: 'outside' }), /room-closed/);
  await assert.rejects(method.call({ userId: 'b' }, 'board', 0, 0, { arrive: true, knock: false }), /room-closed/);
  assert.equal((await visit('a'))[0].knocks, undefined);
  await assert.rejects(arrive('b'), /room-closed/);
  await assert.rejects(arrive('b'), /room-closed/);
  await assert.rejects(arrive('c'), /room-closed/);
  assert.deepEqual((await visit('a'))[0].knocks, ['b', 'c']);
  assert.deepEqual(await summary('b'), [{ boardId: 'board', count: 1, signal: 'red' }]);
  for (now = 6000; now <= 36000; now += 6000) await visit('a');
  assert.equal((await visit('a'))[0].knocks, undefined);
  await assert.rejects(arrive('c'), /room-closed/);
  assert.equal((await signal('a', 'yellow'))[0].knocks, undefined);
  const [pair, trio] = await Promise.all([arrive('b'), arrive('c')]);
  assert.deepEqual(pair.map(p => p.x), [0, 190]);
  assert.deepEqual(trio.map(p => p.x), [0, 190, -190]);
  assert.equal((await arrive('b'))[1].x, 190);
  await signal('a', 'red');
  assert.equal((await visit('b')).length, 3);
  assert.deepEqual(await summary('a'), [{ boardId: 'board', count: 3, signal: 'red' }]);
  now += 9000;
  assert.deepEqual(await summary('a'), []);
  await visit('a');
  await visit('b');
  assert.notEqual(pair[0].color, pair[1].color);
  const say = (userId, speech) => method.call({ userId }, 'board', 0, 0, speech);
  await assert.rejects(say('d', { text: 'outside' }));
  for (const text of ['   ', 'x'.repeat(281)]) await assert.rejects(say('a', { text }));
  const bubble = (await say('a', { text: ' Hello ' }))[0].bubble;
  assert.equal(bubble.text, 'Hello');
  assert.deepEqual((await visit('a', 100))[0].bubble, bubble);
  assert.deepEqual((await say('b', { close: bubble.id }))[0].bubble, bubble);
  const updated = (await say('a', { text: 'Again' }))[0].bubble;
  assert.notEqual(updated.id, bubble.id);
  assert.deepEqual((await say('a', { close: bubble.id }))[0].bubble, updated);
  assert.equal((await say('a', { close: updated.id }))[0].bubble, undefined);
  await say('b', { text: 'Temporary' });
  board.members[0].isActive = false;
  await assert.rejects(visit('a'));
  const next = await visit('c');
  assert.deepEqual(next.map(p => p.userId), ['b','c']);
  assert.equal(next[1].color, first.color);
  now += 9000;
  const returned = await visit('b');
  assert.equal(returned.length, 1);
  assert.equal(returned[0].signal, 'green');
  assert.equal(returned[0].bubble, undefined);
  for (const key of ['archived', 'hidden', 'revoked', 'disabled']) {
    board[key] = true;
    await assert.rejects(visit('b'));
    board[key] = false;
  }
});

test('3D is on by default and respects the instance, profile and board controls', () => {
  const { isBoardViewAvailable } = require('../models/lib/instanceFeatures');
  const { resolveBoardView } = require('../models/lib/boardViewSettings');
  const view = 'board-view-3d';
  const user = { featureProfileId: 'limited' };
  const features = { featureProfiles: [{ _id: 'limited', hidden: ['views-3d'] }] };
  assert.ok(isBoardViewAvailable({}, user, view));
  assert.ok(!isBoardViewAvailable({ featureStates: { 'views-3d': false } }, user, view));
  assert.ok(!isBoardViewAvailable(features, user, view));
  assert.ok(!isBoardViewAvailable(features, { ...user, featurePreview: true }, view));
  assert.ok(isBoardViewAvailable(features, {}, view));
  assert.notEqual(resolveBoardView({ boardViewSettings: { [view]: { showOnPrivate: false } } }, view), view);
});

test('one interrupted room startup blocks the next document until a successful retry', () => {
  const { roomReloadBlocked, finishRoomLoad } = require('../client/lib/roomReloadGuard');
  const data = new Map();
  const storage = {
    getItem: id => data.get(id), setItem: (id, value) => data.set(id, value),
    removeItem: id => data.delete(id),
  };
  assert.equal(roomReloadBlocked(storage, 'a', 1), false);
  assert.equal(roomReloadBlocked(storage, 'a', 1), false);
  assert.equal(roomReloadBlocked(storage, 'a', 2), true);
  assert.equal(roomReloadBlocked(storage, 'b', 2), false);
  assert.equal(roomReloadBlocked(storage, 'a', 2, true), false);
  finishRoomLoad(storage, 'a', 1);
  assert.equal(roomReloadBlocked(storage, 'a', 3), true);
  assert.equal(roomReloadBlocked(storage, 'a', 3, true), false);
  finishRoomLoad(storage, 'a', 3);
  assert.equal(roomReloadBlocked(storage, 'a', 4), false);
  assert.equal(roomReloadBlocked(undefined, 'a', 5), false);
  data.set('a', 'broken JSON');
  assert.equal(roomReloadBlocked(storage, 'a', 6), false);
});

test('all locales include the 3D recovery message and retry button with matching placeholders', () => {
  const root = require('node:path').join(__dirname, '../imports/i18n/data');
  const english = require('../imports/i18n/data/en.i18n.json');
  const tokens = value => (value.match(/__[^\s]+?__|%(?:\d+\$)?[a-z]/gi) || []).sort();
  for (const file of fs.readdirSync(root).filter(name => name.endsWith('.i18n.json'))) {
    const locale = JSON.parse(fs.readFileSync(root + '/' + file, 'utf8'));
    assert.ok(locale['room-door-only']?.trim(), file);
    assert.deepEqual(tokens(locale['room-door-only']), tokens(english['room-door-only']), file);
    assert.ok(locale['room-entry-rule']?.trim(), file);
    assert.deepEqual(tokens(locale['room-entry-rule']), tokens(english['room-entry-rule']), file);
    assert.ok(locale['room-at-meeting']?.trim(), file);
    assert.deepEqual(tokens(locale['room-at-meeting']), tokens(english['room-at-meeting']), file);
    for (const key of ['room-load-failed', 'room-retry']) {
      assert.ok(locale[key]?.includes('3D'), file + ' ' + key);
      assert.deepEqual(tokens(locale[key]), tokens(english[key]), file + ' ' + key);
    }
  }
});

test('corridor door positions are fixed as the camera travels through long and unpaired floors', () => {
  for (const count of [0, 1, 2, 3, 5, 10, 201]) {
    const last = Math.max(0, Math.ceil(count / 2) - 1);
    const start = corridor(count, 0);
    for (let row = 0; row <= last; row++) {
      const hall = corridor(count, row);
      const half = 1600 + last * 250;
      assert.ok(hall.style.includes('--hall-half:' + half + 'px'));
      assert.ok(hall.style.includes('--hall-offset:' + -start.depth(row) + 'px'));
      assert.equal(hall.depth(0), start.depth(0));
      assert.equal(hall.depth(last), start.depth(last));
      assert.equal(half + hall.depth(row), 1600 + (last - row) * 500);
      assert.equal(half - hall.depth(row), 1600 + row * 500);
    }
  }
});

test('corridor includes distant doors in both directions and bounds very large floors', () => {
  for (let row = 0; row <= 10; row++) {
    const hall = corridor(21, row);
    assert.equal(hall.firstDoor, 0);
    assert.equal(hall.endDoor, 21);
  }
  const count = 10001;
  for (const row of [0, 1, 2000, 4999, 5000]) {
    const { firstDoor, endDoor } = corridor(count, row);
    assert.equal(firstDoor % 2, 0);
    assert.ok(firstDoor >= 0 && endDoor <= count);
    assert.ok(endDoor - firstDoor < 200);
    assert.ok(firstDoor <= Math.max(0, row - 40) * 2);
    assert.ok(endDoor >= Math.min(count, (row + 41) * 2));
  }
});
