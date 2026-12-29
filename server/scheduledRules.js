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
async function* selectCards(trigger, now) {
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
  const cursor = Cards.rawCollection().find(selector, { projection, batchSize: 100 });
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

async function runDueTrigger(trigger, slotKey, now) {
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

  const board = await ReactiveCache.getBoard(trigger.boardId);
  // Boards have no createdBy: this was undefined, and a scheduled rule ran as
  // nobody (models/lib/boardActor.js).
  const userId = boardActorId(board) || undefined;
  const activity = { activityType: 'scheduledTrigger', boardId: trigger.boardId, userId };
  const boardOnly = actions.every(action => BOARD_LEVEL_ACTIONS.includes(action.actionType));
  const needsMatch = trigger.scheduleKind === 'due' || trigger.scheduleKind === 'aging';
  let cardIds = boardOnly && !needsMatch ? [] : selectCards(trigger, now);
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

  let first = true;
  for await (const cardId of cardIds) {
    // Only this card's actions share move/email state. Never build a map
    // of every matching card or repeat a board action for each match.
    const ruleRun = {};
    for (const action of actions) {
      if (BOARD_LEVEL_ACTIONS.includes(action.actionType)) {
        if (first) await RulesHelper.performAction(activity, action);
      } else {
        await RulesHelper.performAction({ ...activity, cardId }, action, ruleRun);
      }
    }
    first = false;
    if (boardOnly) break;
  }
  if (first && !needsMatch) {
    // A daily createCard is one action, even on an empty or million-card list.
    for (const action of actions) {
      if (BOARD_LEVEL_ACTIONS.includes(action.actionType)) await RulesHelper.performAction(activity, action);
    }
  }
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

// Evaluate every scheduled trigger once per minute.
export async function scanScheduledRules(now = new Date()) {
  const hhmm = `${pad(now.getHours())}:${pad(now.getMinutes())}`;
  const localTimes = matchingLocalTimes(now, hhmm);
  const slotKey = `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(
    now.getDate(),
  )} ${hhmm}`;

  const triggers = Triggers.rawCollection().find({ activityType: 'scheduledTrigger' }, { batchSize: 50 });
  for await (const trigger of triggers) {
    try {
      if (trigger.lastRunKey === slotKey) continue; // already ran this minute
      // A cron schedule (models/lib/cronSchedule.js), in UTC as GitHub Actions
      // runs it: an imported workflow keeps its exact times.
      if (trigger.scheduleKind === 'cron') {
        if (!trigger.cron || !isValidCron(trigger.cron) || !cronMatches(trigger.cron, now)) continue;
        // eslint-disable-next-line no-await-in-loop
        await runDueTrigger(trigger, slotKey, now);
        continue;
      }
      if (trigger.atTime && !localTimes.has(trigger.atTime)) continue;
      if (trigger.scheduleKind === 'calendar' && !calendarDue(trigger, now)) continue;
      // 'due' and 'aging' fire daily at atTime; card-level filtering is in selectCards.
      // eslint-disable-next-line no-await-in-loop
      await runDueTrigger(trigger, slotKey, now);
    } catch (e) {
      // Never let one bad rule crash the cron job.
      // eslint-disable-next-line no-console
      console.error('scheduledRules: error running trigger', trigger._id, e);
    }
  }
}

Meteor.startup(() => {
  try {
    SyncedCron.add({
      name: 'wekan-scheduled-rules',
      schedule(parser) {
        return parser.text('every 1 minute');
      },
      job() {
        return scanScheduledRules(new Date());
      },
    });
  } catch (e) {
    // eslint-disable-next-line no-console
    console.error('scheduledRules: failed to register cron job', e);
  }
});
