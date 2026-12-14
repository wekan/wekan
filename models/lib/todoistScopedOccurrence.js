'use strict';

function pendingTodoistOccurrence(card, source) {
  const since = source?.todoistStateSince;
  return source?.type === 'todoistapi' && source.writeBack === true && since instanceof Date &&
    card?.archived === true && !card.deletedAt && card.syncSourceType === 'todoistapi' &&
    card.archivedAt instanceof Date && card.archivedAt >= since &&
    card.archivedAt.getTime() !== card.syncArchivedFromSourceAt?.getTime() &&
    card.syncTodoistOccurrence?.since?.getTime() === since.getTime() && Boolean(card.syncTodoistOccurrence.date);
}

function isLocallyArchivedTodoistTask(card) {
  return card?.archived === true && !card.deletedAt && card.syncSourceType === 'todoistapi' &&
    typeof card.syncExternalId === 'string' && !card.syncExternalId.startsWith('todoist-project:') &&
    card.archivedAt instanceof Date && card.archivedAt.getTime() !== card.syncArchivedFromSourceAt?.getTime();
}

function pendingTodoistArchive(card, source) {
  return pendingTodoistOccurrence(card, source) || (source?.type === 'todoistapi' && source.writeBack === true &&
    source.todoistCompletionSince instanceof Date && isLocallyArchivedTodoistTask(card) &&
    card.archivedAt >= source.todoistCompletionSince && !card.syncTodoistOccurrence);
}

module.exports = { isLocallyArchivedTodoistTask, pendingTodoistArchive, pendingTodoistOccurrence };
