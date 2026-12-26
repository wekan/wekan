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
import { archiveAttachments, replayAttachments } from './repairAttachments';
const { actions, planAdditional } = require('./problemRepairs');
const { ensure } = require('./archivedCopies');
const allowed = {
  boards: ['members'], cards: ['customFields', 'parentId', 'cardNumber', 'linkedId', 'type', 'archived', 'sort'],
  lists: ['swimlaneId', 'sort'], swimlanes: ['sort'],
  checklists: ['boardId'], card_comments: ['boardId'], card_text_notes: ['boardId'],
  checklistItems: ['cardId'], customFields: ['boardId', 'boardIds'],
};
const removable = ['checklistItems', 'customFields', 'checklists', 'card_comments', 'card_text_notes'];
const moves = ['card-missing-list', 'card-foreign-list', 'card-missing-swimlane', 'card-foreign-swimlane'];

// Only the existing repair planner chooses records. Intercept writes during
// planning and serialize the before and after values of the affected fields.
function plan(db, output) {
  return { collection(name) {
    const target = db.collection(name);
    async function record(filter, update, guard) {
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
        } else ensure(removable.includes(name));
        const change = { name, guard, _id: doc._id, before: update ? before : doc, after: update ? after : null };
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

async function apply(db, entry, restore, checkId) {
  let fixed = 0;
  for await (const { name, _id, before, after, guard } of readDocuments(entry)) {
    ensure(Object.hasOwn(allowed, name) && typeof _id === 'string');
    const target = db.collection(name);
    if (!after) {
      ensure(removable.includes(name) && before._id === _id);
      if (restore) {
        const existing = await target.findOne({ _id }, { promoteValues: false });
        if (existing) { ensure(isDeepStrictEqual(existing, before), 'restore-conflict'); continue; }
        await target.insertOne(before);
      } else {
        if (['checklists', 'card_comments', 'card_text_notes'].includes(name)) {
          ensure(!await db.collection('cards').findOne({ _id: before.cardId }), 'restore-conflict');
          if (name === 'checklists') ensure(!await db.collection('checklistItems').findOne({ checklistId: _id }), 'restore-conflict');
        }
        if (name === 'checklistItems' && checkId === 'checklist-card-gone') {
          ensure(!await db.collection('cards').findOne({ _id: before.cardId }), 'restore-conflict');
        }
        const result = await target.deleteOne({ _id, $expr: { $eq: ['$$ROOT', { $literal: before }] } });
        ensure(result.deletedCount === 1, 'restore-conflict');
      }
    } else {
      const match = { _id }, set = {}, unset = {};
      if (guard?.boardId) match.boardId = guard.boardId;
      if (guard?.cardId) {
        match.cardId = guard.cardId;
        if (!restore) ensure(await db.collection('cards').findOne({ _id: guard.cardId, boardId: after.boardId }), 'restore-conflict');
      }
      if (!restore && before.linkedId) {
        const owner = before.type === 'cardType-linkedBoard' ? 'boards' : 'cards';
        ensure(!await db.collection(owner).findOne({ _id: before.linkedId }), 'restore-conflict');
      }
      if (guard?.keeper) {
        match.archived = false;
        if (!restore) {
          ensure(await target.findOne({ _id: guard.keeper, boardId: guard.boardId, archived: false,
            cardNumber: before.cardNumber }), 'restore-conflict');
          ensure(!await target.findOne({ boardId: guard.boardId, cardNumber: after.cardNumber }), 'restore-conflict');
        }
      }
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
    if (job.checkId === 'attachment-card-gone') return await replayAttachments(db, zip, entry, restore);
    return await apply(db, entry, restore, job.checkId);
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
  const attachments = id === 'attachment-card-gone';
  const skipped = { skipped: 0, reasons: {} };
  async function prepare() {
    if (attachments) {
      ensure(options.confirmed, 'not-authorized');
      return archiveAttachments(db, archive, actor, _id, skipped);
    }
    const recorder = plan(db, output);
    const entry = append(archive, 'changes.ndjson', output);
    const planned = actions[id] ? planAdditional(db, recorder, id, options) : repairDataHealth(recorder, id, options);
    const [total] = await Promise.all([planned.then(n => { output.end(); return n; }), entry]);
    return total;
  }
  let count;
  try {
    [count] = await Promise.all([prepare().then(async n => { await archive.finalize(); return n; }), writing]);
  } catch (error) {
    output.destroy();
    archive.destroy(error);
    await writing.catch(() => {});
    await bucket.delete(_id).catch(() => {});
    throw error;
  }
  if (!count) { await bucket.delete(_id); return attachments ? { fixed: 0, ...skipped } : 0; }
  const job = { _id, kind: 'changes', checkId: id, count, filename, sha256: hash.digest('hex'),
    state: 'ready', at, startedAt: at, username: actor.username || actor._id, adminId: actor._id };
  const fixed = await replayRepair(db, bucket, job, false, async () => {
    await authorize();
    await db.collection('problemReports').insertOne(job);
  });
  return attachments ? { fixed, ...skipped } : fixed;
}
