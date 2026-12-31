// Kanboard-style whole-card recurrence: periodic job that scans cards with a
// recurrenceInterval set and, once each one is due, creates a fresh copy of it
// in the same list (a new "next occurrence") and stamps lastRecurrenceAt on
// the source card. Reuses the same quave:synced-cron infrastructure
// server/checklistResetSchedule.js already registers a job on, rather than a
// separate Meteor.setInterval.
import { Meteor } from 'meteor/meteor';
import Cards from '/models/cards';
import Boards from '/models/boards';
import { CARD_RECURRENCE_INTERVALS, isCardRecurrenceDue } from '/models/lib/cardRecurrenceSchedule';
import { SyncedCron } from '/server/cron/syncedCron';

// Create the next occurrence of `card`: a new card in the same
// board/swimlane/list, carrying over title, description, labels and custom
// fields, but starting fresh otherwise (no members/assignees, no checklists,
// no due dates). Only the source schedules subsequent occurrences.
export async function createCardRecurrence(card, now = new Date(), occurrence) {
  if (!isCardRecurrenceDue(card, now)) return;
  const board = await Boards.findOneAsync(card.boardId);
  if (!board || board.archived) return;
  const nextCardNumber =
    board && typeof board.getNextCardNumber === 'function'
      ? await board.getNextCardNumber()
      : undefined;

  if (!occurrence && Meteor.isServer) {
    const { Random } = require('meteor/random');
    return require('/server/lib/restartOperations').startOperation('recurrence', card._id, {
      cardId: card._id, boardId: card.boardId, interval: card.recurrenceInterval, prior: card.lastRecurrenceAt || null,
      copyId: Random.id(), now,
    }, card.userId);
  }
  const newCardDoc = {
    ...(occurrence && { _id: occurrence.copyId }),
    title: card.title,
    description: card.description,
    boardId: card.boardId,
    swimlaneId: card.swimlaneId,
    listId: card.listId,
    labelIds: card.labelIds || [],
    customFields: card.customFields || [],
    userId: card.userId,
    sort: card.sort,
    recurrenceInterval: 'none',
  };
  if (nextCardNumber !== undefined) {
    newCardDoc.cardNumber = nextCardNumber;
  }

  // Claim the observed interval before inserting. A second worker or a
  // restart cannot create another copy for a stamp already advanced.
  const source = { _id: card._id, boardId: card.boardId, archived: { $ne: true },
    recurrenceInterval: card.recurrenceInterval, lastRecurrenceAt: card.lastRecurrenceAt ?? null };
  const raw = Cards.rawCollection();
  if (!occurrence?.claimed) {
    const claim = await raw.updateOne(source, { $set: { lastRecurrenceAt: now } });
    if (!claim.modifiedCount) return;
  }
  try {
    return await Cards.insertAsync(newCardDoc);
  } catch (error) {
    if (occurrence && await raw.findOne({ _id: occurrence.copyId })) return occurrence.copyId;
    // Restore only this claim. Never overwrite a later edit or another run.
    await raw.updateOne({ ...source, lastRecurrenceAt: now }, card.lastRecurrenceAt == null
      ? { $unset: { lastRecurrenceAt: '' } }
      : { $set: { lastRecurrenceAt: card.lastRecurrenceAt } });
    throw error;
  }
}

// Reuse the reserved card ID even if the process stopped after advancing
// the source timestamp or between inserting the copy and acknowledging it.
export async function resumeRecurrence({ cardId, boardId, interval, prior, copyId, now }) {
  if (await Cards.rawCollection().findOne({ _id: copyId })) return copyId;
  const source = await Cards.findOneAsync({ _id: cardId, boardId, recurrenceInterval: interval, archived: { $ne: true } });
  if (!source) return;
  const claimed = +source.lastRecurrenceAt === +now;
  if (!claimed && +(source.lastRecurrenceAt || 0) !== +prior) return;
  return createCardRecurrence({ ...source, lastRecurrenceAt: prior }, now, { copyId, claimed });
}

// Old copies also inherited recurrence. There is no reliable way to tell
// those apart from intentional templates. Leave such boards untouched,
// without preventing small boards on the same server from running.
const MAX_SOURCES_PER_BOARD = 1000;
const recurring = {
  recurrenceInterval: { $exists: true, $in: CARD_RECURRENCE_INTERVALS.filter(value => value !== 'none') },
  archived: { $ne: true },
};
export async function scanCardRecurrenceSchedule(now = new Date()) {
  const raw = Cards.rawCollection();
  const boards = raw.aggregate([
    { $match: recurring },
    { $group: { _id: '$boardId', sources: { $sum: 1 } } },
  ], { batchSize: 100 });
  for await (const { _id: boardId, sources } of boards) {
    if (!boardId || sources > MAX_SOURCES_PER_BOARD) {
      console.warn('cardRecurrenceSchedule: paused board', boardId, 'recurring cards:', sources);
      continue;
    }
    const cards = raw.find({ ...recurring, boardId }, {
      projection: { createdAt: 1, lastRecurrenceAt: 1, recurrenceInterval: 1 },
      batchSize: 100, limit: MAX_SOURCES_PER_BOARD,
    });
    for await (const candidate of cards) {
      if (!isCardRecurrenceDue(candidate, now)) continue;
      try {
        const card = await Cards.findOneAsync({ _id: candidate._id, boardId, ...recurring });
        if (card) await createCardRecurrence(card, now);
      } catch (e) {
        console.error('cardRecurrenceSchedule: error recurring card', candidate._id, e);
      }
    }
  }
}

Meteor.startup(() => {
  try {
    SyncedCron.add({
      name: 'wekan-card-recurrence',
      schedule(parser) {
        return parser.text('every 1 hour');
      },
      // The scheduled time, not the clock: each run starts late by a different
      // number of milliseconds, so one interval could look a moment too short
      // and the card waited for the next hour.
      job(intendedAt = new Date()) {
        return scanCardRecurrenceSchedule(intendedAt);
      },
    });
  } catch (e) {
    // eslint-disable-next-line no-console
    console.error('cardRecurrenceSchedule: failed to register cron job', e);
  }
});
