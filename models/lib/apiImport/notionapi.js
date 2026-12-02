import { isNotionId } from '../notionApiFormat.js';

const API = 'https://api.notion.com/v1';
const MAX_RESULTS = 10000;
const textOf = richText => Array.isArray(richText)
  ? richText.map(part => typeof part?.plain_text === 'string' ? part.plain_text : '').join('')
  : '';
const valuesOf = object => Object.values(object || {});

function notionRequest(credentials, request) {
  const headers = { Authorization: `Bearer ${credentials.token}`, 'Notion-Version': '2026-12-01' };
  return (path, body) => request(`${API}/${path}`, { method: body ? 'POST' : 'GET', headers, body });
}

async function pages(post, path, body) {
  const results = [];
  const seen = new Set();
  let cursor;
  do {
    const page = await post(path, { ...body, page_size: 100, ...(cursor ? { start_cursor: cursor } : {}) });
    if (!Array.isArray(page?.results) || typeof page.has_more !== 'boolean'
      || page.request_status?.type === 'incomplete') throw new Error('Invalid or incomplete Notion response');
    results.push(...page.results);
    if (results.length > MAX_RESULTS) throw new Error('Notion result limit exceeded');
    if (!page.has_more) return results;
    cursor = page.next_cursor;
    if (typeof cursor !== 'string' || !cursor || cursor.length > 2000 || seen.has(cursor) || seen.size >= 100) {
      throw new Error('Invalid Notion pagination');
    }
    seen.add(cursor);
  } while (cursor);
}

export async function list(credentials, request) {
  const sources = await pages(notionRequest(credentials, request), 'search', {
    filter: { property: 'object', value: 'data_source' },
  });
  return sources.filter(source => source?.object === 'data_source' && isNotionId(source.id) && !source.in_trash)
    .map(source => ({ id: source.id, name: textOf(source.title).trim() || 'Untitled' }));
}

function propertyName(properties, type, preferred) {
  const names = Object.keys(properties);
  return names.find(name => properties[name]?.type === type && preferred.includes(name.toLowerCase()))
    || names.find(name => properties[name]?.type === type);
}

export async function fetch(credentials, id, request) {
  if (!isNotionId(id)) throw new Error('Choose a Notion data source');
  const get = notionRequest(credentials, request);
  const source = await get(`data_sources/${id}`);
  if (source?.object !== 'data_source' || source.id !== id || !source.properties || source.in_trash) {
    throw new Error('Invalid Notion data source');
  }
  const title = propertyName(source.properties, 'title', ['name', 'title']);
  const status = propertyName(source.properties, 'status', ['status']) ||
    Object.keys(source.properties).find(name => source.properties[name]?.type === 'select' && name.toLowerCase() === 'status');
  const description = Object.keys(source.properties).find(name => source.properties[name]?.type === 'rich_text' && name.toLowerCase() === 'description');
  const date = propertyName(source.properties, 'date', ['due date', 'due', 'date']);
  const tags = Object.keys(source.properties).filter(name => source.properties[name]?.type === 'multi_select');
  const query = new URLSearchParams();
  for (const name of [title, status, description, date, ...tags]) {
    if (name) query.append('filter_properties', name);
  }
  const rows = await pages(get, `data_sources/${id}/query?${query}`, { result_type: 'page' });
  const statusType = source.properties[status]?.type;
  const seen = new Set();
  const normalized = [];
  for (const row of rows) {
    if (row?.object !== 'page' || !isNotionId(row.id) || row.parent?.data_source_id !== id ||
        !row.properties || seen.has(row.id)) throw new Error('Unexpected Notion page');
    seen.add(row.id);
    if (row.in_trash || row.archived) continue;
    const props = row.properties;
    const period = props[date]?.date;
    normalized.push({
      id: row.id,
      title: textOf(props[title]?.title).trim(),
      description: textOf(props[description]?.rich_text),
      status: props[status]?.[statusType]?.name,
      tags: valuesOf(props).flatMap(property => Array.isArray(property?.multi_select)
        ? property.multi_select.map(option => option?.name).filter(name => typeof name === 'string' && name)
        : []),
      created: row.created_time,
      start: period?.end ? period.start : undefined,
      due: period?.end || period?.start,
    });
  }
  return {
    source: {
      name: textOf(source.title).trim() || 'Untitled',
      statuses: (source.properties[status]?.[statusType]?.options || [])
        .map(option => option?.name).filter(name => typeof name === 'string' && name),
    },
    pages: normalized,
  };
}
