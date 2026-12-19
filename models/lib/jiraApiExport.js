import { jiraTextValue, validJiraSourceFieldName } from './jiraCustomFieldTypes.js';
import { jiraCascadeSelection } from './jiraCascadingSelect.js';
import { exportCardAttachments, rewriteAttachmentComments, sourceAttachmentLinkExporter } from './apiAttachmentExport.js';
import { wekanAttachmentLinkExporter } from './portableAttachments.js';
import { isDeepStrictEqual } from 'node:util';
import { applyJiraStatusTransition } from './jiraStatusTransition.js';
import { exportDay, jiraExportDefinition, jiraExportFieldType, jiraHierarchyChoices, openProjectVersionCatalog, planExportDependencies } from './exportFields.js';
import { jiraApiClient, jiraCreateMetadataTotal, listCreateIssueTypes, listJiraCloudCreateHierarchy, readJiraProjectSprints, readJiraProjectVersions } from './apiImport/jira.js';
import { jiraCloudDescription, jiraDataCenterDescription, sameJiraRichText } from './jiraDescriptionWriteBack.js';
import { JIRA_PLANNING_SCHEMA, jiraSprintCatalog } from './jiraScrumPlanning.js';
import { jiraOpenSprintId } from './listSyncWriteBack.js';
import { jiraWikiToMarkdown } from './jiraWikiMarkup.js';
import { cardParentIds } from './cardParents.js';
import { importedCustomFieldName, planImportedLinks } from './importedTaskPlan.js';
import { jiraPersonUpdate, jiraResolutionOption, JIRA_SYNC_PEOPLE_FIELDS, validJiraResolution, validJiraResolutionTimestamp } from './jiraSyncTextFields.js';
import { isJiraStoryPointsField } from './jiraEstimateMapping.js';

import { isCalendarDate, sameTimestampInstant } from './listSyncIssueDueDates.js';
import { jiraWorklogStarted } from './jiraTimeEntries.js';

import { jiraRemoteLinkRecords, reservedJiraCustomFieldNames, jiraCustomFieldSchemaMatches, validJiraCustomUrl } from './jiraIssueExtras.js';

const jiraCustomFieldId = /^customfield_[1-9]\d{0,15}$/;
const jiraCustomFieldTypes = {
  number: { type: 'number', plugin: 'float' },
  text: { type: 'string', plugin: 'textfield' },
  jiraUrl: { type: 'string', plugin: 'url' },
  jiraRichText: { type: 'string', plugin: 'textarea' },
  date: { type: 'date', plugin: 'datepicker' },
  jiraDateTime: { type: 'datetime', plugin: 'datetime' },
  dropdown: { type: 'option', plugin: 'select' },
  dropdownMultiSelect: { type: 'array', items: 'option', plugin: 'multiselect' },
  jiraProject: { type: 'project', plugin: 'project' },
  jiraVersion: { type: 'version', plugin: 'version' },
  jiraVersions: { type: 'array', items: 'version', plugin: 'multiversion' },
  jiraRadio: { type: 'option', plugin: 'radiobuttons' },
  jiraCheckboxes: { type: 'array', items: 'option', plugin: 'multicheckboxes' },
  jiraCascade: { type: 'option-with-child', plugin: 'cascadingselect' },
  jiraLabels: { type: 'array', items: 'string', plugin: 'labels' },
};
const reservedCustomFieldNames = new Set([...reservedJiraCustomFieldNames,
  ...Object.values(JIRA_SYNC_PEOPLE_FIELDS).map(field => field.name)]);

export function jiraExportCustomFields(card, definitions, estimateFieldId) {
  return (card.customFields || []).flatMap(({ _id, value }) => {
    const field = jiraExportDefinition(definitions.get(_id));
    if (!field || field.adminOnly || _id === estimateFieldId || field.settings?.jiraTimeField ||
        !Object.hasOwn(jiraCustomFieldTypes, field.type) || reservedCustomFieldNames.has(field.name)) return [];
    let exported = value;
    const hierarchy = jiraHierarchyChoices(field);
    if (hierarchy === null) return [];
    const jiraFieldType = jiraExportFieldType(field, hierarchy ?? null);
    const type = jiraFieldType === 'jiraDateOnly' ? field.type : jiraFieldType || field.type;
    if (field.type === 'date' && value instanceof Date) {
      exported = type === 'jiraDateTime' && Number.isFinite(value.getTime()) ? value.toISOString() : exportDay(value);
    }
    if (field.type === 'dropdown' || field.type === 'dropdownMultiSelect') {
      const items = field.settings?.dropdownItems || [];
      if (!jiraFieldType && openProjectVersionCatalog(field.settings) === 'mixed') return [];
      const byId = hierarchy || new Map(items.map(item => [item._id, item.name]));
      exported = field.type === 'dropdown' ? value === '' ? null : byId.get(value)
        : Array.isArray(value) ? value.map(id => byId.get(id)) : undefined;
    }
    if (type === 'jiraCascade') exported = exported === null ? null : jiraCascadeSelection(exported);
    const sourceName = field.settings?.jiraSourceFieldName;
    const name = validJiraSourceFieldName(sourceName) ? sourceName : importedCustomFieldName(field.name);
    if (reservedCustomFieldNames.has(name)) return [];
    return [{ name, type, value: exported }];
  });
}

function jiraOptionMatches(options, name) {
  return options.filter(option => option?.value === name && option.disabled !== true &&
    typeof option.id === 'string' && /^[1-9]\d{0,15}$/.test(option.id));
}

function jiraCustomFieldValue(value, target, cloud) {
  const { type, allowedValues, required } = target;
  const emptyText = type === 'text' && value === '';
  if (emptyText || (value === null && ['text', 'number', 'date', 'jiraDateTime', 'jiraUrl', 'jiraRichText'].includes(type))) {
    return required === false ? null : undefined;
  }
  if (type === 'jiraRichText') {
    if (typeof value !== 'string' || value.includes('\0')) return undefined;
    if (!value.trim()) return required === false ? null : undefined;
    try {
      return cloud ? jiraCloudDescription(value, null, { mediaReferencesAsText: true })
        : jiraDataCenterDescription(value, null, jiraWikiToMarkdown) ?? undefined;
    } catch {
      return undefined;
    }
  }
  if (type === 'jiraUrl') return validJiraCustomUrl(value) ? value : undefined;
  if (type === 'text') {
    return typeof value === 'string' && value.length <= 255 && !/[\r\n\x00]/.test(value) ? value : undefined;
  }
  if (type === 'number') return Number.isFinite(value) ? value : undefined;
  if (type === 'date') return isCalendarDate(value) ? value : undefined;
  if (type === 'jiraDateTime') {
    if (!validJiraResolutionTimestamp(value)) return undefined;
    const utc = new Date(value).toISOString();
    const fraction = value.match(/\.\d{4,9}/)?.[0];
    return (fraction ? utc.replace(/\.\d{3}Z$/, fraction + 'Z') : utc).replace(/Z$/, '+0000');
  }
  if (type === 'jiraCascade') {
    if (value === null) return required === false ? null : undefined;
    if (!Array.isArray(allowedValues) || typeof value?.value !== 'string') return undefined;
    const parents = jiraOptionMatches(allowedValues, value.value);
    if (parents.length !== 1) return undefined;
    const [parent] = parents;
    if (!value.child) return { id: parent.id };
    if (!Array.isArray(parent.children) || typeof value.child.value !== 'string') return undefined;
    const children = jiraOptionMatches(parent.children, value.child.value);
    return children.length === 1 ? { id: parent.id, child: { id: children[0].id } } : undefined;
  }
  const multi = ['dropdownMultiSelect', 'jiraCheckboxes', 'jiraVersions', 'jiraLabels'].includes(type);
  const names = multi ? value : value === null ? [] : [value];
  if (!Array.isArray(names)) return undefined;
  if (!names.length) return required === false ? multi ? [] : null : undefined;
  if (type === 'jiraLabels') {
    return names.every(validLabel) && new Set(names).size === names.length ? names : undefined;
  }
  if (!Array.isArray(allowedValues)) return undefined;
  if (type === 'jiraProject') {
    if (typeof value !== 'string' || !value.trim()) return undefined;
    const matches = allowedValues.filter(project => project?.name === value);
    if (matches.length !== 1) return undefined;
    const [project] = matches;
    if (project.archived || project.deleted || project.disabled ||
        typeof project.id !== 'string' || !/^[1-9]\d{0,15}$/.test(project.id)) return undefined;
    return { id: project.id };
  }
  const choices = [];
  for (const name of names) {
    if (typeof name !== 'string' || !name.trim()) return undefined;
    const matches = type === 'jiraVersion' || type === 'jiraVersions'
      ? allowedValues.filter(option => option?.name === name && option.archived !== true && option.disabled !== true &&
        typeof option.id === 'string' && /^[1-9]\d{0,15}$/.test(option.id))
      : jiraOptionMatches(allowedValues, name);
    if (matches.length !== 1 || choices.some(choice => choice.id === matches[0].id)) return undefined;
    choices.push({ id: matches[0].id });
  }
  return multi ? choices : choices[0];
}

function jiraCustomFieldAssignments(values, targets, fields, cloud) {
  const candidates = new Map();
  for (const { name, type, value } of values) {
    if (typeof name !== 'string' || jiraCustomFieldId.test(name)) continue;
    // Only untyped WeKan dropdowns may fall back to another Jira control.
    const expected = type === 'jiraSelect' ? 'dropdown' : type === 'jiraMultiSelect' ? 'dropdownMultiSelect'
      : type === 'jiraSingleLine' ? 'text' : type;
    const matches = targets.filter(target => target.name === name &&
      (target.type === expected ||
       (type === 'dropdown' && ['jiraRadio', 'jiraProject'].includes(target.type)) ||
       (type === 'dropdownMultiSelect' && ['jiraCheckboxes', 'jiraLabels'].includes(target.type)) ||
       (type === 'text' && target.type === 'jiraRichText')));
    const exact = matches.filter(target => target.type === expected);
    // Untyped text retains the legacy fallback when there is just one writable text field.
    const candidatesForField = type === 'text' || !exact.length ? matches : exact;
    if (candidatesForField.length !== 1 || Object.hasOwn(fields, candidatesForField[0].id)) continue;
    const [target] = candidatesForField;
    const entries = candidates.get(target.id) || [];
    const exactType = expected === target.type;
    entries.push({ value: jiraCustomFieldValue(jiraTextValue(target.type, value), target, cloud), type: target.type, exactType });
    candidates.set(target.id, entries);
  }
  return [...candidates].flatMap(([id, entries]) => {
    const exact = entries.filter(entry => entry.exactType);
    const matches = exact.length ? exact : entries;
    if (matches.length !== 1 || matches[0].value === undefined) return [];
    const [{ value, type }] = matches;
    return [[id, value, type]];
  });
}

function sameJiraCustomFieldValue(actual, expected, type) {
  if (expected === null) return actual === null;
  if (type === 'jiraDateTime') {
    return validJiraResolutionTimestamp(actual) && validJiraResolutionTimestamp(expected) &&
      sameTimestampInstant(actual, expected);
  }
  if (Array.isArray(expected)) {
    if (!Array.isArray(actual) || actual.length !== expected.length) return false;
    if (typeof expected[0] === 'string') return expected.every(label => actual.includes(label));
    const ids = new Set(actual.map(value => value?.id));
    return expected.every(value => ids.has(value.id));
  }
  if (type === 'jiraCascade' && expected) {
    return actual?.id === expected.id &&
      (expected.child ? actual.child?.id === expected.child.id : actual.child == null);
  }
  if (expected?.type === 'doc') return sameJiraRichText(actual, expected, true, isDeepStrictEqual);
  if (expected && typeof expected === 'object') return actual?.id === expected.id;
  return actual === expected;
}

const optionLabels = { fixVersions: 'version:', versions: 'affects:', components: 'component:' };
const peopleFields = ['assignee', 'reporter'];
const optionFields = new Set(['priority', 'resolution', ...Object.keys(optionLabels)]);

function validLabel(name) {
  return typeof name === 'string' && name.length <= 255 && /^\S+$/u.test(name);
}

function matchingOptionIds(options, name) {
  return [...new Set((options || []).filter(option => typeof option?.id === 'string' &&
    /^[1-9]\d{0,15}$/.test(option.id) && option.archived !== true && typeof option.name === 'string' &&
    option.name.trim().toLowerCase() === name).map(option => option.id))];
}

async function availableCreateFields({ cloud, get }, projectKey, issueTypeId, requested) {
  const available = new Map();
  const startDates = new Set();
  const wantsStart = requested.has('startDate');
  const pointFields = new Set();
  const sprintFields = new Set();
  const customFieldTargets = [];
  const wantsPoints = requested.has('storyPoints');
  function registerField(field, metadata) {
    const canSet = metadata?.operations === undefined ||
      (Array.isArray(metadata.operations) && metadata.operations.includes('set'));
    if (peopleFields.includes(field) && requested.has(field) && Array.isArray(metadata?.operations) &&
        metadata.operations.includes('set')) {
      available.set(field, metadata);
    } else if (field === 'environment' && requested.has(field) && canSet) {
      available.set(field, metadata);
    } else if (optionFields.has(field) && requested.has(field) && canSet && Array.isArray(metadata.allowedValues)) {
      available.set(field, metadata.allowedValues);
    } else if (!optionFields.has(field) && field !== 'startDate' && field !== 'storyPoints' && field !== 'sprint' && !peopleFields.includes(field) && requested.has(field) && canSet) {
      available.set(field, field);
    }
    if (field === 'resolution' && requested.has(field) && canSet && metadata?.required === false) {
      available.set('clearResolution', true);
    }
    if (requested.has('customFieldValues') && jiraCustomFieldId.test(field) && Array.isArray(metadata?.operations) &&
        metadata.operations.includes('set') && typeof metadata.name === 'string' &&
        metadata.name.trim().toLowerCase() !== 'start date' && !isJiraStoryPointsField(metadata.schema, metadata.name)) {
      for (const [type, spec] of Object.entries(jiraCustomFieldTypes)) {
        if (jiraCustomFieldSchemaMatches(metadata.schema, {
          ...spec, custom: 'com.atlassian.jira.plugin.system.customfieldtypes:' + spec.plugin,
        })) {
          customFieldTargets.push({ id: field, name: importedCustomFieldName(metadata.name),
            type,
            allowedValues: metadata.allowedValues, required: metadata.required });
        }
      }
    }
    if (wantsStart && /^customfield_[1-9]\d{0,15}$/.test(field || '') &&
        typeof metadata?.name === 'string' && metadata.name.trim().toLowerCase() === 'start date' &&
        metadata.schema?.type === 'date' &&
        canSet) startDates.add(field);
    if (requested.has('sprint') && jiraCustomFieldId.test(field || '') &&
        Array.isArray(metadata?.operations) && metadata.operations.includes('set') &&
        metadata.schema?.custom === JIRA_PLANNING_SCHEMA.sprint) sprintFields.add(field);
    if (wantsPoints && /^customfield_[1-9]\d{0,15}$/.test(field || '') &&
        canSet && isJiraStoryPointsField(metadata?.schema, metadata?.name)) pointFields.add(field);
  }
  function finish() {
    if (startDates.size === 1) available.set('startDate', [...startDates][0]);
    if (pointFields.size === 1) available.set('storyPoints', [...pointFields][0]);
    if (sprintFields.size === 1) available.set('sprint', [...sprintFields][0]);
    if (customFieldTargets.length) available.set('customFieldValues', customFieldTargets);
    return available;
  }
  const base = `/rest/api/${cloud ? '3' : '2'}/issue/createmeta`;
  let offset = 0, total;
  const seenFields = new Set();
  for (let page = 0; page < 200; page += 1) {
    let result;
    try {
      result = await get(`${base}/${projectKey}/issuetypes/${issueTypeId}?startAt=${offset}&maxResults=100`);
    } catch (error) {
      if (cloud || offset !== 0 || error.status !== 404) throw error;
      const legacy = await get(`${base}?projectKeys=${projectKey}&issuetypeIds=${issueTypeId}&expand=projects.issuetypes.fields`);
      const project = legacy?.projects?.find(project => project.key === projectKey);
      const fields = project?.issuetypes?.find(type => type.id === issueTypeId)?.fields;
      if (!fields || typeof fields !== 'object' || Array.isArray(fields)) throw new Error('Invalid Jira create field metadata');
      Object.entries(fields).forEach(([field, metadata]) => registerField(field, metadata));
      return finish();
    }
    const rows = cloud ? result?.fields : result?.values;
    total = jiraCreateMetadataTotal(result, rows, cloud, offset, total, 'create field');
    for (const row of rows) {
      const field = row?.fieldId ?? row?.key ?? row?.schema?.system;
      if (typeof field !== 'string' || !field.trim() || seenFields.has(field)) {
        throw new Error('Invalid or repeated Jira create field metadata');
      }
      seenFields.add(field);
      registerField(field, row);
    }
    offset += rows.length;
    if (result.last === true || offset === total) return finish();
    if (!rows.length) throw new Error('Incomplete Jira create field metadata');
  }
  throw new Error('Jira create field pagination did not finish');
}

const linkDescriptions = {
  blocks: ['blocks', 'is blocked by'],
  duplicates: ['duplicates', 'is duplicated by'],
  relates: ['relates to', 'relates to'],
};

async function exportIssueLinks(client, base, cards, created) {
  const keys = new Map(created.map(({ cardId, id }) => [cardId, id]));
  const plan = planExportDependencies(cards, keys);
  let { skippedDependencies } = plan;
  if (!plan.links.size) return skippedDependencies ? { createdDependencies: 0, skippedDependencies } : {};

  let metadata;
  try {
    metadata = await client.get(`${base}/issueLinkType`);
    if (!Array.isArray(metadata?.issueLinkTypes)) throw new Error('Invalid Jira issue link types');
  } catch (error) {
    return { createdDependencies: 0, skippedDependencies,
      dependencyFailure: { outcome: 'rejected', status: error.status ?? 0, remaining: plan.links.size } };
  }
  const linkTypeIds = new Map();
  for (const [type, [outward, inward]] of Object.entries(linkDescriptions)) {
    const matches = metadata.issueLinkTypes.filter(link =>
      typeof link?.id === 'string' && /^[1-9]\d{0,19}$/.test(link.id) &&
      typeof link.outward === 'string' && link.outward.trim().toLowerCase() === outward &&
      typeof link.inward === 'string' && link.inward.trim().toLowerCase() === inward);
    if (matches.length === 1) linkTypeIds.set(type, matches[0].id);
  }
  const links = [...plan.links.values()].filter(link => linkTypeIds.has(link.type));
  skippedDependencies += plan.links.size - links.length;
  let createdDependencies = 0;
  for (const { from, to, type } of links) {
    try {
      // The target of the outward description is the outwardIssue field.
      await client.post(`${base}/issueLink`, {
        type: { id: linkTypeIds.get(type) }, inwardIssue: { key: from }, outwardIssue: { key: to },
      }, 201);
    } catch (error) {
      const status = Number.isSafeInteger(error?.status) ? error.status : 0;
      const outcome = status >= 400 && status < 500 && status !== 408 ? 'rejected' : 'unknown';
      return { createdDependencies, skippedDependencies,
        dependencyFailure: { outcome, status, remaining: links.length - createdDependencies - 1 } };
    }
    createdDependencies += 1;
  }
  return { createdDependencies, skippedDependencies };
}

function planJiraSubtasks(cards, subtaskTypeId) {
  const parentIds = cards.map(cardParentIds);
  const selected = new Map(cards.map((card, index) => [card.cardId, index]));
  const { parents } = planImportedLinks(cards.map(({ cardId }, index) => ({
    ref: cardId, parent_ref: parentIds[index].find(id => id !== cardId && selected.has(id)),
  })));
  const hasParent = new Set(parents.map(({ index }) => index));
  // Jira's standard subtask type supports a single parent and one subtask level.
  // Choose only parents that will themselves be exported as regular issues.
  const parentOf = new Map();
  if (subtaskTypeId) {
    for (const { index } of parents) {
      const parent = parentIds[index].map(id => selected.get(id))
        .find(candidate => candidate !== undefined && candidate !== index && !hasParent.has(candidate));
      if (parent !== undefined) parentOf.set(index, parent);
    }
  }
  const order = new Set();
  for (const index of cards.keys()) {
    if (parentOf.has(index)) order.add(parentOf.get(index));
    order.add(index);
  }
  return { parentOf, order: [...order], parents,
    skippedParents: parentIds.reduce((count, ids) => count + ids.length, 0) - parentOf.size };
}

async function planJiraCloudHierarchy(cards, fallback, levels, issueTypeId, subtaskTypeId, canSetParent) {
  const typesByLevel = new Map([[-1, [subtaskTypeId]], [0, [issueTypeId]]]);
  for (const { id, hierarchyLevel } of levels) {
    if (hierarchyLevel < 1) continue;
    if (!typesByLevel.has(hierarchyLevel)) typesByLevel.set(hierarchyLevel, []);
    typesByLevel.get(hierarchyLevel).push(id);
  }
  const parentOf = new Map(fallback.parentOf);
  const sourceParents = new Map(fallback.parents.map(({ index, parent }) => [index, parent]));
  const roots = new Map();
  for (const index of sourceParents.keys()) {
    let root = index;
    let depth = 0;
    while (sourceParents.has(root)) {
      root = sourceParents.get(root);
      depth += 1;
    }
    if (!roots.has(root)) roots.set(root, []);
    roots.get(root).push({ index, depth });
  }
  const types = new Map();
  for (const [root, descendants] of roots) {
    const rootLevel = descendants.reduce((max, { depth }) => Math.max(max, depth - 1), 0);
    if (!rootLevel || rootLevel >= typesByLevel.size) continue;
    const typeAt = [];
    for (let level = 0; level <= rootLevel; level += 1) {
      const candidates = typesByLevel.get(level);
      if (candidates?.length !== 1 || (level < rootLevel && !await canSetParent(candidates[0]))) break;
      typeAt.push(candidates[0]);
    }
    if (typeAt.length !== rootLevel + 1) continue;
    types.set(root, typeAt[rootLevel]);
    for (const { index, depth } of descendants) {
      parentOf.set(index, sourceParents.get(index));
      types.set(index, typeAt[rootLevel - depth] || subtaskTypeId);
    }
  }
  if (!types.size) return fallback;
  const order = new Set();
  for (const index of cards.keys()) {
    const ancestors = [];
    for (let cursor = index; cursor !== undefined && !order.has(cursor); cursor = parentOf.get(cursor)) ancestors.push(cursor);
    for (const ancestor of ancestors.reverse()) order.add(ancestor);
  }
  return { parentOf, types, order: [...order],
    skippedParents: cards.reduce((count, card) => count + cardParentIds(card).length, 0) - parentOf.size };
}

function jiraCreatePerson(client, base, projectKey, field, id, metadata, lookups) {
  const identity = client.cloud ? 'accountId' : 'name';
  const submitted = jiraPersonUpdate(id, identity, metadata);
  if (submitted === null || submitted === undefined) return submitted;
  const matches = user => user?.[identity] === id && user.active !== false;
  if (Array.isArray(metadata.allowedValues) && metadata.allowedValues.length) {
    return metadata.allowedValues.some(matches) ? submitted : undefined;
  }
  const lookupKey = JSON.stringify([field, id]);
  if (!lookups.has(lookupKey)) {
    const parameter = client.cloud ? 'accountId' : 'username';
    const query = new URLSearchParams({ [parameter]: id });
    if (field === 'assignee') query.set('project', projectKey);
    const path = field === 'assignee' ? '/user/assignable/search' : '/user';
    lookups.set(lookupKey, client.get(base + path + '?' + query).then(response => {
      const allowed = field === 'assignee' ? Array.isArray(response) && response.some(matches) : matches(response);
      return allowed ? submitted : undefined;
    }).catch(() => undefined));
  }
  return lookups.get(lookupKey);
}

async function createMissingJiraVersions(client, base, projectKey, candidates) {
  if (!candidates.length) return {};
  const { get, post, cloud } = client;
  let existing, projectId;
  try {
    existing = await readJiraProjectVersions(get, cloud, projectKey);
    const project = await get(`${base}/project/${projectKey}`);
    if (project?.key?.toUpperCase() === projectKey.toUpperCase() && /^[1-9]\d{0,15}$/.test(project.id)) {
      projectId = Number(project.id);
    }
  } catch {
    return { skippedVersions: candidates.length };
  }
  if (!Number.isSafeInteger(projectId) || !existing || existing.some(row => typeof row?.name !== 'string' || !row.name.trim())) {
    return { skippedVersions: candidates.length };
  }
  const byName = name => name.trim().toLowerCase();
  const names = new Set(existing.map(row => byName(row.name)));
  const versionIds = new Set(existing.map(row => String(row.id)));
  const unique = new Map();
  for (const candidate of candidates) {
    const key = byName(candidate.name);
    unique.set(key, unique.has(key) ? null : candidate);
  }
  const pendingArchives = new Map();
  let createdVersions = 0;
  let skippedVersions = 0;
  let uncertain = false;
  for (const [key, version] of unique) {
    if (names.has(key)) continue;
    if (uncertain || !key || !version || version.name.length > 255) {
      skippedVersions += 1;
      continue;
    }
    const startDate = exportDay(version.plannedStart);
    const releaseDate = exportDay(version.releaseDate);
    const body = { name: version.name, projectId, archived: false, released: version.released,
      ...(version.notes ? { description: version.notes } : {}),
      ...(startDate ? { startDate } : {}), ...(releaseDate ? { releaseDate } : {}) };
    try {
      const result = await post(`${base}/version`, body);
      if (result?.name === version.name && String(result.projectId) === String(projectId) &&
          typeof result.id === 'string' && /^[1-9]\d{0,15}$/.test(result.id) && !versionIds.has(result.id)) {
        versionIds.add(result.id);
        createdVersions += 1;
        if (version.archived) pendingArchives.set(version.name, { id: result.id, projectId });
      } else {
        uncertain = true;
        skippedVersions += 1;
      }
    } catch (error) {
      const status = error?.status;
      uncertain = !Number.isInteger(status) || status < 400 || status >= 500 || status === 408;
      skippedVersions += 1;
    }
  }
  return { ...(createdVersions ? { createdVersions } : {}), ...(skippedVersions ? { skippedVersions } : {}),
    ...(uncertain ? { versionOutcomeUnknown: true } : {}), pendingArchives };
}

async function archiveCreatedJiraVersions(client, base, pending, unconfirmed) {
  for (const [name, { id, projectId }] of pending) {
    if (unconfirmed.has(name)) continue;
    const path = `${base}/version/${id}`;
    const matches = version => version?.id === id && version.name === name && String(version.projectId) === String(projectId);
    let version;
    try {
      version = await client.get(path);
    } catch {
      continue;
    }
    if (!matches(version)) continue;
    if (version.archived === true) {
      pending.delete(name);
      continue;
    }
    if (version.archived !== false) continue;
    try {
      const updated = await client.put(path, { archived: true });
      if (!matches(updated) || updated.archived !== true) return true;
      pending.delete(name);
    } catch (error) {
      const status = error?.status;
      if (!Number.isInteger(status) || status < 400 || status >= 500 || status === 408) return true;
    }
  }
  return false;
}

async function exportIssueStatus(client, base, projectKey, { id, key }, name, resolution) {
  if (!/^[1-9]\d{0,19}$/.test(String(id))) return {};
  const issuePath = `${base}/issue/${id}`;
  const issue = await client.get(issuePath + (resolution ? '?fields=status,project,resolution' : '?fields=status,project'));
  if (String(issue?.id) !== String(id) || issue.key !== key ||
      issue.fields?.project?.key?.toUpperCase() !== projectKey.toUpperCase()) return {};
  if (issue.fields?.status?.name === name) return { status: true,
    resolution: Boolean(resolution && issue.fields?.resolution?.name?.toLowerCase() === resolution.toLowerCase()) };
  return applyJiraStatusTransition({ ...client, issuePath, projectKey, issue, name, resolution, stillCurrent: async () => true });
}

async function exportIssueComments(client, base, key, comments, eligibleProject) {
  let skipped = 0;
  let unknown = 0;
  const receivedIds = new Set();
  for (const { text } of comments) {
    let body;
    try {
      if (eligibleProject && typeof text === 'string' && text.trim()) body = client.cloud ? jiraCloudDescription(text, null, { mediaReferencesAsText: true })
        : jiraDataCenterDescription(text, null, jiraWikiToMarkdown);
    } catch {
      // Unsupported formatting affects this comment only.
    }
    if (!body) {
      skipped += 1;
      continue;
    }
    try {
      const result = await client.post(`${base}/issue/${key}/comment`, { body });
      const id = result?.id;
      if (typeof id !== 'string' || !/^[1-9]\d{0,19}$/.test(id) || receivedIds.has(id)) unknown += 1;
      else receivedIds.add(id);
    } catch (error) {
      if (error?.status >= 400 && error.status < 500 && error.status !== 408) skipped += 1;
      else unknown += 1;
    }
  }
  return { skipped, unknown };
}

async function exportIssueWebLinks(client, base, key, records) {
  const links = jiraRemoteLinkRecords(records);
  const path = `${base}/issue/${key}/remotelink`;
  let skipped = records.length - links.length;
  let unknown = 0;
  const receivedIds = new Set();
  for (const { relationship, ...object } of links) {
    let created;
    try {
      created = await client.post(path, { object, ...(relationship ? { relationship } : {}) });
    } catch (error) {
      if (error?.status >= 400 && error.status < 500 && error.status !== 408) skipped++;
      else unknown++;
      continue;
    }
    const id = created?.id;
    if (!Number.isSafeInteger(id) || id < 1 || receivedIds.has(id)) {
      unknown++;
      continue;
    }
    receivedIds.add(id);
    const saved = await client.get(`${path}/${id}`).catch(() => undefined);
    if (!saved || saved.id !== id || Object.entries(object).some(([field, value]) => saved.object?.[field] !== value) ||
        (relationship && relationship !== saved.relationship)) unknown++;
  }
  return { skipped, unknown };
}

async function exportIssueWorklogs(client, base, key, issueId, entries, spentTime) {
  const worklogs = entries.flatMap(entry => {
    const { date, hours } = entry;
    const timeSpentSeconds = Math.round(hours * 3600);
    return isCalendarDate(date) && Number.isSafeInteger(timeSpentSeconds) && timeSpentSeconds > 0 && hours <= 1000
      ? [{ started: jiraWorklogStarted(entry), timeSpentSeconds }]
      : [];
  });
  const total = worklogs.reduce((sum, row) => sum + row.timeSpentSeconds, 0);
  // A negative correction cannot be represented as a Jira worklog.
  if (!Number.isFinite(spentTime) || total > Math.round(spentTime * 3600)) {
    return { skipped: entries.length, unknown: 0 };
  }
  let skipped = entries.length - worklogs.length;
  let unknown = 0;
  const receivedIds = new Set();
  const path = `${base}/issue/${key}/worklog?adjustEstimate=leave${client.cloud ? '&notifyUsers=false' : ''}`;
  for (const body of worklogs) {
    try {
      const result = await client.post(path, body);
      if (typeof result?.id !== 'string' || !/^[1-9]\d{0,19}$/.test(result.id) || receivedIds.has(result.id) ||
          result.issueId !== issueId || result.timeSpentSeconds !== body.timeSpentSeconds ||
          !validJiraResolutionTimestamp(result.started) || !sameTimestampInstant(result.started, body.started)) {
        unknown++;
      }
      if (typeof result?.id === 'string' && /^[1-9]\d{0,19}$/.test(result.id)) receivedIds.add(result.id);
    } catch (error) {
      if (error?.status >= 400 && error.status < 500 && error.status !== 408) skipped++;
      else unknown++;
    }
  }
  return { skipped, unknown };
}

export async function assignJiraProjectCategory(credentials, projectKey, categoryName, request) {
  if (typeof projectKey !== 'string' || !/^[A-Z][A-Z0-9_]{0,99}$/i.test(projectKey)) throw new Error('Choose a Jira project');
  if (typeof categoryName !== 'string' || !categoryName.trim()) return 'skipped';
  const { cloud, get, put } = jiraApiClient(credentials, request);
  const base = `/rest/api/${cloud ? '3' : '2'}`;
  const path = `${base}/project/${encodeURIComponent(projectKey)}`;
  const matchesProject = project => typeof project?.key === 'string' &&
    project.key.toUpperCase() === projectKey.toUpperCase();
  let wanted;
  try {
    const categories = await get(`${base}/projectCategory`);
    if (!Array.isArray(categories)) return 'skipped';
    const matches = categories.filter(category => category?.name === categoryName);
    if (matches.length !== 1 || !/^[1-9]\d{0,15}$/.test(String(matches[0].id))) return 'skipped';
    wanted = Number(matches[0].id);
    if (!Number.isSafeInteger(wanted)) return 'skipped';
    const project = await get(path);
    if (!matchesProject(project)) return 'skipped';
    if (String(project.projectCategory?.id) === String(wanted)) return 'unchanged';
  } catch {
    return 'skipped';
  }
  try {
    await put(path, { categoryId: wanted });
  } catch (error) {
    return [400, 401, 403, 404].includes(error.status) ? 'skipped' : 'unknown';
  }
  try {
    const updated = await get(path);
    return matchesProject(updated) && String(updated.projectCategory?.id) === String(wanted) ? 'updated' : 'unknown';
  } catch {
    return 'unknown';
  }
}

export async function createJiraIssues(credentials, projectKey, issueTypeId, cards, request, subtaskTypeId,
  { releaseCandidates = [], getProjectCategory, readAttachment, attachmentSourceUrl } = {}) {
  if (typeof projectKey !== 'string' || !/^[A-Z][A-Z0-9_]{0,99}$/i.test(projectKey)) throw new Error('Choose a Jira project');
  if (typeof issueTypeId !== 'string' || !/^[1-9]\d{0,15}$/.test(issueTypeId)) throw new Error('Choose a Jira issue type');
  if (subtaskTypeId && (subtaskTypeId === issueTypeId || !/^[1-9]\d{0,15}$/.test(subtaskTypeId))) {
    throw new Error('Choose a Jira subtask type');
  }
  let hierarchy = planJiraSubtasks(cards, subtaskTypeId);
  const client = jiraApiClient(credentials, request);
  const { cloud, post } = client;
  if (hierarchy.parentOf.size) {
    const createTypes = await listCreateIssueTypes(credentials, projectKey, request, true);
    if (!createTypes.some(type => type.id === subtaskTypeId && type.subtask)) throw new Error('Choose a Jira subtask type');
    const children = new Set(hierarchy.parents.map(({ index }) => index));
    if (cloud && hierarchy.parents.some(({ parent }) => children.has(parent))) {
      const levels = await listJiraCloudCreateHierarchy(client, projectKey, createTypes);
      if (levels.some(type => type.id === issueTypeId && type.hierarchyLevel === 0) &&
          levels.some(type => type.id === subtaskTypeId && type.hierarchyLevel === -1)) {
        const parentFields = new Map();
        async function canSetParent(typeId) {
          if (!parentFields.has(typeId)) {
            const fields = await availableCreateFields(client, projectKey, typeId, new Set(['parent']));
            parentFields.set(typeId, fields.has('parent'));
          }
          return parentFields.get(typeId);
        }
        hierarchy = await planJiraCloudHierarchy(cards, hierarchy, levels, issueTypeId, subtaskTypeId, canSetParent);
      }
    }
  }
  const { parentOf, order } = hierarchy;
  let { skippedParents } = hierarchy;
  const base = `/rest/api/${cloud ? '3' : '2'}`;
  const requestedByType = new Map();
  const requests = cards.map(({ cardId, title, description, dueAt, startAt, labelNames, timetracking, environment, resolution, workflowStatus, assignee, reporter, fixVersions, sprint, storyPoints, customFieldValues = [] }, index) => {
    const typeId = hierarchy.types?.get(index) || (parentOf.has(index) ? subtaskTypeId : issueTypeId);
    if (!requestedByType.has(typeId)) requestedByType.set(typeId, new Set());
    const requested = requestedByType.get(typeId);
    const summary = typeof title === 'string' ? title.trim() : '';
    if (!summary) throw new Error('Each exported card needs a title');
    const fields = { project: { key: projectKey }, issuetype: { id: typeId }, summary };
    if (sprint?.id || sprint?.name) requested.add('sprint');
    if (typeof description === 'string' && description.trim()) requested.add('description');
    if (environment === null || (typeof environment === 'string' && environment.trim())) requested.add('environment');
    if (resolution === null || validJiraResolution(resolution)) requested.add('resolution');
    const people = { assignee, reporter };
    for (const field of peopleFields) {
      if ((field === 'assignee' && people[field] === null) || (typeof people[field] === 'string' && people[field])) {
        requested.add(field);
      }
    }
    const dueDate = exportDay(dueAt);
    if (dueDate) {
      fields.duedate = dueDate;
      requested.add('duedate');
    }
    const startDate = exportDay(startAt);
    if (startDate) requested.add('startDate');
    const points = typeof storyPoints === 'number' && Number.isFinite(storyPoints) && storyPoints >= 0 && storyPoints <= 1e12
      ? storyPoints : undefined;
    if (points !== undefined) requested.add('storyPoints');
    let skippedEstimates = 0;
    const estimates = {};
    for (const field of ['originalEstimate', 'remainingEstimate']) {
      const seconds = timetracking?.[field + 'Seconds'];
      if (seconds === undefined) continue;
      if (Number.isSafeInteger(seconds) && seconds >= 0 && seconds % 60 === 0) estimates[field] = `${seconds / 60}m`;
      else skippedEstimates += 1;
    }
    if (Object.keys(estimates).length) {
      fields.timetracking = estimates;
      requested.add('timetracking');
    }
    const names = [...new Set(labelNames || [])].filter(label => !fixVersions?.length ||
      typeof label !== 'string' || !label.toLowerCase().startsWith(optionLabels.fixVersions));
    if (fixVersions?.length) requested.add('fixVersions');
    const selectedOptions = {};
    for (const [field, prefix] of Object.entries({ priority: 'priority:', ...optionLabels })) {
      const entries = names.filter(label => typeof label === 'string' && label.toLowerCase().startsWith(prefix))
        .map(label => ({ label, name: label.slice(prefix.length).trim().toLowerCase() })).filter(entry => entry.name);
      if (entries.length) {
        selectedOptions[field] = entries;
        requested.add(field);
      }
    }
    if (names.some(validLabel)) requested.add('labels');
    if (customFieldValues.length) requested.add('customFieldValues');
    return { cardId, fields, typeId, startDate, selectedOptions, skippedEstimates, names, description, environment, resolution, workflowStatus, people, fixVersions, sprint, points, customFieldValues };
  });

  const { pendingArchives = new Map(), ...versionResult } =
    await createMissingJiraVersions(client, base, projectKey, releaseCandidates);
  const versionsWithUnconfirmedIssues = new Set();
  const availableByType = new Map();
  for (const [typeId, requested] of requestedByType) {
    availableByType.set(typeId, requested.size
      ? await availableCreateFields(client, projectKey, typeId, requested) : new Map());
  }
  const sourceLinks = attachmentSourceUrl ? sourceAttachmentLinkExporter(attachmentSourceUrl) : undefined;
  for (const { fields, typeId, description, environment } of requests) {
    for (const [field, value] of Object.entries({ description, environment })) {
      const available = availableByType.get(typeId);
      if (field === 'environment' && value === null && available.get(field)?.required === false) {
        fields[field] = null;
        continue;
      }
      if (typeof value !== 'string' || !value.trim() || !available.has(field)) continue;
      const text = field === 'description' && sourceLinks ? sourceLinks(value) : value;
      fields[field] = cloud ? jiraCloudDescription(text, null, { mediaReferencesAsText: true })
        : jiraDataCenterDescription(text, null, jiraWikiToMarkdown);
    }
  }
  let skippedDueDates = 0;
  let skippedStartDates = 0;
  let skippedLabels = 0;
  let skippedTimeEstimates = 0;
  let skippedWorkFields = 0;
  let skippedSprints = 0;
  let sprintCatalog;
  let skippedPeople = 0;
  let skippedComments = 0;
  let unknownComments = 0;
  let skippedAttachments = 0;
  let unknownAttachments = 0;
  let skippedWebLinks = 0;
  let unknownWebLinks = 0;
  let skippedWorklogs = 0;
  let unknownWorklogs = 0;
  // Service Management comments need an explicit customer/internal visibility policy.
  const commentProject = cards.some(card => card.comments?.length)
    ? await client.get(`${base}/project/${encodeURIComponent(projectKey)}`).catch(() => undefined) : undefined;
  const eligibleCommentProject = typeof commentProject?.key === 'string' && commentProject.key.toUpperCase() === projectKey.toUpperCase() &&
    ['software', 'business'].includes(commentProject.projectTypeKey);
  const peopleLookups = new Map();
  const omissions = () => ({
    ...(getProjectCategory ? { projectCategoryOutcome: 'skipped' } : {}),
    ...versionResult,
    ...(pendingArchives.size ? { skippedVersionStatuses: pendingArchives.size } : {}),
    ...(skippedWorkFields ? { skippedWorkFields } : {}),
    ...(skippedSprints ? { skippedSprints } : {}),
    ...(skippedPeople ? { skippedPeople } : {}),
    ...(skippedComments ? { skippedComments } : {}),
    ...(unknownComments ? { unknownComments } : {}),
    ...(skippedAttachments ? { skippedAttachments } : {}),
    ...(unknownAttachments ? { unknownAttachments } : {}),
    ...(skippedWebLinks ? { skippedWebLinks } : {}),
    ...(unknownWebLinks ? { unknownWebLinks } : {}),
    ...(skippedWorklogs ? { skippedWorklogs } : {}),
    ...(unknownWorklogs ? { unknownWorklogs } : {}),
    ...(skippedParents ? { skippedParents } : {}),
    ...(skippedDueDates ? { skippedDueDates } : {}),
    ...(skippedStartDates ? { skippedStartDates } : {}),
    ...(skippedLabels ? { skippedLabels } : {}),
    ...(skippedTimeEstimates ? { skippedTimeEstimates } : {}),
  });
  const created = [];
  const keysByIndex = new Map();
  const confirmedKeys = new Set();
  const confirmedIds = new Set();
  const confirmedAttachmentIds = new Set();
  for (const [position, index] of order.entries()) {
    const { cardId, fields, typeId, startDate, selectedOptions, skippedEstimates, names, description, environment, resolution, workflowStatus, people, fixVersions, sprint, points, customFieldValues } = requests[index];
    const remaining = requests.length - position - 1;
    const available = availableByType.get(typeId);
    if (parentOf.has(index)) fields.parent = { key: keysByIndex.get(parentOf.get(index)) };
    const startField = available.get('startDate');
    if (startDate && startField) fields[startField] = startDate;
    const pointField = available.get('storyPoints');
    if (points !== undefined && pointField) fields[pointField] = points;
    const skipDueDate = !available.has('duedate') && Boolean(fields.duedate);
    if (skipDueDate) delete fields.duedate;
    const wantsResolution = resolution === null || validJiraResolution(resolution);
    const resolutionOption = resolution === null && available.has('clearResolution') ? null
      : jiraResolutionOption(resolution, available.get('resolution'));
    if (resolutionOption !== undefined) fields.resolution = resolutionOption;
    const mappedLabels = new Set();
    for (const [field, entries] of Object.entries(selectedOptions)) {
      const ids = new Set();
      for (const { label, name } of entries) {
        const matches = matchingOptionIds(available.get(field), name);
        if (matches.length !== 1) continue;
        const [id] = matches;
        if (field === 'priority' && ids.size && !ids.has(id)) continue;
        ids.add(id);
        mappedLabels.add(label);
      }
      if (ids.size) {
        const values = [...ids].map(id => ({ id }));
        fields[field] = field === 'priority' ? values[0] : values;
      }
    }
    let skippedVersions = 0;
    if (fixVersions?.length) {
      const allowed = available.get('fixVersions') || [];
      const ids = new Set();
      for (const reference of fixVersions) {
        const matches = typeof reference === 'string' ? matchingOptionIds(allowed, reference.trim().toLowerCase())
          : allowed.filter(option => option?.archived !== true && option?.id === reference?.id &&
            typeof option?.id === 'string' && /^[1-9]\d{0,15}$/.test(option.id)).map(option => option.id);
        if (matches.length === 1) ids.add(matches[0]);
        else skippedVersions += 1;
      }
      if (ids.size) fields.fixVersions = [...ids].map(id => ({ id }));
    }
    const remainingLabels = names.filter(label => !mappedLabels.has(label));
    const validLabels = remainingLabels.filter(validLabel);
    if (validLabels.length && available.has('labels')) fields.labels = validLabels;
    const unavailableEstimates = available.has('timetracking') ? 0 : Object.keys(fields.timetracking || {}).length;
    if (unavailableEstimates) delete fields.timetracking;
    let omittedPeople = 0;
    for (const field of peopleFields) {
      if (!people[field] && !(field === 'assignee' && people[field] === null)) continue;
      const person = await jiraCreatePerson(client, base, projectKey, field, people[field], available.get(field), peopleLookups);
      if (person !== undefined) fields[field] = person;
      else omittedPeople += 1;
    }
    const sprintField = available.get('sprint');
    let selectedSprint;
    if (sprint && sprintField) {
      sprintCatalog ??= readJiraProjectSprints(client.get, projectKey).then(result => ({
        sprints: jiraSprintCatalog(result.jiraProjectSprints),
        complete: !result.jiraProjectSprintsUnavailable,
      })).catch(() => ({ sprints: new Map(), complete: false }));
      const { sprints, complete } = await sprintCatalog;
      const matches = [...sprints.values()].filter(option => option.state !== 'closed' &&
        (sprint.id ? sprint.id === option.id : complete && sprint.name === option.name));
      if (matches.length === 1) {
        selectedSprint = matches[0].id;
        fields[sprintField] = Number(selectedSprint);
      }
    }
    if (sprint && !selectedSprint) skippedSprints += 1;
    const assignments = jiraCustomFieldAssignments(customFieldValues, available.get('customFieldValues') || [], fields, cloud);
    for (const [id, value] of assignments) fields[id] = value;
    let result;
    try {
      result = await post(`${base}/issue`, { fields });
    } catch (error) {
      // A creation with an unconfirmed response might already exist.
      const status = Number.isSafeInteger(error?.status) ? error.status : 0;
      const outcome = status >= 400 && status < 500 && status !== 408 ? 'rejected' : 'unknown';
      return { created, stoppedAt: cardId, outcome, status, remaining, ...omissions() };
    }
    const key = result?.key;
    const issueId = result?.id == null ? undefined : String(result.id);
    if (typeof key !== 'string' || !/^[A-Z][A-Z0-9_]{0,99}-[1-9]\d*$/i.test(key) ||
        key.slice(0, key.lastIndexOf('-')).toUpperCase() !== projectKey.toUpperCase() ||
        confirmedKeys.has(key.toUpperCase()) || confirmedIds.has(issueId)) {
      return { created, stoppedAt: cardId, outcome: 'unknown', status: 0, remaining, ...omissions() };
    }
    created.push({ cardId, id: key });
    keysByIndex.set(index, key);
    confirmedKeys.add(key.toUpperCase());
    if (issueId !== undefined) confirmedIds.add(issueId);
    skippedWorkFields += customFieldValues.length - assignments.length;
    const fieldsToConfirm = assignments.map(([id]) => id);
    if (selectedSprint) fieldsToConfirm.push(sprintField);
    if (fields.priority) fieldsToConfirm.push('priority');
    if (fields.timetracking) fieldsToConfirm.push('timetracking');
    if (fields.duedate) fieldsToConfirm.push('duedate');
    if (fields.parent) fieldsToConfirm.push('parent');
    const peopleToConfirm = peopleFields.filter(field => Object.hasOwn(fields, field));
    fieldsToConfirm.push(...peopleToConfirm);
    if (fields.labels?.length) fieldsToConfirm.push('labels');
    const richFieldsToConfirm = ['description', 'environment'].filter(field => fields[field] !== undefined);
    let descriptionConfirmed = false;
    fieldsToConfirm.push(...richFieldsToConfirm);
    if (startDate && startField) fieldsToConfirm.push(startField);
    if (points !== undefined && pointField) fieldsToConfirm.push(pointField);
    const optionListsToConfirm = Object.keys(optionLabels).filter(field => fields[field]?.length);
    fieldsToConfirm.push(...optionListsToConfirm);
    if (fieldsToConfirm.length) {
      const saved = await client.get(`${base}/issue/${key}?fields=project,${fieldsToConfirm.join(',')}`).catch(() => undefined);
      const savedProjectKey = saved?.fields?.project?.key;
      const confirmed = typeof result.id === 'string' && saved?.id === result.id && saved.key === key &&
        typeof savedProjectKey === 'string' && savedProjectKey.toUpperCase() === projectKey.toUpperCase();
      skippedWorkFields += assignments.filter(([id, value, type]) => !confirmed || !sameJiraCustomFieldValue(saved.fields?.[id], value, type)).length;
      if (fields.priority && (!confirmed || saved.fields?.priority?.id !== fields.priority.id)) skippedWorkFields += 1;
      const personKey = cloud ? 'accountId' : 'name';
      for (const field of peopleToConfirm) {
        const expected = fields[field];
        const actual = saved?.fields?.[field];
        if (!confirmed || (expected === null ? actual !== null : actual?.[personKey] !== expected[personKey])) {
          skippedPeople += 1;
        }
      }
      if (fields.duedate && (!confirmed || saved.fields?.duedate !== fields.duedate)) skippedDueDates += 1;
      if (fields.parent) {
        const parentKey = saved?.fields?.parent?.key;
        if (!confirmed || typeof parentKey !== 'string' || parentKey.toUpperCase() !== fields.parent.key.toUpperCase()) {
          skippedParents += 1;
        }
      }
      if (startDate && startField && (!confirmed || saved.fields?.[startField] !== startDate)) skippedStartDates += 1;
      if (points !== undefined && pointField && (!confirmed || saved.fields?.[pointField] !== points)) {
        skippedWorkFields += 1;
      }
      for (const [field, minutes] of Object.entries(fields.timetracking || {})) {
        const seconds = Number(minutes.slice(0, -1)) * 60;
        if (!confirmed || saved.fields?.timetracking?.[field + 'Seconds'] !== seconds) skippedTimeEstimates += 1;
      }
      for (const field of richFieldsToConfirm) {
        const fieldConfirmed = confirmed && sameJiraRichText(saved.fields?.[field], fields[field], cloud, isDeepStrictEqual);
        if (!fieldConfirmed) skippedWorkFields += 1;
        if (field === 'description') descriptionConfirmed = fieldConfirmed;
      }
      if (fields.labels?.length) {
        const labels = confirmed ? saved.fields?.labels : undefined;
        const savedLabels = new Set(Array.isArray(labels) ? labels : []);
        skippedLabels += fields.labels.filter(label => !savedLabels.has(label)).length;
      }
      for (const field of optionListsToConfirm) {
        const selected = confirmed ? saved.fields?.[field] : undefined;
        const savedIds = new Set(Array.isArray(selected) ? selected.map(option => option?.id) : []);
        skippedWorkFields += fields[field].filter(option => !savedIds.has(option.id)).length;
      }
      if (selectedSprint && (!confirmed || jiraOpenSprintId(saved.fields, sprintField, (await sprintCatalog).sprints) !== selectedSprint)) {
        skippedSprints += 1;
      }
    }
    let attachmentLinks;
    if (readAttachment && cards[index].attachments?.length) {
      const files = await exportCardAttachments(cards[index], {
        readAttachment,
        send: (body, boundary) => client.uploadAttachment(`${base}/issue/${key}/attachments`, body, boundary),
        confirmed: (result, { fileName, size }) => {
          if (!Array.isArray(result) || result.length !== 1) return undefined;
          const file = result[0];
          const id = String(file?.id);
          if (!/^[1-9]\d{0,19}$/.test(id) || confirmedAttachmentIds.has(id) ||
              file.filename !== fileName || file.size !== size) return undefined;
          confirmedAttachmentIds.add(id);
          if (cloud) return `${credentials.url}${base}/attachment/content/${file.id}`;
          const name = encodeURIComponent(fileName).replace(/[()]/g, character => character === '(' ? '%28' : '%29');
          return `${credentials.url}/secure/attachment/${file.id}/${name}`;
        },
      });
      skippedAttachments += files.skipped;
      unknownAttachments += files.unknown;
      attachmentLinks = files.links;
      if (descriptionConfirmed && attachmentSourceUrl && attachmentLinks.size) {
        const rewrite = wekanAttachmentLinkExporter(attachmentSourceUrl, id => attachmentLinks.get(id));
        if (rewrite(description) !== description) skippedWorkFields += 1;
      }
    }
    const commentRecords = rewriteAttachmentComments(cards[index].comments || [], attachmentSourceUrl, attachmentLinks);
    const comments = await exportIssueComments(client, base, key, commentRecords, eligibleCommentProject);
    skippedComments += comments.skipped;
    unknownComments += comments.unknown;
    if (cards[index].jiraRemoteLinks?.length) {
      const links = await exportIssueWebLinks(client, base, key, cards[index].jiraRemoteLinks);
      skippedWebLinks += links.skipped;
      unknownWebLinks += links.unknown;
    }
    const { timeEntries, spentTime } = cards[index];
    if (timeEntries?.length) {
      if (typeof result.id === 'string' && /^[1-9]\d{0,19}$/.test(result.id)) {
        const worklogs = await exportIssueWorklogs(client, base, key, result.id, timeEntries, spentTime);
        skippedWorklogs += worklogs.skipped;
        unknownWorklogs += worklogs.unknown;
      } else skippedWorklogs += timeEntries.length;
    }
    let transitionedResolution = false;
    if (validJiraResolution(workflowStatus)) {
      // The issue already exists, so never retry its creation if the transition fails.
      const confirmed = await exportIssueStatus(client, base, projectKey, result, workflowStatus,
        wantsResolution ? resolution : undefined).catch(() => ({}));
      if (!confirmed.status) skippedWorkFields += 1;
      transitionedResolution = confirmed.resolution;
    }
    const archivesToConfirm = (fixVersions || []).filter(name => pendingArchives.has(name));
    if (archivesToConfirm.length) {
      const issue = await client.get(`${base}/issue/${key}?fields=project,fixVersions`).catch(() => undefined);
      const savedProjectKey = issue?.fields?.project?.key;
      const confirmed = issueId !== undefined && String(issue?.id) === issueId && issue?.key === key &&
        typeof savedProjectKey === 'string' && savedProjectKey.toUpperCase() === projectKey.toUpperCase();
      const savedVersions = confirmed && Array.isArray(issue.fields.fixVersions) ? issue.fields.fixVersions : [];
      const submittedIds = new Set((fields.fixVersions || []).map(version => version.id));
      const savedIds = new Set(savedVersions.map(version => version?.id));
      for (const name of archivesToConfirm) {
        const { id } = pendingArchives.get(name);
        if (!submittedIds.has(id) || !savedIds.has(id)) versionsWithUnconfirmedIssues.add(name);
      }
    }
    for (const [field, value] of Object.entries({ description, environment })) {
      const requested = (field === 'environment' && value === null) || (typeof value === 'string' && value.trim());
      if (requested && !Object.hasOwn(fields, field)) skippedWorkFields += 1;
    }
    if (resolutionOption !== undefined) {
      const issue = await client.get(`${base}/issue/${key}?fields=project,resolution`).catch(() => undefined);
      const savedProjectKey = issue?.fields?.project?.key;
      if (typeof result.id !== 'string' || issue?.id !== result.id || issue.key !== key ||
          typeof savedProjectKey !== 'string' || savedProjectKey.toUpperCase() !== projectKey.toUpperCase() ||
          (resolutionOption === null ? issue.fields?.resolution !== null
            : issue.fields?.resolution?.id !== resolutionOption.id)) skippedWorkFields += 1;
    } else if (wantsResolution && !transitionedResolution) skippedWorkFields += 1;
    if (points !== undefined && !pointField) skippedWorkFields += 1;
    skippedWorkFields += skippedVersions;
    skippedPeople += omittedPeople;
    if (skipDueDate) skippedDueDates += 1;
    if (startDate && !startField) skippedStartDates += 1;
    skippedLabels += remainingLabels.length - (fields.labels?.length || 0);
    skippedTimeEstimates += skippedEstimates + unavailableEstimates;
  }
  const dependencies = await exportIssueLinks(client, base, cards, created);
  if (await archiveCreatedJiraVersions(client, base, pendingArchives, versionsWithUnconfirmedIssues)) {
    versionResult.versionOutcomeUnknown = true;
  }
  const result = { created, remaining: 0, ...omissions(), ...dependencies };
  if (getProjectCategory) {
    // The exported issues already exist. Keep their receipts even if the
    // board cannot be re-read to check category access or the update fails.
    try {
      const name = await getProjectCategory();
      if (name) result.projectCategoryOutcome = await assignJiraProjectCategory(credentials, projectKey, name, request);
    } catch {
      // A failure before assigning the category leaves the issue receipts intact.
    }
  }
  return result;
}
