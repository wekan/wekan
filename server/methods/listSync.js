// List sync configuration methods (docs/Features/Board-Sidebar/Board-Settings/Import-Export/Sync.md). Lets
// a board member with write access mark a list as synced from an external
// tracker and store its credential. The credential itself is written into
// ListSyncCredentials (models/listSyncCredentials.js), a collection with no
// publication anywhere in the codebase - `listSync.hasCredential` only ever
// returns a boolean, never the token, mirroring how
// server/models/attachmentStorageSettings.js masks its cloud secrets before
// they can reach the client.
import { Meteor } from 'meteor/meteor';
import { check, Match } from 'meteor/check';
import { DDPRateLimiter } from 'meteor/ddp-rate-limiter';
import Lists from '/models/lists';
import Swimlanes from '/models/swimlanes';
import Cards from '/models/cards';
import { assertExportEnabled } from '/models/lib/importExportSecurity';
import { businessmapOrigin, listSyncBusinessmapColumns } from '/models/lib/apiImport/businessmapapi';
import { listSyncAzureStates } from '/models/lib/apiImport/azuredevopsapi';
import { listSyncYouTrackStates } from '/models/lib/apiImport/youtrackapi';
import { listSyncMsListsChoices } from '/models/lib/apiImport/mslistsapi';
import { listSyncZenkitStages } from '/models/lib/apiImport/zenkit';
import { listSyncFocalboardColumns } from '/models/lib/apiImport/focalboardapi';
import { listSyncProjectTargets } from '/models/lib/apiImport/basecamp';
import { listSyncPlannerBuckets, validPlannerId } from '/models/lib/apiImport/plannerapi';
import { apiImportRequest } from '/server/lib/apiImportRequest';
import { cleanApiImportCredentials } from '/models/lib/apiImportServices';
import { listSyncStacks } from '/models/lib/apiImport/deck';
import { listSyncFizzyColumns } from '/models/lib/apiImport/fizzyapi';
import { listSyncTodoistSections } from '/models/lib/apiImport/todoistapi';
import { listSyncVikunjaBuckets } from '/models/lib/apiImport/vikunjaapi';
import { listSyncOneNoteSections } from '/models/lib/apiImport/onenote';
import { listSyncTeamworkTaskLists } from '/models/lib/apiImport/teamworkapi';
import { listSyncNotionStatuses } from '/models/lib/apiImport/notionapi';
import { listSyncWrikeStatuses } from '/models/lib/apiImport/wrikeapi';
import { listSyncQuireStatuses } from '/models/lib/apiImport/quireapi';
import { listSyncLinearStates } from '/models/lib/apiImport/linearapi';
import { listSyncMondayGroups } from '/models/lib/apiImport/mondayapi';
import { listSyncClickUpStatuses } from '/models/lib/apiImport/clickupapi';
import { listSyncAsanaSections } from '/models/lib/apiImport/asana';
import { listSyncRedmineStatuses } from '/models/lib/apiImport/redmineapi';
import { listSyncTaigaStatuses } from '/models/lib/apiImport/taiga';
import { listSyncPlaneStates } from '/models/lib/apiImport/planeapi';
import { listSyncKanboardColumns } from '/models/lib/apiImport/kanboard';
import { listSyncMeisterTaskSections } from '/models/lib/apiImport/meistertaskapi';
import { listSyncTickTickColumns } from '/models/lib/apiImport/ticktickapi';
import { listSyncLists } from '/models/lib/apiImport/planka';
import { listSyncColumns } from '/models/lib/apiImport/kanbanflow';
import { listSyncStatuses as listJiraSyncStatuses, listSyncSavedFilters as listJiraSyncSavedFilters } from '/models/lib/apiImport/jira';
import { listSyncStatuses as listOpenProjectSyncStatuses, listSyncSavedFilters as listOpenProjectSyncSavedFilters } from '/models/lib/apiImport/openproject';
import CustomFields from '/models/customFields';
const { canApplyScopedSync } = require('/models/lib/listSyncTextMerge');
const { SCOPED_ARCHIVE_SOURCES, pendingScopedTaskArchive } = require('/models/lib/scopedTaskArchive');
const { syncEstimateMapping } = require('/models/lib/listSyncEstimate');
const { syncPlanningFields } = require('/models/lib/listSyncPlanning');
const { MAPPED_FIELDS, syncTimeFieldSelector, syncTimeMappings, timeMappingIdentities } = require('/models/lib/listSyncTimeEstimates');
import ListSyncCredentials from '/models/listSyncCredentials';
import { readImportSyncCredential } from '/server/lib/importSyncCredentials';
import ListSyncRunReports from '/server/lib/listSyncRunReports';
import { assertSyncUrlAllowed, fetchOpenProjectCardTimeEntries, fetchSyncMilestoneChoices, fetchSyncRepositoryChoices } from '/server/lib/listSyncFetch';
const { reportScope } = require('/server/lib/syncRunReport');
const { syncRunReportPage, recentSyncRunSelector } = require('/server/lib/syncRunReportPage');
import { ReactiveCache } from '/imports/reactiveCache';
import { allowIsBoardMemberWithWriteAccess } from '/server/lib/utils';
import { openProjectTimeEntriesByPackage } from '/models/lib/externalParsers';
import { syncOneList } from '/server/listSync';
import { withListSyncLease } from '/server/lib/listSyncLease';
import { effectiveScopedSyncSource, linkedScopedSource, scopedSourcePolicy, scopedLabelWriteBackFields, readScopedSyncSettings, scopedSyncSettingsKey, writeScopedSyncSettings } from '/server/lib/scopedSyncSettings';
const { taigaSyncSourceUrls, msListsSyncTargetPattern, validMeisterTaskTarget, validNotionSyncTarget, normalizeSyncSource, syncSourceKey, configuredSyncSourceKey } = require('/models/lib/listSyncSourceIdentity');
const { basecampSyncAccount, SYNC_CAPABLE_SOURCES, WRITE_BACK_SOURCES, listSyncProvider, LIST_SYNC_FIELDS, listSyncFields } = require('/models/lib/apiSyncSources');
const { ISSUE_DETAIL_SOURCES } = require('/models/lib/listSyncIssueDetails');
// The credential of a Jira source in a Sandstorm grain: the sign-in is in the
// Powerbox grant, and this marker only says so; it is never sent anywhere.
const SANDSTORM_GRANT_HOLDS_SIGN_IN = 'sandstorm-powerbox-grant';
const { readSyncCredential, commitSyncConfiguration } = require('/server/lib/listSyncConfiguration');
const { csvLine } = require('/models/lib/adminCsvExport');
const { listCan } = require('/models/lib/listPermissions');
const { importedColumnTypes, importedSyncCandidates } = require('/models/lib/importSyncMappings');
const { assignedOnlyAllowsCard, assignedOnlyCardScope } = require('/models/lib/boardCardScope');

const { SCOPED_SYNC_CONFLICT_FIELDS } = require('/server/lib/listSyncConflict');

const openProjectCustomConflictField = Match.Where(field =>
  typeof field === 'string' && /^openProjectCustom:[A-Za-z0-9_-]{1,128}$/.test(field));

async function assertWriteAccess(userId, boardId) {
  if (!userId) {
    throw new Meteor.Error('not-authorized', 'You must be logged in.');
  }
  const board = await ReactiveCache.getBoard(boardId);
  if (!board || !allowIsBoardMemberWithWriteAccess(userId, board)) {
    throw new Meteor.Error('not-authorized', 'You do not have write access to this board.');
  }
  return board;
}

async function assertListWriteAccess(userId, list) {
  const board = await assertWriteAccess(userId, list.boardId);
  if (!listCan(board, list, userId, 'write')) throw new Meteor.Error('not-authorized');
  return board;
}

async function assertConflictAccess(userId, list) {
  const current = await Lists.findOneAsync({ _id: list._id, boardId: list.boardId });
  if (!current) throw new Meteor.Error('list-not-found', 'List not found.');
  const board = await assertListWriteAccess(userId, current);
  return assignedOnlyCardScope(board, userId);
}

async function readOpenProjectCardEntries(userId, cardId) {
  if (!userId) throw new Meteor.Error('not-authorized');
  const access = async () => {
    const card = await Cards.findOneAsync({ _id: cardId, archived: { $ne: true }, deletedAt: null, syncSourceType: 'openproject' });
    if (!card) throw new Meteor.Error('not-authorized');
    const board = await assertWriteAccess(userId, card.boardId);
    const list = await Lists.findOneAsync({ _id: card.listId, boardId: card.boardId, archived: { $ne: true } });
    const source = list?.syncSource;
    if (!list || !listCan(board, list, userId, 'write') || !assignedOnlyAllowsCard(board, userId, card) ||
        source?.type !== 'openproject' || source.enabled === false || !source.fields?.includes('timeEntries') ||
        !list.syncRevision || syncSourceKey(source) !== card.syncSourceKey) {
      throw new Meteor.Error('not-authorized');
    }
    return { card, list, source };
  };
  const { card, list, source } = await access();
  const credential = await readSyncCredential(ListSyncCredentials, list);
  if (credential?.sourceKey !== card.syncSourceKey) throw new Meteor.Error('not-authorized');
  let rows;
  try {
    rows = await fetchOpenProjectCardTimeEntries(source, credential, card.syncExternalId);
  } catch {
    throw new Meteor.Error('sync-time-entries-unavailable');
  }
  const current = await access();
  if (current.card.syncSourceKey !== card.syncSourceKey || current.card.syncExternalId !== card.syncExternalId ||
      current.list._id !== list._id || current.list.syncRevision !== list.syncRevision ||
      current.list.syncCredentialIncarnation !== list.syncCredentialIncarnation) {
    throw new Meteor.Error('sync-source-changed');
  }
  return openProjectTimeEntriesByPackage(rows, [{ externalId: card.syncExternalId }], Infinity)
    .get(String(card.syncExternalId)).entries;
}

async function readCardSyncTarget(userId, cardId, forSettings = false) {
  check(cardId, String);
  if (!userId) throw new Meteor.Error('not-authorized');
  const card = await Cards.findOneAsync({ _id: cardId, deletedAt: null },
    { fields: { boardId: 1, listId: 1, syncExternalId: 1, syncSourceKey: 1, syncSourceType: 1,
      archived: 1, archivedAt: 1, syncArchivedFromSourceAt: 1, syncTodoistOccurrence: 1 } });
  if (!card || typeof card.syncExternalId !== 'string' || !card.syncExternalId || !card.syncSourceKey) {
    throw new Meteor.Error('not-authorized');
  }
  const list = await Lists.findOneAsync({ _id: card.listId, boardId: card.boardId, archived: { $ne: true } });
  if (!list) throw new Meteor.Error('not-authorized');
  const authorize = async () => {
    if (await assertConflictAccess(userId, list)) throw new Meteor.Error('not-authorized');
  };
  await authorize();
  const source = linkedScopedSource(card.syncSourceKey, card.syncSourceType);
  const effective = await effectiveScopedSyncSource(list, 'card', cardId);
  if (card.archived && (forSettings || !pendingScopedTaskArchive(card, effective))) {
    throw new Meteor.Error('not-authorized');
  }
  if (!source || (!forSettings && configuredSyncSourceKey(effective) !== card.syncSourceKey)) {
    throw new Meteor.Error('invalid-sync-source');
  }
  return { list, card, source, authorize };
}

async function runCardListSync(userId, cardId, dryRun) {
  const { list, card, authorize } = await readCardSyncTarget(userId, cardId);
  const result = await syncOneList(list, { dryRun, assertConflictAccess: authorize,
    targetCard: { cardId, externalId: card.syncExternalId, sourceKey: card.syncSourceKey } });
  if (dryRun) {
    const current = await readCardSyncTarget(userId, cardId);
    if (current.card.listId !== card.listId || current.card.syncSourceKey !== card.syncSourceKey ||
        current.card.syncExternalId !== card.syncExternalId) throw new Meteor.Error('not-authorized');
  }
  return result;
}

async function readSwimlaneSyncTargets(userId, swimlaneId) {
  check(swimlaneId, String);
  if (!userId) throw new Meteor.Error('not-authorized');
  const swimlane = await Swimlanes.findOneAsync({ _id: swimlaneId, archived: { $ne: true } });
  if (!swimlane) throw new Meteor.Error('not-authorized');
  const board = await assertWriteAccess(userId, swimlane.boardId);
  if (assignedOnlyCardScope(board, userId)) throw new Meteor.Error('not-authorized');
  const cards = await Cards.find({ swimlaneId, boardId: swimlane.boardId,
    deletedAt: null, syncExternalId: { $type: 'string' },
    $or: [{ archived: { $ne: true } }, { syncSourceType: { $in: SCOPED_ARCHIVE_SOURCES }, archivedAt: { $exists: true } }] },
  { fields: { listId: 1, syncExternalId: 1, syncSourceType: 1, syncSourceKey: 1, archived: 1,
    archivedAt: 1, syncArchivedFromSourceAt: 1, syncTodoistOccurrence: 1 } }).fetchAsync();
  const lists = await Lists.find({ _id: { $in: [...new Set(cards.map(card => card.listId))] },
    boardId: swimlane.boardId, archived: { $ne: true } },
  { sort: { sort: 1, _id: 1 } }).fetchAsync();
  const keysByList = new Map();
  for (const card of cards) {
    const source = linkedScopedSource(card.syncSourceKey, card.syncSourceType);
    if (!source) continue;
    if (!keysByList.has(card.listId)) keysByList.set(card.listId, new Map());
    keysByList.get(card.listId).set(card.syncSourceKey, source);
  }
  const settings = lists.flatMap(list => {
    if (!listCan(board, list, userId, 'write')) return [];
    const sources = [...(keysByList.get(list._id) || [])];
    return sources.length ? [{ list, sources }] : [];
  });
  const targets = (await Promise.all(settings.map(async ({ list, sources }) => {
    const source = await effectiveScopedSyncSource(list, 'swimlane', swimlaneId);
    const sourceKey = configuredSyncSourceKey(source);
    if (sources.some(([key]) => key === sourceKey) && cards.some(card => card.listId === list._id &&
        card.syncSourceKey === sourceKey && (!card.archived || pendingScopedTaskArchive(card, source)))) return { list, sourceKey };
    return null;
  }))).filter(Boolean);
  const authorize = async list => {
    if (!await Swimlanes.findOneAsync({ _id: swimlaneId, boardId: list.boardId, archived: { $ne: true } }) ||
        await assertConflictAccess(userId, list)) throw new Meteor.Error('not-authorized');
  };
  return { swimlane, targets, settings, authorize };
}

async function runSwimlaneListSync(userId, swimlaneId, dryRun) {
  const { swimlane, targets, authorize } = await readSwimlaneSyncTargets(userId, swimlaneId);
  if (!dryRun) {
    for (const { list } of targets) {
      if (!canApplyScopedSync(await effectiveScopedSyncSource(list, 'swimlane', swimlaneId))) {
        throw new Meteor.Error('invalid-sync-source', 'Run List Sync to use these settings.');
      }
    }
  }
  const results = [];
  for (const { list, sourceKey } of targets) {
    const result = await syncOneList(list, { dryRun, assertConflictAccess: () => authorize(list),
      targetSwimlane: { swimlaneId, sourceKey } });
    results.push({ ...result, title: list.title });
  }
  for (const { list } of targets) await authorize(list);
  if (!await Swimlanes.findOneAsync({ _id: swimlaneId, boardId: swimlane.boardId, archived: { $ne: true } })) {
    throw new Meteor.Error('not-authorized');
  }
  return results;
}

async function scopedSettingsLists(userId, type, id) {
  if (type === 'card') {
    const { list, card, source } = await readCardSyncTarget(userId, id, true);
    return [{ list, sources: [[card.syncSourceKey, source]] }];
  }
  const { settings } = await readSwimlaneSyncTargets(userId, id);
  return settings;
}

const boardSyncTargetPatterns = {
  confluence: /^(?:database-)?[1-9]\d{0,19}$/,
  tasksorgcaldav: /^calendar$/,
  mslistsapi: msListsSyncTargetPattern,
  github: /^[a-z0-9][a-z0-9-]{0,38}\/[a-z0-9_.-]{1,100}(?:\/(?:none|[1-9]\d{0,15}))?$/i,
  trellolist: /^[0-9a-f]{24}$/i,
  googletasks: /^[A-Za-z0-9_+=-]+$/,
  mstodo: /^[A-Za-z0-9_+/=-]+$/,
  clickupapi: /^\d{1,32}(?:\/[A-Za-z0-9_-]{1,128})?$/,
  asana: /^\d{1,32}(?:\/(?:\d{1,32}|~))?$/,
  googlekeep: /^all$/,
  youtrackapi: /^\d{1,15}-\d{1,15}(?:\/\d{1,15}-\d{1,15}\/(?:\d{1,15}-\d{1,15}|~))?$/,
  zenkit: /^[A-Za-z0-9_-]{1,64}(?:\/[A-Za-z0-9_-]{1,64}\/(?:[1-9]\d{0,15}|~))?$/,
  focalboardapi: /^[A-Za-z0-9_-]{1,100}(?:\/[A-Za-z0-9_-]{1,100}\/(?:[A-Za-z0-9_-]{1,100}|~))?$/,
  azuredevopsapi: /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}(?:\/[a-f0-9]{64})?$/i,
  ticktickapi: /^[A-Za-z0-9_-]{1,128}(?:\/(?:[A-Za-z0-9_-]{1,128}|~))?$/,
  onenote: /^[A-Za-z0-9!_.+@=:-]{1,256}(?:\/[A-Za-z0-9!_.+@=:-]{1,256})?$/,
  teams: /^(?:chat:[A-Za-z0-9!_.+@=:-]+|channel:[A-Za-z0-9_-]+:[A-Za-z0-9!_.+@=:-]+)$/,
  gitea: /^[A-Za-z0-9_.-]{1,100}\/[A-Za-z0-9_.-]{1,100}(?:@(?:none|[1-9]\d{0,15}))?$/,
  forgejo: /^[A-Za-z0-9_.-]{1,100}\/[A-Za-z0-9_.-]{1,100}(?:@(?:none|[1-9]\d{0,15}))?$/,
  wrikeapi: /^[A-Za-z0-9_:=.-]{1,256}(?:\/[A-Z0-9]{16})?$/,
  mondayapi: /^[1-9]\d{0,19}(?:\/[A-Za-z0-9_-]{1,128})?$/,
  notionapi: null, // Validated by validNotionSyncTarget.
  kanboard: /^[1-9]\d{0,15}(?:\/[1-9]\d{0,15})?$/,
  planeapi: /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}(?:\/[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12})?$/,
  vikunjaapi: /^[1-9]\d{0,14}(?:\/[1-9]\d{0,14}\/(?:[1-9]\d{0,14}|rule-[a-f0-9]{64}))?$/,
  taiga: /^[1-9]\d{0,15}(?:\/(?:userstories|tasks|issues|epics)\/[1-9]\d{0,15})?$/,
  redmineapi: /^[1-9]\d{0,14}(?:\/(?:tracker-|priority-)?[1-9]\d{0,14})?$/,
  fizzyapi: /^[a-z0-9]{1,64}(?:\/(?:[a-z0-9]{1,64}|~))?$/i,
  businessmapapi: /^[1-9]\d{0,14}(?:\/[1-9]\d{0,14})?$/,
  quireapi: /^[A-Za-z0-9_][A-Za-z0-9_.-]{0,127}(?:\/(?:0|[1-9]\d{0,15}))?$/,
  meistertaskapi: /^[1-9]\d{0,15}(?:\/[1-9]\d{0,15})?$/,
  todoistapi: /^[A-Za-z0-9]+(?:\/(?:[A-Za-z0-9]+|~))?$/,
  linearapi: /^[\da-f]{8}(?:-[\da-f]{4}){3}-[\da-f]{12}(?:\/[\da-f]{8}(?:-[\da-f]{4}){3}-[\da-f]{12})?$/i,
  teamworkapi: /^[1-9]\d{0,15}(?:\/[1-9]\d{0,15})?$/,
  plannerapi: /^[A-Za-z0-9_-]{1,128}(?:\/(?:[A-Za-z0-9_-]{1,128}|~))?$/,
  basecamp: /^[1-9]\d{0,19}(?:\/(?:todos\/)?[1-9]\d{0,19})?$/,
  deck: /^[1-9]\d{0,15}\/[1-9]\d{0,15}$/,
  planka: /^[A-Za-z0-9_-]{1,64}\/[A-Za-z0-9_-]{1,64}$/,
  kanbanflow: /^[A-Za-z0-9_-]{1,64}\/[A-Za-z0-9_-]{1,64}$/,
  gitlab: /^(?:[1-9]\d{0,19}|(?:[a-z0-9_][a-z0-9_.-]*\/)+[a-z0-9_][a-z0-9_.-]*)(?:@(?:none|[1-9]\d{0,15}))?$/i,
};

const boardSyncTaskListAliases = {
  googletasks: ['all', '@default'],
  mstodo: ['all'],
};

const boardSyncCaseInsensitiveTargets = ['github', 'gitlab', 'gitea', 'forgejo', 'trellolist', 'azuredevopsapi', 'linearapi', 'mslistsapi'];

function boardSyncTargetKey(type, projectKey) {
  if (type === 'notionapi') return projectKey?.replace(/^[^/]+/, id => id.toLowerCase());
  return boardSyncCaseInsensitiveTargets.includes(type) ? projectKey?.toLowerCase() : projectKey;
}

const boardSyncTargetLengths = { focalboardapi: 302, onenote: 513, wrikeapi: 273, plannerapi: 257, ticktickapi: 257 };

function validBoardSyncTarget(type, projectKey) {
  if (boardSyncTaskListAliases[type]?.includes(projectKey)) return false;
  if (type === 'teams' && /(?:^|:)\.{1,2}$/.test(projectKey)) return false;
  if (type === 'meistertaskapi') return validMeisterTaskTarget(projectKey);
  if (type === 'notionapi') return validNotionSyncTarget(projectKey);
  if (type === 'kanboard' && !projectKey.split('/').every(id => Number.isSafeInteger(Number(id)))) return false;
  const maxLength = boardSyncTaskListAliases[type] ? 1024 : boardSyncTargetLengths[type] || 256;
  return projectKey.length <= maxLength && !projectKey.split('@')[0].split('/').some(part => part === '.' || part === '..') &&
    boardSyncTargetPatterns[type].test(projectKey);
}

const boardSyncWholeOrPart = ['mslistsapi', 'azuredevopsapi', 'youtrackapi', 'zenkit', 'focalboardapi', 'plannerapi', 'basecamp', 'ticktickapi', 'meistertaskapi', 'fizzyapi', 'businessmapapi', 'kanboard', 'planeapi', 'taiga', 'redmineapi', 'asana', 'clickupapi', 'mondayapi', 'linearapi', 'quireapi', 'wrikeapi', 'notionapi', 'teamworkapi', 'onenote', 'vikunjaapi', 'todoistapi'];

function boardSyncTargetOverlaps(first, second, separator = '/') {
  return typeof first === 'string' &&
    (first === second || first.startsWith(second + separator) || second.startsWith(first + separator));
}

const escapeRegExp = value => String(value).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

// Status, tracker and priority filters intersect. Only siblings on one axis are disjoint.
function redmineOverlapPattern(target) {
  const [project, scope] = target.split('/');
  if (!scope) return '^' + escapeRegExp(project) + '(?:/|$)';
  const axis = scope.replace(/[0-9]+$/, '');
  const other = ['', 'tracker-', 'priority-'].filter(prefix => prefix !== axis)
    .map(prefix => prefix + '[0-9]+').join('|');
  return '^' + escapeRegExp(project) + '(?:/(?:' + escapeRegExp(scope) + '|' + other + '))?$';
}

function notionBoardSyncOverlapPattern(projectKey) {
  const [id, status] = projectKey.split('/');
  const uuid = id.replace(/[a-f]/gi, letter => '[' + letter.toLowerCase() + letter.toUpperCase() + ']');
  return status === undefined ? '^' + uuid + '(?:/|$)'
    : '^' + uuid + '(?:/' + status.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + ')?$';
}

function boardSyncSourceUrls(source) {
  return source.type === 'taiga' ? taigaSyncSourceUrls(source.url) : [source.url];
}

async function saveBoardSyncMappings(invocation, boardId, source, mappings, token, username, imported) {
  if (!mappings.length) return [];
  return withListSyncLease(`board-setup:${boardId}`, async ({ assertCurrent }) => {
    const results = [];
    for (const { listId, statusId, filterId, projectKey = source.projectKey } of mappings) {
      await assertCurrent();
      let status;
      try {
        await listSyncMethods.setListSyncSource.call(invocation, listId, {
          type: source.type, url: source.url, projectKey,
          ...(statusId ? { statusId } : {}), ...(filterId ? { filterId } : {}),
          setupBoardId: boardId, useImportedStatus: imported,
          token: token || null, username, reuseImportCredential: imported && !token,
        });
        status = 'list-sync-enabled';
      } catch (error) {
        status = error.error === 'sync-config-changed' ? 'sync-report-skipped' : 'sync-report-failed';
      }
      results.push({ listId, status });
    }
    await assertWriteAccess(invocation.userId, boardId);
    return results;
  });
}

const listSyncMethods = {
  // Configure (or clear) a list's sync source. `token`/`username` are stored
  // separately in ListSyncCredentials; pass `token: null` to leave a
  // previously stored credential untouched only for the SAME source.
  async setListSyncSource(listId, config) {
    check(listId, String);
    check(config, Match.OneOf(null, {
      type: Match.OneOf(...SYNC_CAPABLE_SOURCES),
      url: Match.Optional(String),
      projectKey: String,
      statusId: Match.Optional(String),
      filterId: Match.Optional(String),
      enabled: Match.Optional(Boolean),
      createCards: Match.Optional(Boolean),
      archiveCards: Match.Optional(Boolean),
      issueDetails: Match.Optional(Boolean),
      // #2698: supported providers can receive changes from WeKan.
      writeBack: Match.Optional(Boolean),
      writeBackState: Match.Optional(Boolean),
      jiraServicePublicComments: Match.Optional(Boolean),
      openProjectTimeActivityId: Match.Optional(String),
      estimateCustomFieldId: Match.Optional(String),
      estimateSourceField: Match.Optional(Match.OneOf('weight', 'time_estimate')),
      // `sprint` and `releases`: Scrum planning (models/lib/listSyncPlanning.js).
      fields: Match.Optional([Match.OneOf(...LIST_SYNC_FIELDS)]),
      token: Match.Optional(Match.OneOf(String, null)),
      username: Match.Optional(String),
      reuseImportCredential: Match.Optional(Boolean),
      setupBoardId: Match.Optional(String),
      useImportedStatus: Match.Optional(Boolean),
    }));

    const list = await Lists.findOneAsync(listId);
    if (!list) throw new Meteor.Error('list-not-found', 'List not found.');
    const initialBoard = await assertListWriteAccess(this.userId, list);
    if (assignedOnlyCardScope(initialBoard, this.userId)) throw new Meteor.Error('not-authorized');

    return withListSyncLease(listId, async ({ assertCurrent }) => {
      const list = await Lists.findOneAsync(listId);
      if (!list) throw new Meteor.Error('list-not-found', 'List not found.');
      const board = await assertListWriteAccess(this.userId, list);
      if (assignedOnlyCardScope(board, this.userId)) throw new Meteor.Error('not-authorized');

      // Configuring a source affects the whole list, even when clearing it.
      const assertFullAccess = async () => {
        await assertCurrent();
        if (await assertConflictAccess(this.userId, list)) throw new Meteor.Error('not-authorized');
      };
      if (config?.type === 'openproject' && config.fields?.includes('openProjectHierarchy') && !board.hasAdmin(this.userId)) {
        throw new Meteor.Error('not-authorized');
      }
      let source, sourceKey, oldKey;
      try {
        source = config === null ? null : normalizeSyncSource(config);
        sourceKey = source && syncSourceKey(source);
      } catch (error) {
        throw new Meteor.Error('invalid-sync-source', error.message);
      }
      const targetMapping = source && Object.hasOwn(boardSyncTargetPatterns, source.type);
      if (config?.setupBoardId && (!source || (!targetMapping && !source.statusId && !source.filterId) || list.boardId !== config.setupBoardId || list.archived ||
          list.syncSource?.type)) {
        throw new Meteor.Error('sync-config-changed');
      }
      if (config?.useImportedStatus && (!board.importSyncSource ||
          syncSourceKey(board.importSyncSource) !== sourceKey || list.importSyncStatus?.sourceKey !== sourceKey ||
          list.importSyncStatus.statusId !== source.statusId)) {
        throw new Meteor.Error('sync-config-changed');
      }
      if (config?.setupBoardId && targetMapping && !validBoardSyncTarget(source.type, source.projectKey)) {
        throw new Meteor.Error('invalid-sync-source');
      }
      if (config?.setupBoardId && await Lists.findOneAsync({
        _id: { $ne: list._id }, boardId: list.boardId, archived: { $ne: true },
        'syncSource.type': source.type, 'syncSource.url': { $in: boardSyncSourceUrls(source) },
        ...(boardSyncTaskListAliases[source.type]
          ? { 'syncSource.projectKey': { $in: [source.projectKey, ...boardSyncTaskListAliases[source.type]] } }
          : ['github', 'gitlab', 'gitea', 'forgejo'].includes(source.type)
            ? { 'syncSource.projectKey': { $regex: '^' + source.projectKey.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '$', $options: 'i' },
              ...(source.filterId ? { 'syncSource.filterId': { $in: [source.filterId, '', null] } } : {}) }
            : source.type === 'redmineapi'
              ? { 'syncSource.projectKey': { $regex: redmineOverlapPattern(source.projectKey) } }
            : source.type === 'notionapi'
              ? { 'syncSource.projectKey': { $regex: notionBoardSyncOverlapPattern(source.projectKey) } }
            : source.type === 'linearapi'
              ? { 'syncSource.projectKey': { $regex: source.projectKey.includes('/')
                ? '^(?:' + source.projectKey + '|' + source.projectKey.split('/')[0] + ')$'
                : '^' + source.projectKey + '(?:/|$)', $options: 'i' } }
            : boardSyncWholeOrPart.includes(source.type) && !source.projectKey.includes('/')
            ? { 'syncSource.projectKey': { $regex: '^' + source.projectKey.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '(?:/|$)' } }
            : ['deck', 'planka', 'kanbanflow', ...boardSyncWholeOrPart].includes(source.type)
              ? { 'syncSource.projectKey': { $in: [source.projectKey, source.projectKey.split('/')[0]] } }
              : boardSyncCaseInsensitiveTargets.includes(source.type)
                ? { 'syncSource.projectKey': { $regex: '^' + source.projectKey.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '$', $options: 'i' } }
                : targetMapping ? { 'syncSource.projectKey': source.projectKey }
                  : { 'syncSource.projectKey': source.projectKey,
                    [source.filterId ? 'syncSource.filterId' : 'syncSource.statusId']:
                      { $in: [source.filterId || source.statusId, '', null] } }),
      })) throw new Meteor.Error('sync-config-changed');
      // SyncBleed: never store an address the fetch would refuse.
      if (source) {
        try { await assertSyncUrlAllowed(source.url, { userId: this.userId }); } catch (error) {
          throw new Meteor.Error('sync-url-blocked', error.message);
        }
      }
      // An old malformed URL must not prevent disconnecting a broken source.
      // Its legacy cards remain unbound; a new project must never adopt them.
      try { oldKey = list.syncSource && syncSourceKey(list.syncSource); } catch (error) { oldKey = null; }
      let estimateMapping;
      let timeMappings = {};
      try {
        // A planning field the source cannot carry is refused, not ignored.
        if (source) syncPlanningFields(config);
        estimateMapping = source && syncEstimateMapping(config,
          config.estimateCustomFieldId && await CustomFields.findOneAsync({
            _id: config.estimateCustomFieldId, boardIds: list.boardId }));
        if (source) timeMappings = syncTimeMappings(config, config.fields?.some(field => MAPPED_FIELDS.includes(field))
          ? await CustomFields.find({ boardIds: list.boardId, ...syncTimeFieldSelector(config.type) }).fetchAsync() : [], estimateMapping);
      } catch (error) { throw new Meteor.Error('invalid-sync-source', error.message); }
      // Before replacing or clearing a legacy configuration, retain its identity
      // on its cards. Never infer an old card's project from the NEW config.
      const legacyCards = { boardId: list.boardId, listId,
        syncSourceType: { $exists: true }, syncSourceKey: { $exists: false } };
      const unknownCards = oldKey ? { ...legacyCards,
        syncSourceType: { $exists: true, $ne: list.syncSource.type } } : legacyCards;
      if (source && await Cards.findOneAsync(unknownCards)) {
        throw new Meteor.Error('sync-source-unknown',
          'This list has legacy Sync cards without a known source. Configure Sync in a new list.');
      }
      if (oldKey) {
        await assertFullAccess();
        await Cards.updateAsync({ ...legacyCards, syncSourceType: list.syncSource.type },
          { $set: { syncSourceKey: oldKey } }, { multi: true });
      }

      const previousCredential = await readSyncCredential(ListSyncCredentials, list);
      let credential = null;
      if (config?.token) {
        credential = { token: config.token, username: config.username || '', sourceKey };
      } else if (source && previousCredential && oldKey === sourceKey &&
        (!previousCredential.sourceKey || previousCredential.sourceKey === sourceKey)) {
        credential = { ...previousCredential, sourceKey };
      } else if (source && config.reuseImportCredential) {
        await assertFullAccess();
        const saved = await readImportSyncCredential(list.boardId, this.userId, source);
        if (!saved) throw new Meteor.Error('invalid-sync-source', 'Enter the Sync credential again.');
        credential = { token: saved.token, username: saved.username, sourceKey };
      } else if (source && source.type === 'jira' && Meteor.settings?.public?.sandstorm) {
        // In a grain Jira's sign-in is kept in the Powerbox grant, not here
        // (imports/sandstorm/egress.mjs syncApiRoot); the fetcher sends none.
        credential = { token: SANDSTORM_GRANT_HOLDS_SIGN_IN, username: '', sourceKey };
      } else if (source?.type === 'github') {
        // Public GitHub reads need no token, but the scheduled run still
        // belongs to the account that saved this source.
        credential = { sourceKey };
      }
      const activity = config?.openProjectTimeActivityId?.trim();
      const timeActivityId = activity ? Number(activity) : null;
      if (activity && (source?.type !== 'openproject' || config.writeBack !== true ||
          !config.fields?.includes('timeEntries') || !/^[1-9]\d*$/.test(activity) || !Number.isSafeInteger(timeActivityId))) {
        throw new Meteor.Error('invalid-sync-source', 'Enter a valid OpenProject time entry activity ID.');
      }
      const publicSource = source ? {
        type: source.type, url: source.url, projectKey: source.projectKey,
        ...(source.statusId ? { statusId: source.statusId } : {}),
        ...(source.filterId ? { filterId: source.filterId } : {}),
        enabled: config.enabled !== false,
        createCards: config.createCards !== false,
        archiveCards: config.archiveCards !== false && listSyncProvider(source.type)?.archiveMissing !== false,
        // Off unless chosen: it writes comments and files into the cards.
        ...(config.issueDetails === true && ISSUE_DETAIL_SOURCES.includes(source.type) ? { issueDetails: true } : {}),
        // Off unless chosen: it changes the issues. Only what members do after
        // it was switched on is written, so switching it on does not close
        // every issue whose card was archived long ago.
        ...(config.writeBack === true && WRITE_BACK_SOURCES.includes(source.type) ? { writeBack: true,
          writeBackSince: list.syncSource?.writeBack === true && list.syncSource.writeBackSince && oldKey === sourceKey
            ? list.syncSource.writeBackSince : new Date() } : {}),
        ...(source.type === 'jira' && config.enabled !== false && config.writeBack === true &&
            config.jiraServicePublicComments === true && config.fields?.includes('comments') ? {
          jiraServicePublicCommentsSince: oldKey === sourceKey && list.syncSource?.jiraServicePublicCommentsSince
            ? list.syncSource.jiraServicePublicCommentsSince : new Date(),
        } : {}),
        ...(source.type === 'planka' && config.enabled !== false && config.writeBack === true && config.fields?.includes('labels') ? {
          plankaLabelWriteBackSince: oldKey === sourceKey && list.syncSource?.plankaLabelWriteBackSince
            ? list.syncSource.plankaLabelWriteBackSince : new Date(),
        } : {}),
        ...(source.type === 'mstodo' && config.enabled !== false && config.writeBack === true && config.fields?.includes('labels') ? {
          msTodoLabelWriteBackSince: oldKey === sourceKey && list.syncSource?.msTodoLabelWriteBackSince
            ? list.syncSource.msTodoLabelWriteBackSince : new Date(),
        } : {}),
        ...(source.type === 'jira' && config.enabled !== false && config.writeBack === true && config.fields?.includes('labels') ? {
          jiraLabelWriteBackSince: oldKey === sourceKey && list.syncSource?.jiraLabelWriteBackSince
            ? list.syncSource.jiraLabelWriteBackSince : new Date(),
        } : {}),
        ...(timeActivityId ? { openProjectTimeActivityId: timeActivityId,
          openProjectTimeSince: oldKey === sourceKey && list.syncSource?.openProjectTimeActivityId === timeActivityId &&
            list.syncSource.openProjectTimeSince ? list.syncSource.openProjectTimeSince : new Date(),
        } : {}),
        ...(source.type === 'todoistapi' && config.writeBack === true && config.writeBackState === true ? {
          todoistStateSince: oldKey === sourceKey && list.syncSource?.todoistStateSince
            ? list.syncSource.todoistStateSince : new Date(),
        } : {}),
        ...(source.type === 'googletasks' && config.enabled !== false && config.writeBack === true && config.fields?.includes('taskOrder') ? {
          googleTaskOrderWriteBackSince: oldKey === sourceKey && list.syncSource?.googleTaskOrderWriteBackSince
            ? list.syncSource.googleTaskOrderWriteBackSince : new Date(),
        } : {}),
        ...(source.type === 'googletasks' && config.enabled !== false && config.writeBack === true && config.fields?.includes('subtasks') ? {
          googleTaskParentWriteBackSince: oldKey === sourceKey && list.syncSource?.googleTaskParentWriteBackSince
            ? list.syncSource.googleTaskParentWriteBackSince : new Date(),
        } : {}),
        ...(source.type === 'googletasks' && config.writeBack === true && config.writeBackState === true ? {
          googleTasksStateSince: oldKey === sourceKey && list.syncSource?.googleTasksStateSince
            ? list.syncSource.googleTasksStateSince : new Date(),
        } : {}),
        ...(source.type === 'mstodo' && config.writeBack === true && config.writeBackState === true ? {
          mstodoStateSince: oldKey === sourceKey && list.syncSource?.mstodoStateSince
            ? list.syncSource.mstodoStateSince : new Date(),
        } : {}),
        ...(source.type === 'trellolist' && config.writeBack === true && config.writeBackState === true ? {
          trelloStateSince: oldKey === sourceKey && list.syncSource?.trelloStateSince
            ? list.syncSource.trelloStateSince : new Date(),
        } : {}),
        ...(source.type === 'notionapi' && oldKey === sourceKey && list.syncSource?.notionBodyAfter
          ? { notionBodyAfter: list.syncSource.notionBodyAfter } : {}),
        fields: (config.fields || ['title', 'description']).filter(field => listSyncFields(source.type).includes(field)),
        ...(Object.keys(timeMappings).length ? { timeMappingIdentities: timeMappingIdentities(timeMappings) } : {}),
        ...(estimateMapping ? { estimateCustomFieldId: estimateMapping.localFieldId,
          estimateMappingIdentity: estimateMapping.identity,
          ...(estimateMapping.provider === 'gitlab' ? { estimateSourceField: estimateMapping.estimateFieldId } : {}) } : {}),
      } : null;
      try {
        return await commitSyncConfiguration({ lists: Lists, credentials: ListSyncCredentials,
          list, source: publicSource,
          credential: credential && { ...credential, runAsUserId: this.userId },
          previousCredential, assertCurrent: assertFullAccess });
      } catch (error) {
        if (error.code === 'sync-config-changed') {
          throw new Meteor.Error(error.code, error.message);
        }
        throw error;
      }
    });
  },

  async hasListSyncCredential(listId) {
    check(listId, String);
    const list = await Lists.findOneAsync(listId);
    if (!list) throw new Meteor.Error('list-not-found', 'List not found.');
    await assertListWriteAccess(this.userId, list);
    const credential = await readSyncCredential(ListSyncCredentials, list);
    if (!credential?.token || !list.syncSource) return false;
    try { return credential.sourceKey === syncSourceKey(list.syncSource); } catch (error) { return false; }
  },

  async listSyncImportSource(listId) {
    check(listId, String);
    if (!this.userId) throw new Meteor.Error('not-authorized');
    const list = await Lists.findOneAsync(listId);
    if (!list) throw new Meteor.Error('list-not-found');
    const board = await assertListWriteAccess(this.userId, list);
    if (list.syncSource?.type || !board.importSyncSource) return null;
    const { type, url, projectKey } = board.importSyncSource;
    const hasCredential = !!await readImportSyncCredential(board._id, this.userId, { type, url });
    const hint = list.importSyncStatus;
    const statusId = hint && hint.sourceKey === syncSourceKey(board.importSyncSource) ? hint.statusId : undefined;
    if (importedColumnTypes.includes(type) && statusId) {
      return { type, url, projectKey: projectKey + '/' + statusId, hasCredential };
    }
    return { type, url, projectKey, hasCredential, ...(statusId ? { statusId } : {}) };
  },

  async listSyncImportProjects(listId, type, url) {
    check(listId, String);
    check(type, Match.OneOf('jira', 'openproject', 'confluence'));
    check(url, String);
    if (!this.userId) throw new Meteor.Error('not-authorized');
    const list = await Lists.findOneAsync(listId);
    if (!list) throw new Meteor.Error('list-not-found');
    const board = await assertListWriteAccess(this.userId, list);
    let source;
    try { source = normalizeSyncSource({ type, url, projectKey: type === 'confluence' ? '1' : 'unused' }); }
    catch (_) { throw new Meteor.Error('invalid-sync-source'); }
    const saved = await readImportSyncCredential(board._id, this.userId, source);
    if (!saved) throw new Meteor.Error('invalid-sync-source', 'Enter the Sync credential again.');
    return Meteor.callAsync('apiImportList', type, { url: source.url, token: saved.token,
      ...(saved.username ? { username: saved.username } : {}) });
  },

  // Manual "sync now" - runs the same reconcile the periodic cron job runs,
  // synchronously, so the UI can show the result immediately.
  async syncListNow(listId) {
    check(listId, String);
    const list = await Lists.findOneAsync(listId);
    if (!list) throw new Meteor.Error('list-not-found', 'List not found.');
    await assertListWriteAccess(this.userId, list);
    return syncOneList(list, { previewConflicts: true,
      assertConflictAccess: () => assertConflictAccess(this.userId, list) });
  },

  async syncBoardListsNow(boardId) {
    check(boardId, String);
    const authorizeBoard = async () => {
      const board = await assertWriteAccess(this.userId, boardId);
      if (assignedOnlyCardScope(board, this.userId)) throw new Meteor.Error('not-authorized');
      return board;
    };
    const board = await authorizeBoard();
    const selector = { boardId, archived: { $ne: true },
      'syncSource.type': { $in: SYNC_CAPABLE_SOURCES }, 'syncSource.enabled': { $ne: false } };
    const lists = await Lists.find(selector, {
      fields: { roleExceptions: 1 }, sort: { sort: 1, _id: 1 },
    }).fetchAsync();
    const results = [];
    for (const target of lists.filter(list => listCan(board, list, this.userId, 'write'))) {
      const current = await Lists.findOneAsync({ ...selector, _id: target._id });
      if (!current || !listCan(await authorizeBoard(), current, this.userId, 'write')) continue;
      let status;
      try {
        const result = await syncOneList(current, {
          assertConflictAccess: async () => {
            if (await assertConflictAccess(this.userId, current)) throw new Meteor.Error('not-authorized');
            return null;
          },
        });
        if (result?.conflicts?.length) status = 'sync-conflict-heading';
        else if (result?.error) status = 'sync-report-failed';
        else status = result?.skipped ? 'sync-report-skipped' : 'sync-report-completed';
      } catch {
        status = 'sync-report-failed';
      }
      results.push({ listId: current._id, status });
    }
    await authorizeBoard();
    return results;
  },

  async configureImportedBoardSync(boardId, token, username) {
    check(boardId, String);
    check(token, String);
    check(username, String);
    if (token.length > 16384 || username.length > 1024) throw new Meteor.Error('invalid-sync-source');
    const board = await assertWriteAccess(this.userId, boardId);
    if (assignedOnlyCardScope(board, this.userId)) throw new Meteor.Error('not-authorized');
    const source = board.importSyncSource;
    if (!source || !['jira', 'openproject'].includes(source.type)) throw new Meteor.Error('invalid-sync-source');
    const lists = await Lists.find({ boardId, archived: { $ne: true } }, {
      sort: { sort: 1, _id: 1 },
    }).fetchAsync();
    const candidates = importedSyncCandidates(source, lists).filter(list => listCan(board, list, this.userId, 'write'));
    if (!candidates.length) return [];
    if (!token && !await readImportSyncCredential(boardId, this.userId, source)) {
      throw new Meteor.Error('invalid-sync-source', 'Enter the Sync credential again.');
    }

    const mappings = candidates.map(list => ({ listId: list._id, statusId: list.importSyncStatus.statusId }));
    return saveBoardSyncMappings(this, boardId, source, mappings, token, username, true);
  },

  async configureBoardSync(boardId, config, mappings) {
    check(boardId, String);
    check(config, { type: Match.OneOf('confluence', 'tasksorgcaldav', 'jira', 'openproject', 'github', 'gitlab', 'youtrackapi', 'focalboardapi', 'zenkit', 'trellolist', 'googletasks', 'mstodo', 'clickupapi', 'asana', 'deck', 'planka', 'kanbanflow', 'todoistapi', 'linearapi', 'teamworkapi', 'plannerapi', 'basecamp', 'quireapi', 'meistertaskapi', 'fizzyapi', 'businessmapapi', 'taiga', 'redmineapi', 'planeapi', 'vikunjaapi', 'kanboard', 'notionapi', 'wrikeapi', 'mondayapi', 'gitea', 'forgejo', 'onenote', 'teams', 'googlekeep', 'ticktickapi', 'azuredevopsapi', 'mslistsapi'), url: String, projectKey: String,
      token: String, username: String });
    check(mappings, [{ listId: String, statusId: Match.Optional(String), filterId: Match.Optional(String),
      projectKey: Match.Optional(String) }]);
    const board = await assertWriteAccess(this.userId, boardId);
    if (assignedOnlyCardScope(board, this.userId)) throw new Meteor.Error('not-authorized');
    const targetMapping = Object.hasOwn(boardSyncTargetPatterns, config.type);
    const taskListAliases = boardSyncTaskListAliases[config.type];
    const token = config.type === 'tasksorgcaldav' ? config.token : config.token.trim();
    if ((config.type !== 'github' && !token) || config.token.length > 16384 || config.username.length > 1024 ||
        !mappings.length || new Set(mappings.map(row => row.listId)).size !== mappings.length) {
      throw new Meteor.Error('invalid-sync-source');
    }
    if (config.type === 'trellolist' && (!config.username.trim() || /["\\\r\n]/.test(config.username + config.token))) {
      throw new Meteor.Error('invalid-sync-source');
    }
    if (config.type === 'tasksorgcaldav' && (!config.username.trim() || /[:\x00-\x1f\x7f]/.test(config.username))) {
      throw new Meteor.Error('invalid-sync-source');
    }
    if ((['deck', 'kanboard', 'confluence'].includes(config.type) && (!config.username.trim() || config.username.includes(':'))) ||
        (config.type === 'planka' && !config.username.trim())) {
      throw new Meteor.Error('invalid-sync-source');
    }
    let source;
    let normalizedMappings;
    try {
      source = normalizeSyncSource(targetMapping ? { ...config, projectKey: mappings[0].projectKey } : config);
      if (config.type === 'businessmapapi' && !businessmapOrigin(source.url)) {
        throw new Error('Enter the HTTPS address of your Businessmap account on kanbanize.com');
      }
      if (config.type === 'fizzyapi' && !/^\/[0-9]+$/.test(new URL(source.url).pathname)) {
        throw new Error('Enter the Fizzy account URL, including its numeric account path');
      }
      if (config.type === 'planeapi' && !/^[a-z0-9][a-z0-9-]{0,62}$/.test(new URL(source.url).pathname.split('/').at(-1))) {
        throw new Error('Provide a Plane API workspace URL and API key.');
      }
      if (config.type === 'teamworkapi') {
        const { protocol, hostname, pathname } = new URL(source.url);
        const loopback = ['localhost', '127.0.0.1', '[::1]'].includes(hostname);
        if (pathname !== '/' || (protocol !== 'https:' && !loopback) || /[:\x00-\x20\x7f]/.test(config.token.trim())) {
          throw new Error('Provide the Teamwork site URL and API key.');
        }
      }
      normalizedMappings = mappings.map(({ listId, statusId, filterId, projectKey }) => {
        if (targetMapping) {
          const target = (projectKey || '').trim();
          if (statusId || filterId || !validBoardSyncTarget(config.type, target)) {
            throw new Error('Enter a valid ID or path for this Sync source.');
          }
          return { listId, projectKey: config.type === 'github' || config.type === 'trellolist' ? target.toLowerCase() : target };
        }
        const { statusId: status, filterId: filter } = normalizeSyncSource({ ...source, statusId, filterId });
        if (projectKey || Boolean(status) === Boolean(filter)) throw new Error('Enter a status ID or saved filter ID for each list.');
        return status ? { listId, statusId: status } : { listId, filterId: filter };
      });
    } catch (error) {
      throw new Meteor.Error('invalid-sync-source', error.message);
    }
    const keys = normalizedMappings.map(row => targetMapping ? boardSyncTargetKey(config.type, row.projectKey) : row.filterId || row.statusId);
    if (normalizedMappings.some(row => row.filterId) && normalizedMappings.some(row => row.statusId)) {
      throw new Meteor.Error('invalid-sync-source', 'Use the same mapping type for all selected lists.');
    }
    if (config.type === 'redmineapi' && keys.some((key, index) => {
      const pattern = new RegExp(redmineOverlapPattern(key));
      return keys.slice(0, index).some(other => pattern.test(other));
    })) throw new Meteor.Error('invalid-sync-source');
    if (new Set(keys).size !== mappings.length || (boardSyncWholeOrPart.includes(config.type) &&
        keys.some(key => key.includes('/') && keys.includes(key.split('/')[0]))) ||
        (config.type === 'github' && keys.some(key => {
          const parts = key.split('/');
          return parts.length === 3 && keys.includes(parts.slice(0, 2).join('/'));
        })) || (['gitlab', 'gitea', 'forgejo'].includes(config.type) && keys.some(key => {
          const index = key.indexOf('@');
          return index !== -1 && keys.includes(key.slice(0, index));
        }))) {
      throw new Meteor.Error('invalid-sync-source');
    }
    const lists = await Lists.find({ boardId, archived: { $ne: true } }).fetchAsync();
    const eligible = new Set(lists.filter(list => !list.syncSource?.type &&
      listCan(board, list, this.userId, 'write')).map(list => list._id));
    const selected = normalizedMappings.filter(row => eligible.has(row.listId));
    const sourceUrls = boardSyncSourceUrls(source);
    const occupied = lists.filter(list => list.syncSource?.type === source.type &&
      sourceUrls.includes(list.syncSource.url));
    if (selected.some(row => occupied.some(({ syncSource }) => targetMapping
      ? (taskListAliases
        ? syncSource.projectKey === row.projectKey || taskListAliases.includes(syncSource.projectKey)
        : config.type === 'github'
          ? boardSyncTargetOverlaps(boardSyncTargetKey('github', [syncSource.projectKey, syncSource.filterId].filter(Boolean).join('/')), row.projectKey)
          : ['gitlab', 'gitea', 'forgejo'].includes(config.type)
            ? boardSyncTargetOverlaps(boardSyncTargetKey(config.type, [syncSource.projectKey, syncSource.filterId].filter(Boolean).join('@')),
              row.projectKey.toLowerCase(), '@')
          : config.type === 'redmineapi' ? new RegExp(redmineOverlapPattern(row.projectKey)).test(syncSource.projectKey)
          : boardSyncWholeOrPart.includes(config.type) ? boardSyncTargetOverlaps(boardSyncTargetKey(config.type, syncSource.projectKey), boardSyncTargetKey(config.type, row.projectKey))
          : ['deck', 'planka', 'kanbanflow'].includes(config.type)
            ? [row.projectKey, row.projectKey.split('/')[0]].includes(syncSource.projectKey)
            : boardSyncTargetKey(config.type, syncSource.projectKey) === boardSyncTargetKey(config.type, row.projectKey))
      : syncSource.projectKey === source.projectKey && (row.filterId ? !syncSource.filterId || syncSource.filterId === row.filterId
        : !syncSource.statusId || syncSource.statusId === row.statusId)))) {
      throw new Meteor.Error('invalid-sync-source');
    }
    return saveBoardSyncMappings(this, boardId, source, selected, token, config.username.trim(), false);
  },

  async listBoardSyncMilestones(boardId, type, url, token, projectKey) {
    check(boardId, String);
    check(type, Match.OneOf('github', 'gitlab', 'gitea', 'forgejo'));
    check(url, String);
    check(token, String);
    check(projectKey, String);
    const board = await assertWriteAccess(this.userId, boardId);
    if (assignedOnlyCardScope(board, this.userId)) throw new Meteor.Error('not-authorized');
    token = token.trim();
    if ((!token && type !== 'github') || token.length > 16384 || !validBoardSyncTarget(type, projectKey)) {
      throw new Meteor.Error('invalid-sync-source');
    }
    let source;
    try {
      source = normalizeSyncSource({ type, url, projectKey });
      if (source.filterId) throw new Error('Choose a project or repository.');
    } catch (error) {
      throw new Meteor.Error('invalid-sync-source', error.message);
    }
    let choices;
    try {
      await assertSyncUrlAllowed(source.url, { userId: this.userId });
      choices = await fetchSyncMilestoneChoices(source, token);
    } catch (error) {
      throw new Meteor.Error('sync-report-failed', error.message);
    }
    const currentBoard = await assertWriteAccess(this.userId, boardId);
    if (assignedOnlyCardScope(currentBoard, this.userId)) throw new Meteor.Error('not-authorized');
    return choices;
  },

  async listBoardSyncRepositories(boardId, type, url, token) {
    check(boardId, String);
    check(type, Match.OneOf('github', 'gitlab', 'gitea', 'forgejo'));
    check(url, String);
    check(token, String);
    const board = await assertWriteAccess(this.userId, boardId);
    if (assignedOnlyCardScope(board, this.userId)) throw new Meteor.Error('not-authorized');
    token = token.trim();
    if (!token || token.length > 16384) {
      throw new Meteor.Error('invalid-sync-source', 'Enter a repository access token.');
    }
    let names;
    try {
      const source = normalizeSyncSource({ type, url, projectKey: 'unused' });
      await assertSyncUrlAllowed(source.url, { userId: this.userId });
      names = await fetchSyncRepositoryChoices(source, token);
    } catch (error) {
      throw new Meteor.Error('sync-report-failed', error.message);
    }
    const currentBoard = await assertWriteAccess(this.userId, boardId);
    if (assignedOnlyCardScope(currentBoard, this.userId)) throw new Meteor.Error('not-authorized');
    const seen = new Set();
    const choices = [];
    for (const id of names) {
      if (typeof id !== 'string' || !validBoardSyncTarget(type, id)) continue;
      const key = boardSyncTargetKey(type, id);
      if (seen.has(key)) continue;
      seen.add(key);
      choices.push({ id, name: id });
      if (choices.length === 1000) break;
    }
    return choices;
  },

  async listBoardSyncPlannerBuckets(boardId, planId, token) {
    check(boardId, String);
    check(planId, String);
    check(token, String);
    const board = await assertWriteAccess(this.userId, boardId);
    if (assignedOnlyCardScope(board, this.userId)) throw new Meteor.Error('not-authorized');
    token = token.trim();
    if (!validPlannerId(planId) || !token || token.length > 4096) {
      throw new Meteor.Error('invalid-sync-source');
    }
    if (Meteor.settings?.public?.sandstorm) throw new Meteor.Error('api-import-unavailable');
    let buckets;
    try {
      buckets = await listSyncPlannerBuckets({ token }, planId, apiImportRequest);
    } catch (error) {
      throw new Meteor.Error('sync-report-failed', error.message);
    }
    const currentBoard = await assertWriteAccess(this.userId, boardId);
    if (assignedOnlyCardScope(currentBoard, this.userId)) throw new Meteor.Error('not-authorized');
    return buckets.slice(0, 1000).map(({ id, name }) => ({ id: planId + '/' + id, name: name.slice(0, 300) }));
  },

  async listBoardSyncBasecampTargets(boardId, projectId, accountUrl, token) {
    check(boardId, String);
    check(projectId, String);
    check(accountUrl, String);
    check(token, String);
    const board = await assertWriteAccess(this.userId, boardId);
    if (assignedOnlyCardScope(board, this.userId)) throw new Meteor.Error('not-authorized');
    token = token.trim();
    if (!/^[1-9]\d{0,19}$/.test(projectId) || !token || token.length > 4096) {
      throw new Meteor.Error('invalid-sync-source');
    }
    if (Meteor.settings?.public?.sandstorm) throw new Meteor.Error('api-import-unavailable');
    let targets;
    try {
      const account = basecampSyncAccount(accountUrl.trim());
      targets = await listSyncProjectTargets({ account, token }, projectId, apiImportRequest);
    } catch (error) {
      throw new Meteor.Error('sync-report-failed', error.message);
    }
    const currentBoard = await assertWriteAccess(this.userId, boardId);
    if (assignedOnlyCardScope(currentBoard, this.userId)) throw new Meteor.Error('not-authorized');
    return targets.slice(0, 1000).map(({ id, name }) => ({ id, name: name.slice(0, 300) }));
  },

  async listBoardSyncColumns(boardId, type, projectId, credentials) {
    check(boardId, String);
    check(type, Match.OneOf('mslistsapi', 'azuredevopsapi', 'youtrackapi', 'zenkit', 'focalboardapi', 'deck', 'planka', 'kanbanflow', 'ticktickapi', 'meistertaskapi', 'fizzyapi', 'businessmapapi', 'kanboard', 'planeapi', 'taiga', 'redmineapi', 'asana', 'clickupapi', 'mondayapi', 'linearapi', 'quireapi', 'wrikeapi', 'notionapi', 'teamworkapi', 'onenote', 'vikunjaapi', 'todoistapi'));
    check(projectId, String);
    check(credentials, Object);
    const board = await assertWriteAccess(this.userId, boardId);
    if (assignedOnlyCardScope(board, this.userId)) throw new Meteor.Error('not-authorized');
    if (Meteor.settings?.public?.sandstorm) throw new Meteor.Error('api-import-unavailable');
    let targets;
    try {
      const clean = cleanApiImportCredentials(type, credentials);
      if (type === 'azuredevopsapi') targets = await listSyncAzureStates(clean, projectId, apiImportRequest);
      else if (type === 'youtrackapi') targets = await listSyncYouTrackStates(clean, projectId, apiImportRequest);
      else if (type === 'zenkit') targets = await listSyncZenkitStages(clean, projectId, apiImportRequest);
      else if (type === 'mslistsapi') targets = await listSyncMsListsChoices(clean, projectId, apiImportRequest);
      else if (type === 'focalboardapi') targets = await listSyncFocalboardColumns(clean, projectId, apiImportRequest);
      else if (type === 'deck') targets = await listSyncStacks(clean, projectId, apiImportRequest);
      else if (type === 'planka') targets = await listSyncLists(clean, projectId, apiImportRequest);
      else if (type === 'ticktickapi') targets = await listSyncTickTickColumns(clean, projectId, apiImportRequest);
      else if (type === 'meistertaskapi') targets = await listSyncMeisterTaskSections(clean, projectId, apiImportRequest);
      else if (type === 'fizzyapi') targets = await listSyncFizzyColumns(clean, projectId, apiImportRequest);
      else if (type === 'businessmapapi') targets = await listSyncBusinessmapColumns(clean, projectId, apiImportRequest);
      else if (type === 'kanboard') targets = await listSyncKanboardColumns(clean, projectId, apiImportRequest);
      else if (type === 'planeapi') targets = await listSyncPlaneStates(clean, projectId, apiImportRequest);
      else if (type === 'taiga') targets = await listSyncTaigaStatuses(clean, projectId, apiImportRequest);
      else if (type === 'redmineapi') targets = await listSyncRedmineStatuses(clean, projectId, apiImportRequest);
      else if (type === 'asana') targets = await listSyncAsanaSections(clean, projectId, apiImportRequest);
      else if (type === 'clickupapi') targets = await listSyncClickUpStatuses(clean, projectId, apiImportRequest);
      else if (type === 'mondayapi') targets = await listSyncMondayGroups(clean, projectId, apiImportRequest);
      else if (type === 'linearapi') targets = await listSyncLinearStates(clean, projectId, apiImportRequest);
      else if (type === 'quireapi') targets = await listSyncQuireStatuses(clean, projectId, apiImportRequest);
      else if (type === 'wrikeapi') targets = await listSyncWrikeStatuses(clean, projectId, apiImportRequest);
      else if (type === 'notionapi') targets = await listSyncNotionStatuses(clean, projectId, apiImportRequest);
      else if (type === 'teamworkapi') targets = await listSyncTeamworkTaskLists(clean, projectId, apiImportRequest);
      else if (type === 'onenote') targets = await listSyncOneNoteSections(clean, projectId, apiImportRequest);
      else if (type === 'vikunjaapi') targets = await listSyncVikunjaBuckets(clean, projectId, apiImportRequest);
      else if (type === 'todoistapi') targets = await listSyncTodoistSections(clean, projectId, apiImportRequest);
      else targets = await listSyncColumns(clean, apiImportRequest);
    } catch (error) {
      throw new Meteor.Error('sync-report-failed', error.message);
    }
    const currentBoard = await assertWriteAccess(this.userId, boardId);
    if (assignedOnlyCardScope(currentBoard, this.userId)) throw new Meteor.Error('not-authorized');
    const seen = new Set();
    const choices = [];
    for (const target of targets) {
      const { id, name } = target || {};
      if (typeof id !== 'string' || typeof name !== 'string' || !name.trim() || !validBoardSyncTarget(type, id)) continue;
      const key = boardSyncTargetKey(type, id);
      if (seen.has(key)) continue;
      seen.add(key);
      choices.push({ id, name: name.slice(0, 300) });
      if (choices.length === 1000) break;
    }
    return choices;
  },

  async listBoardSyncStatuses(boardId, type, projectId, credentials, mode) {
    check(boardId, String);
    check(type, Match.OneOf('jira', 'openproject'));
    check(projectId, String);
    check(credentials, Object);
    check(mode, Match.Optional(Match.OneOf('status', 'filter')));
    const board = await assertWriteAccess(this.userId, boardId);
    if (assignedOnlyCardScope(board, this.userId)) throw new Meteor.Error('not-authorized');
    if (Meteor.settings?.public?.sandstorm) throw new Meteor.Error('api-import-unavailable');
    let choices;
    try {
      const clean = cleanApiImportCredentials(type, credentials);
      const providers = type === 'jira'
        ? { status: listJiraSyncStatuses, filter: listJiraSyncSavedFilters }
        : { status: listOpenProjectSyncStatuses, filter: listOpenProjectSyncSavedFilters };
      choices = await providers[mode || 'status'](clean, projectId, apiImportRequest);
    } catch (error) {
      throw new Meteor.Error('sync-report-failed', error.message);
    }
    const currentBoard = await assertWriteAccess(this.userId, boardId);
    if (assignedOnlyCardScope(currentBoard, this.userId)) throw new Meteor.Error('not-authorized');
    return choices.slice(0, 1000).map(({ id, name }) => ({ id, name: name.slice(0, 300) }));
  },

  async syncRecoveryReport(query) {
    check(query, { search: String, status: String, page: Number });
    const assertAdmin = async () => {
      const user = this.userId && await Meteor.users.findOneAsync(this.userId, { fields: { isAdmin: 1 } });
      if (!user?.isAdmin) throw new Meteor.Error('not-authorized');
    };
    await assertAdmin();
    const result = await syncRunReportPage(ListSyncRunReports.rawCollection(), query);
    await assertAdmin();
    return result;
  },

  async listSyncRunReports(listId) {
    check(listId, String);
    const list = await Lists.findOneAsync(listId);
    if (!list) throw new Meteor.Error('list-not-found', 'List not found.');
    const access = async () => {
      const current = await Lists.findOneAsync({ _id: listId, boardId: list.boardId });
      if (!current || JSON.stringify(reportScope(current)) !== JSON.stringify(reportScope(list))) {
        throw new Meteor.Error('list-changed', 'The list changed.');
      }
      const board = await assertListWriteAccess(this.userId, current);
      if (assignedOnlyCardScope(board, this.userId)) {
        throw new Meteor.Error('not-authorized', 'Full-list write access is required.');
      }
    };
    await access();
    const reports = await ListSyncRunReports.find({ ...reportScope(list), target: { $exists: false },
      ...recentSyncRunSelector() }, {
      sort: { startedAt: -1, _id: -1 }, limit: 20,
      fields: { startedAt: 1, finishedAt: 1, status: 1, created: 1,
        updated: 1, archived: 1, timeEntriesUpdated: 1, attachmentFailures: 1, attachmentDeferred: 1, coverage: 1 },
    }).fetchAsync();
    await access();
    return reports;
  },

  async getScopedSyncSettings(type, id) {
    check(type, Match.OneOf('card', 'swimlane'));
    check(id, String);
    const lists = await scopedSettingsLists(this.userId, type, id);
    return Promise.all(lists.map(async ({ list, sources }) => {
      const current = await readScopedSyncSettings(list, type, id);
      const board = await assertListWriteAccess(this.userId, list);
      const canSetCredential = board.hasAdmin(this.userId) && !Meteor.settings?.public?.sandstorm;
      const listKey = configuredSyncSourceKey(list.syncSource);
      const definitions = sources.some(([key]) => key !== listKey)
        ? await CustomFields.find({ boardIds: list.boardId }).fetchAsync() : [];
      const choices = [
        { key: '', label: listKey ? `${list.syncSource.url} · ${list.syncSource.projectKey}` : null,
          ...scopedSourcePolicy(list.syncSource) },
        ...sources.filter(([key]) => key !== listKey).map(([key, source]) => ({
          key, label: `${listSyncProvider(source.type)?.name || source.type} · ${source.url} · ${source.projectKey}`,
          ...scopedSourcePolicy(list.syncSource, source, definitions),
        })),
      ];
      const sourceKey = current?.sourceKey || '';
      const policy = choices.find(choice => choice.key === sourceKey) ||
        { ...scopedSourcePolicy(), key: sourceKey };
      return { canSetCredential, ...(canSetCredential ? {
        hasScopedCredential: !!current?.credential && current.credential.sourceKey === (sourceKey || listKey),
        sourceChoices: choices.length > 1 ? choices.map(choice => ({ ...choice, selected: choice.key === sourceKey })) : [],
        sourceKey,
      } : {}),
        estimateSettings: current?.estimateSettings || {},
        ...(canSetCredential && current?.jiraServicePublicCommentsSince ? { jiraServicePublicComments: true } : {}),
        ...(canSetCredential && current?.googleTaskWriteBack?.completionSince ? { googleTasksCompletionWriteBack: true } : {}),
        ...(canSetCredential && current?.msTodoCompletionSince ? { msTodoCompletionWriteBack: true } : {}),
        ...(canSetCredential && current?.trelloCompletionSince ? { trelloArchiveWriteBack: true } : {}),
        ...(canSetCredential && current?.gitlabCompletionSince ? { gitlabArchiveWriteBack: true } : {}),
        ...(canSetCredential && current?.todoistStateSince ? { todoistOccurrenceWriteBack: true } : {}),
        ...(canSetCredential && current?.todoistCompletionSince ? { todoistCompletionWriteBack: true } : {}),
        ...(canSetCredential && current?.openProjectTimeSettings?.activityId
          ? { openProjectTimeActivityId: current.openProjectTimeSettings.activityId } : {}),
        listId: list._id, title: list.title, key: scopedSyncSettingsKey(list, type, id),
        version: current?.version || null, availableFields: policy.fields,
        fields: current ? policy.fields.filter(field => current.fields.includes(field)) : policy.fields,
        canWriteBack: policy.canWriteBack && (canSetCredential || policy.usesListPolicy || current?.writeBack === true),
        writeBack: policy.canWriteBack && (sourceKey ? current?.writeBack === true : current?.writeBack !== false),
        canArchive: policy.canArchive && (canSetCredential || policy.usesListPolicy || current?.archiveCards === true),
        archiveCards: policy.canArchive && (current?.archiveCards ?? !sourceKey),
      };
    }));
  },

  async setScopedSyncSettings(type, id, listId, settings) {
    check(type, Match.OneOf('card', 'swimlane'));
    check(id, String);
    check(listId, String);
    check(settings, { key: String, version: Match.OneOf(String, null), fields: [String], archiveCards: Boolean,
      writeBack: Match.Optional(Boolean), token: Match.Optional(Match.OneOf(String, null)),
      username: Match.Optional(String), sourceKey: Match.Optional(String),
      estimateCustomFieldId: Match.Optional(String), openProjectTimeActivityId: Match.Optional(String),
      todoistOccurrenceWriteBack: Match.Optional(Boolean), todoistCompletionWriteBack: Match.Optional(Boolean),
      jiraServicePublicComments: Match.Optional(Boolean), googleTasksCompletionWriteBack: Match.Optional(Boolean),
      msTodoCompletionWriteBack: Match.Optional(Boolean), trelloArchiveWriteBack: Match.Optional(Boolean),
      gitlabArchiveWriteBack: Match.Optional(Boolean),
      estimateSourceField: Match.Optional(Match.OneOf('weight', 'time_estimate')) });
    const readList = async () => (await scopedSettingsLists(this.userId, type, id)).find(({ list }) => list._id === listId);
    if (!await readList()) throw new Meteor.Error('not-authorized');
    return withListSyncLease(listId, async ({ assertCurrent }) => {
      const target = await readList();
      if (!target) throw new Meteor.Error('not-authorized');
      const { list, sources } = target;
      const key = scopedSyncSettingsKey(list, type, id);
      const current = await readScopedSyncSettings(list, type, id);
      const nextSourceKey = settings.sourceKey === undefined ? current?.sourceKey : settings.sourceKey || undefined;
      const changingSource = nextSourceKey !== current?.sourceKey;
      const alternate = nextSourceKey && sources.find(([key]) => key === nextSourceKey)?.[1];
      const listKey = configuredSyncSourceKey(list.syncSource);
      if (nextSourceKey && (!alternate || nextSourceKey === listKey)) {
        throw new Meteor.Error('invalid-sync-source', 'Choose the server and project of a linked card.');
      }
      const definitions = alternate ? await CustomFields.find({ boardIds: list.boardId }).fetchAsync() : [];
      const policy = scopedSourcePolicy(list.syncSource, alternate || undefined, definitions);
      const { fields } = policy;
      if (settings.key !== key || settings.version !== (current?.version || null) ||
          settings.fields.length > fields.length || settings.fields.some(field => !fields.includes(field)) ||
          (settings.archiveCards && !policy.canArchive) || (settings.writeBack && !policy.canWriteBack)) {
        throw new Meteor.Error('sync-settings-changed', 'Sync settings changed. Reopen this menu and try again.');
      }
      if (!alternate && !listKey && settings.token) {
        throw new Meteor.Error('invalid-sync-source', 'Choose the server and project of a linked card.');
      }
      let credential;
      const changingIndependentWrites = alternate && !policy.usesListPolicy &&
        ((settings.writeBack && !current?.writeBack) || (settings.archiveCards && !current?.archiveCards));
      const previousTime = changingSource ? undefined : current?.openProjectTimeSettings;
      const activity = settings.openProjectTimeActivityId?.trim();
      const activityId = activity === undefined ? previousTime?.activityId : activity ? Number(activity) : undefined;
      const changingActivity = settings.openProjectTimeActivityId !== undefined && activityId !== previousTime?.activityId;
      if (activity && (!policy.openProjectTimeActivity || !/^[1-9]\d{0,15}$/.test(activity) || !Number.isSafeInteger(activityId))) {
        throw new Meteor.Error('invalid-sync-source', 'Enter a valid OpenProject time entry activity ID.');
      }
      const previousPublicComments = !changingSource && current?.jiraServicePublicCommentsSince instanceof Date;
      if (settings.jiraServicePublicComments && (!policy.jiraServicePublicComments || !settings.fields.includes('comments'))) {
        throw new Meteor.Error('invalid-sync-source', 'Choose Comments on an independent Jira source.');
      }
      const publicComments = settings.jiraServicePublicComments ?? previousPublicComments;
      const previousGoogleCompletion = !changingSource && current?.googleTaskWriteBack?.completionSince instanceof Date;
      if (settings.googleTasksCompletionWriteBack && !policy.googleTasksCompletionWriteBack) {
        throw new Meteor.Error('invalid-sync-source', 'Choose an independent Google Tasks source.');
      }
      const googleCompletion = settings.googleTasksCompletionWriteBack ?? previousGoogleCompletion;
      const previousMsTodoCompletion = !changingSource && current?.msTodoCompletionSince instanceof Date;
      if (settings.msTodoCompletionWriteBack && !policy.msTodoCompletionWriteBack) {
        throw new Meteor.Error('invalid-sync-source', 'Choose an independent Microsoft To Do source.');
      }
      const msTodoCompletion = settings.msTodoCompletionWriteBack ?? previousMsTodoCompletion;
      const previousTrelloArchive = !changingSource && current?.trelloCompletionSince instanceof Date;
      if (settings.trelloArchiveWriteBack && !policy.trelloArchiveWriteBack) {
        throw new Meteor.Error('invalid-sync-source', 'Choose an independent Trello source.');
      }
      const trelloArchive = settings.trelloArchiveWriteBack ?? previousTrelloArchive;
      const previousGitlabArchive = !changingSource && current?.gitlabCompletionSince instanceof Date;
      if (settings.gitlabArchiveWriteBack && !policy.gitlabArchiveWriteBack) {
        throw new Meteor.Error('invalid-sync-source', 'Choose an independent GitLab source.');
      }
      const gitlabArchive = settings.gitlabArchiveWriteBack ?? previousGitlabArchive;
      const previousOccurrenceWriteBack = !changingSource && Boolean(current?.todoistStateSince);
      const previousCompletionWriteBack = !changingSource && Boolean(current?.todoistCompletionSince);
      if ((settings.todoistOccurrenceWriteBack || settings.todoistCompletionWriteBack) && !policy.todoistOccurrenceWriteBack) {
        throw new Meteor.Error('invalid-sync-source', 'Choose an independent Todoist source.');
      }
      const occurrenceWriteBack = settings.todoistOccurrenceWriteBack ?? previousOccurrenceWriteBack;
      const completionWriteBack = settings.todoistCompletionWriteBack ?? previousCompletionWriteBack;
      if (settings.token !== undefined || changingSource || changingIndependentWrites || changingActivity ||
          publicComments !== previousPublicComments || occurrenceWriteBack !== previousOccurrenceWriteBack ||
          completionWriteBack !== previousCompletionWriteBack || googleCompletion !== previousGoogleCompletion ||
          msTodoCompletion !== previousMsTodoCompletion || trelloArchive !== previousTrelloArchive ||
          gitlabArchive !== previousGitlabArchive) {
        const board = await assertListWriteAccess(this.userId, list);
        if (!board.hasAdmin(this.userId) || Meteor.settings?.public?.sandstorm) throw new Meteor.Error('not-authorized');
        if (changingSource && alternate) {
          if (!settings.token) throw new Meteor.Error('invalid-sync-source', 'Enter a credential for this server and project.');
          try { await assertSyncUrlAllowed(alternate.url, { userId: this.userId }); } catch (error) {
            throw new Meteor.Error('invalid-sync-source', error.message);
          }
        }
        if (settings.token === null || (changingSource && settings.token === undefined)) {
          credential = null;
        } else if (settings.token !== undefined) {
          if (!settings.token.trim() || settings.token.length > 16384 || (settings.username?.length || 0) > 1024) {
            throw new Meteor.Error('invalid-sync-source', 'Enter a valid Sync credential.');
          }
          const inheritedCredential = !alternate && await readSyncCredential(ListSyncCredentials, list);
          credential = { token: settings.token, username: settings.username ||
            (!changingSource && current?.credential?.username) || inheritedCredential?.username || '',
            sourceKey: nextSourceKey || listKey };
        }
      }
      const writeBack = policy.canWriteBack
        ? settings.writeBack ?? (changingSource && alternate ? false : undefined) : undefined;
      const writeBackSince = alternate && (writeBack ?? current?.writeBack)
        ? (!changingSource && current?.writeBackSince) || new Date() : null;
      const selectedFields = fields.filter(field => settings.fields.includes(field));
      const openProjectTimeSettings = policy.openProjectTimeActivity && activityId &&
        writeBackSince && selectedFields.includes('timeEntries') ? {
          activityId,
          since: previousTime?.activityId === activityId && previousTime.since ? previousTime.since : new Date(),
        } : {};
      const jiraServicePublicCommentsSince = policy.jiraServicePublicComments && publicComments &&
        writeBackSince && selectedFields.includes('comments')
        ? (previousPublicComments && current.jiraServicePublicCommentsSince) || new Date() : null;
      const labelWriteBack = Object.fromEntries([...scopedLabelWriteBackFields].map(([provider, field]) => [
        field, alternate?.type === provider && writeBackSince && selectedFields.includes('labels')
          ? (!changingSource && current?.[field]) || new Date() : null,
      ]));
      const googleTaskWriteBack = alternate?.type === 'googletasks' && writeBackSince ? {
        ...(googleCompletion ? {
          completionSince: (previousGoogleCompletion && current.googleTaskWriteBack.completionSince) || new Date(),
        } : {}),
        ...(selectedFields.includes('subtasks') ? {
          parentSince: (!changingSource && current?.googleTaskWriteBack?.parentSince) || new Date(),
        } : {}),
        ...(selectedFields.includes('taskOrder') ? {
          orderSince: (!changingSource && current?.googleTaskWriteBack?.orderSince) || new Date(),
        } : {}),
      } : {};
      const msTodoCompletionSince = policy.msTodoCompletionWriteBack && msTodoCompletion && writeBackSince
        ? (previousMsTodoCompletion && current.msTodoCompletionSince) || new Date() : null;
      const trelloCompletionSince = policy.trelloArchiveWriteBack && trelloArchive && writeBackSince
        ? (previousTrelloArchive && current.trelloCompletionSince) || new Date() : null;
      const gitlabCompletionSince = policy.gitlabArchiveWriteBack && gitlabArchive && writeBackSince
        ? (previousGitlabArchive && current.gitlabCompletionSince) || new Date() : null;
      const todoistStateSince = policy.todoistOccurrenceWriteBack && occurrenceWriteBack && writeBackSince
        ? (previousOccurrenceWriteBack && current.todoistStateSince) || new Date() : null;
      const todoistCompletionSince = policy.todoistCompletionWriteBack && completionWriteBack && writeBackSince
        ? (previousCompletionWriteBack && current.todoistCompletionSince) || new Date() : null;
      let estimateSettings = {};
      let mappings = {};
      if (alternate) {
        const previousEstimate = changingSource ? {} : current?.estimateSettings || {};
        const estimateCustomFieldId = settings.estimateCustomFieldId ?? previousEstimate.estimateCustomFieldId;
        const estimateSourceField = settings.estimateSourceField ?? previousEstimate.estimateSourceField;
        const config = { ...alternate, fields: selectedFields, writeBack, estimateCustomFieldId, estimateSourceField };
        try {
          const definition = definitions.find(field => field._id === estimateCustomFieldId && !field.adminOnly);
          const estimate = syncEstimateMapping(config, definition);
          if (estimate) estimateSettings = { estimateCustomFieldId: estimate.localFieldId,
            estimateMappingIdentity: estimate.identity,
            ...(estimate.provider === 'gitlab' ? { estimateSourceField: estimate.estimateFieldId } : {}) };
          mappings = syncTimeMappings(config, definitions, estimate);
        } catch (error) {
          throw new Meteor.Error('invalid-sync-source', error.message);
        }
      }
      await assertCurrent();
      return writeScopedSyncSettings(key, {
        fields: selectedFields, archiveCards: settings.archiveCards, timeMappingIdentities: timeMappingIdentities(mappings), estimateSettings,
        writeBack, writeBackSince, credential, openProjectTimeSettings, labelWriteBack, googleTaskWriteBack, todoistStateSince, todoistCompletionSince,
        jiraServicePublicCommentsSince, msTodoCompletionSince, trelloCompletionSince, gitlabCompletionSince,
        sourceKey: changingSource ? nextSourceKey || null : undefined,
      });
    });
  },

  async scopedSyncRunReports(type, id) {
    check(type, Match.OneOf('card', 'swimlane'));
    check(id, String);
    if (!this.userId) throw new Meteor.Error('not-authorized');
    const collection = type === 'card' ? Cards : Swimlanes;
    const targetSelector = { _id: id, ...(type === 'card' ? { deletedAt: null } : {}) };
    const target = await collection.findOneAsync(targetSelector, { fields: { boardId: 1 } });
    if (!target) throw new Meteor.Error('not-authorized');
    const authorize = async () => {
      const board = await assertWriteAccess(this.userId, target.boardId);
      if (assignedOnlyCardScope(board, this.userId) ||
          !await collection.findOneAsync({ ...targetSelector, boardId: target.boardId }, { fields: { _id: 1 } })) {
        throw new Meteor.Error('not-authorized');
      }
      return board;
    };
    const board = await authorize();
    const lists = await Lists.find({ boardId: target.boardId }, {
      fields: { boardId: 1, title: 1, roleExceptions: 1, syncCredentialIncarnation: 1 },
    }).fetchAsync();
    const allowed = new Map(lists.filter(list => listCan(board, list, this.userId, 'write'))
      .map(list => [list._id, list]));
    if (!allowed.size) return [];
    const reports = await ListSyncRunReports.find({ boardId: target.boardId, 'target.type': type,
      'target.id': id, ...recentSyncRunSelector(), $or: [...allowed.values()].map(list => ({
        listId: list._id, incarnation: reportScope(list).incarnation,
      })) }, { sort: { startedAt: -1, _id: -1 }, limit: 20,
      fields: { listId: 1, startedAt: 1, status: 1, updated: 1, archived: 1, attachmentFailures: 1, attachmentDeferred: 1 },
    }).fetchAsync();
    await authorize();
    for (const listId of new Set(reports.map(report => report.listId))) {
      const current = await Lists.findOneAsync({ _id: listId, boardId: target.boardId });
      if (!current || reportScope(current).incarnation !== reportScope(allowed.get(listId)).incarnation ||
          await assertConflictAccess(this.userId, current)) throw new Meteor.Error('not-authorized');
    }
    return reports.map(({ listId, ...report }) => ({ ...report, listTitle: allowed.get(listId).title }));
  },

  async browseOpenProjectCardTimeEntries(cardId) {
    check(cardId, String);
    return readOpenProjectCardEntries(this.userId, cardId);
  },

  async exportOpenProjectCardTimeEntries(cardId) {
    check(cardId, String);
    await assertExportEnabled('export:openproject-time-entries');
    const entries = await readOpenProjectCardEntries(this.userId, cardId);
    await assertExportEnabled('export:openproject-time-entries');
    return csvLine(['ID', 'Date', 'Hours', 'Author', 'Note']) +
      entries.map(entry => csvLine([entry.id, entry.date, entry.hours, entry.author, entry.note])).join('');
  },

  async canRunScopedSync(type, id) {
    check(type, Match.OneOf('card', 'swimlane'));
    check(id, String);
    if (type === 'swimlane') {
      const { targets } = await readSwimlaneSyncTargets(this.userId, id);
      return targets.length > 0;
    }
    await readCardSyncTarget(this.userId, id);
    return true;
  },

  async previewCardListSync(cardId) {
    return runCardListSync(this.userId, cardId, true);
  },

  async syncCardNow(cardId) {
    return runCardListSync(this.userId, cardId, false);
  },

  async previewSwimlaneListSync(swimlaneId) {
    return runSwimlaneListSync(this.userId, swimlaneId, true);
  },

  async syncSwimlaneNow(swimlaneId) {
    return runSwimlaneListSync(this.userId, swimlaneId, false);
  },

  async previewListSync(listId) {
    check(listId, String);
    const list = await Lists.findOneAsync(listId);
    if (!list) throw new Meteor.Error('list-not-found', 'List not found.');
    await assertListWriteAccess(this.userId, list);
    return syncOneList(list, { dryRun: true,
      assertConflictAccess: () => assertConflictAccess(this.userId, list) });
  },

  async resolveScopedSyncConflict(type, id, listId, resolution) {
    check(type, Match.OneOf('card', 'swimlane'));
    check(id, String);
    check(listId, String);
    check(resolution, { cardId: String, field: Match.OneOf(...SCOPED_SYNC_CONFLICT_FIELDS, openProjectCustomConflictField),
      choice: Match.OneOf('local', 'source'), fingerprint: String });
    if (!/^[a-f0-9]{64}$/.test(resolution.fingerprint)) throw new Meteor.Error('invalid-sync-conflict');
    if (type === 'card') {
      const { list, card, authorize } = await readCardSyncTarget(this.userId, id);
      if (list._id !== listId || card._id !== resolution.cardId) throw new Meteor.Error('not-authorized');
      return syncOneList(list, { resolution, assertConflictAccess: authorize,
        targetCard: { cardId: id, externalId: card.syncExternalId, sourceKey: card.syncSourceKey } });
    }
    const { targets, authorize } = await readSwimlaneSyncTargets(this.userId, id);
    const target = targets.find(({ list }) => list._id === listId);
    if (!target) throw new Meteor.Error('not-authorized');
    return syncOneList(target.list, { resolution, assertConflictAccess: () => authorize(target.list),
      targetSwimlane: { swimlaneId: id, sourceKey: target.sourceKey } });
  },

  async resolveListSyncConflict(listId, resolution) {
    check(listId, String);
    check(resolution, { cardId: String, field: Match.OneOf(...SCOPED_SYNC_CONFLICT_FIELDS, 'syncExternalId', 'archive', 'creation',
      openProjectCustomConflictField),
      choice: Match.OneOf('local', 'source', 'detach', 'replace'), fingerprint: String });
    if (!/^[a-f0-9]{64}$/.test(resolution.fingerprint)) throw new Meteor.Error('invalid-sync-conflict');
    const list = await Lists.findOneAsync(listId);
    if (!list) throw new Meteor.Error('list-not-found', 'List not found.');
    await assertConflictAccess(this.userId, list);
    return syncOneList(list, { resolution, assertConflictAccess: () => assertConflictAccess(this.userId, list) });
  },
};

Meteor.methods(listSyncMethods);

DDPRateLimiter.addRule({ type: 'method', name: name => ['listSyncRunReports', 'scopedSyncRunReports'].includes(name),
  connectionId: () => true }, 10, 10000);

DDPRateLimiter.addRule({ type: 'method', name: 'canRunScopedSync',
  connectionId: () => true }, 30, 10000);

DDPRateLimiter.addRule({ type: 'method', name: 'syncRecoveryReport',
  connectionId: () => true }, 10, 10000);

DDPRateLimiter.addRule({ type: 'method', name: name => ['listBoardSyncRepositories', 'listBoardSyncMilestones', 'listBoardSyncPlannerBuckets', 'listBoardSyncBasecampTargets', 'listBoardSyncColumns', 'listBoardSyncStatuses'].includes(name),
  userId: id => Boolean(id) }, 3, 30000);

DDPRateLimiter.addRule({ type: 'method', name: 'listSyncImportProjects',
  connectionId: () => true }, 10, 60000);

DDPRateLimiter.addRule({ type: 'method', name: name => ['exportOpenProjectCardTimeEntries', 'browseOpenProjectCardTimeEntries'].includes(name),
  connectionId: () => true }, 3, 10000);

DDPRateLimiter.addRule({ type: 'method', name: name => ['configureBoardSync', 'configureImportedBoardSync', 'syncBoardListsNow'].includes(name),
  userId: id => Boolean(id) }, 2, 60000);
