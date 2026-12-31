// Reuse only a completed import by this user, while they still administer it.
// A matching title or a list set up for Sync is not proof of an import.
import escapeForRegex from 'escape-string-regexp';
import Boards from '/models/boards';
import Cards from '/models/cards';
import CardComments from '/models/cardComments';
import { ReactiveCache } from '/imports/reactiveCache';
import { ImportRuns } from '/server/importRuns';
const { syncSourceKey, linkedSyncSource } = require('/models/lib/listSyncSourceIdentity');

const running = new Set();

export async function importApiBoard(creator, userId, data, create) {
  const source = creator.importSyncSource;
  const key = JSON.stringify([userId, syncSourceKey(source)]);
  if (running.has(key)) throw new Meteor.Error('import-in-progress');
  running.add(key);
  try {
    const match = {
      'importSyncSource.type': source.type, 'importSyncSource.url': source.url,
      'importSyncSource.projectKey': source.projectKey,
    };
    // Older GitHub jobs wrote both defaults and the repository title before
    // importing the wiki. A failed wiki may have left no job result at all.
    // Require a verified GitHub run below, even for an exact title match.
    const github = source.type === 'github';
    const selector = github ? { $or: [match, {
      importSyncSource: { $exists: false },
      title: new RegExp('^' + escapeForRegex(source.projectKey) + '$', 'i'),
      defaultPrivateBoardView: 'board-view-version-control',
      defaultPublicBoardView: 'board-view-version-control',
    }] } : match;
    const candidates = await Boards.find({
      archived: false, 'members.userId': userId, ...selector,
    }).fetchAsync();
    for (const board of candidates) {
      if (!board.hasAdmin(userId) || !board.importRunId) continue;
      const run = await ImportRuns.findOneAsync({ _id: board.importRunId, boardId: board._id,
        userId, source: source.type, state: { $in: ['finished', 'kept'] } });
      if (github && creator.githubJobId && run?.githubJobId === creator.githubJobId) creator.githubOwnBoard = true;
      if (!run) {
        // Recovery records expire. An original import activity still identifies
        // the importer, but never bypass an unresolved recovery decision.
        const pending = await ImportRuns.findOneAsync({ _id: board.importRunId });
        if (pending) {
          if (pending.userId === userId && pending.source === source.type && pending.boardId === board._id) {
            // Before jobs carried IDs on their runs, a manual resume can
            // claim only the exact source in the interrupted job's time span.
            const legacy = creator.githubLegacy;
            const adopt = legacy && !pending.githubJobId && pending.startedAt >= legacy.since &&
              pending.startedAt <= legacy.until && pending.touchedAt <= legacy.until;
            if (!github || !creator.githubJobId || (!adopt && pending.githubJobId !== creator.githubJobId) ||
                !board.importSyncSource || !['running', 'interrupted'].includes(pending.state) ||
                pending.interruptedFrom === 'failed') throw new Meteor.Error('import-in-progress');
            if (creator.resumeBoard) throw new Meteor.Error('ambiguous-github-import');
            creator.githubOwnBoard = true;
            creator.resumeBoard = board;
            creator.resumeRun = pending;
            continue;
          }
          continue;
        }
        if (github && !board.importSyncSource) {
          const Jobs = require('/models/githubImportJobs').default;
          if (!await Jobs.findOneAsync({ userId, 'results.boardId': board._id })) continue;
        }
        // KanboardCreator writes this marker for every format it handles.
        // The source type, URL and project are checked on the board above.
        const Activities = require('/models/activities').default;
        if (!await Activities.findOneAsync({ boardId: board._id, userId, activityType: 'importBoard',
          'source.system': 'Kanboard' })) continue;
      }
      if (creator.resumeBoard) throw new Meteor.Error('ambiguous-' + source.type + '-import');
      creator.resumeBoard = board;
    }
    // Never mark an existing board as a new, discardable import run.
    if (!creator.resumeBoard || creator.resumeRun) return await create();
    if (github && !creator.resumeBoard.importSyncSource) {
      await Boards.direct.updateAsync({ _id: creator.resumeBoard._id, importSyncSource: { $exists: false } },
        { $set: { importSyncSource: source } });
    }
    return await creator.create(data);
  } finally {
    running.delete(key);
  }
}

export async function loadApiBoard(creator, data) {
  const { _id: boardId, members } = creator.resumeBoard;
  const key = syncSourceKey(creator.importSyncSource);
  const lists = await ReactiveCache.getLists({ boardId });
  const { type } = creator.importSyncSource;
  if (type === 'kanboard' || type === 'deck') {
    const lanes = await ReactiveCache.getSwimlanes({ boardId });
    for (const lane of data.swimlanes) {
      const match = lanes.find(row => lane.kanboardId && row.kanboardId === lane.kanboardId) ||
        lanes.find(row => !row.kanboardId && row.title === lane.name);
      if (match) creator.swimlanes[lane.name] = match._id;
    }
    const byStatus = new Map(lists.filter(row => row.importSyncStatus?.sourceKey === key)
      .map(row => [row.importSyncStatus.statusId, row._id]));
    creator.listIdsByColumn = creator._columnNames(data).map((_, index) => byStatus.get(data.importStatusIds?.[index]));
  } else {
    const lanes = await ReactiveCache.getSwimlanes({ boardId, archived: false }, { sort: { sort: 1 } });
    for (const lane of lanes) creator.swimlanes[lane.title] = lane._id;
    if (lanes.length === 1 && !creator.swimlanes.Default && creator._swimlaneNames(data).length === 1) creator.swimlanes.Default = lanes[0]._id;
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
  }
  for (const field of await ReactiveCache.getCustomFields({ boardIds: boardId })) {
    creator.customFieldIds[field.name] = field._id;
  }
  const placeholders = await Meteor.users.find({ _id: { $in: members.map(m => m.userId) },
    importedFrom: type, authenticationMethod: 'imported' }, { fields: { importUsernames: 1 } }).fetchAsync();
  for (const user of placeholders) {
    for (const name of user.importUsernames || []) {
      if (creator.membersMode === 'username') {
        (creator.previousPlaceholders ||= new Map()).set(name, user._id);
      } else if (!creator.members[name]) creator.members[name] = user._id;
    }
  }
  creator.importedCards = new Map();
  const query = type === 'github' ? { boardId } : { boardId, syncSourceType: type };
  for (const card of await ReactiveCache.getCards(query)) {
    if (type === 'github' && !card.syncSourceKey && !card.syncExternalId) {
      // The old importer retained the issue number and full repository URL.
      const footer = /(?:^|\n)Source: #([1-9]\d*) https:\/\/github\.com\/([^/\s]+\/[^/\s]+)\/issues\/\1\s*$/i.exec(card.description);
      if (!footer || footer[2].toLowerCase() !== creator.importSyncSource.projectKey) continue;
      const identity = { syncSourceType: type, syncExternalId: footer[1], syncSourceKey: key };
      await Cards.direct.updateAsync({ boardId, _id: card._id }, { $set: identity });
      Object.assign(card, identity);
    }
    if (!card.syncExternalId || !card.syncSourceKey) continue;
    const source = linkedSyncSource(card.syncSourceKey, type);
    if (!source || source.url !== creator.importSyncSource.url ||
        (type === 'github' ? source.projectKey : source.projectKey.split('/')[0]) !== creator.importSyncSource.projectKey) continue;
    if (creator.importedCards.has(card.syncExternalId)) {
      throw new Meteor.Error('ambiguous-' + type + '-card');
    }
    creator.importedCards.set(card.syncExternalId, card);
  }
}

// Only fill gaps. Never change a local title, move a card, replace a value
// or remove a local association because it was absent in the source.
export async function fillImportedCard(card, incoming) {
  const selector = { _id: card._id, boardId: card.boardId };
  const kanboard = incoming.syncSourceType === 'kanboard';
  const fields = ['description', 'dueAt', 'spentTime'];
  if (kanboard) fields.push('startAt', 'endAt', 'requestedBy', 'color');
  for (const field of fields) {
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
  for (const [index, value] of (incoming.customFields || []).entries()) {
    if (!card.customFields?.some(row => row._id === value._id)) {
      const baseline = kanboard && incoming.syncLastSource?.kanboardFields?.[index];
      // Compare only the server-resolved field ID. The normal driver still
      // enforces field write permissions.
      const { fieldReadContext } = require('/server/lib/adminFieldReadContext');
      await fieldReadContext.exit(() => Cards.direct.updateAsync({ ...selector, 'customFields._id': { $ne: value._id } }, {
        $push: { customFields: value },
        ...(baseline ? { $addToSet: { 'syncLastSource.kanboardFields': baseline } } : {}),
      }));
    }
  }
}

export async function missingImportedComments(boardId, cardId, comments) {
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
