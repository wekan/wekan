import Cards from '/models/cards';
const { planGoogleTaskOrder, googleTaskOrderGroups, googleTaskOrderSignature } = require('/models/lib/googleTaskOrder');
const { exactFieldSelector } = require('/models/lib/exactFieldSelector');

export async function syncGoogleTaskOrder({ list, sourceKey, tasks, assertCurrent, since }) {
  const scope = { boardId: list.boardId, listId: list._id, archived: { $ne: true }, deletedAt: null };
  const tracked = ['swimlaneId', 'sort', 'syncExternalId', 'syncSourceKey'];
  if (since) tracked.push('googleTaskOrderBaseline');
  const cards = await Cards.find(scope, { transform: null,
    fields: Object.fromEntries(tracked.map(field => [field, 1])) }).fetchAsync();
  const pending = new Set();
  if (since) {
    for (const group of googleTaskOrderGroups(cards, tasks, sourceKey)) {
      const signature = googleTaskOrderSignature(group);
      if (group.siblings.every(card => card.googleTaskOrderBaseline?.since?.getTime() === since.getTime() &&
          card.googleTaskOrderBaseline.signature === signature)) {
        for (const id of group.remote) pending.add(id);
      }
    }
  }
  const changes = planGoogleTaskOrder(cards, tasks.filter(task => !pending.has(task.externalId)), sourceKey);
  for (const { card, sort } of changes) {
    await assertCurrent();
    if (!await Cards.updateAsync({ ...scope, _id: card._id, ...exactFieldSelector(card, tracked) }, { $set: { sort } })) {
      throw new Error('Card positions changed during Google Tasks Sync.');
    }
    card.sort = sort;
  }
  if (since) {
    for (const group of googleTaskOrderGroups(cards, tasks, sourceKey)) {
      if (group.siblings.some((card, index) => card.syncExternalId !== group.remote[index])) continue;
      const signature = googleTaskOrderSignature(group);
      for (const card of group.siblings) {
        const baseline = card.googleTaskOrderBaseline;
        if (baseline?.since?.getTime() === since.getTime() && baseline.signature === signature) continue;
        await assertCurrent();
        if (!await Cards.updateAsync({ ...scope, _id: card._id, ...exactFieldSelector(card, tracked) },
          { $set: { googleTaskOrderBaseline: { since, signature } } })) {
          throw new Error('Card positions changed during Google Tasks Sync.');
        }
      }
    }
  }
  return changes.length;
}
