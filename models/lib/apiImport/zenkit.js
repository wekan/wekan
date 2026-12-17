import { distinctTaskListTitles } from '../taskListTitles.js';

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

export function zenkitStageElement(elements) {
  const categories = elements.filter(element => element && typeof element.uuid === 'string' &&
    Number(element.elementcategory) === 6);
  return categories.find(element => /stage|status|state|column/i.test(element.name || '')) || categories[0];
}

function categoryChoices(elements) {
  const fields = elements.filter(field => typeof field?.uuid === 'string' && shortId.test(field.uuid) &&
    Number(field.elementcategory) === 6 && !field.isPrimary && Array.isArray(field.elementData?.predefinedCategories));
  const counts = new Map();
  for (const { uuid } of fields) counts.set(uuid, (counts.get(uuid) || 0) + 1);
  const names = new Map();
  for (const field of fields) {
    if (counts.get(field.uuid) !== 1) continue;
    const rows = field.elementData.predefinedCategories;
    if (rows.some(row => !Number.isSafeInteger(row?.id) || row.id < 1 ||
        typeof row.name !== 'string' || !row.name.trim()) ||
        new Set(rows.map(row => row.id)).size !== rows.length) continue;
    const label = typeof field.name === 'string' && field.name.trim() || 'Stage';
    for (const { id, name } of rows) {
      names.set(field.uuid + '/' + id, fields.length > 1 ? label + ' · ' + name.trim() : name.trim());
    }
    names.set(field.uuid + '/~', 'No ' + label);
  }
  return distinctTaskListTitles(names);
}

// Reuse the same validated choices as the Board Sync lookup. Only the
// stage field defines columns. Other category fields remain labels.
export function zenkitImportStages(elements, stage, entries) {
  if (!stage) return;
  const prefix = stage.uuid + '/';
  const choices = new Map([...categoryChoices(elements)].filter(([key]) => key.startsWith(prefix)));
  if (!choices.size) return;
  const keyOf = entry => {
    const values = entry[stage.uuid + '_categories_sort'];
    if (!Array.isArray(values)) return;
    if (!values.length) return prefix + '~';
    if (values.length === 1 && Number.isSafeInteger(values[0]?.id)) return prefix + values[0].id;
  };
  if (!entries.some(entry => keyOf(entry) === prefix + '~')) choices.delete(prefix + '~');
  const titles = new Set(choices.values());
  const fallback = new Map();
  return {
    choices,
    column(entry, name) {
      const title = choices.get(keyOf(entry));
      if (title) return title;
      if (!fallback.has(name)) {
        let unique = name;
        for (let i = 2; titles.has(unique); i += 1) unique = name + ' (' + i + ')';
        titles.add(unique);
        fallback.set(name, unique);
      }
      return fallback.get(name);
    },
  };
}

async function collection(send, id) {
  if (typeof id !== 'string' || !shortId.test(id)) throw new Error('Invalid Zenkit collection ID');
  const path = '/lists/' + id;
  const [list, elements] = await Promise.all([send(path), send(path + '/elements')]);
  if (list?.shortId !== id || !Number.isSafeInteger(list.id) || list.id < 1 ||
      typeof list.name !== 'string' || !list.name.trim() || !Array.isArray(elements) ||
      elements.length > PAGE_SIZE * MAX_PAGES) throw new Error('Invalid Zenkit collection details');
  return { list, elements, path };
}

export async function listSyncZenkitStages(credentials, id, request) {
  const { elements } = await collection(transport(credentials, request), id);
  return [...categoryChoices(elements)].map(([key, name]) => ({ id: id + '/' + key, name }));
}

export async function fetchForSync(credentials, key, request) {
  const [id, ...stage] = key.split('/');
  return fetchCollection(credentials, id, request, stage.length ? stage.join('/') : undefined);
}

// The import dispatcher passes selected fields as its fourth argument.
// Only Sync supplies a stage filter.
export async function fetch(credentials, id, request) {
  return fetchCollection(credentials, id, request);
}

async function fetchCollection(credentials, id, request, stage) {
  const send = transport(credentials, request);
  const { list, elements, path } = await collection(send, id);
  if (stage !== undefined && !categoryChoices(elements).has(stage)) {
    throw new Error('Zenkit did not confirm the selected stage');
  }

  const [field, stageId] = stage?.split('/') || [];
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
    if (rows.length < PAGE_SIZE) return { list, elements, entries: [...entries.values()], ...(stageId === undefined ? {} : { stageTarget: { field, categoryId: stageId === '~' ? null : Number(stageId) } }) };
  }
  throw new Error('Zenkit entry pagination did not finish');
}
