'use strict';
const { openProjectBacklogPosition, clearedOpenProjectCustomFieldObjects } = require('./openProjectDurations');
const { isoDurationHours, OPENPROJECT_TIME_FIELDS, OPENPROJECT_PROGRESS_FIELD, OPENPROJECT_READ_ONLY_WORK_FIELDS, OPENPROJECT_BACKLOG_POSITION_FIELD, validOpenProjectBacklogPosition, validOpenProjectWorkValue, OPENPROJECT_DERIVED_DATES, OPENPROJECT_BOOLEAN_FIELDS, OPENPROJECT_MILESTONE_FIELD, OPENPROJECT_TEXT_FIELDS, openProjectTextValue } = require('./openProjectDurations');
const { isCalendarDate } = require('./listSyncIssueDueDates');
const { cardSyncEstimate, estimateChanges } = require('./listSyncEstimate');
const { JIRA_COUNT_FIELDS, JIRA_COMPUTED_TIME_FIELDS, validJiraCount } = require('./jiraVotes');
const { availableForNamedMapping } = require('./systemFieldMappings.js');
const { validJiraEnvironment } = require('./jiraEnvironment');
const { validJiraIssueType } = require('./jiraIssueType');
const { JIRA_SYNC_TEXT_FIELDS, JIRA_SYNC_PEOPLE_FIELDS, JIRA_SYNC_TIMESTAMPS } = require('./jiraSyncTextFields');
const TIME_FIELDS = {
  originalEstimate: { key: 'original', nested: 'originalEstimateSeconds', flat: 'timeoriginalestimate' },
  remainingEstimate: { key: 'remaining', nested: 'remainingEstimateSeconds', flat: 'timeestimate' },
};
const OPENPROJECT_READ_ONLY_FIELDS = {
  ...Object.fromEntries(Object.entries(OPENPROJECT_DERIVED_DATES)
    .map(([remote, name]) => [remote, { remote, name, unit: 'date' }])),
  ...Object.fromEntries(Object.entries(OPENPROJECT_BOOLEAN_FIELDS)
    .map(([remote, name]) => [remote, { remote, name, unit: 'boolean' }])),
  openProjectMilestone: { remote: 'date', name: OPENPROJECT_MILESTONE_FIELD, unit: 'boolean' },
  ...Object.fromEntries(Object.entries(OPENPROJECT_TEXT_FIELDS)
    .map(([remote, { name }]) => [remote, { remote, name, unit: 'text',
      ...(remote === 'duration' ? { identityUnit: 'duration' } : {}) }])),
  progress: { ...OPENPROJECT_PROGRESS_FIELD, unit: 'percent' },
  position: { remote: 'position', name: OPENPROJECT_BACKLOG_POSITION_FIELD, unit: 'rank' },
  ...Object.fromEntries(OPENPROJECT_READ_ONLY_WORK_FIELDS.map(spec => [spec.remote, { ...spec, unit: spec.unit ?? (spec.duration ? 'hours' : 'percent') }])),
};
const MAPPED_FIELDS = [...Object.keys(TIME_FIELDS), ...Object.keys(OPENPROJECT_READ_ONLY_FIELDS), ...Object.keys(JIRA_COUNT_FIELDS), ...Object.keys(JIRA_SYNC_TEXT_FIELDS)];
function syncTimeFieldSelector(type) {
  return type === 'openproject' ? { name: { $in: [...Object.values(OPENPROJECT_TIME_FIELDS), ...Object.values(OPENPROJECT_READ_ONLY_FIELDS)].map(spec => spec.name) } }
    : { $or: [{ 'settings.jiraTimeField': { $in: ['original', 'remaining'] } }, { name: { $in: [...Object.values(JIRA_COUNT_FIELDS), ...Object.values(JIRA_SYNC_TEXT_FIELDS)].map(spec => spec.name) } }] };
}
function invalid(message) {
  const error = new Error(message); error.code = 'sync-time-estimate-invalid'; throw error;
}
function syncTimeMappings(source, definitions = [], estimateMapping = null) {
  const mappings = {};
  for (const field of MAPPED_FIELDS) {
    const spec = TIME_FIELDS[field];
    if (!source.fields?.includes(field)) continue;
    if (Object.hasOwn(JIRA_SYNC_TEXT_FIELDS, field)) {
      const { name, remote, readOnly } = JIRA_SYNC_TEXT_FIELDS[field];
      const matches = definitions.filter(definition => definition.name === name && availableForNamedMapping(definition));
      const localFieldId = matches[0]?._id;
      if (source.type !== 'jira' || matches.length !== 1 || matches[0].type !== 'text' || matches[0].adminOnly ||
          typeof localFieldId !== 'string' || !localFieldId || localFieldId === estimateMapping?.localFieldId) {
        invalid('Sync requires exactly one board-visible text field named "' + name + '".');
      }
      mappings[field] = { localFieldId, unit: 'text', identity: JSON.stringify([localFieldId, field, 'text']),
        ...(remote ? { jiraUserKey: source.url && new URL(source.url).hostname.endsWith('.atlassian.net') ? 'accountId' : 'name' } : {}),
        ...(readOnly || matches[0].readOnly ? { jiraReadOnly: true } : {}) };
      continue;
    }
    if (Object.hasOwn(JIRA_COUNT_FIELDS, field)) {
      const { name } = JIRA_COUNT_FIELDS[field];
      const matches = definitions.filter(definition => definition.name === name && definition.type === 'number' && availableForNamedMapping(definition));
      const localFieldId = matches[0]?._id;
      if (source.type !== 'jira' || matches.length !== 1 || matches[0].adminOnly ||
          typeof localFieldId !== 'string' || !localFieldId || localFieldId === estimateMapping?.localFieldId) {
        invalid(`Sync requires exactly one board-visible numeric field named "${name}".`);
      }
      mappings[field] = { localFieldId, identity: JSON.stringify([localFieldId, field, 'count']) };
      continue;
    }
    const readOnly = OPENPROJECT_READ_ONLY_FIELDS[field];
    if (readOnly && source.type !== 'openproject') invalid(`Sync ${field} requires an OpenProject source.`);
    const openProject = source.type === 'openproject'
      ? (readOnly || OPENPROJECT_TIME_FIELDS[field]) : undefined;
    const fieldType = { date: 'date', boolean: 'checkbox', text: 'text' }[readOnly?.unit] || 'number';
    const matches = definitions.filter(definition => definition.type === fieldType &&
      (openProject ? definition.name === openProject.name && availableForNamedMapping(definition)
        : definition.settings?.jiraTimeField === spec.key));
    if (openProject && matches.length !== 1) {
      invalid(`Sync ${field} requires exactly one OpenProject ${fieldType === 'number' ? 'numeric' : fieldType} field named "${openProject.name}" on this board.`);
    }
    if (!openProject && (source.type !== 'jira' || matches.length !== 1)) {
      invalid(`Sync ${field} requires exactly one imported Jira ${spec.key} time field on this board.`);
    }
    if (readOnly && matches[0].adminOnly) invalid(`Sync ${field} requires a board-visible field.`);
    if (openProject && !readOnly && source.writeBack === true && matches[0].adminOnly) {
      invalid('OpenProject cannot write back an administrator-only time estimate field.');
    }
    const localFieldId = matches[0]._id;
    if (typeof localFieldId !== 'string' || !localFieldId || localFieldId === estimateMapping?.localFieldId) invalid('Sync estimate mappings must use distinct valid local fields.');
    // Keep existing scheduled-duration baselines after sharing text validation.
    const identityUnit = openProject?.identityUnit || openProject?.unit || 'hours';
    mappings[field] = openProject
      ? { ...openProject, localFieldId, identity: JSON.stringify([localFieldId, openProject.remote, identityUnit]),
        ...(matches[0].readOnly ? { openProjectReadOnly: true } : {}) }
      : { ...spec, localFieldId, ...(matches[0].adminOnly || matches[0].readOnly ? { jiraReadOnly: true } : {}), identity: JSON.stringify([localFieldId, spec.key, 'hours']) };
  }
  return mappings;
}
const timeMappingIdentities = mappings => Object.fromEntries(Object.entries(mappings).map(([field, mapping]) => [field, mapping.identity]));
// Read selected raw numeric totals to preserve explicit null as a clear.
// Import normalization omits unavailable totals; Sync must distinguish that
// from a field deliberately cleared upstream. Never parse localized durations.
function addSyncTimeEstimates(tasks, raw, mappings) {
  if (!Object.keys(mappings).length) return tasks;
  const openProject = Object.values(mappings).some(mapping => mapping.remote);
  const packages = new Map(openProject
    ? (raw._embedded?.elements || []).map(item => [String(item.id), item]) : []);
  const issues = new Map((Array.isArray(raw) ? raw : raw.issues || []).map(issue => [String(issue.key), issue]));
  return tasks.map(task => {
    const result = { ...task };
    const issue = issues.get(String(task.externalId));
    const source = issue?.fields || {};
    for (const [field, mapping] of Object.entries(mappings)) {
      if (field === 'jiraEnvironment') {
        const value = source.environment;
        if (value === undefined) continue;
        if (value === null) {
          result[field] = null;
          continue;
        }
        if (typeof value !== 'string' && (value?.type !== 'doc' || !Array.isArray(value.content))) {
          invalid('Invalid Jira Environment text.');
        }
        const { jiraTextToMarkdown, jiraWikiBaseUrl, jiraTextIsMarkdown } = require('./jiraWikiMarkup');
        const { adfPlainText } = require('./externalParsers');
        const markdown = jiraTextToMarkdown(value, adfPlainText, {
          markdown: jiraTextIsMarkdown(raw), baseUrl: jiraWikiBaseUrl(issue),
        });
        if (!validJiraEnvironment(markdown)) invalid('Jira Environment exceeds the custom field text limit.');
        result[field] = markdown.trim() ? markdown : null;
        continue;
      }
      if (Object.hasOwn(JIRA_SYNC_TIMESTAMPS, field)) {
        const value = source[JIRA_SYNC_TIMESTAMPS[field].sourceField];
        if (value === null || JIRA_SYNC_TEXT_FIELDS[field].valid(value)) result[field] = value;
        continue;
      }
      if (field === 'jiraStatusCategory') {
        const category = source.status?.statusCategory;
        if (source.status === null || category === null) result[field] = null;
        else if (JIRA_SYNC_TEXT_FIELDS[field].valid(category?.key)) result[field] = category.key;
        continue;
      }
      if (field === 'jiraResolution' || field === 'jiraStatus') {
        const link = field === 'jiraStatus' ? source.status : source.resolution;
        if (link === null) result[field] = null;
        else if (JIRA_SYNC_TEXT_FIELDS[field].valid(link?.name)) result[field] = link.name;
        continue;
      }
      if (field === 'jiraCreator') {
        const name = source.creator?.displayName;
        if (JIRA_SYNC_TEXT_FIELDS[field].valid(name)) result[field] = name;
        continue;
      }
      if (field === 'jiraIssueType') {
        if (source.issuetype === undefined) continue;
        const name = source.issuetype?.name;
        if (!validJiraIssueType(name)) invalid('Invalid Jira issue type.');
        result[field] = name;
        continue;
      }
      if (Object.hasOwn(JIRA_SYNC_PEOPLE_FIELDS, field)) {
        const { remote, valid } = JIRA_SYNC_PEOPLE_FIELDS[field];
        const person = source[remote];
        const id = person?.[mapping.jiraUserKey];
        if (person === null) result[field] = null;
        else if (valid(id)) result[field] = id;
        continue;
      }
      if (Object.hasOwn(JIRA_COUNT_FIELDS, field)) {
        const value = JIRA_COUNT_FIELDS[field].read(source);
        if (value === undefined) continue;
        if (!validJiraCount(value, JIRA_COMPUTED_TIME_FIELDS[field]?.max) &&
            !(value === null && Object.hasOwn(JIRA_COMPUTED_TIME_FIELDS, field))) {
          invalid(`Invalid ${JIRA_COUNT_FIELDS[field].name}.`);
        }
        result[field] = value;
        continue;
      }
      if (mapping.remote) {
        const item = packages.get(String(task.externalId));
        if (field === 'openProjectMilestone') {
          if (item && Object.hasOwn(item, 'date')) {
            if (item.date !== null && !isCalendarDate(item.date)) invalid('Invalid OpenProject milestone date.');
            result[field] = true;
          } else if (item && (Object.hasOwn(item, 'dueDate') || Object.hasOwn(item, 'startDate'))) {
            result[field] = false;
          }
          continue;
        }
        if (field === 'customFieldObjects' && item) {
          const cleared = clearedOpenProjectCustomFieldObjects(item);
          if (cleared.length) result.clearedOpenProjectCustomFieldObjects = cleared;
        }
        const value = field === 'position' ? openProjectBacklogPosition(item)
          : mapping.unit === 'text' ? openProjectTextValue(item, mapping.remote, { allowSingleCategoryCollection: true }) : item?.[mapping.remote];
        if (value === undefined) continue;
        if (mapping.unit === 'boolean') {
          if (typeof value !== 'boolean') invalid(`Invalid OpenProject ${mapping.remote}: expected a boolean.`);
          result[field] = value;
          continue;
        }
        if (mapping.unit === 'text') {
          if (value !== null && !OPENPROJECT_TEXT_FIELDS[mapping.remote].valid(value)) invalid(`Invalid OpenProject ${mapping.name.replace(/^OpenProject /, '')}.`);
          result[field] = value;
          continue;
        }
        if (mapping.unit === 'date') {
          if (value !== null && !isCalendarDate(value)) invalid(`Invalid OpenProject ${mapping.remote}: expected a calendar date or null.`);
          result[field] = value;
          continue;
        }
        if (mapping.unit === 'percent' || field === 'progress') {
          if (value !== null && (!Number.isInteger(value) || value < 0 || value > 100)) {
            invalid(`Invalid OpenProject ${mapping.remote}: expected an integer from 0 to 100 or null.`);
          }
          result[field] = value;
          continue;
        }
        if (mapping.unit === 'rank') {
          if (value !== null && !validOpenProjectBacklogPosition(value)) {
            invalid('Invalid OpenProject backlog position: expected a nonnegative integer or null.');
          }
          result[field] = value;
          continue;
        }
        if (mapping.unit === 'integer') {
          if (value !== null && !validOpenProjectWorkValue(value, false, mapping.unit)) {
            invalid(`Invalid OpenProject ${mapping.remote}: expected a nonnegative integer or null.`);
          }
          result[field] = value;
          continue;
        }
        const hours = value === null ? null : isoDurationHours(value, 3600);
        if (hours !== null && (!Number.isFinite(hours) || hours > 1e12)) {
          invalid(`Invalid OpenProject ${mapping.remote}: expected an ISO 8601 duration or null.`);
        }
        result[field] = hours;
        continue;
      }
      const tracking = source.timetracking || {};
      const value = Object.hasOwn(tracking, mapping.nested) ? tracking[mapping.nested] : source[mapping.flat];
      if (value === undefined) continue;
      if (value !== null && (!Number.isSafeInteger(value) || value < 0 || value / 3600 > 1e12)) {
        invalid(`Invalid Jira ${mapping.nested}: expected nonnegative integer seconds or null.`);
      }
      result[field] = value === null ? null : value / 3600;
    }
    return result;
  });
}
function cardSyncTimes(card, mappings) {
  return Object.fromEntries(Object.entries(mappings).map(([field, mapping]) => {
    if (!['date', 'boolean', 'text'].includes(mapping.unit)) return [field, cardSyncEstimate(card, mapping)];
    const values = (card.customFields || []).filter(entry => entry._id === mapping.localFieldId);
    const value = values[0]?.value === '' ? null : values[0]?.value ?? null;
    if (Object.hasOwn(JIRA_SYNC_TEXT_FIELDS, field)) {
      const { valid, name } = JIRA_SYNC_TEXT_FIELDS[field];
      if (values.length > 1 || (value !== null && !valid(value))) invalid('Invalid local ' + name + '.');
      return [field, value];
    }
    if (mapping.unit === 'text') {
      if (values.length > 1 || (value !== null && !OPENPROJECT_TEXT_FIELDS[mapping.remote].valid(value))) invalid(`Invalid local ${mapping.name}.`);
      return [field, value];
    }
    if (mapping.unit === 'boolean') {
      if (values.length > 1 || (value !== null && typeof value !== 'boolean')) invalid(`Invalid local OpenProject ${field} checkbox.`);
      return [field, value];
    }
    if (values.length > 1 || (value !== null && (!(value instanceof Date) || !Number.isFinite(value.getTime())))) {
      invalid(`Invalid local OpenProject ${field} date.`);
    }
    return [field, value === null ? null : value.toISOString().slice(0, 10)];
  }));
}
function jiraMappedTextExportValue(card, fieldId, field) {
  const values = (card.customFields || []).filter(field => field._id === fieldId);
  if (values.length > 1) return undefined;
  if (values.length === 1) return values[0].value === '' ? null : values[0].value;
  const baseline = card.syncLastSource;
  if (card.syncSourceType === 'jira' && baseline?.[field] === null &&
      baseline[field + 'Mapping'] === JSON.stringify([fieldId, field, 'text'])) return null;
  return undefined;
}

function syncTimeBaseline(task, mappings) {
  const baseline = {};
  for (const [field, mapping] of Object.entries(mappings)) if (task[field] !== undefined) {
    baseline[field] = task[field]; baseline[`${field}Mapping`] = mapping.identity;
  }
  return baseline;
}
function syncValueChanges(changes, card, estimateMapping, timeMappings = {}) {
  let result = estimateChanges(changes, card, estimateMapping);
  for (const field of MAPPED_FIELDS) {
    if (!Object.hasOwn(result, field)) continue;
    const { [field]: value, ...rest } = result;
    if (!timeMappings[field]) invalid('Missing Sync time estimate mapping.');
    const current = { customFields: result.customFields || card?.customFields || [] };
    const mapped = timeMappings[field].unit === 'date' && value !== null ? new Date(`${value}T00:00:00.000Z`) : value;
    result = { ...rest, ...estimateChanges({ estimate: mapped }, current, timeMappings[field]) };
  }
  for (const [field, stored] of [['dueDate', 'dueAt'], ['startDate', 'startAt'], ['reminderDate', 'reminderAt']]) {
    if (!Object.hasOwn(result, field)) continue;
    const { [field]: date, ...rest } = result;
    result = { ...rest, [stored]: date ? new Date(date.length === 10 ? `${date}T00:00:00Z` : date) : null };
  }
  return result;
}
module.exports = { MAPPED_FIELDS, OPENPROJECT_READ_ONLY_FIELDS, syncTimeFieldSelector, syncTimeMappings, timeMappingIdentities, addSyncTimeEstimates, cardSyncTimes, jiraMappedTextExportValue, syncTimeBaseline, syncValueChanges };
