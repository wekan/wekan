import { quireDate, QUIRE_PRIORITIES } from './quireCsvFormat.js';

const text = value => typeof value === 'string' ? value.trim() : '';

export function parseQuireApi({ project, tasks: source }) {
  const columns = new Set();
  const warnings = [];
  const tasks = source.map(item => {
    const status = text(item.status?.name) || 'Imported';
    const due = quireDate(item.due);
    const start = quireDate(item.start);
    const completed = Number.isSafeInteger(item.status?.value) && item.status.value >= 0
      ? item.status.value >= 100 : undefined;
    const priority = Number.isInteger(item.priority?.value) ? QUIRE_PRIORITIES[item.priority.value + 1] : undefined;
    const dependencies = [
      ...(Array.isArray(item.predecessorRefs) ? item.predecessorRefs
        .filter(link => text(link?.oid)).map(link => ({ ref: link.oid, type: 'is-blocked-by' })) : []),
      ...(Array.isArray(item.successorRefs) ? item.successorRefs
        .filter(link => text(link?.oid)).map(link => ({ ref: link.oid, type: 'blocks' })) : []),
    ];
    const people = Array.isArray(item.assignees) ? item.assignees.map(person => text(person?.name)).filter(Boolean) : [];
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
      description: typeof item.description === 'string' ? item.description : '',
      swimlane_name: 'Default',
      date_creation: quireDate(item.createdAt),
      date_started: start, date_due: due,
      ...(start || item.start === null ? { startDate: start || '' } : {}),
      ...(due || item.due === null ? { dueDate: due || '' } : {}),
      ...(completed === undefined ? {} : { dueComplete: completed, due_complete: completed }),
      ...(priority ? { custom_fields: { Priority: priority } } : {}),
      ...(people.length ? { owner_username: people[0], assignees: people.slice(1) } : {}),
      tags: Array.isArray(item.tags) ? item.tags.map(tag => text(tag?.name)).filter(Boolean) : [],
      dependencies,
      ...(comments ? { comments } : {}),
    };
  });
  return {
    board: { name: text(project.name) || 'Imported Quire project' },
    columns: Array.from(columns, title => ({ title })),
    swimlanes: [{ name: 'Default' }],
    tasks, warnings,
  };
}
