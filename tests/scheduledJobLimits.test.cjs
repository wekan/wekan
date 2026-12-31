'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');

function load(file, bindings) {
  const jobs = {};
  const warnings = [];
  const errors = [];
  const context = vm.createContext({
    ...bindings, Date,
    Meteor: { startup: fn => fn() },
    SyncedCron: { add: entry => { jobs[entry.name] = entry.job; } },
    console: { warn: (...args) => warnings.push(args), error: (...args) => errors.push(args) },
  });
  const source = fs.readFileSync(require.resolve('../server/' + file + '.js'), 'utf8');
  vm.runInContext(source.replace(/^import .*;$/gm, '').replace(/^export /gm, ''), context);
  return { context, jobs, warnings, errors };
}

const now = new Date(2026, 11, 26, 16, 10);
function schedule(actions, rows, extra = {}) {
  const trigger = { _id: 't', boardId: 'b', activityType: 'scheduledTrigger',
    scheduleKind: 'calendar', scheduleType: 'daily', atTime: '16:10', ...extra };
  const events = [];
  const calls = [];
  const fixture = load('scheduledRules', {
    ...require('../models/lib/boardActor'), ...require('../models/lib/ruleParts'),
    ...require('../models/lib/scheduledDueFilter'),
    ...require('../models/lib/cronSchedule'),
    Triggers: {
      rawCollection: () => ({ find: () => [trigger] }),
      updateAsync: async (id, update) => Object.assign(trigger, update.$set),
    },
    ReactiveCache: {
      getRule: async selector => {
        assert.equal(selector.boardId, trigger.boardId);
        return { actionId: actions[0], extraActionIds: actions.slice(1) };
      },
      getAction: async actionType => ({ actionType }),
      getBoard: async () => ({}),
      getList: async () => ({ _id: 'list' }),
    },
    Cards: { rawCollection: () => ({
      find(selector, options) {
        events.push('find');
        assert.equal(options.batchSize, 100);
        assert.equal(options.projection.title, undefined);
        return {
          async *[Symbol.asyncIterator]() {
            for (const row of rows) {
              events.push('read');
              yield row;
            }
          },
          async close() { events.push('close'); },
        };
      },
    }) },
    RulesHelper: { async performAction(activity, action, state) {
      events.push(action.actionType);
      calls.push({ card: activity.cardId, state });
    } },
  });
  return { ...fixture, events, calls, trigger, run: () => fixture.context.scanScheduledRules(now) };
}

function setTestTimezone(t, zone) {
  const previous = process.env.TZ;
  process.env.TZ = zone;
  t.after(() => {
    if (previous === undefined) delete process.env.TZ;
    else process.env.TZ = previous;
  });
}

test('a skipped New York time runs once at 03:00 and returns to 02:30 the next day', async t => {
  setTestTimezone(t, 'America/New_York');
  const f = schedule(['createCard'], null, { atTime: '02:30' });
  const scan = f.context.scanScheduledRules;
  await scan(new Date('2027-03-13T03:00:00-05:00'));
  await scan(new Date('2027-03-14T01:59:39-05:00'));
  assert.equal(f.calls.length, 0);
  await scan(new Date('2027-03-14T03:00:12-04:00'));
  assert.equal(f.calls.length, 1);
  assert.equal(f.trigger.lastRunKey, '2027-03-14 03:00');
  await scan(new Date('2027-03-14T03:00:50-04:00'));
  await scan(new Date('2027-03-14T03:01:00-04:00'));
  assert.equal(f.calls.length, 1);
  await scan(new Date('2027-03-15T02:30:00-04:00'));
  assert.equal(f.calls.length, 2);
});

test('only skipped and current times on the scheduled day match a half-hour jump', async t => {
  setTestTimezone(t, 'Australia/Lord_Howe');
  const tick = new Date('2027-10-03T02:30:00+11:00');
  for (const [atTime, count] of [['01:59', 0], ['02:00', 1], ['02:29', 1], ['02:30', 1], ['02:31', 0]]) {
    const f = schedule(['createCard'], null, { atTime });
    await f.context.scanScheduledRules(tick);
    assert.equal(f.calls.length, count, atTime);
  }
  for (const extra of [{ scheduleType: 'weekday' }, { scheduleKind: 'cron', cron: '15 2 * * *' }]) {
    const f = schedule(['createCard'], null, { atTime: '02:15', ...extra });
    await f.context.scanScheduledRules(tick);
    assert.deepEqual(f.errors, []);
    assert.equal(f.calls.length, 0);
  }
});

test('both occurrences of 01:30 in autumn share one run', async t => {
  setTestTimezone(t, 'America/New_York');
  const f = schedule(['createCard'], null, { atTime: '01:30' });
  await f.context.scanScheduledRules(new Date('2027-11-07T01:30:00-04:00'));
  await f.context.scanScheduledRules(new Date('2027-11-07T01:30:00-05:00'));
  assert.equal(f.calls.length, 1);
});

test('calendar board actions run once without requesting a single card, including a repeated tick', async () => {
  const f = schedule(['createCard', 'addSwimlane', 'moveAllCardsInList'], null, { listName: 'large' });
  assert.equal(typeof f.jobs['wekan-scheduled-rules'], 'function');
  await f.run();
  await f.run();
  assert.deepEqual(f.events, ['createCard', 'addSwimlane', 'moveAllCardsInList']);
  assert.ok(f.calls.every(c => c.card === undefined));
  assert.equal(f.trigger.lastRunKey, '2026-12-26 16:10');
});

test('one card at a time, state shared only within its action sequence', async () => {
  const f = schedule(['moveCardToTop', 'sendEmail', 'createCard'], [{ _id: 'a' }, { _id: 'b' }]);
  await f.run();
  assert.deepEqual(f.events, ['find', 'read', 'moveCardToTop', 'sendEmail', 'createCard',
    'read', 'moveCardToTop', 'sendEmail', 'close']);
  assert.equal(f.calls[0].state, f.calls[1].state);
  assert.notEqual(f.calls[0].state, f.calls[3].state);
});

test('a due rule requires a match and stops after the first match for board actions', async () => {
  const due = { scheduleKind: 'due', dueCondition: 'overdue' };
  const none = schedule(['createCard'], [{ _id: 'a' }], due);
  await none.run();
  assert.equal(none.calls.length, 0);
  const f = schedule(['createCard'], Array(200).fill({ _id: 'a', dueAt: new Date(0) }), due);
  await f.run();
  assert.deepEqual(f.events, ['find', 'read', 'createCard', 'close']);
});

test('excessive copy/link jobs stop before writing or retaining an entire list', async () => {
  const f = schedule(['createCard', 'copyCard', 'linkCard'], Array(10000).fill({ _id: 'card' }));
  await f.run();
  assert.equal(f.events.filter(x => x === 'read').length, 501);
  assert.equal(f.calls.length, 0);
  assert.equal(f.warnings.length, 1);
  assert.equal(f.trigger.lastRunKey, undefined);
});

async function recurrence() {
  const source = { _id: 'card', title: 'Daily', boardId: 'b', createdAt: new Date(0), recurrenceInterval: 'daily' };
  const inserts = [];
  const raw = {
    aggregate: () => [{ _id: 'oversized', sources: 1143582 }, { _id: 'b', sources: 1 }],
    find(selector, options) {
      assert.equal(selector.boardId, 'b');
      assert.equal(options.batchSize, 100);
      assert.equal(options.projection.description, undefined);
      return [{ ...source }];
    },
    async updateOne(selector, update) {
      if ((source.lastRecurrenceAt ?? null) !== selector.lastRecurrenceAt) return { modifiedCount: 0 };
      if (update.$unset) delete source.lastRecurrenceAt;
      else Object.assign(source, update.$set);
      return { modifiedCount: 1 };
    },
  };
  const Cards = { rawCollection: () => raw, findOneAsync: async () => ({ ...source }),
    insertAsync: async card => inserts.push(card) };
  return { source, inserts, Cards, ...load('cardRecurrenceSchedule', {
    ...await import('../models/lib/cardRecurrenceSchedule.js'), Cards,
    Boards: { findOneAsync: async () => ({}) },
  }) };
}

test('startup registers recurrence, skips an oversized board and produces only non-recurring copies', async () => {
  const f = await recurrence();
  const run = f.jobs['wekan-card-recurrence'];
  assert.equal(typeof run, 'function');
  await Promise.all([run(), run()]);
  assert.equal(f.inserts.length, 1);
  assert.equal(f.inserts[0].recurrenceInterval, 'none');
  assert.equal(f.source.recurrenceInterval, 'daily');
  assert.equal(f.warnings.length, 2);
  assert.deepEqual(f.errors, []);
});

test('daily jobs keep their hour: a run counts from its scheduled time, not from the clock', async () => {
  const first = new Date('2027-01-04T09:00:00Z');
  const nextDay = new Date('2027-01-05T09:00:00Z');

  const cards = await recurrence();
  const recur = cards.jobs['wekan-card-recurrence'];
  await recur(first);
  assert.equal(cards.source.lastRecurrenceAt.getTime(), first.getTime());
  await recur(new Date('2027-01-05T08:00:00Z'));
  assert.equal(cards.inserts.length, 1);
  await recur(nextDay);
  assert.equal(cards.inserts.length, 2);

  const checklist = { _id: 'list', resetInterval: 'daily', createdAt: new Date(0) };
  const resets = [];
  const { jobs } = load('checklistResetSchedule', {
    ...await import('../models/lib/checklistResetSchedule.js'),
    ChecklistItems: { updateAsync: async () => 1 },
    Checklists: {
      find: () => ({ fetchAsync: async () => [{ ...checklist }] }),
      updateAsync: async (id, update) => {
        Object.assign(checklist, update.$set);
        resets.push(checklist.lastResetAt.getTime());
      },
    },
  });
  const reset = jobs['wekan-checklist-auto-reset'];
  await reset(first);
  await reset(new Date('2027-01-05T08:00:00Z'));
  await reset(nextDay);
  assert.deepEqual(resets, [first.getTime(), nextDay.getTime()]);
});

test('old hourly job stamps keep their scheduled second without advancing new records', async () => {
  const { isCardRecurrenceDue } = await import('../models/lib/cardRecurrenceSchedule.js');
  const { isChecklistResetDue } = await import('../models/lib/checklistResetSchedule.js');
  const stamp = new Date('2027-01-04T09:00:00.250Z');
  for (const [due, interval, last] of [
    [isCardRecurrenceDue, 'recurrenceInterval', 'lastRecurrenceAt'],
    [isChecklistResetDue, 'resetInterval', 'lastResetAt'],
  ]) {
    for (const [period, day] of [['daily', '01-05'], ['weekly', '01-11'], ['monthly', '02-04']]) {
      const tick = new Date('2027-' + day + 'T09:00:00Z');
      const old = { [interval]: period, [last]: stamp };
      assert.equal(due(old, tick), true);
      assert.equal(due(old, new Date(+tick - 1)), false);
      assert.equal(due({ [interval]: period, createdAt: stamp }, tick), false);
      assert.equal(due({ ...old, [last]: new Date(+stamp + 1000) }, tick), false);
    }
  }
  const cards = await recurrence();
  cards.source.lastRecurrenceAt = stamp;
  const tick = new Date('2027-01-05T09:00:00Z');
  const run = cards.jobs['wekan-card-recurrence'];
  await run(tick);
  await run(tick);
  assert.equal(cards.inserts.length, 1);
  assert.equal(+cards.source.lastRecurrenceAt, +tick);
});

test('a failed insert releases the source for retry', async () => {
  const f = await recurrence();
  f.Cards.insertAsync = async () => { throw new Error('insertion failed'); };
  await f.context.scanCardRecurrenceSchedule(now);
  assert.equal(f.errors.length, 1);
  assert.equal(f.source.lastRecurrenceAt, undefined);
});

test('after downtime catch the missed minute once, without replaying a new trigger', async () => {
  const f = schedule(['createCard'], null);
  const at = new Date(2026, 11, 26, 16, 15);
  const previous = new Date(2026, 11, 26, 16, 5);
  await f.context.scanScheduledRules(at, undefined, previous);
  await f.context.scanScheduledRules(at, undefined, previous);
  assert.equal(f.calls.length, 1);
  assert.equal(f.trigger.lastRunKey, '2026-12-26 16:10');
  const fresh = schedule(['createCard'], null, { createdAt: at });
  await fresh.context.scanScheduledRules(at, undefined, previous);
  assert.equal(fresh.calls.length, 0);
});

test('an interrupted recurring card uses its reserved ID even after the clock advanced', async () => {
  const f = await recurrence();
  f.source.lastRecurrenceAt = now;
  const raw = f.Cards.rawCollection();
  raw.findOne = q => f.inserts.find(c => c._id === q._id);
  const payload = { cardId: 'card', boardId: 'b', copyId: 'copy', interval: 'daily', prior: null, now };
  await f.context.resumeRecurrence(payload);
  await f.context.resumeRecurrence(payload);
  assert.deepEqual(f.inserts.map(c => c._id), ['copy']);
});
