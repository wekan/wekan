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
// Older generations compressed the entire snapshot together. New generations
// hold one compressed entry per page, plus an entry for the cursor and source.
const legacyMaxDecodedBytes = 256 * 1024 * 1024;
const maxEncodedEntryBytes = 64 * 1024 * 1024;
const maxDecodedEntryBytes = 64 * 1024 * 1024;
const chunkSize = 4 * 1024 * 1024;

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

function decodeCheckpointEntry(contents, maxOutputLength) {
  return decompress(Buffer.from(contents, 'base64'), { maxOutputLength })
    .then(bytes => JSON.parse(bytes.toString()));
}

async function readPagedCheckpoint(id, saved) {
  const cursor = NotionBodyCheckpoints.rawCollection().find({ bulkCheckpointId: id, generation: saved.generation }, {
    sort: { part: 1 }, projection: { part: 1, entry: 1, last: 1, contents: 1 }, batchSize: 1,
  });
  const pages = [];
  let header;
  let pieces = [];
  let encodedSize = 0;
  let part = 0;
  let entry = 0;
  try {
    for await (const piece of cursor) {
      if (piece.part !== part || piece.entry !== entry || part >= saved.parts ||
          typeof piece.contents !== 'string' || typeof piece.last !== 'boolean') return undefined;
      part++;
      encodedSize += piece.contents.length;
      if (encodedSize > maxEncodedEntryBytes) return undefined;
      pieces.push(piece.contents);
      if (!piece.last) continue;
      const decoded = await decodeCheckpointEntry(pieces.join(''), maxDecodedEntryBytes);
      if (entry === 0) header = decoded;
      else pages.push(decoded);
      entry++;
      pieces = [];
      encodedSize = 0;
    }
  } finally {
    await cursor.close();
  }
  if (!header || part !== saved.parts || pieces.length ||
      pages.length !== (saved.pageCount ?? 0)) return undefined;
  if (saved.pageCount !== null) header.document.pages = pages;
  return header;
}

export async function readNotionBulkCheckpoint(id) {
  const selector = { _id: id, expiresAt: { $gt: new Date() } };
  let saved = await NotionBodyCheckpoints.findOneAsync(selector);
  if (saved?.format === 'pages') {
    const progress = await readPagedCheckpoint(id, saved);
    if (progress) return progress;
    // A replacement may remove the generation this reader started on.
    const replacement = await NotionBodyCheckpoints.findOneAsync(selector);
    if (replacement?.generation === saved.generation) return undefined;
    saved = replacement;
    if (saved?.format === 'pages') return readPagedCheckpoint(id, saved);
  }
  let contents = saved?.contents;
  if (saved?.generation) {
    const pieces = await NotionBodyCheckpoints.find({ bulkCheckpointId: id, generation: saved.generation },
      { sort: { part: 1 }, fields: { part: 1, contents: 1 } }).fetchAsync();
    if (pieces.length !== saved.parts || pieces.some((piece, index) => piece.part !== index)) return undefined;
    contents = pieces.map(piece => piece.contents).join('');
  }
  if (!contents || contents.length > maxEncodedEntryBytes) return undefined;
  return decodeCheckpointEntry(contents, legacyMaxDecodedBytes);
}

export async function writeNotionBulkCheckpoint(id, progress) {
  if (!progress) {
    await NotionBodyCheckpoints.removeAsync({ $or: [{ _id: id }, { bulkCheckpointId: id }] });
    return;
  }
  const pages = progress.document?.pages;
  const hasPages = Array.isArray(pages);
  const header = hasPages ? { ...progress, document: { ...progress.document } } : progress;
  if (hasPages) delete header.document.pages;

  const expiresAt = new Date(Date.now() + lifetime);
  const previous = await NotionBodyCheckpoints.findOneAsync(id, { fields: { generation: 1 } });
  const generation = randomUUID();
  const identity = { bulkCheckpointId: id, generation };
  let part = 0;
  let published = false;
  try {
    let entry = 0;
    for (const value of [header, ...(hasPages ? pages : [])]) {
      const bytes = Buffer.from(JSON.stringify(value));
      if (bytes.length > maxDecodedEntryBytes) return false;
      const contents = (await compress(bytes)).toString('base64');
      if (contents.length > maxEncodedEntryBytes) return false;
      for (let offset = 0; offset < contents.length; offset += chunkSize) {
        await NotionBodyCheckpoints.insertAsync({ ...identity, part, entry, expiresAt,
          last: offset + chunkSize >= contents.length, contents: contents.slice(offset, offset + chunkSize) });
        part++;
      }
      entry++;
    }
    await NotionBodyCheckpoints.upsertAsync({ _id: id },
      { $set: { generation, parts: part, format: 'pages', pageCount: hasPages ? pages.length : null, expiresAt },
        $unset: { contents: '' } });
    published = true;
  } finally {
    if (!published && part) await NotionBodyCheckpoints.removeAsync(identity);
  }
  if (previous?.generation) {
    await NotionBodyCheckpoints.removeAsync({ bulkCheckpointId: id, generation: previous.generation });
  }
  return true;
}
