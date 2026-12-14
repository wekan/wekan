import { Mongo } from 'meteor/mongo';
import { createHash, randomUUID } from 'node:crypto';
const { configuredSyncSourceKey, linkedSyncSource } = require('/models/lib/listSyncSourceIdentity');

const { listSyncFields, listSyncProvider, SYNC_CAPABLE_SOURCES } = require('/models/lib/apiSyncSources');
const { canApplyScopedSync, SCOPED_WRITE_BACK_SOURCES } = require('/models/lib/listSyncTextMerge');
const { syncEstimateMapping } = require('/models/lib/listSyncEstimate');
const { MAPPED_FIELDS, syncTimeMappings } = require('/models/lib/listSyncTimeEstimates');

const ScopedSyncSettings = new Mongo.Collection('scopedSyncSettings');
ScopedSyncSettings.deny({ insert: () => true, update: () => true, remove: () => true });

export function scopedSyncSettingsKey(list, type, id) {
  return createHash('sha256').update(JSON.stringify([
    type, id, list.boardId, list._id, list.syncCredentialIncarnation, configuredSyncSourceKey(list.syncSource),
  ])).digest('hex');
}

const DEFAULT_FIELDS = ['title', 'description'];

export const scopedLabelWriteBackFields = new Map([
  ['jira', 'jiraLabelWriteBackSince'],
  ['mstodo', 'msTodoLabelWriteBackSince'],
  ['planka', 'plankaLabelWriteBackSince'],
]);

export function linkedScopedSource(sourceKey, type) {
  const source = linkedSyncSource(sourceKey, type);
  if (source && SYNC_CAPABLE_SOURCES.includes(source.type)) return source;
}

export function scopedSourcePolicy(parent, independent, definitions = [], savedMappings = {}) {
  const type = independent?.type || parent?.type;
  if (!type) return { fields: [], canArchive: false, canWriteBack: false, usesListPolicy: false };
  const usesListPolicy = parent?.type === type;
  const fields = usesListPolicy ? parent.fields || DEFAULT_FIELDS : listSyncFields(type);
  const estimateFields = independent && fields.includes('estimate') ? definitions.filter(definition => {
    if (definition.adminOnly || definition.type !== 'number') return false;
    try {
      return Boolean(syncEstimateMapping({ ...independent, fields: ['estimate'], estimateSourceField: 'weight',
        estimateCustomFieldId: definition._id }, definition));
    } catch (error) {
      if (error.code !== 'sync-estimate-invalid') throw error;
      return false;
    }
  }).map(({ _id, name }) => ({ _id, name })) : [];
  return {
    ...(independent?.type === 'jira' && fields.includes('comments') ? { jiraServicePublicComments: true } : {}),
    ...(independent?.type === 'openproject' && fields.includes('timeEntries') ? { openProjectTimeActivity: true } : {}),
    ...(independent?.type === 'gitlab' ? { gitlabArchiveWriteBack: true } : {}),
    ...(independent?.type === 'trellolist' ? { trelloArchiveWriteBack: true } : {}),
    ...(independent?.type === 'mstodo' ? { msTodoCompletionWriteBack: true } : {}),
    ...(independent?.type === 'googletasks' ? { googleTasksCompletionWriteBack: true } : {}),
    ...(independent?.type === 'todoistapi' ? { todoistOccurrenceWriteBack: true, todoistCompletionWriteBack: true } : {}),
    ...(estimateFields.length ? { estimateFields, ...(type === 'gitlab' ? { gitlabEstimate: true } : {}) } : {}),
    fields: independent ? fields.filter(field => {
      if (!usesListPolicy && !canApplyScopedSync({ type, fields: [field] })) return false;
      if (field === 'estimate') return estimateFields.length > 0 || Boolean(savedMappings.estimate);
      if (!MAPPED_FIELDS.includes(field)) return true;
      if (Object.hasOwn(savedMappings, field)) return true;
      try {
        return Boolean(syncTimeMappings({ ...independent, fields: [field] }, definitions)[field]);
      } catch {
        return false;
      }
    }) : fields,
    canArchive: listSyncProvider(type)?.archiveMissing !== false && (!usesListPolicy || parent.archiveCards !== false),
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
  const policy = scopedSourcePolicy(source, independent, [], {
    ...settings.timeMappingIdentities, estimate: settings.estimateSettings?.estimateMappingIdentity,
  });
  const fields = policy.fields.filter(field => settings.fields.includes(field));
  // List filters, field mappings and write-back start times only describe its own project.
  const base = independent ? { ...independent, ...(policy.usesListPolicy ? {
    enabled: source.enabled, issueDetails: source.issueDetails,
  } : {}), ...settings.estimateSettings, writeBackSince: settings.writeBackSince } : source;
  const timeSettings = settings.openProjectTimeSettings;
  if (independent?.type === 'openproject' && fields.includes('timeEntries') &&
      Number.isSafeInteger(timeSettings?.activityId) && timeSettings.activityId > 0 && timeSettings.since instanceof Date) {
    base.openProjectTimeActivityId = timeSettings.activityId;
    base.openProjectTimeSince = policy.usesListPolicy && source.writeBackSince > timeSettings.since
      ? source.writeBackSince : timeSettings.since;
  }
  const labelField = scopedLabelWriteBackFields.get(independent?.type);
  if (labelField && fields.includes('labels') && settings[labelField] instanceof Date) {
    base[labelField] = policy.usesListPolicy && source[labelField] > settings[labelField]
      ? source[labelField] : settings[labelField];
  }
  const publicCommentsSince = settings.jiraServicePublicCommentsSince;
  if (independent?.type === 'jira' && fields.includes('comments') && publicCommentsSince instanceof Date) {
    base.jiraServicePublicCommentsSince = policy.usesListPolicy && source.writeBackSince > publicCommentsSince
      ? source.writeBackSince : publicCommentsSince;
  }
  const completionField = { mstodo: 'msTodoCompletionSince', trellolist: 'trelloCompletionSince',
    gitlab: 'gitlabCompletionSince' }[independent?.type];
  const completionSince = settings[completionField];
  if (completionSince instanceof Date) {
    base[completionField] = policy.usesListPolicy && source.writeBackSince > completionSince
      ? source.writeBackSince : completionSince;
  }
  if (independent?.type === 'googletasks') {
    const completionSince = settings.googleTaskWriteBack?.completionSince;
    if (completionSince instanceof Date) {
      base.googleTasksCompletionSince = policy.usesListPolicy && source.writeBackSince > completionSince
        ? source.writeBackSince : completionSince;
    }
    for (const [field, key, option] of [
      ['subtasks', 'googleTaskParentWriteBackSince', 'parentSince'],
      ['taskOrder', 'googleTaskOrderWriteBackSince', 'orderSince'],
    ]) {
      const since = settings.googleTaskWriteBack?.[option];
      if (!fields.includes(field) || !(since instanceof Date)) continue;
      base[key] = policy.usesListPolicy && source[key] > since ? source[key] : since;
    }
  }
  if (independent?.type === 'todoistapi') {
    for (const field of ['todoistStateSince', 'todoistCompletionSince']) {
      const since = settings[field];
      if (!(since instanceof Date)) continue;
      base[field] = policy.usesListPolicy && source.writeBackSince > since ? source.writeBackSince : since;
    }
  }
  return { ...base, fields,
    writeBack: policy.canWriteBack && (independent ? settings.writeBack === true : settings.writeBack !== false),
    archiveCards: policy.canArchive && settings.archiveCards,
    timeMappingIdentities: Object.fromEntries(Object.entries((independent ? settings.timeMappingIdentities : source.timeMappingIdentities) || {})
      .filter(([field]) => fields.includes(field))) };
}

export async function writeScopedSyncSettings(key, { fields, archiveCards, writeBack, credential, sourceKey,
  writeBackSince, timeMappingIdentities, estimateSettings, openProjectTimeSettings, labelWriteBack, googleTaskWriteBack, todoistStateSince, todoistCompletionSince, jiraServicePublicCommentsSince, msTodoCompletionSince, trelloCompletionSince, gitlabCompletionSince }) {
  const version = randomUUID();
  await ScopedSyncSettings.upsertAsync(key, {
    $set: { fields, archiveCards, version, timeMappingIdentities, estimateSettings, openProjectTimeSettings, ...labelWriteBack, googleTaskWriteBack, todoistStateSince, todoistCompletionSince, jiraServicePublicCommentsSince, msTodoCompletionSince, trelloCompletionSince, gitlabCompletionSince, ...(writeBack === undefined ? {} : { writeBack }),
      ...(credential ? { credential } : {}), ...(sourceKey ? { sourceKey } : {}),
      ...(writeBackSince ? { writeBackSince } : {}) },
    ...((credential === null || sourceKey === null || writeBackSince === null) ? { $unset: {
      ...(credential === null ? { credential: '' } : {}), ...(sourceKey === null ? { sourceKey: '' } : {}),
      ...(writeBackSince === null ? { writeBackSince: '' } : {}),
    } } : {}),
  });
  return version;
}
