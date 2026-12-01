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
