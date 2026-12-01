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

function importedAssigneeEffort(card, members) {
  const rows = new Map();
  for (const row of activeAssigneeEffort(card)) {
    if (typeof row.userId !== 'string' || row.userId in Object.prototype) continue;
    const userId = members[row.userId];
    if (typeof userId !== 'string' || !userId) continue;
    const estimated = assigneeEffortToHours(row.estimatedHours, 'hours');
    const remaining = assigneeEffortToHours(row.remainingHours, 'hours');
    if (estimated === null || remaining === null) continue;
    const totals = rows.get(userId) || { userId, estimatedHours: 0, remainingHours: 0 };
    totals.estimatedHours += estimated;
    totals.remainingHours += remaining;
    rows.set(userId, totals);
  }
  return Object.fromEntries([...rows.values()]
    .filter(row => row.estimatedHours <= MAX_EFFORT_HOURS && row.remainingHours <= MAX_EFFORT_HOURS)
    .map(row => [Buffer.from(row.userId).toString('hex'), row]));
}

module.exports = {
  MAX_EFFORT_HOURS,
  assigneeEffortSettings,
  assigneeEffortToHours,
  assigneeEffortFromHours,
  activeAssigneeEffort,
  assigneeEffortTotals,
  importedAssigneeEffort,
};
