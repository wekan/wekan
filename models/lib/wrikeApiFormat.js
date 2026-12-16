import issueDates from './listSyncIssueDueDates.js';
import emailToCard from './emailToCard.js';

const { isCalendarDate } = issueDates;
const { htmlToText } = emailToCard;

export function isWrikeId(value) {
  return typeof value === 'string' && /^[a-z0-9_:=.-]{1,256}$/i.test(value) && value !== '.' && value !== '..';
}

export const validCustomStatus = id => typeof id === 'string' && /^[A-Z0-9]{16}$/.test(id);

// Custom statuses can share a standard category. Only link an ID if every
// occurrence agrees on its category, even across pages of descendants.
function workflowColumns(rows) {
  const categoryById = new Map();
  for (const row of rows) {
    const id = row?.customStatusId;
    if (!validCustomStatus(id)) continue;
    if (categoryById.has(id) && categoryById.get(id) !== row.status) categoryById.set(id, null);
    else categoryById.set(id, row.status);
  }
  const idsByCategory = new Map();
  for (const row of rows) {
    if (!statuses.has(row?.status)) continue;
    if (!idsByCategory.has(row.status)) idsByCategory.set(row.status, new Set());
    idsByCategory.get(row.status).add(categoryById.get(row.customStatusId) ? row.customStatusId : null);
  }
  const titles = new Map();
  for (const [id, category] of categoryById) {
    if (!statuses.has(category)) continue;
    titles.set(id, idsByCategory.get(category).size > 1 ? category + ' (' + id + ')' : category);
  }
  return titles;
}

const statuses = new Set(['Active', 'Completed', 'Deferred', 'Cancelled']);

function wrikeDate(value) {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}(?:T\d{2}:\d{2}:\d{2}(?:\.\d+)?(?:Z|[+-]\d{2}:?\d{2})?)?$/.test(value)) return undefined;
  const day = value.slice(0, 10);
  return isCalendarDate(day) ? day : undefined;
}

export function parseWrikeApi(document) {
  if (typeof document?.folder?.name !== 'string' || !Array.isArray(document.tasks)) {
    throw new Error('Invalid Wrike document');
  }
  const workflow = workflowColumns(document.tasks);
  const columns = new Set();
  const ids = new Set();
  const tasks = document.tasks.map(row => {
    if (!isWrikeId(row?.id) || ids.has(row.id) || typeof row.title !== 'string' || !row.title.trim() ||
        !statuses.has(row.status)) throw new Error('Invalid Wrike task');
    ids.add(row.id);
    const column = workflow.get(row.customStatusId) || row.status;
    columns.add(column);
    const start = wrikeDate(row.dates?.start);
    const due = wrikeDate(row.dates?.due);
    const dateSelected = field => row.dates?.type === 'Backlog' || (row.dates && Object.hasOwn(row.dates, field) && row.dates[field] === null);
    const description = typeof row.description === 'string'
      ? htmlToText(row.description).replace(/[\\`*_[\]~<>]/g, '\\$&') : undefined;
    return {
      ref: row.id, externalId: row.id, title: row.title, column_name: column,
      ...(description !== undefined ? { description } : {}),
      ...(start ? { date_started: start, startDate: start } : dateSelected('start') ? { startDate: '' } : {}),
      ...(due ? { date_due: due, dueDate: due } : dateSelected('due') ? { dueDate: '' } : {}),
      due_complete: row.status === 'Completed', dueComplete: row.status === 'Completed',
      ...(typeof row.createdDate === 'string' ? { date_creation: row.createdDate } : {}),
      ...(Array.isArray(row.superTaskIds) && row.superTaskIds.every(isWrikeId)
        ? { parent_ref: row.superTaskIds.find(id => id !== row.id) ?? null } : {}),
    };
  });
  return { board: { name: document.folder.name },
    importStatusIds: Object.fromEntries([...workflow].map(([id, title]) => [title, id])),
    columns: [...columns].map(title => ({ title })), tasks };
}
