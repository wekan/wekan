'use strict';

const { dataHealthDetailRows } = require('../../models/lib/dataHealth');
const { counterName, isCardNumber } = require('../../models/lib/cardNumberAssign');
const { ensure } = require('./archivedCopies');
const { collisions } = require('./problemDetails');

const children = { checklist: 'checklists', comment: 'card_comments', 'text-note': 'card_text_notes' };
const actions = {
  'sort-not-a-number': 'reset-nonfinite-sort',
  'card-no-archived-flag': 'backfill-archived-false',
  'card-duplicate-number': 'renumber-later-open-cards',
  'card-link-gone': 'convert-to-normal-card',
  'attachment-card-gone': 'back-up-files-and-trash',
};
for (const type of Object.keys(children)) {
  actions[type + '-card-gone'] = 'back-up-and-remove-orphans';
  actions[type + '-wrong-board'] = 'match-parent-board';
}

async function renumber(db, plan) {
  const counters = db.collection('counters');
  let previous, count = 0;
  for await (const { first, card } of collisions(db)) {
    const { boardId, cardNumber, _id } = card;
    if (!isCardNumber(cardNumber) || typeof boardId !== 'string' || !boardId) continue;
    const key = { _id: counterName(boardId) };
    if (previous !== boardId) {
      const top = await db.collection('cards').findOne({ boardId, cardNumber: { $gt: 0 } },
        { sort: { cardNumber: -1 }, projection: { cardNumber: 1 } });
      ensure(isCardNumber(top?.cardNumber));
      await counters.updateOne(key, { $max: { next_val: top.cardNumber } }, { upsert: true });
      previous = boardId;
    }
    // Reserve through the live counter. Never roll reservations back on failure
    // or restore, since another writer may already have taken a later number.
    const result = await counters.findOneAndUpdate(key, { $inc: { next_val: 1 } }, { returnDocument: 'after' });
    const next = (result.value || result).next_val;
    ensure(isCardNumber(next) && next > cardNumber);
    count += (await plan.collection('cards').updateOne({ _id, boardId, archived: false, cardNumber },
      { $set: { cardNumber: next } }, { boardId, keeper: first._id })).modifiedCount;
  }
  return count;
}

async function planAdditional(db, plan, id, options) {
  ensure(options.confirmed && Object.hasOwn(actions, id), 'not-authorized');
  if (id === 'card-duplicate-number') return renumber(db, plan);
  if (id === 'card-no-archived-flag') {
    return (await plan.collection('cards').updateMany({ archived: { $exists: false } }, { $set: { archived: false } })).modifiedCount;
  }
  let count = 0;
  if (id === 'sort-not-a-number') {
    for (const name of ['cards', 'lists', 'swimlanes']) {
      count += (await plan.collection(name).updateMany({ sort: { $in: [NaN, Infinity, -Infinity] } }, { $set: { sort: 0 } })).modifiedCount;
    }
    return count;
  }
  const link = id === 'card-link-gone';
  const type = Object.keys(children).find(key => id.startsWith(key + '-'));
  const name = children[type];
  for await (const row of dataHealthDetailRows(db, link ? id : 'orphan-records', 0, Number.MAX_SAFE_INTEGER)) {
    if (row.id !== id || typeof row.cardId !== 'string' || !row.cardId) continue;
    const { cardId, recordId: _id, expectedBoardId, boardId } = row;
    if (typeof _id !== 'string') continue;
    if (link) {
      if (typeof row.targetId !== 'string' || typeof boardId !== 'string') continue;
      const type = row.targetType === 'board' ? 'cardType-linkedBoard' : 'cardType-linkedCard';
      count += (await plan.collection('cards').updateOne({ _id, boardId, type, linkedId: row.targetId },
        { $set: { type: 'cardType-card' }, $unset: { linkedId: '' } }, { boardId })).modifiedCount;
    } else if (id.endsWith('-wrong-board')) {
      if (typeof expectedBoardId !== 'string' || !expectedBoardId || typeof boardId !== 'string') continue;
      count += (await plan.collection(name).updateOne({ _id, cardId, boardId },
        { $set: { boardId: expectedBoardId } }, { cardId })).modifiedCount;
    } else {
      if (name === 'checklists') {
        if (await db.collection('checklistItems').findOne({ checklistId: _id, cardId: { $ne: cardId } })) continue;
        await plan.collection('checklistItems').deleteMany({ checklistId: _id, cardId });
      }
      count += (await plan.collection(name).deleteMany({ _id, cardId })).deletedCount;
    }
  }
  return count;
}

module.exports = { actions, planAdditional };
