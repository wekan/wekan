'use strict';

const { dataHealthDetailRows } = require('../../models/lib/dataHealth');
const { marker, runPattern } = require('./archivedCopies');
const { failureReason } = require('./problemFailure');

// One sorted cursor, one retained card. No $push arrays or per-group queries.
// The first card in each group keeps its number during a confirmed repair.
async function* collisions(db) {
  let first;
  for await (const card of db.collection('cards').find({ archived: false, cardNumber: { $gt: 0 } }, {
    projection: { boardId: 1, cardNumber: 1, createdAt: 1 }, batchSize: 500,
    sort: { boardId: 1, cardNumber: 1, createdAt: 1, _id: 1 }, allowDiskUse: true,
  })) {
    if (!first || first.boardId !== card.boardId || first.cardNumber !== card.cardNumber) first = card;
    else yield { first, card };
  }
}

async function* archiveCounts(db, alias) {
  for await (const row of db.collection('cards').aggregate([
    { $match: { archived: true } },
    { $group: { _id: { board: '$boardId', run: { $cond: [
      { $regexMatch: { input: { $cond: [{ $eq: [{ $type: '$' + marker }, 'string'] }, '$' + marker, ''] },
        regex: runPattern } }, '$' + marker, null,
    ] } }, count: { $sum: 1 } } },
  ], { allowDiskUse: true })) {
    yield { boardId: alias(row._id.board), run: alias(row._id.run), scriptMarked: !!row._id.run, count: row.count };
  }
}

// Close both JSON arrays even when a cursor fails midway. The manifest also
// records the failed step, and subsequent independent checks can still run.
async function* detailJson(db, id, alias, finding, fail) {
  yield '{"rows":[';
  let previous, count = 0, reason;
  try {
    if (id === 'card-duplicate-number') {
      for await (const { first, card } of collisions(db)) {
        if (previous !== first) {
          const head = JSON.stringify(finding({ boardId: first.boardId, number: first.cardNumber }, alias));
          yield (previous ? ']},' : '') + head.slice(0, -1) + ',"cards":[' + JSON.stringify(alias(first._id));
          previous = first;
          count++;
        }
        yield ',' + JSON.stringify(alias(card._id));
      }
    } else {
      const inventory = id === 'archived-cards';
      const rows = inventory ? archiveCounts(db, alias) : dataHealthDetailRows(db, id, 0, Number.MAX_SAFE_INTEGER);
      for await (const row of rows) {
        const json = JSON.stringify(inventory ? row : finding(row, alias));
        yield (count++ ? ',' : '') + json;
      }
    }
  } catch (error) {
    reason = failureReason(error);
    fail(error);
  }
  if (previous) yield ']}';
  yield '],' + JSON.stringify({ count, truncated: !!reason, reason }).slice(1);
}

module.exports = { collisions, detailJson };
