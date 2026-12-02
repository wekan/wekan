import { createHash, randomUUID } from 'node:crypto';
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
  await ensureIndex(NotionBodyCheckpoints, { bulkCheckpointId: 1, generation: 1, part: 1 });
});

const lifetime = 60 * 60 * 1000;
const compress = promisify(gzip);
const decompress = promisify(gunzip);
// Bound both the stored snapshot and its expansion. Most Markdown compresses
// much smaller than its decoded size.
const maxBulkBytes = 256 * 1024 * 1024;
const maxEncodedBytes = 64 * 1024 * 1024;
const chunkSize = 8 * 1024 * 1024;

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

function rollupCheckpointIdentity(list, credential) {
  return { _id: `rollup:${credential._id}`, listId: list._id, boardId: list.boardId };
}

export async function readNotionRollupCheckpoint(list, credential) {
  return (await NotionBodyCheckpoints.findOneAsync({
    ...rollupCheckpointIdentity(list, credential), expiresAt: { $gt: new Date() },
  }))?.checkpoint;
}

export async function writeNotionRollupCheckpoint(list, credential, checkpoint) {
  const identity = rollupCheckpointIdentity(list, credential);
  if (!checkpoint) {
    await NotionBodyCheckpoints.removeAsync(identity);
    return;
  }
  await NotionBodyCheckpoints.upsertAsync(identity,
    { $set: { checkpoint, expiresAt: new Date(checkpoint.startedAt + lifetime) } });
}

export function notionBulkCheckpointId(userId, sourceId, fields, token) {
  return `bulk:${createHash('sha256').update(JSON.stringify([userId, sourceId, fields, token])).digest('hex')}`;
}

export async function readNotionBulkCheckpoint(id) {
  const saved = await NotionBodyCheckpoints.findOneAsync({ _id: id, expiresAt: { $gt: new Date() } });
  let contents = saved?.contents;
  if (saved?.generation) {
    const pieces = await NotionBodyCheckpoints.find({ bulkCheckpointId: id, generation: saved.generation },
      { sort: { part: 1 }, fields: { part: 1, contents: 1 } }).fetchAsync();
    if (pieces.length !== saved.parts || pieces.some((piece, index) => piece.part !== index)) return undefined;
    contents = pieces.map(piece => piece.contents).join('');
  }
  if (!contents || contents.length > maxEncodedBytes) return undefined;
  return JSON.parse((await decompress(Buffer.from(contents, 'base64'), { maxOutputLength: maxBulkBytes })).toString());
}

export async function writeNotionBulkCheckpoint(id, progress) {
  if (!progress) {
    await NotionBodyCheckpoints.removeAsync({ $or: [{ _id: id }, { bulkCheckpointId: id }] });
    return;
  }
  const bytes = Buffer.from(JSON.stringify(progress));
  if (bytes.length > maxBulkBytes) return false;
  const contents = (await compress(bytes)).toString('base64');
  if (contents.length > maxEncodedBytes) return false;
  const expiresAt = new Date(Date.now() + lifetime);
  const previous = await NotionBodyCheckpoints.findOneAsync(id, { fields: { generation: 1 } });
  if (contents.length <= chunkSize) {
    await NotionBodyCheckpoints.upsertAsync({ _id: id },
      { $set: { contents, expiresAt }, $unset: { generation: '', parts: '' } });
  } else {
    const generation = randomUUID();
    const parts = Math.ceil(contents.length / chunkSize);
    try {
      for (let part = 0; part < parts; part += 1) {
        await NotionBodyCheckpoints.insertAsync({ bulkCheckpointId: id, generation, part, expiresAt,
          contents: contents.slice(part * chunkSize, (part + 1) * chunkSize) });
      }
      await NotionBodyCheckpoints.upsertAsync({ _id: id },
        { $set: { generation, parts, expiresAt }, $unset: { contents: '' } });
    } catch (error) {
      await NotionBodyCheckpoints.removeAsync({ bulkCheckpointId: id, generation });
      throw error;
    }
  }
  if (previous?.generation) {
    await NotionBodyCheckpoints.removeAsync({ bulkCheckpointId: id, generation: previous.generation });
  }
  return true;
}
