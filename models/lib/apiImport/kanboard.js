import { kanboardAttempts } from '../apiReadBackoff.js';
import { assigneeEmailSnapshots } from '../notionSyncMembers.js';

// Kanboard's JSON-RPC API, with every request sent by the caller's guard.
const MAX_PROJECTS = 5000;
const MAX_TASKS = 20000;

function idOf(value) {
  const id = typeof value === 'string' && /^[1-9]\d*$/.test(value) ? Number(value) : value;
  return Number.isSafeInteger(id) && id > 0 ? id : undefined;
}

export function kanboardEndpoint({ url, username, token }) {
  const base = new URL(url);
  if (!['https:', 'http:'].includes(base.protocol) || base.username || base.password || base.search || base.hash ||
      typeof username !== 'string' || !username.trim() || username.includes(':') || typeof token !== 'string' || !token) {
    throw new Error('Provide a Kanboard URL, username and API token.');
  }
  const endpoint = base.href.replace(/\/+$/, '').replace(/\/jsonrpc\.php$/, '') + '/jsonrpc.php';
  const headers = { Authorization: 'Basic ' + Buffer.from(username + ':' + token).toString('base64') };
  return { endpoint, headers };
}

function client(credentials, request) {
  const { endpoint, headers } = kanboardEndpoint(credentials);
  let id = 0;
  return async (method, params) => {
    const body = { jsonrpc: '2.0', method, id: ++id, ...(params ? { params } : {}) };
    // JSON-RPC uses POST for reads and writes alike. Only retry reads.
    const attempts = kanboardAttempts(endpoint, request.kanboardJob, !method.startsWith('get'));
    let response;
    for (;;) {
      await attempts.before();
      try {
        response = await request(endpoint, { method: 'POST', headers, body });
        break;
      } catch (error) {
        await attempts.failed(error);
      }
    }
    if (response?.jsonrpc !== '2.0' || response.id !== body.id || response.error || !Object.hasOwn(response, 'result')) {
      throw new Error('Kanboard did not return a valid result for ' + method + '.');
    }
    return response.result;
  };
}

export async function list(credentials, request) {
  const procedure = credentials.username === 'jsonrpc' ? 'getAllProjects' : 'getMyProjects';
  const projects = await client(credentials, request)(procedure);
  if (!Array.isArray(projects) || projects.length > MAX_PROJECTS) throw new Error('Invalid Kanboard project list.');
  return projects.flatMap(project => {
    const id = idOf(project?.id);
    return id ? [{ id: String(id), name: typeof project.name === 'string' && project.name.trim() ? project.name : String(id) }] : [];
  });
}

async function readKanboardMemberSnapshots(rpc, tasks) {
  const ids = [...new Set(tasks.map(task => idOf(task.owner_id)).filter(Boolean))];
  const profiles = new Map();
  for (let offset = 0; offset < ids.length; offset += 6) {
    await Promise.all(ids.slice(offset, offset + 6).map(async id => {
      let profile;
      try {
        profile = await rpc('getUser', { user_id: id });
      } catch (error) {
        if (error?.status === 403 || error?.status === 404) return;
        throw error;
      }
      if (idOf(profile?.id) === id && ![false, 0, '0'].includes(profile.is_active)) {
        profiles.set(id, { email: profile.email });
      }
    }));
  }
  const assignments = tasks.map(task => ({ id: String(idOf(task.id)), ownerId: task.owner_id }));
  return assigneeEmailSnapshots(assignments, 'id', task => {
    if (task.ownerId === undefined) return undefined;
    if ([0, '0', null].includes(task.ownerId)) return [];
    return [profiles.get(idOf(task.ownerId))];
  });
}

function syncTarget(value) {
  const [project, column, extra] = String(value || '').split('/');
  const projectId = idOf(project);
  const columnId = idOf(column);
  if (!projectId || extra !== undefined || (column !== undefined && !columnId)) {
    throw new Error('Choose a Kanboard project or project/column.');
  }
  return { projectId, columnId };
}

async function confirmProject(rpc, project_id) {
  const board = await rpc('getProjectById', { project_id });
  if (idOf(board?.id) !== project_id) throw new Error('Kanboard did not confirm the selected project.');
  return board;
}

function columnChoices(columns, projectId) {
  if (!Array.isArray(columns) || columns.length > MAX_TASKS) throw new Error('Invalid Kanboard column list.');
  const seen = new Set();
  return columns.map(column => {
    const id = idOf(column?.id);
    if (!id || seen.has(id) || (column.project_id !== undefined && idOf(column.project_id) !== projectId) ||
        typeof column.title !== 'string' || !column.title.trim()) throw new Error('Invalid Kanboard project column.');
    seen.add(id);
    return { id: projectId + '/' + id, name: column.title.trim() };
  });
}

// Keep the column order used by parseKanboard, including empty columns.
// A partial or inconsistent snapshot cannot identify the lists safely.
export function kanboardImportMapping(board, projectKey) {
  const projectId = idOf(projectKey);
  if (!projectId || idOf(board.board?.id) !== projectId || !Array.isArray(board.tasks)) return;
  let choices;
  try { choices = columnChoices(board.columns, projectId); }
  catch (_) { return; }
  if (!choices.length) return;
  const indices = new Map(board.columns.map((column, index) => [idOf(column.id), index]));
  const taskColumns = board.tasks.map(task => idOf(task.project_id) === projectId
    ? indices.get(idOf(task.column_id)) : undefined);
  if (taskColumns.includes(undefined)) return;
  return { taskColumns, statusIds: board.columns.map(column => String(column.id)) };
}

export async function listSyncKanboardColumns(credentials, project, request) {
  const projectId = idOf(project);
  if (!projectId) throw new Error('Choose a Kanboard project.');
  const rpc = client(credentials, request);
  await confirmProject(rpc, projectId);
  return columnChoices(await rpc('getColumns', { project_id: projectId }), projectId);
}

export async function fetchForSync(credentials, target, request, fields) {
  const { projectId, columnId } = syncTarget(target);
  return fetchProject(credentials, projectId, request, { people: fields?.includes('kanboardPeople'), columnId, syncFields: fields || [] });
}

export async function fetch(credentials, id, request, options = {}) {
  const projectId = idOf(id);
  if (!projectId) throw new Error('Choose a Kanboard project.');
  return fetchProject(credentials, projectId, request, { people: options.people, importFields: options });
}

async function fetchProject(credentials, project_id, request, { people, columnId, syncFields, importFields }) {
  const rpc = client(credentials, request);
  const scope = { project_id };
  const board = await confirmProject(rpc, project_id);
  const [columns, swimlanes, active, closed] = await Promise.all([
    rpc('getColumns', scope),
    rpc('getAllSwimlanes', scope),
    rpc('getAllTasks', { ...scope, status_id: 1 }),
    rpc('getAllTasks', { ...scope, status_id: 0 }),
  ]);
  if (![columns, swimlanes, active, closed].every(Array.isArray) || !columns.length || active.length + closed.length > MAX_TASKS) {
    throw new Error('Kanboard did not return a complete project.');
  }
  if (columnId && !columnChoices(columns, project_id).some(column => column.id === project_id + '/' + columnId)) {
    throw new Error('Kanboard did not confirm the selected column.');
  }
  const projectTasks = [...active, ...closed];
  const ids = new Set();
  for (const task of projectTasks) {
    const taskId = idOf(task?.id);
    if (!taskId || ids.has(taskId) || idOf(task.project_id) !== project_id || typeof task.title !== 'string') {
      throw new Error('Kanboard returned an invalid or repeated task for the selected project.');
    }
    ids.add(taskId);
  }
  const tasks = columnId ? projectTasks.filter(task => idOf(task.column_id) === columnId) : projectTasks;
  const selected = field => syncFields ? syncFields.includes(field)
    : !Array.isArray(importFields) || !importFields.length || importFields.includes(field);
  const users = !syncFields && selected('people') && tasks.some(task => idOf(task.creator_id) || idOf(task.owner_id))
    ? await rpc('getProjectUsers', scope) : {};
  for (const task of tasks) {
    if (typeof users?.[task.owner_id] === 'string') task.owner_name = users[task.owner_id];
    if (typeof users?.[task.creator_id] === 'string') task.creator_name = users[task.creator_id];
  }
  const categories = selected('labels') || selected('custom-fields') ? await rpc('getAllCategories', scope) : [];
  if (!Array.isArray(categories) || categories.some(row => !idOf(row?.id) || typeof row.name !== 'string' ||
      (row.project_id !== undefined && idOf(row.project_id) !== project_id))) {
    throw new Error('Invalid Kanboard categories.');
  }
  // Limit concurrent requests even when importing many thousands of tasks.
  const reads = [
    ['labels', 'tags', 'getTaskTags'],
    ['checklists', 'subtasks', 'getAllSubtasks'],
    ['comments', 'comments', 'getAllComments'],
    ['description', 'external_links', 'getAllExternalTaskLinks'],
    ...(!syncFields ? [
      ['subtasks', 'links', 'getAllTaskLinks'],
      ['attachments', 'files', 'getAllTaskFiles'],
    ] : []),
    ['custom-fields', 'metadata', 'getTaskMetadata'],
  ].filter(([field]) => selected(field) || (field === 'subtasks' && selected('dependencies')));
  for (let offset = 0; offset < tasks.length && reads.length; offset += 6) {
    await Promise.all(tasks.slice(offset, offset + 6).map(async task => {
      const task_id = idOf(task.id);
      for (const [, key, method] of reads) {
        const rows = await rpc(method, { task_id });
        if (key === 'tags' || key === 'metadata') {
          if (!rows || typeof rows !== 'object' || Object.values(rows).some(value => typeof value !== 'string')) {
            throw new Error('Invalid Kanboard ' + key + '.');
          }
        } else {
          const seen = new Set();
          for (const row of Array.isArray(rows) ? rows : [null]) {
            const id = idOf(row?.id);
            // Internal links point at the other task.
            if (!id || seen.has(id) || (key !== 'links' && row.task_id !== undefined && idOf(row.task_id) !== task_id) ||
                (key === 'subtasks' && (typeof row.title !== 'string' || !row.title.trim() || !['0', '1', '2'].includes(String(row.status)))) ||
                (key === 'comments' && typeof row.comment !== 'string')) {
              throw new Error('Invalid Kanboard ' + key + '.');
            }
            seen.add(id);
          }
        }
        if (key === 'files') {
          // Only references cross the preview, DDP and batch import boundaries.
          // The server downloads each file directly into storage during creation.
          task.kanboardFiles = [];
          task.files = [];
          for (const file of rows) {
            const size = idOf(file.size);
            if (size && idOf(file.task_id) === task_id && typeof file.name === 'string' && file.name.trim()) {
              task.kanboardFiles.push({ kanboardFileId: idOf(file.id), name: file.name, size });
            } else {
              task.files.push({ name: file.name, size: file.size });
            }
          }
        } else {
          task[key] = rows;
        }
      }
    }));
  }
  if (!syncFields) tasks.sort((a, b) => Number(a.position) - Number(b.position));
  return { board: { id: project_id, name: board.name,
    ...(selected('description') && typeof board.description === 'string' ? { description: board.description } : {}) },
    columns, swimlanes, categories, tasks,
    ...(people ? { memberSnapshots: await readKanboardMemberSnapshots(rpc, tasks) } : {}) };
}

export async function updateTask(credentials, projectId, previous, request, changes, assertCurrent) {
  const id = idOf(previous?.id);
  const { projectId: project, columnId } = syncTarget(projectId);
  if (!id || idOf(previous.project_id) !== project || (columnId && idOf(previous.column_id) !== columnId)) throw new Error('Invalid Kanboard task identity.');
  const fields = Object.keys(changes);
  if (!fields.length || fields.some(field => !['title', 'description'].includes(field) ||
      typeof changes[field] !== 'string' || (field === 'title' && !changes[field].trim()))) {
    throw new Error('Invalid Kanboard task update.');
  }
  const rpc = client(credentials, request);
  const matches = task => idOf(task?.id) === id && idOf(task.project_id) === project &&
    (!columnId || idOf(task.column_id) === columnId);
  const current = await rpc('getTask', { task_id: id });
  if (!matches(current) || fields.some(field => current[field] !== previous[field]) ||
      current.is_active !== previous.is_active) return false;
  if (!await assertCurrent()) return false;
  if (await rpc('updateTask', { id, ...changes }) !== true) throw new Error('Kanboard refused the task update.');
  const confirmed = await rpc('getTask', { task_id: id });
  if (!matches(confirmed) || fields.some(field => confirmed[field] !== changes[field])) {
    throw new Error('Kanboard did not confirm the task update.');
  }
  return true;
}
