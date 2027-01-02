'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { PAGE, WINDOW, ROW_ESTIMATE, validOffset, windowStart, firstVisible } =
  require('../models/lib/cardViewport');

test('overscan advances in pages and clamps both ends after deletions', () => {
  assert.equal(windowStart(0, 0), 0);
  assert.equal(windowStart(19, 100), 0);
  assert.equal(windowStart(20, 100), PAGE);
  assert.equal(windowStart(100, 34), 4);
  assert.equal(windowStart(100, 29), 0);
  for (const size of [1000, 5000, 10000, 50000, 100000]) {
    for (let first = 0; first < size; first++) {
      const start = windowStart(first, size);
      assert.ok(start >= 0 && start + WINDOW <= size);
      assert.ok(first >= start && first < start + WINDOW);
      assert.ok(first + PAGE < start + WINDOW || start + WINDOW === size);
    }
  }
});

test('variable height cards use their real edges and fast jumps use spacers', () => {
  const rows = [[100, 132], [140, 400], [408, 448]].map(([top, bottom]) =>
    ({ getBoundingClientRect: () => ({ top, bottom }) }));
  const first = top => firstVisible(rows, top, 50, ROW_ESTIMATE);
  assert.equal(first(100), 50);
  assert.equal(first(132), 51);
  assert.equal(first(399), 51);
  assert.equal(first(401), 52);
  assert.equal(first(100 - 40 * ROW_ESTIMATE), 10);
  assert.equal(first(448 + 9000 * ROW_ESTIMATE), 9053);
});

test('a window can start beyond 5000 but rejects malformed database offsets', () => {
  for (const value of [0, 5001, 99970]) assert.ok(validOffset(value));
  for (const value of [-1, 0.1, '10', NaN, Infinity, null, {}, 2 ** 31]) {
    assert.equal(validOffset(value), false);
  }
});
