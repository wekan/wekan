import { FIZZY_TRIAGE, FIZZY_NOT_NOW, FIZZY_DONE, orderedColumns } from './fizzyFormat.js';

function fizzyDate(value) {
  return typeof value === 'string' && /^\d{4}-\d{2}-\d{2}T/.test(value) && Number.isFinite(Date.parse(value))
    ? value : undefined;
}

function plainDescription(text) {
  return text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
    .replace(/[\\`*_{}\[\]#|~]/g, '\\$&');
}

export function parseFizzyApi({ board, columns, tasks: source }, fields) {
  const namesTaken = new Set([FIZZY_TRIAGE, FIZZY_NOT_NOW, FIZZY_DONE]);
  const listedIds = new Set(columns.map(column => column.id));
  const unlisted = new Map();
  for (const { column, closed, postponed } of source) {
    if (closed === true || postponed === true || !column?.id || !column.name || listedIds.has(column.id)) continue;
    const previous = unlisted.get(column.id);
    unlisted.set(column.id, previous === undefined || previous === column.name ? column.name : null);
  }
  const knownColumns = [...columns, ...[...unlisted].flatMap(([id, name]) => name ? [{ id, name }] : [])];
  const sourceNames = new Set(knownColumns.map(column => column.name));
  const nextSuffix = new Map();
  const byId = new Map(knownColumns.map(({ id, name }) => {
    let title = name;
    if (namesTaken.has(title)) {
      let suffix = nextSuffix.get(name) || 2;
      do {
        title = name + ' (' + suffix + ')';
        suffix += 1;
      } while (namesTaken.has(title) || sourceNames.has(title));
      nextSuffix.set(name, suffix);
    }
    namesTaken.add(title);
    return [id, title];
  }));
  const used = new Set();
  const includeSteps = !fields?.length || fields.includes('checklists');
  const tasks = source.map(card => {
    const column = card.closed === true ? FIZZY_DONE : card.postponed === true ? FIZZY_NOT_NOW
      : byId.get(card.column?.id) || FIZZY_TRIAGE;
    used.add(column);
    const steps = includeSteps && Array.isArray(card.steps) ? card.steps.map((step, sort) => ({
      externalId: step.id, title: step.content, sort, isFinished: step.completed,
    })) : undefined;
    const people = (!fields?.length || fields.includes('people')) && Array.isArray(card.assignees)
      ? card.assignees : [];
    const assigneeNames = Object.fromEntries(people.map(person => ['fizzy:' + person.id, person.name]));
    return {
      externalId: card.id, ref: card.id, title: card.title.trim(),
      ...(people.length ? { assignees: Object.keys(assigneeNames), assigneeNames } : {}),
      column_name: column, swimlane_name: 'Default',
      ...(typeof card.description === 'string' ? { description: plainDescription(card.description) } : {}),
      ...(typeof card.closed === 'boolean' ? { dueComplete: card.closed, due_complete: card.closed } : {}),
      ...(Array.isArray(card.tags) && card.tags.every(tag => typeof tag === 'string' && tag.trim())
        ? { tags: card.tags.map(tag => tag.trim()) } : {}),
      ...(steps ? { fizzySteps: steps } : {}),
      ...(steps?.length ? { checklists: [{ title: 'Steps',
        items: steps.map(step => ({ title: step.title, done: step.isFinished })) }] } : {}),
      ...((!fields?.length || fields.includes('comments')) && Array.isArray(card.comments) ? {
        comments: card.comments.map(comment => ({
          externalId: 'fizzy:' + comment.id,
          text: plainDescription(comment.text),
          date: fizzyDate(comment.created_at),
          ...(typeof comment.author === 'string' ? { author: comment.author.trim() } : {}),
        })),
      } : {}),
      ...((!fields?.length || fields.includes('attachments')) && Array.isArray(card.attachments)
        ? { attachments: card.attachments } : {}),
      date_creation: fizzyDate(card.created_at),
      date_modified: fizzyDate(card.last_active_at),
    };
  });
  return { board: { name: board.name }, columns: orderedColumns(byId.values(), used).map(title => ({ title })),
    // Sync only accepts columns confirmed by the board's column endpoint.
    importStatusIds: Object.fromEntries([...byId].flatMap(([id, title]) =>
      listedIds.has(id) && typeof id === 'string' && /^[a-z0-9]{1,64}$/i.test(id) ? [[title, id]] : [])),
    swimlanes: [{ title: 'Default' }], tasks };
}
