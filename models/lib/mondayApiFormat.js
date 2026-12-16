import { distinctTaskListTitles } from './taskListTitles.js';
import issueDates from './listSyncIssueDueDates.js';

const { isCalendarDate } = issueDates;
const maxTasks = 20000;

export const isMondayGroupId = id => typeof id === 'string' && /^[A-Za-z0-9_-]{1,128}$/.test(id);

export function isMondayId(value) {
  return typeof value === 'string' && /^[1-9]\d{0,19}$/.test(value);
}

function uniqueColumn(columns, name, types) {
  const matching = columns.filter(col => typeof col?.id === 'string' && types.includes(col.type) &&
    typeof col.title === 'string' && col.title.trim().toLowerCase() === name);
  return matching.length === 1 ? matching[0].id : undefined;
}

export function parseMondayApi(document) {
  if (typeof document?.board?.name !== 'string' || !Array.isArray(document.board.groups) ||
      !Array.isArray(document.items)) throw new Error('Invalid monday.com board');
  const groups = new Map();
  for (const group of document.board.groups) {
    if (typeof group?.id !== 'string' || !group.id || typeof group.title !== 'string' || groups.has(group.id)) {
      throw new Error('Invalid or repeated monday.com group');
    }
    groups.set(group.id, group.title);
  }
  const groupTitles = distinctTaskListTitles(groups);
  const columns = Array.isArray(document.board.columns) ? document.board.columns : [];
  const descColumn = uniqueColumn(columns, 'description', ['text', 'long_text']);
  const startColumn = uniqueColumn(columns, 'start date', ['date']);
  const dueColumn = uniqueColumn(columns, 'due date', ['date']);
  const statusColumn = uniqueColumn(columns, 'status', ['status']);
  const tasks = [];
  const ids = new Set();
  function add(item, column, parent) {
    if (!isMondayId(item?.id) || ids.has(item.id) || typeof item.name !== 'string' ||
        !item.name.trim() || tasks.length >= maxTasks) throw new Error('Invalid or repeated monday.com item');
    ids.add(item.id);
    const values = Array.isArray(item.column_values) ? item.column_values : [];
    const read = id => id === undefined ? undefined : values.find(value => value?.id === id);
    const description = read(descColumn)?.text;
    const start = read(startColumn)?.date;
    const due = read(dueColumn)?.date;
    const done = read(statusColumn)?.is_done;
    tasks.push({
      ref: item.id, externalId: item.id, title: item.name, column_name: column,
      ...(parent !== undefined ? { parent_ref: parent } : {}),
      ...(typeof description === 'string' || description === null ? { description: description ?? '' } : {}),
      ...(isCalendarDate(start) ? { date_started: start, startDate: start } : start === null ? { startDate: '' } : {}),
      ...(isCalendarDate(due) ? { date_due: due, dueDate: due } : due === null ? { dueDate: '' } : {}),
      ...(typeof done === 'boolean' ? { dueComplete: done, due_complete: done } : {}),
      ...(typeof item.created_at === 'string' ? { date_creation: item.created_at } : {}),
    });
  }
  for (const item of document.items) {
    const column = groupTitles.get(item?.group?.id);
    if (column === undefined) throw new Error('monday.com item refers to an unknown group');
    add(item, column, Array.isArray(item.subitems) ? null : undefined);
    for (const subitem of Array.isArray(item.subitems) ? item.subitems : []) {
      if (subitem?.parent_item?.id !== item.id) throw new Error('Invalid monday.com subitem parent');
      add(subitem, column, item.id);
    }
  }
  const importStatusIds = Object.fromEntries(document.board.groups
    .filter(group => isMondayGroupId(group.id) && group.title.trim() && !group.archived && !group.deleted)
    .map(group => [groupTitles.get(group.id), group.id]));
  return { importStatusIds, board: { name: document.board.name }, columns: [...groupTitles.values()].map(title => ({ title })), tasks };
}
