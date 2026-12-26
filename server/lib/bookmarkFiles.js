// Loaded only after a signed-in user's request passes the instance switch.
const { collectIds } = require('../../models/lib/workspacesTree');
const { favoriteUrl } = require('../../models/lib/favoriteUrls');
const { starredPagesOf, isStarrablePageUrl, MAX_STARRED_PAGES } = require('../../models/lib/starredPages');
const {
  bookmarkTree, treeChanges, folderCount, MAX_FOLDERS, MAX_SITES, MAX_DEPTH,
} = require('../../models/lib/bookmarkTree');

// Parent indices refer only to folders already encountered in document order.
// Browser-supplied ids and nested objects are never written to the profile.
function importTree(profile, entries, newId) {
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
    if (page ? pages >= MAX_STARRED_PAGES : sites.length >= MAX_SITES) return;
    const link = page ? { title, url: url.trim() } : favoriteUrl(title, url);
    if (!link || known.has(link.url)) return;
    known.add(link.url);
    rows.push({ id: link.url, ...link, external: !page });
    if (page) pages++;
    else sites.push(link);
    imported++;
  });
  const changes = treeChanges(tree);
  changes['profile.favoriteUrls'] = sites;
  return { changes, imported, created };
}

function escapeHtml(text) {
  return text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;').replace(/[\r\n]/g, ' ');
}

function writeBookmarks(tree, origin) {
  const lines = [
    '<!DOCTYPE NETSCAPE-Bookmark-file-1>',
    '<META HTTP-EQUIV="Content-Type" CONTENT="text/html; charset=UTF-8">',
    '<TITLE>Bookmarks</TITLE>',
    '<H1>Bookmarks</H1>',
  ];
  function write(rows, indent) {
    lines.push(indent + '<DL><p>');
    for (const row of rows) {
      if (row.name) {
        lines.push(indent + '    <DT><H3>' + escapeHtml(row.name) + '</H3>');
        write(row.children, indent + '    ');
      } else {
        const href = new URL(row.url, origin).href;
        const marker = row.external ? ' DATA-WEKAN-WEBSITE="1"' : '';
        lines.push(`${indent}    <DT><A HREF="${escapeHtml(href)}"${marker}>${escapeHtml(row.title)}</A>`);
      }
    }
    lines.push(indent + '</DL><p>');
  }
  write(tree, '');
  return lines.join('\r\n') + '\r\n';
}

module.exports = { writeBookmarks, importTree };
