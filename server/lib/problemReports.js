'use strict';

// ZIP contents are a separate allowlist. Never serialize the admin CSV rows,
// exception messages, user-supplied labels, paths or arbitrary event metadata.
const { createHmac, randomBytes } = require('node:crypto');
const { CHECKS, scanDataHealth } = require('../../models/lib/dataHealth');
const { actions: additional } = require('./problemRepairs');
const { failureReason } = require('./problemFailure');
const { detailJson } = require('./problemDetails');
const { getHeapStatistics } = require('node:v8');
const { REASONS, sourceFor } = require('../../models/lib/loginRefusals');

const { brokenCardsSelector } = require('../../models/lib/brokenCardsRepair');
const states = new Set(['ok', 'success', 'failed', 'error', 'running', 'completed', 'pending',
  'cancelled', 'paused', 'retrying', 'discarded', 'partial', 'interrupted', 'stuck', 'done', 'queued']);
const details = ['archived-cards', 'board-no-admin', 'card-duplicate-number', 'orphan-records',
  'broken-references', 'card-placement', 'board-membership', 'custom-fields',
  'board-structure', 'duplicate-email'];
const reasons = new Set(Object.keys(REASONS).map(sourceFor));
const kinds = new Set(['HistoryIntegrity', 'InactiveBleed', 'Login refused', 'SlowRequest',
  'SlowBleed', 'SlowMethod', 'SlowPublication', 'HighCPU', 'HighMemory', 'LowDiskSpace']);
const severities = new Set(['critical', 'high', 'medium', 'low', 'info', 'warning', 'error']);
const actions = new Set(['blocked', 'remediated', 'sanitized', 'rate-limited', 'detected', 'failed']);
const checkIds = new Set(CHECKS.map(c => c.id));
const date = value => value instanceof Date && Number.isFinite(value.getTime()) ? value : undefined;
const number = value => Number.isFinite(value) ? value : undefined;
const metrics = (row, keys) => Object.fromEntries(keys.map(key => [key, number(row?.[key])]));

function filename(kind, at) {
  const stamp = at.toISOString().slice(0, 19).replace('T', '_').replace(/:/g, '-');
  return (kind === 'repair' ? 'Kaikki_korjattu_logit_' : 'Kokonaistilanne_') + stamp + '.zip';
}

function anonymizer(key = randomBytes(32)) {
  // A fresh key for each archive permits matching records within that ZIP
  // without retaining a lookup table or exporting even a custom ID verbatim.
  return value => value == null ? undefined :
    createHmac('sha256', key).update(String(value)).digest('hex').slice(0, 24);
}

function eventRow(row, alias) {
  return {
    at: date(row.at), firstAt: date(row.firstAt), count: number(row.count) ?? 1,
    kind: kinds.has(row.bleed) ? row.bleed : alias(row.bleed),
    reason: reasons.has(row.source) ? row.source : undefined,
    severity: severities.has(row.severity) ? row.severity : undefined,
    action: actions.has(row.action) ? row.action : undefined,
    source: alias(row.source), category: alias(row.category), endpoint: alias(row.api),
  };
}

function finding(row, alias) {
  const out = { check: checkIds.has(row.id) ? row.id : undefined, number: number(row.number) };
  for (const field of ['boardId', 'cardId', 'recordId', 'targetId', 'expectedBoardId',
    'expectedCardId', 'containerBoardId', 'fieldId', 'listId', 'swimlaneId', 'userId', 'otherUserId']) {
    if (row[field] != null) out[field] = alias(row[field]);
  }
  if (['card', 'board', 'checklist'].includes(row.targetType)) out.targetType = row.targetType;
  if (row.cards) out.cards = row.cards.map(card => alias(card._id));
  if (['card', 'list', 'swimlane'].includes(row.type)) out.type = row.type;
  if (row.members) out.members = row.members.length;
  return out;
}

function reportSteps(db, kind, confirmed, services) {
  const alias = anonymizer(services.aliasKey);
  const completed = services.completed || [];
  const previous = name => {
    const part = completed.find(row => row.name === name && !row.failed);
    return part && JSON.parse(part.json);
  };
  const steps = [];
  const add = (name, run) => steps.push({ name, run });
  const options = { pause: services.pause, confirmed };
  // The repair planner only needs counts and problem IDs from the first
  // two steps. Reuse those snapshots even after a partial repair changed them.
  const baseline = previous('data-health');
  const problems = previous('overview');
  let scan = baseline && { results: baseline.checks };
  let overview = problems && { problems };
  async function check() {
    const next = await scanDataHealth(db, options);
    await services.saveScan(next);
    scan = next;
    return { at: scan.at, durationMs: scan.durationMs, checks: scan.results.map(row => ({
      id: row.id, count: row.count,
      action: additional[row.id] || CHECKS.find(c => c.id === row.id)?.repair || 'manual-review',
      examples: row.examples.map(alias),
    })) };
  }
  async function status() {
    overview = await services.overview();
    return overview.problems.map(row => ({
      id: checkIds.has(row.checkId) ? row.checkId : ['broken-cards', 'unbound-lists', 'backup', 'wekan-update', 'migration-in-progress', 'root-url', 'ldap', 'sandstorm'].includes(row.id)
        ? row.id : alias(row.id), count: number(row.count),
      severity: severities.has(row.severity) ? row.severity : undefined,
    }));
  }
  add('data-health', check);
  add('overview', status);
  if (kind === 'repair') {
    for (const [id, run] of [['broken-cards', services.broken], ['unbound-lists', services.lists]]) {
      add('repair/' + id, async () => {
        if (!overview) return { state: 'scan-failed' };
        if (!overview.problems.some(row => row.id === id)) return { state: 'clear' };
        return metrics(await run(), ['boardsScanned', 'cardsAssigned', 'cardsRescued', 'archivedCardsFixed',
          'listsAssigned', 'swimlanesAssigned', 'typesAssigned', 'unfixable', 'remaining', 'restored', 'boardsAffected']);
      });
    }
    for (const { id, repair } of CHECKS) {
      add('repair/' + id, async () => {
        if (!scan) return { state: 'scan-failed' };
        const before = scan.results.find(row => row.id === id).count;
        if (before == null) return { state: 'scan-failed' };
        if (!before) return { state: 'clear' };
        if (!repair && !additional[id]) return { before, state: 'manual-review' };
        if ((repair === 'confirm' || additional[id]) && !confirmed) return { before, state: 'confirmation-required' };
        const result = await services.repair(id, options);
        return { before, action: additional[id], state: result?.skipped ? 'partial' : 'ran',
          fixed: number(result?.fixed ?? result), skipped: result?.skipped, reasons: result?.reasons };
      });
    }
    add('after/data-health', check);
    add('after/overview', status);
  }
  for (const id of details) {
    steps.push({ name: 'findings/' + id, stream: fail => detailJson(db, id, alias, finding, fail) });
  }
  for (const stream of services.streams) {
    add('events/' + stream, async () => {
      const projection = { at: 1, firstAt: 1, bleed: 1, source: 1, category: 1, severity: 1, action: 1, count: 1, api: 1 };
      const rows = await db.collection('eventlog').find({ stream }, {
        projection, sort: { at: -1 }, limit: 500,
      }).toArray();
      return { latest: 500, rows: rows.map(row => eventRow(row, alias)) };
    });
  }
  add('current-resources', () => {
    const cpu = services.cpu();
    return {
      node: { ...process.memoryUsage(), heapLimit: getHeapStatistics().heap_size_limit,
        uptimeSeconds: process.uptime(), version: process.version },
      cpu: metrics(cpu, ['percent', 'cores']),
      statistics: metrics(cpu.statistics, ['minimum', 'average', 'maximum', 'samples']),
      memory: metrics(services.memory(), ['ramPct', 'ramUsed', 'ramTotal', 'swapPct', 'swapUsed', 'swapTotal']),
      disks: services.disks().disks.map(row => metrics(row, ['usedPct', 'available', 'total'])),
    };
  });
  add('password-length', async () => ({
    short: await db.collection('shortPasswordLogins').countDocuments({ fixedAt: null }),
    fixed: await db.collection('shortPasswordLogins').countDocuments({ fixedAt: { $type: 'date' } }),
  }));
  add('inventory', async () => {
    const totals = {};
    for (const name of ['boards', 'cards', 'rules', 'attachments', 'integrations', 'impersonatedUsers', 'loginAddresses']) {
      totals[name] = await db.collection(name).countDocuments({});
    }
    return totals;
  });
  add('broken-cards', async () => {
    const rows = await db.collection('cards').find(brokenCardsSelector(), {
      projection: { boardId: 1, listId: 1, swimlaneId: 1 }, sort: { _id: 1 }, limit: 500,
    }).toArray();
    return rows.map(row => finding({ ...row, cardId: row._id }, alias));
  });
  add('backup-runs', async () => {
    const rows = await db.collection('backupRuns').find({}, {
      projection: { startedAt: 1, finishedAt: 1, status: 1, size: 1, durationMs: 1 },
      sort: { startedAt: -1 }, limit: 500,
    }).toArray();
    return rows.map(row => ({ startedAt: date(row.startedAt), finishedAt: date(row.finishedAt),
      status: states.has(row.status) ? row.status : alias(row.status), ...metrics(row, ['size', 'durationMs']) }));
  });
  for (const [name, read] of Object.entries(services.recovery)) {
    add('recovery/' + name, async () => {
      const rows = [];
      for await (const row of await read()) {
        const state = row.status || row.state || row.reason;
        rows.push({ ...finding(row, alias), state: states.has(state) ? state : alias(state),
          createdAt: date(row.createdAt), startedAt: date(row.startedAt), finishedAt: date(row.finishedAt),
          done: typeof row.done === 'boolean' ? row.done : undefined,
          ...metrics(row, ['queued', 'failed', 'retrying', 'attempts', 'count']) });
        if (rows.length === 500) break;
      }
      return { limit: 500, rows };
    });
  }
  add('login-refusals', async () => {
    const rows = await db.collection('eventlog').aggregate([
      { $match: { stream: 'security', source: { $in: [...reasons] } } },
      { $group: { _id: '$source', last: { $max: '$at' }, count: { $sum: { $ifNull: ['$count', 1] } } } },
    ]).toArray();
    return rows.filter(row => reasons.has(row._id)).map(row => ({
      reason: row._id, count: number(row.count), last: date(row.last),
    }));
  });
  add('history-integrity', async () => {
    const row = await services.history();
    if (!row) return { state: 'unavailable' };
    return { at: date(row.at), ...metrics(row, ['checked', 'checksumMismatches', 'concurrentForks', 'failures', 'reported']) };
  });
  add('compliance', async () => (await services.compliance()).map(({ id, status }) => ({ id, status })));
  add('instrumentation', () => {
    const snapshot = services.instrumentation();
    return snapshot.operations.map(row => ({ operation: alias(row.name), kind: row.kind,
      lastAt: row.lastAt, lastErrorAt: row.lastErrorAt, reasons: row.reasons,
      ...metrics(row, ['calls', 'completed', 'errors', 'averageMs', 'maxMs']) }));
  });
  add('file-status', async () => {
    const report = await services.files();
    if (!report) return { state: 'unavailable' };
    if (report.state === 'failed') throw new Error(report.reason || 'file-audit-failed');
    return { state: states.has(report.state) ? report.state : 'unknown',
      limitations: report.limitations?.length, roots: report.roots?.length,
      accessibleRoots: report.roots?.filter(root => root.status === 'accessible').length,
      startedAt: date(report.startedAt), at: date(report.finishedAt), scanned: report.filesystemScanned === true,
      counts: metrics(report.counts, ['records', 'versions', 'diskFiles', 'historyRows', 'bytesRead', 'filesChecked', 'checksums', 'errors']),
      omittedFindings: number(report.omittedFindings),
      samples: (report.findings || []).map(row => ({
        metric: row.kind,
        reason: row.reason ? failureReason({ code: row.reason }) : undefined,
        collection: ['attachments', 'avatars'].includes(row.collection) ? row.collection : undefined,
        recordId: alias(row.id), parentId: alias(row.parentId), file: alias(row.path),
        storage: ['fs', 'gridfs', 'azure', 's3', 'gcs'].includes(row.storage) ? row.storage : undefined,
        ...metrics(row, ['size', 'expectedSize', 'actualSize']),
      })),
      // File audit kinds are fixed codes defined in fileStatusAudit.js.
      findings: Object.entries(report.totals || {}).map(([id, count]) => ({ metric: id, count: number(count) })) };
  });
  return steps;
}

module.exports = { reportSteps, eventRow, finding, anonymizer, filename };
