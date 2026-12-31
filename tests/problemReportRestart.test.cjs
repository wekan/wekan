'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { spawn } = require('node:child_process');
const { once } = require('node:events');
const { reportSteps } = require('../server/lib/problemReports');
const { recoverReport, reportLock, runReport } = require('../server/lib/problemReportJob');

test('restored scan counts and overview drive remaining repairs with the original confirmation', async () => {
  const calls = [];
  const completed = [
    { name: 'data-health', json: JSON.stringify({ checks: [{ id: 'checklist-item-orphan', count: 4 }] }) },
    { name: 'overview', json: JSON.stringify([{ id: 'broken-cards' }]) },
  ];
  const steps = confirmed => reportSteps({}, 'repair', confirmed, {
    completed, streams: [], recovery: {}, broken: async () => ({ cardsRescued: 2 }),
    repair: async id => { calls.push(id); return 4; },
  });
  const run = (id, confirmed) => steps(confirmed).find(s => s.name === 'repair/' + id).run();
  assert.equal((await run('broken-cards', false)).cardsRescued, 2);
  assert.equal((await run('unbound-lists', false)).state, 'clear');
  assert.equal((await run('checklist-item-orphan', false)).state, 'confirmation-required');
  assert.deepEqual(calls, []);
  assert.equal((await run('checklist-item-orphan', true)).fixed, 4);
  assert.deepEqual(calls, ['checklist-item-orphan']);
  completed[0].failed = true;
  assert.equal((await run('checklist-item-orphan', true)).state, 'scan-failed');
});

test('a concurrent heartbeat prevents takeover of an expired scan', async () => {
  const stamp = new Date();
  const scan = {
    findOne: () => ({ reportId: 'job', runningSince: stamp }),
    updateOne(filter) {
      assert.equal(filter.runningSince, stamp);
      assert.equal(filter.reportId, 'job');
      assert.ok(filter.reportUntil.$lte instanceof Date);
      return { matchedCount: 0 };
    },
  };
  await recoverReport(scan, () => assert.fail('lease renewed elsewhere'));
});

test('an administrator who lost access cannot resume pending repairs', async () => {
  let final;
  await runReport({
    job: { _id: 'job', plan: ['repair/one'] }, jobs: { updateOne(q, op) {
      if (op.$set) final = op.$set;
      return { matchedCount: 1 };
    } },
    lock: { renew() {}, release() {} },
    authorize() { throw new Error('not-authorized'); },
    makeSteps() { assert.fail('no work may start'); },
  });
  assert.equal(final.state, 'failed');
  assert.equal(final.reason, 'not-authorized');
});

// Run only against a fresh mongod owned by this test, never a developer's DB.
test('a replacement worker finishes a real GridFS ZIP without repeating a completed repair or stream',
  { skip: !process.env.WEKAN_TEST_MONGOD, timeout: 30000 }, async t => {
    const { MongoClient, GridFSBucket } = require('mongodb');
    const { ZipArchive } = require('archiver');
    const root = path.resolve(__dirname, '../.tools/tmp');
    fs.mkdirSync(root, { recursive: true });
    const dir = fs.mkdtempSync(path.join(root, 'report-restart-'));
    const listener = require('node:net').createServer().listen(0, '127.0.0.1');
    await once(listener, 'listening');
    const port = listener.address().port;
    listener.close();
    const child = spawn(process.env.WEKAN_TEST_MONGOD, ['--dbpath', dir, '--bind_ip', '127.0.0.1',
      '--port', String(port), '--nounixsocket', '--logpath', path.join(dir, 'mongo.log')]);
    const client = new MongoClient('mongodb://127.0.0.1:' + port, { serverSelectionTimeoutMS: 10000 });
    t.after(async () => {
      await client.close();
      if (child.exitCode == null && child.kill()) await once(child, 'exit');
      fs.rmSync(dir, { recursive: true, force: true });
    });
    await client.connect();
    assert.equal((await client.db('admin').command({ serverStatus: 1 })).pid, child.pid);
    const db = client.db('test');
    const jobs = db.collection('problemReports'), scan = db.collection('dataHealth');
    const bucket = new GridFSBucket(db, { bucketName: 'problemArchives' });
    const startedAt = new Date();
    const original = { _id: 'j', state: 'running', kind: 'repair', startedAt, worker: 'original',
      aliasKey: 'secret', filename: 'report.zip', done: 0, confirmed: false,
      plan: ['repair/one', 'findings/sample', 'repair/two', 'after/data-health'] };
    await jobs.insertOne(original);
    await scan.insertOne({ _id: 'scan', runningSince: startedAt, reportId: 'j', reportUntil: new Date() });
    const calls = [];
    let interrupt = true;
    const run = async claimedAt => runReport({
      job: await jobs.findOne({ _id: 'j' }), jobs, bucket, lock: reportLock(scan, 'j', claimedAt),
      authorize: async () => {}, createArchive: () => new ZipArchive(),
      makeSteps: () => [
        { name: 'repair/one', run() { calls.push('one'); return { fixed: 1 }; } },
        { name: 'findings/sample', stream: async function* () { calls.push('stream'); yield '[1,2]'; } },
        { name: 'repair/added-by-update', run() { calls.push('unexpected'); } },
        { name: 'repair/two', run() {
          if (interrupt) throw new Error('lost-claim');
          calls.push('two');
          return { fixed: 2 };
        } },
        { name: 'after/data-health', run() { return { checks: [{ count: 3 }] }; } },
      ],
    });
    await run(startedAt);
    assert.equal((await jobs.findOne({ _id: 'j' })).done, 2);
    await recoverReport(scan, () => assert.fail('active worker'));
    await scan.updateOne({ _id: 'scan' }, { $set: { reportUntil: new Date(0) } });
    interrupt = false;
    const launch = async (id, claimedAt) => {
      await jobs.updateOne({ _id: id }, { $set: { worker: 'replacement' } });
      await assert.rejects(reportLock(scan, id, startedAt).renew(), /lost-claim/);
      await run(claimedAt);
    };
    await Promise.all([recoverReport(scan, launch), recoverReport(scan, launch)]);
    const done = await jobs.findOne({ _id: 'j' });
    assert.equal(done.state, 'ready');
    assert.equal(done.done, 4);
    assert.equal(done.remaining, 3);
    assert.equal(done.aliasKey, undefined);
    assert.equal(done.parts, undefined);
    assert.deepEqual(calls, ['one', 'stream', 'two']);
    assert.equal(await db.collection('problemArchives.files').countDocuments(), 1);
    assert.equal((await scan.findOne({ _id: 'scan' })).runningSince, null);
    const chunks = [];
    for await (const chunk of bucket.openDownloadStream(done.archiveId)) chunks.push(chunk);
    const zip = await require('unzipper').Open.buffer(Buffer.concat(chunks));
    const read = async name => JSON.parse(await zip.files.find(f => f.path === name + '.json').buffer());
    assert.deepEqual(await read('repair/one'), { fixed: 1 });
    assert.deepEqual(await read('findings/sample'), [1, 2]);
    const manifest = await read('manifest');
    assert.deepEqual(manifest.reports.map(r => r.name), original.plan);
    assert.doesNotMatch(JSON.stringify(manifest), /secret|file|json/);
  });
