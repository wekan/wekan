import { teamworkId, teamworkTaskComplete, teamworkTaskListTitles } from '../teamworkApiFormat.js';
import { assigneeEmailSnapshots } from '../notionSyncMembers.js';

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
  return (path, method = 'GET', body) => request(base.origin + path, { method, headers, body });
}

function readV3(credentials, request) {
  const send = client(credentials, request);
  return path => send('/projects/api/v3/' + path);
}

async function pages(get, path, key, query = {}, readIncluded) {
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
    readIncluded?.(data.included);
    if (!info.hasMore) return items;
  }
  throw new Error('Teamwork result exceeded the page limit.');
}

export async function list(credentials, request) {
  const projects = await pages(readV3(credentials, request), 'projects.json', 'projects');
  return projects.map(project => ({ id: teamworkId(project.id), name: project.name }));
}

async function readProjectTaskLists(get, projectId) {
  const { project } = await get('projects/' + projectId + '.json');
  if (teamworkId(project?.id) !== projectId || typeof project.name !== 'string') {
    throw new Error('Teamwork did not return the selected project.');
  }
  const tasklists = await pages(get, 'tasklists.json', 'tasklists', {
    projectIds: projectId, getEmptyLists: 'true', showCompleted: 'true',
  });
  if (tasklists.some(list => teamworkId(list.projectId ?? list.project?.id) !== projectId)) {
    throw new Error('Teamwork returned a task list outside the selected project.');
  }
  return { project, tasklists };
}

export async function listSyncTeamworkTaskLists(credentials, id, request) {
  const projectId = teamworkId(id);
  if (!projectId) throw new Error('Choose a Teamwork project.');
  const { tasklists } = await readProjectTaskLists(readV3(credentials, request), projectId);
  return [...teamworkTaskListTitles(tasklists)].map(([id, name]) => ({ id: projectId + '/' + id, name }));
}

async function fetchProject(credentials, id, request, fields, syncPeople, listId) {
  const projectId = teamworkId(id);
  if (!projectId) throw new Error('Choose a Teamwork project.');
  const get = readV3(credentials, request);
  const { project, tasklists } = await readProjectTaskLists(get, projectId);
  if (listId && !tasklists.some(list => teamworkId(list.id) === listId)) {
    throw new Error('Teamwork did not confirm the selected task list.');
  }
  const prefix = 'projects/' + projectId;
  const includeLabels = !fields?.length || fields.includes('labels');
  const includePeople = !fields?.length || fields.includes('people');
  const include = [includeLabels && 'tags', (includePeople || syncPeople) && 'users'].filter(Boolean).join(',');
  const tags = {};
  const people = {};
  const emails = new Map();
  const tasks = await pages(get, prefix + '/tasks.json', 'tasks', {
    includeCompletedTasks: 'true', showCompletedLists: 'true', includeTasksWithoutDueDates: 'true',
    getSubTasks: 'true', nestSubTasks: 'false', orderBy: 'id', ...(include ? { include } : {}),
    ...(listId ? { tasklistIds: listId } : {}),
    ...(includePeople || syncPeople ? { 'fields[users]': syncPeople ? 'id,email' : 'id,firstName,lastName' } : {}),
  }, include ? included => {
    for (const [id, tag] of Object.entries(included?.tags || {})) {
      if (teamworkId(tag?.id) !== id || typeof tag.name !== 'string' || !tag.name.trim()) continue;
      const name = tag.name.trim();
      tags[id] = Object.hasOwn(tags, id) && tags[id] !== name ? null : name;
    }
    for (const [id, person] of Object.entries(included?.users || {})) {
      if (teamworkId(person?.id) !== id) continue;
      if (syncPeople) {
        const address = typeof person.email === 'string' ? person.email.trim().toLowerCase() : '';
        if (address) emails.set(id, emails.has(id) && emails.get(id) !== address ? null : address);
        continue;
      }
      const name = [person.firstName, person.lastName].filter(value => typeof value === 'string' && value.trim())
        .map(value => value.trim()).join(' ');
      if (name) people[id] = Object.hasOwn(people, id) && people[id] !== name ? null : name;
    }
  } : undefined);
  if (listId && tasks.some(task => teamworkId(task.tasklistId) !== listId)) {
    throw new Error('Teamwork returned a task outside the selected task list.');
  }
  const memberSnapshots = syncPeople ? assigneeEmailSnapshots(tasks.map(task => ({
    id: teamworkId(task.id),
    assignees: task.assigneeUserIds ??
      (Array.isArray(task.assigneeUsers) ? task.assigneeUsers.map(user => user?.id) : undefined),
  })), 'id', ({ assignees }) => Array.isArray(assignees)
    ? assignees.map(id => ({ email: emails.get(teamworkId(id)) })) : undefined) : undefined;
  return { project, tasks, tasklists, ...(includeLabels ? { tags } : {}),
    ...(includePeople && !syncPeople ? { people } : {}), ...(syncPeople ? { memberSnapshots } : {}) };
}

export function fetch(credentials, id, request, fields) {
  return fetchProject(credentials, id, request, fields, false);
}

export async function fetchForSync(credentials, target, request, fields) {
  const [id, listId, extra] = String(target || '').split('/');
  if (extra !== undefined || (listId !== undefined && !teamworkId(listId))) {
    throw new Error('Choose a Teamwork project or project/task-list.');
  }
  return fetchProject(credentials, id, request, fields, fields?.includes('teamworkPeople'), listId);
}

export function teamworkWriteEstimateMinutes(hours) {
  if (typeof hours !== 'number' || hours < 0) return undefined;
  const minutes = Math.round(hours * 60);
  return Number.isSafeInteger(minutes) && minutes / 60 === hours ? minutes : undefined;
}

export async function updateTask(credentials, projectId, previous, request, changes, assertCurrent) {
  const id = teamworkId(previous?.id);
  const project = teamworkId(projectId);
  const listId = teamworkId(previous?.tasklistId);
  if (!id || !project || !listId ||
      (previous.projectId !== undefined && teamworkId(previous.projectId) !== project)) {
    throw new Error('Invalid Teamwork task identity.');
  }
  const { title, dueComplete, estimate } = changes;
  const estimateMinutes = teamworkWriteEstimateMinutes(estimate);
  const estimateTaskId = Number(id);
  if ((title === undefined && dueComplete === undefined && estimate === undefined) ||
      (title !== undefined && (typeof title !== 'string' || !title.trim())) ||
      (dueComplete !== undefined && typeof dueComplete !== 'boolean') ||
      (estimate !== undefined && (estimateMinutes === undefined || !Number.isSafeInteger(estimateTaskId))) ||
      Object.keys(changes).some(field => !['title', 'dueComplete', 'estimate'].includes(field))) {
    throw new Error('Invalid Teamwork task update.');
  }
  const send = client(credentials, request);
  const path = '/projects/api/v3/tasks/' + id + '.json';
  const matches = task => teamworkId(task?.id) === id && teamworkId(task.tasklistId) === listId &&
    (task.projectId === undefined || teamworkId(task.projectId) === project);
  const readTask = async () => (await send(path))?.task;
  let current = await readTask();
  const sameEstimate = task => Object.hasOwn(previous, 'estimateMinutes') &&
    task.estimateMinutes === previous.estimateMinutes;
  if (!matches(current) || (title !== undefined && current.name !== previous.name) ||
      (estimate !== undefined && !sameEstimate(current)) ||
      (dueComplete !== undefined && (teamworkTaskComplete(current) === undefined ||
        teamworkTaskComplete(current) !== teamworkTaskComplete(previous)))) return false;
  if (title !== undefined) {
    if (!await assertCurrent()) return false;
    await send(path, 'PATCH', { task: { name: title } });
    current = await readTask();
    if (!matches(current) || current.name !== title) throw new Error('Teamwork did not confirm the task title.');
  }
  if (dueComplete !== undefined) {
    if (teamworkTaskComplete(current) !== teamworkTaskComplete(previous) || !await assertCurrent()) return false;
    const action = dueComplete ? 'complete' : 'uncomplete';
    const result = await send('/tasks/' + id + '/' + action + '.json', 'PUT');
    if (result?.STATUS !== 'OK') throw new Error('Teamwork refused the task completion change.');
    current = await readTask();
    if (!matches(current) || teamworkTaskComplete(current) !== dueComplete) {
      throw new Error('Teamwork did not confirm the task completion change.');
    }
  }
  if (estimate !== undefined) {
    if (!sameEstimate(current) || !await assertCurrent()) return false;
    const result = await send('/tasks/' + id + '/estimatedtime.json', 'PUT', {
      taskId: estimateTaskId, taskEstimatedMinutes: estimateMinutes,
    });
    if (result?.STATUS !== 'OK') throw new Error('Teamwork refused the task estimate change.');
    current = await readTask();
    if (!matches(current) || current.estimateMinutes !== estimateMinutes) {
      throw new Error('Teamwork did not confirm the task estimate.');
    }
  }
  return true;
}
