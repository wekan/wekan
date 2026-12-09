'use strict';

// The Jira project response contains URLs as well as display metadata.
function jiraProjectCategory(value) {
  const name = typeof value?.name === 'string' ? value.name.trim().slice(0, 256) : '';
  if (!name) return undefined;
  const id = typeof value.id === 'string' || Number.isSafeInteger(value.id) ? String(value.id) : '';
  const description = typeof value.description === 'string' ? value.description.slice(0, 4000) : '';
  return { name, ...(/^[1-9]\d{0,15}$/.test(id) ? { id } : {}), ...(description ? { description } : {}) };
}

module.exports = { jiraProjectCategory };
