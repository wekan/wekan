import { MongoInternals } from 'meteor/mongo';
import { Random } from 'meteor/random';
import { ZipArchive } from 'archiver';
import { PassThrough, Transform } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import { createHash } from 'node:crypto';
import { isDeepStrictEqual } from 'node:util';
import path from 'node:path';
import os from 'node:os';
import fs from 'node:fs';
import { assertExportEnabled, assertImportEnabled } from '/models/lib/importExportSecurity';

const { EJSON } = MongoInternals.NpmModule.BSON;
const { append, readDocuments } = require('./fullBackup').createBackupTools(EJSON);
const { repairDataHealth } = require('/models/lib/dataHealth');
const { writeWithBackpressure } = require('/models/lib/writeWithBackpressure');
const { ensure } = require('./archivedCopies');
const allowed = {
  boards: ['members'], cards: ['customFields', 'parentId'], lists: ['swimlaneId'],
  checklistItems: ['cardId'], customFields: ['boardId', 'boardIds'],
};
const moves = ['card-missing-list', 'card-foreign-list', 'card-missing-swimlane', 'card-foreign-swimlane'];

// Only the existing repair planner chooses records. Intercept writes during
// planning and serialize the before and after values of the affected fields.
function plan(db, output) {
  return { collection(name) {
    const target = db.collection(name);
    async function record(filter, update) {
      ensure(allowed[name]);
      let count = 0;
      for await (const doc of target.find(filter, { batchSize: 250 })) {
        const before = {}, after = {};
        if (update) {
          for (const [op, changes] of Object.entries(update)) {
            for (const [key, value] of Object.entries(changes)) {
              ensure(allowed[name].includes(key));
              if (Object.hasOwn(doc, key)) before[key] = doc[key];
              if (op === '$set') after[key] = value;
              else if (op === '$pull') {
                const child = key === 'members' ? 'userId' : key === 'customFields' ? '_id' : null;
                const ids = new Set(child ? value[child].$in : value.$in);
                after[key] = doc[key].filter(item => !ids.has(child ? item?.[child] : item));
              } else ensure(op === '$unset');
            }
          }
        } else ensure(['checklistItems', 'customFields'].includes(name));
        const change = { name, _id: doc._id, before: update ? before : doc, after: update ? after : null };
        await writeWithBackpressure(output, EJSON.stringify(change, { relaxed: false }) + '\n');
        count++;
      }
      return { deletedCount: count, modifiedCount: count };
    }
    return {
      find: target.find.bind(target), findOne: target.findOne.bind(target), distinct: target.distinct.bind(target),
      updateOne: record, updateMany: record, deleteMany: filter => record(filter, null),
    };
  } };
}

async function apply(db, entry, restore) {
  let fixed = 0;
  for await (const { name, _id, before, after } of readDocuments(entry)) {
    ensure(Object.hasOwn(allowed, name) && typeof _id === 'string');
    const target = db.collection(name);
    if (!after) {
      ensure(['checklistItems', 'customFields'].includes(name) && before._id === _id);
      if (restore) {
        const existing = await target.findOne({ _id }, { promoteValues: false });
        if (existing) { ensure(isDeepStrictEqual(existing, before), 'restore-conflict'); continue; }
        await target.insertOne(before);
      } else {
        const result = await target.deleteOne({ _id, $expr: { $eq: ['$$ROOT', { $literal: before }] } });
        ensure(result.deletedCount === 1, 'restore-conflict');
      }
    } else {
      const match = { _id }, set = {}, unset = {};
      const [old, next] = restore ? [after, before] : [before, after];
      for (const key of new Set([...Object.keys(before), ...Object.keys(after)])) {
        ensure(allowed[name].includes(key));
        match[key] = Object.hasOwn(old, key) ? { $eq: old[key] } : { $exists: false };
        if (Object.hasOwn(next, key)) set[key] = next[key];
        else unset[key] = '';
      }
      const result = await target.updateOne(match, { ...(Object.keys(set).length && { $set: set }),
        ...(Object.keys(unset).length && { $unset: unset }) });
      ensure(result.matchedCount === 1, 'restore-conflict');
    }
    fixed++;
  }
  return fixed;
}

export async function replayRepair(db, bucket, job, restore, authorize) {
  if (restore) await assertImportEnabled();
  const dir = await fs.promises.mkdtemp(path.join(os.tmpdir(), 'wekan-repair-'));
  const file = path.join(dir, 'changes.zip');
  try {
    const hash = createHash('sha256');
    await pipeline(bucket.openDownloadStream(job._id), new Transform({
      transform(chunk, encoding, next) { hash.update(chunk); next(null, chunk); },
    }), fs.createWriteStream(file, { flags: 'wx', mode: 0o600 }));
    ensure(hash.digest('hex') === job.sha256, 'corrupt-backup');
    const zip = await require('unzipper').Open.file(file);
    const entry = zip.files.find(row => row.path === 'changes.ndjson');
    ensure(entry, 'corrupt-backup');
    await authorize();
    return await apply(db, entry, restore);
  } finally { await fs.promises.rm(dir, { recursive: true, force: true }); }
}

export async function protectedRepair(db, id, options, bucket, actor, authorize) {
  // Placement migrations only assign containers and create missing ones.
  if (moves.includes(id)) return repairDataHealth(db, id, options);
  await assertExportEnabled();
  const archive = new ZipArchive({ zlib: { level: 4 } });
  const output = new PassThrough();
  const at = new Date();
  const filename = 'WeKan_' + id + '_' + at.toISOString().slice(0, 19).replace('T', '_').replace(/:/g, '-') + '.zip';
  const _id = Random.id();
  const hash = createHash('sha256');
  const upload = bucket.openUploadStreamWithId(_id, filename);
  const writing = pipeline(archive, new Transform({
    transform(chunk, encoding, next) { hash.update(chunk); next(null, chunk); },
  }), upload);
  const entry = append(archive, 'changes.ndjson', output);
  const planned = repairDataHealth(plan(db, output), id, options).then(count => { output.end(); return count; });
  const finish = entry.then(() => archive.finalize());
  let count;
  try {
    [count] = await Promise.all([planned, writing, finish]);
  } catch (error) {
    output.destroy(error);
    archive.destroy();
    await writing.catch(() => {});
    await bucket.delete(_id).catch(() => {});
    throw error;
  }
  if (!count) { await bucket.delete(_id); return 0; }
  const job = { _id, kind: 'changes', checkId: id, count, filename, sha256: hash.digest('hex'),
    state: 'ready', at, startedAt: at, username: actor.username || actor._id, adminId: actor._id };
  return replayRepair(db, bucket, job, false, async () => {
    await authorize();
    await db.collection('problemReports').insertOne(job);
  });
}
