export function parseModifiedSince(value) {
  if (typeof value !== 'string' ||
      !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{1,3})?(?:Z|[+-]\d{2}:\d{2})$/.test(value)) return null;
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? null : date;
}

export async function removedBoardCardIds(cache, boardId, since) {
  const recent = { $gte: since };
  const [inactive, departures] = await Promise.all([
    cache.getCards({
      boardId,
      $or: [
        { deletedAt: recent },
        { archived: true, archivedAt: recent },
      ],
    }, { fields: { _id: 1 } }),
    cache.getActivities({
      createdAt: recent,
      $or: [
        { boardId, activityType: { $in: ['archivedCard', 'deleteCard'] } },
        { oldBoardId: boardId, activityType: 'moveCardBoard' },
      ],
    }, { fields: { cardId: 1 } }),
  ]);
  const ids = new Set([
    ...inactive.map(card => card._id),
    ...departures.map(event => event.cardId).filter(id => typeof id === 'string'),
  ]);
  if (!ids.size) return [];
  // A card can be restored or moved back after an earlier departure.
  const active = await cache.getCards({
    _id: { $in: [...ids] }, boardId, archived: false, deletedAt: null,
  }, { fields: { _id: 1 } });
  for (const card of active) ids.delete(card._id);
  return [...ids].sort();
}
