import { Mongo } from 'meteor/mongo';
import { createHash, randomUUID } from 'node:crypto';
const { syncSourceKey } = require('/models/lib/listSyncSourceIdentity');

const ScopedSyncSettings = new Mongo.Collection('scopedSyncSettings');
ScopedSyncSettings.deny({ insert: () => true, update: () => true, remove: () => true });

export function scopedSyncSettingsKey(list, type, id) {
  return createHash('sha256').update(JSON.stringify([
    type, id, list.boardId, list._id, list.syncCredentialIncarnation, syncSourceKey(list.syncSource),
  ])).digest('hex');
}

export function inheritedScopedFields(source) {
  return source.fields || ['title', 'description'];
}

export async function readScopedSyncSettings(list, type, id) {
  return ScopedSyncSettings.findOneAsync(scopedSyncSettingsKey(list, type, id));
}

export async function effectiveScopedSyncSource(list, type, id) {
  return applyScopedSyncSettings(list.syncSource, await readScopedSyncSettings(list, type, id));
}

export function applyScopedSyncSettings(source, settings) {
  if (!source?.type || !settings) return source;
  const fields = inheritedScopedFields(source).filter(field => settings.fields.includes(field));
  return { ...source, fields, writeBack: source.writeBack === true && settings.writeBack !== false,
    archiveCards: source.archiveCards !== false && settings.archiveCards,
    timeMappingIdentities: Object.fromEntries(Object.entries(source.timeMappingIdentities || {})
      .filter(([field]) => fields.includes(field))) };
}

export async function writeScopedSyncSettings(key, { fields, archiveCards, writeBack, credential }) {
  const version = randomUUID();
  await ScopedSyncSettings.upsertAsync(key, {
    $set: { fields, archiveCards, version, ...(writeBack === undefined ? {} : { writeBack }),
      ...(credential ? { credential } : {}) },
    ...(credential === null ? { $unset: { credential: '' } } : {}),
  });
  return version;
}
