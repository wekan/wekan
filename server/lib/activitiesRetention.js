import { registerMaintenance } from '/server/lib/maintenance';
import Activities from '/models/activities';

const { retentionDays, cutoffDate } = require('/models/lib/retentionSettings');
const BATCH = 1000;

export async function runActivitiesRetention(now = Date.now()) {
  const cutoff = cutoffDate(retentionDays('ACTIVITIES_RETENTION_DAYS', { ACTIVITIES_RETENTION_DAYS: process.env.ACTIVITIES_RETENTION_DAYS }), now);
  if (!cutoff) return 0;
  const raw = Activities.rawCollection();
  let removed = 0;
  for (;;) {
    const ids = (await raw.find({ createdAt: { $lt: cutoff } }, { projection: { _id: 1 } }).limit(BATCH).toArray()).map(a => a._id);
    if (!ids.length) break;
    removed += ((await raw.deleteMany({ _id: { $in: ids } })) || {}).deletedCount || 0;
    if (ids.length < BATCH) break;
  }
  return removed;
}

registerMaintenance('activities-retention', '01:15', ['activities', 'attachment-retention'],
  () => runActivitiesRetention(), () =>
    retentionDays('ACTIVITIES_RETENTION_DAYS', { ACTIVITIES_RETENTION_DAYS: process.env.ACTIVITIES_RETENTION_DAYS }) > 0 ? '' : 'ACTIVITIES_RETENTION_DAYS');
