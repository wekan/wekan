'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const { restartQueue } = require('../server/lib/restartQueue');
const load = (name, args, result) => Function(...Object.keys(args),
  fs.readFileSync(require.resolve('../server/' + name), 'utf8').replace(/^import .*;$/gm, '').replace(/^export /gm, '') +
  '\nreturn ' + result)(...Object.values(args));

test('a crashed move is reclaimed once and resumes with the same destination IDs', async () => {
  let row, clock = 0, calls = 0;
  const rows = {
    insertOne(job) { row = structuredClone(job); },
    find: () => row ? [row] : [],
    findOne: () => structuredClone(row),
    updateOne(filter, op) {
      if (!row || (filter.worker && filter.worker !== row.worker) || (filter.until && row.until > filter.until.$lte)) return { matchedCount: 0 };
      Object.assign(row, structuredClone(op.$set));
      return { matchedCount: 1 };
    },
    deleteOne(filter) { if (row?.worker === filter.worker) row = null; },
  };
  const make = () => restartQueue(rows, { lane: async (job, control) => {
    calls++;
    if (job.progress) { assert.equal(job.progress.target, 'list'); return; }
    await control.checkpoint({ target: 'list' });
    throw new Error('lost-claim');
  } }, globalThis, () => clock);
  await assert.rejects(make().start('lane', 'one', {}, 'u'), /lost-claim/);
  await make().recover();
  assert.equal(calls, 1);
  clock += 100000;
  await Promise.all([make().recover(), make().recover()]);
  assert.equal(calls, 2);
  assert.equal(row, null);
});

test('cross-board restart moves only remaining cards, reconciles children and restores the source default', async () => {
  const calls = [];
  const lane = { _id: 'lane', boardId: 'target' };
  const cards = ['a', 'b'].map((_id, index) => ({ _id, boardId: index ? 'source' : 'target',
    swimlaneId: 'lane', listId: index ? 'old' : 'new',
    async move(boardId, laneId, listId) {
      calls.push([this._id, laneId, listId]);
      this.boardId = boardId;
    } }));
  const move = load('lib/resumeMove', {
    require: () => ({ syncCardChildrenBoard: id => calls.push('children:' + id) }),
    Meteor: { Error }, requireBoardMutation() {}, mayCopyFromBoard: () => true,
    assertListsWritable() {}, assertSwimlaneListsWritable() {},
    Boards: { findOneAsync: () => ({ getDefaultSwimlineAsync: () => calls.push('default') }) },
    Swimlanes: { findOneAsync: () => lane }, Lists: { findOneAsync: () => ({ boardId: 'target' }) },
    Cards: { find: q => ({ fetchAsync: () => cards.filter(c => c.boardId === q.boardId) }), findOneAsync() {} },
  }, 'moveLane');
  const job = { userId: 'u', payload: { laneId: 'lane', source: 'source', destination: 'target' },
    progress: { mapping: [{ id: 'old', target: 'new', create: true }], batch: ['a', 'b'] } };
  await move(job, { check() {}, checkpoint: async () => {} });
  assert.deepEqual(calls, ['children:a', ['b', 'lane', 'new'], 'default']);
  lane.boardId = 'third';
  await assert.rejects(move(job, {}), /not-found/);
});

test('cron heartbeat only retires stale records from another process', async () => {
  const writes = [];
  const cron = load('cron/syncedCron', { Meteor: { startup() {} },
    require: () => ({ SyncedCron: { config() {} } }) }, 'renewCronJobs');
  const rows = { updateMany: (...args) => writes.push(args) };
  const now = new Date();
  await cron({ processId: 'here', _collection: { rawCollection: () => rows } }, now);
  assert.equal(writes[0][0].processId, 'here');
  assert.ok(writes[0][1].$set.leaseUntil > now);
  assert.equal(writes[1][0].processId.$ne, 'here');
  assert.equal(writes[1][0].$or[0].leaseUntil.$lte, now);
  assert.equal(writes[1][0].finishedAt.$exists, false);
});
