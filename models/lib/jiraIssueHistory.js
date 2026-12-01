'use strict';

function jiraIssueHistory(issue) {
  const histories = issue?.changelog?.histories;
  if (!Array.isArray(histories)) return undefined;
  const seen = new Set();
  return histories.flatMap(history => {
    const id = typeof history?.id === 'string' || Number.isSafeInteger(history?.id) ? String(history.id) : '';
    if (!/^[1-9]\d*$/.test(id) || seen.has(id) || !Array.isArray(history.items)) return [];
    const changes = history.items.flatMap(item => {
      if (typeof item?.field !== 'string' || !item.field.trim()) return [];
      const values = {};
      for (const key of ['fieldId', 'fieldtype', 'from', 'fromString', 'to', 'toString']) {
        if (typeof item[key] === 'string' || (item[key] === null && key.startsWith('from')) ||
            (item[key] === null && key.startsWith('to'))) values[key] = item[key];
      }
      return [{ field: item.field, ...values }];
    });
    if (!changes.length) return [];
    seen.add(id);
    const created = typeof history.created === 'string' ? new Date(history.created) : null;
    const author = history.author?.displayName || history.author?.name;
    return [{ id, changes,
      ...(created && Number.isFinite(created.getTime()) ? { created: created.toISOString() } : {}),
      ...(typeof author === 'string' && author.trim() ? { author } : {}),
    }];
  });
}

module.exports = { jiraIssueHistory };
