function timestamp(value) {
  if (!/^\d{1,15}$/.test(String(value ?? ''))) return undefined;
  const date = new Date(Number(value));
  return Number.isFinite(date.getTime()) ? date.toISOString() : undefined;
}

export function parseClickUpApi({ list, tasks }, fields) {
  const selected = new Set(fields);
  const include = part => selected.size === 0 || selected.has(part);
  const columns = new Set();
  const cards = tasks.map(task => {
    const column = task.status?.status || 'Tasks';
    columns.add(column);
    return {
      ref: task.id,
      externalId: task.id,
      title: task.name,
      column_name: column,
      description: include('description') ? (task.markdown_description || task.description || '') : '',
      ...(include('subtasks') && typeof task.parent === 'string' ? { parent_ref: task.parent } : {}),
      ...(include('labels') && Array.isArray(task.tags) ? { tags: task.tags.map(tag => tag?.name).filter(Boolean) } : {}),
      ...(include('people') && Array.isArray(task.assignees) ? {
        owner_username: task.assignees[0]?.email || task.assignees[0]?.username,
      } : {}),
      ...(include('dates') ? {
        date_creation: timestamp(task.date_created), date_due: timestamp(task.due_date),
        date_started: timestamp(task.start_date), date_end: timestamp(task.date_closed),
      } : {}),
    };
  });
  return { board: { name: list.name }, columns: [...columns].map(title => ({ title })), tasks: cards };
}
