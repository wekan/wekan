import { Meteor } from 'meteor/meteor';
import { Mongo } from 'meteor/mongo';
import { Tracker } from 'meteor/tracker';
import { Session } from 'meteor/session';

const matches = new Mongo.Collection('boardTextMatches');
export function boardTextMatchIds(boardId, term) {
  return matches.find({ boardId, term }, { fields: { cardId: 1 } }).fetch().map(row => row.cardId);
}
export function boardTextSelector(term) {
  return { _id: { $in: boardTextMatchIds(Session.get('currentBoard'), term) } };
}
export function startBoardTextFilter(filter) {
  Meteor.startup(() => Tracker.autorun(computation => {
    const boardId = Session.get('currentBoard'), term = filter.value();
    if (boardId && term) {
      const handle = Meteor.subscribe('boardTextMatches', boardId, term);
      computation.onInvalidate(() => handle.stop());
    }
  }));
}
