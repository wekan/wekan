import { EJSON } from 'meteor/ejson';
import Boards from '/models/boards';
import Cards from '/models/cards';
import { revisionSelector } from '/server/lib/restRevision';

export async function boardLabelSnapshot(board, labelId) {
  const index = (board.labels || []).findIndex(label => label._id === labelId);
  if (index < 0) return null;
  const cards = await Cards.find({ boardId: board._id, labelIds: labelId },
    { fields: { _id: 1 }, sort: { _id: 1 } }).fetchAsync();
  return { label: board.labels[index], index, cardIds: cards.map(card => card._id) };
}

export async function applyBoardLabelHistory(row, content) {
  const scope = { _id: row.boardId };
  const board = await Boards.findOneAsync(scope, { transform: null });
  if (!board) return false;
  const { entityId: labelId } = row;
  const existing = (board.labels || []).find(label => label._id === labelId);
  const selector = revisionSelector(Boards, scope, board);
  if (!content) {
    if (!existing) return true;
    if (!EJSON.equals(existing, row.previousContent?.label)) return false;
    return Boolean(await Boards.updateAsync(selector, { $pull: { labels: { _id: labelId } } }));
  }
  if (content.label?._id !== labelId || !Array.isArray(content.cardIds) ||
      !content.cardIds.every(id => typeof id === 'string') ||
      !Number.isSafeInteger(content.index) || content.index < 0) return false;
  if (existing && !EJSON.equals(existing, content.label)) return false;
  if (!existing && !await Boards.updateAsync(selector, {
    $push: { labels: { $each: [content.label], $position: content.index } },
  })) return false;
  await Cards.updateAsync({ _id: { $in: content.cardIds }, boardId: row.boardId },
    { $addToSet: { labelIds: labelId } }, { multi: true });
  return true;
}
