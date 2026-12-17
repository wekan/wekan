import { createHash } from 'node:crypto';
import Cards from '/models/cards';
import Checklists from '/models/checklists';
import ChecklistItems from '/models/checklistItems';
import { addPlankaSyncChecklists } from '/models/lib/plankaApiFormat';
import { PlankaChecklistDeletes, plankaChecklistHash } from '/server/lib/plankaChecklistDeletes';
const { syncDetailSourceKey } = require('/models/lib/listSyncSourceIdentity');
const { exactFieldSelector } = require('/models/lib/exactFieldSelector');

// The identity survives renames and reordering. Include the source and card
// so an unrelated board or a later sync source cannot claim these documents.
function checklistId(parts) {
  return createHash('sha256').update(JSON.stringify(parts)).digest('hex');
}

// Import skips empty task lists. Match the remaining lists in source order
// only when every title and completion flag agrees with the import plan.
export function importedPlankaChecklists(task, sourceKey, cardId, checklists) {
  const lists = task.plankaChecklists?.filter(list => list.items.length);
  if (!lists || lists.length !== checklists.length) return undefined;
  return lists.map((list, sort) => {
    const plan = checklists[sort];
    if (list.title !== plan.title || list.items.length !== plan.items.length ||
        list.items.some((item, i) => item.title !== plan.items[i].title ||
          item.isFinished !== plan.items[i].isFinished)) return undefined;
    const legacy = list.externalId === 'legacy:tasks';
    const id = checklistId(['planka-checklist', sourceKey, cardId, list.externalId]);
    return {
      checklistId: id,
      fields: { plankaSyncTitle: list.title, ...(legacy ? {} : {
        plankaSyncSourceKey: sourceKey, plankaSyncSort: sort, plankaRemoteId: list.externalId,
      }) },
      itemFields(item) {
        const remoteId = list.items[item.sort].externalId;
        return { _id: checklistId(['planka-item', id, remoteId]), plankaSyncTitle: item.title,
          plankaSyncFinished: item.isFinished, plankaSyncSort: item.sort, plankaSyncSourceKey: sourceKey,
          ...(legacy ? {} : { plankaRemoteId: remoteId }) };
      },
    };
  });
}

async function remoteIdentity(collection, shared, sourceKey, remoteId, seed) {
  const identity = { _id: checklistId(seed), ...shared };
  const binding = { ...shared, plankaSyncSourceKey: sourceKey };
  const bound = await collection.findOneAsync({ ...binding, plankaRemoteId: remoteId }, { fields: { _id: 1 } });
  if (bound) return { ...identity, _id: bound._id };
  if (await collection.findOneAsync(identity, { fields: { _id: 1 } })) return identity;
  // A POST with an unknown outcome may have created this remote row.
  if (!await collection.findOneAsync({ ...binding, plankaCreateStartedAt: { $exists: true } },
    { fields: { _id: 1 } })) return identity;
  return undefined;
}

const itemFields = ['title', 'isFinished', 'sort', 'dueAt', 'assigneeId', 'linkedCardId',
  'plankaSyncTitle', 'plankaSyncFinished', 'plankaSyncSort'];
const checklistFields = ['title', 'sort', 'dueAt', 'finishedAt', 'hideCheckedChecklistItems',
  'hideAllChecklistItems', 'showChecklistAtMinicard', 'resetInterval', 'lastResetAt',
  'plankaSyncTitle', 'plankaSyncSort'];

function unchangedItem(item, sourceKey) {
  return item.plankaSyncSourceKey === sourceKey &&
    item.title === item.plankaSyncTitle && item.isFinished === item.plankaSyncFinished &&
    item.sort === item.plankaSyncSort && !item.dueAt && !item.assigneeId && !item.linkedCardId;
}

async function mirrorRow(collection, identity, data, fields, assertCurrent, dryRun) {
  const local = await collection.findOneAsync(identity);
  if (!local) {
    if (dryRun) return true;
    await assertCurrent();
    const result = await collection.direct.upsertAsync(identity, { $setOnInsert: { ...identity, ...data, createdAt: new Date() } });
    return Boolean(result.insertedId);
  }
  const updates = {};
  const guard = { ...identity };
  for (const [field, baseline] of fields) {
    if (local[field] !== local[baseline] || local[field] === data[field]) continue;
    guard[field] = local[field];
    guard[baseline] = local[baseline];
    updates[field] = data[field];
    updates[baseline] = data[field];
  }
  if (data.plankaSyncSourceKey && local.plankaSyncSourceKey === undefined) {
    guard.plankaSyncSourceKey = { $exists: false };
    updates.plankaSyncSourceKey = data.plankaSyncSourceKey;
    updates.plankaSyncSort = data.plankaSyncSort;
  }
  if (data.plankaRemoteId && local.plankaRemoteId === undefined &&
      (local.plankaSyncSourceKey === undefined || local.plankaSyncSourceKey === data.plankaSyncSourceKey)) {
    guard.plankaRemoteId = { $exists: false };
    updates.plankaRemoteId = data.plankaRemoteId;
  }
  if (!Object.keys(updates).length) return false;
  if (dryRun) return true;
  await assertCurrent();
  return Boolean(await collection.direct.updateAsync(guard, { $set: updates }));
}

export async function syncPlankaChecklists({ card, scope, task, assertCurrent, dryRun = false }) {
  if (!task?.plankaChecklists) return false;
  let changed = false;
  const assertCard = async () => {
    await assertCurrent();
    if (!await Cards.findOneAsync({
      ...scope, _id: card._id, syncExternalId: card.syncExternalId, archived: { $ne: true },
    }, { fields: { _id: 1 } })) throw new Error('Card moved while synchronizing Planka checklists.');
  };
  const sourceKey = syncDetailSourceKey(scope.syncSourceKey, card.syncChecklistSourceKey);
  const shared = { boardId: scope.boardId, cardId: card._id };
  const pending = await PlankaChecklistDeletes.find({ ...shared, sourceKey, externalCardId: card.syncExternalId }).fetchAsync();
  const visibleLists = [];
  for (const [sort, list] of task.plankaChecklists.entries()) {
    const identity = await remoteIdentity(Checklists, shared, sourceKey, list.externalId,
      ['planka-checklist', sourceKey, card._id, list.externalId]);
    if (!identity || (pending.some(row => !row.remoteTaskId && row.remoteListId === list.externalId) &&
        !await Checklists.findOneAsync(identity, { fields: { _id: 1 } }))) continue;
    const id = identity._id;
    visibleLists.push(id);
    changed = await mirrorRow(Checklists, identity,
      { title: list.title, plankaSyncTitle: list.title, sort,
        ...(list.externalId === 'legacy:tasks' ? {} : {
          plankaSyncSourceKey: sourceKey, plankaSyncSort: sort, plankaRemoteId: list.externalId,
        }) },
      [['title', 'plankaSyncTitle']], assertCard, dryRun) || changed;
    if (dryRun && changed) return true;
    const visibleItems = [];
    for (const [itemSort, item] of list.items.entries()) {
      const identity = await remoteIdentity(ChecklistItems, { ...shared, checklistId: id }, sourceKey,
        item.externalId, ['planka-item', id, item.externalId]);
      if (!identity || (pending.some(row => row.remoteListId === list.externalId && row.remoteTaskId === item.externalId) &&
          !await ChecklistItems.findOneAsync(identity, { fields: { _id: 1 } }))) continue;
      visibleItems.push(identity._id);
      changed = await mirrorRow(ChecklistItems, identity,
        { title: item.title, plankaSyncTitle: item.title, isFinished: item.isFinished,
          plankaSyncFinished: item.isFinished, sort: itemSort, plankaSyncSort: itemSort,
          plankaSyncSourceKey: sourceKey,
          ...(list.externalId === 'legacy:tasks' ? {} : { plankaRemoteId: item.externalId }) },
        [['title', 'plankaSyncTitle'], ['isFinished', 'plankaSyncFinished']], assertCard, dryRun) || changed;
      if (dryRun && changed) return true;
    }
    if (task.plankaChecklistsComplete && list.externalId !== 'legacy:tasks') {
      const owned = { ...shared, checklistId: id, plankaSyncSourceKey: sourceKey };
      const missing = await ChecklistItems.find({ ...owned, _id: { $nin: visibleItems }, plankaCreateStartedAt: { $exists: false } }).fetchAsync();
      for (const item of missing) {
        if (!unchangedItem(item, sourceKey)) continue;
        if (dryRun) return true;
        await assertCard();
        changed = Boolean(await ChecklistItems.direct.removeAsync({
          ...owned, _id: item._id,
          ...exactFieldSelector(item, itemFields),
        })) || changed;
      }
    }
  }

  if (!task.plankaChecklistsComplete) return changed;
  const owned = { ...shared, plankaSyncSourceKey: sourceKey };
  const missing = await Checklists.find({ ...owned, _id: { $nin: visibleLists }, plankaCreateStartedAt: { $exists: false } }).fetchAsync();
  for (const checklist of missing) {
    if (checklist.title !== checklist.plankaSyncTitle || checklist.sort !== checklist.plankaSyncSort ||
        checklist.dueAt || checklist.finishedAt || checklist.hideCheckedChecklistItems != null ||
        checklist.hideAllChecklistItems != null || checklist.showChecklistAtMinicard != null ||
        (checklist.resetInterval && checklist.resetInterval !== 'none') || checklist.lastResetAt) continue;
    const children = { checklistId: checklist._id };
    const items = await ChecklistItems.find(children).fetchAsync();
    if (items.some(item => item.boardId !== shared.boardId || item.cardId !== shared.cardId ||
        !unchangedItem(item, sourceKey))) continue;
    if (dryRun) return true;
    const parent = { ...owned, _id: checklist._id, ...exactFieldSelector(checklist, checklistFields) };
    for (const item of items) {
      await assertCard();
      if (!await Checklists.findOneAsync(parent, { fields: { _id: 1 } })) break;
      changed = Boolean(await ChecklistItems.direct.removeAsync({
        ...owned, ...children, _id: item._id, ...exactFieldSelector(item, itemFields),
      })) || changed;
    }
    await assertCard();
    if (!await ChecklistItems.findOneAsync(children, { fields: { _id: 1 } })) {
      changed = Boolean(await Checklists.direct.removeAsync(parent)) || changed;
    }
  }
  return changed;
}

export async function writePlankaChecklistEdits({ board, scope, cards, assertCurrent, patch, create, remove, since, limit }) {
  const localCards = new Map(cards.filter(card => !card.archived).map(card => [card.syncExternalId, card]));
  const tasks = addPlankaSyncChecklists(board, [...localCards.keys()].map(externalId => ({ externalId })));
  let writes = 0;
  let conflict = false;
  async function writeRow(collection, identity, target, fields, nameLimit) {
    const local = await collection.findOneAsync(identity);
    if (!local) return;
    const values = {};
    const previous = {};
    const acknowledged = {};
    const selectorFields = [];
    for (const [field, baseline, remote] of fields) {
      const after = local[field];
      const before = local[baseline];
      if (after === before || typeof after !== typeof before) continue;
      if (remote === 'name' && (!after.trim() || after.length > nameLimit || after.trim() !== after)) continue;
      values[remote] = after;
      previous[remote] = before;
      acknowledged[baseline] = after;
      selectorFields.push(field, baseline);
    }
    if (!selectorFields.length || writes >= limit) return;
    const applied = await patch({ ...target, values, previous }, async () => {
      await assertCurrent();
      return !!await Cards.findOneAsync({ ...scope, _id: identity.cardId,
        syncExternalId: target.cardId, archived: { $ne: true }, deletedAt: null }, { fields: { _id: 1 } })
        && !!await collection.findOneAsync({ ...identity, ...exactFieldSelector(local, selectorFields) }, { fields: { _id: 1 } });
    });
    writes += 1;
    if (!applied) {
      conflict = true;
      return;
    }
    await collection.direct.updateAsync({ ...identity, ...exactFieldSelector(local, Object.keys(acknowledged)) },
      { $set: acknowledged });
  }
  const newRows = { createdAt: { $gte: new Date(since) }, plankaSyncTitle: { $exists: false },
    plankaRemoteId: { $exists: false } };
  async function createRows(collection, shared, target, nameLimit, sourceKey) {
    const created = [];
    const rows = await collection.find({ ...shared, ...newRows }, { sort: { sort: 1, _id: 1 } }).fetchAsync();
    for (const row of rows) {
      if (row.plankaCreateStartedAt) {
        conflict = true;
        continue;
      }
      if (writes >= limit) break;
      if (!row.title?.trim() || row.title.trim() !== row.title || row.title.length > nameLimit) continue;
      const isItem = !!target.listId;
      if (isItem && typeof row.isFinished !== 'boolean') continue;
      const values = { name: row.title, ...(isItem ? { isCompleted: row.isFinished } : {}) };
      const marker = new Date();
      const identity = { ...shared, _id: row._id };
      const reserved = { plankaCreateStartedAt: marker, plankaSyncSourceKey: sourceKey };
      const remoteId = await create({ ...target, values }, async () => {
        await assertCurrent();
        if (!await Cards.findOneAsync({ ...scope, _id: shared.cardId,
          syncExternalId: target.cardId, archived: { $ne: true }, deletedAt: null }, { fields: { _id: 1 } })) return false;
        if (isItem && !await Checklists.findOneAsync({ _id: shared.checklistId,
          boardId: shared.boardId, cardId: shared.cardId }, { fields: { _id: 1 } })) return false;
        return !!await collection.direct.updateAsync({ ...identity, ...newRows,
          plankaCreateStartedAt: { $exists: false }, plankaSyncSourceKey: { $exists: false },
          ...exactFieldSelector(row, isItem ? ['title', 'sort', 'isFinished'] : ['title', 'sort']) },
        { $set: reserved });
      });
      writes += 1;
      if (!remoteId) {
        conflict = true;
        continue;
      }
      const bound = await collection.direct.updateAsync({ _id: row._id, ...reserved }, {
        $set: { plankaRemoteId: remoteId, plankaSyncTitle: row.title, plankaSyncSort: row.sort,
          ...(isItem ? { plankaSyncFinished: row.isFinished } : {}) },
        $unset: { plankaCreateStartedAt: '' },
      });
      if (bound) created.push({ id: row._id, remoteId });
    }
    return created;
  }

  const active = new Map([...localCards.values()].map(card => [card._id, card]));
  const pending = active.size ? await PlankaChecklistDeletes.find({
    boardId: scope.boardId, $or: [...active.values()].map(card => ({
      cardId: card._id, sourceKey: syncDetailSourceKey(scope.syncSourceKey, card.syncChecklistSourceKey),
    })),
  }, { sort: { remoteTaskId: -1, _id: 1 }, limit }).fetchAsync() : [];
  let deleteConflict = false;
  for (const row of pending) {
    if (active.get(row.cardId).syncExternalId !== row.externalCardId) continue;
    const collection = row.remoteTaskId ? ChecklistItems : Checklists;
    if (await collection.findOneAsync(row.localId, { fields: { _id: 1 } })) continue;
    const deleted = await remove({ cardId: row.externalCardId, listId: row.remoteListId, taskId: row.remoteTaskId },
      (title, items) => plankaChecklistHash(title, items) === row.previousHash, async () => {
        await assertCurrent();
        return !!await Cards.findOneAsync({ ...scope, _id: row.cardId,
          syncExternalId: row.externalCardId, archived: { $ne: true }, deletedAt: null }, { fields: { _id: 1 } })
          && !await collection.findOneAsync(row.localId, { fields: { _id: 1 } });
      });
    if (deleted) await PlankaChecklistDeletes.removeAsync(row._id);
    else deleteConflict = true;
  }

  for (const task of tasks) {
    const card = localCards.get(task.externalId);
    const sourceKey = syncDetailSourceKey(scope.syncSourceKey, card.syncChecklistSourceKey);
    const shared = { boardId: scope.boardId, cardId: card._id };
    for (const list of task.plankaChecklists || []) {
      if (list.externalId === 'legacy:tasks') continue;
      if (writes >= limit) break;
      const identity = await remoteIdentity(Checklists, shared, sourceKey, list.externalId,
        ['planka-checklist', sourceKey, card._id, list.externalId]);
      if (!identity) continue;
      const id = identity._id;
      const target = { cardId: task.externalId, listId: list.externalId };
      await writeRow(Checklists, identity, target, [['title', 'plankaSyncTitle', 'name']], 128);
      for (const item of list.items) {
        if (writes >= limit) break;
        const identity = await remoteIdentity(ChecklistItems, { ...shared, checklistId: id }, sourceKey,
          item.externalId, ['planka-item', id, item.externalId]);
        if (identity) await writeRow(ChecklistItems, identity, { ...target, taskId: item.externalId },
          [['title', 'plankaSyncTitle', 'name'], ['isFinished', 'plankaSyncFinished', 'isCompleted']], 1024);
      }
      if (task.plankaChecklistsComplete && await Checklists.findOneAsync(identity, { fields: { _id: 1 } })) {
        await createRows(ChecklistItems, { ...shared, checklistId: id }, target, 1024, sourceKey);
      }
    }
    if (task.plankaChecklistsComplete) {
      const created = await createRows(Checklists, shared, { cardId: task.externalId }, 128, sourceKey);
      for (const list of created) {
        await createRows(ChecklistItems, { ...shared, checklistId: list.id },
          { cardId: task.externalId, listId: list.remoteId }, 1024, sourceKey);
      }
    }
  }
  if (deleteConflict) throw new Error('A Planka checklist or task changed or is unavailable for deletion.');
  if (conflict) throw new Error('A Planka checklist or task changed or is unavailable for editing.');
}
