import { windowsTimeZones } from './windowsTimeZones.js';

// Microsoft To Do, as models/lib/apiImport/mstodo.js fetches it from
// Microsoft Graph, read into WeKan's normalized board. Plain JavaScript
// without Meteor, so tests/mstodoApiImport.test.cjs runs it in Node.
//
//   { mstodo: true, lists: [{ id, displayName, wellknownListName, tasks: [todoTask] }] }
//
// todoTask (Graph v1.0): id, title, body { content, contentType }, status,
// importance, isReminderOn, reminderDateTime, dueDateTime, startDateTime,
// completedDateTime ({ dateTime, timeZone }), createdDateTime,
// lastModifiedDateTime, categories[], checklistItems[{ displayName, isChecked }],
// recurrence, linkedResources[{ webUrl, displayName, applicationName }],
// hasAttachments.
//
// A list maps to a WeKan list (a repeated name gets " (2)"), a task to a card:
// the HTML body as plain text, checklistItems as a "Steps" checklist,
// categories as labels, high importance as a red "High importance" label, a
// status other than notStarted/completed as a label, and a completed task as
// an archived card ended when it was completed. A daily, weekly or monthly
// repeat makes the card repeat. Active reminders preserve their own timestamp.
// Other repeats and attachments are reported.

import { recurrenceFromMsTodo } from './recurrenceMap.js';

export const MAX_MSTODO_CARDS = 50000;
const STEPS_CHECKLIST = 'Steps';
const DEFAULT_SWIMLANE = 'Default';
const STATUS_TAGS = {
  inProgress: { name: 'In progress', color: 'blue' },
  waitingOnOthers: { name: 'Waiting on others', color: 'orange' },
  deferred: { name: 'Deferred', color: 'gray' },
};
const HIGH_IMPORTANCE = { name: 'High importance', color: 'red' };

const isObject = value => value !== null && typeof value === 'object' && !Array.isArray(value);
const text = value => (typeof value === 'string' ? value : '');

const ENTITIES = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ' };

// A To Do body as plain text: Outlook writes HTML, with line breaks as <br>
// and paragraphs or divs.
export function mstodoBodyText(body) {
  if (!isObject(body)) return '';
  const content = text(body.content);
  if (text(body.contentType).toLowerCase() !== 'html') return content.trim();
  // Each removal until nothing changes: removing one element or tag can
  // splice the text around it into another ("<<b>b>").
  let out = content;
  let prev;
  do {
    prev = out;
    out = out.replace(/<(head|style|script)\b[\s\S]*?<\/\1\s*>/gi, '');
  } while (out !== prev);
  out = out
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<\/(p|div|li|h[1-6]|tr)\s*>/gi, '\n')
    .replace(/<li\b[^>]*>/gi, '- ');
  do {
    prev = out;
    out = out.replace(/<[^>]*>/g, '');
  } while (out !== prev);
  return out
    .replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (whole, code) => {
      if (code[0] === '#') {
        const n = code[1].toLowerCase() === 'x' ? parseInt(code.slice(2), 16) : parseInt(code.slice(1), 10);
        return n > 0 && n <= 0x10ffff ? String.fromCodePoint(n) : whole;
      }
      return ENTITIES[code.toLowerCase()] ?? whole;
    })
    .replace(/ /g, ' ')
    .replace(/[ \t]+\n/g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

const zoneFormats = new Map();
function zoneFormat(timeZone) {
  if (zoneFormats.has(timeZone)) return zoneFormats.get(timeZone);
  const format = new Intl.DateTimeFormat('en-US', { timeZone, timeZoneName: 'longOffset' });
  if (zoneFormats.size < 256) zoneFormats.set(timeZone, format);
  return format;
}

// Resolve an unqualified wall-clock time using all offsets around the day.
// A skipped spring-forward time has no match, while a fall-back time has two.
function zonedDate(raw, timeZone) {
  const match = /^(\d{4}-\d{2}-\d{2}T\d{2}:\d{2})(?::(\d{2})(?:\.(\d+))?)?$/.exec(raw);
  if (!match) return undefined;
  const wall = `${match[1]}:${match[2] || '00'}.${(match[3] || '').padEnd(3, '0').slice(0, 3)}Z`;
  const local = new Date(wall);
  if (!Number.isFinite(local.getTime()) || local.toISOString() !== wall) return undefined;
  const assumed = local.getTime();
  const day = 86400000;
  try {
    const format = zoneFormat(timeZone);
    const offset = instant => {
      const name = format.formatToParts(instant).find(part => part.type === 'timeZoneName')?.value;
      if (name === 'GMT') return 0;
      const value = /^GMT([+-])(\d{2}):(\d{2})(?::(\d{2}))?$/.exec(name);
      if (!value) return NaN;
      return (value[1] === '+' ? 1 : -1) * (+value[2] * 3600 + +value[3] * 60 + +(value[4] || 0)) * 1000;
    };
    const offsets = new Set([assumed - 2 * day, assumed, assumed + 2 * day].map(offset));
    const candidates = [...offsets].map(value => assumed - value)
      .filter(instant => Number.isFinite(instant) && instant + offset(instant) === assumed);
    return candidates.length === 1 ? new Date(candidates[0]).toISOString() : undefined;
  } catch (error) {
    if (error instanceof RangeError) return undefined;
    throw error;
  }
}

// A Graph dateTimeTimeZone or ISO string, as UTC; null for none and
// undefined for an invalid or ambiguous source value.
export function mstodoDate(value) {
  if (value === undefined || value === null || value === '') return null;
  let raw = isObject(value) ? value.dateTime : value;
  if (typeof raw !== 'string' || !raw.trim()) return undefined;
  raw = raw.trim();
  const zone = isObject(value) && text(value.timeZone).trim();
  if (zone && !/^(?:UTC|Etc\/UTC|GMT)$/i.test(zone) && !/(?:Z|[+-]\d{2}:\d{2})$/i.test(raw)) {
    return zonedDate(raw, windowsTimeZones.get(zone.toLowerCase()) || zone);
  }
  if (/T\d{2}:\d{2}(:\d{2}(\.\d+)?)?$/.test(raw)) raw += 'Z';
  const date = new Date(raw);
  return Number.isNaN(date.getTime()) ? undefined : date.toISOString();
}

function readInput(input) {
  if (typeof input === 'string') {
    try { return JSON.parse(input); } catch (error) { throw new Error('Microsoft To Do data is not valid JSON'); }
  }
  return input;
}

// A missing flag is an incomplete projection, while false explicitly clears
// the reminder even if Graph still returns a previously scheduled time.
export function mstodoReminderDate(task) {
  if (task.isReminderOn === false) return '';
  if (task.isReminderOn === true) return mstodoDate(task.reminderDateTime) || undefined;
  return undefined;
}

export function microsoftTodoSyncDates(fields) {
  return [
    { field: 'dueDate', remote: 'dueDateTime', source: 'date_due', local: 'dueAt' },
    { field: 'startDate', remote: 'startDateTime', source: 'date_started', local: 'startAt' },
    { field: 'reminderDate', remote: 'reminderDateTime', source: 'date_reminder', local: 'reminderAt' },
  ].filter(({ field }) => fields?.includes(field));
}

export function addMicrosoftTodoSyncDates(raw, tasks, dates) {
  for (const { field, remote, source } of dates) {
    if (field === 'reminderDate') {
      const byId = new Map(raw.lists.flatMap(list => list.tasks.map(task => [task?.id, task])));
      for (const task of tasks) {
        const original = byId.get(task.externalId);
        if (!original) continue;
        const date = mstodoReminderDate(original);
        if (date !== undefined) task[field] = date;
      }
      continue;
    }
    if (raw.lists.some(list => list.tasks.some(task => mstodoDate(task[remote]) === undefined))) {
      throw new Error(`Microsoft To Do returned an invalid or ambiguous ${field === 'startDate' ? 'start' : 'due'} date.`);
    }
    for (const task of tasks) task[field] = task[source] || '';
  }
}

export function parseMicrosoftTodoApi(input) {
  const data = readInput(input);
  if (!isObject(data) || data.mstodo !== true || !Array.isArray(data.lists)) {
    throw new Error('Microsoft To Do data must be what the Microsoft To Do import fetched: { mstodo: true, lists: [...] }');
  }
  const total = data.lists.reduce((sum, list) => sum + (isObject(list) && Array.isArray(list.tasks) ? list.tasks.length : 0), 0);
  if (total > MAX_MSTODO_CARDS) throw new Error(`Microsoft To Do data has more than ${MAX_MSTODO_CARDS} tasks`);
  const unsupported = [];
  const columns = [];
  const tasks = [];
  data.lists.forEach((list, listIndex) => {
    const listAt = `/lists/${listIndex}`;
    if (!isObject(list)) { unsupported.push({ path: listAt, reason: 'a Microsoft To Do list that is not an object is not imported' }); return; }
    const base = text(list.displayName).trim() || 'Tasks';
    let title = base;
    for (let n = 2; columns.includes(title); n += 1) title = `${base} (${n})`;
    if (title !== base) unsupported.push({ path: `${listAt}/displayName`, reason: `Microsoft To Do has two lists named "${base}"; this one is imported as "${title}"` });
    columns.push(title);
    (Array.isArray(list.tasks) ? list.tasks : []).forEach((item, taskIndex) => {
      const at = `${listAt}/tasks/${taskIndex}`;
      if (!isObject(item)) { unsupported.push({ path: at, reason: 'a Microsoft To Do task that is not an object is not imported' }); return; }
      tasks.push(parseTask(item, at, title, unsupported));
    });
  });
  if (!columns.length) throw new Error('Microsoft To Do data has no lists');
  return {
    board: { name: columns.length === 1 ? columns[0] : 'Microsoft To Do' },
    columns: columns.map(name => ({ title: name })),
    swimlanes: [{ name: DEFAULT_SWIMLANE }],
    tasks,
    warnings: [],
    unsupported,
  };
}

export function mstodoLinkedResources(item) {
  const links = (Array.isArray(item.linkedResources) ? item.linkedResources : [])
    .filter(link => isObject(link) && /^https?:\/\//i.test(text(link.webUrl)))
    .map(link => `- ${text(link.displayName).trim() || text(link.applicationName).trim() || 'Link'}: ${text(link.webUrl)}`);
  return links.length ? `Linked:\n${links.join('\n')}` : '';
}

function parseTask(item, at, column, unsupported) {
  const title = text(item.title).trim();
  const task = { title, description: mstodoBodyText(item.body), column_name: column, swimlane_name: DEFAULT_SWIMLANE, tags: [] };
  // The task's id: what List Sync matches its card by (models/lib/apiSyncSources.js).
  if (text(item.id)) { task.ref = text(item.id); task.externalId = task.ref; }
  const date = (field, target) => {
    const value = mstodoDate(item[field]);
    if (value) task[target] = value;
    else if (value === undefined) unsupported.push({ path: `${at}/${field}`, reason: `Microsoft To Do ${field} of "${title}" is not a date` });
    return value;
  };
  date('dueDateTime', 'date_due');
  date('startDateTime', 'date_started');
  date('createdDateTime', 'date_creation');

  const links = mstodoLinkedResources(item);
  if (links) task.description = [task.description, links].filter(Boolean).join('\n\n');

  for (const category of Array.isArray(item.categories) ? item.categories : []) {
    const name = text(category).trim();
    if (name && !task.tags.some(tag => tag.name === name)) task.tags.push({ name });
  }
  if (Array.isArray(item.categories) && item.categories.every(category => typeof category === 'string') &&
      ['high', 'normal', 'low'].includes(item.importance)) {
    task.microsoftTodoLabelState = { categories: [...item.categories], importance: item.importance };
    const names = task.tags.map(tag => tag.name);
    if (item.importance === 'high') names.push(HIGH_IMPORTANCE.name);
    if (item.importance === 'low') names.push('Low importance');
    task.microsoftTodoLabels = [...new Set(names)];
  }
  if (item.importance === 'high') task.tags.push({ ...HIGH_IMPORTANCE });
  if (STATUS_TAGS[item.status]) task.tags.push({ ...STATUS_TAGS[item.status] });
  if (item.status === 'completed') {
    task.archived = true;
    date('completedDateTime', 'date_end');
    if (task.date_due) task.due_complete = true;
  }

  const items = (Array.isArray(item.checklistItems) ? item.checklistItems : [])
    .filter(step => isObject(step) && text(step.displayName).trim())
    .map(step => ({ title: text(step.displayName).trim(), done: step.isChecked === true }));
  if (items.length) task.checklists = [{ title: STEPS_CHECKLIST, items }];

  if (item.isReminderOn === true) {
    const when = mstodoDate(item.reminderDateTime);
    if (when) task.date_reminder = when;
    else unsupported.push({ path: `${at}/reminderDateTime`,
      reason: `Microsoft To Do reminder of "${title}" has no valid date` });
  }
  const recurrence = isObject(item.recurrence) ? recurrenceFromMsTodo(item.recurrence) : null;
  if (recurrence && item.status !== 'completed') task.recurrence = recurrence;
  else if (isObject(item.recurrence)) {
    const type = isObject(item.recurrence.pattern) ? text(item.recurrence.pattern.type) : '';
    unsupported.push({ path: `${at}/recurrence`,
      reason: `Microsoft To Do repeat${type ? ` (${type})` : ''} of "${title}" is not imported; the card is imported once` });
  }
  if (item.hasAttachments === true) {
    unsupported.push({ path: `${at}/attachments`, reason: `Microsoft To Do attachments of "${title}" are not imported` });
  }
  return task;
}
