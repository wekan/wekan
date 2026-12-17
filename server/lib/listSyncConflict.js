const { openProjectObjectChoices } = require('../../models/lib/openProjectDurations');
const { MAPPED_FIELDS } = require('../../models/lib/listSyncTimeEstimates');
const { createHash } = require('node:crypto');
const { compareSyncCardIds, setSyncDescriptionBaseline } = require('../../models/lib/listSyncTextMerge');

const SCOPED_SYNC_CONFLICT_FIELDS = [
  'title', 'description', 'spentTime', 'estimate', ...MAPPED_FIELDS,
  'dueDate', 'startDate', 'reminderDate', 'dueComplete',
];

function normalizedNotionBaseline(card) {
  if (card.syncSourceType !== 'notionapi' || typeof card.syncLastSource?.description !== 'string') return card;
  return { ...card, syncLastSource: setSyncDescriptionBaseline({ ...card.syncLastSource }, 'notionapi', card.syncLastSource.description) };
}

function describeSyncConflict(conflict, card, task, list, sourceKey, cards = [], timeMappings = {}) {
  if (conflict.customField && card) {
    const { customField, resolutionScope, ...identity } = conflict;
    const fingerprint = createHash('sha256').update(JSON.stringify([
      list._id, list.boardId, list.syncRevision, sourceKey, identity, resolutionScope, card.customFields, card.syncLastSource,
      customField.mapping, customField.incoming, customField.localText, customField.incomingText, customField.definition,
    ])).digest('hex');
    return { ...identity, ...(resolutionScope ? { listId: list._id } : {}), fieldName: customField.field.name, local: customField.localText,
      incoming: customField.incomingText, fingerprint };
  }
  if (conflict.field === 'archive' && card) {
    const fingerprint = createHash('sha256').update(JSON.stringify([
      list._id, list.boardId, list.syncRevision, sourceKey, conflict.field, normalizedNotionBaseline(card),
    ])).digest('hex');
    return { ...conflict, archive: true, local: [card.title || '', card.description || ''].filter(Boolean).join('\n\n'), fingerprint };
  }
  if (conflict.field === 'syncExternalId') {
    const group = cards.filter(row => String(row.syncExternalId) === conflict.externalId).sort(compareSyncCardIds);
    if (!card || group.length < 2 || group[0]._id === card._id) return conflict;
    const fingerprint = createHash('sha256').update(JSON.stringify([
      list._id, list.boardId, list.syncRevision, sourceKey, conflict.cardId,
      conflict.externalId, conflict.field, group.map(normalizedNotionBaseline),
    ])).digest('hex');
    const text = row => [row.title || '', row.description || ''].filter(Boolean).join('\n\n');
    return { ...conflict, duplicate: true, local: text(card), retained: text(group[0]), fingerprint };
  }
  if (!SCOPED_SYNC_CONFLICT_FIELDS.includes(conflict.field) || !card || !task) return conflict;
  const { field, resolutionScope, ...identity } = conflict;
  const objects = field === 'customFieldObjects' && timeMappings[field]
    ? openProjectObjectChoices(card, task, timeMappings[field]) : undefined;
  const local = objects ? objects.local : card[field];
  const incoming = objects ? objects.source : task[field];
  const fingerprint = createHash('sha256').update(JSON.stringify([
    list._id, list.boardId, list.syncRevision, sourceKey, conflict.cardId,
    conflict.externalId, field, local, incoming, normalizedNotionBaseline(card).syncLastSource, task.startDateMapping,
    ...(objects ? [card[field], objects.incoming, timeMappings[field].identity] : []),
    card.archived, Object.hasOwn(card, field), ...(resolutionScope ? [resolutionScope] : []),
  ])).digest('hex');
  return { ...identity, field, ...(resolutionScope ? { listId: list._id } : {}),
    local: local ?? '', incoming: incoming ?? '', fingerprint };
}

function planSyncConflictResolution(conflicts, cards, tasks, list, sourceKey, resolution, estimateMapping = null, timeMappings = {}) {
  const conflict = conflicts.find(row => row.cardId === resolution.cardId && row.field === resolution.field);
  const card = cards.find(row => row._id === resolution.cardId);
  const task = conflict && tasks.find(row => String(row.externalId) === conflict.externalId);
  const preview = conflict && describeSyncConflict(conflict, card, task, list, sourceKey, cards, timeMappings);
  if (preview?.duplicate || preview?.archive) {
    if (preview.fingerprint !== resolution.fingerprint || resolution.choice !== 'detach') return null;
    return { card, changes: {}, unset: { syncExternalId: '', syncSourceType: '', syncSourceKey: '', syncChecklistSourceKey: '', syncLastSource: '' } };
  }
  if (!preview?.fingerprint || preview.fingerprint !== resolution.fingerprint ||
      !['local', 'source'].includes(resolution.choice)) return null;
  const baseline = { ...(card.syncLastSource || {}) };
  if (resolution.field === 'customFieldObjects' && timeMappings.customFieldObjects) {
    const choices = openProjectObjectChoices(card, task, timeMappings.customFieldObjects);
    if (choices.incoming === undefined) return null;
    baseline.customFieldObjects = choices.incoming;
    baseline.customFieldObjectsMapping = timeMappings.customFieldObjects.identity;
    const value = choices[resolution.choice];
    return { card, changes: { syncLastSource: baseline,
      ...(value !== card.customFieldObjects ? { customFieldObjects: value } : {}) } };
  }
  if (resolution.field === 'description') setSyncDescriptionBaseline(baseline, card.syncSourceType, task.description);
  else baseline[resolution.field] = task[resolution.field];
  return { card, changes: {
    syncLastSource: { ...baseline,
      ...(timeMappings[resolution.field] ? { [`${resolution.field}Mapping`]: timeMappings[resolution.field].identity } : {}),
      ...(resolution.field === 'startDate' && task.startDateMapping ? { startDateMapping: task.startDateMapping } : {}),
      ...(resolution.field === 'estimate' && estimateMapping ? { estimateMapping: estimateMapping.identity } : {}) },
    ...(resolution.choice === 'source' ? { [resolution.field]: task[resolution.field] } : {}),
  } };
}

module.exports = { describeSyncConflict, planSyncConflictResolution, SCOPED_SYNC_CONFLICT_FIELDS };
