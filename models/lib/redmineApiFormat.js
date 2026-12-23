import { statusIdsByList } from './importSyncMappings.js';
import { REDMINE_RELATIONS } from './redmineCsvFormat.js';

const relationTypes = new Map(REDMINE_RELATIONS.map(relation =>
  [relation.key.slice('relation_'.length), relation]));

function importRelations(issues, tasks, scoped) {
  const byId = new Map(tasks.map(task => [task.ref, task]));
  const seen = new Set();
  const unsupported = [];
  if (scoped) {
    for (const issue of issues) {
      if (Array.isArray(issue.relations)) byId.get(String(issue.id)).dependencies = [];
    }
  }
  for (const issue of issues) {
    for (const relation of Array.isArray(issue.relations) ? issue.relations : []) {
      const from = String(relation?.issue_id);
      const to = String(relation?.issue_to_id);
      if (from === to || ![from, to].includes(String(issue.id))) continue;
      // Redmine returns the same directed record under both of its endpoints.
      const key = JSON.stringify([from, to, relation.relation_type]);
      if (seen.has(key)) continue;
      seen.add(key);
      const path = `/issues/${issue.id}/relations`;
      const mapping = relationTypes.get(relation.relation_type);
      // A filtered Sync result can omit the other endpoint. The Sync
      // resolver checks for its card in mappings of the same project.
      if (scoped && !byId.has(from)) continue;
      if (!byId.has(from) || (!scoped && !byId.has(to))) {
        unsupported.push({ path, reason: 'Redmine relation points outside the imported project' });
        continue;
      }
      if (!mapping) {
        unsupported.push({ path, reason: 'Redmine relation type is unknown' });
        continue;
      }
      if (mapping.lossy || relation.delay) {
        unsupported.push({ path, reason: 'Redmine relation type or scheduling delay cannot be fully represented' });
      }
      (byId.get(from).dependencies ||= []).push({ ref: to, type: mapping.type });
    }
  }
  return unsupported;
}

export function redmineImportedStatuses(issues) {
  return Object.fromEntries(statusIdsByList(issues.map(({ status }) => [
    status?.name || 'Issues',
    status?.name && /^[1-9]\d{0,14}$/.test(status.id) ? status.id : null,
  ])));
}

export function parseRedmineApi({ project, issues, issueStatuses, syncStatusId, syncTrackerId, syncPriorityId }, fields) {
  const selected = new Set(fields);
  const include = part => selected.size === 0 || selected.has(part);
  const columns = new Set();
  const completionByStatus = new Map((Array.isArray(issueStatuses) ? issueStatuses : [])
    .map(status => [String(status?.id), status?.is_closed]));
  const tasks = issues.map(issue => {
    const status = issue.status?.name || 'Issues';
    const complete = completionByStatus.get(String(issue.status?.id));
    const tracker = typeof issue.tracker?.name === 'string' ? issue.tracker.name.trim() : '';
    columns.add(status);
    const customFields = include('custom-fields') ? Object.fromEntries([
      ['Priority', issue.priority?.name],
      ['Category', issue.category?.name],
      ['Target version', issue.fixed_version?.name],
      ['Estimated time', issue.estimated_hours],
      ['% Done', issue.done_ratio],
      ...(Array.isArray(issue.custom_fields) ? issue.custom_fields : []).filter(field => typeof field?.name === 'string')
        .map(field => [field.name, Array.isArray(field.value) ? field.value.join(', ') : field.value]),
    ].filter(([, value]) => typeof value === 'number' || (typeof value === 'string' && value.length))) : {};
    const id = String(issue.id);
    const parentId = String(issue.parent?.id ?? '');
    const parentRef = issue.parent == null ? null : /^[1-9]\d*$/.test(parentId) ? parentId : undefined;
    return {
      ref: id,
      externalId: id,
      title: issue.subject,
      description: (include('description') && issue.description) || '',
      column_name: status,
      ...((include('dates') || selected.has('dueComplete')) && typeof complete === 'boolean' ? { dueComplete: complete, due_complete: complete } : {}),
      tags: include('labels') && tracker ? [tracker] : [],
      ...(include('labels') && tracker ? { redmineTrackerLabels: [tracker] } : {}),
      ...(include('subtasks') && parentRef !== undefined ? { parent_ref: parentRef } : {}),
      ...(include('people') && issue.assigned_to?.name ? { owner_username: issue.assigned_to.name } : {}),
      ...(include('people') && issue.author?.name ? { requested_by: issue.author.name } : {}),
      ...(include('dates') && issue.created_on ? { date_creation: issue.created_on } : {}),
      ...(include('dates') && issue.start_date ? { date_started: issue.start_date } : {}),
      ...(include('dates') && issue.due_date ? { date_due: issue.due_date } : {}),
      ...(include('dates') && issue.closed_on ? { date_end: issue.closed_on } : {}),
      ...(include('dates') && issue.spent_hours > 0 ? { spent_hours: Number(issue.spent_hours) } : {}),
      ...(include('comments') && Array.isArray(issue.comments) ? { comments: issue.comments } : {}),
      ...(include('attachments') && Array.isArray(issue.attachments) ? {
        attachments: issue.attachments.filter(file => typeof file?.filename === 'string')
          .map(file => ({ name: file.filename, url: file.content_url,
            ...(Number.isSafeInteger(file.id) && file.id > 0 && Number.isSafeInteger(file.filesize) && file.filesize >= 0
              ? { redmineId: String(file.id), size: file.filesize } : {}) })),
      } : {}),
      custom_fields: customFields,
    };
  });
  const unsupported = include('dependencies') ? importRelations(issues, tasks, Boolean(syncStatusId || syncTrackerId || syncPriorityId)) : [];
  return { unsupported, board: { name: project.name }, columns: [...columns].map(title => ({ title })), tasks };
}
