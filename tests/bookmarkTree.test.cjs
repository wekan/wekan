const assert = require('node:assert/strict');
const { test } = require('node:test');
const fs = require('node:fs');
const path = require('node:path');
const { JSDOM } = require('jsdom');
const { readBookmarks } = require('../models/lib/bookmarkHtml');
const { writeBookmarks, importTree } = require('../server/lib/bookmarkFiles');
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

function load(source, profile = {}) {
  const { entries, total } = readBookmarks(source, origin, document);
  let id = 0;
  const { changes, imported } = importTree(profile, entries, () => 'f' + ++id);
  const updated = { ...profile };
  for (const [key, value] of Object.entries(changes)) updated[key.slice(8)] = value;
  return { tree: bookmarkTree(updated), total, imported, updated };
}

test('browser HTML preserves folders, order, queries, Unicode, and escaped titles', () => {
  const { tree, total, imported, updated } = load(html);
  assert.equal(imported, 3);
  assert.equal(total, 3);
  assert.deepEqual(workspace.collectIds(tree), ['f1', '/list?a=1&b=2#top', 'f2', 'https://remote.example/', '/boards']);
  assert.equal(tree[0].name, 'Work & travel');
  assert.equal(tree[0].children[0].title, 'Äiti & <Dad>');
  const output = writeBookmarks(tree, origin);
  assert.match(output, /^<!DOCTYPE NETSCAPE-Bookmark-file-1>/);
  assert.match(output, /HREF="https:\/\/kanban.example\/list\?a=1&amp;b=2#top"/);
  assert.ok(output.includes('Äiti &amp; &lt;Dad&gt;'));
  assert.deepEqual(load(output).tree, tree);
  assert.deepEqual(load(output, updated).tree, tree);
  assert.equal(load(output, updated).imported, 0);
});

test('disabled websites, credentials and executable URLs are skipped', () => {
  // Disabled imports are now rejected at the method boundary. Existing
  // folders are hidden, but their internal bookmarks are still reachable.
  const disabled = bookmarkTree(load(html).updated, false);
  assert.deepEqual(disabled.map(link => link.url), ['/list?a=1&b=2#top', '/boards']);
  assert.equal(load('<DL><DT><A HREF="javascript:alert(1)">bad</A><DT><A HREF="https://user@site/">x</A></DL>').imported, 0);
  for (const url of ['/\\evil.test', '/\t/evil.test', '//evil.test']) assert.equal(isStarrablePageUrl(url), false);
  const { updated } = load(html);
  assert.equal(workspace.findNode(bookmarkTree(updated, false), 'https://remote.example/'), null);
  assert.ok(workspace.findNode(bookmarkTree(updated, true), 'https://remote.example/'));
});

test('folders and links can cross levels but cannot form cycles or nest in a link', () => {
  const { tree } = load(html);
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

test('drag handles gate the actual page handlers and the workspace drop zones show the destination', () => {
  const read = file => fs.readFileSync(path.join(__dirname, '../client/components/main', file), 'utf8');
  const jade = read('favoriteBookmarks.jade');
  assert.match(jade, /if isTouchScreenOrShowDesktopDragHandles\s+span.fa.fa-arrows.favorite-link-handle/);
  assert.ok(jade.indexOf('js-import-bookmarks') < jade.indexOf('+favoriteBranch'));
  assert.match(jade, /button.js-edit-favorite[\s\S]*i.fa.fa-pencil/);
  const js = read('../../features/favoriteBookmarks.js');
  const calls = [];
  let handlers, handles = true;
  const globals = {
    ...workspace, Utils: { showDragHandles: () => handles }, favoriteLinks: () => load(html).tree,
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
  assert.equal(tpl.dragged.id, '/boards');
});

test('empty folders survive export and imported folder references cannot create cycles', () => {
  const { tree } = load('<DL><DT><H3>Empty</H3><DL><p></DL><p></DL>');
  assert.deepEqual(load(writeBookmarks(tree, origin)).tree, tree);
  const { created, imported } = importTree({}, [
    { parent: 0, url: '', title: 'Cycle' },
    { parent: 0, url: '/lost', title: 'No parent' },
  ], () => 'f');
  assert.equal(created + imported, 0);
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
