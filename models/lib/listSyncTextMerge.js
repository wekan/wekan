'use strict';
const { createHash } = require('node:crypto');
const { MAPPED_FIELDS } = require('./listSyncTimeEstimates');
const { openProjectObjectChoices, sameOpenProjectDuration } = require('./openProjectDurations');
const { exactFieldSelector } = require('./exactFieldSelector');
const { ISSUE_DETAIL_SOURCES } = require('./listSyncIssueDetails');
const { DEPENDENCY_SYNC_SOURCES, SUBTASK_SYNC_SOURCES, SOURCE_PLANNING } = require('./apiSyncSources');

// All workers protect the same first mapping, independent of cursor order.
const compareSyncCardIds = (a, b) => a._id < b._id ? -1 : a._id > b._id ? 1 : 0;

const descriptionDigest = text => typeof text === 'string'
  ? createHash('sha256').update(text, 'utf16le').digest('hex') : undefined;

function setSyncDescriptionBaseline(baseline, sourceType, text) {
  if (sourceType === 'notionapi') {
    delete baseline.description;
    baseline.descriptionHash = descriptionDigest(text);
  } else baseline.description = text;
  return baseline;
}

// Compare selected scalar fields to the last accepted source values.
// Legacy cards without a baseline must first agree with the source; guessing
// would make an old local edit indistinguishable from an upstream change.
function samePlannerInstant(a, b) {
  return a === b || (typeof a === 'string' && typeof b === 'string' &&
    Number.isFinite(Date.parse(a)) && Date.parse(a) === Date.parse(b));
}

function planSyncTextMerge(tasks, cards, estimateMapping = null, timeMappings = {}) {
  const byId = new Map(), baselines = new Map(), conflicts = [];
  for (const card of [...cards].sort(compareSyncCardIds)) {
    if (!card.syncExternalId) continue;
    const id = String(card.syncExternalId);
    if (byId.has(id)) conflicts.push({ cardId: card._id, externalId: id, field: 'syncExternalId' });
    else byId.set(id, card);
  }
  if (conflicts.length) return { tasks, baselines, conflicts };
  const merged = tasks.map(task => {
    const card = byId.get(String(task.externalId));
    if (!card) return task;
    const result = { ...task }, baseline = { ...(card.syncLastSource || {}) };
    if (task.startDateMapping && baseline.startDateMapping !== task.startDateMapping) {
      delete baseline.startDate;
      baseline.startDateMapping = task.startDateMapping;
    }
    if (estimateMapping && baseline.estimateMapping !== estimateMapping.identity) {
      delete baseline.estimate;
      baseline.estimateMapping = estimateMapping.identity;
    }
    for (const [field, mapping] of Object.entries(timeMappings)) {
      if (baseline[`${field}Mapping`] !== mapping.identity) {
        delete baseline[field]; baseline[`${field}Mapping`] = mapping.identity;
      }
    }
    for (const field of ['title', 'description', 'spentTime', 'estimate', ...MAPPED_FIELDS, 'dueDate', 'startDate', 'reminderDate', 'dueComplete']) {
      if (field === 'customFieldObjects' && timeMappings.customFieldObjects) {
        const choices = openProjectObjectChoices(card, task, timeMappings.customFieldObjects);
        if (choices.incoming === undefined) delete result[field];
        else if (choices.local === choices.source) {
          result[field] = choices.local;
          baseline[field] = choices.incoming;
          continue;
        } else result[field] = choices.incoming;
      }
      if (result[field] === undefined) continue;
      const incoming = result[field], local = card[field];
      if (field === 'description' && card.syncSourceType === 'notionapi') {
        const previous = baseline.descriptionHash || descriptionDigest(baseline.description);
        if (local === incoming || (previous !== undefined && descriptionDigest(local) === previous)) {
          setSyncDescriptionBaseline(baseline, card.syncSourceType, incoming);
        } else if (previous !== undefined && descriptionDigest(incoming) === previous) result[field] = local;
        else conflicts.push({ cardId: card._id, externalId: String(task.externalId), field });
        continue;
      }
      const known = Object.prototype.hasOwnProperty.call(baseline, field);
      const plannerDate = card.syncSourceType === 'plannerapi' && ['startDate', 'dueDate'].includes(field);
      const same = field === 'duration' ? sameOpenProjectDuration : plannerDate ? samePlannerInstant : (a, b) => a === b;
      if (same(local, incoming)) baseline[field] = incoming;
      else if (known && same(local, baseline[field])) baseline[field] = incoming;
      else if (!known && field === 'reminderDate' && local === '') baseline[field] = incoming;
      else if (known && same(incoming, baseline[field])) result[field] = local;
      else conflicts.push({ cardId: card._id, externalId: String(task.externalId), field });
    }
    if (JSON.stringify(baseline) !== JSON.stringify(card.syncLastSource || {})) baselines.set(card._id, baseline);
    return result;
  });
  return { tasks: merged, baselines, conflicts };
}
function syncTextSelector(card, boardId, listId) {
  const selector = { _id: card._id, boardId, listId };
  const fields = ['title', 'description', 'spentTime', 'archived', 'syncExternalId', 'syncSourceType', 'syncSourceKey', 'syncLastSource'];
  if (['estimate', ...MAPPED_FIELDS].some(field => Object.hasOwn(card, field))) fields.push('customFields');
  // A run that maps planning compares the card's Scrum planning and its
  // revision too, so a concurrent Scrum edit is a retry, not a lost edit.
  if (Object.hasOwn(card, 'dueComplete')) fields.push('dueComplete');
  if (Object.hasOwn(card, 'dueDate')) fields.push('dueAt');
  if (Object.hasOwn(card, 'startDate')) fields.push('startAt');
  if (Object.hasOwn(card, 'reminderDate')) fields.push('reminderAt');
  if (Object.hasOwn(card, 'scrum')) fields.push('scrum', 'scrumRevision');
  Object.assign(selector, exactFieldSelector(card, fields));
  return selector;
}
const CORE_SYNC_FIELDS = ['title', 'description', 'spentTime', 'estimate', ...MAPPED_FIELDS,
  'dueDate', 'startDate', 'reminderDate', 'dueComplete'];

const SCOPED_DETAIL_FIELDS = ['notionPeople', 'teamworkPeople', 'asanaPeople', 'clickupPeople', 'linearPeople', 'plankaPeople', 'wrikePeople', 'mondayPeople', 'repositoryPeople', 'taigaPeople', 'kanboardPeople', 'redminePeople', 'meistertaskPeople', 'businessmapPeople', 'plannerPeople', 'fizzyPeople', 'basecampPeople', 'planePeople', 'deckPeople', 'todoistPeople', 'kanbanflowPeople', 'trelloPeople', 'jiraPeople', 'openProjectPeople',
  'openProjectResponsiblePeople', 'openProjectWatchers', 'timeEntries', 'comments', 'labels', 'checklists'];

const SCOPED_WRITE_BACK_SOURCES = new Set(['jira', 'openproject', 'teamworkapi', 'meistertaskapi', 'mslistsapi', 'plannerapi', 'kanboard', 'vikunjaapi', 'planka', 'trellolist', 'gitlab', 'mstodo', 'googletasks', 'todoistapi', 'basecamp']);

function canApplyScopedSync(source) {
  return Boolean(source?.type && source.enabled !== false &&
    (!source.issueDetails || ISSUE_DETAIL_SOURCES.includes(source.type)) &&
    (!source.writeBack || SCOPED_WRITE_BACK_SOURCES.has(source.type)) &&
    (source.fields || ['title', 'description']).every(field => SCOPED_DETAIL_FIELDS.includes(field) || CORE_SYNC_FIELDS.includes(field) ||
      (SOURCE_PLANNING[source.type] || []).includes(field) ||
      (field === 'subtasks' && SUBTASK_SYNC_SOURCES.includes(source.type)) ||
      (source.type === 'googletasks' && field === 'taskOrder') ||
      (['taiga', 'fizzyapi', 'openproject', 'basecamp', 'jira'].includes(source.type) && field === 'attachments') ||
      (source.type === 'openproject' && field === 'openProjectHierarchy') ||
      (field === 'dependencies' && DEPENDENCY_SYNC_SOURCES.includes(source.type)) ||
      (source.type === 'jira' && ['jiraHistory', 'jiraVoterIdentities', 'jiraWebLinks'].includes(field))));
}

function selectSyncTextFields(tasks, fields) {
  const wanted = new Set(fields === undefined ? ['title', 'description'] : fields);
  return tasks.map(task => {
    const selected = { ...task };
    for (const field of CORE_SYNC_FIELDS) if (!wanted.has(field)) delete selected[field];
    return selected;
  });
}
// Keep a local edit until it agrees with the source or is explicitly reverted.
function openProjectCustomFieldMerge(local, incoming, previous, type, mappingChanged = false) {
  const multi = type === 'dropdownMultiSelect';
  const snapshot = value => descriptionDigest(JSON.stringify(multi && Array.isArray(value) ? [...value].sort() : value));
  const remote = snapshot(incoming);
  const current = snapshot(local);
  if (mappingChanged && current !== undefined && current !== remote) return;
  const emptyChoice = multi ? snapshot([]) : type === 'dropdown' ? snapshot('') : undefined;
  const clearedChoice = current === undefined && previous === emptyChoice;
  if (previous !== undefined && current !== previous && current !== remote && !clearedChoice) return;
  return { snapshot: remote, changed: current !== remote };
}

module.exports = { SCOPED_WRITE_BACK_SOURCES, canApplyScopedSync, planSyncTextMerge, syncTextSelector, selectSyncTextFields, compareSyncCardIds, setSyncDescriptionBaseline, openProjectCustomFieldMerge };
