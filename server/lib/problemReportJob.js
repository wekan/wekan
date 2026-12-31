'use strict';

const { randomUUID } = require('node:crypto');
const { Readable } = require('node:stream');
const { pipeline } = require('node:stream/promises');
const { append } = require('./fullBackup');
const { failureReason } = require('./problemFailure');

const leaseMs = 90000;
const deadline = () => new Date(Date.now() + leaseMs);

// The scan lock excludes other scans and board operations even during a long
// outage. A new worker replaces runningSince, fencing the old worker's writes.
function reportLock(scan, reportId, runningSince) {
  const selector = { _id: 'scan', runningSince, reportId };
  async function renew() {
    const saved = await scan.updateOne(selector, { $set: { reportUntil: deadline() } });
    if (!saved.matchedCount) throw new Error('lost-claim');
  }
  return {
    selector, renew,
    release: () => scan.updateOne(selector, { $set: { runningSince: null },
      $unset: { reportId: '', reportUntil: '' } }),
  };
}

async function recoverReport(scan, launch, now = new Date()) {
  const old = await scan.findOne({ _id: 'scan', reportUntil: { $lte: now } },
    { projection: { reportId: 1, runningSince: 1 } });
  if (!old?.reportId) return;
  const taken = await scan.updateOne({ _id: 'scan', reportId: old.reportId, runningSince: old.runningSince,
    reportUntil: { $lte: now } }, { $set: { runningSince: now, reportUntil: deadline() } });
  if (taken.matchedCount) await launch(old.reportId, now);
}

// Keep only the allowlisted scan summaries and repair outcomes in the job.
// Large report entries are streamed to private GridFS objects. Their IDs never
// appear in the manifest or in the admin methods' projection.
async function saveStep(step, bucket, reserve) {
  const part = { name: step.name, failed: false };
  let result;
  function fail(error) {
    part.failed = true;
    part.reason = failureReason(error);
    result = { state: 'failed', phase: step.name, reason: part.reason };
  }
  if (!step.stream) {
    try { result = await step.run(); } catch (error) {
      if (error?.message === 'lost-claim') throw error;
      fail(error);
    }
  }
  if (['data-health', 'overview', 'after/data-health'].includes(step.name) || step.name.startsWith('repair/')) {
    part.json = JSON.stringify(result, null, 2);
  } else {
    part.file = randomUUID();
    await reserve(part.file);
    const input = step.stream ? step.stream(fail) : [JSON.stringify(result, null, 2)];
    await pipeline(Readable.from(input), bucket.openUploadStreamWithId(part.file, 'report-part'));
  }
  if (result?.state !== undefined) part.state = result.state;
  if (result?.skipped !== undefined) part.skipped = result.skipped;
  return part;
}

async function writeZip(job, parts, bucket, archive, file, renew) {
  const writing = pipeline(archive, bucket.openUploadStreamWithId(file, job.filename));
  const manifest = [];
  async function entries() {
    for (const { json, file: id, ...entry } of parts) {
      await renew();
      const name = entry.name + '.json';
      if (id) await append(archive, name, bucket.openDownloadStream(id));
      else archive.append(json, { name });
      manifest.push(entry);
    }
    archive.append(JSON.stringify({ kind: job.kind, startedAt: job.startedAt, finishedAt: new Date(),
      confirmed: job.confirmed, failures: manifest.filter(m => m.failed).length, reports: manifest },
    null, 2), { name: 'manifest.json' });
    await archive.finalize();
  }
  try {
    await Promise.all([entries(), writing]);
  } finally {
    archive.destroy();
  }
}

async function runReport({ job, jobs, lock, bucket, makeSteps, createArchive, authorize }) {
  const owner = { _id: job._id, state: 'running', worker: job.worker };
  const parts = job.parts || [];
  let phase = 'create-zip';
  let pending = job.pending;
  async function save(change) {
    await lock.renew();
    if (!(await jobs.updateOne(owner, change)).matchedCount) throw new Error('lost-claim');
  }
  async function reserve(id) {
    await save({ $set: { pending: id } });
    pending = id;
  }
  let outcome;
  try {
    await authorize();
    if (pending) await bucket.delete(pending).catch(() => {});
    const steps = makeSteps(parts);
    const byName = new Map(steps.map(step => [step.name, step]));
    // Never extend a past confirmation to new repairs introduced by an upgrade.
    for (const name of job.plan.slice(parts.length)) {
      phase = name;
      await lock.renew();
      if (name.startsWith('repair/')) await authorize();
      const step = byName.get(name);
      if (!step) throw new Error('archive-changed');
      const part = await saveStep(step, bucket, reserve);
      await save({ $push: { parts: part }, $unset: { pending: '' },
        $inc: { done: 1, failures: part.failed ? 1 : 0 } });
      parts.push(part);
      pending = null;
    }
    phase = 'save-zip';
    await reserve(randomUUID());
    await writeZip(job, parts, bucket, createArchive(), pending, lock.renew);
    const failure = parts.find(p => p.failed);
    const after = parts.find(p => p.name === 'after/data-health' && !p.failed);
    outcome = { state: 'ready', archiveId: pending,
      ...(after && { remaining: JSON.parse(after.json).checks.reduce((sum, check) => sum + check.count, 0) }),
      ...(failure && { phase: failure.name, reason: failure.reason }) };
  } catch (error) {
    if (error?.message === 'lost-claim') return;
    outcome = { state: 'failed', phase, reason: failureReason(error) };
  }
  // Keep the cleanup list until the temporary objects have been removed.
  // Recovery can finish this even if the process exits just after publishing.
  const cleanup = parts.filter(part => part.file).map(part => part.file);
  if (pending && !outcome.archiveId) cleanup.push(pending);
  await save({ $set: { ...outcome, at: new Date(), cleanup },
    $unset: { parts: '', pending: '', aliasKey: '', worker: '', plan: '' } });
  await finishReport(jobs, bucket, lock, job._id, cleanup);
}

async function finishReport(jobs, bucket, lock, id, files) {
  for (const file of files) {
    await lock.renew();
    await bucket.delete(file).catch(() => {});
  }
  await jobs.updateOne({ _id: id, state: { $in: ['ready', 'failed'] } }, { $unset: { cleanup: '' } });
  await lock.release();
}

module.exports = { deadline, leaseMs, reportLock, recoverReport, runReport, finishReport };
