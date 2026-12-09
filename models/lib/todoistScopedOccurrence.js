'use strict';

function pendingTodoistOccurrence(card, source) {
  const since = source?.todoistStateSince;
  return source?.type === 'todoistapi' && source.writeBack === true && since instanceof Date &&
    card?.archived === true && !card.deletedAt && card.syncSourceType === 'todoistapi' &&
    card.archivedAt instanceof Date && card.archivedAt >= since &&
    card.archivedAt.getTime() !== card.syncArchivedFromSourceAt?.getTime() &&
    card.syncTodoistOccurrence?.since?.getTime() === since.getTime() && Boolean(card.syncTodoistOccurrence.date);
}

module.exports = { pendingTodoistOccurrence };
