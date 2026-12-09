'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { performance } = require('node:perf_hooks');

function usesIndex(plan) {
  if (!plan || typeof plan !== 'object') return false;
  return Boolean(
    /^(IXSCAN|IDHACK|EXPRESS_IXSCAN|EXPRESS_CLUSTERED_IXSCAN)$/.test(plan.stage) ||
    /^(Index|Index Only|Bitmap Index) Scan$/.test(plan['Node Type']) ||
    (typeof plan.key === 'string' && plan.key.length > 0 &&
      /^(const|eq_ref|ref|ref_or_null|range|index|index_merge|unique_subquery|index_subquery)$/.test(plan.access_type)) ||
    Object.keys(plan).some(key => /^(INDEX SEARCH|INDEX SCAN)$/.test(key)) ||
    (Array.isArray(plan.Plan) && plan.Plan.some(row =>
      typeof row === 'string' && /SEARCH .* USING (?:COVERING )?(?:INDEX|PRIMARY KEY)/i.test(row))) ||
    Object.entries(plan).some(([key, value]) => key !== 'rejectedPlans' && usesIndex(value))
  );
}

async function check(uri, label, engine, out, speed) {
  const { MongoClient } = require('mongodb');
  const client = new MongoClient(uri, { serverSelectionTimeoutMS: 5000, socketTimeoutMS: 30000 });
  const db = client.db('wekanquickcheck');
  const cards = db.collection('cards');
  const selector = { boardId: 'target', archived: false };
  const lookup = { _id: 'first' };
  try {
    await cards.insertMany([
      { _id: 'first', ...selector, listId: 'list', swimlaneId: 'lane', sort: 1 },
      { _id: 'second', ...selector, listId: 'list', swimlaneId: 'lane', sort: 2 },
      { _id: 'archived', ...selector, archived: true, sort: 0 },
      ...Array.from({ length: 512 }, (_, i) =>
        ({ _id: `other-${i}`, boardId: `other-board-${i % 32}`, archived: false, sort: i })),
    ]);
    // This is the board index created by models/cards.js.
    await cards.createIndex({ boardId: 1, archived: 1 });
    const indexes = await cards.listIndexes().toArray();
    assert(indexes.some(index => JSON.stringify(index.key) === '{"boardId":1,"archived":1}'),
      'Board and archived index is missing');

    const queries = [
      ['Card lookup', async () => (await cards.findOne(lookup))?._id, 'first'],
      ['Board card count', () => cards.countDocuments(selector), 2],
      ['Board card window', async () => (await cards.find({
        ...selector, listId: 'list', swimlaneId: 'lane',
      }).sort({ sort: 1, _id: 1 }).limit(25).toArray()).map(card => card._id), ['first', 'second']],
      ['Cards per list', () => cards.aggregate([
        { $match: selector }, { $group: { _id: '$listId', count: { $sum: 1 } } },
      ]).toArray(), [{ _id: 'list', count: 2 }]],
    ];
    for (const [name, run, expected] of queries) {
      assert.deepStrictEqual(await run(), expected, name);
      console.log(`PASS ${name} = ${JSON.stringify(expected)}`);
    }

    if (speed) {
      const passes = 3;
      const start = performance.now();
      for (let pass = 0; pass < passes; pass += 1) {
        for (const [, run] of queries) await run();
      }
      const ms = (performance.now() - start) / passes;
      console.log(`${engine}  ${ms.toFixed(2)} ms per ${queries.length}-query pass`);
      fs.writeFileSync(path.join(out, `quick-speed-${label}.json`), JSON.stringify({ label, engine, ms }));
    } else {
      const explain = await cards.find(lookup).explain('queryPlanner');
      const plan = explain.queryPlanner.winningPlan ?? explain.queryPlanner;
      console.log(`Card lookup query plan ${JSON.stringify(plan)}`);
      assert(usesIndex(plan), 'Card lookup plan did not report an index scan');
      console.log('PASS Card lookup uses an index');
    }
  } finally {
    await client.close();
  }
}

function rank(out) {
  const results = fs.readdirSync(out).filter(name => /^quick-speed-.*\.json$/.test(name))
    .map(name => JSON.parse(fs.readFileSync(path.join(out, name), 'utf8')))
    .sort((a, b) => a.ms - b.ms || a.label.localeCompare(b.label));
  if (!results.length) throw new Error('No completed speed results');
  const report = [
    'Database speed ranking (milliseconds per four-query pass, fastest first)',
    ...results.map(({ engine, label, ms }, index) =>
      `${index + 1}. ${ms.toFixed(2)} ms  ${engine} [${label}]`),
  ].join('\n') + '\n';
  fs.writeFileSync(path.join(out, 'ranking.txt'), report);
  process.stdout.write(report);
}

if (require.main === module) {
  const [mode, out, uri, label, engine] = process.argv.slice(2);
  Promise.resolve().then(() => mode === 'rank' ? rank(out) : check(uri, label, engine, out, mode === 'quick-speed'))
    .catch(error => {
      console.error(error);
      process.exitCode = 1;
    });
}

module.exports = { usesIndex, rank };
