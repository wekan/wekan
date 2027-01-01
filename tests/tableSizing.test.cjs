const assert = require('node:assert/strict');
const { test } = require('node:test');
const { columnWidths, boundedSize } = require('../client/lib/tableSizing.js');

const columns = [
  { key: 'title', heading: 84, content: 900 },
  { key: 'list', heading: 74, content: 200 },
  { key: 'due', heading: 86, content: 0 },
];

test('long text has room, empty columns fit headings and only the automatic title takes spare space', () => {
  assert.deepEqual(columnWidths(columns, 600), [640, 200, 86]);
  assert.deepEqual(columnWidths(columns, 1200), [914, 200, 86]);
  assert.deepEqual(columnWidths(columns, 1200, { title: 350 }), [350, 200, 86]);
});

test('missing and invalid overrides fall back to content and extreme sizes are bounded', () => {
  assert.deepEqual(columnWidths(columns, 600, { title: 'wide', list: -1, due: 9999 }), [640, 52, 1600]);
  assert.equal(boundedSize(-1, true), 36);
  assert.equal(boundedSize(9000, true), 1200);
});
