import { ReactiveCache } from '/imports/reactiveCache';
const { liveAttachments } = require('/models/lib/attachmentSoftDelete');

export async function restCardRelatedCounts(cards, cache = ReactiveCache) {
  const counts = new Map(cards.map(card => [card._id, {
    commentsCount: 0,
    lastCommentAt: null,
    checklistItemsTotal: 0,
    checklistItemsFinished: 0,
    attachmentsCount: 0,
  }]));
  if (!counts.size) return counts;

  const cardIds = { $in: [...counts.keys()] };
  const [comments, items, attachments] = await Promise.all([
    cache.getCardComments({ cardId: cardIds }, { fields: { cardId: 1, createdAt: 1 } }),
    cache.getChecklistItems({ cardId: cardIds }, { fields: { cardId: 1, isFinished: 1 } }),
    cache.getAttachments(liveAttachments({ 'meta.cardId': cardIds }), { fields: { 'meta.cardId': 1 } }),
  ]);
  for (const comment of comments) {
    const card = counts.get(comment.cardId);
    card.commentsCount++;
    if (comment.createdAt && (!card.lastCommentAt || comment.createdAt > card.lastCommentAt)) {
      card.lastCommentAt = comment.createdAt;
    }
  }
  for (const item of items) {
    const card = counts.get(item.cardId);
    card.checklistItemsTotal++;
    if (item.isFinished === true) card.checklistItemsFinished++;
  }
  for (const attachment of attachments) {
    counts.get(attachment.meta.cardId).attachmentsCount++;
  }
  return counts;
}
