import { addTodoistSyncDates } from './listSyncIssueDueDates.js';
import { todoistDiscussionId } from './apiSyncSources.js';

const DEFAULT_SWIMLANE = 'Default';
const text = value => typeof value === 'string' ? value : '';

function isoDate(value) {
  if (!text(value)) return undefined;
  const date = new Date(value);
  return Number.isFinite(date.getTime()) ? date.toISOString() : undefined;
}

function byOrder(field) {
  return (a, b) => {
    const aKey = text(a.order_key);
    const bKey = text(b.order_key);
    if (aKey !== bKey) return aKey < bKey ? -1 : 1;
    return (a[field] || 0) - (b[field] || 0);
  };
}

function importComments(comments) {
  return (Array.isArray(comments) ? comments : [])
    .filter(comment => !comment?.is_deleted && text(comment?.content).trim())
    .map(comment => ({
      text: comment.content,
      ...(comment.id ? { externalId: comment.id } : {}),
      date: isoDate(comment.posted_at),
      author: text(comment.posted_uid),
    }));
}

export function parseTodoistApi(data, fields, { forSync = false, linkedImport = false, includeEmptyDiscussion = false } = {}) {
  if (!data?.project || typeof data.project !== 'object' || Array.isArray(data.project) ||
      !Array.isArray(data.sections) || !Array.isArray(data.tasks)) {
    throw new Error('Todoist data must contain a project, sections and tasks');
  }

  const columns = [{ title: 'Inbox' }];
  const names = new Set(['Inbox']);
  const sections = new Map();
  for (const section of data.sections.filter(s => s?.id && !s.is_deleted && !s.is_archived).sort(byOrder('section_order'))) {
    const base = text(section.name).trim() || 'Untitled';
    let title = base;
    for (let n = 2; names.has(title); n += 1) title = `${base} (${n})`;
    names.add(title);
    sections.set(section.id, title);
    columns.push({ title });
  }

  const includeComments = !fields?.length || fields.includes('comments');
  const includeDates = !fields?.length || fields.includes('dates');
  let tasks = [];
  const seen = new Set();
  for (const task of data.tasks.filter(task => !task?.is_deleted).sort(byOrder('child_order'))) {
    if (typeof task?.id !== 'string' || !task.id || seen.has(task.id)) throw new Error('Todoist task IDs must be unique');
    seen.add(task.id);
    const due = isoDate(task.due?.datetime || task.due?.date);
    const deadline = isoDate(task.deadline?.date);
    const completed = task.checked === true ? isoDate(task.completed_at) : undefined;
    const comments = includeComments ? importComments(task.comments) : [];
    tasks.push({
      ref: task.id,
      externalId: task.id,
      title: text(task.content).trim() || 'Untitled',
      description: text(task.description),
      column_name: sections.get(task.section_id) || 'Inbox',
      swimlane_name: DEFAULT_SWIMLANE,
      tags: Array.isArray(task.labels) ? task.labels.filter(label => typeof label === 'string' && label.trim()) : [],
      ...(comments.length ? { comments } : {}),
      ...(task.parent_id === null || (typeof task.parent_id === 'string' && task.parent_id)
        ? { parent_ref: task.parent_id } : {}),
      ...(includeDates && (deadline || due) ? { date_due: deadline || due } : {}),
      ...(includeDates && deadline && due ? { date_started: due } : {}),
      ...(task.checked === true ? { archived: true, due_complete: true } : {}),
      ...(includeDates && completed ? { date_end: completed } : {}),
    });
  }

  // Linked cards and their merge baselines must agree with List Sync on
  // floating times, deadlines and explicit clears. Keep omitted dates unknown.
  if (linkedImport && includeDates) {
    tasks = addTodoistSyncDates(data, tasks, ['startDate', 'dueDate']);
    for (const task of tasks) {
      if (task.startDate) task.date_started = task.startDate;
      if (task.dueDate) task.date_due = task.dueDate;
    }
  }

  const name = text(data.project.name).trim() || 'Todoist';
  const projectComments = includeComments ? importComments(data.projectComments) : [];
  if (projectComments.length || (forSync && includeEmptyDiscussion && includeComments && Array.isArray(data.projectComments))) {
    const externalId = forSync ? todoistDiscussionId(data.project.id) : undefined;
    tasks.push({ title: name, column_name: 'Inbox', swimlane_name: DEFAULT_SWIMLANE, comments: projectComments,
      ...(externalId ? { externalId } : {}) });
  }
  return {
    board: { name, description: text(data.project.description) },
    importStatusIds: Object.fromEntries([...sections]
      .filter(([id]) => typeof id === 'string' && /^[A-Za-z0-9]{1,128}$/.test(id))
      .map(([id, title]) => [title, id])),
    columns,
    swimlanes: [{ name: DEFAULT_SWIMLANE }],
    tasks,
    ...(data.incompleteCompletionHistory === true ? { unsupported: [{
      path: '/tasks',
      reason: 'Todoist did not provide a project creation date. Only the last 84 days of completion history were requested.',
    }] } : {}),
  };
}
