import { Mongo } from 'meteor/mongo';
import { createHash, randomUUID } from 'node:crypto';
const { configuredSyncSourceKey, linkedSyncSource } = require('/models/lib/listSyncSourceIdentity');

const { listSyncFields, SYNC_CAPABLE_SOURCES } = require('/models/lib/apiSyncSources');
const { canApplyScopedSync, SCOPED_WRITE_BACK_SOURCES } = require('/models/lib/listSyncTextMerge');
const { MAPPED_FIELDS } = require('/models/lib/listSyncTimeEstimates');

const ScopedSyncSettings = new Mongo.Collection('scopedSyncSettings');
ScopedSyncSettings.deny({ insert: () => true, update: () => true, remove: () => true });

export function scopedSyncSettingsKey(list, type, id) {
  return createHash('sha256').update(JSON.stringify([
    type, id, list.boardId, list._id, list.syncCredentialIncarnation, configuredSyncSourceKey(list.syncSource),
  ])).digest('hex');
}

const DEFAULT_FIELDS = ['title', 'description'];

export function linkedScopedSource(sourceKey, type) {
  const source = linkedSyncSource(sourceKey, type);
  if (source && SYNC_CAPABLE_SOURCES.includes(source.type)) return source;
}

export function scopedSourcePolicy(parent, independent) {
  const type = independent?.type || parent?.type;
  if (!type) return { fields: [], canArchive: false, canWriteBack: false, usesListPolicy: false };
  const usesListPolicy = parent?.type === type;
  const fields = usesListPolicy ? parent.fields || DEFAULT_FIELDS : listSyncFields(type);
  return {
    fields: independent ? fields.filter(field => field !== 'estimate' && !MAPPED_FIELDS.includes(field) &&
      (usesListPolicy || canApplyScopedSync({ type, fields: [field] }))) : fields,
    canArchive: !usesListPolicy || parent.archiveCards !== false,
    canWriteBack: SCOPED_WRITE_BACK_SOURCES.has(type) && (!usesListPolicy || parent.writeBack === true),
    usesListPolicy,
  };
}

export async function readScopedSyncSettings(list, type, id) {
  return ScopedSyncSettings.findOneAsync(scopedSyncSettingsKey(list, type, id));
}

export async function effectiveScopedSyncSource(list, type, id) {
  return applyScopedSyncSettings(list.syncSource, await readScopedSyncSettings(list, type, id));
}

export function applyScopedSyncSettings(source, settings) {
  if (!settings) return source;
  const independent = linkedScopedSource(settings.sourceKey);
  if (!source?.type && !independent) return source;
  const policy = scopedSourcePolicy(source, independent);
  const fields = policy.fields.filter(field => settings.fields.includes(field));
  // List filters, field mappings and write-back start times only describe its own project.
  const base = independent ? { ...independent, ...(policy.usesListPolicy ? {
    enabled: source.enabled, issueDetails: source.issueDetails,
  } : {}), writeBackSince: settings.writeBackSince } : source;
  return { ...base, fields,
    writeBack: policy.canWriteBack && (independent ? settings.writeBack === true : settings.writeBack !== false),
    archiveCards: policy.canArchive && settings.archiveCards,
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
