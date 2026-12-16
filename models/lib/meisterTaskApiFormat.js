import { distinctTaskListTitles } from './taskListTitles.js';
import { quireDate as parseDate } from './quireCsvFormat.js';
import { importedColor } from './importedTaskPlan.js';

import { hostedAttachmentLink } from './apiImport/meistertaskapi.js';

export function parseMeisterTaskApi({
  project, sections, tasks: source, subtasksIncomplete, detailsIncomplete, people = [], workIntervals, intervalsUnavailable,
}, fields) {
  const wants = field => !fields?.length || fields.includes(field);
  const names = distinctTaskListTitles(new Map(sections.map(section => [section.id, section.name.trim()])));
  const columns = new Set(names.values());
  const sectionIds = new Map([...names]
    .filter(([id]) => Number.isSafeInteger(id) && id > 0)
    .map(([id, title]) => [title, String(id)]));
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
  const logsByTask = new Map();
  let invalidIntervals = 0;
  if (wants('dates') && Array.isArray(workIntervals)) {
    for (const interval of workIntervals) {
      if (interval?.finished_at === null) continue;
      const start = Date.parse(parseDate(interval?.started_at));
      const end = Date.parse(parseDate(interval?.finished_at));
      if (!Number.isSafeInteger(interval?.task_id) || !Number.isFinite(start) || !Number.isFinite(end) || end < start) {
        invalidIntervals += 1;
        continue;
      }
      const personId = interval.person_id;
      const author = wants('people') && memberKey(personId);
      const log = { seconds: Math.round((end - start) / 1000), day: interval.started_at.slice(0, 10),
        ...(author ? { author, authorName: peopleNames.get(personId) } : {}) };
      if (!logsByTask.has(interval.task_id)) logsByTask.set(interval.task_id, []);
      logsByTask.get(interval.task_id).push(log);
    }
  }
  let skippedAttachments = 0;
  const tasks = source.map(item => {
    const column = names.get(item.section_id) || (typeof item.section_name === 'string' && item.section_name.trim()) || 'Imported';
    // A fallback name can coincide with a real section without belonging to it.
    if (!names.has(item.section_id)) sectionIds.delete(column);
    columns.add(column);
    const id = String(item.id);
    const due = parseDate(item.due);
    const complete = item.status === 2 || item.status === 18;
    const worklogs = logsByTask.get(item.id);
    const tracked = Number.isSafeInteger(item.tracked_time) && item.tracked_time >= 0 ? item.tracked_time : undefined;
    const spent = worklogs ? Math.max(tracked ?? 0, worklogs.reduce((sum, log) => sum + log.seconds, 0)) / 3600
      : tracked === undefined ? undefined : tracked / 3600;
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
    const links = new Set();
    if (wants('attachments') && wants('description') && Array.isArray(item.attachments)) {
      if (Number.isSafeInteger(item.attachmentsSkipped) && item.attachmentsSkipped > 0) skippedAttachments += item.attachmentsSkipped;
      for (const file of item.attachments) {
        const link = hostedAttachmentLink(file);
        if (link) links.add(link);
        else skippedAttachments += 1;
      }
    }
    const description = typeof item.notes === 'string' || item.notes === null ? item.notes || '' : undefined;
    return {
      externalId: id, ref: id, title: item.name.trim(), column_name: column, swimlane_name: 'Default',
      ...(description !== undefined || links.size ? { description: [description, ...links].filter(Boolean).join('\n\n') } : {}),
      ...(item.parentId === null || Number.isSafeInteger(item.parentId) ? { parent_ref: item.parentId === null ? null : String(item.parentId) } : {}),
      date_creation: parseDate(item.created_at), date_due: due,
      ...(due || item.due === null ? { dueDate: due || '' } : {}),
      dueComplete: complete, due_complete: complete,
      ...(peopleNames.has(item.assigned_to_id) ? { owner_username: memberKey(item.assigned_to_id) } : {}),
      ...(comments ? { comments } : {}),
      ...(tags ? { tags } : {}),
      ...(spent === undefined ? {} : { spentTime: spent, spent_hours: spent }),
      ...(worklogs?.length ? { worklogs } : {}),
    };
  });
  return { board: { name: project.name.trim() }, columns: [...columns].map(title => ({ title })),
    importStatusIds: Object.fromEntries(sectionIds),
    swimlanes: [{ name: 'Default' }], tasks,
    warnings: [
      ...(wants('dates') && intervalsUnavailable ? [{ path: '/workIntervals', reason: 'MeisterTask work intervals were unavailable.' }] : []),
      ...(invalidIntervals ? [{ path: '/workIntervals', reason: 'Invalid MeisterTask work intervals were skipped.' }] : []),
      ...(skippedAttachments ? [{ path: '/tasks', reason: 'MeisterTask attachment links from outside its hosted download path were skipped.' }] : []),
      ...(subtasksIncomplete ? [{ path: '/tasks', reason: 'MeisterTask subtask lists were unavailable or only partly read.' }] : []),
      ...(detailsIncomplete ? [{ path: '/tasks', reason: 'MeisterTask comments, labels, or attachments were unavailable or only partly read.' }] : []),
    ],
  };
}
