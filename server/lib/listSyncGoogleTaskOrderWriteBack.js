import Cards from '/models/cards';
import { moveTask } from '/models/lib/apiImport/googletasks';

const { cardParentIds } = require('/models/lib/cardParents');
const { exactFieldSelector } = require('/models/lib/exactFieldSelector');
const { googleTaskOrderGroups, googleTaskOrderSignature, planGoogleTaskOrderMoves } = require('/models/lib/googleTaskOrder');

export async function writeGoogleTaskOrder({ scope, sourceKey, since, cards, tasks, targets, credential, request, assertCurrent, remaining, selected, cardScope }) {
  const localByExternalId = new Map(cards.map(card => [card.syncExternalId, card]));
  const taskOrder = new Map(tasks.map(task => [task.externalId, task.googleTaskOrder]));
  const counts = new Map();
  for (const { listId, task } of targets.values()) {
    if (task.status !== 'needsAction' || task.deleted) continue;
    const key = JSON.stringify([listId, task.parent ?? '']);
    counts.set(key, (counts.get(key) || 0) + 1);
  }
  let sent = 0;
  for (const group of googleTaskOrderGroups(cards, tasks, sourceKey)) {
    const { remote, siblings, listId, parent } = group;
    if (counts.get(JSON.stringify([listId, parent])) !== remote.length) continue;
    const signature = googleTaskOrderSignature(group);
    const parentCard = localByExternalId.get(parent);
    if (parent && !parentCard) continue;
    if (siblings.some((card, index) => {
      const baseline = card.googleTaskOrderBaseline;
      const task = targets.get(card.syncExternalId)?.task;
      const parents = cardParentIds(card);
      const needsBaseline = !selected || selected.has(card.syncExternalId);
      return (needsBaseline && (baseline?.since?.getTime() !== since.getTime() || baseline.signature !== signature)) ||
        task?.status !== 'needsAction' || task.hidden || task.deleted || task.assignmentInfo || !task.etag ||
        (task.parent ?? '') !== parent || task.position !== taskOrder.get(card.syncExternalId)?.position ||
        parents.length !== (parent ? 1 : 0) || parents[0] !== parentCard?._id ||
        (index > 0 && card.sort === siblings[index - 1].sort);
    })) continue;

    const local = siblings.map(card => card.syncExternalId);
    const moves = planGoogleTaskOrderMoves(remote, remote, local, selected);
    if (!moves.length || moves.length > remaining - sent) continue;

    const tracked = ['syncExternalId', 'swimlaneId', 'sort', 'parentId', 'parentIds', 'googleTaskOrderBaseline'];
    for (const { id, previous } of moves) {
      // Check the whole order so an intervening drag cannot turn the next
      // request into a write based on outdated positions.
      const checks = siblings.map(card => ({ _id: card._id, ...exactFieldSelector(card, tracked) }));
      await assertCurrent();
      const matched = await Cards.find({ ...scope, archived: { $ne: true }, deletedAt: null, $or: checks }).countAsync();
      if (matched !== siblings.length) throw new Error('Card positions changed during Google Tasks write-back.');
      if (cardScope && !await Cards.findOneAsync({ ...scope, ...cardScope, _id: localByExternalId.get(id)._id,
        syncExternalId: id }, { fields: { _id: 1 } })) throw new Error('The selected Google Tasks card moved.');
      await assertCurrent();
      const task = await moveTask(credential, listId, targets.get(id).task, request, { parent, previous });
      targets.set(id, { listId, task });
      sent += 1;
    }
  }
  return sent;
}
