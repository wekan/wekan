'use strict';

function pendingTodoistOccurrence(card, source) {
  const since = source?.todoistStateSince;
  return source?.type === 'todoistapi' && source.writeBack === true && since instanceof Date &&
    card?.archived === true && !card.deletedAt && card.syncSourceType === 'todoistapi' &&
    card.archivedAt instanceof Date && card.archivedAt >= since &&
    card.archivedAt.getTime() !== card.syncArchivedFromSourceAt?.getTime() &&
    card.syncTodoistOccurrence?.since?.getTime() === since.getTime() && Boolean(card.syncTodoistOccurrence.date);
}

const completionFields = {
  todoistapi: 'todoistCompletionSince',
  googletasks: 'googleTasksCompletionSince',
  mstodo: 'msTodoCompletionSince',
  trellolist: 'trelloCompletionSince',
  gitlab: 'gitlabCompletionSince',
};
const SCOPED_ARCHIVE_SOURCES = Object.keys(completionFields);

function isLocallyArchivedSyncTask(card) {
  return card?.archived === true && !card.deletedAt && SCOPED_ARCHIVE_SOURCES.includes(card.syncSourceType) &&
    typeof card.syncExternalId === 'string' && card.syncExternalId.length > 0 &&
    (card.syncSourceType !== 'todoistapi' || !card.syncExternalId.startsWith('todoist-project:')) &&
    card.archivedAt instanceof Date && card.archivedAt.getTime() !== card.syncArchivedFromSourceAt?.getTime();
}

function pendingScopedTaskArchive(card, source) {
  if (pendingTodoistOccurrence(card, source)) return true;
  if (!isLocallyArchivedSyncTask(card) || card.syncSourceType !== source?.type || source.writeBack !== true) return false;
  const since = source[completionFields[source.type]];
  return since instanceof Date && card.archivedAt >= since &&
    (source.type !== 'todoistapi' || !card.syncTodoistOccurrence);
}

module.exports = { SCOPED_ARCHIVE_SOURCES, isLocallyArchivedSyncTask, pendingScopedTaskArchive, pendingTodoistOccurrence };
