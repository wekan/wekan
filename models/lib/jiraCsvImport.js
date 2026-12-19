import { csvSeparatorOf } from './csvImportMapping.js';
import { readCsv } from './todoistCsvFormat.js';

const normal = value => String(value || '').trim().toLowerCase();
const namesOf = header => header.map(normal);

export function isJiraCsv(text) {
  const firstLine = String(text || '').replace(/^\uFEFF/, '').split(/\r?\n/, 1)[0];
  if (!firstLine) return false;
  const header = namesOf(readCsv(firstLine, 'Jira', csvSeparatorOf(firstLine))[0] || []);
  return header.includes('issue key') && header.includes('issue id');
}

export function parseJiraCsv(text) {
  return parseJiraCsvRows(readCsv(text, 'Jira', csvSeparatorOf(text)));
}

export function parseJiraCsvRows(rows, { source = 'CSV' } = {}) {
  if (!rows.length) throw new Error('Jira CSV is empty.');
  const header = namesOf(rows[0]);
  if (!header.includes('issue key') || !header.includes('issue id')) {
    throw new Error('Jira CSV needs Issue key and Issue id columns.');
  }
  const columns = Object.create(null);
  header.forEach((name, index) => {
    if (!columns[name]) columns[name] = [];
    columns[name].push(index);
  });
  const textValues = (row, name) => (columns[name] || []).map(index => String(row[index] || '')).filter(value => value.trim());
  const values = (row, name) => textValues(row, name).map(value => value.trim());
  const first = (row, name) => values(row, name)[0];
  const customNames = new Map();
  const usedNames = new Set();
  const names = {};
  const customKey = (label, identity = label) => {
    if (!customNames.has(identity)) {
      const key = `customfield_${900000 + customNames.size}`;
      let unique = label;
      for (let suffix = 2; usedNames.has(unique); suffix += 1) unique = `${label} (${suffix})`;
      usedNames.add(unique);
      customNames.set(identity, key);
      names[key] = unique;
    }
    return customNames.get(identity);
  };
  const known = new Set(['summary', 'issue key', 'issue id', 'issue type', 'status', 'project key', 'project name',
    'priority', 'resolution', 'assignee', 'reporter', 'creator', 'labels', 'description', 'environment',
    'component/s', 'fix version/s', 'affects version/s', 'votes', 'watchers', 'comment', 'attachment']);
  const keys = new Set();
  const issues = rows.slice(1).map((row, index) => {
    if (row.some((value, i) => value.trim() && (i >= header.length || !header[i]))) {
      throw new Error(`Jira CSV row ${index + 2} has values without column headers.`);
    }
    const key = first(row, 'issue key');
    if (!key || keys.has(key)) throw new Error('Jira CSV has a missing or duplicate issue key.');
    keys.add(key);
    const fields = { summary: first(row, 'summary') || key };
    const issueId = first(row, 'issue id');
    if (issueId) fields[customKey(`Jira ${source} Issue id`)] = issueId;
    for (const [column, field] of [['issue type', 'issuetype'], ['status', 'status'],
      ['priority', 'priority'], ['resolution', 'resolution']]) {
      const name = first(row, column);
      if (name) fields[field] = { name };
    }
    for (const [column, field] of [['assignee', 'assignee'], ['reporter', 'reporter'], ['creator', 'creator']]) {
      const name = first(row, column);
      if (name) fields[field] = { name };
    }
    const projectName = first(row, 'project name');
    const projectKey = first(row, 'project key');
    if (projectName || projectKey) fields.project = { ...(projectName ? { name: projectName } : {}), ...(projectKey ? { key: projectKey } : {}) };
    for (const field of ['description', 'environment']) {
      const text = textValues(row, field)[0];
      if (text) fields[field] = text;
    }
    fields.labels = values(row, 'labels');
    for (const [column, field] of [['component/s', 'components'], ['fix version/s', 'fixVersions'], ['affects version/s', 'versions']]) {
      const found = values(row, column);
      if (found.length) fields[field] = found.map(name => ({ name }));
    }
    const votes = first(row, 'votes');
    if (votes && /^\d+$/.test(votes) && Number.isSafeInteger(Number(votes))) fields.votes = { votes: Number(votes) };
    else if (votes) fields[customKey('Jira CSV Votes')] = votes;
    const watchers = values(row, 'watchers');
    if (watchers.length) fields.watches = { watchers: watchers.map(name => ({ name })) };
    const commentDates = [];
    const comments = textValues(row, 'comment').map(value => {
      const match = /^([^;]*);([^;]*);([\s\S]*)$/.exec(value);
      if (!match) throw new Error(`Jira CSV comment for ${key} is malformed.`);
      const [, date, author, rest] = match;
      if (date) commentDates.push(`${date}${author ? `;${author}` : ''}`);
      return { body: rest.endsWith(';;;') ? rest.slice(0, -3) : rest, ...(author ? { author: { name: author } } : {}) };
    });
    if (comments.length) fields.comment = { comments };
    if (commentDates.length) fields[customKey('Jira CSV comment dates (timezone unspecified)')] = commentDates;
    const attachmentMetadata = [];
    const attachments = values(row, 'attachment').map(value => {
      const match = /^([^;]*);([^;]*);([\s\S]*);(https?:\/\/\S+)$/i.exec(value);
      if (!match) throw new Error(`Jira CSV attachment for ${key} is malformed.`);
      attachmentMetadata.push(`${match[1]};${match[2]};${match[3]}`);
      return { filename: match[3], content: match[4] };
    });
    if (attachments.length) fields.attachment = attachments;
    if (attachmentMetadata.length) fields[customKey('Jira CSV attachment metadata (timezone unspecified)')] = attachmentMetadata;
    for (const [column, positions] of Object.entries(columns)) {
      if (!column || known.has(column)) continue;
      const entries = positions.map(index => String(row[index] || '')).filter(value => value.trim());
      if (!entries.length) continue;
      const rawName = rows[0][positions[0]].trim();
      const label = /^custom field \((.*)\)$/i.exec(rawName)?.[1] || `Jira CSV ${rawName}`;
      const field = customKey(label, `column:${column}`);
      fields[field] = entries.length === 1 ? entries[0] : entries;
    }
    return { key, ...(issueId ? { id: issueId } : {}), fields };
  });
  return { jiraCsvExport: true, jiraCsvMissingSummary: !header.includes('summary'), names, issues };
}
