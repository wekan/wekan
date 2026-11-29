const PAGE_SIZE = 100;
const MAX_PAGES = 200;

function reader(credentials, request) {
  const headers = {
    Authorization: `Basic ${Buffer.from(`apikey:${credentials.token}`).toString('base64')}`,
    Accept: 'application/hal+json',
  };
  return path => request(credentials.url + path, { method: 'GET', headers });
}

async function collection(get, path, filters = [], onPage) {
  const elements = [];
  const seen = new Set();
  let total;
  for (let offset = 1; offset <= MAX_PAGES; offset += 1) {
    const query = new URLSearchParams({ offset, pageSize: PAGE_SIZE, filters: JSON.stringify(filters) });
    const page = await get(`${path}?${query}`);
    const rows = page?._embedded?.elements;
    if (!Array.isArray(rows) || !Number.isSafeInteger(page.total) || page.total < 0 ||
        page.total > PAGE_SIZE * MAX_PAGES || (total !== undefined && total !== page.total)) {
      throw new Error('Invalid OpenProject collection');
    }
    total = page.total;
    if (onPage) onPage(page);
    for (const row of rows) {
      if (!Number.isSafeInteger(row?.id) || row.id < 1 || seen.has(row.id)) {
        throw new Error('Invalid or repeated OpenProject item');
      }
      seen.add(row.id);
      elements.push(row);
    }
    if (elements.length === total) return elements;
    if (!rows.length || elements.length > total) throw new Error('Incomplete OpenProject collection');
  }
  throw new Error('OpenProject pagination did not finish');
}

async function optionalCollection(get, path, filters) {
  try {
    return await collection(get, path, filters);
  } catch (error) {
    if (![403, 404].includes(error.status)) throw error;
    return undefined;
  }
}

async function readWorkPackageDetails(get, workPackage, fields) {
  const path = `/api/v3/work_packages/${workPackage.id}`;
  const embedded = { ...workPackage._embedded };
  for (const [field, key] of [
    ['comments', 'activities'], ['attachments', 'attachments'],
    ['dependencies', 'relations'], ['people', 'watchers'],
  ]) {
    if (fields?.length && !fields.includes(field)) continue;
    const initial = embedded[key];
    if ((key === 'relations' || key === 'watchers') && !workPackage._links?.[key]?.href) continue;
    if (Array.isArray(initial) || (Array.isArray(initial?.elements) && initial.total === initial.elements.length)) continue;
    const rows = await optionalCollection(get, `${path}/${key}`);
    if (rows) embedded[key] = rows;
  }
  return { ...workPackage, _embedded: embedded };
}

export async function list(credentials, request) {
  const projects = await collection(reader(credentials, request), '/api/v3/projects');
  return projects.map(project => ({ id: String(project.id), name: project.name || String(project.id) }));
}

function schemaPath(link) {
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
  const project = await get(path);
  if (String(project?.id) !== id || typeof project.name !== 'string') throw new Error('Invalid OpenProject project');
  const includeCustomFields = !fields?.length || fields.includes('custom-fields');
  const schemas = new Map();
  const rememberSchemas = page => {
    const embedded = page._embedded.schemas;
    const rows = Array.isArray(embedded) ? embedded : embedded?._embedded?.elements || embedded?.elements;
    if (!Array.isArray(rows)) return;
    for (const schema of rows) {
      const path = schemaPath(schema?._links?.self);
      if (path) schemas.set(path, schema);
    }
  };
  const workPackages = await collection(get, `${path}/work_packages`, [], includeCustomFields ? rememberSchemas : undefined);
  if (includeCustomFields) {
    for (const workPackage of workPackages) {
      const path = schemaPath(workPackage._links?.schema);
      if (!path || schemas.has(path)) continue;
      if (workPackage._embedded?.schema) {
        schemas.set(path, workPackage._embedded.schema);
        continue;
      }
      try {
        schemas.set(path, await get(path));
      } catch (error) {
        if (![403, 404].includes(error.status)) throw error;
        schemas.set(path, null);
      }
    }
  }
  const elements = [];
  for (let at = 0; at < workPackages.length; at += 4) {
    elements.push(...await Promise.all(workPackages.slice(at, at + 4)
      .map(workPackage => readWorkPackageDetails(get, workPackage, fields))));
  }
  const timeEntries = (!fields?.length || fields.includes('dates')) && await optionalCollection(get, '/api/v3/time_entries', [
    { project_id: { operator: '=', values: [id] } },
    { entity_type: { operator: '=', values: ['WorkPackage'] } },
  ]);
  return { _links: { self: { title: project.name } }, _embedded: { elements, ...(schemas.size ? { schemas: [...schemas.values()].filter(Boolean) } : {}), ...(timeEntries ? { timeEntries } : {}) } };
}
