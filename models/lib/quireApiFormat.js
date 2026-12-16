import { distinctTaskListTitles } from './taskListTitles.js';
import { quireDate, QUIRE_PRIORITIES } from './quireCsvFormat.js';

const text = value => typeof value === 'string' ? value.trim() : '';

function quireAttachmentLinks(attachments) {
  const links = new Set();
  for (const attachment of Array.isArray(attachments) ? attachments : []) {
    const url = attachment?.url;
    if (typeof url === 'string' && /^https:\/\/quire\.io\/att\/[A-Za-z0-9._~%/-]+$/.test(url)) {
      if (new URL(url).pathname.startsWith('/att/')) links.add(url);
    }
  }
  return [...links];
}


function parseTimeLogs(logs, includePeople, includeNotes) {
  if (!Array.isArray(logs)) return undefined;
  const worklogs = [];
  for (const log of logs) {
    const start = Date.parse(quireDate(log?.start));
    const end = Date.parse(quireDate(log?.end));
    if (!Number.isFinite(start) || !Number.isFinite(end) || end < start) return undefined;
    const authorName = includePeople ? text(log.user?.name) : '';
    const author = includePeople ? text(log.user?.oid) || authorName : '';
    worklogs.push({
      seconds: Math.round((end - start) / 1000),
      day: /^\d{4}-\d{2}-\d{2}T/.test(log.start) ? log.start.slice(0, 10) : null,
      ...(author ? { author } : {}),
      ...(authorName ? { authorName } : {}),
      ...(includeNotes && typeof log.note === 'string' ? { note: log.note } : {}),
    });
  }
  return worklogs;
}

export function parseQuireApi({ project, tasks: source, taskCountWarnings }, fields) {
  const wants = field => !fields?.length || fields.includes(field);
  const namesByStatus = new Map();
  for (const { status } of source) {
    const name = text(status?.name);
    if (name && Number.isSafeInteger(status.value) && status.value >= 0 && !namesByStatus.has(status.value)) {
      namesByStatus.set(status.value, name);
    }
  }
  const statusTitles = distinctTaskListTitles(namesByStatus);
  const statusIds = new Map([...statusTitles].map(([value, name]) => [name, String(value)]));
  const columns = new Set();
  const warnings = (Array.isArray(taskCountWarnings) ? taskCountWarnings : [])
    .filter(path => typeof path === 'string' && /^\/tasks(?:\/[1-9]\d*\/subtasks)?$/.test(path))
    .map(path => ({ path, reason: 'Quire reported a different task count from the tasks it returned.' }));
  const tasks = source.map(item => {
    const status = statusTitles.get(item.status?.value) || text(item.status?.name) || 'Imported';
    const due = quireDate(item.due);
    const start = quireDate(item.start);
    const worklogs = parseTimeLogs(item.timelogs, wants('people'), wants('comments'));
    const spent = worklogs && worklogs.reduce((seconds, log) => seconds + log.seconds, 0) / 3600;
    const estimate = Number.isSafeInteger(item.etc) && item.etc >= 0 && item.etc <= 864000000
      ? item.etc / 3600 : undefined;
    const completed = Number.isSafeInteger(item.status?.value) && item.status.value >= 0
      ? item.status.value >= 100 : undefined;
    const priority = Number.isInteger(item.priority?.value) ? QUIRE_PRIORITIES[item.priority.value + 1] : undefined;
    const dependencies = [];
    const incompleteDependencyTypes = [];
    for (const [refs, type] of [[item.predecessorRefs, 'is-blocked-by'], [item.successorRefs, 'blocks']]) {
      const known = Array.isArray(refs) ? refs.filter(link => text(link?.oid)) : [];
      if (!Array.isArray(refs) || known.length !== refs.length) incompleteDependencyTypes.push(type);
      for (const link of known) dependencies.push({ ref: link.oid, type });
    }
    const people = Array.isArray(item.assignees) ? item.assignees.map(person => text(person?.name)).filter(Boolean) : [];
    const tags = Array.isArray(item.tags) && item.tags.every(tag => text(tag?.name))
      ? item.tags.map(tag => text(tag.name)) : undefined;
    // A name alone cannot identify a status, even if it matches another task.
    if (!statusTitles.has(item.status?.value)) statusIds.delete(status);
    columns.add(status);
    if (item.commentsUnavailable === true) {
      warnings.push({ path: '/tasks/' + item.id + '/comments', reason: 'Quire did not allow reading the task comments.' });
    }
    const comments = Array.isArray(item.comments) ? item.comments.flatMap(comment =>
      text(comment?.oid) && text(comment.description) ? [{
        externalId: 'quire:' + comment.oid,
        text: comment.description,
        date: quireDate(comment.createdAt),
        author: text(comment.createdBy?.name),
      }] : []) : undefined;
    return {
      externalId: item.oid, ref: item.oid, parent_ref: item.parentOid,
      title: text(item.nameText) || text(item.name), column_name: status,
      description: [
        typeof item.description === 'string' ? item.description : '',
        ...quireAttachmentLinks(item.attachments),
      ].filter(Boolean).join('\n\n'),
      swimlane_name: 'Default',
      date_creation: quireDate(item.createdAt),
      date_started: start, date_due: due,
      ...(start || item.start === null ? { startDate: start || '' } : {}),
      ...(due || item.due === null ? { dueDate: due || '' } : {}),
      ...(completed === undefined ? {} : { dueComplete: completed, due_complete: completed }),
      ...(spent === undefined ? {} : { spentTime: spent, spent_hours: spent }),
      ...(worklogs?.length && wants('dates') ? { worklogs } : {}),
      ...(priority || estimate !== undefined ? { custom_fields: {
        ...(priority ? { Priority: priority } : {}),
        ...(estimate !== undefined ? { 'Quire estimated hours': estimate } : {}),
      } } : {}),
      ...(people.length ? { owner_username: people[0], assignees: people.slice(1) } : {}),
      ...(tags ? { tags } : {}),
      dependencies,
      ...(incompleteDependencyTypes.length ? { incompleteDependencyTypes } : {}),
      ...(comments ? { comments } : {}),
    };
  });
  return {
    board: { name: text(project.name) || 'Imported Quire project' },
    importStatusIds: Object.fromEntries(statusIds),
    columns: Array.from(columns, title => ({ title })),
    swimlanes: [{ name: 'Default' }],
    tasks, warnings,
  };
}
