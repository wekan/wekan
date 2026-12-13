import CardCommentReactions from '/models/cardCommentReactions';
import Boards from '/models/boards';
import Cards from '/models/cards';
import CardComments from '/models/cardComments';
import { listException } from '/server/lib/listPermissionGate';
import { allowIsBoardMemberCommentOnly } from '/server/lib/utils';
import { tripCanaryDeny } from '/server/lib/canary';
import { denyBoardRepoint } from '/server/lib/boardRepointGuard';

const { assignedOnlyAllowsCard } = require('/models/lib/boardCardScope');
const { denyForeignReactionChange } = require('/models/lib/reactionOwnership');

async function canChangeReaction(userId, doc) {
  const comment = await CardComments.findOneAsync(
    { _id: doc.cardCommentId, cardId: doc.cardId, boardId: doc.boardId },
    { fields: { _id: 1 } },
  );
  if (!comment) return false;
  const card = await Cards.findOneAsync({ _id: doc.cardId, boardId: doc.boardId });
  if (!card) return false;
  const board = await Boards.findOneAsync(card.boardId);
  if (!assignedOnlyAllowsCard(board, userId, card)) return false;
  const exception = await listException(userId, board, card.listId, 'comment');
  if (exception === undefined) return allowIsBoardMemberCommentOnly(userId, board);
  if (!exception) {
    try {
      require('/server/lib/securityLog').record({
        key: 'authz.list-reaction', action: 'blocked', source: 'ddp:comment-reaction', userId,
        detail: 'A reaction was refused by the current list’s comment permission.',
      });
    } catch (error) { /* logging must never break the denial */ }
  }
  return exception;
}

CardCommentReactions.allow({
  insert: canChangeReaction,
  update: canChangeReaction,
  // The client removes its own reaction by updating the row.
  fetch: ['boardId', 'cardId', 'cardCommentId'],
});

// Being allowed to react is not being allowed to react AS SOMEBODY ELSE.
//
// The whole reaction list is one field, so an unchecked update could add a
// colleague's userId to a reaction they never made, or remove one they did.
// Same shape as GHSA-pqr4-rxgp-hv2m (REST comment delete): a per-user object
// gated only by "are you on this board". It is integrity rather than
// confidentiality - reactions are visible to the whole board already - but it
// puts words in another person's mouth.
//
// `toggleReaction()` only ever touches Meteor.userId(), so no legitimate client
// sends anything else. Refuse an update that changes any OTHER user's presence
// in any reaction, and refuse the modifier forms ($push/$pull/dotted paths) that
// cannot be checked this way and that no client uses.
CardCommentReactions.deny({
  update(userId, doc, fieldNames, modifier) {
    if (!denyForeignReactionChange(userId, doc, modifier)) return false;
    return tripCanaryDeny('reaction.foreign', { userId });
  },
  fetch: ['reactions'],
});

// RepointBleed: the allow rule decides by the reaction's board; it may not be
// moved to another board or onto another comment.
CardCommentReactions.deny(denyBoardRepoint('cardCommentReactions', ['boardId', 'cardId', 'cardCommentId']));
