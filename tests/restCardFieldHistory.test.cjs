'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const { historyFieldChange } = require('../models/lib/restCardFieldHistory');

test('card date history exposes only the requested field and decodes dates', () => {
  const date = new Date('2026-12-01T10:00:00Z');
  const dueAt = new Date('2026-12-15T10:00:00Z');
  const row = { createdAt: date, userId: 'owner', previousContent: null,
    newContent: { field: 'dueAt', value: dueAt.getTime(), isDate: true } };
  assert.deepEqual(historyFieldChange(row, 'dueAt'), {
    date, userId: 'owner', oldValue: null, newValue: dueAt.toISOString(),
  });
  assert.equal(historyFieldChange(row, 'startAt'), null);
});
test('list history skips reordering within a list', () => {
  const row = { previousContent: { listId: 'one', sort: 4 }, newContent: { listId: 'one', sort: 9 } };
  assert.equal(historyFieldChange(row, 'listId'), null);
  row.newContent.listId = 'two';
  assert.equal(historyFieldChange(row, 'listId').newValue, 'two');
});
