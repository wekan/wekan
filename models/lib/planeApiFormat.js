import { isPlaneId, MAX_PLANE_API_TASKS, planeAssignees, planeStateTitles } from './apiImport/planeapi.js';
import { isCalendarDate } from './listSyncIssueDueDates.js';

const priorities = new Set(['urgent', 'high', 'medium', 'low']);
const text = value => typeof value === 'string' ? value.trim() : '';

function taskLabels(task) {
  if (!Array.isArray(task.label_ids) || !task.label_ids.every(isPlaneId)) return undefined;
  if (!task.label_ids.length) return [];
  const labels = new Map((Array.isArray(task.labels) ? task.labels : []).map(label => [label?.id, text(label?.name)]));
  const names = task.label_ids.map(id => labels.get(id));
  return names.every(Boolean) ? [...new Set(names)] : undefined;
}

export function parsePlaneApi({ project, states, tasks } = {}) {
  if (!isPlaneId(project?.id) || !text(project.name) || !Array.isArray(states) ||
      !Array.isArray(tasks) || tasks.length > MAX_PLANE_API_TASKS) throw new Error('Invalid Plane project data.');
  const stateNames = planeStateTitles(states);
  const columns = new Set(stateNames.values());
  const importedStates = new Map([...stateNames].map(([id, title]) => [title, id]));
  const ids = new Set();
  const rows = tasks.map(task => {
    if (!isPlaneId(task?.id) || ids.has(task.id) || task.project_id !== project.id || !text(task.name)) {
      throw new Error('Invalid or repeated Plane work item.');
    }
    ids.add(task.id);
    const column = stateNames.get(task.state_id) ||
      (isPlaneId(task.state_id) && task.state?.id === task.state_id && text(task.state.name)) || 'To do';
    // A fallback title may coincide with a real state. Never map that mixed list.
    if (!stateNames.has(task.state_id)) importedStates.delete(column);
    columns.add(column);
    const item = { title: text(task.name), column_name: column, ref: task.id, externalId: task.id };
    if (typeof task.description === 'string') item.description = task.description;
    if (Array.isArray(task.checklists) && task.checklists.length) item.checklists = task.checklists;
    for (const [source, imported, synced] of [['start_date', 'date_started', 'startDate'], ['target_date', 'date_due', 'dueDate']]) {
      if (isCalendarDate(task[source])) {
        item[imported] = task[source];
        item[synced] = task[source] + 'T00:00:00.000Z';
      } else if (task[source] === null) item[synced] = '';
    }
    const people = [...new Set((planeAssignees(task) || []).filter(Boolean)
      .map(person => text(person.email) || text(person.display_name) || person.id))];
    if (people.length) item.owner_username = people[0];
    if (people.length > 1) item.assignees = people.slice(1);
    const labels = taskLabels(task);
    if (labels) item.tags = labels;
    if (task.parent_id === null || (isPlaneId(task.parent_id) && task.parent_id !== task.id)) item.parent_ref = task.parent_id;
    if (typeof task.created_at === 'string' && Number.isFinite(Date.parse(task.created_at))) item.date_creation = task.created_at;
    if (task.completed_at === null) item.due_complete = item.dueComplete = false;
    else if (typeof task.completed_at === 'string' && Number.isFinite(Date.parse(task.completed_at))) {
      item.due_complete = item.dueComplete = true;
      item.date_end = task.completed_at;
    }
    if (priorities.has(task.priority)) item.custom_fields = { Priority: task.priority };
    return item;
  });
  const description = text(project.description);
  if (!columns.size) columns.add('To do');
  return { board: { name: text(project.name), description },
    importStatusIds: Object.fromEntries(importedStates),
    columns: [...columns].map(title => ({ title })), tasks: rows };
}
