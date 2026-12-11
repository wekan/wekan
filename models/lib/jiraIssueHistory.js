'use strict';

function jiraIssueHistory(issue, { forSync = false } = {}) {
  const histories = issue?.changelog?.histories;
  if (!Array.isArray(histories) || (forSync && issue.jiraHistoryUnavailable === true)) return undefined;
  const seen = new Set();
  const records = histories.flatMap(history => {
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
  // Sync replaces existing history. Treat malformed snapshots as unavailable,
  // while an explicitly empty, valid response can still clear stored records.
  if (forSync && (records.length !== histories.length ||
      records.some((record, index) => record.changes.length !== histories[index].items.length))) return undefined;
  return records;
}

module.exports = { jiraIssueHistory };
