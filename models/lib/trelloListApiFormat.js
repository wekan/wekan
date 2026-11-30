// One Trello list as models/lib/apiImport/trellolist.js fetched it -
// { trello: true, list: { id, name }, cards: [...] } - in the shape the
// generalized importer and List Sync read: each card a task, its Trello id
// its externalId (models/lib/listSyncReconcile.js), an archived card
// archived. Pure: tests/apiSyncSources.test.cjs.
const TRELLO_COLORS = new Set(['green', 'yellow', 'orange', 'red', 'purple', 'blue', 'sky', 'lime', 'pink', 'black']);

export function trelloSyncDate(value, field) {
  if (value === undefined) return undefined;
  if (value === null) return '';
  const timestamp = typeof value === 'string' && /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{3})?Z$/.test(value)
    ? Date.parse(value) : NaN;
  if (Number.isFinite(timestamp)) {
    const date = new Date(timestamp).toISOString();
    if (date === value || date.replace('.000Z', 'Z') === value) return date;
  }
  throw new Error(`Trello returned an invalid ${field} date`);
}

export function addTrelloSyncDates(data, tasks, fields = []) {
  if (!fields.includes('startDate') && !fields.includes('dueDate')) return tasks;
  const byId = new Map(data.cards.map(card => [card?.id, card]));
  return tasks.map(task => {
    const card = byId.get(task.externalId);
    const dates = {};
    for (const [field, remote] of [['startDate', 'start'], ['dueDate', 'due']]) {
      if (!fields.includes(field)) continue;
      const date = trelloSyncDate(card?.[remote], remote);
      if (date !== undefined) dates[field] = date;
    }
    return { ...task, ...dates };
  });
}

export function parseTrelloListApi(input) {
  const data = typeof input === 'string' ? JSON.parse(input) : input;
  if (!data || data.trello !== true || !Array.isArray(data.cards) || !data.list) {
    throw new Error('Trello list data must be what the Trello list fetch gave: { trello: true, list, cards: [...] }');
  }
  const column = String(data.list.name || 'Trello').trim() || 'Trello';
  const tasks = [];
  const unsupported = [];
  [...data.cards].sort((a, b) => (Number(a && a.pos) || 0) - (Number(b && b.pos) || 0)).forEach((card, index) => {
    if (!card || typeof card !== 'object' || typeof card.id !== 'string' || !card.id) {
      unsupported.push({ path: `/cards/${index}`, reason: 'a Trello card without an id is not imported' });
      return;
    }
    const task = {
      ref: card.id,
      externalId: card.id,
      title: String(card.name || '').trim() || 'Trello card',
      description: typeof card.desc === 'string' ? card.desc : '',
      column_name: column,
      swimlane_name: 'Default',
      tags: (Array.isArray(card.labels) ? card.labels : [])
        .filter(label => label && (label.name || label.color))
        .map(label => ({ name: String(label.name || label.color), ...(TRELLO_COLORS.has(label.color) ? { color: label.color } : {}) })),
    };
    if (typeof card.due === 'string' && !Number.isNaN(Date.parse(card.due))) {
      task.date_due = new Date(card.due).toISOString();
      if (card.dueComplete === true) task.due_complete = true;
    }
    if (card.closed === true) task.archived = true;
    tasks.push(task);
  });
  return { board: { name: column }, columns: [{ title: column }], swimlanes: [{ name: 'Default' }], tasks,
    warnings: [], unsupported };
}
