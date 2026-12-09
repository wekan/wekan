'use strict';

const JIRA_PROJECT_STATUS_CATEGORIES = ['new', 'indeterminate', 'done', 'undefined'];

function jiraProjectStatuses(value) {
  if (!Array.isArray(value) || value.length > 20000) return [];
  const statuses = new Map();
  for (const status of value) {
    const id = typeof status?.id === 'number' && Number.isSafeInteger(status.id) ? String(status.id) : status?.id;
    const category = status?.category;
    if (typeof id !== 'string' || !/^\d{1,16}$/.test(id) || !JIRA_PROJECT_STATUS_CATEGORIES.includes(category)) continue;
    const name = typeof status.name === 'string' ? status.name.trim() : '';
    const entry = { id, category, ...(name && name.length <= 256 && !/[\x00-\x1f\x7f]/.test(name) ? { name } : {}) };
    // Retain distinct evidence for the same ID so it can still be treated as ambiguous.
    statuses.set(JSON.stringify(entry), entry);
  }
  return [...statuses.values()];
}

module.exports = { jiraProjectStatuses, JIRA_PROJECT_STATUS_CATEGORIES };
