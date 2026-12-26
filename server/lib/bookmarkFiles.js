// Download directly to the browser. The pipeline pulls only as fast as the
// HTTP response can drain. Folder contents come from bounded database cursors.
function escapeHtml(text) {
  return text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;').replace(/[\r\n]/g, ' ');
}

async function* writeBookmarks(store, origin) {
  yield '<!DOCTYPE NETSCAPE-Bookmark-file-1>\r\n' +
    '<META HTTP-EQUIV="Content-Type" CONTENT="text/html; charset=UTF-8">\r\n' +
    '<TITLE>Bookmarks</TITLE>\r\n<H1>Bookmarks</H1>\r\n';
  async function* write(parent, indent) {
    yield indent + '<DL><p>\r\n';
    for await (const row of store.children(parent)) {
      if (row.name) {
        yield indent + '    <DT><H3>' + escapeHtml(row.name) + '</H3>\r\n';
        yield* write(row.id, indent + '    ');
      } else {
        const href = new URL(row.url, origin).href;
        const marker = row.external ? ' DATA-WEKAN-WEBSITE="1"' : '';
        yield `${indent}    <DT><A HREF="${escapeHtml(href)}"${marker}>${escapeHtml(row.title)}</A>\r\n`;
      }
    }
    yield indent + '</DL><p>\r\n';
  }
  yield* write('', '');
}

module.exports = { writeBookmarks };
