'use strict';

// CSV exports for access reviews and incidents (docs/Compliance/README.md
// WP-10; [ISO27001] A.5.18 access rights review, [SOC2] CC6.2/CC6.3, [HIPAA]
// § 164.308(a)(4) and § 164.312(b), [NIS2] Art. 21(2)(i)): the whole of a
// list an administrator otherwise reads ten rows at a time, as one file a
// spreadsheet or a SIEM opens.
//
//   people       Admin Panel / People: every account
//   boards       Admin Panel / Problems / Boards: every board
//   board-roles  one row per board member and role - who can do what where,
//                the access review itself
//   security     Admin Panel / Problems / Security: every summarised problem
//   audit        Admin Panel / People / Audit log: every administrator action
//   data-access  its Data access tab: who downloaded what (WP-11)
//
// Served by server/routes/adminCsvExport.js to a site administrator only, and
// each download is in the Audit log. A dataset names the fields it reads, so
// the database never hands the route more than those: no password hash, login
// token, two-factor secret or API key can reach a file (tests/adminCsvExport
// .test.cjs pins that).
//
// Pure: no Meteor.

const { brokenCardsSelector } = require('./brokenCardsRepair');
const { effectiveStatus } = require('./backupRuns');
const { cleanFileName } = require('../../imports/lib/fileNameDisplay');
const { ruleActionIds, ruleTriggerIds } = require('./ruleParts');

const MAX_ROWS = 200000;

// RFC 4180: a cell with a comma, a quote or a line break is quoted, quotes
// doubled. And a cell a spreadsheet would run as a formula (=, +, -, @, tab,
// carriage return first - CSV injection, CWE-1236) gets a leading apostrophe,
// so a username like "=HYPERLINK(...)" is shown, never run.
function csvCell(value) {
  if (value === undefined || value === null) return '';
  let s = value instanceof Date ? value.toISOString() : String(value);
  if (/^[=+\-@\t\r]/.test(s)) s = `'${s}`;
  return /[",\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

function csvLine(cells) {
  return `${cells.map(csvCell).join(',')}\r\n`;
}

const yesNo = v => (v === true ? 'yes' : 'no');
const firstEmail = u => (Array.isArray(u.emails) && u.emails[0] && u.emails[0].address) || '';

const PROBLEM_COUNT_STREAMS = ['speed', 'tests', 'cpu', 'ram', 'disk', 'database', 'integrity', 'mail', 'api'];
const problemCountDatasets = Object.fromEntries(PROBLEM_COUNT_STREAMS.map(stream => [`problems-${stream}`, {
  stream,
  columns: [
    ['severity', r => r._id || ''],
    ['groups', r => r.groups],
    ['events', r => r.events],
  ],
}]));

const problemKindColumns = [
  ['kind', r => r._id.kind],
  ['category', r => r._id.category],
  ['severity', r => r._id.severity],
  ['groups', r => r.groups],
  ['events', r => r.events],
  ['first at', r => r.firstAt],
  ['last at', r => r.at],
];
const problemKindDatasets = Object.fromEntries(['security', ...PROBLEM_COUNT_STREAMS.filter(stream => stream !== 'api')]
  .map(stream => [`${stream}-events`, { stream, groupByKind: true, columns: problemKindColumns }]));

function instrumentationCsvRows(snapshot) {
  const time = { startedAt: new Date(snapshot.startedAt), asOf: new Date(snapshot.asOf) };
  return [
    { ...time, kind: 'DDP', ...snapshot.connections },
    ...snapshot.operations.map(row => ({
      ...time, ...row, lastAt: row.lastAt == null ? undefined : new Date(row.lastAt),
    })),
  ];
}

function fileStatusCsvRows(report) {
  if (!report) return [];
  const info = { id: report.id, startedAt: report.startedAt, finishedAt: report.finishedAt,
    mode: report.mode, state: report.state, phase: report.phase, filesystemScanned: report.filesystemScanned };
  return [
    { ...info, category: 'scan' },
    ...Object.entries(report.counts || {}).map(([metric, count]) => ({ ...info, category: 'coverage', metric, count })),
    ...Object.entries(report.totals || {}).map(([metric, count]) => ({ ...info, category: 'finding', metric, count })),
  ];
}

const { addressValue, locationText } = require('./addressReportColumns');

const { orphanLabels } = require('./dataHealthDetails');
const orphanColumns = [
  ['check id', r => r.id],
  ['record id', r => r.recordId],
  ['card id', r => r.cardId],
  ['board id', r => r.boardId],
  ['expected board id', r => r.expectedBoardId],
];

const referenceColumns = [
  ['check id', r => r.id], ['record id', r => r.recordId], ['card id', r => r.cardId],
  ['board id', r => r.boardId], ['target type', r => r.targetType], ['target id', r => r.targetId],
  ['expected card id', r => r.expectedCardId],
];

const DATASETS = Object.freeze({
  ...problemCountDatasets,
  ...problemKindDatasets,
  'cpu-current': {
    columns: [
      ['exported at', r => r.exportedAt], ['CPU percent', r => r.percent], ['cores', r => r.cores],
      ['load 1 minute', r => r.loadAverage?.[0]], ['load 5 minutes', r => r.loadAverage?.[1]],
      ['load 15 minutes', r => r.loadAverage?.[2]], ['high', r => yesNo(r.high)],
      ['minimum percent', r => r.statistics?.minimum], ['average percent', r => r.statistics?.average],
      ['maximum percent', r => r.statistics?.maximum], ['samples', r => r.statistics?.samples],
    ],
  },
  'ram-current': {
    columns: [
      ['exported at', r => r.exportedAt], ['RAM percent', r => r.ramPct], ['RAM used bytes', r => r.ramUsed],
      ['RAM total bytes', r => r.ramTotal], ['swap percent', r => r.swapPct], ['swap used bytes', r => r.swapUsed],
      ['swap total bytes', r => r.swapTotal], ['high', r => yesNo(r.high)],
    ],
  },
  'disk-current': {
    columns: [
      ['exported at', r => r.exportedAt], ['path', r => r.path], ['roles', r => r.roles?.join(' ')],
      ['used percent', r => r.usedPct], ['available bytes', r => r.available], ['total bytes', r => r.total],
      ['high', r => yesNo(r.high)],
    ],
  },
  'file-status-audit': {
    columns: [
      ['scan id', r => r.id],
      ['started at', r => r.startedAt],
      ['finished at', r => r.finishedAt],
      ['mode', r => r.mode],
      ['state', r => r.state],
      ['phase', r => r.phase],
      ['filesystem scanned', r => typeof r.filesystemScanned === 'boolean' ? yesNo(r.filesystemScanned) : ''],
      ['category', r => r.category],
      ['metric', r => r.metric],
      ['count', r => r.count],
    ],
  },
  instrumentation: {
    columns: [
      ['started at', r => r.startedAt],
      ['as of', r => r.asOf],
      ['kind', r => r.kind],
      ['operation', r => r.name],
      ['calls', r => r.calls],
      ['completed', r => r.completed],
      ['errors', r => r.errors],
      ['average ms', r => r.averageMs],
      ['max ms', r => r.maxMs],
      ['last at', r => r.lastAt],
      ['connections opened', r => r.opened],
      ['connections closed', r => r.closed],
      ['connections active', r => r.active],
    ],
  },
  'password-length': {
    columns: [
      ['status', r => r._id],
      ['accounts', r => r.accounts],
      ['logins', r => r.logins],
      ['first observed at', r => r.firstAt],
      ['last observed at', r => r.lastAt],
    ],
  },
  'api-usage-details': {
    collection: 'eventlog',
    query: { stream: 'api', api: { $type: 'string', $ne: '' } },
    fields: { username: 1, api: 1, count: 1, firstAt: 1, at: 1, ip: 1, ipv4: 1, ipv6: 1,
      location: 1, locationLabel: 1, ipv4Location: 1, ipv6Location: 1, city: 1 },
    sort: { count: -1, at: -1, _id: 1 },
    columns: [
      ['username', r => r.username],
      ['endpoint', r => r.api],
      ['calls', r => r.count || 0],
      ['first called at', r => r.firstAt],
      ['last called at', r => r.at],
      ['IPv4', r => addressValue(r, 'ipv4')],
      ['IPv4 location', r => locationText(r, 'ipv4')],
      ['IPv6', r => addressValue(r, 'ipv6')],
      ['IPv6 location', r => locationText(r, 'ipv6')],
    ],
  },
  'api-usage': {
    columns: [
      ['endpoint', r => r._id],
      ['calls', r => r.calls],
      ['first called at', r => r.firstAt],
      ['last called at', r => r.at],
    ],
  },
  'backup-runs': {
    collection: 'backupRuns',
    fields: { startedAt: 1, finishedAt: 1, trigger: 1, orgId: 1, storage: 1, status: 1, size: 1, durationMs: 1 },
    sort: { startedAt: -1, _id: 1 },
    columns: [
      ['run id', r => r._id],
      ['started at', r => r.startedAt],
      ['finished at', r => r.finishedAt],
      ['trigger', r => r.trigger],
      ['organization id', r => r.orgId],
      ['storage', r => r.storage],
      ['status', r => effectiveStatus(r)],
      ['size in bytes', r => r.size],
      ['duration ms', r => r.durationMs],
    ],
  },
  'login-refusals': {
    columns: [
      ['reason', r => r.reason],
      ['refusals', r => r.count],
      ['first at', r => r.firstAt],
      ['last at', r => r.at],
    ],
  },
  'data-health': {
    columns: [
      ['scan at', r => r.at],
      ['duration ms', r => r.durationMs],
      ['check id', r => r.id],
      ['findings', r => r.count],
    ],
  },
  'data-health-board-no-admin': {
    dataHealthCheck: 'board-no-admin',
    columns: [
      ['board id', r => r.boardId],
      ['board title', r => r.title],
    ],
  },
  'data-health-card-duplicate-number': {
    dataHealthCheck: 'card-duplicate-number',
    columns: [
      ['board id', r => r.boardId],
      ['board title', r => r.title],
      ['card number', r => r.number],
      ['card id', r => r.card._id],
      ['card title', r => r.card.title],
    ],
  },
  ...Object.fromEntries(Object.keys(orphanLabels).map(id => [
    `data-health-${id}`, { dataHealthCheck: id, columns: orphanColumns },
  ])),
  'data-health-orphan-records': {
    dataHealthCheck: 'orphan-records',
    columns: orphanColumns,
  },
  'data-health-card-link-gone': { dataHealthCheck: 'card-link-gone', columns: referenceColumns },
  'data-health-broken-references': {
    dataHealthCheck: 'broken-references',
    columns: referenceColumns,
  },
  'data-health-card-placement': {
    dataHealthCheck: 'card-placement',
    columns: [
      ['check id', r => r.id], ['card id', r => r.cardId], ['board id', r => r.boardId],
      ['list id', r => r.listId], ['swimlane id', r => r.swimlaneId],
      ['container board id', r => r.containerBoardId],
    ],
  },
  'data-health-board-membership': {
    dataHealthCheck: 'board-membership',
    columns: [
      ['check id', r => r.id], ['board id', r => r.boardId], ['user id', r => r.userId],
      ['membership entries', r => r.count], ['active entries', r => r.active], ['active admin entries', r => r.activeAdmins],
    ],
  },
  'data-health-custom-fields': {
    dataHealthCheck: 'custom-fields',
    columns: [
      ['check id', r => r.id], ['field id', r => r.fieldId], ['board id', r => r.boardId], ['card id', r => r.cardId],
    ],
  },
  'data-health-board-structure': {
    dataHealthCheck: 'board-structure',
    columns: [
      ['check id', r => r.id], ['record type', r => r.type], ['record id', r => r.recordId],
      ['board id', r => r.boardId], ['swimlane id', r => r.swimlaneId], ['swimlane board id', r => r.containerBoardId],
    ],
  },
  'data-health-duplicate-email': {
    dataHealthCheck: 'duplicate-email',
    columns: [['user id', r => r.userId], ['other user id', r => r.otherUserId]],
  },
  offices: {
    collection: 'loginAddresses',
    fields: { address: 1, ipv4: 1, ipv6: 1, locationLabel: 1, 'location.country': 1,
      count: 1, firstAt: 1, at: 1, 'users.entries': 1, 'users.overflow': 1 },
    sort: { at: -1, _id: 1 },
    columns: [
      ['address', r => r.address],
      ['IPv4', r => r.ipv4],
      ['IPv6', r => r.ipv6],
      ['location', r => r.locationLabel],
      ['country', r => r.location?.country],
      ['recorded accounts', r => Object.keys(r.users?.entries || {}).length],
      ['other logins', r => r.users?.overflow || 0],
      ['logins', r => r.count || 0],
      ['first at', r => r.firstAt],
      ['last at', r => r.at],
    ],
  },
  impersonation: {
    collection: 'impersonatedUsers',
    fields: { createdAt: 1, adminId: 1, userId: 1, boardId: 1, attachmentId: 1, reason: 1 },
    sort: { createdAt: -1, _id: -1 },
    columns: [
      ['event id', r => r._id],
      ['created at', r => r.createdAt],
      ['administrator id', r => r.adminId],
      ['user id', r => r.userId],
      ['board id', r => r.boardId],
      ['attachment id', r => r.attachmentId],
      ['reason', r => r.reason],
    ],
  },
  webhooks: {
    collection: 'integrations',
    fields: { boardId: 1, userId: 1, title: 1, type: 1, enabled: 1, activities: 1, createdAt: 1 },
    sort: { createdAt: -1, _id: 1 },
    columns: [
      ['webhook id', r => r._id],
      ['title', r => r.title],
      ['board id', r => r.boardId],
      ['owner id', r => r.userId],
      ['type', r => r.type || 'outgoing-webhooks'],
      ['enabled', r => yesNo(r.enabled !== false)],
      ['activities', r => Array.isArray(r.activities) ? r.activities.join(' ') : ''],
      ['created at', r => r.createdAt],
    ],
  },
  cards: {
    collection: 'cards',
    fields: { title: 1, boardId: 1, listId: 1, swimlaneId: 1, members: 1, assignees: 1 },
    sort: { boardId: 1, createdAt: -1, _id: 1 },
    columns: [
      ['card id', r => r._id],
      ['title', r => r.title],
      ['board id', r => r.boardId],
      ['list id', r => r.listId],
      ['swimlane id', r => r.swimlaneId],
      ['member ids', r => Array.isArray(r.members) ? r.members.join(' ') : ''],
      ['assignee ids', r => Array.isArray(r.assignees) ? r.assignees.join(' ') : ''],
    ],
  },
  files: {
    collection: 'attachments',
    fields: { name: 1, size: 1, type: 1, 'meta.boardId': 1, 'meta.cardId': 1 },
    sort: { name: 1, _id: 1 },
    columns: [
      ['attachment id', r => r._id],
      ['filename', r => cleanFileName(r.name)],
      ['size in bytes', r => r.size],
      ['MIME type', r => r.type],
      ['board id', r => r.meta?.boardId],
      ['card id', r => r.meta?.cardId],
    ],
  },
  rules: {
    collection: 'rules',
    fields: { title: 1, boardId: 1, triggerId: 1, actionId: 1, extraTriggerIds: 1, extraActionIds: 1 },
    sort: { boardId: 1, _id: 1 },
    columns: [
      ['rule id', r => r._id],
      ['title', r => r.title],
      ['board id', r => r.boardId],
      ['trigger ids', r => ruleTriggerIds(r).join(' ')],
      ['action ids', r => ruleActionIds(r).join(' ')],
    ],
  },
  'broken-cards': {
    collection: 'cards',
    query: brokenCardsSelector(),
    fields: { title: 1, type: 1, boardId: 1, listId: 1, swimlaneId: 1, createdAt: 1 },
    sort: { boardId: 1, createdAt: -1, _id: 1 },
    columns: [
      ['card id', r => r._id],
      ['title', r => r.title],
      ['board id', r => r.boardId],
      ['list id', r => r.listId],
      ['swimlane id', r => r.swimlaneId],
      ['type', r => r.type],
      ['created at', r => r.createdAt],
    ],
  },
  'recovery-events': {
    collection: 'recoveryEvents',
    fields: { createdAt: 1, type: 1, db: 1, severity: 1, source: 1, done: 1, deletedData: 1, boardIds: 1 },
    sort: { createdAt: -1, _id: -1 },
    columns: [
      ['event id', r => r._id],
      ['created at', r => r.createdAt],
      ['type', r => r.type],
      ['database', r => r.db],
      ['severity', r => r.severity],
      ['source', r => r.source],
      ['done', r => typeof r.done === 'boolean' ? yesNo(r.done) : ''],
      ['deleted data', r => typeof r.deletedData === 'boolean' ? yesNo(r.deletedData) : ''],
      ['board ids', r => Array.isArray(r.boardIds) ? r.boardIds.join(' ') : ''],
    ],
  },
  'sync-run-reports': {
    collection: 'listSyncRunReports',
    fields: { boardId: 1, listId: 1, startedAt: 1, finishedAt: 1, status: 1,
      created: 1, updated: 1, archived: 1, timeEntriesUpdated: 1 },
    sort: { startedAt: -1, _id: -1 },
    columns: [
      ['run id', r => r._id],
      ['board id', r => r.boardId],
      ['list id', r => r.listId],
      ['started at', r => r.startedAt],
      ['finished at', r => r.finishedAt],
      ['status', r => r.status],
      ['created', r => r.created],
      ['updated', r => r.updated],
      ['archived', r => r.archived],
      ['cards with updated time entries', r => r.timeEntriesUpdated],
    ],
  },
  'activity-notification-recovery': {
    columns: [
      ['intent id', r => r.intentId],
      ['activity id', r => r.activityId],
      ['board id', r => r.boardId],
      ['card id', r => r.cardId],
      ['created at', r => r.createdAt],
      ['status', r => r.status],
      ['paused', r => yesNo(r.paused)],
    ],
  },
  'email-recovery': {
    columns: [
      ['user id', r => r.userId],
      ['username', r => r.username],
      ['paused', r => yesNo(r.paused)],
      ['queued', r => r.queued],
      ['retrying', r => r.retrying],
      ['failed', r => r.failed],
      ['attempts', r => r.attempts],
      ['failure counts', r => (r.failures || []).map(({ reason, count }) => `${reason}: ${count}`).join('; ')],
      ['oldest at', r => r.oldest],
      ['next attempt at', r => r.paused ? '' : r.nextAttemptAt],
      ['changed at', r => r.changedAt],
      ['changed by', r => r.changedBy],
    ],
  },
  'interrupted-imports': {
    columns: [
      ['run id', r => r.runId],
      ['board id', r => r.boardId],
      ['board title', r => r.boardTitle],
      ['board exists', r => yesNo(r.boardExists)],
      ['source', r => r.source],
      ['state', r => r.state],
      ['interrupted from', r => r.interruptedFrom],
      ['stage', r => r.stage],
      ['error code', r => r.errorCode],
      ['started at', r => r.startedAt],
      ['interrupted at', r => r.interruptedAt],
      ['swimlanes', r => r.counts?.swimlanes],
      ['lists', r => r.counts?.lists],
      ['cards', r => r.counts?.cards],
      ['checklists', r => r.counts?.checklists],
      ['comments', r => r.counts?.comments],
      ['attachments', r => r.counts?.attachments],
      ['Scrum stage', r => r.scrum?.state],
      ['Scrum step', r => r.scrum?.next],
      ['Scrum steps', r => r.scrum?.total],
    ],
  },
  'stuck-list-sync': {
    columns: [
      ['operation id', r => r.operationId],
      ['board id', r => r.boardId],
      ['list id', r => r.listId],
      ['state', r => r.state],
      ['applied steps', r => r.applied],
      ['total steps', r => r.total],
      ['reason', r => r.reason],
      ['stuck at', r => r.stuckAt],
      ['replayable', r => r.replayable == null ? '' : yesNo(r.replayable)],
      ['discarding', r => yesNo(r.discarding)],
    ],
  },
  'sync-rule-email-attempts': {
    columns: [
      ['command id', r => r.commandId],
      ['invocation id', r => r.invocationId],
      ['attempt id', r => r.attemptId],
      ['status', r => r.status],
      ['started at', r => r.startedAt],
      ['finished at', r => r.finishedAt],
    ],
  },
  'sync-rule-email-legacy': {
    columns: [
      ['command id', r => r.commandId],
      ['board id', r => r.boardId],
      ['card id', r => r.cardId],
      ['reason', r => r.reason],
      ['can rebind', r => yesNo(r.rebindable)],
    ],
  },
  people: {
    collection: 'users',
    fields: { username: 1, 'profile.fullname': 1, emails: 1, isAdmin: 1, loginDisabled: 1, authenticationMethod: 1, createdAt: 1, lastConnectionDate: 1 },
    sort: { username: 1 },
    columns: [
      ['id', u => u._id],
      ['username', u => u.username],
      ['full name', u => u.profile && u.profile.fullname],
      ['email', firstEmail],
      ['site admin', u => yesNo(u.isAdmin)],
      ['login disabled', u => yesNo(u.loginDisabled)],
      ['authentication', u => u.authenticationMethod || 'password'],
      ['created', u => u.createdAt],
      ['last connection', u => u.lastConnectionDate],
    ],
  },
  boards: {
    collection: 'boards',
    query: { type: { $ne: 'template-container' } },
    fields: { title: 1, permission: 1, archived: 1, type: 1, members: 1, createdAt: 1, modifiedAt: 1 },
    sort: { title: 1 },
    columns: [
      ['id', b => b._id],
      ['title', b => b.title],
      ['visibility', b => b.permission],
      ['archived', b => yesNo(b.archived)],
      ['type', b => b.type || 'board'],
      ['active members', b => (b.members || []).filter(m => m && m.isActive === true).length],
      ['created', b => b.createdAt],
      ['modified', b => b.modifiedAt],
    ],
  },
  'board-roles': {
    collection: 'boards',
    query: { type: { $ne: 'template-container' } },
    fields: { title: 1, archived: 1, members: 1 },
    sort: { title: 1 },
    // One board gives one row per active member; usernames come from the
    // route, which looks the members up (memberRows below).
    perMember: true,
    columns: [
      ['board id', r => r.boardId],
      ['board', r => r.board],
      ['board archived', r => yesNo(r.archived)],
      ['user id', r => r.userId],
      ['username', r => r.username],
      ['role', r => r.role],
    ],
  },
  security: {
    collection: 'eventlog',
    query: { stream: 'security' },
    fields: { at: 1, firstAt: 1, count: 1, severity: 1, category: 1, bleed: 1, action: 1, source: 1, cwe: 1, username: 1, ip: 1, detail: 1 },
    sort: { at: -1 },
    columns: [
      ['last', e => e.at],
      ['first', e => e.firstAt || e.at],
      ['count', e => e.count || 1],
      ['severity', e => e.severity],
      ['category', e => e.category],
      ['vulnerability', e => e.bleed],
      ['action', e => e.action],
      ['source', e => e.source],
      ['CWE', e => e.cwe],
      ['last username', e => e.username],
      ['last IP', e => e.ip],
      ['detail', e => e.detail],
    ],
  },
  'problems-summary': {
    columns: [
      ['section', r => r.section],
      ['check', r => r.id],
      ['count', r => r.count],
      ['severity', r => r.severity],
    ],
  },
  compliance: {
    columns: [
      ['check', r => r.id],
      ['status', r => r.status],
      ['value', r => r.value],
      ['settings page', r => r.pane?.page],
      ['settings section', r => r.pane?.slug],
    ],
  },
  'history-integrity': {
    columns: [
      ['completed', r => r.at],
      ['checked rows', r => r.checked],
      ['checksum mismatches', r => r.checksumMismatches],
      ['concurrent forks', r => r.concurrentForks],
      ['total findings', r => r.failures],
      ['newly reported', r => r.reported],
    ],
  },
  'data-access': {
    collection: 'dataAccessLog',
    fields: { day: 1, firstAt: 1, at: 1, userId: 1, username: 1, kind: 1, target: 1, count: 1, ip: 1 },
    sort: { at: -1 },
    columns: [
      ['day', d => d.day],
      ['first', d => d.firstAt],
      ['last', d => d.at],
      ['user id', d => d.userId],
      ['username', d => d.username],
      ['what', d => d.kind],
      ['of', d => d.target],
      ['times', d => d.count],
      ['last IP', d => d.ip],
    ],
  },
  audit: {
    collection: 'adminAuditLog',
    fields: { at: 1, actorId: 1, actorUsername: 1, method: 1, args: 1, ok: 1, error: 1, ip: 1 },
    sort: { at: -1 },
    columns: [
      ['when', a => a.at],
      ['administrator id', a => a.actorId],
      ['administrator', a => a.actorUsername],
      ['action', a => a.method],
      // Stored already redacted (models/lib/adminAudit.js auditArgs).
      ['details', a => (a.args === undefined ? '' : typeof a.args === 'string' ? a.args : JSON.stringify(a.args))],
      ['succeeded', a => yesNo(a.ok)],
      ['error', a => a.error],
      ['IP', a => a.ip],
    ],
  },
});

function dataset(name) {
  return Object.prototype.hasOwnProperty.call(DATASETS, name) ? DATASETS[name] : null;
}

function headerLine(spec) {
  return csvLine(spec.columns.map(([header]) => header));
}

function rowLine(spec, doc) {
  return csvLine(spec.columns.map(([, value]) => value(doc)));
}

// The rows of board-roles for one board: its active members, each with the
// role memberRoleOf gives it (models/lib/boardRoleCapabilities.js).
function memberRows(board, usernames, roleOf) {
  return (board.members || []).filter(m => m && m.isActive === true && m.userId).map(m => ({
    boardId: board._id,
    board: board.title,
    archived: board.archived,
    userId: m.userId,
    username: (usernames && usernames.get(m.userId)) || '',
    role: roleOf(m) || '',
  }));
}

function filename(name, now = new Date()) {
  return `wekan-${name}-${now.toISOString().slice(0, 10)}.csv`;
}

module.exports = { MAX_ROWS, fileStatusCsvRows, instrumentationCsvRows, DATASETS, csvCell, csvLine, dataset, headerLine, rowLine, memberRows, filename };
