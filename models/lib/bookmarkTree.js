const { findNode, moveWorkspace } = require('./workspacesTree');
const { favoriteUrl } = require('./favoriteUrls');
const { starredPagesOf } = require('./starredPages');

const MAX_SITES = 1000;
const MAX_FOLDERS = 500;
const MAX_DEPTH = 24;

// The saved tree contains folder names and references, never a second copy
// of bookmark titles. Existing stars and newly added links start at the root.
function bookmarkTree(profile, enabled = true) {
  const links = new Map();
  for (const page of starredPagesOf(profile.starredPages)) links.set(page.url, page);
  if (enabled) {
    for (const site of profile.favoriteUrls || []) {
      const link = favoriteUrl(site.title, site.url);
      if (link) links.set(link.url, link);
    }
  }
  function visit(nodes) {
    const rows = [];
    for (const node of nodes) {
      if (node.name) {
        rows.push({ id: node.id, name: node.name, children: visit(node.children) });
      } else if (links.has(node.id)) {
        rows.push({ id: node.id, ...links.get(node.id), external: !node.id.startsWith('/') });
        links.delete(node.id);
      }
    }
    return rows;
  }
  const tree = enabled ? visit(profile.favoriteTree || []) : [];
  for (const [id, link] of links) tree.push({ id, ...link, external: !id.startsWith('/') });
  return tree;
}

function treeReferences(tree) {
  return tree.map(({ id, name, children }) =>
    name ? { id, name, children: treeReferences(children) } : { id });
}

function folderCount(tree) {
  return tree.reduce((count, row) => count + (row.name ? 1 + folderCount(row.children) : 0), 0);
}

function fitsDepth(tree, depth = 0) {
  return depth <= MAX_DEPTH && tree.every(node => !node.name || fitsDepth(node.children, depth + 1));
}

function moveBookmark(tree, id, target, position) {
  if (position === 'inside' && !findNode(tree, target)?.name) return null;
  const moved = moveWorkspace(tree, id, target, position);
  return moved && fitsDepth(moved) ? moved : null;
}

// Removing a folder brings its contents up one level.
function removeNode(tree, id) {
  return tree.flatMap(node => {
    if (node.id === id) return node.children || [];
    return node.name ? [{ ...node, children: removeNode(node.children, id) }] : [node];
  });
}

function treeChanges(tree) {
  const pages = [];
  function visit(rows) {
    for (const row of rows) {
      if (row.name) visit(row.children);
      else if (!row.external) pages.push({ title: row.title, url: row.url });
    }
  }
  visit(tree);
  return { 'profile.favoriteTree': treeReferences(tree), 'profile.starredPages': pages };
}

module.exports = {
  bookmarkTree, treeChanges, treeReferences, folderCount, moveBookmark, removeNode,
  MAX_FOLDERS, MAX_SITES, MAX_DEPTH,
};
