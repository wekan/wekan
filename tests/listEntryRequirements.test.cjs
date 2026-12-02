'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const { listEntryOptions, missingListEntryFields, remapListEntryRequirements } = require('../models/lib/listEntryRequirements');

test('list entry requires configured values and accepts false and zero', () => {
  const fields = [{ _id: 'waiting', name: 'Waiting for' }, { _id: 'checked', name: 'Checked' }];
  const list = { entryRequirements: ['dueAt', 'custom:waiting', 'custom:checked'] };
  const card = { customFields: [{ _id: 'waiting', value: '  ' }, { _id: 'checked', value: false }] };
  assert.deepEqual(missingListEntryFields(list, card, fields).map(field => field.id), ['dueAt', 'custom:waiting']);
  card.dueAt = new Date();
  card.customFields[0].value = 0;
  assert.deepEqual(missingListEntryFields(list, card, fields), []);
});

test('lists with no requirements and removed or protected definitions allow entry', () => {
  const definitions = [{ _id: 'private', adminOnly: true }, { _id: 'protected', readOnly: true }];
  assert.equal(listEntryOptions(definitions).length, 4);
  assert.deepEqual(missingListEntryFields({}, {}, definitions), []);
  assert.deepEqual(missingListEntryFields({ entryRequirements: ['custom:removed', 'custom:private'] }, {}, definitions), []);
});

test('native imports remap field references, retain dates, and discard missing or invalid values', () => {
  assert.deepEqual(remapListEntryRequirements(
    ['dueAt', 'custom:old', 'custom:missing', 'dueAt', '__proto__', null], { old: 'new' }), ['dueAt', 'custom:new']);
});
