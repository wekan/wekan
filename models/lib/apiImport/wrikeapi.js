import { isWrikeId } from '../wrikeApiFormat.js';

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

export function fetchForSync(credentials, id, request, fields) {
  return fetch(credentials, id, request, fields, { forSync: true });
}

export async function fetch(credentials, id, request, fields, { forSync = false } = {}) {
  if (!isWrikeId(id)) throw new Error('Choose a Wrike folder or project');
  const path = `folders/${encodeURIComponent(id)}`;
  const answer = await get(credentials, request, path);
  const folder = answer?.data?.[0];
  if (answer?.kind !== 'folders' || !Array.isArray(answer.data) || answer.data.length !== 1 || folder?.id !== id ||
      typeof folder.title !== 'string' || !folder.title.trim() || folder.scope === 'Rb') {
    throw new Error('Wrike did not return the selected folder or project');
  }
  const subtasks = forSync || !fields?.length || fields.includes('subtasks');
  const optional = [
    ...(!fields?.length || fields.includes('description') ? ['description'] : []),
    ...(subtasks ? ['superTaskIds'] : []),
  ];
  const tasks = await readPages(credentials, request, `${path}/tasks`, 'tasks', {
    descendants: true, subTasks: subtasks, fields: JSON.stringify(optional),
  });
  return { folder: { id, name: folder.title }, tasks };
}
