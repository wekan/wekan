import { graphTimestamp } from './apiImport/graph.js';
import { MS_LISTS_COLUMN_ALIASES } from './msListsCsvFormat.js';

const DEFAULT_COLUMN = 'Items';

export function msListsColumnMapping(columns, { writable = false } = {}) {
  const fieldFor = (aliases, accepts) => {
    for (const alias of aliases) {
      const matches = columns.filter(column => !column?.hidden &&
        typeof column?.name === 'string' && /^[A-Za-z_][A-Za-z0-9_]{0,255}$/.test(column.name) &&
        typeof column?.displayName === 'string' &&
        column.displayName.toLowerCase() === alias.toLowerCase() && accepts(column));
      // Resolve the same alias for reads and writes before checking permissions.
      if (matches.length > 1) return undefined;
      if (matches.length === 1) {
        const [column] = matches;
        if (writable && (column.readOnly !== false ||
            columns.some(other => other !== column && other?.name === column.name))) return undefined;
        return column.name;
      }
    }
  };
  return {
    title: fieldFor(MS_LISTS_COLUMN_ALIASES.title, column => column.text) || (writable ? undefined : 'Title'),
    description: fieldFor(MS_LISTS_COLUMN_ALIASES.description,
      column => column.text && column.text.textType !== 'richText'),
    status: fieldFor(MS_LISTS_COLUMN_ALIASES.status, column => column.choice),
    start: fieldFor(MS_LISTS_COLUMN_ALIASES.start, column => column.dateTime),
    due: fieldFor(MS_LISTS_COLUMN_ALIASES.due, column => column.dateTime),
  };
}

export function assertMsListsItems(items) {
  const ids = new Set();
  for (const item of items) {
    if (typeof item?.id !== 'string' || !/^[1-9][0-9]{0,15}$/.test(item.id) ||
        ids.has(item.id) || !item.fields || typeof item.fields !== 'object' || Array.isArray(item.fields)) {
      throw new Error('Microsoft Graph returned an invalid or repeated list item.');
    }
    ids.add(item.id);
  }
}

export function parseMsListsApi(raw, { forSync = false } = {}) {
  if (raw?.msListsApi !== true || typeof raw.name !== 'string' ||
      !Array.isArray(raw.columns) || !Array.isArray(raw.items)) {
    throw new Error('Expected data fetched from Microsoft Lists.');
  }

  const { title: titleField, description: descriptionField, status: statusField,
    start: startField, due: dueField } = msListsColumnMapping(raw.columns);
  assertMsListsItems(raw.items);
  const tasks = raw.items.map(item => {
    const fields = item.fields;
    const title = Object.hasOwn(fields, titleField) ? fields[titleField] : undefined;
    const description = descriptionField && Object.hasOwn(fields, descriptionField) ? fields[descriptionField] : undefined;
    const status = statusField && Object.hasOwn(fields, statusField) ? fields[statusField] : undefined;
    const task = {
      externalId: item.id,
      ref: item.id,
      ...(typeof title === 'string' && title.trim() ? { title } : forSync ? {} : { title: '#' + item.id }),
      ...(!forSync ? { column_name: DEFAULT_COLUMN, swimlane_name: 'Default',
        ...(typeof status === 'string' ? { custom_fields: { Status: status } } : {}),
      } : {}),
    };
    if (typeof description === 'string' || description === null) task.description = description ?? '';
    for (const [field, syncKey, importKey] of [
      [startField, 'startDate', 'date_started'],
      [dueField, 'dueDate', 'date_due'],
    ]) {
      if (!field || !Object.hasOwn(fields, field)) continue;
      const value = fields[field];
      if (value === null) task[syncKey] = '';
      else if (graphTimestamp(value)) {
        task[syncKey] = task[importKey] = new Date(value).toISOString();
      }
    }
    return task;
  });

  return {
    board: { name: raw.name },
    columns: [{ title: DEFAULT_COLUMN }],
    swimlanes: [{ name: 'Default' }],
    tasks,
  };
}
