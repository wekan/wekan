import { isNotionId } from '../notionApiFormat.js';

const API = 'https://api.notion.com/v1';
const MAX_RESULTS = 10000;
const textOf = richText => Array.isArray(richText)
  ? richText.map(part => typeof part?.plain_text === 'string' ? part.plain_text : '').join('')
  : '';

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

export function notionDateInstant(value, zone) {
  try {
    if (typeof value !== 'string') throw new Error();
    if (/^\d{4}-\d{2}-\d{2}$/.test(value)) {
      return `${Temporal.PlainDate.from(value)}T00:00:00.000Z`;
    }
    const instant = zone
      ? Temporal.PlainDateTime.from(value).toZonedDateTime(zone).toInstant()
      : Temporal.Instant.from(value);
    return instant.toString({ smallestUnit: 'millisecond' });
  } catch {
    throw new Error('Notion returned an invalid date');
  }
}

function pageDates(properties, dueKey, startKey) {
  const period = properties[dueKey]?.date;
  const separateStart = properties[startKey]?.date;
  const due = period === undefined ? undefined : period === null ? null
    : notionDateInstant(period.end ?? period.start, period.time_zone);
  const start = startKey
    ? separateStart === undefined ? undefined : separateStart === null ? null
      : notionDateInstant(separateStart.start, separateStart.time_zone)
    : period === undefined ? undefined : period?.end != null ? notionDateInstant(period.start, period.time_zone) : null;
  return { start, due };
}

export function fetchForSync(credentials, id, request) {
  return fetch(credentials, id, request, { completeLabelsOnly: true });
}

export async function fetch(credentials, id, request, { completeLabelsOnly = false } = {}) {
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
  const dateNames = Object.keys(source.properties).filter(name => source.properties[name]?.type === 'date');
  const startDate = dateNames.find(name => ['start date', 'start'].includes(name.toLowerCase()));
  const otherDates = dateNames.filter(name => name !== startDate);
  const dueDate = otherDates.find(name => ['due date', 'due', 'date'].includes(name.toLowerCase())) || otherDates[0];
  const tags = Object.keys(source.properties).filter(name => source.properties[name]?.type === 'multi_select');
  const query = new URLSearchParams();
  for (const name of [title, status, description, dueDate, startDate, ...tags]) {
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
    const tagValues = tags.map(name => props[name]?.multi_select);
    const labels = tagValues.flatMap(options => Array.isArray(options)
      ? options.map(option => option?.name).filter(name => typeof name === 'string' && name.trim()).map(name => name.trim())
      : []);
    const completeLabels = tagValues.every(options => Array.isArray(options)
      && options.every(option => typeof option?.name === 'string' && option.name.trim()));
    normalized.push({
      id: row.id,
      title: textOf(props[title]?.title).trim(),
      description: textOf(props[description]?.rich_text),
      status: props[status]?.[statusType]?.name,
      ...(!completeLabelsOnly || completeLabels ? { tags: [...new Set(labels)] } : {}),
      created: row.created_time,
      ...pageDates(props, dueDate, startDate),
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
