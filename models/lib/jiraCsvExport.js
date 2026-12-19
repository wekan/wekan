import { jiraDescriptionWithLinks, jiraRemoteLinkRecord } from './jiraRemoteLinks.js';

const list = value => Array.isArray(value) ? value : [];
const name = value => value?.displayName || value?.name || value?.accountId || '';
const text = value => value === undefined || value === null ? ''
  : typeof value === 'object' ? JSON.stringify(value) : String(value);

function cell(value) {
  let valueText = text(value);
  if (/^(?:[\t\r\n]|[ \t\r\n]*[=+\-@])/.test(valueText)) valueText = `'${valueText}`;
  return /[",\r\n]/.test(valueText) ? `"${valueText.replace(/"/g, '""')}"` : valueText;
}

function commentCell(comment) {
  const date = text(comment.created);
  const author = name(comment.author);
  if (date.includes(';') || author.includes(';')) {
    throw new Error('Jira CSV cannot represent a semicolon in a comment date or author.');
  }
  return `${date};${author};${text(comment.body)};;;`;
}

// A Jira issue-navigator view, not a backup. Its columns reflect the
// selected WeKan fields; attachment bytes and board structure are not CSV.
export function formatJiraCsv(document, excel = false) {
  const issues = list(document?.issues);
  const customKeys = [...new Set(issues.flatMap(issue => Object.keys(issue.fields || {})
    .filter(key => /^customfield_\d+$/.test(key))))];
  const max = fn => issues.reduce((count, issue) => Math.max(count, fn(issue).length), 0);
  const labels = issue => list(issue.fields?.labels);
  const comments = issue => list(issue.fields?.comment?.comments);
  const components = issue => list(issue.fields?.components).map(value => value.name);
  const fixes = issue => list(issue.fields?.fixVersions).map(value => value.name);
  const affected = issue => list(issue.fields?.versions).map(value => value.name);
  const fixed = ['Summary', 'Issue key', 'Issue id', 'Issue Type', 'Status',
    'Project key', 'Project name', 'Priority', 'Resolution', 'Assignee',
    'Reporter', 'Creator', 'Description', 'Environment', 'Created', 'Updated',
    'Due Date', 'Votes'];
  const labelCount = max(labels);
  const commentCount = max(comments);
  const componentCount = max(components);
  const fixCount = max(fixes);
  const affectedCount = max(affected);
  const header = [...fixed, ...Array(labelCount).fill('Labels'),
    ...Array(componentCount).fill('Component/s'),
    ...Array(fixCount).fill('Fix Version/s'),
    ...Array(affectedCount).fill('Affects Version/s'),
    ...Array(commentCount).fill('Comment'),
    ...customKeys.map(key => `Custom field (${document.names?.[key] || key})`)];
  const lines = [header];
  for (const [index, issue] of issues.entries()) {
    const fields = issue.fields || {};
    const links = list(issue.remotelinks)
      .map(link => jiraRemoteLinkRecord(link.object, link.relationship)).filter(Boolean);
    const issueLabels = labels(issue);
    const issueComments = comments(issue);
    const issueComponents = components(issue);
    const issueFixes = fixes(issue);
    const issueAffected = affected(issue);
    lines.push([fields.summary, issue.key, issue.id || String(index + 1),
      fields.issuetype?.name, fields.status?.name, fields.project?.key,
      fields.project?.name || document.board?.name, fields.priority?.name,
      fields.resolution?.name, name(fields.assignee), name(fields.reporter),
      name(fields.creator), jiraDescriptionWithLinks(fields.description, links),
      fields.environment, fields.created, fields.updated, fields.duedate,
      fields.votes?.votes,
      ...Array.from({ length: labelCount }, (_, i) => issueLabels[i] || ''),
      ...Array.from({ length: componentCount }, (_, i) => issueComponents[i] || ''),
      ...Array.from({ length: fixCount }, (_, i) => issueFixes[i] || ''),
      ...Array.from({ length: affectedCount }, (_, i) => issueAffected[i] || ''),
      ...Array.from({ length: commentCount }, (_, i) => issueComments[i] ? commentCell(issueComments[i]) : ''),
      ...customKeys.map(key => fields[key])]);
  }
  return `${excel ? '\uFEFF' : ''}${lines.map(row => row.map(cell).join(',')).join('\r\n')}\r\n`;
}
