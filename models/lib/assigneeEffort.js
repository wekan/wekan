'use strict';

const DEFAULT_ASSIGNEE_EFFORT = Object.freeze({
  enabled: false,
  unit: 'hours',
  writers: 'admins',
});

const HOURS_PER_DAY = 8;
const MAX_EFFORT_HOURS = 10000;

function assigneeEffortSettings(settings) {
  return { ...DEFAULT_ASSIGNEE_EFFORT, ...settings };
}

function assigneeEffortToHours(value, unit) {
  if (typeof value !== 'number' || !Number.isFinite(value) || value < 0) return null;
  const hours = unit === 'days' ? value * HOURS_PER_DAY : value;
  return hours <= MAX_EFFORT_HOURS ? hours : null;
}

function assigneeEffortFromHours(hours, unit) {
  return unit === 'days' ? hours / HOURS_PER_DAY : hours;
}

function activeAssigneeEffort(card) {
  const assignees = new Set(card.assignees || []);
  return Object.values(card.assigneeEffort || {}).filter(row => row && assignees.has(row.userId));
}

function assigneeEffortTotals(rows) {
  return rows.reduce((totals, row) => ({
    estimatedHours: totals.estimatedHours + row.estimatedHours,
    remainingHours: totals.remainingHours + row.remainingHours,
  }), { estimatedHours: 0, remainingHours: 0 });
}

module.exports = {
  MAX_EFFORT_HOURS,
  assigneeEffortSettings,
  assigneeEffortToHours,
  assigneeEffortFromHours,
  activeAssigneeEffort,
  assigneeEffortTotals,
};
