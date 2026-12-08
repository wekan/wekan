const { createHash } = require('node:crypto');

const compare = (left, right) => left < right ? -1 : left > right ? 1 : 0;

function orderedSlots(cards) {
  const values = [];
  for (let first = 0; first < cards.length;) {
    const upper = cards[first].sort;
    let end = first + 1;
    while (end < cards.length && cards[end].sort === upper) end += 1;
    const count = end - first;
    const lower = first === 0 ? upper - count : cards[first - 1].sort;
    for (let offset = 1; offset <= count; offset += 1) {
      values.push(offset === count ? upper : lower + (upper - lower) * offset / count);
    }
    first = end;
  }
  return values;
}

// Keep the relative order of siblings outside the selection.
function sameUnselectedOrder(before, after, selected) {
  const anchors = before.filter(id => !selected.has(id));
  return after.filter(id => !selected.has(id)).every((id, index) => id === anchors[index]);
}

function planSelectedPositions(group, wanted, selected) {
  const ids = rows => rows.map(({ card }) => card.syncExternalId);
  if (!sameUnselectedOrder(ids(group), ids(wanted), selected)) return [];
  const changes = [];
  for (let first = 0; first < wanted.length;) {
    if (!selected.has(wanted[first].card.syncExternalId)) { first += 1; continue; }
    let end = first + 1;
    while (end < wanted.length && selected.has(wanted[end].card.syncExternalId)) end += 1;
    const count = end - first;
    const lower = wanted[first - 1]?.card.sort ?? (wanted[end].card.sort - count - 1);
    const upper = wanted[end]?.card.sort ?? (lower + count + 1);
    let previous = lower;
    for (let index = first; index < end; index += 1) {
      const card = wanted[index].card;
      const sort = lower + (upper - lower) * (index - first + 1) / (count + 1);
      if (!Number.isFinite(sort) || sort <= previous || sort >= upper) return [];
      if (card.sort !== sort) changes.push({ card, sort });
      previous = sort;
    }
    first = end;
  }
  return changes;
}

/** Reuse the positions occupied by each set of Google Tasks siblings. */
function planGoogleTaskOrder(cards, tasks, sourceKey, selected) {
  const taskOrder = new Map(tasks.filter(task => task.googleTaskOrder).map(task => [task.externalId, task.googleTaskOrder]));
  const lanes = new Map();
  for (const card of cards) {
    if (!Number.isFinite(card.sort)) continue;
    if (!lanes.has(card.swimlaneId)) lanes.set(card.swimlaneId, []);
    lanes.get(card.swimlaneId).push(card);
  }
  const changes = [];
  for (const lane of lanes.values()) {
    lane.sort((a, b) => a.sort - b.sort || compare(a._id, b._id));
    const slots = orderedSlots(lane);
    const groups = new Map();
    lane.forEach((card, index) => {
      const order = card.syncSourceKey === sourceKey && taskOrder.get(card.syncExternalId);
      if (!order) return;
      const key = JSON.stringify([order.listId, order.parent]);
      if (!groups.has(key)) groups.set(key, []);
      groups.get(key).push({ card, position: order.position, sort: slots[index] });
    });
    for (const group of groups.values()) {
      if (group.length < 2) continue;
      const wanted = [...group].sort((a, b) => compare(a.position, b.position));
      if (group.every((row, index) => row === wanted[index] &&
          (index === 0 || row.card.sort > group[index - 1].card.sort))) continue;
      if (selected && group.some(({ card }) => !selected.has(card.syncExternalId))) {
        changes.push(...planSelectedPositions(group, wanted, selected));
        continue;
      }
      if (group.some((row, index) => index > 0 && row.sort <= group[index - 1].sort)) {
        throw new Error('Google Tasks order needs more space between card positions.');
      }
      wanted.forEach(({ card }, index) => {
        if (card.sort !== group[index].sort) changes.push({ card, sort: group[index].sort });
      });
    }
  }
  return changes;
}

/**
 * Return moves only when both sides still describe the same set of
 * siblings and Google's order equals the last agreed order.
 */
function planGoogleTaskOrderMoves(baseline, remote, local, selected) {
  if (baseline.length !== remote.length || local.length !== remote.length ||
      baseline.some((id, index) => id !== remote[index])) return [];
  const ids = new Set(remote);
  if (ids.size !== remote.length || ids.has('') || new Set(local).size !== ids.size ||
      local.some(id => !ids.has(id))) return [];

  if (selected && !sameUnselectedOrder(remote, local, selected)) return [];
  // Track neighbors as each move changes the order. The empty ID is the
  // position before the first task, so first-place moves omit previous.
  const next = new Map([['', remote[0]]]);
  const previous = new Map();
  remote.forEach((id, index) => {
    previous.set(id, remote[index - 1] || '');
    next.set(id, remote[index + 1]);
  });
  const moves = [];
  let predecessor = '';
  for (const id of local) {
    const current = previous.get(id);
    if (current !== predecessor && (!selected || selected.has(id))) {
      const successor = next.get(id);
      next.set(current, successor);
      if (successor) previous.set(successor, current);

      const following = next.get(predecessor);
      next.set(predecessor, id);
      previous.set(id, predecessor);
      next.set(id, following);
      if (following) previous.set(following, id);
      moves.push({ id, previous: predecessor });
    }
    predecessor = id;
  }
  return moves;
}

// Write-back requires every active Google sibling to be represented once in
// the same WeKan swimlane. Otherwise the board view cannot express their
// full Google ordering.
function googleTaskOrderGroups(cards, tasks, sourceKey) {
  const localByExternalId = new Map();
  for (const card of cards) {
    if (card.syncSourceKey !== sourceKey || !card.syncExternalId || card.archived || card.deletedAt) continue;
    const id = card.syncExternalId;
    localByExternalId.set(id, localByExternalId.has(id) ? null : card);
  }
  const groups = new Map();
  for (const task of tasks) {
    if (task.archived || !task.googleTaskOrder) continue;
    const { listId, parent, position } = task.googleTaskOrder;
    const key = JSON.stringify([listId, parent]);
    if (!groups.has(key)) groups.set(key, { listId, parent, rows: [] });
    groups.get(key).rows.push({ id: task.externalId, position, card: localByExternalId.get(task.externalId) });
  }
  return [...groups.values()].flatMap(({ listId, parent, rows }) => {
    if (rows.length < 2 || rows.some(({ card }) => !Number.isFinite(card?.sort)) ||
        new Set(rows.map(({ card }) => card.swimlaneId)).size !== 1 ||
        new Set(rows.map(({ position }) => position)).size !== rows.length ||
        new Set(rows.map(({ id }) => id)).size !== rows.length) return [];
    const remote = [...rows].sort((a, b) => compare(a.position, b.position)).map(row => row.id);
    const siblings = rows.map(row => row.card).sort((a, b) => a.sort - b.sort || compare(a._id, b._id));
    return [{ listId, parent, remote, siblings }];
  });
}

function googleTaskOrderSignature(group) {
  return createHash('sha256').update(JSON.stringify([
    group.listId, group.parent, group.siblings[0].swimlaneId, group.remote,
  ])).digest('hex');
}

module.exports = { planGoogleTaskOrder, planGoogleTaskOrderMoves, googleTaskOrderGroups, googleTaskOrderSignature };
