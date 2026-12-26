import { ReactiveVar } from 'meteor/reactive-var';
import { boardViewMenuEntries } from '/models/lib/boardViewSettings';

// Only our same-origin wall frame can supply this context. No query string,
// cross-window messages or extra board credentials.
const frame = typeof window !== 'undefined' && window.frameElement;
const wall = frame?.classList?.contains('room-screen') ? frame : null;
if (wall) document.documentElement.classList.add('room-wall-document');
const override = new ReactiveVar(wall?.dataset.view);
// The parent reuses this same-origin document as the player turns.
// Changes still go through the board's allowed views in roomViewFor.
if (wall) {
  const observer = new MutationObserver(() => override.set(wall.dataset.view));
  observer.observe(wall, { attributes: true, attributeFilter: ['data-view'] });
  window.addEventListener('pagehide', () => observer.disconnect(), { once: true });
}
const destination = new ReactiveVar(null);
export function enterRoom(id) { destination.set(id); }
export function selectWallView(view) {
  if (!wall) {
    destination.set(null);
    return false;
  }
  if (view !== 'board-view-3d') {
    override.set(view);
    wall.dataset.view = view;
    wall.dispatchEvent(new CustomEvent('wallchange', { bubbles: true }));
  }
  return true;
}
export function roomViewFor(board, allowBoardView, userId) {
  if (!wall && destination.get() !== board._id) return undefined;
  const views = boardViewMenuEntries(board, null, allowBoardView, userId);
  if (!wall) return views.find(v => v.view === 'board-view-3d')?.view;
  // A board whose only allowed view is 3D must never embed itself.
  const allowed = views.filter(v => v.view !== 'board-view-3d');
  return allowed.find(v => v.view === override.get())?.view || allowed[0]?.view || 'room-unavailable';
}
