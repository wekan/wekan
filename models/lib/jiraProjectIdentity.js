'use strict';

const { validJiraResolutionTimestamp } = require('./jiraSyncTextFields');

const MAX_JIRA_PROJECT_ISSUE_TYPES = 1000;
const MAX_JIRA_PROJECT_KEYS = 1000;
const validJiraProjectKey = key => typeof key === 'string' && /^[A-Z][A-Z0-9_]{0,99}$/i.test(key);

const validJiraNumericId = value => typeof value === 'string' && /^[1-9]\d{0,15}$/.test(value);

function jiraIssueTypeScheme(value) {
  const name = typeof value?.name === 'string' ? value.name.trim() : '';
  if (!validJiraNumericId(value?.id) || !name || name.length > 256 || /[\x00-\x1f\x7f]/.test(name)) {
    return undefined;
  }
  const { id, description, defaultIssueTypeId, isDefault, issueTypeIds } = value;
  const validMembership = Array.isArray(issueTypeIds) && issueTypeIds.length <= MAX_JIRA_PROJECT_ISSUE_TYPES &&
    issueTypeIds.every(validJiraNumericId) && new Set(issueTypeIds).size === issueTypeIds.length;
  return { id, name,
    ...(typeof description === 'string' && description.length <= 4000 &&
      !/[\x00-\x08\x0b\x0c\x0e-\x1f\x7f]/.test(description) ? { description } : {}),
    ...(validJiraNumericId(defaultIssueTypeId) ? { defaultIssueTypeId } : {}),
    ...(typeof isDefault === 'boolean' ? { isDefault } : {}),
    ...(validMembership ? { issueTypeIds: [...issueTypeIds] } : {}),
  };
}

const jiraScreenId = value => {
  const id = Number.isSafeInteger(value) ? String(value) : value;
  return validJiraNumericId(id) ? id : undefined;
};

function jiraScreenRecord(value) {
  const id = jiraScreenId(value?.id);
  const name = typeof value?.name === 'string' ? value.name.trim() : '';
  if (!id || !name || name.length > 256 || /[\x00-\x1f\x7f]/.test(name)) return undefined;
  const { description } = value;
  return { id, name, ...(typeof description === 'string' && description.length <= 4000 &&
    !/[\x00-\x08\x0b\x0c\x0e-\x1f\x7f]/.test(description) ? { description } : {}) };
}

const validJiraFeatureKey = value => typeof value === 'string' && /^[a-z0-9._:-]{1,128}$/i.test(value);

function jiraProjectFeatures(value) {
  return jiraScreenRecords(value, row => {
    const { id, description, state, prerequisites, toggleLocked } = row || {};
    const name = typeof row?.name === 'string' ? row.name.trim() : '';
    if (!validJiraFeatureKey(id) || !name || name.length > 256 || /[\x00-\x1f\x7f]/.test(name) ||
        typeof state !== 'string' || !/^[A-Z][A-Z0-9_]{0,31}$/.test(state)) return undefined;
    return { id, name, state,
      ...(typeof description === 'string' && description.length <= 4000 &&
        !/[\x00-\x08\x0b\x0c\x0e-\x1f\x7f]/.test(description) ? { description } : {}),
      ...(typeof toggleLocked === 'boolean' ? { toggleLocked } : {}),
      ...(Array.isArray(prerequisites) && prerequisites.length <= 1000 && prerequisites.every(validJiraFeatureKey)
        ? { prerequisites: [...new Set(prerequisites)] } : {}),
    };
  });
}

function jiraProjectAvatars(value) {
  function normalize(rows, system) {
    return jiraScreenRecords(rows, row => {
      const id = jiraScreenId(row?.id);
      if (!id || (typeof row.isSystemAvatar === 'boolean' && row.isSystemAvatar !== system)) return undefined;
      const isSelected = row.isSelected ?? row.selected;
      return { id,
        ...(typeof isSelected === 'boolean' ? { isSelected } : {}),
        ...(typeof row.isDeletable === 'boolean' ? { isDeletable: row.isDeletable } : {}),
      };
    });
  }
  const system = normalize(value?.system, true);
  const custom = normalize(value?.custom, false);
  if ((!system && !custom) || (value?.system !== undefined && !system) ||
      (value?.custom !== undefined && !custom)) return undefined;
  const avatars = [...(system || []), ...(custom || [])];
  if (avatars.length > MAX_JIRA_PROJECT_ISSUE_TYPES) return undefined;
  if (new Set(avatars.map(avatar => avatar.id)).size !== avatars.length ||
      avatars.filter(avatar => avatar.isSelected).length > 1) return undefined;
  return { ...(system ? { system } : {}), ...(custom ? { custom } : {}) };
}

function jiraIssueSecurityScheme(value) {
  const scheme = jiraScreenRecord(value);
  if (!scheme) return undefined;
  const levels = jiraScreenRecords(value.levels, jiraScreenRecord);
  const defaultLevelId = jiraScreenId(value.defaultLevelId);
  return { ...scheme,
    ...(levels ? { levels } : {}),
    ...(defaultLevelId ? { defaultLevelId } : {}),
  };
}

function jiraPermissionScheme(value) {
  const scheme = jiraScreenRecord(value);
  if (!scheme) return undefined;
  const grants = jiraScreenRecords(value.grants, row => {
    const id = jiraScreenId(row?.id);
    const permission = row?.permission;
    const holderType = row?.holderType;
    if (!id || typeof permission !== 'string' || !/^[a-z][a-z0-9_]{0,127}$/i.test(permission) ||
        typeof holderType !== 'string' || !/^[a-z][a-z0-9_-]{0,63}$/i.test(holderType)) return undefined;
    return { id, permission, holderType };
  });
  return grants ? { ...scheme, grants } : scheme;
}

function jiraNotificationScheme(value) {
  const scheme = jiraScreenRecord(value);
  if (!scheme) return undefined;
  const events = jiraScreenRecords(value.events, row => {
    const event = jiraScreenRecord(row);
    if (!event) return undefined;
    if (Array.isArray(row.recipientTypes)) {
      event.recipientTypes = [...new Set(row.recipientTypes.filter(type =>
        typeof type === 'string' && /^[a-z][a-z0-9_-]{0,63}$/i.test(type)))].slice(0, 100);
    }
    return event;
  });
  return events ? { ...scheme, events } : scheme;
}

function jiraFieldParameters(value) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return undefined;
  const { description, isRequired, rendererType } = value;
  return {
    ...(typeof description === 'string' && description.length <= 4000 &&
      !/[\x00-\x08\x0b\x0c\x0e-\x1f\x7f]/.test(description) ? { description } : {}),
    ...(typeof isRequired === 'boolean' ? { isRequired } : {}),
    ...(typeof rendererType === 'string' && /^[a-z0-9._:-]{1,128}$/i.test(rendererType) ? { rendererType } : {}),
  };
}

function jiraFieldSchemeField(value) {
  const { fieldId, allowedOperations, restrictedToWorkTypes, workTypeParameters } = value || {};
  if (typeof fieldId !== 'string' || !/^[a-z0-9._:-]{1,128}$/i.test(fieldId)) return undefined;
  const field = { id: fieldId };
  if (Array.isArray(allowedOperations) && allowedOperations.length <= 64 &&
      allowedOperations.every(operation => typeof operation === 'string' && /^[A-Z][A-Z0-9_]{0,63}$/.test(operation))) {
    field.allowedOperations = [...new Set(allowedOperations)];
  }
  if (restrictedToWorkTypes !== undefined) {
    if (!Array.isArray(restrictedToWorkTypes) || restrictedToWorkTypes.length > MAX_JIRA_PROJECT_ISSUE_TYPES) return undefined;
    const ids = restrictedToWorkTypes.map(jiraScreenId);
    if (ids.some(id => !id) || new Set(ids).size !== ids.length) return undefined;
    field.restrictedToWorkTypes = ids;
  }
  const parameters = jiraFieldParameters(value.parameters);
  if (parameters) field.parameters = parameters;
  if (workTypeParameters !== undefined) {
    const overrides = jiraScreenRecords(workTypeParameters, row => {
      const id = jiraScreenId(row?.workTypeId);
      return id ? { id, ...jiraFieldParameters(row) } : undefined;
    });
    if (!overrides) return undefined;
    field.workTypeParameters = overrides.map(({ id, ...settings }) => ({ workTypeId: id, ...settings }));
  }
  return field;
}

function jiraFieldScheme(value) {
  const scheme = jiraScreenRecord(value);
  if (!scheme) return undefined;
  const { fieldsCount, isDefault } = value;
  if (Number.isSafeInteger(fieldsCount) && fieldsCount >= 0) scheme.fieldsCount = fieldsCount;
  if (typeof isDefault === 'boolean') scheme.isDefault = isDefault;
  const fields = jiraScreenRecords(value.fields, row => jiraFieldSchemeField({ ...row, fieldId: row?.id }));
  if (fields && (scheme.fieldsCount === undefined || fields.length === scheme.fieldsCount)) scheme.fields = fields;
  return scheme;
}

function jiraLegacyFieldConfiguration(value) {
  const scheme = value?.isDefault === true && value.id === undefined ? { isDefault: true } : jiraScreenRecord(value);
  if (!scheme) return undefined;
  const mappings = jiraScreenRecords(value.issueTypeMappings, row => {
    const id = row?.issueTypeId === 'default' ? 'default' : jiraScreenId(row?.issueTypeId);
    const fieldConfigurationId = jiraScreenId(row?.fieldConfigurationId);
    return id && fieldConfigurationId ? { id, fieldConfigurationId } : undefined;
  });
  if (!mappings) return scheme;
  scheme.issueTypeMappings = mappings.map(({ id, fieldConfigurationId }) => ({ issueTypeId: id, fieldConfigurationId }));
  const mappedIds = new Set(mappings.map(row => row.fieldConfigurationId));
  const configurations = jiraScreenRecords(value.configurations, row => {
    const id = jiraScreenId(row?.id);
    if (!mappedIds.has(id)) return undefined;
    const fields = jiraScreenRecords(row.fields, field => {
      if (typeof field?.id !== 'string' || !/^[a-z0-9._:-]{1,128}$/i.test(field.id)) return undefined;
      const parameters = jiraFieldParameters({ ...field, rendererType: field.renderer });
      const { rendererType, ...settings } = parameters;
      return { id: field.id, ...settings, ...(rendererType ? { renderer: rendererType } : {}),
        ...(typeof field.isHidden === 'boolean' ? { isHidden: field.isHidden } : {}) };
    });
    return fields ? { id, fields } : undefined;
  });
  if (configurations && configurations.reduce((count, row) => count + row.fields.length, 0) <= MAX_JIRA_PROJECT_ISSUE_TYPES) {
    scheme.configurations = configurations;
  }
  return scheme;
}

function jiraScreenRecords(rows, normalize) {
  if (!Array.isArray(rows) || rows.length > MAX_JIRA_PROJECT_ISSUE_TYPES) return undefined;
  const records = rows.map(normalize);
  if (records.some(row => !row) || new Set(records.map(row => row.id)).size !== records.length) return undefined;
  return records;
}

function jiraScreenSchemeDetails(rows, ids) {
  return jiraScreenRecords(rows, source => {
    const record = jiraScreenRecord(source);
    if (!record || !ids.has(record.id)) return undefined;
    const screens = Object.fromEntries(['default', 'create', 'edit', 'view'].flatMap(operation => {
      const id = jiraScreenId(source.screens?.[operation]);
      return id ? [[operation, id]] : [];
    }));
    return screens.default ? { ...record, screens } : undefined;
  });
}

function jiraScreenTabDetails(rows) {
  return jiraScreenRecords(rows, source => {
    const tab = jiraScreenRecord(source);
    if (!tab) return undefined;
    const fields = jiraScreenRecords(source.fields, field => {
      const name = typeof field?.name === 'string' ? field.name.trim() : '';
      return typeof field?.id === 'string' && /^[A-Za-z][A-Za-z0-9_]{0,127}$/.test(field.id) &&
        name && name.length <= 256 && !/[\x00-\x1f\x7f]/.test(name) ? { id: field.id, name } : undefined;
    });
    return fields ? { ...tab, fields } : tab;
  });
}

function jiraIssueTypeScreenScheme(value) {
  const scheme = jiraIssueTypeScheme(value && { id: value.id, name: value.name, description: value.description });
  if (!scheme) return undefined;
  const mappings = value.issueTypeMappings;
  const validMappings = Array.isArray(mappings) && mappings.length <= MAX_JIRA_PROJECT_ISSUE_TYPES &&
    mappings.every(row => (row?.issueTypeId === 'default' || validJiraNumericId(row?.issueTypeId)) &&
      validJiraNumericId(row.screenSchemeId)) && new Set(mappings.map(row => row.issueTypeId)).size === mappings.length;
  if (!validMappings) return scheme;
  const issueTypeMappings = mappings.map(({ issueTypeId, screenSchemeId }) => ({ issueTypeId, screenSchemeId }));
  const screenSchemes = jiraScreenSchemeDetails(value.screenSchemes, new Set(issueTypeMappings.map(row => row.screenSchemeId)));
  const screenIds = new Set((screenSchemes || []).flatMap(row => Object.values(row.screens)));
  const screens = jiraScreenRecords(value.screens, source => {
    const screen = jiraScreenRecord(source);
    if (!screen || !screenIds.has(screen.id)) return undefined;
    const tabs = jiraScreenTabDetails(source.tabs);
    return tabs ? { ...screen, tabs } : screen;
  });
  return { ...scheme, issueTypeMappings, ...(screenSchemes ? { screenSchemes } : {}), ...(screens ? { screens } : {}) };
}

function jiraWorkflowScheme(value) {
  const validName = text => typeof text === 'string' && text.trim() && text.length <= 256 && !/[\x00-\x1f\x7f]/.test(text);
  if (!validName(value?.name) || value.draft === true) return undefined;
  const { description, defaultWorkflow, issueTypeMappings } = value;
  const id = Number.isSafeInteger(value.id) ? String(value.id) : value.id;
  const pairs = Array.isArray(issueTypeMappings) ? issueTypeMappings : issueTypeMappings &&
    typeof issueTypeMappings === 'object'
    ? Object.entries(issueTypeMappings).map(([issueTypeId, workflow]) => ({ issueTypeId, workflow })) : undefined;
  const validMappings = pairs && pairs.length <= MAX_JIRA_PROJECT_ISSUE_TYPES &&
    pairs.every(pair => validJiraNumericId(pair?.issueTypeId) && validName(pair.workflow)) &&
    new Set(pairs.map(pair => pair.issueTypeId)).size === pairs.length;
  return { name: value.name.trim(),
    ...(validJiraNumericId(id) ? { id } : {}),
    ...(typeof description === 'string' && description.length <= 4000 &&
      !/[\x00-\x08\x0b\x0c\x0e-\x1f\x7f]/.test(description) ? { description } : {}),
    ...(validName(defaultWorkflow) ? { defaultWorkflow: defaultWorkflow.trim() } : {}),
    ...(validMappings ? { issueTypeMappings: pairs.map(({ issueTypeId, workflow }) => ({
      issueTypeId, workflow: workflow.trim(),
    })) } : {}),
  };
}

function jiraProjectPriorities(value) {
  if (!Array.isArray(value) || value.length > MAX_JIRA_PROJECT_ISSUE_TYPES) return undefined;
  const rows = new Map();
  for (const row of value) {
    const id = Number.isSafeInteger(row?.id) ? String(row.id) : row?.id;
    if (!validJiraNumericId(id) || rows.has(id)) return undefined;
    const { name, description, statusColor, isDefault } = row;
    rows.set(id, { id,
      ...(typeof name === 'string' && name.trim() && name.length <= 256 && !/[\x00-\x1f\x7f]/.test(name)
        ? { name: name.trim() } : {}),
      ...(typeof description === 'string' && description.length <= 4000 &&
        !/[\x00-\x08\x0b\x0c\x0e-\x1f\x7f]/.test(description) ? { description } : {}),
      ...(typeof statusColor === 'string' && /^#[0-9a-f]{6}$/i.test(statusColor) ? { statusColor } : {}),
      ...(typeof isDefault === 'boolean' ? { isDefault } : {}),
    });
  }
  return [...rows.values()];
}

function jiraProjectIssueTypes(value) {
  if (!Array.isArray(value) || value.length > MAX_JIRA_PROJECT_ISSUE_TYPES) return undefined;
  const types = new Map();
  for (const row of value) {
    const id = typeof row?.id === 'number' && Number.isSafeInteger(row.id) ? String(row.id) : row?.id;
    const name = typeof row?.name === 'string' ? row.name.trim() : '';
    if (!validJiraNumericId(id) || types.has(id) ||
        !name || name.length > 256 || /[\x00-\x1f\x7f]/.test(name)) continue;
    const { description, subtask, hierarchyLevel, entityId, scope } = row;
    const avatarId = jiraScreenId(row.avatarId);
    const scopedId = scope?.project?.id;
    const projectId = Number.isSafeInteger(scopedId) ? String(scopedId) : scopedId;
    types.set(id, { id, name,
      ...(typeof description === 'string' && description.length <= 4000 &&
        !/[\x00-\x08\x0b\x0c\x0e-\x1f\x7f]/.test(description) ? { description } : {}),
      ...(typeof subtask === 'boolean' ? { subtask } : {}),
      ...(avatarId ? { avatarId } : {}),
      ...(typeof entityId === 'string' && /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(entityId)
        ? { entityId } : {}),
      ...(scope?.type === 'PROJECT' && validJiraNumericId(projectId)
        ? { scope: { type: 'PROJECT', project: { id: projectId } } } : {}),
      ...(Number.isSafeInteger(hierarchyLevel) && hierarchyLevel >= -1 ? { hierarchyLevel } : {}),
    });
  }
  return [...types.values()];
}

function jiraProjectHierarchy(value) {
  if (!Array.isArray(value) || !value.length || value.length > MAX_JIRA_PROJECT_ISSUE_TYPES) return undefined;
  const levels = new Map();
  const ids = new Set();
  for (const row of value) {
    const { level } = row || {};
    const name = typeof row?.name === 'string' ? row.name.trim() : '';
    if (!Number.isSafeInteger(level) || level < -1 || levels.has(level) ||
        !name || name.length > 256 || /[\x00-\x1f\x7f]/.test(name) ||
        !Array.isArray(row.issueTypes) || ids.size + row.issueTypes.length > MAX_JIRA_PROJECT_ISSUE_TYPES) return undefined;
    const types = jiraProjectIssueTypes(row.issueTypes);
    if (types.length !== row.issueTypes.length || types.some(type => ids.has(type.id))) return undefined;
    for (const type of types) ids.add(type.id);
    levels.set(level, { level, name, issueTypes: types.map(({ id, name, entityId, avatarId }) =>
      ({ id, name, ...(entityId ? { entityId } : {}), ...(avatarId ? { avatarId } : {}) })) });
  }
  return [...levels.values()];
}

function jiraRoleUrlId(href, identity) {
  if (typeof href !== 'string' || href.length > 2048 || /[\s\x00-\x1f\x7f\\]/.test(href)) return undefined;
  try {
    const url = new URL(href, 'https://jira.invalid');
    const match = /\/rest\/api\/[23]\/project\/([A-Z0-9_]+)\/role\/([1-9]\d{0,15})$/i.exec(url.pathname);
    if (!match || !['http:', 'https:'].includes(url.protocol) || url.username || url.password || url.search || url.hash ||
        ![identity.key.toUpperCase(), identity.id].includes(match[1].toUpperCase())) return undefined;
    return match[2];
  } catch {
    return undefined;
  }
}

function jiraProjectRoles(value, identity) {
  if (!value || typeof value !== 'object') return undefined;
  const source = Array.isArray(value) ? value : Object.entries(value);
  if (source.length > 1000) return undefined;
  const rows = Array.isArray(value) ? source : source.map(([name, href]) => ({ name, id: jiraRoleUrlId(href, identity) }));
  const roles = new Map();
  for (const row of rows) {
    const id = Number.isSafeInteger(row?.id) ? String(row.id) : row?.id;
    const name = typeof row?.name === 'string' ? row.name.trim() : '';
    if (!validJiraNumericId(id) || roles.has(id) || !name || name.length > 256 || /[\x00-\x1f\x7f]/.test(name) ||
        (row.self !== undefined && jiraRoleUrlId(row.self, identity) !== id)) continue;
    const { description, type, admin, default: isDefault, roleConfigurable, translatedName } = row;
    roles.set(id, { id, name,
      ...(typeof description === 'string' && description.length <= 4000 &&
        !/[\x00-\x08\x0b\x0c\x0e-\x1f\x7f]/.test(description) ? { description } : {}),
      ...(typeof translatedName === 'string' && translatedName.trim() && translatedName.length <= 256 &&
        !/[\x00-\x1f\x7f]/.test(translatedName) ? { translatedName: translatedName.trim() } : {}),
      ...(typeof type === 'string' && /^[A-Z][A-Z0-9_]{0,31}$/.test(type) ? { type } : {}),
      ...(typeof admin === 'boolean' ? { admin } : {}),
      ...(typeof isDefault === 'boolean' ? { default: isDefault } : {}),
      ...(typeof roleConfigurable === 'boolean' ? { roleConfigurable } : {}),
    });
  }
  return [...roles.values()];
}

function jiraClassificationLevel(value) {
  const name = typeof value?.name === 'string' ? value.name.trim() : '';
  const id = value?.id;
  if (typeof id !== 'string' || !/^ari:cloud:platform::classification-tag\/[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(id) ||
      !name || name.length > 256 || /[\x00-\x1f\x7f]/.test(name)) return undefined;
  const level = { id, name };
  if (Number.isSafeInteger(value.rank) && value.rank >= 0) level.rank = value.rank;
  for (const key of ['status', 'color']) {
    if (typeof value[key] === 'string' && /^[a-z][a-z0-9_-]{0,31}$/i.test(value[key])) level[key] = value[key];
  }
  for (const key of ['description', 'guideline']) {
    if (typeof value[key] === 'string' && value[key].length <= 4000 &&
        !/[\x00-\x08\x0b\x0c\x0e-\x1f\x7f]/.test(value[key])) level[key] = value[key];
  }
  const adf = value.guidelineADF;
  if (typeof adf === 'string' && adf.length <= 4000) {
    try {
      const doc = JSON.parse(adf);
      if (doc?.version === 1 && doc.type === 'doc' && Array.isArray(doc.content)) level.guidelineADF = adf;
    } catch {
      // A malformed rich-text guideline does not invalidate the classification.
    }
  }
  return level;
}

function jiraProjectClassification(value) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return undefined;
  const classification = {};
  const levels = jiraScreenRecords(value.classificationLevels, jiraClassificationLevel);
  if (levels) classification.classificationLevels = levels;
  for (const key of ['defaultClassificationLevel', 'organizationClassificationLevel']) {
    const level = jiraClassificationLevel(value[key]);
    if (level) classification[key] = level;
  }
  if (typeof value.containerOverride === 'string' && /^[A-Z][A-Z0-9_]{0,31}$/.test(value.containerOverride)) {
    classification.containerOverride = value.containerOverride;
  }
  return Object.keys(classification).length ? classification : undefined;
}

function jiraProjectIdentity(project) {
  const key = project?.key;
  if (!validJiraProjectKey(key)) return undefined;
  const identity = { key };
  const projectKeys = project.projectKeys ?? project.previousKeys;
  if (Array.isArray(projectKeys) && projectKeys.length <= MAX_JIRA_PROJECT_KEYS) {
    const current = key.toUpperCase();
    const previousKeys = [...new Set(projectKeys.filter(validJiraProjectKey).map(value => value.toUpperCase()))]
      .filter(value => value !== current);
    identity.previousKeys = previousKeys;
  }
  const id = typeof project.id === 'number' && Number.isSafeInteger(project.id) ? String(project.id) : project.id;
  if (typeof id === 'string' && /^[1-9]\d{0,15}$/.test(id)) identity.id = id;
  if (typeof project.projectTypeKey === 'string' && /^[a-z][a-z0-9_-]{0,63}$/.test(project.projectTypeKey)) {
    identity.projectTypeKey = project.projectTypeKey;
  }
  const name = typeof project.name === 'string' ? project.name.trim() : '';
  if (name && name.length <= 256 && !/[\x00-\x1f\x7f]/.test(name)) identity.name = name;
  if (typeof project.style === 'string' && /^[A-Z][A-Z0-9_]{0,31}$/.test(project.style)) identity.style = project.style;
  for (const field of ['isPrivate', 'archived', 'deleted']) {
    if (typeof project[field] === 'boolean') identity[field] = project[field];
  }
  for (const field of ['archivedDate', 'deletedDate', 'retentionTillDate']) {
    const active = field === 'archivedDate' ? identity.archived : identity.deleted;
    if (active && validJiraResolutionTimestamp(project[field])) identity[field] = project[field];
  }
  if (typeof project.simplified === 'boolean') identity.simplified = project.simplified;
  if (['PROJECT_LEAD', 'UNASSIGNED'].includes(project.assigneeType)) identity.assigneeType = project.assigneeType;
  const rawLead = project.lead?.displayName ?? project.leadDisplayName;
  const lead = typeof rawLead === 'string' ? rawLead.trim() : '';
  if (project.lead !== null && lead && lead.length <= 256 && !/[\x00-\x1f\x7f]/.test(lead)) identity.leadDisplayName = lead;
  const url = project.url;
  if (typeof url === 'string' && url.length <= 2048 && /^https?:\/\//i.test(url) && !/[\s\x00-\x1f\x7f\\]/.test(url)) {
    try {
      const parsed = new URL(url);
      if (!parsed.username && !parsed.password) identity.url = url;
    } catch {
      // Ignore malformed homepages from source files.
    }
  }
  const { totalIssueCount, lastIssueUpdateTime } = project.insight || {};
  const insight = {};
  if (Number.isSafeInteger(totalIssueCount) && totalIssueCount >= 0) insight.totalIssueCount = totalIssueCount;
  if (validJiraResolutionTimestamp(lastIssueUpdateTime)) {
    insight.lastIssueUpdateTime = lastIssueUpdateTime;
  }
  if (Object.keys(insight).length) identity.insight = insight;
  const avatars = jiraProjectAvatars(project.avatars);
  if (avatars) identity.avatars = avatars;
  const features = jiraProjectFeatures(project.features);
  if (features) identity.features = features;
  const hierarchy = jiraProjectHierarchy(project.hierarchy);
  if (hierarchy) identity.hierarchy = hierarchy;
  const issueTypes = jiraProjectIssueTypes(project.issueTypes);
  if (issueTypes) identity.issueTypes = issueTypes;
  const scheme = jiraIssueTypeScheme(project.issueTypeScheme);
  if (scheme) identity.issueTypeScheme = scheme;
  const screenScheme = jiraIssueTypeScreenScheme(project.issueTypeScreenScheme);
  if (screenScheme) identity.issueTypeScreenScheme = screenScheme;
  const fieldScheme = jiraFieldScheme(project.fieldScheme);
  if (fieldScheme) identity.fieldScheme = fieldScheme;
  const fieldConfigurationScheme = jiraLegacyFieldConfiguration(project.fieldConfigurationScheme);
  if (fieldConfigurationScheme) identity.fieldConfigurationScheme = fieldConfigurationScheme;
  const priorities = jiraProjectPriorities(project.priorities);
  if (priorities) identity.priorities = priorities;
  if (validJiraNumericId(project.prioritySchemeId)) identity.prioritySchemeId = project.prioritySchemeId;
  const schemeName = project.priorityCatalogName;
  if (typeof schemeName === 'string' && schemeName.trim() && schemeName.length <= 256 &&
      !/[\x00-\x1f\x7f]/.test(schemeName)) identity.priorityCatalogName = schemeName.trim();
  const workflow = jiraWorkflowScheme(project.workflowScheme);
  if (workflow) identity.workflowScheme = workflow;
  const security = jiraIssueSecurityScheme(project.issueSecurityScheme);
  if (security) identity.issueSecurityScheme = security;
  const permissions = jiraPermissionScheme(project.permissionScheme);
  if (permissions) identity.permissionScheme = permissions;
  const notifications = jiraNotificationScheme(project.notificationScheme);
  if (notifications) identity.notificationScheme = notifications;
  const classification = jiraProjectClassification(project.classification);
  if (classification) identity.classification = classification;
  const roles = jiraProjectRoles(project.roles, identity);
  if (roles) identity.roles = roles;
  return identity;
}

module.exports = { jiraProjectIdentity, jiraProjectAvatars, jiraProjectClassification, jiraIssueSecurityScheme, jiraProjectFeatures, jiraProjectHierarchy, jiraPermissionScheme, jiraNotificationScheme, jiraLegacyFieldConfiguration, jiraFieldScheme, jiraFieldSchemeField, jiraProjectRoles, jiraIssueTypeScheme, jiraIssueTypeScreenScheme, jiraScreenId, jiraScreenSchemeDetails, jiraScreenRecord, jiraScreenTabDetails, jiraWorkflowScheme, jiraProjectPriorities };
