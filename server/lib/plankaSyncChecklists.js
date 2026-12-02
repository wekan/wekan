import { createHash } from 'node:crypto';
import Cards from '/models/cards';
import Checklists from '/models/checklists';
import ChecklistItems from '/models/checklistItems';
import { addPlankaSyncChecklists } from '/models/lib/plankaApiFormat';
const { exactFieldSelector } = require('/models/lib/exactFieldSelector');

// The identity survives renames and reordering. Include the source and card
// so an unrelated board or a later sync source cannot claim these documents.
function checklistId(parts) {
  return createHash('sha256').update(JSON.stringify(parts)).digest('hex');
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

async function mirrorRow(collection, identity, data, fields, assertCurrent) {
  const local = await collection.findOneAsync(identity);
  if (!local) {
    await assertCurrent();
    await collection.direct.upsertAsync(identity, { $setOnInsert: { ...identity, ...data, createdAt: new Date() } });
    return;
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
  if (!Object.keys(updates).length) return;
  await assertCurrent();
  await collection.direct.updateAsync(guard, { $set: updates });
}

export async function syncPlankaChecklists({ card, scope, task, assertCurrent }) {
  if (!task?.plankaChecklists) return;
  const assertCard = async () => {
    await assertCurrent();
    if (!await Cards.findOneAsync({
      ...scope, _id: card._id, syncExternalId: card.syncExternalId, archived: { $ne: true },
    }, { fields: { _id: 1 } })) throw new Error('Card moved while synchronizing Planka checklists.');
  };
  const shared = { boardId: scope.boardId, cardId: card._id };
  const visibleLists = [];
  for (const [sort, list] of task.plankaChecklists.entries()) {
    const id = checklistId(['planka-checklist', scope.syncSourceKey, card._id, list.externalId]);
    visibleLists.push(id);
    await mirrorRow(Checklists, { _id: id, ...shared },
      { title: list.title, plankaSyncTitle: list.title, sort,
        ...(list.externalId === 'legacy:tasks' ? {} : {
          plankaSyncSourceKey: scope.syncSourceKey, plankaSyncSort: sort,
        }) },
      [['title', 'plankaSyncTitle']], assertCard);
    const visibleItems = [];
    for (const [itemSort, item] of list.items.entries()) {
      const itemId = checklistId(['planka-item', id, item.externalId]);
      visibleItems.push(itemId);
      await mirrorRow(ChecklistItems, { _id: itemId, checklistId: id, ...shared },
        { title: item.title, plankaSyncTitle: item.title, isFinished: item.isFinished,
          plankaSyncFinished: item.isFinished, sort: itemSort, plankaSyncSort: itemSort,
          plankaSyncSourceKey: scope.syncSourceKey },
        [['title', 'plankaSyncTitle'], ['isFinished', 'plankaSyncFinished']], assertCard);
    }
    if (task.plankaChecklistsComplete && list.externalId !== 'legacy:tasks') {
      const owned = { ...shared, checklistId: id, plankaSyncSourceKey: scope.syncSourceKey };
      const missing = await ChecklistItems.find({ ...owned, _id: { $nin: visibleItems } }).fetchAsync();
      for (const item of missing) {
        if (!unchangedItem(item, scope.syncSourceKey)) continue;
        await assertCard();
        await ChecklistItems.direct.removeAsync({
          ...owned, _id: item._id,
          ...exactFieldSelector(item, itemFields),
        });
      }
    }
  }

  if (!task.plankaChecklistsComplete) return;
  const owned = { ...shared, plankaSyncSourceKey: scope.syncSourceKey };
  const missing = await Checklists.find({ ...owned, _id: { $nin: visibleLists } }).fetchAsync();
  for (const checklist of missing) {
    if (checklist.title !== checklist.plankaSyncTitle || checklist.sort !== checklist.plankaSyncSort ||
        checklist.dueAt || checklist.finishedAt || checklist.hideCheckedChecklistItems != null ||
        checklist.hideAllChecklistItems != null || checklist.showChecklistAtMinicard != null ||
        (checklist.resetInterval && checklist.resetInterval !== 'none') || checklist.lastResetAt) continue;
    const children = { checklistId: checklist._id };
    const items = await ChecklistItems.find(children).fetchAsync();
    if (items.some(item => item.boardId !== shared.boardId || item.cardId !== shared.cardId ||
        !unchangedItem(item, scope.syncSourceKey))) continue;
    const parent = { ...owned, _id: checklist._id, ...exactFieldSelector(checklist, checklistFields) };
    for (const item of items) {
      await assertCard();
      if (!await Checklists.findOneAsync(parent, { fields: { _id: 1 } })) break;
      await ChecklistItems.direct.removeAsync({
        ...owned, ...children, _id: item._id, ...exactFieldSelector(item, itemFields),
      });
    }
    await assertCard();
    if (!await ChecklistItems.findOneAsync(children, { fields: { _id: 1 } })) {
      await Checklists.direct.removeAsync(parent);
    }
  }
}

export async function writePlankaChecklistEdits({ board, scope, cards, assertCurrent, patch, limit }) {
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
  for (const task of tasks) {
    const card = localCards.get(task.externalId);
    const shared = { boardId: scope.boardId, cardId: card._id };
    for (const list of task.plankaChecklists || []) {
      if (list.externalId === 'legacy:tasks') continue;
      if (writes >= limit) break;
      const id = checklistId(['planka-checklist', scope.syncSourceKey, card._id, list.externalId]);
      const target = { cardId: task.externalId, listId: list.externalId };
      await writeRow(Checklists, { _id: id, ...shared }, target, [['title', 'plankaSyncTitle', 'name']], 128);
      for (const item of list.items) {
        if (writes >= limit) break;
        const itemId = checklistId(['planka-item', id, item.externalId]);
        await writeRow(ChecklistItems, { _id: itemId, checklistId: id, ...shared }, { ...target, taskId: item.externalId },
          [['title', 'plankaSyncTitle', 'name'], ['isFinished', 'plankaSyncFinished', 'isCompleted']], 1024);
      }
    }
  }
  if (conflict) throw new Error('A Planka checklist or task changed or is unavailable for editing.');
}
