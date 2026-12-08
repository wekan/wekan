'use strict';

const JIRA_ISSUE_TYPE_FIELD = 'Jira issue type';
const validJiraIssueType = value => typeof value === 'string' && value.length > 0 &&
  value.length <= 255 && value === value.trim() && !/[\x00-\x1f\x7f]/.test(value);

function jiraIssueTypeChange(current, name, metadata) {
  if (!validJiraIssueType(name) || typeof current?.subtask !== 'boolean' ||
      (!Array.isArray(metadata?.operations) || !metadata.operations.includes('set')) || !Array.isArray(metadata.allowedValues)) return undefined;
  const matches = metadata.allowedValues.filter(option =>
    option?.name === name && typeof option.id === 'string' && /^[1-9]\d{0,15}$/.test(option.id) &&
    option.subtask === current.subtask && option.hierarchyLevel === current.hierarchyLevel);
  const ids = new Set(matches.map(option => option.id));
  return ids.size === 1 ? { id: ids.values().next().value } : undefined;
}

module.exports = { JIRA_ISSUE_TYPE_FIELD, validJiraIssueType, jiraIssueTypeChange };
