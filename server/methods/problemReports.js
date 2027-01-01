import Settings from '/models/settings';
import RecoveryEvents from '/models/recoveryEvents';
import { recordRecoveryAudit } from '/server/lib/recoveryAudit';
import { Meteor } from 'meteor/meteor';
import { check, Match } from 'meteor/check';
import { MongoInternals } from 'meteor/mongo';
import { protectedRepair } from '/server/lib/repairArchive';
const { failureReason } = require('/server/lib/problemFailure');
import { runBoardJob, jobLength } from '/server/lib/boardArchiveJobs';
import { assertExportEnabled, refuseDisabledExport } from '/models/lib/importExportSecurity';
import { Random } from 'meteor/random';
import { WebApp } from 'meteor/webapp';
import { ZipArchive } from 'archiver';
import { randomBytes } from 'node:crypto';
const { deadline, leaseMs, reportLock, recoverReport, runReport, finishReport } = require('/server/lib/problemReportJob');
import { pipeline } from 'node:stream/promises';
import { EVENT_STREAMS } from '/models/eventLog';
import { pageInfo } from '/models/lib/tablePage';
import { getRawDb } from '/server/lib/mongoStartup';
import { activeUserById, activeUserByToken } from '/server/lib/activeUser';
import { recordAdminRouteAction } from '/server/lib/adminRouteAudit';
import { claim, release, DataHealth } from '/server/lib/dataHealthScan';
import { getProblemsOverview } from '/server/lib/systemStatus';
import { recoverySources } from '/server/lib/problemRecoveryReports';
import { getCurrentMemory } from '/server/lib/ramMonitor';
import { getCurrentDisks } from '/server/lib/diskMonitor';
import { getCurrentCpu, pauseIfBusy } from '/server/lib/cpuMonitor';
import { restoreListSwimlanes } from '/server/lib/restoreListSwimlanes';
import { runBrokenCardRepair } from './repairBrokenCards';
import { latestHistoryIntegrityScan } from '/server/lib/historyIntegrityScan';
import { readComplianceChecks } from './complianceChecks';
import { reportFileStatusAudit } from './fileStatusAudit';
import { instrumentationSnapshot } from './instrumentationReport';

const { reportSteps, filename } = require('/server/lib/problemReports');
const { safeRoute } = require('/server/apiMiddleware');
const { resolveClientKey } = require('/server/lib/loginAttemptThrottle');
const { locationFromHeaders } = require('/models/lib/geoHeaders');
const { isSiteAdmin, adminOrgIds } = require('/models/lib/tenantAdmin');
const reports = () => getRawDb().collection('problemReports');
const bucket = () => new MongoInternals.NpmModule.GridFSBucket(getRawDb(), { bucketName: 'problemArchives' });
const fields = { _id: 1, kind: 1, filename: 1, at: 1, state: 1, total: 1, done: 1, failures: 1, remaining: 1, count: 1, boardId: 1, removed: 1, reason: 1, phase: 1, action: 1 };

async function admin(userId) {
  const user = await activeUserById(userId, 'problemReports');
  if (!isSiteAdmin(user)) throw new Meteor.Error('not-authorized');
  return user;
}

function stepsFor(job, actor, lock, completed, authorize) {
  const { kind, confirmed } = job;
  return reportSteps(getRawDb(), kind, confirmed, {
    aliasKey: job.aliasKey, completed,
    pause: () => pauseIfBusy(100), streams: [...EVENT_STREAMS, 'api'],
    repair: (id, opts) => protectedRepair(getRawDb(), id, opts, bucket(), actor, authorize),
    cpu: getCurrentCpu, memory: getCurrentMemory, disks: getCurrentDisks,
    recovery: recoverySources(getRawDb(), 500),
    overview: getProblemsOverview, history: latestHistoryIntegrityScan,
    compliance: readComplianceChecks, files: reportFileStatusAudit,
    instrumentation: instrumentationSnapshot, broken: runBrokenCardRepair, lists: restoreListSwimlanes,
    saveScan: async scan => {
      const saved = await DataHealth.rawCollection().updateOne(lock.selector,
        { $set: { ...scan, error: null } });
      if (!saved.matchedCount) throw new Error('lost-claim');
    },
  });
}

async function generate(id, claimedAt) {
  const lock = reportLock(DataHealth.rawCollection(), id, claimedAt);
  await lock.renew();
  const jobs = reports();
  const worker = Random.id();
  const selector = { _id: id, state: 'running', kind: { $in: ['check', 'repair'] } };
  const claimed = await jobs.updateOne(selector, { $set: { worker } });
  // A crash between reserving the scan and inserting the report, or between
  // publishing a finished ZIP and releasing the scan, leaves only the lock.
  if (!claimed.matchedCount) {
    const ended = await jobs.findOne({ _id: id, state: { $in: ['ready', 'failed'] } },
      { projection: { cleanup: 1 } });
    if (ended?.cleanup) return finishReport(jobs, bucket(), lock, id, ended.cleanup);
    return lock.release();
  }
  const job = await jobs.findOne({ ...selector, worker });
  if (!job) return;
  const timer = Meteor.setInterval(() => lock.renew().catch(() => {}), leaseMs / 3);
  try {
    let actor;
    const authorize = async () => {
      await lock.renew();
      actor = await admin(job.adminId);
    };
    await runReport({ job, jobs, lock, bucket: bucket(), authorize,
      createArchive: () => new ZipArchive({ zlib: { level: 6 } }),
      makeSteps: completed => stepsFor(job, actor, lock, completed, authorize) });
  } finally {
    Meteor.clearInterval(timer);
  }
}

function launchReport(id, claimedAt) {
  return generate(id, claimedAt).catch(() => console.error('[problemReports] worker stopped, will retry'));
}

Meteor.startup(() => {
  const scan = () => recoverReport(DataHealth.rawCollection(), launchReport)
    .catch(() => console.error('[problemReports] recovery scan failed'));
  scan();
  Meteor.setInterval(scan, leaseMs / 3);
});

// A private backup uses administrator backup authority, independent of board
// membership. A tenant administrator needs both historical and current scope.
async function canRead(actor, job) {
  if (!actor || !job || job.state !== 'ready') return false;
  if (isSiteAdmin(actor)) return true;
  if (job.kind !== 'board') return false;
  const ids = adminOrgIds(actor).filter(id => job.orgIds?.includes(id));
  if (!ids.length) return false;
  return !!await getRawDb().collection('boards').findOne({ _id: job.boardId,
    orgs: { $elemMatch: { orgId: { $in: ids }, isActive: { $ne: false } } } }, { projection: { _id: 1 } });
}

const downloads = () => getRawDb().collection('problemReportDownloads');
const grants = () => getRawDb().collection('problemDownloadGrants');
const validPage = Match.Where(n => Number.isSafeInteger(n) && n > 0);
const validSearch = Match.Where(s => typeof s === 'string' && s.length <= 120);
function literal(search) {
  return new RegExp(search.trim().replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i');
}

const missingAdmins = require('/server/lib/missingBoardAdmins');
const boardType = Match.OneOf('board', 'template', 'templateContainer');

Meteor.methods({
  async missingBoardAdmins(type, page, search) {
    check(type, boardType);
    check(page, validPage);
    check(search, validSearch);
    await admin(this.userId);
    return missingAdmins.boardPage(getRawDb(), type, page, search, pageInfo);
  },
  async boardAdminCandidates(search) {
    check(search, validSearch);
    await admin(this.userId);
    return missingAdmins.searchPeople(getRawDb(), search);
  },
  async assignMissingBoardAdmin(type, userId, boardId, digest, confirmed) {
    check(type, boardType);
    check(userId, String);
    check(boardId, Match.OneOf(null, String));
    check(digest, String);
    check(confirmed, Boolean);
    const actor = await admin(this.userId);
    if (!confirmed || !userId || (!boardId && (boardId !== null || !digest))) throw new Meteor.Error('confirmation-required');
    const args = [type, userId, boardId || 'all', digest];
    await recordAdminRouteAction(actor, 'assignMissingBoardAdmin', args, this.connection?.clientAddress);
    return missingAdmins.assign(getRawDb(), type, userId, boardId, digest, () => admin(actor._id));
  },

  async purgeProblemArchives(confirmed) {
    check(confirmed, Boolean);
    const user = await activeUserById(this.userId, 'problemReports');
    let owner;
    let removed = 0;
    const audit = (done, detail) => recordRecoveryAudit({
      type: RecoveryEvents.types.PROBLEM_ARCHIVES_DELETED, user, connection: this.connection,
      done, deletedData: removed > 0, detail,
    });
    try {
      if (!isSiteAdmin(user) || !confirmed || (await Settings.findOneAsync({}))?.enablePermanentDelete !== true) {
        throw new Meteor.Error('not-authorized');
      }
      owner = await claim();
      if (!owner) throw new Meteor.Error('already-running');
      if (!await audit(false, 'ZIP purge started')) throw new Meteor.Error('audit-failed');
      const storage = bucket();
      // Keep the audit and download records outside the ZIP bucket.
      for await (const job of reports().find({ state: 'ready' }, { projection: { _id: 1, archiveId: 1 } })) {
        if ((await Settings.findOneAsync({}))?.enablePermanentDelete !== true) throw new Meteor.Error('not-authorized');
        await storage.delete(job.archiveId || job._id);
        await reports().updateOne({ _id: job._id }, { $set: { state: 'deleted', deletedAt: new Date() } });
        removed++;
      }
      if (!await audit(true, 'Deleted ZIP archives: ' + removed)) throw new Meteor.Error('audit-failed');
      return removed;
    } catch (error) {
      await audit(false, 'ZIP purge failed (' + failureReason(error) + '), deleted: ' + removed);
      throw new Meteor.Error(error.error || failureReason(error));
    } finally {
      if (owner) await release(owner);
    }
  },

  async boardArchiveAction(action, id, confirmed) {
    check(action, Match.OneOf('backup', 'remove', 'with', 'without', 'recover'));
    check(id, Match.Where(s => typeof s === 'string' && /^[a-zA-Z0-9_-]{1,128}$/.test(s)));
    check(confirmed, Boolean);
    const actor = await admin(this.userId);
    if (!confirmed) throw new Meteor.Error('confirmation-required');
    await assertExportEnabled();
    const source = action === 'backup' ? null : await reports().findOne({ _id: id, kind: action === 'recover' ? 'changes' : 'board', state: 'ready' });
    if (action !== 'backup' && !source) throw new Meteor.Error('not-found');
    const boardId = source ? source.boardId : id;
    if (action !== 'recover' && !await getRawDb().collection('boards').findOne({ _id: boardId }, { projection: { _id: 1 } })) {
      throw new Meteor.Error('board-not-found');
    }
    const startedAt = await claim();
    if (!startedAt) throw new Meteor.Error('already-running');
    try {
      const job = { _id: Random.id(), kind: 'board-operation', action, boardId, startedAt,
        adminId: actor._id, username: actor.username || actor._id, state: 'running', total: jobLength(action), done: 0 };
      await reports().updateMany({ state: 'running' }, { $set: { state: 'failed', reason: 'interrupted', at: new Date() } });
      await reports().insertOne(job);
      await recordAdminRouteAction(actor, 'boardArchiveAction', [action, id], this.connection?.clientAddress);
      Meteor.defer(() => runBoardJob({ db: getRawDb(), job, source, bucket: bucket(), admin })
        .catch(() => console.error('[board archive] job failed')));
      return { _id: job._id, state: job.state, kind: job.kind, total: job.total, done: 0 };
    } catch (error) {
      await release(startedAt);
      throw error;
    }
  },

  async problemDownloadGrant(id, confirmed) {
    check(id, String);
    check(confirmed, Boolean);
    const actor = await activeUserById(this.userId, 'export');
    const job = await reports().findOne({ _id: id });
    if (!await canRead(actor, job)) throw new Meteor.Error('not-authorized');
    if (['board', 'changes'].includes(job.kind) && !confirmed) throw new Meteor.Error('confirmation-required');
    await assertExportEnabled();
    await require('/server/lib/transferPolicy').assertTransfer('reports', actor._id);
    const grant = Random.secret();
    await grants().deleteMany({ until: { $lt: new Date() } });
    await grants().insertOne({ _id: grant, id, actorId: actor._id, until: new Date(Date.now() + 60000) });
    return grant;
  },

  async problemDownloads(id, page, search) {
    check(id, String);
    check(page, validPage);
    check(search, validSearch);
    const actor = await activeUserById(this.userId, 'problemReports');
    if (!await canRead(actor, await reports().findOne({ _id: id }))) throw new Meteor.Error('not-authorized');
    const query = { archiveId: id };
    if (search.trim()) query.$or = ['username', 'ip', 'location.city', 'location.country'].map(key => ({ [key]: literal(search) }));
    const info = pageInfo(await downloads().countDocuments(query), page);
    const docs = await downloads().find(query, { sort: { at: -1, _id: -1 },
      projection: { username: 1, at: 1, ip: 1, location: 1 }, skip: info.skip, limit: info.limit }).toArray();
    return { ...info, docs };
  },

  async startProblemReport(kind, confirmed) {
    check(kind, Match.OneOf('check', 'repair'));
    check(confirmed, Boolean);
    const actor = await admin(this.userId);
    if (kind !== 'repair' && confirmed) throw new Meteor.Error('invalid-confirmation');
    const startedAt = await claim();
    if (!startedAt) throw new Meteor.Error('already-running');
    const id = Random.id();
    const scan = DataHealth.rawCollection();
    const lock = reportLock(scan, id, startedAt);
    try {
      const reserved = await scan.updateOne({ _id: 'scan', runningSince: startedAt },
        { $set: { reportId: id, reportUntil: deadline() } });
      if (!reserved.matchedCount) throw new Error('lost-claim');
      const job = { _id: id, kind, confirmed, startedAt, filename: filename(kind, startedAt),
        adminId: actor._id, username: actor.username || actor._id, state: 'running', done: 0,
        aliasKey: randomBytes(32).toString('hex') };
      job.plan = stepsFor(job, actor, lock, []).map(step => step.name);
      job.total = job.plan.length;
      await reports().updateMany({ state: 'running' }, { $set: { state: 'failed', reason: 'interrupted', at: new Date() } });
      await recordAdminRouteAction(actor, 'startProblemReport', [kind, confirmed], this.connection?.clientAddress);
      await reports().insertOne(job);
      Meteor.defer(() => launchReport(id, startedAt));
      return { _id: job._id, state: job.state, kind, done: 0, total: job.total };
    } catch (error) {
      await lock.release();
      await release(startedAt);
      throw error;
    }
  },

  async problemReportStatus() {
    await admin(this.userId);
    const latest = filter => reports().findOne(filter, { projection: { ...fields, startedAt: 1 }, sort: { startedAt: -1 } });
    const [current, checkReport, repairReport] = await Promise.all([
      latest({ kind: { $in: ['check', 'repair', 'board-operation'] } }), latest({ kind: 'check', state: 'ready' }), latest({ kind: 'repair', state: 'ready' }),
    ]);
    if (current?.state === 'running') {
      const lock = await DataHealth.rawCollection().findOne({ _id: 'scan' }, { projection: { runningSince: 1, reportId: 1 } });
      if (lock?.reportId !== current._id &&
          (lock?.runningSince?.getTime() !== current.startedAt.getTime() || Date.now() - current.startedAt > 6 * 3600000)) {
        const finished = await latest({ _id: current._id });
        if (finished?.state === 'ready') {
          return { current: finished, checkReport: finished.kind === 'check' ? finished : checkReport,
            repairReport: finished.kind === 'repair' ? finished : repairReport };
        }
        current.state = 'failed';
      }
    }
    return { current, checkReport, repairReport };
  },

  async problemReportPage(page, search) {
    check(page, validPage);
    check(search, validSearch);
    const actor = await activeUserById(this.userId, 'problemReports');
    const query = { state: { $in: ['ready', 'failed'] } };
    if (!isSiteAdmin(actor)) {
      const ids = adminOrgIds(actor);
      if (!ids.length) throw new Meteor.Error('not-authorized');
      query.kind = 'board';
      query.orgIds = { $in: ids };
      const boards = getRawDb().collection('boards');
      query.boardId = { $in: await boards.distinct('_id', {
        orgs: { $elemMatch: { orgId: { $in: ids }, isActive: { $ne: false } } },
      }) };
    }
    if (search.trim()) query.$or = ['filename', 'username', 'boardId'].map(key => ({ [key]: literal(search) }));
    const info = pageInfo(await reports().countDocuments(query), page);
    const docs = await reports().find(query, { projection: { ...fields, username: 1, orgIds: 1 },
      sort: { at: -1, _id: -1 }, skip: info.skip, limit: info.limit }).toArray();
    const visible = [];
    for (const doc of docs) {
      if (!isSiteAdmin(actor) && !await canRead(actor, doc)) continue;
      delete doc.orgIds;
      visible.push(doc);
    }
    return { ...info, docs: visible };
  },
});

// A one-use POST grant lets the browser stream a large download straight to
// disk. No session credentials in URLs or large Blob in the browser heap.
const download = safeRoute(async (req, res) => {
  res.setHeader('Cache-Control', 'private, no-store');
  const id = req.params.id;
  let actor;
  if (req.method === 'POST' && typeof req.body?.grant === 'string') {
    const filter = { _id: req.body.grant, id, until: { $gt: new Date() } };
    const grant = await grants().findOne(filter);
    if (grant && (await grants().deleteOne(filter)).deletedCount === 1) {
      actor = await activeUserById(grant.actorId, 'export', req);
    }
  } else if (req.method === 'GET') {
    const token = /^Bearer ([^\s]{1,10000})$/i.exec(req.headers.authorization || '')?.[1];
    if (token) actor = await activeUserByToken(token, 'export', req);
  }
  if (!actor) return res.writeHead(401).end();
  if (await refuseDisabledExport(res, 'reports', actor._id)) return;
  const job = await reports().findOne({ _id: id, state: 'ready' });
  if (!await canRead(actor, job) || (['board', 'changes'].includes(job.kind) && req.method !== 'POST')) return res.writeHead(403).end();
  const ip = resolveClientKey({ headers: req.headers, socketAddress: req.socket.remoteAddress,
    forwardedCount: process.env.HTTP_FORWARDED_COUNT }) || '';
  await recordAdminRouteAction(actor, 'downloadProblemReport', [id], ip);
  await downloads().insertOne({ _id: Random.id(), archiveId: id, actorId: actor._id,
    username: actor.username || actor._id, at: new Date(), ip, location: locationFromHeaders(req.headers) });
  res.setHeader('Content-Type', 'application/zip');
  res.setHeader('Content-Disposition', 'attachment; filename="' + job.filename + '"');
  await pipeline(bucket().openDownloadStream(job.archiveId || id), res);
  await require('/server/lib/dataAccessLog').recordTransfer(actor._id, 'problem-report', id, ip);
});
WebApp.handlers.get('/admin-download/problem-logs/:id', download);
WebApp.handlers.post('/admin-download/problem-logs/:id', download);
