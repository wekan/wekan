export function parseLinearApi({ team, issues }, fields) {
  const selected = new Set(fields);
  const include = part => selected.size === 0 || selected.has(part);
  const columns = new Set();
  const unsupported = [];
  const tasks = issues.map((issue, index) => {
    const column = issue.state?.name || 'Issues';
    columns.add(column);
    if (include('labels') && issue.labels?.pageInfo?.hasNextPage) {
      unsupported.push({ path: `/issues/${index}/labels`, reason: 'Only the first 50 Linear labels were imported for this issue' });
    }
    return {
      ref: issue.id,
      externalId: issue.id,
      title: issue.title,
      column_name: column,
      description: include('description') ? issue.description || '' : '',
      ...(include('subtasks') && issue.parent?.id ? { parent_ref: issue.parent.id } : {}),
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
      ...(include('dates') ? {
        date_creation: issue.createdAt, date_started: issue.startedAt, date_end: issue.completedAt, date_due: issue.dueDate,
      } : {}),
    };
  });
  return { board: { name: team.name }, columns: [...columns].map(title => ({ title })), tasks, unsupported };
}
