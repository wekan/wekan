import { FIZZY_TRIAGE, FIZZY_NOT_NOW, FIZZY_DONE, orderedColumns } from './fizzyFormat.js';

function fizzyDate(value) {
  return typeof value === 'string' && /^\d{4}-\d{2}-\d{2}T/.test(value) && Number.isFinite(Date.parse(value))
    ? value : undefined;
}

function plainDescription(text) {
  return text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
    .replace(/[\\`*_{}\[\]#|~]/g, '\\$&');
}

export function parseFizzyApi({ board, columns, tasks: source }) {
  const byId = new Map(columns.map(column => [column.id, column.name]));
  const used = new Set();
  const tasks = source.map(card => {
    const column = card.closed === true ? FIZZY_DONE : card.postponed === true ? FIZZY_NOT_NOW
      : byId.get(card.column?.id) || card.column?.name || FIZZY_TRIAGE;
    used.add(column);
    return {
      externalId: card.id, ref: card.id, title: card.title.trim(),
      column_name: column, swimlane_name: 'Default',
      ...(typeof card.description === 'string' ? { description: plainDescription(card.description) } : {}),
      ...(typeof card.closed === 'boolean' ? { dueComplete: card.closed, due_complete: card.closed } : {}),
      ...(Array.isArray(card.tags) && card.tags.every(tag => typeof tag === 'string' && tag.trim())
        ? { tags: card.tags.map(tag => tag.trim()) } : {}),
      date_creation: fizzyDate(card.created_at),
      date_modified: fizzyDate(card.last_active_at),
    };
  });
  return { board: { name: board.name }, columns: orderedColumns(byId.values(), used).map(title => ({ title })),
    swimlanes: [{ title: 'Default' }], tasks };
}
