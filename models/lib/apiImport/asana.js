import { distinctTaskListTitles } from '../taskListTitles.js';
const API = 'https://app.asana.com/api/1.0';
const MAX_PAGES = 200;
const MAX_PROJECT_TASKS = 20000;
const gid = value => typeof value === 'string' && /^\d{1,32}$/.test(value);

// A missing section property is unknown. Only an explicit null matches '~'.
const NO_SECTION = '~';
function sectionKey({ section }) {
  if (section === null) return NO_SECTION;
  return gid(section?.gid) ? section.gid : undefined;
}

function read({ token }, request, path, params = {}) {
  return request(`${API}/${path}?${new URLSearchParams(params)}`, {
    headers: { Authorization: `Bearer ${token}` },
  });
}

async function pages(credentials, request, path, query = {}) {
  const rows = [];
  const ids = new Set();
  const cursors = new Set();
  let offset;
  for (let page = 0; page < MAX_PAGES; page += 1) {
    const result = await read(credentials, request, path, { ...query, limit: 100, ...(offset ? { offset } : {}) });
    if (!Array.isArray(result?.data) || !Object.hasOwn(result, 'next_page')) {
      throw new Error('Invalid Asana collection');
    }
    for (const row of result.data) {
      if (!gid(row?.gid) || ids.has(row.gid)) throw new Error('Invalid or repeated Asana record ID');
      ids.add(row.gid);
      rows.push(row);
    }
    if (result.next_page === null) return rows;
    offset = result.next_page?.offset;
    if (typeof offset !== 'string' || !offset || offset.length > 4096 || cursors.has(offset)) {
      throw new Error('Asana pagination did not finish');
    }
    cursors.add(offset);
  }
  throw new Error('Asana pagination limit exceeded');
}

export async function list(credentials, request) {
  const workspaces = await pages(credentials, request, 'workspaces');
  const projects = new Map();
  for (const workspace of workspaces) {
    for (const project of await pages(credentials, request, 'projects', { workspace: workspace.gid, archived: 'false' })) {
      projects.set(project.gid, { id: project.gid, name: project.name });
    }
  }
  return [...projects.values()];
}

async function readSubtasks(credentials, request, tasks, optFields, withinScope = () => true) {
  const byId = new Map(tasks.map(task => [task.gid, task]));
  for (const parent of tasks) {
    if (parent.num_subtasks === 0) continue;
    const children = await pages(credentials, request, `tasks/${parent.gid}/subtasks`, { opt_fields: optFields });
    for (const child of children) {
      const existing = byId.get(child.gid);
      if (child.gid === parent.gid ||
          [existing?.parent?.gid, child.parent?.gid].some(id => id && id !== parent.gid)) {
        throw new Error('Asana returned an inconsistent subtask hierarchy');
      }
      if (!withinScope(child)) continue;
      if (existing) {
        existing.parent = { gid: parent.gid };
        continue;
      }
      if (tasks.length >= MAX_PROJECT_TASKS) throw new Error('Asana project task limit exceeded');
      child.parent = { gid: parent.gid };
      byId.set(child.gid, child);
      tasks.push(child);
    }
  }
  // Each task has at most one parent. Traverse each chain only once, and
  // stop at a parent outside this project, which is not part of this import.
  const checked = new Set();
  for (const task of tasks) {
    const chain = new Set();
    let current = task;
    while (current && !checked.has(current.gid)) {
      if (chain.has(current.gid)) throw new Error('Asana returned a cyclic subtask hierarchy');
      chain.add(current.gid);
      current = byId.get(current.parent?.gid);
    }
    for (const id of chain) checked.add(id);
  }
}

async function readTaskDetails(credentials, request, tasks, include) {
  const concurrency = 6;
  for (let offset = 0; offset < tasks.length; offset += concurrency) {
    await Promise.all(tasks.slice(offset, offset + concurrency).map(async task => {
      if (include('comments')) {
        task.stories = await pages(credentials, request, `tasks/${task.gid}/stories`, {
          resource_subtype: 'comment_added',
          opt_fields: 'resource_subtype,text,created_by.name,created_at,likes.user.name,num_likes,comment_gid,anchor_gid',
        });
      }
      if (include('attachments')) {
        task.attachments = await pages(credentials, request, 'attachments', {
          parent: task.gid, opt_fields: 'name,host',
        });
      }
    }));
  }
}

async function readProject(credentials, request, id) {
  if (!gid(id)) throw new Error('Invalid Asana project ID');
  const project = (await read(credentials, request, `projects/${id}`, { opt_fields: 'name' }))?.data;
  if (project?.gid !== id || typeof project.name !== 'string') throw new Error('Asana did not return the selected project');
  return project;
}

function readSections(credentials, request, id) {
  return pages(credentials, request, `projects/${id}/sections`, { opt_fields: 'name' });
}

export async function listSyncAsanaSections(credentials, id, request) {
  await readProject(credentials, request, id);
  const sections = await readSections(credentials, request, id);
  const names = new Map(sections.filter(section => typeof section.name === 'string' && section.name.trim())
    .map(section => [section.gid, section.name.trim()]));
  names.set(NO_SECTION, 'section=null');
  return [...distinctTaskListTitles(names)].map(([sectionId, name]) => ({ id: id + '/' + sectionId, name }));
}

export async function fetch(credentials, id, request, fields) {
  return fetchProject(credentials, id, request, fields);
}

async function fetchProject(credentials, id, request, fields, sectionId) {
  const project = await readProject(credentials, request, id);
  const sections = sectionId && sectionId !== NO_SECTION ? await readSections(credentials, request, id) : [];
  if (sectionId && sectionId !== NO_SECTION && !sections.some(section => section.gid === sectionId)) {
    throw new Error('Asana did not confirm the selected section');
  }
  const projectMemberships = task => (Array.isArray(task.memberships) ? task.memberships : [])
    .filter(membership => membership?.project?.gid === id);
  const selected = new Set(fields);
  const include = part => selected.size === 0 || selected.has(part);
  const optFields = ['name', 'completed', 'memberships.project.gid', 'memberships.section.name', 'memberships.section.gid',
    ...(include('description') ? ['notes', 'permalink_url'] : []),
    ...(include('people') ? ['assignee.name', 'followers.name'] : []),
    ...(selected.has('asanaPeople') ? ['assignee.email'] : []),
    ...(include('dates') ? ['due_at', 'due_on', 'start_at', 'start_on', 'created_at', 'completed_at', 'actual_time_minutes'] : []),
    ...(include('labels') ? ['tags.name'] : []),
    ...(include('subtasks') ? ['parent.gid', 'num_subtasks'] : []),
    ...(include('dependencies') ? ['dependencies.gid'] : []),
    ...(include('custom-fields') ? ['custom_fields.name', 'custom_fields.display_value'] : []),
    ...(include('scrum') ? ['resource_subtype'] : []),
  ].join(',');
  const projectTasks = await pages(credentials, request, `projects/${id}/tasks`, { opt_fields: optFields });
  const projectSections = new Map();
  const confirmMembership = task => {
    const memberships = projectMemberships(task);
    if (memberships.length > 1) throw new Error('Asana returned multiple memberships for the selected project');
    return memberships[0];
  };
  if (sectionId) {
    for (const task of projectTasks) {
      const membership = confirmMembership(task);
      if (membership) projectSections.set(task.gid, sectionKey(membership));
    }
  }
  const tasks = sectionId ? projectTasks.filter(task => projectSections.get(task.gid) === sectionId) : projectTasks;
  if (include('subtasks')) await readSubtasks(credentials, request, tasks, optFields, child => {
    if (!sectionId) return true;
    const membership = confirmMembership(child);
    if (projectSections.has(child.gid)) {
      const listedSection = projectSections.get(child.gid);
      if (membership && sectionKey(membership) !== listedSection) {
        throw new Error('Asana returned inconsistent section memberships for a subtask');
      }
      return listedSection === sectionId;
    }
    // A subtask without its own membership follows its parent's section.
    return !membership || sectionKey(membership) === sectionId;
  });
  const sectionNames = new Map();
  const rememberSection = section => {
    if (gid(section?.gid) && typeof section.name === 'string' && section.name.trim() && !sectionNames.has(section.gid)) {
      sectionNames.set(section.gid, section.name.trim());
    }
  };
  sections.forEach(rememberSection);
  for (const task of tasks) {
    if (typeof task.name !== 'string' || !task.name.trim()) throw new Error('Asana returned an unnamed task');
    task.memberships = projectMemberships(task);
    for (const membership of task.memberships) rememberSection(membership.section);
  }
  const titles = distinctTaskListTitles(sectionNames);
  for (const task of tasks) {
    task.memberships = task.memberships.map(membership => {
      const name = titles.get(sectionKey(membership));
      return name ? { ...membership, section: { ...membership.section, name } } : membership;
    });
  }
  if (include('comments') || include('attachments')) await readTaskDetails(credentials, request, tasks, include);
  return { project, data: tasks };
}

export async function fetchForSync(credentials, target, request, fields) {
  const [id, sectionId, extra] = String(target || '').split('/');
  if (extra !== undefined || (sectionId !== undefined && sectionId !== NO_SECTION && !gid(sectionId))) {
    throw new Error('Choose an Asana project or project/section');
  }
  const selected = ['description', 'dates'];
  if (fields?.includes('subtasks')) selected.push('subtasks');
  if (fields?.includes('asanaPeople')) selected.push('asanaPeople');
  return fetchProject(credentials, id, request, selected, sectionId);
}
