const API_ROOT = 'https://zenkit.com/api/v1';
const PAGE_SIZE = 100;
const MAX_PAGES = 200;
const shortId = /^[A-Za-z0-9_-]{1,64}$/;
const uuid = /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i;

function transport({ token }, request) {
  if (typeof token !== 'string' || !token.trim()) throw new Error('Enter a Zenkit API key');
  const headers = { 'Zenkit-API-Key': token.trim() };
  return (path, body) => request(API_ROOT + path, { method: body ? 'POST' : 'GET', headers, ...(body ? { body } : {}) });
}

export async function list(credentials, request) {
  const rows = await transport(credentials, request)('/users/me/lists');
  if (!Array.isArray(rows) || rows.length > PAGE_SIZE * MAX_PAGES) throw new Error('Invalid Zenkit collection list');
  const collections = new Map();
  for (const row of rows) {
    if (typeof row?.shortId !== 'string' || !shortId.test(row.shortId) ||
        typeof row.name !== 'string' || !row.name.trim() || collections.has(row.shortId)) {
      throw new Error('Invalid or repeated Zenkit collection');
    }
    collections.set(row.shortId, { id: row.shortId, name: row.name.trim() });
  }
  return [...collections.values()];
}

export async function fetch(credentials, id, request) {
  if (typeof id !== 'string' || !shortId.test(id)) throw new Error('Invalid Zenkit collection ID');
  const send = transport(credentials, request);
  const path = '/lists/' + id;
  const [list, elements] = await Promise.all([send(path), send(path + '/elements')]);
  if (list?.shortId !== id || !Number.isSafeInteger(list.id) || list.id < 1 ||
      typeof list.name !== 'string' || !list.name.trim() || !Array.isArray(elements) ||
      elements.length > PAGE_SIZE * MAX_PAGES) throw new Error('Invalid Zenkit collection details');

  const entries = new Map();
  for (let page = 0; page < MAX_PAGES; page += 1) {
    const rows = await send(path + '/entries/filter', {
      filter: {}, limit: PAGE_SIZE, skip: page * PAGE_SIZE, allowDeprecated: false,
      orderBy: [{ column: 'id', direction: 'asc' }],
    });
    if (!Array.isArray(rows) || rows.length > PAGE_SIZE) throw new Error('Invalid Zenkit entry collection');
    for (const row of rows) {
      if (typeof row?.uuid !== 'string' || !uuid.test(row.uuid) || row.listId !== list.id || entries.has(row.uuid)) {
        throw new Error('Invalid or repeated Zenkit entry');
      }
      entries.set(row.uuid, row.deprecated_at === 'null' ? { ...row, deprecated_at: null } : row);
    }
    if (rows.length < PAGE_SIZE) return { list, elements, entries: [...entries.values()] };
  }
  throw new Error('Zenkit entry pagination did not finish');
}
