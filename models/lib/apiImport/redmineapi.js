import { assigneeEmailSnapshots } from '../notionSyncMembers.js';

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

// The journal's old and new values describe changes that already happened
// in Redmine. Keep them as source text with the note, author and timestamp.
function journalComment(journal) {
  if (journal?.private_notes !== false) return null;
  const note = typeof journal.notes === 'string' ? journal.notes.trim() : '';
  const details = Array.isArray(journal.details) ? journal.details : [];
  const value = raw => JSON.stringify(raw ?? null);
  const changes = details
    .filter(detail => typeof detail?.property === 'string' && typeof detail.name === 'string')
    .map(detail => `    ${value(detail.property)} ${value(detail.name)}: ${value(detail.old_value)} → ${value(detail.new_value)}`);
  const history = changes.length ? ['Redmine journal', '', ...changes].join('\n') : '';
  const text = [note, history].filter(Boolean).join('\n\n');
  return text ? { text, author: journal.user?.name, date: journal.created_on } : null;
}

async function readComments(credentials, request, issues, projectId, forSync) {
  const concurrency = 6;
  for (let offset = 0; offset < issues.length; offset += concurrency) {
    await Promise.all(issues.slice(offset, offset + concurrency).map(async issue => {
      const detail = (await get(credentials, request, `issues/${issue.id}`, { include: 'journals' }))?.issue;
      if (String(detail?.id) !== String(issue.id) || String(detail.project?.id) !== String(projectId) ||
          !Array.isArray(detail.journals)) {
        throw new Error('Redmine did not return the selected issue journals');
      }
      if (!forSync) {
        issue.comments = detail.journals.map(journalComment).filter(Boolean);
        return;
      }
      const ids = new Set();
      issue.comments = detail.journals.flatMap(journal => {
        const text = typeof journal?.notes === 'string' ? journal.notes.trim() : '';
        if (journal?.private_notes !== false || !text) return [];
        const id = String(journal.id ?? '');
        if (!validId(id) || ids.has(id)) throw new Error('Invalid or repeated Redmine journal ID');
        ids.add(id);
        return [{ externalId: `redmine:${id}`, text, author: journal.user?.name, date: journal.created_on }];
      });
    }));
  }
}

export async function fetch(credentials, id, request, fields, { forSync = false } = {}) {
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
  if (!fields?.length || fields.includes('comments')) await readComments(credentials, request, issues, id, forSync);
  const result = { project, issues };
  if ((!fields?.length || fields.includes('dates') || fields.includes('dueComplete')) &&
      issues.some(issue => validId(issue.status?.id))) {
    const { issue_statuses: statuses } = await get(credentials, request, 'issue_statuses').catch(error => {
      const status = error?.status;
      // The status catalog is optional. Keep the issue data and let Sync
      // retain the previous completion flag until the catalog is available.
      if ([403, 404, 408, 429].includes(status) || (status >= 500 && status < 600)) return {};
      throw error;
    }) || {};
    if (Array.isArray(statuses) && statuses.length <= 1000 &&
        statuses.every(status => validId(status?.id) && typeof status.is_closed === 'boolean') &&
        new Set(statuses.map(status => String(status.id))).size === statuses.length) {
      result.issueStatuses = statuses.map(({ id, is_closed }) => ({ id, is_closed }));
    }
  }
  return result;
}

async function readMemberSnapshots(credentials, request, issues) {
  const assignments = issues.map(issue => ({
    id: String(issue.id),
    isPrivate: issue.is_private,
    assignee: issue.assigned_to,
  }));
  const ids = [...new Set(assignments
    .filter(issue => issue.isPrivate === false && validId(issue.assignee?.id))
    .map(issue => String(issue.assignee.id)))];
  const profiles = new Map();
  const concurrency = 6;
  for (let offset = 0; offset < ids.length; offset += concurrency) {
    await Promise.all(ids.slice(offset, offset + concurrency).map(async id => {
      let user;
      try {
        user = (await get(credentials, request, `users/${id}`))?.user;
      } catch (error) {
        if (error?.status === 403 || error?.status === 404) return;
        throw error;
      }
      if (String(user?.id) === id && (user.status === undefined || String(user.status) === '1')) {
        profiles.set(id, { email: user.mail });
      }
    }));
  }
  return assigneeEmailSnapshots(assignments, 'id', issue => {
    if (issue.isPrivate === true) return [];
    if (issue.isPrivate !== false) return undefined;
    // Redmine omits assigned_to for unassigned issues in its issues list.
    if (issue.assignee == null) return [];
    return [profiles.get(String(issue.assignee?.id))];
  });
}

export async function fetchForSync(credentials, id, request, fields) {
  const dependencies = fields?.includes('dependencies');
  const data = await fetch(credentials, id, request,
    ['title', 'description', ...(dependencies ? ['dependencies'] : []),
      ...(fields?.includes('dueComplete') ? ['dueComplete'] : []),
      ...(fields?.includes('comments') ? ['comments'] : [])], { forSync: true });
  // A missing relation array must not be mistaken for an upstream deletion.
  if (dependencies && data.issues.some(issue => !Array.isArray(issue.relations) ||
    issue.relations.some(relation => !validId(relation?.issue_id) || !validId(relation?.issue_to_id) ||
      ![relation.issue_id, relation.issue_to_id].some(id => String(id) === String(issue.id)) ||
      typeof relation.relation_type !== 'string' || !relation.relation_type))) {
    throw new Error('Redmine returned incomplete issue relations');
  }
  if (fields?.includes('redminePeople')) {
    data.memberSnapshots = await readMemberSnapshots(credentials, request, data.issues);
  }
  return data;
}
