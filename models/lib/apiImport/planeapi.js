import { distinctTaskListTitles } from '../taskListTitles.js';
import { assigneeEmailSnapshots } from '../notionSyncMembers.js';
import { vikunjaHtmlToText } from '../vikunjaFormat.js';

const MAX_PAGES = 1000;
const PAGE_SIZE = 50;
const MAX_PROJECTS = 5000;
export const MAX_PLANE_API_TASKS = 20000;

export const isPlaneId = value => typeof value === 'string' &&
  /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/.test(value);

function client({ url, token }, request, version) {
  const root = new URL(url);
  const path = root.pathname.replace(/\/+$/, '');
  const slash = path.lastIndexOf('/');
  const workspace = path.slice(slash + 1);
  if (!['https:', 'http:'].includes(root.protocol) || root.username || root.password || root.search || root.hash ||
      !/^[a-z0-9][a-z0-9-]{0,62}$/.test(workspace) || typeof token !== 'string' || !token.trim()) {
    throw new Error('Provide a Plane API workspace URL and API key.');
  }
  const base = `${root.origin}${path.slice(0, slash)}/api/v${version}/workspaces/${workspace}`;
  return (endpoint, query) => request(base + endpoint + (query ? '?' + query.toString() : ''), {
    method: 'GET', headers: { 'X-Api-Key': token.trim(), Accept: 'application/json' },
  });
}

function pageQuery(version, parameters) {
  const query = new URLSearchParams({ per_page: String(PAGE_SIZE), ...parameters });
  if (version === 2) query.set('paginate', 'cursor');
  return query;
}

async function firstRequest(credentials, request, path, parameters) {
  const v2 = client(credentials, request, 2);
  try {
    return { get: v2, version: 2, first: await v2(path, parameters && pageQuery(2, parameters)) };
  } catch (error) {
    // Community Edition serves v1. A failure on a later page must abort the run.
    if (error?.status !== 404) throw error;
    if (path !== '/projects/') {
      // A missing project on a v2 server is different from a missing v2 API.
      const v2Available = await v2('/projects/', pageQuery(2, { fields: 'id' })).then(() => true, probe => {
        if (probe?.status === 404) return false;
        throw probe;
      });
      if (v2Available) throw error;
    }
  }
  const v1 = client(credentials, request, 1);
  return { get: v1, version: 1, first: await v1(path, parameters && pageQuery(1, parameters)) };
}

async function collect(get, version, path, limit, parameters, first) {
  const rows = [];
  const ids = new Set();
  const cursors = new Set();
  const query = pageQuery(version, parameters);
  let style;
  for (let page = 0; page < MAX_PAGES; page += 1) {
    const result = page === 0 && first !== undefined ? first : await get(path, query);
    const responseStyle = version === 1 ? 'legacy' : result?.pagination?.style ?? 'cursor';
    if ((style && responseStyle !== style) || (version === 2 && !['cursor', 'offset'].includes(responseStyle))) {
      throw new Error('Plane returned an inconsistent pagination style.');
    }
    style = responseStyle;
    const data = version === 1 ? result?.results : result?.data;
    const more = style === 'offset' ? result.next !== null
      : version === 1 ? result?.next_page_results : result?.has_more;
    if (!Array.isArray(data) || data.length > PAGE_SIZE || typeof more !== 'boolean' || (more && !data.length)) {
      throw new Error('Plane returned an incomplete collection.');
    }
    for (const row of data) {
      if (!isPlaneId(row?.id) || ids.has(row.id)) throw new Error('Plane returned an invalid or repeated ID.');
      ids.add(row.id);
      rows.push(row);
      if (rows.length > limit) throw new Error('Plane returned too many records.');
    }
    if (!more) return rows;
    if (style === 'offset') {
      if (result.next !== rows.length || result.next > 10000) throw new Error('Plane returned an invalid next offset.');
      query.delete('paginate');
      query.set('offset', String(result.next));
      continue;
    }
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
  const path = '/projects/';
  const fields = { fields: 'id,name,archived_at' };
  const { get, version, first } = await firstRequest(credentials, request, path, fields);
  const projects = await collect(get, version, path, MAX_PROJECTS, fields, first);
  return projects.filter(project => !project.archived_at && typeof project.name === 'string' && project.name.trim())
    .map(project => ({ id: project.id, name: project.name }));
}

function relatedId(value) {
  return typeof value === 'string' || value === null ? value : value?.id;
}

function adaptV1Task(task) {
  return {
    ...task, project_id: relatedId(task.project), state_id: relatedId(task.state), parent_id: relatedId(task.parent),
    label_ids: Array.isArray(task.labels) ? task.labels.map(relatedId) : undefined,
    assignee_ids: Array.isArray(task.assignees) ? task.assignees.map(relatedId) : undefined,
  };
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

const stateFields = { fields: 'id,name,group,sequence' };

async function openProject(credentials, id, request) {
  if (!isPlaneId(id)) throw new Error('Choose a Plane project.');
  const path = '/projects/' + id + '/';
  const { get, version, first: project } = await firstRequest(credentials, request, path);
  if (project?.id !== id || project.archived_at || typeof project.name !== 'string' || !project.name.trim()) {
    throw new Error('Plane did not return the selected active project.');
  }
  return { path, get, version, project };
}

export function planeStateTitles(states) {
  const sequence = state => Number.isFinite(state.sequence) ? state.sequence : Infinity;
  const ordered = states.filter(state =>
    isPlaneId(state?.id) && typeof state.name === 'string' && state.name.trim())
    .sort((left, right) => sequence(left) - sequence(right));
  return distinctTaskListTitles(new Map(ordered.map(state => [state.id, state.name.trim()])));
}

export async function listSyncPlaneStates(credentials, projectId, request) {
  const { path, get, version } = await openProject(credentials, projectId, request);
  const states = await collect(get, version, path + 'states/', MAX_PROJECTS, stateFields);
  return [...planeStateTitles(states)].map(([id, name]) => ({ id: projectId + '/' + id, name }));
}

async function fetchProject(credentials, id, request, people, stateId) {
  const { path, get, version, project } = await openProject(credentials, id, request);
  const relations = version === 1 ? 'project,state,labels,parent' : 'project_id,state_id,label_ids,parent_id';
  const peopleField = version === 1 ? 'assignees' : 'assignee_ids';
  const [states, workItems] = await Promise.all([
    collect(get, version, path + 'states/', MAX_PROJECTS, stateFields),
    collect(get, version, path + 'work-items/', MAX_PLANE_API_TASKS, {
      fields: `id,name,description_html,${relations},priority,start_date,target_date,created_at,completed_at` +
        (people ? ',' + peopleField : ''),
      expand: people ? 'state,labels,assignees' : 'state,labels',
      ...(version === 2 && stateId ? { state_id: stateId } : {}),
    }),
  ]);
  const tasks = version === 1 ? workItems.map(adaptV1Task) : workItems;
  if (tasks.some(task => task.project_id !== id || typeof task.name !== 'string' || !task.name.trim())) {
    throw new Error('Plane returned work items outside the selected project or without a title.');
  }
  if (stateId) {
    if (!planeStateTitles(states).has(stateId)) throw new Error('Plane did not confirm the selected state.');
    // An omitted or malformed state cannot prove the work item left this list.
    if (tasks.some(task => !isPlaneId(task.state_id))) {
      throw new Error('Plane returned work items without a valid workflow state.');
    }
  }
  const selectedTasks = stateId ? tasks.filter(task => task.state_id === stateId) : tasks;
  // Convert rich descriptions before the import transfer sanitizes raw HTML.
  const converted = selectedTasks.map(({ description_html: html, ...task }) => {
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

export async function fetchForSync(credentials, target, request, fields) {
  const [id, stateId, extra] = String(target || '').split('/');
  if (extra !== undefined || (stateId !== undefined && !isPlaneId(stateId))) {
    throw new Error('Choose a Plane project or project/state.');
  }
  const people = fields?.includes('planePeople');
  const project = await fetchProject(credentials, id, request, people, stateId);
  if (people) project.memberSnapshots = assigneeEmailSnapshots(project.tasks, 'id', planeAssignees);
  return project;
}
