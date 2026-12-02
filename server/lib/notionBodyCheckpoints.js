import { createHash } from 'node:crypto';
import { promisify } from 'node:util';
import { gzip, gunzip } from 'node:zlib';
import { Mongo } from 'meteor/mongo';
import { Meteor } from 'meteor/meteor';
import { ensureIndex } from '/server/lib/mongoStartup';

// Server-only transient page fragments, scoped to the current credential.
export const NotionBodyCheckpoints = new Mongo.Collection('notionBodyCheckpoints');
NotionBodyCheckpoints.deny({ insert: () => true, update: () => true, remove: () => true });

Meteor.startup(async () => {
  await ensureIndex(NotionBodyCheckpoints, { expiresAt: 1 }, { expireAfterSeconds: 0 });
});

const lifetime = 60 * 60 * 1000;
const compress = promisify(gzip);
const decompress = promisify(gunzip);
const maxBulkBytes = 32 * 1024 * 1024;

export async function readNotionBodyCheckpoint(list, credential) {
  return (await NotionBodyCheckpoints.findOneAsync({
    _id: credential._id, listId: list._id, boardId: list.boardId, expiresAt: { $gt: new Date() },
  }))?.checkpoint;
}

export async function writeNotionBodyCheckpoint(list, credential, checkpoint) {
  const identity = { _id: credential._id, listId: list._id, boardId: list.boardId };
  if (!checkpoint) {
    await NotionBodyCheckpoints.removeAsync(identity);
    return;
  }
  await NotionBodyCheckpoints.upsertAsync(identity, { $set: { checkpoint, expiresAt: new Date(Date.now() + lifetime) } });
}

export function notionBulkCheckpointId(userId, sourceId, fields, token) {
  return `bulk:${createHash('sha256').update(JSON.stringify([userId, sourceId, fields, token])).digest('hex')}`;
}

export async function readNotionBulkCheckpoint(id) {
  const saved = await NotionBodyCheckpoints.findOneAsync({ _id: id, expiresAt: { $gt: new Date() } });
  if (!saved?.contents) return undefined;
  return JSON.parse((await decompress(Buffer.from(saved.contents, 'base64'), { maxOutputLength: maxBulkBytes })).toString());
}

export async function writeNotionBulkCheckpoint(id, progress) {
  if (!progress) {
    await NotionBodyCheckpoints.removeAsync({ _id: id });
    return;
  }
  const bytes = Buffer.from(JSON.stringify(progress));
  if (bytes.length > maxBulkBytes) return false;
  const contents = (await compress(bytes)).toString('base64');
  if (contents.length > 12 * 1024 * 1024) return false;
  await NotionBodyCheckpoints.upsertAsync({ _id: id },
    { $set: { contents, expiresAt: new Date(Date.now() + lifetime) } });
  return true;
}
