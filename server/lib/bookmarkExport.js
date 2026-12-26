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

module.exports = { writeBookmarks };
