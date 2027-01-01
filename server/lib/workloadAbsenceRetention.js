import { registerMaintenance } from '/server/lib/maintenance';
import { WorkloadAbsences } from '/models/workload';

const { retentionDays, cutoffDay } = require('/models/lib/retentionSettings');

export async function runWorkloadAbsenceRetention(now = Date.now()) {
  const day = cutoffDay(retentionDays('WORKLOAD_ABSENCE_RETENTION_DAYS', { WORKLOAD_ABSENCE_RETENTION_DAYS: process.env.WORKLOAD_ABSENCE_RETENTION_DAYS }), now);
  if (!day) return 0;
  // The dates are YYYY-MM-DD strings, which compare as days.
  return ((await WorkloadAbsences.rawCollection().deleteMany({ end: { $lt: day } })) || {}).deletedCount || 0;
}

registerMaintenance('workload-absence-retention', '01:30', ['workload-title', 'attachment-retention'],
  () => runWorkloadAbsenceRetention(), () =>
    retentionDays('WORKLOAD_ABSENCE_RETENTION_DAYS', { WORKLOAD_ABSENCE_RETENTION_DAYS: process.env.WORKLOAD_ABSENCE_RETENTION_DAYS }) > 0 ? '' : 'WORKLOAD_ABSENCE_RETENTION_DAYS');
