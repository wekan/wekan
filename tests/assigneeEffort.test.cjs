'use strict';

const assert = require('node:assert/strict');
const { test } = require('node:test');
const {
  assigneeEffortSettings, assigneeEffortToHours, assigneeEffortFromHours,
  activeAssigneeEffort, assigneeEffortTotals,
} = require('../models/lib/assigneeEffort');

test('assignee effort is opt-in and unit changes preserve canonical hours', () => {
  assert.deepEqual(assigneeEffortSettings(), { enabled: false, unit: 'hours', writers: 'admins' });
  assert.equal(assigneeEffortToHours(1.5, 'days'), 12);
  assert.equal(assigneeEffortFromHours(12, 'hours'), 12);
  assert.equal(assigneeEffortFromHours(12, 'days'), 1.5);
  for (const invalid of [-1, 10001, '3', Infinity, null]) {
    assert.equal(assigneeEffortToHours(invalid, 'hours'), null);
  }
  assert.equal(assigneeEffortToHours(0, 'hours'), 0);
});

test('totals include current assignees and preserve a zero remaining estimate', () => {
  const rows = activeAssigneeEffort({
    assignees: ['anna', 'ben'],
    assigneeEffort: {
      anna: { userId: 'anna', estimatedHours: 120, remainingHours: 32 },
      ben: { userId: 'ben', estimatedHours: 40, remainingHours: 0 },
      prior: { userId: 'prior', estimatedHours: 5, remainingHours: 5 },
    },
  });
  assert.deepEqual(assigneeEffortTotals(rows), { estimatedHours: 160, remainingHours: 32 });
  assert.deepEqual(activeAssigneeEffort({}), []);
});

test('native imports remap valid effort for assigned members and consolidate merged accounts', () => {
  const { importedAssigneeEffort } = require('../models/lib/assigneeEffort');
  const card = { assignees: ['a', 'b', 'c', 'invalid'], assigneeEffort: {
    x: { userId: 'a', estimatedHours: 8, remainingHours: 0 },
    y: { userId: 'b', estimatedHours: 2, remainingHours: 1.5 },
    z: { userId: 'c', estimatedHours: 20, remainingHours: 1 },
    inactive: { userId: 'd', estimatedHours: 20, remainingHours: 1 },
    malformed: { userId: 'invalid', estimatedHours: -1, remainingHours: 1 },
  } };
  const id = 'restored-user';
  assert.deepEqual(importedAssigneeEffort(card, { a: id, b: id, d: id, invalid: id }), {
    [Buffer.from(id).toString('hex')]: { userId: id, estimatedHours: 10, remainingHours: 1.5 },
  });
});

test('native imports honor the import-as-me member mapping', async () => {
  const { membersMappingFor } = await import('../models/lib/importMembersMode.js');
  const { importedAssigneeEffort } = require('../models/lib/assigneeEffort');
  const members = membersMappingFor({ membersMode: 'me' }, () => 'me');
  assert.deepEqual(importedAssigneeEffort({ assignees: ['original'], assigneeEffort: {
    x: { userId: 'original', estimatedHours: 8, remainingHours: 0 },
  } }, members), { '6d65': { userId: 'me', estimatedHours: 8, remainingHours: 0 } });
});
