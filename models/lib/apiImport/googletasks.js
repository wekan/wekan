// Google Tasks API client for the import page (models/lib/apiImportServices.js).
// credentials: { token } - an OAuth 2 access token with the scope
// https://www.googleapis.com/auth/tasks.readonly. The token goes in the
// Authorization header only, never in a URL.

const API = 'https://tasks.googleapis.com/tasks/v1';
export const ALL = 'all';
export const MAX_LISTS = 100;
export const MAX_PAGES = 200;
export const MAX_TASKS = 20000;

function headers(credentials) {
  const token = credentials && typeof credentials.token === 'string' ? credentials.token.trim() : '';
  if (!token) throw new Error('A Google Tasks access token is required');
  return { Authorization: `Bearer ${token}`, Accept: 'application/json' };
}

// Every item of a paged Google API collection, following nextPageToken. A
// page token seen before, too many pages or too many items stop it.
async function paged(url, credentials, request, limit, kind) {
  const items = [];
  const seen = new Set();
  const ids = new Set();
  let pageToken = '';
  for (let page = 0; ; page += 1) {
    if (page >= MAX_PAGES) throw new Error('Google Tasks returned too many pages');
    const answer = await request(pageToken ? `${url}&pageToken=${encodeURIComponent(pageToken)}` : url,
      { method: 'GET', headers: headers(credentials) });
    if (!answer || typeof answer !== 'object' || Array.isArray(answer) ||
        (answer.kind !== undefined && answer.kind !== kind) ||
        (answer.items === undefined ? answer.kind !== kind : !Array.isArray(answer.items)) ||
        (answer.nextPageToken !== undefined && typeof answer.nextPageToken !== 'string')) {
      throw new Error('Google Tasks returned an invalid collection page');
    }
    for (const item of answer.items || []) {
      if (typeof item?.id !== 'string' || !item.id.trim() || ids.has(item.id)) {
        throw new Error('Google Tasks returned a missing or repeated item ID');
      }
      ids.add(item.id);
      items.push(item);
    }
    if (items.length > limit) throw new Error(`Google Tasks has more than ${limit} items to import`);
    const next = typeof answer.nextPageToken === 'string' ? answer.nextPageToken : '';
    if (!next) return items;
    if (seen.has(next)) throw new Error('Google Tasks repeated a page token');
    seen.add(next);
    pageToken = next;
  }
}

const listsOf = (credentials, request) =>
  paged(`${API}/users/@me/lists?maxResults=100`, credentials, request, MAX_LISTS, 'tasks#taskLists');

export async function list(credentials, request) {
  const lists = await listsOf(credentials, request);
  return [{ id: ALL, name: 'Google Tasks (all lists)' }, ...lists
    .filter(item => item && typeof item.id === 'string' && item.id)
    .map(item => ({ id: item.id, name: typeof item.title === 'string' && item.title.trim() ? item.title.trim() : item.id }))];
}

export async function fetch(credentials, id, request) {
  if (typeof id !== 'string' || !id) throw new Error('Choose what to import');
  let lists;
  if (id === ALL) {
    lists = (await listsOf(credentials, request)).filter(item => item && typeof item.id === 'string' && item.id);
  } else {
    const one = await request(`${API}/users/@me/lists/${encodeURIComponent(id)}`, { method: 'GET', headers: headers(credentials) });
    if (typeof one?.id !== 'string' || !one.id.trim() || (id !== '@default' && one.id !== id) ||
        typeof one.title !== 'string') throw new Error('Google Tasks did not return the selected list');
    lists = [one];
  }
  let count = 0;
  const out = [];
  for (const taskList of lists) {
    const tasks = await paged(`${API}/lists/${encodeURIComponent(taskList.id)}/tasks?maxResults=100&showCompleted=true&showHidden=true`,
      credentials, request, MAX_TASKS - count, 'tasks#tasks');
    count += tasks.length;
    out.push({ id: taskList.id, title: typeof taskList.title === 'string' ? taskList.title : '', tasks });
  }
  return { googletasks: true, lists: out };
}

export async function patchTask(credentials, listId, task, request, body) {
  const auth = headers(credentials);
  if (task.etag) auth['If-Match'] = task.etag;
  const result = await request(`${API}/lists/${encodeURIComponent(listId)}/tasks/${encodeURIComponent(task.id)}`,
    { method: 'PATCH', headers: auth, body });
  if (result?.id !== task.id || result.deleted === true ||
      (body.title !== undefined && typeof result.title !== 'string') ||
      (body.status !== undefined && result.status !== body.status) ||
      (body.notes !== undefined && result.notes !== undefined && typeof result.notes !== 'string')) {
    throw new Error('Google Tasks did not return the updated task');
  }
  return result;
}

export async function moveTask(credentials, listId, task, request, { parent = '', previous = '' } = {}) {
  const validId = id => typeof id === 'string' && id.trim() && id !== '.' && id !== '..';
  if (!validId(listId) || !validId(task?.id) ||
      (parent !== '' && !validId(parent)) || (previous !== '' && !validId(previous)) ||
      parent === task.id || previous === task.id || (parent && parent === previous)) {
    throw new Error('Invalid Google Tasks move');
  }
  if (task.assignmentInfo || task.hidden === true || task.deleted === true || task.status !== 'needsAction' ||
      typeof task.etag !== 'string' || !task.etag.trim()) {
    throw new Error('Google Tasks did not return a movable task');
  }
  const query = new URLSearchParams();
  if (parent) query.set('parent', parent);
  if (previous) query.set('previous', previous);
  const path = `${API}/lists/${encodeURIComponent(listId)}/tasks/${encodeURIComponent(task.id)}/move`;
  const result = await request(query.size ? `${path}?${query}` : path, {
    method: 'POST', headers: { ...headers(credentials), 'If-Match': task.etag },
  });
  if (result?.id !== task.id || result.deleted === true || (result.parent ?? '') !== parent ||
      typeof result.position !== 'string' || !result.position) {
    throw new Error('Google Tasks did not confirm the requested move');
  }
  return result;
}
