import Cards from '/models/cards';
const { planGoogleTaskOrder, googleTaskOrderGroups, googleTaskOrderSignature } = require('/models/lib/googleTaskOrder');
const { exactFieldSelector } = require('/models/lib/exactFieldSelector');

export async function syncGoogleTaskOrder({ list, sourceKey, tasks, assertCurrent, since, cardScope, dryRun = false, markChanged }) {
  const scope = { boardId: list.boardId, listId: list._id, archived: { $ne: true }, deletedAt: null };
  const tracked = ['swimlaneId', 'sort', 'syncExternalId', 'syncSourceKey'];
  if (since) tracked.push('googleTaskOrderBaseline');
  const cards = await Cards.find(scope, { transform: null,
    fields: Object.fromEntries(tracked.map(field => [field, 1])) }).fetchAsync();
  const selectedIds = cardScope ? new Set((await Cards.find({ ...scope, ...cardScope },
    { fields: { _id: 1 } }).fetchAsync()).map(card => card._id)) : undefined;
  const selected = selectedIds ? new Set(cards.filter(card => selectedIds.has(card._id) && card.syncSourceKey === sourceKey)
    .map(card => card.syncExternalId)) : undefined;
  const pending = new Set();
  if (since) {
    for (const group of googleTaskOrderGroups(cards, tasks, sourceKey)) {
      const signature = googleTaskOrderSignature(group);
      const selectedSiblings = selected ? group.siblings.filter(card => selected.has(card.syncExternalId)) : group.siblings;
      if (selectedSiblings.every(card => card.googleTaskOrderBaseline?.since?.getTime() === since.getTime() &&
          card.googleTaskOrderBaseline.signature === signature)) {
        for (const card of selectedSiblings) pending.add(card.syncExternalId);
      }
    }
  }
  const changes = selected
    ? planGoogleTaskOrder(cards, tasks, sourceKey, new Set([...selected].filter(id => !pending.has(id))))
    : planGoogleTaskOrder(cards, tasks.filter(task => !pending.has(task.externalId)), sourceKey);
  const writeScope = { ...scope, ...cardScope };
  for (const { card, sort } of changes) {
    if (!dryRun) {
      await assertCurrent();
      if (!await Cards.updateAsync({ ...writeScope, _id: card._id, ...exactFieldSelector(card, tracked) }, { $set: { sort } })) {
        throw new Error('Card positions changed during Google Tasks Sync.');
      }
      card.sort = sort;
    }
    markChanged?.(card._id);
  }
  if (!dryRun && since) {
    for (const group of googleTaskOrderGroups(cards, tasks, sourceKey)) {
      if (group.siblings.some((card, index) => card.syncExternalId !== group.remote[index])) continue;
      const signature = googleTaskOrderSignature(group);
      for (const card of group.siblings) {
        if (selectedIds && !selectedIds.has(card._id)) continue;
        const baseline = card.googleTaskOrderBaseline;
        if (baseline?.since?.getTime() === since.getTime() && baseline.signature === signature) continue;
        await assertCurrent();
        if (!await Cards.updateAsync({ ...writeScope, _id: card._id, ...exactFieldSelector(card, tracked) },
          { $set: { googleTaskOrderBaseline: { since, signature } } })) {
          throw new Error('Card positions changed during Google Tasks Sync.');
        }
      }
    }
  }
  return changes.length;
}
