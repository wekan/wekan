import { distinctTaskListTitles } from '../taskListTitles.js';
import { isWrikeId } from '../wrikeApiFormat.js';
import { assigneeEmailSnapshots, lookupAssigneeContacts } from '../notionSyncMembers.js';

const MAX_PAGES = 100;
const MAX_RECORDS = 20000;

function get({ url, token }, request, path, query) {
  const params = query ? `?${new URLSearchParams(query)}` : '';
  return request(`${url}/api/v4/${path}${params}`, { headers: { Authorization: `Bearer ${token}` } });
}

async function readPages(credentials, request, path, kind, query) {
  const result = [];
  const ids = new Set();
  const tokens = new Set();
  let nextPageToken;
  for (let page = 0; page < MAX_PAGES; page += 1) {
    const response = await get(credentials, request, path, {
      ...query, ...(nextPageToken ? { nextPageToken } : { pageSize: 100 }),
    });
    if (response?.kind !== kind || !Array.isArray(response.data) ||
        result.length + response.data.length > MAX_RECORDS) throw new Error('Invalid Wrike API result');
    for (const row of response.data) {
      if (!isWrikeId(row?.id) || ids.has(row.id)) throw new Error('Invalid or repeated Wrike record ID');
      ids.add(row.id);
      result.push(row);
    }
    nextPageToken = response.nextPageToken;
    if (nextPageToken === undefined || nextPageToken === null) return result;
    if (typeof nextPageToken !== 'string' || !nextPageToken || nextPageToken.length > 4096 ||
        tokens.has(nextPageToken) || !response.data.length) throw new Error('Incomplete Wrike API pagination');
    tokens.add(nextPageToken);
  }
  throw new Error('Wrike API pagination did not finish');
}

export async function list(credentials, request) {
  const folders = await readPages(credentials, request, 'folders', 'folders', { descendants: false });
  return folders.filter(row => typeof row.title === 'string' && row.title.trim() && row.scope !== 'Rb')
    .map(row => ({ id: row.id, name: row.title }));
}

const validCustomStatus = id => typeof id === 'string' && /^[A-Z0-9]{16}$/.test(id);

export async function listSyncWrikeStatuses(credentials, id, request) {
  const { path } = await readFolder(credentials, id, request);
  const response = await get(credentials, request, 'workflows');
  if (response?.kind !== 'workflows' || !Array.isArray(response.data) || response.data.length > MAX_RECORDS) {
    throw new Error('Invalid Wrike workflow catalog');
  }
  const choices = new Map();
  for (const workflow of response.data) {
    if (typeof workflow?.name !== 'string' || !Array.isArray(workflow.customStatuses)) {
      throw new Error('Invalid Wrike workflow');
    }
    for (const status of workflow.customStatuses) {
      if (!validCustomStatus(status?.id) || typeof status.name !== 'string' || !status.name.trim() || choices.has(status.id)) {
        throw new Error('Invalid or repeated Wrike workflow status');
      }
      choices.set(status.id, workflow.name + ' · ' + status.name.trim());
      if (choices.size > MAX_RECORDS) throw new Error('Wrike returned too many workflow statuses');
    }
  }
  // Wrike's account catalog omits space workflows. Include IDs from tasks
  // in this folder tree without exposing task titles in the picker.
  const tasks = await readPages(credentials, request, path + '/tasks', 'tasks', { descendants: true, subTasks: true });
  for (const { customStatusId, status } of tasks) {
    if (!validCustomStatus(customStatusId) || choices.has(customStatusId)) continue;
    const label = ['Active', 'Completed', 'Deferred', 'Cancelled'].includes(status) ? status : 'Status';
    choices.set(customStatusId, label + ' (' + customStatusId + ')');
    if (choices.size > MAX_RECORDS) throw new Error('Wrike returned too many workflow statuses');
  }
  return [...distinctTaskListTitles(choices)].map(([status, name]) => ({ id: id + '/' + status, name }));
}

export async function fetchForSync(credentials, target, request, fields) {
  const [id, status, extra] = String(target || '').split('/');
  if (extra !== undefined || (status !== undefined && !validCustomStatus(status))) {
    throw new Error('Choose a Wrike folder or folder/status');
  }
  return fetch(credentials, id, request, fields, { forSync: true, status });
}

async function readWrikeAssignees(credentials, request, folder, tasks) {
  const ids = tasks.flatMap(task => Array.isArray(task.responsibleIds) ? task.responsibleIds.filter(isWrikeId) : []);
  const contacts = await lookupAssigneeContacts(ids, async batch => {
    const path = 'contacts/' + batch.map(encodeURIComponent).join(',');
    const response = await get(credentials, request, path);
    if (response?.kind !== 'contacts' || response.nextPageToken) throw new Error('Invalid Wrike contacts response');
    return response.data;
  });
  return assigneeEmailSnapshots(tasks, 'id', task => {
    if (!Array.isArray(task.responsibleIds)) return undefined;
    const accountId = task.accountId ?? folder.accountId;
    return task.responsibleIds.map(id => {
      const contact = contacts.get(id);
      if (contact?.type !== 'Person' || !Array.isArray(contact.profiles)) return undefined;
      const profiles = accountId == null ? contact.profiles : contact.profiles.filter(profile => profile?.accountId === accountId);
      // A contact can have a different email in a different Wrike account.
      return profiles.length === 1 ? profiles[0] : undefined;
    });
  });
}

async function readFolder(credentials, id, request) {
  if (!isWrikeId(id)) throw new Error('Choose a Wrike folder or project');
  const path = `folders/${encodeURIComponent(id)}`;
  const answer = await get(credentials, request, path);
  const folder = answer?.data?.[0];
  if (answer?.kind !== 'folders' || !Array.isArray(answer.data) || answer.data.length !== 1 || folder?.id !== id ||
      typeof folder.title !== 'string' || !folder.title.trim() || folder.scope === 'Rb') {
    throw new Error('Wrike did not return the selected folder or project');
  }
  return { path, folder };
}

export async function fetch(credentials, id, request, fields, { forSync = false, status } = {}) {
  const { path, folder } = await readFolder(credentials, id, request);
  const subtasks = forSync || !fields?.length || fields.includes('subtasks');
  const people = forSync && fields?.includes('wrikePeople');
  const optional = [
    ...(!fields?.length || fields.includes('description') ? ['description'] : []),
    ...(subtasks ? ['superTaskIds'] : []),
    ...(people ? ['responsibleIds'] : []),
  ];
  const tasks = await readPages(credentials, request, `${path}/tasks`, 'tasks', {
    descendants: true, subTasks: subtasks, fields: JSON.stringify(optional),
    ...(status ? { customStatuses: JSON.stringify([status]) } : {}),
  });
  if (status && tasks.some(task => task.customStatusId !== status)) {
    throw new Error('Wrike returned a task outside the selected status');
  }
  return { folder: { id, name: folder.title }, tasks,
    ...(people ? { memberSnapshots: await readWrikeAssignees(credentials, request, folder, tasks) } : {}) };
}
