import { Meteor } from 'meteor/meteor';
import { Mongo } from 'meteor/mongo';

const ImportSyncCredentials = new Mongo.Collection('importSyncCredentials');
const LIFE_MS = 24 * 60 * 60 * 1000;

export async function rememberImportSyncCredential(boardId, userId, source, { token, username }) {
  if (!source || !token || !['jira', 'openproject', 'confluence'].includes(source.type)) return;
  await ImportSyncCredentials.upsertAsync({ _id: boardId }, { $set: {
    userId, type: source.type, url: source.url, token, username: username || '',
    expiresAt: new Date(Date.now() + LIFE_MS),
  } });
}

export async function readImportSyncCredential(boardId, userId, source) {
  if (!userId || !source || !['jira', 'openproject', 'confluence'].includes(source.type)) return null;
  return ImportSyncCredentials.findOneAsync({ _id: boardId, userId, type: source.type, url: source.url,
    expiresAt: { $gt: new Date() } });
}

Meteor.startup(() => {
  const removeExpired = () => ImportSyncCredentials.removeAsync({ expiresAt: { $lte: new Date() } })
    .catch(() => {});
  Meteor.setInterval(removeExpired, 60 * 60 * 1000);
  return removeExpired();
});
