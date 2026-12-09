import Cards from '/models/cards';
import { recurringOccurrence } from '/models/lib/apiImport/todoistapi';

const { exactFieldSelector } = require('/models/lib/exactFieldSelector');

export async function syncTodoistOccurrences({ list, sourceKey, source, sourceTasks, assertCurrent, cardScope, markChanged }) {
  const since = source.todoistStateSince;
  const byId = new Map(sourceTasks.map(task => [task.id, task]));
  const parents = new Set(sourceTasks.map(task => task.parent_id).filter(Boolean));
  const scope = { boardId: list.boardId, listId: list._id, syncSourceKey: sourceKey, syncSourceType: 'todoistapi', ...cardScope };
  const tracked = ['archived', 'archivedAt', 'syncArchivedFromSourceAt', 'syncTodoistOccurrence'];
  const cards = await Cards.find({ ...scope, syncExternalId: { $in: [...byId.keys()] } },
    { fields: Object.fromEntries(['syncExternalId', ...tracked].map(field => [field, 1])) }).fetchAsync();
  let changed = 0;
  for (const card of cards) {
    const task = byId.get(card.syncExternalId);
    const date = recurringOccurrence(task);
    const previous = card.syncTodoistOccurrence;
    const sameConfiguration = previous?.since?.getTime() === since.getTime();
    const advanced = date && sameConfiguration && previous.date !== date;
    const localClose = card.archived === true && card.archivedAt >= since &&
      card.archivedAt?.getTime() !== card.syncArchivedFromSourceAt?.getTime();
    const restore = advanced && localClose && !parents.has(card.syncExternalId);
    if (card.archived && !restore) continue;
    if (date && sameConfiguration && previous.date === date) continue;
    if (!date && (!previous || task.checked !== false ||
        (task.due !== null && task.due?.is_recurring !== false))) continue;
    const update = date
      ? { $set: { syncTodoistOccurrence: { since, date }, ...(restore ? { archived: false } : {}) },
        ...(restore ? { $unset: { archivedAt: '' } } : {}) }
      : { $unset: { syncTodoistOccurrence: '' } };
    await assertCurrent();
    const updated = await Cards.updateAsync({ ...scope, _id: card._id, syncExternalId: card.syncExternalId,
      ...exactFieldSelector(card, tracked) }, update);
    if (updated) {
      changed += 1;
      markChanged?.(card._id);
    }
  }
  return changed;
}
