import Cards from '/models/cards';
const { planGoogleTaskOrder } = require('/models/lib/googleTaskOrder');
const { exactFieldSelector } = require('/models/lib/exactFieldSelector');

export async function syncGoogleTaskOrder({ list, sourceKey, tasks, assertCurrent }) {
  const scope = { boardId: list.boardId, listId: list._id, archived: { $ne: true }, deletedAt: null };
  const tracked = ['swimlaneId', 'sort', 'syncExternalId', 'syncSourceKey'];
  const cards = await Cards.find(scope, { transform: null,
    fields: Object.fromEntries(tracked.map(field => [field, 1])) }).fetchAsync();
  const changes = planGoogleTaskOrder(cards, tasks, sourceKey);
  for (const { card, sort } of changes) {
    await assertCurrent();
    if (!await Cards.updateAsync({ ...scope, _id: card._id, ...exactFieldSelector(card, tracked) }, { $set: { sort } })) {
      throw new Error('Card positions changed during Google Tasks Sync.');
    }
  }
  return changes.length;
}
