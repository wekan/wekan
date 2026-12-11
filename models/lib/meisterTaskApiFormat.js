import { quireDate as parseDate } from './quireCsvFormat.js';
import { importedColor } from './importedTaskPlan.js';

export function parseMeisterTaskApi({ project, sections, tasks: source, subtasksIncomplete, detailsIncomplete, people = [] }) {
  const names = new Map(sections.map(section => [section.id, section.name.trim()]));
  const columns = new Set(names.values());
  const peopleNames = new Map();
  const personCounts = new Map();
  for (const person of Array.isArray(people) ? people : []) {
    if (!Number.isSafeInteger(person?.id) || typeof person?.name !== 'string' || !person.name.trim()) continue;
    const name = person.name.trim();
    peopleNames.set(person.id, name);
    personCounts.set(name, (personCounts.get(name) || 0) + 1);
  }
  const memberKey = id => {
    const name = peopleNames.get(id);
    return personCounts.get(name) > 1 ? name + ' (MeisterTask #' + id + ')' : name;
  };
  const tasks = source.map(item => {
    const column = names.get(item.section_id) || (typeof item.section_name === 'string' && item.section_name.trim()) || 'Imported';
    columns.add(column);
    const id = String(item.id);
    const due = parseDate(item.due);
    const complete = item.status === 2 || item.status === 18;
    const spent = Number.isSafeInteger(item.tracked_time) && item.tracked_time >= 0 ? item.tracked_time / 3600 : undefined;
    const comments = Array.isArray(item.comments) ? item.comments.flatMap(comment => {
      if (!Number.isSafeInteger(comment?.id) || comment.id < 1 ||
          typeof comment.text !== 'string' || !comment.text.trim()) return [];
      const record = { externalId: 'meistertask:' + comment.id, text: comment.text, date: parseDate(comment.created_at) };
      const personId = comment.person_id;
      const name = peopleNames.get(personId);
      if (name) return [{ ...record, author: memberKey(personId), authorName: name }];
      if (Number.isSafeInteger(personId) && personId > 0) record.authorUnavailable = true;
      return [record];
    }) : undefined;
    const tags = Array.isArray(item.labels) && item.labels.every(label => typeof label?.name === 'string' && label.name.trim())
      ? item.labels.map(label => {
        const name = label.name.trim();
        const color = importedColor(label.color);
        return color ? { name, color } : name;
      }) : undefined;
    return {
      externalId: id, ref: id, title: item.name.trim(), column_name: column, swimlane_name: 'Default',
      ...(typeof item.notes === 'string' || item.notes === null ? { description: item.notes || '' } : {}),
      ...(item.parentId === null || Number.isSafeInteger(item.parentId) ? { parent_ref: item.parentId === null ? null : String(item.parentId) } : {}),
      date_creation: parseDate(item.created_at), date_due: due,
      ...(due || item.due === null ? { dueDate: due || '' } : {}),
      dueComplete: complete, due_complete: complete,
      ...(peopleNames.has(item.assigned_to_id) ? { owner_username: memberKey(item.assigned_to_id) } : {}),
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
