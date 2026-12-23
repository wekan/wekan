import { createHash } from 'node:crypto';
import { isDeepStrictEqual } from 'node:util';
import Cards from '/models/cards';
import Checklists from '/models/checklists';
import ChecklistItems from '/models/checklistItems';
import { syncPlankaChecklists } from '/server/lib/plankaSyncChecklists';

const { syncDetailSourceKey } = require('/models/lib/listSyncSourceIdentity');
const { exactFieldSelector } = require('/models/lib/exactFieldSelector');
const fields = ['title', 'sort', 'isFinished', 'dueAt'];

function stableId(...parts) {
  return createHash('sha256').update(JSON.stringify(parts)).digest('hex');
}

function sourceChecklistId(provider, sourceKey, cardId) {
  return stableId(provider + '-checklist', sourceKey, cardId);
}

function sourceItemId(provider, checklistId, externalId) {
  return stableId(provider + '-subtask', checklistId, externalId);
}

// Only complete snapshots carry stable IDs for every item in import order.
export function importedChecklistIdentity(type, task, sourceKey, cardId, checklist) {
  const snapshot = type === 'plannerapi' ? task.plannerChecklist
    : type === 'kanboard' ? task.kanboardSubtasks
    : type === 'focalboardapi' ? task.focalboardChecklist
    : type === 'fizzyapi' ? task.fizzySteps
    : type === 'basecamp' ? task.basecampSteps
    : type === 'businessmapapi' ? task.businessmapSubtasks : undefined;
  if (!snapshot?.length || snapshot.length !== checklist.items.length) return undefined;
  const provider = { kanboard: 'kanboard', basecamp: 'basecamp', plannerapi: 'planner', businessmapapi: 'businessmap', fizzyapi: 'fizzy', focalboardapi: 'focalboard' }[type];
  const checklistId = sourceChecklistId(provider, sourceKey, cardId);
  return {
    checklistId,
    itemFields({ title, sort, isFinished, dueAt }) {
      return {
        _id: sourceItemId(provider, checklistId, snapshot[sort].externalId),
        [provider + 'SyncSourceKey']: sourceKey,
        [provider + 'SyncBaseline']: { title, sort, isFinished, ...(dueAt ? { dueAt } : {}) },
      };
    },
  };
}

export function syncBusinessmapChecklists(options) {
  return syncSourceChecklist(options, options.task?.businessmapSubtasks, 'businessmap', 'Subtasks');
}

export function syncFizzyChecklists(options) {
  return syncSourceChecklist(options, options.task?.fizzySteps, 'fizzy', 'Steps');
}

export function syncPlannerChecklists(options) {
  return syncSourceChecklist(options, options.task?.plannerChecklist, 'planner', 'Checklist');
}

function syncBasecampChecklists(options) {
  return syncSourceChecklist(options, options.task?.basecampSteps, 'basecamp', 'Steps');
}

export const sourceChecklistSync = {
  kanboard: options => syncSourceChecklist(options, options.task?.kanboardSubtasks, 'kanboard', 'Subtasks'),
  focalboardapi: options => syncSourceChecklist(options, options.task?.focalboardChecklist, 'focalboard', 'Checklist'),
  basecamp: syncBasecampChecklists,
  businessmapapi: syncBusinessmapChecklists,
  fizzyapi: syncFizzyChecklists,
  plannerapi: syncPlannerChecklists,
  planka: syncPlankaChecklists,
};

async function syncSourceChecklist({ card, scope, assertCurrent, dryRun = false }, items, provider, checklistTitle) {
  if (!Array.isArray(items)) return false;
  const shared = { boardId: scope.boardId, cardId: card._id };
  const checklistSourceKey = card.syncChecklistSourceKey
    ? syncDetailSourceKey(scope.syncSourceKey, card.syncChecklistSourceKey) : scope.syncSourceKey;
  const checklistId = sourceChecklistId(provider, checklistSourceKey, card._id);
  const checklist = { ...shared, _id: checklistId };
  const ownershipField = provider + 'SyncSourceKey';
  const baselineField = provider + 'SyncBaseline';
  const owned = { ...shared, checklistId, [ownershipField]: checklistSourceKey };
  const assertCard = async () => {
    await assertCurrent();
    if (!await Cards.findOneAsync({
      ...scope, _id: card._id, syncExternalId: card.syncExternalId, archived: { $ne: true }, deletedAt: null,
    }, { fields: { _id: 1 } })) throw new Error('Card moved while synchronizing checklist items.');
  };
  let changed = false;
  if (items.length && !await Checklists.findOneAsync(checklist, { fields: { _id: 1 } })) {
    if (dryRun) return true;
    await assertCard();
    const result = await Checklists.direct.upsertAsync(checklist, {
      $setOnInsert: { ...checklist, title: checklistTitle, sort: 0, createdAt: new Date() },
    });
    changed = Boolean(result.insertedId);
  }
  const visible = [];
  for (const item of items) {
    const itemId = sourceItemId(provider, checklistId, item.externalId);
    visible.push(itemId);
    const identity = { ...owned, _id: itemId };
    const { title, sort, isFinished } = item;
    const data = { title, sort, isFinished: isFinished ?? false,
      ...(item.dueAt ? { dueAt: new Date(item.dueAt) } : {}) };
    const local = await ChecklistItems.findOneAsync(identity);
    if (!local) {
      if (dryRun) return true;
      await assertCard();
      const result = await ChecklistItems.direct.upsertAsync(identity, {
        $setOnInsert: { ...identity, ...data, [baselineField]: data, createdAt: new Date() },
      });
      changed = Boolean(result.insertedId) || changed;
      continue;
    }
    const baseline = local[baselineField];
    if (!baseline) continue;
    const $set = {}, $unset = {};
    for (const field of fields) {
      if (!Object.hasOwn(item, field)) continue;
      if (!isDeepStrictEqual(local[field], baseline[field]) || isDeepStrictEqual(local[field], data[field])) continue;
      const target = data[field] === undefined ? $unset : $set;
      target[baselineField + '.' + field] = target[field] = data[field] ?? '';
    }
    if (!Object.keys($set).length && !Object.keys($unset).length) continue;
    if (dryRun) return true;
    await assertCard();
    const guard = exactFieldSelector(local, [...fields, baselineField]);
    changed = Boolean(await ChecklistItems.direct.updateAsync({ ...identity, ...guard }, {
      ...(Object.keys($set).length ? { $set } : {}), ...(Object.keys($unset).length ? { $unset } : {}),
    })) || changed;
  }
  const removed = await ChecklistItems.find({ ...owned, _id: { $nin: visible } }).fetchAsync();
  for (const item of removed) {
    const baseline = item[baselineField];
    if (!baseline || item.assigneeId || item.linkedCardId ||
        fields.some(field => !isDeepStrictEqual(item[field], baseline[field]))) continue;
    if (dryRun) return true;
    await assertCard();
    const guard = exactFieldSelector(item, [...fields, baselineField, 'assigneeId', 'linkedCardId']);
    changed = Boolean(await ChecklistItems.direct.removeAsync({ ...owned, _id: item._id, ...guard })) || changed;
  }
  return changed;
}
