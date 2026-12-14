import { createHash } from 'node:crypto';
import { Mongo } from 'meteor/mongo';
import { Meteor } from 'meteor/meteor';
import Lists from '/models/lists';
import Checklists from '/models/checklists';
import ChecklistItems from '/models/checklistItems';
import { ensureIndex } from '/server/lib/mongoStartup';

const { syncDetailSourceKey } = require('/models/lib/listSyncSourceIdentity');

export const PlankaChecklistDeletes = new Mongo.Collection('plankaChecklistDeletes');
PlankaChecklistDeletes.deny({ insert: () => true, update: () => true, remove: () => true });

Meteor.startup(async () => {
  await ensureIndex(PlankaChecklistDeletes, { boardId: 1, cardId: 1, sourceKey: 1 });
});

export function plankaChecklistHash(title, tasks) {
  return createHash('sha256').update(JSON.stringify([title, tasks])).digest('hex');
}

export async function rememberPlankaChecklistDeletion(row, card, isItem) {
  const sourceKey = syncDetailSourceKey(card?.syncSourceKey, card?.syncChecklistSourceKey);
  if (!row.plankaRemoteId || !card || card.archived || card.deletedAt ||
      row.boardId !== card.boardId || row.plankaSyncSourceKey !== sourceKey) return;
  const list = await Lists.findOneAsync({ _id: card.listId, boardId: card.boardId,
    'syncSource.type': 'planka', 'syncSource.writeBack': true, 'syncSource.fields': 'checklists' });
  if (!list) return;
  const scope = { boardId: card.boardId, cardId: card._id, plankaSyncSourceKey: sourceKey };
  const parent = isItem ? await Checklists.findOneAsync({ ...scope, _id: row.checklistId }) : row;
  if (!parent?.plankaRemoteId) return;
  let previousHash;
  if (isItem) {
    previousHash = plankaChecklistHash(row.plankaSyncTitle, row.plankaSyncFinished);
  } else {
    const children = await ChecklistItems.find({ ...scope, checklistId: row._id,
      plankaRemoteId: { $exists: true } }).fetchAsync();
    previousHash = plankaChecklistHash(row.plankaSyncTitle, children.map(child =>
      [child.plankaRemoteId, child.plankaSyncTitle, child.plankaSyncFinished]).sort());
  }
  await PlankaChecklistDeletes.upsertAsync({ _id: `${isItem ? 'task' : 'list'}:${row._id}` }, { $setOnInsert: {
    boardId: card.boardId, listId: card.listId, cardId: card._id, sourceKey,
    externalCardId: card.syncExternalId, remoteListId: parent.plankaRemoteId,
    ...(isItem ? { remoteTaskId: row.plankaRemoteId } : {}),
    localId: row._id, previousHash,
  } });
}
