import { Meteor } from 'meteor/meteor';

let syncedCronConfigured = false;
let syncedCronInstance = null;

function getSyncedCronInstance() {
  if (!syncedCronInstance) {
    syncedCronInstance = require('meteor/quave:synced-cron').SyncedCron;
  }
  return syncedCronInstance;
}

export function configureSyncedCron() {
  if (syncedCronConfigured) {
    return;
  }

  const SyncedCron = getSyncedCronInstance();
  SyncedCron.config({
    log: false,
    collectionName: 'cronJobs',
    utc: false,
    collectionTTL: 172800,
    // Age alone cannot distinguish a long backup on a live replica from
    // a dead worker. Renew active records and reclaim abandoned ones below.
    cleanupBlockedJobsOnStartup: false,
  });

  syncedCronConfigured = true;
}

export function startSyncedCron() {
  configureSyncedCron();
  getSyncedCronInstance().start();
}

export const SyncedCron = new Proxy(
  {},
  {
    get(_target, prop) {
      return getSyncedCronInstance()[prop];
    },
    set(_target, prop, value) {
      getSyncedCronInstance()[prop] = value;
      return true;
    },
  },
);

// Configure before the package's startup hook creates its history collection.
// Registration alone does not start timers (quave:synced-cron's add() only
// schedules immediately once running). The removed migration bootstrap was the
// last caller of startSyncedCron, leaving backups/rules registered but idle.
configureSyncedCron();
Meteor.startup(async () => {
  if (Meteor.setInterval) {
    const beat = () => renewCronJobs(getSyncedCronInstance())
      .catch(() => console.warn('[cron] could not renew job history'));
    Meteor.setInterval(beat, 30000);
    await beat();
  }
  startSyncedCron();
  // The package makes its collection in its own startup; if it is not there
  // yet, ask again a little later rather than leave the scan in place.
  if (!(await ensureCronIndexes()) && !getSyncedCronInstance()._collection && typeof setTimeout === 'function') {
    setTimeout(() => { ensureCronIndexes(); }, 5000);
  }
});

// #6769: before running a job, synced-cron asks whether one of that name is
// still running - `{ name, finishedAt: { $exists: false } }` - every minute
// for every job on every instance. The package indexes only
// `{ intendedAt, name }` and the TTL on `startedAt`, so that question scanned
// the whole history: thousands of documents with many pods and a 48-hour TTL.
// `{ name, finishedAt }` answers it from the index.
export const CRON_RUNNING_JOB_INDEX = { name: 1, finishedAt: 1 };
export async function ensureCronIndexes() {
  try {
    const collection = getSyncedCronInstance()._collection;
    if (!collection) return false;
    const { ensureIndex } = require('/server/lib/mongoStartup');
    return await ensureIndex(collection, CRON_RUNNING_JOB_INDEX);
  } catch (error) {
    console.error('SyncedCron: could not index the running-job lookup:', error && error.message);
    return false;
  }
}

// The scheduler checks for an unfinished row before each run. A quick restart
// can miss the package's one-time startup cleanup and block the next two days.
export async function renewCronJobs(cron, now = new Date()) {
  if (!cron._collection || !cron.processId) return;
  const rows = cron._collection.rawCollection();
  const running = { finishedAt: { $exists: false } };
  await rows.updateMany({ ...running, processId: cron.processId },
    { $set: { leaseUntil: new Date(+now + 120000) } });
  await rows.updateMany({ ...running, processId: { $ne: cron.processId }, $or: [
    { leaseUntil: { $lte: now } },
    // Unmodified workers during a rolling upgrade have no heartbeat.
    { leaseUntil: { $exists: false }, startedAt: { $lt: new Date(+now - 30 * 60000) } },
  ] }, { $set: { finishedAt: now, terminatedBy: 'WORKER_INTERRUPTED' } });
}
