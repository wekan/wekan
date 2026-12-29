'use strict';

const { allows } = require('./securityCore');
const { memberCan } = require('./boardRoleCapabilities');
const { isAssignedOnlyMember } = require('./boardCardScope');

// Board-wide prerequisite for existing lists, which may contain unassigned
// cards. Keep list-specific refusals and destination checks at the call site.
// Normalize only the write capability, including custom and instance grants.
function canChangeWholeList(userId, board) {
  if (typeof userId !== 'string' || !userId || !Array.isArray(board?.members)) return false;
  const member = board.members.find(m => m && m.userId === userId && m.isActive === true);
  // A custom role may have changed since its fallback flags were written.
  // Non-members use the explicit instance editing grant in memberCan.
  const limited = isAssignedOnlyMember(board, userId) ||
    (member && !memberCan(board, userId, 'seesAllCards'));
  return allows('writeBoard', {
    liveBoard: board.archived !== true && board.deletedAt == null,
    activeGrant: memberCan(board, userId, 'write'),
    role: limited ? 'assignedEditor' : 'editor',
  });
}

module.exports = { canChangeWholeList };
