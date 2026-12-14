import Cards from '/models/cards';
import { planSyncedDependencies } from '/models/lib/listSyncDependencies';
import { linkedSyncSource, syncSourceKey, mappedListSourceKeyPattern, zenkitCollectionStageKeyPattern } from '/models/lib/listSyncSourceIdentity';

function notionDataSourceKey(key) {
  const source = linkedSyncSource(key, 'notionapi');
  return source && syncSourceKey({ ...source, projectKey: source.projectKey.split('/')[0] });
}

// A scoped key inserts /status before the closing quote of the project key.
function scopedNotionKeyPattern(key) {
  const prefix = key.slice(0, -2).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  return '^' + prefix + '/';
}

export async function syncDependencies({ list, sourceKey, tasks, assertCurrent, requireComplete = false, notionCrossSources = false, cardScope, dryRun = false, markChanged }) {
  const taskById = new Map(tasks.map(task => [String(task.externalId), task]));
  const listScope = { boardId: list.boardId, listId: list._id, syncSourceKey: sourceKey, archived: { $ne: true } };
  const scope = { ...listScope, ...cardScope };
  const cards = await Cards.find({ ...scope, syncExternalId: { $in: [...taskById.keys()] } }, {
    transform: null, fields: { syncExternalId: 1, cardDependencies: 1, syncDependencyKeys: 1 },
  }).fetchAsync();
  const mappedReferenceKeys = zenkitCollectionStageKeyPattern(sourceKey) ||
    (['redmineapi', 'vikunjaapi'].includes(list.syncSource?.type) ? mappedListSourceKeyPattern(sourceKey) : undefined);
  const resolveOmittedTargets = mappedReferenceKeys || ['quireapi', 'businessmapapi'].includes(list.syncSource?.type);
  const referenceScope = mappedReferenceKeys
    ? { boardId: list.boardId, archived: { $ne: true }, syncSourceKey: { $regex: mappedReferenceKeys } } : listScope;
  const referenceIds = new Set(taskById.keys());
  if (resolveOmittedTargets) {
    for (const task of tasks) {
      for (const edge of task.dependencies || []) referenceIds.add(edge.ref);
    }
  }
  const references = cardScope || resolveOmittedTargets ? await Cards.find({
    ...referenceScope, deletedAt: null, syncSourceType: list.syncSource.type,
    syncExternalId: { $in: [...referenceIds] },
  }, { transform: null, fields: { syncExternalId: 1, syncSourceKey: 1 } }).fetchAsync() : cards;
  const cardIdByExternalId = new Map();
  const ambiguous = new Set();
  const verifiedTargets = new Map();
  for (const card of references) {
    if ((cardScope || resolveOmittedTargets) && cardIdByExternalId.has(card.syncExternalId)) ambiguous.add(card.syncExternalId);
    cardIdByExternalId.set(card.syncExternalId, card._id);
    if (cardScope || mappedReferenceKeys) verifiedTargets.set(card.syncExternalId, {
      _id: card._id, syncExternalId: card.syncExternalId,
      ...(mappedReferenceKeys ? { syncSourceKey: card.syncSourceKey } : { listId: list._id, syncSourceKey: sourceKey }),
    });
  }
  const ownNotionKey = notionCrossSources ? notionDataSourceKey(sourceKey) : undefined;
  if (notionCrossSources) {
    const wanted = new Map();
    for (const task of tasks) {
      for (const dependency of task.dependencies || []) {
        const key = dependency.notionSourceId
          ? syncSourceKey({ type: 'notionapi', projectKey: dependency.notionSourceId }) : ownNotionKey;
        const pageId = dependency.notionSourceId ? dependency.notionPageId : dependency.ref;
        if (!key || !pageId) continue;
        wanted.set(JSON.stringify([key, pageId]), { key, pageId, ref: dependency.ref });
      }
    }
    if (wanted.size) {
      const pairs = [...wanted.values()];
      const keys = [...new Set(pairs.map(pair => pair.key))];
      const targets = await Cards.find({
        boardId: list.boardId, syncSourceType: 'notionapi', archived: { $ne: true }, deletedAt: null,
        $or: [{ syncSourceKey: { $in: keys } }, ...keys.map(key => ({
          syncSourceKey: { $regex: scopedNotionKeyPattern(key) },
        }))],
        syncExternalId: { $in: [...new Set(pairs.map(pair => pair.pageId))] },
      }, { transform: null, fields: { syncSourceKey: 1, syncExternalId: 1 } }).fetchAsync();
      for (const target of targets) {
        const pair = wanted.get(JSON.stringify([notionDataSourceKey(target.syncSourceKey), target.syncExternalId]));
        if (!pair) continue;
        const existing = cardIdByExternalId.get(pair.ref);
        if (existing && existing !== target._id) ambiguous.add(pair.ref);
        cardIdByExternalId.set(pair.ref, target._id);
        if (cardScope) verifiedTargets.set(pair.ref, {
          _id: target._id, syncExternalId: pair.pageId, syncSourceKey: target.syncSourceKey,
        });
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
      for (const target of targets) previousTargets.set(target._id, notionDataSourceKey(target.syncSourceKey));
    }
  }
  const mappedList = ['linearapi', 'businessmapapi', 'quireapi'].includes(list.syncSource?.type) && mappedListSourceKeyPattern(sourceKey);
  let updated = 0;
  for (const card of cards) {
    const task = taskById.get(card.syncExternalId);
    if (requireComplete && !Array.isArray(task.dependencies)) continue;
    if (task.dependencies?.some(dependency => ambiguous.has(dependency.ref))) continue;
    const preserveTargets = new Set();
    if (previousTargets.size) {
      const checked = new Set((task.checkedRelationSourceIds || [])
        .map(projectKey => syncSourceKey({ type: 'notionapi', projectKey })));
      if (ownNotionKey && Array.isArray(task.dependencies)) checked.add(ownNotionKey);
      for (const edge of card.cardDependencies || []) {
        const key = previousTargets.get(edge.cardId);
        if (key && !checked.has(key)) preserveTargets.add(edge.cardId);
      }
    }
    const incompleteTypes = mappedReferenceKeys || mappedList ? [
      ...(task.incompleteDependencyTypes || []),
      ...(task.dependencies || []).filter(edge => !cardIdByExternalId.has(edge.ref)).map(edge => edge.type),
    ] : resolveOmittedTargets ? task.incompleteDependencyTypes : undefined;
    const changes = planSyncedDependencies(card, task.dependencies, cardIdByExternalId, preserveTargets, incompleteTypes);
    if (!changes) continue;
    if (dryRun) {
      markChanged?.(card._id);
      updated += 1;
      continue;
    }
    await assertCurrent();
    if (cardScope || mappedReferenceKeys) {
      const pairs = new Map();
      for (const { ref } of task.dependencies || []) {
        const target = verifiedTargets.get(ref);
        if (target) pairs.set(target._id, target);
      }
      if (pairs.size && await Cards.find({ boardId: list.boardId, archived: { $ne: true },
        deletedAt: null, syncSourceType: list.syncSource.type,
        $or: [...pairs.values()] }, { fields: { _id: 1 } }).countAsync() !== pairs.size) {
        throw new Error('A synced dependency target moved.');
      }
    }
    const selector = { ...scope, _id: card._id, syncExternalId: card.syncExternalId,
      cardDependencies: card.cardDependencies ?? { $exists: false },
      syncDependencyKeys: card.syncDependencyKeys ?? { $exists: false } };
    if (!await Cards.updateAsync(selector, { $set: changes })) {
      throw new Error('Sync dependency state changed');
    }
    updated += 1;
    markChanged?.(card._id);
  }
  return updated;
}
