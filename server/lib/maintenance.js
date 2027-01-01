import { Meteor } from 'meteor/meteor';
import { check } from 'meteor/check';
const { nextRun, validSchedule, DAY } = require('/models/lib/problemSchedule');

const jobs = new Map();
const schedules = () => Meteor.users.rawDatabase().collection('maintenanceSchedules');
const runs = () => Meteor.users.rawDatabase().collection('dailyJobRuns');

export function registerMaintenance(id, time, labels, run, blockedBy = () => '') {
  jobs.set(id, { time, labels, run, blockedBy });
}

export function jobLabels(id) {
  return jobs.get(id)?.labels || [id];
}

export async function requireAdmin(context) {
  if (!context.userId || !(await Meteor.users.findOneAsync(
    { _id: context.userId, isAdmin: true }, { fields: { _id: 1 } },
  ))) throw new Meteor.Error('not-authorized');
}

async function status() {
  const rows = await schedules().find({ _id: { $in: [...jobs.keys()] } }).sort({ 'schedule.time': 1, _id: 1 }).toArray();
  return rows.map(row => {
    const job = jobs.get(row._id);
    const blocked = job.blockedBy();
    const last = row.last;
    if (last?.status === 'running' && Date.now() - last.at.getTime() >= DAY) last.status = 'problems-filter-failed';
    return { ...row, labels: job.labels, blocked, next: blocked ? null : row.next };
  });
}

Meteor.methods({
  async maintenanceStatus() {
    await requireAdmin(this);
    return status();
  },
  async saveMaintenance(id, schedule) {
    check(id, String);
    check(schedule, { enabled: Boolean, frequency: String, time: String, weekday: Number, monthday: Number });
    await requireAdmin(this);
    if (!jobs.has(id) || !validSchedule(schedule)) throw new Meteor.Error('invalid-schedule');
    await schedules().updateOne({ _id: id }, { $set: { schedule, next: nextRun(schedule, new Date()) } });
    return status();
  },
});

// Advancing the due time is the claim. An edit or another replica winning the
// race invalidates the selector. Missed slots coalesce into one run.
async function execute(row, now) {
  const job = jobs.get(row._id);
  if (!job || !row.schedule.enabled || !row.next || row.next > now) return;
  if (row.last?.status === 'running' && now - row.last.at < DAY) return;
  const blocked = job.blockedBy();
  const last = { at: now, status: 'running' };
  const change = { next: nextRun(row.schedule, now) };
  if (!blocked) change.last = last;
  const claim = await schedules().updateOne(
    { _id: row._id, next: row.next, 'schedule.enabled': true },
    { $set: change },
  );
  if (!claim.modifiedCount || blocked) return;
  const _id = row._id + ':' + now.toISOString();
  await runs().insertOne({ _id, job: row._id, ...last })
    .catch(error => console.error('Maintenance history:', error));
  try {
    const result = await job.run();
    last.status = result?.ran === false ? 'paused'
      : result?.value?.stoppedEarly ? 'problems-filter-failed' : 'completed';
    last.detail = result?.reason || result?.value?.stoppedEarly || '';
  } catch (error) {
    console.error('Maintenance failed', row._id, error);
    last.status = 'problems-filter-failed';
  }
  last.finished = new Date();
  await Promise.all([
    runs().updateOne({ _id }, { $set: last }),
    schedules().updateOne({ _id: row._id, 'last.at': now }, { $set: { last } }),
  ]);
}

async function start() {
  await schedules().createIndex({ next: 1 });
  await runs().createIndex({ at: 1 });
  for (const [_id, job] of jobs) {
    const schedule = { enabled: true, frequency: 'daily', time: job.time, weekday: 0, monthday: 1 };
    await schedules().updateOne({ _id }, {
      $setOnInsert: { schedule, next: nextRun(schedule, new Date()) },
    }, { upsert: true });
  }
  // One indexed due-time lookup per minute for the whole set of jobs.
  async function tick() {
    try {
      const now = new Date();
      const due = await schedules().find({ next: { $lte: now }, 'schedule.enabled': true }).toArray();
      for (const row of due) execute(row, now).catch(error => console.error('Maintenance:', error));
    } catch (error) {
      console.error('Maintenance schedule:', error);
    } finally {
      Meteor.setTimeout(tick, 60000 - Date.now() % 60000);
    }
  }
  await tick();
}

Meteor.startup(() => Meteor.defer(() => {
  const initialize = () => start().catch(error => {
    console.error('Maintenance startup:', error);
    Meteor.setTimeout(initialize, 60000);
  });
  initialize();
}));
