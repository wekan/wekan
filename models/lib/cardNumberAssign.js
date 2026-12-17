'use strict';

// #6815: card numbers are board-wide and meant to be unique (#5813 / #4743), but a card
// added in the browser (add-card form, template, link, checklist item to card)
// brings the number the browser computed itself: the highest number among the
// cards it HAS, plus one. With lazy card loading the browser only has the cards
// in view, so it reissues numbers that cards outside its view already carry -
// and two people adding a card at the same moment get the same number. The
// server's atomic counter (Boards.getNextCardNumber) never saw those numbers, so
// it reissued them too. One production board set had 842 numbers used twice on
// 452 boards; 231 of the pairs were created more than a day apart.
//
// The server therefore checks every new card's number (server/models/cards.js,
// Cards.before.insert): a number another card on the board already has is
// replaced by a fresh one from the counter, and the counter is raised to any
// number it did not issue, so it never hands that one out again.

const counterName = boardId => `cardNumber-${boardId}`;

// Only a real number is checked: 0 / missing means "no number" and stays so.
function isCardNumber(n) {
  return Number.isSafeInteger(n) && n > 0;
}

function needsNewCardNumber(cardNumber, takenByAnotherCard) {
  return isCardNumber(cardNumber) && !!takenByAnotherCard;
}

// #6815: what the counter is raised to for a free number: that number, or the
// board's highest one when the counter is new and that is higher.
function counterFloor(cardNumber, boardTop) {
  return isCardNumber(boardTop) ? Math.max(cardNumber, boardTop) : cardNumber;
}

// #6815 follow-up: an UPDATE can bring a card into a board's numbering too.
// - A move to another board: the browser computes the destination number
//   itself (Boards.getNextCardNumber on the client is the highest number among
//   the destination cards it has loaded, plus one - often none of them).
// - A restore from the archive: an archived card may share its number with an
//   open card from before the insert check existed.
// - A $set of cardNumber: from the REST API or an import.
// Returns { boardId, cardNumber } to check, or null when the update leaves the
// card's place in the numbering alone.
function numberToCheckOnUpdate(doc, set) {
  if (!doc || !set || typeof set !== 'object') return null;
  const movesBoard = set.boardId !== undefined && String(set.boardId) !== String(doc.boardId);
  const restores = set.archived === false && doc.archived === true;
  const setsNumber = set.cardNumber !== undefined;
  if (!movesBoard && !restores && !setsNumber) return null;
  const cardNumber = setsNumber ? set.cardNumber : doc.cardNumber;
  if (!isCardNumber(cardNumber)) return null;
  return { boardId: movesBoard ? set.boardId : doc.boardId, cardNumber };
}

// Recheck after insertion: simultaneous inserts can both have seen the
// requested number free. Change only the selected card, never its siblings.
async function replaceDuplicateNumber(cards, boardId, counters, cardId, number, allocate) {
  const group = { boardId, archived: false, cardNumber: number };
  if (!isCardNumber(number) || !await cards.findOne({ ...group, _id: { $ne: cardId } }, { projection: { _id: 1 } })) return null;
  if (!await cards.findOne({ ...group, _id: cardId }, { projection: { _id: 1 } })) return null;
  const top = await cards.findOne({ boardId, cardNumber: { $gt: 0 } },
    { sort: { cardNumber: -1 }, projection: { cardNumber: 1 } });
  if (!isCardNumber(top?.cardNumber)) return null;
  await counters.updateOne({ _id: counterName(boardId) },
    { $max: { next_val: top.cardNumber } }, { upsert: true });
  const next = await allocate();
  if (!isCardNumber(next) || next <= top.cardNumber) return null;
  const result = await cards.updateOne({ ...group, _id: cardId }, { $set: { cardNumber: next } });
  return result.modifiedCount ? next : null;
}

module.exports = { replaceDuplicateNumber, counterName, isCardNumber, needsNewCardNumber, counterFloor, numberToCheckOnUpdate };
