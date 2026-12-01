const { cardParentIds } = require('./cardParents');

function isActiveTask(task) {
  return task?.status === 'needsAction' && task.deleted !== true &&
    task.hidden !== true && !task.assignmentInfo;
}

function googleTaskParent(task) {
  if (task?.parent == null) return '';
  if (typeof task.parent === 'string' && task.parent) return task.parent;
  return undefined;
}

/**
 * Google has one parent per task. Only a card with an unambiguous change
 * from an agreed baseline can send an update.
 */
function planGoogleTaskParentMove(card, cardsById, targets, since) {
  if (card.archived || card.deletedAt) return undefined;
  const baseline = card.googleTaskParentBaseline;
  if (baseline?.since?.getTime() !== since.getTime()) return undefined;
  const source = targets.get(card.syncExternalId);
  if (!isActiveTask(source?.task) || googleTaskParent(source.task) !== baseline.parent) return undefined;

  const parents = cardParentIds(card);
  if (parents.length > 1) return undefined;
  const localParent = cardsById.get(parents[0]);
  const parentTarget = targets.get(localParent?.syncExternalId);
  if (parents.length && (!localParent || localParent._id === card._id ||
      localParent.archived || localParent.deletedAt ||
      parentTarget?.listId !== source.listId || !isActiveTask(parentTarget?.task))) return undefined;

  const parent = parentTarget?.task.id || '';
  if (parent === baseline.parent) return undefined;
  return { listId: source.listId, task: source.task, parent, localParent };
}

module.exports = { googleTaskParent, planGoogleTaskParentMove };
