import { jiraPortableFieldType } from './jiraCustomFieldTypes.js';
import openProjectDurations from './openProjectDurations.js';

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
