const API = 'https://app.asana.com/api/1.0';
const MAX_PAGES = 200;
const gid = value => typeof value === 'string' && /^\d{1,32}$/.test(value);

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

export async function fetch(credentials, id, request, fields) {
  if (!gid(id)) throw new Error('Invalid Asana project ID');
  const project = (await read(credentials, request, `projects/${id}`, { opt_fields: 'name' }))?.data;
  if (project?.gid !== id || typeof project.name !== 'string') throw new Error('Asana did not return the selected project');
  const selected = new Set(fields);
  const include = part => selected.size === 0 || selected.has(part);
  const optFields = ['name', 'completed', 'memberships.project.gid', 'memberships.section.name',
    ...(include('description') ? ['notes', 'permalink_url'] : []),
    ...(include('people') ? ['assignee.name', 'followers.name'] : []),
    ...(include('dates') ? ['due_at', 'due_on', 'start_at', 'start_on', 'created_at', 'completed_at', 'actual_time_minutes'] : []),
    ...(include('labels') ? ['tags.name'] : []),
    ...(include('subtasks') ? ['parent.gid'] : []),
    ...(include('dependencies') ? ['dependencies.gid'] : []),
    ...(include('custom-fields') ? ['custom_fields.name', 'custom_fields.display_value'] : []),
    ...(include('scrum') ? ['resource_subtype'] : []),
  ];
  const tasks = await pages(credentials, request, `projects/${id}/tasks`, { opt_fields: optFields.join(',') });
  for (const task of tasks) {
    if (typeof task.name !== 'string' || !task.name.trim()) throw new Error('Asana returned an unnamed task');
    task.memberships = (Array.isArray(task.memberships) ? task.memberships : [])
      .filter(membership => membership.project?.gid === id);
  }
  return { project, data: tasks };
}
