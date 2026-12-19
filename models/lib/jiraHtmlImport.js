import { DomUtils, parseDocument } from 'htmlparser2';
import { parseJiraCsvRows } from './jiraCsvImport.js';
import { jiraRenderedIssueFields, parseJiraIssueXml } from './jiraXmlImport.js';
import { MAX_TODOIST_ROWS } from './todoistCsvFormat.js';

const isTag = (node, name) => node.type === 'tag' && node.name === name;
const direct = (node, name) => (node.children || []).filter(child => isTag(child, name));
const value = node => DomUtils.textContent(node).replace(/\u00a0/g, ' ').trim();
const hasClass = (node, name) => (node.attribs?.class || '').split(/\s+/).includes(name);

function fullContentIssues(document) {
  const starts = DomUtils.findAll(node => isTag(node, 'table') && hasClass(node, 'tableBorder'), document.children);
  if (!starts.length || starts.some(node => node.parent !== starts[0].parent)) {
    throw new Error('Expected Jira full-content issue tables.');
  }
  if (starts.length > MAX_TODOIST_ROWS) throw new Error(`Jira HTML has more than ${MAX_TODOIST_ROWS} issues.`);
  const siblings = starts[0].parent.children;
  const keys = new Set();
  const names = { customfield_900000: 'Jira HTML displayed dates',
    customfield_900001: 'Jira HTML comment metadata' };
  const extraFields = new Map();
  const mappedLabels = new Set(['Status', 'Type', 'Priority', 'Resolution', 'Project', 'Assignee', 'Reporter', 'Labels']);
  const issues = starts.map((start, index) => {
    const heading = DomUtils.findOne(node => isTag(node, 'h3') && hasClass(node, 'formtitle'), [start]);
    const link = heading && DomUtils.findOne(node => isTag(node, 'a'), heading.children || []);
    const key = heading && /^\[([A-Za-z][A-Za-z0-9_]*-\d+)\]/.exec(value(heading))?.[1];
    const summary = link && value(link);
    if (!key || !summary || keys.has(key)) throw new Error('Jira full-content issue has a missing or duplicate key or title.');
    keys.add(key);
    const from = siblings.indexOf(start);
    const end = index + 1 < starts.length ? siblings.indexOf(starts[index + 1]) : siblings.length;
    const nodes = siblings.slice(from, end);
    const fields = jiraRenderedIssueFields(nodes, summary);
    for (const cell of DomUtils.findAll(node => isTag(node, 'td'), nodes)) {
      const bold = direct(cell, 'b')[0];
      const heading = bold && value(bold);
      const label = heading?.endsWith(':') && heading === value(cell) ? heading.slice(0, -1).trim() : '';
      const next = DomUtils.nextElementSibling(cell);
      if (!label || mappedLabels.has(label) || !isTag(next || {}, 'td') || !value(next)) continue;
      if (!extraFields.has(label)) {
        const key = `customfield_${900002 + extraFields.size}`;
        extraFields.set(label, key);
        names[key] = `Jira HTML ${label}`;
      }
      const field = extraFields.get(label);
      const entry = value(next);
      if (fields[field] === undefined) fields[field] = entry;
      else fields[field] = [...(Array.isArray(fields[field]) ? fields[field] : [fields[field]]), entry];
    }
    const dates = DomUtils.findOne(node => isTag(node, 'span') && hasClass(node, 'subText'), heading.children || []);
    if (dates && value(dates)) fields.customfield_900000 = value(dates);
    const headers = DomUtils.findAll(node => isTag(node, 'tr') && /^comment-header-\d+$/.test(node.attribs?.id || ''), nodes);
    if (headers.length) fields.customfield_900001 = headers.map(value).filter(Boolean);
    return { key, fields };
  });
  return { jiraXmlExport: true, jiraHtmlExport: true, names, issues };
}

export function parseJiraMarkup(text) {
  if (!/^\s*(?:<!doctype\s+html\b|<html\b|<table\b)/i.test(text)) {
    return parseJiraIssueXml(text);
  }
  if (text.length > 32 * 1024 * 1024) throw new Error('Jira HTML is too large.');
  const document = parseDocument(text, { decodeEntities: true });
  const stack = document.children.map(node => ({ node, depth: 1 }));
  let count = 0;
  while (stack.length) {
    const { node, depth } = stack.pop();
    if (++count > 500000 || depth > 64) throw new Error('Jira HTML is too complex.');
    for (const child of node.children || []) stack.push({ node: child, depth: depth + 1 });
  }
  for (const node of DomUtils.findAll(item => item.type === 'script' || item.type === 'style', document.children)) {
    DomUtils.removeElement(node);
  }
  const tables = DomUtils.findAll(node => isTag(node, 'table') && node.attribs?.id === 'issuetable', document.children);
  if (tables.length === 0) return fullContentIssues(document);
  if (tables.length !== 1) throw new Error('Expected one Jira issue-navigator table.');
  const table = tables[0];
  const head = direct(table, 'thead')[0];
  const body = direct(table, 'tbody')[0];
  const headings = head && direct(head, 'tr')[0];
  if (!headings || !body) throw new Error('Jira issue-navigator table is missing its header or body.');
  const columns = direct(headings, 'th').map(node => ({ id: node.attribs?.['data-id'], title: value(node) }));
  if (!columns.length || columns.some(column => !column.id) || new Set(columns.map(column => column.id)).size !== columns.length) {
    throw new Error('Jira issue-navigator columns are missing or duplicated.');
  }
  const mapped = {
    summary: 'Summary', issuetype: 'Issue Type', status: 'Status',
    priority: 'Priority', resolution: 'Resolution', assignee: 'Assignee',
    reporter: 'Reporter', creator: 'Creator', project: 'Project name',
    description: 'Description', environment: 'Environment', votes: 'Votes',
  };
  const selected = columns.map((column, index) => ({ ...column, index })).filter(column => column.id !== 'issuekey');
  const rows = [['Issue key', 'Issue id', ...selected.map(column =>
    mapped[column.id] || `Custom field (Jira HTML ${column.title || column.id} [${column.id}])`)]];
  for (const row of direct(body, 'tr')) {
    const cells = direct(row, 'td');
    if (!cells.length) continue;
    if (cells.length !== columns.length) throw new Error('Jira issue-navigator row does not match its columns.');
    const key = row.attribs?.['data-issuekey'];
    if (!key) throw new Error('Jira issue-navigator row has no issue key.');
    if (rows.length > MAX_TODOIST_ROWS) throw new Error(`Jira HTML has more than ${MAX_TODOIST_ROWS} issues.`);
    rows.push([key, row.attribs?.rel || '', ...selected.map(column => value(cells[column.index]))]);
  }
  const result = parseJiraCsvRows(rows, { source: 'HTML' });
  delete result.jiraCsvExport;
  result.jiraHtmlExport = true;
  result.jiraHtmlMissingSummary = result.jiraCsvMissingSummary;
  delete result.jiraCsvMissingSummary;
  return result;
}
