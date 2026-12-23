import { fieldReadContext } from '/server/lib/adminFieldReadContext';
import { jiraDescriptionWithoutLinks, jiraRemoteLinkRecords } from '/models/lib/jiraRemoteLinks';
import { planOpenProjectLabelWriteBack, planOpenProjectObservedVersionWriteBack, planOpenProjectCategoryLabelWriteBack, planOpenProjectSingleLabelWriteBack } from '/models/lib/openProjectVersions';
import '/server/notifications/storedRulePlans';
import '/server/notifications/storedWebhooks';
import '/server/notifications/storedDelivery';
import { assertNoPendingListSyncOperation } from '/server/lib/listSyncOperations';
import { currentSyncActor, durableSyncDecision, runDurableListSync, replayStoredListSync } from '/server/lib/listSyncApplication';
// List sync (docs/Features/Board-Sidebar/Board-Settings/Import-Export/Sync.md, Priority 1 of the
// import/export/sync audit): periodic job that keeps a WeKan list up to date
// from an external tracker (Jira first, end to end; the same mechanism also
// covers GitHub/GitLab/Gitea/Forgejo since their fetchers+parsers already
// exist). Reuses:
//   - the quave:synced-cron scheduling infrastructure server/scheduledRules.js
//     and server/checklistResetSchedule.js already register jobs on
//     (SyncedCron), rather than a separate Meteor.setInterval;
//   - the EXISTING parsers in models/lib/externalParsers.js (parseJira,
//     parseGithub, parseGitlab, parseGitea) - server/lib/listSyncFetch.js only
//     fetches the same raw JSON shape those parsers already consume for
//     one-time import, so there is no second parsing implementation;
//   - normal card update hooks for archives: a disappeared external item
//     is archived conditionally, without recursively archiving local subtasks.
import { Meteor } from 'meteor/meteor';
import { DDP } from 'meteor/ddp';
import { allowIsBoardMemberWithWriteAccess } from '/server/lib/utils';
const { assignedOnlyCardScope, isAssignedOnlyMember } = require('/models/lib/boardCardScope');
const { verifiedMemberIds, assigneeEmailSnapshots, singleAssignee, planSyncMembers } = require('/models/lib/notionSyncMembers');
const { withScheduledSyncActor } = require('/server/lib/scheduledSyncActor');
const { listCan } = require('/models/lib/listPermissions');
import Lists from '/models/lists';
import Cards from '/models/cards';
import Attachments from '/models/attachments';
import CardComments from '/models/cardComments';
import Boards from '/models/boards';
import CustomFields from '/models/customFields';
import { openProjectChoiceResource, matchingOpenProjectHierarchyFields, mergeOpenProjectHierarchyChoices, previewOpenProjectHierarchySelections, syncOpenProjectHierarchySelections, inspectOpenProjectCustomConflicts, resolveOpenProjectCustomField } from '/server/lib/openProjectHierarchyChoices';
const { syncEstimateMapping, addSyncEstimates, cardSyncEstimate } = require('/models/lib/listSyncEstimate');
const { MAPPED_FIELDS, syncTimeFieldSelector, syncTimeMappings, timeMappingIdentities, addSyncTimeEstimates, cardSyncTimes, syncTimeBaseline, syncValueChanges } = require('/models/lib/listSyncTimeEstimates');
import ListSyncCredentials from '/models/listSyncCredentials';
import { EXTERNAL_PARSERS, openProjectTimeEntriesByPackage, SYNC_CAPABLE_SOURCES } from '/models/lib/externalParsers';
import { planListSyncReconcile, validateListSyncTasks } from '/models/lib/listSyncReconcile';
import { readNotionBodyCheckpoint, writeNotionBodyCheckpoint, readNotionRollupCheckpoint, writeNotionRollupCheckpoint } from '/server/lib/notionBodyCheckpoints';
import { validateImportSourceShape } from '/models/lib/importSourceShape';
import { plankaMemberSnapshots } from '/models/lib/plankaApiFormat';
import { LIST_SYNC_FETCHERS, recordSyncUrlBlocked, isJiraCloud } from '/server/lib/listSyncFetch';
import { SyncedCron } from '/server/cron/syncedCron';
import { withListSyncLease } from '/server/lib/listSyncLease';
import { syncMappedListMoves, withMappedProjectSyncLease } from '/server/lib/listSyncMappedMoves';
import { applyScopedSyncSettings, readScopedSyncSettings } from '/server/lib/scopedSyncSettings';
import { ensureIndex } from '/server/lib/mongoStartup';
import ListSyncTargets from '/server/lib/listSyncTargets';
import ListSyncRunReports from '/server/lib/listSyncRunReports';
const { withSyncRunReport } = require('/server/lib/syncRunReport');
const { canApplyScopedSync, planSyncTextMerge, syncTextSelector, selectSyncTextFields, setSyncDescriptionBaseline } = require('/models/lib/listSyncTextMerge');
const { syncSourceKey, normalizeSyncSource, mappedListSourceKeyPattern, syncDetailSourceKey, projectMappingId } = require('/models/lib/listSyncSourceIdentity');
const { syncPlanningFields, sourcePlanning, resolvePlanningRecords, planningRecords, sourceProjectPlanning, localPlanning,
  planCardPlanning, planJiraCatalogSprintEdits } = require('/models/lib/listSyncPlanning');
import { planningUnavailable, readBoardPlanningRecords, createPlanningRecords, recordPlanningHistory } from '/server/lib/listSyncPlanning';
const { readSyncCredential, sweepSyncCredentials } = require('/server/lib/listSyncConfiguration');
const { describeSyncConflict, planSyncConflictResolution, SCOPED_SYNC_CONFLICT_FIELDS } = require('/server/lib/listSyncConflict');
const { readSyncTarget, replaceSyncTarget, describeCreationConflict } = require('/server/lib/listSyncTarget');
const { syncCoverage, prepareSyncWrites, describeSyncPreview, sameOpenProjectTimeEntries, previewIssueLabels, previewMirroredComments } = require('/server/lib/listSyncPreview');
const { MIRRORED_COMMENT_IDS } = require('/models/lib/listSyncIssueDetails');
const { describeSyncSourceCoverage } = require('/server/lib/listSyncSourceCoverage');
const { listSyncProvider, LABEL_SYNC_SOURCES, COMMENT_SYNC_SOURCES, DEPENDENCY_SYNC_SOURCES, SUBTASK_SYNC_SOURCES, todoistDiscussionId, ISSUE_CALENDAR_DATE_SOURCES, CALENDAR_START_DATE_SOURCES, START_DATE_SYNC_SOURCES, CALENDAR_DUE_DATE_SOURCES, DUE_DATE_SYNC_SOURCES } = require('/models/lib/apiSyncSources');
import { syncSubtasks } from '/server/lib/listSyncSubtasks';
import { syncDependencies } from '/server/lib/listSyncDependencies';
import { jiraSyncVoterMembers } from '/models/lib/jiraSyncVoterMembers';
import { syncIssueDetails } from '/server/lib/listSyncIssueDetails';
import { sourceChecklistSync } from '/server/lib/listSyncChecklists';
import { syncGoogleTaskOrder } from '/server/lib/listSyncGoogleTaskOrder';
const { SCOPED_ARCHIVE_SOURCES, pendingScopedTaskArchive } = require('/models/lib/scopedTaskArchive');
import { confirmedTodoistSectionCompletions } from '/models/lib/apiImport/todoistapi';
import { apiImportRequest } from '/server/lib/apiImportRequest';
import { syncTodoistOccurrences } from '/server/lib/listSyncTodoistOccurrences';
import { writeBackToBasecamp, writeBackToGitlab, writeBackToTodoist, writeBackToGoogleTasks, writeBackToMicrosoftToDo, writeBackToTrello, writeBackToVikunja, writeBackToTeamwork, writeBackToMeisterTask, writeBackToMicrosoftLists, writeBackToPlanner, writeBackToKanboard, writeBackToOpenProject, writeBackToJira, writeBackToPlanka } from '/server/lib/listSyncWriteBack';
// Empty/whitespace source text is a real comparison baseline. Keep schema
// validation and hooks, but do not clean these values into missing/trimmed data.
const SYNC_TEXT_WRITE_OPTIONS = { removeEmptyStrings: false, trimStrings: false };

// Sync one list. Exported for the unit test and for a manual "sync now" call;
// the cron job below just calls this for every eligible list.
export async function syncOneList(list, options = {}) {
  try {
    return await withListSyncLease(list._id, async lease => {
      const current = await Lists.findOneAsync({ _id: list._id, boardId: list.boardId });
      if (!current) return { skipped: true, reason: 'list moved or deleted' };
      const run = (runOptions, heldLease) => withMappedProjectSyncLease(current, runOptions, heldLease,
        guardedLease => reconcileList(current, runOptions, guardedLease));
      if (options.scheduled) {
        return withScheduledSyncActor({ list: current,
          credential: await readSyncCredential(ListSyncCredentials, current),
          findUser: id => Meteor.users.findOneAsync(id, { fields: { loginDisabled: 1 } }),
          findBoard: id => Boards.findOneAsync(id),
          findList: ({ _id, boardId }) => Lists.findOneAsync({ _id, boardId }),
          canWrite: (userId, board, currentList) => allowIsBoardMemberWithWriteAccess(userId, board) &&
            listCan(board, currentList, userId, 'write'),
          assignedScope: assignedOnlyCardScope,
          withActor: (userId, fn) => DDP._CurrentMethodInvocation.withValue({ userId, isSimulation: false }, fn),
          run: assertCurrent => run({ ...options, scheduled: true }, { assertCurrent }),
          assertCurrent: lease.assertCurrent,
        });
      }
      if (!options.dryRun && !options.resolution && (options.targetCard || options.targetSwimlane)) {
        if (!options.assertConflictAccess || await options.assertConflictAccess()) throw new Meteor.Error('not-authorized');
        const target = options.targetCard ? { type: 'card', id: options.targetCard.cardId }
          : { type: 'swimlane', id: options.targetSwimlane.swimlaneId };
        await lease.assertCurrent();
        return withSyncRunReport(ListSyncRunReports.rawCollection(), current,
          () => run(options, lease), { target });
      }
      return run(options, lease);
    });
  } catch (error) {
    if (['sync-actor-required', 'sync-actor-denied'].includes(error.code)) {
      await Lists.updateAsync({ _id: list._id, boardId: list.boardId, syncSource: list.syncSource,
        syncRevision: list.syncRevision === undefined ? { $exists: false } : list.syncRevision,
        syncCredentialIncarnation: list.syncCredentialIncarnation === undefined ? { $exists: false } : list.syncCredentialIncarnation,
      }, { $set: { 'syncSource.lastSyncError': error.message } });
      return { error: error.message };
    }
    if (error.code === 'sync-estimate-invalid' || error.code === 'sync-planning-invalid') return { error: error.message };
    if (error.error === 'sync-busy' || error.error === 'sync-lease-lost') {
      return { error: error.reason };
    }
    throw error;
  }
}

async function readSyncPeople(boardId, memberField) {
  const board = await Boards.findOneAsync(boardId);
  const members = board?.members || [];
  const memberIds = members.filter(member => member?.isActive === true &&
    (memberField !== 'watchers' || !isAssignedOnlyMember(board, member.userId))).map(member => member.userId);
  const users = await Meteor.users.find({ _id: { $in: memberIds } }, { fields: { emails: 1 } }).fetchAsync();
  return { members, membersByEmail: verifiedMemberIds(users) };
}

const REPOSITORY_MEMBER_SYNC = ['Repository', 'repositoryPeopleUpdated', 'repositorySyncedMemberIds'];
const MEMBER_SYNC_DETAILS = {
  notionapi: ['Notion', 'notionPeopleUpdated', 'notionSyncedMemberIds'],
  teamworkapi: ['Teamwork', 'teamworkPeopleUpdated', 'teamworkSyncedMemberIds'],
  asana: ['Asana', 'asanaPeopleUpdated', 'asanaSyncedMemberIds'],
  clickupapi: ['ClickUp', 'clickupPeopleUpdated', 'clickupSyncedMemberIds'],
  linearapi: ['Linear', 'linearPeopleUpdated', 'linearSyncedMemberIds'],
  planka: ['Planka', 'plankaPeopleUpdated', 'plankaSyncedMemberIds'],
  wrikeapi: ['Wrike', 'wrikePeopleUpdated', 'wrikeSyncedMemberIds'],
  mondayapi: ['monday.com', 'mondayPeopleUpdated', 'mondaySyncedMemberIds'],
  taiga: ['Taiga', 'taigaPeopleUpdated', 'taigaSyncedMemberIds'],
  kanboard: ['Kanboard', 'kanboardPeopleUpdated', 'kanboardSyncedMemberIds'],
  fizzyapi: ['Fizzy', 'fizzyPeopleUpdated', 'fizzySyncedMemberIds'],
  plannerapi: ['Microsoft Planner', 'plannerPeopleUpdated', 'plannerSyncedMemberIds'],
  businessmapapi: ['Businessmap', 'businessmapPeopleUpdated', 'businessmapSyncedMemberIds'],
  meistertaskapi: ['MeisterTask', 'meistertaskPeopleUpdated', 'meistertaskSyncedMemberIds'],
  redmineapi: ['Redmine', 'redminePeopleUpdated', 'redmineSyncedMemberIds'],
  basecamp: ['Basecamp', 'basecampPeopleUpdated', 'basecampSyncedMemberIds'],
  planeapi: ['Plane', 'planePeopleUpdated', 'planeSyncedMemberIds'],
  deck: ['Nextcloud Deck', 'deckPeopleUpdated', 'deckSyncedMemberIds'],
  todoistapi: ['Todoist', 'todoistPeopleUpdated', 'todoistSyncedMemberIds'],
  kanbanflow: ['KanbanFlow', 'kanbanflowPeopleUpdated', 'kanbanflowSyncedMemberIds'],
  trellolist: ['Trello', 'trelloPeopleUpdated', 'trelloSyncedMemberIds'],
  github: REPOSITORY_MEMBER_SYNC,
  gitlab: REPOSITORY_MEMBER_SYNC,
  gitea: REPOSITORY_MEMBER_SYNC,
  forgejo: REPOSITORY_MEMBER_SYNC,
  jira: ['Jira', 'jiraPeopleUpdated', 'jiraSyncedMemberIds'],
  openproject: ['OpenProject', 'openProjectPeopleUpdated', 'openProjectSyncedMemberIds'],
};

async function previewSyncPeople(list, plan, cards, snapshots, ownershipField, memberField) {
  if (!plan || !snapshots?.size) return;
  const { membersByEmail } = await readSyncPeople(list.boardId, memberField);
  const archived = new Set(plan.toArchive);
  const edited = new Set(cards.filter(card => !card.archived && !card.deletedAt && !archived.has(card._id) &&
    planSyncMembers(card, snapshots.get(card.syncExternalId), membersByEmail, ownershipField, memberField))
    .map(card => card._id));
  const added = new Set(plan.toCreate.filter(task =>
    planSyncMembers({}, snapshots.get(String(task.externalId)), membersByEmail, ownershipField, memberField))
    .map(task => String(task.externalId)));
  return { edited, added };
}

async function readJiraVoterMappings(boardId, source) {
  const members = (await Boards.findOneAsync(boardId))?.members || [];
  const memberIds = members.filter(member => member?.isActive === true).map(member => member.userId);
  const users = await Meteor.users.find({ _id: { $in: memberIds } }, {
    fields: { username: 1, emails: 1 },
  }).fetchAsync();
  const cloud = isJiraCloud(source.url);
  return { members, idsFor: voters => jiraSyncVoterMembers(voters, members, users, cloud) };
}

function jiraVoterChanges(card, voters, idsFor) {
  if (!voters) return undefined;
  const ids = idsFor(voters);
  return JSON.stringify(ids) !== JSON.stringify(card.jiraSyncedVoterIds || []) ? ids : undefined;
}

async function scopedWriteBackCards(list, source, sourceKey, targetCard, targetSwimlane) {
  const identity = { boardId: list.boardId, listId: list._id, syncSourceKey: sourceKey, syncSourceType: source.type };
  const existing = await Cards.find(identity, {
    fields: { syncExternalId: 1, syncSourceType: 1, swimlaneId: 1, archived: 1, deletedAt: 1,
      archivedAt: 1, syncArchivedFromSourceAt: 1, syncTodoistOccurrence: 1 },
  }).fetchAsync();
  const counts = new Map();
  for (const card of existing) counts.set(card.syncExternalId, (counts.get(card.syncExternalId) || 0) + 1);
  const selected = existing.filter(card => (!card.archived || pendingScopedTaskArchive(card, source)) && !card.deletedAt &&
    (targetCard ? card._id === targetCard.cardId && card.syncExternalId === targetCard.externalId
      : card.swimlaneId === targetSwimlane.swimlaneId));
  if (selected.some(card => counts.get(card.syncExternalId) !== 1)) {
    throw new Error('Duplicate local Sync identity. Resolve duplicate card mappings before retrying.');
  }
  if (!selected.length) return null;
  return { ...(!SCOPED_ARCHIVE_SOURCES.includes(source.type) ? { archived: false } : {}), deletedAt: null, syncSourceType: source.type,
    ...(targetSwimlane ? { swimlaneId: targetSwimlane.swimlaneId } : {}),
    $or: selected.map(card => ({ _id: card._id, syncExternalId: card.syncExternalId, archived: Boolean(card.archived) })) };
}

async function reconcileList(list, { fetchers = LIST_SYNC_FETCHERS, resolution, previewConflicts = false, dryRun = false,
  assertConflictAccess, recordCoverage, scheduled = false, writeBackIo = {}, targetCard, targetSwimlane } = {}, { assertCurrent }) {
  const scoped = targetCard || targetSwimlane;
  const scopedRun = Boolean(scoped && !dryRun);
  const scopeType = targetCard ? 'card' : 'swimlane';
  const scopeId = targetCard ? targetCard.cardId : targetSwimlane?.swimlaneId;
  const scopedSettings = scoped ? await readScopedSyncSettings(list, scopeType, scopeId) : undefined;
  const source = scopedSettings ? applyScopedSyncSettings(list.syncSource, scopedSettings) : list.syncSource;
  const scopedResolutionAllowed = resolution && (SCOPED_SYNC_CONFLICT_FIELDS.includes(resolution.field) ||
    (resolution.field.startsWith('openProjectCustom:') && source?.type === 'openproject'));
  if (scopedRun && (scheduled || !assertConflictAccess ||
      (resolution ? !scopedResolutionAllowed : !canApplyScopedSync(source)))) {
    return { error: 'Run List Sync to use these settings.' };
  }
  if (dryRun && resolution) return { error: 'Preview cannot resolve conflicts.' };
  if (!source || !source.type || (!dryRun && source.enabled === false)) return { skipped: true };
  if (!SYNC_CAPABLE_SOURCES.includes(source.type)) {
    return { skipped: true, reason: 'source type has no externalId-capable parser' };
  }
  const parser = EXTERNAL_PARSERS[source.type];
  const fetcher = fetchers[source.type];
  if (!parser || !fetcher) return { skipped: true, reason: 'no parser/fetcher for source type' };
  const hierarchySelected = source.type === 'openproject' && source.fields?.includes('openProjectHierarchy');
  const assertHierarchyAccess = async () => {
    await assertCurrent();
    const actor = currentSyncActor();
    const board = await Boards.findOneAsync(list.boardId);
    if (!actor || !board?.hasAdmin(actor)) throw new Meteor.Error('not-authorized');
  };
  if (scopedRun && hierarchySelected) await assertHierarchyAccess();
  let conflictScope = assertConflictAccess ? await assertConflictAccess() : null;

  if ((dryRun || scopedRun) && conflictScope) return { error: 'Full-list write access is required to preview Sync.' };

  if (!scoped && !dryRun && !resolution && !conflictScope && !recordCoverage) {
    await assertCurrent();
    return withSyncRunReport(ListSyncRunReports.rawCollection(), list,
      recordCoverage => reconcileList(list, { fetchers, previewConflicts,
        assertConflictAccess, recordCoverage, scheduled, writeBackIo }, { assertCurrent }));
  }

  const credential = scopedSettings?.sourceKey ? scopedSettings.credential
    : scopedSettings?.credential || await readSyncCredential(ListSyncCredentials, list);

  let parsed, sourceKey, sourceCoverage, estimateMapping;
  let openProjectLabelPreviewPackages;
  // Planning (models/lib/listSyncPlanning.js): the selected fields, and the
  // issues' sprints and releases when the board can take them this run.
  let planningFields = [], planningByIssue = new Map(), projectPlanning = [], planningSkipped = null;
  let jiraSprintCatalog;
  let timeMappings = {};
  const readTimeMappings = async () => syncTimeMappings(source,
    source.fields?.some(field => MAPPED_FIELDS.includes(field))
      ? await CustomFields.find({ boardIds: list.boardId, ...syncTimeFieldSelector(source.type) }).fetchAsync() : [], estimateMapping);
  const assertTimeMappings = async () => {
    if (!Object.keys(timeMappings).length) return;
    const current = await readTimeMappings();
    if (JSON.stringify(timeMappingIdentities(current)) !== JSON.stringify(timeMappingIdentities(timeMappings)) ||
        Object.entries(timeMappings).some(([field, mapping]) => current[field]?.jiraReadOnly !== mapping.jiraReadOnly ||
          current[field]?.openProjectReadOnly !== mapping.openProjectReadOnly)) {
      throw new Meteor.Error('sync-time-estimate-changed', 'Time estimate mapping changed. Save Sync settings again.');
    }
  };
  const assertEstimateMapping = async () => {
    if (estimateMapping) {
      const current = syncEstimateMapping(source, await CustomFields.findOneAsync({
        _id: estimateMapping.localFieldId, boardIds: list.boardId }));
      if (current.identity !== estimateMapping.identity || current.readOnly !== estimateMapping.readOnly) {
        throw new Meteor.Error('sync-estimate-changed',
          'Estimate field mapping changed. Save Sync settings again.');
      }
    }
  };
  const listSelector = { _id: list._id, boardId: list.boardId, syncSource: list.syncSource ?? null,
    syncRevision: list.syncRevision === undefined ? { $exists: false } : list.syncRevision,
    syncCredentialIncarnation: list.syncCredentialIncarnation === undefined ? { $exists: false } : list.syncCredentialIncarnation };
  if (scopedRun) {
    const assertScopedCurrent = assertCurrent;
    assertCurrent = async () => {
      await assertScopedCurrent();
      await assertConflictAccess();
      if (!await Lists.findOneAsync({ ...listSelector, archived: { $ne: true } }) ||
          (resolution && (await readScopedSyncSettings(list, scopeType, scopeId))?.version !== scopedSettings?.version)) {
        throw new Meteor.Error('sync-settings-changed', 'Sync settings changed. Run Sync again.');
      }
    };
  }
  if (scoped) {
    await assertCurrent();
    await assertNoPendingListSyncOperation(list._id);
  }
  let notionBodyAfter;
  let scopedWriteBackError;
  let peopleSnapshots, watcherSnapshots;
  const memberOwnershipField = MEMBER_SYNC_DETAILS[source.type]?.[2];
  let openProjectEntries;
  let jiraVoterSnapshots;
  let jiraProjectComponents;
  let todoistOccurrenceTasks;
  const omittedSubtasks = new Set();
  const jiraLabelSnapshots = new Map();
  const msTodoLabelSnapshots = new Map();
  const plankaLabelSnapshots = new Map();
  try {
    sourceKey = syncSourceKey(source);
    if (scoped && scoped.sourceKey !== sourceKey) return { error: 'Sync settings changed. Run Sync again.' };
    if (!credential || credential.sourceKey !== sourceKey || (!credential.token && source.type !== 'github')) {
      throw new Error('Save Sync settings with a credential for this server and project before syncing.');
    }
    const mapping = syncEstimateMapping(source, source.estimateCustomFieldId &&
      await CustomFields.findOneAsync({ _id: source.estimateCustomFieldId, boardIds: list.boardId }));
    if (mapping && mapping.identity !== source.estimateMappingIdentity) {
      throw new Error('Estimate field mapping changed. Save Sync settings again before syncing.');
    }
    estimateMapping = mapping;
    timeMappings = await readTimeMappings();
    if (JSON.stringify(timeMappingIdentities(timeMappings)) !== JSON.stringify(source.timeMappingIdentities || {})) {
      throw new Error('Time estimate mapping changed. Save Sync settings again before syncing.');
    }
    // #2698: Write local changes first, so this run fetches the updated
    // source. A failure is shown on the list and the read
    // sync goes on; losing the reservation stops the run as everywhere.
    if ((recordCoverage || scopedRun) && !dryRun && !resolution && !conflictScope && source.writeBack === true) {
      try {
        const cardScope = scopedRun ? await scopedWriteBackCards(list, source, sourceKey, targetCard, targetSwimlane) : undefined;
        if (scopedRun && !cardScope) return { error: 'There are no active linked cards in this Sync scope.' };
        const options = { list, source, sourceKey, credential, assertCurrent, ...writeBackIo, cardScope,
          catalogActor: !scopedRun && !scheduled &&
            (source.fields?.includes('releases') || (source.type === 'jira' && source.fields?.includes('sprint')))
            ? currentSyncActor() : undefined };
        if (source.type === 'todoistapi') await writeBackToTodoist(options);
        else if (source.type === 'googletasks') await writeBackToGoogleTasks(options);
        else if (source.type === 'mstodo') await writeBackToMicrosoftToDo({ ...options, msTodoLabelSnapshots });
        else if (source.type === 'trellolist') await writeBackToTrello(options);
        else if (source.type === 'teamworkapi') await writeBackToTeamwork({
          ...options, estimateMapping,
          assertCurrent: async () => { await options.assertCurrent(); await assertEstimateMapping(); },
        });
        else if (source.type === 'mslistsapi') await writeBackToMicrosoftLists(options);
        else if (source.type === 'plannerapi') await writeBackToPlanner(options);
        else if (source.type === 'meistertaskapi') await writeBackToMeisterTask(options);
        else if (source.type === 'basecamp') await writeBackToBasecamp(options);
        else if (source.type === 'kanboard') await writeBackToKanboard(options);
        else if (source.type === 'vikunjaapi') await writeBackToVikunja(options);
        else if (source.type === 'openproject') await writeBackToOpenProject({
          ...options, estimateMapping, timeMappings,
          assertCustomFieldAccess: hierarchySelected && !scheduled ? assertHierarchyAccess : undefined,
          assertCurrent: async () => { await options.assertCurrent(); await assertTimeMappings(); await assertEstimateMapping(); },
        });
        else if (source.type === 'jira') await writeBackToJira({
          ...options, estimateMapping, timeMappings, jiraLabelSnapshots,
          assertCurrent: async () => { await options.assertCurrent(); await assertTimeMappings(); await assertEstimateMapping(); },
        });
        else if (source.type === 'planka') await writeBackToPlanka({ ...options, plankaLabelSnapshots });
        else await writeBackToGitlab(options);
        // Beside syncSource, not in it: this run's list writes match syncSource whole.
        if (!scopedRun && list.syncWriteBackError) await Lists.updateAsync(listSelector, { $unset: { syncWriteBackError: '' } });
      } catch (writeError) {
        if (writeError instanceof Meteor.Error) throw writeError;
        await assertCurrent();
        const message = String((writeError && writeError.message) || writeError).slice(0, 500);
        if (scopedRun) scopedWriteBackError = message;
        else await Lists.updateAsync(listSelector, { $set: { syncWriteBackError: message } });
      }
    }
    const checkpointNotion = source.type === 'notionapi' && !dryRun && !resolution && !conflictScope && recordCoverage;
    const resumeNotionBody = checkpointNotion && source.fields?.includes('description');
    const resumeNotionRollup = checkpointNotion && source.fields?.includes('dependencies');
    const notionBodyResume = resumeNotionBody ? await readNotionBodyCheckpoint(list, credential) : undefined;
    const notionRollupResume = resumeNotionRollup ? await readNotionRollupCheckpoint(list, credential) : undefined;
    const raw = await fetcher(estimateMapping ? { ...source, estimateFieldId: estimateMapping.estimateFieldId } : source,
      credential, { notionBodyResume, notionRollupResume });
    validateImportSourceShape(source.type, raw);
    if (dryRun && source.type === 'openproject' && source.writeBack && source.writeBackSince &&
        source.fields?.includes('labels') && !source.statusId && !source.filterId) {
      openProjectLabelPreviewPackages = new Map(raw._embedded.elements.map(item => [String(item.id), item]));
    }
    if (source.type === 'jira') jiraProjectComponents = raw.jiraProjectComponents;
    if (resumeNotionBody && raw.bodyCheckpoint !== notionBodyResume) {
      await assertCurrent();
      await writeNotionBodyCheckpoint(list, credential, raw.bodyCheckpoint);
    }
    if (resumeNotionRollup && (raw.rollupCheckpoint || notionRollupResume)) {
      await assertCurrent();
      await writeNotionRollupCheckpoint(list, credential, raw.rollupCheckpoint);
    }
    if (source.type === 'notionapi') {
      notionBodyAfter = raw.nextBodyAfter;
      if (source.fields?.includes('notionPeople')) {
        peopleSnapshots = new Map(raw.pages.filter(page => page.people).map(page => [page.id, page.people]));
      }
    }
    if (source.fields?.includes('repositoryPeople') ||
        (source.type === 'taiga' && source.fields?.includes('taigaPeople')) ||
        (source.type === 'kanboard' && source.fields?.includes('kanboardPeople')) ||
        (source.type === 'meistertaskapi' && source.fields?.includes('meistertaskPeople')) ||
        (source.type === 'businessmapapi' && source.fields?.includes('businessmapPeople')) ||
        (source.type === 'plannerapi' && source.fields?.includes('plannerPeople')) ||
        (source.type === 'fizzyapi' && source.fields?.includes('fizzyPeople')) ||
        (source.type === 'redmineapi' && source.fields?.includes('redminePeople')) ||
        (source.type === 'basecamp' && source.fields?.includes('basecampPeople')) ||
        (source.type === 'planeapi' && source.fields?.includes('planePeople')) ||
        (source.type === 'deck' && source.fields?.includes('deckPeople')) ||
        (source.type === 'todoistapi' && source.fields?.includes('todoistPeople')) ||
        (source.type === 'kanbanflow' && source.fields?.includes('kanbanflowPeople')) ||
        (source.type === 'trellolist' && source.fields?.includes('trelloPeople')) ||
        (source.type === 'wrikeapi' && source.fields?.includes('wrikePeople')) ||
        (source.type === 'mondayapi' && source.fields?.includes('mondayPeople')) ||
        (source.type === 'teamworkapi' && source.fields?.includes('teamworkPeople'))) {
      peopleSnapshots = raw.memberSnapshots;
    }
    if (source.type === 'openproject' && (source.fields?.includes('openProjectPeople') || source.fields?.includes('openProjectResponsiblePeople'))) {
      peopleSnapshots = raw.memberSnapshots;
    }
    if (source.type === 'openproject' && source.fields?.includes('openProjectWatchers')) watcherSnapshots = raw.watcherSnapshots;
    if (source.type === 'asana' && source.fields?.includes('asanaPeople')) {
      peopleSnapshots = assigneeEmailSnapshots(raw.data, 'gid', singleAssignee);
    }
    if (source.type === 'clickupapi' && source.fields?.includes('clickupPeople')) {
      peopleSnapshots = assigneeEmailSnapshots(raw.tasks, 'id', task => task.assignees);
    }
    if (source.type === 'linearapi' && source.fields?.includes('linearPeople')) {
      peopleSnapshots = assigneeEmailSnapshots(raw.issues, 'id', singleAssignee);
    }
    if (source.type === 'planka' && source.fields?.includes('plankaPeople')) {
      peopleSnapshots = plankaMemberSnapshots(raw, source.projectKey);
    }
    if (source.type === 'jira' && source.fields?.includes('jiraPeople')) {
      peopleSnapshots = assigneeEmailSnapshots(raw.issues, 'key', issue => {
        const { security, assignee } = issue.fields || {};
        if (security === undefined || assignee === undefined && security === null) return undefined;
        if (security !== null || assignee === null) return [];
        return [assignee?.active === false ? undefined : { email: assignee?.emailAddress }];
      });
    }
    if (source.type === 'jira' && source.fields?.includes('jiraVoterIdentities')) {
      jiraVoterSnapshots = raw.jiraVoterSnapshots;
    }
    planningFields = syncPlanningFields(source);
    if (planningFields.length) {
      planningSkipped = await planningUnavailable(await Boards.findOneAsync(list.boardId));
      if (!planningSkipped) {
        planningByIssue = sourcePlanning(source.type, raw, planningFields, { includeJiraHistory: source.fields?.includes('jiraHistory') });
        projectPlanning = sourceProjectPlanning(source.type, raw, planningFields);
        if (dryRun && !scoped && source.type === 'jira' && source.enabled !== false && source.writeBack &&
            source.writeBackSince && planningFields.includes('sprint') && !source.statusId && !source.filterId &&
            !raw.jiraProjectSprintsUnavailable) {
          jiraSprintCatalog = raw.jiraProjectSprints;
        }
      }
    }
    const planningActive = planningFields.length > 0 && !planningSkipped;
    if (!planningActive) planningFields = [];
    parsed = source.type === 'todoistapi'
      ? parser(raw, undefined, { forSync: true, includeEmptyDiscussion: source.writeBack === true })
      : ['openproject', 'clickupapi'].includes(source.type) ? parser(raw, undefined, { forSync: true })
        : source.type === 'zenkit' ? parser(raw, { syncFields: source.fields || [], stageTarget: raw.stageTarget })
        : source.type === 'linearapi' ? parser(raw, undefined, { mappedState: source.projectKey.includes('/') })
        : source.type === 'focalboardapi' ? parser(raw, { syncFields: source.fields || [] })
        : source.type === 'googletasks' ? parser(raw, {
        syncSubtasks: source.fields?.includes('subtasks'), syncOrder: source.fields?.includes('taskOrder'),
      }) : ['jira', 'onenote', 'teams', 'googlekeep', 'mslistsapi', 'tasksorgcaldav'].includes(source.type) ? parser(raw, { forSync: true }) : parser(raw);
    if (source.type === 'taiga' && !raw.syncResource && source.fields?.includes('subtasks')) {
      // The Taiga API reads the full project. An absent parent is a removal.
      parsed.tasks = parsed.tasks.map(task => ({ ...task, parent_ref: task.parent_ref ?? null }));
    }
    if (source.type === 'googletasks' && !source.fields?.includes('subtasks')) {
      const included = new Set(parsed.tasks.map(task => task.externalId));
      for (const taskList of raw.lists) {
        for (const task of taskList.tasks) {
          if (task.parent && !task.deleted && !included.has(task.id)) omittedSubtasks.add(task.id);
        }
      }
    }
    if (['mondayapi', 'wrikeapi'].includes(source.type) && !source.fields?.includes('subtasks')) {
      // Read child IDs even when the field is disabled so absence is not reported as deletion.
      const ids = new Set(parsed.tasks.map(task => task.externalId));
      parsed.tasks = parsed.tasks.filter(task => {
        if (!ids.has(task.parent_ref)) return true;
        omittedSubtasks.add(task.externalId);
        return false;
      });
    }
    if (source.type === 'openproject' && source.fields?.includes('timeEntries') && Array.isArray(raw.timeEntries)) {
      openProjectEntries = openProjectTimeEntriesByPackage(raw.timeEntries, parsed.tasks);
    }
    if (source.type === 'jira' && source.fields?.includes('dependencies')) {
      const { addJiraSyncDependencies } = require('/models/lib/jiraIssueDependencies');
      parsed.tasks = addJiraSyncDependencies(raw.issues, parsed.tasks);
    }
    if (source.type === 'todoistapi') {
      if (source.writeBack && source.todoistStateSince) todoistOccurrenceTasks = raw.tasks;
      const { addTodoistSyncDates } = require('/models/lib/listSyncIssueDueDates');
      parsed.tasks = addTodoistSyncDates(raw, parsed.tasks, source.fields);
    }
    if (source.type === 'asana') {
      const { addAsanaSyncDates } = require('/models/lib/listSyncIssueDueDates');
      parsed.tasks = addAsanaSyncDates(raw, parsed.tasks, source.fields);
    }
    if (source.type === 'clickupapi') {
      const { addClickUpSyncDates } = require('/models/lib/clickupApiFormat');
      parsed.tasks = addClickUpSyncDates(raw, parsed.tasks, source.fields);
    }
    if (source.type === 'trellolist') {
      const { addTrelloSyncDates } = require('/models/lib/trelloListApiFormat');
      parsed.tasks = addTrelloSyncDates(raw, parsed.tasks, source.fields);
    }
    if (source.type === 'planka' && source.fields?.includes('checklists')) {
      const { addPlankaSyncChecklists } = require('/models/lib/plankaApiFormat');
      parsed.tasks = addPlankaSyncChecklists(raw.planka, parsed.tasks);
    }
    if (source.type === 'planka' && source.fields?.includes('dueDate')) {
      const { addPlankaSyncDueDates } = require('/models/lib/plankaApiFormat');
      parsed.tasks = addPlankaSyncDueDates(raw.planka, parsed.tasks);
    }
    if (source.type === 'planka' && source.fields?.includes('labels')) {
      const { addPlankaSyncLabels } = require('/models/lib/plankaApiFormat');
      parsed.tasks = addPlankaSyncLabels(raw.planka, parsed.tasks);
    }
    if (source.type === 'planka' && source.fields?.includes('spentTime')) {
      const { addPlankaSyncSpentTime } = require('/models/lib/plankaApiFormat');
      parsed.tasks = addPlankaSyncSpentTime(raw.planka, parsed.tasks);
    }
    if (source.type === 'planka' && source.fields?.includes('dueComplete')) {
      const { addPlankaSyncDueComplete } = require('/models/lib/plankaApiFormat');
      parsed.tasks = addPlankaSyncDueComplete(raw.planka, parsed.tasks);
    }
    if (ISSUE_CALENDAR_DATE_SOURCES.includes(source.type) && source.fields?.includes('dueDate')) {
      const { addIssueDueDates } = require('/models/lib/listSyncIssueDueDates');
      parsed.tasks = addIssueDueDates(source.type, raw, parsed.tasks);
    }
    if (['jira', 'openproject', 'redmineapi'].includes(source.type) && source.fields?.includes('startDate')) {
      const { addIssueDueDates } = require('/models/lib/listSyncIssueDueDates');
      parsed.tasks = addIssueDueDates(source.type, raw, parsed.tasks, 'startDate');
    }
    if (source.type === 'googletasks' && source.fields?.includes('dueDate')) {
      const { dueDate } = require('/models/lib/googletasksApiFormat');
      if (raw.lists.some(list => list.tasks.some(task => !task.deleted && dueDate(task.due) === undefined))) {
        throw new Error('Google Tasks returned an invalid due date');
      }
      parsed.tasks = parsed.tasks.map(task => ({ ...task, dueDate: task.date_due?.slice(0, 10) || '' }));
    }
    if (source.type === 'notionapi') {
      const { addNotionSyncFields } = require('/models/lib/notionApiFormat');
      parsed.tasks = addNotionSyncFields(raw, parsed.tasks, source.fields);
    }
    if (source.type === 'mstodo') {
      const { addMicrosoftTodoSyncDates, microsoftTodoSyncDates } = require('/models/lib/mstodoApiFormat');
      addMicrosoftTodoSyncDates(raw, parsed.tasks, microsoftTodoSyncDates(source.fields));
    }
    parsed.tasks = addSyncTimeEstimates(addSyncEstimates(parsed.tasks, raw, estimateMapping), raw, timeMappings);
    validateListSyncTasks(parsed?.tasks);
    if ((dryRun && !scoped) || recordCoverage) {
      const openProjectDetails = source.type === 'openproject' ? {
        timeEntries: openProjectEntries,
        hierarchyLinkKeys: parsed.openProjectHierarchyLinkKeys,
        scalarFieldKeys: parsed.openProjectScalarFieldKeys,
        planningByIssue,
        tasks: parsed.tasks,
      } : undefined;
      sourceCoverage = describeSyncSourceCoverage(source.type, raw, source.fields, estimateMapping, timeMappings, openProjectDetails);
    }
    if (recordCoverage) await recordCoverage({ ...syncCoverage(parsed, source), source: sourceCoverage });
  } catch (e) {
    await assertCurrent();
    // SyncBleed: a refused address is an attempt, recorded under its own name,
    // the preview's included; the message carries nothing from the target.
    if (e && e.ssrfBlocked) {
      recordSyncUrlBlocked({ source: dryRun ? 'previewListSync' : 'syncList', userId: currentSyncActor(),
        detail: `list ${list._id}: ${e.ssrfDetail || ''}` });
    }
    if (dryRun || scopedRun) return { error: String((e && e.message) || e) };
    if (!conflictScope) await Lists.updateAsync(listSelector, {
      $set: { 'syncSource.lastSyncError': String((e && e.message) || e).slice(0, 500) },
    });
    try {
      // #Priority-1 sync: a fetch failure is usually a bad/expired credential
      // or an unreachable URL - a config problem worth surfacing the same way
      // other repeated-failure conditions are, without breaking the sync loop
      // if logging itself throws.
      // eslint-disable-next-line global-require
      const { record } = require('/server/lib/securityLog');
      if (!(e && e.ssrfBlocked)) record({
        key: 'listSyncFetchFailed',
        action: 'blocked',
        source: source.type,
        detail: `list ${list._id}: ${String((e && e.message) || e).slice(0, 200)}`,
      });
    } catch (logError) {
      // logging must never break the guard
    }
    return { error: String((e && e.message) || e) };
  }

  const assertLease = assertCurrent;
  assertCurrent = async () => {
    await assertLease();
    await assertTimeMappings();
    await assertEstimateMapping();
  };
  await assertCurrent();
  const selectedSourceLabels = LABEL_SYNC_SOURCES.includes(source.type) && source.fields?.includes('labels');

  // A response fetched for a previous configuration must not start a new
  // reconcile after a source switch or disconnect. Card writes below still
  // use their own identity preconditions; this is not a transaction.
  if (!await Lists.findOneAsync(listSelector)) {
    return { error: 'Sync settings changed while fetching. Retry sync.' };
  }
  // Manual callers with an assigned-only role review their own existing
  // cards. They must not trigger a list-wide create/update/archive run.
  conflictScope = assertConflictAccess ? await assertConflictAccess() : null;
  if ((dryRun || scopedRun) && conflictScope) return { error: 'Full-list write access is required to preview Sync.' };

  const projectMapping = projectMappingId(source);
  const mappedMoves = !scoped && !resolution && !conflictScope && (projectMapping || ['azuredevopsapi', 'ticktickapi', 'youtrackapi', 'planeapi', 'linearapi', 'mondayapi', 'clickupapi', 'asana', 'wrikeapi', 'notionapi', 'onenote', 'teamworkapi', 'meistertaskapi', 'businessmapapi', 'quireapi', 'plannerapi', 'fizzyapi', 'todoistapi', 'basecamp', 'mslistsapi', 'zenkit', 'focalboardapi', 'redmineapi', 'taiga', 'kanboard', 'deck', 'planka', 'kanbanflow', 'vikunjaapi'].includes(source.type))
    ? await syncMappedListMoves({ list, sourceKey, tasks: parsed.tasks, actor: currentSyncActor(), dryRun, assertCurrent })
    : undefined;

  const jiraCollections = source.type === 'jira' ? [
    { field: 'jiraHistory', taskField: 'jiraHistory', cardField: 'jiraIssueHistory', resultField: 'jiraHistoryUpdated' },
    { field: 'jiraWebLinks', taskField: 'jiraRemoteLinks', cardField: 'jiraRemoteLinks', resultField: 'jiraWebLinksUpdated' },
  ].filter(({ field }) => source.fields?.includes(field)).map(spec => ({ ...spec,
    rows: new Map(parsed.tasks.filter(task => Array.isArray(task[spec.taskField]))
      .map(task => [task.externalId, task[spec.taskField]])),
  })) : [];
  const { isDeepStrictEqual } = require('node:util');
  const jiraCollectionChanged = ({ rows, cardField }, card) => rows.has(card.syncExternalId) &&
    !isDeepStrictEqual(rows.get(card.syncExternalId), card[cardField] || []);
  const discussionId = source.type === 'todoistapi' && !source.projectKey.includes('/')
    ? todoistDiscussionId(source.projectKey) : null;
  const discussionMissing = discussionId && !parsed.tasks.some(task => String(task.externalId) === discussionId);
  const listCards = await Cards.find({
    boardId: list.boardId, listId: list._id, syncSourceType: source.type, syncSourceKey: sourceKey,
    ...(targetCard ? { syncExternalId: targetCard.externalId } : {}), ...(conflictScope || {}),
  }).fetchAsync();
  const localExternalIds = new Set(listCards.map(card => card.syncExternalId));
  const incomingCards = (mappedMoves?.previewCards || []).filter(card => !localExternalIds.has(card.syncExternalId));
  let existingCards = [...listCards, ...incomingCards].filter(card => (!discussionMissing || card.syncExternalId !== discussionId) &&
    !omittedSubtasks.has(card.syncExternalId)).map(c => ({
    _id: c._id,
    ...(scoped ? { swimlaneId: c.swimlaneId } : {}),
    syncExternalId: c.syncExternalId,
    ...(dryRun ? Object.fromEntries(jiraCollections.map(({ cardField }) => [cardField, c[cardField]])) : {}),
    syncSourceType: c.syncSourceType,
    syncSourceKey: c.syncSourceKey,
    syncChecklistSourceKey: c.syncChecklistSourceKey,
    syncLastSource: c.syncLastSource,
    title: c.title,
    description: c.description,
    spentTime: c.spentTime,
    customFields: c.customFields,
    ...cardSyncTimes(c, timeMappings),
    ...(['tasksorgcaldav', 'youtrackapi', 'azuredevopsapi', 'ticktickapi', 'planka', 'notionapi', 'wrikeapi', 'mondayapi', 'deck', 'kanboard', 'teamworkapi', 'openproject', 'planeapi', 'vikunjaapi', 'redmineapi', 'fizzyapi', 'quireapi', 'meistertaskapi', 'businessmapapi', 'plannerapi', 'basecamp'].includes(source.type) && source.fields?.includes('dueComplete') ? { dueComplete: c.dueComplete } : {}),
    ...(DUE_DATE_SYNC_SOURCES.includes(source.type) && source.fields?.includes('dueDate') ? {
      dueAt: c.dueAt,
      dueDate: c.dueAt instanceof Date ? c.dueAt.toISOString().slice(0, CALENDAR_DUE_DATE_SOURCES.includes(source.type) ? 10 : undefined) : '',
    } : {}),
    ...(START_DATE_SYNC_SOURCES.includes(source.type) && source.fields?.includes('startDate') ? {
      startAt: c.startAt,
      startDate: c.startAt instanceof Date ? c.startAt.toISOString().slice(0, CALENDAR_START_DATE_SOURCES.includes(source.type) ? 10 : undefined) : '',
    } : {}),
    ...(source.type === 'mstodo' && source.fields?.includes('reminderDate') ? {
      reminderAt: c.reminderAt,
      reminderDate: c.reminderAt instanceof Date ? c.reminderAt.toISOString() : '',
    } : {}),
    ...(estimateMapping ? { estimate: cardSyncEstimate(c, estimateMapping) } : {}),
    // Compared and written only when the run maps planning.
    ...(planningFields.length ? { scrum: c.scrum, scrumRevision: c.scrumRevision } : {}),
    ...(dryRun && openProjectEntries ? { openProjectTimeEntries: c.openProjectTimeEntries, openProjectTimeEntriesOmitted: c.openProjectTimeEntriesOmitted } : {}),
    ...(dryRun && peopleSnapshots?.size ? { members: c.members, [memberOwnershipField]: c[memberOwnershipField] } : {}),
    ...(dryRun && watcherSnapshots?.size ? { watchers: c.watchers, openProjectSyncedWatcherIds: c.openProjectSyncedWatcherIds } : {}),
    ...(dryRun && jiraVoterSnapshots?.size ? { jiraSyncedVoterIds: c.jiraSyncedVoterIds } : {}),
    ...(dryRun && selectedSourceLabels ? { labelIds: c.labelIds, syncLabelIds: c.syncLabelIds } : {}),
    archived: c.archived,
    ...(scoped && SCOPED_ARCHIVE_SOURCES.includes(source.type) ? { archivedAt: c.archivedAt, syncArchivedFromSourceAt: c.syncArchivedFromSourceAt,
      syncTodoistOccurrence: c.syncTodoistOccurrence } : {}),
    deletedAt: c.deletedAt,
  }));

  if (targetCard && (existingCards.length !== 1 || existingCards[0]._id !== targetCard.cardId ||
      existingCards[0].syncSourceKey !== targetCard.sourceKey ||
      (existingCards[0].archived && !pendingScopedTaskArchive(existingCards[0], source)) || existingCards[0].deletedAt)) {
    return { error: 'This card no longer has a unique active Sync mapping in the list.' };
  }

  const scopedSubtasks = Boolean(scoped && SUBTASK_SYNC_SOURCES.includes(source.type) && source.fields?.includes('subtasks'));
  const scopedDependencies = Boolean(scoped && DEPENDENCY_SYNC_SOURCES.includes(source.type) && source.fields?.includes('dependencies'));
  const requireCompleteDependencies = ['notionapi', 'businessmapapi', 'zenkit'].includes(source.type) ||
    (scopedDependencies && ['jira', 'openproject', 'vikunjaapi'].includes(source.type));
  const scopedGoogleOrder = Boolean(scoped && source.type === 'googletasks' && source.fields?.includes('taskOrder'));
  const structureTasks = scopedSubtasks || scopedDependencies || scopedGoogleOrder ? parsed.tasks : undefined;
  if (scoped) {
    if (targetSwimlane) {
      const counts = new Map();
      for (const card of existingCards) counts.set(card.syncExternalId, (counts.get(card.syncExternalId) || 0) + 1);
      existingCards = existingCards.filter(card => card.swimlaneId === targetSwimlane.swimlaneId &&
        (!card.archived || pendingScopedTaskArchive(card, source)) && !card.deletedAt);
      if (existingCards.some(card => counts.get(card.syncExternalId) !== 1)) {
        return { error: 'Duplicate local Sync identity. Resolve duplicate card mappings before retrying.' };
      }
    }
    const ids = new Set(existingCards.map(card => card.syncExternalId));
    parsed.tasks = parsed.tasks.filter(task => ids.has(String(task.externalId)));
    planningByIssue = new Map([...planningByIssue].filter(([id]) => ids.has(id)));
    projectPlanning = [];
  }
  const externalTasks = selectSyncTextFields(parsed.tasks, source.fields);

  if (source.type === 'notionapi' && !dryRun && (!conflictScope || resolution)) {
    // Drop the duplicate legacy baseline before an atomic update has to send
    // both the previous and replacement descriptions to MongoDB.
    for (const card of existingCards) {
      if (typeof card.syncLastSource?.description !== 'string') continue;
      const previous = card.syncLastSource;
      const baseline = setSyncDescriptionBaseline({ ...previous }, source.type, previous.description);
      await assertCurrent();
      const selector = { _id: card._id, boardId: list.boardId, listId: list._id, syncSourceType: source.type,
        syncSourceKey: sourceKey, syncExternalId: card.syncExternalId, syncLastSource: { $eq: previous } };
      const changed = await Cards.rawCollection().updateOne(conflictScope ? { $and: [selector, conflictScope] } : selector,
        { $set: { syncLastSource: baseline } });
      if (changed.matchedCount !== 1) return { error: 'Sync card changed while updating its baseline; retry sync.' };
      card.syncLastSource = baseline;
    }
  }

  const merge = planSyncTextMerge(externalTasks, existingCards, estimateMapping, timeMappings);
  const hierarchyAllowed = !hierarchySelected || (await Boards.findOneAsync(list.boardId))?.hasAdmin(currentSyncActor());
  const customConflicts = hierarchySelected && hierarchyAllowed && !merge.conflicts.length
    ? await inspectOpenProjectCustomConflicts(list.boardId, sourceKey, parsed.tasks, existingCards) : [];
  if (scoped) {
    for (const conflict of [...merge.conflicts, ...customConflicts]) {
      if (conflict.customField || SCOPED_SYNC_CONFLICT_FIELDS.includes(conflict.field)) {
        conflict.resolutionScope = [scopeType, scopeId, scopedSettings?.version];
      }
    }
  }
  const plan = merge.conflicts.length || customConflicts.length ? null
    : planListSyncReconcile({ externalTasks: merge.tasks, existingCards });
  const syncSourceSubtasks = SUBTASK_SYNC_SOURCES.includes(source.type) && source.fields?.includes('subtasks');
  const archiveConflicts = [];
  const creationConflicts = [];
  const creationTargets = new Map();
  if (plan) {
    if (source.createCards === false) plan.toCreate = [];
    if (mappedMoves) {
      const handled = new Set([...mappedMoves.retained, ...mappedMoves.previewCards.map(card => card.syncExternalId)]);
      plan.toCreate = plan.toCreate.filter(task => !handled.has(String(task.externalId)));
    }
    const byId = new Map(existingCards.map(card => [card._id, card]));
    // An absent task may have moved. Todoist can independently confirm recent completions.
    if (source.archiveCards === false || listSyncProvider(source.type)?.archiveMissing === false) {
      plan.toArchive = [];
    } else if (projectMapping || mappedListSourceKeyPattern(sourceKey)) {
      if (source.type === 'todoistapi' && plan.toArchive.length) {
        const candidates = new Set(plan.toArchive.map(id => byId.get(id).syncExternalId));
        const confirmed = await confirmedTodoistSectionCompletions(credential, source.projectKey,
          writeBackIo.request || apiImportRequest, candidates);
        plan.toArchive = plan.toArchive.filter(id => confirmed.has(byId.get(id).syncExternalId));
      } else {
        plan.toArchive = [];
      }
    }
    // Inspect before any writes, including for assigned-only review. Do not
    // reveal subtask identifiers/content: only the visible parent is returned.
    let deferArchives = false;
    const incomingIds = syncSourceSubtasks && !scoped
      ? new Set(parsed.tasks.map(task => String(task.externalId))) : null;
    for (const cardId of plan.toArchive) {
      const selector = { parentId: cardId, archived: { $ne: true }, _id: { $nin: plan.toArchive } };
      if (incomingIds && !conflictScope) {
        const children = await Cards.find(selector, {
          fields: { boardId: 1, listId: 1, syncSourceKey: 1, syncExternalId: 1, syncParentId: 1 },
        }).fetchAsync();
        if (!children.length) continue;
        if (children.every(child => child.boardId === list.boardId && child.listId === list._id &&
          child.syncSourceKey === sourceKey && child.syncParentId === cardId && incomingIds.has(child.syncExternalId))) {
          // Let the subtask phase remove its old edge. The next run can
          // safely archive that parent through the normal archive path.
          deferArchives = true;
          continue;
        }
      } else if (!await Cards.findOneAsync(selector, { fields: { _id: 1 } })) {
        continue;
      }
      archiveConflicts.push({ cardId, externalId: String(byId.get(cardId).syncExternalId), field: 'archive' });
    }
    // Keep the full missing subtree together if any archive must wait.
    if (deferArchives) plan.toArchive = [];
    if (!conflictScope && !archiveConflicts.length) {
      for (const task of plan.toCreate) {
        const target = await readSyncTarget(ListSyncTargets, list._id, sourceKey, task.externalId);
        creationTargets.set(String(task.externalId), target);
        if (await Cards.findOneAsync({ _id: target.targetId }, { fields: { _id: 1 } })) {
          creationConflicts.push(describeCreationConflict(list, sourceKey, target, task));
        }
      }
    }
  }
  const conflicts = merge.conflicts.length ? merge.conflicts : customConflicts.length ? customConflicts : archiveConflicts.length ? archiveConflicts : creationConflicts;
  prepareSyncWrites(plan, merge.baselines);
  // Planning: each issue's sprint and releases in this board's records, the
  // missing records planned with ids derived from their source, and each
  // card's planning merged against its baseline. An explicitly selected project
  // catalog can also supply records independently of card assignments.
  const creationPlanning = new Map();
  let planningCreate = [], releaseMetadataUpdates = [], sprintMetadataUpdates = [], sprintWriteBack = [];
  if (plan && !conflicts.length && planningFields.length) {
    const origin = normalizeSyncSource(source).url;
    const existing = await readBoardPlanningRecords(list.boardId);
    const { resolved, create, releaseMetadataUpdates: releaseUpdates, sprintMetadataUpdates: sprintUpdates } = resolvePlanningRecords({
      boardId: list.boardId, system: source.type, origin,
      records: [...projectPlanning, ...planningRecords(planningByIssue)], existing,
    });
    if (jiraSprintCatalog?.length && (await Boards.findOneAsync(list.boardId))?.hasAdmin(currentSyncActor())) {
      sprintWriteBack = planJiraCatalogSprintEdits({ jiraProjectSprints: jiraSprintCatalog }, existing.sprints, origin);
    }
    const named = new Set(projectPlanning.map(record => resolved.get(`${record.kind}:${record.recordId}`)._id));
    const nameRecords = scrum => {
      if (scrum.sprintId) named.add(scrum.sprintId);
      for (const id of scrum.pastSprintIds || []) named.add(id);
      for (const id of scrum.releaseIds || []) named.add(id);
    };
    const updates = new Map(plan.toUpdate.map(row => [row.cardId, row]));
    for (const card of existingCards) {
      const planning = planningByIssue.get(String(card.syncExternalId));
      if (!planning || card.archived || plan.toArchive.includes(card._id)) continue;
      const { changes, baseline } = planCardPlanning({ card, incoming: localPlanning(planning, resolved), fields: planningFields });
      let row = updates.get(card._id);
      const lastSource = row?.changes.syncLastSource || card.syncLastSource || {};
      const nextSource = { ...lastSource, ...baseline };
      const sourceChanged = JSON.stringify(nextSource) !== JSON.stringify(card.syncLastSource || {});
      if (!changes && !sourceChanged) continue;
      if (!row) { row = { cardId: card._id, changes: {} }; plan.toUpdate.push(row); updates.set(card._id, row); }
      if (changes) { Object.assign(row.changes, changes); nameRecords(changes.scrum); }
      if (sourceChanged) row.changes.syncLastSource = nextSource;
    }
    for (const task of plan.toCreate) {
      const planning = planningByIssue.get(String(task.externalId));
      if (!planning) continue;
      const result = planCardPlanning({ incoming: localPlanning(planning, resolved), fields: planningFields });
      if (result.changes) nameRecords(result.changes.scrum);
      creationPlanning.set(String(task.externalId), result);
    }
    planningCreate = create.filter(row => named.has(row.document._id));
    if (!conflictScope && !resolution && !scoped) {
      releaseMetadataUpdates = releaseUpdates;
      sprintMetadataUpdates = sprintUpdates;
    }
  }
  const scopedCards = scoped ? {
    _id: { $in: existingCards.map(card => card._id) }, archived: false, deletedAt: null,
    ...(targetSwimlane ? { swimlaneId: targetSwimlane.swimlaneId } : {}),
  } : {};
  if (dryRun) {
    const dependencyUpdates = new Set();
    if (plan && scopedDependencies) {
      await syncDependencies({ list, sourceKey, tasks: structureTasks, requireComplete: requireCompleteDependencies,
        notionCrossSources: source.type === 'notionapi', cardScope: scopedCards,
        dryRun: true, markChanged: id => dependencyUpdates.add(id) });
    }
    const subtaskUpdates = new Set();
    const taskOrderUpdates = new Set();
    if (plan && scopedSubtasks) {
      await syncSubtasks({ list, sourceKey, sourceType: source.type, tasks: structureTasks, cardScope: scopedCards,
        googleTaskParentSince: source.googleTaskParentWriteBackSince, preserveMissing: source.type !== 'asana', dryRun: true,
        markChanged: id => subtaskUpdates.add(id) });
    }
    if (plan && scopedGoogleOrder) {
      await syncGoogleTaskOrder({ list, sourceKey, tasks: structureTasks, cardScope: scopedCards,
        since: source.googleTaskOrderWriteBackSince, dryRun: true, markChanged: id => taskOrderUpdates.add(id) });
    }
    const hierarchy = plan && hierarchySelected && hierarchyAllowed
      ? await previewOpenProjectHierarchySelections(list.boardId, parsed.tasks, existingCards, plan,
        { scoped: Boolean(scoped), sourceKey }) : undefined;
    const boardLabels = selectedSourceLabels
      ? (await Boards.findOneAsync(list.boardId, { fields: { labels: 1 } }))?.labels : undefined;
    const issueLabels = selectedSourceLabels ? previewIssueLabels(parsed.tasks, source.type, boardLabels, existingCards) : undefined;
    const openProjectLabelWrites = new Set();
    if (plan && openProjectLabelPreviewPackages && boardLabels) {
      const byId = new Map(boardLabels.map(label => [label._id, label.name]));
      for (const card of existingCards) {
        const remote = openProjectLabelPreviewPackages.get(card.syncExternalId);
        if (!plan.toArchive.includes(card._id) &&
            (planOpenProjectLabelWriteBack(card, byId, remote, timeMappings.labelReferences?.identity) || planOpenProjectObservedVersionWriteBack(card, byId, remote) ||
              planOpenProjectCategoryLabelWriteBack(card, byId, remote) ||
              Object.keys(planOpenProjectSingleLabelWriteBack(card, byId, remote)).length)) {
          openProjectLabelWrites.add(card._id);
        }
      }
    }
    const mirroredComments = plan && source.fields?.includes('comments') &&
      (Object.hasOwn(MIRRORED_COMMENT_IDS, source.type) || (scoped && COMMENT_SYNC_SOURCES.includes(source.type)))
      ? previewMirroredComments(parsed.tasks, existingCards, await CardComments.find({
        boardId: list.boardId, cardId: { $in: existingCards.map(card => card._id) },
        $or: [{ syncCommentId: { $exists: true } }, { jiraSentCommentId: { $exists: true } }, { jiraCommentDeliveryId: { $exists: true } },
          { openProjectSentCommentId: { $exists: true } }, { plankaSentCommentId: { $exists: true } }],
      }, { fields: { cardId: 1, syncCommentId: 1, jiraSentCommentId: 1, jiraCommentDeliveryId: 1,
        openProjectSentCommentId: 1, plankaSentCommentId: 1, text: 1, openProjectActivityDetailLengths: 1, openProjectJournal: 1 } }).fetchAsync(), source.type)
      : undefined;
    const checklistUpdates = [];
    const syncChecklists = source.fields?.includes('checklists') && sourceChecklistSync[source.type];
    if (scoped && plan && syncChecklists) {
      const tasks = new Map(parsed.tasks.map(task => [String(task.externalId), task]));
      const scope = { boardId: list.boardId, listId: list._id, syncSourceKey: sourceKey };
      for (const card of existingCards) {
        if (await syncChecklists({ card, scope, task: tasks.get(card.syncExternalId), dryRun: true })) {
          checklistUpdates.push(card._id);
        }
      }
    }
    const mirroredMembers = await previewSyncPeople(list, plan, existingCards, peopleSnapshots, memberOwnershipField, 'members');
    const mirroredWatchers = await previewSyncPeople(list, plan, existingCards, watcherSnapshots, 'openProjectSyncedWatcherIds', 'watchers');
    const repositoryDetailUpdates = new Set();
    if (scoped && plan && source.issueDetails) {
      await syncIssueDetails({ list, source, sourceKey, tasks: parsed.tasks,
        cardScope: { ...scopedCards, _id: { $in: existingCards.filter(card => !plan.toArchive.includes(card._id)).map(card => card._id) } },
        markChanged: id => repositoryDetailUpdates.add(id), dryRun: true });
    }
    const attachmentUpdates = [];
    if (plan && ['taiga', 'fizzyapi', 'openproject', 'basecamp', 'jira'].includes(source.type) && source.fields?.includes('attachments')) {
      const { planMirroredAttachments } = require('/models/lib/listSyncIssueDetails');
      const { planFizzyAttachments } = require('/server/lib/fizzySyncAttachments');
      const tasks = new Map(parsed.tasks.map(task => [String(task.externalId), task]));
      const archived = new Set(plan.toArchive);
      const cards = existingCards.filter(card => !card.archived && !card.deletedAt && !archived.has(card._id));
      const filesByCard = new Map();
      const files = cards.length ? await Attachments.collection.find({
        'meta.boardId': list.boardId, 'meta.cardId': { $in: cards.map(card => card._id) },
        'meta.syncUrl': { $exists: true }, deletedAt: null,
      }, { fields: { meta: 1 } }).fetchAsync() : [];
      for (const file of files) {
        const rows = filesByCard.get(file.meta.cardId) || [];
        rows.push(file);
        filesByCard.set(file.meta.cardId, rows);
      }
      for (const card of cards) {
        const task = tasks.get(card.syncExternalId);
        const files = filesByCard.get(card._id) || [];
        const changed = source.type === 'fizzyapi'
          ? planFizzyAttachments(task, files, sourceKey, source.url, card.syncChecklistSourceKey).length > 0
          : planMirroredAttachments(task, files,
            ['basecamp', 'taiga'].includes(source.type) ? syncDetailSourceKey(sourceKey, card.syncChecklistSourceKey) : sourceKey,
            source.type === 'openproject' ? 'openProject' : source.type).changed;
        if (changed) {
          attachmentUpdates.push(card._id);
        }
      }
    }
    const jiraCollectionUpdates = plan ? jiraCollections.flatMap(collection =>
      existingCards.filter(card => !card.archived && !card.deletedAt &&
        !plan.toArchive.includes(card._id) && jiraCollectionChanged(collection, card))
        .map(card => [card._id, collection.field])) : [];
    const voterUpdates = [];
    if (scoped && plan && jiraVoterSnapshots?.size) {
      const { idsFor } = await readJiraVoterMappings(list.boardId, source);
      const archives = new Set(plan.toArchive);
      for (const card of existingCards) {
        if (!archives.has(card._id) && jiraVoterChanges(card, jiraVoterSnapshots.get(card.syncExternalId), idsFor)) {
          voterUpdates.push(card._id);
        }
      }
    }
    await assertCurrent();
    if (assertConflictAccess && await assertConflictAccess()) return { error: 'Your card access changed. Run preview again.' };
    if (!await Lists.findOneAsync(listSelector)) return { error: 'Sync settings changed. Run preview again.' };
    if (targetSwimlane && existingCards.length !== await Cards.find({
      _id: { $in: existingCards.map(card => card._id) }, boardId: list.boardId, listId: list._id,
      swimlaneId: targetSwimlane.swimlaneId, syncSourceKey: sourceKey, syncSourceType: source.type,
      $or: [{ archived: { $ne: true } }, ...existingCards.filter(card => card.archived)
        .map(card => ({ _id: card._id, archived: true }))], deletedAt: null,
    }).countAsync()) return { error: 'Cards moved or changed. Run preview again.' };
    const cardsById = new Map(existingCards.map(card => [card._id, card]));
    const tasksById = new Map(externalTasks.map(task => [String(task.externalId), task]));
    return { ...(scoped ? { canApply: Boolean(hierarchyAllowed && canApplyScopedSync(source)), writeBack: source.writeBack === true, writeBackProvider: listSyncProvider(source.type)?.name } : {}), preview: describeSyncPreview({ plan, cards: existingCards, listMoves: incomingCards, openProjectEntries, issueLabels, openProjectLabelWrites, mirroredComments, mirroredMembers, mirroredWatchers, checklistUpdates, subtaskUpdates, dependencyUpdates, taskOrderUpdates, voterUpdates, jiraCollectionUpdates, attachmentUpdates, repositoryDetailUpdates, hierarchy, releaseMetadataUpdates, sprintMetadataUpdates, sprintWriteBack,
      coverage: scoped ? undefined : { ...syncCoverage(parsed, source), source: sourceCoverage }, blocked: conflicts.length > 0 }),
      conflicts: conflicts.slice(0, 50).map(conflict => {
        const card = cardsById.get(conflict.cardId);
        if (targetSwimlane && !conflict.resolutionScope) return { field: conflict.field, title: card?.title || '' };
        const preview = describeSyncConflict(conflict, card, tasksById.get(conflict.externalId), list, sourceKey, existingCards, timeMappings);
        return targetSwimlane ? { ...preview, title: card?.title || '' } : preview;
      }) };
  }
  if (resolution) {
    if (resolution.field === 'creation') {
      const preview = creationConflicts.find(row => row.cardId === resolution.cardId);
      if (!preview || resolution.choice !== 'replace' || preview.fingerprint !== resolution.fingerprint) {
        return { error: 'This conflict changed. Run Sync again to review the current values.' };
      }
      if (assertConflictAccess && await assertConflictAccess()) return { error: 'Full-list write access is required to create a replacement.' };
      await assertCurrent();
      if (!await Lists.findOneAsync(listSelector)) return { error: 'Sync settings changed. Run Sync again.' };
      const changed = await replaceSyncTarget(ListSyncTargets, creationTargets.get(preview.externalId));
      return changed ? { resolved: true } : { error: 'The replacement target changed. Run Sync again.' };
    }
    if (resolution.field.startsWith('openProjectCustom:')) {
      await assertHierarchyAccess();
      const conflict = customConflicts.find(row => row.cardId === resolution.cardId && row.field === resolution.field);
      const card = conflict && existingCards.find(row => row._id === conflict.cardId);
      const preview = card && describeSyncConflict(conflict, card, null, list, sourceKey);
      if (preview?.fingerprint !== resolution.fingerprint || !['local', 'source'].includes(resolution.choice)) {
        return { error: 'This conflict changed. Run Sync again to review the current values.' };
      }
      const currentScope = await assertConflictAccess();
      const changes = await resolveOpenProjectCustomField(card, conflict.customField,
        list.boardId, resolution.choice, assertHierarchyAccess);
      if (!changes || !await Lists.findOneAsync(listSelector)) return { error: 'Sync settings changed. Run Sync again.' };
      await assertHierarchyAccess();
      const { exactFieldSelector } = require('/models/lib/exactFieldSelector');
      const selector = { ...syncTextSelector(card, list.boardId, list._id), deletedAt: null,
        ...(targetSwimlane ? { swimlaneId: targetSwimlane.swimlaneId } : {}),
        ...exactFieldSelector(card, ['customFields']) };
      const changed = await fieldReadContext.exit(() => Cards.updateAsync(
        currentScope ? { $and: [selector, currentScope] } : selector,
        { $set: { ...changes, dateLastActivity: new Date() } }, SYNC_TEXT_WRITE_OPTIONS));
      return changed ? { resolved: true } : { error: 'The card changed. Run Sync again to review the current values.' };
    }
    const plan = planSyncConflictResolution(conflicts, existingCards, externalTasks, list, sourceKey, resolution, estimateMapping, timeMappings);
    if (!plan) return { error: 'This conflict changed. Run Sync again to review the current values.' };
    const currentScope = assertConflictAccess ? await assertConflictAccess() : null;
    await assertCurrent();
    if (!await Lists.findOneAsync(listSelector)) return { error: 'Sync settings changed. Run Sync again.' };
    await assertTimeMappings();
    await assertEstimateMapping();
    const selector = { ...syncTextSelector(plan.card, list.boardId, list._id),
      ...(scoped ? { deletedAt: null } : {}), ...(targetSwimlane ? { swimlaneId: targetSwimlane.swimlaneId } : {}) };
    // This snapshot selector is built from persisted server data, not a field
    // search from the caller. Keep it exact; the driver still checks write access.
    // Assignment loss between the read and write must fail the same atomic
    // comparison as a changed card value. Scope remains server-owned.
    const changed = await fieldReadContext.exit(() => Cards.updateAsync(currentScope ? { $and: [selector, currentScope] } : selector,
      { $set: { ...syncValueChanges(plan.changes, plan.card, estimateMapping, timeMappings), dateLastActivity: new Date() }, ...(plan.unset ? { $unset: plan.unset } : {}) }, SYNC_TEXT_WRITE_OPTIONS));
    return changed ? { resolved: true } : { error: 'The card changed. Run Sync again to review the current values.' };
  }
  if (conflicts.length) {
    // This status is published with the list, including to assigned-only
    // members. Put card identifiers and values only in the scoped response.
    const error = creationConflicts.length
      ? 'Sync creation conflict: a previous card occupies the target ID. Review replacement in the Sync popup.'
      : archiveConflicts.length
      ? 'Sync archive conflict: an active subtask is not in the source archive plan.'
      : conflicts.some(row => row.field === 'syncExternalId')
        ? 'Duplicate local Sync identity. Resolve duplicate card mappings before retrying.'
        : 'Sync field conflict. Review the conflicting values in the Sync popup.';
    await assertCurrent();
    if (!conflictScope && !scopedRun) await Lists.updateAsync(listSelector, { $set: { 'syncSource.lastSyncError': error } });
    const cardsById = new Map(existingCards.map(card => [card._id, card]));
    const tasksById = new Map(externalTasks.map(task => [String(task.externalId), task]));
    if (previewConflicts && assertConflictAccess) {
      const currentScope = await assertConflictAccess();
      if (JSON.stringify(currentScope) !== JSON.stringify(conflictScope)) return { error: 'Your card access changed. Run Sync again.' };
    }
    return { error, reviewOnly: !!conflictScope, conflicts: conflicts.slice(0, 50).map(conflict => previewConflicts ? describeSyncConflict(conflict,
      cardsById.get(conflict.cardId), tasksById.get(conflict.externalId), list, sourceKey, existingCards, timeMappings)
      : { cardId: conflict.cardId, externalId: conflict.externalId, field: conflict.field }) };
  }
  if (conflictScope) return { reviewOnly: true, conflicts: [] };
  const existingById = new Map(existingCards.map(card => [card._id, card]));

  const board = await Boards.findOneAsync(list.boardId);
  const now = new Date();
  const runActor = currentSyncActor();
  // "Comments, labels, state and files" (server/lib/listSyncIssueDetails.js),
  // after the run succeeded: its own step, so a failure in it is recorded and
  // retried next run, and never undoes the title / description sync.
  const withSourceDetails = async (result) => {
    if (mappedMoves?.moved.size) {
      const updatedIds = new Set(plan.toUpdate.map(row => row.cardId));
      result.updated += [...mappedMoves.moved].filter(id => !updatedIds.has(id)).length;
      result.moved = mappedMoves.moved.size;
    }
    const scopedUpdates = scopedRun ? new Set(plan.toUpdate.map(row => row.cardId)) : null;
    const dependencies = DEPENDENCY_SYNC_SOURCES.includes(source.type) && source.fields?.includes('dependencies');
    const subtasks = syncSourceSubtasks;
    const steps = [];
    if (source.type === 'kanboard' && source.fields?.includes('custom-fields')) {
      steps.push(['kanboardFieldsUpdated', async () => {
        const { kanboardFieldChanges } = require('/models/lib/kanboardFieldSync');
        const { exactFieldSelector } = require('/models/lib/exactFieldSelector');
        const definitions = new Map((await CustomFields.find({ boardIds: list.boardId }).fetchAsync())
          .map(field => [field._id, field]));
        const tasks = new Map(parsed.tasks.map(task => [String(task.externalId), task]));
        const scope = { boardId: list.boardId, listId: list._id, syncSourceKey: sourceKey,
          syncSourceType: 'kanboard', archived: false, deletedAt: null, ...scopedCards };
        const cards = await Cards.find(scope, { transform: null, fields: { syncExternalId: 1, 'syncLastSource.kanboardFields': 1, customFields: 1 } }).fetchAsync();
        let updated = 0;
        for (const card of cards) {
          const changes = kanboardFieldChanges(card, tasks.get(card.syncExternalId), definitions);
          if (!changes) continue;
          await assertCurrent();
          const selector = { ...scope, _id: card._id, syncExternalId: card.syncExternalId,
            ...exactFieldSelector(card, ['customFields']),
            'syncLastSource.kanboardFields': { $eq: card.syncLastSource.kanboardFields } };
          // As in the text merge, compare the exact server snapshot. The
          // normal driver still checks the actor's field write permissions.
          const updateCount = await fieldReadContext.exit(() =>
            Cards.updateAsync(selector, { $set: changes }, SYNC_TEXT_WRITE_OPTIONS));
          if (!updateCount) throw new Error('The synced card changed.');
          updated++;
          scopedUpdates?.add(card._id);
        }
        return updated;
      }, 'Kanboard custom fields did not finish. Retry Sync.']);
    }
    if (hierarchySelected) {
      steps.push(['hierarchyFieldsRefreshed', async () => {
        await assertHierarchyAccess();
        const matches = await matchingOpenProjectHierarchyFields(list.boardId, parsed.tasks, sourceKey);
        const definitions = new Map();
        let catalogsUpdated = 0;
        for (const { source: field, destination, selected, bind, requireBinding, bindEmpty } of matches) {
          const { definition, changed } = await mergeOpenProjectHierarchyChoices(
            list.boardId, field, destination, assertHierarchyAccess, { selected: scopedRun ? selected : undefined, bind, requireBinding, bindEmpty });
          const resource = openProjectChoiceResource(definition);
          if (resource && resource === openProjectChoiceResource(field)) definitions.set(field.name, definition);
          if (changed) catalogsUpdated++;
        }
        result = { ...result, hierarchyCardsUpdated: await syncOpenProjectHierarchySelections({
          list, sourceKey, tasks: parsed.tasks, definitions, assertCurrent: assertHierarchyAccess,
          ...(scopedRun ? { cardScope: scopedCards, markChanged: id => scopedUpdates.add(id) } : {}),
        }) };
        return scopedRun ? catalogsUpdated : definitions.size;
      }, 'OpenProject custom fields did not finish. Retry Sync.']);
    }
    if (openProjectEntries) {
      steps.push(['timeEntriesUpdated', async () => {
        let updated = 0;
        const scope = { boardId: list.boardId, listId: list._id, syncSourceKey: sourceKey, syncSourceType: 'openproject', ...scopedCards };
        const cards = await Cards.find({ ...scope, syncExternalId: { $in: [...openProjectEntries.keys()] } }, {
          fields: { syncExternalId: 1, openProjectTimeEntries: 1, openProjectTimeEntriesOmitted: 1 },
        }).fetchAsync();
        for (const card of cards) {
          const entries = openProjectEntries.get(card.syncExternalId);
          if (!entries || sameOpenProjectTimeEntries(card, entries)) continue;
          await assertCurrent();
          const modified = await Cards.updateAsync({ ...scope, _id: card._id, syncExternalId: card.syncExternalId },
            { $set: { openProjectTimeEntries: entries.entries, openProjectTimeEntriesOmitted: entries.omitted } }, SYNC_TEXT_WRITE_OPTIONS);
          if (!modified) throw new Error('The synced card moved.');
          scopedUpdates?.add(card._id);
          updated++;
        }
        return updated;
      }, 'OpenProject time entries did not finish; the next Sync tries again.']);
    }
    for (const collection of jiraCollections) {
      const { rows, cardField, resultField } = collection;
      steps.push([resultField, async () => {
        if (!rows.size) return 0;
        const scope = { boardId: list.boardId, listId: list._id, syncSourceKey: sourceKey,
          syncSourceType: 'jira', archived: false, deletedAt: null, ...scopedCards };
        const webLinks = collection.field === 'jiraWebLinks';
        const cards = await Cards.find({ ...scope, syncExternalId: { $in: [...rows.keys()] } }, {
          fields: { syncExternalId: 1, [cardField]: 1, ...(webLinks ? { description: 1 } : {}) },
        }).fetchAsync();
        let updated = 0;
        for (const card of cards) {
          if (!jiraCollectionChanged(collection, card)) continue;
          const values = rows.get(card.syncExternalId);
          const selector = { ...scope, _id: card._id, syncExternalId: card.syncExternalId };
          const modifier = values.length ? { $set: { [cardField]: values } } : { $unset: { [cardField]: '' } };
          if (webLinks) {
            const description = jiraDescriptionWithoutLinks(card.description, jiraRemoteLinkRecords(card[cardField]));
            if (description !== card.description) {
              // Strip only the exact old generated footer, and retry if the description changed concurrently.
              selector.description = card.description;
              modifier.$set = { ...modifier.$set, description };
            }
          }
          await assertCurrent();
          const modified = await Cards.updateAsync(selector, modifier, SYNC_TEXT_WRITE_OPTIONS);
          if (!modified) throw new Error('The synced card moved.');
          scopedUpdates?.add(card._id);
          updated += 1;
        }
        return updated;
      }, collection.field === 'jiraHistory' ? 'Jira history did not finish; the next Sync tries again.'
        : 'Jira web links did not finish; the next Sync tries again.']);
    }
    const syncPeople = (snapshots, resultField, ownershipField, memberField, errorMessage) => {
      if (!snapshots?.size) return;
      steps.push([resultField, async () => {
        const { exactFieldSelector } = require('/models/lib/exactFieldSelector');
        const { members, membersByEmail } = await readSyncPeople(list.boardId, memberField);
        const scope = { boardId: list.boardId, listId: list._id, syncSourceKey: sourceKey,
          syncSourceType: source.type, archived: false, deletedAt: null, ...scopedCards };
        const cards = await Cards.find({ ...scope, syncExternalId: { $in: [...snapshots.keys()] } }, {
          transform: null, fields: { syncExternalId: 1, [memberField]: 1, [ownershipField]: 1 },
        }).fetchAsync();
        let updated = 0;
        for (const card of cards) {
          const changes = planSyncMembers(card, snapshots.get(card.syncExternalId), membersByEmail, ownershipField, memberField);
          if (!changes) continue;
          await assertCurrent();
          if (!await Boards.findOneAsync({ _id: list.boardId, members }, { fields: { _id: 1 } })) {
            throw new Error('The board membership changed.');
          }
          const modified = await Cards.updateAsync({ ...scope, _id: card._id, syncExternalId: card.syncExternalId,
            ...exactFieldSelector(card, [memberField, ownershipField]) }, { $set: changes });
          if (!modified) throw new Error('The synced card membership changed.');
          scopedUpdates?.add(card._id);
          updated += 1;
        }
        return updated;
      }, errorMessage]);
    };
    if (peopleSnapshots?.size) {
      const [provider, resultField, ownershipField] = MEMBER_SYNC_DETAILS[source.type];
      syncPeople(peopleSnapshots, resultField, ownershipField, 'members',
        provider + ' members did not finish; the next Sync tries again.');
    }
    syncPeople(watcherSnapshots, 'openProjectWatchersUpdated', 'openProjectSyncedWatcherIds',
      'watchers', 'OpenProject watchers did not finish; the next Sync tries again.');
    if (jiraVoterSnapshots?.size) {
      steps.push(['jiraVotersUpdated', async () => {
        const { exactFieldSelector } = require('/models/lib/exactFieldSelector');
        const { members, idsFor } = await readJiraVoterMappings(list.boardId, source);
        const scope = { boardId: list.boardId, listId: list._id, syncSourceKey: sourceKey,
          syncSourceType: 'jira', archived: false, deletedAt: null, ...scopedCards };
        const cards = await Cards.find({ ...scope, syncExternalId: { $in: [...jiraVoterSnapshots.keys()] } }, {
          fields: { syncExternalId: 1, jiraSyncedVoterIds: 1 },
        }).fetchAsync();
        let updated = 0;
        for (const card of cards) {
          const ids = jiraVoterChanges(card, jiraVoterSnapshots.get(card.syncExternalId), idsFor);
          if (!ids) continue;
          await assertCurrent();
          if (!await Boards.findOneAsync({ _id: list.boardId, members }, { fields: { _id: 1 } })) {
            throw new Error('The board membership changed.');
          }
          const modified = await Cards.updateAsync({ ...scope, _id: card._id, syncExternalId: card.syncExternalId,
            ...exactFieldSelector(card, ['jiraSyncedVoterIds']) },
            ids.length ? { $set: { jiraSyncedVoterIds: ids } } : { $unset: { jiraSyncedVoterIds: '' } });
          if (!modified) throw new Error('The synced card changed.');
          scopedUpdates?.add(card._id);
          updated += 1;
        }
        return updated;
      }, 'Jira voters did not finish; the next Sync tries again.']);
    }
    if (todoistOccurrenceTasks) steps.push(['todoistOccurrencesUpdated',
      ({ list, sourceKey, assertCurrent }) => syncTodoistOccurrences({
        list, sourceKey, source, sourceTasks: todoistOccurrenceTasks, assertCurrent,
        ...(scopedRun ? { cardScope: { _id: scopedCards._id, deletedAt: null,
          ...(targetSwimlane ? { swimlaneId: targetSwimlane.swimlaneId } : {}) },
        markChanged: id => scopedUpdates.add(id) } : {}),
      }), 'Todoist occurrences did not finish; the next Sync tries again.']);
    if (dependencies && (!scopedRun || scopedDependencies)) steps.push(['dependenciesUpdated',
      options => syncDependencies({ ...options, requireComplete: requireCompleteDependencies,
        notionCrossSources: source.type === 'notionapi',
        ...(scopedDependencies ? { tasks: structureTasks, cardScope: scopedCards,
          markChanged: id => scopedUpdates.add(id) } : {}) }),
      'Dependencies did not finish; the next Sync tries again.']);
    if (subtasks && (!scopedRun || scopedSubtasks)) steps.push(['subtasksUpdated',
      options => syncSubtasks({ ...options, sourceType: source.type, googleTaskParentSince: source.googleTaskParentWriteBackSince,
        ...(scopedSubtasks ? { tasks: structureTasks, cardScope: scopedCards,
          markChanged: id => scopedUpdates.add(id) } : {}) }),
      'Subtasks did not finish; review the card hierarchy before retrying Sync.']);
    if (source.type === 'googletasks' && source.fields?.includes('taskOrder')) {
      steps.push(['taskOrderUpdated',
        options => syncGoogleTaskOrder({ ...options, since: source.googleTaskOrderWriteBackSince,
          ...(scopedGoogleOrder ? { tasks: structureTasks, cardScope: scopedCards,
            markChanged: id => scopedUpdates.add(id) } : {}) }),
        'Task order did not finish; the next Sync tries again.']);
    }
    for (const [field, run, error] of steps) {
      try {
        const changed = await run({ list, sourceKey, tasks: parsed.tasks, assertCurrent, preserveMissing: source.type !== 'asana' });
        result = { ...result, [field]: changed };
      } catch (e) {
        if (e instanceof Meteor.Error) throw e;
        await assertCurrent();
        if (scopedRun) return { ...result, error };
        const statusSelector = { ...listSelector, 'syncSource.lastSyncedAt': now };
        delete statusSelector.syncSource;
        await Lists.updateAsync(statusSelector, { $set: { 'syncSource.lastSyncError': error } });
        return { ...result, error };
      }
    }
    if (scopedUpdates) result = { ...result, updated: scopedUpdates.size,
      ...(scopedWriteBackError ? { error: scopedWriteBackError } : {}) };
    const selectedComments = COMMENT_SYNC_SOURCES.includes(source.type) && source.fields?.includes('comments');
    const selectedLabels = selectedSourceLabels;
    const selectedAttachments = ['taiga', 'fizzyapi', 'openproject', 'basecamp', 'jira'].includes(source.type) && source.fields?.includes('attachments');
    const selectedChecklists = Boolean(sourceChecklistSync[source.type]) && source.fields?.includes('checklists');
    if (!source.issueDetails && !selectedComments && !selectedLabels && !selectedAttachments && !selectedChecklists) return result;
    try {
      await assertCurrent();
      const details = await syncIssueDetails({ list, source, sourceKey, tasks: parsed.tasks, actorId: runActor, assertCurrent, credential, jiraLabelSnapshots, msTodoLabelSnapshots, plankaLabelSnapshots, jiraProjectComponents,
        ...(scopedRun ? { cardScope: scopedCards, markChanged: id => scopedUpdates.add(id) } : {}) });
      return { ...result, details, ...(scopedUpdates ? { updated: scopedUpdates.size } : {}) };
    } catch (e) {
      if (selectedComments || selectedLabels || selectedChecklists) {
        if (e instanceof Meteor.Error) throw e;
        await assertCurrent();
        const error = selectedChecklists ? 'Source checklists or other selected details did not finish; the next Sync tries again.'
          : selectedLabels ? 'Source labels or comments did not finish; the next Sync tries again.'
            : 'Task comments did not finish; the next Sync tries again.';
        if (scopedRun) return { ...result, error };
        const statusSelector = { ...listSelector, 'syncSource.lastSyncedAt': now };
        delete statusSelector.syncSource;
        await Lists.updateAsync(statusSelector, { $set: { 'syncSource.lastSyncError': error } });
        return { ...result, error };
      }
      if (scopedRun) return { ...result, error: 'Repository issue details did not finish; the next Sync tries again.' };
      console.error('listSync: issue details stopped for list', list._id, String((e && (e.code || e.message)) || e).slice(0, 120));
      await Lists.updateAsync(listSelector, { $set: { 'syncSource.lastSyncError':
        'Comments, labels, state and files did not finish; the next Sync tries again.' } });
      return result;
    }
  };
  if (planningCreate.length || releaseMetadataUpdates.length || sprintMetadataUpdates.length ||
      (scopedRun && planningFields.length && plan.toUpdate.some(row => row.changes.scrum))) {
    // The board must still take planning when its records are made; the card
    // writes below compare each card's planning themselves.
    if (await planningUnavailable(board)) {
      const error = 'Scrum planning changed while syncing; retry sync.';
      await assertCurrent();
      if (!scopedRun) await Lists.updateAsync(listSelector, { $set: { 'syncSource.lastSyncError': error } });
      return { error };
    }
    await assertCurrent();
    await createPlanningRecords({ boardId: list.boardId, create: planningCreate, releaseMetadataUpdates, sprintMetadataUpdates, actorId: runActor, now, assertCurrent });
  }
  // Only when something is created: finding the default swimlane may create one.
  const swimlaneId = plan.toCreate.length ? list.swimlaneId || (board && (await board.getDefaultSwimlineAsync())._id) || '' : '';
  const creationDocument = (task, cardId) => ({
    _id: cardId,
    title: task.title || (task.externalId === discussionId ? parsed.board.name : 'Imported item'),
    description: task.description || '',
    ...(task.spentTime !== undefined ? { spentTime: task.spentTime } : {}),
    ...syncValueChanges(Object.fromEntries(['estimate', 'dueDate', 'startDate', 'reminderDate', 'dueComplete', ...MAPPED_FIELDS].filter(field => task[field] !== undefined).map(field => [field, task[field]])), null, estimateMapping, timeMappings),
    listId: list._id,
    swimlaneId,
    boardId: list.boardId,
    sort: -1,
    dateLastActivity: now,
    syncExternalId: String(task.externalId),
    syncSourceType: source.type,
    syncSourceKey: sourceKey,
    syncLastSource: {
      ...syncTimeBaseline(task, timeMappings),
      ...(task.dueDate !== undefined ? { dueDate: task.dueDate } : {}),
      ...(task.dueComplete !== undefined ? { dueComplete: task.dueComplete } : {}),
      ...(task.startDate !== undefined ? { startDate: task.startDate, ...(task.startDateMapping ? { startDateMapping: task.startDateMapping } : {}) } : {}),
      ...(task.reminderDate !== undefined ? { reminderDate: task.reminderDate } : {}),
      ...(task.title !== undefined ? { title: task.title } : {}),
      ...(task.description !== undefined ? setSyncDescriptionBaseline({}, source.type, task.description) : {}),
      ...(task.spentTime !== undefined ? { spentTime: task.spentTime } : {}),
      ...(task.estimate !== undefined ? { estimate: task.estimate, estimateMapping: estimateMapping.identity } : {}),
      ...(creationPlanning.get(String(task.externalId))?.baseline || {}),
    },
    // The issue's sprint and releases, as a new card's first planning.
    ...(creationPlanning.get(String(task.externalId))?.changes || {}),
  });

  // Durable path (maintainer decision of 2026-09-30): through the write-ahead
  // journal, with History, activities and effects replayed after a restart -
  // when the board enabled Sync effects and every rule action has a durable
  // adapter (server/lib/listSyncSteps.js). Otherwise the direct writes below.
  const trigger = scheduled ? 'scheduled' : 'manual';
  const actorId = runActor;
  const decision = await durableSyncDecision({ list, board, trigger, actorId });
  if (decision.eligible) {
    const creations = plan.toCreate.map(task => {
      const cardId = creationTargets.get(String(task.externalId)).targetId;
      return { cardId, document: creationDocument(task, cardId) };
    });
    try {
      await runDurableListSync({ list, trigger, actorId, lease: { assertCurrent }, plan, creations,
        fetched: existingCards, estimateMapping, timeMappings, now, scoped: Boolean(scopedRun) });
    } catch (e) {
      if (e?.error === 'sync-busy' || e?.error === 'sync-lease-lost') throw e;
      const code = e?.code || e?.message || '';
      // The code only - never card values or provider text.
      console.error('listSync: durable run stopped for list', list._id, String(code).slice(0, 120));
      // An earlier operation of this list that cannot be replayed blocks every
      // new run until an administrator discards it (server/lib/listSyncStuck.js).
      const error = e?.listSyncStuck
        ? 'An earlier Sync of this list cannot be finished, so Sync is blocked. An administrator can review and discard it in Admin Panel → Problems → Recovery.'
        : code === 'sync-operation-local-state-changed'
        ? 'Sync creation conflict: a card for this source item already exists. Retry Sync to review a replacement in the Sync popup.'
        : ['sync-card-changed', 'sync-operation-write-unconfirmed'].includes(code)
          ? 'Sync card changed while applying updates; retry sync.'
          : 'Sync did not finish; its saved progress resumes automatically.';
      await assertCurrent();
      if (!scopedRun) await Lists.updateAsync(listSelector, { $set: { 'syncSource.lastSyncError': error } });
      return { error };
    }
    await assertCurrent();
    if (!scopedRun) await Lists.updateAsync(listSelector, {
      $set: { 'syncSource.lastSyncedAt': now, 'syncSource.lastSyncError': '',
        ...(notionBodyAfter !== undefined ? { 'syncSource.notionBodyAfter': notionBodyAfter } : {}) },
    });
    return withSourceDetails({ created: plan.toCreate.length, updated: plan.toUpdate.length, archived: plan.toArchive.length, durable: true,
      ...(planningSkipped ? { planningSkipped } : {}) });
  }

  for (const task of plan.toCreate) {
    const target = creationTargets.get(String(task.externalId));
    const cardId = target.targetId;
    try {
      // eslint-disable-next-line no-await-in-loop
      await assertCurrent();
      if ((await readSyncTarget(ListSyncTargets, list._id, sourceKey, task.externalId)).targetId !== cardId) {
        return { error: 'The replacement target changed. Run Sync again.' };
      }
      await Cards.insertAsync(creationDocument(task, cardId), SYNC_TEXT_WRITE_OPTIONS);
    } catch (e) {
      // A second worker or a retry after a card move must not create a new
      // target or overwrite the existing card. Never treat a duplicate as a
      // successful reconciliation: its contents may have changed meanwhile.
      if (e.code !== 11000 || !await Cards.findOneAsync({ _id: cardId })) throw e;
      const error = 'Sync creation conflict: a card for this source item already exists. Retry Sync to review a replacement in the Sync popup.';
      await assertCurrent();
      await Lists.updateAsync(listSelector, { $set: { 'syncSource.lastSyncError': error } });
      return { error };
    }
  }

  for (const update of plan.toUpdate) {
    const cardChanges = update.changes;
    // eslint-disable-next-line no-await-in-loop
    if (Object.keys(cardChanges).length) {
      // eslint-disable-next-line no-await-in-loop
      const previous = existingById.get(update.cardId);
      await assertCurrent();
      // Compare the trusted snapshot without rewriting its custom-field array.
      const selector = syncTextSelector(previous, list.boardId, list._id);
      if (scopedRun) selector.deletedAt = null;
      if (targetSwimlane) selector.swimlaneId = targetSwimlane.swimlaneId;
      const changed = await fieldReadContext.exit(() => Cards.updateAsync(selector, { $set: { ...syncValueChanges(cardChanges, previous, estimateMapping, timeMappings), dateLastActivity: now } }, SYNC_TEXT_WRITE_OPTIONS));
      if (!changed) {
        const error = 'Sync card changed while applying updates; retry sync.';
        await assertCurrent();
        if (!scopedRun) await Lists.updateAsync(listSelector, { $set: { 'syncSource.lastSyncError': error } });
        return { error };
      }
      // A planning change is Scrum History's, as a manual one is.
      if (Object.hasOwn(cardChanges, 'scrum')) {
        const placed = await Cards.findOneAsync(update.cardId, { fields: { swimlaneId: 1 } });
        await recordPlanningHistory({ card: { ...previous, boardId: list.boardId, listId: list._id,
          swimlaneId: placed?.swimlaneId }, scrum: cardChanges.scrum, actorId: runActor });
      }
    }

  }

  for (const cardId of plan.toArchive) {
    const previous = existingById.get(cardId);
    await assertCurrent();
    const selector = syncTextSelector(previous, list.boardId, list._id);
    if (scopedRun) selector.deletedAt = null;
    if (targetSwimlane) selector.swimlaneId = targetSwimlane.swimlaneId;
    const changed = await fieldReadContext.exit(() => Cards.updateAsync(selector, {
      $set: { archived: true, archivedAt: now,
        ...(['todoistapi', 'googletasks', 'mstodo', 'trellolist'].includes(source.type) ? { syncArchivedFromSourceAt: now } : {}) },
    }));
    if (!changed) {
      const error = 'Sync card changed while archiving; retry sync.';
      await assertCurrent();
      if (!scopedRun) await Lists.updateAsync(listSelector, { $set: { 'syncSource.lastSyncError': error } });
      return { error };
    }
  }

  await assertCurrent();
  if (!scopedRun) await Lists.updateAsync(listSelector, {
    $set: { 'syncSource.lastSyncedAt': now, 'syncSource.lastSyncError': '',
      ...(notionBodyAfter !== undefined ? { 'syncSource.notionBodyAfter': notionBodyAfter } : {}) },
  });

  return withSourceDetails({
    created: plan.toCreate.length,
    updated: plan.toUpdate.length,
    archived: plan.toArchive.length,
    ...(planningSkipped ? { planningSkipped } : {}),
  });
}

export async function scanListSync() {
  const lists = await Lists.find({
    'syncSource.type': { $exists: true },
    'syncSource.enabled': { $ne: false },
    archived: false,
  }).fetchAsync();
  for (const list of lists) {
    try {
      // eslint-disable-next-line no-await-in-loop
      await syncOneList(list, { scheduled: true });
    } catch (e) {
      // Never let one broken list's sync stop the rest.
      // eslint-disable-next-line no-console
      console.error('listSync: error syncing list', list._id, e);
    }
  }
}

// scanListSync runs every 15 minutes. Most installations have no synced list
// at all, yet without this index every pass read the whole lists collection to
// find none (115,000 lists in one report). The partial index holds only synced
// lists, so the pass reads just those. Its own startup, so the jobs below are
// scheduled whatever happens to the index.
Meteor.startup(async () => {
  await ensureIndex(Lists, { archived: 1, 'syncSource.type': 1 },
    { partialFilterExpression: { 'syncSource.type': { $exists: true } } });
});

Meteor.startup(async () => {
  try {
    await ensureIndex(ListSyncCredentials, { listId: 1, _id: 1 });
    SyncedCron.add({
      name: 'wekan-list-sync-credential-cleanup',
      schedule(parser) { return parser.text('every 1 hour'); },
      async job() {
        try {
          const result = await sweepSyncCredentials({ lists: Lists, credentials: ListSyncCredentials,
            cursor: ListSyncCredentials.rawCollection().find({}, { projection: { _id: 1, listId: 1, incarnation: 1, configurationId: 1 } })
              .sort({ listId: 1 }).batchSize(100) });
          if (result.failed) console.error('listSync: credential cleanup failed for some lists; retrying on the next sweep.');
          return result;
        } catch (_) {
          console.error('listSync: credential cleanup scan failed; retrying on the next sweep.');
          return { failed: true };
        }
      },
    });
    // Durable Sync operations interrupted by a restart resume here, from their
    // saved plans (server/lib/listSyncApplication.js).
    SyncedCron.add({
      name: 'wekan-list-sync-replay',
      schedule(parser) { return parser.text('every 1 minute'); },
      async job() {
        try { return await replayStoredListSync(); }
        catch (_) { console.error('listSync: replay scan failed; retrying on the next pass.'); return { failed: true }; }
      },
    });
    SyncedCron.add({
      name: 'wekan-list-sync',
      schedule(parser) {
        return parser.text('every 15 minutes');
      },
      job() {
        return scanListSync();
      },
    });
  } catch (e) {
    // eslint-disable-next-line no-console
    console.error('listSync: failed to register cron job', e);
  }
});
