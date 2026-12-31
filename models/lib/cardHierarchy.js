'use strict';

const { cardParentIds } = require('./cardParents');

// Use only the cards visible on this board. Prefer the primary parent and
// show shared subtasks once. Missing or filtered parents leave a root.
function cardHierarchy(cards) {
  const nodes = new Map(cards.map(card => [card._id, { card, children: [] }]));
  for (const node of nodes.values()) {
    const id = cardParentIds(node.card).find(id => id !== node.card._id && nodes.has(id));
    node.parent = nodes.get(id);
  }

  // Break one edge per cycle before applying collapse state. A cycle must
  // neither hide a whole branch nor make a collapsed child reappear as a root.
  for (const node of nodes.values()) {
    let current = node;
    while (current && !current.visitedBy) {
      current.visitedBy = node;
      current = current.parent;
    }
    if (current?.visitedBy === node) current.parent = undefined;
  }
  const roots = [];
  for (const node of nodes.values()) {
    (node.parent ? node.parent.children : roots).push(node);
  }
  const rows = [];
  const stack = roots.reverse();
  while (stack.length) {
    const node = stack.pop();
    const depth = node.parent ? node.parent.depth + 1 : 0;
    node.depth = depth;
    rows.push({ _id: node.card._id, card: node.card, depth, count: node.children.length });
    for (let i = node.children.length - 1; i >= 0; i--) stack.push(node.children[i]);
  }
  return rows;
}

function visibleHierarchy(rows, collapsed) {
  const visible = [];
  let hiddenBelow = Infinity;
  for (const row of rows) {
    if (row.depth > hiddenBelow) continue;
    const expanded = !collapsed.has(row._id);
    hiddenBelow = expanded ? Infinity : row.depth;
    visible.push({ ...row, expanded });
  }
  return visible;
}

module.exports = { cardHierarchy, visibleHierarchy };
