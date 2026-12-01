// Component names are WeKan labels. Keep assignment defaults as source metadata.
const JIRA_COMPONENT_ASSIGNEE_TYPES = ['PROJECT_DEFAULT', 'COMPONENT_LEAD', 'PROJECT_LEAD', 'UNASSIGNED'];
function jiraProjectComponents(records) {
  const components = new Map();
  if (!Array.isArray(records)) return components;
  for (const record of records) {
    const name = typeof record?.name === 'string' ? record.name.trim() : '';
    if (!name || components.has(name)) continue;
    const id = typeof record.id === 'string' || Number.isSafeInteger(record.id) ? String(record.id) : '';
    const description = typeof record.description === 'string' ? record.description.slice(0, 4000) : '';
    components.set(name, { ...(/^[1-9]\d{0,15}$/.test(id) ? { id } : {}),
      ...(description ? { description } : {}),
      ...(JIRA_COMPONENT_ASSIGNEE_TYPES.includes(record.assigneeType) ? { assigneeType: record.assigneeType } : {}),
      ...(JIRA_COMPONENT_ASSIGNEE_TYPES.includes(record.realAssigneeType) ? { realAssigneeType: record.realAssigneeType } : {}),
      ...(typeof record.isAssigneeTypeValid === 'boolean' ? { isAssigneeTypeValid: record.isAssigneeTypeValid } : {}),
    });
  }
  return components;
}

module.exports = { jiraProjectComponents, JIRA_COMPONENT_ASSIGNEE_TYPES };
