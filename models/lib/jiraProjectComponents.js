// Component names are WeKan labels. Keep assignment defaults as source metadata.
const JIRA_COMPONENT_ASSIGNEE_TYPES = ['PROJECT_DEFAULT', 'COMPONENT_LEAD', 'PROJECT_LEAD', 'UNASSIGNED'];
function jiraProjectComponents(records) {
  const components = new Map();
  if (!Array.isArray(records)) return components;
  for (const record of records) {
    const name = typeof record?.name === 'string' ? record.name.trim() : '';
    if (!name || components.has(name)) continue;
    components.set(name, jiraComponentMetadata(record) || {});
  }
  return components;
}

const JIRA_COMPONENT_ROLES = ['lead', 'assignee', 'realAssignee'];

function jiraComponentPeople(record) {
  return JIRA_COMPONENT_ROLES.flatMap(role => {
    const person = record?.[role];
    const accountId = typeof person?.accountId === 'string' ? person.accountId : '';
    const name = typeof person?.name === 'string' ? person.name : '';
    const key = accountId || name;
    return key && key.length <= 256 ? [[role, { ...(accountId ? { accountId } : { name }),
      ...(displayName(person.displayName) ? { displayName: displayName(person.displayName) } : {}) }]] : [];
  });
}

function mapJiraComponentPeople(record, members, source) {
  return Object.fromEntries(JIRA_COMPONENT_ROLES.flatMap(role => {
    const key = source === 'wekan' ? record?.[role + 'UserId'] : record?.[role]?.accountId || record?.[role]?.name;
    const userId = typeof key === 'string' && Object.hasOwn(members, key) ? members[key] : undefined;
    return typeof userId === 'string' && userId.length <= 256 ? [[role + 'UserId', userId]] : [];
  }));
}

function displayName(value) {
  return typeof value === 'string' ? value.trim().slice(0, 256) : '';
}

function jiraComponentMetadata(record) {
  if (!record || typeof record !== 'object' || Array.isArray(record)) return undefined;
  const id = typeof record.id === 'string' || Number.isSafeInteger(record.id) ? String(record.id) : '';
  const description = typeof record.description === 'string' ? record.description.slice(0, 4000) : '';
  // Keep the text Jira exposes to users without retaining the account object.
  const leadDisplayName = displayName(record.lead?.displayName) || displayName(record.leadDisplayName);
  const assigneeDisplayName = displayName(record.assignee?.displayName) || displayName(record.assigneeDisplayName);
  const realAssigneeDisplayName = displayName(record.realAssignee?.displayName) || displayName(record.realAssigneeDisplayName);
  const metadata = { ...(/^[1-9]\d{0,15}$/.test(id) ? { id } : {}),
    ...(description ? { description } : {}),
    ...(leadDisplayName ? { leadDisplayName } : {}),
    ...(assigneeDisplayName ? { assigneeDisplayName } : {}),
    ...(realAssigneeDisplayName ? { realAssigneeDisplayName } : {}),
    ...(JIRA_COMPONENT_ASSIGNEE_TYPES.includes(record.assigneeType) ? { assigneeType: record.assigneeType } : {}),
    ...(JIRA_COMPONENT_ASSIGNEE_TYPES.includes(record.realAssigneeType) ? { realAssigneeType: record.realAssigneeType } : {}),
    ...(typeof record.isAssigneeTypeValid === 'boolean' ? { isAssigneeTypeValid: record.isAssigneeTypeValid } : {}),
  };
  return Object.keys(metadata).length ? metadata : undefined;
}

module.exports = { JIRA_COMPONENT_ROLES, jiraComponentPeople, mapJiraComponentPeople, jiraProjectComponents, jiraComponentMetadata, JIRA_COMPONENT_ASSIGNEE_TYPES };
