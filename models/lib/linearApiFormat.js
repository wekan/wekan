import { distinctTaskListTitles } from './taskListTitles.js';
import { linearApiScrumPlanning } from './externalScrumPlanning.js';
import attachmentAuth from './importAttachmentAuth.js';
import issueAttachments from './issueAttachments.js';

const { isLinearUpload } = attachmentAuth;
const { linkedFiles, MAX_ATTACHMENTS_PER_ISSUE } = issueAttachments;

function issueFiles(issue, includeComments, index, unsupported) {
  const files = linkedFiles(issue.description, issue, isLinearUpload);
  if (includeComments && Array.isArray(issue.comments)) {
    for (const comment of issue.comments) files.push(...linkedFiles(comment?.body, issue, isLinearUpload));
  }
  const links = [];
  for (const attachment of Array.isArray(issue.attachments) ? issue.attachments : []) {
    if (typeof attachment?.url !== 'string') continue;
    if (isLinearUpload(attachment.url)) {
      files.push({ name: attachment.title || 'attachment', url: attachment.url });
    } else if (/^https?:\/\/[^\s<>]+$/i.test(attachment.url)) {
      links.push(attachment.url);
    }
  }
  const byUrl = new Map(files.map(file => [file.url, file]));
  if (byUrl.size > MAX_ATTACHMENTS_PER_ISSUE) {
    unsupported.push({ path: `/issues/${index}/attachments`, reason: 'Linear attachment import limit exceeded' });
  }
  return { attachments: [...byUrl.values()].slice(0, MAX_ATTACHMENTS_PER_ISSUE), links: [...new Set(links)] };
}

const RELATION_TYPES = new Map([
  ['blocks', 'blocks'], ['duplicate', 'duplicates'], ['related', 'related-to'], ['similar', 'related-to'],
]);

function issueDependencies(issues, unsupported, mappedState) {
  const ids = new Set(issues.map(issue => issue.id));
  const seen = new Set();
  const dependencies = new Map();
  for (const [index, issue] of issues.entries()) {
    const outgoing = Array.isArray(issue.relations) ? issue.relations : [];
    const incoming = Array.isArray(issue.inverseRelations) ? issue.inverseRelations : [];
    for (const relation of [...outgoing, ...incoming]) {
      const from = relation?.issue?.id;
      const to = relation?.relatedIssue?.id;
      if (!relation?.id || seen.has(relation.id) || (issue.id !== from && issue.id !== to)) continue;
      seen.add(relation.id);
      const path = `/issues/${index}/relations`;
      const type = RELATION_TYPES.get(relation.type);
      // A state-filtered snapshot can still name an endpoint in another state.
      const canResolve = ids.has(from) && (ids.has(to) || (mappedState && typeof to === 'string' && to));
      if (!canResolve || from === to || !type) {
        unsupported.push({ path, reason: 'Linear relation has an unavailable endpoint or unsupported type' });
        continue;
      }
      if (relation.type === 'similar') {
        unsupported.push({ path, reason: 'Linear similar relation imported as related-to' });
      }
      if (!dependencies.has(from)) dependencies.set(from, []);
      dependencies.get(from).push({ ref: to, type });
    }
  }
  return dependencies;
}

function issueCustomFields(issue) {
  const { estimate, priorityLabel, cycle } = issue;
  return Object.fromEntries([
    ['Estimate', Number.isFinite(estimate) ? estimate : undefined],
    ['Priority', priorityLabel === 'No priority' ? undefined : priorityLabel],
    ['Project', issue.project?.name],
    ['Cycle', cycle?.name || (Number.isFinite(cycle?.number) ? `Cycle ${cycle.number}` : undefined)],
    ['Project Milestone', issue.projectMilestone?.name],
    ['Canceled', issue.canceledAt ? true : undefined],
  ].filter(([, value]) => value !== undefined && value !== null && value !== ''));
}

export function parseLinearApi({ team, issues }, fields, { mappedState = false } = {}) {
  const selected = new Set(fields);
  const include = part => selected.size === 0 || selected.has(part);
  const stateNames = new Map();
  for (const { state } of issues) {
    if (typeof state?.id === 'string' && state.id && typeof state.name === 'string' && state.name.trim() &&
        !stateNames.has(state.id)) stateNames.set(state.id, state.name.trim());
  }
  const stateTitles = distinctTaskListTitles(stateNames);
  const unmapped = new Set();
  const columns = new Set();
  const unsupported = [];
  const dependencies = include('dependencies') ? issueDependencies(issues, unsupported, mappedState) : new Map();
  const tasks = issues.map((issue, index) => {
    const column = stateTitles.get(issue.state?.id) || issue.state?.name || 'Issues';
    if (!stateTitles.has(issue.state?.id) || !/^[\da-f]{8}(?:-[\da-f]{4}){3}-[\da-f]{12}$/i.test(issue.state.id)) {
      unmapped.add(column);
    }
    columns.add(column);
    if (include('labels') && issue.labels?.pageInfo?.hasNextPage) {
      unsupported.push({ path: `/issues/${index}/labels`, reason: 'Only the first 50 Linear labels were imported for this issue' });
    }
    const { attachments, links } = include('attachments')
      ? issueFiles(issue, include('comments'), index, unsupported) : { attachments: [], links: [] };
    return {
      ref: issue.id,
      externalId: issue.id,
      title: issue.title,
      column_name: column,
      description: [include('description') ? issue.description : '', ...links].filter(Boolean).join('\n\n'),
      ...(attachments.length ? { attachments } : {}),
      ...(dependencies.has(issue.id) ? { dependencies: dependencies.get(issue.id) } : {}),
      ...(include('subtasks') && (issue.parent === null || (typeof issue.parent?.id === 'string' && issue.parent.id))
        ? { parent_ref: issue.parent?.id ?? null } : {}),
      ...(include('labels') && Array.isArray(issue.labels?.nodes) ? {
        tags: issue.labels.nodes.map(label => label?.name).filter(Boolean),
      } : {}),
      ...(include('comments') && Array.isArray(issue.comments) ? {
        // Linear returns newest first, so a reply can precede its root.
        comments: issue.comments.filter(comment => typeof comment?.body === 'string' && comment.body.trim())
          .sort((a, b) => Number(Boolean(a.parentId)) - Number(Boolean(b.parentId)))
          .map(comment => ({
            ref: comment.id, text: comment.body, date: comment.createdAt, author: comment.user?.name,
            ...(comment.parentId ? { reply_to: comment.parentId } : {}),
          })),
      } : {}),
      ...(include('people') && issue.assignee?.name ? { owner_username: issue.assignee.name } : {}),
      ...(include('people') && issue.creator?.name ? { requested_by: issue.creator.name } : {}),
      ...(include('custom-fields') ? { custom_fields: issueCustomFields(issue) } : {}),
      ...(include('dates') ? {
        date_creation: issue.createdAt, date_started: issue.startedAt, date_end: issue.completedAt || issue.canceledAt, date_due: issue.dueDate,
      } : {}),
    };
  });
  const scrum = include('scrum') ? linearApiScrumPlanning(issues) : null;
  return {
    importStatusIds: Object.fromEntries([...stateTitles].filter(([, title]) => !unmapped.has(title))
      .map(([id, title]) => [title, id])),
    board: { name: team.name }, columns: [...columns].map(title => ({ title })), tasks, unsupported,
    ...(scrum?.transfer ? { scrumTransfer: scrum.transfer } : {}),
    ...(scrum?.losses.length ? { scrumLosses: scrum.losses } : {}),
  };
}
