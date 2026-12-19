import { DOMParser } from '@xmldom/xmldom';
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

// Jira's issue-navigator XML is an RSS document, but its items are not RSS
// issue or comment feed items. Those feeds need their own readers.
export function parseJiraIssueXml(input) {
  if (typeof input !== 'string' || !input.trim() || input.length > MAX_XML_CHARS || /<!DOCTYPE|<!ENTITY/i.test(input)) {
    throw new Error('Invalid or oversized Jira XML export.');
  }
  try {
    sax.parser(true, { strictEntities: true }).write(input).close();
  } catch {
    throw new Error('Invalid Jira XML export.');
  }
  const invalidXml = () => { throw new Error('Invalid Jira XML export.'); };
  const root = new DOMParser({ errorHandler: { warning: invalidXml, error: invalidXml, fatalError: invalidXml } })
    .parseFromString(input, 'application/xml').documentElement;
  const channel = root?.localName === 'rss' && child(root, 'channel');
  const page = child(channel, 'issue');
  if (!channel || !page) throw new Error('Not a Jira issue-navigator XML export.');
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
