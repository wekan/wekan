const assert = require('node:assert/strict');
const { test } = require('node:test');
const { planGoogleTaskOrder } = require('../models/lib/googleTaskOrder');

const card = (id, sort, extra = {}) => ({ _id: id, syncExternalId: id, syncSourceKey: 'key', swimlaneId: 'lane', sort, ...extra });
const task = (id, position, extra = {}) => ({ externalId: id, googleTaskOrder: { listId: 'L1', parent: '', position, ...extra } });

test('Google Tasks reuses sibling slots without changing the order of local cards or other groups', () => {
  const cards = [
    card('second', 1), card('local', 2, { syncSourceKey: 'other' }), card('first', 3),
    card('child', 4), card('other-list', 5), card('other-lane', 0, { swimlaneId: 'other' }),
  ];
  const tasks = [task('second', '0020'), task('first', '0010'), task('child', '0001', { parent: 'first' }),
    task('other-list', '0000', { listId: 'L2' }), task('other-lane', '0000')];
  assert.deepEqual(planGoogleTaskOrder(cards, tasks, 'key').map(({ card, sort }) => [card._id, sort]),
    [['first', 1], ['second', 3]]);
});

test('Google Tasks establishes distinct positions for new cards that share the same sort value', () => {
  const cards = [card('first', -1), card('second', -1)];
  const tasks = [task('first', '0020'), task('second', '0010')];
  const changes = planGoogleTaskOrder(cards, tasks, 'key');
  assert.deepEqual(changes.map(({ card, sort }) => [card._id, sort]), [['second', -2]]);
  changes.forEach(change => { change.card.sort = change.sort; });
  assert.deepEqual(planGoogleTaskOrder(cards, tasks, 'key'), []);
});

test('Google Tasks write-back plans consecutive sibling moves in the order they must be sent', () => {
  const { planGoogleTaskOrderMoves } = require('../models/lib/googleTaskOrder');
  const current = ['a', 'b', 'c', 'd'];
  const desired = ['d', 'b', 'a', 'c'];
  const moves = planGoogleTaskOrderMoves(current, current, desired);
  assert.deepEqual(moves, [{ id: 'd', previous: '' }, { id: 'b', previous: 'd' }]);
  const applied = [...current];
  for (const { id, previous } of moves) {
    applied.splice(applied.indexOf(id), 1);
    applied.splice(previous ? applied.indexOf(previous) + 1 : 0, 0, id);
  }
  assert.deepEqual(applied, desired);
  assert.deepEqual(planGoogleTaskOrderMoves(desired, applied, desired), []);
});

test('Google Tasks order write-back preserves upstream reorderings and changed sibling sets', () => {
  const { planGoogleTaskOrderMoves } = require('../models/lib/googleTaskOrder');
  assert.deepEqual(planGoogleTaskOrderMoves(['a', 'b', 'c'], ['b', 'a', 'c'], ['a', 'c', 'b']), []);
  assert.deepEqual(planGoogleTaskOrderMoves(['a', 'b'], ['a', 'b'], ['b', 'c']), []);
  assert.deepEqual(planGoogleTaskOrderMoves(['a', 'b'], ['a', 'b'], ['b', 'b']), []);
  assert.deepEqual(planGoogleTaskOrderMoves(['a', 'b'], ['a', 'b', 'c'], ['b', 'a']), []);
});

test('scoped Google Tasks ordering moves only selected siblings around unchanged anchors', () => {
  const { planGoogleTaskOrderMoves } = require('../models/lib/googleTaskOrder');
  const current = ['a', 'b', 'c', 'd'];
  const desired = ['b', 'c', 'a', 'd'];
  const selected = new Set(['a']);
  assert.deepEqual(planGoogleTaskOrderMoves(current, current, desired, selected), [{ id: 'a', previous: 'c' }]);
  assert.deepEqual(planGoogleTaskOrderMoves(current, current, ['c', 'a', 'b', 'd'], selected), []);
  const cards = current.map((id, index) => card(id, index));
  const remoteTasks = order => order.map((id, index) => task(id, String(index)));
  assert.deepEqual(planGoogleTaskOrder(cards, remoteTasks(desired), 'key', selected)
    .map(({ card, sort }) => [card._id, sort]), [['a', 2.5]]);
  assert.deepEqual(planGoogleTaskOrder(cards, remoteTasks(['c', 'a', 'b', 'd']), 'key', selected), []);
});

test('Google Tasks write-back groups only complete sibling sets in a single swimlane', () => {
  const { googleTaskOrderGroups } = require('../models/lib/googleTaskOrder');
  const cards = [card('a', 2), card('b', 1), card('c', 3, { swimlaneId: 'other' }), card('d', 4)];
  const tasks = [task('a', '001'), task('b', '002'), task('c', '001', { parent: 'a' }), task('d', '002', { parent: 'a' })];
  const [group, excluded] = googleTaskOrderGroups(cards, tasks, 'key');
  assert.equal(excluded, undefined);
  assert.deepEqual(group.remote, ['a', 'b']);
  assert.deepEqual(group.siblings.map(item => item.syncExternalId), ['b', 'a']);
  assert.deepEqual(googleTaskOrderGroups(cards.slice(1), tasks, 'key'), []);
});

test('Google Tasks writer checks the agreed order before making the remote move', async () => {
  const { readFileSync } = require('node:fs');
  const vm = require('node:vm');
  const { moveTask } = await import('../models/lib/apiImport/googletasks.js');
  const { exactFieldSelector } = require('../models/lib/exactFieldSelector');
  const { cardParentIds } = require('../models/lib/cardParents');
  const planner = require('../models/lib/googleTaskOrder');
  const since = new Date();
  const cards = [card('a', 2), card('b', 1)];
  const tasks = [task('a', '001'), task('b', '002')];
  const signature = planner.googleTaskOrderSignature(planner.googleTaskOrderGroups(cards, tasks, 'key')[0]);
  cards.forEach(card => { card.googleTaskOrderBaseline = { since, signature }; });
  const targets = new Map(tasks.map(({ externalId, googleTaskOrder }) => [externalId, {
    listId: 'L1', task: { id: externalId, position: googleTaskOrder.position, status: 'needsAction', etag: '"match"' },
  }]));
  let matching = 2;
  const code = readFileSync(require.resolve('../server/lib/listSyncGoogleTaskOrderWriteBack.js'), 'utf8')
    .split('export async function writeGoogleTaskOrder')[1];
  const run = vm.runInNewContext(`(async function writeGoogleTaskOrder${code})`, {
    ...planner, moveTask, exactFieldSelector, cardParentIds,
    Cards: {
      find: selector => {
        assert.equal(selector.$or.length, 2);
        return { countAsync: async () => matching };
      },
      findOneAsync: async selector => {
        assert.equal(selector._id, 'b');
        assert.equal(selector.syncExternalId, 'b');
        return cards[1];
      },
    },
  });
  const calls = [];
  const options = { scope: { listId: 'list' }, sourceKey: 'key', since, cards, tasks, targets, remaining: 5,
    credential: { token: 'fixture' }, assertCurrent: async () => {},
    request: async (url, options) => {
      calls.push({ url, options });
      return { id: 'b', position: '000', status: 'needsAction' };
    },
  };
  matching = 1;
  await assert.rejects(run(options), /positions changed/);
  assert.equal(calls.length, 0);
  matching = 2;
  assert.equal(await run(options), 1);
  assert.equal(calls[0].url, 'https://tasks.googleapis.com/tasks/v1/lists/L1/tasks/b/move');
  assert.equal(calls[0].options.headers['If-Match'], '"match"');
  assert.equal(await run(options), 0);
  assert.equal(calls.length, 1);

  targets.get('b').task = { ...targets.get('b').task, position: '002', etag: '"match"' };
  delete cards[0].googleTaskOrderBaseline;
  assert.equal(await run(options), 0);
  assert.equal(await run({ ...options, selected: new Set(['b']), cardScope: { _id: 'b' } }), 1);
  assert.equal(calls.length, 2);
});

test('Google Tasks pull records agreement, preserves pending local moves and adopts a new remote order', async () => {
  const { readFileSync } = require('node:fs');
  const vm = require('node:vm');
  const { exactFieldSelector } = require('../models/lib/exactFieldSelector');
  const planner = require('../models/lib/googleTaskOrder');
  const since = new Date();
  const cards = [card('a', 1), card('b', 2), card('c', 3)];
  const tasks = [task('a', '001'), task('b', '002'), task('c', '003')];
  const code = readFileSync(require.resolve('../server/lib/listSyncGoogleTaskOrder.js'), 'utf8')
    .split('export async function syncGoogleTaskOrder')[1];
  const run = vm.runInNewContext(`(async function syncGoogleTaskOrder${code})`, {
    ...planner, exactFieldSelector,
    Cards: {
      find: selector => ({ fetchAsync: async () => cards.filter(row => !selector._id || row._id === selector._id)
        .map(row => ({ ...row })) }),
      updateAsync: async (selector, modifier) => {
        Object.assign(cards.find(card => card._id === selector._id), modifier.$set);
        return 1;
      },
    },
  });
  const options = { list: { boardId: 'board', _id: 'list' }, sourceKey: 'key', since, tasks, assertCurrent: async () => {} };
  await run(options);
  const oldSignature = cards[0].googleTaskOrderBaseline.signature;
  assert.ok(cards.every(card => card.googleTaskOrderBaseline.signature === oldSignature));
  [cards[0].sort, cards[1].sort] = [2, 1];
  assert.equal(await run(options), 0);
  assert.deepEqual(cards.map(card => card.sort), [2, 1, 3]);
  tasks[2].googleTaskOrder.position = '000';
  assert.equal(await run(options), 2);
  assert.deepEqual(cards.map(card => card.sort), [2, 3, 1]);
  assert.ok(cards.every(card => card.googleTaskOrderBaseline.signature !== oldSignature));

  for (const row of cards) delete row.googleTaskOrderBaseline;
  const scoped = { ...options, cardScope: { _id: 'a' } };
  await run(scoped);
  assert.ok(cards[0].googleTaskOrderBaseline);
  assert.equal(cards[1].googleTaskOrderBaseline, undefined);
  cards[0].sort = 0;
  assert.equal(await run(scoped), 0);
  assert.deepEqual(cards.map(row => row.sort), [0, 3, 1]);
});
