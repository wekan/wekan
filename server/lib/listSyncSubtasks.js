import Cards from '/models/cards';
const { cardParentIds, parentFields, collectAllAncestorIds, wouldCreateParentCycle } = require('/models/lib/cardParents');

const { exactFieldSelector } = require('/models/lib/exactFieldSelector');

export async function syncSubtasks({ list, sourceKey, tasks, assertCurrent, preserveMissing = false, googleTaskParentSince }) {
  const taskById = new Map(tasks.map(task => [String(task.externalId), task]));
  const scope = { boardId: list.boardId, listId: list._id, syncSourceKey: sourceKey, archived: { $ne: true } };
  const fields = { parentId: 1, parentIds: 1 };
  const cards = await Cards.find({ ...scope, syncExternalId: { $in: [...taskById.keys()] } }, {
    transform: null, fields: { ...fields, syncExternalId: 1, syncParentId: 1,
      ...(googleTaskParentSince ? { googleTaskParentBaseline: 1 } : {}) },
  }).fetchAsync();
  const ids = new Map(cards.map(card => [card.syncExternalId, card._id]));
  const updated = new Set();

  async function write(card, parents, owned) {
    await assertCurrent();
    const selector = { ...scope, _id: card._id, syncExternalId: card.syncExternalId,
      parentId: card.parentId ?? { $exists: false },
      parentIds: card.parentIds ?? { $exists: false },
      syncParentId: card.syncParentId ?? { $exists: false } };
    const next = parentFields(parents);
    if (owned) next.syncParentId = owned;
    const modifier = { $set: next, ...(!owned ? { $unset: { syncParentId: '' } } : {}) };
    if (!await Cards.updateAsync(selector, modifier, { removeEmptyStrings: false })) {
      throw new Error('Sync subtask state changed');
    }
    Object.assign(card, next);
    if (!owned) delete card.syncParentId;
    updated.add(card._id);
  }

  const pendingGoogleParent = card => {
    const baseline = card.googleTaskParentBaseline;
    if (!googleTaskParentSince || baseline?.since?.getTime() !== googleTaskParentSince.getTime()) return false;
    const parent = taskById.get(card.syncExternalId).parent_ref;
    if (parent === undefined || (parent || '') !== baseline.parent) return false;
    const wanted = ids.get(parent);
    const parents = cardParentIds(card);
    return parents.length !== (wanted ? 1 : 0) || parents[0] !== wanted;
  };

  // Remove obsolete Sync edges before adding replacements, so a hierarchy
  // that changed direction upstream can also change direction locally.
  for (const card of cards) {
    if (pendingGoogleParent(card)) continue;
    const parent = taskById.get(card.syncExternalId).parent_ref;
    if (preserveMissing && parent === undefined) continue;
    const wanted = ids.get(parent);
    if (card.syncParentId && card.syncParentId !== wanted) {
      await write(card, cardParentIds(card).filter(id => id !== card.syncParentId), '');
    }
  }
  for (const card of cards) {
    if (pendingGoogleParent(card)) continue;
    const wanted = ids.get(taskById.get(card.syncExternalId).parent_ref);
    const parents = cardParentIds(card);
    if (!wanted || parents.includes(wanted)) continue;
    const ancestors = await collectAllAncestorIds([wanted], frontier =>
      Cards.find({ _id: { $in: frontier } }, { transform: null, fields }).fetchAsync());
    if (wouldCreateParentCycle(card._id, wanted, ancestors)) {
      throw new Error('A source subtask conflicts with the WeKan card hierarchy');
    }
    await write(card, [...parents, wanted], wanted);
  }
  if (googleTaskParentSince) {
    for (const card of cards) {
      const parent = taskById.get(card.syncExternalId).parent_ref;
      const wanted = ids.get(parent);
      const parents = cardParentIds(card);
      if (parent === undefined || (parent && !wanted) || parents.length > 1 || (parents[0] || '') !== (wanted || '')) continue;
      const previous = card.googleTaskParentBaseline;
      const sameGeneration = previous?.since?.getTime() === googleTaskParentSince.getTime();
      if (sameGeneration && previous.parent === (parent || '')) continue;
      const next = { googleTaskParentBaseline: { since: googleTaskParentSince, parent: parent || '' } };
      if (wanted && sameGeneration && previous.parent !== parent) next.syncParentId = wanted;
      await assertCurrent();
      const tracked = ['syncExternalId', 'parentId', 'parentIds', 'syncParentId', 'googleTaskParentBaseline'];
      if (!await Cards.updateAsync({ ...scope, _id: card._id, ...exactFieldSelector(card, tracked) },
        { $set: next }, { removeEmptyStrings: false })) throw new Error('Sync subtask state changed');
    }
  }
  return updated.size;
}
