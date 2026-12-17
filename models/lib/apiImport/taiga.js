import { MAX_TAIGA_ITEMS } from '../taigaFormat.js';
import { assigneeEmailSnapshots } from '../notionSyncMembers.js';

const isId = value => typeof value === 'string' ? /^[1-9]\d{0,15}$/.test(value)
  : Number.isSafeInteger(value) && value > 0;
const rows = value => Array.isArray(value) ? value : [];
const nameById = values => new Map(rows(values).filter(row => isId(row?.id) && typeof row.name === 'string')
  .map(row => [String(row.id), row.name]));
const lookup = (map, id) => map.get(String(id));

function taigaGet({ url, token }, request) {
  const base = url.replace(/\/api\/v1$/, '');
  const headers = { Authorization: `Bearer ${token}`, 'x-disable-pagination': 'True' };
  return path => request(`${base}/api/v1/${path}`, { method: 'GET', headers });
}

export async function list(credentials, request) {
  const get = taigaGet(credentials, request);
  const account = await get('users/me');
  if (!isId(account?.id)) throw new Error('Invalid Taiga account');
  const projects = await get(`projects?member=${account.id}`);
  if (!Array.isArray(projects)) throw new Error('Invalid Taiga project list');
  return projects.filter(project => isId(project?.id) && typeof project.name === 'string' && project.name.trim())
    .map(({ id, name }) => ({ id: String(id), name }));
}

const historyResource = { userstories: 'userstory', tasks: 'task', issues: 'issue', epics: 'epic' };
const resourceNames = Object.keys(historyResource);

const refPrefix = { userstories: 'us', tasks: 'task', issues: 'issue', epics: 'epic' };

function assignedTaigaUsers(item) {
  if (Object.hasOwn(item, 'assigned_users')) return Array.isArray(item.assigned_users) ? item.assigned_users : undefined;
  if (item.assigned_to === null) return [];
  if (item.assigned_to !== undefined) return [item.assigned_to];
}

async function readTaigaMemberSnapshots(get, items, projectId) {
  const assignments = resourceNames.flatMap(resource => items[resource].map(item => ({
    id: `${refPrefix[resource]}-${item.ref}`, users: assignedTaigaUsers(item),
  })));
  const assigned = new Set(assignments.flatMap(item => (item.users || []).filter(isId).map(String)));
  const members = new Map();
  if (assigned.size) {
    let membershipRows;
    try {
      membershipRows = await get(`memberships?project=${projectId}`);
    } catch (error) {
      if (error?.status !== 403 && error?.status !== 404) throw error;
      membershipRows = [];
    }
    if (!Array.isArray(membershipRows) || membershipRows.length > MAX_TAIGA_ITEMS ||
        membershipRows.some(row => String(row?.project) !== projectId)) {
      throw new Error('Invalid Taiga project membership list');
    }
    for (const membership of membershipRows) {
      if (!isId(membership.user)) continue;
      const userId = String(membership.user);
      if (!assigned.has(userId)) continue;
      const email = membership.is_user_active !== false ? membership.user_email : undefined;
      // Invitation email addresses are not evidence of an assigned account.
      members.set(userId, members.has(userId) ? undefined : { email });
    }
  }
  return assigneeEmailSnapshots(assignments, 'id', item => item.users?.map(id =>
    isId(id) ? members.get(String(id)) : undefined));
}

async function readComments(get, items) {
  const work = resourceNames.flatMap(resource => items[resource].map(item => ({ resource, item })));
  let commentCount = 0;
  for (let offset = 0; offset < work.length; offset += 8) {
    await Promise.all(work.slice(offset, offset + 8).map(async ({ resource, item }) => {
      const history = await get(`history/${historyResource[resource]}/${item.id}`);
      if (!Array.isArray(history) || history.some(entry => typeof entry?.comment !== 'string')) {
        throw new Error('Invalid Taiga comment history');
      }
      const seen = new Set();
      item.history = history.filter(entry => entry.comment.trim() && !entry.delete_comment_date && !entry.is_hidden)
        .map(entry => {
          if (typeof entry.id !== 'string' || !/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(entry.id)
              || seen.has(entry.id)) throw new Error('Invalid or repeated Taiga comment ID');
          seen.add(entry.id);
          return {
            id: entry.id,
            comment: entry.comment,
            user: [entry.user?.username, entry.user?.name],
            created_at: entry.created_at,
          };
        });
      commentCount += item.history.length;
      if (commentCount > MAX_TAIGA_ITEMS) throw new Error('Taiga comment limit exceeded');
    }));
  }
}

async function readAttachments(get, items, projectId) {
  const work = resourceNames.flatMap(resource => items[resource].map(item => ({ resource, item })));
  let attachmentCount = 0;
  for (let offset = 0; offset < work.length; offset += 8) {
    await Promise.all(work.slice(offset, offset + 8).map(async ({ resource, item }) => {
      const files = await get(`${resource}/attachments?project=${projectId}&object_id=${item.id}`);
      if (!Array.isArray(files) || files.some(file => !isId(file?.id)
          || String(file.project) !== projectId || String(file.object_id) !== String(item.id))) {
        throw new Error('Invalid Taiga attachment list');
      }
      if (new Set(files.map(file => String(file.id))).size !== files.length) {
        throw new Error('Repeated Taiga attachment ID');
      }
      attachmentCount += files.length;
      if (attachmentCount > MAX_TAIGA_ITEMS) throw new Error('Taiga attachment limit exceeded');
      item.attachments = files.map(({ id, name, sha1, modified_date: modified }) => ({
        path: `${resource}/attachments/${id}`, name,
        ...(typeof sha1 === 'string' && /^[a-f0-9]{40}$/i.test(sha1) ? { sha1 } : {}),
        ...(typeof modified === 'string' && modified.length <= 64 && Number.isFinite(Date.parse(modified)) ? { modified } : {}),
      }));
    }));
  }
}

const statusFields = { userstories: 'us_statuses', tasks: 'task_statuses', issues: 'issue_statuses', epics: 'epic_statuses' };
const resourceLabels = { userstories: 'User stories', tasks: 'Tasks', issues: 'Issues', epics: 'Epics' };

async function readProject(get, projectId) {
  if (typeof projectId !== 'string' || !isId(projectId)) throw new Error('Choose a Taiga project');
  const project = await get(`projects/${projectId}`);
  if (String(project?.id) !== projectId || typeof project.name !== 'string' || !Array.isArray(project.us_statuses)) {
    throw new Error('Invalid Taiga project');
  }
  return project;
}

export async function listSyncTaigaStatuses(credentials, projectId, request) {
  const project = await readProject(taigaGet(credentials, request), projectId);
  return resourceNames.flatMap(resource => [...nameById(project[statusFields[resource]])]
    .filter(([, name]) => name.trim())
    .map(([id, name]) => ({ id: projectId + '/' + resource + '/' + id, name: resourceLabels[resource] + ' · ' + name.trim() })));
}

export async function fetchForSync(credentials, target, request, fields) {
  const [projectId, resource, status, extra] = String(target || '').split('/');
  if (extra !== undefined || (resource !== undefined && (!Object.hasOwn(statusFields, resource) || !isId(status)))) {
    throw new Error('Choose a Taiga project or project/resource/status');
  }
  return fetchProject(credentials, projectId, request, ['title', ...(fields || [])], resource, status);
}

// apiImportFetch passes provider options after fields. Only fetchForSync
// may narrow the project to a resource and status.
export function fetch(credentials, projectId, request, fields) {
  return fetchProject(credentials, projectId, request, fields);
}

async function fetchProject(credentials, projectId, request, fields, selectedResource, selectedStatus) {
  const get = taigaGet(credentials, request);
  const project = await readProject(get, projectId);
  if (selectedResource && !nameById(project[statusFields[selectedResource]]).has(selectedStatus)) {
    throw new Error('Taiga did not confirm the selected status');
  }

  const collections = await Promise.all(resourceNames.map(resource => get(`${resource}?project=${projectId}`)));
  const matches = row => String(row?.project) === projectId && isId(row.id) && isId(row.ref);
  if (collections.some(collection => !Array.isArray(collection) || !collection.every(matches)) ||
      collections.reduce((total, collection) => total + collection.length, 0) > MAX_TAIGA_ITEMS) {
    throw new Error('Invalid or oversized Taiga work item list');
  }

  const items = Object.fromEntries(resourceNames.map((name, index) => [name,
    collections[index].map(item => ({ ...item, history: undefined, attachments: undefined })),
  ]));
  const selected = (resource, item) => !selectedResource ||
    (resource === selectedResource && String(item.status) === selectedStatus);
  const details = [];
  for (const resource of resourceNames) {
    const seenIds = new Set();
    const seenRefs = new Set();
    for (const [index, item] of items[resource].entries()) {
      const id = String(item.id);
      const ref = String(item.ref);
      if (seenIds.has(id) || seenRefs.has(ref)) throw new Error('Repeated Taiga work item');
      seenIds.add(id);
      seenRefs.add(ref);
      if (selected(resource, item) && typeof item.description !== 'string') details.push({ resource, index, item });
    }
  }
  for (let offset = 0; offset < details.length; offset += 8) {
    await Promise.all(details.slice(offset, offset + 8).map(async ({ resource, index, item }) => {
      const detail = await get(`${resource}/${item.id}`);
      if (!matches(detail) || String(detail.id) !== String(item.id) || String(detail.ref) !== String(item.ref)) {
        throw new Error('Unexpected Taiga work item');
      }
      items[resource][index] = { ...item, ...detail, history: undefined, attachments: undefined };
    }));
  }

  const scopedItems = selectedResource ? Object.fromEntries(resourceNames.map(resource => [resource,
    items[resource].filter(item => selected(resource, item)),
  ])) : items;
  if (!fields?.length || fields.includes('comments')) await readComments(get, scopedItems);
  if (!fields?.length || fields.includes('attachments')) await readAttachments(get, scopedItems, projectId);
  const memberSnapshots = fields?.includes('taigaPeople') ? await readTaigaMemberSnapshots(get, scopedItems, projectId) : undefined;

  const names = Object.fromEntries(Object.entries(statusFields).map(([resource, key]) => [resource, nameById(project[key])]));
  const swimlanes = nameById(project.swimlanes);
  const issueTypes = nameById(project.issue_types);
  const priorities = nameById(project.priorities);
  const severities = nameById(project.severities);
  const storyRefs = new Map(items.userstories.map(item => [String(item.id), item.ref]));
  const orderedEpics = [...items.epics].sort((a, b) => (Number(a.epics_order) || 0) - (Number(b.epics_order) || 0));
  const epicRefs = new Map(orderedEpics.map((item, index) => [String(item.id), { ref: item.ref, index }]));
  const scopedEpicRefs = story => {
    if (!selectedResource || !Array.isArray(story.epics) ||
        story.epics.some(epic => !isId(epic?.project?.id) ||
          (String(epic.project.id) === projectId && !epicRefs.has(String(epic.id))))) return;
    return story.epics.filter(epic => String(epic.project.id) === projectId).map(epic => epicRefs.get(String(epic.id)))
      .sort((a, b) => a.index - b.index).map(epic => epic.ref);
  };
  const storiesByEpic = new Map();
  for (const story of items.userstories) {
    for (const epic of rows(story.epics)) {
      if (!epicRefs.has(String(epic?.id)) || String(epic?.project?.id) !== projectId) continue;
      const refs = storiesByEpic.get(String(epic.id)) || [];
      refs.push({ user_story: story.ref });
      storiesByEpic.set(String(epic.id), refs);
    }
  }

  const common = (item, resource) => ({
    ref: item.ref,
    ...(names[resource].has(String(item.status)) ? { syncStatusId: String(item.status) } : {}),
    ...(item.history ? { history: item.history } : {}),
    ...(item.attachments ? { attachments: item.attachments } : {}),
    subject: item.subject,
    description: item.description,
    status: lookup(names[resource], item.status) || item.status_extra_info?.name,
    assigned_to: item.assigned_to_extra_info?.username,
    owner: item.owner_extra_info?.username,
    tags: item.tags,
    created_date: item.created_date,
    due_date: item.due_date,
    is_blocked: item.is_blocked,
    blocked_note: item.blocked_note,
  });
  const orderedMetadata = (values, includeStatus = false) => rows(values).map(row => ({
    ...(includeStatus && isId(row?.id) ? { syncStatusId: String(row.id) } : {}),
    name: row?.name, order: row?.order, is_archived: row?.is_archived, wip_limit: row?.wip_limit,
  }));
  return {
    name: project.name,
    syncProjectId: projectId,
    ...(selectedResource ? { syncResource: selectedResource } : {}),
    ...(memberSnapshots ? { memberSnapshots } : {}),
    us_statuses: orderedMetadata(project.us_statuses, true),
    epic_statuses: orderedMetadata(project.epic_statuses),
    swimlanes: orderedMetadata(project.swimlanes),
    default_us_status: lookup(names.userstories, project.default_us_status),
    default_epic_status: lookup(names.epics, project.default_epic_status),
    default_issue_status: lookup(names.issues, project.default_issue_status),
    user_stories: scopedItems.userstories.map(item => ({
      ...common(item, 'userstories'), swimlane: lookup(swimlanes, item.swimlane),
      syncEpicRefs: scopedEpicRefs(item),
      kanban_order: item.kanban_order, finish_date: item.finish_date,
      client_requirement: item.client_requirement, team_requirement: item.team_requirement,
    })),
    tasks: scopedItems.tasks.map(item => ({
      ...common(item, 'tasks'), user_story: selectedResource && item.user_story === null ? null : lookup(storyRefs, item.user_story),
      us_order: item.us_order, finished_date: item.finished_date, is_iocaine: item.is_iocaine,
    })),
    issues: scopedItems.issues.map(item => ({
      ...common(item, 'issues'), type: lookup(issueTypes, item.type),
      priority: lookup(priorities, item.priority), severity: lookup(severities, item.severity),
    })),
    epics: scopedItems.epics.map(item => ({
      ...common(item, 'epics'), color: item.color, epics_order: item.epics_order,
      related_user_stories: storiesByEpic.get(String(item.id)),
    })),
  };
}
