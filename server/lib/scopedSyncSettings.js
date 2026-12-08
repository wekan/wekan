import { Mongo } from 'meteor/mongo';
import { createHash, randomUUID } from 'node:crypto';
const { syncSourceKey, linkedSyncSource } = require('/models/lib/listSyncSourceIdentity');

const { MAPPED_FIELDS } = require('/models/lib/listSyncTimeEstimates');

const ScopedSyncSettings = new Mongo.Collection('scopedSyncSettings');
ScopedSyncSettings.deny({ insert: () => true, update: () => true, remove: () => true });

export function scopedSyncSettingsKey(list, type, id) {
  return createHash('sha256').update(JSON.stringify([
    type, id, list.boardId, list._id, list.syncCredentialIncarnation, syncSourceKey(list.syncSource),
  ])).digest('hex');
}

export function inheritedScopedFields(source, independent = false) {
  const fields = source.fields || ['title', 'description'];
  return independent ? fields.filter(field => field !== 'estimate' && !MAPPED_FIELDS.includes(field)) : fields;
}

export async function readScopedSyncSettings(list, type, id) {
  return ScopedSyncSettings.findOneAsync(scopedSyncSettingsKey(list, type, id));
}

export async function effectiveScopedSyncSource(list, type, id) {
  return applyScopedSyncSettings(list.syncSource, await readScopedSyncSettings(list, type, id));
}

export function applyScopedSyncSettings(source, settings) {
  if (!source?.type || !settings) return source;
  const independent = linkedSyncSource(settings.sourceKey, source.type);
  const fields = inheritedScopedFields(source, Boolean(independent)).filter(field => settings.fields.includes(field));
  // List filters, field mappings and write-back start times only describe its own project.
  const base = independent ? { ...independent, enabled: source.enabled, issueDetails: source.issueDetails,
    writeBackSince: settings.writeBackSince } : source;
  return { ...base, fields, writeBack: source.writeBack === true && (independent ? settings.writeBack === true : settings.writeBack !== false),
    archiveCards: source.archiveCards !== false && settings.archiveCards,
    timeMappingIdentities: Object.fromEntries(Object.entries(base.timeMappingIdentities || {})
      .filter(([field]) => fields.includes(field))) };
}

export async function writeScopedSyncSettings(key, { fields, archiveCards, writeBack, credential, sourceKey, writeBackSince }) {
  const version = randomUUID();
  await ScopedSyncSettings.upsertAsync(key, {
    $set: { fields, archiveCards, version, ...(writeBack === undefined ? {} : { writeBack }),
      ...(credential ? { credential } : {}), ...(sourceKey ? { sourceKey } : {}),
      ...(writeBackSince ? { writeBackSince } : {}) },
    ...((credential === null || sourceKey === null || writeBackSince === null) ? { $unset: {
      ...(credential === null ? { credential: '' } : {}), ...(sourceKey === null ? { sourceKey: '' } : {}),
      ...(writeBackSince === null ? { writeBackSince: '' } : {}),
    } } : {}),
  });
  return version;
}
