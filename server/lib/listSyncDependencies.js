import Cards from '/models/cards';
import { planSyncedDependencies } from '/models/lib/listSyncDependencies';

export async function syncDependencies({ list, sourceKey, tasks, assertCurrent, requireComplete = false }) {
  const taskById = new Map(tasks.map(task => [String(task.externalId), task]));
  const scope = { boardId: list.boardId, listId: list._id, syncSourceKey: sourceKey, archived: { $ne: true } };
  const cards = await Cards.find({ ...scope, syncExternalId: { $in: [...taskById.keys()] } }, {
    transform: null, fields: { syncExternalId: 1, cardDependencies: 1, syncDependencyKeys: 1 },
  }).fetchAsync();
  const cardIdByExternalId = new Map(cards.map(card => [card.syncExternalId, card._id]));
  let updated = 0;
  for (const card of cards) {
    const task = taskById.get(card.syncExternalId);
    if (requireComplete && !Array.isArray(task.dependencies)) continue;
    const changes = planSyncedDependencies(card, task.dependencies, cardIdByExternalId);
    if (!changes) continue;
    await assertCurrent();
    const selector = { ...scope, _id: card._id, syncExternalId: card.syncExternalId,
      cardDependencies: card.cardDependencies ?? { $exists: false },
      syncDependencyKeys: card.syncDependencyKeys ?? { $exists: false } };
    if (!await Cards.updateAsync(selector, { $set: changes })) {
      throw new Error('Sync dependency state changed');
    }
    updated += 1;
  }
  return updated;
}
