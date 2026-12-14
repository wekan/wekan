import { createHash } from 'node:crypto';
import { Mongo } from 'meteor/mongo';
import { Meteor } from 'meteor/meteor';
import { ensureIndex } from '/server/lib/mongoStartup';

// Public comments are physically removed from their collection. Keep only the
// acknowledged remote identity and a comparison hash until Sync can act.
const { syncDetailSourceKey } = require('/models/lib/listSyncSourceIdentity');

export const PlankaCommentDeletes = new Mongo.Collection('plankaCommentDeletes');
PlankaCommentDeletes.deny({ insert: () => true, update: () => true, remove: () => true });

Meteor.startup(async () => {
  await ensureIndex(PlankaCommentDeletes, { boardId: 1, cardId: 1, sourceKey: 1 });
});

export function plankaCommentTextHash(text) {
  return createHash('sha256').update(text).digest('hex');
}

export async function rememberPlankaCommentDeletion(comment, card) {
  const baseline = comment.plankaCommentSentBaseline;
  if (!baseline || !comment.plankaSentCommentId || !card || card.archived ||
      syncDetailSourceKey(card.syncSourceKey, baseline.sourceKey) !== baseline.sourceKey || card.syncExternalId !== baseline.cardId ||
      card.boardId !== comment.boardId) return;
  await PlankaCommentDeletes.upsertAsync({ _id: comment._id }, { $setOnInsert: {
    boardId: card.boardId, listId: card.listId, cardId: card._id,
    sourceKey: baseline.sourceKey, externalCardId: baseline.cardId,
    remoteId: comment.plankaSentCommentId, previousHash: plankaCommentTextHash(baseline.text),
  } });
}
