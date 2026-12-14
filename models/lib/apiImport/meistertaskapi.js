import { distinctTaskListTitles } from '../taskListTitles.js';
import syncSourceIdentity from '../listSyncSourceIdentity.js';
import syncMembers from '../notionSyncMembers.js';
import { quireDate as parseDate } from '../quireCsvFormat.js';

const API_ROOT = 'https://www.meistertask.com/api';
const PAGE_SIZE = 100;
const MAX_PAGES = 200;

const { validMeisterTaskTarget } = syncSourceIdentity;
const validId = id => Number.isSafeInteger(id) && id > 0;
const validName = name => typeof name === 'string' && Boolean(name.trim());

export function hostedAttachmentLink(file) {
  if (file?.source !== 3 || !Number.isSafeInteger(file.id) || file.id < 1 || typeof file.url !== 'string') return undefined;
  try {
    const url = new URL(file.url, new URL(API_ROOT).origin);
    if (!['http:', 'https:'].includes(url.protocol) || !['meistertask.com', 'www.meistertask.com'].includes(url.host) ||
        url.username || url.password || url.hash || url.pathname !== '/attachments/' + file.id + '/download' ||
        (url.search !== '' && url.search !== '?s=original')) return undefined;
    url.protocol = 'https:';
    return url.href;
  } catch {
    return undefined;
  }
}

function transport(token, request) {
  if (!validName(token)) throw new Error('Enter a MeisterTask access token');
  const headers = { Authorization: 'Bearer ' + token.trim(), Accept: 'application/json' };
  return (path, method = 'GET', body) => request(API_ROOT + path, { method, headers, ...(body ? { body } : {}) });
}

function client(send) {
  return async (path, status, maxPages = MAX_PAGES) => {
    const rows = new Map();
    for (let page = 1; page <= maxPages; page += 1) {
      const query = new URLSearchParams({ items: String(PAGE_SIZE), page: String(page), sort: 'id' });
      if (status) query.set('status', status);
      const batch = await send(path + '?' + query);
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
  const projects = await client(transport(credentials.token, request))('/projects');
  return projects.filter(project => validName(project.name)).map(project => ({ id: String(project.id), name: project.name.trim() }));
}

async function readSubtasks(project, tasks, send, sectionId, listedSections) {
  const maxRequests = 500;
  const byId = new Map(tasks.map(task => [task.id, task]));
  const parents = new Map();
  let complete = true;
  for (let index = 0; index < tasks.length; index += 1) {
    if (index >= maxRequests) {
      complete = false;
      break;
    }
    const parent = tasks[index];
    const children = await optional(send('/tasks/' + parent.id + '/subtasks'));
    if (children === undefined) {
      complete = false;
      continue;
    }
    if (!Array.isArray(children) || children.length > PAGE_SIZE * MAX_PAGES) throw new Error('Invalid MeisterTask subtasks');
    for (const child of children) {
      if (!validId(child?.id) || !validId(child.project_id) || !validName(child.name) ||
          ![1, 2, 8, 18].includes(child.status)) throw new Error('Invalid MeisterTask subtask');
      if (child.project_id !== project.id) {
        if (sectionId) continue;
        throw new Error('Invalid MeisterTask subtask');
      }
      if (child.status === 8) continue;
      const listedSection = listedSections.get(child.id);
      if (sectionId && listedSection != null && child.section_id != null && listedSection !== child.section_id) {
        throw new Error('MeisterTask returned inconsistent subtask sections');
      }
      if (sectionId && (listedSection ?? child.section_id) !== sectionId) continue;
      if (parents.has(child.id)) throw new Error('Repeated MeisterTask subtask');
      for (let ancestor = parent.id; ancestor !== undefined; ancestor = parents.get(ancestor)) {
        if (ancestor === child.id) throw new Error('Cyclic MeisterTask subtasks');
      }
      parents.set(child.id, parent.id);
      if (!byId.has(child.id)) {
        if (tasks.length >= PAGE_SIZE * MAX_PAGES) throw new Error('MeisterTask task limit exceeded');
        byId.set(child.id, child);
        tasks.push({ ...child });
      }
    }
  }
  return {
    tasks: tasks.map(task => ({
      ...task,
      // A section scan cannot rule out a parent in another section.
      ...(parents.has(task.id) || (complete && !sectionId) ? { parentId: parents.get(task.id) ?? null } : {}),
    })),
    ...(!complete ? { subtasksIncomplete: true } : {}),
  };
}

function optional(response) {
  return response.catch(error => {
    if (![403, 404].includes(error.status)) throw error;
    return undefined;
  });
}

async function readTaskDetails(project, tasks, send, get, fields) {
  const wants = field => !fields?.length || fields.includes(field);
  const readComments = wants('comments');
  const readLabels = wants('labels');
  const readAttachments = wants('attachments');
  if (!readComments && !readLabels && !readAttachments) return false;
  const maxTasks = 250;
  let incomplete = tasks.length > maxTasks;
  for (const task of tasks.slice(0, maxTasks)) {
    if (readComments) {
      const rows = await optional(get('/tasks/' + task.id + '/comments', undefined, 21));
      if (!rows) incomplete = true;
      else {
        if (rows.some(row => row.task_id !== task.id || typeof row.text !== 'string')) {
          throw new Error('Invalid MeisterTask task comments');
        }
        task.comments = rows;
      }
    }
    if (readLabels) {
      const rows = await optional(send('/tasks/' + task.id + '/labels'));
      if (!rows) incomplete = true;
      else {
        if (!Array.isArray(rows) || rows.length > PAGE_SIZE * MAX_PAGES ||
            rows.some(row => !validId(row?.id) || row.project_id !== project.id || !validName(row.name))) {
          throw new Error('Invalid MeisterTask task labels');
        }
        task.labels = rows;
      }
    }
    if (readAttachments) {
      const rows = await optional(send('/tasks/' + task.id + '/attachments'));
      if (!rows) incomplete = true;
      else {
        const ids = new Set();
        if (!Array.isArray(rows) || rows.length > PAGE_SIZE * MAX_PAGES || rows.some(row => {
          if (!validId(row?.id) || row.task_id !== task.id || ids.has(row.id)) return true;
          ids.add(row.id);
          return false;
        })) throw new Error('Invalid MeisterTask task attachments');
        task.attachments = rows.flatMap(file => {
          const url = hostedAttachmentLink(file);
          return url ? [{ id: file.id, source: file.source, url }] : [];
        });
        if (task.attachments.length < rows.length) task.attachmentsSkipped = rows.length - task.attachments.length;
      }
    }
  }
  return incomplete;
}

async function readWorkIntervals(projectId, tasks, send) {
  const rows = await optional(send('/projects/' + projectId + '/work_intervals?finished=true'));
  if (!rows) return undefined;
  if (!Array.isArray(rows) || rows.length > PAGE_SIZE * MAX_PAGES) throw new Error('Invalid MeisterTask work intervals');
  const ids = new Set(tasks.map(task => task.id));
  const seen = new Set();
  return rows.filter(row => {
    if (!validId(row?.id) || !validId(row.task_id) || String(row.project_id) !== projectId || seen.has(row.id)) {
      throw new Error('Invalid or repeated MeisterTask work interval');
    }
    seen.add(row.id);
    return ids.has(row.task_id);
  });
}

async function readPeople(projectId, tasks, intervals, send, fields, syncPeople) {
  const wants = field => !fields?.length || fields.includes(field);
  const ids = new Set(tasks.flatMap(task => [
    ...((wants('people') || syncPeople) && validId(task.assigned_to_id) ? [task.assigned_to_id] : []),
    ...(wants('comments') ? (task.comments || []).map(comment => comment.person_id).filter(validId) : []),
  ]));
  if (wants('people')) for (const interval of intervals || []) {
    if (validId(interval.person_id)) ids.add(interval.person_id);
  }
  if (!ids.size) return [];
  const people = await optional(send('/projects/' + projectId + '/persons'));
  if (!people) return [];
  if (!Array.isArray(people) || people.length > PAGE_SIZE * MAX_PAGES) throw new Error('Invalid MeisterTask project members');
  const names = new Map();
  for (const person of people) {
    if (!ids.has(person?.id)) continue;
    if (names.has(person.id)) throw new Error('Repeated MeisterTask project member');
    const name = [person.firstname, person.lastname].filter(validName).map(part => part.trim()).join(' ');
    const email = syncPeople && typeof person.email === 'string' && !/[•*]/.test(person.email) ? person.email : undefined;
    names.set(person.id, { id: person.id, name, ...(email ? { email } : {}) });
  }
  return [...names.values()];
}

async function projectSections(projectId, send, get) {
  const projectPath = '/projects/' + projectId;
  const project = await optional(send(projectPath));
  if (!validId(project?.id) || String(project.id) !== projectId || !validName(project.name)) {
    throw new Error('MeisterTask did not confirm the project');
  }
  const sections = await get(projectPath + '/sections');
  if (sections.some(section => section.project_id !== project.id || !validName(section.name))) {
    throw new Error('Invalid MeisterTask project section');
  }
  return { project, sections };
}

export async function listSyncMeisterTaskSections(credentials, projectId, request) {
  if (!validMeisterTaskTarget(projectId) || projectId.includes('/')) throw new Error('Choose a MeisterTask project');
  const send = transport(credentials.token, request);
  const { sections } = await projectSections(projectId, send, client(send));
  const titles = distinctTaskListTitles(new Map(sections.map(section => [section.id, section.name.trim()])));
  return [...titles].map(([id, name]) => ({ id: projectId + '/' + id, name }));
}

async function fetchProject(credentials, projectId, request, fields, syncPeople = false, sectionId) {
  if (!validMeisterTaskTarget(projectId) || projectId.includes('/')) throw new Error('Choose a MeisterTask project');
  const send = transport(credentials.token, request);
  const get = client(send);
  const projectPath = '/projects/' + projectId;
  const { project, sections } = await projectSections(projectId, send, get);
  if (sectionId && !sections.some(section => section.id === sectionId)) {
    throw new Error('MeisterTask did not confirm the section');
  }
  const tasks = [];
  const seen = new Set();
  const listedSections = new Map();
  for (const [status, code] of [['open', 1], ['completed', 2], ['completed_archived', 18]]) {
    for (const row of await get(projectPath + '/tasks', status)) {
      if (row.project_id !== project.id || row.status !== code || !validName(row.name) || seen.has(row.id)) throw new Error('Invalid MeisterTask project task');
      seen.add(row.id);
      if (sectionId) listedSections.set(row.id, row.section_id);
      if (!sectionId || row.section_id === sectionId) tasks.push({ ...row });
    }
  }
  const hierarchy = !fields?.length || fields.includes('subtasks')
    ? await readSubtasks(project, tasks, send, sectionId, listedSections) : { tasks };
  const detailsIncomplete = await readTaskDetails(project, hierarchy.tasks, send, get, fields);
  const includeIntervals = !fields?.length || fields.includes('dates');
  const workIntervals = includeIntervals ? await readWorkIntervals(projectId, hierarchy.tasks, send) : undefined;
  const people = await readPeople(projectId, hierarchy.tasks, workIntervals, send, fields, syncPeople);
  const names = people.filter(person => person.name).map(({ id, name }) => ({ id, name }));
  const data = { meistertask: true, project, sections, ...hierarchy,
    ...(workIntervals ? { workIntervals } : {}), ...(includeIntervals && !workIntervals ? { intervalsUnavailable: true } : {}),
    ...(detailsIncomplete ? { detailsIncomplete } : {}), ...(names.length ? { people: names } : {}) };
  if (syncPeople) {
    const byId = new Map(people.map(person => [person.id, person]));
    const items = data.tasks.map(task => ({ id: String(task.id), assigneeId: task.assigned_to_id }));
    data.memberSnapshots = syncMembers.assigneeEmailSnapshots(items, 'id', ({ assigneeId }) => {
      if (assigneeId === null || assigneeId === 0) return [];
      if (validId(assigneeId)) return [byId.get(assigneeId)];
    });
  }
  return data;
}

export function fetch(credentials, projectId, request, fields) {
  return fetchProject(credentials, projectId, request, fields);
}

export async function fetchForSync(credentials, projectId, request, fields) {
  if (!validMeisterTaskTarget(projectId)) throw new Error('Choose a MeisterTask project or project/section');
  const [project, section] = projectId.split('/');
  const selected = (fields || ['title', 'description']).filter(field => field !== 'attachments');
  return fetchProject(credentials, project, request, selected.length ? selected : ['title'],
    selected.includes('meistertaskPeople'), section ? Number(section) : undefined);
}


export async function updateTask(credentials, projectId, previous, request, changes, assertCurrent) {
  if (!validId(previous?.id) || !validId(previous.project_id) || String(previous.project_id) !== projectId) {
    throw new Error('Invalid MeisterTask task identity');
  }
  const { title, description, dueDate, dueComplete } = changes;
  if (!Object.keys(changes).length || Object.keys(changes).some(field => !['title', 'description', 'dueDate', 'dueComplete'].includes(field)) ||
      (title !== undefined && !validName(title)) || (description !== undefined && typeof description !== 'string') ||
      (dueDate !== undefined && (typeof dueDate !== 'string' || !dueDate || parseDate(dueDate) !== dueDate)) ||
      (dueComplete !== undefined && typeof dueComplete !== 'boolean')) {
    throw new Error('Invalid MeisterTask task update');
  }
  const send = transport(credentials.token, request);
  const path = '/tasks/' + previous.id;
  const matches = task => task?.id === previous.id && task.project_id === previous.project_id && [1, 2, 18].includes(task.status);
  const current = await send(path);
  if (!matches(current) || current.status !== previous.status || current.section_id !== previous.section_id || current.updated_at !== previous.updated_at ||
      (title !== undefined && current.name !== previous.name) ||
      (description !== undefined && current.notes !== previous.notes) ||
      (dueDate !== undefined && (current.due === null ? '' : parseDate(current.due)) !==
        (previous.due === null ? '' : parseDate(previous.due))) || !await assertCurrent()) return false;
  const body = {
    ...(title !== undefined ? { name: title } : {}),
    ...(description !== undefined ? { notes: description } : {}),
    ...(dueDate !== undefined ? { due: dueDate } : {}),
    ...(dueComplete !== undefined ? { status: dueComplete ? 2 : 1 } : {}),
  };
  const saved = await send(path, 'PUT', body);
  if (!matches(saved) || (body.name !== undefined && saved.name !== body.name) ||
      (body.notes !== undefined && saved.notes !== body.notes && !(body.notes === '' && saved.notes === null)) ||
      (body.due !== undefined && parseDate(saved.due) !== body.due) ||
      (body.status !== undefined && saved.status !== body.status)) {
    throw new Error('MeisterTask did not confirm the task update');
  }
  return true;
}
