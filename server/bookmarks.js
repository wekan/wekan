import { Meteor } from 'meteor/meteor';
import { Mongo } from 'meteor/mongo';
import { Random } from 'meteor/random';
import { check, Match } from 'meteor/check';
import { WebApp } from 'meteor/webapp';
import { pipeline } from 'node:stream/promises';
import { createHash } from 'node:crypto';
import Settings from '/models/settings';
import { activeUserById } from '/server/lib/activeUser';
import { refuseDisabledExport } from '/models/lib/importExportSecurity';
import { BookmarkStore, cleanName, cleanLink } from './lib/bookmarkStore';
import { isStarrablePageUrl } from '/models/lib/starredPages';
import { MAX_DEPTH } from '/models/lib/bookmarkTree';

const bookmarks = new Mongo.Collection('userBookmarks', { defineMutationMethods: false });
const collection = () => bookmarks.rawCollection();
Meteor.startup(async () => {
  await collection().createIndex({ userId: 1, parent: 1, position: 1, _id: 1 });
  await collection().createIndex({ userId: 1, url: 1 });
  await collection().createIndex({ userId: 1, pageOrder: 1 });
  await collection().createIndex({ userId: 1, parent: 1, name: 1 });
});

async function authorize(userId, action) {
  if (!userId) throw new Meteor.Error('not-logged-in');
  if (action === 'import' || action === 'export') await require('/server/lib/transferPolicy').assertTransfer(action, userId);
  const settings = await Settings.findOneAsync({}, { fields: {
    favoritesCustomUrlEnabled: 1, disableAllImport: 1, disableAllExport: 1,
  } });
  if (settings?.favoritesCustomUrlEnabled !== true ||
      (action === 'import' && settings.disableAllImport) ||
      (action === 'export' && settings.disableAllExport)) throw new Meteor.Error('not-authorized');
}

// Serialize one member's changes, including the first conversion from the old
// bounded arrays. Never publish this collection: a profile contains only its library summary.
const pending = new Map();
async function withLibrary(userId, run) {
  const prior = pending.get(userId) || Promise.resolve();
  const task = prior.catch(() => {}).then(async () => {
    const user = await Meteor.users.findOneAsync(userId, { fields: {
      'profile.bookmarkLibrary': 1, 'profile.starredPages': 1,
      'profile.favoriteTree': 1, 'profile.favoriteUrls': 1,
    } });
    if (!user) throw new Meteor.Error('user-not-found');
    const profile = user.profile || {};
    const store = new BookmarkStore(collection(), userId, () => Random.id());
    if (!profile.bookmarkLibrary) {
      await store.migrate(profile);
      profile.bookmarkLibrary = {
        revision: Random.id(), sites: profile.favoriteUrls?.length || 0,
        pages: await store.db.countDocuments(store.scope({ pageOrder: { $exists: true } })),
        count: await store.db.countDocuments(store.scope({})),
      };
      await Meteor.users.updateAsync(userId, {
        $set: { 'profile.bookmarkLibrary': profile.bookmarkLibrary },
        $unset: { 'profile.starredPages': '', 'profile.favoriteTree': '', 'profile.favoriteUrls': '' },
      });
    }
    const save = async (count = 0, sites = 0, pages = 0) => {
      const library = profile.bookmarkLibrary;
      const fields = { 'profile.bookmarkLibrary': {
        pages: library.pages + pages, revision: Random.id(), count: library.count + count, sites: library.sites + sites,
      } };
      await Meteor.users.updateAsync(userId, { $set: fields });
    };
    return run(store, profile, save);
  });
  pending.set(userId, task);
  try { return await task; }
  finally { if (pending.get(userId) === task) pending.delete(userId); }
}

async function append(userId, entries, destination = '') {
  return withLibrary(userId, async (store, profile, save) => {
    const root = destination === null ? await store.importRoot() : destination;
    const { imported, addedPages, skipped } = await store.append(entries, root);
    const count = imported + (store.created || 0);
    if (count) await save(count, imported - addedPages, addedPages);
    return { imported, root, skipped };
  });
}

// Existing internal stars are still available with the optional feature off.
export async function togglePage(userId, url, title) {
  return withLibrary(userId, async (store, profile, save) => {
    const result = await store.db.deleteOne(store.scope({ url }));
    if (result.deletedCount) return save(-1, 0, -1);
    const { imported } = await store.append([{ folders: [], title: title.trim() || url, url }]);
    if (imported) await save(1, 0, 1);
  });
}

export async function movePage(userId, url, before) {
  return withLibrary(userId, async (store, profile, save) => {
    const last = !before && await store.db.find(store.scope({ pageOrder: { $exists: true } }))
      .sort({ pageOrder: -1 }).limit(1).next();
    const target = before || last?.url;
    if (target && await store.move(url, target, before ? 'before' : 'after')) await save();
  });
}

export async function removeBookmark(userId, kind, value) {
  if (kind === 'url') {
    await authorize(userId);
    if (!/^https?:/.test(value)) throw new Meteor.Error('invalid-url');
  } else if (!isStarrablePageUrl(value)) throw new Meteor.Error('invalid-page-url');
  await withLibrary(userId, async (store, profile, save) => {
    const result = await store.db.deleteOne(store.scope({ url: value }));
    if (result.deletedCount) {
      await save(-1, kind === 'url' ? -1 : 0, kind === 'page' ? -1 : 0);
    }
  });
}

Meteor.methods({
  async isPageStarred(url) {
    check(url, String);
    if (!this.userId || !isStarrablePageUrl(url)) return false;
    return withLibrary(this.userId, async store => Boolean(await store.node(url)));
  },

  async pageStarWindow(offset, limit, term = '') {
    check(offset, Match.Integer);
    check(limit, Match.Integer);
    check(term, String);
    if (term.length > 200) throw new Meteor.Error('invalid-window');
    if (!this.userId) throw new Meteor.Error('not-logged-in');
    if (offset < 0 || limit < 1 || limit > 100) throw new Meteor.Error('invalid-window');
    return withLibrary(this.userId, store => term ? store.search(offset, limit, term, true) : store.pages(offset, limit));
  },

  async bookmarkWindow(offset, limit, expanded, term = '') {
    check(offset, Match.Integer);
    check(limit, Match.Integer);
    check(term, String);
    if (term.length > 200) throw new Meteor.Error('invalid-window');
    check(expanded, [String]);
    await authorize(this.userId);
    if (offset < 0 || limit < 1 || limit > 100 || expanded.length > 64 ||
        expanded.some(id => !/^[a-zA-Z0-9]{1,64}$/.test(id))) throw new Meteor.Error('invalid-window');
    return withLibrary(this.userId, store => term ? store.search(offset, limit, term, false) : store.window(offset, limit, expanded));
  },

  async deleteAllBookmarks() {
    await authorize(this.userId);
    await withLibrary(this.userId, async (store, profile, save) => {
      // Clear the entire library regardless of the visible window or search.
      await store.db.deleteMany(store.scope({}));
      const { count, sites, pages } = profile.bookmarkLibrary;
      await save(-count, -sites, -pages);
    });
  },

  async importBookmarks(entries, destination = null) {
    check(destination, Match.OneOf(String, null));
    check(entries, [{ folders: [String], title: String, url: String }]);
    await authorize(this.userId, 'import');
    if (!entries.length || entries.length > 64 || entries.some(entry => entry.folders.length > MAX_DEPTH ||
      entry.folders.some(name => name.length > 120))) throw new Meteor.Error('invalid-bookmarks');
    const result = await append(this.userId, entries, destination);
    await require('/server/lib/dataAccessLog').recordTransfer(this.userId, 'import-bookmarks', destination || 'self');
    return result;
  },

  async addFavoriteUrl(title, address) {
    check(title, String);
    check(address, String);
    await authorize(this.userId);
    if (!address || isStarrablePageUrl(address) || !cleanLink(title, address)) throw new Meteor.Error('invalid-url');
    if (!(await append(this.userId, [{ title, url: address, folders: [] }])).imported) throw new Meteor.Error('favorite-not-added');
  },

  async updateBookmarkFolder(action, id, name) {
    check(action, Match.OneOf('add', 'rename', 'remove', 'removeTree'));
    check(id, String);
    check(name, String);
    await authorize(this.userId);
    name = cleanName(name);
    if ((action === 'add' || action === 'rename') && !name) throw new Meteor.Error('invalid-name');
    await withLibrary(this.userId, async (store, profile, save) => {
      const row = id && await store.node(id);
      if ((id && !row) || row?.url || (!id && action !== 'add')) throw new Meteor.Error('invalid-folder');
      if (action === 'add') {
        if ((await store.ancestors(id)).length >= MAX_DEPTH) throw new Meteor.Error('invalid-folder');
        await store.folder(id, name);
        await save(store.created || 0);
      } else if (action === 'rename') {
        await store.db.updateOne(store.scope({ _id: id }), { $set: { name } });
        await save();
      } else if (action === 'removeTree') {
        const { count, sites, pages } = await store.removeSubtree(row._id);
        await save(-count, -sites, -pages);
      } else {
        await store.removeFolder(row);
        await save(-1);
      }
    });
  },

  async editFavoriteLink(original, title, address) {
    check(original, String);
    check(title, String);
    check(address, String);
    await authorize(this.userId);
    const entry = cleanLink(title, address);
    const page = isStarrablePageUrl(original);
    if (!entry || page !== isStarrablePageUrl(entry.url)) throw new Meteor.Error('invalid-url');
    await withLibrary(this.userId, async (store, profile, save) => {
      if (original !== entry.url && await store.node(entry.url)) throw new Meteor.Error('duplicate-link');
      const result = await store.db.updateOne(store.scope({ url: original }), { $set: entry });
      if (!result.matchedCount) throw new Meteor.Error('favorite-not-found');
      await save();
    });
  },

  async moveFavoriteLink(id, target, position) {
    check(id, String);
    check(target, String);
    check(position, Match.OneOf('before', 'after', 'inside'));
    await authorize(this.userId);
    await withLibrary(this.userId, async (store, profile, save) => {
      if (!await store.move(id, target, position)) throw new Meteor.Error('invalid-move');
      await save();
    });
  },

  async exportBookmarks() {
    await authorize(this.userId, 'export');
    // A native download needs a URL. Give it a one-use, short-lived ticket,
    // never the member's login token or the file contents.
    const token = Random.secret();
    await Meteor.users.rawCollection().updateOne({ _id: this.userId }, { $set: {
      'services.bookmarkDownload': { hash: ticketHash(token), expires: new Date(Date.now() + 60000) },
    } });
    return token;
  },
});

const ticketHash = token => createHash('sha256').update(token).digest('hex');
WebApp.handlers.get('/bookmarks/download/:token', async (req, res) => {
  res.setHeader('Cache-Control', 'private, no-store');
  res.setHeader('Referrer-Policy', 'no-referrer');
  try {
    const owner = await Meteor.users.rawCollection().findOneAndUpdate({
      'services.bookmarkDownload.hash': ticketHash(req.params.token),
      'services.bookmarkDownload.expires': { $gt: new Date() },
    }, { $unset: { 'services.bookmarkDownload': '' } }, { projection: { _id: 1 }, includeResultMetadata: false });
    if (!owner || !await activeUserById(owner._id, 'bookmarks', req)) return res.status(403).end();
    if (await refuseDisabledExport(res, 'bookmarks', owner._id)) return;
    await authorize(owner._id, 'export');
    const { writeBookmarks } = await import('./lib/bookmarkFiles.js');
    const store = await withLibrary(owner._id, library => library);
    res.setHeader('Content-Type', 'text/html; charset=utf-8');
    res.setHeader('Content-Disposition', 'attachment; filename="bookmarks.html"');
    res.setHeader('Content-Security-Policy', "default-src 'none'; sandbox");
    res.setHeader('X-Content-Type-Options', 'nosniff');
    await pipeline(writeBookmarks(store, Meteor.absoluteUrl()), res);
    await require('/server/lib/dataAccessLog').recordTransfer(owner._id, 'bookmarks', 'self');
  } catch (error) {
    if (!res.headersSent) res.status(error.error === 'not-authorized' ? 403 : 500).end();
    else res.destroy();
  }
});
