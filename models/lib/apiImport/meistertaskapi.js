const API_ROOT = 'https://www.meistertask.com/api';
const PAGE_SIZE = 100;
const MAX_PAGES = 200;

const validId = id => Number.isSafeInteger(id) && id > 0;
const validName = name => typeof name === 'string' && Boolean(name.trim());

function client({ token }, request) {
  if (!validName(token)) throw new Error('Enter a MeisterTask access token');
  const headers = { Authorization: 'Bearer ' + token.trim(), Accept: 'application/json' };
  return async (path, status) => {
    const rows = new Map();
    for (let page = 1; page <= MAX_PAGES; page += 1) {
      const query = new URLSearchParams({ items: String(PAGE_SIZE), page: String(page), sort: 'id' });
      if (status) query.set('status', status);
      const batch = await request(API_ROOT + path + '?' + query, { method: 'GET', headers });
      if (!Array.isArray(batch) || batch.length > PAGE_SIZE) throw new Error('Invalid MeisterTask collection');
      for (const row of batch) {
        if (!validId(row?.id) || rows.has(row.id)) throw new Error('Invalid or repeated MeisterTask record');
        rows.set(row.id, row);
      }
      if (!batch.length) return [...rows.values()];
    }
    throw new Error('MeisterTask pagination did not finish');
  };
}

export async function list(credentials, request) {
  const projects = await client(credentials, request)('/projects');
  return projects.filter(project => validName(project.name)).map(project => ({ id: String(project.id), name: project.name.trim() }));
}

async function readSubtasks(project, tasks, request, token) {
  const maxRequests = 500;
  const byId = new Map(tasks.map(task => [task.id, task]));
  const parents = new Map();
  let complete = true;
  const headers = { Authorization: 'Bearer ' + token.trim(), Accept: 'application/json' };
  for (let index = 0; index < tasks.length; index += 1) {
    if (index >= maxRequests) {
      complete = false;
      break;
    }
    const parent = tasks[index];
    const children = await request(API_ROOT + '/tasks/' + parent.id + '/subtasks', { method: 'GET', headers }).catch(error => {
      if (![403, 404].includes(error.status)) throw error;
      return undefined;
    });
    if (children === undefined) {
      complete = false;
      continue;
    }
    if (!Array.isArray(children) || children.length > PAGE_SIZE * MAX_PAGES) throw new Error('Invalid MeisterTask subtasks');
    for (const child of children) {
      if (!validId(child?.id) || child.project_id !== project.id || !validName(child.name) ||
          ![1, 2, 8, 18].includes(child.status)) throw new Error('Invalid MeisterTask subtask');
      if (child.status === 8) continue;
      if (parents.has(child.id)) throw new Error('Repeated MeisterTask subtask');
      for (let ancestor = parent.id; ancestor !== undefined; ancestor = parents.get(ancestor)) {
        if (ancestor === child.id) throw new Error('Cyclic MeisterTask subtasks');
      }
      parents.set(child.id, parent.id);
      if (!byId.has(child.id)) {
        if (tasks.length >= PAGE_SIZE * MAX_PAGES) throw new Error('MeisterTask task limit exceeded');
        byId.set(child.id, child);
        tasks.push(child);
      }
    }
  }
  return {
    tasks: tasks.map(task => ({
      ...task,
      ...(parents.has(task.id) || complete ? { parentId: parents.get(task.id) ?? null } : {}),
    })),
    ...(!complete ? { subtasksIncomplete: true } : {}),
  };
}

export async function fetch(credentials, projectId, request, fields) {
  if (typeof projectId !== 'string' || !/^[1-9]\d{0,15}$/.test(projectId) || !validId(Number(projectId))) {
    throw new Error('Choose a MeisterTask project');
  }
  const get = client(credentials, request);
  const project = (await get('/projects')).find(row => String(row.id) === projectId && validName(row.name));
  if (!project) throw new Error('MeisterTask did not confirm the project');
  const sections = (await get('/sections')).filter(section => section.project_id === project.id && validName(section.name));
  const tasks = [];
  const seen = new Set();
  for (const [status, code] of [['open', 1], ['completed', 2], ['completed_archived', 18]]) {
    for (const row of await get('/tasks', status)) {
      if (row.project_id !== project.id) continue;
      if (row.status !== code || !validName(row.name) || seen.has(row.id)) throw new Error('Invalid MeisterTask project task');
      tasks.push(row);
      seen.add(row.id);
    }
  }
  const hierarchy = !fields?.length || fields.includes('subtasks')
    ? await readSubtasks(project, tasks, request, credentials.token) : { tasks };
  return { meistertask: true, project, sections, ...hierarchy };
}
