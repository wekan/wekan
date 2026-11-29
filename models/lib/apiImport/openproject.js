const PAGE_SIZE = 100;
const MAX_PAGES = 200;

function reader(credentials, request) {
  const headers = {
    Authorization: `Basic ${Buffer.from(`apikey:${credentials.token}`).toString('base64')}`,
    Accept: 'application/hal+json',
  };
  return path => request(credentials.url + path, { method: 'GET', headers });
}

async function collection(get, path, filters = []) {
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

export async function list(credentials, request) {
  const projects = await collection(reader(credentials, request), '/api/v3/projects');
  return projects.map(project => ({ id: String(project.id), name: project.name || String(project.id) }));
}

export async function fetch(credentials, id, request) {
  if (typeof id !== 'string' || !/^[1-9][0-9]{0,15}$/.test(id) || !Number.isSafeInteger(Number(id))) {
    throw new Error('Choose an OpenProject project');
  }
  const get = reader(credentials, request);
  const path = `/api/v3/projects/${id}`;
  const project = await get(path);
  if (String(project?.id) !== id || typeof project.name !== 'string') throw new Error('Invalid OpenProject project');
  const elements = await collection(get, `${path}/work_packages`);
  let timeEntries;
  try {
    timeEntries = await collection(get, '/api/v3/time_entries', [
      { project_id: { operator: '=', values: [id] } },
      { entity_type: { operator: '=', values: ['WorkPackage'] } },
    ]);
  } catch (error) {
    // Time entries can be unavailable on older servers or for this account.
    if (![403, 404].includes(error.status)) throw error;
  }
  return { _links: { self: { title: project.name } }, _embedded: { elements, ...(timeEntries ? { timeEntries } : {}) } };
}
