'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const { auditFiles } = require('../server/lib/fileStatusAudit');
const { reportSteps } = require('../server/lib/problemReports');

function fixture(t, rows = {}) {
  const root = fs.mkdtempSync(path.resolve('.tools/tmp/audit-stream-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const roots = { attachments: path.join(root, 'attachments'), avatars: path.join(root, 'avatars') };
  Object.values(roots).forEach(dir => fs.mkdirSync(dir));
  const db = { collection(name) {
    return { find() {
      return { async *[Symbol.asyncIterator]() { yield* rows[name] || []; }, async close() {} };
    } };
  } };
  return { db, roots, writablePath: root, detect: async () => ({ mime: 'text/plain', ext: 'txt' }) };
}

test('stream a full local file beyond both former budgets and continue after two minutes', async t => {
  const rows = {};
  const opts = fixture(t, rows);
  const filename = path.join(opts.roots.attachments, 'large.txt');
  const size = 257 * 1024 * 1024;
  fs.writeFileSync(filename, '');
  fs.truncateSync(filename, size);
  const hash = crypto.createHash('sha256');
  const zeros = Buffer.alloc(1024 * 1024);
  for (let i = 0; i < 257; i++) hash.update(zeros);
  rows.fileIntegrity = [{ _id: filename, size, digests: { sha256: hash.digest('hex') } }];
  const now = Date.now();
  let elapsed = 0;
  t.mock.method(Date, 'now', () => now + elapsed);
  let length;
  opts.detect = async header => {
    elapsed = 180000;
    length = header.length;
    return { mime: 'text/plain' };
  };
  const report = await auditFiles(opts);
  assert.equal(report.state, 'completed');
  assert.equal(length, 65536);
  assert.equal(report.counts.bytesRead, size);
  assert.equal(report.counts.checksums, 1);
  assert.equal(report.totals['integrity-baseline-differs'], undefined);
  const types = await auditFiles({ ...opts, mode: 'types' });
  assert.equal(types.counts.bytesRead, 65536);
  assert.equal(types.counts.checksums, 0);
  const current = {};
  const stopped = await auditFiles({ ...opts, report: current, cancelled: () => current.counts.bytesRead > 0 });
  assert.equal(stopped.state, 'cancelled');
  assert.equal(stopped.stoppedAtPhase, 'content');
  assert.ok(stopped.counts.bytesRead < size);
  assert.equal(stopped.counts.checksums, 0);
});

test('a changing file and a detector error do not abort other files or leak paths into the ZIP', async t => {
  const opts = fixture(t);
  for (const name of ['one', 'two', 'three']) fs.writeFileSync(path.join(opts.roots.attachments, name), 'content');
  const open = fs.promises.open;
  let changed = false;
  t.mock.method(fs.promises, 'open', async (...args) => {
    const handle = await open(...args);
    if (!changed) {
      changed = true;
      fs.appendFileSync(args[0], 'changed');
    }
    return handle;
  });
  let calls = 0;
  opts.detect = async () => {
    if (++calls === 1) throw Object.assign(new Error('/private/path'), { code: 'EIO' });
    return { mime: 'text/plain' };
  };
  const result = await auditFiles(opts);
  assert.equal(result.state, 'partial');
  assert.equal(result.counts.filesChecked, 2);
  assert.equal(result.counts.checksums, 2);
  assert.equal(result.counts.errors, 2);
  assert.equal(result.totals['content-read-failed'], 1);
  assert.equal(result.totals['type-detection-failed'], 1);
  const steps = reportSteps({}, 'check', false, { streams: [], recovery: {}, files: async () => result });
  const report = await steps.find(step => step.name === 'file-status').run();
  assert.equal(report.counts.errors, 2);
  assert.deepEqual(report.samples.filter(s => s.reason).map(s => s.reason), ['CHANGED', 'EIO']);
  assert.ok(!JSON.stringify(report).includes(opts.writablePath));
  assert.ok(!JSON.stringify(report).includes('/private/path'));
});

test('a large GridFS sequence and history stream do not end the inventory early', async t => {
  function* chunks() {
    for (let n = 0; n < 51000; n++) yield { files_id: 'grid', n };
  }
  function* events() {
    for (let i = 0; i < 21000; i++) yield { entityId: String(i), changeType: 'edited' };
  }
  const opts = fixture(t, { 'attachments.files': [{ _id: 'grid', length: 51000, chunkSize: 1 }],
    'attachments.chunks': chunks(), changeHistory: events() });
  const result = await auditFiles(opts);
  assert.equal(result.state, 'completed');
  assert.equal(result.counts.historyRows, 21000);
  assert.equal(result.totals['gridfs-chunk-count-mismatch'], undefined);
});

test('a fatal database error stops reconciliation, closes its cursor and preserves the safe cause', async t => {
  const opts = fixture(t);
  let closed = false;
  opts.db.collection = () => ({ find: () => ({
    async *[Symbol.asyncIterator]() { throw Object.assign(new Error('private path'), { code: 'ENOSPC' }); },
    async close() { closed = true; },
  }) });
  const report = await auditFiles(opts);
  assert.ok(closed);
  assert.equal(report.state, 'failed');
  assert.equal(report.reason, 'ENOSPC');
  assert.equal(report.stoppedAtPhase, 'metadata');
  assert.equal(report.filesystemScanned, false);
  assert.ok(!JSON.stringify(report).includes('private path'));
});

test('deep directories and a failed handle close preserve the other checks', async t => {
  const opts = fixture(t);
  const deep = path.join(opts.roots.attachments, 'sub/'.repeat(20));
  fs.mkdirSync(deep, { recursive: true });
  fs.writeFileSync(path.join(deep, 'test.txt'), 'text');
  fs.writeFileSync(path.join(opts.roots.avatars, 'empty'), '');
  const open = fs.promises.open;
  t.mock.method(fs.promises, 'open', async (...args) => {
    const handle = await open(...args);
    if (args[0].endsWith('empty')) {
      const close = handle.close.bind(handle);
      handle.close = async () => {
        await close();
        throw Object.assign(new Error('close failed'), { code: 'EIO' });
      };
    }
    return handle;
  });
  const result = await auditFiles(opts);
  assert.equal(result.state, 'partial');
  assert.equal(result.counts.filesChecked, 2);
  assert.equal(result.totals['empty-file'], 1);
  assert.equal(result.totals['content-close-failed'], 1);
});
