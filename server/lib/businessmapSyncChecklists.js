import { createHash } from 'node:crypto';
import { isDeepStrictEqual } from 'node:util';
import Cards from '/models/cards';
import Checklists from '/models/checklists';
import ChecklistItems from '/models/checklistItems';

const { exactFieldSelector } = require('/models/lib/exactFieldSelector');
const fields = ['title', 'sort', 'isFinished', 'dueAt'];

function stableId(...parts) {
  return createHash('sha256').update(JSON.stringify(parts)).digest('hex');
}

export async function syncBusinessmapChecklists({ card, scope, task, assertCurrent, dryRun = false }) {
  if (!Array.isArray(task?.businessmapSubtasks)) return false;
  const shared = { boardId: scope.boardId, cardId: card._id };
  const checklistId = stableId('businessmap-checklist', scope.syncSourceKey, card._id);
  const checklist = { ...shared, _id: checklistId };
  const owned = { ...shared, checklistId, businessmapSyncSourceKey: scope.syncSourceKey };
  const assertCard = async () => {
    await assertCurrent();
    if (!await Cards.findOneAsync({
      ...scope, _id: card._id, syncExternalId: card.syncExternalId, archived: { $ne: true }, deletedAt: null,
    }, { fields: { _id: 1 } })) throw new Error('Card moved while synchronizing Businessmap subtasks.');
  };
  let changed = false;
  if (task.businessmapSubtasks.length && !await Checklists.findOneAsync(checklist, { fields: { _id: 1 } })) {
    if (dryRun) return true;
    await assertCard();
    const result = await Checklists.direct.upsertAsync(checklist, {
      $setOnInsert: { ...checklist, title: 'Subtasks', sort: 0, createdAt: new Date() },
    });
    changed = Boolean(result.insertedId);
  }
  const visible = [];
  for (const item of task.businessmapSubtasks) {
    const itemId = stableId('businessmap-subtask', checklistId, item.externalId);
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
        $setOnInsert: { ...identity, ...data, businessmapSyncBaseline: data, createdAt: new Date() },
      });
      changed = Boolean(result.insertedId) || changed;
      continue;
    }
    const baseline = local.businessmapSyncBaseline;
    if (!baseline) continue;
    const $set = {}, $unset = {};
    for (const field of fields) {
      if (!Object.hasOwn(item, field)) continue;
      if (!isDeepStrictEqual(local[field], baseline[field]) || isDeepStrictEqual(local[field], data[field])) continue;
      const target = data[field] === undefined ? $unset : $set;
      target['businessmapSyncBaseline.' + field] = target[field] = data[field] ?? '';
    }
    if (!Object.keys($set).length && !Object.keys($unset).length) continue;
    if (dryRun) return true;
    await assertCard();
    const guard = exactFieldSelector(local, [...fields, 'businessmapSyncBaseline']);
    changed = Boolean(await ChecklistItems.direct.updateAsync({ ...identity, ...guard }, {
      ...(Object.keys($set).length ? { $set } : {}), ...(Object.keys($unset).length ? { $unset } : {}),
    })) || changed;
  }
  const removed = await ChecklistItems.find({ ...owned, _id: { $nin: visible } }).fetchAsync();
  for (const item of removed) {
    const baseline = item.businessmapSyncBaseline;
    if (!baseline || item.assigneeId || item.linkedCardId ||
        fields.some(field => !isDeepStrictEqual(item[field], baseline[field]))) continue;
    if (dryRun) return true;
    await assertCard();
    const guard = exactFieldSelector(item, [...fields, 'businessmapSyncBaseline', 'assigneeId', 'linkedCardId']);
    changed = Boolean(await ChecklistItems.direct.removeAsync({ ...owned, _id: item._id, ...guard })) || changed;
  }
  return changed;
}
