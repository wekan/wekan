import { exportCardAttachments, rewriteAttachmentComments, sourceAttachmentLinkExporter } from './apiAttachmentExport.js';
import { wekanAttachmentLinkExporter } from './portableAttachments.js';
import { openProjectApiHeaders, openProjectApiPath, confirmsOpenProjectComment, matchesOpenProjectPhase, normalizeOpenProjectTimeEntryLinks, normalizeOpenProjectWorkPackagePaths, readOpenProjectAssignableSprints, openProjectCompletionStatus, openProjectBudgetLinks, openProjectCategoryLinks, openProjectPriorityChoices, readOpenProjectCustomOption, readOpenProjectCustomPrincipal, readOpenProjectCustomVersion, openProjectWorkspaceResourceChoices, openProjectVersionChoicePath, readOpenProjectHierarchyChoices, readOpenProjectVersionChoices, validOpenProjectCustomLink } from './apiImport/openproject.js';
import { importedCustomFieldName, planImportedLinks } from './importedTaskPlan.js';
import { jiraCascadeSelection } from './jiraCascadingSelect.js';
import { jiraChoiceSchema, jiraPortableFieldType, validJiraSourceFieldName } from './jiraCustomFieldTypes.js';
import { cardParentIds } from './cardParents.js';
import { STORY_POINTS_FIELD } from './externalScrumPlanning.js';
import { openProjectDestinationFieldAliases, pairedExportName } from './openProjectFieldNames.js';

import { sameTimestampInstant } from './listSyncIssueDueDates.js';
import { exportDay, exportDropdownOptions, openProjectExportDateType, openProjectExportTextType, planExportDependencies } from './exportFields.js';
import { availableForNamedMapping } from './systemFieldMappings.js';
import openProjectDurations from './openProjectDurations.js';
import openProjectVersions from './openProjectVersions.js';
import { normalizeTimeEntry, sumHours } from './timeEntries.js';
import { matchesOpenProjectTimeEntry } from './openProjectTimeEntryWriteBack.js';

export const OPENPROJECT_RESPONSIBLE_FIELD = 'OpenProject responsible';
export const OPENPROJECT_AUTHOR_FIELD = openProjectDurations.OPENPROJECT_TEXT_FIELDS.author.name;

const { OPENPROJECT_TIME_FIELDS, OPENPROJECT_PROGRESS_FIELD, OPENPROJECT_BOOLEAN_FIELDS, OPENPROJECT_TEXT_FIELDS, OPENPROJECT_MILESTONE_FIELD, OPENPROJECT_CLEARABLE_METADATA_LINKS, openProjectHasClearedLink } = openProjectDurations;
const { openProjectChoicePath, openProjectHierarchyTrail, isOpenProjectPrincipalPath, isOpenProjectCategoryCollection, OPENPROJECT_CHOICE_TYPES_BY_RESOURCE, sameOpenProjectLabels } = openProjectVersions;
const { hasOpenProjectScalarType, openProjectHasClearedMappedValue, sameOpenProjectDuration, sameOpenProjectEffort, validOpenProjectTimestamp } = openProjectDurations;
const principalPath = /^\/api\/v3\/(users|groups|placeholder_users)\/[1-9]\d{0,15}$/;

function matchesCustomFieldName(key, property, name, aliases) {
  return /^customField[1-9]\d{0,15}$/.test(key) && typeof property?.name === 'string' &&
    (property.name === name || importedCustomFieldName(property.name) === name || aliases.get(key) === name);
}

const linkedFields = {
  budget: /^\/api\/v3\/budgets\/[1-9]\d*$/,
  type: /^\/api\/v3\/types\/[1-9]\d*$/,
  status: /^\/api\/v3\/statuses\/[1-9]\d*$/,
  priority: /^\/api\/v3\/priorities\/[1-9]\d*$/,
};
const linkedFieldReferences = new Map([...Object.keys(linkedFields), 'projectPhase'].map(field => [field + 'Reference', field]));
const sourceTimestamps = ['createdAt', 'updatedAt'];
const nullableEffortFields = new Set([...Object.values(OPENPROJECT_TIME_FIELDS).map(({ remote }) => remote), 'percentageDone', 'storyPoints']);
const clearableWorkBaselines = new Map([
  ...Object.entries(OPENPROJECT_TIME_FIELDS).map(([field, { remote }]) => [remote, { field, unit: 'hours' }]),
  ['percentageDone', { field: 'progress', unit: 'percent' }],
  ['duration', { field: 'duration', unit: 'duration' }],
  ['storyPoints', { field: 'estimate', source: 'openproject:storyPoints', unit: 'points' }],
]);
const confirmedWorkLinks = [...OPENPROJECT_CLEARABLE_METADATA_LINKS,
  'categories', 'assignee', 'responsible', 'type', 'status', 'priority'];
const workFields = [
  ...Object.values(OPENPROJECT_TIME_FIELDS).map(field => ({ ...field, type: 'number' })),
  { ...OPENPROJECT_PROGRESS_FIELD, type: 'number' },
  { remote: 'storyPoints', name: STORY_POINTS_FIELD, type: 'number' },
  { remote: 'milestone', name: OPENPROJECT_MILESTONE_FIELD, type: 'checkbox' },
  { remote: 'duration', name: OPENPROJECT_TEXT_FIELDS.duration.name, type: 'text' },
  ...sourceTimestamps.map(remote => ({ remote, name: OPENPROJECT_TEXT_FIELDS[remote].name, type: 'text' })),
  { remote: 'ignoreNonWorkingDays', name: OPENPROJECT_BOOLEAN_FIELDS.ignoreNonWorkingDays, type: 'checkbox' },
  { remote: 'scheduleManually', name: OPENPROJECT_BOOLEAN_FIELDS.scheduleManually, type: 'checkbox' },
  ...Object.keys(linkedFields).map(remote => ({ remote, name: OPENPROJECT_TEXT_FIELDS[remote].name, type: 'text' })),
  { remote: 'category', name: OPENPROJECT_TEXT_FIELDS.category.name, type: 'text' },
  ...[...linkedFieldReferences.keys()].map(remote => ({ remote, name: OPENPROJECT_TEXT_FIELDS[remote].name, type: 'text' })),
  { remote: 'categories', name: OPENPROJECT_TEXT_FIELDS.categoryReferences.name, type: 'text',
    sourceReference: 'categoryReferences' },
  { remote: 'labels', name: OPENPROJECT_TEXT_FIELDS.labelReferences.name, type: 'text',
    sourceReference: 'labelReferences' },
  { remote: 'projectPhase', name: OPENPROJECT_TEXT_FIELDS.projectPhase.name, type: 'text' },
  ...Object.entries(openProjectDurations.OPENPROJECT_VERSION_REFERENCE_FIELDS)
    .map(([source, { name, link }]) => ({ name, remote: link, type: 'text', sourceReference: source })),
];

export function openProjectExportWorkFields(definitions, { dates = true, customFields = true } = {}) {
  const mappings = new Map();
  for (const { name, remote, type } of workFields) {
    if (!(sourceTimestamps.includes(remote) ? dates : customFields)) continue;
    const matches = definitions.filter(field => field.type === type && field.name === name && availableForNamedMapping(field));
    if (matches.length === 1 && !matches[0].adminOnly) mappings.set(remote, matches[0]._id);
  }
  return mappings;
}

export function openProjectExportWorkSourceFields(mappings) {
  return [...new Set([...mappings.keys()].flatMap(remote => {
    const baseline = clearableWorkBaselines.get(remote);
    if (baseline) return [baseline.field];
    const sourceReference = workFields.find(field => field.remote === remote)?.sourceReference;
    if (sourceReference) return [sourceReference];
    if (linkedFieldReferences.has(remote)) return [remote, linkedFieldReferences.get(remote)];
    return OPENPROJECT_CLEARABLE_METADATA_LINKS.includes(remote) ? [remote] : [];
  }))];
}

function sameOpenProjectSource(card, destinationUrl) {
  if (!destinationUrl || card.syncSourceType !== 'openproject' || typeof card.syncSourceKey !== 'string') return false;
  try {
    const key = JSON.parse(card.syncSourceKey);
    return Array.isArray(key) && key.length === 3 && key[0] === 'openproject' && key[1] === destinationUrl;
  } catch {
    return false;
  }
}

export function openProjectExportWorkValues(card, mappings, destinationUrl, labelValues) {
  const categoryLabels = labelValues?.categories ?? (labelValues ? [] : undefined);
  const values = {};
  for (const [remote, id] of mappings) {
    const entries = (card.customFields || []).filter(entry => entry._id === id);
    if (entries.length === 1) {
      const field = workFields.find(field => field.remote === remote);
      if (field?.sourceReference) {
        const links = openProjectDurations.readOpenProjectLinkCollection(entries[0].value, field.sourceReference);
        const baseline = card.syncLastSource;
        const source = field.sourceReference;
        const sameSource = sameOpenProjectSource(card, destinationUrl) &&
          baseline?.[source + 'Mapping'] === JSON.stringify([id, source, 'text']) &&
          baseline[source] === entries[0].value;
        if (remote === 'categories' || remote === 'labels') {
          const normalize = remote === 'labels' ? labelNameKey : name => name;
          const selected = remote === 'labels' ? labelValues?.labels : categoryLabels;
          const names = new Set(links?.map(link => normalize(link.title)).filter(Boolean));
          if (!links || !sameSource || !selected || names.size !== selected.length ||
              (remote === 'labels' && links.some(link => !normalize(link.title))) ||
              !selected.every(name => names.has(normalize(name)))) continue;
        }
        // Exact IDs require a verified source baseline and the same server.
        values[remote] = links?.map(link => sameSource ? { href: link.href } : link.title);
      } else values[remote] = entries[0].value;
    }
    else if (OPENPROJECT_CLEARABLE_METADATA_LINKS.includes(remote) && openProjectHasClearedLink(card, remote, id)) values[remote] = null;
    else {
      const baseline = clearableWorkBaselines.get(remote);
      if (baseline && openProjectHasClearedMappedValue(card, baseline.field, id, baseline.source ?? remote, baseline.unit)) values[remote] = null;
    }
  }
  const baseline = card.syncLastSource;
  const sameServer = sameOpenProjectSource(card, destinationUrl);
  for (const [reference, field] of linkedFieldReferences) {
    const href = values[reference];
    delete values[reference];
    const currentValue = values[field];
    if (field === 'priority' && labelValues && !Object.hasOwn(values, field) &&
        (!labelValues.priority || labelValues.priority !== baseline?.priority)) continue;
    if (field === 'projectPhase' && labelValues && !Object.hasOwn(values, field)) {
      const labels = labelValues.projectPhase ?? [];
      if (labels.length !== (baseline?.projectPhase ? 1 : 0) ||
          labels.some(label => label !== baseline?.projectPhase)) continue;
    }
    if (sameServer && OPENPROJECT_TEXT_FIELDS[reference].valid(href) &&
        baseline?.[reference] === href &&
        baseline[reference + 'Mapping'] === JSON.stringify([mappings.get(reference), reference, 'text']) &&
        (!Object.hasOwn(values, field) || (typeof currentValue === 'string' && currentValue === baseline[field]))) {
      values[field] = { href };
    }
  }
  return values;
}

const reservedScalarNames = new Set([
  ...workFields.map(field => field.name),
  ...Object.values(openProjectDurations.OPENPROJECT_TEXT_FIELDS).map(field => field.name),
  ...Object.values(openProjectDurations.OPENPROJECT_DERIVED_DATES),
  ...Object.values(OPENPROJECT_BOOLEAN_FIELDS),
  ...openProjectDurations.OPENPROJECT_READ_ONLY_WORK_FIELDS.map(field => field.name),
  openProjectDurations.OPENPROJECT_BACKLOG_POSITION_FIELD,
  OPENPROJECT_RESPONSIBLE_FIELD,
]);

function pairedCommentLookup(card, byId) {
  const paired = new Map();
  for (const entry of card.customFields || []) {
    const field = byId.get(entry._id);
    const key = field?.settings?.openProjectCommentKey;
    if (!key || field.adminOnly) continue;
    paired.set(key, paired.has(key) ? null : { field, value: entry.value });
  }
  return field => {
    const key = field.settings?.openProjectCommentKey;
    if (paired.get(key)?.field !== field || !/^customField[1-9]\d{0,15}$/.test(key)) return {};
    const comment = paired.get(key.replace('Field', 'Comment'));
    const name = pairedExportName(field);
    if (comment?.field.type !== 'text' || (comment.value !== null && typeof comment.value !== 'string')) return { name };
    return { name, comment: { name: pairedExportName(comment.field), value: comment.value,
      ...(comment.field.settings?.openProjectFormattable ? { formattable: true } : {}) } };
  };
}

export function openProjectExportScalarFields(card, definitions) {
  const byId = new Map(definitions.map(field => [field._id, field]));
  const commentFor = pairedCommentLookup(card, byId);
  return (card.customFields || []).flatMap(({ _id, value }) => {
    const field = byId.get(_id);
    if (!field || field.adminOnly || (reservedScalarNames.has(field.name) && !hasOpenProjectScalarType(field))) return [];
    // A field comment must never populate an ordinary same-name field.
    if (field.settings?.openProjectCommentKey?.startsWith('customComment')) return [];
    let type = field.type;
    const textType = openProjectExportTextType(field);
    if (textType === 'openProjectLink') type = 'link';
    else if (textType === 'openProjectFormattable') type = 'formattable';
    if (type === 'date') {
      type = openProjectExportDateType(field.settings) === 'openProjectDate' ? 'dateOnly' : 'date';
      if (value !== null) {
        if (!(value instanceof Date) || !Number.isFinite(value.getTime())) return [];
        value = type === 'dateOnly' ? exportDay(value) : value.toISOString();
      }
    }
    if (!['text', 'formattable', 'link', 'checkbox', 'number', 'dateOnly', 'date'].includes(type)) return [];
    const sourceType = field.settings?.openProjectScalarType;
    const numericType = type === 'number' && ['Integer', 'Float'].includes(sourceType) ? sourceType : undefined;
    return [{ name: field.name, type, value, ...(numericType ? { numericType } : {}), ...commentFor(field) }];
  });
}

export function scalarWorkValue(type, value, targetType) {
  if (type === 'link' && targetType === 'Link' && validOpenProjectCustomLink(value)) return value;
  if (type === 'text' && targetType === 'String' && typeof value === 'string') return value;
  if (type === 'formattable' && targetType === 'Formattable' && typeof value === 'string') return { raw: value };
  if (type === 'checkbox' && targetType === 'Boolean' && typeof value === 'boolean') return value;
  if (type === 'number' && (targetType === 'Integer' ? Number.isSafeInteger(value)
    : targetType === 'Float' && Number.isFinite(value))) return value;
  if (type === 'dateOnly' && targetType === 'Date' && exportDay(value) === value) return value;
  if (type === 'date' && targetType === 'DateTime' && validOpenProjectTimestamp(value)) return value;
  return undefined;
}

const scalarTargetTypes = new Map([
  ['number', ['Integer', 'Float']], ['checkbox', ['Boolean']], ['text', ['String']],
  ['formattable', ['Formattable']], ['link', ['Link']], ['dateOnly', ['Date']], ['date', ['DateTime']],
]);

function applyFieldComments(body, comments, schema) {
  const aliases = openProjectDestinationFieldAliases(schema);
  const applied = [];
  for (const [key, comment] of comments) {
    const commentKey = key.replace('Field', 'Comment');
    const target = schema[commentKey];
    const type = comment.formattable ? 'Formattable' : 'String';
    if (target?.writable !== true || target.type !== type || target.location != null ||
        (target.name !== comment.name && aliases.get(commentKey) !== comment.name) ||
        (comment.value === null ? target.required !== false : typeof comment.value !== 'string')) continue;
    body[commentKey] = comment.formattable && comment.value !== null ? { raw: comment.value } : comment.value;
    applied.push([commentKey, type, key]);
  }
  return applied;
}

function applyScalarFields(body, fields, schema, comments) {
  const applied = [];
  const assignments = new Map();
  const aliases = openProjectDestinationFieldAliases(schema);
  for (const { name, type, value, numericType, comment } of fields) {
    const targetTypes = numericType ? [numericType] : scalarTargetTypes.get(type);
    const matches = Object.entries(schema || {}).filter(([key, field]) =>
      matchesCustomFieldName(key, field, name, aliases) && targetTypes?.includes(field.type));
    if (matches.length !== 1) continue;
    const [[key, property]] = matches;
    if (property.writable !== true || property.location != null) continue;
    assignments.set(key, assignments.has(key) ? null : { type, value, property, comment });
  }
  for (const [key, assignment] of assignments) {
    if (!assignment) continue;
    const { type, value, property } = assignment;
    const clearsOptionalField = value === null && property.required === false;
    const converted = clearsOptionalField ? null : scalarWorkValue(type, value, property.type);
    if (converted === undefined) continue;
    body[key] = converted;
    applied.push([key, property.type]);
    if (assignment.comment) comments.set(key, assignment.comment);
  }
  return applied;
}

export function sameScalarWorkValue(actual, expected, type) {
  if (expected === null) return actual === null;
  if (type === 'Link') return validOpenProjectCustomLink(actual) && validOpenProjectCustomLink(expected) &&
    new URL(actual).href === new URL(expected).href;
  if (type === 'Formattable') return actual?.raw === expected.raw;
  if (type === 'DateTime') {
    return validOpenProjectTimestamp(actual) && validOpenProjectTimestamp(expected) &&
      sameTimestampInstant(actual, expected);
  }
  return actual === expected;
}

// A clear needs the type of the whole catalog, even when local IDs are absent.
function clearChoiceType(field) {
  const items = field.settings?.dropdownItems ?? [];
  if (!Array.isArray(items)) return;
  const sourceType = jiraChoiceSchema(jiraPortableFieldType(field), field.type);
  const resourceType = OPENPROJECT_CHOICE_TYPES_BY_RESOURCE[field.settings?.openProjectEmptyChoiceResource];
  if (sourceType && resourceType && sourceType !== resourceType) return;
  const declared = sourceType || resourceType;
  if (!items.length) return declared;
  if (sourceType && items.every(item => item && item.openProjectHref == null)) return sourceType;
  const paths = items.map(item => openProjectChoicePath(item?.openProjectHref));
  const type = paths.every(isOpenProjectPrincipalPath) ? 'User'
    : Object.entries(customChoicePaths).find(([, pattern]) => paths.every(path => pattern.test(path)))?.[0];
  return declared && declared !== type ? undefined : type;
}

export function openProjectExportPrincipalFields(card, definitions) {
  const byId = new Map(definitions.map(field => [field._id, field]));
  const commentFor = pairedCommentLookup(card, byId);
  return (card.customFields || []).flatMap(({ _id, value }) => {
    const field = byId.get(_id);
    if (!field || field.adminOnly || !['dropdown', 'dropdownMultiSelect'].includes(field.type)) return [];
    const multi = field.type === 'dropdownMultiSelect';
    const selected = multi ? value : [value];
    if (!Array.isArray(selected)) return [];
    if (multi ? !selected.length : value === '') {
      return clearChoiceType(field) === 'User'
        ? [{ name: field.name, multi, ...commentFor(field), choices: [], complete: true, clear: true }] : [];
    }
    const options = exportDropdownOptions(field);
    if (!options) return [];
    const choices = selected.map(id => {
      const option = options.get(id);
      const path = openProjectChoicePath(option?.openProjectHref);
      return isOpenProjectPrincipalPath(path) && { title: option.name, kind: principalPath.exec(path)[1] };
    });
    if (!choices.some(Boolean)) return [];
    return [{ name: field.name, multi, ...commentFor(field), choices: choices.filter(Boolean), complete: choices.every(Boolean) }];
  });
}

const customChoicePaths = {
  CustomOption: /^\/api\/v3\/custom_options\/[1-9]\d{0,15}$/,
  Version: /^\/api\/v3\/versions\/[1-9]\d{0,15}$/,
  'CustomField::Hierarchy::Item': /^\/api\/v3\/custom_field_items\/[1-9]\d{0,15}$/,
};

export function openProjectExportChoiceFields(card, definitions) {
  const byId = new Map(definitions.map(field => [field._id, field]));
  const commentFor = pairedCommentLookup(card, byId);
  return (card.customFields || []).flatMap(({ _id, value }) => {
    const field = byId.get(_id);
    if (!field || field.adminOnly || reservedScalarNames.has(field.name) ||
        !['dropdown', 'dropdownMultiSelect'].includes(field.type)) return [];
    const multi = field.type === 'dropdownMultiSelect';
    const jiraType = jiraPortableFieldType(field);
    const sourceType = jiraChoiceSchema(jiraType, field.type);
    const sourceName = field.settings?.jiraSourceFieldName;
    const name = sourceType && validJiraSourceFieldName(sourceName) ? sourceName : field.name;
    if (reservedScalarNames.has(name)) return [];
    const selected = multi ? value : [value];
    if (!Array.isArray(selected)) return [];
    if (multi ? !selected.length : value === '') {
      const clearType = clearChoiceType(field);
      return Object.hasOwn(customChoicePaths, clearType) ? [{ name, multi, ...commentFor(field), choices: [], clearType }] : [];
    }
    const options = exportDropdownOptions(field);
    if (!options) return [];
    const items = selected.map(id => options.get(id));
    if (items.some(item => isOpenProjectPrincipalPath(openProjectChoicePath(item?.openProjectHref)))) return [];
    const hierarchy = customChoicePaths['CustomField::Hierarchy::Item'];
    const byPath = new Map();
    for (const option of options.values()) {
      const href = openProjectChoicePath(option.openProjectHref);
      if (!hierarchy.test(href)) continue;
      if (byPath.has(href)) return [];
      const parent = option.openProjectParentHref;
      byPath.set(href, { href, title: option.openProjectLabel ?? option.name,
        parent: parent == null ? undefined : openProjectChoicePath(parent) ?? parent });
    }
    return [{ name, multi, ...(sourceType ? { sourceType } : {}), ...commentFor(field), choices: items.map(item => {
      if (jiraType === 'jiraCascade') {
        const selection = jiraCascadeSelection(item?.name);
        if (!selection) return {};
        const trail = [selection.value];
        if (selection.child) trail.push(selection.child.value);
        return { title: trail.at(-1), trail };
      }
      const path = openProjectChoicePath(item?.openProjectHref);
      if (!hierarchy.test(path)) return { title: item?.name, path };
      const trail = openProjectHierarchyTrail(byPath.get(path), byPath, { complete: true });
      return trail ? { title: trail.at(-1), path, trail } : {};
    }) }];
  });
}

async function applyChoiceFields(body, fields, schema, loadChoices, comments) {
  const applied = [];
  const assignments = new Map();
  const aliases = openProjectDestinationFieldAliases(schema);
  for (const { name, multi, comment, choices, clearType, sourceType } of fields) {
    const matches = Object.entries(schema || {}).filter(([key, field]) => {
      if (!matchesCustomFieldName(key, field, name, aliases) || typeof field.type !== 'string') return false;
      const type = multi ? field.type.replace(/^\[\]/, '') : field.type;
      if (!Object.hasOwn(customChoicePaths, type) || field.type !== (multi ? '[]' + type : type)) return false;
      if (sourceType && sourceType !== type) return false;
      if (!choices.length) return clearType === type;
      return choices.every(choice => choice.path === undefined || customChoicePaths[type].test(choice.path));
    });
    if (matches.length !== 1) continue;
    const [[key, property]] = matches;
    if (property.writable !== true || (property.location != null && property.location !== '_links')) continue;
    assignments.set(key, assignments.has(key) ? null : { multi, comment, choices, property });
  }
  for (const [key, assignment] of assignments) {
    if (!assignment) continue;
    const { multi, choices, property } = assignment;
    const type = multi ? property.type.slice(2) : property.type;
    const path = customChoicePaths[type];
    if (!choices.length && property.required !== true) {
      (body._links ||= {})[key] = multi ? [] : { href: null };
      if (assignment.comment) comments.set(key, assignment.comment);
      applied.push(key);
      continue;
    }
    if (!choices.length || (!multi && choices.length !== 1) ||
        choices.some(choice => typeof choice.title !== 'string' || !choice.title.trim())) continue;
    const allowed = await loadChoices(key, type, property, path);
    if (!allowed) continue;
    const links = choices.map(({ title, trail, path: sourcePath }) => {
      let matches = allowed.filter(choice => choice.titles.includes(title));
      // Flat link-only forms can confirm a unique native root by title.
      // Nested choices and Jira cascades require a complete destination path.
      const flatRoot = sourcePath && trail?.length === 1 && Array.isArray(property._links?.allowedValues) &&
        !property._embedded?.allowedValues;
      if (trail && !flatRoot) {
        if (matches.some(choice => !choice.trail)) return undefined;
        matches = matches.filter(choice => choice.trail.length === trail.length &&
          choice.trail.every((name, index) => name === trail[index]));
      }
      const hrefs = new Set(matches.map(choice => choice.href));
      return hrefs.size === 1 ? { href: hrefs.values().next().value } : undefined;
    });
    if (links.some(link => !link) || new Set(links.map(link => link.href)).size !== links.length) continue;
    (body._links ||= {})[key] = multi ? links : links[0];
    if (assignment.comment) comments.set(key, assignment.comment);
    applied.push(key);
  }
  return applied;
}

export function sameCustomChoice(actual, expected, servicePath = '', base) {
  const resourcePath = href => base && typeof href === 'string'
    ? openProjectDurations.openProjectResourcePath(href, base) : openProjectApiPath(href, servicePath);
  if (!Array.isArray(expected)) {
    if (expected?.href === null) return actual === null || actual?.href === null;
    return typeof expected?.href === 'string' && expected.href.trim() !== '' &&
      resourcePath(actual?.href) === expected.href;
  }
  if (!Array.isArray(actual) || actual.length !== expected.length) return false;
  // Each selection must account for exactly one distinct returned link.
  const remaining = new Set(actual.map(link => resourcePath(link?.href)));
  if (remaining.size !== actual.length) return false;
  for (const link of expected) {
    if (typeof link?.href !== 'string' || !link.href.trim() || !remaining.delete(link.href)) return false;
  }
  return true;
}

const labelCollections = {
  targetVersions: { prefix: 'version:', legacy: 'version', path: /^\/api\/v3\/versions\/[1-9]\d*$/ },
  observedInVersions: { prefix: openProjectVersions.OPENPROJECT_OBSERVED_VERSION_PREFIX, path: /^\/api\/v3\/versions\/[1-9]\d*$/ },
  categories: { prefix: 'OpenProject category: ', legacy: 'category', path: /^\/api\/v3\/categories\/[1-9]\d*$/ },
  labels: { prefix: openProjectVersions.OPENPROJECT_LABEL_PREFIX, path: /^\/api\/v3\/labels\/[1-9]\d*$/ },
  projectPhase: { prefix: 'OpenProject phase: ', single: true, path: /^\/api\/v3\/project_phases\/[1-9]\d*$/ },
};

export function openProjectExportLabelValues(labelNames) {
  const values = {};
  const namesFor = prefix => [...new Set((labelNames || []).filter(name => typeof name === 'string' && name.startsWith(prefix))
    .map(name => name.slice(prefix.length).trim()).filter(Boolean))];
  for (const [field, { prefix }] of Object.entries(labelCollections)) {
    const names = namesFor(prefix);
    if (names.length) values[field] = names;
  }
  const priorities = namesFor(openProjectVersions.OPENPROJECT_PRIORITY_PREFIX);
  if (priorities.length === 1) values.priority = priorities[0];
  return values;
}

function exportWorkPayload(values = {}, { startDate, dueDate }) {
  const payload = {};
  let skipped = 0;
  for (const field of Object.keys(labelCollections)) {
    const versionField = field === 'targetVersions' || field === 'observedInVersions';
    const acceptsReferences = versionField || field === 'categories' || field === 'labels';
    if (!Object.hasOwn(values, field)) continue;
    if (!Array.isArray(values[field])) {
      if (versionField) skipped += 1;
      continue;
    }
    if (!values[field].length && !versionField) continue;
    if (values[field].every(value => OPENPROJECT_TEXT_FIELDS.priority.valid(value) ||
        (acceptsReferences && typeof value?.href === 'string' && labelCollections[field].path.test(value.href)))) {
      payload[field] = values[field];
    }
    else skipped += 1;
  }
  let automatic = false;
  let derivedDuration;
  for (const { remote, sourceReference } of workFields) {
    if (sourceReference || !Object.hasOwn(values, remote)) continue;
    const value = values[remote];
    if (value === null && nullableEffortFields.has(remote)) {
      payload[remote] = null;
    } else if (remote === 'projectPhase') {
      // Older boards supply the phase as a label. A mapped text value wins.
      if (Array.isArray(value)) continue;
      delete payload.projectPhase;
      if (value === null || value === '') payload.projectPhase = [];
      else if (OPENPROJECT_TEXT_FIELDS.projectPhase.valid(value) ||
          OPENPROJECT_TEXT_FIELDS.projectPhaseReference.valid(value?.href)) payload.projectPhase = [value];
      else skipped += 1;
    } else if (remote === 'category') {
      // The editable category is the card's current value. An old imported
      // category label can remain after an edit or explicit clear.
      delete payload.categories;
      if (value === null || value === '') payload.categories = [];
      else if (OPENPROJECT_TEXT_FIELDS.category.valid(value)) payload.categories = [value];
      else skipped += 1;
    } else if (Object.hasOwn(linkedFields, remote)) {
      if ((remote === 'budget' && value === null) || OPENPROJECT_TEXT_FIELDS[remote + 'Reference'].valid(value?.href) ||
          OPENPROJECT_TEXT_FIELDS[remote].valid(value)) payload[remote] = value;
      else skipped += 1;
    } else if (sourceTimestamps.includes(remote)) {
      if (OPENPROJECT_TEXT_FIELDS[remote].valid(value)) payload[remote] = value;
      else skipped += 1;
    } else if (remote === 'duration') {
      // Let the destination derive duration when both calendar dates are supplied.
      if (value !== null && !OPENPROJECT_TEXT_FIELDS.duration.valid(value)) skipped += 1;
      else if (startDate && dueDate) derivedDuration = value;
      else payload[remote] = value;
    } else if (remote === 'milestone') {
      if (value === true) payload.milestone = true;
      else if (value !== false) skipped += 1;
    } else if (remote === 'scheduleManually' && value === false) {
      automatic = true;
    } else if (remote === 'ignoreNonWorkingDays' || remote === 'scheduleManually') {
      if (typeof value === 'boolean') payload[remote] = value;
      else skipped += 1;
    } else if (remote === 'storyPoints') {
      if (Number.isSafeInteger(value) && value >= 0 && value <= 1e12) payload[remote] = value;
      else skipped += 1;
    } else if (remote === OPENPROJECT_PROGRESS_FIELD.remote) {
      if (Number.isInteger(value) && value >= 0 && value <= 100) payload[remote] = value;
      else skipped += 1;
    } else if (typeof value === 'number' && value >= 0 && value <= 1e12) {
      const seconds = Math.round(value * 3600);
      if (Number.isSafeInteger(seconds) && Math.abs(seconds / 3600 - value) <= Number.EPSILON * Math.max(1, value)) {
        payload[remote] = `PT${seconds}S`;
      } else skipped += 1;
    } else skipped += 1;
  }
  return { payload, skipped, automatic, derivedDuration };
}

export function allowedWorkLink(value, property, path, titleField = 'name', servicePath = '', base) {
  if (property?.writable !== true) return undefined;
  const links = property._links?.allowedValues;
  const embedded = property._embedded?.allowedValues;
  const resourcePath = href => base ? openProjectDurations.openProjectResourcePath(href, base) : openProjectApiPath(href, servicePath);
  const inactive = new Set((Array.isArray(embedded) ? embedded : []).flatMap(item => {
    const href = resourcePath(item?._links?.self?.href);
    return /^\/api\/v3\/priorities\/[1-9]\d*$/.test(href) &&
      (item.isActive === false || item.active === false) ? [href] : [];
  }));
  const candidates = [
    ...(Array.isArray(links) ? links : []),
    ...(Array.isArray(embedded) ? embedded.flatMap(item => {
      const self = item?._links?.self;
      const href = resourcePath(self?.href);
      if (base && principalPath.test(href) && !principalResourceHref(item, base)) return [];
      return [{ title: item?.[titleField], href: self?.href }, { title: self?.title, href: self?.href }];
    }) : []),
  ];
  const matched = new Set(candidates.flatMap(link => {
    const href = resourcePath(link?.href);
    if (typeof href !== 'string' || !path.test(href) || inactive.has(href)) return [];
    return (typeof value === 'string' ? link.title === value : href === value?.href) ? [href] : [];
  }));
  return matched.size === 1 ? { href: matched.values().next().value } : undefined;
}

const labelNameKey = value => typeof value === 'string' ? value.trim().toLowerCase() : '';

function applyWorkspaceLabels(body, names, catalog, base) {
  if (names.every(value => typeof value?.href === 'string')) {
    const allowed = new Set(catalog.map(row => openProjectDurations.openProjectResourcePath(row._links.self.href, base)));
    const paths = new Set(names.map(({ href }) => href));
    if (paths.size !== names.length || names.some(({ href }) => !allowed.has(href))) return false;
    (body._links ||= {}).labels = names.map(({ href }) => ({ href }));
    return true;
  }
  if (names.some(value => typeof value !== 'string')) return false;
  const links = [];
  for (const title of names) {
    const key = labelNameKey(title);
    const matches = catalog.filter(row => labelNameKey(row.name) === key);
    if (matches.length > 1 || links.some(link => labelNameKey(link.title) === key)) return false;
    links.push({ href: openProjectDurations.openProjectResourcePath(matches[0]?._links.self.href, base) ?? null, title });
  }
  (body._links ||= {}).labels = links.map(link => link.href === null ? link : { href: link.href });
  return true;
}

async function resolveOpenProjectPhaseChoices(request, base, headers, projectId, property, servicePath) {
  const phasePath = labelCollections.projectPhase.path;
  const offered = property._links.allowedValues.flatMap(link => {
    const href = openProjectDurations.openProjectResourcePath(link?.href, base);
    return phasePath.test(href) ? [{ href, title: link.title }] : [];
  });
  const embedded = property._embedded?.allowedValues;
  const known = new Set(offered.filter(link => typeof link.title === 'string' && link.title.trim()).map(link => link.href));
  if (Array.isArray(embedded)) {
    const offeredPaths = new Set(offered.map(link => link.href));
    for (const row of embedded) {
      const href = openProjectDurations.openProjectResourcePath(row?._links?.self?.href, base);
      if (!offeredPaths.has(href) || !matchesOpenProjectPhase(row, href, projectId, servicePath, base) ||
          typeof row.name !== 'string' || !row.name.trim()) continue;
      known.add(href);
      offered.push({ href, title: row.name });
    }
  }
  const missing = [...new Set(offered.map(link => link.href).filter(href => !known.has(href)))];
  if (missing.length > 1000) return undefined;
  for (let offset = 0; offset < missing.length; offset += 4) {
    const rows = await Promise.all(missing.slice(offset, offset + 4).map(async href => {
      const phase = await request(base + href, { method: 'GET', headers }).catch(() => undefined);
      if (!matchesOpenProjectPhase(phase, href, projectId, servicePath, base) ||
          typeof phase.name !== 'string' || !phase.name.trim()) return undefined;
      return { href, title: phase.name };
    }));
    if (rows.some(row => !row)) return undefined;
    offered.push(...rows);
  }
  return offered;
}

function applyVersionAssignments(body, field, references, schema, base) {
  const { legacy, path } = labelCollections[field];
  const target = legacy && schema?.[field]?.writable !== true ? legacy : field;
  const single = target !== field;
  const property = schema?.[target];
  if (!references.length) {
    if (property?.writable !== true || property.required === true) return false;
    (body._links ||= {})[target] = single ? { href: null } : [];
    return true;
  }
  if (new Set(references.map(value => typeof value === 'string' ? value : value.href)).size !== references.length) return false;
  const links = references.map(value => allowedWorkLink(value, property, path, 'name', undefined, base));
  const distinct = [...new Map(links.filter(Boolean).map(link => [link.href, link])).values()];
  if (!distinct.length || (single && distinct.length !== 1)) return false;
  (body._links ||= {})[target] = single ? distinct[0] : distinct;
  return links.every(Boolean);
}

function applyWorkField(body, field, value, schema, base) {
  const collection = labelCollections[field];
  if (collection) {
    const target = collection.legacy && schema?.[field]?.writable !== true ? collection.legacy : field;
    const single = collection.single || target !== field;
    if (!value.length) {
      if (!['categories', 'projectPhase'].includes(field) || schema?.[target]?.writable !== true ||
          schema[target].required === true) return false;
      (body._links ||= {})[target] = single ? { href: null } : [];
      return true;
    }
    if (single && value.length !== 1) return false;
    const links = value.map(reference => allowedWorkLink(reference, schema?.[target], collection.path, 'name', undefined, base));
    if (links.some(link => !link) || new Set(links.map(link => link.href)).size !== links.length) return false;
    (body._links ||= {})[target] = single ? links[0] : links;
    return true;
  }
  if (schema?.[field]?.writable !== true) return false;
  if (value === null && nullableEffortFields.has(field) && schema[field].required !== false) return false;
  if (field === 'budget' && value === null) {
    if (schema.budget.required === true) return false;
    (body._links ||= {}).budget = { href: null };
    return true;
  }
  const path = linkedFields[field];
  if (!path) {
    body[field] = value;
    return true;
  }
  const link = allowedWorkLink(value, schema[field], path, field === 'budget' ? 'subject' : 'name', undefined, base);
  if (!link) return false;
  (body._links ||= {})[field] = link;
  return true;
}

async function readWorkspaceChoices(request, base, path, headers, identify, initialQuery) {
  const elements = [];
  const pageSize = 100;
  const ids = new Set();
  let total;
  for (let offset = 1; offset <= 100; offset += 1) {
    const query = new URLSearchParams(initialQuery);
    query.set('offset', offset);
    query.set('pageSize', pageSize);
    const page = await request(`${base}${path}?${query}`, { method: 'GET', headers });
    const rows = page?._embedded?.elements;
    if (page?._type !== 'Collection' || !Array.isArray(rows) ||
        !Number.isSafeInteger(page.total) || page.total < elements.length + rows.length ||
        page.total > pageSize * 100 || (page.count !== undefined && page.count !== rows.length) ||
        (total !== undefined && total !== page.total)) return undefined;
    // Some workspace collections return the complete result without pagination metadata.
    const complete = offset === 1 && page.offset === undefined &&
      rows.length === page.total && rows.length === page.count && rows.length <= 10000;
    if (!complete && (page.offset !== offset || rows.length > pageSize)) return undefined;
    total = page.total;
    for (const row of rows) {
      const key = identify(row);
      if (!key || ids.has(key)) return undefined;
      ids.add(key);
    }
    elements.push(...rows);
    if (elements.length === page.total) return elements;
    if (rows.length === 0) return undefined;
  }
  return undefined;
}

function principalResourceHref(row, base) {
  const href = openProjectDurations.openProjectResourcePath(row?._links?.self?.href, base);
  if (!principalPath.test(href)) return undefined;
  const id = row.id;
  return id === undefined || ((typeof id === 'number' || typeof id === 'string') &&
    String(id) === href.split('/').at(-1)) ? href : undefined;
}

function principalChoicesFromResources(resources, base) {
  return resources.flatMap(row => {
    const href = principalResourceHref(row, base);
    if (!href) return [];
    const fullName = [row.firstName, row.lastName].filter(Boolean).join(' ');
    return [{ href, titles: [row._links.self.title, row.name, fullName].filter(Boolean) }];
  });
}

async function applyPrincipalFields(body, fields, schema, loadPrincipals, comments) {
  const applied = [];
  const candidates = new Map();
  const aliases = openProjectDestinationFieldAliases(schema);
  for (const { name, multi, comment, choices, complete, clear } of fields) {
    const matches = Object.entries(schema || {}).filter(([key, field]) =>
      matchesCustomFieldName(key, field, name, aliases) && field.type === (multi ? '[]User' : 'User'));
    if (matches.length !== 1) continue;
    const [[key, property]] = matches;
    if (property.writable !== true || (property.location != null && property.location !== '_links')) continue;
    candidates.set(key, candidates.has(key) || !complete ? null : { multi, comment, choices, clear, property });
  }
  for (const [key, candidate] of candidates) {
    if (!candidate) continue;
    const { multi, choices, clear, property } = candidate;
    if (clear && choices.length === 0 && property.required !== true) {
      (body._links ||= {})[key] = multi ? [] : { href: null };
      if (candidate.comment) comments.set(key, candidate.comment);
      applied.push(key);
      continue;
    }
    if (!choices.length || (!multi && choices.length !== 1)) continue;
    const remote = await loadPrincipals(property, new Set(choices.map(choice => choice.kind)));
    if (!remote) continue;
    const links = choices.map(({ title, kind }) => {
      const candidates = remote.filter(choice => principalPath.exec(choice.href)?.[1] === kind);
      if (candidates.some(choice => !choice.titles.length)) return undefined;
      const hrefs = new Set(candidates.filter(choice => choice.titles.includes(title)).map(choice => choice.href));
      return hrefs.size === 1 ? { href: hrefs.values().next().value } : undefined;
    });
    if (links.some(link => !link) || new Set(links.map(link => link.href)).size !== links.length) continue;
    (body._links ||= {})[key] = multi ? links : links[0];
    if (candidate.comment) comments.set(key, candidate.comment);
    applied.push(key);
  }
  return applied;
}

function confirmedVersionLinks(workPackage, field) {
  const links = workPackage?._links?.[field];
  if (field === 'version') {
    if (links?.href !== undefined || !links?.title || Object.hasOwn(workPackage._links, 'targetVersions')) return links;
    return openProjectVersions.openProjectVersionReferenceLinks(workPackage)?.[0];
  }
  if (!Array.isArray(links)) return links;
  return openProjectVersions.openProjectVersionReferenceLinks(workPackage, { observed: field === 'observedInVersions' });
}

async function confirmedVersionAssignments(request, formUrl, headers, body, field, servicePath, base, matchesDestinationProject) {
  try {
    const form = await request(formUrl, { method: 'POST', headers, body });
    if (form?._type !== 'Form') return [];
    const { validationErrors, payload } = form._embedded || {};
    const confirmed = confirmedVersionLinks(normalizeOpenProjectWorkPackagePaths(payload, servicePath, base), field);
    if (Object.keys(validationErrors || {}).length || !matchesDestinationProject(payload) || !Array.isArray(confirmed)) return [];
    const submitted = body._links[field];
    const hrefs = new Set(confirmed.map(link => link?.href));
    const accepted = submitted.filter(link => hrefs.has(link.href));
    return accepted.length === confirmed.length ? accepted : [];
  } catch {
    return [];
  }
}

function requestFailure(error) {
  const status = Number.isSafeInteger(error?.status) ? error.status : 0;
  return { outcome: status >= 400 && status < 500 && status !== 408 ? 'rejected' : 'unknown', status };
}

function exportWorkPackageAttachments(base, headers, id, card, readAttachment, request) {
  const path = `/api/v3/work_packages/${id}`;
  const confirmedIds = new Set();
  return exportCardAttachments(card, {
    readAttachment, jsonMetadata: true,
    send: (body, multipartBoundary) => request(`${base}${path}/attachments`, { method: 'POST', headers, body, multipartBoundary }),
    confirmed: (result, { size }) => {
      const self = result?._links?.self?.href;
      if (result?._type !== 'Attachment' || !Number.isSafeInteger(result.id) || result.id < 1 ||
          result.fileSize !== size || (result.status !== undefined && result.status !== 'uploaded') ||
          openProjectDurations.openProjectResourcePath(result._links?.container?.href, base) !== path) return undefined;
      const attachmentPath = `/api/v3/attachments/${result.id}`;
      if (confirmedIds.has(result.id) ||
          (self !== undefined && openProjectDurations.openProjectResourcePath(self, base) !== attachmentPath)) return undefined;
      confirmedIds.add(result.id);
      return `${base}${attachmentPath}/content`;
    },
  });
}

async function updateAttachmentDescription(base, headers, id, original, raw, request, matchesDestinationProject) {
  const url = `${base}/api/v3/work_packages/${id}`;
  try {
    const current = await request(url, { method: 'GET', headers });
    if (current?._type !== 'WorkPackage' || current.id !== id || !matchesDestinationProject(current) ||
        current.description?.raw !== original ||
        !Number.isSafeInteger(current.lockVersion) || current.lockVersion < 0) return false;
    openProjectDurations.validateOpenProjectWorkPackageIdentity(current, base);
    const body = { lockVersion: current.lockVersion, description: { raw } };
    const updated = await request(`${url}?notify=false`, { method: 'PATCH', headers, body });
    if (updated?._type !== 'WorkPackage' || updated.id !== id || !matchesDestinationProject(updated) ||
        updated.description?.raw !== raw) return false;
    openProjectDurations.validateOpenProjectWorkPackageIdentity(updated, base);
    return true;
  } catch {
    return false;
  }
}

async function exportWorkPackageComments(base, headers, id, comments, request) {
  const path = `/api/v3/work_packages/${id}`;
  let skipped = 0;
  let unknown = 0;
  const confirmedIds = new Set();
  for (const { text } of comments) {
    if (typeof text !== 'string' || !text.trim()) continue;
    try {
      const result = await request(`${base}${path}/activities?notify=false`, {
        method: 'POST', headers, body: { comment: { raw: text } },
      });
      if (!confirmsOpenProjectComment(result, text, base, id) || confirmedIds.has(result.id)) unknown += 1;
      else confirmedIds.add(result.id);
    } catch (error) {
      if (requestFailure(error).outcome === 'rejected') skipped += 1;
      else unknown += 1;
    }
  }
  return { skipped, unknown };
}

async function exportWorkPackageTimeEntries(base, headers, id, entries, spentTime, activityId, request, servicePath) {
  const valid = entries.flatMap(({ date, hours }) => {
    try {
      const row = normalizeTimeEntry({ date, hours });
      return row.hours > 0 ? [row] : [];
    } catch {
      return [];
    }
  });
  if (!Number.isFinite(spentTime) || sumHours(valid) > sumHours([{ hours: spentTime }])) {
    return { skipped: entries.length, unknown: 0 };
  }
  const path = '/api/v3/time_entries';
  const activityPath = /^\/api\/v3\/time_entries\/activities\/[1-9]\d{0,15}$/;
  let skipped = entries.length - valid.length;
  let unknown = 0;
  const receivedIds = new Set();
  for (const { date, hours } of valid) {
    const body = { spentOn: date, hours: `PT${hours}H`,
      _links: { entity: { href: `/api/v3/work_packages/${id}` } } };
    if (activityId) body._links.activity = { href: path + '/activities/' + activityId };
    let form;
    try {
      form = await request(base + path + '/form', { method: 'POST', headers, body });
      const { payload, schema, validationErrors } = form?._embedded || {};
      const allowed = schema?.activity?._embedded?.allowedValues;
      if (!activityId && form?._type === 'Form' && !payload?._links?.activity?.href &&
          !Object.keys(validationErrors || {}).length && schema?.activity?.hasDefault === true && Array.isArray(allowed)) {
        const defaults = allowed.filter(option => option?._type === 'TimeEntriesActivity' && option.default === true);
        const href = openProjectDurations.openProjectResourcePath(defaults[0]?._links?.self?.href, base);
        if (defaults.length === 1 && typeof href === 'string' && activityPath.test(href)) {
          body._links.activity = { href };
          form = await request(base + path + '/form', { method: 'POST', headers, body });
        }
      }
    } catch {
      skipped++;
      continue;
    }
    const { validationErrors, payload } = form?._embedded || {};
    const activity = openProjectDurations.openProjectResourcePath(payload?._links?.activity?.href, base);
    if (form?._type !== 'Form' || Object.keys(validationErrors || {}).length ||
        openProjectDurations.openProjectResourcePath(payload?._links?.entity?.href, base) !== body._links.entity.href || payload.spentOn !== date ||
        openProjectDurations.isoDurationHours(payload.hours, 10000) !== hours ||
        typeof activity !== 'string' || !activityPath.test(activity) ||
        (body._links.activity && activity !== body._links.activity.href)) {
      skipped++;
      continue;
    }
    body._links.activity = { href: activity };
    try {
      const response = await request(base + path, { method: 'POST', headers, body });
      const saved = normalizeOpenProjectTimeEntryLinks(response, servicePath, base);
      if (!matchesOpenProjectTimeEntry(saved, body) || receivedIds.has(saved.id)) {
        unknown++;
      }
      if (Number.isSafeInteger(saved?.id) && saved.id > 0) receivedIds.add(saved.id);
    } catch (error) {
      if (requestFailure(error).outcome === 'rejected') skipped++;
      else unknown++;
    }
  }
  return { skipped, unknown };
}

async function addWorkPackageWatchers(base, headers, workPackage, people, request) {
  if (!people?.length) return 0;
  const path = `/api/v3/work_packages/${workPackage.id}`;
  const watcherPath = `${path}/watchers`;
  const availablePath = `${path}/available_watchers`;
  const userPath = /^\/api\/v3\/users\/([1-9]\d{0,15})$/;
  const resourcePath = href => openProjectDurations.openProjectResourcePath(href, base);
  const userHref = user => {
    const href = resourcePath(user?._links?.self?.href);
    const id = userPath.exec(href)?.[1];
    return user?._type === 'User' && id && (user.id === undefined || String(user.id) === id) ? href : undefined;
  };
  const completeUsers = catalog => {
    const choices = catalog?._embedded?.elements;
    if (catalog?._type !== 'Collection' || !Array.isArray(choices) ||
        catalog.total !== choices.length || catalog.count !== choices.length) return undefined;
    const identities = new Set(choices.map(userHref));
    return !identities.has(undefined) && identities.size === choices.length ? choices : undefined;
  };
  const currentWatchers = workPackage._links?.watchers?.href;
  if (resourcePath(workPackage._links?.addWatcher?.href) !== watcherPath ||
      resourcePath(workPackage._links?.availableWatchers?.href) !== availablePath ||
      (currentWatchers != null && resourcePath(currentWatchers) !== watcherPath)) return people.length;
  const readUsers = async path => {
    const catalog = await request(base + path, { method: 'GET', headers });
    const complete = completeUsers(catalog);
    if (complete) return complete;
    if (catalog?.offset === 1 && catalog.total > catalog.count) {
      return readWorkspaceChoices(request, base, path, headers, userHref);
    }
    return undefined;
  };
  let available, existing = [];
  try {
    available = await readUsers(availablePath);
    if (currentWatchers != null) {
      existing = await readUsers(watcherPath);
    }
  } catch {
    return people.length;
  }
  if (!available || !existing) return people.length;
  const alreadyWatching = new Set(existing.map(userHref));
  const users = [...new Map([...available, ...existing].map(user => [userHref(user), user])).values()];
  let skipped = 0;
  const posted = new Set();
  for (const { login, name } of people) {
    const loginMatches = login ? users.filter(user => user.login === login) : [];
    const matches = loginMatches.length || !name || people.filter(person => person.name === name).length !== 1
      ? loginMatches
      : users.filter(user => name === (user.name || [user.firstName, user.lastName].filter(Boolean).join(' ')));
    const href = matches.length === 1 ? userHref(matches[0]) : undefined;
    if (!href || posted.has(href)) {
      skipped += 1;
      continue;
    }
    posted.add(href);
    if (alreadyWatching.has(href)) continue;
    try {
      const added = await request(base + watcherPath, { method: 'POST', headers, body: { user: { href } } });
      if (userHref(added) !== href) skipped += 1;
    } catch {
      skipped += 1;
    }
  }
  return skipped;
}

export function openProjectExportRelationSource(card, definitions) {
  function read(field) {
    const { name, valid } = OPENPROJECT_TEXT_FIELDS[field];
    const matching = definitions.filter(definition => definition.name === name && definition.type === 'text' &&
      !definition.adminOnly && availableForNamedMapping(definition));
    if (matching.length !== 1) return undefined;
    const entries = (card.customFields || []).filter(entry => entry._id === matching[0]._id);
    return entries.length === 1 && valid(entries[0].value) ? entries[0].value : undefined;
  }
  let reference, server;
  if (card.syncSourceType === 'openproject' && typeof card.syncSourceKey === 'string') {
    try {
      const [type, url] = JSON.parse(card.syncSourceKey);
      if (type !== 'openproject' || typeof url !== 'string' || !url) return undefined;
      server = url;
      if (typeof card.syncExternalId === 'string') {
        const path = '/api/v3/work_packages/' + card.syncExternalId;
        if (OPENPROJECT_TEXT_FIELDS.self.valid(path)) reference = path;
      }
    } catch {
      return undefined;
    }
  }
  reference ??= read('self');
  if (!reference) return undefined;
  const records = openProjectDurations.readOpenProjectRelationRecords(read('relationRecords'));
  return { reference, server, records: records && JSON.parse(records) };
}

function sourceRelationDetails(cards, createdByCard) {
  const destinations = new Map();
  const identity = (server, reference) => JSON.stringify([server, reference]);
  for (const card of cards) {
    const source = card.relationSource;
    const id = createdByCard.get(card.cardId);
    if (!source?.reference || !id) continue;
    const key = identity(source.server, source.reference);
    destinations.set(key, destinations.has(key) ? null : id);
  }
  const matches = new Map();
  for (const card of cards) {
    for (const record of card.relationSource?.records || []) {
      const sourceFrom = record._links.from.href;
      if (sourceFrom !== card.relationSource.reference) continue;
      const { server } = card.relationSource;
      const from = destinations.get(identity(server, sourceFrom));
      const to = destinations.get(identity(server, record._links.to.href));
      if (!from || !to || from === to) continue;
      let key;
      if (record.type === 'blocks' || record.type === 'duplicates') key = `${from}:${to}:${record.type}`;
      else if (record.type === 'blocked' || record.type === 'duplicated') {
        key = `${to}:${from}:${record.type === 'blocked' ? 'blocks' : 'duplicates'}`;
      } else key = `${Math.min(from, to)}:${Math.max(from, to)}:relates`;
      matches.set(key, matches.has(key) || !openProjectDurations.isKnownOpenProjectRelationType(record.type) ? null : {
        from, to, type: record.type,
        ...(typeof record.description === 'string' ? { description: record.description } : {}),
        ...(Number.isSafeInteger(record.lag) ? { lag: record.lag } : {}),
      });
    }
  }
  return matches;
}

const canonicalRelationTypes = new Map([
  ['precedes', 'follows'], ['blocked', 'blocks'], ['duplicated', 'duplicates'],
  ['partof', 'includes'], ['required', 'requires'],
]);

function confirmsRelation(result, { from, to, type, description, lag }, base) {
  const responseFrom = openProjectDurations.openProjectResourcePath(result._links?.from?.href, base);
  const responseTo = openProjectDurations.openProjectResourcePath(result._links?.to?.href, base);
  const matchesId = (href, id) => href === `/api/v3/work_packages/${id}`;
  const same = result.type === type && matchesId(responseFrom, from) && matchesId(responseTo, to);
  const reverseType = type === 'relates' ? type : canonicalRelationTypes.get(type);
  const reversed = reverseType && result.type === reverseType &&
    matchesId(responseFrom, to) && matchesId(responseTo, from);
  return (same || reversed) && (description === undefined || result.description === description) &&
    (lag === undefined || result.lag === lag);
}

async function createRelations(credentials, headers, cards, createdIds, request) {
  const byCard = new Map(cards.map((card, index) => [card.cardId, createdIds.get(index)]));
  const { links, skippedDependencies } = planExportDependencies(cards, byCard);
  if (!links.size && !skippedDependencies) return {};

  const sourceDetails = sourceRelationDetails(cards, byCard);
  const relationIds = new Set();
  let createdDependencies = 0, skippedDetails = 0;
  const counts = () => ({ createdDependencies, skippedDependencies, skippedDetails });
  for (const [key, link] of links) {
    const source = sourceDetails.get(key);
    if (source === null) skippedDetails += 1;
    const { from, to, type, description, lag } = source || link;
    let result;
    try {
      result = await request(`${credentials.url}/api/v3/work_packages/${from}/relations`, {
        method: 'POST', headers, body: {
          type, _links: { to: { href: `/api/v3/work_packages/${to}` } },
          ...(description !== undefined ? { description } : {}),
          ...(lag !== undefined ? { lag } : {}),
        },
      });
    } catch (error) {
      return { ...counts(),
        dependencyFailure: { ...requestFailure(error), remaining: links.size - createdDependencies - 1 } };
    }
    const identifiesRelation = result?.type !== undefined ||
      result?._links?.from !== undefined || result?._links?.to !== undefined;
    const self = result?._links?.self?.href;
    if (result?._type !== 'Relation' || !Number.isSafeInteger(result.id) || result.id < 1 ||
        relationIds.has(result.id) || (self !== undefined &&
          openProjectDurations.openProjectResourcePath(self, credentials.url) !== `/api/v3/relations/${result.id}`) ||
        ((source || identifiesRelation) && !confirmsRelation(result, source || link, credentials.url))) {
      return { ...counts(),
        dependencyFailure: { ...requestFailure(), remaining: links.size - createdDependencies - 1 } };
    }
    relationIds.add(result.id);
    createdDependencies++;
  }
  return counts();
}

function matchesDerivedDuration(workPackage, expected) {
  return expected === null ? workPackage.duration === null : sameOpenProjectDuration(workPackage.duration, expected);
}

async function applyAutomaticScheduling(base, headers, id, request, matchesDestinationProject) {
  const url = `${base}/api/v3/work_packages/${id}`;
  try {
    const current = await request(url, { method: 'GET', headers });
    if (current?._type !== 'WorkPackage' || current.id !== id || !matchesDestinationProject(current)) return false;
    openProjectDurations.validateOpenProjectWorkPackageIdentity(current, base);
    if (current.scheduleManually === false) return current;
    if (!Number.isSafeInteger(current.lockVersion) || current.lockVersion < 0) return false;
    const body = { lockVersion: current.lockVersion, scheduleManually: false };
    const form = await request(`${url}/form`, { method: 'POST', headers, body });
    const { schema, payload, validationErrors } = form?._embedded || {};
    if (form?._type !== 'Form' || !matchesDestinationProject(payload) || schema?.scheduleManually?.writable !== true ||
        Object.keys(validationErrors || {}).length || (payload?.id !== undefined && payload.id !== id) ||
        (payload?.lockVersion !== undefined && payload.lockVersion !== current.lockVersion) ||
        (payload?.scheduleManually !== undefined && payload.scheduleManually !== false)) return false;
    if (payload?._links?.self?.href !== undefined &&
        openProjectDurations.openProjectResourcePath(payload._links.self.href, base) !== `/api/v3/work_packages/${id}`) return false;
    const updated = await request(url, { method: 'PATCH', headers, body });
    if (updated?._type !== 'WorkPackage' || updated.id !== id || !matchesDestinationProject(updated) || updated.scheduleManually !== false) return false;
    openProjectDurations.validateOpenProjectWorkPackageIdentity(updated, base);
    return updated;
  } catch {
    // The exported package is already confirmed. Keep it and report the
    // unconfirmed scheduling field without retrying a potentially applied write.
    return false;
  }
}

async function createMissingVersions(credentials, projectId, candidates, request, headers, servicePath) {
  if (!candidates.length) return {};
  const projectPath = `/api/v3/projects/${projectId}`;
  const workspacePath = `/api/v3/workspaces/${projectId}`;
  const resourcePath = href => openProjectDurations.openProjectResourcePath(href, credentials.url);
  const get = path => request(credentials.url + path, { method: 'GET', headers });
  let existing;
  try {
    try {
      existing = await readOpenProjectVersionChoices(get, workspacePath + '/versions', projectId, servicePath, credentials.url);
    } catch (error) {
      if (![404, 405, 410].includes(error.status)) throw error;
      existing = await readOpenProjectVersionChoices(get, projectPath + '/versions', projectId, servicePath, credentials.url);
    }
  } catch {
    // A missing catalog is not proof that any version is missing.
  }
  if (!existing || existing.some(version => typeof version.name !== 'string' || !version.name.trim())) {
    return { skippedVersions: candidates.length };
  }

  const byName = name => name.trim().toLowerCase();
  const names = new Set(existing.map(version => byName(version.name)));
  const versionPaths = new Set(existing.map(version => resourcePath(version._links.self.href)));
  const unique = new Map();
  for (const candidate of candidates) {
    const key = byName(candidate.name);
    unique.set(key, unique.has(key) ? null : candidate);
  }
  const endpoint = credentials.url + '/api/v3/versions';
  const pendingVersionStatuses = new Map();
  let createdVersions = 0;
  let skippedVersions = 0;
  let uncertain = false;
  for (const [key, candidate] of unique) {
    if (names.has(key)) continue;
    if (uncertain || !candidate || !key || candidate.name.length > 60) {
      skippedVersions += 1;
      continue;
    }
    const startDate = exportDay(candidate.plannedStart);
    const endDate = exportDay(candidate.plannedEnd);
    const sharing = openProjectVersions.validOpenProjectVersionSharing(candidate.sharing) ? candidate.sharing : 'none';
    const body = { name: candidate.name, status: 'open', sharing,
      ...(startDate ? { startDate } : {}), ...(endDate ? { endDate } : {}),
      ...(candidate.notes ? { description: { raw: candidate.notes } } : {}),
      _links: { definingProject: { href: projectPath } },
    };
    let form;
    try {
      form = await request(endpoint + '/form', { method: 'POST', headers, body });
    } catch {
      skippedVersions += 1;
      continue;
    }
    const { validationErrors, payload } = form?._embedded || {};
    const owner = resourcePath(payload?._links?.definingProject?.href);
    if (form?._type !== 'Form' || Object.keys(validationErrors || {}).length || payload?.name !== body.name ||
        payload.status !== 'open' || payload.sharing !== sharing || ![projectPath, workspacePath].includes(owner) ||
        (startDate && payload.startDate !== startDate) || (endDate && payload.endDate !== endDate) ||
        (candidate.notes && payload.description?.raw !== candidate.notes)) {
      skippedVersions += 1;
      continue;
    }
    try {
      const version = await request(endpoint, { method: 'POST', headers, body });
      const href = resourcePath(version?._links?.self?.href);
      const definingProject = resourcePath(version?._links?.definingProject?.href);
      if (version?._type === 'Version' && version.name === body.name && Number.isSafeInteger(version.id) &&
          version.id > 0 && !versionPaths.has(href) && version.sharing === sharing &&
          version.status === body.status &&
          href === `/api/v3/versions/${version.id}` && [projectPath, workspacePath].includes(definingProject) &&
          (!startDate || version.startDate === startDate) && (!endDate || version.endDate === endDate) &&
          (!candidate.notes || version.description?.raw === candidate.notes)) {
        versionPaths.add(href);
        createdVersions += 1;
        if (['locked', 'closed'].includes(candidate.status)) {
          pendingVersionStatuses.set(candidate.name, { id: version.id, href, definingProject, status: candidate.status });
        }
      } else {
        uncertain = true;
        skippedVersions += 1;
      }
    } catch (error) {
      uncertain = requestFailure(error).outcome === 'unknown';
      skippedVersions += 1;
    }
  }
  return { ...(createdVersions ? { createdVersions } : {}), ...(skippedVersions ? { skippedVersions } : {}),
    ...(uncertain ? { versionOutcomeUnknown: true } : {}), pendingVersionStatuses };
}

async function finalizeVersionStatus(credentials, headers, request, pending) {
  const resourcePath = link => openProjectDurations.openProjectResourcePath(link, credentials.url);
  const { id, href, definingProject, status } = pending;
  const endpoint = credentials.url + href;
  const matchesVersion = candidate => candidate?._type === 'Version' && candidate.id === id &&
    resourcePath(candidate._links?.definingProject?.href) === definingProject &&
    resourcePath(candidate._links?.self?.href) === href;
  const body = { status };
  try {
    const current = await request(endpoint, { method: 'GET', headers });
    if (!matchesVersion(current) || current.status !== 'open') return false;
    const form = await request(endpoint + '/form', { method: 'POST', headers, body });
    const { validationErrors, payload } = form?._embedded || {};
    // The version-scoped form can return only writable fields in its payload.
    if (form?._type !== 'Form' || Object.keys(validationErrors || {}).length || payload?.status !== status ||
        (payload._type !== undefined && payload._type !== 'Version') ||
        (payload.id !== undefined && payload.id !== id) ||
        (Object.hasOwn(payload._links || {}, 'definingProject') && resourcePath(payload._links.definingProject?.href) !== definingProject) ||
        (Object.hasOwn(payload._links || {}, 'self') && resourcePath(payload._links.self?.href) !== href)) return false;
  } catch {
    return false;
  }
  const updated = await request(endpoint, { method: 'PATCH', headers, body });
  if (!matchesVersion(updated) || !['open', 'locked', 'closed'].includes(updated.status)) {
    throw new Error('Unconfirmed OpenProject version update');
  }
  return updated.status === status;
}

// The selected project comes from the API import client's project listing.
function openProjectSprintLink(reference, catalog) {
  const matches = (catalog || []).filter(sprint => {
    const href = `/api/v3/sprints/${sprint.id}`;
    const status = sprint._links?.status?.href;
    return sprint._type === 'Sprint' && sprint._links?.self?.href === href &&
      ['urn:openproject-org:api:v3:sprints:status:in_planning', 'urn:openproject-org:api:v3:sprints:status:active'].includes(status) &&
      (reference.id ? reference.id === String(sprint.id) : typeof reference.name === 'string' && reference.name === sprint.name);
  });
  return matches.length === 1 ? { href: matches[0]._links.self.href } : undefined;
}

export async function createOpenProjectWorkPackages(credentials, projectId, cards, request, { releaseCandidates = [], timeEntryActivity, readAttachment, attachmentSourceUrl } = {}) {
  if (typeof projectId !== 'string' || !/^[1-9]\d{0,15}$/.test(projectId)) {
    throw new Error('Invalid OpenProject project ID');
  }
  const headers = openProjectApiHeaders(credentials.token);
  const servicePath = new URL(credentials.url).pathname.replace(/\/+$/, '');
  let target = `${credentials.url}/api/v3/projects/${projectId}/work_packages`;
  const workspaceTarget = `${credentials.url}/api/v3/workspaces/${projectId}/work_packages`;
  const postToCollection = async (suffix, body) => {
    const options = { method: 'POST', headers, body };
    try {
      return await request(target + suffix, options);
    } catch (error) {
      if (target === workspaceTarget || ![404, 405, 410].includes(error.status)) throw error;
      const result = await request(workspaceTarget + suffix, options);
      target = workspaceTarget;
      return result;
    }
  };
  const sourceAttachmentLinks = attachmentSourceUrl ? sourceAttachmentLinkExporter(attachmentSourceUrl) : undefined;
  const requests = cards.map(card => {
    const subject = typeof card.title === 'string' ? card.title.trim() : '';
    if (!subject) throw new Error('Each exported card needs a title');
    const startDate = exportDay(card.startAt);
    const dueDate = exportDay(card.dueAt);
    return {
      cardId: card.cardId,
      people: { assignee: card.assigneeName, responsible: card.responsibleName },
      assigneeLogin: card.assigneeLogin,
      authorName: card.authorName,
      watcherPeople: card.watcherPeople,
      principalFields: card.principalFields || [],
      scalarFields: card.scalarFields || [],
      choiceFields: card.choiceFields || [],
      complete: card.dueComplete === true,
      work: exportWorkPayload(card.workFields, { startDate, dueDate }),
      body: {
        subject,
        ...(startDate ? { startDate } : {}),
        ...(dueDate ? { dueDate } : {}),
        ...(typeof card.description === 'string' && card.description
          ? { description: { format: 'markdown', raw: sourceAttachmentLinks?.(card.description) ?? card.description } } : {}),
      },
    };
  });

  const selectedIds = new Set(cards.map(card => card.cardId));
  const parentIds = cards.map(cardParentIds);
  const { parents } = planImportedLinks(cards.map(({ cardId }, index) => ({
    ref: cardId, parent_ref: parentIds[index].find(id => id !== cardId && selectedIds.has(id)),
  })));
  let skippedParents = parentIds.reduce((count, ids) => count + ids.length, 0) - parents.length;
  const parentOf = new Map(parents.map(({ index, parent }) => [index, parent]));
  const order = new Set();
  for (const index of requests.keys()) {
    const chain = [];
    for (let cursor = index; cursor !== undefined && !order.has(cursor); cursor = parentOf.get(cursor)) chain.push(cursor);
    for (const ancestor of chain.reverse()) order.add(ancestor);
  }
  const { pendingVersionStatuses = new Map(), ...versionResult } =
    await createMissingVersions(credentials, projectId, releaseCandidates, request, headers, servicePath);
  const versionsWithUnconfirmedCards = new Set();
  let skippedWorkFields = 0;
  let skippedDueComplete = 0;
  let skippedSprints = 0;
  let skippedWatchers = 0;
  let skippedComments = 0;
  let unknownComments = 0;
  let skippedAttachments = 0;
  let unknownAttachments = 0;
  let skippedWorklogs = 0;
  let unknownWorklogs = 0;
  const omissions = () => ({
    ...versionResult,
    ...(pendingVersionStatuses.size ? { skippedVersionStatuses: pendingVersionStatuses.size } : {}),
    ...(skippedParents ? { skippedParents } : {}),
    ...(skippedWorkFields ? { skippedWorkFields } : {}),
    ...(skippedDueComplete ? { skippedDueComplete } : {}),
    ...(skippedSprints ? { skippedSprints } : {}),
    ...(skippedWatchers ? { skippedWatchers } : {}),
    ...(skippedComments ? { skippedComments } : {}),
    ...(unknownComments ? { unknownComments } : {}),
    ...(skippedAttachments ? { skippedAttachments } : {}),
    ...(unknownAttachments ? { unknownAttachments } : {}),
    ...(skippedWorklogs ? { skippedWorklogs } : {}),
    ...(unknownWorklogs ? { unknownWorklogs } : {}),
  });
  const created = [];
  const createdIds = new Map();
  const workspaceLabelsPath = `/api/v3/workspaces/${projectId}/labels`;
  const matchesDestinationProject = workPackage => {
    const href = workPackage?._links?.project?.href;
    return href === undefined || [`/api/v3/projects/${projectId}`, `/api/v3/workspaces/${projectId}`]
      .includes(openProjectDurations.openProjectResourcePath(href, credentials.url));
  };
  const assigneePaths = [`/api/v3/projects/${projectId}/available_assignees`,
    `/api/v3/workspaces/${projectId}/available_assignees`];
  const assigneeChoices = new Map();
  const loadAssigneeChoices = path => {
    if (!assigneeChoices.has(path)) {
      assigneeChoices.set(path, readWorkspaceChoices(request, credentials.url, path, headers,
        row => principalResourceHref(row, credentials.url)).catch(() => undefined));
    }
    return assigneeChoices.get(path);
  };
  const principalChoices = new Map();
  const loadPrincipalCollection = address => {
    if (typeof address !== 'string' || /[#\s\\]/.test(address)) return undefined;
    const separator = address.indexOf('?');
    const resource = separator === -1 ? address : address.slice(0, separator);
    if (openProjectDurations.openProjectResourcePath(resource, credentials.url) !== '/api/v3/principals') return undefined;
    const href = '/api/v3/principals' + (separator === -1 ? '' : address.slice(separator));
    if (!principalChoices.has(href)) {
      principalChoices.set(href, request(credentials.url + href, { method: 'GET', headers }).then(async page => {
        let elements = page?._embedded?.elements;
        if (page?._type !== 'Collection' || !Array.isArray(elements) ||
            !Number.isSafeInteger(page.total) || page.total < elements.length) return undefined;
        if (page.total > elements.length) {
          const query = new URL(credentials.url + href).search;
          elements = await readWorkspaceChoices(request, credentials.url, '/api/v3/principals', headers,
            row => principalResourceHref(row, credentials.url), query);
        }
        return elements && principalChoicesFromResources(elements, credentials.url);
      }).catch(() => undefined));
    }
    return principalChoices.get(href);
  };
  const principalNames = new Map();
  const loadPrincipals = async (property, kinds) => {
    const allowed = property._links?.allowedValues;
    const embedded = property._embedded?.allowedValues;
    const candidates = Array.isArray(allowed)
      ? allowed.filter(choice => typeof choice?.href === 'string')
        .map(({ href, title }) => ({ href: openProjectDurations.openProjectResourcePath(href, credentials.url), titles: [title] }))
      : allowed == null && Array.isArray(embedded) ? principalChoicesFromResources(embedded, credentials.url)
        : await loadPrincipalCollection(allowed?.href);
    if (!candidates) return undefined;
    const eligible = candidates.filter(choice => kinds.has(principalPath.exec(choice.href)?.[1]));
    const named = new Set(eligible.filter(choice => choice.titles.some(title =>
      typeof title === 'string' && title.trim())).map(choice => choice.href));
    const read = path => request(credentials.url + path, { method: 'GET', headers });
    const unresolved = [...new Set(eligible.map(choice => choice.href).filter(href => !named.has(href)))];
    for (let offset = 0; offset < unresolved.length; offset += 4) {
      await Promise.all(unresolved.slice(offset, offset + 4).map(href => {
        if (!principalNames.has(href)) {
          principalNames.set(href, readOpenProjectCustomPrincipal(read, href, servicePath, credentials.url).catch(() => undefined));
        }
        return principalNames.get(href);
      }));
    }
    const resolved = await Promise.all(unresolved.map(async href => {
      const name = await principalNames.get(href);
      return { href, titles: name ? [name] : [] };
    }));
    return [...eligible.filter(choice => choice.titles.some(title => typeof title === 'string' && title.trim())), ...resolved];
  };
  const budgetPath = `/api/v3/projects/${projectId}/budgets`;
  let budgetChoices;
  const categoryChoices = new Map();
  const workspaceChoices = new Map();
  const versionChoices = new Map();
  const readVersionChoices = (path, cache = versionChoices) => {
    if (!cache.has(path)) {
      const read = endpoint => request(credentials.url + endpoint, { method: 'GET', headers });
      cache.set(path, readOpenProjectVersionChoices(read, path, projectId, servicePath, credentials.url).catch(() => undefined));
    }
    return cache.get(path);
  };
  const prioritiesPath = '/api/v3/priorities';
  let priorityChoices;
  const statusesPath = '/api/v3/statuses';
  let statusChoices;
  const addWorkspaceChoices = async (property, resource, type) => {
    const path = openProjectDurations.openProjectResourcePath(property?._links?.allowedValues?.href, credentials.url);
    if (property?.writable !== true || (path !== `/api/v3/projects/${projectId}/${resource}` &&
        path !== `/api/v3/workspaces/${projectId}/${resource}`)) return property;
    if (!workspaceChoices.has(path)) {
      workspaceChoices.set(path, request(credentials.url + path, { method: 'GET', headers })
        .then(page => openProjectWorkspaceResourceChoices(page, type, resource, servicePath, credentials.url)).catch(() => undefined));
    }
    const allowedValues = await workspaceChoices.get(path);
    return allowedValues ? { ...property, _embedded: { ...property._embedded, allowedValues } } : property;
  };
  const customChoiceCollections = new Map();
  const customChoiceNames = new Map();
  // Share catalog reads only within one form evaluation. The same URL
  // can return different choices at preview or on the next card.
  const resetCustomChoices = () => {
    principalChoices.clear();
    principalNames.clear();
    customChoiceCollections.clear();
    customChoiceNames.clear();
  };
  const loadChoices = async (key, type, property, path) => {
    const allowed = property._links?.allowedValues;
    let embedded = property._embedded?.allowedValues;
    const resourcePath = href => openProjectDurations.openProjectResourcePath(href, credentials.url);
    const query = `?project=${projectId}`;
    const href = allowed?.href;
    const collectionHref = type === 'CustomField::Hierarchy::Item' && typeof href === 'string' && href.endsWith(query)
      ? href.slice(0, -query.length) : href;
    const allowedPath = resourcePath(collectionHref);
    if (href && !allowedPath) return undefined;
    if (allowedPath) {
      let collection;
      if (type === 'Version' && openProjectVersionChoicePath(allowedPath, projectId)) {
        collection = allowedPath;
      }
      const items = `/api/v3/custom_fields/${key.slice(11)}/items`;
      if (type === 'CustomField::Hierarchy::Item' && items === allowedPath) {
        collection = `${items}?project=${projectId}`;
      }
      if (!collection) return undefined;
      if (type === 'Version') embedded = await readVersionChoices(collection, customChoiceCollections);
      else {
        if (!customChoiceCollections.has(collection)) {
          const choices = readOpenProjectHierarchyChoices(
            endpoint => request(credentials.url + endpoint, { method: 'GET', headers }),
            href, key, projectId, credentials.url);
          customChoiceCollections.set(collection, choices.catch(() => undefined));
        }
        embedded = await customChoiceCollections.get(collection);
      }
      if (!embedded) return undefined;
    }
    const candidates = [
      ...(Array.isArray(allowed) ? allowed.map(link => ({ href: resourcePath(link?.href), titles: [link?.title] })) : []),
      ...(Array.isArray(embedded) ? embedded.map(item => ({
        href: resourcePath(item?._links?.self?.href), titles: [item?._links?.self?.title, item?.name, item?.value, item?.label],
      })) : []),
    ];
    const eligible = candidates.filter(candidate => typeof candidate.href === 'string' && path.test(candidate.href));
    if (type === 'CustomField::Hierarchy::Item' && Array.isArray(embedded)) {
      const byPath = new Map();
      for (const item of embedded) {
        const href = resourcePath(item?._links?.self?.href);
        if (!path.test(href || '')) continue;
        const parentLink = item._links.parent?.href;
        const parent = resourcePath(parentLink);
        if (byPath.has(href) || (parentLink != null && !path.test(parent))) return undefined;
        byPath.set(href, { href, title: item.label ?? item.name ?? item._links.self.title, parent });
      }
      return eligible.map(choice => {
        const item = byPath.get(choice.href);
        return { ...choice, trail: openProjectHierarchyTrail(item, byPath, { complete: true }) };
      });
    }
    if (type !== 'CustomOption' && type !== 'Version') return eligible;
    const readName = type === 'Version' ? readOpenProjectCustomVersion : readOpenProjectCustomOption;
    const named = new Set(eligible.filter(candidate => candidate.titles.some(title =>
      typeof title === 'string' && title.trim())).map(candidate => candidate.href));
    const unresolved = [...new Set(eligible.map(candidate => candidate.href).filter(href => !named.has(href)))];
    const resolved = [];
    const read = path => request(credentials.url + path, { method: 'GET', headers });
    for (let offset = 0; offset < unresolved.length; offset += 4) {
      const rows = await Promise.all(unresolved.slice(offset, offset + 4).map(async href => {
        if (!customChoiceNames.has(href)) {
          customChoiceNames.set(href, readName(read, href, servicePath, credentials.url).catch(() => undefined));
        }
        const title = await customChoiceNames.get(href);
        return title ? { href, titles: [title] } : undefined;
      }));
      // A missing label may hide a second choice with the same name.
      if (rows.some(row => !row)) return undefined;
      resolved.push(...rows);
    }
    return [...eligible, ...resolved];
  };
  let workspaceLabels, sprintCatalog;
  const scheduleDates = ['startDate', 'dueDate', 'date'];
  for (const [position, index] of [...order].entries()) {
    const { cardId, body, work, complete, people, assigneeLogin, authorName, watcherPeople, principalFields, scalarFields, choiceFields } = requests[index];
    resetCustomChoices();
    const parentId = createdIds.get(parentOf.get(index));
    if (parentId !== undefined) body._links = { parent: { href: `/api/v3/work_packages/${parentId}` } };
    let skipped = work.skipped;
    let skippedLabels = false;
    const skippedVersionFields = new Set();
    const wantsAuthor = authorName !== undefined;
    let authorLink;
    let appliedScalars = [];
    let appliedChoices = [];
    const { type, milestone, ...otherWork } = work.payload;
    const workKeys = Object.keys(otherWork);
    const completionStatus = complete && !workKeys.includes('status');
    for (const [field, name] of Object.entries(people)) {
      if (name === undefined) continue;
      if (OPENPROJECT_TEXT_FIELDS.priority.valid(name)) workKeys.push(field);
      else skipped += 1;
    }
    if (type !== undefined || milestone || completionStatus || workKeys.length || principalFields.length || scalarFields.length || choiceFields.length || wantsAuthor) {
      let form;
      const { startDate, dueDate, ...undated } = body;
      const formBody = () => milestone ? { ...undated, ...(body._links ? { _links: body._links } : {}) } : body;
      try {
        form = await postToCollection('/form', formBody());
        if (!matchesDestinationProject(form?._embedded?.payload)) form = undefined;
        if (type !== undefined) {
          const typeProperty = form?._type === 'Form' ? await addWorkspaceChoices(form._embedded?.schema?.type, 'types', 'Type') : null;
          if (!applyWorkField(body, 'type', type, { type: typeProperty }, credentials.url)) skipped += 1;
          else if (milestone || completionStatus || workKeys.length || principalFields.length || scalarFields.length || choiceFields.length || wantsAuthor) {
            const selectedType = await postToCollection('/form', formBody()).catch(error => {
              if (![400, 422].includes(error.status)) throw error;
              return undefined;
            });
            const { payload: preview, validationErrors } = selectedType?._embedded || {};
            const typeHref = preview?._links?.type?.href;
            if (selectedType?._type === 'Form' && matchesDestinationProject(preview) &&
                !Object.hasOwn(validationErrors || {}, 'type') &&
                (typeHref === undefined || openProjectDurations.openProjectResourcePath(typeHref, credentials.url) === body._links.type.href)) {
              form = selectedType;
            } else {
              delete body._links.type;
              if (!Object.keys(body._links).length) delete body._links;
              skipped += 1;
            }
          }
        }
      } catch (error) {
        if (body._links?.type || ![404, 405].includes(error.status)) {
          return { created, stoppedAt: cardId, outcome: 'rejected', status: requestFailure(error).status,
            remaining: requests.length - position - 1, ...omissions() };
        }
        if (type !== undefined) skipped += 1;
      }
      let schema = form?._type === 'Form' ? form._embedded?.schema : null;
      const statusCollection = workKeys.includes('status') && schema?.status?.writable === true &&
        openProjectDurations.openProjectResourcePath(schema.status._links?.allowedValues?.href, credentials.url) === statusesPath;
      if (statusCollection || (completionStatus && schema?.status?.writable === true)) {
        statusChoices ??= request(credentials.url + statusesPath, { method: 'GET', headers })
          .then(page => openProjectWorkspaceResourceChoices(page, 'Status', 'statuses', servicePath, credentials.url)).catch(() => undefined);
        const allowedValues = await statusChoices;
        if (completionStatus) {
          const link = openProjectCompletionStatus(schema.status, allowedValues, true, undefined, servicePath, credentials.url);
          if (link) (body._links ||= {}).status = link;
        } else if (allowedValues) {
          schema = { ...schema, status: { ...schema.status, _embedded: { allowedValues } } };
        }
      }
      if (workKeys.includes('priority') && schema?.priority?.writable === true &&
          openProjectDurations.openProjectResourcePath(schema.priority._links?.allowedValues?.href, credentials.url) === prioritiesPath) {
        priorityChoices ??= request(credentials.url + prioritiesPath, { method: 'GET', headers })
          .then(page => openProjectPriorityChoices(page, servicePath, credentials.url)).catch(() => undefined);
        const allowedValues = await priorityChoices;
        if (allowedValues) schema = { ...schema, priority: { ...schema.priority, _embedded: { allowedValues } } };
      }
      if (milestone) {
        if (schema?.date?.type === 'Date') {
          delete body.startDate;
          delete body.dueDate;
          if (schema.date.writable === true && dueDate) body.date = dueDate;
          if ((dueDate && !body.date) || (startDate && startDate !== body.date)) skipped += 1;
        } else skipped += 1;
      }
      let labelCatalog;
      if (workKeys.includes('labels') && schema?.labels?.writable === true &&
          openProjectDurations.openProjectResourcePath(schema.labels._links?.allowedValues?.href, credentials.url) === workspaceLabelsPath) {
        workspaceLabels ??= readWorkspaceChoices(request, credentials.url, workspaceLabelsPath, headers,
          row => row?._type === 'Label' && openProjectDurations.openProjectResourcePath(row._links?.self?.href, credentials.url) === `/api/v3/labels/${row.id}` &&
            labelNameKey(row.name) && Number.isSafeInteger(row.id) && row.id > 0 && row.id).catch(() => undefined);
        labelCatalog = await workspaceLabels;
      }
      if (otherWork.budget != null && schema?.budget?.writable === true &&
          openProjectDurations.openProjectResourcePath(schema.budget._links?.allowedValues?.href, credentials.url) === budgetPath) {
        budgetChoices ??= request(credentials.url + budgetPath, { method: 'GET', headers })
          .then(page => openProjectBudgetLinks(page, servicePath, credentials.url)).catch(() => undefined);
        const allowedValues = await budgetChoices;
        if (allowedValues) schema = { ...schema, budget: { ...schema.budget, _links: { allowedValues } } };
      }
      if (otherWork.categories?.length) {
        const field = schema?.categories?.writable === true ? 'categories' : 'category';
        const property = schema?.[field];
        const path = openProjectDurations.openProjectResourcePath(property?._links?.allowedValues?.href, credentials.url);
        if (property?.writable === true && isOpenProjectCategoryCollection(path, projectId)) {
          if (!categoryChoices.has(path)) categoryChoices.set(path, request(credentials.url + path, { method: 'GET', headers })
            .then(page => openProjectCategoryLinks(page, { servicePath, projectId, base: credentials.url })).catch(() => undefined));
          const allowedValues = await categoryChoices.get(path);
          if (allowedValues) schema = { ...schema, [field]: { ...property, _links: { allowedValues } } };
        }
      }
      for (const field of ['targetVersions', 'observedInVersions']) {
        if (!otherWork[field]?.length) continue;
        const key = field === 'targetVersions' && schema?.[field]?.writable !== true ? 'version' : field;
        const property = schema?.[key];
        const path = openProjectDurations.openProjectResourcePath(property?._links?.allowedValues?.href, credentials.url);
        if (property?.writable !== true || !openProjectVersionChoicePath(path, projectId)) continue;
        const allowedValues = await readVersionChoices(path);
        if (allowedValues?.every(version => version._type === 'Version' && Number.isSafeInteger(version.id))) {
          schema = { ...schema, [key]: { ...property, _embedded: { ...property._embedded, allowedValues } } };
        }
      }
      if (typeof otherWork.projectPhase?.[0] === 'string' && schema?.projectPhase?.writable === true) {
        const property = schema.projectPhase;
        const offered = property._links?.allowedValues;
        if (Array.isArray(offered)) {
          const allowedValues = await resolveOpenProjectPhaseChoices(request, credentials.url, headers,
            projectId, property, servicePath);
          schema = { ...schema, projectPhase: allowedValues
            ? { ...property, _links: { allowedValues }, _embedded: undefined } : undefined };
        }
      }
      for (const field of workKeys) {
        if (!Object.hasOwn(people, field)) {
          if (field === 'targetVersions' || field === 'observedInVersions') {
            if (!applyVersionAssignments(body, field, otherWork[field], schema, credentials.url)) skippedVersionFields.add(field);
          } else if (field === 'labels' && labelCatalog) {
            if (!applyWorkspaceLabels(body, otherWork.labels, labelCatalog, credentials.url)) skipped += 1;
          } else if (sourceTimestamps.includes(field)) {
            const property = schema?.[field];
            if (property?.type === 'DateTime' && property.location == null &&
                applyWorkField(body, field, otherWork[field], schema)) appliedScalars.push([field, 'DateTime']);
            else skipped += 1;
          } else if (otherWork[field] === null && clearableWorkBaselines.has(field)) {
            const property = schema?.[field];
            if (!(field === 'duration' && milestone) && property?.required === false && property.location == null &&
                applyWorkField(body, field, null, schema)) appliedScalars.push([field, property.type]);
            else skipped += 1;
          } else if (!applyWorkField(body, field, otherWork[field], schema, credentials.url)) skipped += 1;
          continue;
        }
        let property = schema?.[field];
        const path = openProjectDurations.openProjectResourcePath(property?._links?.allowedValues?.href, credentials.url);
        if (property?.writable === true && assigneePaths.includes(path)) {
          const allowedValues = await loadAssigneeChoices(path);
          if (allowedValues) property = { ...property, _embedded: { allowedValues } };
        }
        const userPath = /^\/api\/v3\/users\/[1-9]\d*$/;
        const embedded = property?._embedded?.allowedValues;
        const byLogin = field === 'assignee' && property?.writable === true &&
            OPENPROJECT_TEXT_FIELDS.priority.valid(assigneeLogin) && Array.isArray(embedded)
          ? embedded.filter(row => row?.login === assigneeLogin &&
              userPath.test(openProjectDurations.openProjectResourcePath(row._links?.self?.href, credentials.url)))
          : [];
        // A visible login that disagrees with the name must not fall through
        // to a different person with the requested display name.
        const loginHref = byLogin.length === 1 && byLogin[0].name === people[field]
          ? principalResourceHref(byLogin[0], credentials.url) : undefined;
        const link = !byLogin.length ? allowedWorkLink(people[field], property, userPath, 'name', servicePath, credentials.url)
          : loginHref ? { href: loginHref } : undefined;
        if (link) (body._links ||= {})[field] = link;
        else skipped += 1;
      }
      const comments = new Map();
      const principals = await applyPrincipalFields(body, principalFields, schema, loadPrincipals, comments);
      if (wantsAuthor && OPENPROJECT_TEXT_FIELDS.author.valid(authorName) &&
          schema?.author?.type === 'User' && (schema.author.location == null || schema.author.location === '_links')) {
        const userPath = /^\/api\/v3\/users\/[1-9]\d{0,15}$/;
        const offered = schema.author._links?.allowedValues || schema.author._embedded?.allowedValues;
        if (Array.isArray(offered)) {
          authorLink = allowedWorkLink(authorName, { ...schema.author, writable: true }, userPath, 'name', servicePath, credentials.url);
        } else {
          const path = openProjectDurations.openProjectResourcePath(offered?.href || schema.assignee?._links?.allowedValues?.href, credentials.url);
          if (assigneePaths.includes(path)) {
            const allowedValues = await loadAssigneeChoices(path);
            authorLink = allowedWorkLink(authorName, { writable: true, _embedded: { allowedValues } }, userPath, 'name', servicePath, credentials.url);
          }
        }
        // Some versions describe Author as read-only even for administrator
        // tokens. Only the create form can validate this particular assignment.
        if (authorLink) (body._links ||= {}).author = authorLink;
      }
      const customScalars = applyScalarFields(body, scalarFields, schema, comments);
      appliedScalars.push(...customScalars);
      skipped += scalarFields.length - customScalars.length;
      appliedChoices = [...principals, ...await applyChoiceFields(body, choiceFields, schema, loadChoices, comments)];
      // Resolve comments only after each parent has a unique destination.
      const fieldComments = applyFieldComments(body, comments, schema);
      appliedScalars.push(...fieldComments);
      skipped += [...scalarFields, ...principalFields, ...choiceFields].filter(field => field.comment).length - fieldComments.length;
      if (appliedScalars.length || appliedChoices.length || authorLink) {
        const defaultType = openProjectDurations.openProjectResourcePath(
          form?._embedded?.payload?._links?.type?.href, credentials.url);
        // OpenProject 18 resolves custom fields against the type in the request.
        const useDefaultType = !body._links?.type && (customScalars.length || appliedChoices.length) &&
          typeof defaultType === 'string' && linkedFields.type.test(defaultType);
        if (useDefaultType) (body._links ||= {}).type = { href: defaultType };
        const submittedScalars = appliedScalars.length;
        const preview = await postToCollection('/form', body).catch(() => undefined);
        const { payload, schema: previewSchema, validationErrors } = preview?._embedded || {};
        const submittedType = body._links?.type?.href;
        const previewType = payload?._links?.type?.href;
        const matchesType = !submittedType || (!Object.hasOwn(validationErrors || {}, 'type') &&
          (previewType === undefined ||
            openProjectDurations.openProjectResourcePath(previewType, credentials.url) === submittedType));
        // A form can echo the request even when its schema has changed.
        // Resolve the submitted custom fields against the new choices and
        // names. Never redirect a value to a different field during preview.
        const rechecked = {};
        if (preview?._type === 'Form' && matchesDestinationProject(payload) && matchesType) {
          // A payload-only preview still needs fresh reads of the original
          // catalog URLs. A supplied schema is authoritative, even if empty.
          const resolvedSchema = previewSchema == null ? schema : Object.fromEntries(Object.entries(previewSchema).map(([key, property]) =>
            [key, property && property.name === undefined ? { ...property, name: schema[key]?.name } : property]));
          const previewComments = new Map();
          if (customScalars.length) applyScalarFields(rechecked, scalarFields, resolvedSchema, previewComments);
          resetCustomChoices();
          if (principals.length) {
            await applyPrincipalFields(rechecked, principalFields, resolvedSchema, loadPrincipals, previewComments);
          }
          if (appliedChoices.length > principals.length) {
            await applyChoiceFields(rechecked, choiceFields, resolvedSchema, loadChoices, previewComments);
          }
        }
        const confirmed = (key, clears) => {
          const property = previewSchema?.[key];
          if (key.startsWith('customField') && property?.name !== undefined && property.name !== schema[key]?.name) return false;
          return preview?._type === 'Form' && matchesDestinationProject(payload) && matchesType && property?.writable !== false &&
            (property?.type == null || property.type === schema[key]?.type) &&
            (!clears || property?.required !== true) && !Object.hasOwn(validationErrors || {}, key);
        };
        const previewLinks = normalizeOpenProjectWorkPackagePaths(payload, servicePath, credentials.url)?._links;
        appliedChoices = appliedChoices.filter(key => {
          const value = body._links[key];
          const clears = Array.isArray(value) ? value.length === 0 : value.href === null;
          const stillAllowed = sameCustomChoice(rechecked._links?.[key], value, servicePath);
          if (stillAllowed && confirmed(key, clears) && sameCustomChoice(previewLinks?.[key], value, servicePath)) return true;
          delete body._links[key];
          return false;
        });
        appliedScalars = appliedScalars.filter(([key, type, parentKey]) => {
          const property = previewSchema?.[key];
          const paired = !parentKey || ((Object.hasOwn(body, parentKey) || appliedChoices.includes(parentKey)) &&
            property?.writable === true &&
            property.type === type && property.location == null && property.name === schema[key].name &&
            (body[key] !== null || property.required === false));
          const stillAllowed = !previewSchema || !key.startsWith('customField') ||
            sameScalarWorkValue(rechecked[key], body[key], type);
          if (stillAllowed && paired && confirmed(key, body[key] === null) &&
              sameScalarWorkValue(payload?.[key], body[key], type)) return true;
          delete body[key];
          return false;
        });
        skipped += submittedScalars - appliedScalars.length;
        if (authorLink && (preview?._type !== 'Form' || !matchesDestinationProject(payload) ||
            Object.keys(validationErrors || {}).length ||
            openProjectDurations.openProjectResourcePath(payload?._links?.author?.href, credentials.url) !== authorLink.href)) {
          delete body._links.author;
          authorLink = undefined;
        }
        if (useDefaultType && !appliedScalars.length && !appliedChoices.length) delete body._links.type;
        if (body._links && !Object.keys(body._links).length) delete body._links;
      }
      skipped += choiceFields.length + principalFields.length - appliedChoices.length;
      if ((statusCollection || completionStatus) && body._links?.status) {
        // The global collection names the statuses, but the create form
        // determines which one the selected type and workflow can use.
        const preview = await postToCollection('/form', body).catch(() => undefined);
        const { validationErrors, payload } = preview?._embedded || {};
        if (preview?._type !== 'Form' || Object.keys(validationErrors || {}).length ||
            !matchesDestinationProject(payload) ||
            openProjectDurations.openProjectResourcePath(payload?._links?.status?.href, credentials.url) !== body._links.status.href) {
          delete body._links.status;
          if (!Object.keys(body._links).length) delete body._links;
          if (!completionStatus) skipped += 1;
        }
      }
      if (body._links?.labels?.length) {
        const checkLabels = async () => {
          const form = await postToCollection('/form', body).catch(() => undefined);
          const { validationErrors, payload } = form?._embedded || {};
          return form?._type === 'Form' && !Object.keys(validationErrors || {}).length &&
            matchesDestinationProject(payload) && sameOpenProjectLabels(normalizeOpenProjectWorkPackagePaths(payload, servicePath, credentials.url)?._links?.labels,
              body._links.labels, false);
        };
        if (!await checkLabels()) {
          skippedLabels = true;
          const labels = body._links.labels;
          const existing = labels.filter(label => label.href !== null);
          // A token may be able to assign existing labels but lack permission to create new ones.
          body._links.labels = existing;
          if (!existing.length || existing.length === labels.length || !await checkLabels()) {
            delete body._links.labels;
            if (!Object.keys(body._links).length) delete body._links;
          }
        }
      }
      // Some releases expose array fields but accept fewer assignments.
      for (const field of ['targetVersions', 'observedInVersions']) {
        const versions = body._links?.[field];
        if (!versions || versions.length < 2) continue;
        const formUrl = `${target}/form`;
        const accepted = await confirmedVersionAssignments(request, formUrl, headers, body, field, servicePath, credentials.url, matchesDestinationProject);
        if (accepted.length === versions.length) continue;
        skippedVersionFields.add(field);
        const reduced = { ...body, _links: { ...body._links, [field]: accepted } };
        const confirmed = accepted.length
          ? await confirmedVersionAssignments(request, formUrl, headers, reduced, field, servicePath, credentials.url, matchesDestinationProject) : [];
        if (confirmed.length && confirmed.length === accepted.length) body._links[field] = confirmed;
        else delete body._links[field];
        if (!Object.keys(body._links).length) delete body._links;
      }
    }
    const sprint = cards[index].sprint;
    let sprintLink;
    if (sprint?.id || sprint?.name) {
      const get = path => request(credentials.url + path, { method: 'GET', headers });
      sprintCatalog ??= readOpenProjectAssignableSprints(get, projectId, servicePath, credentials.url).catch(() => undefined);
      const link = openProjectSprintLink(sprint, await sprintCatalog);
      if (link) {
        const proposed = { ...body, _links: { ...body._links, sprint: link } };
        const preview = await postToCollection('/form', proposed).catch(() => undefined);
        const { schema, payload, validationErrors } = preview?._embedded || {};
        if (preview?._type === 'Form' && matchesDestinationProject(payload) && schema?.sprint?.writable === true &&
            !Object.keys(validationErrors || {}).length && openProjectVersions.openProjectSprintAssignment(normalizeOpenProjectWorkPackagePaths(payload, servicePath, credentials.url)) === link.href) {
          sprintLink = link;
          body._links = proposed._links;
        }
      }
    }
    if (sprint && !sprintLink) skippedSprints += 1;
    let result;
    try {
      const response = await postToCollection('', body);
      if (response) openProjectDurations.validateOpenProjectWorkPackageIdentity(response, credentials.url);
      result = normalizeOpenProjectWorkPackagePaths(response, servicePath, credentials.url);
    } catch (error) {
      // A transport failure can happen after the work package was created.
      // Return the confirmed progress for failures with an uncertain outcome.
      return { created, stoppedAt: cardId, ...requestFailure(error), remaining: requests.length - position - 1, ...omissions() };
    }
    if (result?._type !== 'WorkPackage' || !Number.isSafeInteger(result.id) || result.id < 1 ||
        created.some(entry => entry.id === result.id) || !matchesDestinationProject(result)) {
      return { created, stoppedAt: cardId, outcome: 'unknown', status: 0, remaining: requests.length - position - 1, ...omissions() };
    }
    if (parentId !== undefined &&
        openProjectDurations.openProjectResourcePath(result._links?.parent?.href, credentials.url) !==
          `/api/v3/work_packages/${parentId}`) {
      skippedParents += 1;
    }
    let savedSubject = result.subject;
    const self = result._links?.self?.href;
    if (!Object.hasOwn(result, 'subject') &&
        openProjectDurations.openProjectResourcePath(self, credentials.url) === `/api/v3/work_packages/${result.id}`) {
      try {
        const saved = await request(`${credentials.url}/api/v3/work_packages/${result.id}`, { method: 'GET', headers });
        if (saved?._type === 'WorkPackage' && saved.id === result.id && matchesDestinationProject(saved)) {
          openProjectDurations.validateOpenProjectWorkPackageIdentity(saved, credentials.url);
          savedSubject = saved.subject;
        }
      } catch {
        // An unavailable read-back leaves the title unconfirmed.
      }
    }
    if ((Object.hasOwn(result, 'subject') || self) && savedSubject !== body.subject) skipped += 1;
    if (sprintLink && openProjectVersions.openProjectSprintAssignment(result) !== sprintLink.href) skippedSprints += 1;
    if (completionStatus && (!body._links?.status || !sameCustomChoice(result._links?.status, body._links.status, servicePath, credentials.url))) {
      skippedDueComplete += 1;
    }
    if (wantsAuthor && (!authorLink || !sameCustomChoice(result._links?.author, authorLink, servicePath, credentials.url))) skipped += 1;
    if (body._links?.labels && !sameOpenProjectLabels(result._links?.labels, body._links.labels, true)) skippedLabels = true;
    for (const field of scheduleDates) {
      if (Object.hasOwn(body, field) && (work.automatic || result[field] !== body[field])) skipped += 1;
    }
    for (const field of ['scheduleManually', 'ignoreNonWorkingDays']) {
      if (Object.hasOwn(body, field) && result[field] !== body[field]) skipped += 1;
    }
    for (const field of ['storyPoints', 'percentageDone']) {
      if (typeof body[field] === 'number' && result[field] !== body[field]) skipped += 1;
    }
    for (const { remote } of Object.values(OPENPROJECT_TIME_FIELDS)) {
      if (typeof body[remote] === 'string' && !sameOpenProjectEffort(result[remote], body[remote])) skipped += 1;
    }
    // Cleared values are already checked with the form-confirmed scalars.
    if (typeof body.duration === 'string' && !sameOpenProjectDuration(result.duration, body.duration)) skipped += 1;
    if (work.derivedDuration !== undefined &&
        (work.automatic || !matchesDerivedDuration(result, work.derivedDuration))) skipped += 1;
    for (const field of confirmedWorkLinks) {
      if (field === 'status' && completionStatus) continue;
      const expected = body._links?.[field];
      if (!expected) continue;
      const actual = result._links?.[field];
      if (!sameCustomChoice(actual, expected, servicePath, credentials.url)) skipped += 1;
    }
    for (const field of ['version', 'targetVersions', 'observedInVersions']) {
      const expected = body._links?.[field];
      if (expected && !sameCustomChoice(confirmedVersionLinks(result, field), expected)) {
        skippedVersionFields.add(field === 'version' ? 'targetVersions' : field);
      }
    }
    skippedWorkFields += skipped + Number(skippedLabels) + skippedVersionFields.size + Number(work.automatic) + appliedScalars.filter(([key, type]) =>
      !sameScalarWorkValue(result[key], body[key], type)).length + appliedChoices.filter(key =>
      !sameCustomChoice(result._links?.[key], body._links[key], servicePath)).length;
    if (pendingVersionStatuses.size) {
      const submitted = body._links?.targetVersions || [body._links?.version];
      const confirmed = openProjectVersions.openProjectVersionReferenceLinks(result) || [];
      for (const reference of cards[index].workFields?.targetVersions || []) {
        const pending = pendingVersionStatuses.get(reference);
        if (!pending) continue;
        const { href } = pending;
        if (!submitted.some(link => link?.href === href) || !confirmed.some(link => link.href === href)) {
          versionsWithUnconfirmedCards.add(reference);
        }
      }
    }
    created.push({ cardId, id: result.id });
    createdIds.set(index, result.id);
    let attachmentLinks;
    const original = body.description?.raw;
    let descriptionConfirmed = original === undefined || result.description?.raw === original;
    if (readAttachment && cards[index].attachments?.length) {
      const files = await exportWorkPackageAttachments(credentials.url, headers, result.id, cards[index], readAttachment, request);
      skippedAttachments += files.skipped;
      unknownAttachments += files.unknown;
      attachmentLinks = files.links;
      if (original && attachmentSourceUrl && files.links.size) {
        const rewrite = wekanAttachmentLinkExporter(attachmentSourceUrl, id => files.links.get(id));
        const raw = rewrite(original);
        if (raw !== original) {
          descriptionConfirmed = await updateAttachmentDescription(credentials.url, headers, result.id, original, raw, request,
            matchesDestinationProject);
        }
      }
    }
    if (!descriptionConfirmed) skippedWorkFields += 1;
    const commentRecords = rewriteAttachmentComments(cards[index].comments || [], attachmentSourceUrl, attachmentLinks);
    const comments = await exportWorkPackageComments(credentials.url, headers, result.id, commentRecords, request);
    skippedComments += comments.skipped;
    unknownComments += comments.unknown;
    const { timeEntries, spentTime } = cards[index];
    if (timeEntries?.length) {
      const worklogs = await exportWorkPackageTimeEntries(credentials.url, headers, result.id, timeEntries, spentTime, timeEntryActivity, request, servicePath);
      skippedWorklogs += worklogs.skipped;
      unknownWorklogs += worklogs.unknown;
    }
    skippedWatchers += await addWorkPackageWatchers(credentials.url, headers, result, watcherPeople, request);
  }
  const { skippedDetails = 0, ...relations } = await createRelations(credentials, headers, cards, createdIds, request);
  skippedWorkFields += skippedDetails;
  // Automatic mode is validated only after parents, children and relations exist.
  for (const [index, id] of createdIds) {
    const { body, work: { automatic, derivedDuration } } = requests[index];
    if (!automatic) continue;
    const scheduled = await applyAutomaticScheduling(credentials.url, headers, id, request, matchesDestinationProject);
    if (!scheduled) continue;
    skippedWorkFields -= 1;
    if (derivedDuration !== undefined && matchesDerivedDuration(scheduled, derivedDuration)) skippedWorkFields -= 1;
    for (const field of scheduleDates) {
      if (Object.hasOwn(body, field) && scheduled[field] === body[field]) skippedWorkFields -= 1;
    }
  }
  for (const [name, pending] of pendingVersionStatuses) {
    if (versionsWithUnconfirmedCards.has(name)) continue;
    try {
      if (await finalizeVersionStatus(credentials, headers, request, pending)) {
        pendingVersionStatuses.delete(name);
      }
    } catch (error) {
      if (requestFailure(error).outcome === 'unknown') {
        versionResult.versionOutcomeUnknown = true;
        break;
      }
    }
  }
  return { created, remaining: 0, ...omissions(), ...relations };
}
