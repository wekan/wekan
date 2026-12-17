// CSV exports for access reviews and incidents (WP-10, the datasets in
// models/lib/adminCsvExport.js):
//
//   GET /api/admin/export/<dataset>.csv with an Authorization: Bearer header
//
// A site administrator only; every download, refused ones included, is in
// Admin Panel / People / Audit log as exportAdminCsv. The rows are streamed
// from a cursor - the whole list, not the page on screen - up to MAX_ROWS.
import { WebApp } from 'meteor/webapp';
import { MongoInternals } from 'meteor/mongo';
import { recordAdminRouteAction } from '/server/lib/adminRouteAudit';
import { latestFileStatusAudit } from '/server/methods/fileStatusAudit';
import { instrumentationSnapshot } from '/server/methods/instrumentationReport';
import { latestDataHealthCounts } from '/server/lib/dataHealthScan';
import { getProblemsOverview } from '/server/lib/systemStatus';
import { getRawDb } from '/server/lib/mongoStartup';
import { latestHistoryIntegrityScan } from '/server/lib/historyIntegrityScan';
import { attachmentDisposition } from '/models/lib/exportFilename';
import { inspectListSyncOperation } from '/server/lib/listSyncApplication';
import { readComplianceChecks } from '/server/methods/complianceChecks';
import { getCurrentCpu } from '/server/lib/cpuMonitor';
import { getCurrentDisks } from '/server/lib/diskMonitor';
import { getCurrentMemory } from '/server/lib/ramMonitor';

const { sendJsonResult, safeRoute } = require('/server/apiMiddleware');
const { resolveClientKey } = require('/server/lib/loginAttemptThrottle');
const { REASONS, sourceFor, summarize: summarizeLoginRefusals } = require('/models/lib/loginRefusals');
const { isSiteAdmin } = require('/models/lib/tenantAdmin');
const { recentSyncRunSelector } = require('/server/lib/syncRunReportPage');
const { memberRoleOf } = require('/models/lib/boardRoleCapabilities');
const { dataHealthDetailRows } = require('/models/lib/dataHealth');
const { activityNotificationReport } = require('/server/lib/activityNotificationReport');
const { emailOutboxCsvRows } = require('/server/lib/emailOutboxReport');
const { interruptedRunCsvRows } = require('/server/lib/importRuns');
const { stuckOperationsCsvRows } = require('/server/lib/listSyncStuck');
const { syncRuleEmailCsvRows } = require('/server/lib/syncRuleEmailReport');
const { legacyRuleEmailCsvRows } = require('/server/lib/syncRuleEmailLegacy');
const { MAX_ROWS, fileStatusCsvRows, instrumentationCsvRows, dataset, headerLine, rowLine, memberRows, filename } = require('/models/lib/adminCsvExport');

const collection = name => MongoInternals.defaultRemoteCollectionDriver().mongo.db.collection(name);

// Admin Panel can turn all export off (CrossBoardExportBleed); these lists
// are exports too, so the switch applies to them as well.
WebApp.handlers.get('/api/admin/export/:file', safeRoute(async function (req, res) {
  if (await require('/models/lib/importExportSecurity').refuseDisabledExport(res)) return;
  const match = /^([a-z-]+)\.csv$/.exec(String(req.params.file || ''));
  const spec = match ? dataset(match[1]) : null;
  if (!spec) {
    sendJsonResult(res, { code: 404, data: { error: 'not-found' } });
    return;
  }
  const token = /^Bearer ([^\s]+)$/i.exec(req.headers.authorization || '')?.[1];
  const user = token && String(token).length <= 10000
    ? await require('/server/lib/activeUser').activeUserByToken(token, 'export', req) : null;
  const ip = resolveClientKey({ headers: req.headers, socketAddress: req.socket && req.socket.remoteAddress,
    forwardedCount: process.env.HTTP_FORWARDED_COUNT }) || '';
  if (!user || !isSiteAdmin(user)) {
    if (user) await recordAdminRouteAction(user, 'exportAdminCsv', [match[1]], ip, new Error('not-authorized'));
    sendJsonResult(res, { code: user ? 403 : 401, data: { error: 'not-authorized' } });
    return;
  }
  await recordAdminRouteAction(user, 'exportAdminCsv', [match[1]], ip);

  let reportRows;
  if (match[1] === 'cpu-current') {
    reportRows = [{ ...getCurrentCpu(), exportedAt: new Date() }];
  } else if (match[1] === 'ram-current') {
    reportRows = [{ ...getCurrentMemory(), exportedAt: new Date() }];
  } else if (match[1] === 'disk-current') {
    const exportedAt = new Date();
    reportRows = getCurrentDisks().disks.map(disk => ({ ...disk, exportedAt }));
  } else if (match[1] === 'compliance') {
    reportRows = await readComplianceChecks();
  } else if (match[1] === 'problems-summary') {
    const overview = await getProblemsOverview();
    reportRows = [
      ...overview.inProgress.map(item => ({ section: 'in progress', id: item.kind })),
      ...overview.problems.map(({ id, count, severity }) => ({ section: 'problems', id, count, severity })),
    ];
  } else if (spec.groupByKind) {
    const kind = spec.stream === 'speed' ? { $cond: [{ $eq: ['$bleed', 'SlowBleed'] }, 'SlowRequest', '$bleed'] } : '$bleed';
    reportRows = await collection('eventlog').aggregate([
      { $match: { stream: spec.stream } },
      { $group: {
        _id: { kind, category: '$category', severity: '$severity' },
        groups: { $sum: 1 },
        events: { $sum: { $ifNull: ['$count', 1] } },
        firstAt: { $min: { $ifNull: ['$firstAt', '$at'] } },
        at: { $max: '$at' },
      } },
      { $sort: { events: -1, '_id.kind': 1, '_id.category': 1, '_id.severity': 1 } },
      { $limit: MAX_ROWS },
    ]).toArray();
  } else if (match[1] === 'api-usage') {
    reportRows = await collection('eventlog').aggregate([
      { $match: { stream: 'api', api: { $type: 'string', $ne: '' } } },
      { $group: {
        _id: '$api',
        calls: { $sum: { $ifNull: ['$count', 0] } },
        firstAt: { $min: { $ifNull: ['$firstAt', '$at'] } },
        at: { $max: '$at' },
      } },
      { $sort: { calls: -1, _id: 1 } },
      { $limit: MAX_ROWS },
    ]).toArray();
  } else if (match[1] === 'login-refusals') {
    const rows = await collection('eventlog').aggregate([
      { $match: { stream: 'security', source: { $in: Object.keys(REASONS).map(sourceFor) } } },
      { $group: {
        _id: '$source',
        count: { $sum: { $cond: [{ $eq: [{ $ifNull: ['$count', 0] }, 0] }, 1, '$count'] } },
        firstAt: { $min: { $ifNull: ['$firstAt', '$at'] } },
        at: { $max: '$at' },
      } },
    ]).toArray();
    reportRows = summarizeLoginRefusals(rows.map(row => ({ ...row, source: row._id })));
  } else if (match[1] === 'data-health') {
    reportRows = await latestDataHealthCounts();
  } else if (match[1] === 'password-length') {
    reportRows = await collection('shortPasswordLogins').aggregate([
      { $match: { $or: [{ fixedAt: null }, { fixedAt: { $type: 'date' } }] } },
      { $group: {
        _id: { $cond: [{ $eq: [{ $ifNull: ['$fixedAt', null] }, null] }, 'short', 'fixed'] },
        accounts: { $sum: 1 },
        logins: { $sum: { $ifNull: ['$count', 0] } },
        firstAt: { $min: '$firstAt' },
        lastAt: { $max: '$at' },
      } },
      { $sort: { _id: 1 } },
    ]).toArray();
  } else if (match[1] === 'file-status-audit') {
    reportRows = fileStatusCsvRows(latestFileStatusAudit());
  } else if (match[1] === 'instrumentation') {
    reportRows = instrumentationCsvRows(instrumentationSnapshot());
  } else if (match[1] === 'history-integrity') {
    const result = await latestHistoryIntegrityScan();
    reportRows = result ? [result] : [];
  } else if (spec.stream) {
    reportRows = await collection('eventlog').aggregate([
      { $match: { stream: spec.stream } },
      { $group: { _id: '$severity', groups: { $sum: 1 }, events: { $sum: { $ifNull: ['$count', 1] } } } },
      { $sort: { _id: 1 } },
    ]).toArray();
  }

  res.setHeader('Content-Type', 'text/csv; charset=utf-8');
  res.setHeader('Content-Disposition', attachmentDisposition(filename(match[1])));
  res.setHeader('Cache-Control', 'no-store');
  // A byte-order mark, so a spreadsheet reads the file as UTF-8.
  res.write(`\uFEFF${headerLine(spec)}`);
  if (spec.dataHealthCheck) {
    let remaining = MAX_ROWS;
    for await (const finding of dataHealthDetailRows(getRawDb(), spec.dataHealthCheck, 0, MAX_ROWS, MAX_ROWS)) {
      const rows = finding.cards || [finding];
      for (const row of rows) {
        const record = finding.cards ? { ...finding, card: row } : row;
        if (!res.write(rowLine(spec, record))) await new Promise(resolve => res.once('drain', resolve));
        if (--remaining === 0) break;
      }
      if (remaining === 0) break;
    }
    res.end();
    return;
  }
  if (match[1] === 'activity-notification-recovery') {
    const pageSize = 100;
    const report = {
      intents: collection('activityNotificationIntents'), activities: collection('activities'),
      plans: collection('activityNotificationPlans'), leases: collection('activityNotificationLeases'),
      controls: collection('activityNotificationControls'), pageSize,
    };
    let remaining = MAX_ROWS;
    for (let page = 1; remaining > 0; page += 1) {
      const result = await activityNotificationReport(report, { page });
      if (result.page !== page) break;
      for (const row of result.rows.slice(0, remaining)) {
        if (!res.write(rowLine(spec, row))) await new Promise(resolve => res.once('drain', resolve));
        remaining -= 1;
      }
      if (page * pageSize >= result.total) break;
    }
    res.end();
    return;
  }
  if (match[1] === 'email-recovery') {
    const report = { jobs: collection('notificationEmailJobs'), controls: collection('notificationEmailControls'),
      users: collection('users') };
    for await (const row of emailOutboxCsvRows(report, MAX_ROWS)) {
      if (!res.write(rowLine(spec, row))) await new Promise(resolve => res.once('drain', resolve));
    }
    res.end();
    return;
  }
  if (match[1] === 'interrupted-imports') {
    for await (const row of interruptedRunCsvRows({ db: getRawDb(), limit: MAX_ROWS })) {
      if (!res.write(rowLine(spec, row))) await new Promise(resolve => res.once('drain', resolve));
    }
    res.end();
    return;
  }
  if (match[1] === 'stuck-list-sync') {
    const report = { operations: collection('listSyncOperations'), discards: collection('listSyncOperationDiscards'),
      inspect: inspectListSyncOperation, limit: MAX_ROWS };
    for await (const row of stuckOperationsCsvRows(report)) {
      if (!res.write(rowLine(spec, row))) await new Promise(resolve => res.once('drain', resolve));
    }
    res.end();
    return;
  }
  if (match[1] === 'sync-rule-email-attempts') {
    for await (const row of syncRuleEmailCsvRows(collection('listSyncRuleEmailAttempts'), MAX_ROWS)) {
      if (!res.write(rowLine(spec, row))) await new Promise(resolve => res.once('drain', resolve));
    }
    res.end();
    return;
  }
  if (match[1] === 'sync-rule-email-legacy') {
    const report = { commands: collection('listSyncRuleEmailCommands'), plans: collection('listSyncRulePlans'),
      attempts: collection('listSyncRuleEmailAttempts') };
    for await (const row of legacyRuleEmailCsvRows(report)) {
      if (!res.write(rowLine(spec, row))) await new Promise(resolve => res.once('drain', resolve));
    }
    res.end();
    return;
  }
  if (reportRows) {
    for (const row of reportRows) res.write(rowLine(spec, row));
    res.end();
    return;
  }
  const query = match[1] === 'sync-run-reports' ? recentSyncRunSelector() : spec.query || {};
  const cursor = collection(spec.collection)
    .find(query, { projection: spec.fields, sort: spec.sort })
    .limit(MAX_ROWS);
  let usernames = null;
  if (spec.perMember) {
    usernames = new Map();
    for await (const u of collection('users').find({}, { projection: { username: 1 } })) usernames.set(u._id, u.username);
  }
  for await (const doc of cursor) {
    const rows = spec.perMember ? memberRows(doc, usernames, memberRoleOf) : [doc];
    for (const row of rows) {
      if (!res.write(rowLine(spec, row))) await new Promise(resolve => res.once('drain', resolve));
    }
  }
  res.end();
}));
