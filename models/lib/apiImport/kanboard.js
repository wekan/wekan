import { assigneeEmailSnapshots } from '../notionSyncMembers.js';

// Kanboard's JSON-RPC API, with every request sent by the caller's guard.
const MAX_PROJECTS = 5000;
const MAX_TASKS = 20000;

function idOf(value) {
  const id = typeof value === 'string' && /^[1-9]\d*$/.test(value) ? Number(value) : value;
  return Number.isSafeInteger(id) && id > 0 ? id : undefined;
}

function client({ url, username, token }, request) {
  const base = new URL(url);
  if (!['https:', 'http:'].includes(base.protocol) || base.username || base.password || base.search || base.hash ||
      typeof username !== 'string' || !username.trim() || username.includes(':') || typeof token !== 'string' || !token) {
    throw new Error('Provide a Kanboard URL, username and API token.');
  }
  const endpoint = base.href.replace(/\/+$/, '').replace(/\/jsonrpc\.php$/, '') + '/jsonrpc.php';
  const headers = { Authorization: 'Basic ' + Buffer.from(username + ':' + token).toString('base64') };
  let id = 0;
  return async (method, params) => {
    const body = { jsonrpc: '2.0', method, id: ++id, ...(params ? { params } : {}) };
    const response = await request(endpoint, { method: 'POST', headers, body });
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

export function fetchForSync(credentials, id, request, fields) {
  return fetch(credentials, id, request, { people: fields?.includes('kanboardPeople') });
}

export async function fetch(credentials, id, request, { people = false } = {}) {
  const project_id = idOf(id);
  if (!project_id) throw new Error('Choose a Kanboard project.');
  const rpc = client(credentials, request);
  const scope = { project_id };
  const board = await rpc('getProjectById', scope);
  if (idOf(board?.id) !== project_id) throw new Error('Kanboard did not confirm the selected project.');
  const [columns, swimlanes, active, closed] = await Promise.all([
    rpc('getColumns', scope),
    rpc('getAllSwimlanes', scope),
    rpc('getAllTasks', { ...scope, status_id: 1 }),
    rpc('getAllTasks', { ...scope, status_id: 0 }),
  ]);
  if (![columns, swimlanes, active, closed].every(Array.isArray) || !columns.length || active.length + closed.length > MAX_TASKS) {
    throw new Error('Kanboard did not return a complete project.');
  }
  const tasks = [...active, ...closed];
  const ids = new Set();
  for (const task of tasks) {
    const taskId = idOf(task?.id);
    if (!taskId || ids.has(taskId) || idOf(task.project_id) !== project_id || typeof task.title !== 'string') {
      throw new Error('Kanboard returned an invalid or repeated task for the selected project.');
    }
    ids.add(taskId);
  }
  return { board: { id: project_id, name: board.name }, columns, swimlanes, tasks,
    ...(people ? { memberSnapshots: await readKanboardMemberSnapshots(rpc, tasks) } : {}) };
}

export async function updateTask(credentials, projectId, previous, request, changes, assertCurrent) {
  const id = idOf(previous?.id);
  const project = idOf(projectId);
  if (!id || !project || idOf(previous.project_id) !== project) throw new Error('Invalid Kanboard task identity.');
  const fields = Object.keys(changes);
  if (!fields.length || fields.some(field => !['title', 'description'].includes(field) ||
      typeof changes[field] !== 'string' || (field === 'title' && !changes[field].trim()))) {
    throw new Error('Invalid Kanboard task update.');
  }
  const rpc = client(credentials, request);
  const matches = task => idOf(task?.id) === id && idOf(task.project_id) === project;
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
