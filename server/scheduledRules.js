import { boardActorId } from '/models/lib/boardActor';
import { Meteor } from 'meteor/meteor';
import { ReactiveCache } from '/imports/reactiveCache';
import { SyncedCron } from '/server/cron/syncedCron';
import { RulesHelper } from '/server/rulesHelper';
import Triggers from '/models/triggers';
import Cards from '/models/cards';
import { matchesScheduledDate } from '/models/lib/scheduledDueFilter';
import { ruleActionIds, ruleForTriggerSelector } from '/models/lib/ruleParts';
import { isValidCron, cronMatches } from '/models/lib/cronSchedule';

const MAX_SCHEDULED_COPIES = 1000;
const DAY_MS = 24 * 60 * 60 * 1000;
const BOARD_LEVEL_ACTIONS = ['createCard', 'addSwimlane', 'moveAllCardsInList'];

function pad(n) {
  return String(n).padStart(2, '0');
}

// Has this calendar-scheduled trigger reached its day/date condition right now?
function calendarDue(trigger, now) {
  const dow = now.getDay(); // 0 = Sunday … 6 = Saturday
  const dom = now.getDate();
  switch (trigger.scheduleType) {
    case 'once': {
      const today = `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(dom)}`;
      return trigger.onDate === today;
    }
    case 'daily':
      return true;
    case 'weekday':
      return dow >= 1 && dow <= 5;
    case 'weekly':
      return dow === Number(trigger.weekday);
    case 'monthly':
      return dom === Number(trigger.dayOfMonth);
    default:
      return false;
  }
}

// Days a card has spent in its current list, from the most recent move/create
// activity for that card (falls back to the card creation date).
async function daysInList(card) {
  const acts = await ReactiveCache.getActivities(
    { cardId: card._id, activityType: { $in: ['moveCard', 'createCard'] } },
    { sort: { createdAt: -1 }, limit: 1 },
  );
  const since = acts && acts.length ? acts[0].createdAt : card.createdAt;
  if (!since) return 0;
  return (Date.now() - new Date(since).getTime()) / DAY_MS;
}

// Resolve which cards a scheduled trigger should act on.
async function* selectCards(trigger, now, after) {
  const selector = { boardId: trigger.boardId, archived: false };
  if (trigger.listName && trigger.listName !== '*') {
    const list = await ReactiveCache.getList({
      title: trigger.listName,
      boardId: trigger.boardId,
    });
    if (!list) return;
    selector.listId = list._id;
  }
  // RulesHelper reads the current card when applying each action. Only
  // carry IDs and fields needed to decide whether this trigger matches.
  const projection = { _id: 1, createdAt: 1 };
  if (trigger.scheduleKind === 'due') Object.assign(projection, { dueAt: 1, startAt: 1 });
  if (after) selector._id = { $gt: after };
  const cursor = Cards.rawCollection().find(selector, { projection, batchSize: 100, sort: { _id: 1 } });
  try {
    for await (const card of cursor) {
      // A copy made by this run must not become input to the same run.
      if (card.createdAt > now) continue;
      if (trigger.scheduleKind === 'due' && !matchesScheduledDate(card, trigger, now.getTime())) continue;
      if (trigger.scheduleKind === 'aging' && (await daysInList(card)) < (Number(trigger.days) || 0)) continue;
      yield card._id;
    }
  } finally {
    await cursor.close();
  }
}

async function runDueTrigger(trigger, slotKey, now, job, control) {
  const saved = job?.progress;
  // The trigger may be one of several the rule has; the rule runs each of its
  // actions in order (models/lib/ruleParts.js).
  const rule = await ReactiveCache.getRule({ ...ruleForTriggerSelector(trigger._id), boardId: trigger.boardId });
  // A disabled rule keeps its configuration and never fires (#2322) - on a
  // schedule too, as activity rules already did (RulesHelper.findMatchingRules).
  if (!rule || rule.enabled === false) return;
  const actions = [];
  for (const actionId of ruleActionIds(rule)) {
    // eslint-disable-next-line no-await-in-loop
    const action = await ReactiveCache.getAction(actionId);
    if (action) actions.push(action);
  }
  if (!actions.length) return;
  const version = JSON.stringify([rule._id, rule.updatedAt, actions.map(a => [a._id, a.updatedAt])]);
  if (saved && saved.version !== version) return;

  const board = await ReactiveCache.getBoard(trigger.boardId);
  // Boards have no createdBy: this was undefined, and a scheduled rule ran as
  // nobody (models/lib/boardActor.js).
  const userId = boardActorId(board) || undefined;
  const activity = { activityType: 'scheduledTrigger', boardId: trigger.boardId, userId };
  const boardOnly = actions.every(action => BOARD_LEVEL_ACTIONS.includes(action.actionType));
  const needsMatch = trigger.scheduleKind === 'due' || trigger.scheduleKind === 'aging';
  let cardIds = boardOnly && !needsMatch ? [] : selectCards(trigger, now, saved?.cardId);
  const copies = actions.filter(action => ['copyCard', 'linkCard'].includes(action.actionType)).length;
  if (copies) {
    // Limit fan-out before any action runs. A rule copying into its own
    // input list must never see its own output, even on a long scan.
    const ids = [];
    for await (const id of cardIds) {
      if ((ids.length + 1) * copies > MAX_SCHEDULED_COPIES) {
        console.warn('scheduledRules: skipped excessive card creation for trigger', trigger._id);
        return;
      }
      ids.push(id);
    }
    cardIds = ids;
  }

  let first = saved?.first ?? true;
  async function apply(cardId, next = 0, ruleRun = {}) {
    for (let i = next; i < actions.length; i++) {
      const action = actions[i];
      const global = BOARD_LEVEL_ACTIONS.includes(action.actionType);
      if (global ? !first : !cardId) continue;
      const progress = { version, cardId, first, next: i + 1 };
      // Never deliberately resend mail or repeat creation on an ambiguous
      // crash between dispatch and acknowledgement.
      const once = ['sendEmail', 'createCard', 'addSwimlane', 'copyCard', 'linkCard', 'addComment'].includes(action.actionType);
      if (once && control) await control.checkpoint({ ...progress, movedTo: ruleRun.movedTo });
      if (global) await RulesHelper.performAction(activity, action);
      else await RulesHelper.performAction({ ...activity, cardId }, action, ruleRun);
      if (!once && control) await control.checkpoint({ ...progress, movedTo: ruleRun.movedTo });
    }
    first = false;
  }
  // An earlier action can have moved the card out of the selection. Finish
  // its action sequence before reopening the ordered cursor after that ID.
  if (saved) await apply(saved.cardId, saved.next, { movedTo: saved.movedTo });
  if (!saved || !boardOnly) {
    for await (const cardId of cardIds) {
      await apply(cardId);
      if (boardOnly) break;
    }
  }
  if (first && !needsMatch) await apply(null);
  await Triggers.updateAsync(trigger._id, {
    $set: { lastRunKey: slotKey, lastRunAt: now },
  });
}

// Include skipped local times only in the first minute after a forward
// clock change. Compare adjacent instants so a late job on an ordinary
// day cannot replay earlier rules. Offset changes can be less than an hour.
function matchingLocalTimes(now, hhmm) {
  const times = new Set([hhmm]);
  const previous = new Date(now.getTime() - 60000);
  const skipped = previous.getTimezoneOffset() - now.getTimezoneOffset();
  const current = now.getHours() * 60 + now.getMinutes();
  for (let minute = Math.max(0, current - skipped); minute < current; minute++) {
    times.add(`${pad(Math.floor(minute / 60))}:${pad(minute % 60)}`);
  }
  return times;
}

export async function resumeScheduledRule(job, control) {
  const { id, slotKey, now, boardId, updatedAt } = job.payload;
  const trigger = await Triggers.findOneAsync({ _id: id, boardId, activityType: 'scheduledTrigger' });
  if (!trigger || trigger.lastRunKey === slotKey || trigger.lastRunAt >= now ||
      +new Date(trigger.updatedAt || 0) !== +new Date(updatedAt || 0)) return;
  await runDueTrigger(trigger, slotKey, now, job, control);
}

async function dispatch(trigger, slotKey, now) {
  const { startOperation } = require('/server/lib/restartOperations');
  await startOperation('rule', trigger._id, {
    id: trigger._id, boardId: trigger.boardId, updatedAt: trigger.updatedAt, slotKey, now,
  }, null);
}

// Evaluate every scheduled trigger once per minute.
export async function scanScheduledRules(now = new Date(), run = runDueTrigger, previous) {
  const hhmm = `${pad(now.getHours())}:${pad(now.getMinutes())}`;
  const localTimes = matchingLocalTimes(now, hhmm);
  const slotKey = `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(
    now.getDate(),
  )} ${hhmm}`;

  const triggers = Triggers.rawCollection().find({ activityType: 'scheduledTrigger' }, { batchSize: 50 });
  for await (const trigger of triggers) {
    try {
      if (trigger.lastRunKey === slotKey || trigger.lastRunAt >= now) continue; // already ran this minute
      // Coalesce missed occurrences to the latest due minute during an outage.
      // Do not backdate newly configured triggers or replay every minute of a
      // high-frequency schedule after a long shutdown.
      if (previous && +now - previous >= 120000) {
        const missed = missedSlot(trigger, previous, now);
        if (missed) {
          await run(trigger, missed.key, missed.at);
          continue;
        }
      }
      // A cron schedule (models/lib/cronSchedule.js), in UTC as GitHub Actions
      // runs it: an imported workflow keeps its exact times.
      if (trigger.scheduleKind === 'cron') {
        if (!trigger.cron || !isValidCron(trigger.cron) || !cronMatches(trigger.cron, now)) continue;
        // eslint-disable-next-line no-await-in-loop
        await run(trigger, slotKey, now);
        continue;
      }
      if (trigger.atTime && !localTimes.has(trigger.atTime)) continue;
      if (trigger.scheduleKind === 'calendar' && !calendarDue(trigger, now)) continue;
      // 'due' and 'aging' fire daily at atTime; card-level filtering is in selectCards.
      // eslint-disable-next-line no-await-in-loop
      await run(trigger, slotKey, now);
    } catch (e) {
      // Never let one bad rule crash the cron job.
      // eslint-disable-next-line no-console
      console.error('scheduledRules: error running trigger', trigger._id, e);
    }
  }
}

function missedSlot(trigger, previous, now) {
  const cron = trigger.scheduleKind === 'cron';
  if (cron && (!trigger.cron || !isValidCron(trigger.cron))) return null;
  const lower = Math.max(+previous, +(trigger.lastRunAt || 0), +(trigger.updatedAt || 0),
    +(trigger.createdAt || 0), +now - DAY_MS);
  for (let ms = +now; ms > lower; ms -= 60000) {
    const at = new Date(ms);
    const hhmm = pad(at.getHours()) + ':' + pad(at.getMinutes());
    if (cron ? !cronMatches(trigger.cron, at) :
      (trigger.atTime && !matchingLocalTimes(at, hhmm).has(trigger.atTime)) ||
      (trigger.scheduleKind === 'calendar' && !calendarDue(trigger, at))) continue;
    const key = at.getFullYear() + '-' + pad(at.getMonth() + 1) + '-' + pad(at.getDate()) + ' ' + hhmm;
    if (key === trigger.lastRunKey) return null;
    return { key, at };
  }
  return null;
}

Meteor.startup(() => {
  try {
    SyncedCron.add({
      name: 'wekan-scheduled-rules',
      schedule(parser) {
        return parser.text('every 1 minute');
      },
      async job(intendedAt = new Date()) {
        const { scheduledTick } = require('/server/lib/restartOperations');
        return scheduledTick(intendedAt, previous => scanScheduledRules(intendedAt, dispatch, previous));
      },
    });
  } catch (e) {
    // eslint-disable-next-line no-console
    console.error('scheduledRules: failed to register cron job', e);
  }
});
