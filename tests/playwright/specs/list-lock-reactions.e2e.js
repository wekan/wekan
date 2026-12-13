'use strict';

const { test, expect } = require('../fixtures');
const db = require('../helpers/db');
const { loginWithToken, openBoard } = require('../helpers/auth');

test('ListReactionBleed: comment reactions can be saved only in lists that allow commenting', async ({ page, board, user, user2 }) => {
  const [lockedList, openList] = board.listIds;
  const [lockedCard, openCard] = [lockedList, openList].map(listId =>
    db.findOne('cards', { boardId: board.boardId, listId }));
  const comments = [lockedCard, openCard].map(card => ({
    _id: db.uid('reaction-comment'),
    boardId: board.boardId,
    cardId: card._id,
    userId: user.id,
    text: 'Comment with a reaction',
    createdAt: new Date(),
  }));
  const ids = comments.map(comment => comment._id);
  db.addBoardMember({ boardId: board.boardId, userId: user2.id });
  db.updateOne('lists', { _id: lockedList }, { $set: { roleExceptions: { normal: { comment: false } } } });
  db.insertMany('card_comments', comments);
  try {
    await loginWithToken(page, user2.id, user2.token);
    await openBoard(page, board.boardId, board.slug);
    const react = comment => page.evaluate(async ({ _id, boardId, cardId }) => {
      try {
        await Meteor.callAsync('/card_comment_reactions/insert', {
          boardId, cardId, cardCommentId: _id,
          reactions: [{ reactionCodepoint: '&#128077;', userIds: [Meteor.userId()] }],
        });
        return true;
      } catch (error) {
        if (error.error !== 403) throw error;
        return false;
      }
    }, comment);
    expect(await react(comments[0])).toBe(false);
    expect(await react(comments[1])).toBe(true);
    expect(db.find('card_comment_reactions', { cardCommentId: { $in: ids } })).toEqual([
      expect.objectContaining({ cardCommentId: comments[1]._id }),
    ]);
  } finally {
    db.deleteMany('card_comment_reactions', { cardCommentId: { $in: ids } });
    db.deleteMany('card_comments', { _id: { $in: ids } });
  }
});
