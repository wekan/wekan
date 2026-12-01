// Component names are WeKan labels. Keep the Jira identity and description
// with that label, without storing API URLs or component lead accounts.
function jiraProjectComponents(records) {
  const components = new Map();
  if (!Array.isArray(records)) return components;
  for (const record of records) {
    const name = typeof record?.name === 'string' ? record.name.trim() : '';
    if (!name || components.has(name)) continue;
    const id = typeof record.id === 'string' || Number.isSafeInteger(record.id) ? String(record.id) : '';
    const description = typeof record.description === 'string' ? record.description.slice(0, 4000) : '';
    components.set(name, { ...(/^[1-9]\d{0,15}$/.test(id) ? { id } : {}),
      ...(description ? { description } : {}) });
  }
  return components;
}

module.exports = { jiraProjectComponents };
