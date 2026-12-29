import { Meteor } from 'meteor/meteor';
import { Session } from 'meteor/session';

export function openPopupCard(evt, cardId, boardId) {
  Meteor.subscribe('popupCardData', cardId, {
    onReady() {
      Session.set('popupCardId', cardId);
      Session.set('popupCardBoardId', boardId);
      if (!Popup.isOpen()) {
        Popup.open('cardDetails')(evt);
      }
    },
  });
}

export function openCardLink(evt) {
  if (evt.button !== 0 || evt.ctrlKey || evt.metaKey || evt.shiftKey || evt.altKey) return;
  // `each card in ...` binds a lexical variable, not a Blaze data context.
  // Read the identifiers from the link even when its child was clicked (#6702).
  const { cardId, boardId } = evt.currentTarget.dataset;
  if (!cardId || !boardId) return;
  evt.preventDefault();
  openPopupCard(evt, cardId, boardId);
}
