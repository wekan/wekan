'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { cardHierarchy, visibleHierarchy } = require('../models/lib/cardHierarchy');

const card = (_id, parentId, parentIds) => ({ _id, parentId, parentIds });
const ids = rows => rows.map(row => row._id);

test('children may come before parents, and nested folds survive reopening a branch', () => {
  const rows = cardHierarchy([card('sub', 'task'), card('epic'), card('task', 'epic'),
    card('other', 'epic'), card('single')]);
  assert.deepEqual(ids(rows), ['epic', 'task', 'sub', 'other', 'single']);
  assert.deepEqual(rows.map(row => row.depth), [0, 1, 2, 1, 0]);
  assert.deepEqual(rows.map(row => row.count), [2, 1, 0, 0, 0]);
  assert.deepEqual(ids(visibleHierarchy(rows, new Set(['epic', 'task']))), ['epic', 'single']);
  assert.deepEqual(ids(visibleHierarchy(rows, new Set(['task']))), ['epic', 'task', 'other', 'single']);
  assert.deepEqual(ids(visibleHierarchy(rows, new Set())), ids(rows));
});

test('a shared child appears once with its first visible parent, or alone', () => {
  const child = card('shared', 'main', ['main', 'second']);
  assert.deepEqual(ids(cardHierarchy([card('second'), child, card('main')])), ['second', 'main', 'shared']);
  assert.deepEqual(ids(cardHierarchy([child, card('second')])), ['second', 'shared']);
  assert.equal(cardHierarchy([child])[0].depth, 0);
});

test('cycles can be collapsed, and deep imports need no recursive stack', () => {
  const rows = cardHierarchy([card('a', 'b'), card('b', 'a'), card('c', 'c')]);
  assert.deepEqual(ids(rows), ['a', 'b', 'c']);
  assert.deepEqual(ids(visibleHierarchy(rows, new Set(['a']))), ['a', 'c']);
  const chain = Array.from({ length: 20000 }, (_, i) => card(String(i), String(i-1)));
  assert.equal(cardHierarchy(chain.reverse()).at(-1).depth, 19999);
});

test('every board menu has a hierarchy label with the same placeholders as English', () => {
  const fs = require('node:fs');
  const path = require('node:path');
  const dir = path.join(__dirname, '../imports/i18n/data');
  const label = file => JSON.parse(fs.readFileSync(path.join(dir, file), 'utf8'))['board-view-hierarchy'];
  const tokens = value => (value.match(/__\w+__|%\S+/g) || []).sort();
  const expected = tokens(label('en.i18n.json'));
  for (const file of fs.readdirSync(dir).filter(name => name.endsWith('.i18n.json'))) {
    const value = label(file);
    assert.ok(value.trim(), file);
    assert.deepEqual(tokens(value), expected, file);
  }
});
