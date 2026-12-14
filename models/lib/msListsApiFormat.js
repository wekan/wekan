import { MS_LISTS_COLUMN_ALIASES } from './msListsCsvFormat.js';

const DEFAULT_COLUMN = 'Items';

export function parseMsListsApi(raw, { forSync = false } = {}) {
  if (raw?.msListsApi !== true || typeof raw.name !== 'string' ||
      !Array.isArray(raw.columns) || !Array.isArray(raw.items)) {
    throw new Error('Expected data fetched from Microsoft Lists.');
  }

  const fieldFor = (aliases, accepts) => {
    for (const alias of aliases) {
      const matches = raw.columns.filter(column => !column?.hidden &&
        typeof column?.name === 'string' && typeof column?.displayName === 'string' &&
        column.displayName.toLowerCase() === alias.toLowerCase() && accepts(column));
      if (matches.length === 1) return matches[0].name;
    }
  };

  const titleField = fieldFor(MS_LISTS_COLUMN_ALIASES.title, column => column.text) || 'Title';
  const descriptionField = fieldFor(MS_LISTS_COLUMN_ALIASES.description,
    column => column.text && column.text.textType !== 'richText');
  const statusField = fieldFor(MS_LISTS_COLUMN_ALIASES.status, column => column.choice);
  const startField = fieldFor(MS_LISTS_COLUMN_ALIASES.start, column => column.dateTime);
  const dueField = fieldFor(MS_LISTS_COLUMN_ALIASES.due, column => column.dateTime);
  const ids = new Set();

  const tasks = raw.items.map(item => {
    if (typeof item?.id !== 'string' || !/^[1-9][0-9]{0,15}$/.test(item.id) ||
        ids.has(item.id) || !item.fields || typeof item.fields !== 'object' || Array.isArray(item.fields)) {
      throw new Error('Microsoft Graph returned an invalid or repeated list item.');
    }
    ids.add(item.id);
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
      else if (typeof value === 'string' && /^\d{4}-\d{2}-\d{2}T/.test(value) && Number.isFinite(Date.parse(value))) {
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
