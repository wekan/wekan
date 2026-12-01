const assert = require('node:assert/strict');
const { test } = require('node:test');
const { reminderSelector, scanCardReminders } = require('../models/lib/cardReminderScan');

const now = new Date('2026-12-01T10:00:00Z');
const card = { _id: 'card', boardId: 'board', listId: 'list', swimlaneId: 'lane', reminderAt: now };

test('reminder scan bounds the catch-up interval and selects only live, ordinary cards', () => {
  assert.deepEqual(reminderSelector(now), {
    archived: false,
    deletedAt: null,
    type: { $nin: ['cardType-linkedCard', 'cardType-linkedBoard'] },
    reminderAt: { $gt: new Date('2026-12-01T09:55:00Z'), $lte: now },
  });
});

test('overlapping scans insert one activity per card and time, and recheck changed cards', async () => {
  const values = new Map();
  const moved = { ...card, _id: 'moved' };
  const options = {
    now,
    cards: {
      find: () => [card, moved],
      findOne: async selector => {
        assert.equal(selector.reminderAt, card.reminderAt);
        return selector._id === card._id ? card : null;
      },
    },
    activities: { findOne: async selector => values.get(selector._id) },
    insertActivity: async activity => {
      if (values.has(activity._id)) throw Object.assign(new Error('duplicate key'), { code: 11000 });
      values.set(activity._id, activity);
    },
  };
  await Promise.all([scanCardReminders(options), scanCardReminders(options)]);
  await scanCardReminders(options);
  assert.equal(values.size, 1);
  const [activity] = values.values();
  assert.equal(activity.activityType, 'cardReminder');
  assert.equal(activity.timeValue, now);
  assert.equal(activity.cardId, card._id);
});
