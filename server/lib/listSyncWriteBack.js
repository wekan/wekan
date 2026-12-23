import { fetchForSync as fetchBasecamp, writeCardFields as writeBasecampCardFields, writeTodoCompletion as writeBasecampTodoCompletion } from '/models/lib/apiImport/basecamp';
import { parseBasecampApi } from '/models/lib/basecampApiFormat';
import { planOpenProjectCustomEdits, sameOpenProjectCustomDefinitions } from '/server/lib/openProjectHierarchyChoices';
import { JIRA_SYNC_TEXT_FIELDS, JIRA_SYNC_PEOPLE_FIELDS, validJiraResolution } from '/models/lib/jiraSyncTextFields';
import { fieldReadContext } from '/server/lib/adminFieldReadContext';
// #2698: List Sync writes what members changed in WeKan back to GitLab
// (syncSource.writeBack; models/lib/listSyncWriteBack.js decides what). Run
// by server/listSync.js before the run fetches, inside the list's Sync
// reservation, so the reconcile that follows reads GitLab as it is after
// these writes.
//
// Every write is fenced by the reservation check right before it, and what
// it changes on the WeKan side - the card's baseline, the close flag, the
// comment's note id - is written only while the card or comment is still as
// the plan read it. A write that GitLab took but WeKan could not record is
// not lost: the next run sees GitLab and WeKan agreeing (text), the issue
// closed (close) - only a comment could be sent a second time.
import { fetchForSync as fetchTodoist, updateTask as updateTodoistTask, assertTodoistTaskScope, addComment as addTodoistComment, setTaskClosed as setTodoistTaskClosed, completeRecurringOccurrence, recurringOccurrence } from '/models/lib/apiImport/todoistapi';
import { writeGoogleTaskOrder } from '/server/lib/listSyncGoogleTaskOrderWriteBack';
import { fetch as fetchGoogleTasks, patchTask as patchGoogleTask, moveTask as moveGoogleTask } from '/models/lib/apiImport/googletasks';
import { parseGoogleTasksApi, linkLines, dueDate } from '/models/lib/googletasksApiFormat';
import { fetch as fetchMicrosoftToDo, patchTask as patchMicrosoftTask, fetchCategoryNames } from '/models/lib/apiImport/mstodo';
import { parseMicrosoftTodoApi, mstodoLinkedResources, mstodoDate, mstodoReminderDate, microsoftTodoSyncDates, addMicrosoftTodoSyncDates } from '/models/lib/mstodoApiFormat';
import { planMicrosoftTodoLabelPatch } from '/models/lib/mstodoLabelWriteBack';
import { fetchForSync as fetchTeamworkProject, updateTask as updateTeamworkTask, teamworkWriteEstimateMinutes } from '/models/lib/apiImport/teamworkapi';
import { parseTeamworkApi } from '/models/lib/teamworkApiFormat';
import { fetchForSync as fetchPlannerProject, updatePlannerTask, updatePlannerDescription } from '/models/lib/apiImport/plannerapi';
import { prepareUpdates as prepareMicrosoftListUpdates } from '/models/lib/apiImport/mslistsapi';
import { parseMsListsApi } from '/models/lib/msListsApiFormat';
import { parsePlannerApi, plannerPlainDescription } from '/models/lib/plannerApiFormat';
import { fetchForSync as fetchMeisterTaskProject, updateTask as updateMeisterTask } from '/models/lib/apiImport/meistertaskapi';
import { parseMeisterTaskApi } from '/models/lib/meisterTaskApiFormat';
import { fetchForSync as fetchVikunjaProject, updateTask as updateVikunjaTask, vikunjaCanWriteCompletion } from '/models/lib/apiImport/vikunjaapi';
import { parseVikunjaApi, vikunjaHtmlToText } from '/models/lib/vikunjaFormat';
import { fetchForSync as fetchKanboardProject, updateTask as updateKanboardTask } from '/models/lib/apiImport/kanboard';
import { fetch as fetchTrelloList, updateCard as updateTrelloCard } from '/models/lib/apiImport/trellolist';
import { mappedListSourceKeyPattern } from '/models/lib/listSyncSourceIdentity';
import { writePlankaChecklistEdits } from '/server/lib/plankaSyncChecklists';
import { PlankaCommentDeletes, plankaCommentTextHash } from '/server/lib/plankaCommentDeletes';
import { writeCardChanges } from '/models/lib/apiImport/planka';
import { addPlankaSyncDueComplete, addPlankaSyncDueDates, addPlankaSyncSpentTime, plankaSyncLabelState, plankaStopwatchForHours, parsePlankaApi, plankaDueCompleteField } from '/models/lib/plankaApiFormat';
import { addTrelloSyncDates, parseTrelloListApi } from '/models/lib/trelloListApiFormat';
import { apiSyncCredentials } from '/models/lib/apiSyncSources';
import { parseTodoistApi } from '/models/lib/todoistApiFormat';
import { apiImportRequest } from '/server/lib/apiImportRequest';
import { isSandstormServer } from '/server/sandstormEgress';
import Cards from '/models/cards';
import ScrumReleases from '/models/scrumReleases';
import ScrumSprints from '/models/scrumSprints';
import { planningUnavailable } from '/server/lib/listSyncPlanning';
import Boards from '/models/boards';
import CardComments from '/models/cardComments';
import TimeEntries from '/models/timeEntries';
import { fetchGitlabIssues, fetchGitlabIssue, gitlabWrite, fetchOpenProjectWorkPackages, updateOpenProjectWorkPackage, fetchJiraIssues, isJiraCloud, updateJiraIssue, transitionJiraIssue, moveJiraIssueSprint, updateJiraCatalogSprint, updateSyncCatalogVersion, updateJiraIssueLabels, updateJiraIssuePriority, updateJiraIssueOptions, addJiraIssueComment, updateJiraIssueComment, addJiraServiceRequestComment, addOpenProjectComment, addOpenProjectTimeEntry, removeOpenProjectTimeEntry, updateOpenProjectTimeEntry } from '/server/lib/listSyncFetch';

const { createHash, randomUUID } = require('node:crypto');
const { todoistDiscussionId } = require('/models/lib/apiSyncSources');
const { planOpenProjectLabelWriteBack, planOpenProjectObservedVersionWriteBack, planOpenProjectCategoryLabelWriteBack, planOpenProjectSingleLabelWriteBack } = require('/models/lib/openProjectVersions');
const { planOpenProjectReleaseWriteBack, planOpenProjectSprintWriteBack, planJiraReleaseWriteBack, planJiraSprintWriteBack, planGitlabWriteBack, gitlabRequest, planTodoistTextWriteBack, planTaskTextWriteBack, MAX_WRITES_PER_RUN } = require('/models/lib/listSyncWriteBack');
const { parseGitlab, parseOpenProject, parseJira, parseKanboard, kanboardTaskLinkFooter } = require('/models/lib/externalParsers');
const { openProjectTimeEntryBaseline } = require('/models/lib/openProjectTimeEntryWriteBack');
const { exactFieldSelector } = require('/models/lib/exactFieldSelector');
const { planPlankaLabelChanges } = require('/models/lib/plankaLabelWriteBack');
const { planGoogleTaskParentMove } = require('/models/lib/googleTaskParentWriteBack');

/**
 * Write one list's WeKan changes back to GitLab.
 *   list, source, sourceKey, credential   the list and its selected Sync settings
 *   assertCurrent                          the reservation check
 *   readIssues, write                      GitLab reads and writes (tests replace them)
 * Returns { text, closed, reopened, comments, skipped }.
 */
export async function writeBackToGitlab({ list, source, sourceKey, credential, assertCurrent, cardScope,
  readIssues = fetchGitlabIssues, readIssue = fetchGitlabIssue, write = gitlabWrite }) {
  const counts = { text: 0, closed: 0, reopened: 0, comments: 0, skipped: 0 };
  if (!source || source.writeBack !== true || source.type !== 'gitlab' || !source.writeBackSince) return counts;
  // The write-back comparison uses issue fields. Resolve profiles on the
  // subsequent read, when Sync can apply the memberships.
  const issues = await readIssues({ ...source, issueDetails: false,
    fields: source.fields?.filter(field => field !== 'repositoryPeople') }, credential);
  const listScope = { boardId: list.boardId, listId: list._id, syncSourceKey: sourceKey };
  const scope = { ...listScope, ...cardScope };
  const cards = await Cards.find({ ...scope, syncExternalId: { $exists: true } },
    { fields: { _id: 1, syncExternalId: 1, title: 1, description: 1, archived: 1, archivedAt: 1, syncLastSource: 1, syncClosedByWeKan: 1, syncArchivedFromSourceAt: 1 } }).fetchAsync();
  if (!cards.length) return counts;
  const commentCards = cardScope ? cards.filter(card => !card.archived) : cards;
  const comments = await CardComments.find({ cardId: { $in: commentCards.map(card => card._id) }, syncCommentId: { $exists: false },
    createdAt: { $gte: new Date(source.writeBackSince) } }, { fields: { _id: 1, cardId: 1, text: 1, createdAt: 1 } }).fetchAsync();
  const { operations, skipped } = planGitlabWriteBack({ issues, cards, comments, since: source.writeBackSince,
    ...(cardScope ? { fields: source.fields, writeState: source.gitlabCompletionSince instanceof Date,
      stateSince: source.gitlabCompletionSince, restoreSince: source.gitlabCompletionSince } : {}) });
  counts.skipped = skipped;
  const cardById = new Map(cards.map(card => [card._id, card]));
  for (const operation of operations) {
    const card = cardById.get(operation.cardId);
    const [method, path, body] = gitlabRequest(operation);
    const cardIdentity = { ...scope, _id: card._id, syncExternalId: card.syncExternalId };
    const textSelector = { ...cardIdentity, ...exactFieldSelector(card, ['title', 'description', 'syncLastSource']) };
    const stateWrite = operation.kind === 'close' || operation.kind === 'reopen';
    const receiptSelector = { ...listScope, _id: card._id, syncExternalId: card.syncExternalId, deletedAt: null,
      ...exactFieldSelector(card, ['archivedAt', 'syncArchivedFromSourceAt', 'syncClosedByWeKan']) };
    if (cardScope) {
      if (stateWrite) {
        await assertCurrent();
        const currentIssue = await readIssue(source, credential, operation.iid);
        const expected = operation.kind === 'close' ? 'opened' : 'closed';
        if (Number(currentIssue?.iid) !== operation.iid || currentIssue.state !== expected) {
          throw new Error('GitLab issue changed while preparing write-back.');
        }
      }
      const selector = stateWrite ? { ...scope, ...receiptSelector, archived: card.archived }
        : operation.kind === 'text' ? textSelector : cardIdentity;
      if (!await Cards.findOneAsync(selector, { fields: { _id: 1 } })) continue;
      if (operation.kind === 'comment' && !await CardComments.findOneAsync({ _id: operation.commentId,
        cardId: card._id, text: operation.body, syncCommentId: { $exists: false } }, { fields: { _id: 1 } })) continue;
    }
    await assertCurrent();
    // eslint-disable-next-line no-await-in-loop
    const answer = await write(source, credential, method, path, body);
    if (cardScope && stateWrite) {
      const expected = operation.kind === 'close' ? 'closed' : 'opened';
      if (Number(answer?.iid) !== operation.iid || answer.state !== expected) {
        throw new Error('GitLab did not confirm the issue state.');
      }
      await assertCurrent();
      // A restore made while the close was in flight keeps the same archive timestamp.
      await Cards.updateAsync(receiptSelector, operation.kind === 'close'
        ? { $set: { syncClosedByWeKan: true } } : { $unset: { syncClosedByWeKan: '' } });
      counts[operation.kind === 'close' ? 'closed' : 'reopened'] += 1;
    } else if (operation.kind === 'text') {
      // The text both sides agree on now, as the next fetch will parse it.
      const parsed = parseGitlab([answer]).tasks[0] || {};
      const baseline = { ...(card.syncLastSource || {}) };
      if (operation.set.title !== undefined) baseline.title = parsed.title;
      if (operation.set.description !== undefined) baseline.description = parsed.description;
      // eslint-disable-next-line no-await-in-loop
      await Cards.updateAsync(textSelector, { $set: { syncLastSource: baseline } });
      card.syncLastSource = baseline;
      counts.text += 1;
    } else if (operation.kind === 'close') {
      // eslint-disable-next-line no-await-in-loop
      await Cards.updateAsync({ _id: card._id, boardId: list.boardId, listId: list._id, archived: true }, { $set: { syncClosedByWeKan: true } });
      counts.closed += 1;
    } else if (operation.kind === 'reopen') {
      // eslint-disable-next-line no-await-in-loop
      await Cards.updateAsync({ _id: card._id, boardId: list.boardId, listId: list._id, archived: { $ne: true } }, { $unset: { syncClosedByWeKan: '' } });
      counts.reopened += 1;
    } else if (operation.kind === 'comment') {
      if (answer && answer.id != null) {
        // eslint-disable-next-line no-await-in-loop
        await CardComments.updateAsync({ _id: operation.commentId, cardId: card._id, syncCommentId: { $exists: false } },
          { $set: { syncCommentId: String(answer.id) } });
      }
      counts.comments += 1;
    }
  }
  return counts;
}

export async function writeBackToTodoist({ list, source, sourceKey, credential, assertCurrent, cardScope, request = apiImportRequest }) {
  if (source.type !== 'todoistapi' || !source.writeBack || !source.writeBackSince) return;
  if (isSandstormServer()) throw new Error('Todoist Sync is not available in Sandstorm.');
  const projectId = source.projectKey;
  const raw = await fetchTodoist(credential, projectId, request);
  const { tasks } = parseTodoistApi(raw);
  const scope = { boardId: list.boardId, listId: list._id, syncSourceKey: sourceKey, ...cardScope };
  const discussionId = projectId.includes('/') ? null : todoistDiscussionId(projectId);
  const taskIds = tasks.map(task => task.externalId);
  const cards = await Cards.find({ ...scope, $and: [{ $or: [
    { syncExternalId: { $in: discussionId ? [...taskIds, discussionId] : taskIds } }, { syncClosedByWeKan: true },
  ] }] },
    { transform: null, fields: { syncExternalId: 1, title: 1, description: 1, archived: 1, archivedAt: 1,
      syncLastSource: 1, syncClosedByWeKan: 1, syncArchivedFromSourceAt: 1, syncTodoistOccurrence: 1 } }).fetchAsync();
  const textWrites = planTodoistTextWriteBack({ tasks, cards, fields: source.fields });
  for (const { card, body } of textWrites) {
    const selector = { ...scope, _id: card._id, ...exactFieldSelector(card,
      ['syncExternalId', 'title', 'description', 'archived', 'syncLastSource']) };
    await assertCurrent();
    if (!await Cards.findOneAsync(selector, { fields: { _id: 1 } })) continue;
    await assertCurrent();
    const task = await updateTodoistTask(credential, card.syncExternalId, projectId, request, body, async () => {
      await assertCurrent();
      if (!await Cards.findOneAsync(selector, { fields: { _id: 1 } })) throw new Error('Sync card changed while updating Todoist.');
    });
    const [parsed] = parseTodoistApi({ ...raw, tasks: [task] }).tasks;
    if (!parsed) throw new Error('Todoist did not return an active task');
    const baseline = { ...card.syncLastSource };
    if (body.content !== undefined && parsed.title === card.title) baseline.title = parsed.title;
    if (body.description !== undefined && parsed.description === card.description) baseline.description = parsed.description;
    await assertCurrent();
    await Cards.updateAsync(selector, { $set: { syncLastSource: baseline } }, { removeEmptyStrings: false, trimStrings: false });
  }
  const active = new Map(raw.tasks.map(task => [task.id, task]));
  const parents = new Set(raw.tasks.map(task => task.parent_id).filter(Boolean));
  const stateSince = source.todoistStateSince;
  const completionSince = cardScope ? source.todoistCompletionSince : stateSince;
  let writes = textWrites.length;
  for (const card of stateSince || completionSince ? cards : []) {
    if (writes >= MAX_WRITES_PER_RUN) break;
    const id = card.syncExternalId;
    if (!id || id === discussionId) continue;
    const task = active.get(id);
    const localArchive = card.archived === true &&
      card.archivedAt?.getTime() !== card.syncArchivedFromSourceAt?.getTime();
    const occurrence = card.syncTodoistOccurrence;
    if (stateSince && localArchive && card.archivedAt >= stateSince && !parents.has(id) && occurrence?.since?.getTime() === stateSince.getTime() &&
        recurringOccurrence(task) === occurrence.date) {
      const selector = { ...scope, _id: card._id, ...exactFieldSelector(card,
        ['syncExternalId', 'archived', 'archivedAt', 'syncArchivedFromSourceAt', 'syncTodoistOccurrence']) };
      // The archived timestamp marks this particular user action. The UUID
      // remains stable across retries, even after a lost response.
      const hex = createHash('sha256').update(JSON.stringify([
        'todoist-recurring-close', sourceKey, card._id, card.archivedAt, occurrence.date,
      ])).digest('hex');
      const commandId = `${hex.slice(0, 8)}-${hex.slice(8, 12)}-4${hex.slice(13, 16)}-8${hex.slice(17, 20)}-${hex.slice(20, 32)}`;
      await completeRecurringOccurrence({ credentials: credential, request, id, projectId,
        occurrence: occurrence.date, commandId, assertCurrent: async () => {
          await assertCurrent();
          if (!await Cards.findOneAsync(selector, { fields: { _id: 1 } })) {
            throw new Error('Sync card changed while completing a Todoist occurrence.');
          }
          await assertCurrent();
        },
      });
      writes += 1;
      continue;
    }
    if (!completionSince) continue;
    const close = localArchive && card.archivedAt >= completionSince &&
      !!task && !task.due?.is_recurring && !parents.has(id) && !occurrence;
    const reopen = card.archived !== true && card.syncClosedByWeKan === true &&
      (!cardScope || card.archivedAt >= completionSince);
    if (!close && !reopen) continue;
    const selector = { ...scope, _id: card._id, ...exactFieldSelector(card,
      ['syncExternalId', 'archived', 'archivedAt', 'syncClosedByWeKan', 'syncArchivedFromSourceAt']) };
    await assertCurrent();
    if (!await Cards.findOneAsync(selector, { fields: { _id: 1 } })) continue;
    await setTodoistTaskClosed(credential, id, projectId, request, close, async () => {
      await assertCurrent();
      // Record the intended close before sending it. If the response is lost,
      // restoring the card can still reopen the task that Todoist closed.
      const stillCurrent = close && !card.syncClosedByWeKan
        ? await Cards.updateAsync(selector, { $set: { syncClosedByWeKan: true } })
        : await Cards.findOneAsync(selector, { fields: { _id: 1 } });
      if (!stillCurrent) throw new Error('Sync card changed while writing back its state.');
      await assertCurrent();
    }, card.archivedAt);
    await assertCurrent();
    if (reopen) await Cards.updateAsync(selector, { $unset: { syncClosedByWeKan: '' } });
    writes += 1;
  }
  if (!source.fields?.includes('comments') || writes >= MAX_WRITES_PER_RUN) return;
  const byId = new Map(cards.filter(card => !card.archived &&
    (active.has(card.syncExternalId) || card.syncExternalId === discussionId)).map(card => [card._id, card]));
  const unsent = {
    boardId: list.boardId, cardId: { $in: [...byId.keys()] }, syncCommentId: { $exists: false },
    createdAt: { $gte: new Date(source.writeBackSince) },
  };
  const retrySince = new Date(Date.now() - 14 * 86400000);
  const expired = await CardComments.findOneAsync({ ...unsent, todoistSendStartedAt: { $lte: retrySince } },
    { fields: { _id: 1 } });
  const comments = await CardComments.find({ ...unsent, $or: [
    { todoistSendStartedAt: { $exists: false } }, { todoistSendStartedAt: { $gt: retrySince } },
  ] }, { fields: { cardId: 1, text: 1, todoistSendStartedAt: 1 },
    sort: { createdAt: 1, _id: 1 }, limit: MAX_WRITES_PER_RUN - writes }).fetchAsync();
  for (const comment of comments) {
    if (typeof comment.text !== 'string' || !comment.text.trim()) continue;
    const card = byId.get(comment.cardId);
    const started = comment.todoistSendStartedAt;
    const filter = { _id: comment._id, cardId: card._id, boardId: list.boardId, text: comment.text,
      syncCommentId: { $exists: false }, todoistSendStartedAt: started || { $exists: false } };
    await assertCurrent();
    if (!await Cards.findOneAsync({ ...scope, _id: card._id, syncExternalId: card.syncExternalId,
      archived: { $ne: true } }, { fields: { _id: 1 } })) continue;
    await assertTodoistTaskScope(credential, card.syncExternalId, projectId, request);
    const attemptedAt = started || new Date();
    if (!await CardComments.updateAsync(filter, { $set: { todoistSendStartedAt: attemptedAt } })) continue;
    const hex = createHash('sha256').update(JSON.stringify([sourceKey, card._id, comment._id])).digest('hex');
    const commandId = `${hex.slice(0, 8)}-${hex.slice(8, 12)}-4${hex.slice(13, 16)}-8${hex.slice(17, 20)}-${hex.slice(20, 32)}`;
    const target = card.syncExternalId === discussionId ? { project_id: projectId } : { item_id: card.syncExternalId };
    await assertCurrent();
    const syncCommentId = await addTodoistComment(credential, request, commandId, target, comment.text);
    await assertCurrent();
    await CardComments.updateAsync({
      _id: comment._id, boardId: list.boardId, cardId: card._id,
      syncCommentId: { $exists: false }, todoistSendStartedAt: attemptedAt,
    }, { $set: { syncCommentId }, $unset: { todoistSendStartedAt: '' } });
  }
  if (expired) throw new Error('A Todoist comment delivery is unconfirmed and its retry period has expired.');
}

export async function writeBackToGoogleTasks({ list, source, sourceKey, credential, assertCurrent, cardScope, request = apiImportRequest }) {
  if (source.type !== 'googletasks' || !source.writeBack || !source.writeBackSince) return;
  if (isSandstormServer()) throw new Error('Google Tasks Sync is not available in Sandstorm.');
  const raw = await fetchGoogleTasks(credential, source.projectKey, request);
  const targets = new Map();
  for (const taskList of raw.lists) {
    for (const task of taskList.tasks) {
      if (targets.has(task.id)) throw new Error('Google Tasks returned a repeated task ID across lists');
      targets.set(task.id, { listId: taskList.id, task });
    }
  }
  const orderSince = source.googleTaskOrderWriteBackSince;
  const syncOrder = orderSince instanceof Date && source.fields?.includes('taskOrder');
  const { tasks } = parseGoogleTasksApi(raw, { syncSubtasks: source.fields?.includes('subtasks'), syncOrder });
  const parentSince = source.googleTaskParentWriteBackSince;
  const syncParent = parentSince instanceof Date && source.fields?.includes('subtasks');
  const orderFields = syncOrder ? { sort: 1, swimlaneId: 1, syncSourceKey: 1, googleTaskOrderBaseline: 1 } : {};
  const parentFields = syncParent || syncOrder ? { parentId: 1, parentIds: 1, googleTaskParentBaseline: 1, deletedAt: 1 } : {};
  const syncDue = source.fields?.includes('dueDate');
  if (syncDue) {
    for (const { task } of targets.values()) {
      if (!task.deleted && dueDate(task.due) === undefined) throw new Error('Google Tasks returned an invalid due date');
    }
    for (const task of tasks) task.dueDate = task.date_due?.slice(0, 10) || '';
  }
  const listScope = { boardId: list.boardId, listId: list._id, syncSourceKey: sourceKey };
  const scope = { ...listScope, ...cardScope };
  const cards = (await Cards.find({ ...scope, syncExternalId: { $in: tasks.map(task => task.externalId) } },
    { transform: null, fields: { syncExternalId: 1, title: 1, description: 1, archived: 1, archivedAt: 1, syncLastSource: 1,
      syncClosedByWeKan: 1, syncArchivedFromSourceAt: 1, ...parentFields, ...orderFields, ...(syncDue ? { dueAt: 1 } : {}) } }).fetchAsync())
    .map(card => syncDue ? { ...card, dueDate: card.dueAt?.toISOString().slice(0, 10) || '' } : card);

  let writes = 0;
  for (const { card, body } of planTaskTextWriteBack({ tasks, cards, fields: source.fields })) {
    const { listId, task } = targets.get(card.syncExternalId);
    if (task.status === 'completed' || task.deleted) continue;
    const payload = {};
    if (body.title !== undefined) payload.title = body.title;
    if (body.description !== undefined && !task.assignmentInfo) {
      const links = linkLines(task.links).join('\n');
      const notes = card.description;
      // The parser adds source links to the display, but Google owns them.
      if (!links) payload.notes = notes;
      else if (notes === links) payload.notes = '';
      else if (notes.endsWith(`\n${links}`)) payload.notes = notes.slice(0, -(links.length + 1));
    }
    if (body.dueDate !== undefined) payload.due = body.dueDate ? `${body.dueDate}T00:00:00Z` : null;
    if (!Object.keys(payload).length) continue;

    const selector = { ...scope, _id: card._id, ...exactFieldSelector(card,
      ['syncExternalId', 'title', 'description', 'archived', 'syncLastSource', ...(syncDue ? ['dueAt'] : [])]) };
    await assertCurrent();
    if (!await Cards.findOneAsync(selector, { fields: { _id: 1 } })) continue;
    await assertCurrent();
    const answer = await patchGoogleTask(credential, listId, task, request, payload);
    writes += 1;
    targets.set(task.id, { listId, task: answer });
    const [parsed] = parseGoogleTasksApi({ googletasks: true, lists: [{ id: listId, tasks: [answer] }] }).tasks;
    const baseline = { ...card.syncLastSource };
    if (payload.title !== undefined && parsed.title === card.title) baseline.title = parsed.title;
    if (payload.notes !== undefined && parsed.description === card.description) baseline.description = parsed.description;
    if (payload.due !== undefined && (parsed.date_due?.slice(0, 10) || '') === card.dueDate) baseline.dueDate = card.dueDate;
    await assertCurrent();
    await Cards.updateAsync(selector, { $set: { syncLastSource: baseline } }, { removeEmptyStrings: false, trimStrings: false });
  }
  if (syncParent) {
    const parentCards = cardScope ? await Cards.find({ ...listScope, archived: { $ne: true }, deletedAt: null,
      syncSourceType: source.type, syncExternalId: { $in: tasks.map(task => task.externalId) },
    }, { transform: null, fields: { syncExternalId: 1 } }).fetchAsync() : cards;
    const counts = new Map();
    for (const card of parentCards) counts.set(card.syncExternalId, (counts.get(card.syncExternalId) || 0) + 1);
    const cardsById = new Map(parentCards.filter(card => !cardScope || counts.get(card.syncExternalId) === 1)
      .map(card => [card._id, card]));
    for (const card of cards) {
      if (writes >= MAX_WRITES_PER_RUN) break;
      const move = planGoogleTaskParentMove(card, cardsById, targets, parentSince);
      if (!move || !move.task.etag) continue;
      const tracked = ['syncExternalId', 'parentId', 'parentIds', 'archived', 'deletedAt', 'googleTaskParentBaseline'];
      await assertCurrent();
      if (!await Cards.findOneAsync({ ...scope, _id: card._id, ...exactFieldSelector(card, tracked) },
        { fields: { _id: 1 } })) continue;
      if (move.localParent && !await Cards.findOneAsync({ ...listScope, _id: move.localParent._id, deletedAt: null,
        archived: { $ne: true }, syncExternalId: move.localParent.syncExternalId }, { fields: { _id: 1 } })) continue;
      await assertCurrent();
      const task = await moveGoogleTask(credential, move.listId, move.task, request, { parent: move.parent });
      targets.set(task.id, { listId: move.listId, task });
      writes += 1;
    }
  }
  if (syncOrder && writes < MAX_WRITES_PER_RUN) {
    const orderCards = cardScope ? await Cards.find({ ...listScope, syncSourceType: source.type,
      syncExternalId: { $in: tasks.map(task => task.externalId) },
    }, { transform: null, fields: { syncExternalId: 1, archived: 1, ...orderFields, ...parentFields } }).fetchAsync() : cards;
    writes += await writeGoogleTaskOrder({ scope: listScope, sourceKey, since: orderSince, cards: orderCards,
      tasks, targets, credential, request, assertCurrent, remaining: MAX_WRITES_PER_RUN - writes,
      selected: cardScope ? new Set(cards.map(card => card.syncExternalId)) : undefined, cardScope });
  }
  const stateSince = cardScope ? source.googleTasksCompletionSince : source.googleTasksStateSince;
  for (const card of stateSince ? cards : []) {
    if (writes >= MAX_WRITES_PER_RUN) break;
    const { listId, task } = targets.get(card.syncExternalId);
    if (task.deleted || !['completed', 'needsAction'].includes(task.status) || (cardScope && !task.etag)) continue;
    const close = card.archived === true && task.status === 'needsAction' && card.archivedAt >= stateSince &&
      card.archivedAt?.getTime() !== card.syncArchivedFromSourceAt?.getTime();
    const reopen = card.archived !== true && card.syncClosedByWeKan === true &&
      (!cardScope || card.archivedAt >= stateSince);
    if (!close && !reopen) continue;
    const selector = { ...scope, _id: card._id, ...exactFieldSelector(card,
      ['syncExternalId', 'archived', 'archivedAt', 'syncClosedByWeKan', 'syncArchivedFromSourceAt']) };
    const claimClose = close && !card.syncClosedByWeKan;
    await assertCurrent();
    const stillCurrent = claimClose
      ? await Cards.updateAsync(selector, { $set: { syncClosedByWeKan: true } })
      : await Cards.findOneAsync(selector, { fields: { _id: 1 } });
    if (!stillCurrent) continue;
    if (close || task.status === 'completed') {
      await assertCurrent();
      try {
        await patchGoogleTask(credential, listId, task, request, { status: close ? 'completed' : 'needsAction' });
      } catch (error) {
        // A precondition failure confirms this request did not complete the task.
        if (claimClose && error.status === 412) {
          await assertCurrent();
          await Cards.updateAsync({ ...listScope, _id: card._id, syncExternalId: card.syncExternalId,
            archivedAt: card.archivedAt, syncClosedByWeKan: true }, { $unset: { syncClosedByWeKan: '' } });
        }
        throw error;
      }
      writes += 1;
    }
    await assertCurrent();
    if (reopen) await Cards.updateAsync(selector, { $unset: { syncClosedByWeKan: '' } });
  }
}

export async function writeBackToMicrosoftToDo({ list, source, sourceKey, credential, assertCurrent, msTodoLabelSnapshots, cardScope, request = apiImportRequest }) {
  if (source.type !== 'mstodo' || !source.writeBack || !source.writeBackSince) return;
  if (isSandstormServer()) throw new Error('Microsoft To Do Sync is not available in Sandstorm.');
  const raw = await fetchMicrosoftToDo(credential, source.projectKey, request);
  const targets = new Map();
  for (const taskList of raw.lists) {
    for (const task of taskList.tasks) {
      if (targets.has(task.id)) throw new Error('Microsoft To Do returned a repeated task ID');
      targets.set(task.id, { listId: taskList.id, task });
    }
  }
  const { tasks } = parseMicrosoftTodoApi(raw);
  const dates = microsoftTodoSyncDates(source.fields);
  addMicrosoftTodoSyncDates(raw, tasks, dates);
  const localDates = dates.map(({ local }) => local);
  const scope = { boardId: list.boardId, listId: list._id, syncSourceKey: sourceKey, ...cardScope };
  const labelSince = source.msTodoLabelWriteBackSince;
  const sendLabels = msTodoLabelSnapshots && labelSince instanceof Date && source.fields?.includes('labels');
  const labelFields = sendLabels ? { labelIds: 1, msTodoLabelBaseline: 1 } : {};
  const cards = (await Cards.find({ ...scope, syncExternalId: { $in: tasks.map(task => task.externalId) } },
    { transform: null, fields: { syncExternalId: 1, title: 1, description: 1, archived: 1, archivedAt: 1, syncLastSource: 1,
      syncArchivedFromSourceAt: 1, syncMsTodoPreviousStatus: 1, ...labelFields, ...Object.fromEntries(localDates.map(local => [local, 1])) } }).fetchAsync())
    .map(card => ({ ...card, ...Object.fromEntries(dates.map(({ field, local }) => [field, card[local]?.toISOString() || ''])) }));
  let writes = 0;
  for (const { card, body } of planTaskTextWriteBack({ tasks, cards, fields: source.fields })) {
    const { listId, task } = targets.get(card.syncExternalId);
    if (task.status === 'completed') continue;
    const payload = {};
    if (body.title !== undefined) payload.title = body.title;
    if (body.description !== undefined) {
      const links = mstodoLinkedResources(task);
      const notes = body.description;
      let content;
      if (!links) content = notes;
      else if (notes === links) content = '';
      else if (notes.endsWith(`\n\n${links}`)) content = notes.slice(0, -(links.length + 2));
      if (content !== undefined) payload.body = { contentType: 'html', content: content
        .replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;').replace(/\r?\n/g, '<br>') };
    }
    for (const { field, remote } of dates) {
      if (body[field] === undefined) continue;
      if (field === 'reminderDate') {
        payload.isReminderOn = !!body[field];
        if (!body[field]) continue;
      }
      payload[remote] = body[field] ? { dateTime: body[field].slice(0, -1), timeZone: 'UTC' } : null;
    }
    if (!Object.keys(payload).length) continue;
    const selector = { ...scope, _id: card._id, ...exactFieldSelector(card,
      ['syncExternalId', 'title', 'description', 'archived', 'syncLastSource', ...localDates]) };
    await assertCurrent();
    if (!await Cards.findOneAsync(selector, { fields: { _id: 1 } })) continue;
    await assertCurrent();
    const updated = await patchMicrosoftTask(credential, listId, task, request, payload);
    writes += 1;
    targets.set(task.id, { listId, task: { ...task, ...updated } });
    const [parsed] = parseMicrosoftTodoApi({ mstodo: true, lists: [{ id: listId, tasks: [{ ...task, ...updated }] }] }).tasks;
    const baseline = { ...card.syncLastSource };
    if (payload.title !== undefined && parsed.title === card.title) baseline.title = parsed.title;
    if (payload.body !== undefined && parsed.description === card.description) baseline.description = parsed.description;
    for (const { field, remote } of dates) {
      if (!Object.hasOwn(payload, field === 'reminderDate' ? 'isReminderOn' : remote)) continue;
      const date = field === 'reminderDate' ? mstodoReminderDate(updated)
        : Object.hasOwn(updated, remote) ? mstodoDate(updated[remote]) : undefined;
      if (date !== undefined && (date || '') === card[field]) baseline[field] = card[field];
    }
    await assertCurrent();
    await Cards.updateAsync(selector, { $set: { syncLastSource: baseline } }, { removeEmptyStrings: false, trimStrings: false });
  }
  if (sendLabels) {
    const board = await Boards.findOneAsync(list.boardId, { fields: { labels: 1 } });
    const nameById = new Map((board?.labels || []).map(label => [label._id, label.name]));
    const knownCategories = new Set([...targets.values()].flatMap(({ task }) =>
      Array.isArray(task.categories) ? task.categories : []));
    let queriedCategories = false;
    for (const card of cards) {
      const baseline = card.msTodoLabelBaseline;
      if (baseline?.since?.getTime() !== labelSince.getTime()) continue;
      const { listId, task } = targets.get(card.syncExternalId);
      const localIds = card.labelIds || [];
      if (card.archived || task.status === 'completed') {
        msTodoLabelSnapshots.set(card._id, { localIds, patch: {} });
        continue;
      }
      const localNames = localIds.map(id => nameById.get(id)).filter(Boolean);
      if (!queriedCategories && localNames.some(name => name !== 'High importance' && name !== 'Low importance' &&
          !baseline.localNames.includes(name) && !knownCategories.has(name))) {
        queriedCategories = true;
        try {
          for (const name of await fetchCategoryNames(credential, request)) knownCategories.add(name);
        } catch (error) {
          if (error.status !== 403) throw error;
          // Tasks.ReadWrite can still work with categories seen on source tasks.
        }
      }
      const patch = planMicrosoftTodoLabelPatch({ baseline, localNames, remote: task, categoryNames: knownCategories });
      if (Object.keys(patch).length) {
        if (writes >= MAX_WRITES_PER_RUN || !task['@odata.etag']) continue;
        const selector = { ...scope, _id: card._id, ...exactFieldSelector(card,
          ['syncExternalId', 'archived', 'labelIds', 'msTodoLabelBaseline']) };
        await assertCurrent();
        if (!await Cards.findOneAsync(selector, { fields: { _id: 1 } })) continue;
        await assertCurrent();
        const updated = await patchMicrosoftTask(credential, listId, task, request, patch);
        writes += 1;
        targets.set(task.id, { listId, task: { ...task, ...updated } });
      }
      msTodoLabelSnapshots.set(card._id, { localIds, patch });
    }
  }
  const stateSince = cardScope ? source.msTodoCompletionSince : source.mstodoStateSince;
  const openStatuses = ['notStarted', 'inProgress', 'waitingOnOthers', 'deferred'];
  for (const card of stateSince ? cards : []) {
    if (writes >= MAX_WRITES_PER_RUN) break;
    const { listId, task } = targets.get(card.syncExternalId);
    if (task.recurrence || (cardScope && !task['@odata.etag'])) continue;
    const close = card.archived === true && openStatuses.includes(task.status) && card.archivedAt >= stateSince &&
      card.archivedAt?.getTime() !== card.syncArchivedFromSourceAt?.getTime();
    const previous = card.syncMsTodoPreviousStatus;
    const restore = card.archived !== true && openStatuses.includes(previous) &&
      (task.status === 'completed' || openStatuses.includes(task.status)) &&
      (!cardScope || card.archivedAt >= stateSince);
    if (!close && !restore) continue;
    const selector = { ...scope, _id: card._id, ...exactFieldSelector(card,
      ['syncExternalId', 'archived', 'archivedAt', 'syncMsTodoPreviousStatus', 'syncArchivedFromSourceAt']) };
    await assertCurrent();
    // Save the previous status before PATCH so a lost response does not
    // prevent a later restore. A fresh Graph read verifies the current status.
    const claimClose = close && previous !== task.status;
    const stillCurrent = claimClose
      ? await Cards.updateAsync(selector, { $set: { syncMsTodoPreviousStatus: task.status } })
      : await Cards.findOneAsync(selector, { fields: { _id: 1 } });
    if (!stillCurrent) continue;
    if (close || task.status === 'completed') {
      await assertCurrent();
      try {
        await patchMicrosoftTask(credential, listId, task, request, { status: close ? 'completed' : previous });
      } catch (error) {
        if (claimClose && error.status === 412) {
          // A rejected precondition leaves the original close receipt intact.
          await assertCurrent();
          await Cards.updateAsync({ boardId: list.boardId, listId: list._id, syncSourceKey: sourceKey,
            _id: card._id, syncExternalId: card.syncExternalId, archivedAt: card.archivedAt,
            syncMsTodoPreviousStatus: task.status }, previous === undefined
            ? { $unset: { syncMsTodoPreviousStatus: '' } }
            : { $set: { syncMsTodoPreviousStatus: previous } });
        }
        throw error;
      }
      writes += 1;
    }
    await assertCurrent();
    if (restore) await Cards.updateAsync(selector, { $unset: { syncMsTodoPreviousStatus: '' } });
  }
}

export async function writeBackToMicrosoftLists({ list, source, sourceKey, credential, assertCurrent, cardScope,
  request = apiImportRequest }) {
  if (source.type !== 'mslistsapi' || !source.writeBack || !source.writeBackSince) return;
  if (isSandstormServer()) throw new Error('Microsoft Lists List Sync is not available in Sandstorm.');
  const fields = (source.fields || ['title', 'description']).filter(field =>
    ['title', 'description', 'startDate', 'dueDate'].includes(field));
  if (!fields.length) return;
  const sign = apiSyncCredentials(source.type, source, credential);
  const { snapshot, update } = await prepareMicrosoftListUpdates(sign, source.projectKey, request);
  const { tasks } = parseMsListsApi(snapshot, { forSync: true });
  const scope = { boardId: list.boardId, listId: list._id, syncSourceType: source.type, syncSourceKey: sourceKey,
    deletedAt: null, ...cardScope };
  const tracked = ['syncExternalId', 'title', 'description', 'startAt', 'dueAt', 'archived', 'syncLastSource'];
  const cards = await Cards.find({ ...scope, syncExternalId: { $in: tasks.map(task => task.externalId) } }, {
    transform: null, fields: Object.fromEntries(tracked.map(field => [field, 1])),
  }).fetchAsync();
  const snapshots = new Map(cards.map(card => [card._id, card]));
  const datedCards = cards.map(card => ({ ...card,
    startDate: card.startAt instanceof Date ? card.startAt.toISOString() : '',
    dueDate: card.dueAt instanceof Date ? card.dueAt.toISOString() : '',
  }));
  let skipped = 0;
  for (const { card, body } of planTaskTextWriteBack({ tasks, cards: datedCards, fields })) {
    const selector = { ...scope, _id: card._id, ...exactFieldSelector(snapshots.get(card._id), tracked) };
    skipped += await update(card.syncExternalId, body, async () => {
      await assertCurrent();
      return !!await fieldReadContext.exit(() => Cards.findOneAsync(selector, { fields: { _id: 1 } }));
    });
  }
  if (skipped) throw new Error('Microsoft Lists skipped ' + skipped + ' edit(s) the selected columns could not accept.');
}

export async function writeBackToPlanner({ list, source, sourceKey, credential, assertCurrent, cardScope, request = apiImportRequest }) {
  if (source.type !== 'plannerapi' || !source.writeBack || !source.writeBackSince) return;
  if (isSandstormServer()) throw new Error('Microsoft Planner List Sync is not available in Sandstorm.');
  const fields = (source.fields || ['title']).filter(field => ['title', 'description', 'dueComplete', 'startDate', 'dueDate'].includes(field));
  if (!fields.length) return;
  const sign = apiSyncCredentials(source.type, source, credential);
  const raw = await fetchPlannerProject(sign, source.projectKey, request, fields);
  const remote = new Map(raw.tasks.map(task => [task.id, task]));
  const iso = value => typeof value === 'string' && Number.isFinite(Date.parse(value))
    ? new Date(value).toISOString() : value;
  const normalize = values => ({ ...values,
    ...(typeof values?.startDate === 'string' ? { startDate: iso(values.startDate) } : {}),
    ...(typeof values?.dueDate === 'string' ? { dueDate: iso(values.dueDate) } : {}),
  });
  const tasks = parsePlannerApi(raw, fields).tasks.map(normalize);
  const scope = { boardId: list.boardId, listId: list._id, syncSourceType: source.type, syncSourceKey: sourceKey, deletedAt: null, ...cardScope };
  const tracked = ['syncExternalId', 'title', 'description', 'startAt', 'dueAt', 'dueComplete', 'archived', 'syncLastSource'];
  const cards = await Cards.find({ ...scope, syncExternalId: { $in: [...remote.keys()] } }, {
    transform: null, fields: Object.fromEntries(tracked.map(field => [field, 1])),
  }).fetchAsync();
  const snapshots = new Map(cards.map(card => [card._id, card]));
  const datedCards = cards.map(card => ({ ...card, syncLastSource: normalize(card.syncLastSource),
    startDate: card.startAt instanceof Date ? card.startAt.toISOString() : '',
    dueDate: card.dueAt instanceof Date ? card.dueAt.toISOString() : '' }));
  let skippedDescriptions = 0;
  for (const { card, body } of planTaskTextWriteBack({ tasks, cards: datedCards, fields })) {
    const selector = { ...scope, _id: card._id, ...exactFieldSelector(snapshots.get(card._id), tracked) };
    const stillCurrent = async () => {
      await assertCurrent();
      return !!await fieldReadContext.exit(() => Cards.findOneAsync(selector, { fields: { _id: 1 } }));
    };
    const { description, ...taskChanges } = body;
    const task = remote.get(card.syncExternalId);
    if (Object.keys(taskChanges).length) await updatePlannerTask(sign, source.projectKey, task, request, taskChanges, stillCurrent);
    if (description === undefined) continue;
    const text = plannerPlainDescription(description);
    if (text === undefined) skippedDescriptions++;
    else await updatePlannerDescription(sign, source.projectKey, task, request, text, stillCurrent);
  }
  if (skippedDescriptions) throw new Error('Planner skipped ' + skippedDescriptions + ' description edit(s) that require Markdown formatting.');
}

export async function writeBackToBasecamp({ list, source, sourceKey, credential, assertCurrent, cardScope, request = apiImportRequest }) {
  if (source.type !== 'basecamp' || !source.writeBack || !source.writeBackSince) return;
  const fields = (source.fields || ['title', 'description']).filter(field => ['title', 'dueDate', 'dueComplete'].includes(field));
  if (!fields.length) return;
  if (isSandstormServer()) throw new Error('Basecamp List Sync is not available in Sandstorm.');
  const sign = apiSyncCredentials(source.type, source, credential);
  const raw = await fetchBasecamp(sign, source.projectKey, request, fields);
  const tasks = parseBasecampApi(raw).tasks.filter(task => task.externalId).map(task => {
    const { externalId, basecampTodo, title, dueDate, dueComplete } = task;
    return basecampTodo ? { externalId, basecampTodo, dueComplete } : { externalId, title, dueDate };
  });
  const byId = new Map(tasks.map(task => [task.externalId, task]));
  const scope = { boardId: list.boardId, listId: list._id, syncSourceType: source.type, syncSourceKey: sourceKey,
    deletedAt: null, ...cardScope };
  const tracked = ['syncExternalId', 'title', 'dueAt', 'dueComplete', 'archived', 'syncLastSource'];
  const cards = await Cards.find({ ...scope, syncExternalId: { $in: tasks.map(task => task.externalId) } }, {
    transform: null, fields: Object.fromEntries(tracked.map(field => [field, 1])),
  }).fetchAsync();
  const snapshots = new Map(cards.map(card => [card._id, card]));
  const datedCards = cards.map(card => ({ ...card, dueDate: card.dueAt instanceof Date ? card.dueAt.toISOString().slice(0, 10) : '' }));
  for (const { card, body } of planTaskTextWriteBack({ tasks, cards: datedCards, fields })) {
    const selector = { ...scope, _id: card._id, ...exactFieldSelector(snapshots.get(card._id), tracked) };
    const stillCurrent = async () => {
      await assertCurrent();
      return !!await fieldReadContext.exit(() => Cards.findOneAsync(selector, { fields: { _id: 1 } }));
    };
    if (byId.get(card.syncExternalId)?.basecampTodo) {
      await writeBasecampTodoCompletion(sign, source.projectKey, card.syncExternalId,
        card.syncLastSource.dueComplete, body.dueComplete, request, stillCurrent);
    } else {
      await writeBasecampCardFields(sign, source.projectKey, card.syncExternalId,
        card.syncLastSource, body, request, stillCurrent);
    }
  }
}

export async function writeBackToMeisterTask({ list, source, sourceKey, credential, assertCurrent, cardScope, request = apiImportRequest }) {
  if (source.type !== 'meistertaskapi' || !source.writeBack || !source.writeBackSince) return;
  if (isSandstormServer()) throw new Error('MeisterTask List Sync is not available in Sandstorm.');
  const fields = (source.fields || ['title', 'description']).filter(field => ['title', 'description', 'dueDate', 'dueComplete'].includes(field));
  if (!fields.length) return;
  const sign = apiSyncCredentials(source.type, source, credential);
  const raw = await fetchMeisterTaskProject(sign, source.projectKey, request, fields);
  const tasks = parseMeisterTaskApi(raw).tasks;
  const remote = new Map(raw.tasks.map(task => [String(task.id), task]));
  const scope = { boardId: list.boardId, listId: list._id, syncSourceType: source.type, syncSourceKey: sourceKey, deletedAt: null, ...cardScope };
  const tracked = ['syncExternalId', 'title', 'description', 'dueAt', 'dueComplete', 'archived', 'syncLastSource'];
  const cards = await Cards.find({ ...scope, syncExternalId: { $in: [...remote.keys()] } },
    { transform: null, fields: Object.fromEntries(tracked.map(field => [field, 1])) }).fetchAsync();
  const datedCards = cards.map(card => ({ ...card, dueDate: card.dueAt instanceof Date ? card.dueAt.toISOString() : '' }));
  let skippedClears = 0;
  for (const { card, body } of planTaskTextWriteBack({ tasks, cards: datedCards, fields })) {
    if (body.dueDate === '') {
      skippedClears += 1;
      delete body.dueDate;
    }
    if (!Object.keys(body).length) continue;
    const selector = { ...scope, _id: card._id, ...exactFieldSelector(card, tracked) };
    await updateMeisterTask(sign, source.projectKey.split('/')[0], remote.get(card.syncExternalId), request, body, async () => {
      await assertCurrent();
      return !!await fieldReadContext.exit(() => Cards.findOneAsync(selector, { fields: { _id: 1 } }));
    });
  }
  if (skippedClears) throw new Error('MeisterTask skipped ' + skippedClears + ' due date clear(s).');
}

export async function writeBackToTeamwork({ list, source, sourceKey, credential, assertCurrent, estimateMapping, cardScope, request = apiImportRequest }) {
  if (source.type !== 'teamworkapi' || !source.writeBack || !source.writeBackSince) return;
  if (isSandstormServer()) throw new Error('Teamwork List Sync is not available in Sandstorm.');
  const writableEstimate = estimateMapping && !estimateMapping.readOnly && source.fields?.includes('estimate');
  const writableFields = ['title', 'dueComplete', ...(writableEstimate ? ['estimate'] : [])];
  const fields = (source.fields || ['title']).filter(field => writableFields.includes(field));
  if (!fields.length) return;
  const sign = apiSyncCredentials(source.type, source, credential);
  const raw = await fetchTeamworkProject(sign, source.projectKey, request, fields);
  const { addSyncEstimates, cardSyncEstimate } = require('/models/lib/listSyncEstimate');
  const tasks = addSyncEstimates(parseTeamworkApi(raw).tasks, raw, writableEstimate ? estimateMapping : null);
  const remote = new Map(raw.tasks.map(task => [String(task.id), task]));
  const scope = { boardId: list.boardId, listId: list._id, syncSourceType: source.type, syncSourceKey: sourceKey, deletedAt: null, ...cardScope };
  const tracked = ['syncExternalId', 'title', 'dueComplete', 'archived', 'syncLastSource', ...(writableEstimate ? ['customFields'] : [])];
  const cards = await Cards.find({ ...scope, syncExternalId: { $in: [...remote.keys()] } },
    { transform: null, fields: Object.fromEntries(tracked.map(field => [field, 1])) }).fetchAsync();
  const mappedCards = writableEstimate ? cards.map(card => ({
    ...card, estimate: cardSyncEstimate(card, estimateMapping) ?? undefined,
  })) : cards;
  const timeMappings = writableEstimate ? { estimate: estimateMapping } : {};
  let skippedEstimates = 0;
  for (const { card, body } of planTaskTextWriteBack({ tasks, cards: mappedCards, fields, timeMappings })) {
    if (body.estimate !== undefined && teamworkWriteEstimateMinutes(body.estimate) === undefined) {
      skippedEstimates += 1;
      delete body.estimate;
    }
    if (!Object.keys(body).length) continue;
    const selector = { ...scope, _id: card._id, ...exactFieldSelector(card, tracked) };
    await updateTeamworkTask(sign, source.projectKey.split('/')[0], remote.get(card.syncExternalId), request, body, async () => {
      await assertCurrent();
      return !!await fieldReadContext.exit(() => Cards.findOneAsync(selector, { fields: { _id: 1 } }));
    });
  }
  if (skippedEstimates) throw new Error('Teamwork skipped ' + skippedEstimates + ' estimate update(s) that were not whole minutes.');
}

export async function writeBackToVikunja({ list, source, sourceKey, credential, assertCurrent, cardScope, request = apiImportRequest }) {
  if (source.type !== 'vikunjaapi' || !source.writeBack || !source.writeBackSince) return;
  if (isSandstormServer()) throw new Error('Vikunja List Sync is not available in Sandstorm.');
  const fields = (source.fields || ['title']).filter(field => ['title', 'description', 'startDate', 'dueDate', 'dueComplete'].includes(field));
  if (!fields.length) return;
  const sign = apiSyncCredentials(source.type, source, credential);
  const raw = await fetchVikunjaProject(sign, source.projectKey, request, fields);
  const remote = new Map(raw.tasks.map(task => [String(task.id), task]));
  const tasks = parseVikunjaApi(raw).tasks;
  const scope = { boardId: list.boardId, listId: list._id, syncSourceType: source.type, syncSourceKey: sourceKey,
    deletedAt: null, ...cardScope };
  const tracked = ['syncExternalId', 'title', 'description', 'startAt', 'dueAt', 'dueComplete', 'archived', 'syncLastSource'];
  const cards = await Cards.find({ ...scope, syncExternalId: { $in: [...remote.keys()] } },
    { transform: null, fields: Object.fromEntries(tracked.map(field => [field, 1])) }).fetchAsync();
  const datedCards = cards.map(card => ({ ...card, startDate: card.startAt?.toISOString() || '', dueDate: card.dueAt?.toISOString() || '' }));
  let skipped = 0;
  for (const { card, body } of planTaskTextWriteBack({ tasks, cards: datedCards, fields })) {
    const task = remote.get(card.syncExternalId);
    if (body.dueComplete !== undefined && !vikunjaCanWriteCompletion(task)) {
      delete body.dueComplete;
      skipped += 1;
    }
    if (!Object.keys(body).length) continue;
    const selector = { ...scope, _id: card._id, ...exactFieldSelector(card, tracked) };
    await assertCurrent();
    if (!await Cards.findOneAsync(selector, { fields: { _id: 1 } })) continue;
    if (body.title) body.title = body.title.trim();
    const updated = await updateVikunjaTask(sign, source.projectKey, task, request, body, async () => {
      await assertCurrent();
      if (!await Cards.findOneAsync(selector, { fields: { _id: 1 } })) {
        throw new Error('Sync card changed while writing back to Vikunja.');
      }
      await assertCurrent();
    });
    const canonical = {};
    if (body.title !== undefined && body.title !== card.title) canonical.title = body.title;
    if (body.description !== undefined) {
      const { text } = vikunjaHtmlToText(updated.description);
      if (text !== card.description) canonical.description = text;
    }
    if (Object.keys(canonical).length) {
      await assertCurrent();
      await Cards.updateAsync(selector, { $set: canonical });
    }
  }
  if (skipped) throw new Error('Vikunja skipped completion changes for tasks with recurrence or unknown repeat settings.');
}

export async function writeBackToKanboard({ list, source, sourceKey, credential, assertCurrent, cardScope, request = apiImportRequest }) {
  if (source.type !== 'kanboard' || !source.writeBack || !source.writeBackSince) return;
  if (isSandstormServer()) throw new Error('Kanboard List Sync is not available in Sandstorm.');
  const fields = (source.fields || ['title', 'description']).filter(field => ['title', 'description'].includes(field));
  if (!fields.length) return;
  const sign = apiSyncCredentials(source.type, source, credential);
  const raw = await fetchKanboardProject(sign, source.projectKey, request, fields);
  const remote = new Map(raw.tasks.map(task => [String(task.id), task]));
  const tasks = parseKanboard(raw).tasks;
  const scope = { boardId: list.boardId, listId: list._id, syncSourceType: source.type, syncSourceKey: sourceKey, deletedAt: null, ...cardScope };
  const tracked = ['syncExternalId', 'title', 'description', 'archived', 'syncLastSource'];
  const cards = await Cards.find({ ...scope, syncExternalId: { $in: [...remote.keys()] } },
    { transform: null, fields: Object.fromEntries(tracked.map(field => [field, 1])) }).fetchAsync();
  for (const { card, body } of planTaskTextWriteBack({ tasks, cards, fields })) {
    const task = remote.get(card.syncExternalId);
    const changes = {};
    if (body.title !== undefined) changes.title = body.title.trim();
    const footer = kanboardTaskLinkFooter(task);
    if (body.description !== undefined) {
      const suffix = '\n\n' + footer;
      changes.description = footer && body.description === footer ? ''
        : footer && body.description.endsWith(suffix) ? body.description.slice(0, -suffix.length) : body.description;
    }
    const selector = { ...scope, _id: card._id, ...exactFieldSelector(card, tracked) };
    const accepted = await updateKanboardTask(sign, source.projectKey, task, request, changes, async () => {
      await assertCurrent();
      return !!await Cards.findOneAsync(selector, { fields: { _id: 1 } });
    });
    if (!accepted) continue;
    const canonical = {};
    if (changes.title !== undefined) canonical.title = changes.title;
    if (changes.description !== undefined) canonical.description = [changes.description, footer].filter(Boolean).join('\n\n');
    if (Object.entries(canonical).some(([field, value]) => card[field] !== value)) {
      await assertCurrent();
      await Cards.updateAsync(selector, { $set: canonical }, { trimStrings: false, removeEmptyStrings: false });
    }
  }
}

export async function writeBackToTrello({ list, source, sourceKey, credential, assertCurrent, cardScope, request = apiImportRequest }) {
  if (source.type !== 'trellolist' || !source.writeBack || !source.writeBackSince) return;
  if (isSandstormServer()) throw new Error('Trello List Sync is not available in Sandstorm.');
  const sign = apiSyncCredentials(source.type, source, credential);
  const raw = await fetchTrelloList(sign, source.projectKey, request);
  const upstream = new Map(raw.cards.map(card => [card.id, card]));
  if (upstream.size !== raw.cards.length) throw new Error('Trello returned a repeated card ID');
  const tasks = addTrelloSyncDates(raw, parseTrelloListApi(raw).tasks, source.fields);
  const scope = { boardId: list.boardId, listId: list._id, syncSourceKey: sourceKey, ...cardScope };
  const cards = await Cards.find({ ...scope, syncExternalId: { $in: tasks.map(task => task.externalId) } },
    { transform: null, fields: { syncExternalId: 1, title: 1, description: 1, archived: 1, syncLastSource: 1,
      archivedAt: 1, syncArchivedFromSourceAt: 1, syncClosedByWeKan: 1, startAt: 1, dueAt: 1 } }).fetchAsync();
  const datedCards = cards.map(card => ({ ...card,
    startDate: card.startAt?.toISOString() || '', dueDate: card.dueAt?.toISOString() || '',
  }));
  const texts = new Map(planTaskTextWriteBack({ tasks, cards: datedCards, fields: source.fields }).map(row => [row.card._id, row.body]));
  const stateSince = source.trelloCompletionSince || source.trelloStateSince;
  let writes = 0;
  for (const card of cards) {
    if (writes >= MAX_WRITES_PER_RUN) break;
    const remote = upstream.get(card.syncExternalId);
    if (typeof remote.closed !== 'boolean') continue;
    const payload = {};
    const text = texts.get(card._id);
    if (!remote.closed && text?.title !== undefined) payload.name = text.title;
    if (!remote.closed && text?.description !== undefined) payload.desc = text.description;
    if (!remote.closed && text?.startDate !== undefined) payload.start = text.startDate || null;
    if (!remote.closed && text?.dueDate !== undefined) payload.due = text.dueDate || null;
    const close = stateSince && card.archived === true && !remote.closed && card.archivedAt >= stateSince &&
      card.archivedAt?.getTime() !== card.syncArchivedFromSourceAt?.getTime();
    const reopen = stateSince && card.archived !== true && card.syncClosedByWeKan === true &&
      (!source.trelloCompletionSince || card.archivedAt >= stateSince);
    if (close) payload.closed = true;
    if (reopen && remote.closed) payload.closed = false;
    if (!Object.keys(payload).length && !reopen) continue;

    const selector = { ...scope, _id: card._id, ...exactFieldSelector(card, [
      'syncExternalId', 'title', 'description', 'archived', 'archivedAt', 'syncLastSource',
      'syncArchivedFromSourceAt', 'syncClosedByWeKan', 'startAt', 'dueAt',
    ]) };
    await assertCurrent();
    if (!await Cards.findOneAsync(selector, { fields: { _id: 1 } })) continue;
    if (Object.keys(payload).length) {
      await updateTrelloCard(sign, source.projectKey, remote, request, payload, async () => {
        await assertCurrent();
        const current = close && !card.syncClosedByWeKan
          ? await Cards.updateAsync(selector, { $set: { syncClosedByWeKan: true } })
          : await Cards.findOneAsync(selector, { fields: { _id: 1 } });
        if (!current) throw new Error('Sync card changed while writing back to Trello.');
        await assertCurrent();
      });
      writes += 1;
    }
    await assertCurrent();
    const fieldsChanged = ['name', 'desc', 'start', 'due'].some(field => Object.hasOwn(payload, field));
    if (reopen || fieldsChanged) {
      const baseline = { ...card.syncLastSource };
      if (payload.name !== undefined) baseline.title = payload.name.trim() || 'Trello card';
      if (payload.desc !== undefined) baseline.description = payload.desc;
      if (Object.hasOwn(payload, 'start')) baseline.startDate = payload.start || '';
      if (Object.hasOwn(payload, 'due')) baseline.dueDate = payload.due || '';
      await Cards.updateAsync(selector, {
        ...(fieldsChanged ? { $set: { syncLastSource: baseline } } : {}),
        ...(reopen ? { $unset: { syncClosedByWeKan: '' } } : {}),
      }, { removeEmptyStrings: false, trimStrings: false });
    }
  }
}

async function writeOpenProjectTimeEntries({ source, scope, cards, targets, assertCurrent, send }) {
  const activeCards = new Map(cards.filter(card => !card.archived).map(card => [card._id, card]));
  if (!activeCards.size) return;
  const unsent = { boardId: scope.boardId, cardId: { $in: [...activeCards.keys()] }, source: 'manual',
    createdAt: { $gte: source.openProjectTimeSince }, openProjectSentTimeEntryId: { $exists: false } };
  const unclaimed = { ...unsent, openProjectTimeRemovedAt: { $exists: false }, openProjectSendStartedAt: { $exists: false } };
  const entries = await TimeEntries.find(unclaimed, {
    sort: { createdAt: 1, _id: 1 }, limit: MAX_WRITES_PER_RUN,
  }).fetchAsync();
  for (const entry of entries) {
    const card = activeCards.get(entry.cardId);
    const startedAt = new Date();
    const cardSelector = { ...scope, _id: card._id, syncExternalId: card.syncExternalId,
      archived: { $ne: true }, deletedAt: null };
    const claim = async () => {
      await assertCurrent();
      if (!await Cards.findOneAsync(cardSelector, { fields: { _id: 1 } })) return false;
      const matched = await TimeEntries.updateAsync({
        ...unclaimed, _id: entry._id, cardId: card._id,
        ...exactFieldSelector(entry, ['date', 'hours', 'note', 'createdAt']),
      }, { $set: { openProjectSendStartedAt: startedAt } });
      return matched > 0;
    };
    const remoteId = await send(targets.get(card.syncExternalId), entry, claim);
    if (!remoteId) continue;
    // Confirm against the original claim even if the card moved during the HTTP request.
    await TimeEntries.updateAsync({ _id: entry._id, openProjectSendStartedAt: startedAt }, {
      $set: {
        openProjectSentTimeEntryId: remoteId,
        openProjectTimeSourceKey: scope.syncSourceKey,
        openProjectTimeWorkPackageId: card.syncExternalId,
        openProjectTimeSentActivityId: source.openProjectTimeActivityId,
        openProjectTimeBaseline: openProjectTimeEntryBaseline(entry),
      },
      $unset: { openProjectSendStartedAt: '' },
    });
  }
  if (await TimeEntries.findOneAsync({ ...unsent, openProjectSendStartedAt: { $exists: true } }, { fields: { _id: 1 } })) {
    throw new Error('An OpenProject time entry delivery is unconfirmed. Check the source before sending it again.');
  }
}

async function updateOpenProjectTimeEntries({ scope, cards, targets, assertCurrent, update }) {
  const active = new Map(cards.filter(card => !card.archived).map(card => [card._id, card]));
  if (!active.size) return;
  const pending = { boardId: scope.boardId, cardId: { $in: [...active.keys()] },
    openProjectTimeSourceKey: scope.syncSourceKey, openProjectTimeRemovedAt: { $exists: false },
    openProjectTimeEditPending: true };
  const entries = await TimeEntries.find(pending, { sort: { modifiedAt: 1, _id: 1 }, limit: MAX_WRITES_PER_RUN }).fetchAsync();
  for (const entry of entries) {
    const card = active.get(entry.cardId);
    if (card.syncExternalId !== entry.openProjectTimeWorkPackageId) continue;
    const selector = { ...pending, _id: entry._id, cardId: card._id,
      ...exactFieldSelector(entry, ['date', 'hours', 'note', 'openProjectTimeBaseline', 'openProjectSentTimeEntryId']) };
    const updated = await update(targets.get(card.syncExternalId), entry, async () => {
      await assertCurrent();
      const current = await Cards.findOneAsync({ ...scope, _id: card._id, syncExternalId: card.syncExternalId,
        archived: { $ne: true }, deletedAt: null }, { fields: { _id: 1 } });
      return !!current && !!await TimeEntries.findOneAsync(selector, { fields: { _id: 1 } });
    });
    if (!updated) continue;
    // A newer local edit still needs sending, but must compare against what
    // OpenProject just confirmed instead of the earlier baseline.
    const baseline = openProjectTimeEntryBaseline(entry);
    const confirmed = await TimeEntries.updateAsync(selector, {
      $set: { openProjectTimeBaseline: baseline }, $unset: { openProjectTimeEditPending: '' },
    });
    if (!confirmed) await TimeEntries.updateAsync({
      _id: entry._id, openProjectSentTimeEntryId: entry.openProjectSentTimeEntryId,
      ...exactFieldSelector(entry, ['openProjectTimeBaseline']),
    }, { $set: { openProjectTimeBaseline: baseline } });
  }
}

async function removeOpenProjectTimeEntries({ scope, cards, targets, assertCurrent, remove }) {
  const active = new Map(cards.filter(card => !card.archived).map(card => [card._id, card]));
  if (!active.size) return;
  const pending = { boardId: scope.boardId, cardId: { $in: [...active.keys()] },
    openProjectTimeSourceKey: scope.syncSourceKey, openProjectTimeRemovedAt: { $exists: true },
    openProjectSentTimeEntryId: { $exists: true } };
  const entries = await TimeEntries.find(pending, {
    sort: { openProjectTimeRemovedAt: 1, _id: 1 }, limit: MAX_WRITES_PER_RUN,
  }).fetchAsync();
  for (const entry of entries) {
    const card = active.get(entry.cardId);
    if (card.syncExternalId !== entry.openProjectTimeWorkPackageId) continue;
    const claim = { ...pending, _id: entry._id, cardId: card._id,
      openProjectSentTimeEntryId: entry.openProjectSentTimeEntryId };
    const removed = await remove(targets.get(card.syncExternalId), entry, async () => {
      await assertCurrent();
      const current = await Cards.findOneAsync({ ...scope, _id: card._id, syncExternalId: card.syncExternalId,
        archived: { $ne: true }, deletedAt: null }, { fields: { _id: 1 } });
      return !!current && !!await TimeEntries.findOneAsync(claim, { fields: { _id: 1 } });
    });
    if (removed) await TimeEntries.removeAsync(claim);
  }
}

async function writeCatalogPlanningFields({ kind, list, source, credential, raw, catalogActor, assertCurrent, warn }) {
  const board = await Boards.findOneAsync(list.boardId);
  if (!board?.hasAdmin(catalogActor)) return;
  const sprint = kind === 'sprint';
  const catalog = sprint ? raw.jiraProjectSprints
    : source.type === 'jira' ? raw.jiraProjectVersions : raw.openProjectPlanningCatalog?.versions;
  if (sprint && raw.jiraProjectSprintsUnavailable) return;
  if (!Array.isArray(catalog) || !catalog.length) return;
  const { normalizeSyncSource } = require('/models/lib/listSyncSourceIdentity');
  const { planCatalogReleaseEdit, planJiraCatalogSprintEdits } = require('/models/lib/listSyncPlanning');
  const origin = normalizeSyncSource(source).url;
  const byId = new Map(catalog.map(row => [String(row.id), row]));
  if (byId.size !== catalog.length) return;
  const collection = sprint ? ScrumSprints : ScrumReleases;
  const textField = sprint ? 'goal' : 'notes';
  const records = await collection.find({ boardId: list.boardId,
    'provenance.system': source.type, 'provenance.projectId': origin,
    'provenance.recordId': { $in: [...byId.keys()] },
  }, { fields: { name: 1, [textField]: 1, state: 1, plannedStart: 1, plannedEnd: 1, revision: 1, provenance: 1 } }).fetchAsync();
  const counts = new Map();
  for (const record of records) {
    const id = record.provenance.recordId;
    counts.set(id, (counts.get(id) || 0) + 1);
  }
  const edits = sprint ? planJiraCatalogSprintEdits(raw, records, origin) : records.flatMap(record => {
    const id = record.provenance.recordId;
    if (counts.get(id) !== 1) return [];
    const row = byId.get(id);
    const change = planCatalogReleaseEdit(record, row, source.type, origin);
    return change ? [{ record, row, change }] : [];
  });
  let attempted = 0;
  for (const { record, row, change } of edits) {
    if (attempted >= MAX_WRITES_PER_RUN) break;
    const id = record.provenance.recordId;
    const stillCurrent = async () => {
      await assertCurrent();
      const board = await Boards.findOneAsync(list.boardId);
      if (!board?.hasAdmin(catalogActor) || await planningUnavailable(board)) return false;
      return Boolean(await collection.findOneAsync({ _id: record._id, boardId: list.boardId,
        ...exactFieldSelector(record, ['name', textField, 'state', 'plannedStart', 'plannedEnd', 'revision', 'provenance']),
      }, { fields: { _id: 1 } }));
    };
    if (!await stillCurrent()) continue;
    attempted += 1;
    try {
      if (sprint) {
        await updateJiraCatalogSprint(source, credential, row, change, stillCurrent);
      } else {
        await updateSyncCatalogVersion(source, credential, row, change, raw.openProjectPlanningCatalog?.projectId, stillCurrent);
      }
    } catch (error) {
      const provider = source.type === 'jira' ? 'Jira' : 'OpenProject';
      if (['catalog-version-unconfirmed', 'catalog-sprint-unconfirmed'].includes(error.code)) {
        warn(`${provider} did not confirm the update for ${kind} ${id}.`);
      } else if ([400, 409, 422].includes(error.status)) {
        warn(`${provider} refused the update for ${kind} ${id} with HTTP ${error.status}.`);
      } else {
        throw error;
      }
    }
  }
}

async function addReleaseAssignmentEdits({ cards, edits, list, source, remoteById, plan, field }) {
  const { cardReleaseIds } = require('/models/lib/scrum');
  const { normalizeSyncSource } = require('/models/lib/listSyncSourceIdentity');
  const origin = normalizeSyncSource(source).url;
  const ids = [...new Set(cards.flatMap(card => [
    ...(Array.isArray(card.syncLastSource?.releases) ? card.syncLastSource.releases : []), ...cardReleaseIds(card.scrum),
  ]))];
  const releases = await ScrumReleases.find({ boardId: list.boardId, _id: { $in: ids } },
    { fields: { provenance: 1 } }).fetchAsync();
  for (const card of cards) {
    const versions = plan({ card, origin, releases, remote: remoteById.get(card.syncExternalId) });
    if (!versions) continue;
    const edit = edits.get(card._id);
    if (edit) edit.body[field] = versions;
    else if (edits.size < MAX_WRITES_PER_RUN) edits.set(card._id, { card, body: { [field]: versions } });
  }
}

async function readSprintWriteBackRecords(list, source, cards) {
  const { normalizeSyncSource } = require('/models/lib/listSyncSourceIdentity');
  const origin = normalizeSyncSource(source).url;
  const ids = [...new Set(cards.flatMap(card => [card.syncLastSource?.sprint, card.scrum?.sprintId])
    .filter(id => typeof id === 'string' && id))];
  const records = await ScrumSprints.find({ boardId: list.boardId, _id: { $in: ids } },
    { fields: { provenance: 1, state: 1 } }).fetchAsync();
  return { origin, sprints: new Map(records.map(row => [row._id, row])) };
}

async function addOpenProjectSprintEdits({ cards, edits, list, source, remoteById }) {
  const { origin, sprints } = await readSprintWriteBackRecords(list, source, cards);
  for (const card of cards) {
    const sprint = planOpenProjectSprintWriteBack({ card, origin, sprints, remote: remoteById.get(card.syncExternalId) });
    if (sprint === undefined) continue;
    const edit = edits.get(card._id);
    if (edit) edit.body.sprint = sprint;
    else if (edits.size < MAX_WRITES_PER_RUN) edits.set(card._id, { card, body: { sprint } });
  }
}

export async function writeBackToOpenProject({ list, source, sourceKey, credential, assertCurrent, timeMappings = {}, estimateMapping, cardScope, catalogActor, assertCustomFieldAccess,
  readOpenProject = fetchOpenProjectWorkPackages, writeOpenProject = updateOpenProjectWorkPackage, sendTimeEntry = addOpenProjectTimeEntry, removeTimeEntry = removeOpenProjectTimeEntry, updateTimeEntry = updateOpenProjectTimeEntry, fetchJiraIssues, isJiraCloud, updateJiraIssue }) {
  if (source.type !== 'openproject' || !source.writeBack || !source.writeBackSince) return;
  if (isSandstormServer()) throw new Error('Writing back to OpenProject is not available in Sandstorm.');
  const writableTimeMappings = Object.fromEntries(Object.entries(timeMappings)
    .filter(([field, mapping]) => !mapping.openProjectReadOnly &&
      ['originalEstimate', 'remainingEstimate', 'scheduleManually', 'ignoreNonWorkingDays', 'duration', 'progress'].includes(field)));
  if (!source.statusId && !source.filterId) {
    for (const field of ['status', 'priority', 'type', 'budget', 'category', 'projectPhase', 'assignee', 'responsible']) {
      if (timeMappings[field] && !timeMappings[field].openProjectReadOnly) writableTimeMappings[field] = timeMappings[field];
    }
  }
  const writableEstimate = estimateMapping?.readOnly ? null : estimateMapping;
  const writableMappings = writableEstimate ? { ...writableTimeMappings, estimate: writableEstimate } : writableTimeMappings;
  const writable = ['title', 'description', 'startDate', 'dueDate', ...Object.keys(writableMappings)];
  if (!source.statusId && !source.filterId) writable.push('dueComplete');
  const fields = (source.fields || ['title', 'description']).filter(field => writable.includes(field));
  const sendPlanning = source.fields?.some(field => ['releases', 'sprint'].includes(field)) &&
    !source.statusId && !source.filterId && !await planningUnavailable(await Boards.findOneAsync(list.boardId));
  const sendReleases = sendPlanning && source.fields.includes('releases');
  const sendSprint = sendPlanning && source.fields.includes('sprint');
  const sendComments = source.fields?.includes('comments');
  const sendTimeEntries = source.fields?.includes('timeEntries') && source.openProjectTimeSince instanceof Date && Number.isSafeInteger(source.openProjectTimeActivityId) && source.openProjectTimeActivityId > 0;
  const sendLabels = source.fields?.includes('labels') && !source.statusId && !source.filterId;
  if (!fields.length && !sendPlanning && !sendComments && !sendTimeEntries && !sendLabels && !assertCustomFieldAccess) return;
  if (assertCustomFieldAccess) await assertCustomFieldAccess();
  // The same project and filters as inbound Sync, with only writable fields selected.
  const sendCatalog = sendReleases && catalogActor && !cardScope;
  const raw = await readOpenProject({ ...source, fields: [
    ...fields, ...(sendCatalog ? ['releases'] : []), ...(sendLabels ? ['labels'] : []),
    ...(assertCustomFieldAccess ? ['openProjectHierarchy'] : []),
  ] }, credential);
  const packages = raw._embedded.elements;
  const byId = new Map(packages.map(item => [String(item.id), item]));
  if (byId.size !== packages.length) throw new Error('OpenProject returned a repeated work package ID.');
  const { addIssueDueDates } = require('/models/lib/listSyncIssueDueDates');
  const { addSyncTimeEstimates, cardSyncTimes } = require('/models/lib/listSyncTimeEstimates');
  const { addSyncEstimates } = require('/models/lib/listSyncEstimate');
  const parsed = parseOpenProject(raw, undefined, { forSync: true });
  let tasks = addSyncTimeEstimates(addSyncEstimates(parsed.tasks, raw, writableEstimate), raw, writableTimeMappings);
  for (const field of ['startDate', 'dueDate']) {
    if (fields.includes(field)) tasks = addIssueDueDates('openproject', raw, tasks, field);
  }
  const scope = { boardId: list.boardId, listId: list._id, syncSourceKey: sourceKey, ...cardScope, deletedAt: null };
  const cards = await Cards.find({ ...scope, syncExternalId: { $in: [...byId.keys()] } }, {
    transform: null, fields: { syncExternalId: 1, title: 1, description: 1, archived: 1, startAt: 1, dueAt: 1, dueComplete: 1, syncLastSource: 1, customFields: 1,
      ...(sendPlanning ? { scrum: 1, scrumRevision: 1 } : {}), ...(sendLabels ? { labelIds: 1, syncLabelIds: 1 } : {}) },
  }).fetchAsync();
  const datedCards = cards.map(card => ({
    ...card, ...cardSyncTimes(card, writableMappings),
    startDate: card.startAt?.toISOString().slice(0, 10) || '', dueDate: card.dueAt?.toISOString().slice(0, 10) || '',
  }));
  const warnings = new Set();
  const edits = new Map(planTaskTextWriteBack({ tasks, cards: datedCards, fields, timeMappings: writableMappings })
    .map(row => [row.card._id, row]));
  if (sendReleases) await addReleaseAssignmentEdits({ cards, edits, list, source,
    remoteById: byId, plan: planOpenProjectReleaseWriteBack, field: 'targetVersions' });
  if (sendSprint) await addOpenProjectSprintEdits({ cards, edits, list, source, remoteById: byId });
  const labelSnapshot = sendLabels ? await Boards.findOneAsync(list.boardId, { fields: { labels: 1 } }) : undefined;
  if (labelSnapshot) {
    const boardLabels = new Map((labelSnapshot.labels || []).map(label => [label._id, label.name]));
    for (const card of cards) {
      const remote = byId.get(card.syncExternalId);
      const labels = planOpenProjectLabelWriteBack(card, boardLabels, remote, timeMappings.labelReferences?.identity);
      const observedInVersions = planOpenProjectObservedVersionWriteBack(card, boardLabels, remote);
      const edit = edits.get(card._id);
      const categoryLabels = Object.hasOwn(edit?.body || {}, 'category') ? undefined
        : planOpenProjectCategoryLabelWriteBack(card, boardLabels, remote);
      const singleValues = planOpenProjectSingleLabelWriteBack(card, boardLabels, remote);
      const changes = { ...(labels ? { labels } : {}), ...(observedInVersions ? { observedInVersions } : {}),
        ...(categoryLabels ? { categoryLabels } : {}) };
      for (const [field, value] of Object.entries(singleValues)) {
        if (!Object.hasOwn(edit?.body || {}, field)) changes[field] = value;
      }
      if (!Object.keys(changes).length) continue;
      if (edit) {
        Object.assign(edit.body, changes);
        edit.labelWrite = true;
      } else if (edits.size < MAX_WRITES_PER_RUN) edits.set(card._id, { card, body: changes, labelWrite: true });
    }
  }
  const customEdits = assertCustomFieldAccess
    ? await planOpenProjectCustomEdits(list.boardId, parsed.tasks, cards, byId, sourceKey) : new Map();
  for (const card of cards) {
    const changes = customEdits.get(card._id);
    if (!changes) continue;
    const openProjectCustomFields = changes.map(({ field, ...change }) => change);
    const edit = edits.get(card._id);
    if (edit) edit.body.openProjectCustomFields = openProjectCustomFields;
    else if (edits.size < MAX_WRITES_PER_RUN) edits.set(card._id, { card, body: { openProjectCustomFields } });
  }
  for (const { card, body, labelWrite } of edits.values()) {
    await assertCurrent();
    const selector = { ...scope, _id: card._id, ...exactFieldSelector(card,
      ['syncExternalId', 'title', 'description', 'archived', 'startAt', 'dueAt', 'dueComplete', 'syncLastSource', ...(body.openProjectCustomFields || Object.keys(writableMappings).length ? ['customFields'] : []),
        ...(['targetVersions', 'sprint'].some(field => Object.hasOwn(body, field)) ? ['scrum', 'scrumRevision'] : []),
        ...(labelWrite ? ['labelIds', 'syncLabelIds'] : [])]) };
    // Compare the trusted snapshot without the custom-field search filter.
    const stillCurrent = async () => {
      await assertCurrent();
      if (body.openProjectCustomFields) {
        await assertCustomFieldAccess();
        if (!await sameOpenProjectCustomDefinitions(list.boardId, customEdits.get(card._id).map(change => change.field))) return false;
      }
      if (labelWrite && !await Boards.findOneAsync({ _id: list.boardId,
        ...exactFieldSelector(labelSnapshot, ['labels']) }, { fields: { _id: 1 } })) return false;
      return !!await fieldReadContext.exit(() => Cards.findOneAsync(selector, { fields: { _id: 1 } }));
    };
    if (!await stillCurrent()) continue;
    const warning = await writeOpenProject(source, credential, byId.get(card.syncExternalId), body, stillCurrent);
    if (typeof warning === 'string') warnings.add(warning);
  }
  if (sendComments) {
    await writeNewSyncComments({ source, assertCurrent, scope, cards, targets: byId,
      prepareBody: text => text,
      send: (item, body, claim) => addOpenProjectComment(source, credential, item, body, claim),
    });
  }
  if (sendTimeEntries) {
    await updateOpenProjectTimeEntries({ scope, cards, targets: byId, assertCurrent,
      update: (item, entry, checkCurrent) => updateTimeEntry(source, credential, item, entry, checkCurrent),
    });
    await removeOpenProjectTimeEntries({ scope, cards, targets: byId, assertCurrent,
      remove: (item, entry, checkCurrent) => removeTimeEntry(source, credential, item, entry, checkCurrent),
    });
    await writeOpenProjectTimeEntries({ source, scope, cards, targets: byId, assertCurrent,
      send: (item, entry, claim) => sendTimeEntry(source, credential, item, entry, source.openProjectTimeActivityId, claim),
    });
  }
  if (sendCatalog) await writeCatalogPlanningFields({ kind: 'release', list, source, credential, raw, catalogActor, assertCurrent,
    warn: message => warnings.add(message) });
  if (warnings.size) throw new Error([...warnings].join(' '));
}

export async function writeBackToJira({ list, source, sourceKey, credential, assertCurrent, estimateMapping, timeMappings = {}, jiraLabelSnapshots, cardScope, catalogActor }) {
  if (source.type !== 'jira' || !source.writeBack || !source.writeBackSince) return;
  if (isSandstormServer()) throw new Error('Writing back to Jira is not available in Sandstorm.');
  const cloud = isJiraCloud(source.url);
  const { jiraTextToMarkdown, jiraWikiToMarkdown, jiraWikiBaseUrl } = require('/models/lib/jiraWikiMarkup');
  const { jiraCloudDescription, jiraDataCenterDescription, assertEquivalentDescription } = require('/models/lib/jiraDescriptionWriteBack');
  const { adfPlainText } = require('/models/lib/externalParsers');
  const readWiki = issue => value => jiraWikiToMarkdown(value, { baseUrl: jiraWikiBaseUrl(issue) });
  const writableTimes = Object.fromEntries(Object.entries(timeMappings)
    .filter(([field, mapping]) => ['originalEstimate', 'remainingEstimate'].includes(field) && !mapping.jiraReadOnly));
  const writableCustomFields = { ...writableTimes, ...Object.fromEntries(Object.entries(timeMappings)
    .filter(([field, mapping]) => Object.hasOwn(JIRA_SYNC_TEXT_FIELDS, field) && !mapping.jiraReadOnly &&
      (field !== 'jiraStatus' || (!source.statusId && !source.filterId)))) };
  const writableEstimate = estimateMapping?.readOnly ? null : estimateMapping;
  const writableMappings = writableEstimate ? { ...writableCustomFields, estimate: writableEstimate } : writableCustomFields;
  const fields = (source.fields || ['title', 'description']).filter(field =>
    ['title', 'description', 'dueDate', 'startDate'].includes(field) || Object.hasOwn(writableMappings, field));
  const sendPlanning = source.fields?.some(field => ['releases', 'sprint'].includes(field)) &&
    !source.statusId && !source.filterId && !await planningUnavailable(await Boards.findOneAsync(list.boardId));
  const sendReleases = sendPlanning && source.fields.includes('releases');
  const sendSprint = sendPlanning && source.fields.includes('sprint');
  const sendComments = source.fields?.includes('comments');
  const sendLabels = source.fields?.includes('labels') && source.jiraLabelWriteBackSince instanceof Date && jiraLabelSnapshots;
  if (!fields.length && !sendPlanning && !sendComments && !sendLabels) return;
  const raw = await fetchJiraIssues({ ...source, fields: [...fields, ...(sendReleases ? ['releases'] : []), ...(sendSprint ? ['sprint'] : []), ...(sendComments ? ['comments'] : []), ...(sendLabels ? ['labels'] : [])],
    estimateFieldId: writableEstimate?.estimateFieldId }, credential);
  const byKey = new Map(raw.issues.map(issue => [issue.key, issue]));
  if (byKey.size !== raw.issues.length) throw new Error('Jira returned a repeated issue key.');
  const { addIssueDueDates } = require('/models/lib/listSyncIssueDueDates');
  const { addSyncEstimates, cardSyncEstimate } = require('/models/lib/listSyncEstimate');
  const { addSyncTimeEstimates, cardSyncTimes, syncValueChanges } = require('/models/lib/listSyncTimeEstimates');
  let tasks = addSyncTimeEstimates(addSyncEstimates(parseJira(raw).tasks, raw, writableEstimate), raw, writableCustomFields);
  if (fields.includes('dueDate')) tasks = addIssueDueDates('jira', raw, tasks);
  if (fields.includes('startDate')) {
    tasks = addIssueDueDates('jira', raw, tasks, 'startDate');
  }
  const scope = { boardId: list.boardId, listId: list._id, syncSourceKey: sourceKey, ...cardScope };
  const cards = await Cards.find({ ...scope, syncExternalId: { $in: [...byKey.keys()] } }, {
    transform: null, fields: { syncExternalId: 1, title: 1, description: 1, archived: 1, dueAt: 1, startAt: 1, syncLastSource: 1, customFields: 1, ...(sendPlanning ? { scrum: 1, scrumRevision: 1 } : {}), ...(sendLabels ? { labelIds: 1, jiraLabelBaseline: 1 } : {}) },
  }).fetchAsync();
  const rejectedUpdates = [];
  if (sendLabels) {
    const { planJiraLabelWriteBack, planJiraPriorityWriteBack, planJiraOptionWriteBack } = require('/models/lib/jiraLabelWriteBack');
    const board = await Boards.findOneAsync(list.boardId);
    for (const card of cards) {
      if (card.archived || card.jiraLabelBaseline?.since?.getTime() !== source.jiraLabelWriteBackSince.getTime()) continue;
      const issue = byKey.get(card.syncExternalId);
      const operations = planJiraLabelWriteBack(card, board?.labels || [], card.jiraLabelBaseline.remote.map(label => label.name));
      const assertCard = async () => {
        await assertCurrent();
        return !!await Cards.findOneAsync({ ...scope, _id: card._id, archived: false, deletedAt: null,
          ...exactFieldSelector(card, ['syncExternalId', 'labelIds', 'jiraLabelBaseline']),
        }, { fields: { _id: 1 } });
      };
      try {
        if (operations.length) {
          const updated = await updateJiraIssueLabels(source, credential, issue, operations, assertCard);
          if (!updated) {
            rejectedUpdates.push('Jira label changes could not be confirmed. Sync will retry.');
            continue;
          }
        }
        const priority = planJiraPriorityWriteBack(card, board?.labels || [], issue.fields?.priority);
        const priorityId = priority !== undefined ? await updateJiraIssuePriority(source, credential, issue, priority, assertCard) : undefined;
        const optionChanges = planJiraOptionWriteBack(card, board?.labels || [], issue.fields);
        if (sendReleases) delete optionChanges.fixVersions;
        const { optionIds, skippedOptions } = Object.keys(optionChanges).length
          ? await updateJiraIssueOptions(source, credential, issue, optionChanges, assertCard) : { optionIds: {}, skippedOptions: [] };
        if (priority !== undefined && priorityId === undefined) {
          rejectedUpdates.push(`Jira did not allow the priority edit for issue ${issue.id}.`);
        }
        if (skippedOptions.length) {
          rejectedUpdates.push(`Jira did not allow ${skippedOptions.length} label field edit(s) for issue ${issue.id}.`);
        }
        if ((priority === undefined || priorityId !== undefined) && !skippedOptions.length) {
          jiraLabelSnapshots.set(card._id, { localIds: card.labelIds || [], operations, priorityId, optionIds });
        }
      } catch (error) {
        if (![400, 409, 422].includes(error.status)) throw error;
        rejectedUpdates.push(`Jira refused the label update for issue ${issue.id} with HTTP ${error.status}.`);
      }
    }
  }
  const datedCards = cards.map(card => ({ ...card, ...cardSyncTimes(card, writableCustomFields), estimate: cardSyncEstimate(card, writableEstimate),
    startDate: card.startAt?.toISOString().slice(0, 10) || '',
    dueDate: card.dueAt?.toISOString().slice(0, 10) || '' }));
  let invalidTimeEstimates = 0;
  let skippedStartDates = 0;
  let skippedDueDates = 0;
  let skippedEnvironments = 0;
  let skippedDescriptions = 0;
  let skippedTitles = 0;
  let skippedIssueTypes = 0;
  let skippedPeopleEdits = 0;
  let unconfirmedEstimateEdits = 0;
  let skippedResolutions = 0;
  let skippedStatuses = 0;
  let skippedReleaseEdits = 0;
  const edits = new Map(planTaskTextWriteBack({ tasks, cards: datedCards, fields, timeMappings: writableMappings })
    .map(row => [row.card._id, row]));
  if (sendReleases) await addReleaseAssignmentEdits({ cards, edits, list, source,
    remoteById: byKey, plan: planJiraReleaseWriteBack, field: 'fixVersions' });
  for (const { card, body } of edits.values()) {
    const issue = byKey.get(card.syncExternalId);
    const prefix = `[${issue.key}] `;
    const remoteFields = {};
    if (body.fixVersions !== undefined) remoteFields.fixVersions = body.fixVersions;
    if (body.title !== undefined && typeof issue.fields?.summary === 'string') {
      const summary = (body.title === prefix.trim() ? '' : body.title.startsWith(prefix)
        ? body.title.slice(prefix.length) : body.title).trim();
      if (summary) remoteFields.summary = summary;
    }
    let canonicalDescription;
    if (body.description !== undefined) {
      remoteFields.description = cloud ? jiraCloudDescription(body.description, issue.fields.description)
        : jiraDataCenterDescription(body.description, issue.fields.description, readWiki(issue));
      canonicalDescription = jiraTextToMarkdown(remoteFields.description, adfPlainText, { baseUrl: jiraWikiBaseUrl(issue) });
      assertEquivalentDescription(body.description, canonicalDescription);
    }
    let canonicalEnvironment;
    if (body.jiraEnvironment !== undefined) {
      const text = body.jiraEnvironment;
      remoteFields.environment = text === null ? null : cloud
        ? jiraCloudDescription(text, issue.fields.environment)
        : jiraDataCenterDescription(text, issue.fields.environment, readWiki(issue));
      canonicalEnvironment = remoteFields.environment === null ? null
        : jiraTextToMarkdown(remoteFields.environment, adfPlainText, { baseUrl: jiraWikiBaseUrl(issue) });
      if (text !== null) assertEquivalentDescription(text, canonicalEnvironment || '');
    }
    const editsStatus = Object.hasOwn(body, 'jiraStatus');
    const transitionResolution = editsStatus && (body.jiraResolution === null || validJiraResolution(body.jiraResolution))
      ? body.jiraResolution : undefined;
    if (body.jiraResolution !== undefined && transitionResolution === undefined) remoteFields.resolution = body.jiraResolution;
    if (body.jiraIssueType !== undefined) remoteFields.issuetype = body.jiraIssueType;
    for (const [field, { remote }] of Object.entries(JIRA_SYNC_PEOPLE_FIELDS)) {
      if (body[field] !== undefined) remoteFields[remote] = body[field];
    }
    const startDateField = body.startDate !== undefined && raw.jiraStartDateFieldId &&
      card.syncLastSource?.startDateMapping === raw.jiraStartDateFieldId ? raw.jiraStartDateFieldId : undefined;
    if (startDateField) remoteFields[startDateField] = body.startDate || null;
    if (body.dueDate !== undefined) remoteFields.duedate = body.dueDate || null;
    const estimateField = body.estimate !== undefined ? writableEstimate.estimateFieldId : undefined;
    if (estimateField) remoteFields[estimateField] = body.estimate;
    const edit = {};
    for (const field of Object.keys(writableTimes)) {
      if (body[field] === undefined || !issue.fields?.timetracking) continue;
      const minutes = Math.round(body[field] * 60);
      if (body[field] === null || !Number.isSafeInteger(minutes) || minutes / 60 !== body[field]) {
        invalidTimeEstimates += 1;
        continue;
      }
      edit[field] = `${minutes}m`;
    }
    const timetracking = Object.keys(edit).length ? edit : undefined;
    if (!Object.keys(remoteFields).length && !timetracking && !editsStatus) continue;
    const selector = { ...scope, _id: card._id, deletedAt: null, ...exactFieldSelector(card,
      ['syncExternalId', 'title', 'description', 'archived', 'dueAt', 'startAt', 'syncLastSource', ...(Object.keys(writableMappings).length ? ['customFields'] : []),
        ...(Object.hasOwn(body, 'fixVersions') ? ['scrum', 'scrumRevision'] : [])]) };
    await assertCurrent();
    const stillCurrent = async () => {
      await assertCurrent();
      return !!await fieldReadContext.exit(() => Cards.findOneAsync(selector, { fields: { _id: 1 } }));
    };
    const { updated, skippedStartDate, skippedDueDate, skippedDescription, skippedTitle, skippedEnvironment, skippedIssueType, skippedPeople = 0, skippedResolution, skippedFixVersions,
      confirmedIssueType, unconfirmedIssueType, skippedEstimates = 0, rejectedStatus } =
      Object.keys(remoteFields).length || timetracking
        ? await updateJiraIssue(source, credential, issue, remoteFields, stillCurrent, timetracking, startDateField, estimateField)
        : {};
    if (rejectedStatus) {
      rejectedUpdates.push(`Jira refused the update for issue ${issue.id} with HTTP ${rejectedStatus}.`);
    }
    if (editsStatus) {
      const transition = unconfirmedIssueType || rejectedStatus ? { status: false, resolution: false }
        : await transitionJiraIssue(source, credential, issue, body.jiraStatus, stillCurrent, transitionResolution,
          confirmedIssueType || issue.fields?.issuetype?.id);
      if (!transition.status) skippedStatuses += 1;
      if (transitionResolution !== undefined && !transition.resolution) skippedResolutions += 1;
    }
    if (skippedStartDate) skippedStartDates += 1;
    if (skippedDueDate) skippedDueDates += 1;
    if (skippedEnvironment) skippedEnvironments += 1;
    if (skippedDescription) skippedDescriptions += 1;
    if (skippedTitle) skippedTitles += 1;
    if (skippedIssueType) skippedIssueTypes += 1;
    skippedPeopleEdits += skippedPeople;
    unconfirmedEstimateEdits += skippedEstimates;
    if (skippedResolution) skippedResolutions += 1;
    if (skippedFixVersions) skippedReleaseEdits += 1;
    if (!updated) continue;
    const changes = {};
    if (!skippedTitle && remoteFields.summary && card.title !== prefix + remoteFields.summary) {
      changes.title = prefix + remoteFields.summary;
    }
    if (!skippedDescription && canonicalDescription !== undefined && card.description !== canonicalDescription) changes.description = canonicalDescription;
    if (!skippedEnvironment && canonicalEnvironment !== undefined && card.jiraEnvironment !== canonicalEnvironment) {
      Object.assign(changes, syncValueChanges({ jiraEnvironment: canonicalEnvironment }, card, null, writableCustomFields));
    }
    if (Object.keys(changes).length) {
      await assertCurrent();
      await fieldReadContext.exit(() => Cards.updateAsync(selector, { $set: changes }, { trimStrings: false, removeEmptyStrings: false }));
    }
  }
  if (sendSprint) {
    const { jiraPlanningFields, jiraSprintCatalog } = require('/models/lib/jiraScrumPlanning');
    const fieldId = jiraPlanningFields(raw).sprint;
    if (fieldId) {
      const catalog = jiraSprintCatalog(raw.jiraProjectSprints);
      const { origin, sprints } = await readSprintWriteBackRecords(list, source, cards);
      let sent = 0;
      for (const card of cards) {
        if (sent >= MAX_WRITES_PER_RUN) break;
        const issue = byKey.get(card.syncExternalId);
        const move = planJiraSprintWriteBack({ card, origin, sprints, remote: issue, fieldId, catalog });
        if (!move) continue;
        const selector = { ...scope, _id: card._id, deletedAt: null, ...exactFieldSelector(card,
          ['syncExternalId', 'archived', 'scrum', 'scrumRevision', 'syncLastSource']) };
        const stillCurrent = async () => {
          await assertCurrent();
          return Boolean(await Cards.findOneAsync(selector, { fields: { _id: 1 } }));
        };
        const { attempted, confirmed, warning } =
          await moveJiraIssueSprint(source, credential, issue, fieldId, move, catalog, stillCurrent);
        if (attempted) sent += 1;
        if (warning) rejectedUpdates.push(warning);
        if (confirmed && await stillCurrent()) {
          await Cards.updateAsync(selector, { $set: { 'syncLastSource.sprint': move.local } },
            { removeEmptyStrings: false });
        }
      }
    }
  }
  if (sendComments && ['business', 'software'].includes(raw.commentProjectType)) {
    const targets = new Map([...byKey].filter(([, issue]) => issue.fields?.security === null));
    const prepareBody = (text, issue) => {
      const body = cloud ? jiraCloudDescription(text, null) : jiraDataCenterDescription(text, null, readWiki(issue));
      assertEquivalentDescription(text, jiraTextToMarkdown(body, adfPlainText, { baseUrl: jiraWikiBaseUrl(issue) }));
      return body;
    };
    await writeJiraCommentEdits({ scope, cards, targets, assertCurrent, prepareBody,
      send: (issue, comment, previous, body, checkCurrent) =>
        updateJiraIssueComment(source, credential, issue, comment.jiraCommentSentBaseline.remoteId, previous, body, checkCurrent),
    });
    await writeNewSyncComments({ source, assertCurrent, scope, cards, targets, trackDelivery: cloud, trackJiraEdit: true,
      prepareBody,
      send: (issue, body, claim, deliveryId) => addJiraIssueComment(source, credential, issue, body, claim, deliveryId),
    });
  }
  if (sendComments && raw.commentProjectType === 'service_desk' && source.jiraServicePublicCommentsSince instanceof Date) {
    const targets = new Map([...byKey].filter(([, issue]) =>
      issue.fields?.security === null && Array.isArray(issue.syncComments)));
    const prepareEditBody = (text, issue) => {
      const body = cloud ? jiraCloudDescription(text, null) : jiraDataCenterDescription(text, null, readWiki(issue));
      assertEquivalentDescription(text, jiraTextToMarkdown(body, adfPlainText, { baseUrl: jiraWikiBaseUrl(issue) }));
      return body;
    };
    await writeJiraCommentEdits({ scope, cards, targets, assertCurrent, serviceRequest: true, prepareBody: prepareEditBody,
      send: (issue, comment, previous, body, checkCurrent) =>
        updateJiraIssueComment(source, credential, issue, comment.jiraCommentSentBaseline.remoteId,
          previous, body, checkCurrent, { serviceRequest: true }),
    });
    await writeNewSyncComments({ source: { ...source, writeBackSince: source.jiraServicePublicCommentsSince },
      assertCurrent, scope, cards, targets, trackJiraEdit: true, serviceRequest: true, prepareBody: (text, issue) => {
        // The customer request API accepts a string on both Cloud and Data Center.
        const body = jiraDataCenterDescription(text, null, readWiki(issue));
        assertEquivalentDescription(text, readWiki(issue)(body));
        return body;
      },
      send: (issue, body, claim) => addJiraServiceRequestComment(source, credential, issue, body, claim),
    });
  }
  const warnings = rejectedUpdates;
  if (invalidTimeEstimates) {
    warnings.push(`Jira skipped ${invalidTimeEstimates} time estimate edit(s). Enter a duration in whole minutes, including zero.`);
  }
  if (unconfirmedEstimateEdits) warnings.push(`Jira did not confirm ${unconfirmedEstimateEdits} estimate edit(s).`);
  if (skippedPeopleEdits) warnings.push('Jira did not allow ' + skippedPeopleEdits + ' assignee or reporter edit(s).');
  if (skippedReleaseEdits) warnings.push('Jira did not confirm ' + skippedReleaseEdits + ' fix version edit(s).');
  if (skippedStatuses) warnings.push('Jira did not allow ' + skippedStatuses + ' status transition(s).');
  if (skippedResolutions) warnings.push('Jira did not allow ' + skippedResolutions + ' resolution edit(s).');
  if (skippedIssueTypes) warnings.push('Jira did not allow ' + skippedIssueTypes + ' issue type edit(s).');
  if (skippedEnvironments) warnings.push(`Jira did not allow ${skippedEnvironments} Environment edit(s).`);
  if (skippedTitles) warnings.push(`Jira did not confirm ${skippedTitles} title edit(s).`);
  if (skippedDescriptions) warnings.push(`Jira did not confirm ${skippedDescriptions} description edit(s).`);
  if (skippedStartDates) {
    warnings.push(`Jira did not allow ${skippedStartDates} Start date edit(s).`);
  }
  if (skippedDueDates) warnings.push(`Jira did not confirm ${skippedDueDates} due date edit(s).`);
  if (sendReleases && catalogActor && !cardScope) {
    await writeCatalogPlanningFields({ kind: 'release', list, source, credential, raw, catalogActor, assertCurrent,
      warn: message => warnings.push(message) });
  }
  if (sendSprint && catalogActor && !cardScope) {
    await writeCatalogPlanningFields({ kind: 'sprint', list, source, credential, raw, catalogActor, assertCurrent,
      warn: message => warnings.push(message) });
  }
  if (warnings.length) throw new Error(warnings.join(' '));
}

async function writeJiraCommentEdits({ scope, cards, targets, assertCurrent, prepareBody, send, serviceRequest = false }) {
  const active = new Map(cards.filter(card => !card.archived && targets.has(card.syncExternalId)).map(card => [card._id, card]));
  if (!active.size) return;
  const collection = CardComments.rawCollection();
  const candidates = collection.find({ boardId: scope.boardId, cardId: { $in: [...active.keys()] },
    'jiraCommentSentBaseline.sourceKey': scope.syncSourceKey, 'jiraCommentSentBaseline.remoteId': { $exists: true },
    deletedAt: null, parentId: null }, { projection: { cardId: 1, text: 1, jiraCommentSentBaseline: 1 } });
  let writes = 0;
  try {
    for await (const comment of candidates) {
      const baseline = comment.jiraCommentSentBaseline;
      const card = active.get(comment.cardId);
      if (!!baseline.serviceRequest !== serviceRequest || baseline.issueKey !== card.syncExternalId || comment.text === baseline.text || !comment.text?.trim()) continue;
      const selector = { _id: comment._id, boardId: scope.boardId, cardId: card._id, deletedAt: null,
        ...exactFieldSelector(comment, ['text', 'jiraCommentSentBaseline']) };
      const issue = targets.get(card.syncExternalId);
      const updated = await send(issue, comment, prepareBody(baseline.text, issue), prepareBody(comment.text, issue), async () => {
        await assertCurrent();
        const current = await Cards.findOneAsync({ ...scope, _id: card._id, syncExternalId: card.syncExternalId,
          archived: { $ne: true }, deletedAt: null }, { fields: { _id: 1 } });
        return !!current && !!await collection.findOne(selector, { projection: { _id: 1 } });
      });
      if (!updated) throw new Error('The Jira comment is unavailable for editing.');
      // Preserve a newer local edit by advancing only the delivered baseline.
      await collection.updateOne({ _id: comment._id, ...exactFieldSelector(comment, ['jiraCommentSentBaseline']) },
        { $set: { 'jiraCommentSentBaseline.text': comment.text } });
      if (++writes >= MAX_WRITES_PER_RUN) break;
    }
  } finally {
    await candidates.close();
  }
}

async function writeNewSyncComments({ source, assertCurrent, scope, cards, targets, prepareBody, send, trackDelivery, trackJiraEdit, serviceRequest }) {
  const providers = {
    jira: ['Jira', 'jiraCommentSendStartedAt', 'jiraSentCommentId'],
    openproject: ['OpenProject', 'openProjectCommentSendStartedAt', 'openProjectSentCommentId'],
    planka: ['Planka', 'plankaCommentSendStartedAt', 'plankaSentCommentId'],
  };
  const [provider, pendingField, sentField] = providers[source.type];
  const otherPending = Object.values(providers).filter(([, field]) => field !== pendingField)
    .map(([, field]) => [field, { $exists: false }]);
  const sentFields = Object.values(providers).map(([, , field]) => [field, { $exists: false }]);
  const activeCards = new Map(cards.filter(card => !card.archived && targets.has(card.syncExternalId))
    .map(card => [card._id, card]));
  if (!activeCards.size) return;
  const unsent = { boardId: scope.boardId, cardId: { $in: [...activeCards.keys()] },
    syncCommentId: { $exists: false }, ...Object.fromEntries([...sentFields, ...otherPending]),
    todoistSendStartedAt: { $exists: false },
    parentId: null, createdAt: { $gte: new Date(source.writeBackSince) } };
  const comments = await CardComments.find({ ...unsent, [pendingField]: { $exists: false } },
    { fields: { cardId: 1, text: 1 }, sort: { createdAt: 1, _id: 1 }, limit: MAX_WRITES_PER_RUN }).fetchAsync();
  for (const comment of comments) {
    if (typeof comment.text !== 'string' || !comment.text.trim()) continue;
    const card = activeCards.get(comment.cardId);
    const target = targets.get(card.syncExternalId);
    const body = prepareBody(comment.text, target);
    const attemptedAt = new Date();
    const deliveryId = trackDelivery ? randomUUID() : undefined;
    const filter = { ...unsent, _id: comment._id, cardId: card._id, text: comment.text,
      [pendingField]: { $exists: false } };
    const id = await send(target, body, async () => {
      await assertCurrent();
      if (!await Cards.findOneAsync({ ...scope, _id: card._id, syncExternalId: card.syncExternalId,
        archived: { $ne: true } }, { fields: { _id: 1 } })) return false;
      // These APIs do not guarantee idempotent comment creation. A request
      // whose delivery is unconfirmed must never be sent automatically again.
      return !!await CardComments.updateAsync(filter, { $set: { [pendingField]: attemptedAt,
        ...(deliveryId ? { jiraCommentDeliveryId: deliveryId } : {}),
        ...(source.type === 'planka' ? { plankaCommentSentBaseline: { sourceKey: scope.syncSourceKey,
          cardId: card.syncExternalId, text: comment.text } } : {}),
        ...(trackJiraEdit ? { jiraCommentSentBaseline: { sourceKey: scope.syncSourceKey, issueKey: card.syncExternalId,
          text: comment.text, ...(serviceRequest ? { serviceRequest: true } : {}) } } : {}) } });
    }, deliveryId);
    if (!id) continue;
    await assertCurrent();
    await CardComments.updateAsync({ _id: comment._id, cardId: card._id, boardId: scope.boardId,
      [pendingField]: attemptedAt }, { $set: { [sentField]: id,
      ...(trackJiraEdit ? { 'jiraCommentSentBaseline.remoteId': id } : {}) },
      $unset: { [pendingField]: '', ...(deliveryId ? { jiraCommentDeliveryId: '' } : {}) } });
  }
  if (await CardComments.findOneAsync({ ...unsent, [pendingField]: { $exists: true } }, { fields: { _id: 1 } })) {
    throw new Error(`A ${provider} comment delivery is unconfirmed. Check the source before sending it again.`);
  }
}

async function writePlankaCommentEdits({ scope, cards, assertCurrent, edit }) {
  const active = new Map(cards.filter(card => !card.archived).map(card => [card._id, card]));
  if (!active.size) return;
  const sourcePattern = mappedListSourceKeyPattern(scope.syncSourceKey);
  const sourceKey = sourcePattern ? { $regex: sourcePattern } : scope.syncSourceKey;
  const collection = CardComments.rawCollection();
  const candidates = collection.find({
    boardId: scope.boardId, cardId: { $in: [...active.keys()] },
    'plankaCommentSentBaseline.sourceKey': sourceKey, plankaSentCommentId: { $exists: true },
    deletedAt: null, parentId: null,
  }, { projection: { cardId: 1, text: 1, plankaSentCommentId: 1, plankaCommentSentBaseline: 1 } });
  let writes = 0;
  try {
    for await (const comment of candidates) {
      const card = active.get(comment.cardId);
      const baseline = comment.plankaCommentSentBaseline;
      if (baseline.cardId !== card.syncExternalId || baseline.text === comment.text || !comment.text?.trim()) continue;
      const identity = { _id: comment._id, boardId: scope.boardId, cardId: card._id, deletedAt: null,
        ...exactFieldSelector(comment, ['plankaSentCommentId', 'plankaCommentSentBaseline']) };
      const updated = await edit(card.syncExternalId, comment.plankaSentCommentId, baseline.text, comment.text, async () => {
        await assertCurrent();
        return !!await Cards.findOneAsync({ ...scope, _id: card._id, syncExternalId: card.syncExternalId,
          archived: { $ne: true }, deletedAt: null }, { fields: { _id: 1 } })
          && !!await collection.findOne({ ...identity, text: comment.text }, { projection: { _id: 1 } });
      });
      if (!updated) throw new Error('A Planka comment changed or is unavailable for editing.');
      await collection.updateOne(identity, { $set: { 'plankaCommentSentBaseline.text': comment.text } });
      if (++writes >= MAX_WRITES_PER_RUN) break;
    }
  } finally {
    await candidates.close();
  }
}

async function writePlankaCommentDeletes({ scope, cards, assertCurrent, remove }) {
  const active = new Map(cards.filter(card => !card.archived).map(card => [card._id, card]));
  if (!active.size) return;
  const sourcePattern = mappedListSourceKeyPattern(scope.syncSourceKey);
  const sourceKey = sourcePattern ? { $regex: sourcePattern } : scope.syncSourceKey;
  const pending = await PlankaCommentDeletes.find({
    boardId: scope.boardId, sourceKey, cardId: { $in: [...active.keys()] },
  }, { limit: MAX_WRITES_PER_RUN }).fetchAsync();
  for (const deletion of pending) {
    const card = active.get(deletion.cardId);
    if (card.syncExternalId !== deletion.externalCardId) continue;
    const deleted = await remove(deletion.externalCardId, deletion.remoteId,
      text => plankaCommentTextHash(text) === deletion.previousHash, async () => {
      await assertCurrent();
      return !!await Cards.findOneAsync({ ...scope, _id: card._id, syncExternalId: card.syncExternalId,
        archived: { $ne: true }, deletedAt: null }, { fields: { _id: 1 } })
        && !await CardComments.findOneAsync({ _id: deletion._id }, { fields: { _id: 1 } });
    });
    if (!deleted) throw new Error('A Planka comment changed or is unavailable for deletion.');
    await PlankaCommentDeletes.removeAsync(deletion._id);
  }
}

export async function writeBackToPlanka({ list, source, sourceKey, credential, assertCurrent, plankaLabelSnapshots, cardScope, request = apiImportRequest }) {
  if (source.type !== 'planka' || !source.writeBack || !source.writeBackSince) return;
  if (isSandstormServer()) throw new Error('Writing back to Planka is not available in Sandstorm.');
  const fields = (source.fields || ['title', 'description']).filter(field => ['title', 'description', 'dueDate', 'dueComplete', 'spentTime'].includes(field));
  const since = source.plankaLabelWriteBackSince;
  const sendLabels = plankaLabelSnapshots && since instanceof Date && source.fields?.includes('labels');
  const sendComments = source.fields?.includes('comments');
  const sendChecklists = source.fields?.includes('checklists');
  if (!fields.length && !sendLabels && !sendComments && !sendChecklists) return;
  const sign = apiSyncCredentials(source.type, source, credential);
  const scope = { boardId: list.boardId, listId: list._id, syncSourceKey: sourceKey, ...cardScope };
  await assertCurrent();
  let eligibleCards;
  await writeCardChanges(sign, source.projectKey, request, async planka => {
    let tasks = parsePlankaApi({ planka }).tasks.filter(task => task.externalId && !task.archived);
    if (fields.includes('dueDate')) tasks = addPlankaSyncDueDates(planka, tasks);
    if (fields.includes('dueComplete')) tasks = addPlankaSyncDueComplete(planka, tasks);
    if (fields.includes('spentTime')) tasks = addPlankaSyncSpentTime(planka, tasks);
    const labelState = sendLabels ? plankaSyncLabelState(planka) : undefined;
    const board = labelState ? await Boards.findOneAsync(list.boardId, { fields: { labels: 1 } }) : undefined;
    const upstream = new Map(planka.included.cards.map(card => [String(card.id).trim(), card]));
    const cards = await Cards.find({ ...scope, syncExternalId: { $in: tasks.map(task => task.externalId) } }, {
      transform: null, fields: { syncExternalId: 1, syncChecklistSourceKey: 1, title: 1, description: 1, archived: 1, dueAt: 1, dueComplete: 1, spentTime: 1, syncLastSource: 1, ...(labelState ? { labelIds: 1, plankaLabelBaseline: 1 } : {}) },
    }).fetchAsync();
    eligibleCards = cards;
    const datedCards = cards.map(card => ({ ...card, dueDate: card.dueAt?.toISOString() || '' }));
    const textChanges = new Map(planTaskTextWriteBack({ tasks, cards: datedCards, fields })
      .map(({ card, body }) => [card._id, body]));
    let labelWrites = 0;
    return datedCards.flatMap(card => {
      const body = textChanges.get(card._id) || {};
      let labelChanges = [];
      if (labelState && card.plankaLabelBaseline?.since?.getTime() === since.getTime()) {
        if (!card.archived) {
          labelChanges = planPlankaLabelChanges(card, board?.labels || [], labelState.catalog,
            labelState.attached.get(card.syncExternalId));
        }
        if (labelWrites + labelChanges.length > MAX_WRITES_PER_RUN) labelChanges = [];
        else {
          plankaLabelSnapshots.set(card._id, { localIds: card.labelIds || [], operations: labelChanges });
          labelWrites += labelChanges.length;
        }
      }
      const stopwatch = plankaStopwatchForHours(body.spentTime);
      const selector = { ...scope, _id: card._id, ...exactFieldSelector(card,
        ['syncExternalId', 'title', 'description', 'archived', 'dueAt', 'dueComplete', 'syncLastSource',
          ...(fields.includes('spentTime') ? ['spentTime'] : []), ...(labelChanges.length ? ['labelIds', 'plankaLabelBaseline'] : [])]) };
      const dueCompleteField = plankaDueCompleteField(upstream.get(card.syncExternalId));
      const patch = {
        ...(body.title !== undefined ? { name: body.title } : {}),
        ...(body.description !== undefined ? { description: body.description || null } : {}),
        ...(stopwatch ? { stopwatch } : {}),
        ...(body.dueDate !== undefined ? { dueDate: body.dueDate || null } : {}),
        ...(dueCompleteField && body.dueComplete !== undefined ? { [dueCompleteField]: body.dueComplete } : {}),
      };
      if (!Object.keys(patch).length && !labelChanges.length) return [];
      return [{ id: card.syncExternalId, body: patch, labelChanges,
        async stillCurrent() {
          await assertCurrent();
          return !!await Cards.findOneAsync(selector, { fields: { _id: 1 } });
        },
      }];
    });
  }, sendComments ? async (targets, send, edit, remove) => {
    await writePlankaCommentDeletes({ scope, cards: eligibleCards, assertCurrent, remove });
    await writePlankaCommentEdits({ scope, cards: eligibleCards, assertCurrent, edit });
    await writeNewSyncComments({
      source, assertCurrent, scope, cards: eligibleCards, targets: new Map([...targets.keys()].map(id => [id, id])),
      prepareBody: text => ({ text }), send,
    });
  } : undefined, sendChecklists ? (board, patch, create, remove) => writePlankaChecklistEdits({
    board, scope, cards: eligibleCards, assertCurrent, patch, create, remove, since: source.writeBackSince, limit: MAX_WRITES_PER_RUN,
  }) : undefined);
}

export default writeBackToGitlab;
