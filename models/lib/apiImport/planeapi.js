import { assigneeEmailSnapshots } from '../notionSyncMembers.js';
import { vikunjaHtmlToText } from '../vikunjaFormat.js';

const MAX_PAGES = 1000;
const PAGE_SIZE = 50;
const MAX_PROJECTS = 5000;
export const MAX_PLANE_API_TASKS = 20000;

export const isPlaneId = value => typeof value === 'string' &&
  /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/.test(value);

function client({ url, token }, request) {
  const root = new URL(url);
  const slash = root.pathname.replace(/\/+$/, '').lastIndexOf('/');
  const path = root.pathname.replace(/\/+$/, '');
  const workspace = path.slice(slash + 1);
  if (!['https:', 'http:'].includes(root.protocol) || root.username || root.password || root.search || root.hash ||
      !/^[a-z0-9][a-z0-9-]{0,62}$/.test(workspace) || typeof token !== 'string' || !token.trim()) {
    throw new Error('Provide a Plane API workspace URL and API key.');
  }
  const base = root.origin + path.slice(0, slash) + '/api/v2/workspaces/' + workspace;
  return (endpoint, query) => request(base + endpoint + (query ? '?' + query.toString() : ''), {
    method: 'GET', headers: { 'X-Api-Key': token.trim(), Accept: 'application/json' },
  });
}

async function collect(get, path, limit, parameters = {}) {
  const rows = [];
  const ids = new Set();
  const cursors = new Set();
  const query = new URLSearchParams({ paginate: 'cursor', per_page: String(PAGE_SIZE), ...parameters });
  for (let page = 0; page < MAX_PAGES; page += 1) {
    const result = await get(path, query);
    if (!Array.isArray(result?.data) || result.data.length > PAGE_SIZE ||
        typeof result.has_more !== 'boolean' || (result.has_more && !result.data.length)) {
      throw new Error('Plane returned an incomplete collection.');
    }
    for (const row of result.data) {
      if (!isPlaneId(row?.id) || ids.has(row.id)) throw new Error('Plane returned an invalid or repeated ID.');
      ids.add(row.id);
      rows.push(row);
      if (rows.length > limit) throw new Error('Plane returned too many records.');
    }
    if (!result.has_more) return rows;
    const cursor = result.next_cursor;
    if (typeof cursor !== 'string' || !cursor || cursor.length > 2048 || cursors.has(cursor)) {
      throw new Error('Plane returned an invalid or repeated cursor.');
    }
    cursors.add(cursor);
    query.set('cursor', cursor);
  }
  throw new Error('Plane pagination did not finish.');
}

export async function list(credentials, request) {
  const projects = await collect(client(credentials, request), '/projects/', MAX_PROJECTS, { fields: 'id,name,archived_at' });
  return projects.filter(project => !project.archived_at && typeof project.name === 'string' && project.name.trim())
    .map(project => ({ id: project.id, name: project.name }));
}

export function planeAssignees(task) {
  if (!Array.isArray(task.assignee_ids)) return undefined;
  const members = new Map(), duplicates = new Set();
  for (const person of Array.isArray(task.assignees) ? task.assignees : []) {
    if (!isPlaneId(person?.id)) continue;
    if (members.has(person.id)) duplicates.add(person.id);
    members.set(person.id, person);
  }
  return task.assignee_ids.map(id => duplicates.has(id) ? undefined : members.get(id));
}

async function fetchProject(credentials, id, request, people) {
  if (!isPlaneId(id)) throw new Error('Choose a Plane project.');
  const get = client(credentials, request);
  const path = '/projects/' + id + '/';
  const project = await get(path);
  if (project?.id !== id || project.archived_at || typeof project.name !== 'string' || !project.name.trim()) {
    throw new Error('Plane did not return the selected active project.');
  }
  const [states, tasks] = await Promise.all([
    collect(get, path + 'states/', MAX_PROJECTS, { fields: 'id,name,group,sequence' }),
    collect(get, path + 'work-items/', MAX_PLANE_API_TASKS, {
      fields: 'id,name,description_html,project_id,state_id,label_ids,parent_id,priority,start_date,target_date,created_at,completed_at' +
        (people ? ',assignee_ids' : ''),
      expand: people ? 'state,labels,assignees' : 'state,labels',
    }),
  ]);
  if (tasks.some(task => task.project_id !== id || typeof task.name !== 'string' || !task.name.trim())) {
    throw new Error('Plane returned work items outside the selected project or without a title.');
  }
  // Convert rich descriptions before the import transfer sanitizes raw HTML.
  const converted = tasks.map(({ description_html: html, ...task }) => {
    if (typeof html !== 'string') return task;
    const { text: description, checklists } = vikunjaHtmlToText(html);
    return { ...task, description, ...(checklists.length ? { checklists } : {}) };
  });
  const { description_html: html, ...board } = project;
  if (typeof html === 'string') board.description = vikunjaHtmlToText(html, { checklists: false }).text;
  return { project: board, states, tasks: converted };
}

export function fetch(credentials, id, request, fields) {
  return fetchProject(credentials, id, request, !fields?.length || fields.includes('people'));
}

export async function fetchForSync(credentials, id, request, fields) {
  const people = fields?.includes('planePeople');
  const project = await fetchProject(credentials, id, request, people);
  if (people) project.memberSnapshots = assigneeEmailSnapshots(project.tasks, 'id', planeAssignees);
  return project;
}
