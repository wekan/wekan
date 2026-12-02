'use strict';

const { valueFromContent } = require('./changeHistoryGroups');
const FIELDS = ['dueAt', 'startAt', 'endAt', 'listId'];

function historyFieldChange(row, field) {
  if (!FIELDS.includes(field)) return null;
  let before;
  let after;
  if (field === 'listId') {
    before = row.previousContent?.listId;
    after = row.newContent?.listId;
  } else {
    if (row.previousContent?.field !== field && row.newContent?.field !== field) return null;
    before = valueFromContent(row.previousContent);
    after = valueFromContent(row.newContent);
  }
  const serialize = value => value instanceof Date && Number.isFinite(value.getTime())
    ? value.toISOString() : typeof value === 'string' ? value : null;
  const oldValue = serialize(before);
  const newValue = serialize(after);
  if (oldValue === newValue) return null;
  return { date: row.createdAt, userId: row.userId ?? null, oldValue, newValue };
}

module.exports = { FIELDS, historyFieldChange };
