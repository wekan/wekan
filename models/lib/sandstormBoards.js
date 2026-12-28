'use strict';

const { withoutMembershipSelectors } = require('./boardPermission');

// The grain is the sharing boundary. Keep explicit private boards and
// template containers private, including on upgrades.
function defaultBoardPermission(sandstorm, type = 'board', privateOnly = false) {
  return sandstorm && type === 'board' && !privateOnly ? 'public' : 'private';
}

// Add discovery to All Boards only inside a grain. A board being readable
// does not make the visitor a member or grant write access.
function grainBoardSelectors(sandstorm, userId) {
  if (!sandstorm) return [];
  return withoutMembershipSelectors(!!userId).map(selector => ({
    ...selector, type: 'board', archived: false,
  }));
}

module.exports = { defaultBoardPermission, grainBoardSelectors };
