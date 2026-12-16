import { distinctTaskListTitles } from '../taskListTitles.js';

const projectFields = 'id,name,shortName';
const stateFields = 'customFields($type,name,projectCustomField(id),value(id,name))';
const issueFields = 'id,idReadable,summary,description,created,resolved,commentsCount,tags(name),' + stateFields;
const commentFields = 'id,text,author(name,login),created,deleted,visibility($type)';
const maxCommentRequests = 2000;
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

function issueStates(issue) {
  return (Array.isArray(issue.customFields) ? issue.customFields : [])
    .filter(field => field?.$type === 'StateIssueCustomField');
}

function stateTarget(field) {
  const fieldId = field.projectCustomField?.id;
  if (!validId(fieldId)) return undefined;
  if (field.value === null) return fieldId + '/~';
  return validId(field.value?.id) ? fieldId + '/' + field.value.id : undefined;
}

export async function listSyncYouTrackStates(credentials, projectId, request) {
  if (!validId(projectId)) throw new Error('Choose a YouTrack project by its database ID.');
  const issues = await readCollection(client(credentials, request), '/admin/projects/' + projectId + '/issues',
    'id,' + stateFields, () => true);
  const choices = new Map();
  for (const issue of issues) {
    for (const field of issueStates(issue)) {
      const target = stateTarget(field);
      const fieldName = typeof field.name === 'string' ? field.name.trim() : '';
      const stateName = field.value === null ? '∅' : typeof field.value?.name === 'string' ? field.value.name.trim() : '';
      if (!target || !fieldName || !stateName) continue;
      choices.set(projectId + '/' + target, fieldName + ' · ' + stateName);
    }
  }
  const counts = new Map();
  for (const name of choices.values()) counts.set(name, (counts.get(name) || 0) + 1);
  return [...choices].map(([id, name]) => ({
    id, name: counts.get(name) > 1 ? name + ' (' + id.slice(projectId.length + 1) + ')' : name,
  }));
}

async function fetchProject(credentials, id, request, includeComments, target) {
  if (!validId(id)) throw new Error('Choose a YouTrack project by its database ID.');
  const get = client(credentials, request);
  const path = '/admin/projects/' + id;
  const project = await get(path, { fields: projectFields });
  if (project?.id !== id || !validProject(project)) throw new Error('YouTrack did not confirm the project.');
  const allIssues = await readCollection(get, path + '/issues', issueFields, validIssue);
  const fieldId = target?.split('/')[0];
  const issues = fieldId ? allIssues.filter(issue => {
    const fields = issueStates(issue).filter(field => field.projectCustomField?.id === fieldId);
    if (fields.length > 1) throw new Error('YouTrack returned a repeated workflow field for an issue.');
    return fields.length === 1 && stateTarget(fields[0]) === target;
  }) : allIssues;
  let requests = 0;
  const getComments = (...args) => {
    if (++requests > maxCommentRequests) {
      throw new Error('YouTrack comment request limit reached. Import or sync without comments for this project.');
    }
    return get(...args);
  };
  for (const issue of issues) {
    delete issue.comments;
    if (!includeComments || issue.commentsCount === 0) continue;
    const comments = await readCollection(getComments, '/issues/' + issue.id + '/comments', commentFields,
      comment => comment.text == null || typeof comment.text === 'string');
    issue.comments = comments.filter(copyableComment);
  }
  return { project, issues };
}

export function fetch(credentials, id, request, fields) {
  return fetchProject(credentials, id, request, !fields?.length || fields.includes('comments'));
}

export async function fetchForSync(credentials, id, request, fields) {
  if (typeof id !== 'string') throw new Error('Choose a YouTrack project or workflow state by its database IDs.');
  const [projectId, fieldId, valueId, ...extra] = id.split('/');
  if (extra.length || (fieldId !== undefined && (!validId(fieldId) || !(validId(valueId) || valueId === '~')))) {
    throw new Error('Choose a YouTrack project or workflow state by its database IDs.');
  }
  return fetchProject(credentials, projectId, request, fields?.includes('comments'),
    fieldId === undefined ? undefined : fieldId + '/' + valueId);
}

// A WeKan card cannot preserve YouTrack's per-comment access rules.
const copyableComment = comment => validId(comment?.id) && comment.deleted === false &&
  comment.visibility?.$type === 'UnlimitedVisibility' && typeof comment.text === 'string' && comment.text.trim();

export function parseYouTrackApi({ project, issues }) {
  if (!validId(project?.id) || !validProject(project) || !Array.isArray(issues) ||
      issues.some(issue => !validId(issue?.id) || !validIssue(issue))) throw new Error('Invalid YouTrack import document.');
  const targets = new Map();
  const columns = issues.map(issue => {
    const fields = issueStates(issue);
    const named = fields.filter(field => typeof field.value?.name === 'string');
    const title = named.length === 1 ? named[0].value.name.trim() : '';
    const field = fields.length === 1 ? fields[0] : undefined;
    const target = field && stateTarget(field);
    if (!target || typeof field.name !== 'string' || !field.name.trim() || (!title && field.value !== null)) {
      return { title: title || 'Issues' };
    }
    targets.set(target, title || field.name.trim() + ' · ∅');
    return { target };
  });
  const titles = distinctTaskListTitles(targets);
  const unmapped = new Set(columns.filter(column => !column.target).map(column => column.title));
  const hints = new Map();
  for (const [target, title] of titles) {
    if (!unmapped.has(title)) hints.set(title, target);
  }
  const tasks = issues.map((issue, index) => {
    const column = titles.get(columns[index].target) || columns[index].title;
    const created = new Date(issue.created);
    const completed = issue.resolved === null ? false
      : Number.isSafeInteger(issue.resolved) && issue.resolved >= 0 ? true : undefined;
    const tags = Array.isArray(issue.tags) && issue.tags.every(tag => typeof tag?.name === 'string' && tag.name.trim())
      ? [...new Set(issue.tags.map(tag => tag.name.trim()))] : undefined;
    const comments = (Array.isArray(issue.comments) ? issue.comments : []).filter(copyableComment)
      .map(comment => {
        const date = new Date(comment.created);
        const author = [comment.author?.name, comment.author?.login]
          .find(value => typeof value === 'string' && value.trim());
        return { externalId: 'youtrack:' + comment.id, text: comment.text,
          ...(author ? { author } : {}),
          ...(Number.isSafeInteger(comment.created) && Number.isFinite(date.getTime()) ? { date: date.toISOString() } : {}) };
      });
    return {
      ref: issue.id, externalId: issue.id, title: issue.summary.trim(),
      ...(Object.hasOwn(issue, 'description') ? { description: issue.description || '' } : {}),
      column_name: column || 'Issues', swimlane_name: 'Default',
      ...(completed === undefined ? {} : { dueComplete: completed, due_complete: completed }),
      ...(Number.isSafeInteger(issue.created) && Number.isFinite(created.getTime()) ? { date_creation: created.toISOString() } : {}),
      ...(comments.length ? { comments } : {}),
      ...(tags ? { tags, youtrackLabels: tags } : {}),
    };
  });
  return { board: { name: project.name.trim() }, tasks, importStatusIds: Object.fromEntries(hints), swimlanes: [{ name: 'Default' }],
    columns: [...new Set(tasks.map(task => task.column_name))].map(title => ({ title })) };
}
