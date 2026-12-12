const projectFields = 'id,name,shortName';
const issueFields = 'id,idReadable,summary,description,created,resolved,tags(name),customFields($type,value(name))';
const pageSize = 100;
const pageLimit = 200;
const validId = id => typeof id === 'string' && /^\d{1,15}-\d{1,15}$/.test(id);

function client({ url, token }, request) {
  const installation = new URL(url);
  if (!['http:', 'https:'].includes(installation.protocol) || installation.username || installation.password ||
      installation.search || installation.hash || typeof token !== 'string' || !token.trim()) {
    throw new Error('Provide a YouTrack installation URL and permanent token.');
  }
  const base = installation.href.replace(/\/+$/, '').replace(/\/api$/, '') + '/api';
  const headers = { Authorization: 'Bearer ' + token.trim(), Accept: 'application/json' };
  return (path, params) => request(base + path + '?' + new URLSearchParams(params), { method: 'GET', headers });
}

async function readCollection(get, path, fields, validRecord) {
  const records = new Map();
  for (let page = 0; page < pageLimit; page += 1) {
    const rows = await get(path, { fields, $top: pageSize, $skip: records.size });
    if (!Array.isArray(rows) || rows.length > pageSize) throw new Error('Invalid YouTrack collection response.');
    if (!rows.length) return [...records.values()];
    for (const row of rows) {
      if (!validId(row?.id) || records.has(row.id) || !validRecord(row)) {
        throw new Error('Invalid or repeated YouTrack record.');
      }
      records.set(row.id, row);
    }
  }
  throw new Error('YouTrack pagination did not finish.');
}

const validProject = project => typeof project.name === 'string' && project.name.trim();
const validIssue = issue => typeof issue.summary === 'string' && issue.summary.trim() &&
  (issue.description == null || typeof issue.description === 'string');

export async function list(credentials, request) {
  const rows = await readCollection(client(credentials, request), '/admin/projects', projectFields, validProject);
  return rows.map(({ id, name }) => ({ id, name: name.trim() }));
}

export async function fetch(credentials, id, request) {
  if (!validId(id)) throw new Error('Choose a YouTrack project by its database ID.');
  const get = client(credentials, request);
  const path = '/admin/projects/' + id;
  const project = await get(path, { fields: projectFields });
  if (project?.id !== id || !validProject(project)) throw new Error('YouTrack did not confirm the project.');
  const issues = await readCollection(get, path + '/issues', issueFields, validIssue);
  return { project, issues };
}

export function parseYouTrackApi({ project, issues }) {
  if (!validId(project?.id) || !validProject(project) || !Array.isArray(issues) ||
      issues.some(issue => !validId(issue?.id) || !validIssue(issue))) throw new Error('Invalid YouTrack import document.');
  const tasks = issues.map(issue => {
    const states = (Array.isArray(issue.customFields) ? issue.customFields : [])
      .filter(field => field?.$type === 'StateIssueCustomField' && typeof field.value?.name === 'string');
    const column = states.length === 1 ? states[0].value.name.trim() : '';
    const created = new Date(issue.created);
    const completed = issue.resolved === null ? false
      : Number.isSafeInteger(issue.resolved) && issue.resolved >= 0 ? true : undefined;
    const tags = Array.isArray(issue.tags) && issue.tags.every(tag => typeof tag?.name === 'string' && tag.name.trim())
      ? [...new Set(issue.tags.map(tag => tag.name.trim()))] : undefined;
    return {
      ref: issue.id, externalId: issue.id, title: issue.summary.trim(),
      ...(Object.hasOwn(issue, 'description') ? { description: issue.description || '' } : {}),
      column_name: column || 'Issues', swimlane_name: 'Default',
      ...(completed === undefined ? {} : { dueComplete: completed, due_complete: completed }),
      ...(Number.isSafeInteger(issue.created) && Number.isFinite(created.getTime()) ? { date_creation: created.toISOString() } : {}),
      ...(tags ? { tags, youtrackLabels: tags } : {}),
    };
  });
  return { board: { name: project.name.trim() }, tasks, swimlanes: [{ name: 'Default' }],
    columns: [...new Set(tasks.map(task => task.column_name))].map(title => ({ title })) };
}
