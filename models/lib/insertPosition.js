'use strict';

// WHERE an imported thing lands (#1173).
//
// A swimlane imported from a swimlane's menu goes BELOW that swimlane. A list
// imported from a list's menu goes after it - which is to its RIGHT in a
// left-to-right language and to its LEFT in a right-to-left one, and that is one
// rule rather than two: the page carries `dir` (client/components/main/
// layouts.jade), so the board's row of lists mirrors itself and "after in sort
// order" is already "the other side" in Arabic, Hebrew or Persian. Writing
// separate LTR and RTL branches here would mirror it twice and put the list back
// on the wrong side. A card goes below the card it was imported from.
//
// All three are the same question - what sort value sits between this one and
// the next - and `sort` is a Number in every one of the three schemas, so the
// answer is a fraction rather than a renumbering of every sibling. Renumbering
// is what a board with ten thousand cards cannot afford, and what a second
// client doing the same thing at the same time gets wrong.

// The sort values for `count` new items placed directly after `targetSort`,
// spread evenly in the gap before whatever comes next.
//
//   existingSorts  every sibling's sort, in any order
//   targetSort     the sort of the item they go after; null/undefined puts them
//                  at the very top, before everything
//   count          how many are being inserted
function sortsAfter(existingSorts, targetSort, count = 1) {
  if (!Number.isFinite(count) || count < 1) return [];

  const sorts = (existingSorts || [])
    .filter(value => Number.isFinite(value))
    .sort((a, b) => a - b);

  // Nothing to sit between: start at 0 and count up, the way an empty board does.
  if (sorts.length === 0) {
    const from = Number.isFinite(targetSort) ? targetSort + 1 : 0;
    return Array.from({ length: count }, (unused, index) => from + index);
  }

  if (!Number.isFinite(targetSort)) {
    // Before everything, which is what "no target" means: below the top edge.
    const first = sorts[0];
    return Array.from({ length: count }, (unused, index) =>
      first - (count - index));
  }

  const next = sorts.find(value => value > targetSort);
  if (next === undefined) {
    // Last: there is no gap to divide, so count on from the end.
    return Array.from({ length: count }, (unused, index) => targetSort + 1 + index);
  }

  // Evenly through the gap. With one item that is the midpoint; with three it is
  // the quarter points, so importing a swimlane of ten lists does not put nine
  // of them in the same position.
  const step = (next - targetSort) / (count + 1);
  return Array.from({ length: count }, (unused, index) => targetSort + step * (index + 1));
}

// A gap can be divided only so many times before two sorts are the same double.
// When that happens the caller has to renumber; this says when.
function gapIsExhausted(sorts) {
  for (let i = 1; i < sorts.length; i += 1) {
    if (!(sorts[i] > sorts[i - 1])) return true;
  }
  return false;
}

// Try both sides of the insertion point. Missing ranks sort before all numbers.
function listRankWindow(siblings, index, width) {
  const rightStart = Math.min(index, siblings.length - width);
  const leftStart = Math.max(0, index - width);
  for (const start of new Set([rightStart, leftStart])) {
    const end = start + width;
    const lower = siblings[start - 1]?.sort;
    const upper = siblings[end]?.sort;
    if (end < siblings.length && (!Number.isFinite(upper) || (lower != null && lower >= upper))) continue;
    const ranks = sortsAfter([upper], lower, width + 1);
    if (ranks.every(Number.isFinite) && !gapIsExhausted(ranks) &&
        (lower == null || ranks[0] > lower) && (upper == null || ranks.at(-1) < upper)) {
      return { start, ranks };
    }
  }
  return null;
}

function listPositionUpdates(siblings, position) {
  const index = Number.isFinite(position)
    ? Math.min(siblings.length, Math.max(0, Math.floor(position)))
    : siblings.length;
  let width = 0;
  let failedWidth = -1;
  let window = listRankWindow(siblings, index, width);
  // Grow geometrically so a dense run doesn't require interpolating every width.
  while (!window) {
    failedWidth = width;
    width = Math.min(siblings.length, Math.max(1, width * 2));
    window = listRankWindow(siblings, index, width);
  }
  // Narrow the successful window before issuing any sibling writes.
  while (width - failedWidth > 1) {
    const mid = Math.floor((failedWidth + width) / 2);
    const smaller = listRankWindow(siblings, index, mid);
    if (smaller) {
      width = mid;
      window = smaller;
    } else {
      failedWidth = mid;
    }
  }

  const { start, ranks } = window;
  const movingLeft = [];
  const movingRight = [];
  for (let i = start; i < start + width; i++) {
    const list = siblings[i];
    const sort = ranks[i < index ? i - start : i - start + 1];
    if (sort === list.sort) continue;
    const repairs = list.sort != null && sort < list.sort ? movingLeft : movingRight;
    repairs.push({ list, sort });
  }
  // Make room from the outside in so an interrupted repair preserves order.
  return { sort: ranks[index - start], repairs: movingLeft.concat(movingRight.reverse()) };
}

export { sortsAfter, gapIsExhausted, listPositionUpdates };
