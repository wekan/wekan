// Nextcloud Deck-style auto-archive (models/lib/autoArchive.js): every hour,
// archive the cards of boards with "Archive cards after N days without
// activity" set that nobody has touched for that long. Same quave:synced-cron
// infrastructure as server/checklistResetSchedule.js.
import { Meteor } from 'meteor/meteor';
import { DDP } from 'meteor/ddp';
import Boards from '/models/boards';
import Cards from '/models/cards';
import { SyncedCron } from '/server/cron/syncedCron';

const {
  AUTO_ARCHIVE_BATCH, AUTO_ARCHIVE_BOARD_SELECTOR, normalizeAutoArchiveDays, autoArchiveCardSelector, autoArchiveCutoff,
} = require('/models/lib/autoArchive');

// The archive is recorded as the board creator's, the same attribution the
// scheduled rules (server/scheduledRules.js) use for what the board itself
// does on a timer.
async function asUser(userId, fn) {
  if (userId && typeof DDP._CurrentMethodInvocation?.withValue === 'function') {
    return DDP._CurrentMethodInvocation.withValue({ userId }, fn);
  }
  return fn();
}

export async function autoArchiveBoard(board, now = new Date()) {
  const days = normalizeAutoArchiveDays(board.autoArchiveInactiveDays);
  if (!days) return 0;
  const selector = autoArchiveCardSelector(board._id, days, now);
  const cutoff = autoArchiveCutoff(days, now);
  const cards = await Cards.find(selector, {
    sort: { dateLastActivity: 1 }, limit: AUTO_ARCHIVE_BATCH,
  }).fetchAsync();
  let archived = 0;
  for (const card of cards) {
    try {
      // Check the actual date even if the database matched an array value.
      if (!(card.dateLastActivity instanceof Date) || !(card.dateLastActivity < cutoff)) continue;
      // Guard the write against edits, moves and manual archives since the scan.
      // Each subtask has its own activity date and must qualify independently.
      archived += await asUser(require('/models/lib/boardActor').boardActorId(board), () =>
        Cards.updateAsync({ ...selector, _id: card._id, dateLastActivity: card.dateLastActivity },
          { $set: { archived: true, archivedAt: now } }));
    } catch (e) {
      // One card that cannot be archived must not stop the rest.
      // eslint-disable-next-line no-console
      console.error('autoArchiveCards: could not archive card', card._id, e.message);
    }
  }
  return archived;
}

export async function scanAutoArchive(now = new Date()) {
  const boards = await Boards.find(AUTO_ARCHIVE_BOARD_SELECTOR, {
    fields: { _id: 1, autoArchiveInactiveDays: 1, members: 1 },
  }).fetchAsync();
  for (const board of boards) {
    // eslint-disable-next-line no-await-in-loop
    await autoArchiveBoard(board, now);
  }
}

Meteor.startup(() => {
  try {
    SyncedCron.add({
      name: 'wekan-card-auto-archive',
      schedule(parser) {
        return parser.text('every 1 hour');
      },
      job() {
        return scanAutoArchive(new Date());
      },
    });
  } catch (e) {
    // eslint-disable-next-line no-console
    console.error('autoArchiveCards: failed to register cron job', e);
  }
});
