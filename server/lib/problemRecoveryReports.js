// Use the same recovery selectors as the Problems reports. Only allowlisted
// counters, dates, status codes and pseudonymous references go into the ZIP.
import { inspectListSyncOperation } from '/server/lib/listSyncApplication';
const { activityNotificationReport } = require('./activityNotificationReport');
const { emailOutboxCsvRows } = require('./emailOutboxReport');
const { interruptedRunCsvRows } = require('./importRuns');
const { stuckOperationsCsvRows } = require('./listSyncStuck');
const { syncRuleEmailCsvRows } = require('./syncRuleEmailReport');
const { legacyRuleEmailCsvRows } = require('./syncRuleEmailLegacy');

export function recoverySources(db, limit) {
  const collection = name => db.collection(name);
  return {
    'activity-notifications': async () => (await activityNotificationReport({
      intents: collection('activityNotificationIntents'), activities: collection('activities'),
      plans: collection('activityNotificationPlans'), leases: collection('activityNotificationLeases'),
      controls: collection('activityNotificationControls'), pageSize: limit,
    }, { page: 1 })).rows,
    email: () => emailOutboxCsvRows({
      jobs: collection('notificationEmailJobs'), controls: collection('notificationEmailControls'),
      users: collection('users'),
    }, limit),
    'interrupted-imports': () => interruptedRunCsvRows({ db, limit }),
    'stuck-list-sync': () => stuckOperationsCsvRows({
      operations: collection('listSyncOperations'), discards: collection('listSyncOperationDiscards'),
      inspect: inspectListSyncOperation, limit,
    }),
    'sync-rule-email': () => syncRuleEmailCsvRows(collection('listSyncRuleEmailAttempts'), limit),
    'legacy-email': () => legacyRuleEmailCsvRows({
      commands: collection('listSyncRuleEmailCommands'), plans: collection('listSyncRulePlans'),
      attempts: collection('listSyncRuleEmailAttempts'),
    }, limit),
    'sync-runs': () => collection('listSyncRunReports').find({}, {
      projection: { boardId: 1, listId: 1, status: 1, startedAt: 1, finishedAt: 1 },
      sort: { startedAt: -1 }, limit,
    }),
    events: () => collection('recoveryEvents').find({}, {
      projection: { createdAt: 1, done: 1, severity: 1, deletedData: 1 }, sort: { createdAt: -1 }, limit,
    }),
  };
}
