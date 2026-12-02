import issueDates from './listSyncIssueDueDates.js';
import emailToCard from './emailToCard.js';

const { isCalendarDate } = issueDates;
const { htmlToText } = emailToCard;

export function isWrikeId(value) {
  return typeof value === 'string' && /^[a-z0-9_:=.-]{1,256}$/i.test(value) && value !== '.' && value !== '..';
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
  const columns = new Set();
  const ids = new Set();
  const tasks = document.tasks.map(row => {
    if (!isWrikeId(row?.id) || ids.has(row.id) || typeof row.title !== 'string' || !row.title.trim() ||
        !statuses.has(row.status)) throw new Error('Invalid Wrike task');
    ids.add(row.id);
    columns.add(row.status);
    const start = wrikeDate(row.dates?.start);
    const due = wrikeDate(row.dates?.due);
    const dateSelected = field => row.dates?.type === 'Backlog' || (row.dates && Object.hasOwn(row.dates, field) && row.dates[field] === null);
    const description = typeof row.description === 'string'
      ? htmlToText(row.description).replace(/[\\`*_[\]~<>]/g, '\\$&') : undefined;
    return {
      ref: row.id, externalId: row.id, title: row.title, column_name: row.status,
      ...(description !== undefined ? { description } : {}),
      ...(start ? { date_started: start, startDate: start } : dateSelected('start') ? { startDate: '' } : {}),
      ...(due ? { date_due: due, dueDate: due } : dateSelected('due') ? { dueDate: '' } : {}),
      due_complete: row.status === 'Completed', dueComplete: row.status === 'Completed',
      ...(typeof row.createdDate === 'string' ? { date_creation: row.createdDate } : {}),
      ...(Array.isArray(row.superTaskIds) && row.superTaskIds.every(isWrikeId)
        ? { parent_ref: row.superTaskIds.find(id => id !== row.id) ?? null } : {}),
    };
  });
  return { board: { name: document.folder.name }, columns: [...columns].map(title => ({ title })), tasks };
}
