import { distinctTaskListTitles } from '../taskListTitles.js';
// Todoist API v1: https://developer.todoist.com/api/v1/
import { assigneeEmailSnapshots } from '../notionSyncMembers.js';

const API = 'https://api.todoist.com/api/v1';
export const MAX_TODOIST_ITEMS = 20000;
// '~' is a local mapping key, never a Todoist section ID.
const NO_SECTION = '~';
const inSection = (task, sectionId) => task.section_id === (sectionId === NO_SECTION ? null : sectionId);
const PAGE_SIZE = 200;
const MAX_PAGES = 200;
const HISTORY_WINDOW_MS = 84 * 24 * 60 * 60 * 1000;
const MAX_HISTORY_WINDOWS = 150;

function get(credentials, request, path) {
  const token = credentials?.token?.trim();
  if (!token) throw new Error('A Todoist API token is required');
  return request(API + path, { method: 'GET', headers: { Authorization: `Bearer ${token}`, Accept: 'application/json' } });
}

async function readPages(credentials, request, collection, projectId, taskId, history, sectionId) {
  const rows = new Map();
  const seen = new Set();
  const query = new URLSearchParams({ limit: String(PAGE_SIZE) });
  if (projectId) query.set('project_id', projectId);
  if (taskId) query.set('task_id', taskId);
  if (sectionId && sectionId !== NO_SECTION) query.set('section_id', sectionId);
  if (history) {
    query.set('since', new Date(history.since).toISOString());
    query.set('until', new Date(history.until).toISOString());
    query.set('limit', '50');
  }
  for (let page = 0; page < MAX_PAGES; page += 1) {
    const response = await get(credentials, request, `/${collection}?${query}`);
    const items = history ? response?.items : response?.results;
    if (!Array.isArray(items) ||
        (response.next_cursor !== null && (typeof response.next_cursor !== 'string' || !response.next_cursor))) {
      throw new Error('Todoist returned an invalid page');
    }
    for (const row of items) {
      const commentTaskId = row?.task_id || row?.item_id;
      if (typeof row?.id !== 'string' || !row.id ||
          (projectId && (collection !== 'comments' || row.project_id != null) && row.project_id !== projectId) ||
          (sectionId && sectionId !== NO_SECTION && !inSection(row, sectionId)) ||
          (taskId && commentTaskId !== taskId) ||
          (collection === 'comments' && projectId && commentTaskId != null)) {
        throw new Error('Todoist returned an invalid item');
      }
      if (history) {
        const completed = Date.parse(row.completed_at);
        if (!Number.isFinite(completed) || completed < history.since || completed >= history.until) {
          throw new Error('Todoist returned an invalid completion time');
        }
        const previous = rows.get(row.id);
        if (previous && Date.parse(previous.completed_at) >= completed) continue;
      }
      rows.set(row.id, row);
      if (rows.size > MAX_TODOIST_ITEMS) throw new Error('Todoist returned too many items');
    }
    const next = response.next_cursor;
    if (next === null) {
      // Filter after deduplication so a later move or completion in a
      // numbered section supersedes an earlier unsectioned record.
      const result = [...rows.values()];
      return sectionId === NO_SECTION ? result.filter(row => inSection(row, sectionId)) : result;
    }
    if (seen.has(next)) throw new Error('Todoist repeated a page cursor');
    seen.add(next);
    query.set('cursor', next);
  }
  throw new Error('Todoist pagination did not finish');
}

export async function list(credentials, request) {
  const projects = await readPages(credentials, request, 'projects');
  return projects.filter(project => !project.is_archived && !project.is_deleted)
    .map(project => ({ id: project.id, name: project.name || project.id }));
}

async function readCompleted(credentials, request, project, tasks, sectionId) {
  const until = Date.now();
  const created = Date.parse(project.created_at);
  const knownStart = Number.isFinite(created) && created <= until;
  const since = knownStart ? created : until - HISTORY_WINDOW_MS;
  const completed = new Map();
  const active = new Set(tasks.map(task => task.id));
  let windows = 0;
  for (let end = until; end > since;) {
    if (++windows > MAX_HISTORY_WINDOWS) throw new Error('Todoist completion history is too long');
    const start = Math.max(since, end - HISTORY_WINDOW_MS);
    const items = await readPages(credentials, request, 'tasks/completed/by_completion_date', project.id,
      undefined, { since: start, until: end }, sectionId);
    for (const item of items) {
      // Reopened and recurring tasks can have both an active record and old
      // completions. Use the active record, or the newest completion, per ID.
      if (active.has(item.id) || completed.has(item.id) || item.is_deleted) continue;
      completed.set(item.id, { ...item, checked: true });
      if (active.size + completed.size > MAX_TODOIST_ITEMS) throw new Error('Todoist returned too many items');
    }
    end = start;
  }
  return { tasks: [...tasks, ...completed.values()], incompleteCompletionHistory: !knownStart };
}

function syncTarget(value) {
  const [projectId, sectionId, extra] = String(value || '').split('/');
  if (!/^[A-Za-z0-9]+$/.test(projectId) || extra !== undefined ||
      (sectionId !== undefined && sectionId !== NO_SECTION && !/^[A-Za-z0-9]+$/.test(sectionId))) {
    throw new Error('Choose a Todoist project or project/section');
  }
  return { projectId, sectionId };
}

async function confirmProject(credentials, id, request) {
  if (typeof id !== 'string' || !/^[A-Za-z0-9]+$/.test(id)) throw new Error('Choose a Todoist project');
  const project = await get(credentials, request, `/projects/${id}`);
  if (project?.id !== id || project.is_archived || project.is_deleted) {
    throw new Error('Todoist did not return the selected active project');
  }
  return project;
}

function activeSection(section) {
  return /^[A-Za-z0-9]+$/.test(section.id) && !section.is_archived && !section.is_deleted;
}

export async function listSyncTodoistSections(credentials, id, request) {
  await confirmProject(credentials, id, request);
  const sections = await readPages(credentials, request, 'sections', id);
  const names = new Map(sections.filter(activeSection).map(section => [
    section.id, typeof section.name === 'string' && section.name.trim() ? section.name.trim() : section.id,
  ]));
  names.set(NO_SECTION, 'section_id=null');
  return [...distinctTaskListTitles(names)].map(([sectionId, name]) => ({ id: id + '/' + sectionId, name }));
}

async function fetchProject(credentials, id, request, fields, includeHistory, sectionId) {
  const project = await confirmProject(credentials, id, request);
  const [sections, activeTasks] = await Promise.all([
    readPages(credentials, request, 'sections', id),
    readPages(credentials, request, 'tasks', id, undefined, undefined, sectionId),
  ]);
  if (sectionId && sectionId !== NO_SECTION && !sections.some(section => section.id === sectionId && activeSection(section))) {
    throw new Error('Todoist did not confirm the selected active section');
  }
  const { tasks, incompleteCompletionHistory } = includeHistory
    ? await readCompleted(credentials, request, project, activeTasks, sectionId) : { tasks: activeTasks };
  let projectComments;
  if (fields?.includes('comments')) {
    if (!sectionId) projectComments = await readPages(credentials, request, 'comments', id);
    const commentedTasks = tasks.filter(task => task.note_count > 0 && !task.is_deleted);
    let commentCount = projectComments?.length || 0;
    for (let index = 0; index < commentedTasks.length; index += 4) {
      await Promise.all(commentedTasks.slice(index, index + 4).map(async task => {
        const comments = await readPages(credentials, request, 'comments', undefined, task.id);
        commentCount += comments.length;
        if (commentCount > MAX_TODOIST_ITEMS) throw new Error('Todoist returned too many comments');
        task.comments = comments;
      }));
    }
  }
  return {
    project, sections, tasks,
    ...(incompleteCompletionHistory ? { incompleteCompletionHistory } : {}),
    ...(projectComments ? { projectComments } : {}),
  };
}

export function fetch(credentials, id, request, fields) {
  return fetchProject(credentials, id, request, fields, true);
}

export async function fetchForSync(credentials, target, request, fields) {
  const { projectId: id, sectionId } = syncTarget(target);
  const data = await fetchProject(credentials, id, request, fields, false, sectionId);
  if (!fields?.includes('todoistPeople')) return data;
  const tasks = data.tasks.filter(task => !task.is_deleted);
  const assigneeIds = new Set(tasks.map(task => task.responsible_uid)
    .filter(uid => typeof uid === 'string' && uid.length > 0));
  const profiles = new Map();
  if (assigneeIds.size) {
    try {
      const collaborators = await readPages(credentials, request, `projects/${id}/collaborators`);
      for (const collaborator of collaborators) {
        if (assigneeIds.has(collaborator.id)) profiles.set(collaborator.id, { email: collaborator.email });
      }
    } catch (error) {
      if (error?.status !== 403 && error?.status !== 404) throw error;
    }
  }
  data.memberSnapshots = assigneeEmailSnapshots(tasks, 'id', task => {
    const uid = task.responsible_uid;
    if (uid === null || uid === '') return [];
    if (typeof uid === 'string') return [profiles.get(uid)];
    return undefined;
  });
  return data;
}

export async function confirmedTodoistSectionCompletions(credentials, target, request, candidates) {
  const { projectId, sectionId } = syncTarget(target);
  const completed = new Set();
  if (!sectionId || !candidates.size) return completed;
  const until = Date.now();
  const receipts = await readPages(credentials, request, 'tasks/completed/by_completion_date', projectId,
    undefined, { since: until - HISTORY_WINDOW_MS, until }, sectionId).catch(error => {
    if ([403, 404].includes(error.status)) return [];
    throw error;
  });
  // An old completion receipt can coexist with a reopened or recurring task.
  // Verify that the task is absent from the active-task endpoint as well.
  for (const receipt of receipts.filter(row => candidates.has(row.id) &&
    /^[A-Za-z0-9]+$/.test(row.id) && !row.is_deleted && row.due?.is_recurring !== true).slice(0, 100)) {
    await get(credentials, request, '/tasks/' + receipt.id).catch(error => {
      if (error.status === 404) completed.add(receipt.id);
      else if (error.status !== 403) throw error;
    });
  }
  return completed;
}

export async function assertTodoistTaskScope(credentials, id, target, request) {
  const { projectId, sectionId } = syncTarget(target);
  if (!sectionId) return;
  if (typeof id !== 'string' || !/^[A-Za-z0-9]+$/.test(id)) throw new Error('Invalid Todoist task ID');
  const task = await get(credentials, request, `/tasks/${id}`);
  if (task?.id !== id || task.project_id !== projectId || !inSection(task, sectionId) || task.is_deleted) {
    throw new Error('Todoist task moved out of the selected section');
  }
}

export async function updateTask(credentials, id, target, request, body, assertCurrent) {
  const { projectId, sectionId } = syncTarget(target);
  if (typeof id !== 'string' || !/^[A-Za-z0-9]+$/.test(id)) throw new Error('Invalid Todoist task ID');
  const token = credentials?.token?.trim();
  if (!token) throw new Error('A Todoist API token is required');
  if (sectionId) {
    await assertTodoistTaskScope(credentials, id, target, request);
    await assertCurrent();
  }
  const task = await request(`${API}/tasks/${id}`, { method: 'POST', headers: { Authorization: `Bearer ${token}` }, body });
  if (task?.id !== id || task.project_id !== projectId || (sectionId && !inSection(task, sectionId)) ||
      (body.content !== undefined && typeof task.content !== 'string') ||
      (body.description !== undefined && typeof task.description !== 'string')) {
    throw new Error('Todoist did not return the updated task');
  }
  return task;
}

async function sendSyncCommand(credentials, request, command) {
  const token = credentials?.token?.trim();
  if (!token) throw new Error('A Todoist API token is required');
  return request(`${API}/sync`, {
    method: 'POST', headers: { Authorization: `Bearer ${token}` },
    body: new URLSearchParams({ commands: JSON.stringify([command]) }),
  });
}

export async function addComment(credentials, request, commandId, target, content) {
  const command = { type: 'note_add', uuid: commandId, temp_id: commandId, args: { ...target, content } };
  const result = await sendSyncCommand(credentials, request, command);
  const id = result?.temp_id_mapping?.[commandId];
  if (result?.sync_status?.[commandId] !== 'ok' || typeof id !== 'string' || !id) {
    throw new Error('Todoist did not confirm the comment');
  }
  return id;
}

export async function setTaskClosed(credentials, id, target, request, closed, assertCurrent, archivedAt) {
  const { projectId, sectionId } = syncTarget(target);
  if (typeof id !== 'string' || !/^[A-Za-z0-9]+$/.test(id)) throw new Error('Invalid Todoist task ID');
  let task;
  try {
    task = await get(credentials, request, `/tasks/${id}`);
  } catch (error) {
    if (closed || error.status !== 404) throw error;
    // GET /tasks/:id only returns active tasks. Verify a completed task
    // against the same project's completion history before reopening it.
    if (!(archivedAt instanceof Date) || !Number.isFinite(archivedAt.getTime())) throw error;
    const history = await readCompleted(credentials, request, { id: projectId, created_at: archivedAt.toISOString() }, [], sectionId);
    task = history.tasks.find(item => item.id === id);
  }
  if (task?.id !== id || task.project_id !== projectId || (sectionId && !inSection(task, sectionId)) || task.is_deleted || typeof task.checked !== 'boolean') {
    throw new Error('Todoist did not return the selected task state');
  }
  if (task.checked === closed) return;
  if (task.due?.is_recurring) throw new Error('Recurring Todoist tasks must be completed in Todoist.');
  await assertCurrent();
  await request(`${API}/tasks/${id}/${closed ? 'close' : 'reopen'}`, {
    method: 'POST', headers: { Authorization: `Bearer ${credentials.token.trim()}` },
  });
}


export function recurringOccurrence(task) {
  const date = task?.due?.datetime || task?.due?.date;
  return task?.checked === false && task.due?.is_recurring === true && typeof date === 'string' && date
    ? date : undefined;
}

// Todoist derives the next occurrence from its own recurrence rule. The
// caller must reuse the same UUID when retrying an unconfirmed completion.
export async function completeRecurringOccurrence({
  credentials, request, id, projectId: target, occurrence, commandId, assertCurrent,
}) {
  const { projectId, sectionId } = syncTarget(target);
  if (typeof id !== 'string' || !/^[A-Za-z0-9]+$/.test(id)) throw new Error('Invalid Todoist task ID');
  if (typeof commandId !== 'string' || !/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(commandId)) {
    throw new Error('Invalid Todoist command UUID');
  }
  if (typeof occurrence !== 'string' || !occurrence) throw new Error('Missing Todoist recurring occurrence');
  const task = await get(credentials, request, `/tasks/${id}`);
  if (task?.id !== id || task.project_id !== projectId || (sectionId && !inSection(task, sectionId)) || task.is_deleted || typeof task.checked !== 'boolean') {
    throw new Error('Todoist did not return the selected task state');
  }
  if (recurringOccurrence(task) !== occurrence) return false;
  await assertCurrent();
  const result = await sendSyncCommand(credentials, request, {
    type: 'item_close', uuid: commandId, args: { id },
  });
  if (result?.sync_status?.[commandId] !== 'ok') throw new Error('Todoist did not confirm the recurring completion');
  return true;
}
