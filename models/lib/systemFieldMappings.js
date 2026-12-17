import { jiraPortableFieldType } from './jiraCustomFieldTypes.js';
import openProjectDurations from './openProjectDurations.js';

import { JIRA_ESTIMATE_FIELDS } from './jiraTimeTracking.js';
import { JIRA_COUNT_FIELDS } from './jiraVotes.js';
import { JIRA_SYNC_TIMESTAMPS, JIRA_CREATOR_FIELD, JIRA_STATUS_FIELD,
  JIRA_STATUS_CATEGORY_FIELD, JIRA_RESOLUTION_FIELD } from './jiraSyncTextFields.js';
import { JIRA_ENVIRONMENT_FIELD } from './jiraEnvironment.js';

export const reservedJiraCustomFieldNames = new Set([
  ...[...JIRA_ESTIMATE_FIELDS, ...Object.values(JIRA_COUNT_FIELDS), ...Object.values(JIRA_SYNC_TIMESTAMPS)]
    .map(field => field.name),
  JIRA_ENVIRONMENT_FIELD, JIRA_STATUS_FIELD, JIRA_STATUS_CATEGORY_FIELD, JIRA_RESOLUTION_FIELD, JIRA_CREATOR_FIELD,
]);

// A matching label does not make an imported custom field a system field.
export function availableForNamedMapping(definition) {
  const { settings } = definition;
  return !openProjectDurations.hasOpenProjectScalarType(definition) && !settings?.openProjectCommentKey &&
    !jiraPortableFieldType(definition) && !settings?.jiraSourceFieldName &&
    !settings?.jiraTimeField && !settings?.jiraEstimateFieldId;
}

export function namedSystemFieldId(definitions, name) {
  const matches = definitions.filter(field => field.name === name && availableForNamedMapping(field));
  return matches.length === 1 ? matches[0]._id : undefined;
}
