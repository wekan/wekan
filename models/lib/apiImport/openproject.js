import openProjectDurations from '../openProjectDurations.js';

import { openProjectVersionLinks, openProjectEmbeddedVersions, openProjectEmbeddedObservedVersions, openProjectPlanningAssignmentId, matchesOpenProjectPlanningResource, openProjectChoicePath, openProjectChoiceWeight, openProjectChoiceParent, openProjectChoiceText } from '../openProjectVersions.js';

const { OPENPROJECT_MERGE_REQUEST_COUNTS, OPENPROJECT_REPOSITORY_FIELDS, OPENPROJECT_WORKSPACE_PATH, openProjectQueryWorkspaceId, openProjectResourcePath, validateOpenProjectWorkPackageIdentity, openProjectMeetingAgendaRecords } = openProjectDurations;
const PAGE_SIZE = 100;
const MAX_PAGES = 200;

export function validOpenProjectCustomLink(value) {
  if (typeof value !== 'string' || value.length > 10000 || !/^https?:\/\//i.test(value) ||
      /[\s\x00-\x1f\x7f<>"\\]/.test(value)) return false;
  try {
    const url = new URL(value);
    return Boolean(url.hostname && !url.username && !url.password);
  } catch {
    return false;
  }
}

export function openProjectWorkspaceResourceChoices(page, type, resource, servicePath = '', base) {
  const resourcePath = href => base ? openProjectResourcePath(href, base) : openProjectApiPath(href, servicePath);
  const rows = page?._embedded?.elements;
  if (page?._type !== 'Collection' || !Array.isArray(rows) || rows.length !== page.total ||
      rows.length !== page.count || rows.length > 10000) return undefined;
  const ids = new Set();
  for (const row of rows) {
    if (row?._type !== type || !Number.isSafeInteger(row.id) || row.id < 1 || ids.has(row.id) ||
        resourcePath(row._links?.self?.href) !== `/api/v3/${resource}/${row.id}`) return undefined;
    ids.add(row.id);
  }
  return rows;
}

export function openProjectCompletionStatus(property, catalog, complete, name, servicePath = '', base) {
  if (property?.writable !== true || !catalog) return undefined;
  const resourcePath = href => base ? openProjectResourcePath(href, base) : openProjectApiPath(href, servicePath);
  const links = property._links?.allowedValues;
  const embedded = property._embedded?.allowedValues;
  const advertised = [
    ...(Array.isArray(links) ? links.map(link => link?.href) : []),
    ...(Array.isArray(embedded) ? embedded.map(value => value?._links?.self?.href) : []),
  ];
  const byHref = new Map(catalog.map(status => [resourcePath(status._links.self.href), status]));
  const allowed = resourcePath(links?.href) === '/api/v3/statuses' && !advertised.length
    ? catalog : [...new Set(advertised.map(resourcePath))].map(href => byHref.get(href));
  if (!allowed.every(status => typeof status?.isClosed === 'boolean')) return undefined;
  const matches = allowed.filter(status => status.isClosed === complete && (name === undefined || status.name === name));
  return matches.length === 1 ? { href: resourcePath(matches[0]._links.self.href) } : undefined;
}

export function openProjectPriorityChoices(page, servicePath = '', base) {
  return openProjectWorkspaceResourceChoices(page, 'Priority', 'priorities', servicePath, base)
    ?.filter(row => row.isActive === true);
}

export function matchesOpenProjectPhase(phase, href, projectId, servicePath, base) {
  const resourcePath = link => base ? openProjectResourcePath(link, base) : openProjectApiPath(link, servicePath);
  return Boolean(projectId && phase?._type === 'ProjectPhase' && phase.active !== false &&
    href === '/api/v3/project_phases/' + phase.id &&
    resourcePath(phase._links?.self?.href) === href &&
    [`/api/v3/projects/${projectId}`, `/api/v3/workspaces/${projectId}`]
      .includes(resourcePath(phase._links?.project?.href)));
}

export function openProjectBudgetLinks(page, servicePath = '', base) {
  const resourcePath = href => base ? openProjectResourcePath(href, base) : openProjectApiPath(href, servicePath);
  const rows = page?._embedded?.elements;
  if (page?._type !== 'Collection' || !Array.isArray(rows) || rows.length !== page.total ||
      rows.length !== page.count || rows.length > 10000) return undefined;
  const ids = new Set();
  for (const row of rows) {
    if (row?._type !== 'Budget' || !Number.isSafeInteger(row.id) || row.id < 1 || ids.has(row.id) ||
        resourcePath(row._links?.self?.href) !== `/api/v3/budgets/${row.id}` ||
        !openProjectDurations.OPENPROJECT_TEXT_FIELDS.budget.valid(row.subject)) return undefined;
    ids.add(row.id);
  }
  return rows.map(row => ({ title: row.subject, href: resourcePath(row._links.self.href) }));
}

export function openProjectCategoryLinks(page, { servicePath = '', projectId, base } = {}) {
  const resourcePath = href => base ? openProjectResourcePath(href, base) : openProjectApiPath(href, servicePath);
  const rows = page?._embedded?.elements;
  if (page?._type !== 'Collection' || !Array.isArray(rows) || rows.length !== page.total ||
      rows.length !== page.count || rows.length > 10000) return undefined;
  const ids = new Set();
  const links = [];
  for (const row of rows) {
    const href = resourcePath(row?._links?.self?.href);
    const owner = row?._links?.project?.href;
    const project = resourcePath(owner);
    if (row?._type !== 'Category' || !Number.isSafeInteger(row.id) || row.id < 1 || ids.has(row.id) ||
        href !== '/api/v3/categories/' + row.id ||
        (projectId && owner !== undefined &&
          ![`/api/v3/projects/${projectId}`, `/api/v3/workspaces/${projectId}`].includes(project)) ||
        !openProjectDurations.OPENPROJECT_TEXT_FIELDS.category.valid(row.name)) return undefined;
    ids.add(row.id);
    links.push({ title: row.name, href });
  }
  return links;
}

export function openProjectApiHeaders(token) {
  return {
    Authorization: `Basic ${Buffer.from(`apikey:${token}`).toString('base64')}`,
    Accept: 'application/hal+json',
  };
}

function reader(credentials, request) {
  const headers = openProjectApiHeaders(credentials.token);
  return path => request(credentials.url + path, { method: 'GET', headers });
}

const openProjectHierarchyItemPath = /^\/api\/v3\/custom_field_items\/[1-9]\d{0,15}$/;

async function readHierarchyPages(get, endpoint, requireCollection) {
  const rows = [];
  let total;
  let pageSize;
  for (let offset = 1; offset <= MAX_PAGES; offset++) {
    // Keep every request scoped to the original field and project.
    const page = await get(offset === 1 ? endpoint : endpoint + `&offset=${offset}&pageSize=${pageSize}`);
    const items = page?._embedded?.elements;
    if (!Array.isArray(items) || ((requireCollection || page._type != null) && page._type !== 'Collection') ||
        (page.count !== undefined && page.count !== items.length) ||
        (page.offset !== undefined && page.offset !== offset)) return undefined;
    if (offset === 1) {
      // Older import responses can omit collection metadata on a single page.
      total = !requireCollection && page.total == null ? items.length : page.total;
      if (!Number.isInteger(total) || total < 0 || total > 10000) return undefined;
      pageSize = page.pageSize;
      if (total > items.length && (!items.length || items.length !== pageSize ||
          total > pageSize * MAX_PAGES)) return undefined;
    } else if (page.total !== total || page.pageSize !== pageSize || page.offset !== offset ||
        items.length !== Math.min(pageSize, total - rows.length)) return undefined;
    if (rows.length + items.length > total) return undefined;
    rows.push(...items);
    if (rows.length === total) return page._links?.nextByOffset?.href ? undefined : rows;
  }
  return undefined;
}

export async function readOpenProjectHierarchyChoices(get, href, key, projectId, base) {
  if (!/^customField[1-9]\d{0,15}$/.test(key) || !/^[1-9]\d{0,15}$/.test(projectId) ||
      typeof href !== 'string') return undefined;
  const path = `/api/v3/custom_fields/${key.slice(11)}/items`;
  const query = `?project=${projectId}`;
  if (openProjectResourcePath(href.endsWith(query) ? href.slice(0, -query.length) : href, base) !== path) return undefined;
  const rows = await readHierarchyPages(get, path + query, true);
  if (!rows) return undefined;
  const seen = new Set();
  for (const row of rows) {
    const ref = openProjectResourcePath(row?._links?.self?.href, base);
    if (!openProjectHierarchyItemPath.test(ref) || seen.has(ref) ||
        (row.id !== undefined && ref !== '/api/v3/custom_field_items/' + row.id)) return undefined;
    seen.add(ref);
  }
  return rows;
}

async function readCustomFieldCatalogs(get, projectId, schemas, servicePath, base) {
  const resourcePath = href => base ? openProjectResourcePath(href, base) : openProjectApiPath(href, servicePath);
  const keys = new Set();
  for (const schema of schemas) {
    for (const [key, field] of Object.entries(schema || {})) {
      if (/^customField[1-9]\d{0,15}$/.test(key) &&
          ['CustomField::Hierarchy::Item', '[]CustomField::Hierarchy::Item'].includes(field?.type)) keys.add(key);
    }
  }
  const catalogs = {};
  let unavailable = 0;
  for (const key of keys) {
    try {
      const endpoint = `/api/v3/custom_fields/${key.slice(11)}/items?project=${projectId}`;
      const items = await readHierarchyPages(get, endpoint, false);
      if (!items) {
        unavailable++;
        continue;
      }
      const rows = normalizeOpenProjectApiRecordLinks(items, servicePath, resourcePath);
      const identities = rows.map(item => resourcePath(item?._links?.self?.href));
      const invalidParent = rows.some(row => {
        const link = row?._links?.parent?.href;
        const parent = resourcePath(link);
        return link != null && (!openProjectHierarchyItemPath.test(parent) ||
          !openProjectChoiceParent(resourcePath(row._links?.self?.href), parent));
      });
      if (invalidParent || identities.some(href => !openProjectHierarchyItemPath.test(href)) ||
          new Set(identities).size !== rows.length) {
        unavailable++;
        continue;
      }
      catalogs[key] = rows;
    } catch (error) {
      if (![403, 404, 422].includes(error.status)) throw error;
      unavailable++;
    }
  }
  return { catalogs, unavailable };
}

async function readSelectedCustomFieldItems(get, workPackages, catalogItems, servicePath, base) {
  const resourcePath = href => base ? openProjectResourcePath(href, base) : openProjectApiPath(href, servicePath);
  const available = new Set(catalogItems.map(item => openProjectChoicePath(item._links.self.href)));
  const paths = new Set();
  for (const workPackage of workPackages) {
    for (const [key, value] of Object.entries(workPackage._links || {})) {
      if (!/^customField\d+$/.test(key)) continue;
      for (const choice of Array.isArray(value) ? value : [value]) {
        const path = openProjectChoicePath(choice?.href);
        if (path?.startsWith('/api/v3/custom_field_items/') && !available.has(path)) paths.add(path);
      }
    }
  }
  const items = [];
  let unavailable = 0;
  const selected = [...paths];
  for (let at = 0; at < selected.length; at += 4) {
    const rows = await Promise.all(selected.slice(at, at + 4).map(async path => {
      try {
        const item = await get(path);
        if (resourcePath(item?._links?.self?.href) !== path) return undefined;
        const weight = openProjectChoiceWeight(path, item.weight);
        if (weight === undefined && item.weight !== null) return undefined;
        const parentPath = resourcePath(item._links?.parent?.href);
        const parent = openProjectHierarchyItemPath.test(parentPath) ? openProjectChoiceParent(path, parentPath) : undefined;
        const label = openProjectChoiceText(path, item.label);
        const short = openProjectChoiceText(path, item.short);
        return { weight: weight ?? null, label, short, _links: { self: { href: path }, ...(parent ? { parent: { href: parent } } : {}) } };
      } catch (error) {
        if (![403, 404].includes(error.status)) throw error;
      }
    }));
    unavailable += rows.filter(row => row === undefined).length;
    items.push(...rows.filter(Boolean));
  }
  return { items, unavailable };
}

export function openProjectVersionChoicePath(path, projectId) {
  return typeof projectId === 'string' && /^[1-9]\d{0,15}$/.test(projectId) &&
    [`/api/v3/projects/${projectId}/versions`, `/api/v3/workspaces/${projectId}/versions`].includes(path);
}

export async function readOpenProjectVersionChoices(get, path, projectId, servicePath = '', base) {
  if (!openProjectVersionChoicePath(path, projectId)) return undefined;
  const first = await get(path);
  const elements = first?._embedded?.elements;
  if (first?._type !== 'Collection' || !Array.isArray(elements) || !Number.isSafeInteger(first.total) ||
      first.total < elements.length || first.total > MAX_PAGES * PAGE_SIZE ||
      (first.offset !== undefined && first.offset !== 1) ||
      (first.count !== undefined && first.count !== elements.length)) return undefined;
  if (first.total === elements.length && first._links?.nextByOffset?.href) return undefined;
  const rows = first.total === elements.length ? elements : await collection(get, path, [], page =>
    page.total === first.total && (page._type === undefined || page._type === 'Collection'));
  if (!rows) return undefined;
  const resourcePath = href => base ? openProjectResourcePath(href, base) : openProjectApiPath(href, servicePath);
  const versionPath = row => {
    const href = resourcePath(row?._links?.self?.href);
    if (typeof href !== 'string' || !/^\/api\/v3\/versions\/[1-9]\d{0,15}$/.test(href) ||
        (row._type !== undefined && row._type !== 'Version') ||
        (row.id !== undefined && href !== '/api/v3/versions/' + row.id)) return undefined;
    return href;
  };
  const refs = new Map();
  for (const row of rows) {
    const href = versionPath(row);
    if (!href || refs.has(href)) return undefined;
    refs.set(href, row.name);
  }
  // A stable count alone can hide a removal, addition, or rename between reads.
  if (rows !== elements) {
    const initialRefs = new Set();
    for (const row of elements) {
      const href = versionPath(row);
      if (!refs.has(href) || refs.get(href) !== row.name || initialRefs.has(href)) return undefined;
      initialRefs.add(href);
    }
  }
  return normalizeOpenProjectApiRecordLinks(rows, servicePath, resourcePath);
}

async function readCustomVersionCatalogs(get, projectId, schemas, servicePath, base) {
  const paths = new Set();
  for (const schema of schemas) {
    for (const [key, property] of Object.entries(schema || {})) {
      if (!/^customField[1-9]\d{0,15}$/.test(key) || !['Version', '[]Version'].includes(property?.type)) continue;
      const path = property._links?.allowedValues?.href;
      if (openProjectVersionChoicePath(path, projectId)) paths.add(path);
    }
  }
  const catalogs = {};
  let unavailable = 0;
  for (const path of paths) {
    const rows = await readOpenProjectVersionChoices(get, path, projectId, servicePath, base).catch(error => {
      if (![403, 404, 410, 422].includes(error.status)) throw error;
      return undefined;
    });
    if (rows) catalogs[path] = rows;
    else unavailable++;
  }
  return { catalogs, unavailable };
}

const customChoiceResources = {
  custom_options: { type: 'CustomOption', nameField: 'value' },
  versions: { type: 'Version', nameField: 'name' },
  users: { type: 'User', nameField: 'name' },
  groups: { type: 'Group', nameField: 'name' },
  placeholder_users: { type: 'PlaceholderUser', nameField: 'name' },
};
const customChoicePath = /^\/api\/v3\/(custom_options|versions|users|groups|placeholder_users)\/([1-9]\d{0,15})$/;
const customSchemaChoiceResources = {
  CustomOption: ['custom_options'],
  Version: ['versions'],
  User: ['users', 'groups', 'placeholder_users'],
};

async function readOpenProjectCustomChoice(get, path, [, resource, id], servicePath = '', base) {
  const { type, nameField } = customChoiceResources[resource];
  try {
    const item = await get(path);
    const name = item?.[nameField];
    const href = item?._links?.self?.href;
    const self = base ? openProjectResourcePath(href, base) : openProjectApiPath(href, servicePath);
    if (item?._type === type && self === path && String(item.id) === id &&
        typeof name === 'string' && name.trim()) return name;
  } catch (error) {
    if (![403, 404, 410].includes(error.status)) throw error;
  }
  return undefined;
}

export async function readOpenProjectCustomOption(get, path, servicePath = '', base) {
  const ref = typeof path === 'string' && customChoicePath.exec(path);
  return ref?.[1] === 'custom_options' ? readOpenProjectCustomChoice(get, path, ref, servicePath, base) : undefined;
}

export async function readOpenProjectCustomVersion(get, path, servicePath = '', base) {
  const ref = typeof path === 'string' && customChoicePath.exec(path);
  return ref?.[1] === 'versions' ? readOpenProjectCustomChoice(get, path, ref, servicePath, base) : undefined;
}

export async function readOpenProjectCustomPrincipal(get, path, servicePath = '', base) {
  const ref = typeof path === 'string' && customChoicePath.exec(path);
  return ref && customSchemaChoiceResources.User.includes(ref[1])
    ? readOpenProjectCustomChoice(get, path, ref, servicePath, base) : undefined;
}

async function readSelectedCustomOptions(get, workPackages, schemas, versionCatalogs, servicePath, base) {
  const availableByField = new WeakMap();
  const catalogChoices = field => {
    if (availableByField.has(field)) return availableByField.get(field);
    const available = new Set();
    const allowed = field._links?.allowedValues;
    const embedded = versionCatalogs[allowed?.href] || field._embedded?.allowedValues;
    for (const link of Array.isArray(allowed) ? allowed : []) {
      if (typeof link?.title === 'string' && link.title.trim()) available.add(link.href);
    }
    for (const row of Array.isArray(embedded) ? embedded : []) {
      const name = row?._links?.self?.title || row?.name || row?.value;
      if (typeof name === 'string' && name.trim()) available.add(row?._links?.self?.href);
    }
    availableByField.set(field, available);
    return available;
  };
  const paths = new Map();
  for (const item of workPackages) {
    const schema = item._embedded?.schema || schemas.get(openProjectSchemaPath(item._links?.schema));
    for (const [key, link] of Object.entries(item._links || {})) {
      const field = schema?.[key];
      if (!/^customField[1-9]\d{0,15}$/.test(key)) continue;
      if (typeof field?.type !== 'string') continue;
      const resources = customSchemaChoiceResources[field.type.replace(/^\[\]/, '')];
      if (!Array.isArray(resources) || Array.isArray(link) !== field.type.startsWith('[]')) continue;
      const available = catalogChoices(field);
      for (const choice of Array.isArray(link) ? link : [link]) {
        const href = choice?.href;
        const ref = typeof href === 'string' && customChoicePath.exec(href);
        if (ref && resources.includes(ref[1]) &&
            !(typeof choice.title === 'string' && choice.title.trim()) && !available.has(href)) paths.set(href, ref);
      }
    }
  }
  const selected = [...paths];
  const options = [];
  let unavailable = 0;
  for (let offset = 0; offset < selected.length; offset += 4) {
    const rows = await Promise.all(selected.slice(offset, offset + 4).map(async ([path, ref]) => {
      const value = await readOpenProjectCustomChoice(get, path, ref, servicePath, base);
      return value ? { value, _links: { self: { href: path } } } : undefined;
    }));
    unavailable += rows.filter(row => !row).length;
    options.push(...rows.filter(Boolean));
  }
  return { options, unavailable };
}

export function matchesOpenProjectSchema(schema, path, base) {
  if (!schema || typeof schema !== 'object' || Array.isArray(schema)) return false;
  const href = schema._links?.self?.href;
  if (href === undefined) return true;
  return base ? openProjectResourcePath(href, base) === path : openProjectSchemaPath({ href }) === path;
}

export async function readOpenProjectHierarchyMetadata(get, projectId, workPackages, schemas = new Map(), servicePath = '', base) {
  for (const workPackage of workPackages) {
    const path = openProjectSchemaPath(workPackage._links?.schema);
    if (!path || schemas.has(path)) continue;
    try {
      const embedded = workPackage._embedded?.schema;
      const schema = matchesOpenProjectSchema(embedded, path, base) ? embedded : await get(path);
      schemas.set(path, matchesOpenProjectSchema(schema, path, base) ? normalizeCustomChoiceSchema(schema, servicePath, base) : null);
    } catch (error) {
      if (![403, 404].includes(error.status)) throw error;
      schemas.set(path, null);
    }
  }
  const definitions = [...schemas.values(), ...workPackages.map(item => normalizeCustomChoiceSchema(item._embedded?.schema, servicePath, base))];
  const [hierarchy, versions] = await Promise.all([
    readCustomFieldCatalogs(get, projectId, definitions, servicePath, base),
    readCustomVersionCatalogs(get, projectId, definitions, servicePath, base),
  ]);
  const catalogItems = Object.values(hierarchy.catalogs).flat();
  const [selected, listOptions] = await Promise.all([
    readSelectedCustomFieldItems(get, workPackages, catalogItems, servicePath, base),
    readSelectedCustomOptions(get, workPackages, schemas, versions.catalogs, servicePath, base),
  ]);
  const unavailable = hierarchy.unavailable + versions.unavailable + listOptions.unavailable;
  return {
    ...(unavailable ? { customFieldCatalogsUnavailable: unavailable } : {}),
    ...(selected.unavailable ? { customFieldWeightsUnavailable: selected.unavailable } : {}),
    _embedded: {
      ...(schemas.size ? { schemas: [...schemas].filter(([, schema]) => schema)
        .map(([href, schema]) => ({ ...schema, _links: { ...schema._links, self: { href } } })) } : {}),
      ...(catalogItems.length ? { customFieldCatalogs: hierarchy.catalogs } : {}),
      ...(Object.keys(versions.catalogs).length ? { customFieldVersionCatalogs: versions.catalogs } : {}),
      ...(selected.items.length ? { customFieldItems: selected.items } : {}),
      ...(listOptions.options.length ? { customFieldOptions: listOptions.options } : {}),
    },
  };
}

class InvalidOpenProjectCollection extends Error {}

async function collection(get, path, filters = [], onPage, sortBy, fallbackPath) {
  const elements = [];
  const seen = new Set();
  let total;
  for (let offset = 1; offset <= MAX_PAGES; offset += 1) {
    const query = new URLSearchParams({ offset, pageSize: PAGE_SIZE, filters: JSON.stringify(filters) });
    if (sortBy) query.set('sortBy', JSON.stringify(sortBy));
    let page;
    try {
      page = await get(`${path}?${query}`);
    } catch (error) {
      if (offset !== 1 || !fallbackPath || ![404, 410].includes(error.status)) throw error;
      path = fallbackPath;
      page = await get(`${path}?${query}`);
    }
    const rows = page?._embedded?.elements;
    if (!Array.isArray(rows) || !Number.isSafeInteger(page.total) || page.total < 0 ||
        page.total > PAGE_SIZE * MAX_PAGES ||
        (page.offset !== undefined && page.offset !== offset) ||
        (page.count !== undefined && page.count !== rows.length)) {
      throw new InvalidOpenProjectCollection('Invalid OpenProject collection');
    }
    if (onPage?.(page) === false) return undefined;
    if (total !== undefined && total !== page.total) throw new InvalidOpenProjectCollection('Invalid OpenProject collection');
    total = page.total;
    for (const row of rows) {
      if (!Number.isSafeInteger(row?.id) || row.id < 1 || seen.has(row.id)) {
        throw new InvalidOpenProjectCollection('Invalid or repeated OpenProject item');
      }
      seen.add(row.id);
      elements.push(row);
    }
    if (elements.length === total) {
      if (page._links?.nextByOffset?.href) throw new InvalidOpenProjectCollection('Incomplete OpenProject collection');
      return elements;
    }
    if (!rows.length || elements.length > total) throw new InvalidOpenProjectCollection('Incomplete OpenProject collection');
  }
  throw new InvalidOpenProjectCollection('OpenProject pagination did not finish');
}

async function optionalCollection(get, path, filters, fallbackPath) {
  try {
    return await collection(get, path, filters, undefined, undefined, fallbackPath);
  } catch (error) {
    if (![403, 404].includes(error.status)) throw error;
    return undefined;
  }
}

function timeEntryWorkPackageId(row, base) {
  const links = row?._links;
  const href = links?.entity?.href || links?.workPackage?.href;
  const path = base ? openProjectResourcePath(href, base) : href;
  return /^\/api\/v3\/work_packages\/([1-9]\d*)\/?$/.exec(path)?.[1];
}

export async function readOpenProjectTimeEntries(get, projectId, workPackageIds, base, onSkipped) {
  const id = String(projectId);
  if (!/^[1-9]\d*$/.test(id)) throw new Error('Invalid OpenProject time entry project ID');
  const projectFilters = [
    { project_id: { operator: '=', values: [id] } },
    { entity_type: { operator: '=', values: ['WorkPackage'] } },
  ];
  const read = filters => collection(get, '/api/v3/time_entries', filters, undefined, [['id', 'asc']]);
  const projects = [`/api/v3/projects/${id}`, `/api/v3/workspaces/${id}`];
  const belongsToProject = row => {
    const href = row._links?.project?.href;
    return href === undefined || projects.includes(base ? openProjectResourcePath(href, base) : href);
  };
  if (workPackageIds === undefined) {
    const rows = await read(projectFilters);
    const entries = rows.filter(row => belongsToProject(row) && timeEntryWorkPackageId(row, base));
    if (entries.length !== rows.length) onSkipped?.(rows.length - entries.length);
    return entries;
  }

  const ids = [...new Set(workPackageIds.map(String))];
  if (ids.some(value => !/^[1-9]\d*$/.test(value))) {
    throw new Error('Invalid OpenProject work package ID');
  }
  const entries = new Map();
  for (let index = 0; index < ids.length; index += PAGE_SIZE) {
    const values = ids.slice(index, index + PAGE_SIZE);
    const batch = new Set(values);
    const rows = await read([...projectFilters, { entity_id: { operator: '=', values } }]);
    for (const row of rows) {
      if (!belongsToProject(row) || !batch.has(timeEntryWorkPackageId(row, base)) || entries.has(row.id)) {
        throw new Error('Unexpected or repeated OpenProject time entry');
      }
      entries.set(row.id, row);
    }
    if (entries.size > PAGE_SIZE * MAX_PAGES) throw new Error('Too many OpenProject time entries');
  }
  return [...entries.values()];
}

const attachmentDigestLengths = new Map([['md5', 32], ['sha1', 40], ['sha256', 64], ['sha512', 128]]);

export function openProjectSyncAttachmentSnapshot(rows, workPackageId) {
  if (!Array.isArray(rows)) return undefined;
  const seen = new Set();
  const files = [];
  for (const row of rows) {
    const { id, fileName, fileSize, digest, status, _links: links } = row || {};
    const path = `/api/v3/attachments/${id}/content`;
    if (row?._type !== 'Attachment' || !Number.isSafeInteger(id) || id < 1 || seen.has(id) ||
        typeof fileName !== 'string' || !fileName.trim() || fileName.length > 255 ||
        !Number.isSafeInteger(fileSize) || fileSize < 0 ||
        links?.container?.href !== `/api/v3/work_packages/${workPackageId}` ||
        (status !== undefined && status !== 'uploaded')) return undefined;
    seen.add(id);
    const algorithm = typeof digest?.algorithm === 'string' ? digest.algorithm.toLowerCase() : undefined;
    const digestLength = attachmentDigestLengths.get(algorithm);
    let checksum;
    if (digestLength) {
      if (typeof digest.hash !== 'string' || digest.hash.length !== digestLength || !/^[a-f0-9]+$/i.test(digest.hash)) return undefined;
      checksum = { algorithm, hash: digest.hash.toLowerCase() };
    }
    const hash = typeof digest?.hash === 'string' && /^[a-f0-9]{32,128}$/i.test(digest.hash) ? digest.hash.toLowerCase() : '';
    files.push({ name: fileName, path, size: fileSize, revision: JSON.stringify([fileName, fileSize, checksum || hash]),
      ...(checksum ? { checksum } : {}) });
  }
  return files;
}

async function readRepositoryPipelines(readCollection, mergeRequests, resourcePath) {
  if (!Array.isArray(mergeRequests)) return undefined;
  const pipelines = [];
  for (const mergeRequest of mergeRequests) {
    if (mergeRequest._type !== 'RepositoryMergeRequest' ||
        !Number.isSafeInteger(mergeRequest.id) || mergeRequest.id < 1) return undefined;
    const owner = `/api/v3/repository_merge_requests/${mergeRequest.id}`;
    const endpoint = owner + '/repository_pipelines';
    if (resourcePath(mergeRequest._links?.pipelines?.href) !== endpoint) return undefined;
    const rows = await readCollection(endpoint);
    if (!rows || rows.some(row => {
      const href = row._links?.mergeRequest?.href;
      return href !== undefined && resourcePath(href) !== owner;
    })) return undefined;
    for (const row of normalizeOpenProjectApiRecordLinks(rows, '', resourcePath)) {
      pipelines.push({
        ...row,
        _links: { ...row._links, mergeRequest: { ...row._links?.mergeRequest, href: owner } },
      });
    }
  }
  return pipelines;
}

async function readCustomActionRecords(get, links, resourcePath, cache) {
  if (!Array.isArray(links) || links.length > 100) return undefined;
  const paths = links.map(link => resourcePath(link?.href));
  if (new Set(paths).size !== paths.length ||
      paths.some(path => typeof path !== 'string' || !/^\/api\/v3\/custom_actions\/[1-9]\d{0,15}$/.test(path))) return undefined;
  const rows = [];
  for (const path of paths) {
    if (!cache.has(path)) cache.set(path, get(path).catch(error => {
      if (!unavailableOpenProjectStatus(error)) throw error;
      return undefined;
    }));
    const row = await cache.get(path);
    if (row?._type !== 'CustomAction' || typeof row.name !== 'string' ||
        !Object.hasOwn(row, 'description') || resourcePath(row._links?.self?.href) !== path) return undefined;
    rows.push({ ...row, _links: { self: { href: path } } });
  }
  return rows;
}

function legacyGitHubMergeRequests(rows) {
  return rows?.map(row => {
    if (row?._type !== 'GithubPullRequest' || !Number.isSafeInteger(row.number) || row.number < 1) return row;
    const person = user => user && { username: user.login, avatarUrl: user.avatarUrl };
    return {
      _type: 'RepositoryMergeRequest',
      id: row.id,
      displayId: String(row.number),
      title: row.title,
      description: row.body,
      state: row.merged === true ? 'merged' : row.state,
      projectName: row.repository,
      webUrl: row.htmlUrl,
      repositoryUrl: row.repositoryHtmlUrl,
      draft: row.draft,
      merged: row.merged,
      mergedAt: row.mergedAt,
      ...Object.fromEntries(OPENPROJECT_MERGE_REQUEST_COUNTS.map(key => [key, row[key]])),
      labels: Array.isArray(row.labels) ? row.labels.map(label => ({ title: label?.name, color: label?.color })) : undefined,
      externalUpdatedAt: row.githubUpdatedAt,
      createdAt: row.createdAt,
      updatedAt: row.updatedAt,
      author: person(row._embedded?.githubUser),
      mergedBy: person(row._embedded?.mergedBy),
      githubCheckRuns: row._embedded?.checkRuns,
    };
  });
}

export function openProjectApiPath(href, servicePath) {
  return servicePath && typeof href === 'string' && href.startsWith(servicePath + '/api/v3/')
    ? href.slice(servicePath.length) : href;
}

const openProjectWorkPackagePathFields = Object.entries(openProjectDurations.OPENPROJECT_TEXT_FIELDS)
  .filter(([, field]) => field.sourceHrefProperty);

const openProjectWorkPackageLinkGroups = Object.entries({
  targetVersions: 'targetVersionReferences',
  observedInVersions: 'observedVersionReferences',
  version: 'targetVersionReferences',
  categories: 'categoryReferences',
  category: 'categoryReferences',
  labels: 'labelReferences',
  ancestors: 'ancestors',
  children: 'children',
  allocatedPrincipals: 'allocatedPrincipals',
  customActions: 'customActions',
});

export function normalizeOpenProjectWorkPackagePaths(workPackage, servicePath, base) {
  if ((!servicePath && !base) || !workPackage?._links) return workPackage;
  const resourcePath = href => base ? openProjectResourcePath(href, base) : openProjectApiPath(href, servicePath);
  const links = {};
  for (const [field, { sourceLink = field, valid, sameWorkPackage }] of openProjectWorkPackagePathFields) {
    const link = workPackage._links[sourceLink];
    if (typeof link?.href !== 'string') continue;
    const apiPath = resourcePath(link.href);
    const prefix = link.href.startsWith('/') ? servicePath : base;
    const href = apiPath?.startsWith('/api/v3/') ? apiPath
      : prefix && link.href.startsWith(prefix + '/') ? link.href.slice(prefix.length) : link.href;
    if (href === link.href) continue;
    const sourceId = String(workPackage.id);
    if (sameWorkPackage && href.split('/').at(-2) !== sourceId) continue;
    if (field === 'self' && href !== `/api/v3/work_packages/${sourceId}`) continue;
    if (valid(href)) {
      links[sourceLink] = { ...link, href };
    }
  }
  for (const [source, field] of openProjectWorkPackageLinkGroups) {
    const value = workPackage._links[source];
    if (!value) continue;
    const path = openProjectDurations.OPENPROJECT_LINK_COLLECTION_PATHS[field];
    const normalize = link => {
      const href = resourcePath(link?.href);
      return href !== link?.href && path.test(href) ? { ...link, href } : link;
    };
    if (Array.isArray(value)) {
      const normalized = value.map(normalize);
      if (normalized.some((link, index) => link !== value[index])) links[source] = normalized;
    } else {
      const normalized = normalize(value);
      if (normalized !== value) links[source] = normalized;
    }
  }
  for (const [field, { valid }] of Object.entries(openProjectDurations.OPENPROJECT_PEOPLE_FIELDS)) {
    const link = workPackage._links[field];
    const href = resourcePath(link?.href);
    if (href !== link?.href && valid(href)) links[field] = { ...link, href };
  }
  const sprint = workPackage._links.sprint;
  const sprintHref = resourcePath(sprint?.href);
  if (sprintHref !== sprint?.href && /^\/api\/v3\/sprints\/[1-9]\d{0,15}$/.test(sprintHref)) {
    links.sprint = { ...sprint, href: sprintHref };
  }
  const normalizeChoice = link => {
    const href = resourcePath(link?.href);
    return href !== link?.href && (customChoicePath.test(href) || openProjectChoicePath(href)?.startsWith('/api/v3/custom_field_items/'))
      ? { ...link, href } : link;
  };
  for (const [key, value] of Object.entries(workPackage._links)) {
    if (!/^customField[1-9]\d{0,15}$/.test(key)) continue;
    if (Array.isArray(value)) {
      const normalized = value.map(normalizeChoice);
      if (normalized.some((link, index) => link !== value[index])) links[key] = normalized;
    } else {
      const normalized = normalizeChoice(value);
      if (normalized !== value) links[key] = normalized;
    }
  }
  const schema = normalizeCustomChoiceSchema(workPackage._embedded?.schema, servicePath, base);
  if (!Object.keys(links).length && schema === workPackage._embedded?.schema) return workPackage;
  return { ...workPackage, _links: { ...workPackage._links, ...links },
    ...(schema ? { _embedded: { ...workPackage._embedded, schema } } : {}) };
}

function normalizeCustomChoiceSchema(schema, servicePath, base) {
  if (!schema || (!servicePath && !base)) return schema;
  const resourcePath = href => base ? openProjectResourcePath(href, base) : openProjectApiPath(href, servicePath);
  const fields = {};
  for (const [key, property] of Object.entries(schema)) {
    if (!/^customField[1-9]\d{0,15}$/.test(key) ||
        typeof property?.type !== 'string' || !customSchemaChoiceResources[property.type.replace(/^\[\]/, '')]) continue;
    const allowed = property._links?.allowedValues;
    const embedded = property._embedded?.allowedValues;
    const normalize = link => {
      const href = resourcePath(link?.href);
      return !href || href === link?.href ? link : { ...link, href };
    };
    fields[key] = { ...property,
      ...(allowed ? { _links: { ...property._links,
        allowedValues: Array.isArray(allowed) ? allowed.map(normalize) : normalize(allowed) } } : {}),
      ...(Array.isArray(embedded) ? { _embedded: { ...property._embedded,
        allowedValues: normalizeOpenProjectApiRecordLinks(embedded, servicePath, resourcePath) } } : {}),
    };
  }
  return Object.keys(fields).length ? { ...schema, ...fields } : schema;
}

export function confirmsOpenProjectComment(comment, text, base, workPackageId) {
  const parent = comment?._links?.workPackage?.href;
  if (!Number.isSafeInteger(comment?.id) || comment.id < 1 || comment.internal === true ||
      comment.comment?.raw !== text || typeof parent !== 'string' ||
      (comment._type !== undefined && !['Activity', 'Activity::Comment'].includes(comment._type))) return false;
  const self = comment._links?.self?.href;
  if (self !== undefined && ![`/api/v3/activities/${comment.id}`, `/api/v3/activity/${comment.id}`]
    .includes(openProjectResourcePath(self, base))) return false;
  const { origin, pathname } = new URL(base);
  const path = `/api/v3/work_packages/${workPackageId}`;
  const prefixed = pathname.replace(/\/+$/, '') + path;
  return [path, prefixed, origin + prefixed].includes(parent.replace(/\/$/, ''));
}

export function normalizeOpenProjectTimeEntryLinks(entry, servicePath, base) {
  const resourcePath = base ? href => openProjectResourcePath(href, base) : undefined;
  return normalizeOpenProjectApiRecordLinks([entry], servicePath, resourcePath)[0];
}

function normalizeOpenProjectApiRecordLinks(rows, servicePath, normalize) {
  if (!servicePath && !normalize) return rows;
  const readPath = normalize || (href => openProjectApiPath(href, servicePath));
  return rows.map(row => {
    if (!row?._links) return row;
    const links = Object.fromEntries(Object.entries(row._links).map(([key, link]) => {
      const href = readPath(link?.href, key);
      return [key, href === undefined || href === link?.href ? link : { ...link, href }];
    }));
    return { ...row, _links: links };
  });
}

async function readWorkPackageDetails(get, workPackage, fields, { requireComplete, servicePath, base, actionCache }) {
  if (!/^[1-9]\d*$/.test(String(workPackage.id))) throw new Error('Invalid OpenProject work package ID');
  const path = `/api/v3/work_packages/${workPackage.id}`;
  workPackage = normalizeOpenProjectWorkPackagePaths(workPackage, servicePath, base);
  const embedded = { ...workPackage._embedded };
  const readSupplementalCollection = endpoint => optionalCollection(get, endpoint).catch(error => {
    if (requireComplete || !(error instanceof InvalidOpenProjectCollection)) throw error;
    return undefined;
  });
  const costsPath = path + '/summarized_costs_by_type';
  const resourcePath = href => base ? openProjectResourcePath(href, base) : openProjectApiPath(href, servicePath);
  const belongsToWorkPackage = (rows, key) => rows.every(row => {
    const owner = row?._links?.[key]?.href;
    return owner === undefined || resourcePath(owner) === path;
  });
  const normalizeAttachment = row => {
    if (!base && !servicePath) return row;
    const links = row?._links;
    if (resourcePath(links?.container?.href) !== path) return row;
    const normalized = { ...links, container: { ...links.container, href: path } };
    const content = `/api/v3/attachments/${row.id}/content`;
    for (const key of ['downloadLocation', 'staticDownloadLocation']) {
      if (Number.isSafeInteger(row.id) && row.id > 0 && resourcePath(links[key]?.href) === content) {
        normalized[key] = { ...links[key], href: content };
      }
    }
    return { ...row, _links: normalized };
  };
  const costsLink = workPackage._links?.costsByType;
  if (costsLink?.href !== costsPath && resourcePath(costsLink?.href) === costsPath) {
    workPackage = { ...workPackage, _links: { ...workPackage._links, costsByType: { ...costsLink, href: costsPath } } };
  }
  const revisionsPath = path + '/revisions';
  const revisions = workPackage._links?.revisions;
  const hasRevisions = resourcePath(revisions?.href) === revisionsPath;
  if (hasRevisions && revisions.href !== revisionsPath) {
    workPackage = { ...workPackage, _links: { ...workPackage._links, revisions: { ...revisions, href: revisionsPath } } };
  }
  const revisionLinkPath = (href, key) => {
    if (key !== 'showRevision') return resourcePath(href);
    if (!base || typeof href !== 'string' || !/^https?:\/\//i.test(href)) return href;
    const target = resourcePath(href);
    return target?.startsWith('/projects/') ? servicePath + target : undefined;
  };
  for (const [field, key] of [
    ['comments', 'activities'], ['attachments', 'attachments'],
    ['people', 'watchers'],
    [requireComplete ? 'revisionRecords' : 'custom-fields', 'revisions'],
  ]) {
    if (fields?.length && !fields.includes(field)) continue;
    const initial = embedded[key];
    if (key === 'attachments') delete embedded.attachmentsUnavailable;
    if (key === 'watchers' && !workPackage._links?.watchers?.href) continue;
    if (key === 'revisions') delete embedded.revisionsUnavailable;
    if (key === 'revisions' && !hasRevisions) {
      if (requireComplete || revisions?.href !== undefined) delete embedded.revisions;
      if (revisions?.href !== undefined) embedded.revisionsUnavailable = true;
      continue;
    }
    const initialRows = Array.isArray(initial) ? initial
      : ['activities', 'attachments', 'revisions'].includes(key) ? initial?._embedded?.elements ?? initial?.elements : initial?.elements;
    if (!requireComplete && Array.isArray(initialRows) &&
        (Array.isArray(initial) || initial.total === initialRows.length) &&
        (key !== 'activities' || belongsToWorkPackage(initialRows, 'workPackage')) &&
        (key !== 'attachments' || belongsToWorkPackage(initialRows, 'container'))) {
      if (key === 'attachments') embedded.attachments = initialRows.map(normalizeAttachment);
      if (key === 'revisions' && (base || servicePath)) {
        embedded.revisions = normalizeOpenProjectApiRecordLinks(initialRows, servicePath, revisionLinkPath);
      }
      continue;
    }
    const read = requireComplete && !['revisions', 'attachments'].includes(key) ? collection : optionalCollection;
    let rows;
    try {
      rows = await read(get, `${path}/${key}`);
    } catch (error) {
      if (requireComplete || !(error instanceof InvalidOpenProjectCollection)) throw error;
      delete embedded[key];
      embedded[`${key}Unavailable`] = true;
    }
    if (rows) {
      if (key === 'activities' && !belongsToWorkPackage(rows, 'workPackage')) {
        throw new Error('OpenProject returned activity for a different work package');
      }
      if (key === 'revisions') {
        embedded.revisions = normalizeOpenProjectApiRecordLinks(rows, servicePath, revisionLinkPath);
      } else if (key === 'attachments' && !belongsToWorkPackage(rows, 'container')) {
        delete embedded.attachments;
        embedded.attachmentsUnavailable = true;
      } else if (key === 'attachments') {
        embedded.attachments = rows.map(normalizeAttachment);
      } else embedded[key] = rows;
    } else if (key === 'activities' && Array.isArray(initialRows) && !belongsToWorkPackage(initialRows, 'workPackage')) {
      delete embedded.activities;
    } else if (key === 'revisions') {
      delete embedded.revisions;
      embedded.revisionsUnavailable = true;
    } else if (key === 'attachments') {
      const wrongOwner = Array.isArray(initialRows) && !belongsToWorkPackage(initialRows, 'container');
      if (requireComplete || wrongOwner) delete embedded.attachments;
      if (wrongOwner) embedded.attachmentsUnavailable = true;
    }
  }
  if (!fields?.length || fields.includes(requireComplete ? 'meetingAgendaRecords' : 'custom-fields')) {
    const meetings = workPackage._links?.meetings?.href;
    const tab = `/work_packages/${workPackage.id}/tabs/meetings`;
    const endpoint = path + '/meeting_agenda_items';
    if (requireComplete || meetings) {
      delete embedded.meetingAgendaItems;
      embedded.meetingAgendaItemsUnavailable = true;
    }
    if (base ? resourcePath(meetings) === tab : [tab, servicePath + tab].includes(meetings)) {
      try {
        const response = await get(endpoint);
        const rows = response?._embedded?.elements;
        if (response?._type === 'Collection' && resourcePath(response._links?.self?.href) === endpoint &&
            Array.isArray(rows) && rows.length === response.count && rows.length === response.total) {
          const records = openProjectMeetingAgendaRecords(rows, workPackage.id, resourcePath);
          if (records) {
            embedded.meetingAgendaItems = JSON.parse(records);
            delete embedded.meetingAgendaItemsUnavailable;
          }
        }
      } catch (error) {
        if (![403, 404, 410].includes(error.status)) throw error;
      }
    }
  }
  if (!fields?.length || fields.includes(requireComplete ? 'costSummaryRecords' : 'custom-fields')) {
    delete embedded.costsByType;
    embedded.costsByTypeUnavailable = true;
    if (workPackage._links?.costsByType?.href === costsPath) {
      try {
        const summary = await get(costsPath);
        const rows = summary?._embedded?.elements;
        const self = summary?._links?.self?.href;
        if (resourcePath(self) === costsPath &&
            summary._type === 'Collection' && Array.isArray(rows) &&
            summary.count === rows.length && summary.total === rows.length) {
          const normalizeTypeLink = link => {
            const href = resourcePath(link?.href);
            return href !== link?.href && /^\/api\/v3\/cost_types\/[1-9]\d{0,15}$/.test(href)
              ? { ...link, href } : link;
          };
          embedded.costsByType = base || servicePath ? rows.map(row => {
            if (!row?._links?.costType) return row;
            const costType = row._embedded?.costType;
            const selfLink = costType?._links?.self;
            return { ...row, _links: { ...row._links, costType: normalizeTypeLink(row._links.costType) },
              ...(selfLink ? { _embedded: { ...row._embedded,
                costType: { ...costType, _links: { ...costType._links, self: normalizeTypeLink(selfLink) } },
              } } : {}) };
          }) : rows;
          delete embedded.costsByTypeUnavailable;
        }
      } catch (error) {
        if (![403, 404, 410].includes(error.status)) throw error;
      }
    }
  }
  const fileLinksPath = path + '/file_links';
  const fileLinks = workPackage._links?.fileLinks;
  const advertised = fileLinks?.href;
  const fileLinksAvailable = resourcePath(advertised) === fileLinksPath;
  if (fileLinksAvailable && advertised !== fileLinksPath) {
    workPackage = { ...workPackage, _links: { ...workPackage._links, fileLinks: { ...fileLinks, href: fileLinksPath } } };
  }
  if (!fields?.length || fields.includes(requireComplete ? 'fileLinkRecords' : 'custom-fields')) {
    if (fileLinksAvailable) {
      const rows = await readSupplementalCollection(fileLinksPath);
      // OpenProject may identify the container with either spelling.
      const wrongContainer = rows?.some(row => {
        const owner = row._links?.container?.href;
        const container = resourcePath(owner);
        return owner !== undefined &&
          container !== path && container !== `/api/v3/work_package/${workPackage.id}`;
      });
      if (rows && !wrongContainer) {
        embedded.fileLinks = normalizeOpenProjectApiRecordLinks(rows, servicePath, (href, key) => {
          const query = '?location=true';
          if (key !== 'staticOriginOpenLocation' || typeof href !== 'string' || !href.endsWith(query)) {
            return resourcePath(href);
          }
          const target = resourcePath(href.slice(0, -query.length));
          return target && target + query;
        });
        delete embedded.fileLinksUnavailable;
      } else {
        delete embedded.fileLinks;
        embedded.fileLinksUnavailable = true;
      }
    } else if (requireComplete || advertised !== undefined) {
      delete embedded.fileLinks;
      if (advertised !== undefined) embedded.fileLinksUnavailable = true;
    }
  }
  if (!fields?.length || fields.includes(requireComplete ? 'activityReactionRecords' : 'custom-fields')) {
    if (requireComplete || !embedded.activityEmojiReactions) {
      delete embedded.activityEmojiReactions;
      try {
        const reactions = await get(path + '/activities_emoji_reactions');
        const rows = reactions?._embedded?.elements;
        if (reactions?._type === 'Collection' && Array.isArray(rows) &&
            reactions.count === reactions.total && reactions.count === rows.length) {
          embedded.activityEmojiReactions = { ...reactions, _embedded: { ...reactions._embedded,
            elements: normalizeOpenProjectApiRecordLinks(rows, servicePath, resourcePath),
          } };
          delete embedded.activityEmojiReactionsUnavailable;
        } else embedded.activityEmojiReactionsUnavailable = true;
      } catch (error) {
        if (![403, 404, 410].includes(error.status)) throw error;
        if (requireComplete || error.status === 403) embedded.activityEmojiReactionsUnavailable = true;
      }
    }
  }
  if ((!fields?.length || fields.includes(requireComplete ? 'customActionRecords' : 'custom-fields')) &&
      (requireComplete || !embedded.customActions)) {
    const links = workPackage._links?.customActions;
    if (links !== undefined) {
      const rows = await readCustomActionRecords(get, links, resourcePath, actionCache);
      if (rows) {
        embedded.customActions = rows;
        delete embedded.customActionsUnavailable;
      } else {
        delete embedded.customActions;
        embedded.customActionsUnavailable = true;
      }
    } else if (requireComplete) delete embedded.customActions;
  }
  const fetchPipelines = !fields?.length || fields.includes(requireComplete ? 'repositoryPipelineRecords' : 'custom-fields');
  for (const [field, { key, resource, nested }] of Object.entries(OPENPROJECT_REPOSITORY_FIELDS)) {
    if (nested) continue;
    const selected = !fields?.length || fields.includes(requireComplete ? field : 'custom-fields');
    if (!selected && !(fetchPipelines && field === 'repositoryMergeRequestRecords')) continue;
    const legacyGitHub = field === 'repositoryMergeRequestRecords' && !Object.hasOwn(workPackage._links || {}, key);
    const endpoint = path + '/' + (legacyGitHub ? 'github_pull_requests' : resource);
    const link = legacyGitHub ? 'github_pull_requests' : key;
    const advertised = workPackage._links?.[link]?.href;
    if (resourcePath(advertised) === endpoint) {
      const records = await readSupplementalCollection(endpoint);
      const rows = legacyGitHub ? legacyGitHubMergeRequests(records) : records;
      const wrongBranch = resource === 'repository_branches' && rows?.some(row => {
        const owner = row._links?.workPackage?.href;
        return owner !== undefined && resourcePath(owner) !== path;
      });
      if (rows && !wrongBranch) {
        embedded[key] = normalizeOpenProjectApiRecordLinks(rows, servicePath, resourcePath);
        delete embedded[key + 'Unavailable'];
      } else {
        delete embedded[key];
        embedded[key + 'Unavailable'] = true;
      }
    } else if (requireComplete || advertised !== undefined) {
      delete embedded[key];
      if (advertised !== undefined) embedded[key + 'Unavailable'] = true;
    }
  }
  if (fetchPipelines) {
    const { key } = OPENPROJECT_REPOSITORY_FIELDS.repositoryPipelineRecords;
    if (workPackage._links?.repositoryMergeRequests?.href) {
      const rows = await readRepositoryPipelines(readSupplementalCollection, embedded.repositoryMergeRequests, resourcePath);
      if (rows) {
        embedded[key] = rows;
        delete embedded[key + 'Unavailable'];
      } else {
        delete embedded[key];
        embedded[key + 'Unavailable'] = true;
      }
    } else if (requireComplete) delete embedded[key];
  }
  return { ...workPackage, _embedded: embedded };
}

export async function readOpenProjectWorkPackageDetails(get, workPackages, fields, { requireComplete = false, servicePath = '', base } = {}) {
  const elements = [];
  const actionCache = new Map();
  for (let at = 0; at < workPackages.length; at += 4) {
    elements.push(...await Promise.all(workPackages.slice(at, at + 4)
      .map(workPackage => readWorkPackageDetails(get, workPackage, fields, { requireComplete, servicePath, base, actionCache }))));
  }
  return elements;
}

function unavailableOpenProjectStatus(error) {
  const status = error?.status;
  return !error?.rateLimited && ([403, 404, 408, 410, 429].includes(status) || (status >= 500 && status < 600));
}

export async function readOpenProjectLinkTitles(get, workPackages, fields, { singleCategoryOnly = false, servicePath = '', base } = {}) {
  const principal = {
    path: /^\/api\/v3\/(?:users|groups|placeholder_users)\/([1-9]\d{0,15})$/,
    types: ['User', 'Group', 'PlaceholderUser'],
    exactSelf: true,
  };
  const versionPath = /^\/api\/v3\/versions\/([1-9]\d{0,15})$/;
  const resources = Object.entries({
    labels: { path: /^\/api\/v3\/labels\/([1-9]\d{0,15})$/, type: 'Label', many: true },
    categories: { path: /^\/api\/v3\/categories\/([1-9]\d{0,15})$/, type: 'Category', many: true },
    observedInVersions: { path: versionPath, type: 'Version', many: true },
    targetVersions: { path: versionPath, type: 'Version', many: true },
    version: { path: versionPath, type: 'Version' },
    category: { path: /^\/api\/v3\/categories\/([1-9]\d{0,15})$/, type: 'Category' },
    status: { path: /^\/api\/v3\/statuses\/([1-9]\d{0,15})$/, type: 'Status' },
    type: { path: /^\/api\/v3\/types\/([1-9]\d{0,15})$/, type: 'Type' },
    priority: { path: /^\/api\/v3\/priorities\/([1-9]\d{0,15})$/, type: 'Priority' },
    budget: { path: /^\/api\/v3\/budgets\/([1-9]\d{0,15})$/, type: 'Budget', nameField: 'subject' },
    projectPhase: { path: /^\/api\/v3\/project_phases\/([1-9]\d{0,15})$/, type: 'ProjectPhase' },
    projectPhaseDefinition: { path: /^\/api\/v3\/project_phase_definitions\/([1-9]\d{0,15})$/, type: 'ProjectPhaseDefinition' },
    project: { path: OPENPROJECT_WORKSPACE_PATH, types: ['Project', 'Program', 'Portfolio'] },
    assignee: principal,
    responsible: principal,
    author: { path: /^\/api\/v3\/users\/([1-9]\d{0,15})$/, type: 'User' },
    reporter: { path: /^\/api\/v3\/users\/([1-9]\d{0,15})$/, type: 'User' },
  }).filter(([field]) => fields.includes(field));
  if (!resources.length) return workPackages;
  const resourcePath = href => base ? openProjectResourcePath(href, base) : openProjectApiPath(href, servicePath);
  const pending = new Map();
  const hasTitle = link => typeof link?.title === 'string' && Boolean(link.title.trim());
  const mapLinks = (workPackage, visit) => {
    const links = workPackage._links;
    if (!links) return workPackage;
    const updated = { ...links };
    for (const [field, resource] of resources) {
      if (field === 'version' && Object.hasOwn(links, 'targetVersions')) continue;
      // The parser already has the display name for these two API properties.
      if ((field === 'status' || field === 'type') &&
          openProjectDurations.OPENPROJECT_TEXT_FIELDS[field].valid(workPackage[field])) continue;
      if (resource.many) {
        const collection = links[field];
        if (Array.isArray(collection) && !(field === 'categories' && singleCategoryOnly && collection.length > 1)) {
          updated[field] = collection.map(link => visit(link, resource));
        }
      } else if (links[field] && (field !== 'category' || !Object.hasOwn(links, 'categories'))) {
        updated[field] = visit(links[field], resource);
      }
    }
    return { ...workPackage, _links: updated };
  };
  workPackages = workPackages.map(workPackage => mapLinks(workPackage, (link, { path }) => {
    const href = resourcePath(link?.href);
    return href !== link?.href && path.test(href) ? { ...link, href } : link;
  }));
  if (fields.some(field => ['observedInVersions', 'targetVersions', 'version'].includes(field))) {
    workPackages = workPackages.map(workPackage => {
      const versions = [...openProjectEmbeddedVersions(workPackage), ...openProjectEmbeddedObservedVersions(workPackage)];
      if (!versions.length) return workPackage;
      const names = new Map();
      for (const row of versions) {
        if (typeof row?.name !== 'string' || !row.name.trim()) continue;
        const id = String(row.id);
        names.set(id, names.has(id) && names.get(id) !== row.name ? undefined : row.name);
      }
      return mapLinks(workPackage, (link, { type }) => {
        if (type !== 'Version' || hasTitle(link)) return link;
        const id = typeof link?.href === 'string' && versionPath.exec(link.href)?.[1];
        const title = names.get(id);
        return title ? { ...link, title } : link;
      });
    });
  }
  for (const workPackage of workPackages) {
    mapLinks(workPackage, (link, resource) => {
      const id = typeof link?.href === 'string' && resource.path.exec(link.href)?.[1];
      if (id && !hasTitle(link) && pending.size < 1000) pending.set(link.href, { id, ...resource });
      return link;
    });
  }
  if (!pending.size) return workPackages;
  const names = new Map();
  const lookups = [...pending];
  for (let at = 0; at < lookups.length; at += 4) {
    await Promise.all(lookups.slice(at, at + 4).map(async ([href, { id, path, type, types = [type], nameField = 'name', exactSelf }]) => {
      try {
        const row = await get(href);
        const name = row?.[nameField];
        const self = resourcePath(row?._links?.self?.href);
        if (types.includes(row?._type) && String(row?.id) === id &&
            typeof self === 'string' && (exactSelf ? self === href : path.exec(self)?.[1] === id) &&
            typeof name === 'string' && name.trim()) names.set(href, name);
      } catch (error) {
        if (type === 'Status' ? !unavailableOpenProjectStatus(error) : ![403, 404, 410].includes(error.status)) throw error;
      }
    }));
  }
  return workPackages.map(workPackage => mapLinks(workPackage, (link, { path }) => {
    const name = names.get(link?.href);
    return name && path.test(link.href) && !hasTitle(link) ? { ...link, title: name } : link;
  }));
}

// Keep email addresses out of the parsed work packages and board import data.
export async function readOpenProjectWatcherSnapshots(get, workPackages, servicePath = '', base) {
  const sources = [];
  for (let at = 0; at < workPackages.length; at += 4) {
    sources.push(...await Promise.all(workPackages.slice(at, at + 4).map(async item => {
      if (!Number.isSafeInteger(item.id) || item.id < 1) return null;
      const path = `/api/v3/work_packages/${item.id}/watchers`;
      const href = item._links?.watchers?.href;
      const watchersPath = base ? openProjectResourcePath(href, base) : openProjectApiPath(href, servicePath);
      if (watchersPath !== path) return null;
      const watchers = await optionalCollection(get, path);
      if (!watchers) return null;
      return { id: item.id, _embedded: { watchers } };
    })));
  }
  return readOpenProjectMemberSnapshots(get, sources.filter(Boolean), [], servicePath, base);
}

export async function readOpenProjectMemberSnapshots(get, workPackages, roles = ['assignee'], servicePath = '', base) {
  const userPath = /^\/api\/v3\/users\/([1-9]\d{0,15})$/;
  const resourcePath = href => base && href !== null ? openProjectResourcePath(href, base) : openProjectApiPath(href, servicePath);
  const requests = new Map();
  const snapshots = new Map();
  const emailFor = (user, href, id) => user?._type === 'User' && String(user.id) === id &&
    resourcePath(user._links?.self?.href) === href && typeof user.email === 'string' && user.email.trim().toLowerCase();
  for (const workPackage of workPackages) {
    const key = String(workPackage?.id);
    if (!/^[1-9]\d{0,15}$/.test(key)) continue;
    const watchers = workPackage._embedded?.watchers;
    const people = Array.isArray(watchers) && roles.length === 0
      ? watchers.map(user => {
        const href = resourcePath(user?._links?.self?.href);
        return { href: user?._type === 'User' && href === `/api/v3/users/${user.id}` ? href : undefined, user };
      })
      : roles.map(role => ({ href: workPackage._links?.[role]?.href, user: workPackage._embedded?.[role] }));
    const snapshot = { emails: [], resolved: 0, expected: people.length };
    snapshots.set(key, snapshot);
    for (const { href: sourceHref, user } of people) {
      const href = resourcePath(sourceHref);
      if (href === null || (typeof href === 'string' && /^\/api\/v3\/(?:groups|placeholder_users)\/[1-9]\d{0,15}$/.test(href))) {
        snapshot.resolved += 1;
        continue;
      }
      const id = typeof href === 'string' && userPath.exec(href)?.[1];
      if (!id) continue;
      const request = requests.get(href) || { id, snapshots: [], addresses: new Set() };
      if (!requests.has(href) && requests.size >= 1000) continue;
      request.snapshots.push(snapshot);
      const address = emailFor(user, href, id);
      if (address) request.addresses.add(address);
      requests.set(href, request);
    }
  }
  const lookups = [...requests];
  for (let at = 0; at < lookups.length; at += 4) {
    await Promise.all(lookups.slice(at, at + 4).map(async ([href, { id, snapshots: matches, addresses }]) => {
      if (!addresses.size) {
        try {
          const address = emailFor(await get(href), href, id);
          if (address) addresses.add(address);
        } catch (error) {
          if (![403, 404, 410].includes(error.status)) throw error;
        }
      }
      if (addresses.size === 1) {
        const [address] = addresses;
        for (const match of matches) {
          match.emails.push(address);
          match.resolved += 1;
        }
      }
    }));
  }
  return new Map([...snapshots].filter(([, snapshot]) => snapshot.resolved > 0 || snapshot.expected === 0)
    .map(([key, { emails, resolved, expected }]) => [key, { emails: [...new Set(emails)], complete: resolved === expected }]));
}

export async function readOpenProjectCompletion(get, workPackages, { includeCompletion = true, includeStatusMetadata = false, servicePath = '', base } = {}) {
  const statusPath = /^\/api\/v3\/statuses\/[1-9]\d{0,15}$/;
  const resourcePath = href => base ? openProjectResourcePath(href, base) : openProjectApiPath(href, servicePath);
  const { valid } = openProjectDurations.OPENPROJECT_TEXT_FIELDS.status;
  const needsName = row => !valid(row._links?.status?.title) && !valid(row.status);
  if (!workPackages.some(row => statusPath.test(resourcePath(row?._links?.status?.href)) &&
      (includeCompletion || includeStatusMetadata || needsName(row)))) return workPackages;
  let page;
  try {
    page = await get('/api/v3/statuses');
  } catch (error) {
    if (unavailableOpenProjectStatus(error)) return workPackages;
    throw error;
  }
  const rows = page?._embedded?.elements;
  if (page?._type !== 'Collection' || !Array.isArray(rows) || rows.length > 1000 ||
      page.count !== rows.length || page.total !== rows.length) return workPackages;
  const statusesByPath = new Map();
  for (const status of rows) {
    const href = resourcePath(status?._links?.self?.href);
    if (status?._type !== 'Status' || !Number.isSafeInteger(status.id) ||
        href !== '/api/v3/statuses/' + status.id || !statusPath.test(href) ||
        typeof status.isClosed !== 'boolean' || statusesByPath.has(href)) return workPackages;
    statusesByPath.set(href, status);
  }
  return workPackages.map(workPackage => {
    const links = workPackage?._links;
    const href = resourcePath(links?.status?.href);
    const status = statusesByPath.get(href);
    if (!status) return workPackage;
    const title = needsName(workPackage) && valid(status.name) ? status.name : undefined;
    const statusMetadata = includeStatusMetadata && openProjectDurations.openProjectStatusMetadata(status);
    const statusLink = title !== undefined || href !== links.status.href;
    if (!includeCompletion && !statusLink && !statusMetadata) return workPackage;
    return {
      ...workPackage,
      ...(statusLink ? { _links: { ...links, status: { ...links.status, href, ...(title === undefined ? {} : { title }) } } } : {}),
      ...(statusMetadata ? { statusMetadata } : {}),
      ...(includeCompletion ? { openProjectStatusClosed: status.isClosed } : {}),
    };
  });
}

function relationWorkPackageId(link, servicePath, base) {
  const href = link?.href;
  const path = base ? openProjectResourcePath(href, base) : openProjectApiPath(href, servicePath);
  return /^\/api\/v3\/work_packages\/([1-9]\d*)\/?$/.exec(path)?.[1];
}

function validOpenProjectRelationIdentity(relation, servicePath, base) {
  if (relation?._type !== undefined && relation._type !== 'Relation') return false;
  const href = relation?._links?.self?.href;
  if (href === undefined) return true;
  const path = base ? openProjectResourcePath(href, base) : openProjectApiPath(href, servicePath);
  return Number.isSafeInteger(relation.id) && relation.id > 0 && path === `/api/v3/relations/${relation.id}`;
}

function normalizeRelationLinks(relation, from, to) {
  return { ...relation, _links: {
    ...relation._links,
    from: { ...relation._links.from, href: '/api/v3/work_packages/' + from },
    to: { ...relation._links.to, href: '/api/v3/work_packages/' + to },
  } };
}

function normalizeEmbeddedRelations(workPackage, servicePath, base) {
  const collection = workPackage._embedded?.relations;
  const rows = openProjectDurations.openProjectRelationRows(collection);
  if (!rows) return workPackage;
  const id = String(workPackage.id);
  const normalized = rows.flatMap(relation => {
    const from = relationWorkPackageId(relation?._links?.from, servicePath, base);
    const to = relationWorkPackageId(relation?._links?.to, servicePath, base);
    return from && to && (from === id || to === id) && validOpenProjectRelationIdentity(relation, servicePath, base)
      ? [normalizeRelationLinks(relation, from, to)] : [];
  });
  const relations = Array.isArray(collection) ? normalized
    : Array.isArray(collection.elements) ? { ...collection, elements: normalized }
      : { ...collection, _embedded: { ...collection._embedded, elements: normalized } };
  return { ...workPackage, _embedded: { ...workPackage._embedded, relations,
    ...(normalized.length !== rows.length ? { relationsUnavailable: true } : {}) } };
}

export async function readOpenProjectRelations(get, workPackages, { optional = false, servicePath = '', base } = {}) {
  const relationsById = new Map();
  const incomplete = new Set();
  for (const workPackage of workPackages) {
    const id = String(workPackage?.id);
    if (!/^[1-9]\d*$/.test(id) || relationsById.has(id)) throw new Error('Invalid OpenProject work package ID');
    relationsById.set(id, []);
  }
  const ids = [...relationsById.keys()];
  for (let index = 0; index < ids.length; index += PAGE_SIZE) {
    // The work-package-specific GET redirects here on newer OpenProject versions.
    const values = ids.slice(index, index + PAGE_SIZE);
    const batch = new Set(values);
    const filters = [{ from: { operator: '=', values } }];
    let relations;
    try {
      relations = await (optional ? optionalCollection : collection)(get, '/api/v3/relations', filters);
    } catch (error) {
      if (!optional || !(error instanceof InvalidOpenProjectCollection)) throw error;
    }
    if (relations === undefined) {
      values.forEach(id => relationsById.delete(id));
      continue;
    }
    for (const relation of relations) {
      const from = relationWorkPackageId(relation._links?.from, servicePath, base);
      const to = relationWorkPackageId(relation._links?.to, servicePath, base);
      if (!batch.has(from) || !to || typeof relation.type !== 'string' ||
          !validOpenProjectRelationIdentity(relation, servicePath, base)) {
        if (!optional) throw new Error('Invalid OpenProject work package relation');
        if (batch.has(from)) incomplete.add(from);
        else values.forEach(id => incomplete.add(id));
        continue;
      }
      relationsById.get(from).push(normalizeRelationLinks(relation, from, to));
    }
  }
  return workPackages.map(workPackage => {
    const relations = relationsById.get(String(workPackage.id));
    const embedded = { ...workPackage._embedded };
    if (relations) embedded.relations = relations;
    if (!relations || incomplete.has(String(workPackage.id))) embedded.relationsUnavailable = true;
    else delete embedded.relationsUnavailable;
    return { ...workPackage, _embedded: embedded };
  });
}

export async function readOpenProjectPlanningCatalog(get, projectId, fields, servicePath = '', base,
  { allowIncomplete = false } = {}) {
  if (!/^[1-9]\d*$/.test(projectId)) throw new Error('Invalid OpenProject catalog project ID');
  const handleInvalidCatalog = error => {
    if (!allowIncomplete || !(error instanceof InvalidOpenProjectCollection)) throw error;
    return undefined;
  };
  const [sprints, versions] = await Promise.all([
    fields.includes('sprint')
      ? readOpenProjectAssignableSprints(get, projectId, servicePath, base).catch(handleInvalidCatalog)
      : [],
    fields.includes('releases') ? optionalCollection(get, `/api/v3/projects/${projectId}/versions`, [],
      `/api/v3/workspaces/${projectId}/versions`).catch(handleInvalidCatalog) : [],
  ]);
  return {
    sprints: sprints || [],
    versions: versions || [],
    unavailable: [sprints === undefined ? 'sprints' : null, versions === undefined ? 'versions' : null].filter(Boolean),
  };
}

export async function readOpenProjectAssignableSprints(get, projectId, servicePath = '', base) {
  if (!/^[1-9]\d{0,15}$/.test(projectId)) throw new Error('Invalid OpenProject sprint project ID');
  const resourcePath = href => base ? openProjectResourcePath(href, base) : openProjectApiPath(href, servicePath);
  const normalize = rows => {
    if (!rows || rows.some(row => {
      const self = row?._links?.self?.href;
      return self !== undefined && resourcePath(self) !== `/api/v3/sprints/${row.id}`;
    })) return undefined;
    return normalizeOpenProjectApiRecordLinks(rows, servicePath, resourcePath);
  };
  let receivedPage = false;
  try {
    const rows = await collection(get, `/api/v3/projects/${projectId}/sprints`, [], () => { receivedPage = true; });
    return normalize(rows);
  } catch (error) {
    if (error.status === 403) return undefined;
    if (receivedPage || ![404, 410].includes(error.status)) throw error;
  }
  // Older instances list sprints by their defining project only.
  const rows = await optionalCollection(get, '/api/v3/sprints', [{ definingWorkspace: { operator: '=', values: [projectId] } }]);
  const workspaces = [`/api/v3/projects/${projectId}`, `/api/v3/workspaces/${projectId}`];
  return normalize(rows)?.filter(sprint => {
    const href = resourcePath(sprint._links?.definingWorkspace?.href);
    return typeof href === 'string' && workspaces.includes(href.replace(/\/$/, ''));
  });
}

export async function readOpenProjectPlanning(get, workPackages, kind, { onlyUntitled = false, base } = {}) {
  const matches = (record, id) => matchesOpenProjectPlanningResource(record, id, kind) &&
    (!base || record._links?.self === undefined ||
      openProjectResourcePath(record._links.self?.href, base) === `/api/v3/${kind}s/${id}`);
  const records = new Map();
  const fallbackVersions = new Map();
  for (const item of workPackages) {
    const links = kind === 'version' ? openProjectVersionLinks(item) || [] : [item._links?.[kind]];
    const embedded = kind === 'version' ? openProjectEmbeddedVersions(item) : [item._embedded?.[kind]];
    const observed = kind === 'version' ? openProjectEmbeddedObservedVersions(item) : [];
    for (const link of links) {
      if (onlyUntitled && typeof link?.title === 'string' && link.title.trim()) continue;
      const id = openProjectPlanningAssignmentId(item, link, kind);
      if (!id || records.get(id)) continue;
      const observedVersion = observed.find(record =>
        matches(record, id) && typeof record.name === 'string' && record.name.trim());
      if (observedVersion) fallbackVersions.set(id, observedVersion);
      const embeddedRecord = embedded.find(record => matches(record, id) &&
        (!onlyUntitled || (typeof record.name === 'string' && record.name.trim())));
      records.set(id, embeddedRecord || (onlyUntitled && observedVersion) || null);
    }
  }
  const missing = [...records].filter(([, record]) => !record).map(([id]) => id);
  for (let index = 0; index < missing.length; index += 4) {
    await Promise.all(missing.slice(index, index + 4).map(async id => {
      try {
        const record = await get(`/api/v3/${kind}s/${id}`);
        if (!matches(record, id)) throw new Error('Invalid OpenProject planning resource');
        records.set(id, record);
      } catch (error) {
        if (![403, 404].includes(error.status)) throw error;
        if (fallbackVersions.has(id)) records.set(id, fallbackVersions.get(id));
      }
    }));
  }
  return [...records.values()].filter(Boolean);
}

export async function list(credentials, request) {
  const projects = await collection(reader(credentials, request), '/api/v3/projects', [], undefined, undefined, '/api/v3/workspaces');
  // The workspace collection can also contain portfolios and programs.
  return projects.filter(project => !project._type || project._type === 'Project')
    .map(project => ({ id: String(project.id), name: project.name || String(project.id) }));
}

export async function listSyncStatuses(credentials, projectId, request) {
  if (!/^[A-Za-z0-9_-]{1,100}$/.test(projectId)) throw new Error('Choose an OpenProject project.');
  const get = reader(credentials, request);
  const project = await readOpenProjectProject(get, projectId, credentials.url);
  if (!project || (String(project.id) !== projectId && project.identifier !== projectId)) {
    throw new Error('Invalid OpenProject project');
  }
  const servicePath = new URL(credentials.url).pathname.replace(/\/+$/, '');
  const catalog = openProjectWorkspaceResourceChoices(await get('/api/v3/statuses'), 'Status', 'statuses', servicePath, credentials.url);
  if (!catalog || catalog.some(row => typeof row.name !== 'string' || !row.name.trim())) {
    throw new Error('Invalid OpenProject status catalog');
  }
  return catalog.map(({ id, name }) => ({ id: String(id), name }));
}

export async function listSyncSavedFilters(credentials, projectId, request) {
  if (!/^[A-Za-z0-9_-]{1,100}$/.test(projectId)) throw new Error('Choose an OpenProject project.');
  const get = reader(credentials, request);
  const project = await readOpenProjectProject(get, projectId, credentials.url);
  if (String(project.id) !== projectId && project.identifier !== projectId) {
    throw new Error('Invalid OpenProject project');
  }
  const filters = [{ project_id: { operator: '=', values: [String(project.id)] } }];
  const queries = await collection(get, '/api/v3/queries', filters);
  return queries.filter(query => {
    const owner = openProjectQueryWorkspaceId(query._links?.project?.href, credentials.url);
    return query._type === 'Query' && owner === String(project.id);
  }).map(({ id, name }) => {
    if (typeof name !== 'string' || !name.trim()) throw new Error('Invalid OpenProject saved query');
    return { id: String(id), name };
  });
}

export async function readOpenProjectProject(get, id, base) {
  const key = encodeURIComponent(id);
  let project;
  let workspaceEndpoint = false;
  try {
    project = await get(`/api/v3/projects/${key}`);
  } catch (error) {
    if (![404, 410].includes(error.status)) throw error;
    workspaceEndpoint = true;
    project = await get(`/api/v3/workspaces/${key}`);
  }
  const type = project?._type;
  const href = project?._links?.self?.href;
  const path = base ? openProjectResourcePath(href, base) : href;
  const idValue = project?.id;
  const projectId = typeof idValue === 'number' || typeof idValue === 'string' ? String(idValue) : '';
  const matchesKey = /^\d+$/.test(id) ? projectId === id
    : project?.identifier === id || (!workspaceEndpoint && project?.identifier === undefined);
  if (!/^[1-9]\d{0,15}$/.test(projectId) || !Number.isSafeInteger(Number(projectId)) ||
      ((workspaceEndpoint || type !== undefined) && type !== 'Project') || !matchesKey ||
      (href !== undefined && ![`/api/v3/projects/${projectId}`, `/api/v3/workspaces/${projectId}`].includes(path))) {
    throw new Error('Invalid OpenProject project');
  }
  return project;
}

export function openProjectSchemaPath(link) {
  // Resolve only the documented schema path on the configured instance.
  const href = link?.href;
  return typeof href === 'string' && /\/api\/v3\/work_packages\/schemas\/\d+-\d+$/.exec(href)?.[0];
}

export async function fetch(credentials, id, request, fields) {
  if (typeof id !== 'string' || !/^[1-9][0-9]{0,15}$/.test(id) || !Number.isSafeInteger(Number(id))) {
    throw new Error('Choose an OpenProject project');
  }
  const get = reader(credentials, request);
  const path = `/api/v3/projects/${id}`;
  const project = await readOpenProjectProject(get, id, credentials.url);
  if (String(project?.id) !== id || typeof project.name !== 'string') throw new Error('Invalid OpenProject project');
  const includeCustomFields = !fields?.length || fields.includes('custom-fields');
  const schemas = new Map();
  const rememberSchemas = page => {
    const embedded = page._embedded.schemas;
    const rows = Array.isArray(embedded) ? embedded : embedded?._embedded?.elements || embedded?.elements;
    if (!Array.isArray(rows)) return;
    for (const schema of rows) {
      const path = openProjectSchemaPath(schema?._links?.self);
      if (path && matchesOpenProjectSchema(schema, path, credentials.url)) {
        schemas.set(path, normalizeCustomChoiceSchema(schema, servicePath, credentials.url));
      }
    }
  };
  const servicePath = new URL(credentials.url).pathname.replace(/\/+$/, '');
  const rows = await collection(get, `${path}/work_packages`, [],
    includeCustomFields ? rememberSchemas : undefined, undefined, `/api/v3/workspaces/${id}/work_packages`);
  const workPackages = rows.map(row => {
    validateOpenProjectWorkPackageIdentity(row, credentials.url);
    const workPackage = normalizeEmbeddedRelations(row, servicePath, credentials.url);
    const schema = workPackage._embedded?.schema;
    const path = openProjectSchemaPath(workPackage._links?.schema);
    if (!path || !schema || matchesOpenProjectSchema(schema, path, credentials.url)) return workPackage;
    const embedded = { ...workPackage._embedded };
    delete embedded.schema;
    return { ...workPackage, _embedded: embedded };
  });
  const pendingRelations = (!fields?.length || fields.includes('dependencies')) ? workPackages.filter(workPackage => {
    const embedded = workPackage._embedded?.relations;
    const rows = openProjectDurations.openProjectRelationRows(embedded);
    return workPackage._links?.relations?.href && (workPackage._embedded?.relationsUnavailable ||
      (!Array.isArray(embedded) && (rows === undefined || embedded.total !== rows.length)));
  }) : [];
  const fetchedRelations = await readOpenProjectRelations(get, pendingRelations, { optional: true, servicePath, base: credentials.url });
  const withRelations = new Map(fetchedRelations.map(workPackage => [workPackage.id, workPackage]));
  const details = await readOpenProjectWorkPackageDetails(get,
    workPackages.map(workPackage => withRelations.get(workPackage.id) || workPackage), fields,
    { servicePath, base: credentials.url });
  const linkFields = ['status', 'type'];
  const includeLabels = !fields?.length || fields.includes('labels');
  const planning = !fields?.length || fields.includes('scrum');
  if (includeLabels || includeCustomFields) linkFields.push('labels');
  if (includeLabels || includeCustomFields) linkFields.push('categories', 'category', 'priority');
  if (includeLabels || includeCustomFields) linkFields.push('observedInVersions');
  if (includeCustomFields) {
    linkFields.push('budget', 'projectPhaseDefinition', 'project');
    if (!planning && !includeLabels) linkFields.push('targetVersions', 'version');
  }
  if (!fields?.length || fields.includes('people')) linkFields.push('assignee', 'responsible', 'author', 'reporter');
  else if (includeCustomFields) linkFields.push('author');
  if (includeLabels || includeCustomFields) linkFields.push('projectPhase');
  const withLinkTitles = await readOpenProjectLinkTitles(get, details, linkFields, { servicePath, base: credentials.url });
  const elements = await readOpenProjectCompletion(get, withLinkTitles, {
    servicePath, base: credentials.url,
    includeCompletion: !fields?.length || fields.includes('dates'),
    includeStatusMetadata: includeCustomFields,
  });
  const { _embedded: hierarchyEmbedded, ...hierarchyWarnings } = includeCustomFields
    ? await readOpenProjectHierarchyMetadata(get, id, elements, schemas, servicePath, credentials.url) : {};
  let timeEntries, timeEntriesUnavailable, timeEntriesSkipped;
  if (!fields?.length || fields.includes('dates')) {
    try {
      const entries = await readOpenProjectTimeEntries(get, id, undefined, credentials.url, skipped => {
        timeEntriesSkipped = skipped;
      });
      const workPackageIds = new Set(elements.map(row => String(row.id)));
      timeEntries = entries.filter(row => workPackageIds.has(timeEntryWorkPackageId(row, credentials.url)));
      if (timeEntries.length !== entries.length) {
        timeEntriesSkipped = (timeEntriesSkipped || 0) + entries.length - timeEntries.length;
      }
    } catch (error) {
      if (![403, 404].includes(error.status) && !(error instanceof InvalidOpenProjectCollection)) throw error;
      timeEntriesUnavailable = true;
    }
  }
  const [versions, sprints, catalog] = await Promise.all([
    planning || includeLabels ? readOpenProjectPlanning(get, elements, 'version', { onlyUntitled: !planning, base: credentials.url }) : [],
    planning ? readOpenProjectPlanning(get, elements, 'sprint', { base: credentials.url }) : [],
    planning ? readOpenProjectPlanningCatalog(get, id, ['sprint', 'releases'], servicePath, credentials.url,
      { allowIncomplete: true }) : {},
  ]);
  const mergeCatalog = (linked, records = []) => [...new Map([...linked, ...records]
    .map(record => [String(record.id), record])).values()];
  const allVersions = mergeCatalog(versions, catalog.versions);
  const allSprints = mergeCatalog(sprints, catalog.sprints);
  return { _links: { self: { title: project.name } },
    ...((!fields?.length || fields.includes('description')) && typeof project.description?.raw === 'string'
      ? { description: { raw: project.description.raw } } : {}),
    ...(timeEntriesUnavailable ? { timeEntriesUnavailable } : {}),
    ...(timeEntriesSkipped ? { timeEntriesSkipped } : {}),
    ...hierarchyWarnings,
    ...(catalog.unavailable?.length ? { planningCatalogUnavailable: catalog.unavailable } : {}), _embedded: {
    elements, ...hierarchyEmbedded,
    ...(timeEntries ? { timeEntries } : {}),
    ...(allVersions.length ? { versions: allVersions } : {}),
    ...(allSprints.length ? { sprints: allSprints } : {}),
  } };
}
