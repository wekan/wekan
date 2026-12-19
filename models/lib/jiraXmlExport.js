import MarkdownIt from 'markdown-it';
import { jiraDescriptionWithLinks, jiraRemoteLinkRecord } from './jiraRemoteLinks.js';

const markdown = new MarkdownIt({ html: false, linkify: false });
const rows = value => Array.isArray(value) ? value : [];

function xml(value) {
  const text = String(value ?? '');
  if (/[\u0000-\u0008\u000b\u000c\u000e-\u001f\ud800-\udfff\ufffe\uffff]/u.test(text)) {
    throw new Error('Jira XML cannot represent an invalid XML character.');
  }
  return text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;').replace(/'/g, '&apos;');
}

const tag = (name, value, attributes = '') => `<${name}${attributes}>${xml(value)}</${name}>`;
const named = (name, object) => object?.name ? tag(name, object.name) : '';
const person = (name, object) => {
  const username = object?.name || object?.accountId || object?.displayName;
  return username ? tag(name, object.displayName || username, ` username="${xml(username)}"`) : '';
};
const html = value => typeof value === 'string' && value ? markdown.render(value) : '';

function customValue(value) {
  if (value === null || value === undefined) return '';
  if (typeof value !== 'object') return String(value);
  if (typeof value.name === 'string') return value.name;
  if (typeof value.value === 'string') return value.value;
  return JSON.stringify(value);
}

// Jira's navigator export is a view, not its backup format. It cannot
// represent all WeKan metadata, attachment bytes, or checklist structure.
export function formatJiraIssueXml(document) {
  const issues = rows(document?.issues);
  const subtasks = new Map();
  let attachmentId = 0;
  for (const issue of issues) {
    const parent = issue.fields?.parent?.key;
    if (parent) {
      if (!subtasks.has(parent)) subtasks.set(parent, []);
      subtasks.get(parent).push(issue.key);
    }
  }
  const items = issues.map(issue => {
    const fields = issue.fields || {};
    const remoteLinks = rows(issue.remotelinks)
      .map(link => jiraRemoteLinkRecord(link.object, link.relationship)).filter(Boolean);
    const statusCategory = fields.status?.statusCategory?.key;
    const comments = rows(fields.comment?.comments).map((comment, index) => {
      const username = comment.author?.name || comment.author?.accountId || comment.author?.displayName;
      const attrs = ` id="${index + 1}"${username ? ` author="${xml(username)}"` : ''}` +
        (comment.created ? ` created="${xml(comment.created)}"` : '');
      return tag('comment', html(comment.body), attrs);
    }).join('');
    const customs = Object.keys(fields).filter(key => /^customfield_\d+$/.test(key)).map(key => {
      const value = fields[key];
      const values = (Array.isArray(value) ? value : [value]).map(customValue)
        .filter(Boolean).map(part => tag('customfieldvalue', part)).join('');
      return `<customfield id="${xml(key)}">${tag('customfieldname', document.names?.[key] || key)}<customfieldvalues>${values}</customfieldvalues></customfield>`;
    }).join('');
    const children = (subtasks.get(issue.key) || []).map(key => tag('subtask', key)).join('');
    const attachments = rows(issue.wekanAttachments).map(file =>
      `<attachment id="${++attachmentId}" name="${xml(file.name)}"${Number.isSafeInteger(file.size) && file.size >= 0 ? ` size="${file.size}"` : ''}/>`).join('');
    return `<item>${tag('project', document.board?.name || 'WeKan', ' key="WEKAN"')}` +
      `${tag('key', issue.key)}${tag('summary', fields.summary)}` +
      `${tag('description', html(jiraDescriptionWithLinks(fields.description, remoteLinks)))}` +
      `${tag('environment', html(fields.environment))}` +
      `${named('type', fields.issuetype)}${named('priority', fields.priority)}${named('status', fields.status)}` +
      `${statusCategory ? `<statusCategory key="${xml(statusCategory)}"/>` : ''}${named('resolution', fields.resolution)}` +
      `${person('assignee', fields.assignee)}${person('reporter', fields.reporter)}` +
      `<labels>${rows(fields.labels).map(label => tag('label', label)).join('')}</labels>` +
      `${fields.created ? tag('created', fields.created) : ''}${fields.updated ? tag('updated', fields.updated) : ''}` +
      `${fields.duedate ? tag('due', fields.duedate) : ''}` +
      `${Number.isSafeInteger(fields.votes?.votes) ? tag('votes', fields.votes.votes) : ''}` +
      `${Number.isSafeInteger(fields.watches?.watchCount) ? tag('watches', fields.watches.watchCount) : ''}` +
      `<comments>${comments}</comments><attachments>${attachments}</attachments><subtasks>${children}</subtasks><customfields>${customs}</customfields></item>`;
  }).join('');
  return `<?xml version="1.0" encoding="UTF-8"?><rss version="0.92"><channel>` +
    `${tag('title', document?.board?.name || 'WeKan')}` +
    `${tag('description', 'WeKan Jira-compatible issue view; not a full Jira backup.')}` +
    `<issue start="0" end="${issues.length}" total="${issues.length}"/>${items}</channel></rss>`;
}
