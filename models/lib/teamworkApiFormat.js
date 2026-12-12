import issueDates from './listSyncIssueDueDates.js';
import emailToCard from './emailToCard.js';
import { ESTIMATE_FIELD, TEAMWORK_PRIORITY } from './teamworkFormat.js';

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

export function teamworkTaskListTitles(tasklists) {
  const lists = new Map();
  for (const list of tasklists) {
    const id = teamworkId(list?.id);
    if (!id || lists.has(id) || typeof list.name !== 'string' || !list.name.trim()) {
      throw new Error('Invalid or repeated Teamwork task list.');
    }
    lists.set(id, list.name);
  }
  const names = new Map();
  for (const name of lists.values()) names.set(name, (names.get(name) || 0) + 1);
  const titles = new Map();
  const used = new Set(lists.values());
  for (const [id, name] of lists) {
    let title = name;
    if (names.get(name) > 1) {
      const base = name + ' (' + id + ')';
      title = base;
      for (let suffix = 2; used.has(title); suffix += 1) title = base + ' (' + suffix + ')';
      used.add(title);
    }
    titles.set(id, title);
  }
  return titles;
}

export function parseTeamworkApi(document, fields) {
  const projectId = teamworkId(document?.project?.id);
  if (!projectId || typeof document.project.name !== 'string' || !Array.isArray(document.tasks) ||
      !Array.isArray(document.tasklists)) throw new Error('Invalid Teamwork project.');
  const lists = teamworkTaskListTitles(document.tasklists);
  const includeCustomFields = !fields?.length || fields.includes('custom-fields');
  const includeLabels = !fields?.length || fields.includes('labels');
  const includePeople = !fields?.length || fields.includes('people');
  const unsupported = [];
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
    const customFields = {};
    if (includeCustomFields) {
      const priority = typeof task.priority === 'string' && task.priority.toLowerCase();
      if (TEAMWORK_PRIORITY.includes(priority)) {
        customFields.Priority = priority.charAt(0).toUpperCase() + priority.slice(1);
      }
      if (Number.isSafeInteger(task.estimateMinutes) && task.estimateMinutes >= 0) {
        customFields[ESTIMATE_FIELD] = task.estimateMinutes / 60;
      }
    }
    const refs = includeLabels && (Array.isArray(task.tagIds) ? task.tagIds
      : Array.isArray(task.tags) ? task.tags.map(tag => tag?.id) : undefined);
    const names = refs ? refs.map(ref => {
      const tagId = teamworkId(ref);
      const name = tagId && document.tags?.[tagId];
      return typeof name === 'string' && name.trim() || undefined;
    }) : undefined;
    const tags = names && [...new Set(names.filter(Boolean))];
    if (names?.some(name => !name)) {
      unsupported.push({ path: '/tasks/' + id + '/tags', reason: 'One or more Teamwork tag names are unavailable.' });
    }
    const userIds = includePeople && (Array.isArray(task.assigneeUserIds) ? task.assigneeUserIds
      : Array.isArray(task.assigneeUsers) ? task.assigneeUsers.map(person => person?.id) : []);
    const assignees = [...new Set((userIds || []).map(teamworkId).filter(Boolean))];
    const assigneeNames = Object.fromEntries(assignees.flatMap(userId => {
      const name = document.people?.[userId];
      return typeof name === 'string' && name.trim() ? [['teamwork-user:' + userId, name]] : [];
    }));
    return {
      externalId: id, ref: id, title: task.name, column_name: lists.get(listId),
      ...(description !== undefined ? { description } : {}),
      ...(assignees.length ? { assignees: assignees.map(userId => 'teamwork-user:' + userId), assigneeNames } : {}),
      ...(Object.keys(customFields).length ? { custom_fields: customFields } : {}),
      ...(tags?.length ? { tags } : {}),
      ...(names && names.every(Boolean) ? { teamworkLabels: tags } : {}),
      ...calendarFields(task.startDate, 'date_started', 'startDate'),
      ...calendarFields(task.dueDate, 'date_due', 'dueDate'),
      ...(complete !== undefined ? { due_complete: complete, dueComplete: complete } : {}),
      ...(parent || topLevel ? { parent_ref: parent ?? null } : {}),
    };
  });
  return { board: { name: document.project.name },
    columns: [...lists.values()].map(title => ({ title })), tasks, unsupported };
}
