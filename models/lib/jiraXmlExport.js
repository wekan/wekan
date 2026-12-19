import MarkdownIt from 'markdown-it';
import { jiraDescriptionWithLinks, jiraRemoteLinkRecord } from './jiraRemoteLinks.js';

const markdown = new MarkdownIt({ html: false, linkify: false });
const displayMarkdown = new MarkdownIt({ html: false, linkify: false, breaks: true });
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

function rssDate(value) {
  if (!value) return '';
  const parsed = new Date(value);
  if (Number.isNaN(parsed.getTime())) throw new Error('Jira RSS cannot represent an invalid date.');
  return tag('pubDate', parsed.toUTCString());
}

function rssDescription(issue, render = html) {
  const fields = issue.fields || {};
  const links = rows(issue.remotelinks)
    .map(link => jiraRemoteLinkRecord(link.object, link.relationship)).filter(Boolean);
  const field = (name, value) => value ? `<tr><td><b>${name}:</b></td><td>${xml(value)}</td></tr>` : '';
  const personValue = person => person?.displayName || person?.name || '';
  const comments = rows(fields.comment?.comments).map((comment, index) => {
    const author = comment.author?.name || comment.author?.displayName;
    return `<tr id="comment-header-${index + 1}"><td>${author ? `<a rel="${xml(author)}">${xml(comment.author?.displayName || author)}</a>` : ''}</td></tr>` +
      `<tr id="comment-body-${index + 1}"><td>${render(comment.body)}</td></tr>`;
  }).join('');
  return `<table>${field('Status', fields.status?.name)}${field('Type', fields.issuetype?.name)}` +
    `${field('Priority', fields.priority?.name)}${field('Resolution', fields.resolution?.name)}` +
    `${field('Project', fields.project?.name)}${field('Assignee', personValue(fields.assignee))}` +
    `${field('Reporter', personValue(fields.reporter))}${field('Labels', rows(fields.labels).join(' '))}</table>` +
    `<table><tr><td id="descriptionArea">${render(jiraDescriptionWithLinks(fields.description, links))}</td></tr></table>` +
    `<table>${comments}</table>`;
}

export function formatJiraHtml(document, fullContent = false) {
  const issues = rows(document?.issues);
  const title = xml(document?.board?.name || 'WeKan');
  if (fullContent) {
    const body = issues.map(issue =>
      `<table class="tableBorder"><tr><td><h3 class="formtitle">[${xml(issue.key)}] ` +
      `<a>${xml(issue.fields?.summary || issue.key)}</a></h3></td></tr></table>${rssDescription(issue,
        value => typeof value === 'string' && value ? displayMarkdown.render(value).replace(/<br>\n/g, '<br>') : '')}`).join('');
    return `<!DOCTYPE html><html><head><meta charset="utf-8"><title>${title}</title></head><body>${body}</body></html>`;
  }
  const customKeys = [...new Set(issues.flatMap(issue => Object.keys(issue.fields || {})
    .filter(key => /^customfield_\d+$/.test(key))))];
  const columns = [
    ['issuekey', 'Key', issue => issue.key], ['summary', 'Summary', issue => issue.fields?.summary],
    ['status', 'Status', issue => issue.fields?.status?.name],
    ['issuetype', 'Issue Type', issue => issue.fields?.issuetype?.name],
    ['priority', 'Priority', issue => issue.fields?.priority?.name],
    ['resolution', 'Resolution', issue => issue.fields?.resolution?.name],
    ['description', 'Description', issue => issue.fields?.description],
    ['environment', 'Environment', issue => issue.fields?.environment],
    ['labels', 'Labels', issue => rows(issue.fields?.labels).join(', ')],
    ...customKeys.map(key => [key, document.names?.[key] || key, issue => customValue(issue.fields?.[key])]),
  ];
  const header = columns.map(([id, label]) => `<th data-id="${xml(id)}">${xml(label)}</th>`).join('');
  const body = issues.map((issue, index) =>
    `<tr rel="${index + 1}" data-issuekey="${xml(issue.key)}" class="issuerow">` +
    `${columns.map(([, , read]) => `<td>${xml(read(issue))}</td>`).join('')}</tr>`).join('');
  return `<!DOCTYPE html><html><head><meta charset="utf-8"><title>${title}</title></head><body>` +
    `<table id="issuetable"><thead><tr>${header}</tr></thead><tbody>${body}</tbody></table></body></html>`;
}

// These RSS views carry issue or comment content, not a complete board backup.
export function formatJiraRss(document, commentFeed = false, boardUrl) {
  const issues = rows(document?.issues);
  const entries = commentFeed
    ? issues.flatMap(issue => rows(issue.fields?.comment?.comments).map(comment => ({ issue, comment })))
    : issues.map(issue => ({ issue }));
  const items = entries.map(({ issue, comment }, index) => {
    const title = `${comment ? 'RE: ' : ''}[${issue.key}] ${issue.fields?.summary || ''}`;
    const body = comment ? html(comment.body) : rssDescription(issue);
    const author = comment?.author?.displayName || comment?.author?.name;
    return `<item>${tag('title', title)}${tag('description', body)}` +
      `${rssDate(comment ? comment.created : issue.fields?.updated)}` +
      `${author ? tag('author', author) : ''}` +
      `${tag('guid', `${issue.key}${comment ? `-comment-${index + 1}` : ''}`, ' isPermaLink="false"')}</item>`;
  }).join('');
  const page = commentFeed ? 'comment' : 'issue';
  return `<?xml version="1.0" encoding="UTF-8"?><rss version="2.0"><channel>` +
    `${tag('title', document?.board?.name || 'WeKan')}` +
    `${boardUrl ? tag('link', boardUrl) : ''}` +
    `${tag('description', 'WeKan Jira-compatible RSS view; not a full backup.')}` +
    `<${page} start="0" end="${entries.length}" total="${entries.length}"/>${items}</channel></rss>`;
}
