'use strict';
// Board policy, separate from a user's drag-handle preference. Missing fields
// on existing/imported boards deliberately retain the historical enabled state.
const DRAG_SETTINGS = require('./core/drag-settings.json');
function canDrag(board, kind) {
  const setting = DRAG_SETTINGS.find(entry => entry.kind === kind);
  return Boolean(board && setting && board[setting.field] !== false);
}
function canDragSelection(board, selection) {
  return selection.every(entry => canDrag(board, entry.kind));
}
module.exports = { DRAG_SETTINGS, canDrag, canDragSelection };
