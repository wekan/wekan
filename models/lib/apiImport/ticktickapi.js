const API = 'https://api.ticktick.com/open/v1';
const MAX_RECORDS = 20000;

export function validTickTickId(id) {
  return typeof id === 'string' && /^[A-Za-z0-9_-]{1,128}$/.test(id);
}

function get(credentials, request, path) {
  return request(API + path, { method: 'GET', headers: {
    Authorization: 'Bearer ' + credentials.token, Accept: 'application/json',
  } });
}

export async function list(credentials, request) {
  const projects = await get(credentials, request, '/project');
  if (!Array.isArray(projects) || projects.length > MAX_RECORDS) throw new Error('Invalid TickTick projects.');
  const seen = new Set();
  return projects.filter(project => {
    if (!validTickTickId(project?.id) || typeof project.name !== 'string' || !project.name.trim() || seen.has(project.id)) {
      throw new Error('Invalid or repeated TickTick project.');
    }
    seen.add(project.id);
    return project.closed !== true;
  }).map(({ id, name }) => ({ id, name }));
}

export async function fetch(credentials, id, request) {
  if (!validTickTickId(id)) throw new Error('Invalid TickTick project ID.');
  const data = await get(credentials, request, '/project/' + encodeURIComponent(id) + '/data');
  if (data?.project?.id !== id) throw new Error('TickTick returned a different project.');
  validateTickTickProject(data);
  return data;
}

export function validateTickTickProject(data) {
  const { project, tasks, columns } = data || {};
  if (!validTickTickId(project?.id) || typeof project.name !== 'string' || !project.name.trim() ||
      !Array.isArray(tasks) || tasks.length > MAX_RECORDS ||
      (columns !== undefined && (!Array.isArray(columns) || columns.length > MAX_RECORDS))) {
    throw new Error('Invalid TickTick project data.');
  }
  const seen = new Set();
  for (const task of tasks) {
    if (!validTickTickId(task?.id) || seen.has(task.id) || task.projectId !== project.id ||
        typeof task.title !== 'string' || !task.title.trim()) throw new Error('Invalid or repeated TickTick task.');
    seen.add(task.id);
  }
}
