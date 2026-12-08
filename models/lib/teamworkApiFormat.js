import issueDates from './listSyncIssueDueDates.js';
import emailToCard from './emailToCard.js';

const { isCalendarDate } = issueDates;
const { htmlToText } = emailToCard;

export function teamworkId(value) {
  const id = typeof value === 'number' && Number.isSafeInteger(value) ? String(value) : value;
  return typeof id === 'string' && /^[1-9]\d{0,15}$/.test(id) ? id : undefined;
}

export function teamworkTaskComplete(task) {
  if (typeof task?.completed === 'boolean') return task.completed;
  if (task?.status === 'completed' || task?.status === 'complete') return true;
  if (task?.status === 'active') return false;
  return undefined;
}

function calendarFields(value, importer, sync) {
  if (value === null || value === '') return { [sync]: '' };
  const date = typeof value === 'string' && value.slice(0, 10);
  return date && isCalendarDate(date) ? { [importer]: date, [sync]: date } : {};
}

export function parseTeamworkApi(document) {
  const projectId = teamworkId(document?.project?.id);
  if (!projectId || typeof document.project.name !== 'string' || !Array.isArray(document.tasks) ||
      !Array.isArray(document.tasklists)) throw new Error('Invalid Teamwork project.');
  const lists = new Map();
  for (const list of document.tasklists) {
    const id = teamworkId(list?.id);
    if (!id || lists.has(id) || typeof list.name !== 'string' || !list.name.trim()) {
      throw new Error('Invalid or repeated Teamwork task list.');
    }
    lists.set(id, list.name);
  }
  const names = new Map();
  for (const name of lists.values()) names.set(name, (names.get(name) || 0) + 1);
  const titleOf = id => names.get(lists.get(id)) > 1 ? lists.get(id) + ' (' + id + ')' : lists.get(id);
  const seen = new Set();
  const tasks = document.tasks.map(task => {
    const id = teamworkId(task?.id);
    const listId = teamworkId(task?.tasklistId);
    if (!id || seen.has(id) || !listId || !lists.has(listId) || typeof task.name !== 'string' || !task.name.trim() ||
        (task.projectId !== undefined && teamworkId(task.projectId) !== projectId)) {
      throw new Error('Invalid or repeated Teamwork task.');
    }
    seen.add(id);
    const complete = teamworkTaskComplete(task);
    const description = typeof task.description === 'string'
      ? htmlToText(task.description).replace(/[\\\x60*_[\]~<>]/g, '\\$&') : undefined;
    const parent = teamworkId(task.parentTaskId);
    const topLevel = [null, 0, '0'].includes(task.parentTaskId);
    return {
      externalId: id, ref: id, title: task.name, column_name: titleOf(listId),
      ...(description !== undefined ? { description } : {}),
      ...calendarFields(task.startDate, 'date_started', 'startDate'),
      ...calendarFields(task.dueDate, 'date_due', 'dueDate'),
      ...(complete !== undefined ? { due_complete: complete, dueComplete: complete } : {}),
      ...(parent || topLevel ? { parent_ref: parent ?? null } : {}),
    };
  });
  return { board: { name: document.project.name },
    columns: [...lists.keys()].map(id => ({ title: titleOf(id) })), tasks };
}
