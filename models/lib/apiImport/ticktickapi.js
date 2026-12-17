const API = 'https://api.ticktick.com/open/v1';
// Local mapping key outside the TickTick ID alphabet.
const NO_COLUMN = '~';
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

async function readProject(credentials, id, request) {
  if (!validTickTickId(id)) throw new Error('Invalid TickTick project ID.');
  const data = await get(credentials, request, '/project/' + encodeURIComponent(id) + '/data');
  if (data?.project?.id !== id) throw new Error('TickTick returned a different project.');
  validateTickTickProject(data);
  return data;
}

export async function listSyncTickTickColumns(credentials, projectId, request) {
  const { columns = [] } = await readProject(credentials, projectId, request);
  const choices = columns.map(({ id, name }) => ({ id: projectId + '/' + id, name }));
  if (columns.length) choices.push({ id: projectId + '/' + NO_COLUMN, name: 'columnId=null/empty' });
  return choices;
}

export async function fetchForSync(credentials, key, request) {
  const [projectId, columnId, ...extra] = key.split('/');
  if (extra.length || (columnId !== undefined && columnId !== NO_COLUMN && !validTickTickId(columnId))) throw new Error('Invalid TickTick column ID.');
  const data = await readProject(credentials, projectId, request);
  if (!columnId) return data;
  const column = data.columns?.find(row => row.id === columnId);
  if (!column && (columnId !== NO_COLUMN || !data.columns?.length)) throw new Error('The TickTick column is no longer available.');
  if (data.tasks.length && !data.tasks.some(task => Object.hasOwn(task, 'columnId'))) {
    throw new Error('TickTick did not provide task column assignments.');
  }
  const columnIds = new Set(data.columns.map(row => row.id));
  if (data.tasks.some(({ columnId: assigned }) => assigned != null && assigned !== '' && !columnIds.has(assigned))) {
    throw new Error('TickTick returned a task linked to an unknown column.');
  }
  if (columnId === NO_COLUMN) {
    // An omitted assignment cannot confirm a move.
    return { ...data, columns: [], tasks: data.tasks.filter(task => task.columnId === null || task.columnId === '') };
  }
  return { ...data, columns: [column], tasks: data.tasks.filter(task => task.columnId === columnId) };
}

export function validateTickTickProject(data) {
  const { project, tasks, columns } = data || {};
  if (!validTickTickId(project?.id) || typeof project.name !== 'string' || !project.name.trim() ||
      !Array.isArray(tasks) || tasks.length > MAX_RECORDS ||
      (columns !== undefined && (!Array.isArray(columns) || columns.length > MAX_RECORDS))) {
    throw new Error('Invalid TickTick project data.');
  }
  const columnIds = new Set();
  for (const column of columns || []) {
    if (!validTickTickId(column?.id) || columnIds.has(column.id) ||
        (column.projectId !== undefined && column.projectId !== project.id) ||
        typeof column.name !== 'string' || !column.name.trim()) throw new Error('Invalid or repeated TickTick column.');
    columnIds.add(column.id);
  }
  const seen = new Set();
  for (const task of tasks) {
    if (!validTickTickId(task?.id) || seen.has(task.id) || task.projectId !== project.id ||
        typeof task.title !== 'string' || !task.title.trim()) throw new Error('Invalid or repeated TickTick task.');
    seen.add(task.id);
  }
}

export { readProject as fetch };
