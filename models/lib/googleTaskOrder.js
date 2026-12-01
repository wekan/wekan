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

/** Reuse the positions occupied by each set of Google Tasks siblings. */
function planGoogleTaskOrder(cards, tasks, sourceKey) {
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

module.exports = { planGoogleTaskOrder };
