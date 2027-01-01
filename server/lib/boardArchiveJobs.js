import { replayRepair } from './repairArchive';
const { failureReason } = require('./problemFailure');
import { Random } from 'meteor/random';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { saveBoard, inspectBoard, restoreBoard, restoreSteps } from './boardRestorePoint';
import { assertExportEnabled, assertImportEnabled } from '/models/lib/importExportSecurity';
import { DataHealth, release } from './dataHealthScan';
const { ensure, deleteCopies } = require('./archivedCopies');

export function jobLength(action) {
  return action === 'recover' ? 1 : action === 'backup' ? 5 : action === 'remove' ? 2 : 6 + restoreSteps;
}

export async function runBoardJob({ db, job, source, bucket, admin }) {
  const { _id, startedAt, adminId, boardId, action } = job;
  const jobs = db.collection('problemReports');
  const update = data => jobs.updateOne({ _id }, { $set: data });
  const progress = (done, total = job.total) => update({ done, total });
  const authorize = async id => {
    ensure(id === boardId);
    await admin(adminId);
    await assertExportEnabled('export', adminId);
    ensure(await DataHealth.rawCollection().findOne({ _id: 'scan', runningSince: startedAt }, { projection: { _id: 1 } }));
  };
  let directory, inspected, phase = 'authorize';
  try {
    directory = await fs.mkdtemp(path.join(os.tmpdir(), 'wekan-board-'));
    await authorize(boardId);
    if (action === 'recover') {
      phase = 'restore-records';
      await replayRepair(db, bucket, source, true, () => authorize(boardId));
      await update({ state: 'completed', done: 1 });
      return;
    }
    if (source) {
      phase = 'verify-zip';
      inspected = await inspectBoard(bucket, source, directory);
      await progress(1);
    }
    if (action === 'remove') {
      phase = 'delete-copies';
      const removed = await deleteCopies(db, inspected.index, () => authorize(boardId), progress);
      await jobs.updateOne({ _id: source._id }, { $set: { removed, removedAt: new Date() } });
    } else {
      if (source) await assertImportEnabled(adminId);
      const archiveId = Random.id();
      phase = 'create-backup';
      const saved = await saveBoard({ db, boardId, archiveId, bucket, directory, authorize,
        progress: done => progress(done + (source ? 1 : 0)) });
      // Publish the verified rollback point before changing any board data.
      await jobs.insertOne({ ...saved, _id: archiveId, state: 'ready', kind: 'board', at: new Date(),
        startedAt, adminId, username: job.username });
      if (source) {
        let done = 6;
        await progress(done);
        phase = 'restore-board';
        await restoreBoard(db, inspected, action === 'without', authorize, () => progress(++done));
      }
    }
    await update({ state: 'completed', done: job.total, total: job.total });
  } catch (error) {
    const reason = failureReason(error);
    await update({ state: 'failed', phase, reason, at: new Date() });
    console.error('[board archive]', action, phase, reason, error.stack?.split('\n')[1]);
  } finally {
    await release(startedAt);
    inspected?.index.close();
    if (directory) await fs.rm(directory, { recursive: true, force: true });
  }
}
