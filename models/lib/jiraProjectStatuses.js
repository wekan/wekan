'use strict';

const JIRA_PROJECT_STATUS_CATEGORIES = ['new', 'indeterminate', 'done', 'undefined'];

function jiraId(value) {
  const id = typeof value === 'number' && Number.isSafeInteger(value) ? String(value) : value;
  return typeof id === 'string' && /^\d{1,16}$/.test(id) ? id : undefined;
}

function jiraName(value) {
  const name = typeof value === 'string' ? value.trim() : '';
  return name && name.length <= 256 && !/[\x00-\x1f\x7f]/.test(name) ? name : undefined;
}

function jiraProjectStatuses(value) {
  if (!Array.isArray(value) || value.length > 20000) return [];
  const statuses = new Map();
  for (const status of value) {
    const id = jiraId(status?.id);
    const category = status?.category;
    if (!id || !JIRA_PROJECT_STATUS_CATEGORIES.includes(category)) continue;
    const name = jiraName(status.name);
    const issueTypeId = jiraId(status.issueTypeId);
    const issueTypeName = issueTypeId ? jiraName(status.issueTypeName) : undefined;
    const entry = { id, category, ...(name ? { name } : {}), ...(issueTypeId ? { issueTypeId } : {}),
      ...(issueTypeName ? { issueTypeName } : {}) };
    // Retain distinct evidence for the same ID so it can still be treated as ambiguous.
    statuses.set(JSON.stringify(entry), entry);
  }
  return [...statuses.values()];
}

module.exports = { jiraProjectStatuses, JIRA_PROJECT_STATUS_CATEGORIES };
