import { teamworkId } from '../teamworkApiFormat.js';

const PAGE_SIZE = 100;
const MAX_PAGES = 200;

function client({ url, token }, request) {
  const base = new URL(url);
  const loopback = ['localhost', '127.0.0.1', '[::1]'].includes(base.hostname);
  if ((base.protocol !== 'https:' && !(base.protocol === 'http:' && loopback)) || base.pathname !== '/' ||
      base.username || base.password || base.search || base.hash ||
      typeof token !== 'string' || !token || /[:\x00-\x20\x7f]/.test(token)) {
    throw new Error('Provide the Teamwork site URL and API key.');
  }
  const headers = { Authorization: 'Basic ' + Buffer.from(token + ':').toString('base64') };
  return path => request(base.origin + '/projects/api/v3/' + path, { method: 'GET', headers });
}

async function pages(get, path, key, query = {}) {
  const items = [];
  const ids = new Set();
  for (let page = 1; page <= MAX_PAGES; page++) {
    const params = new URLSearchParams({ ...query, page: String(page), pageSize: String(PAGE_SIZE) });
    const data = await get(path + '?' + params);
    const rows = data?.[key];
    const info = data?.meta?.page;
    if (!Array.isArray(rows) || rows.length > PAGE_SIZE || info?.pageOffset !== page - 1 ||
        typeof info.hasMore !== 'boolean' || (info.hasMore && !rows.length)) {
      throw new Error('Teamwork returned an incomplete page.');
    }
    for (const row of rows) {
      const id = teamworkId(row?.id);
      if (!id || ids.has(id) || typeof row.name !== 'string') throw new Error('Invalid or repeated Teamwork ' + key + ' record.');
      ids.add(id);
      items.push(row);
    }
    if (!info.hasMore) return items;
  }
  throw new Error('Teamwork result exceeded the page limit.');
}

export async function list(credentials, request) {
  const projects = await pages(client(credentials, request), 'projects.json', 'projects');
  return projects.map(project => ({ id: teamworkId(project.id), name: project.name }));
}

export async function fetch(credentials, id, request) {
  const projectId = teamworkId(id);
  if (!projectId) throw new Error('Choose a Teamwork project.');
  const get = client(credentials, request);
  const prefix = 'projects/' + projectId;
  const { project } = await get(prefix + '.json');
  if (teamworkId(project?.id) !== projectId || typeof project.name !== 'string') {
    throw new Error('Teamwork did not return the selected project.');
  }
  const tasklists = await pages(get, 'tasklists', 'tasklists', {
    projectIds: projectId, getEmptyLists: 'true', showCompleted: 'true',
  });
  if (tasklists.some(list => teamworkId(list.projectId ?? list.project?.id) !== projectId)) {
    throw new Error('Teamwork returned a task list outside the selected project.');
  }
  const tasks = await pages(get, prefix + '/tasks.json', 'tasks', {
    includeCompletedTasks: 'true', showCompletedLists: 'true', includeTasksWithoutDueDates: 'true',
    getSubTasks: 'true', nestSubTasks: 'false', orderBy: 'id',
  });
  return { project, tasks, tasklists };
}
