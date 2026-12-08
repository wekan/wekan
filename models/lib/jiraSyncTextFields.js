'use strict';

const { JIRA_ENVIRONMENT_FIELD, validJiraEnvironment } = require('./jiraEnvironment');
const { JIRA_ISSUE_TYPE_FIELD, validJiraIssueType } = require('./jiraIssueType');

const validJiraUserId = value => typeof value === 'string' && value.length > 0 &&
  value.length <= 255 && value === value.trim() && value !== '-1' && !/[\x00-\x1f\x7f]/.test(value);

const JIRA_SYNC_PEOPLE_FIELDS = {
  jiraAssignee: { name: 'Jira assignee', remote: 'assignee', valid: validJiraUserId },
  jiraReporter: { name: 'Jira reporter', remote: 'reporter', valid: validJiraUserId },
};
const JIRA_RESOLUTION_FIELD = 'Jira resolution';
const validJiraResolution = value => typeof value === 'string' && value.length > 0 &&
  value.length <= 255 && value === value.trim() && !/[\x00-\x1f\x7f]/.test(value);

const JIRA_SYNC_TEXT_FIELDS = {
  jiraResolution: { name: JIRA_RESOLUTION_FIELD, valid: validJiraResolution, readOnly: true },
  jiraEnvironment: { name: JIRA_ENVIRONMENT_FIELD, valid: validJiraEnvironment },
  jiraIssueType: { name: JIRA_ISSUE_TYPE_FIELD, valid: validJiraIssueType },
  ...JIRA_SYNC_PEOPLE_FIELDS,
};

function jiraPersonUpdate(id, key, metadata) {
  if (!Array.isArray(metadata?.operations) || !metadata.operations.includes('set')) return undefined;
  if (id === null) return metadata.required === false ? null : undefined;
  return validJiraUserId(id) ? { [key]: id } : undefined;
}

module.exports = { JIRA_RESOLUTION_FIELD, validJiraResolution, JIRA_SYNC_TEXT_FIELDS, JIRA_SYNC_PEOPLE_FIELDS, jiraPersonUpdate };
