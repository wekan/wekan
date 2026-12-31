import { confluenceOrigin, validId, databaseId } from '../confluenceCloud.js';

export const MAX_EXPORT_CARDS = 100;
const MAX_PAGES = 10000;

function connection(credentials) {
  const email = credentials.username?.trim();
  const token = credentials.token?.trim();
  if (!email || /[:\s]/.test(email) || !token) throw new Error('Enter your Atlassian email and API token.');
  return {
    api: confluenceOrigin(credentials.url) + '/wiki/api/v2',
    headers: { Authorization: 'Basic ' + Buffer.from(email + ':' + token).toString('base64') },
  };
}

async function collection({ api, headers }, path, request, acceptsId = validId) {
  const rows = [];
  const ids = new Set();
  const cursors = new Set();
  const url = new URL(api + path);
  url.searchParams.set('limit', '25');
  let bytes = 0;
  for (;;) {
    const { data, link } = await request(url.href, { method: 'GET', headers, pagination: 'link' });
    if (!Array.isArray(data?.results)) throw new Error('Invalid Confluence collection.');
    bytes += Buffer.byteLength(JSON.stringify(data.results));
    if (bytes > 32 * 1024 * 1024 || rows.length + data.results.length > MAX_PAGES) {
      throw new Error('Confluence collection is too large.');
    }
    for (const row of data.results) {
      if (!acceptsId(row?.id) || ids.has(row.id)) throw new Error('Invalid or repeated Confluence ID.');
      ids.add(row.id);
      rows.push(row);
    }
    const next = data._links?.next || /<([^>]+)>\s*;\s*rel="?next"?/i.exec(link || '')?.[1];
    if (!next && !data.meta?.hasMore) return rows;
    // Keep the original route and options, even if a Link names another host.
    const cursor = next ? new URL(next, url).searchParams.get('cursor') : data.meta?.cursor;
    if (typeof cursor !== 'string' || !cursor || cursor.length > 4096 || cursors.has(cursor) || cursors.size >= 500) {
      throw new Error('Invalid Confluence pagination.');
    }
    cursors.add(cursor);
    url.searchParams.set('cursor', cursor);
  }
}

async function databaseInfo(site, id, request) {
  const db = await request(site.api + '/databases/' + id, { method: 'GET', headers: site.headers });
  if (db?.id !== id || !db.title) throw new Error('Invalid Confluence database.');
  return { id, name: db.title };
}

export async function list(credentials, request) {
  const id = databaseId(credentials.url);
  if (id) {
    const db = await databaseInfo(connection(credentials), id, request);
    return [{ id: 'database-' + id, name: db.name }];
  }
  const spaces = await collection(connection(credentials), '/spaces?status=current', request);
  return spaces.map(({ id, name, key }) => ({ id, name: name || key || id }));
}

export async function fetch(credentials, id, request) {
  const dbId = /^database-([1-9]\d{0,19})$/.exec(id)?.[1];
  const linked = databaseId(credentials.url);
  if (linked && linked !== dbId) throw new Error('Choose the linked Confluence database.');
  if (dbId) {
    const site = connection(credentials);
    const database = await databaseInfo(site, dbId, request);
    const path = '/databases/' + dbId;
    const opaqueId = value => typeof value === 'string' && /^[a-zA-Z0-9_-]{1,128}$/.test(value);
    const fields = await collection(site, path + '/fields', request, opaqueId);
    const results = await collection(site, path + '/entries', request, opaqueId);
    return { database, fields, results };
  }
  if (!validId(id)) throw new Error('Choose a Confluence space.');
  const site = connection(credentials);
  const space = await request(site.api + '/spaces/' + id, { method: 'GET', headers: site.headers });
  if (space?.id !== id || !space.name) throw new Error('Invalid Confluence space.');
  const results = await collection(site, '/spaces/' + id + '/pages?status=current&body-format=storage', request);
  if (results.some(page => page.spaceId !== id || page.status !== 'current')) {
    throw new Error('Unexpected Confluence page or space.');
  }
  return { space: { id, name: space.name }, results };
}

function storage(text) {
  const escaped = (text || '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  return '<p>' + escaped.replace(/\r\n?|\n/g, '<br />') + '</p>';
}

// A parent outside the authorized export scope is never looked up.
function parentFirst(cards) {
  const pending = new Map(cards.map(card => [card.cardId, card]));
  const ordered = [];
  if (pending.size !== cards.length) throw new Error('Repeated Confluence export card.');
  while (pending.size) {
    const before = pending.size;
    for (const [id, card] of pending) {
      if (pending.has(card.parentId)) continue;
      ordered.push(card);
      pending.delete(id);
    }
    if (pending.size === before) throw new Error('Circular parent links in Confluence export.');
  }
  return ordered;
}

// Only create new pages. A timeout can mean the page already exists, so
// report the partial result rather than retrying a POST.
export async function createPages(credentials, spaceId, cards, request, canSend) {
  if (!validId(spaceId) || !cards.length || cards.length > MAX_EXPORT_CARDS) {
    throw new Error('Choose a Confluence space and 1 to 100 cards.');
  }
  const { api, headers } = connection(credentials);
  const titles = new Set();
  const ordered = parentFirst(cards);
  const pages = ordered.map(card => {
    const title = card.title?.trim();
    if (!title || titles.has(title.toLowerCase())) throw new Error('Confluence needs a unique title for each page.');
    titles.add(title.toLowerCase());
    return { spaceId, status: 'current', title, body: { representation: 'storage', value: storage(card.description) } };
  });
  const created = [];
  const ids = new Map();
  for (const [index, body] of pages.entries()) {
    const { cardId, parentId } = ordered[index];
    if (ids.has(parentId)) body.parentId = ids.get(parentId);
    const stop = (status, outcome) => ({ created, stoppedAt: cardId, status, outcome, remaining: cards.length - index - 1 });
    try {
      if (!await canSend(cardId)) return stop(403, 'rejected');
    } catch {
      return stop(403, 'rejected');
    }
    try {
      const page = await request(api + '/pages', { method: 'POST', headers, body });
      if (!validId(page?.id)) return stop(0, 'unknown');
      ids.set(cardId, page.id);
      created.push({ cardId, id: page.id });
    } catch (error) {
      const status = Number(error.status) || 0;
      return stop(status, status >= 400 && status < 500 && status !== 408 ? 'rejected' : 'unknown');
    }
  }
  return { created };
}
