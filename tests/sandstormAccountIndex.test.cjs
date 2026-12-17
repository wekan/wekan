'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { repairAccountIndexes } = require('../snap-src/bin/repair-account-indexes.mjs');
const field = 'services.sandstorm.id';
const key = { [field]: 1 };

test('the grain repairs account indexes before Meteor takes the bridge port', () => {
  const read = name => fs.readFileSync(path.join(__dirname, '../sandstorm-src', name), 'utf8');
  const source = read('start.js');
  const repair = source.indexOf("await repairAccountIndexes(client.db('wekan').collection('users'))");
  assert.ok(repair > source.indexOf("markStartup('ferretdb-listening')"));
  assert.ok(repair < source.indexOf('yieldPortOnListen();', repair));
  assert.ok(repair < source.indexOf("require('./main.js');", repair));
  assert.match(read('build-deps.sh'), /cp -f "\$REPO\/snap-src\/bin\/repair-account-indexes.mjs"\s+"\$DEPS\/repair-account-indexes.mjs"/);
});

const uri = process.env.WEKAN_SYNC_TEST_MONGO_URL;
test('repair FerretDB error 85 and leave other index conflicts alone', { skip: !uri }, async t => {
  const { MongoClient, ObjectId } = require('mongodb');
  const client = await new MongoClient(uri).connect();
  const db = client.db('grain_index_' + new ObjectId().toHexString());
  t.after(async () => { await db.dropDatabase(); await client.close(); });
  const users = db.collection('users');
  await users.insertOne({ _id: 'first', services: { sandstorm: { id: 'alice' } } });
  await users.createIndex(key, { unique: true });
  const server = await db.command({ buildInfo: 1 });
  if (!server.ferretdbVersion) {
    // MongoDB reports a different conflict. Do not drop an index for it.
    await assert.rejects(repairAccountIndexes(users), { code: 86 });
    assert.ok((await users.indexes()).some(i => i.key[field] && i.unique && !i.sparse));
    return;
  }
  await assert.rejects(users.createIndex(key, { unique: true, sparse: true }), { code: 85 });
  for (let boot = 0; boot < 2; boot++) {
    await repairAccountIndexes(users);
    await users.createIndex(key, { unique: true, sparse: true });
  }
  assert.equal((await users.indexes()).filter(i => i.key[field]).length, 1);
  assert.ok((await users.indexes()).some(i => i.key[field] === 1 && i.unique && i.sparse));
  await assert.rejects(users.insertOne({ _id: 'second', services: { sandstorm: { id: 'alice' } } }), { code: 11000 });
  assert.equal(await users.countDocuments({}), 1);
});
