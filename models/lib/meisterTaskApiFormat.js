import { quireDate as parseDate } from './quireCsvFormat.js';

export function parseMeisterTaskApi({ project, sections, tasks: source, subtasksIncomplete, detailsIncomplete }) {
  const names = new Map(sections.map(section => [section.id, section.name.trim()]));
  const columns = new Set(names.values());
  const tasks = source.map(item => {
    const column = names.get(item.section_id) || (typeof item.section_name === 'string' && item.section_name.trim()) || 'Imported';
    columns.add(column);
    const id = String(item.id);
    const due = parseDate(item.due);
    const complete = item.status === 2 || item.status === 18;
    const spent = Number.isSafeInteger(item.tracked_time) && item.tracked_time >= 0 ? item.tracked_time / 3600 : undefined;
    const comments = Array.isArray(item.comments) ? item.comments.flatMap(comment =>
      Number.isSafeInteger(comment?.id) && comment.id > 0 && typeof comment.text === 'string' && comment.text.trim()
        ? [{ externalId: 'meistertask:' + comment.id, text: comment.text, date: parseDate(comment.created_at) }] : []) : undefined;
    const tags = Array.isArray(item.labels) && item.labels.every(label => typeof label?.name === 'string' && label.name.trim())
      ? item.labels.map(label => label.name.trim()) : undefined;
    return {
      externalId: id, ref: id, title: item.name.trim(), column_name: column, swimlane_name: 'Default',
      ...(typeof item.notes === 'string' || item.notes === null ? { description: item.notes || '' } : {}),
      ...(item.parentId === null || Number.isSafeInteger(item.parentId) ? { parent_ref: item.parentId === null ? null : String(item.parentId) } : {}),
      date_creation: parseDate(item.created_at), date_due: due,
      ...(due || item.due === null ? { dueDate: due || '' } : {}),
      dueComplete: complete, due_complete: complete,
      ...(comments ? { comments } : {}),
      ...(tags ? { tags } : {}),
      ...(spent === undefined ? {} : { spentTime: spent, spent_hours: spent }),
    };
  });
  return { board: { name: project.name.trim() }, columns: [...columns].map(title => ({ title })),
    swimlanes: [{ name: 'Default' }], tasks,
    warnings: [
      ...(subtasksIncomplete ? [{ path: '/tasks', reason: 'MeisterTask subtask lists were unavailable or only partly read.' }] : []),
      ...(detailsIncomplete ? [{ path: '/tasks', reason: 'MeisterTask comments or labels were unavailable or only partly read.' }] : []),
    ],
  };
}
