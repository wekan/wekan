import { ReactiveVar } from 'meteor/reactive-var';
import { boardViewMenuEntries } from '/models/lib/boardViewSettings';

const destination = new ReactiveVar(null);
export function enterRoom(id) { destination.set(id); }
export function roomViewFor(board, allowBoardView, userId) {
  if (destination.get() !== board._id) return undefined;
  return boardViewMenuEntries(board, null, allowBoardView, userId)
    .find(v => v.view === 'board-view-3d')?.view;
}

// Only the facing wall mounts a board surface. List, swimlane and chart
// helpers share that selection without changing the saved board preference.
export const activeWall = new ReactiveVar(null);
