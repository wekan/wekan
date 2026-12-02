import { createHash } from 'node:crypto';
import Cards from '/models/cards';
import Checklists from '/models/checklists';
import ChecklistItems from '/models/checklistItems';

// The identity survives renames and reordering. Include the source and card
// so an unrelated board or a later sync source cannot claim these documents.
function checklistId(parts) {
  return createHash('sha256').update(JSON.stringify(parts)).digest('hex');
}

async function mirrorRow(collection, identity, data, fields, assertCurrent) {
  const local = await collection.findOneAsync(identity);
  if (!local) {
    await assertCurrent();
    await collection.direct.upsertAsync(identity, { $setOnInsert: { ...identity, ...data, createdAt: new Date() } });
    return;
  }
  const updates = {};
  const guard = { ...identity };
  for (const [field, baseline] of fields) {
    if (local[field] !== local[baseline] || local[field] === data[field]) continue;
    guard[field] = local[field];
    guard[baseline] = local[baseline];
    updates[field] = data[field];
    updates[baseline] = data[field];
  }
  if (!Object.keys(updates).length) return;
  await assertCurrent();
  await collection.direct.updateAsync(guard, { $set: updates });
}

export async function syncPlankaChecklists({ card, scope, task, assertCurrent }) {
  if (!task?.plankaChecklists?.length) return;
  const assertCard = async () => {
    await assertCurrent();
    if (!await Cards.findOneAsync({
      ...scope, _id: card._id, syncExternalId: card.syncExternalId, archived: { $ne: true },
    }, { fields: { _id: 1 } })) throw new Error('Card moved while synchronizing Planka checklists.');
  };
  const shared = { boardId: scope.boardId, cardId: card._id };
  for (const [sort, list] of task.plankaChecklists.entries()) {
    const id = checklistId(['planka-checklist', scope.syncSourceKey, card._id, list.externalId]);
    await mirrorRow(Checklists, { _id: id, ...shared },
      { title: list.title, plankaSyncTitle: list.title, sort },
      [['title', 'plankaSyncTitle']], assertCard);
    for (const [itemSort, item] of list.items.entries()) {
      const itemId = checklistId(['planka-item', id, item.externalId]);
      await mirrorRow(ChecklistItems, { _id: itemId, checklistId: id, ...shared },
        { title: item.title, plankaSyncTitle: item.title, isFinished: item.isFinished,
          plankaSyncFinished: item.isFinished, sort: itemSort },
        [['title', 'plankaSyncTitle'], ['isFinished', 'plankaSyncFinished']], assertCard);
    }
  }
}
