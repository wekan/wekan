// Todoist API v1: https://developer.todoist.com/api/v1/
const API = 'https://api.todoist.com/api/v1';
export const MAX_TODOIST_ITEMS = 20000;
const PAGE_SIZE = 200;
const MAX_PAGES = 200;

function get(credentials, request, path) {
  const token = credentials?.token?.trim();
  if (!token) throw new Error('A Todoist API token is required');
  return request(API + path, { method: 'GET', headers: { Authorization: `Bearer ${token}`, Accept: 'application/json' } });
}

async function readPages(credentials, request, collection, projectId, taskId) {
  const rows = new Map();
  const seen = new Set();
  const query = new URLSearchParams({ limit: String(PAGE_SIZE) });
  if (projectId) query.set('project_id', projectId);
  if (taskId) query.set('task_id', taskId);
  for (let page = 0; page < MAX_PAGES; page += 1) {
    const response = await get(credentials, request, `/${collection}?${query}`);
    if (!Array.isArray(response?.results) ||
        (response.next_cursor !== null && (typeof response.next_cursor !== 'string' || !response.next_cursor))) {
      throw new Error('Todoist returned an invalid page');
    }
    for (const row of response.results) {
      const commentTaskId = row?.task_id || row?.item_id;
      if (typeof row?.id !== 'string' || !row.id ||
          (projectId && (collection !== 'comments' || row.project_id != null) && row.project_id !== projectId) ||
          (taskId && commentTaskId !== taskId) ||
          (collection === 'comments' && projectId && commentTaskId != null)) {
        throw new Error('Todoist returned an invalid item');
      }
      rows.set(row.id, row);
      if (rows.size > MAX_TODOIST_ITEMS) throw new Error('Todoist returned too many items');
    }
    const next = response.next_cursor;
    if (next === null) return [...rows.values()];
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

export async function fetch(credentials, id, request, fields) {
  if (typeof id !== 'string' || !/^[A-Za-z0-9]+$/.test(id)) throw new Error('Choose a Todoist project');
  const project = await get(credentials, request, `/projects/${id}`);
  if (project?.id !== id || project.is_archived || project.is_deleted) {
    throw new Error('Todoist did not return the selected active project');
  }
  const [sections, tasks] = await Promise.all([
    readPages(credentials, request, 'sections', id),
    readPages(credentials, request, 'tasks', id),
  ]);
  let projectComments;
  if (fields?.includes('comments')) {
    projectComments = await readPages(credentials, request, 'comments', id);
    const commentedTasks = tasks.filter(task => task.note_count > 0 && !task.is_deleted);
    let commentCount = projectComments.length;
    for (let index = 0; index < commentedTasks.length; index += 4) {
      await Promise.all(commentedTasks.slice(index, index + 4).map(async task => {
        const comments = await readPages(credentials, request, 'comments', undefined, task.id);
        commentCount += comments.length;
        if (commentCount > MAX_TODOIST_ITEMS) throw new Error('Todoist returned too many comments');
        task.comments = comments;
      }));
    }
  }
  return { project, sections, tasks, ...(projectComments ? { projectComments } : {}) };
}
