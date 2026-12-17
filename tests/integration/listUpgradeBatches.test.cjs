'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const { MongoClient, ObjectId } = require('mongodb');
const { steps } = require('../../server/lib/schemaUpgradeSteps');
const uri = process.env.WEKAN_SYNC_TEST_MONGO_URL;

test('list upgrade uses indexed history and preserves native lists across batches', { skip: !uri }, async t => {
  const client = await new MongoClient(uri).connect();
  const db = client.db('list_upgrade_' + new ObjectId().toHexString());
  t.after(async () => { await db.dropDatabase(); await client.close(); });
  const history = db.collection('positionHistory');
  await history.createIndex({ entityType: 1, entityId: 1 });
  await db.collection('cards').createIndex({ listId: 1, sort: 1 });
  const lists = Array.from({ length: 130 }, (_, i) => ({
    _id: 'l' + i, boardId: 'b' + i, title: 'Same', swimlaneId: 's' + i,
  }));
  await db.collection('lists').insertMany(lists);
  await history.insertMany(lists.map(l => ({
    entityType: 'list', entityId: l._id, originalSwimlaneId: l.swimlaneId,
  })));
  await db.collection('cards').insertOne({ listId: 'l129', swimlaneId: 'other' });
  const step = steps.find(s => s.name === 'merge-per-swimlane-lists');
  assert.equal(await step.check(db), true);
  await step.run(db);
  assert.equal(await step.check(db), false);
  assert.equal(await db.collection('lists').countDocuments({ swimlaneId: '' }), 1);
  assert.equal((await db.collection('lists').findOne({ _id: 'l129' })).swimlaneId, '');
  const plan = await history.find({ entityType: 'list', entityId: { $in: ['l0', 'l1'] } })
    .explain('executionStats');
  if (plan.serverInfo?.ferretdbVersion) {
    // SQLite reports EXPLAIN QUERY PLAN rows instead of MongoDB counters.
    assert.match(plan.queryPlanner.Plan.join('\n'), /USING INDEX .*entityType_1_entityId_1/);
  } else {
    assert.equal(plan.executionStats.nReturned, 2);
    assert.equal(plan.executionStats.totalDocsExamined, 2);
  }
});
