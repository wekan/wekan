import { distinctTaskListTitles } from '../taskListTitles.js';
import { calculateObjectSize } from 'bson';
import { isNotionId, MAX_NOTION_IMPORT_MARKDOWN_BYTES } from '../notionApiFormat.js';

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

function calculatedProperty(property, kind, valueType) {
  const result = property?.[kind];
  if (result?.type !== valueType || (kind === 'rollup' && property.has_more)) return undefined;
  const value = result[valueType];
  // An inaccessible related source can look like an empty rollup.
  return kind === 'rollup' && value === null ? undefined : value;
}

function rollupLabelOptions(property) {
  const values = calculatedProperty(property, 'rollup', 'array');
  if (!Array.isArray(values) || !values.length) return undefined;
  const options = [];
  for (const value of values) {
    if (value?.type === 'select') {
      if (value.select !== null) options.push(value.select);
    } else if (value?.type === 'multi_select' && Array.isArray(value.multi_select)) {
      options.push(...value.multi_select);
    } else {
      return undefined;
    }
  }
  return options;
}

function dateProperty(property, type) {
  if (type === 'formula' || type === 'rollup') return calculatedProperty(property, type, 'date');
  return property?.date;
}

function pageDates(properties, schema, dueKey, startKey) {
  const period = dateProperty(properties[dueKey], schema[dueKey]?.type);
  const separateStart = dateProperty(properties[startKey], schema[startKey]?.type);
  const due = period === undefined ? undefined : period === null ? null
    : notionDateInstant(period.end ?? period.start, period.time_zone);
  const start = startKey
    ? separateStart === undefined ? undefined : separateStart === null ? null
      : notionDateInstant(separateStart.start, separateStart.time_zone)
    : period === undefined ? undefined : period?.end != null ? notionDateInstant(period.start, period.time_zone) : null;
  return { start, due };
}

const MAX_BODY_PAGES = 100;
const MAX_BODY_BYTES = 4 * 1024 * 1024;
// A synced card also stores a source baseline. Keep the assembled value well
// below half of MongoDB's document limit even when the baseline repeats it.
const MAX_SYNC_PAGE_BYTES = 7 * 1024 * 1024;

function unknownBlockReference(url, ids) {
  // Notion uses hyphenated UUIDs and compact UUIDs in links. Match the
  // fragment first, as a block link can contain both a page and a block ID.
  const reference = url.split('#');
  const compact = text => text.replace(/-/g, '').toLowerCase();
  for (const part of reference.reverse()) {
    const matches = part.split('?')[0].match(/[a-f0-9]{8}(?:-?[a-f0-9]{4}){3}-?[a-f0-9]{12}/ig) || [];
    const id = ids.find(candidate => matches.some(value => compact(value) === compact(candidate)));
    if (id) return id;
  }
  return undefined;
}

async function recoverPageMarkdown(getMarkdown, id, maxPageBytes, ancestors = []) {
  const result = await getMarkdown(id);
  if (!result.markdown || !(result.truncated || result.unknown_block_ids.length)) return result;
  const ids = [...new Set(result.unknown_block_ids.filter(isNotionId))];
  const replacements = new Map();
  const placeholder = /^([ \t]*)<unknown\s+([^<>]*?)\/>[ \t]*$/gm;
  const unresolved = new Set(ids);
  let budgetLimited = false;
  for (const marker of result.markdown.matchAll(placeholder)) {
    const url = marker[2].match(/(?:^|\s)url="([^"]+)"/)?.[1];
    const block = url && unknownBlockReference(url, ids);
    if (!block || block === id || ancestors.includes(block) || ancestors.length >= 8 || replacements.has(block)) continue;
    try {
      const recovered = await recoverPageMarkdown(getMarkdown, block, maxPageBytes, [...ancestors, id]);
      budgetLimited ||= recovered.budgetLimited === true;
      replacements.set(block, recovered.markdown);
      if (!recovered.truncated && !recovered.unknown_block_ids.length) unresolved.delete(block);
    } catch (error) {
      if (![403, 404, 429].includes(error.status) && error.code !== 'notion-body-limit') throw error;
      if (error.code === 'notion-body-limit') budgetLimited = true;
      if (error.status === 429 || budgetLimited) break;
    }
  }
  let expandedBytes = Buffer.byteLength(result.markdown);
  const markdown = result.markdown.replace(placeholder, (match, indent, attributes) => {
    const url = attributes.match(/(?:^|\s)url="([^"]+)"/)?.[1];
    const block = url && unknownBlockReference(url, ids);
    const recovered = replacements.get(block);
    if (recovered === undefined) return match;
    const lines = recovered.trimEnd().split('\n');
    const size = Buffer.byteLength(recovered.trimEnd()) + indent.length * lines.length;
    const delta = size - Buffer.byteLength(match);
    if (expandedBytes + delta > maxPageBytes) {
      unresolved.add(block);
      return match;
    }
    expandedBytes += delta;
    return lines.map(line => indent + line).join('\n');
  });
  return { ...result, markdown, budgetLimited, truncated: ids.length === 0 || unresolved.size > 0
    || ids.length !== result.unknown_block_ids.length, unknown_block_ids: [...unresolved] };
}

async function readPageBodies(get, pages, after, resume, forSync) {
  const maxPageBytes = forSync ? MAX_SYNC_PAGE_BYTES : MAX_NOTION_IMPORT_MARKDOWN_BYTES;
  let total = 0;
  let received = 0;
  let downloadBudget = MAX_BODY_BYTES;
  let requests = 0;
  let nextRequestAt = 0;
  let rateLimited = false;
  let next = '';
  let limited = false;
  let deferred = false;
  let checkpoint;
  let cachedBlocks = new Map();
  const compareId = (a, b) => a.localeCompare(b, 'en');
  const ordered = after === undefined ? pages : [...pages].sort((a, b) => compareId(a.id, b.id));
  const pending = after ? ordered.filter(page => compareId(page.id, after) > 0) : ordered;
  const batch = pending.length || !forSync ? pending : ordered;
  const selected = new Set(batch);
  if (after !== undefined && resume && batch.some(page => page.id === resume.pageId &&
      page.lastEdited === resume.lastEdited)) checkpoint = resume;
  for (const page of pages) {
    if (!selected.has(page)) page.bodyOmitted = 'limit';
  }
  const getMarkdown = async id => {
    if (cachedBlocks.has(id)) return cachedBlocks.get(id);
    if (rateLimited) throw Object.assign(new Error('Notion page body rate-limited'), { status: 429 });
    if (requests >= MAX_BODY_PAGES || received >= downloadBudget) {
      throw Object.assign(new Error('Notion page body limit exceeded'), { code: 'notion-body-limit' });
    }
    const wait = nextRequestAt - Date.now();
    if (wait > 0) await new Promise(resolve => setTimeout(resolve, wait));
    nextRequestAt = Date.now() + 350;
    requests += 1;
    let result;
    try {
      result = await get(`pages/${id}/markdown?markdown_version=v2`);
    } catch (error) {
      if (error.status === 429) rateLimited = true;
      throw error;
    }
    if (result?.object !== 'page_markdown' || result.id !== id || typeof result.markdown !== 'string'
      || typeof result.truncated !== 'boolean' || !Array.isArray(result.unknown_block_ids)) {
      throw new Error('Invalid Notion page Markdown');
    }
    const resultBytes = Buffer.byteLength(result.markdown);
    const firstDownload = requests === 1;
    received += resultBytes;
    if (resultBytes > maxPageBytes || (received > downloadBudget && !firstDownload)) {
      throw Object.assign(new Error('Notion page body limit exceeded'), { code: 'notion-body-limit' });
    }
    if (after !== undefined) cachedBlocks.set(id, {
      markdown: result.markdown, truncated: result.truncated, unknown_block_ids: result.unknown_block_ids,
    });
    return result;
  };
  for (const page of batch) {
    if (rateLimited) {
      page.bodyOmitted = 'rate-limit';
      limited = true;
      continue;
    }
    if (deferred || requests >= MAX_BODY_PAGES || received >= MAX_BODY_BYTES) {
      limited = true;
      page.bodyOmitted = 'limit';
      continue;
    }
    const canResume = forSync && typeof page.lastEdited === 'string';
    const saved = canResume && resume?.pageId === page.id && resume.lastEdited === page.lastEdited ? resume : undefined;
    if (saved && checkpoint === saved) checkpoint = undefined;
    cachedBlocks = new Map(saved?.blocks || []);
    const startedWithFullBudget = requests === 0;
    downloadBudget = !forSync && startedWithFullBudget ? maxPageBytes : MAX_BODY_BYTES;
    try {
      const result = await recoverPageMarkdown(getMarkdown, page.id, maxPageBytes);
      // Keep the cursor before a deferred page so its next attempt starts with a full budget.
      if (canResume && (result.budgetLimited || rateLimited) &&
          (cachedBlocks.size > (saved?.blocks.length || 0) || (rateLimited && saved))) {
        const blocks = [...cachedBlocks];
        if (calculateObjectSize({ blocks }) <= MAX_SYNC_PAGE_BYTES) {
          checkpoint = saved && blocks.length === saved.blocks.length
            ? saved : { pageId: page.id, lastEdited: page.lastEdited, blocks };
          deferred = true;
          limited = true;
          page.bodyOmitted = rateLimited ? 'rate-limit' : 'limit';
          continue;
        }
      }
      if (after !== undefined && result.budgetLimited && !startedWithFullBudget) {
        deferred = true;
        limited = true;
        page.bodyOmitted = 'limit';
        continue;
      }
      const bytes = Buffer.byteLength(result.markdown);
      if (total + bytes > MAX_BODY_BYTES && (total > 0 || bytes > maxPageBytes)) {
        deferred = after !== undefined;
        limited = true;
        page.bodyOmitted = 'limit';
        continue;
      }
      total += bytes;
      if (!rateLimited) next = page.id;
      else limited = true;
      page.body = result.markdown;
      if (result.truncated || result.unknown_block_ids.length) page.bodyOmitted = 'incomplete';
    } catch (error) {
      if (error.code === 'notion-body-limit') {
        page.bodyOmitted = 'limit';
        // Retry this page with an empty budget on the next Sync, unless it
        // was already the first page with the entire budget available.
        if (startedWithFullBudget) next = page.id;
        else deferred = after !== undefined;
        limited = true;
      }
      else if (error.status === 429) {
        if (saved) checkpoint = saved;
        page.bodyOmitted = 'rate-limit';
        limited = true;
      } else if ([403, 404].includes(error.status)) {
        page.bodyOmitted = 'permission';
        next = page.id;
      }
      else throw error;
    }
  }
  return { nextBodyAfter: limited ? next || after || '' : '', checkpoint, limited };
}

async function pageRelations(get, page, relations, forSync) {
  const targets = new Set();
  const crossRelations = new Map();
  for (const { name, externalSourceId } of relations) {
    const property = page.properties[name];
    if (!Array.isArray(property?.relation)) {
      if (forSync) return undefined;
      continue;
    }
    let links = property.relation;
    if (property.has_more) {
      if (typeof property.id !== 'string' || !property.id || property.id.length > 200) {
        throw new Error('Invalid Notion relation property ID');
      }
      const path = `pages/${page.id}/properties/${encodeURIComponent(decodeURIComponent(property.id))}`;
      const items = await pages((target, query) => get(`${target}?${new URLSearchParams(query)}`), path, {});
      links = items.map(item => item?.relation);
    }
    if (links.some(link => !isNotionId(link?.id))) throw new Error('Invalid Notion page relation');
    for (const link of links) {
      if (link.id === page.id) continue;
      if (externalSourceId) {
        crossRelations.set(JSON.stringify([externalSourceId, link.id]), { sourceId: externalSourceId, pageId: link.id });
      } else targets.add(link.id);
    }
  }
  return { relations: [...targets], crossRelations: [...crossRelations.values()] };
}

async function getNotionDetail(get, path, state) {
  if (state.rateLimited) return undefined;
  const wait = state.nextRequestAt - Date.now();
  if (wait > 0) await new Promise(resolve => setTimeout(resolve, wait));
  state.nextRequestAt = Date.now() + 350;
  try {
    return await get(path);
  } catch (error) {
    if (error.status === 429) state.rateLimited = true;
    if (![403, 404, 429].includes(error.status)) throw error;
    return undefined;
  }
}

async function pagePeople(get, page, name, state, isRollup) {
  const property = page.properties[name];
  const rolledUp = isRollup ? calculatedProperty(property, 'rollup', 'array') : undefined;
  if (isRollup && (!Array.isArray(rolledUp) || !rolledUp.length)) return undefined;
  const inline = isRollup ? rolledUp.map(value => value?.type === 'people' ? value.people : undefined) : undefined;
  let people = isRollup ? inline.flatMap(value => Array.isArray(value) ? value : []) : property?.people;
  if (!Array.isArray(people)) return undefined;
  let complete = !isRollup || inline.every(Array.isArray);
  if (!isRollup && (property.has_more || people.length >= 25)) {
    if (typeof property.id !== 'string' || !property.id || property.id.length > 200) return undefined;
    const path = `pages/${page.id}/properties/${encodeURIComponent(decodeURIComponent(property.id))}`;
    const unavailable = new Error('Notion people details unavailable');
    try {
      people = (await pages(async (target, query) => {
        const result = await getNotionDetail(get, `${target}?${new URLSearchParams(query)}`, state);
        if (!result) throw unavailable;
        return result;
      }, path, {})).map(row => row?.people);
    } catch (error) {
      if (error !== unavailable) throw error;
      complete = false;
    }
  }
  const emails = new Set();
  for (let person of people) {
    if (person?.object === 'user' && isNotionId(person.id) && person.type === undefined) {
      if (!state.users.has(person.id) && state.users.size < 200 && !state.rateLimited) {
        const user = await getNotionDetail(get, `users/${person.id}`, state);
        state.users.set(person.id, user?.id === person.id ? user : null);
      }
      person = state.users.get(person.id);
    }
    const email = person?.person?.email;
    if (person?.object === 'user' && person.type === 'person' && person.person?.email_verified === true &&
        typeof email === 'string' && email.length <= 254 && /^[^\s@]+@[^\s@]+$/.test(email)) {
      emails.add(email.toLowerCase());
    } else complete = false;
  }
  return { emails: [...emails], complete };
}

async function readDataSource(get, id) {
  if (!isNotionId(id)) throw new Error('Choose a Notion data source');
  const source = await get(`data_sources/${id}`);
  if (source?.object !== 'data_source' || source.id !== id || !source.properties || source.in_trash) {
    throw new Error('Invalid Notion data source');
  }
  return source;
}

function statusProperty(properties) {
  return propertyName(properties, 'status', ['status']) ||
    Object.keys(properties).find(name => properties[name]?.type === 'select' && name.toLowerCase() === 'status');
}

const optionKeyPattern = /^(?:[A-Za-z0-9_.~!*'()-]|%[A-F0-9]{2}){1,384}$/;
const statusOptionKey = value => encodeURIComponent(value);

function statusOptions(property) {
  const options = property?.[property.type]?.options;
  if (!Array.isArray(options)) return [];
  return options.filter(option => typeof option?.id === 'string' && option.id.length > 0 && option.id.length <= 128 &&
    !['.', '..'].includes(option.id) && statusOptionKey(option.id).length <= 384 && typeof option.name === 'string' && option.name.trim());
}

function statusTitles(options) {
  const names = new Map(options.map(option => [option.id, option.name.trim()]));
  if (names.size !== options.length) throw new Error('Repeated Notion status ID');
  return distinctTaskListTitles(names);
}

export async function listSyncNotionStatuses(credentials, id, request) {
  const { properties } = await readDataSource(notionRequest(credentials, request), id);
  const options = statusOptions(properties[statusProperty(properties)]);
  return [...statusTitles(options)].map(([key, name]) => ({ id: id + '/' + statusOptionKey(key), name }));
}

export async function fetchForSync(credentials, target, request, fields = ['title', 'description'], after = '', resume, rollupResume) {
  const [id, statusId, extra] = String(target || '').split('/');
  if (extra !== undefined || (statusId !== undefined && !optionKeyPattern.test(statusId))) {
    throw new Error('Choose a Notion data source or data-source/status');
  }
  return fetch(credentials, id, request, fields, { forSync: true, after, resume, rollupResume, statusId });
}

export async function fetch(credentials, id, request, fields, { forSync = false, after, resume, rollupResume, importBodyAfter, statusId } = {}) {
  const get = notionRequest(credentials, request);
  const source = await readDataSource(get, id);
  const title = propertyName(source.properties, 'title', ['name', 'title']);
  const status = statusProperty(source.properties);
  const statusType = source.properties[status]?.type;
  const options = statusOptions(source.properties[status]);
  const titlesByStatus = statusTitles(options);
  const selectedStatus = statusId ? options.filter(option => statusOptionKey(option.id) === statusId) : [];
  if (statusId && selectedStatus.length !== 1) throw new Error('Notion did not confirm the selected status');
  const dateNames = Object.keys(source.properties).filter(name => source.properties[name]?.type === 'date');
  const formulaNames = Object.keys(source.properties).filter(name => source.properties[name]?.type === 'formula');
  const rollupNames = Object.keys(source.properties).filter(name => source.properties[name]?.type === 'rollup');
  const namedProperty = (names, aliases) => names.find(name => aliases.includes(name.trim().toLowerCase()));
  const descriptionAliases = ['description'];
  const description = namedProperty(Object.keys(source.properties).filter(name => source.properties[name]?.type === 'rich_text'),
    descriptionAliases) || namedProperty(formulaNames, descriptionAliases);
  const formulaDescription = source.properties[description]?.type === 'formula';
  const startAliases = ['start date', 'start'];
  const dueAliases = ['due date', 'due', 'date'];
  const startDate = namedProperty(dateNames, startAliases) || namedProperty(formulaNames, startAliases)
    || namedProperty(rollupNames, startAliases);
  const otherDates = dateNames.filter(name => name !== startDate);
  const dueDate = namedProperty(otherDates, dueAliases) || otherDates[0] || namedProperty(formulaNames, dueAliases)
    || namedProperty(rollupNames, dueAliases);
  const completionAliases = ['done', 'complete', 'completed'];
  const completion = namedProperty(Object.keys(source.properties).filter(name => source.properties[name]?.type === 'checkbox'),
    completionAliases) || namedProperty(formulaNames, completionAliases);
  const numberProperties = Object.keys(source.properties).filter(name => source.properties[name]?.type === 'number');
  const syncNumberField = (field, aliases) => forSync && fields?.includes(field)
    ? namedProperty(numberProperties, aliases) || namedProperty(formulaNames, aliases) || namedProperty(rollupNames, aliases)
    : undefined;
  const spentTimeField = syncNumberField('spentTime', ['spent time (hours)', 'time spent (hours)']);
  const estimateField = syncNumberField('estimate', ['story points']);
  const includeRelations = fields?.includes('dependencies') || (!forSync && !fields?.length);
  const relations = includeRelations ? Object.entries(source.properties).flatMap(([name, property]) => {
    const target = property?.relation?.data_source_id;
    if (property?.type !== 'relation' || !isNotionId(target) || (!forSync && target !== id)) return [];
    return [{ name, ...(target !== id ? { externalSourceId: target } : {}) }];
  }) : [];
  const relationRollups = forSync && includeRelations ? rollupNames.filter(name =>
    ['dependencies', 'related pages'].includes(name.trim().toLowerCase())) : [];
  const checkedSources = new Map();
  for (const { externalSourceId } of relations) {
    if (!externalSourceId || checkedSources.has(externalSourceId)) continue;
    try {
      const target = await get(`data_sources/${externalSourceId}`);
      checkedSources.set(externalSourceId,
        target?.object === 'data_source' && target.id === externalSourceId && !target.in_trash);
    } catch (error) {
      if (![403, 404].includes(error.status)) throw error;
      checkedSources.set(externalSourceId, false);
    }
  }
  const relationsComplete = [...checkedSources.values()].every(Boolean);
  const peopleAliases = ['assignee', 'assignees', 'owner', 'members'];
  const peopleFields = forSync && fields?.includes('notionPeople')
    ? Object.keys(source.properties).filter(name => source.properties[name]?.type === 'people' &&
      peopleAliases.includes(name.trim().toLowerCase())) : [];
  const peopleRollups = forSync && fields?.includes('notionPeople') && !peopleFields.length
    ? rollupNames.filter(name => peopleAliases.includes(name.trim().toLowerCase())) : [];
  const peopleField = peopleFields.length === 1 ? peopleFields[0] : peopleRollups.length === 1 ? peopleRollups[0] : undefined;
  const peopleReads = { users: new Map(), rateLimited: false, nextRequestAt: 0 };
  const labelProperties = Object.entries(source.properties)
    .filter(([name, property]) => name !== status && (
      ['select', 'multi_select'].includes(property?.type) ||
      (property?.type === 'rollup' && ['labels', 'tags'].includes(name.trim().toLowerCase()))
    ));
  const query = new URLSearchParams();
  for (const name of [title, status, description, dueDate, startDate, completion, spentTimeField, estimateField, peopleField, ...labelProperties.map(([name]) => name), ...relations.map(relation => relation.name), ...relationRollups]) {
    if (name) query.append('filter_properties', name);
  }
  const rows = await pages(get, `data_sources/${id}/query?${query}`, { result_type: 'page' });
  const sourcePageIds = new Set(rows.filter(row => row?.parent?.data_source_id === id).map(row => row.id));
  const directRollupParents = new Map();
  if (relationRollups.length && relationsComplete) {
    for (const row of rows) {
      if (row?.object !== 'page' || row.parent?.data_source_id !== id || row.archived || row.in_trash) continue;
      for (const { name, externalSourceId } of relations) {
        const inline = row.properties?.[name]?.relation;
        if (!externalSourceId || !Array.isArray(inline)) continue;
        for (const link of inline) {
          if (!isNotionId(link?.id)) continue;
          const previous = directRollupParents.get(link.id);
          directRollupParents.set(link.id, previous === undefined || previous === externalSourceId ? externalSourceId : null);
        }
      }
    }
  }
  const previousRollupTargets = rollupResume?.sourceId === id ? rollupResume.targets : [];
  const rollupTargets = new Map(previousRollupTargets);
  let rollupLookups = 0;
  let rollupDeferred = false;
  const rollupReads = { rateLimited: false, nextRequestAt: 0 };
  const seen = new Set();
  const normalized = [];
  for (const row of rows) {
    if (row?.object !== 'page' || !isNotionId(row.id) || row.parent?.data_source_id !== id ||
        !row.properties || seen.has(row.id)) throw new Error('Unexpected Notion page');
    seen.add(row.id);
    if (row.in_trash || row.archived) continue;
    const props = row.properties;
    if (statusId && props[status]?.[statusType]?.id !== selectedStatus[0].id) continue;
    const tagValues = labelProperties.map(([name, { type }]) => {
      if (type === 'rollup') return rollupLabelOptions(props[name]);
      const value = props[name]?.[type];
      if (type === 'multi_select' || value === undefined) return value;
      return value === null ? [] : [value];
    });
    const labels = tagValues.flatMap(options => Array.isArray(options)
      ? options.map(option => option?.name).filter(name => typeof name === 'string' && name.trim()).map(name => name.trim())
      : []);
    const completeLabels = tagValues.every(options => Array.isArray(options)
      && options.every(option => typeof option?.name === 'string' && option.name.trim()));
    let links = includeRelations && relationsComplete ? await pageRelations(get, row, relations, forSync) : undefined;
    const checkedRollupSources = new Set();
    if (links && relationRollups.length) {
      let complete = true;
      const ids = new Set(links.relations);
      const directTargets = new Set(links.crossRelations.map(target => target.pageId));
      for (const name of relationRollups) {
        const entries = calculatedProperty(props[name], 'rollup', 'array');
        if (!Array.isArray(entries) || !entries.length || entries.some(entry =>
          entry?.type !== 'relation' || !Array.isArray(entry.relation) ||
          entry.relation.some(link => !isNotionId(link?.id)))) {
          links = undefined;
          break;
        }
        for (const entry of entries) {
          for (const link of entry.relation) {
            if (link.id === row.id || directTargets.has(link.id)) continue;
            if (sourcePageIds.has(link.id)) {
              ids.add(link.id);
              continue;
            }
            const knownParent = directRollupParents.get(link.id);
            if (!knownParent && !rollupTargets.has(link.id)) {
              if (rollupLookups < 25 && rollupTargets.size < MAX_RESULTS && !rollupReads.rateLimited) {
                rollupLookups += 1;
                const target = await getNotionDetail(get, `pages/${link.id}`, rollupReads);
                const parent = target?.parent?.data_source_id;
                if (!rollupReads.rateLimited) {
                  rollupTargets.set(link.id, target?.object === 'page' && target.id === link.id &&
                    !target.in_trash && !target.archived && isNotionId(parent) ? parent : null);
                }
              }
              if (!rollupTargets.has(link.id)) rollupDeferred = true;
            }
            const parent = knownParent || rollupTargets.get(link.id);
            if (!parent || parent === id) {
              complete = false;
              continue;
            }
            checkedRollupSources.add(parent);
            if (!links.crossRelations.some(target => target.sourceId === parent && target.pageId === link.id)) {
              links.crossRelations.push({ sourceId: parent, pageId: link.id });
            }
          }
          if (!links) break;
        }
        if (!links) break;
      }
      if (links && complete) links.relations = [...ids];
      else links = undefined;
    }
    const formula = props[description]?.formula;
    const descriptionText = formulaDescription
      ? formula?.type === 'string' ? formula.string : undefined
      : textOf(props[description]?.rich_text);
    const completionProperty = props[completion];
    const complete = source.properties[completion]?.type === 'formula'
      ? completionProperty?.formula?.type === 'boolean' ? completionProperty.formula.boolean : undefined
      : completionProperty?.checkbox;
    const numericValue = name => {
      if (!name) return undefined;
      const property = props[name];
      const type = source.properties[name]?.type;
      if (type === 'formula' || type === 'rollup') return calculatedProperty(property, type, 'number');
      return property?.number;
    };
    const spentTime = numericValue(spentTimeField);
    const estimate = numericValue(estimateField);
    const people = peopleField ? await pagePeople(get, row, peopleField, peopleReads, peopleRollups.length === 1) : undefined;
    normalized.push({
      id: row.id,
      ...(people ? { people } : {}),
      title: textOf(props[title]?.title).trim(),
      description: typeof descriptionText === 'string' ? descriptionText : '',
      ...(forSync && formulaDescription && descriptionText !== null && typeof descriptionText !== 'string'
        ? { descriptionUnavailable: true } : {}),
      status: titlesByStatus.get(props[status]?.[statusType]?.id) || props[status]?.[statusType]?.name,
      ...(!forSync && titlesByStatus.has(props[status]?.[statusType]?.id)
        ? { statusId: statusOptionKey(props[status][statusType].id) } : {}),
      ...(!forSync || completeLabels ? { tags: [...new Set(labels)] } : {}),
      ...(typeof complete === 'boolean' ? { complete } : {}),
      ...(estimate === null || (Number.isFinite(estimate) && estimate >= 0 && estimate <= 1e12) ? { estimate } : {}),
      ...(Number.isFinite(spentTime) && spentTime >= 0 ? { spentTime } : {}),
      ...(links && (forSync || links.relations.length) ? { relations: links.relations } : {}),
      ...(links?.crossRelations.length ? { crossRelations: links.crossRelations } : {}),
      ...(forSync && links ? { checkedRelationSourceIds: [...new Set([...checkedSources.keys(), ...checkedRollupSources])] } : {}),
      created: row.created_time,
      ...((forSync || importBodyAfter !== undefined) && typeof row.last_edited_time === 'string' ? { lastEdited: row.last_edited_time } : {}),
      ...pageDates(props, source.properties, dueDate, startDate),
    });
  }
  const bodyState = fields?.includes('description') || (!forSync && !fields?.length)
    ? await readPageBodies(get, normalized, forSync ? after : importBodyAfter, resume, forSync) : undefined;
  return {
    ...(rollupDeferred && rollupTargets.size ? { rollupCheckpoint: {
      sourceId: id, startedAt: rollupResume?.sourceId === id ? rollupResume.startedAt : Date.now(),
      targets: [...rollupTargets],
    } } : {}),
    ...(forSync && bodyState ? { nextBodyAfter: bodyState.nextBodyAfter, bodyCheckpoint: bodyState.checkpoint } : {}),
    ...(importBodyAfter !== undefined ? { nextImportBodyAfter: bodyState?.limited ? bodyState.nextBodyAfter : null } : {}),
    source: {
      ...(!forSync ? { id, statusOptions: [...titlesByStatus].map(([key, title]) =>
        ({ id: statusOptionKey(key), title })) } : {}),
      name: textOf(source.title).trim() || 'Untitled',
      statuses: (source.properties[status]?.[statusType]?.options || [])
        .map(option => titlesByStatus.get(option?.id) || option?.name).filter(name => typeof name === 'string' && name),
    },
    pages: normalized,
  };
}
