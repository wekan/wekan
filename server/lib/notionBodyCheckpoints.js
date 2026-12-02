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
