'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { randomBytes } = require('node:crypto');
const { spawn } = require('node:child_process');
const { once } = require('node:events');
const { readBookmarks } = require('../models/lib/bookmarkHtml');
const { writeBookmarks } = require('../server/lib/bookmarkFiles');
const { BookmarkStore } = require('../server/lib/bookmarkStore');

const root = path.join(__dirname, '..');
const mongod = path.join(root, '.meteor/local/dev_bundle/mongodb/bin/mongod');
const randomId = () => randomBytes(10).toString('hex');

test('database windows, ownership, migration, ordering, search and streaming', {
  skip: !fs.existsSync(mongod) || !process.env.WEKAN_BOOKMARK_MONGO_TEST,
}, async t => {
  const { MongoClient } = require('mongodb');
  const listener = require('node:net').createServer().listen(0, '127.0.0.1');
  await once(listener, 'listening');
  const { port } = listener.address();
  listener.close();
  await once(listener, 'close');
  const dir = fs.mkdtempSync(path.join(root, '.tools/tmp/bookmarks-'));
  const child = spawn(mongod, ['--dbpath', dir, '--bind_ip', '127.0.0.1', '--port', String(port),
    '--nounixsocket', '--logpath', path.join(dir, 'server.log')], { stdio: 'ignore' });
  const client = new MongoClient('mongodb://127.0.0.1:' + port, { serverSelectionTimeoutMS: 10000 });
  t.after(async () => {
    await client.close();
    if (child.exitCode === null) {
      child.kill('SIGTERM');
      await once(child, 'close');
    }
    fs.rmSync(dir, { recursive: true, force: true });
  });
  const db = (await client.connect()).db('bookmarks').collection('userBookmarks');
  await db.createIndex({ userId: 1, parent: 1, position: 1, _id: 1 });
  await db.createIndex({ userId: 1, url: 1 });
  await db.createIndex({ userId: 1, pageOrder: 1 });
  const store = new BookmarkStore(db, 'alice', randomId);
  const other = new BookmarkStore(db, 'bob', randomId);
  assert.equal(await store.importRoot(), '');
  const legacy = { starredPages: [{ url: '/old', title: 'Old' }],
    favoriteUrls: [{ url: 'https://old.example/', title: 'External' }],
    favoriteTree: [{ name: 'Group', id: 'group', children: [{ id: '/old' }] }] };
  await store.migrate(legacy);
  await store.migrate(legacy);
  assert.equal((await store.window(0, 5, [])).total, 2);
  assert.equal((await store.window(1, 1, ['group'])).rows[0].url, '/old');
  assert.equal((await other.window(0, 5, ['group'])).total, 0);
  assert.equal(await other.move('group', '/old', 'after'), false);
  const origin = 'https://local.example';
  const lines = Array.from({ length: 10000 }, (_, i) =>
    '<DT><A HREF="https://' + (i % 2 ? 'site' : 'local') + '.example/' + i + '">Test [' + i + ']</A>');
  const file = new Blob(['<DL>', ...lines, lines[0], '</DL>']);
  const result = await readBookmarks(file, origin, batch => store.append(batch));
  assert.equal(result.imported, 10000);
  assert.equal(result.skipped.duplicates, 1);
  assert.equal((await store.window(9999, 8, [])).rows.length, 3);
  assert.equal((await store.pages(4999, 9)).rows.length, 2);
  assert.equal((await store.pages(0, 1)).rows[0].url, '/old');
  assert.equal((await store.search(0, 2, 'tEST [9999]', true)).total, 0);
  assert.equal((await store.search(0, 2, 'tEST [9999]', false)).total, 1);
  assert.equal((await store.search(0, 2, 'site.example', false)).rows.length, 2);
  assert.equal((await other.search(0, 5, 'test', false)).total, 0);
  const sub = await store.folder('group', 'Child');
  assert.equal(await store.move('group', sub, 'inside'), false);
  assert.equal(await store.move('/9998', sub, 'inside'), true);
  assert.equal((await store.pages(1, 1)).rows[0].url, '/9998');
  await store.removeFolder(await store.node('group'));
  assert.equal((await store.pages(1, 1)).rows[0].url, '/9998');
  assert.deepEqual(Object.keys(await store.node('/9998')).sort(),
    ['_id', 'name', 'pageOrder', 'parent', 'position', 'url', 'userId']);
  let links = 0;
  for await (const chunk of writeBookmarks(store, origin)) {
    assert.ok(chunk.length < 512);
    if (chunk.includes('<A HREF')) links++;
  }
  assert.equal(links, 10002);
  const treeOwner = new BookmarkStore(db, 'tree', randomId);
  await treeOwner.append([
    { title: 'Child', folders: ['A', 'B'], url: '/one' },
    { title: 'Sibling', folders: ['A'], url: '/two' },
    { title: 'Last', folders: ['A', 'C'], url: '/three' },
  ]);
  const branches = (await treeOwner.ancestors((await treeOwner.node('/one')).parent)).map(row => row._id);
  branches.push((await treeOwner.node('/three')).parent);
  for (const [offset, expected] of [[1, ['tee']], [2, ['line', 'elbow']], [3, ['tee']],
    [4, ['elbow']], [5, ['blank', 'elbow']]]) {
    assert.deepEqual((await treeOwner.window(offset, 1, branches)).rows[0].guides, expected);
  }
  const top = branches[1];
  await treeOwner.append([{ title: 'Site', folders: ['A', 'B'], url: 'https://remote.test/' },
    { title: 'Keep', folders: [], url: '/keep' }]);
  assert.deepEqual(await other.removeSubtree(top), { count: 0, sites: 0, pages: 0 });
  assert.equal((await treeOwner.pages(0, 10)).total, 4);
  assert.deepEqual(await treeOwner.removeSubtree(top), { count: 7, pages: 3, sites: 1 });
  assert.deepEqual((await treeOwner.window(0, 5, [])).rows.map(row => row.url), ['/keep']);
  const dated = await store.importRoot();
  assert.match((await store.node(dated)).name, /^\d{4}-\d{2}-\d{2} .* UTC$/);
  for (const url of ['/new1', '/new2']) {
    await store.append([{ title: 'Imported', url, folders: ['Nested'] }], dated);
  }
  assert.equal((await store.window(0, 1, [])).rows[0].id, dated);
  assert.deepEqual((await store.pages(0, 3)).rows.map(row => row.url), ['/new1', '/new2', '/old']);
  assert.equal((await store.ancestors((await store.node('/new2')).parent))[1]._id, dated);
  await assert.rejects(other.append([{ folders: [], title: 'Other', url: '/other' }], dated));
  const later = await store.importRoot();
  await store.append([{ folders: [], title: 'Later', url: '/later' }], later);
  assert.deepEqual((await store.window(0, 2, [])).rows.map(row => row.id), [later, dated]);
  assert.equal((await store.pages(0, 1)).rows[0].url, '/later');
});

test('the viewport replaces its slice and resets the offset when the search changes', async () => {
  const src = fs.readFileSync(path.join(root, 'client/lib/bookmarkWindow.js'), 'utf8');
  const hooks = {}, data = {}, calls = [];
  class Variable {
    constructor(value) { this.value = value; }
    get() { return this.value; }
    set(value) { this.value = value; }
  }
  const register = Function('ReactiveVar', 'ResizeObserver', 'Tracker', 'ReactiveCache', 'Template',
    src.replace(/^import .*$/gm, '').replaceAll('export function', 'function') + 'return registerBookmarkWindow;')(
    Variable, class { observe() {} }, { nonreactive: fn => fn() }, { getCurrentUser: () => ({}) }, { currentData: () => data });
  register({ onCreated(fn) { hooks.create = fn; }, onRendered(fn) { hooks.render = fn; },
    onDestroyed() {}, helpers() {}, events() {} }, async (offset, limit, tpl) => {
    calls.push([offset, limit, tpl.term]);
    return { total: 10000, rows: Array.from({ length: limit }, (_, i) => ({ id: offset + i })) };
  });
  const box = { closest: () => null, scrollTop: 0, clientHeight: 420, addEventListener() {} };
  const instance = { view: {}, find: () => box, autorun(fn) { this.run = fn; } };
  hooks.create.call(instance);
  hooks.render.call(instance);
  await instance.run();
  box.scrollTop = 42 * 8000;
  await instance.refresh();
  assert.equal(instance.page.get().rows[0].id, 8000);
  assert.equal(instance.page.get().rows.length, 11);
  data.search = 'Project';
  await instance.run();
  assert.deepEqual(calls, [[0, 11, ''], [8000, 11, ''], [0, 11, 'Project']]);
});
