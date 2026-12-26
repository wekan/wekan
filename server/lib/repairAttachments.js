import { MongoInternals } from 'meteor/mongo';
import { fileStoreStrategyFactory } from '/models/attachments.server';
import { pipeline } from 'node:stream/promises';
import { randomUUID } from 'node:crypto';
import path from 'node:path';
import os from 'node:os';
import fs from 'node:fs';

const { ensure } = require('./archivedCopies');
const { failureReason } = require('./problemFailure');
const { filesRootFrom } = require('/models/lib/backupPaths');
const { dataHealthDetailRows } = require('/models/lib/dataHealth');
const { EJSON } = MongoInternals.NpmModule.BSON;
const files = require('./fullBackup').createBackupTools(EJSON);

// Stage one file at a time. A missing original must not put a broken entry
// into the ZIP or prevent backing up the other orphaned files.
export async function archiveAttachments(db, archive, actor, batch, skipped) {
  const dir = await fs.promises.mkdtemp(path.join(os.tmpdir(), 'wekan-orphans-'));
  const manifest = path.join(dir, 'changes.ndjson');
  let count = 0;
  try {
    await fs.promises.writeFile(manifest, '', { mode: 0o600 });
    for await (const row of dataHealthDetailRows(db, 'attachment-card-gone', 0, Number.MAX_SAFE_INTEGER)) {
      const doc = await db.collection('attachments').findOne({ _id: row.recordId, deletedAt: null });
      const versions = Object.entries(doc?.versions || {});
      try {
        ensure(typeof row.cardId === 'string' && row.cardId && doc?.meta?.cardId === row.cardId &&
          typeof doc._id === 'string' && versions.length, 'attachment-unavailable');
        for (const [version, info] of versions) {
          const storage = info.storage || (info.meta?.gridFsFileId || doc.meta.source === 'import' ? 'gridfs' : 'fs');
          const stream = fileStoreStrategyFactory.getFileStrategy(doc, version, storage)?.getReadStream();
          ensure(stream, 'attachment-unavailable');
          const tmp = path.join(dir, 'data');
          await pipeline(stream, fs.createWriteStream(tmp, { mode: 0o600 }));
          const expected = info.size ?? (version === 'original' ? doc.size : null);
          ensure(expected == null || (await fs.promises.stat(tmp)).size === Number(expected), 'attachment-unavailable');
          await files.append(archive, files.fileName('attachments', doc._id, version), fs.createReadStream(tmp));
        }
      } catch (error) {
        const reason = failureReason(error);
        if (!['attachment-unavailable', 'ENOENT', 'EACCES'].includes(reason)) throw error;
        skipped.skipped++;
        skipped.reasons[reason] = (skipped.reasons[reason] || 0) + 1;
        continue;
      }
      const trash = { deletedAt: new Date(), deletedBy: actor._id, deleteBatchId: batch };
      await fs.promises.appendFile(manifest, EJSON.stringify({ doc, trash }, { relaxed: false }) + '\n');
      count++;
    }
    await files.append(archive, 'changes.ndjson', fs.createReadStream(manifest));
    return count;
  } finally { await fs.promises.rm(dir, { recursive: true, force: true }); }
}

export async function replayAttachments(db, zip, entry, restore) {
  const target = db.collection('attachments');
  const entries = new Map(zip.files.map(item => [item.path, item]));
  let fixed = 0;
  for await (const { doc, trash } of files.readDocuments(entry)) {
    const { _id } = doc;
    const versions = Object.keys(doc.versions).map(version => ({
      version, path: files.fileName('attachments', _id, version),
    }));
    ensure(versions.length && versions.every(item => entries.has(item.path)), 'corrupt-backup');
    if (!restore) {
      ensure(!await db.collection('cards').findOne({ _id: doc.meta.cardId }), 'restore-conflict');
      const result = await target.updateOne({ _id, $expr: { $eq: ['$$ROOT', { $literal: doc }] } }, { $set: trash });
      ensure(result.matchedCount, 'restore-conflict');
    } else if (await target.findOne({ _id })) {
      const result = await target.replaceOne({ _id, $expr: { $eq: ['$$ROOT', { $literal: { ...doc, ...trash } }] } }, doc);
      ensure(result.matchedCount, 'restore-conflict');
    } else {
      // Retention may have purged the trash since this restore point.
      const root = filesRootFrom(process.env.WRITABLE_PATH || process.cwd());
      const created = [];
      try {
        for (const item of versions) {
          const source = entries.get(item.path);
          item.path += '-' + randomUUID();
          const dest = files.prepareDestination(root, item.path.slice('files/'.length));
          const output = fs.createWriteStream(dest, { flags: 'wx', mode: 0o600 });
          output.once('open', () => created.push(dest));
          await pipeline(source.stream(), output);
        }
      } catch (error) {
        await Promise.all(created.map(dest => fs.promises.rm(dest, { force: true })));
        throw error;
      }
      const index = new Map([['attachments\0' + files.idKey(_id), versions]]);
      await target.insertOne(files.relocate(doc, 'attachments', index, root));
    }
    fixed++;
  }
  return fixed;
}
