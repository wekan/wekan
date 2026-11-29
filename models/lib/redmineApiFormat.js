export function parseRedmineApi({ project, issues }, fields) {
  const selected = new Set(fields);
  const include = part => selected.size === 0 || selected.has(part);
  const columns = new Set();
  const tasks = issues.map(issue => {
    const status = issue.status?.name || 'Issues';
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
    return {
      ref: id,
      externalId: id,
      title: issue.subject,
      description: (include('description') && issue.description) || '',
      column_name: status,
      tags: include('labels') && issue.tracker?.name ? [issue.tracker.name] : [],
      ...(include('subtasks') && issue.parent?.id ? { parent_ref: String(issue.parent.id) } : {}),
      ...(include('people') && issue.assigned_to?.name ? { owner_username: issue.assigned_to.name } : {}),
      ...(include('people') && issue.author?.name ? { requested_by: issue.author.name } : {}),
      ...(include('dates') && issue.created_on ? { date_creation: issue.created_on } : {}),
      ...(include('dates') && issue.start_date ? { date_started: issue.start_date } : {}),
      ...(include('dates') && issue.due_date ? { date_due: issue.due_date } : {}),
      ...(include('dates') && issue.closed_on ? { date_end: issue.closed_on } : {}),
      ...(include('dates') && issue.spent_hours > 0 ? { spent_hours: Number(issue.spent_hours) } : {}),
      custom_fields: customFields,
    };
  });
  return { board: { name: project.name }, columns: [...columns].map(title => ({ title })), tasks };
}
