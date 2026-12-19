// Jira's record-level permissions cannot currently be enforced on imported
// WeKan cards, comments or time entries. Reject known restrictions before any
// destination documents are created.
export const JIRA_VISIBILITY_ERROR = 'Jira import contains restricted records or their visibility could not be verified. WeKan cannot preserve their visibility permissions; the import was not performed.';

export class JiraImportVisibilityError extends Error {
  constructor() {
    super(JIRA_VISIBILITY_ERROR);
    this.name = 'JiraImportVisibilityError';
  }
}

// Data Center can omit security for unrestricted issues. Verify those issues
// against Jira's security-level search and the same issue update snapshot.
export async function verifyJiraDataCenterIssueSecurity(get, issues, error = new JiraImportVisibilityError()) {
  const pending = issues.filter(issue => {
    if (!issue?.fields || typeof issue.fields !== 'object') throw error;
    if (Object.hasOwn(issue.fields, 'security')) {
      if (issue.fields.security !== null) throw error;
      return false;
    }
    return true;
  });
  const verified = new Set();
  for (let offset = 0; offset < pending.length; offset += 50) {
    const batch = pending.slice(offset, offset + 50);
    const byKey = new Map();
    for (const issue of batch) {
      const key = typeof issue.key === 'string' ? issue.key.toUpperCase() : '';
      const id = String(issue.id ?? '');
      const updated = issue.fields.updated;
      if (!/^[A-Z][A-Z0-9_]{0,99}-[1-9]\d{0,19}$/.test(key) ||
          !/^[1-9]\d{0,19}$/.test(id) || typeof updated !== 'string' ||
          !Number.isFinite(Date.parse(updated)) || byKey.has(key)) throw error;
      byKey.set(key, { id, updated });
    }
    const query = new URLSearchParams({
      jql: `key in (${[...byKey.keys()].join(',')}) AND level IS EMPTY`,
      startAt: '0',
      maxResults: String(batch.length),
      fields: 'updated',
    });
    const result = await get(`/rest/api/2/search?${query}`);
    if (result?.startAt !== 0 || result.total !== batch.length ||
        !Array.isArray(result.issues) || result.issues.length !== batch.length) throw error;
    for (const issue of result.issues) {
      const key = typeof issue?.key === 'string' ? issue.key.toUpperCase() : '';
      const expected = byKey.get(key);
      if (!expected || verified.has(key) || String(issue.id) !== expected.id ||
          issue.fields?.updated !== expected.updated ||
          (Object.hasOwn(issue.fields || {}, 'security') && issue.fields.security !== null)) throw error;
      verified.add(key);
    }
  }
  return issues.map(issue => typeof issue.key === 'string' && verified.has(issue.key.toUpperCase())
    ? { ...issue, fields: { ...issue.fields, security: null } } : issue);
}

export function jiraCommentHasNoKnownRestriction(comment) {
  return !!comment && comment.visibility == null &&
    (!Object.hasOwn(comment, 'jsdPublic') || comment.jsdPublic === true) &&
    (!Object.hasOwn(comment, 'public') || comment.public === true);
}

export function assertJiraImportVisibility(data) {
  const issues = Array.isArray(data) ? data : data?.issues;
  if (!Array.isArray(issues)) return;
  for (const issue of issues) {
    const fields = issue?.fields;
    if (!fields || typeof fields !== 'object') continue;
    const comments = Array.isArray(fields.comment?.comments) ? fields.comment.comments : [];
    const worklogs = Array.isArray(fields.worklog?.worklogs) ? fields.worklog.worklogs : [];
    if (fields.security != null ||
        comments.some(comment => comment && !jiraCommentHasNoKnownRestriction(comment)) ||
        worklogs.some(worklog => worklog && worklog.visibility != null)) {
      throw new JiraImportVisibilityError();
    }
  }
}
