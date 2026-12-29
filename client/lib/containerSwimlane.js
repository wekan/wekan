import { Utils } from '/client/lib/utils';

// A board-wide list renders once per swimlane. Resolve its collapse state
// from the enclosing lane while the Blaze template context is active.
export function resolveContainerSwimlaneId(list) {
  if (!list || !['board-view-swimlanes', 'board-view-bigboard'].includes(Utils.boardContentView())) {
    return undefined;
  }
  for (let depth = 1; depth <= 5; depth += 1) {
    const candidate = Template.parentData(depth);
    if (
      candidate &&
      candidate._id &&
      candidate._id !== list._id &&
      candidate.boardId === list.boardId
    ) {
      return candidate._id;
    }
  }
  return undefined;
}
