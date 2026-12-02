import Cards from '/models/cards';
import { planSyncedDependencies } from '/models/lib/listSyncDependencies';
import { syncSourceKey } from '/models/lib/listSyncSourceIdentity';

export async function syncDependencies({ list, sourceKey, tasks, assertCurrent, requireComplete = false, notionCrossSources = false }) {
  const taskById = new Map(tasks.map(task => [String(task.externalId), task]));
  const scope = { boardId: list.boardId, listId: list._id, syncSourceKey: sourceKey, archived: { $ne: true } };
  const cards = await Cards.find({ ...scope, syncExternalId: { $in: [...taskById.keys()] } }, {
    transform: null, fields: { syncExternalId: 1, cardDependencies: 1, syncDependencyKeys: 1 },
  }).fetchAsync();
  const cardIdByExternalId = new Map(cards.map(card => [card.syncExternalId, card._id]));
  const ambiguous = new Set();
  if (notionCrossSources) {
    const wanted = new Map();
    for (const task of tasks) {
      for (const dependency of task.dependencies || []) {
        if (!dependency.notionSourceId || !dependency.notionPageId) continue;
        const key = syncSourceKey({ type: 'notionapi', projectKey: dependency.notionSourceId });
        wanted.set(JSON.stringify([key, dependency.notionPageId]), {
          key, pageId: dependency.notionPageId, ref: dependency.ref,
        });
      }
    }
    if (wanted.size) {
      const pairs = [...wanted.values()];
      const targets = await Cards.find({
        boardId: list.boardId, syncSourceType: 'notionapi', archived: { $ne: true }, deletedAt: null,
        syncSourceKey: { $in: [...new Set(pairs.map(pair => pair.key))] },
        syncExternalId: { $in: [...new Set(pairs.map(pair => pair.pageId))] },
      }, { transform: null, fields: { syncSourceKey: 1, syncExternalId: 1 } }).fetchAsync();
      for (const target of targets) {
        const pair = wanted.get(JSON.stringify([target.syncSourceKey, target.syncExternalId]));
        if (!pair) continue;
        if (cardIdByExternalId.has(pair.ref)) ambiguous.add(pair.ref);
        cardIdByExternalId.set(pair.ref, target._id);
      }
    }
  }
  const previousTargets = new Map();
  if (notionCrossSources) {
    const ids = new Set(cards.flatMap(card => (card.cardDependencies || []).map(edge => edge.cardId).filter(Boolean)));
    if (ids.size) {
      const targets = await Cards.find({ _id: { $in: [...ids] }, boardId: list.boardId,
        syncSourceType: 'notionapi', syncSourceKey: { $ne: sourceKey },
      }, { transform: null, fields: { syncSourceKey: 1 } }).fetchAsync();
      for (const target of targets) previousTargets.set(target._id, target.syncSourceKey);
    }
  }
  let updated = 0;
  for (const card of cards) {
    const task = taskById.get(card.syncExternalId);
    if (requireComplete && !Array.isArray(task.dependencies)) continue;
    if (task.dependencies?.some(dependency => ambiguous.has(dependency.ref))) continue;
    const preserveTargets = new Set();
    if (previousTargets.size) {
      const checked = new Set((task.checkedRelationSourceIds || [])
        .map(projectKey => syncSourceKey({ type: 'notionapi', projectKey })));
      for (const edge of card.cardDependencies || []) {
        const key = previousTargets.get(edge.cardId);
        if (key && !checked.has(key)) preserveTargets.add(edge.cardId);
      }
    }
    const changes = planSyncedDependencies(card, task.dependencies, cardIdByExternalId, preserveTargets);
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
