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

test('storage recovery uses the reserved file ID and skips completed and newly uploaded files', async () => {
  const src = fs.readFileSync(require.resolve('../server/attachmentBulkMove'), 'utf8');
  const moved = [];
  const status = { runId: 'run', running: true };
  const entry = id => ({ cfg: { coll: 'attachments' }, backend: 'meteorfiles', doc: { _id: id } });
  const deps = {
    requireAdmin: () => ({}), AttachmentStorageSettings: { findOneAsync: () => ({}) }, storageWritable: () => true,
    collectionConfigs: () => [{}], buildItems: () => ['extra', 'unfinished', 'old'].map(entry),
    AttachmentBulkMoveStatus: { findOneAsync: () => status }, STATUS_ID: 'bulk',
    setStatus: props => Object.assign(status, props), moveItem: (item, dest, id) => moved.push([item.doc._id, dest, id]),
  };
  const fn = Function(...Object.keys(deps), src.slice(src.indexOf('function storageKey('), src.indexOf('// Repair file locations'))
    .replace('export async', 'async') + '\nreturn resumeStorage;')(...Object.values(deps));
  const job = {
    payload: { ids: ['old', 'done', 'unfinished'].map(id => 'attachments:meteorfiles:' + id), runId: 'run', dest: 'gridfs' },
    progress: { index: 2, reservedId: 'same' },
  };
  await fn(job, { check() {}, checkpoint() {} });
  assert.deepEqual(moved, [['unfinished', 'gridfs', 'same']]);
  assert.equal(status.running, false);
  status.cancelled = true;
  await fn(job, { check() {}, checkpoint() {} });
  assert.equal(moved.length, 1);
});
