'use strict';

const { favoriteUrl } = require('../../models/lib/favoriteUrls');
const { isStarrablePageUrl } = require('../../models/lib/starredPages');
const { bookmarkTree, MAX_DEPTH } = require('../../models/lib/bookmarkTree');

// Only these fields cross the bookmark boundary. Folder ids are generated
// locally, never taken from an imported file. Link ids remain their URLs.
function cleanName(value) {
  return value.replace(/[\x00-\x1f\x7f]/g, ' ').trim().slice(0, 120);
}

function cleanLink(title, address) {
  const name = cleanName(title);
  if (!name || address.length > 2048) return null;
  if (isStarrablePageUrl(address)) return { name, url: address.trim() };
  const entry = favoriteUrl(name, address);
  return entry && { name, url: entry.url };
}

function view(row) {
  if (!row.url) return { id: row._id, name: row.name };
  return { id: row.url, title: row.name, url: row.url, external: !row.url.startsWith('/') };
}

// A lexicographic path lets the internal-only view skip closed-over website
// folders using a single indexed query, even with custom URLs switched off.
const rankKey = position => String(position + 1_000_000_000_000).padStart(16, '0');
const sort = { position: 1, _id: 1 };
class BookmarkStore {
  constructor(collection, userId, randomId) {
    this.db = collection;
    this.userId = userId;
    this.randomId = randomId;
  }

  scope(fields) { return { ...fields, userId: this.userId }; }

  async node(id) {
    return this.db.findOne(this.scope(id.startsWith('/') || /^https?:/.test(id) ? { url: id } : { _id: id }));
  }

  async next(parent) {
    const last = await this.db.find(this.scope({ parent })).sort({ position: -1, _id: -1 }).limit(1).next();
    return last ? last.position + 1 : 0;
  }

  async migrate(profile) {
    // Pre-streaming profiles have bounded arrays. Upserts make a retry safe.
    const save = async (rows, parent, prefix) => {
      for (const [position, row] of rows.entries()) {
        const selector = row.name ? { _id: row.id } : { url: row.url };
        const fields = { parent, position, name: row.name || row.title };
        if (row.url?.startsWith('/')) fields.pageOrder = prefix + rankKey(position);
        if (row.url) fields._id = this.randomId();
        await this.db.updateOne(this.scope(selector), { $setOnInsert: fields }, { upsert: true });
        if (row.name) await save(row.children, row.id, prefix + rankKey(position));
      }
    };
    await save(bookmarkTree(profile), '', '');
  }

  async folder(parent, name, rank) {
    const selector = this.scope({ parent, name, url: { $exists: false } });
    const existing = await this.db.findOne(selector);
    if (existing) return existing._id;
    const _id = this.randomId();
    await this.db.insertOne(this.scope({ _id, name, parent, position: rank ?? await this.next(parent) }));
    this.created = (this.created || 0) + 1;
    return _id;
  }

  // The first batch decides the destination once. Reserve a position before
  // the first sibling so even a large library needs no renumbering on import.
  async importRoot() {
    const first = await this.db.find(this.scope({ parent: '' })).sort(sort).limit(1).next();
    if (!first) return '';
    const name = new Date().toISOString().replace('T', ' ').replace('Z', ' UTC');
    const _id = this.randomId();
    await this.db.insertOne(this.scope({ _id, name, parent: '', position: first.position - 1 }));
    this.created = (this.created || 0) + 1;
    return _id;
  }

  // Bounded by the method's batch size. Cache only the folders encountered
  // in this batch. No growing set of previously imported URLs is needed.
  async append(entries, root = '') {
    const depth = (await this.ancestors(root)).length;
    const prefixes = new Map();
    const folders = new Map(), positions = new Map();
    const writes = [];
    const internal = new Set();
    // Count links only, matching the browser’s total. Folder records have no URL.
    const skipped = { duplicates: 0, depth: 0, invalid: 0 };
    const ensure = async (parent, name) => {
      const key = parent + ':' + name;
      if (!folders.has(key)) {
        const id = await this.folder(parent, name, positions.get(parent));
        folders.set(key, id);
        if (positions.has(parent)) positions.set(parent, positions.get(parent) + 1);
      }
      return folders.get(key);
    };
    for (const { folders: path, title, url } of entries) {
      if (depth + path.length > MAX_DEPTH) {
        if (url) skipped.depth++;
        continue;
      }
      const link = url && cleanLink(title, url);
      if ((url && !link) || path.some(part => !cleanName(part))) {
        if (url) skipped.invalid++;
        continue;
      }
      let parent = root;
      for (const part of path) parent = await ensure(parent, cleanName(part));
      if (!url) {
        if (depth + path.length < MAX_DEPTH && cleanName(title)) await ensure(parent, cleanName(title));
        continue;
      }
      if (!positions.has(parent)) positions.set(parent, await this.next(parent));
      const position = positions.get(parent);
      positions.set(parent, position + 1);
      const fields = { _id: this.randomId(), name: link.name, parent, position };
      if (isStarrablePageUrl(link.url)) {
        if (!prefixes.has(parent)) prefixes.set(parent, await this.prefix(parent));
        fields.pageOrder = prefixes.get(parent) + rankKey(position);
        internal.add(writes.length);
      }
      writes.push({ updateOne: {
        filter: this.scope({ url: link.url }), update: { $setOnInsert: fields }, upsert: true,
      } });
    }
    if (!writes.length) return { imported: 0, addedPages: 0, skipped };
    const result = await this.db.bulkWrite(writes);
    const addedPages = Object.keys(result.upsertedIds).filter(i => internal.has(Number(i))).length;
    // The URL upsert matches both earlier batches and existing profile links.
    skipped.duplicates = writes.length - result.upsertedCount;
    return { imported: result.upsertedCount, addedPages, skipped };
  }

  async prefix(parent) {
    return (await this.ancestors(parent)).reverse().map(item => rankKey(item.position)).join('');
  }

  async ancestors(parent) {
    const chain = [];
    while (parent) {
      const row = await this.db.findOne(this.scope({ _id: parent }));
      if (!row || row.url || chain.length >= MAX_DEPTH) throw new Error('Invalid bookmark parent');
      chain.push(row);
      parent = row.parent;
    }
    return chain;
  }

  async search(offset, limit, term, internalOnly) {
    const pattern = new RegExp(term.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i');
    const query = this.scope({
      ...(internalOnly ? { pageOrder: { $exists: true } } : { url: { $exists: true } }),
      $or: [{ name: pattern }, { url: pattern }],
    });
    const children = await this.db.find(query).sort({ parent: 1, ...sort }).skip(offset).limit(limit).toArray();
    const rows = children.map(row => ({ ...view(row), ancestors: [] }));
    return { rows, total: await this.db.countDocuments(query) };
  }

  async pages(offset, limit) {
    const query = this.scope({ pageOrder: { $exists: true } });
    const children = await this.db.find(query).sort({ pageOrder: 1 }).skip(offset).limit(limit).toArray();
    return { rows: children.map(view), total: await this.db.countDocuments(query) };
  }

  // Repair the indexed paths of shifted siblings in bounded batches.
  async reindex(parent, from, prefix) {
    const query = this.scope({ parent, position: { $gte: from },
      $or: [{ url: { $exists: false } }, { pageOrder: { $exists: true } }] });
    const writes = [];
    for await (const row of this.db.find(query).sort(sort).batchSize(64)) {
      const pageOrder = prefix + rankKey(row.position);
      if (!row.url) await this.reindex(row._id, 0, pageOrder);
      else if (row.pageOrder !== pageOrder) {
        writes.push({ updateOne: { filter: this.scope({ _id: row._id }), update: { $set: { pageOrder } } } });
        if (writes.length === 64) await this.db.bulkWrite(writes.splice(0));
      }
    }
    if (writes.length) await this.db.bulkWrite(writes);
  }

  async move(id, targetId, position) {
    const row = await this.node(id), target = await this.node(targetId);
    if (!row || !target || id === targetId || (position === 'inside' && target.url)) return false;
    const parent = position === 'inside' ? target._id : target.parent;
    const ancestors = await this.ancestors(parent);
    if (ancestors.some(item => item._id === row._id)) return false;
    if (!row.url && !await this.fits(row._id, ancestors.length + 1)) return false;
    const rank = position === 'inside' ? await this.next(parent)
      : target.position + (position === 'after' ? 1 : 0);
    if (position !== 'inside') {
      await this.db.updateMany(this.scope({ parent, position: { $gte: rank } }), { $inc: { position: 1 } });
    }
    await this.db.updateOne(this.scope({ _id: row._id }), { $set: { parent, position: rank } });
    await this.reindex(parent, rank, await this.prefix(parent));
    return true;
  }

  async fits(parent, depth) {
    if (depth > MAX_DEPTH) return false;
    const cursor = this.db.find(this.scope({ parent, url: { $exists: false } }), { projection: { _id: 1 } }).batchSize(32);
    for await (const child of cursor) {
      if (!await this.fits(child._id, depth + 1)) return false;
    }
    return true;
  }

  // Visit folders in bounded cursor batches. Delete links by parent so a
  // large folder never has to be loaded into memory for removal.
  async removeSubtree(parent) {
    const totals = { count: 0, sites: 0, pages: 0 };
    const visit = async id => {
      const folders = this.db.find(this.scope({ parent: id, url: { $exists: false } }),
        { projection: { _id: 1 } }).batchSize(32);
      for await (const child of folders) await visit(child._id);
      totals.pages += (await this.db.deleteMany(this.scope({ parent: id, pageOrder: { $exists: true } }))).deletedCount;
      totals.sites += (await this.db.deleteMany(this.scope({ parent: id, url: { $exists: true } }))).deletedCount;
      totals.count += (await this.db.deleteOne(this.scope({ _id: id, url: { $exists: false } }))).deletedCount;
    };
    await visit(parent);
    totals.count += totals.pages + totals.sites;
    return totals;
  }

  async removeFolder(row) {
    // Preserve child order while promoting children to the deleted folder's slot.
    const last = await this.next(row._id);
    if (last) {
      await this.db.updateMany(this.scope({ parent: row.parent, position: { $gt: row.position } }),
        { $inc: { position: last } });
      await this.db.updateMany(this.scope({ parent: row._id }),
        { $set: { parent: row.parent }, $inc: { position: row.position } });
    }
    await this.db.deleteOne(this.scope({ _id: row._id }));
    if (last) await this.reindex(row.parent, row.position, await this.prefix(row.parent));
  }

  // Resolve only the requested slice of the expanded tree. Closed folders
  // require no child query. Skip unseen siblings through the ordering index.
  async window(offset, limit, expanded) {
    const branches = new Map();
    if (expanded.length) {
      const nodes = await this.db.find(this.scope({ _id: { $in: expanded }, url: { $exists: false } }))
        .sort(sort).limit(expanded.length).toArray();
      for (const node of nodes) {
        if (!branches.has(node.parent)) branches.set(node.parent, []);
        branches.get(node.parent).push(node);
      }
    }
    const rows = [];
    let total = 0;
    const visit = async (parent, ancestors, guides) => {
      const query = this.scope({ parent });
      const size = await this.db.countDocuments(query);
      let start = 0;
      const segment = async end => {
        const length = end - start;
        const skip = Math.max(0, offset - total);
        const take = Math.min(length - skip, limit - rows.length);
        if (take > 0) {
          const children = await this.db.find(query).sort(sort).skip(start + skip).limit(take).toArray();
          for (const [index, child] of children.entries()) {
            // Include the branch shape even when the parent or next sibling
            // lies outside this scroll window.
            const last = start + skip + index + 1 === size;
            rows.push({ ...view(child), ancestors, expanded: expanded.includes(child._id),
              guides: parent ? [...guides, last ? 'elbow' : 'tee'] : [] });
          }
        }
        total += length;
        start = end;
      };
      for (const folder of branches.get(parent) || []) {
        const preceding = await this.db.countDocuments({ ...query, position: { $lt: folder.position } });
        await segment(preceding + 1);
        const continuation = preceding + 1 < size ? 'line' : 'blank';
        await visit(folder._id, [...ancestors, folder._id], parent ? [...guides, continuation] : []);
      }
      await segment(size);
    };
    await visit('', [], []);
    return { rows, total };
  }

  async *children(parent) {
    const cursor = this.db.find(this.scope({ parent })).sort(sort).batchSize(32);
    for await (const child of cursor) yield view(child);
  }
}

module.exports = { BookmarkStore, cleanName, cleanLink };
