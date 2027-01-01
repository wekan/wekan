'use strict';

const assert = require('node:assert/strict');
const { test } = require('node:test');
const fs = require('node:fs');
const { boardPoints } = require('../models/lib/geographicMap');

// Exercise the same card helper without loading the Meteor collection.
const source = fs.readFileSync(require.resolve('../models/cards.js'), 'utf8');
const start = source.indexOf('async reorderLocations(');
const method = source.slice(start, source.indexOf('\n  },', start) + 4);
function fixture() {
  const writes = [];
  const Cards = { updateAsync: (id, modifier) => writes.push({ id, modifier }) };
  const helper = new Function('Cards', `return ({ ${method} }).reorderLocations;`)(Cards);
  const locations = [
    { _id: 'a', longitude: 25, latitude: 61, name: 'Start' },
    { _id: 'b', address: 'No coordinates' },
    { _id: 'c', longitude: 23, latitude: 62, address: 'End' },
  ];
  const card = { _id: 'source', locations };
  return { writes, locations, reorder: helper.bind({ getRealCard: () => card }) };
}

test('reordering keeps all original records and changes the route in saved order', async () => {
  const { writes, locations, reorder } = fixture();
  await reorder(['c', 'a', 'b']);
  const ordered = [locations[2], locations[0], locations[1]];
  assert.deepEqual(writes, [{ id: 'source', modifier: { $set: { locations: ordered } } }]);
  const card = { _id: 'source', getLocations: () => writes[0].modifier.$set.locations };
  assert.deepEqual(boardPoints([card], [], []).points.map(p => p.coordinates), [[23, 62], [25, 61]]);
});

test('stale, duplicate, foreign and unchanged rows never overwrite the card', async () => {
  const { writes, reorder } = fixture();
  for (const ids of [['a', 'c'], ['a', 'b', 'c', 'd'], ['a', 'a', 'c'], ['b', 'x', 'a'], ['a', 'b', 'c']]) {
    await reorder(ids);
  }
  assert.deepEqual(writes, []);
});
