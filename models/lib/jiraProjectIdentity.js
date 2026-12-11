'use strict';

const MAX_JIRA_PROJECT_ISSUE_TYPES = 1000;
const MAX_JIRA_PROJECT_KEYS = 1000;
const validJiraProjectKey = key => typeof key === 'string' && /^[A-Z][A-Z0-9_]{0,99}$/i.test(key);

function jiraProjectIssueTypes(value) {
  if (!Array.isArray(value) || value.length > MAX_JIRA_PROJECT_ISSUE_TYPES) return undefined;
  const types = new Map();
  for (const row of value) {
    const id = typeof row?.id === 'number' && Number.isSafeInteger(row.id) ? String(row.id) : row?.id;
    const name = typeof row?.name === 'string' ? row.name.trim() : '';
    if (typeof id !== 'string' || !/^[1-9]\d{0,15}$/.test(id) || types.has(id) ||
        !name || name.length > 256 || /[\x00-\x1f\x7f]/.test(name)) continue;
    const { description, subtask, hierarchyLevel } = row;
    types.set(id, { id, name,
      ...(typeof description === 'string' && description.length <= 4000 &&
        !/[\x00-\x08\x0b\x0c\x0e-\x1f\x7f]/.test(description) ? { description } : {}),
      ...(typeof subtask === 'boolean' ? { subtask } : {}),
      ...(Number.isSafeInteger(hierarchyLevel) && hierarchyLevel >= -1 ? { hierarchyLevel } : {}),
    });
  }
  return [...types.values()];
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
  const issueTypes = jiraProjectIssueTypes(project.issueTypes);
  if (issueTypes) identity.issueTypes = issueTypes;
  return identity;
}

module.exports = { jiraProjectIdentity };
