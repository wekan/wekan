const { findNode, moveWorkspace, collectIds } = require('./workspacesTree');
const { favoriteUrl } = require('./favoriteUrls');
const { starredPagesOf, isStarrablePageUrl, MAX_STARRED_PAGES } = require('./starredPages');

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
  const tree = visit(profile.favoriteTree || []);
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

// Parent indices refer only to folders already encountered in document order.
// Browser-supplied ids and nested objects are never written to the profile.
function importTree(profile, entries, enabled, newId) {
  const tree = bookmarkTree(profile);
  const known = new Set(collectIds(tree));
  const sites = [...(profile.favoriteUrls || [])];
  let pages = starredPagesOf(profile.starredPages).length;
  let folders = folderCount(tree);
  const destinations = new Map([[-1, { rows: tree, depth: 0 }]]);
  let imported = 0;
  let created = 0;
  entries.forEach(({ parent, title, url }, index) => {
    const destination = destinations.get(parent);
    title = title.trim();
    if (!destination || !title || title.length > 120 || url.length > 2048) return;
    const { rows, depth } = destination;
    if (!url) {
      if (depth >= MAX_DEPTH) return;
      let folder = rows.find(row => row.name === title);
      if (!folder) {
        if (folders >= MAX_FOLDERS) return;
        folder = { id: newId(), name: title, children: [] };
        rows.push(folder);
        folders++;
        created++;
      }
      destinations.set(index, { rows: folder.children, depth: depth + 1 });
      return;
    }
    const page = isStarrablePageUrl(url);
    if (page ? pages >= MAX_STARRED_PAGES : !enabled || sites.length >= MAX_SITES) return;
    const link = page ? { title, url: url.trim() } : favoriteUrl(title, url);
    if (!link || known.has(link.url)) return;
    known.add(link.url);
    rows.push({ id: link.url, ...link, external: !page });
    if (page) pages++;
    else sites.push(link);
    imported++;
  });
  const changes = treeChanges(tree);
  if (enabled) changes['profile.favoriteUrls'] = sites;
  return { changes, imported, created };
}

module.exports = {
  bookmarkTree, treeChanges, treeReferences, folderCount, moveBookmark, removeNode,
  importTree, MAX_FOLDERS, MAX_SITES,
};
