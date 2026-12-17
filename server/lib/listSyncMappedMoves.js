import { createHash } from 'node:crypto';
import { Meteor } from 'meteor/meteor';
import Boards from '/models/boards';
import Cards from '/models/cards';
import Lists from '/models/lists';
import Swimlanes from '/models/swimlanes';
import { computeCardMoveModifier } from '/models/lib/cardMoveModifier';
import { allowIsBoardMemberWithWriteAccess } from '/server/lib/utils';
import { withListSyncLease } from '/server/lib/listSyncLease';
import { sourceChecklistSync } from '/server/lib/listSyncChecklists';
import { assertNoPendingListSyncOperation } from '/server/lib/listSyncOperations';

const { assignedOnlyCardScope } = require('/models/lib/boardCardScope');
const { listCan } = require('/models/lib/listPermissions');
const { exactFieldSelector } = require('/models/lib/exactFieldSelector');
const { normalizeSyncSource, syncSourceKey, mappedListSourceKeyPattern, taigaSyncSourceUrls, projectMappingId } = require('/models/lib/listSyncSourceIdentity');

const projectLeasePrefixes = {
  github: 'github-repository:',
  gitlab: 'gitlab-project:',
  gitea: 'gitea-repository:',
  forgejo: 'forgejo-repository:',
  jira: 'jira-project:',
  openproject: 'openproject-project:',
  azuredevopsapi: 'azure-project:',
  ticktickapi: 'ticktick-project:',
  youtrackapi: 'youtrack-project:',
  planeapi: 'plane-project:',
  linearapi: 'linear-team:',
  mondayapi: 'monday-board:',
  clickupapi: 'clickup-list:',
  asana: 'asana-project:',
  wrikeapi: 'wrike-folder:',
  notionapi: 'notion-source:',
  onenote: 'onenote-notebook:',
  teamworkapi: 'teamwork-project:',
  meistertaskapi: 'meistertask-project:',
  businessmapapi: 'businessmap-board:',
  quireapi: 'quire-project:',
  plannerapi: 'planner-plan:',
  fizzyapi: 'fizzy-board:',
  todoistapi: 'todoist-project:',
  basecamp: 'basecamp-project:',
  mslistsapi: 'mslists-list:',
  zenkit: 'zenkit-collection:',
  focalboardapi: 'focalboard-board:',
  redmineapi: 'redmine-project:',
  taiga: 'taiga-project:',
  kanboard: 'kanboard-project:',
  deck: 'deck-board:',
  planka: 'planka-board:',
  kanbanflow: 'kanbanflow-board:',
  vikunjaapi: 'vikunja-project:',
};

function mappedTarget(source) {
  if (!Object.hasOwn(projectLeasePrefixes, source?.type)) return;
  try {
    const normalized = normalizeSyncSource(source);
    const mapping = projectMappingId(normalized);
    // Keep nested repository paths together as one lease and mapping group.
    if (mapping) return encodeURIComponent(normalized.projectKey) + '/' + mapping;
    if (['github', 'gitlab', 'gitea', 'forgejo'].includes(source.type)) return;
    const target = normalized.projectKey;
    if (source.type === 'basecamp' && target.split('/').length !== 2) return;
    if (source.type === 'vikunjaapi' && target.includes('/rule-')) return;
    if (target.includes('/')) return target;
  } catch {
    // Invalid configurations are reported by List Sync.
  }
}

function mappingGroup(type, target) {
  if (type === 'redmineapi' && target.includes('/priority-')) return target.split('/')[0] + '/priorities';
  if (type === 'redmineapi' && target.includes('/tracker-')) return target.split('/')[0] + '/trackers';
  return target.split('/').slice(0, ['youtrackapi', 'mslistsapi', 'zenkit', 'focalboardapi', 'taiga', 'vikunjaapi'].includes(type) ? 2 : 1).join('/');
}

// Take the project lease before fetching. Otherwise two lists can read opposite
// snapshots and move the same source item back to an older position.
export function withMappedProjectSyncLease(list, options, lease, run) {
  const target = mappedTarget(list.syncSource);
  if (!target || list.syncSource.enabled === false || options.dryRun || options.resolution || options.targetCard || options.targetSwimlane) return run(lease);
  const sourceUrl = list.syncSource.type === 'taiga' ? taigaSyncSourceUrls(list.syncSource.url)[0] : list.syncSource.url;
  const scope = [list.boardId, sourceUrl, target.split('/')[0]];
  const key = projectLeasePrefixes[list.syncSource.type] + createHash('sha256').update(JSON.stringify(scope)).digest('hex');
  return withListSyncLease(key, projectLease => run({ assertCurrent: async () => {
    await lease.assertCurrent();
    await projectLease.assertCurrent();
  } }));
}

function canMove(board, actor, from, to) {
  return actor && board && allowIsBoardMemberWithWriteAccess(actor, board) &&
    !assignedOnlyCardScope(board, actor) && listCan(board, from, actor, 'write') && listCan(board, to, actor, 'write');
}

function listGuard(list) {
  return { _id: list._id, boardId: list.boardId, archived: { $ne: true },
    ...exactFieldSelector(list, ['syncSource', 'syncRevision', 'syncCredentialIncarnation', 'swimlaneId']) };
}

async function mappedDestinationSwimlane(list, card) {
  const targetLane = list.swimlaneId || card.swimlaneId;
  const swimlane = await Swimlanes.findOneAsync({
    boardId: list.boardId, archived: { $ne: true }, ...(targetLane ? { _id: targetLane } : {}),
  }, { sort: { sort: 1, _id: 1 }, fields: { _id: 1 } });
  if (!swimlane) {
    throw new Meteor.Error('sync-settings-changed', 'The destination swimlane changed. Retry Sync.');
  }
  return swimlane._id;
}

async function withMappedOriginLeases(origins, work) {
  const guards = new Map();
  async function acquire(index) {
    if (index === origins.length) return work(guards);
    const originId = origins[index]._id;
    return withListSyncLease(originId, async ({ assertCurrent }) => {
      guards.set(originId, assertCurrent);
      await assertNoPendingListSyncOperation(originId);
      return acquire(index + 1);
    });
  }
  return acquire(0);
}

export async function syncMappedListMoves({ list, sourceKey, tasks, actor, dryRun, assertCurrent }) {
  const target = mappedTarget(list.syncSource);
  const result = { previewCards: [], moved: new Set(), retained: new Set() };
  // A multi-select field can match several lists. Move only when the
  // source confirms a single selected value or a complete empty field.
  const movable = ['zenkit', 'focalboardapi'].includes(list.syncSource?.type)
    ? tasks.filter(task => task.exclusiveMappedChoice) : tasks;
  if (!target || list.syncSource.enabled === false || !movable.length) return result;
  const listGuardForTarget = listGuard(list);
  const group = mappingGroup(list.syncSource.type, target);
  // Scope-specific keys exclude separate whole-project or whole-team cards.
  const projectMapping = projectMappingId(list.syncSource);
  const mappedKeys = mappedListSourceKeyPattern(sourceKey);
  const sourceKeyMatch = mappedKeys ? { $regex: mappedKeys } : sourceKey;
  const position = {
    boardId: list.boardId, syncSourceType: list.syncSource.type, syncSourceKey: sourceKeyMatch,
    syncExternalId: { $in: movable.map(task => String(task.externalId)) }, deletedAt: null,
  };
  const tracked = await Cards.find(position, { fields: {
    title: 1, syncExternalId: 1, syncSourceKey: 1, syncChecklistSourceKey: 1, listId: 1, swimlaneId: 1, archived: 1, sort: 1,
    ...(list.syncSource.type === 'planka' ? { plankaLabelBaseline: 1 } : {}),
  } }).fetchAsync();
  const byExternalId = new Map();
  for (const card of tracked) {
    const matches = byExternalId.get(card.syncExternalId) || [];
    matches.push(card);
    byExternalId.set(card.syncExternalId, matches);
  }
  if (![...byExternalId.values()].some(cards => cards.every(card => card.listId !== list._id))) return result;

  const sourceUrls = list.syncSource.type === 'taiga' ? taigaSyncSourceUrls(list.syncSource.url) : [list.syncSource.url];
  const mappings = await Lists.find({ boardId: list.boardId,
    'syncSource.type': list.syncSource.type, 'syncSource.url': { $in: sourceUrls } }).fetchAsync();
  const relatedLists = new Set([list._id]);
  const byList = new Map();
  const countsByTarget = new Map();
  for (const mapping of mappings) {
    const mapped = mappedTarget(mapping.syncSource);
    if (!mapped || mappingGroup(list.syncSource.type, mapped) !== group) continue;
    relatedLists.add(mapping._id);
    if (mapping.archived || mapping.syncSource.enabled === false) continue;
    byList.set(mapping._id, mapping);
    countsByTarget.set(mapped, (countsByTarget.get(mapped) || 0) + 1);
  }
  const board = await Boards.findOneAsync(list.boardId);
  const byOriginList = new Map();
  for (const [externalId, linked] of byExternalId) {
    // An issue can match one value of each YouTrack workflow field at the
    // same time. Status and milestone mappings share a key with independent
    // whole-project and saved-query lists. Only sibling mappings can move.
    const cards = projectMapping || list.syncSource.type === 'youtrackapi'
      ? linked.filter(card => relatedLists.has(card.listId)) : linked;
    if (!cards.length || cards.some(card => card.listId === list._id)) continue;
    const [card] = cards;
    const from = byList.get(card.listId);
    // Keep an ambiguous, archived or inaccessible match where it is. In
    // particular, it must not turn into a second card in the destination.
    if (cards.length !== 1 || card.archived || !from || countsByTarget.get(target) !== 1 ||
        countsByTarget.get(mappedTarget(from.syncSource)) !== 1 ||
        card.syncSourceKey !== syncSourceKey(from.syncSource) || !canMove(board, actor, from, list)) {
      result.retained.add(externalId);
      continue;
    }
    const moves = byOriginList.get(from) || [];
    moves.push(card);
    byOriginList.set(from, moves);
  }
  const checkedLanes = new Set();
  const validateDestination = async card => {
    const lane = list.swimlaneId || card.swimlaneId;
    if (checkedLanes.has(lane)) return;
    await mappedDestinationSwimlane(list, card);
    checkedLanes.add(lane);
  };
  if (byOriginList.size) {
    await assertNoPendingListSyncOperation(list._id);
    // Check every origin before moving the first card. Recheck under each
    // origin lease in case a stored operation appeared after preflight.
    for (const [from, cards] of byOriginList) {
      await assertNoPendingListSyncOperation(from._id);
      if (!dryRun) {
        for (const card of cards) await validateDestination(card);
      }
    }
  }
  if (dryRun) {
    for (const [from, cards] of byOriginList) {
      const current = new Map((await Cards.find({
        ...position, listId: from._id, archived: { $ne: true }, syncSourceKey: syncSourceKey(from.syncSource),
        _id: { $in: cards.map(card => card._id) },
      }).fetchAsync()).map(card => [card._id, card]));
      for (const card of cards) {
        const snapshot = current.get(card._id);
        if (snapshot?.syncExternalId !== card.syncExternalId) {
          result.retained.add(card.syncExternalId);
          continue;
        }
        await validateDestination(snapshot);
        result.previewCards.push(snapshot);
      }
    }
    return result;
  }
  // Acquire every origin before the first move. A busy origin must leave
  // all cards in place, including cards from origins already reserved.
  await withMappedOriginLeases([...byOriginList.keys()], async guards => {
    for (const [from, cards] of byOriginList) {
      const assertOrigin = guards.get(from._id);
      for (const card of cards) {
        const [fromNow, toNow, boardNow] = await Promise.all([
          Lists.findOneAsync(listGuard(from)), Lists.findOneAsync(listGuardForTarget), Boards.findOneAsync(list.boardId),
        ]);
        if (!fromNow || !toNow || !canMove(boardNow, actor, fromNow, toNow)) {
          throw new Meteor.Error('sync-settings-changed', 'List Sync mappings or access changed. Retry Sync.');
        }
        const swimlaneId = await mappedDestinationSwimlane(toNow, card);
        const selector = { ...position, _id: card._id, listId: from._id, archived: { $ne: true },
          syncExternalId: card.syncExternalId, syncSourceKey: card.syncSourceKey, ...exactFieldSelector(card, ['swimlaneId', 'sort', 'syncChecklistSourceKey',
            ...(list.syncSource.type === 'planka' ? ['plankaLabelBaseline'] : [])]) };
        const fields = computeCardMoveModifier(card, { listId: list._id, swimlaneId, sort: -1 });
        await assertOrigin();
        await assertCurrent();
        // Checklist IDs and attachment metadata use the pre-move source key.
        if (card.syncSourceKey !== sourceKey && (sourceChecklistSync[list.syncSource.type] || list.syncSource.type === 'taiga') &&
            !card.syncChecklistSourceKey) {
          fields.syncChecklistSourceKey = card.syncSourceKey;
        }
        const fromLabels = fromNow.syncSource.plankaLabelWriteBackSince;
        const toLabels = toNow.syncSource.plankaLabelWriteBackSince;
        if (list.syncSource.type === 'planka' && fromNow.syncSource.writeBack && toNow.syncSource.writeBack &&
            fromLabels instanceof Date && toLabels instanceof Date &&
            card.plankaLabelBaseline?.since?.getTime() === fromLabels.getTime()) {
          fields.plankaLabelBaseline = { ...card.plankaLabelBaseline, since: toLabels };
        }
        if (!await Cards.updateAsync(selector, { $set: { ...fields, syncSourceKey: sourceKey, lastMoveReason: '', dateLastActivity: new Date() } })) {
          throw new Meteor.Error('sync-settings-changed', 'A synced card changed while moving. Retry Sync.');
        }
        result.moved.add(card._id);
      }
    }
  });
  return result;
}
