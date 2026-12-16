import { validateTickTickProject } from './apiImport/ticktickapi.js';
import { isCalendarDate } from './listSyncIssueDueDates.js';

const DEFAULT_LIST = 'Tasks';

function taskDate(value, allDay) {
  if (value === undefined || value === null || value === '') return null;
  if (typeof value !== 'string' || !isCalendarDate(value.slice(0, 10))) return undefined;
  const day = value.slice(0, 10);
  if (value === day) return allDay ? day : day + 'T00:00:00.000Z';
  if (!/^\d{4}-\d{2}-\d{2}T(?:[01]\d|2[0-3]):[0-5]\d:[0-5]\d(?:\.\d{1,9})?(?:Z|[+-]\d{2}:?\d{2})$/.test(value)) return undefined;
  const instant = Date.parse(value);
  if (!Number.isFinite(instant)) return undefined;
  return allDay ? day : new Date(instant).toISOString();
}

export function parseTickTickApi(data) {
  validateTickTickProject(data);
  const columns = new Map();
  const usedNames = new Set([DEFAULT_LIST]);
  for (const column of data.columns || []) {
    const base = column.name.trim();
    let name = base;
    for (let suffix = 2; usedNames.has(name); suffix += 1) name = base + ' (' + suffix + ')';
    usedNames.add(name);
    columns.set(column.id, name);
  }
  const unsupported = [];
  const tasks = data.tasks.map((item, index) => {
    const path = '/tasks/' + index;
    if (item.columnId != null && item.columnId !== '' && !columns.has(item.columnId)) {
      unsupported.push({ path: path + '/columnId', reason: 'TickTick task references an unknown column.' });
    }
    const complete = item.status === 2 ? true : item.status === 0 ? false : undefined;
    if (item.status !== undefined && complete === undefined) unsupported.push({ path: path + '/status', reason: 'Unrecognized TickTick task status.' });
    const dates = {};
    for (const [source, target] of [['startDate', 'date_started'], ['dueDate', 'date_due']]) {
      const date = taskDate(item[source], item.isAllDay === true);
      if (date === undefined) unsupported.push({ path: path + '/' + source, reason: 'Invalid TickTick date.' });
      else if (date) {
        dates[target] = date;
        dates[source] = date.length === 10 ? date + 'T00:00:00.000Z' : date;
      } else if (Object.hasOwn(item, source)) dates[source] = '';
    }
    const descriptions = [...new Set([item.desc, item.content].filter(value => typeof value === 'string' && value.trim()))];
    const checklist = (Array.isArray(item.items) ? item.items : [])
      .filter(row => typeof row?.title === 'string' && row.title.trim())
      .map(row => ({ title: row.title, isFinished: row.status === 1 }));
    const custom = {};
    if (Number.isSafeInteger(item.priority)) custom['TickTick priority'] = item.priority;
    if (typeof item.repeatFlag === 'string' && item.repeatFlag) custom['TickTick recurrence'] = item.repeatFlag;
    if (Array.isArray(item.reminders) && item.reminders.length) unsupported.push({
      path: path + '/reminders', reason: 'TickTick reminder triggers are not imported.',
    });
    return {
      title: item.title, description: descriptions.join('\n\n'), ref: item.id, externalId: item.id,
      column_name: columns.get(item.columnId) || DEFAULT_LIST, swimlane_name: 'Default', tags: [],
      ...dates, ...(complete !== undefined ? { dueComplete: complete, due_complete: complete } : {}),
      ...(checklist.length ? { checklists: [{ title: 'Checklist', items: checklist }] } : {}),
      ...(Object.keys(custom).length ? { custom_fields: custom } : {}),
    };
  });
  const names = [...columns.values()];
  if (!names.length || tasks.some(task => task.column_name === DEFAULT_LIST)) names.push(DEFAULT_LIST);
  return { board: { name: data.project.name }, columns: names.map(title => ({ title })),
    importStatusIds: Object.fromEntries([...columns].map(([id, title]) => [title, id])),
    swimlanes: [{ name: 'Default' }], tasks, warnings: [], unsupported };
}
