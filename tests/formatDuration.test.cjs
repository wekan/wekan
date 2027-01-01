const assert = require('node:assert/strict');
const { test } = require('node:test');
const { formatDuration } = require('../client/lib/formatDuration.js');

test('upload and backup durations carry rounded seconds into minutes and hours', () => {
  for (const [ms, expected] of [[0, '0s'], [1200, '1s'], [59999, '1m 0s'],
    [61500, '1m 2s'], [3599999, '1h 0m'], [90060000, '25h 1m']]) {
    assert.equal(formatDuration(ms), expected);
  }
  for (const ms of [undefined, null, NaN, Infinity, -1]) assert.equal(formatDuration(ms), '');
});

test('short uploads show milliseconds or tenths of a second', () => {
  for (const [ms, expected] of [[250, '250ms'], [1200, '1.2s'], [59999, '1m 0s']]) {
    assert.equal(formatDuration(ms, { precise: true }), expected);
  }
});
