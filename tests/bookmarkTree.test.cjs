const assert = require('node:assert/strict');
const { test } = require('node:test');
const fs = require('node:fs');
const path = require('node:path');
const { JSDOM } = require('jsdom');
const { readBookmarks } = require('../models/lib/bookmarkHtml');
const { writeBookmarks } = require('../server/lib/bookmarkFiles');
const { bookmarkTree, moveBookmark, treeChanges, removeNode } = require('../models/lib/bookmarkTree');
const workspace = require('../models/lib/workspacesTree');
const { isStarrablePageUrl } = require('../models/lib/starredPages');

const origin = 'https://kanban.example';
const document = new JSDOM().window.document;
const html = `<!DOCTYPE NETSCAPE-Bookmark-file-1>
<META HTTP-EQUIV="Content-Type" CONTENT="text/html; charset=UTF-8">
<TITLE>Bookmarks</TITLE>
<H1>Bookmarks Menu</H1>
<DL><p>
  <DT><H3 ADD_DATE="1500000000" PERSONAL_TOOLBAR_FOLDER="true">Work &amp; travel</H3>
  <DL><p>
    <DT><A HREF="https://kanban.example/list?a=1&amp;b=2#top" ADD_DATE="123">Äiti &amp; &lt;Dad&gt;</A>
    <DT><H3>Servers</H3>
    <DL><p>
      <DT><A HREF="https://remote.example/" ICON="data:image/png;base64,abc">Home</A>
    </DL><p>
  </DL><p>
  <DT><A HREF="https://kanban.example/boards">Boards</A>
</DL><p>`;

async function load(source) {
  const entries = [];
  const { total } = await readBookmarks(new Blob([source]), origin, async batch => {
    entries.push(...batch);
    return { imported: batch.filter(entry => entry.url).length };
  });
  return { entries, total };
}

const tree = [
  { id: 'f1', name: 'Work & travel', children: [
    { id: '/list?a=1&b=2#top', url: '/list?a=1&b=2#top', title: 'Äiti & <Dad>' },
    { id: 'f2', name: 'Servers', children: [
      { id: 'https://remote.example/', url: 'https://remote.example/', title: 'Home', external: true },
    ] },
  ] },
  { id: '/boards', url: '/boards', title: 'Boards' },
];

async function render(nodes) {
  const store = { async *children(id) { yield* id ? workspace.findNode(nodes, id).children : nodes; } };
  let output = '';
  for await (const chunk of writeBookmarks(store, origin)) output += chunk;
  return output;
}

test('browser HTML preserves folders, order, queries, Unicode, and escaped titles', async () => {
  const { entries, total } = await load(html);
  assert.equal(total, 3);
  assert.deepEqual(entries.map(row => row.title), ['Work & travel', 'Äiti & <Dad>', 'Servers', 'Home', 'Boards']);
  assert.deepEqual(entries[3].folders, ['Work & travel', 'Servers']);
  assert.equal(entries[1].url, '/list?a=1&b=2#top');
  const output = await render(tree);
  assert.ok(output.startsWith('<!DOCTYPE NETSCAPE-Bookmark-file-1>'));
  assert.ok(output.includes('HREF="https://kanban.example/list?a=1&amp;b=2#top"'));
  assert.ok(output.includes('Äiti &amp; &lt;Dad&gt;'));
  assert.deepEqual(await load(output), { entries, total });
});

test('only bookmark fields survive streaming, even across huge attributes and split UTF-8', async () => {
  const junk = '<DT><A HREF="https://junk/">skip</A>';
  const source = '<DL><script>' + junk + '</script><template>' + junk + '</template>' +
    '<DD><A HREF="https://junk/">skip</A><DT><A HREF="javascript:alert(1)">bad</A>' +
    '<DT><A HREF="https://user@site/">x</A><DT><A ICON="' + 'a'.repeat(1000000) +
    '" HREF="https://valid.example/">Å &amp; Ä</A></DL>';
  const { entries } = await load(source);
  assert.deepEqual(entries, [{ folders: [], title: 'Å & Ä', url: 'https://valid.example/' }]);
  for (const url of ['/\\evil.test', '/\t/evil.test', '//evil.test']) assert.equal(isStarrablePageUrl(url), false);
  for (let i = 0; i < 70; i++) {
    const wrapped = ' '.repeat(16384 - i) + '<DL><DT><A HREF="https://valid.example/">Å &amp; Ä</A></DL>';
    assert.deepEqual((await load(wrapped)).entries, entries);
  }
  const disabled = bookmarkTree({ starredPages: [tree[1]], favoriteUrls: [tree[0].children[1].children[0]] }, false);
  assert.deepEqual(disabled.map(link => link.url), ['/boards']);
});

test('import applies backpressure and never requests the entire input', async () => {
  const blob = new Blob(['<DL>', '<DT><A HREF="https://example.org/">x</A>'.repeat(5000), '</DL>']);
  let pending = false, chunks = 0;
  const file = { size: blob.size, slice(start, end) {
    assert.ok(!pending && end - start <= 16384);
    chunks++;
    return blob.slice(start, end);
  } };
  const result = await readBookmarks(file, origin, async batch => {
    assert.ok(batch.length <= 64 && !pending);
    pending = true;
    await Promise.resolve();
    pending = false;
    return { imported: batch.length };
  });
  assert.equal(result.imported, 5000);
  assert.ok(chunks > 10);
});

test('folders and links can cross levels but cannot form cycles or nest in a link', () => {
  const first = moveBookmark(tree, '/boards', 'f2', 'inside');
  assert.equal(first[0].children[1].children[1].id, '/boards');
  const second = moveBookmark(first, 'f2', 'f1', 'before');
  assert.deepEqual(second.map(row => row.id), ['f2', 'f1']);
  const third = moveBookmark(second, 'https://remote.example/', 'f1', 'after');
  assert.equal(third[2].id, 'https://remote.example/');
  assert.equal(moveBookmark(tree, 'f1', 'f2', 'inside'), null);
  assert.equal(moveBookmark(tree, 'f2', '/boards', 'inside'), null);
  assert.equal(moveBookmark(tree, 'f2', 'f2', 'before'), null);
  assert.deepEqual(treeChanges(third)['profile.starredPages'].map(row => row.url), ['/boards', '/list?a=1&b=2#top']);
  assert.equal(removeNode(first, 'f2')[0].children[2].id, '/boards');
});

test('only the selected row has a handle and actions after the name', () => {
  const jade = fs.readFileSync(path.join(__dirname, '../client/components/main/favoriteBookmarks.jade'), 'utf8');
  const row = jade.slice(jade.indexOf('template(name="favoriteLinkRow")'));
  assert.match(row, /if selected\s+span.fa.fa-arrows.favorite-link-handle/);
  assert.match(row, /button.js-select-bookmark[^\n]*\s+if selected\s+button.js-edit-favorite/);
  assert.match(row, /button.js-edit-favorite[\s\S]*button.js-add-bookmark-folder[\s\S]*button.js-remove-folder/);
  assert.doesNotMatch(row, /isTouchScreenOrShowDesktopDragHandles/);
  assert.equal(row.match(/draggable="true"/g).length, 1);
});

test('drag handles gate the actual page handlers and the workspace drop zones show the destination', () => {
  const read = file => fs.readFileSync(path.join(__dirname, '../client/components/main', file), 'utf8');
  const jade = read('favoriteBookmarks.jade');
  assert.match(jade, /each guides/);
  assert.ok(jade.indexOf('js-import-bookmarks') < jade.indexOf('+bookmarkViewport(menu=false'));
  assert.match(jade, /button.js-edit-favorite[\s\S]*i.fa.fa-pencil/);
  const js = read('../../features/favoriteBookmarks.js');
  const calls = [];
  let handlers, handles = true;
  const globals = {
    ...workspace, Utils: { showDragHandles: () => handles },
    Meteor: { callAsync: async (...args) => calls.push(args) },
    Template: { favoriteBookmarkTools: { events: map => { handlers = map; } } },
  };
  Function(...Object.keys(globals), js.slice(js.indexOf('function markDrop(')))(...Object.values(globals));
  const tpl = {};
  const row = document.createElement('div');
  row.dataset.id = '/boards';
  row.innerHTML = '<span class="favorite-link-handle"></span><a>Boards</a>';
  const folder = document.createElement('div');
  folder.dataset.id = 'f1';
  folder.dataset.folder = 'true';
  folder.getBoundingClientRect = () => ({ top: 0, height: 40 });
  const drag = target => handlers['dragstart .js-favorite-link']({
    target, currentTarget: row, preventDefault() {}, originalEvent: { dataTransfer: { setData() {} } },
  }, tpl);
  drag(row.firstChild);
  assert.ok(!tpl.dragged);
  row.classList.add('is-selected');
  drag(row.lastChild);
  assert.ok(!tpl.dragged);
  drag(row.firstChild);
  assert.equal(tpl.dragged.id, '/boards');
  const event = { currentTarget: folder, preventDefault() {}, originalEvent: {} };
  for (const [y, expected] of [[5, 'before'], [38, 'after'], [20, 'inside']]) {
    event.originalEvent.clientY = y;
    handlers['dragover .js-favorite-link'](event, tpl);
    assert.equal(folder.dataset.drop, expected);
  }
  handlers['drop .js-favorite-link'](event, tpl);
  assert.deepEqual(calls, [['moveFavoriteLink', '/boards', 'f1', 'inside']]);
  handles = false;
  drag(row.lastChild);
  assert.ok(!tpl.dragged);
  handlers['touchstart .js-favorite-link']({ target: row.lastChild, currentTarget: row }, tpl);
  assert.ok(!tpl.dragged);
  drag(row.firstChild);
  assert.equal(tpl.dragged.id, '/boards');
});

test('empty folders survive export and imported ids are ignored', async () => {
  const { entries } = await load(await render([{ id: 'ignored', name: 'Empty', children: [] }]));
  assert.deepEqual(entries, [{ title: 'Empty', folders: [], url: '' }]);
});

test('the inline editor saves both fields and cancel makes no server call', async () => {
  const js = fs.readFileSync(path.join(__dirname, '../client/features/favoriteBookmarks.js'), 'utf8');
  const calls = [];
  let handlers;
  const globals = {
    Template: { favoriteLinkRow: { events: map => { handlers = map; } } },
    Meteor: { callAsync: async (...args) => calls.push(args) },
    ...require('../models/lib/favoriteUrls'), isStarrablePageUrl,
  };
  Function(...Object.keys(globals), js.slice(js.indexOf('Template.favoriteLinkRow.events'), js.indexOf('// Match All Boards')))(...Object.values(globals));
  const form = document.createElement('form');
  form.innerHTML = '<input name="favoriteName" value="My server"><input name="address" value="https://new.example/">';
  const tpl = { editing: { set(value) { this.active = value; } } };
  handlers['click .js-cancel-favorite-edit']({}, tpl);
  assert.equal(calls.length, 0);
  await handlers['submit .favorite-link-editor'].call({ external: true, url: 'https://old.example/' },
    { currentTarget: form, preventDefault() {} }, tpl);
  assert.deepEqual(calls, [['editFavoriteLink', 'https://old.example/', 'My server', 'https://new.example/']]);
  assert.equal(tpl.editing.active, false);
});

test('skip counts distinguish duplicates and rejected links without exposing private data', async () => {
  const links = ['about:config', 'place:query', 'file:///private', 'file:///private2',
    'javascript:alert(1)', 'https://user:secret@example.com/', 'https://', '',
    'https://example.com/' + 'a'.repeat(2048), ...Array(67).fill('https://example.com/')];
  const file = new Blob(['<DL>', ...links.map(url => '<DT><A HREF="' + url + '">Private</A>'), '</DL>']);
  let first = true;
  const report = await readBookmarks(file, origin, async batch => {
    const imported = first ? 1 : 0;
    first = false;
    return { imported, skipped: { duplicates: batch.length - imported } };
  });
  assert.equal(report.total, links.length);
  assert.equal(report.imported, 1);
  assert.deepEqual(report.skipped, { 'about:': 1, 'place:': 1, 'file:': 2, protocol: 1,
    credentials: 1, invalid: 2, long: 1, duplicates: 66, depth: 0 });
  assert.equal(Object.values(report.skipped).reduce((a, b) => a + b), report.total - report.imported);
});
