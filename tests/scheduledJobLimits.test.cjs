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
    Triggers: {
      rawCollection: () => ({ find: () => [trigger] }),
      updateAsync: async (id, update) => Object.assign(trigger, update.$set),
    },
    ReactiveCache: {
      getRule: async () => ({ actionId: actions[0], extraActionIds: actions.slice(1) }),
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

test('a failed insert releases the source for retry', async () => {
  const f = await recurrence();
  f.Cards.insertAsync = async () => { throw new Error('insertion failed'); };
  await f.context.scanCardRecurrenceSchedule(now);
  assert.equal(f.errors.length, 1);
  assert.equal(f.source.lastRecurrenceAt, undefined);
});
