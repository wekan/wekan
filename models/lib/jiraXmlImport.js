import { DOMParser } from '@xmldom/xmldom';
import { DomUtils, parseDocument } from 'htmlparser2';
import sax from 'sax';
import { vikunjaHtmlToText } from './vikunjaFormat.js';

const MAX_XML_CHARS = 256 * 1024 * 1024;
const elements = node => Array.from(node?.childNodes || []).filter(child => child.nodeType === 1);
const children = (node, name) => elements(node).filter(child => child.localName === name);
const child = (node, name) => children(node, name)[0];
const text = node => node?.textContent?.trim() || '';
const value = (node, name) => text(child(node, name));
const html = value => vikunjaHtmlToText(value, { checklists: false }).text;

function date(value) {
  if (!value) return undefined;
  const parsed = new Date(value);
  if (Number.isNaN(parsed.getTime())) throw new Error('Invalid date in Jira XML export.');
  return parsed.toISOString();
}

function person(node) {
  if (!node) return undefined;
  const name = node.getAttribute('username');
  const displayName = text(node);
  return name ? { name, ...(displayName ? { displayName } : {}) } : undefined;
}

function named(node) {
  const name = text(node);
  if (!name) return undefined;
  const id = node.getAttribute('id');
  return { name, ...(id ? { id } : {}) };
}

function attachmentUrl(issueLink, attachment) {
  const id = attachment.getAttribute('id');
  const filename = attachment.getAttribute('name');
  if (!/^[1-9]\d*$/.test(id) || !filename) return undefined;
  try {
    const url = new URL(issueLink);
    const match = /^(.*)\/browse\/[^/]+\/?$/.exec(url.pathname);
    if (!match || !['http:', 'https:'].includes(url.protocol) || url.username || url.password) return undefined;
    url.pathname = `${match[1]}/secure/attachment/${id}/${encodeURIComponent(filename)}`;
    url.search = '';
    url.hash = '';
    return url.href;
  } catch {
    return undefined;
  }
}

function rssIssueTitle(item, commentFeed) {
  const title = value(item, 'title');
  const match = /^(?:RE:\s*)?\[([A-Za-z][A-Za-z0-9_]*-\d+)\]\s*(.+)$/i.exec(title);
  if (!match || (!commentFeed && /^RE:/i.test(title))) throw new Error('Invalid Jira RSS issue title.');
  return { key: match[1], summary: match[2].trim() };
}

function rssMarkup(markup) {
  if (markup.length > 8 * 1024 * 1024) throw new Error('Jira RSS item HTML is too large.');
  const document = parseDocument(markup, { decodeEntities: true });
  const stack = document.children.map(node => ({ node, depth: 1 }));
  let count = 0;
  while (stack.length) {
    const { node, depth } = stack.pop();
    if (++count > 100000 || depth > 64) throw new Error('Jira RSS item HTML is too complex.');
    for (const child of node.children || []) stack.push({ node: child, depth: depth + 1 });
  }
  return document;
}

function rssPerson(cell) {
  const link = DomUtils.findOne(node => node.type === 'tag' && node.name === 'a', cell.children || []);
  const displayName = DomUtils.textContent(link || cell).trim();
  const name = link?.attribs?.rel;
  return name ? { name, ...(displayName ? { displayName } : {}) }
    : displayName && displayName !== 'Unassigned' ? { displayName } : undefined;
}

export function jiraRenderedIssueFields(nodes, summary) {
  const fields = { summary };
  const cells = DomUtils.findAll(node => node.type === 'tag' && node.name === 'td', nodes);
  for (const cell of cells) {
    const bold = DomUtils.findOne(node => node.type === 'tag' && node.name === 'b', cell.children || []);
    const label = bold && DomUtils.textContent(bold).trim().replace(/:$/, '');
    const next = DomUtils.nextElementSibling(cell);
    if (!label || !next || next.name !== 'td') continue;
    const entry = DomUtils.textContent(next).trim();
    if (!entry || entry === 'None') continue;
    if (label === 'Status') fields.status = { name: entry };
    if (label === 'Type') fields.issuetype = { name: entry };
    if (label === 'Priority') fields.priority = { name: entry };
    if (label === 'Resolution' && entry !== 'Unresolved') fields.resolution = { name: entry };
    if (label === 'Project') fields.project = { name: entry };
    if (label === 'Assignee' || label === 'Reporter') {
      const person = rssPerson(next);
      if (person) fields[label.toLowerCase()] = person;
    }
    if (label === 'Labels') fields.labels = entry.split(/\s+/).filter(Boolean);
  }
  const description = DomUtils.findOne(node => node.type === 'tag' && node.attribs?.id === 'descriptionArea', nodes);
  if (description) fields.description = html(DomUtils.getInnerHTML(description));
  const comments = DomUtils.findAll(node => node.type === 'tag' && /^comment-body-\d+$/.test(node.attribs?.id || ''), nodes);
  if (comments.length) fields.comment = { comments: comments.map(comment => {
    const id = comment.attribs.id.slice('comment-body-'.length);
    const header = DomUtils.findOne(node => node.type === 'tag' && node.attribs?.id === `comment-header-${id}`, nodes);
    const author = header && rssPerson(header);
    return { id, body: html(DomUtils.getInnerHTML(comment)), ...(author ? { author } : {}) };
  }) };
  return fields;
}

function rssIssueFields(item, summary) {
  const fields = jiraRenderedIssueFields(rssMarkup(value(item, 'description')).children, summary);
  const published = date(value(item, 'pubDate'));
  if (published) fields.updated = published;
  return fields;
}

function rssCommentBody(item) {
  const markup = rssMarkup(value(item, 'description'));
  // Jira puts feed metadata in a trailing table, outside the comment itself.
  const nodes = markup.children;
  const end = nodes.findLastIndex(node => {
    if (node.type !== 'tag' || node.name !== 'table') return false;
    const cells = DomUtils.findAll(part => part.type === 'tag' && part.name === 'td', node.children || []);
    return cells.length >= 2 && DomUtils.textContent(cells[0]).trim() === 'Author:' &&
      DomUtils.findOne(part => part.type === 'tag' && part.name === 'a' &&
        /\/browse\/[A-Za-z][A-Za-z0-9_]*-\d+(?:[?#]|$)/i.test(part.attribs?.href || ''), cells[1].children || []);
  });
  return html(nodes.slice(0, end < 0 ? nodes.length : end).map(DomUtils.getOuterHTML).join(''));
}

function parseJiraRss(channel, page, commentFeed) {
  const items = children(channel, 'item');
  if (items.length > 20000) throw new Error('Jira RSS has too many feed items.');
  const issues = new Map();
  for (const item of items) {
    const { key, summary } = rssIssueTitle(item, commentFeed);
    if (!commentFeed) {
      if (issues.has(key)) throw new Error('Jira RSS has a duplicate issue key.');
      issues.set(key, { key, fields: rssIssueFields(item, summary) });
      continue;
    }
    const issue = issues.get(key) || { key, fields: { summary, comment: { comments: [] } } };
    if (issue.fields.summary !== summary) throw new Error('Jira RSS has conflicting issue titles.');
    const link = value(item, 'link');
    const id = /(?:focusedId=|#comment-)(\d+)/.exec(link)?.[1];
    const created = date(value(item, 'pubDate'));
    const author = value(item, 'author');
    issue.fields.comment.comments.push({ ...(id ? { id } : {}), body: rssCommentBody(item),
      ...(created ? { created } : {}), ...(author ? { author: { displayName: author } } : {}) });
    issues.set(key, issue);
  }
  const pageNumber = name => {
    const raw = page.getAttribute(name);
    if (!/^\d+$/.test(raw) || !Number.isSafeInteger(Number(raw))) throw new Error('Invalid Jira RSS pagination.');
    return Number(raw);
  };
  return { jiraXmlExport: true, jiraRssExport: commentFeed ? 'comments' : 'issues',
    jiraRssPage: { startAt: pageNumber('start'), total: pageNumber('total'), count: items.length },
    issues: [...issues.values()] };
}

// Jira's issue-navigator XML uses an RSS envelope but is not an RSS feed.
export function parseJiraIssueXml(input) {
  if (typeof input !== 'string' || !input.trim() || input.length > MAX_XML_CHARS || /<!DOCTYPE|<!ENTITY/i.test(input)) {
    throw new Error('Invalid or oversized Jira XML export.');
  }
  // The XML declaration must start at byte zero for both parsers.
  const xml = input.replace(/^\uFEFF?[ \t\r\n]*/, '');
  try {
    sax.parser(true, { strictEntities: true }).write(xml).close();
  } catch {
    throw new Error('Invalid Jira XML export.');
  }
  const invalidXml = () => { throw new Error('Invalid Jira XML export.'); };
  const root = new DOMParser({ onError: invalidXml })
    .parseFromString(xml, 'application/xml').documentElement;
  const channel = root?.localName === 'rss' && child(root, 'channel');
  const page = child(channel, 'issue') || child(channel, 'comment');
  if (!channel || !page) throw new Error('Not a Jira issue-navigator XML export.');
  const items = children(channel, 'item');
  const commentFeed = page.localName === 'comment';
  if (commentFeed || (items.length && !child(items[0], 'key'))) {
    return parseJiraRss(channel, page, commentFeed);
  }
  const names = {};
  const ids = new Set();
  const issues = children(channel, 'item').map(item => {
    const keyNode = child(item, 'key');
    const key = text(keyNode);
    const summary = value(item, 'summary');
    if (!key || !summary || ids.has(key)) throw new Error('Jira XML has a missing or duplicate issue key or summary.');
    ids.add(key);
    const link = value(item, 'link');
    const status = named(child(item, 'status'));
    const statusCategory = child(item, 'statusCategory')?.getAttribute('key');
    if (status && statusCategory) status.statusCategory = { key: statusCategory };
    const fields = {
      summary,
      ...(child(item, 'description') ? { description: html(value(item, 'description')) } : {}),
      ...(child(item, 'environment') ? { environment: html(value(item, 'environment')) } : {}),
      ...(status ? { status } : {}),
      ...(named(child(item, 'type')) ? { issuetype: named(child(item, 'type')) } : {}),
      ...(named(child(item, 'priority')) ? { priority: named(child(item, 'priority')) } : {}),
      ...(named(child(item, 'resolution')) ? { resolution: named(child(item, 'resolution')) } : {}),
      ...(person(child(item, 'assignee')) ? { assignee: person(child(item, 'assignee')) } : {}),
      ...(person(child(item, 'reporter')) ? { reporter: person(child(item, 'reporter')) } : {}),
      ...(child(item, 'project') ? { project: { name: value(item, 'project'), key: child(item, 'project').getAttribute('key') } } : {}),
      ...(child(item, 'labels') ? { labels: children(child(item, 'labels'), 'label').map(text).filter(Boolean) } : {}),
    };
    for (const [xml, field] of [['created', 'created'], ['updated', 'updated'], ['due', 'duedate']]) {
      const parsed = date(value(item, xml));
      if (parsed) fields[field] = field === 'duedate' ? parsed.slice(0, 10) : parsed;
    }
    for (const [xml, field, count] of [['votes', 'votes', 'votes'], ['watches', 'watches', 'watchCount']]) {
      const raw = value(item, xml);
      if (/^\d+$/.test(raw) && Number.isSafeInteger(Number(raw))) fields[field] = { [count]: Number(raw) };
    }
    const comments = child(item, 'comments');
    if (comments) fields.comment = { comments: children(comments, 'comment').map(comment => ({
      id: comment.getAttribute('id'),
      body: html(text(comment)),
      ...(comment.getAttribute('author') ? { author: { name: comment.getAttribute('author') } } : {}),
      ...(comment.getAttribute('created') ? { created: date(comment.getAttribute('created')) } : {}),
    })) };
    const attachments = child(item, 'attachments');
    if (attachments) fields.attachment = children(attachments, 'attachment').map(attachment => ({
      filename: attachment.getAttribute('name'),
      content: attachmentUrl(link, attachment),
    }));
    const subtasks = child(item, 'subtasks');
    if (subtasks) fields.subtasks = children(subtasks, 'subtask').map(subtask => ({
      key: text(subtask), ...(subtask.getAttribute('id') ? { id: subtask.getAttribute('id') } : {}),
    }));
    for (const custom of children(child(item, 'customfields'), 'customfield')) {
      const id = custom.getAttribute('id');
      if (!/^customfield_\d+$/.test(id)) continue;
      const label = value(custom, 'customfieldname');
      if (label) names[id] = label;
      const values = children(child(custom, 'customfieldvalues'), 'customfieldvalue').map(text).filter(Boolean);
      if (values.length) fields[id] = values.length === 1 ? values[0] : values;
    }
    return { key, ...(keyNode.getAttribute('id') ? { id: keyNode.getAttribute('id') } : {}), fields };
  });
  const issuesByKey = new Map(issues.map(issue => [issue.key, issue]));
  for (const issue of issues) {
    for (const subtask of issue.fields.subtasks || []) {
      const target = issuesByKey.get(subtask.key);
      if (target) {
        if (target.fields.parent) throw new Error('Jira XML assigns a subtask to more than one parent.');
        target.fields.parent = { key: issue.key };
      }
    }
  }
  const pageNumber = name => {
    const raw = page.getAttribute(name);
    if (!/^\d+$/.test(raw) || !Number.isSafeInteger(Number(raw))) throw new Error('Invalid Jira XML pagination.');
    return Number(raw);
  };
  return { jiraXmlExport: true, names, issues, startAt: pageNumber('start'), total: pageNumber('total') };
}
