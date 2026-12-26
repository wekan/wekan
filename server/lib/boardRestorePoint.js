import { MongoInternals } from 'meteor/mongo';
import { ZipArchive } from 'archiver';
import { PassThrough, Readable, Transform } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import { createHash, randomUUID } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileStoreStrategyFactory } from '/models/attachments.server';
import { Exporter } from '/models/exporter';

const { EJSON } = MongoInternals.NpmModule.BSON;
const files = require('./fullBackup').createBackupTools(EJSON);
const scope = require('/models/lib/tenantBackup');
const { filesRootFrom } = require('/models/lib/backupPaths');
const { ruleTriggerIds, ruleActionIds } = require('/models/lib/ruleParts');
const { marker, runPattern, copyIndex, checkReferences, ensure } = require('./archivedCopies');

const additional = ['card_text_notes', 'positionHistory', 'userPositionHistory', 'scrumEvents', 'scrumDailySnapshots', 'scrumSnapshotRows',
  'scrumRolloverRows', 'scrumSprints', 'scrumReleases'];
const collections = [...scope.names(), ...additional];
const payload = name => 'restore/' + name + '.ndjson';
const format = 'wekan-private-board-1';
const options = { batchSize: 250, promoteLongs: false, promoteValues: false };

async function context(db, boardId) {
  const ctx = { boardIds: [boardId], triggerIds: [], actionIds: [] };
  for await (const rule of db.collection('rules').find({ boardId })) {
    ctx.triggerIds.push(...ruleTriggerIds(rule));
    ctx.actionIds.push(...ruleActionIds(rule));
  }
  return ctx;
}

function selector(name, ctx) {
  if (additional.includes(name)) return { boardId: ctx.boardIds[0] };
  return scope.exportSelector(name, ctx) || { _id: { $in: [] } };
}

function belongs(name, doc, ctx) {
  return additional.includes(name) ? doc.boardId === ctx.boardIds[0] : scope.docBelongsToTenant(name, doc, ctx);
}

async function appendJson(archive, boardId, copies) {
  const output = new PassThrough();
  const exporter = new Exporter(boardId);
  exporter._archivedCopies = copies;
  const entry = files.append(archive, copies.omit ? 'without-duplicates.json' : 'with-duplicates.json', output);
  const write = exporter.buildStream(output).then(() => output.end()).catch(error => {
    output.destroy(error);
    throw error;
  });
  await Promise.all([entry, write]);
}

// The two portable exports and the lossless, ID-preserving restore data are
// separate. The normal importer creates new IDs and cannot undo a deletion.
export async function saveBoard({ db, boardId, archiveId, bucket, directory, authorize, progress }) {
  await authorize(boardId);
  const board = await db.collection('boards').findOne({ _id: boardId });
  ensure(board);
  const cards = db.collection('cards');
  const marked = await cards.findOne({ boardId, archived: true, [marker]: { $exists: true } });
  const run = marked?.[marker] || null;
  ensure(!marked || (typeof run === 'string' && runPattern.test(run)));
  const ctx = await context(db, boardId);
  const index = copyIndex(path.join(directory, 'export.db'), boardId, run, EJSON);
  const archive = new ZipArchive({ zlib: { level: 4 } });
  const hash = createHash('sha256');
  const meter = new Transform({ transform(chunk, enc, next) { hash.update(chunk); next(null, chunk); } });
  const filename = 'WeKan_' + new Date().toISOString().slice(0, 19).replace('T', '_').replace(/:/g, '-') + '.zip';
  const manifest = { format, boardId, run, files: [], context: ctx };
  const upload = bucket.openUploadStreamWithId(archiveId, filename);
  let failed;
  const writing = pipeline(archive, meter, upload).catch(err => { failed = err; });
  try {
    let ordinaryCount = 0;
    for await (const card of cards.find({ boardId }, { batchSize: 500 })) {
      if (card.archived === true && card[marker] != null) {
        ensure(card[marker] === run);
        index.add(card);
      } else {
        // The conventional exporter still needs the ordinary cards for Scrum
        // and child lookups. Refuse an oversized $in before allocating one.
        ensure(++ordinaryCount <= 100000, 'ordinary-board-too-large');
      }
    }
    index.finish();
    if (index.count) {
      await index.verifyOriginals(cards);
      await checkReferences(db, index);
    }
    manifest.count = index.count;
    await progress(1);
    async function* rows() {
      if (!run) return;
      let seen = 0;
      for await (const doc of cards.find(index.selector, { batchSize: 500 })) {
        ensure(index.matches(doc));
        yield doc;
        seen++;
      }
      ensure(seen === index.count);
    }
    for (const omit of [false, true]) {
      await appendJson(archive, boardId, { authorize, selector: index.selector, contains: index.contains, rows, omit });
      await progress(omit ? 3 : 2);
    }
    for await (const doc of db.collection('attachments').find({ 'meta.boardId': boardId })) {
      ensure(Object.keys(doc.versions || {}).length > 0, 'attachment-unavailable');
      for (const [version, info] of Object.entries(doc.versions || {})) {
        const storage = info.storage || (info.meta?.gridFsFileId || doc.meta?.source === 'import' ? 'gridfs' : 'fs');
        const stream = fileStoreStrategyFactory.getFileStrategy(doc, version, storage)?.getReadStream();
        ensure(stream, 'attachment-unavailable');
        const item = await files.append(archive, files.fileName('attachments', doc._id, version), stream);
        ensure(info.size == null || item.size === Number(info.size), 'attachment-unavailable');
        manifest.files.push({ ...item, collection: 'attachments', id: files.idKey(doc._id), version });
      }
    }
    let copied = 0;
    for (const name of collections) {
      async function* records() {
        for await (const doc of db.collection(name).find(selector(name, manifest.context), options)) {
          if (name === 'cards' && index.contains(doc._id)) {
            ensure(index.matches(EJSON.deserialize(EJSON.serialize(doc))));
            copied++;
          }
          yield EJSON.stringify(doc, { relaxed: false }) + '\n';
        }
      }
      await files.append(archive, payload(name), Readable.from(records()));
    }
    ensure(copied === index.count);
    await files.append(archive, 'manifest.json', Readable.from([JSON.stringify(manifest)]));
    await archive.finalize();
    await writing;
    if (failed) throw failed;
    const sha256 = hash.digest('hex');
    await progress(4);
    // Verify the actual stored stream, not just the input to GridFS.
    ensure((await files.digest(bucket.openDownloadStream(archiveId))).sha256 === sha256, 'corrupt-backup');
    return { boardId, filename, sha256, count: index.count, run,
      orgIds: (board.orgs || []).filter(o => o?.isActive !== false && typeof o?.orgId === 'string').map(o => o.orgId) };
  } catch (error) {
    archive.destroy();
    await writing;
    await bucket.delete(archiveId).catch(() => {});
    throw error;
  } finally { index.close(); }
}

export async function inspectBoard(bucket, job, directory) {
  const local = path.join(directory, 'source.zip');
  const hash = createHash('sha256');
  const meter = new Transform({ transform(chunk, enc, next) { hash.update(chunk); next(null, chunk); } });
  await pipeline(bucket.openDownloadStream(job._id), meter, fs.createWriteStream(local, { flags: 'wx', mode: 0o600 }));
  ensure(hash.digest('hex') === job.sha256, 'corrupt-backup');
  const zip = await require('unzipper').Open.file(local);
  const entries = new Map(zip.files.map(entry => [entry.path, entry]));
  const manifest = await files.readManifest(entries.get('manifest.json'));
  ensure(manifest.format === format && manifest.boardId === job.boardId &&
    manifest.context.boardIds.length === 1 && manifest.context.boardIds[0] === job.boardId &&
    manifest.run === job.run && manifest.count === job.count, 'corrupt-backup');
  const index = copyIndex(path.join(directory, 'restore.db'), job.boardId, job.run, EJSON);
  try {
    for (const name of collections) {
      for await (const doc of files.readDocuments(entries.get(payload(name)))) {
        if (name === 'customFields' && doc.boardIds?.includes(job.boardId)) continue;
        ensure(belongs(name, doc, manifest.context), 'wrong-board');
        if (name === 'cards') index.add(EJSON.deserialize(EJSON.serialize(doc)));
      }
    }
    index.finish();
    ensure(index.count === job.count);
    return { entries, manifest, index };
  } catch (error) {
    index.close();
    throw error;
  }
}

// Only replace documents owned by this board. Never clear a collection,
// import user accounts or overwrite IDs belonging to another board.
export async function restoreBoard(db, source, omit, authorize, progress) {
  const { entries, manifest, index } = source;
  const boardId = manifest.boardId;
  const ctx = await context(db, boardId);
  const root = filesRootFrom(process.env.WRITABLE_PATH || process.cwd());
  const versions = new Map();
  for (const item of manifest.files) {
    ensure(item.collection === 'attachments');
    const key = 'attachments\0' + item.id;
    if (!versions.has(key)) versions.set(key, []);
    versions.get(key).push(item);
    const dest = files.prepareDestination(root, item.path.replace(/^files\//, ''));
    const tmp = dest + '.restore-' + randomUUID();
    try {
      await pipeline(entries.get(item.path).stream(), fs.createWriteStream(tmp, { flags: 'wx', mode: 0o600 }));
      await fs.promises.rename(tmp, dest);
    } finally { await fs.promises.rm(tmp, { force: true }); }
  }
  for (const name of collections) {
    await authorize(boardId);
    const target = db.collection(name);
    let query = selector(name, ctx);
    if (name === 'customFields') query = { boardIds: [boardId] };
    if (name !== 'boards') await target.deleteMany(query);
    let batch = [], size = 0;
    async function flush() {
      if (!batch.length) return;
      await target.insertMany(batch, { ordered: true });
      batch = [];
      size = 0;
    }
    for await (const doc of files.readDocuments(entries.get(payload(name)))) {
      if (omit && ((name === 'cards' && index.contains(doc._id)) ||
        (name === 'activities' && index.contains(doc.cardId)))) continue;
      if (name === 'customFields' && !belongs(name, doc, manifest.context)) continue;
      ensure(belongs(name, doc, manifest.context), 'wrong-board');
      if (name === 'boards') {
        await target.replaceOne({ _id: boardId }, doc);
        continue;
      }
      batch.push(files.relocate(doc, name, versions, root));
      size += MongoInternals.NpmModule.BSON.calculateObjectSize(doc);
      if (batch.length >= 500 || size >= 4 * 1024 * 1024) await flush();
    }
    await flush();
    await progress();
  }
}

export const restoreSteps = collections.length;
