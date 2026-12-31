// Iterative depth-first traversal keeps deep discussions off the JS stack.
// Preserve the collection helpers without modifying the cached documents.
export function groupCommentsByThread(comments) {
  if (!Array.isArray(comments)) return [];
  const byId = new Map(comments.map(row => [row._id, row]));
  const children = new Map();
  const roots = [];
  for (const row of comments) {
    const parent = row.parentId && byId.get(row.parentId);
    if (!parent || parent.cardId !== row.cardId || parent === row) {
      roots.push(row);
      continue;
    }
    if (!children.has(parent)) children.set(parent, []);
    children.get(parent).push(row);
  }
  const seen = new Set();
  const result = [];
  const stack = [];
  function push(rows, depth) {
    // Hacker News ranks siblings independently of their timestamps.
    if (rows.some(row => Number.isInteger(row.importedOrder))) {
      rows.sort((a, b) => (a.importedOrder ?? -1) - (b.importedOrder ?? -1));
    }
    for (let i = rows.length - 1; i >= 0; i--) stack.push({ row: rows[i], depth });
  }
  function visit() {
    while (stack.length) {
      const { row, depth } = stack.pop();
      if (seen.has(row)) continue;
      seen.add(row);
      result.push(Object.assign(Object.create(Object.getPrototypeOf(row)), row, { threadDepth: depth }));
      if (children.has(row)) push(children.get(row), depth + 1);
    }
  }
  push(roots, 0);
  visit();
  // Never hide comments even if a legacy backup contains a cycle.
  for (const row of comments) {
    if (!seen.has(row)) {
      stack.push({ row, depth: 0 });
      visit();
    }
  }
  return result;
}

export default groupCommentsByThread;
