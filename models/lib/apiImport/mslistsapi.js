import { GRAPH, graphAll, graphHeaders } from './graph.js';
import { msListsColumnMapping } from '../msListsApiFormat.js';
import { plannerPlainDescription } from '../plannerApiFormat.js';

const MAX_PAGES = 1000;
const MAX_ITEMS = 50000;
const LIST_ID = /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i;

function siteEndpoint(value) {
  const url = new URL(value);
  if (url.protocol !== 'https:' || !url.hostname.endsWith('.sharepoint.com') ||
      url.username || url.password || url.port || url.search || url.hash) {
    throw new Error('Use the HTTPS address of a SharePoint site.');
  }
  const path = url.pathname.replace(/\/+$/, '');
  return GRAPH + '/sites/' + url.hostname + (path ? ':' + path : '');
}

async function listEndpoint(credentials, headers, request) {
  const site = await request(siteEndpoint(credentials.url), { method: 'GET', headers });
  if (typeof site?.id !== 'string' || !site.id || site.id.length > 240) {
    throw new Error('Microsoft Graph did not return a SharePoint site ID.');
  }
  return GRAPH + '/sites/' + encodeURIComponent(site.id) + '/lists';
}

export async function list(credentials, request) {
  const headers = graphHeaders(credentials);
  const endpoint = await listEndpoint(credentials, headers, request);
  const lists = await graphAll(endpoint + '?$select=id,displayName,list,system', headers, request,
    { pages: 0 }, { what: 'Microsoft Lists', max: MAX_PAGES, maxItems: MAX_ITEMS });
  return lists.filter(row => row?.list?.template === 'genericList' && !row.system &&
    typeof row.id === 'string' && LIST_ID.test(row.id) && typeof row.displayName === 'string' && row.displayName)
    .map(row => ({ id: row.id, name: row.displayName }));
}

async function readTarget(credentials, id, request) {
  if (typeof id !== 'string' || !LIST_ID.test(id)) throw new Error('Choose a Microsoft List by its ID.');
  const headers = graphHeaders(credentials);
  const endpoint = (await listEndpoint(credentials, headers, request)) + '/' + id.toLowerCase();
  const metadata = await request(endpoint + '?$select=id,displayName,list', { method: 'GET', headers });
  if (typeof metadata?.id !== 'string' || metadata.id.toLowerCase() !== id.toLowerCase() ||
      typeof metadata.displayName !== 'string' || !metadata.displayName || metadata.list?.template !== 'genericList') {
    throw new Error('Microsoft Graph did not return the selected Microsoft List.');
  }
  const state = { pages: 0 };
  const columns = await graphAll(endpoint + '/columns', headers, request, state,
    { what: 'Microsoft List columns', max: MAX_PAGES, maxItems: 2000 });
  return { endpoint, metadata, headers, columns, state };
}

async function readSnapshot({ endpoint, metadata, headers, columns, state }, credentials, request) {
  const items = await graphAll(endpoint + '/items?$expand=fields', headers, request, state,
    { what: 'Microsoft List items', max: MAX_PAGES, maxItems: MAX_ITEMS });
  return { msListsApi: true, name: metadata.displayName, id: metadata.id.toLowerCase(), siteUrl: credentials.url, columns, items };
}

export async function fetch(credentials, id, request) {
  return readSnapshot(await readTarget(credentials, id, request), credentials, request);
}

export async function prepareUpdates(credentials, id, request) {
  const target = await readTarget(credentials, id, request);
  const snapshot = await readSnapshot(target, credentials, request);
  const items = new Map(snapshot.items.map(item => [item.id, item]));
  const columns = new Map(target.columns.map(column => [column?.name, column]));
  const readable = msListsColumnMapping(target.columns);
  const writable = msListsColumnMapping(target.columns, { writable: true });
  const sourceFields = { title: 'title', description: 'description', startDate: 'start', dueDate: 'due' };

  async function update(itemId, changes, canSend) {
    const item = items.get(itemId);
    const etag = item?.eTag || item?.['@odata.etag'];
    if (!/^[1-9][0-9]{0,15}$/.test(itemId) || typeof etag !== 'string' ||
        !/^(?:W\/)?"[^"\x00-\x1f\x7f]{1,512}"$/.test(etag)) {
      throw new Error('Microsoft Graph did not return a valid item ETag for write-back.');
    }
    const fields = Object.create(null);
    let skipped = 0;
    for (const [field, value] of Object.entries(changes)) {
      const match = Object.hasOwn(sourceFields, field) && sourceFields[field];
      const name = match && writable[match];
      if (!name || name !== readable[match] || Object.hasOwn(fields, name) ||
          ((field === 'startDate' || field === 'dueDate') && value === '' && columns.get(name)?.required !== false)) {
        skipped += 1;
        continue;
      }
      if (field === 'description' && value && plannerPlainDescription(value) !== value) {
        skipped += 1;
        continue;
      }
      fields[name] = value === '' && (field === 'startDate' || field === 'dueDate') ? null : value;
    }
    if (Object.keys(fields).length && await canSend()) {
      await request(target.endpoint + '/items/' + itemId + '/fields', {
        method: 'PATCH', headers: { ...target.headers, 'If-Match': etag }, body: fields,
      });
    }
    return skipped;
  }

  return { snapshot, update };
}

export const MAX_MS_LISTS_EXPORT_CARDS = 100;

export async function createItems(credentials, id, cards, request, canSend) {
  if (!cards.length || cards.length > MAX_MS_LISTS_EXPORT_CARDS) {
    throw new Error('Select between 1 and 100 cards to export to Microsoft Lists.');
  }
  const ids = new Set();
  for (const card of cards) {
    if (typeof card?.cardId !== 'string' || ids.has(card.cardId) ||
        typeof card.title !== 'string' || !card.title.trim()) {
      throw new Error('Invalid or repeated card in Microsoft Lists export.');
    }
    ids.add(card.cardId);
  }
  const { endpoint, headers, columns } = await readTarget(credentials, id, request);
  const mapping = msListsColumnMapping(columns, { writable: true });
  if (!mapping.title) throw new Error('The Microsoft List needs a writable title column.');
  const mappedColumns = [mapping.title, mapping.description, mapping.start, mapping.due].filter(Boolean);
  if (new Set(mappedColumns).size !== mappedColumns.length) {
    throw new Error('The Microsoft List returned ambiguous column definitions.');
  }
  const created = [];
  let skippedDescriptions = 0;
  let skippedDates = 0;
  for (const [index, card] of cards.entries()) {
    const stoppedAt = card.cardId;
    const failure = (status, outcome) => ({
      created, skippedDescriptions, skippedDates, stoppedAt, status, outcome,
      remaining: cards.length - index - 1,
    });
    if (!await canSend(card.cardId)) return failure(403, 'rejected');
    const fields = Object.create(null);
    fields[mapping.title] = card.title.trim();
    const text = card.description ? plannerPlainDescription(card.description) : undefined;
    if (mapping.description && text !== undefined) fields[mapping.description] = text;
    let omittedDates = 0;
    for (const [name, value] of [[mapping.start, card.startAt], [mapping.due, card.dueAt]]) {
      if (!(value instanceof Date) || !Number.isFinite(value.getTime())) continue;
      if (name) fields[name] = value.toISOString();
      else omittedDates += 1;
    }
    let item;
    try {
      item = await request(endpoint + '/items', { method: 'POST', headers, body: { fields } });
    } catch (error) {
      const status = Number(error?.status) || 0;
      return failure(status, status >= 400 && status < 500 && status !== 408 ? 'rejected' : 'unknown');
    }
    if (typeof item?.id !== 'string' || !/^[1-9][0-9]{0,15}$/.test(item.id) ||
        created.some(row => row.id === item.id)) return failure(0, 'unknown');
    created.push({ cardId: card.cardId, id: item.id });
    skippedDescriptions += Number(Boolean(card.description && (!mapping.description || text === undefined)));
    skippedDates += omittedDates;
  }
  return { created, skippedDescriptions, skippedDates };
}
