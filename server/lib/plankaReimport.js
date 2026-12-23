// Reuse only a completed import by this user, while they still administer it.
// A matching title or a list set up for Sync is not proof of an import.
import Boards from '/models/boards';
import Cards from '/models/cards';
import CardComments from '/models/cardComments';
import { ReactiveCache } from '/imports/reactiveCache';
import { ImportRuns } from '/server/importRuns';
const { syncSourceKey, linkedSyncSource } = require('/models/lib/listSyncSourceIdentity');

const running = new Set();

export async function importPlankaBoard(creator, userId, data, create) {
  const source = creator.importSyncSource;
  const key = JSON.stringify([userId, syncSourceKey(source)]);
  if (running.has(key)) throw new Meteor.Error('import-in-progress');
  running.add(key);
  try {
    const candidates = await Boards.find({
      archived: false, 'members.userId': userId,
      'importSyncSource.type': 'planka', 'importSyncSource.url': source.url,
      'importSyncSource.projectKey': source.projectKey,
    }).fetchAsync();
    for (const board of candidates) {
      if (!board.hasAdmin(userId) || !board.importRunId ||
          !await ImportRuns.findOneAsync({ _id: board.importRunId, boardId: board._id,
            userId, source: 'planka', state: { $in: ['finished', 'kept'] } })) continue;
      if (creator.resumeBoard) throw new Meteor.Error('ambiguous-planka-import');
      creator.resumeBoard = board;
    }
    // Never mark an existing board as a new, discardable import run.
    if (!creator.resumeBoard) return await create();
    return await creator.create(data);
  } finally {
    running.delete(key);
  }
}

export async function loadPlankaBoard(creator, data) {
  const { _id: boardId, members } = creator.resumeBoard;
  const key = syncSourceKey(creator.importSyncSource);
  const lists = await ReactiveCache.getLists({ boardId });
  const lanes = await ReactiveCache.getSwimlanes({ boardId, archived: false }, { sort: { sort: 1 } });
  if (lanes.length) creator.swimlanes.Default = lanes[0]._id;
  for (const [title, statusId] of Object.entries(data.importStatusIds || {})) {
    const list = lists.find(row => row.importSyncStatus?.sourceKey === key && row.importSyncStatus.statusId === statusId);
    if (list) creator.lists[title] = list._id;
  }
  // The fallback column of an empty or archive-only board has no source id.
  for (const title of creator._columnNames(data)) {
    if (Object.hasOwn(data.importStatusIds || {}, title)) continue;
    const fallback = lists.find(row => !row.importSyncStatus && row.title === title);
    if (fallback) creator.lists[title] = fallback._id;
  }
  for (const field of await ReactiveCache.getCustomFields({ boardIds: boardId })) {
    creator.customFieldIds[field.name] = field._id;
  }
  const placeholders = await Meteor.users.find({ _id: { $in: members.map(m => m.userId) },
    importedFrom: 'planka', authenticationMethod: 'imported' }, { fields: { importUsernames: 1 } }).fetchAsync();
  for (const user of placeholders) {
    for (const name of user.importUsernames || []) if (!creator.members[name]) creator.members[name] = user._id;
  }
  creator.plankaCards = new Map();
  for (const card of await ReactiveCache.getCards({ boardId, syncSourceType: 'planka' })) {
    if (!card.syncExternalId || !card.syncSourceKey) continue;
    const source = linkedSyncSource(card.syncSourceKey, 'planka');
    if (!source || source.url !== creator.importSyncSource.url ||
        source.projectKey.split('/')[0] !== creator.importSyncSource.projectKey) continue;
    creator.plankaCards.set(card.syncExternalId, card);
  }
}

// Only fill gaps. Never change a local title, move a card, replace a value
// or remove a local association because it was absent in the source.
export async function fillPlankaCard(card, incoming) {
  const selector = { _id: card._id, boardId: card.boardId };
  for (const field of ['description', 'dueAt', 'spentTime']) {
    if (card[field] != null && card[field] !== '') continue;
    if (incoming[field] == null || incoming[field] === '') continue;
    const values = { [field]: incoming[field] };
    if (field === 'dueAt' && incoming.dueComplete && card.dueComplete == null) values.dueComplete = true;
    await Cards.direct.updateAsync({ ...selector, [field]: card[field] ?? null }, { $set: values });
  }
  for (const field of ['labelIds', 'members']) {
    const missing = incoming[field]?.filter(id => !card[field]?.includes(id));
    if (missing?.length) await Cards.direct.updateAsync(selector, { $addToSet: { [field]: { $each: missing } } });
  }
  for (const value of incoming.customFields || []) {
    if (!card.customFields?.some(row => row._id === value._id)) {
      await Cards.direct.updateAsync({ ...selector, 'customFields._id': { $ne: value._id } }, { $push: { customFields: value } });
    }
  }
}

export async function missingPlankaComments(boardId, cardId, comments) {
  const existing = await CardComments.find({ boardId, cardId }).fetchAsync();
  const ids = new Set(existing.map(row => row.syncCommentId).filter(Boolean));
  // Older imports dropped the source id. Consume each matching row once.
  const legacy = existing.filter(row => !row.syncCommentId);
  return comments.filter(comment => {
    if (comment.syncCommentId && ids.has(comment.syncCommentId)) return false;
    if (comment.syncCommentId) ids.add(comment.syncCommentId);
    const i = legacy.findIndex(row => row.text === comment.text &&
      (!comment.createdAt || row.createdAt?.getTime() === comment.createdAt.getTime()));
    if (i < 0) return true;
    legacy.splice(i, 1);
    return false;
  });
}
