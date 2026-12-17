import { createHash } from 'node:crypto';
import { GRAPH, graphAll, graphHeaders, graphTimestamp } from './graph.js';
import { assertMsListsItems, msListsColumnMapping } from '../msListsApiFormat.js';
import { validMsListsSyncTarget } from '../listSyncSourceIdentity.js';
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
  assertMsListsItems(items);
  return { msListsApi: true, name: metadata.displayName, id: metadata.id.toLowerCase(), siteUrl: credentials.url, columns, items };
}

export async function fetch(credentials, id, request) {
  return readSnapshot(await readTarget(credentials, id, request), credentials, request);
}

function choiceKey(value) {
  return createHash('sha256').update(value).digest('hex');
}

function emptyChoiceTitle(choices) {
  let title = '(empty)';
  for (let i = 2; choices.has(title); i++) title = '(empty) (' + i + ')';
  return title;
}

function choiceTargets(target) {
  const targets = new Map();
  const ids = new Map();
  const names = new Map();
  const displays = new Map();
  const eligible = [];
  for (const column of target.columns) {
    if (typeof column?.id === 'string') {
      const id = column.id.toLowerCase();
      ids.set(id, (ids.get(id) || 0) + 1);
    }
    names.set(column?.name, (names.get(column?.name) || 0) + 1);
  }
  for (const column of target.columns) {
    if (!column || column.hidden || typeof column.id !== 'string' || !LIST_ID.test(column.id) ||
        typeof column.name !== 'string' || !/^[A-Za-z_][A-Za-z0-9_]{0,255}$/.test(column.name) ||
        typeof column.displayName !== 'string' || !column.displayName.trim() ||
        !['dropDownMenu', 'radioButtons'].includes(column.choice?.displayAs) ||
        !Array.isArray(column.choice.choices) ||
        names.get(column.name) !== 1 || ids.get(column.id.toLowerCase()) !== 1) continue;
    eligible.push(column);
    displays.set(column.displayName, (displays.get(column.displayName) || 0) + 1);
  }
  for (const column of eligible) {
    const prefix = target.metadata.id.toLowerCase() + '/' + column.id.toLowerCase() + '/';
    const label = displays.get(column.displayName) > 1
      ? column.displayName + ' (' + column.name + ')' : column.displayName;
    const values = new Set(column.choice.choices);
    for (const value of values) {
      if (typeof value !== 'string' || !value.trim() || !value.isWellFormed()) continue;
      const name = label + ' / ' + value;
      targets.set(prefix + choiceKey(value), { field: column.name, value, name });
    }
    targets.set(prefix + '~', { field: column.name, value: null, name: label + ' / ' + emptyChoiceTitle(values) });
  }
  return targets;
}

// A whole-list import and its choice mappings cannot overlap. Only split
// when every imported item belongs to a confirmed choice of the same column.
export function msListsImportMapping(snapshot, tasks) {
  const { status } = msListsColumnMapping(snapshot.columns);
  if (!status || !LIST_ID.test(snapshot.id)) return;
  const targets = choiceTargets({ columns: snapshot.columns, metadata: snapshot });
  const choices = new Map();
  for (const [key, choice] of targets) {
    if (choice.field === status) choices.set(choice.value, key.slice(snapshot.id.length + 1));
  }
  if (!choices.has(null) || choices.size < 2) return;
  const values = new Map(snapshot.items.map(({ id, fields }) =>
    [id, Object.hasOwn(fields, status) ? fields[status] : undefined]));
  if (tasks.some(task => !choices.has(values.get(task.externalId)))) return;
  const empty = emptyChoiceTitle(choices);
  const title = value => value ?? empty;
  return {
    columns: [...choices.keys()].map(value => ({ title: title(value) })),
    importStatusIds: Object.fromEntries([...choices].map(([value, id]) => [title(value), id])),
    tasks: tasks.map(task => ({ ...task, column_name: title(values.get(task.externalId)) })),
  };
}

export async function listSyncMsListsChoices(credentials, id, request) {
  const target = await readTarget(credentials, id, request);
  const targets = choiceTargets(target);
  const names = new Map();
  const used = new Set();
  const nextSuffix = new Map();
  // Board Sync displays 300 UTF-16 units. Keep the end of long choices
  // and resolve remaining collisions in stable ID order.
  for (const id of [...targets.keys()].sort()) {
    const { name } = targets.get(id);
    const label = name.length <= 300 ? name : (name.slice(0, 149) + '…' + name.slice(-150)).toWellFormed();
    let title = label;
    let i = nextSuffix.get(label) || 2;
    while (used.has(title)) {
      const suffix = ' (' + i++ + ')';
      title = label.slice(0, 300 - suffix.length).toWellFormed() + suffix;
    }
    nextSuffix.set(label, i);
    used.add(title);
    names.set(id, title);
  }
  return [...targets.keys()].map(id => ({ id, name: names.get(id) }));
}

async function readSyncTarget(credentials, key, request) {
  if (!validMsListsSyncTarget(key)) throw new Error('Choose a Microsoft List or one of its choice values.');
  const id = key.split('/')[0];
  const target = await readTarget(credentials, id, request);
  const choice = key.includes('/') ? choiceTargets(target).get(key.toLowerCase()) : undefined;
  if (key.includes('/') && !choice) throw new Error('Microsoft Graph did not confirm the selected list choice.');
  const snapshot = await readSnapshot(target, credentials, request);
  if (choice) snapshot.items = snapshot.items.filter(item =>
    Object.hasOwn(item.fields, choice.field) && item.fields[choice.field] === choice.value);
  return { target, snapshot };
}

export async function fetchForSync(credentials, key, request) {
  return (await readSyncTarget(credentials, key, request)).snapshot;
}

export async function prepareUpdates(credentials, key, request) {
  const { target, snapshot } = await readSyncTarget(credentials, key, request);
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
      const date = field === 'startDate' || field === 'dueDate';
      const clears = value === '' && (date || field === 'description');
      if (!name || name !== readable[match] || Object.hasOwn(fields, name) ||
          (clears && columns.get(name)?.required !== false) ||
          (date && !clears && !graphTimestamp(value))) {
        skipped += 1;
        continue;
      }
      if (field === 'description' && value && plannerPlainDescription(value) !== value) {
        skipped += 1;
        continue;
      }
      fields[name] = date && value === '' ? null : value;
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
