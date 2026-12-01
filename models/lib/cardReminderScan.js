const { createHash } = require('node:crypto');
const { CARD_REMINDER_ACTIVITY } = require('./activityFeed');

const SCAN_INTERVAL_MS = 60 * 1000;
const CATCH_UP_MS = 5 * SCAN_INTERVAL_MS;

function reminderSelector(now) {
  return {
    archived: false,
    deletedAt: null,
    type: { $nin: ['cardType-linkedCard', 'cardType-linkedBoard'] },
    reminderAt: { $gt: new Date(now.getTime() - CATCH_UP_MS), $lte: now },
  };
}

function reminderActivity(card) {
  const _id = createHash('sha256')
    .update(JSON.stringify([CARD_REMINDER_ACTIVITY, card._id, card.reminderAt.toISOString()]))
    .digest('hex');
  return {
    _id,
    activityType: CARD_REMINDER_ACTIVITY,
    boardId: card.boardId,
    cardId: card._id,
    listId: card.listId,
    swimlaneId: card.swimlaneId,
    timeKey: 'reminderAt',
    timeValue: card.reminderAt,
  };
}

async function scanCardReminders({ cards, activities, insertActivity, now = new Date() }) {
  const selector = reminderSelector(now);
  for await (const card of cards.find(selector)) {
    const activity = reminderActivity(card);
    if (await activities.findOne({ _id: activity._id }, { projection: { _id: 1 } })) continue;
    // The card might have moved, been archived or had its reminder edited
    // while the preceding activities were being delivered.
    const current = await cards.findOne({
      ...selector,
      _id: card._id,
      boardId: card.boardId,
      listId: card.listId,
      swimlaneId: card.swimlaneId,
      reminderAt: card.reminderAt,
    }, { projection: { _id: 1 } });
    if (!current) continue;
    try {
      await insertActivity(activity);
    } catch (error) {
      // Another server may have inserted the same activity concurrently.
      if (error.code !== 11000) throw error;
    }
  }
}

module.exports = { SCAN_INTERVAL_MS, reminderSelector, scanCardReminders };
