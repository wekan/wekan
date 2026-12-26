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
  const src = read('server/models/users.js');
  const gate = src.slice(src.indexOf('async function requireFavoriteUrls'), src.indexOf('Meteor.methods({'));
  const methods = src.slice(src.indexOf('  async addFavoriteUrl('), src.indexOf('  async toggleBoardStar('));
  const updates = [];
  const settings = {};
  const user = Function('Meteor', 'Users', 'Settings', 'favoriteUrl', 'check', 'Match',
    gate + 'return {userId:"owner",' + methods + '}')(
    { Error }, { updateAsync: async (...args) => updates.push(args) },
    { findOneAsync: async () => settings }, favoriteUrl, (value, type) => {
      if (Array.isArray(type)) assert.ok(type.includes(value));
      else assert.equal(typeof value, 'string');
    }, { OneOf: (...args) => args });
  const url = 'https://board.example/';
  await assert.rejects(user.addFavoriteUrl('Home', url), /not-authorized/);
  settings.favoritesCustomUrlEnabled = true;
  await assert.rejects(user.addFavoriteUrl.call({}, 'Home', url), /not-logged-in/);
  await assert.rejects(user.addFavoriteUrl('Home', 'file:///local'), /invalid-url/);
  assert.equal(updates.length, 0);
  await user.addFavoriteUrl('Home', url);
  assert.equal(updates[0][0]._id, 'owner');
  assert.deepEqual(updates[0][1], { $push: { 'profile.favoriteUrls': { title: 'Home', url } } });
  await user.removeFavorite('url', url);
  assert.deepEqual(updates[1], ['owner', { $pull: { 'profile.favoriteUrls': { url } } }]);
  settings.favoritesCustomUrlEnabled = false;
  await assert.rejects(user.removeFavorite('url', url), /not-authorized/);
  await user.removeFavorite('page', '/boards');
  await user.removeFavorite('board', 'abc');
  assert.deepEqual(updates[2], ['owner', { $pull: { 'profile.starredPages': { url: '/boards' } } }]);
  assert.deepEqual(updates[3], ['owner', { $pull: { 'profile.starredBoards': 'abc' } }]);
  assert.match(read('models/users.js'), /USER_UPDATE_FORBIDDEN_PREFIXES = \[[^\]]*'profile.favoriteUrls'/);
});

test('only the full page has removal controls, and cancellation leaves favorites untouched', async () => {
  const header = read('client/components/main/header.jade');
  assert.doesNotMatch(header, /removeFavoriteButton|js-remove-favorite/);
  assert.match(header, /see-all-starred-items[\s\S]*if favoriteUrlsEnabled\s+hr\s+form.js-add-favorite-url/);
  assert.match(header, /iframe.favorite-website\(src=url/);
  const page = read('client/components/main/starredItems.jade');
  for (const kind of ['board', 'page', 'card', 'swimlane', 'list', 'url']) {
    assert.ok(page.includes('+removeFavoriteButton(kind="' + kind + '"'));
  }
  const src = read('client/components/main/starredItems.js');
  let handler, confirmed = false;
  const calls = [];
  Function('Template', 'window', 'Meteor', 'TAPi18n', src.slice(src.indexOf('Template.removeFavoriteButton.events')))(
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

test('every locale preserves the favorite labels and placeholder inventory', () => {
  const dir = 'imports/i18n/data/';
  const en = JSON.parse(read(dir + 'en.i18n.json'));
  const tokens = value => (value.match(/__\w+__|%(?:\d+\$)?[a-z]/gi) || []).sort();
  for (const file of fs.readdirSync(path.join(__dirname, '..', dir)).filter(f => f.endsWith('.i18n.json'))) {
    const data = JSON.parse(read(dir + file));
    for (const key of ['favorite-custom-url', 'favorite-url-example', 'favorites-custom-url-setting']) {
      assert.ok(data[key], file);
      assert.deepEqual(tokens(data[key]), tokens(en[key]), file);
    }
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
  const links = Function('ReactiveCache', 'favoriteUrl', client + 'return favoriteUrls')({
    getCurrentSetting: () => settings, getCurrentUser: () => ({ profile }),
  }, favoriteUrl);
  assert.deepEqual(links(), []);
  await assert.rejects(methods.saveFavoritesCustomUrlEnabled(true), /error-notAuthorized/);
  isAdmin = true;
  await methods.saveFavoritesCustomUrlEnabled(true);
  assert.deepEqual(links(), profile.favoriteUrls);
  await methods.saveFavoritesCustomUrlEnabled(false);
  assert.deepEqual(links(), []);
  assert.equal(profile.favoriteUrls.length, 1);
});

test('the menu saves a named URL and opens it in the shared popup', async () => {
  const header = read('client/components/main/header.js');
  const source = read('client/lib/favoriteUrls.js');
  let events, opened;
  const calls = [];
  const open = source.slice(source.indexOf('function openFavoriteUrl'));
  Function('Template', 'Meteor', 'favoriteUrl', 'Popup',
    open + header.slice(header.indexOf('Template.starredBoardsPopup.events({')))(
    { starredBoardsPopup: { events: map => { events = map; } } },
    { callAsync: (...args) => calls.push(args) }, favoriteUrl,
    { open: (name, options) => () => { opened = [name, options.dataContext]; } });
  const form = {
    elements: { favoriteName: { value: ' Home ' }, address: { value: 'https://home' } },
    reset() { this.saved = true; },
  };
  const event = { preventDefault() {}, currentTarget: form };
  await events['submit .js-add-favorite-url'](event);
  assert.equal(form.saved, true);
  assert.deepEqual(calls, [['addFavoriteUrl', 'Home', 'https://home/']]);
  const entry = { title: 'Home', url: 'https://home/' };
  events['click .js-open-favorite-url'].call(entry, event);
  assert.deepEqual(opened, ['favoriteWebsite', entry]);
});
