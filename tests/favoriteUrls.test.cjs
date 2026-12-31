const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { test } = require('node:test');
const { favoriteUrl } = require('../models/lib/favoriteUrls');
const read = file => fs.readFileSync(path.join(__dirname, '..', file), 'utf8');

test('accepts named HTTP(S) sites, including local hosts, without embedded credentials', () => {
  assert.deepEqual(favoriteUrl(' Home ', ' http://kanban:8080 '),
    { title: 'Home', url: 'http://kanban:8080/' });
  assert.equal(favoriteUrl('Docs', 'https://EXAMPLE.org/wiki?q=1#top').url,
    'https://example.org/wiki?q=1#top');
  for (const url of ['//example.org', '/local', 'https://', 'javascript:alert(1)',
    'data:text/html,test', 'https://me:password@example.org', 'https://bad host',
    'ftp://example.org', 'https://example.org/' + 'a'.repeat(2048)]) {
    assert.equal(favoriteUrl('Name', url), null);
  }
  assert.equal(favoriteUrl(' ', 'https://example.org'), null);
});

test('server checks the switch and writes only the signed-in profile', async () => {
  const src = read('server/bookmarks.js');
  const settings = {};
  const user = { userId: 'owner' };
  const globals = {
    ...require('../models/lib/bookmarkTree'), ...require('../models/lib/starredPages'),
    ...require('../server/lib/bookmarkStore'),
    Settings: { findOneAsync: async () => settings },
    Meteor: { Error, methods: map => Object.assign(user, map) },
    check() {}, Match: { OneOf() {} },
  };
  const remove = Function(...Object.keys(globals),
    src.slice(src.indexOf('async function authorize'), src.indexOf('const ticketHash'))
      .replaceAll('export async', 'async') + 'return removeBookmark;')(...Object.values(globals));
  const url = 'https://board.example/';
  const internal = { folders: [], title: 'Boards', url: '/boards' };
  const website = { folders: [], title: 'Home', url };
  for (const value of [undefined, false, 'true']) {
    settings.favoritesCustomUrlEnabled = value;
    await assert.rejects(user.deleteAllBookmarks(), /not-authorized/);
    await assert.rejects(user.bookmarkWindow(0, 20, []), /not-authorized/);
    await assert.rejects(remove('owner', 'url', url), /not-authorized/);
    await assert.rejects(user.addFavoriteUrl('Home', url), /not-authorized/);
    await assert.rejects(user.importBookmarks([internal]), /not-authorized/);
    await assert.rejects(user.importBookmarks([website]), /not-authorized/);
    await assert.rejects(user.exportBookmarks(), /not-authorized/);
    await assert.rejects(user.updateBookmarkFolder('add', '', 'Work'), /not-authorized/);
    await assert.rejects(user.updateBookmarkFolder('removeTree', 'folder1', ''), /not-authorized/);
    await assert.rejects(user.editFavoriteLink('/boards', 'Other', url), /not-authorized/);
    await assert.rejects(user.moveFavoriteLink('/boards', url, 'before'), /not-authorized/);
  }
  settings.favoritesCustomUrlEnabled = true;
  await assert.rejects(user.addFavoriteUrl.call({}, 'Home', url), /not-logged-in/);
  await assert.rejects(user.importBookmarks.call({}, [internal]), /not-logged-in/);
  await assert.rejects(user.exportBookmarks.call({}), /not-logged-in/);
  await assert.rejects(user.deleteAllBookmarks.call({}), /not-logged-in/);
  await assert.rejects(user.addFavoriteUrl('Home', 'file:///local'), /invalid-url/);
  await assert.rejects(user.bookmarkWindow(0, 101, []), /invalid-window/);
  await assert.rejects(user.importBookmarks(Array(65).fill(website)), /invalid-bookmarks/);
  settings.disableAllImport = true;
  await assert.rejects(user.importBookmarks([website]), /not-authorized/);
  await assert.rejects(user.importBookmarks([website], 'existing-folder'), /not-authorized/);
  settings.disableAllImport = false;
  settings.disableAllExport = true;
  await assert.rejects(user.exportBookmarks(), /not-authorized/);
  assert.match(src, /await authorize\(owner._id, 'export'\)/);
  assert.match(src, /await pipeline\(writeBookmarks/);
  assert.match(read('server/models/users.js'), /Users.updateAsync\(this.userId, \{ \$pull: \{ \[fields\[kind\]\]: value/);
  assert.match(read('models/users.js'), /USER_UPDATE_FORBIDDEN_PREFIXES = \[[^\]]*'profile.favoriteUrls'/);
});

test('only the full page has removal controls, and cancellation leaves favorites untouched', async () => {
  const header = read('client/components/main/header.jade');
  assert.doesNotMatch(header, /removeFavoriteButton|js-remove-favorite/);
  assert.match(header, /see-all-starred-items[\s\S]*if favoriteToolsReady\s+\+favoriteUrlForm/);
  const optional = read('client/components/main/favoriteBookmarks.jade');
  assert.match(optional, /form.js-add-favorite-url/);
  assert.match(optional, /iframe\.favorite-website\(sandbox=previewSandbox credentialless="" referrerpolicy="no-referrer"/);
  const links = optional.split('\n').filter(line => line.includes('a.js-open-favorite-url('));
  assert.equal(links.length, 2);
  for (const link of links) assert.match(link, /target="_blank" rel="noopener noreferrer"/);
  const page = read('client/components/main/starredItems.jade') + optional;
  for (const kind of ['board', 'page', 'card', 'swimlane', 'list', 'url']) {
    assert.ok(page.includes('+removeFavoriteButton(kind="' + kind + '"'));
  }
  const src = read('client/components/main/starredItems.js');
  let handler, confirmed = false;
  const calls = [];
  Function('Template', 'window', 'Meteor', 'TAPi18n', src.slice(src.indexOf('Template.removeFavoriteButton.events'), src.length))(
    { removeFavoriteButton: { events: map => { handler = map['click .js-remove-favorite']; } } },
    { confirm: () => confirmed }, { callAsync: (...args) => calls.push(args) }, { __: key => key });
  const event = { preventDefault() {}, stopPropagation() {} };
  const entry = { title: 'Home', kind: 'url', value: 'https://home/' };
  await handler.call(entry, event);
  assert.equal(calls.length, 0);
  confirmed = true;
  await handler.call(entry, event);
  assert.deepEqual(calls, [['removeFavorite', 'url', entry.value]]);
});

test('every locale preserves the bookmark labels and placeholder inventory', () => {
  const dir = 'imports/i18n/data/';
  const en = JSON.parse(read(dir + 'en.i18n.json'));
  const tokens = value => (value.match(/__\w+__|%(?:\d+\$)?[a-z]/gi) || []).sort();
  for (const file of fs.readdirSync(path.join(__dirname, '..', dir)).filter(f => f.endsWith('.i18n.json'))) {
    const data = JSON.parse(read(dir + file));
    const label = data['allboards.starred'];
    const manage = data['see-all-starred-items'];
    for (const key of ['bookmarksPopup-title', 'starred-pages', 'starred-boards']) {
      assert.equal(data[key], label, file + ' ' + key);
    }
    const help = [
      'help-all-boards-what-it-is-description',
      'help-member-settings-what-it-is-description',
      'help-bookmarks-how-it-works-description',
    ];
    for (const key of [...help, 'favorites-custom-url-setting']) {
      assert.ok(data[key].includes(label), file + ' ' + key);
    }
    assert.ok(data['help-bookmarks-how-it-works-description'].includes(manage), file);
    for (const key of [
      ...help, 'allboards.starred', 'see-all-starred-items',
      'favorite-embedding-note', 'bookmark-delete-folder-only',
      'bookmark-delete-folder-tree', 'delete-all', 'import-bookmarks',
      'export-bookmarks', 'favorite-custom-url', 'favorite-url-example',
      'favorites-custom-url-setting', 'favorites-custom-url-desc',
    ]) {
      assert.ok(data[key], file);
      assert.deepEqual(tokens(data[key]), tokens(en[key]), file);
    }
  }
});

test('bookmark commands use localized browser terms and scripts', () => {
  for (const [locale, title, manage] of [
    ['fi', 'Kirjanmerkit', 'Hallitse kirjanmerkkejä'],
    ['de', 'Lesezeichen', 'Lesezeichen verwalten'],
    ['fr', 'Marque-pages', 'Organiser les marque-pages'],
    ['ar', 'الإشارات المرجعية', 'إدارة الإشارات المرجعية'],
    ['ja-HI', 'ぶっくまーく', 'ぶっくまーくを かんり'],
    ['zh-Hans', '书签', '管理书签'],
    ['zh-Hant', '書籤', '管理書籤'],
  ]) {
    const data = JSON.parse(read(`imports/i18n/data/${locale}.i18n.json`));
    assert.equal(data['bookmarksPopup-title'], title, locale);
    assert.equal(data['see-all-starred-items'], manage, locale);
  }
});

test('only site admins can enable URL favorites and disabling hides saved links', async () => {
  const src = read('server/methods/instanceFeatures.js');
  const admin = src.slice(src.indexOf('async function requireSiteAdmin'), src.indexOf('Meteor.methods({'));
  const save = src.slice(src.indexOf('  async saveFavoritesCustomUrlEnabled'), src.indexOf('  // #2217:'));
  let isAdmin = false;
  const settings = { _id: 'site' };
  const methods = Function('Meteor', 'Settings', 'check', admin + 'return {' + save + '}')(
    { userAsync: async () => ({ isAdmin }), Error }, {
      findOneAsync: async () => settings,
      updateAsync: async (id, modifier) => Object.assign(settings, modifier.$set),
    }, value => assert.equal(typeof value, 'boolean'));
  const client = read('client/lib/favoriteUrls.js').replace(/^import .*$/gm, '').replaceAll('export function', 'function');
  const profile = { favoriteUrls: [{ title: 'Home', url: 'https://home/' }] };
  const links = Function('ReactiveCache', 'favoriteUrl', client.slice(0, client.indexOf('const ready =')) + 'return favoriteUrlCount')({
    getCurrentSetting: () => settings, getCurrentUser: () => ({ profile }),
  }, favoriteUrl);
  assert.equal(links(), 0);
  await assert.rejects(methods.saveFavoritesCustomUrlEnabled(true), /error-notAuthorized/);
  isAdmin = true;
  await methods.saveFavoritesCustomUrlEnabled(true);
  assert.equal(links(), 1);
  profile.bookmarkLibrary = { sites: 20000 };
  assert.equal(links(), 20000);
  await methods.saveFavoritesCustomUrlEnabled(false);
  assert.equal(links(), 0);
  assert.equal(profile.favoriteUrls.length, 1);
});

test('only cross-origin previews can use their site storage', () => {
  const src = read('client/features/favoriteBookmarks.js');
  const start = src.indexOf('Template.favoriteWebsitePopup.helpers');
  const end = src.indexOf('Template.favoriteBookmarkTools.onCreated', start);
  let popup;
  Function('Template', 'window', 'favoriteUrlsEnabled', src.slice(start, end))(
    { favoriteWebsitePopup: { helpers(value) { popup = value; } } },
    { location: { origin: 'https://boards.example' } }, () => true);
  const sandbox = url => popup.previewSandbox.call({ url });
  assert.equal(sandbox('https://boards.example:443/a'), 'allow-scripts');
  assert.equal(sandbox('https://boards.example:8443/'), 'allow-scripts allow-same-origin allow-forms');
  assert.equal(sandbox('https://other.example/'), 'allow-scripts allow-same-origin allow-forms');
});

test('frame and opaque messages are stopped before application listeners, even after closure', () => {
  const handlers = {};
  const win = {
    addEventListener(type, handler, capture) {
      assert.equal(capture, true);
      handlers[type] = handler;
    },
  };
  const first = { parent: win };
  const second = { parent: win };
  const doc = { querySelectorAll: () => [first, second].map(contentWindow => ({ contentWindow })) };
  Function('window', 'document', read('client/lib/opaqueWindowMessages.js'))(win, doc);
  for (const type of ['message', 'messageerror']) {
    let stopped = 0;
    const event = {
      origin: 'null', source: null,
      get data() { throw new Error('Untrusted payload accessed'); },
      stopImmediatePropagation() { stopped++; },
    };
    handlers[type](event);
    event.source = {};
    handlers[type](event);
    assert.equal(stopped, 2);
    event.origin = 'https://example.org';
    for (const source of [null, { closed: true }, first, second, { parent: first }, { parent: second }]) {
      event.source = source;
      handlers[type](event);
    }
    assert.equal(stopped, 8);
    event.source = win;
    handlers[type](event);
    const popup = {};
    event.source = { parent: win }; // Unrelated iframe.
    handlers[type](event);
    popup.parent = popup;
    event.source = popup;
    handlers[type](event);
    assert.equal(stopped, 8);
    win.top = popup;
    event.source = { parent: popup }; // Another embedded WeKan.
    handlers[type](event);
    assert.equal(stopped, 9);
  }
});

test('the menu saves a named URL and opens it in the WeKan popup', async () => {
  const source = read('client/features/favoriteBookmarks.js');
  const events = {};
  let opened;
  const calls = [];
  const open = source.slice(source.indexOf('function openFavoriteUrl'), source.indexOf('Template.favoriteWebsitePopup.helpers'));
  let enabled = false;
  Function('Template', 'Meteor', 'favoriteUrl', 'showWebsitePreview', 'favoriteUrlsEnabled',
    open + source.slice(source.indexOf('Template.favoriteUrlForm.events({'), source.indexOf('Template.favoriteBookmarkTools.events({')))(
    { favoriteUrlForm: { events: map => Object.assign(events, map) },
      favoriteMenuLinks: { events: map => Object.assign(events, map) } },
    { callAsync: (...args) => calls.push(args) }, favoriteUrl,
    site => { opened = site; }, () => enabled);
  const form = {
    elements: { favoriteName: { value: ' Home ' }, address: { value: 'https://home' } },
    reset() { this.saved = true; },
  };
  const event = { preventDefault() {}, currentTarget: form };
  await events['submit .js-add-favorite-url'](event);
  events['click .js-open-favorite-url'](event);
  assert.equal(opened, undefined);
  assert.deepEqual(calls, []);
  enabled = true;
  await events['submit .js-add-favorite-url'](event);
  assert.equal(form.saved, true);
  assert.deepEqual(calls, [['addFavoriteUrl', 'Home', 'https://home/']]);
  events['click .js-open-favorite-url'].call({ title: 'Invalid', url: 'javascript:void(0)' }, event);
  assert.equal(opened, undefined);
  const entry = { title: 'Home', url: 'https://home/' };
  events['click .js-open-favorite-url'].call(entry, event);
  assert.deepEqual(opened, entry);
});

test('only enabled instances render file controls and the bookmark editor', async () => {
  const jade = read('client/components/main/starredItems.jade');
  const controls = read('client/components/main/favoriteBookmarks.jade');
  assert.match(jade, /if favoriteToolsReady\s+\+favoriteBookmarkTools/);
  for (const name of ['js-import-bookmarks', 'js-bookmark-file', 'js-export-bookmarks', 'js-add-bookmark-folder']) {
    assert.ok(controls.includes(name));
  }
  assert.match(controls, /\+bookmarkViewport\(menu=false search=search\)/);
  assert.match(controls, /unless importDisabled/);
  assert.match(controls, /unless exportDisabled/);
  assert.match(jade, /\+pageStarWindow\(menu=false[\s\S]*each rows[\s\S]*href=/);
  const src = read('client/features/favoriteBookmarks.js');
  const calls = [];
  let handlers;
  Function('Template', 'Meteor', 'favoriteUrlsEnabled',
    src.slice(src.indexOf('Template.favoriteBookmarkTools.events({'), src.lastIndexOf("  'click .js-open-favorite-url'")) + '});')(
    { favoriteBookmarkTools: { events: events => { handlers = events; } } },
    { callAsync: method => calls.push(method) }, () => false);
  await handlers['click .js-delete-all-bookmarks']();
  handlers['click .js-import-bookmarks']();
  await handlers['change .js-bookmark-file']({ currentTarget: { files: [{}] } });
  await handlers['click .js-export-bookmarks']();
  assert.deepEqual(calls, []);
  assert.match(src, /await Meteor.callAsync\('exportBookmarks'\)/);
  assert.doesNotMatch(src, /writeBookmarks/);
});

test('direct profile updates cannot write any bookmark collection', () => {
  const src = read('models/users.js');
  const guards = src.slice(src.indexOf('const TEMPLATE_POINTERS ='), src.indexOf('// Custom MongoDB engine'));
  const forbidden = Function(guards.replaceAll('export ', '') + 'return hasForbiddenUserUpdateField')();
  for (const field of ['starredPages', 'favoriteTree', 'favoriteUrls', 'bookmarkLibrary']) {
    assert.ok(forbidden(['profile'], { $push: { ['profile.' + field]: {} } }));
    assert.ok(forbidden(['profile'], { $set: { ['profile.' + field + '.0.url']: 'https://example.org/' } }));
  }
  assert.ok(forbidden(['profile'], { $set: { profile: {} } }));
  assert.equal(forbidden(['profile'], { $set: { 'profile.fullname': 'Name' } }), false);
});

test('the optional bundle loads only on demand and a late response cannot reopen disabled tools', async () => {
  const gate = read('client/lib/favoriteUrls.js');
  const specifier = "import('../features/favoriteBookmarks.js')";
  assert.ok(gate.includes(specifier));
  const source = gate.replace(/^import .*$/gm, '').replaceAll('export function', 'function')
    .replace(specifier, 'download()');
  class ReactiveVar {
    constructor(value) { this.value = value; }
    get() { return this.value; }
    set(value) { this.value = value; }
  }
  let setting, finish, downloads = 0;
  const hooks = [];
  const template = { autorun(fn) { hooks.push(fn); fn(); } };
  const loader = Function('ReactiveCache', 'ReactiveVar', 'download',
    source + 'return {loadFavoriteTools, favoriteToolsReady}')(
    { getCurrentSetting: () => setting }, ReactiveVar, () => {
      downloads++;
      return new Promise(resolve => { finish = resolve; });
    });
  const switchTo = value => {
    setting = { favoritesCustomUrlEnabled: value };
    hooks.forEach(run => run());
  };
  loader.loadFavoriteTools.call(template);
  switchTo(false);
  assert.equal(downloads, 0);
  switchTo(true);
  loader.loadFavoriteTools.call(template);
  assert.equal(downloads, 1);
  assert.equal(loader.favoriteToolsReady(), false);
  switchTo(false);
  finish();
  await Promise.resolve();
  assert.equal(loader.favoriteToolsReady(), false);
  switchTo(true);
  assert.equal(loader.favoriteToolsReady(), true);
  assert.equal(downloads, 1);
  for (const file of ['header', 'starredItems']) {
    const js = read('client/components/main/' + file + '.js');
    assert.match(js, /onCreated\(loadFavoriteTools\)/);
    assert.doesNotMatch(js, /bookmarkHtml|bookmarkTree|readBookmarks|writeBookmarks|importBookmarks|exportBookmarks/);
  }
  assert.doesNotMatch(read('client/imports.js') + read('client/features/main.js'), /favoriteBookmarks/);
  assert.match(read('client/features/favoriteBookmarks.js'), /change .js-bookmark-file[\s\S]*?import\('.*bookmarkHtml.js'\)/);
});

test('Delete all confirms the whole bookmark library and leaves other stars and users alone', async () => {
  const jade = read('client/components/main/favoriteBookmarks.jade');
  assert.match(jade, /button.js-delete-all-bookmarks[\s\S]*?{{_ 'delete-all'}}/);
  assert.doesNotMatch(jade.slice(0, jade.indexOf('template(name="favoriteBookmarkTools")')), /js-delete-all-bookmarks/);
  const server = read('server/bookmarks.js');
  const profile = { bookmarkLibrary: { count: 15, sites: 9, pages: 4 }, starredBoards: ['board'] };
  const writes = [];
  const user = { userId: 'owner' };
  const globals = {
    ...require('../server/lib/bookmarkStore'),
    Settings: { findOneAsync: async () => ({ favoritesCustomUrlEnabled: true }) },
    Random: { id: () => 'new' },
    collection: () => ({ deleteMany: async selector => writes.push(selector) }),
    Meteor: { Error, methods: map => Object.assign(user, map), users: {
      findOneAsync: async () => ({ profile }),
      updateAsync: async (id, changes) => writes.push([id, changes]),
    } },
  };
  Function(...Object.keys(globals), server.slice(server.indexOf('async function authorize'),
    server.indexOf('const ticketHash')).replaceAll('export async', 'async'))(...Object.values(globals));
  const src = read('client/features/favoriteBookmarks.js');
  let handler, confirmed = false, busy = false;
  const status = { textContent: 'stale' };
  const tpl = { bookmarkBusy: { get: () => busy, set: value => { busy = value; } },
    view: {}, find: () => status };
  Function('Template', 'Meteor', 'favoriteUrlsEnabled', 'window', 'TAPi18n',
    src.slice(src.indexOf('Template.favoriteBookmarkTools.events({'), src.lastIndexOf("  'click .js-open-favorite-url'")) + '});')(
    { favoriteBookmarkTools: { events: map => { handler = map['click .js-delete-all-bookmarks']; } } },
    { callAsync: name => user[name]() }, () => true,
    { confirm(message) {
      assert.match(message, /delete-all[\s\S]*starred-pages.*favorite-custom-url.*webdav-folder/);
      return confirmed;
    } }, { __: key => key });
  await handler({}, tpl);
  assert.deepEqual(writes, []);
  confirmed = true;
  busy = true;
  await handler({}, tpl);
  assert.deepEqual(writes, []);
  busy = false;
  await handler({}, tpl);
  assert.deepEqual(writes, [{ userId: 'owner' }, ['owner', { $set: {
    'profile.bookmarkLibrary': { count: 0, sites: 0, pages: 0, revision: 'new' },
  } }]]);
  assert.equal(status.textContent, '');
  assert.equal(busy, false);
});

test('YouTube previews use video IDs and preserve start times without forwarding tracking', () => {
  const { bookmarkEmbed } = require('../client/features/bookmarkEmbed');
  const id = 'aBC_123-xYz';
  const player = 'https://www.youtube-nocookie.com/embed/' + id;
  for (const link of [
    'https://www.youtube.com/watch?v=' + id + '&si=tracking',
    'https://m.youtube.com/watch?feature=shared&v=' + id,
    'http://youtu.be/' + id,
    'https://youtube.com/shorts/' + id + '/',
    'https://www.youtube.com/live/' + id,
    'https://youtube.com/embed/' + id,
    player,
  ]) assert.equal(bookmarkEmbed(link), player, link);
  assert.equal(bookmarkEmbed('https://youtu.be/' + id + '?t=1h2m3s'), player + '?start=3723');
  assert.equal(bookmarkEmbed('https://youtu.be/' + id + '#t=75'), player + '?start=75');
  assert.equal(bookmarkEmbed(player + '?start=18&list=PL_abc-12'), player + '?start=18&list=PL_abc-12');
  assert.equal(bookmarkEmbed(player + '?t=-1&list=invalid%26value'), player);
  for (const link of [
    'https://youtube.com.example.org/watch?v=' + id,
    'https://youtube.com@other.example/watch?v=' + id,
    'https://youtube.com:8080/watch?v=' + id,
    'https://youtu.be/' + id + '/extra',
    'https://youtube.com/watch?v=short',
    'https://youtube.com/playlist',
    'https://youtube.com/watch?v=abc%2Fx123456',
    'javascript:alert(1)',
  ]) assert.equal(bookmarkEmbed(link), null, link);
});

test('website previews use provider-specific players, maps and document viewers', () => {
  const { bookmarkEmbed } = require('../client/features/bookmarkEmbed');
  const parent = new URL('https://boards.example:8443/starred-items');
  const uuid = '55ac7849-4886-4adc-abe5-10790adcc42b';
  for (const [link, expected] of [
    ['youtube.com/playlist?list=PLabc', 'www.youtube-nocookie.com/embed/videoseries?list=PLabc'],
    ['vimeo.com/123456/a1b2', 'player.vimeo.com/video/123456?h=a1b2'],
    ['www.vimeo.com/channels/news/123', 'player.vimeo.com/video/123'],
    ['dai.ly/xabc', 'www.dailymotion.com/embed/video/xabc'],
    ['www.dailymotion.com/video/xabc_title', 'www.dailymotion.com/embed/video/xabc'],
    ['loom.com/share/abc', 'www.loom.com/embed/abc'],
    ['www.ted.com/talks/some_talk', 'embed.ted.com/talks/some_talk'],
    ['www.tiktok.com/@example/video/123', 'www.tiktok.com/player/v1/123'],
    ['archive.org/details/test.item', 'archive.org/embed/test.item'],
    ['video.example/videos/watch/' + uuid, 'video.example/videos/embed/' + uuid],
    ['www.twitch.tv/videos/123', 'player.twitch.tv/?video=v123&parent=boards.example&autoplay=false'],
    ['clips.twitch.tv/ABC', 'clips.twitch.tv/embed?clip=ABC&parent=boards.example&autoplay=false'],
    ['twitch.tv/test/clip/ABC', 'clips.twitch.tv/embed?clip=ABC&parent=boards.example&autoplay=false'],
    ['codepen.io/user/pen/abc', 'codepen.io/user/embed/abc'],
    ['jsfiddle.net/user/abc/3/', 'jsfiddle.net/user/abc/3/embedded/'],
    ['www.canva.com/design/ABC/DEF/view', 'www.canva.com/design/ABC/DEF/view?embed'],
    ['figma.com/file/ABC/title?node-id=1-2', 'embed.figma.com/design/ABC?embed-host=wekan&node-id=1-2'],
    ['docs.google.com/document/d/ABC/edit', 'docs.google.com/document/d/ABC/preview'],
    ['docs.google.com/spreadsheets/d/ABC/edit#gid=1', 'docs.google.com/spreadsheets/d/ABC/preview#gid=1'],
    ['docs.google.com/presentation/d/ABC/edit', 'docs.google.com/presentation/d/ABC/preview'],
    ['docs.google.com/forms/d/e/ABC/viewform', 'docs.google.com/forms/d/e/ABC/viewform?embedded=true'],
    ['drive.google.com/file/d/ABC/view?resourcekey=X', 'drive.google.com/file/d/ABC/preview?resourcekey=X'],
    ['www.google.com/maps?q=New+York', 'www.google.com/maps?output=embed&q=New%20York'],
  ]) assert.equal(bookmarkEmbed('https://' + link, parent), 'https://' + expected, link);

  const map = new URL(bookmarkEmbed('https://openstreetmap.org/?mlat=60&mlon=25#map=12/60/25', parent));
  assert.equal(map.pathname, '/export/embed.html');
  assert.equal(map.searchParams.get('marker'), '60,25');
  const [west, south, east, north] = map.searchParams.get('bbox').split(',').map(Number);
  assert.ok(west < 25 && east > 25 && south < 60 && north > 60);
  for (const link of [
    'vimeo.com.example.org/123', 'vimeo.com/user', 'drive.google.com/drive/my-drive',
    'www.openstreetmap.org/#map=27/91/0', 'www.twitch.tv/settings',
    'jsfiddle.net/abc/embedded/', 'player.vimeo.com/video/123?loop=1',
    'example.org/embed/abc', 'example.org/videos/watch/not-a-uuid',
  ]) assert.equal(bookmarkEmbed('https://' + link, parent), null, link);
  assert.equal(bookmarkEmbed('https://example.org/videos/watch/' + uuid,
    new URL('https://example.org')), null);
});
