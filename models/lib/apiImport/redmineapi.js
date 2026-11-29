const PAGE_SIZE = 100;
const MAX_RECORDS = 20000;
const validId = id => /^[1-9]\d{0,14}$/.test(String(id ?? ''));

function get({ url, token }, request, path, query = {}) {
  return request(`${url}/${path}.json?${new URLSearchParams(query)}`, {
    headers: { 'X-Redmine-API-Key': token },
  });
}

async function readPages(credentials, request, resource, filters = {}, limit = MAX_RECORDS) {
  const records = [];
  const ids = new Set();
  let total;
  do {
    const offset = records.length;
    const page = await get(credentials, request, resource, { ...filters, offset, limit: PAGE_SIZE });
    const rows = page?.[resource];
    if (!Array.isArray(rows) || page.offset !== offset ||
        !Number.isSafeInteger(page.total_count) || page.total_count < offset + rows.length ||
        page.total_count > limit || (total !== undefined && page.total_count !== total) ||
        (rows.length === 0 && offset < page.total_count)) {
      throw new Error('Redmine returned an incomplete or oversized result');
    }
    total = page.total_count;
    for (const row of rows) {
      const id = String(row?.id);
      if (!validId(id) || ids.has(id)) throw new Error('Redmine returned an invalid or repeated record ID');
      ids.add(id);
      records.push(row);
    }
  } while (records.length < total);
  return records;
}

export async function list(credentials, request) {
  const projects = await readPages(credentials, request, 'projects', {}, 1000);
  return projects.map(({ id, name }) => ({ id: String(id), name }));
}

async function readComments(credentials, request, issues, projectId) {
  const concurrency = 6;
  for (let offset = 0; offset < issues.length; offset += concurrency) {
    await Promise.all(issues.slice(offset, offset + concurrency).map(async issue => {
      const detail = (await get(credentials, request, `issues/${issue.id}`, { include: 'journals' }))?.issue;
      if (String(detail?.id) !== String(issue.id) || String(detail.project?.id) !== String(projectId) ||
          !Array.isArray(detail.journals)) {
        throw new Error('Redmine did not return the selected issue journals');
      }
      issue.comments = detail.journals
        .filter(journal => journal?.private_notes === false && typeof journal.notes === 'string' && journal.notes.trim())
        .map(journal => ({ text: journal.notes, author: journal.user?.name, date: journal.created_on }));
    }));
  }
}

export async function fetch(credentials, id, request, fields) {
  if (!validId(id)) throw new Error('Invalid Redmine project ID');
  const { project } = await get(credentials, request, `projects/${id}`) || {};
  if (String(project?.id) !== String(id) || typeof project.name !== 'string') {
    throw new Error('Redmine did not return the selected project');
  }
  const include = [
    ...(!fields?.length || fields.includes('dependencies') ? ['relations'] : []),
    ...(!fields?.length || fields.includes('attachments') ? ['attachments'] : []),
  ].join(',');
  const issues = await readPages(credentials, request, 'issues', {
    project_id: id, subproject_id: '!*', status_id: '*', sort: 'id:asc',
    ...(include ? { include } : {}),
  });
  if (issues.some(issue => String(issue.project?.id) !== String(id) || typeof issue.subject !== 'string' || !issue.subject.trim())) {
    throw new Error('Redmine returned an invalid issue or an issue outside the selected project');
  }
  if (!fields?.length || fields.includes('comments')) await readComments(credentials, request, issues, id);
  return { project, issues };
}

export function fetchForSync(credentials, id, request) {
  return fetch(credentials, id, request, ['title', 'description']);
}
