'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const { nextRun, validSchedule, calendarRange, DAY } = require('../models/lib/problemSchedule');
const { recordPublicBoard, recentBoards } = require('../server/lib/publicBoardTraffic');
const defaults = { enabled: true, frequency: 'daily', time: '02:30', weekday: 0, monthday: 31 };
const next = (after, changes = {}) => nextRun({ ...defaults, ...changes }, new Date(after))?.toISOString();

test('next slot is strictly in the future, including year and Sunday boundaries', () => {
  assert.equal(next('2027-12-31T02:30Z'), '2028-01-01T02:30:00.000Z');
  assert.equal(next('2027-01-03T02:29Z', { frequency: 'weekly' }), '2027-01-03T02:30:00.000Z');
  assert.equal(next('2027-01-03T02:30Z', { frequency: 'weekly' }), '2027-01-10T02:30:00.000Z');
  assert.equal(nextRun({ ...defaults, enabled: false }, new Date()), null);
});

test('month end clamps in February without drifting in March', () => {
  const monthly = { frequency: 'monthly' };
  assert.equal(next('2028-01-31T02:30Z', monthly), '2028-02-29T02:30:00.000Z');
  assert.equal(next('2027-02-01', monthly), '2027-02-28T02:30:00.000Z');
  assert.equal(next('2027-02-28T03:00Z', monthly), '2027-03-31T02:30:00.000Z');
  assert.equal(next('2027-12-29', { ...monthly, monthday: 1 }), '2028-01-01T02:30:00.000Z');
});

test('reject invalid times, days, flags and frequencies', () => {
  assert.ok(validSchedule(defaults));
  for (const bad of [{ time: '24:00' }, { time: '4:00' }, { time: '23:60' }, { time: '23:30:00' },
    { frequency: 'hourly' }, { weekday: 7 }, { weekday: -1 }, { enabled: 1 },
    { monthday: 0 }, { monthday: 32 }, { monthday: 2.5 }]) {
    assert.equal(validSchedule({ ...defaults, ...bad }), false);
  }
});

test('calendar uses half-open UTC ranges, Monday weeks and leap years', () => {
  const span = (view, step) => calendarRange('2024-12-31', view, step);
  assert.equal(span('week').start.toISOString(), '2024-12-30T00:00:00.000Z');
  assert.equal(+span('week').end, +span('week', 1).start);
  assert.equal(span('year').end - span('year').start, DAY * 366);
  assert.equal(span('month', -1).start.toISOString(), '2024-11-01T00:00:00.000Z');
  assert.equal(+span('day').end, +span('year', 1).start);
});

test('CPU context only includes recent public board subscriptions', () => {
  recordPublicBoard({ _id: 'private', permission: 'private' }, 1000);
  recordPublicBoard({ _id: 'a', permission: 'public' }, 1000);
  recordPublicBoard({ _id: 'a', permission: 'public' }, 2000);
  assert.equal(recentBoards(3000), 'a × 2');
  assert.equal(recentBoards(61000), '');
});

// Exercise the server code with the same compare-and-set semantics as updateOne.
function loadServer(file, deps) {
  const source = require('node:fs').readFileSync(require.resolve('../server/lib/' + file), 'utf8')
    .replace(/^import .*;$/gm, '').replace(/^export /gm, '');
  const context = {
    Date, ...deps,
    require: name => name === 'crypto' ? require(name)
      : name.startsWith('/models/') ? require('..' + name) : {},
  };
  require('node:vm').runInNewContext(source, context);
  return context;
}

test('replicas race for one slot, paused jobs do nothing, failures are recorded', async () => {
  const now = new Date('2027-03-01T04:00Z');
  const row = { _id: 'scan', schedule: defaults, next: now };
  let next = now, count = 0, last;
  const schedules = {
    async updateOne(filter, change) {
      if (filter.next && filter.next !== next) return { modifiedCount: 0 };
      if (change.$set.next) next = change.$set.next;
      last = change.$set.last;
      return { modifiedCount: 1 };
    },
  };
  const runs = { async insertOne() {}, async updateOne() {} };
  const db = { collection: name => name === 'dailyJobRuns' ? runs : schedules };
  const service = loadServer('maintenance', {
    Meteor: { startup() {}, methods() {}, users: { rawDatabase: () => db } },
  });
  service.registerMaintenance('scan', defaults.time, [], () => { count++; });
  await service.execute({ ...row, schedule: { ...defaults, enabled: false } }, now);
  assert.equal(count, 0);
  await Promise.all(Array.from({ length: 24 }, () => service.execute(row, now)));
  assert.equal(count, 1);
  assert.equal(last.status, 'completed');
  assert.equal(next.toISOString(), '2027-03-02T02:30:00.000Z');
  service.registerMaintenance('scan', defaults.time, [], () => { throw Error('failed'); });
  await service.execute({ ...row, next }, next);
  assert.equal(last.status, 'problems-filter-failed');
});

test('folding a repeated alert preserves separate UTC days and latest daily detail', async () => {
  const days = new Map();
  const daily = {
    async updateOne({ _id }, change) {
      const row = days.get(_id) || { count: 0 };
      days.set(_id, { ...row, ...change.$set, count: row.count + change.$inc.count });
    },
  };
  const service = loadServer('eventLogFold', {
    DDP: {}, currentReportRequest: () => null,
    EventLog: {
      rawDatabase: () => ({ collection: () => daily }),
      async findOneAsync() {},
      async upsertAsync(identity, change) { assert.equal(change.$set.dailySummary, true); },
    },
  });
  for (const [time, detail] of [['23:58', 'first'], ['23:59', 'latest'], ['00:00', 'tomorrow']]) {
    const date = time === '00:00' ? '2027-01-02' : '2027-01-01';
    await service.foldEvent({ stream: 'security', action: 'blocked', at: new Date(date + 'T' + time + 'Z'), detail });
  }
  assert.deepEqual([...days.values()].map(row => [row.count, row.detail]), [[2, 'latest'], [1, 'tomorrow']]);
});
