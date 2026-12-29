import { ReactiveCache } from '/imports/reactiveCache';

// Keep both checklist collections on their parent card's board.
export function registerChecklistBoardHooks(collection) {
  collection.before.insert(async (userId, doc) => {
    if (doc.cardId) {
      const card = await ReactiveCache.getCard(doc.cardId);
      if (card) {
        doc.boardId = card.boardId;
      }
    }
  });

  collection.before.update(async (userId, doc, fieldNames, modifier) => {
    const newCardId = modifier && modifier.$set && modifier.$set.cardId;
    if (newCardId && newCardId !== doc.cardId) {
      const card = await ReactiveCache.getCard(newCardId);
      if (card) {
        modifier.$set.boardId = card.boardId;
      }
    }
  });
}
