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
const JIRA_STATUS_FIELD = 'Jira source status';
const JIRA_STATUS_CATEGORY_FIELD = 'Jira source status category';
const { validJiraStatusCategory } = require('./jiraScrumMetadata');
const JIRA_RESOLUTION_TIMESTAMP_FIELD = 'Jira resolution timestamp';
const { isCalendarDate } = require('./listSyncIssueDueDates');
const validJiraResolutionTimestamp = value => typeof value === 'string' &&
  /^\d{4}-\d{2}-\d{2}T(?:[01]\d|2[0-3]):[0-5]\d:[0-5]\d(?:\.\d{1,9})?(?:Z|[+-]\d{2}:?\d{2})$/.test(value) &&
  isCalendarDate(value.slice(0, 10)) && Number.isFinite(Date.parse(value));
const validJiraResolution = value => typeof value === 'string' && value.length > 0 &&
  value.length <= 255 && value === value.trim() && !/[\x00-\x1f\x7f]/.test(value);

function jiraResolutionOption(name, choices) {
  if (!validJiraResolution(name) || !Array.isArray(choices)) return undefined;
  const ids = new Set(choices.filter(option => typeof option?.id === 'string' &&
    /^[1-9]\d{0,15}$/.test(option.id) && option.archived !== true && typeof option.name === 'string' &&
    option.name.trim().toLowerCase() === name.toLowerCase()).map(option => option.id));
  return ids.size === 1 ? { id: ids.values().next().value } : undefined;
}

const JIRA_SYNC_TIMESTAMPS = {
  jiraResolutionTimestamp: { name: JIRA_RESOLUTION_TIMESTAMP_FIELD, sourceField: 'resolutiondate' },
  jiraCreatedTimestamp: { name: 'Jira source creation time', sourceField: 'created' },
  jiraUpdatedTimestamp: { name: 'Jira source update time', sourceField: 'updated' },
  jiraStatusCategoryChangedTimestamp: { name: 'Jira status category changed time', sourceField: 'statuscategorychangedate' },
};

const JIRA_CREATOR_FIELD = 'Jira creator';

const JIRA_SYNC_TEXT_FIELDS = {
  jiraResolution: { name: JIRA_RESOLUTION_FIELD, valid: validJiraResolution },
  jiraStatus: { name: JIRA_STATUS_FIELD, valid: validJiraResolution },
  jiraStatusCategory: { name: JIRA_STATUS_CATEGORY_FIELD, valid: validJiraStatusCategory, readOnly: true },
  ...Object.fromEntries(Object.entries(JIRA_SYNC_TIMESTAMPS).map(([field, spec]) =>
    [field, { ...spec, valid: validJiraResolutionTimestamp, readOnly: true }])),
  jiraEnvironment: { name: JIRA_ENVIRONMENT_FIELD, valid: validJiraEnvironment },
  jiraCreator: { name: JIRA_CREATOR_FIELD, valid: validJiraResolution, readOnly: true },
  jiraIssueType: { name: JIRA_ISSUE_TYPE_FIELD, valid: validJiraIssueType },
  ...JIRA_SYNC_PEOPLE_FIELDS,
};

function isJiraPersonField(field) {
  return field?.name === JIRA_CREATOR_FIELD || Object.values(JIRA_SYNC_PEOPLE_FIELDS).some(({ name }) => field?.name === name);
}

function jiraPersonUpdate(id, key, metadata) {
  if (!Array.isArray(metadata?.operations) || !metadata.operations.includes('set')) return undefined;
  if (id === null) return metadata.required === false ? null : undefined;
  return validJiraUserId(id) ? { [key]: id } : undefined;
}

module.exports = { JIRA_CREATOR_FIELD, JIRA_RESOLUTION_FIELD, JIRA_STATUS_FIELD, JIRA_STATUS_CATEGORY_FIELD, validJiraResolution, jiraResolutionOption, JIRA_RESOLUTION_TIMESTAMP_FIELD, validJiraResolutionTimestamp, JIRA_SYNC_TIMESTAMPS, JIRA_SYNC_TEXT_FIELDS, JIRA_SYNC_PEOPLE_FIELDS, isJiraPersonField, jiraPersonUpdate };
