import { parseYouTrackApi } from './apiImport/youtrackapi.js';
import { zenkitImportStages, zenkitStageElement } from './apiImport/zenkit.js';
import { statusIdsByList } from './importSyncMappings.js';
import { importedPortableAttachments } from './portableAttachments.js';
import cardKinds from './cardKinds.js';
import { isPersonWipLimit } from './boardFlowPolicies.js';
import { jiraImportListName } from './jiraScrumMetadata.js';
import { parseAzureDevOpsApi } from './azureDevOpsApiFormat.js';
import { jiraImportTitle, jiraPortableSwimlane } from './jiraIssueExtras.js';
import { jiraIssueReferenceResolver } from './jiraIssueDependencies.js';
import { importedBoardAppearance, importedColor, importedContainerColors, importedListFlow, importedListLimits, isPortableStringTemplateValue, MAX_OPENPROJECT_TEXT } from './importedTaskPlan.js';
import { ALLOWED_COLORS } from '../../config/const.js';
import { RECURRENCES } from './recurrenceMap.js';
import { openProjectDistinctFieldNames, openProjectSchemaFieldName } from './openProjectFieldNames.js';
import { parseTeamworkApi } from './teamworkApiFormat.js';
import { openProjectSchemaPath, openProjectSyncAttachmentSnapshot, validOpenProjectCustomLink } from './apiImport/openproject.js';
import { isCalendarDate } from './listSyncIssueDueDates.js';
import { jiraSyncFieldLabels } from './jiraLabelWriteBack.js';
import { jiraIssueHistory } from './jiraIssueHistory.js';
import { jiraPublicSyncAttachments } from './apiImport/jira.js';
import { jiraDeliveryId } from './jiraCommentDelivery.js';
import { OPENPROJECT_LABEL_COLLECTIONS, openProjectVersionLinks, openProjectEmbeddedVersions, openProjectEmbeddedObservedVersions, openProjectPlanningLinkId, openProjectChoicePath, isOpenProjectPrincipalPath, openProjectChoiceWeight, openProjectChoiceParent, openProjectChoiceText } from './openProjectVersions.js';
import { OPENPROJECT_WORK_FIELDS, OPENPROJECT_BACKLOG_POSITION_FIELD, openProjectBacklogPosition, validOpenProjectBacklogPosition, OPENPROJECT_DERIVED_DATES, OPENPROJECT_BOOLEAN_FIELDS, OPENPROJECT_MILESTONE_FIELD, OPENPROJECT_ACTIVITY_HEADING, OPENPROJECT_TEXT_FIELDS, OPENPROJECT_COST_TOTAL_FIELDS, OPENPROJECT_REPOSITORY_FIELDS, OPENPROJECT_VERSION_REFERENCE_FIELDS, openProjectRelationRows, openProjectTextValue, isOpenProjectCustomFieldObject, isoDurationHours, validOpenProjectTimestamp, validOpenProjectWorkValue } from './openProjectDurations.js';
import timeEntryLimits from './timeEntries.js';
import { jiraTimeTracking } from './jiraTimeTracking.js';
import { jiraWikiBaseUrl, jiraTextToMarkdown, jiraTextIsMarkdown } from './jiraWikiMarkup.js';
import { mstodoBodyText } from './mstodoApiFormat.js';
import { kanboardMetadataFields, kanboardRecurrence, KANBOARD_ESTIMATE_FIELD, KANBOARD_COLORS } from './kanboardFields.js';
import { parseTodoTxt } from './todoTxtFormat.js';
import { parseTaskwarrior } from './taskwarriorFormat.js';
import { parseFocalboard, parseFocalboardApi } from './focalboardFormat.js';
import { parseTodoistCsv } from './todoistCsvFormat.js';
import { parsePlannerRows } from './plannerFormat.js';
import { parseMeisterTaskCsv } from './meistertaskCsvFormat.js';
import { parseObsidianKanban } from './obsidianKanbanFormat.js';
import { parseLinearCsv } from './linearCsvFormat.js';
import { parseMeisterTaskApi } from './meisterTaskApiFormat.js';
import { parseTickTickApi } from './ticktickApiFormat.js';
import { parseTickTickCsv } from './ticktickCsvFormat.js';
import { parseClickUpCsv } from './clickupCsvFormat.js';
import { parseNullboard } from './nullboardFormat.js';
import { parseKanri } from './kanriFormat.js';
import { parsePivotalCsv } from './pivotalCsvFormat.js';
import { parseLinearApi } from './linearApiFormat.js';
import { parseClickUpApi } from './clickupApiFormat.js';
import { parseRedmineApi } from './redmineApiFormat.js';
import { parseRedmineCsv } from './redmineCsvFormat.js';
import { parseTasksOrgBackup } from './tasksorgFormat.js';
import { parseMondayApi } from './mondayApiFormat.js';
import { parseMondaySheets } from './mondayFormat.js';
import { parseMsListsApi } from './msListsApiFormat.js';
import { parsePlannerApi } from './plannerApiFormat.js';
import { parseBusinessmapApi } from './businessmapApiFormat.js';
import { parseBusinessmapSheets } from './businessmapFormat.js';
import { parseSuperProductivity } from './superProductivityFormat.js';
import { parseNotionApi } from './notionApiFormat.js';
import { parseTaiga } from './taigaFormat.js';
import { parseVikunjaExport, parseVikunjaApi } from './vikunjaFormat.js';
import { parseFizzyApi } from './fizzyApiFormat.js';
import { parseFizzyExport } from './fizzyFormat.js';
import { parseWrikeApi } from './wrikeApiFormat.js';
import { parseWrikeRows } from './wrikeFormat.js';
import { parseTeamworkSheet } from './teamworkFormat.js';
import { parseQuireCsv } from './quireCsvFormat.js';
import { parseNotionExport } from './notionFormat.js';
import { parsePlaneApi } from './planeApiFormat.js';
import { parsePlaneExport } from './planeFormat.js';
import { parseOrgMode } from './orgModeFormat.js';
import { parsePlankaApi } from './plankaApiFormat.js';
import { parseMicrosoftTodoApi } from './mstodoApiFormat.js';
import { parseAzureDevOpsCsv } from './azureDevOpsCsvFormat.js';
import { parseMsListsCsv } from './msListsCsvFormat.js';
import { parseMsProjectXml } from './msProjectXmlFormat.js';
import { parseOnenoteApi } from './onenoteApiFormat.js';
import { SANDSTORM_APPS, sandstormParser } from './sandstorm/grainApps.js';
import { parseKanbanflowApi } from './kanbanflowApiFormat.js';
import { parseBasecampApi } from './basecampApiFormat.js';
import { parseTodoistApi } from './todoistApiFormat.js';
import { parseConfluenceApi } from './confluenceApiFormat.js';
import { parseGoogleTasksApi } from './googletasksApiFormat.js';
import { parseTrelloListApi } from './trelloListApiFormat.js';
import { parseQuireApi } from './quireApiFormat.js';
import { parseGoogleKeepApi } from './googlekeepApiFormat.js';
import { issueAttachments } from './issueAttachments.js';
import { parseICalendar } from './icalendarFormat.js';
import { parseMattermostBulk, parseTelegramExport, parseWhatsAppChat, parseDiscordExport, parseRocketChatExport, parseTeamsExport } from './chatExportFormats.js';
import {
  embeddedList as embeddedElements, gitlabScrumPlanning, openProjectScrumPlanning, asanaScrumPlanning, STORY_POINTS_FIELD,
} from './externalScrumPlanning.js';
import { adfPlainText } from './jiraAdfPlainText.js';

export { adfPlainText };

// Parsers that normalize exports/API responses from other tools into the common
// "Kanboard shape" { board, columns, swimlanes, tasks } that KanboardCreator
// consumes. Each is best-effort and tolerant of missing fields.
//
// A normalized task: { title, description, column_name, swimlane_name,
//   date_due, owner_username, tags: [string] }.

function uniq(arr) {
  return [...new Set(arr.filter(Boolean))];
}

// --- Kanboard ---------------------------------------------------------------
// Kanboard has no single-file export; its JSON-RPC API is assembled into
// { board, columns, swimlanes, categories, tasks }, each task carrying what
// getAllSubtasks / getAllComments / getTaskTags / getAllTaskFiles /
// getAllTaskLinks returned for it. Ids resolve through the sibling arrays so
// a task with only column_id/swimlane_id/category_id still lands correctly,
// and task links resolve through the tasks' own `id`s into parent cards and
// dependencies.

function byId(items, nameKeys) {
  const map = {};
  (Array.isArray(items) ? items : []).forEach(item => {
    if (!item || item.id === undefined || item.id === null) return;
    const name = nameKeys.map(k => item[k]).find(v => typeof v === 'string' && v);
    if (name) map[String(item.id)] = name;
  });
  return map;
}

function kanboardTags(tags) {
  if (Array.isArray(tags)) return tags.map(t => (typeof t === 'string' ? t : t && t.name)).filter(Boolean);
  // getTaskTags returns { "<tag id>": "<name>" }.
  if (tags && typeof tags === 'object') return Object.values(tags).filter(t => typeof t === 'string' && t);
  return [];
}

// Kanboard's built-in link types (app/Schema/Sql: the `links` table), by id
// and by label. Kanboard stores every link twice, once from each task, the
// second with the opposite label, so each pair below is one relationship seen
// from its two ends.
//   1 relates to             - related-to, both ways
//   2 blocks / 3 is blocked by
//   4 duplicates / 5 is duplicated by
//   6 is a child of / 7 is a parent of   - WeKan's parent card
//   8 targets milestone / 9 is a milestone of
//   10 fixes / 11 is fixed by
const KANBOARD_LINK_IDS = {
  1: 'relates to', 2: 'blocks', 3: 'is blocked by', 4: 'duplicates', 5: 'is duplicated by',
  6: 'is a child of', 7: 'is a parent of', 8: 'targets milestone', 9: 'is a milestone of',
  10: 'fixes', 11: 'is fixed by',
};
// label -> how WeKan keeps it. `dependency` is the WeKan dependency type seen
// from the task the link is listed on; `milestone` has no WeKan equivalent
// and is kept as related-to, which the loss report says.
const KANBOARD_LINK_LABELS = {
  'relates to': { dependency: 'related-to' },
  blocks: { dependency: 'blocks' },
  'is blocked by': { dependency: 'is-blocked-by' },
  duplicates: { dependency: 'duplicates' },
  'is duplicated by': { dependency: 'is-duplicated-by' },
  fixes: { dependency: 'fixes' },
  'is fixed by': { dependency: 'is-fixed-by' },
  'targets milestone': { dependency: 'related-to', milestone: true },
  'is a milestone of': { dependency: 'related-to', milestone: true },
  'is a child of': { parent: 'other' },
  'is a parent of': { parent: 'this' },
};
// The direction-free name of a dependency, so the two rows Kanboard keeps for
// one link become one WeKan dependency: "A blocks B" and "B is blocked by A"
// are both blocks:A>B.
const DEPENDENCY_PAIR = {
  'related-to': ['related', null], blocks: ['blocks', true], 'is-blocked-by': ['blocks', false],
  duplicates: ['duplicates', true], 'is-duplicated-by': ['duplicates', false],
  fixes: ['fixes', true], 'is-fixed-by': ['fixes', false],
};

const hasId = value => value !== undefined && value !== null && value !== '';

// A task's links, as getAllTaskLinks returns them (an array of rows whose
// `task_id` is the OTHER task - TaskLinkModel::getAll selects
// `opposite_task_id AS task_id`), as getTaskLinkById returns one (`task_id`
// this task, `opposite_task_id` the other, `link_id` the type), or grouped by
// label as TaskLinkModel::getAllGroupedByLabel returns them, { label: [rows] }.
function kanboardLinkRows(links) {
  if (Array.isArray(links)) return links.map((row, index) => ({ row, index }));
  if (links && typeof links === 'object') {
    return Object.entries(links).flatMap(([label, rows]) => (Array.isArray(rows) ? rows : [])
      .map((row, index) => ({ row: row && typeof row === 'object' ? { label, ...row } : row, index: `${label}/${index}` })));
  }
  return [];
}

// Parent links and dependencies from every task's Kanboard links, resolved
// only between tasks of this file. Returns { parentRefs: Map(index -> ref),
// dependencies: Map(index -> [{ ref, type }]) } and pushes what is not kept.
function kanboardLinks(rawTasks, unsupported) {
  const refs = rawTasks.map(task => (task && hasId(task.id) ? String(task.id) : undefined));
  const indexOfRef = new Map();
  refs.forEach((ref, index) => { if (ref !== undefined && !indexOfRef.has(ref)) indexOfRef.set(ref, index); });
  const parentRefs = new Map();
  const dependencies = new Map();
  const seen = new Set();
  rawTasks.forEach((task, index) => {
    if (!task || !task.links) return;
    kanboardLinkRows(task.links).forEach(({ row, index: rowIndex }) => {
      const path = `/tasks/${index}/links/${rowIndex}`;
      if (!row || typeof row !== 'object') {
        unsupported.push({ path, reason: 'not a task link' });
        return;
      }
      const label = String(row.label || KANBOARD_LINK_IDS[Number(row.link_id)] || '').trim().toLowerCase();
      const kind = KANBOARD_LINK_LABELS[label];
      if (!kind) {
        unsupported.push({ path, reason: `link type "${row.label || row.link_id || ''}" has no WeKan equivalent; not imported` });
        return;
      }
      const other = hasId(row.opposite_task_id) ? String(row.opposite_task_id) : hasId(row.task_id) ? String(row.task_id) : undefined;
      const self = refs[index];
      if (other === undefined || !indexOfRef.has(other)) {
        unsupported.push({ path, reason: `linked task ${other === undefined ? '' : `#${other} `}is not part of this import` });
        return;
      }
      if (other === self) return;
      if (kind.parent) {
        if (kind.parent === 'this' && self === undefined) {
          unsupported.push({ path, reason: 'the task has no id, so its child cannot point at it' });
          return;
        }
        const child = kind.parent === 'other' ? index : indexOfRef.get(other);
        const parent = kind.parent === 'other' ? other : self;
        if (parentRefs.has(child)) {
          if (parentRefs.get(child) !== parent) {
            unsupported.push({ path, reason: 'the child task already has a parent; a WeKan card has only one' });
          }
          return;
        }
        parentRefs.set(child, parent);
        return;
      }
      // A task without an id cannot be the other end of a row, so its own
      // position stands in for it.
      const here = self === undefined ? `@${index}` : self;
      const [family, forward] = DEPENDENCY_PAIR[kind.dependency];
      const ends = forward === null ? [here, other].sort() : forward ? [here, other] : [other, here];
      const key = `${family}:${ends.join('>')}`;
      if (seen.has(key)) return;
      seen.add(key);
      const list = dependencies.get(index) || [];
      if (list.some(dep => dep.ref === other)) {
        unsupported.push({ path, reason: 'only one link between the same two tasks is kept' });
        return;
      }
      list.push({ ref: other, type: kind.dependency });
      dependencies.set(index, list);
      if (kind.milestone) {
        unsupported.push({ path, reason: `"${label}" has no WeKan equivalent; imported as "related to"` });
      }
    });
  });
  return { refs, parentRefs, dependencies };
}

function kanboardSyncDate(value) {
  if (value === undefined) return undefined;
  if (value === null || value === '' || value === '0' || value === 0) return '';
  if (typeof value !== 'number' && typeof value !== 'string') return undefined;
  const seconds = typeof value === 'number' || /^\d+$/.test(value);
  const date = new Date(seconds ? Number(value) * 1000 : value);
  return Number.isFinite(date.getTime()) ? date.toISOString() : undefined;
}

export function kanboardTaskLinkFooter(task) {
  const links = (Array.isArray(task.external_links) ? task.external_links : [])
    .filter(link => link && typeof link.url === 'string' && link.url.trim())
    .map(link => (link.title && link.title !== link.url ? link.title + ': ' + link.url : link.url));
  return [...links, task.url ? 'Source: ' + task.url : ''].filter(Boolean).join('\n');
}

export function parseKanboard(data) {
  const columnNames = byId(data.columns, ['title', 'name']);
  const swimlaneNames = byId(data.swimlanes, ['name', 'title']);
  const categoryNames = byId(data.categories, ['name']);
  const unsupported = [];
  const rawTasks = Array.isArray(data) ? data : Array.isArray(data.tasks) ? data.tasks : [];
  const links = kanboardLinks(rawTasks, unsupported);
  const tasks = rawTasks.map((task, index) => {
    const at = `/tasks/${index}`;
    const tags = kanboardTags(task.tags);
    const category = task.category_name || categoryNames[String(task.category_id)];
    if (category) tags.push(category);
    const priority = Number(task.priority);
    if (Number.isFinite(priority) && priority > 0) tags.push(`priority:${priority}`);
    const subtasks = Array.isArray(task.subtasks) ? task.subtasks : [];
    // The estimate, the complexity score and the external reference, as
    // custom fields - the way the GitLab import keeps its estimate.
    const custom = kanboardMetadataFields(task.metadata, unsupported, at + '/metadata');
    if (category) custom['Kanboard category'] = category;
    const estimated = Number(task.time_estimated);
    if (Number.isFinite(estimated) && estimated > 0) custom[KANBOARD_ESTIMATE_FIELD] = estimated;
    if (Number(task.score) > 0) custom.Score = Number(task.score);
    if (typeof task.reference === 'string' && task.reference.trim()) custom.Reference = task.reference.trim();
    const recurrence = kanboardRecurrence(task);
    if (Number(task.recurrence_status) && !recurrence) {
      unsupported.push({ path: `${at}/recurrence_factor`, reason: `a Kanboard repeat every ${task.recurrence_factor} ${['day(s)', 'month(s)', 'year(s)'][Number(task.recurrence_timeframe) || 0] || ''} is not every 1 day, 7 days or 1 month; the task is imported once` });
    }
    if (Array.isArray(task.files) && task.files.length) {
      unsupported.push({ path: `${at}/files`, reason: `${task.files.length} file(s): the API export carries metadata, not file contents` });
    }
    const footer = kanboardTaskLinkFooter(task);
    const parentRef = links.parentRefs.get(index);
    const dependencies = links.dependencies.get(index);
    return {
      ...(links.refs[index] !== undefined ? { ref: links.refs[index], externalId: links.refs[index] } : {}),
      dueDate: kanboardSyncDate(task.date_due),
      startDate: kanboardSyncDate(task.date_started),
      ...([true, false, 0, 1, '0', '1'].includes(task.is_active)
        ? { dueComplete: task.is_active === '0' || task.is_active === 0 || task.is_active === false } : {}),
      ...(parentRef !== undefined ? { parent_ref: parentRef } : {}),
      ...(dependencies ? { dependencies } : {}),
      title: task.title || 'Imported task',
      description: [task.description || '', footer].filter(Boolean).join('\n\n'),
      column_name: task.column_name || task.column_title || columnNames[String(task.column_id)],
      swimlane_name: task.swimlane_name || swimlaneNames[String(task.swimlane_id)],
      date_due: task.date_due,
      date_started: task.date_started,
      date_end: task.date_completed,
      date_creation: task.date_creation,
      archived: task.is_active === '0' || task.is_active === 0 || task.is_active === false,
      color: KANBOARD_COLORS[task.color_id] || undefined,
      ...(task.wekanAttachments?.length ? {
        attachments: importedPortableAttachments(task.wekanAttachments, at + '/wekanAttachments', unsupported),
      } : Array.isArray(task.kanboardFiles) && task.kanboardFiles.length ? {
        attachments: task.kanboardFiles.map(file => ({
          kanboardFileId: file?.kanboardFileId, name: file?.name, size: file?.size,
        })),
      } : {}),
      spent_hours: task.time_spent,
      ...(task.time_spent != null && task.time_spent !== '' && Number.isFinite(Number(task.time_spent)) && Number(task.time_spent) >= 0
        ? { spentTime: Number(task.time_spent) } : {}),
      ...(Array.isArray(task.subtasks) && subtasks.every(sub => sub?.id && sub.title)
        ? { kanboardSubtasks: subtasks.map((sub, sort) => ({
          externalId: String(sub.id), title: sub.title, sort, isFinished: String(sub.status) === '2',
        })) } : {}),
      ...(Object.keys(custom).length ? { custom_fields: custom } : {}),
      ...(recurrence ? { recurrence } : {}),
      owner_id: Number(task.owner_id) > 0 ? task.owner_id : undefined,
      owner_username: task.owner_username || task.assignee_username,
      owner_name: task.owner_name || task.assignee_name,
      requested_by: task.creator_username || task.creator_name || undefined,
      tags: uniq(tags),
      checklists: subtasks.length ? [{
        title: 'Subtasks',
        items: subtasks.map(sub => ({ title: sub && sub.title, done: String(sub && sub.status) === '2',
          ...(Number(sub?.user_id) > 0 ? { assignee: sub.user_id, assigneeName: sub.name || sub.username } : {}) })),
      }] : [],
      comments: (Array.isArray(task.comments) ? task.comments : []).map(comment => ({
        ...(comment?.id ? { externalId: 'kanboard:' + comment.id } : {}),
        text: comment && comment.comment,
        author: comment && (comment.username || comment.name),
        date: comment && kanboardSyncDate(comment.date_creation),
      })),
    };
  });
  return {
    board: { name: (data.board && (data.board.name || data.board.title)) || data.name || 'Imported Kanboard project',
      ...(typeof data.board?.description === 'string' ? { description: data.board.description } : {}) },
    columns: Array.isArray(data.columns) && data.columns.length
      // Kanboard's task_limit is the column's WIP limit (KanboardCreator).
      ? data.columns.map(c => ({ title: c.title || c.name,
        ...(typeof c.description === 'string' && c.description.trim() ? { policy: c.description.slice(0, 2000) } : {}),
        ...(Number(c.task_limit) > 0 ? { task_limit: Number(c.task_limit) } : {}) })).filter(c => c.title)
      : uniq(tasks.map(t => t.column_name)).map(title => ({ title })),
    swimlanes: Array.isArray(data.swimlanes) && data.swimlanes.length
      ? data.swimlanes.map(s => ({ name: s.name || s.title })).filter(s => s.name)
      : [{ name: 'Default' }],
    tasks,
    warnings: [],
    unsupported,
  };
}

// --- NextCloud Deck ---------------------------------------------------------
// Accepts a Deck board with stacks (each stack carrying its cards), the shape
// of GET /boards/{id} plus /stacks in the Deck REST API. Comments come from
// the separate OCS comments API and are read from `card.comments` when the
// export embedded them. Trashed stacks and cards (a non-zero `deletedAt`) are
// skipped; sharing (acl) is never imported, because naming a user in a file
// must not grant them access to the new board.
function deckUser(user) {
  if (!user) return undefined;
  if (typeof user === 'string') return user;
  const who = user.participant || user;
  return who.uid || who.primaryKey || who.displayname || undefined;
}

function deckLive(item) {
  return item && !(Number(item.deletedAt) > 0);
}

function byOrder(a, b) {
  return (Number(a.order) || 0) - (Number(b.order) || 0);
}

export function parseNextcloudDeck(data) {
  const board = data.board || data;
  const allStacks = Array.isArray(board.stacks) ? board.stacks : Array.isArray(data.stacks) ? data.stacks : [];
  const stacks = allStacks.filter(deckLive).sort(byOrder);
  const unsupported = [];
  const warnings = [];
  const trashed = allStacks.length - stacks.length;
  if (trashed) warnings.push({ path: '/stacks', reason: `${trashed} deleted stack(s) skipped` });
  if (Array.isArray(board.acl) && board.acl.length) {
    unsupported.push({ path: '/acl', reason: `${board.acl.length} sharing rule(s): board access is granted in WeKan, not by an import` });
  }
  const tasks = [];
  stacks.forEach((stack, columnIndex) => {
    const stackIndex = allStacks.indexOf(stack);
    const cards = (Array.isArray(stack.cards) ? stack.cards : []);
    const live = cards.filter(deckLive).sort(byOrder);
    if (cards.length !== live.length) {
      warnings.push({ path: `/stacks/${stackIndex}/cards`, reason: `${cards.length - live.length} deleted card(s) skipped` });
    }
    live.forEach(card => {
      const at = `/stacks/${stackIndex}/cards/${cards.indexOf(card)}`;
      const people = (Array.isArray(card.assignedUsers) ? card.assignedUsers : []).map(deckUser).filter(Boolean);
      // Each attachment the export lists is downloaded from Deck's documented
      // attachment endpoint, with the Nextcloud app password the import page
      // asks for (models/lib/importAttachmentAuth.js). A count with no list
      // names nothing to download.
      const listed = (Array.isArray(card.attachments) ? card.attachments : []).filter(deckLive);
      const files = listed.map(file => ({
        name: String((file.extendedData && file.extendedData.info && file.extendedData.info.basename) || file.data || 'attachment'),
        deck: { boardId: board.id, stackId: card.stackId !== undefined ? card.stackId : stack.id, cardId: card.id, id: file.id, type: file.type },
      }));
      const counted = Math.max(0, (Number(card.attachmentCount) || 0) - listed.length);
      if (counted) {
        unsupported.push({ path: `${at}/attachments`, reason: `${counted} attachment(s) not listed in the export (GET .../cards/{id}/attachments lists them)` });
      }
      const due = Object.hasOwn(card, 'duedate') ? card.duedate : card.dueDate;
      const dueDate = typeof due === 'string' && due && Number.isFinite(Date.parse(due)) ? new Date(due).toISOString() : undefined;
      const done = typeof card.done === 'boolean' || card.done === null || typeof card.done === 'string';
      const externalId = typeof card.id === 'number' && Number.isSafeInteger(card.id) ? String(card.id) : card.id;
      tasks.push({
        ...(typeof externalId === 'string' && /^[1-9]\d{0,15}$/.test(externalId) ? { externalId, ref: externalId } : {}),
        ...(dueDate !== undefined ? { dueDate } : due === null ? { dueDate: '' } : {}),
        ...(done ? { dueComplete: Boolean(card.done) } : {}),
        ...(files.length ? { attachments: files } : {}),
        title: card.title || 'Imported card',
        description: card.description || '',
        column_name: stack.title || 'Imported',
        column_index: columnIndex,
        swimlane_name: 'Default',
        date_due: card.duedate || card.dueDate,
        date_creation: card.createdAt,
        // Deck 1.13+ marks a card done with a timestamp; its REST API answers
        // with `done: true` instead, which is a done card with no date.
        date_end: typeof card.done === 'string' ? card.done : undefined,
        ...(card.done === true || (typeof card.done === 'string' && card.done) ? { due_complete: true } : {}),
        archived: card.archived === true,
        owner_username: people[0] || deckUser(card.owner),
        assignees: people.slice(1),
        requested_by: deckUser(card.owner),
        // A Deck label has a hex color ("31CC7C"): it stays the label's color
        // (models/lib/importedTaskPlan.js planImportedLabels).
        tags: (card.labels || []).map(l => (typeof l === 'string' ? l
          : l && l.title ? (l.color ? { name: l.title, color: String(l.color) } : l.title) : null)).filter(Boolean),
        comments: (Array.isArray(card.comments) ? card.comments : []).map(comment => ({
          text: comment && comment.message,
          ...(comment?.id ? { ref: String(comment.id) } : {}),
          ...(comment?.parentId && String(comment.parentId) !== '0' ? { reply_to: String(comment.parentId) } : {}),
          author: comment && (comment.actorId || comment.actorDisplayName),
          date: comment && comment.creationDateTime,
        })),
      });
    });
  });
  return {
    board: { name: board.title || 'Imported NextCloud Deck board' },
    columns: stacks.map(stack => ({ title: stack.title || 'Imported' })),
    // Stack titles may repeat. Use the same sorted index as task.column_index.
    importStatusIds: Object.fromEntries(statusIdsByList(stacks.map((stack, index) => [index, stack.id]))),
    swimlanes: [{ name: 'Default' }],
    tasks,
    warnings,
    unsupported,
  };
}

// --- OpenProject ------------------------------------------------------------
// Accepts a work-packages collection (GET /api/v3/work_packages), i.e.
// { _embedded: { elements: [ { id, subject, description:{raw}, startDate,
//   dueDate, spentTime:"PT1H30M", _links:{ status, type, priority, assignee,
//   responsible, author, parent, category, version, customFieldN } } ] } }.
// Custom-field names come from embedded schemas when the export carries them
// (_embedded.schemas, per the API's resource-schema concept); comments,
// relations, watchers and attachments are read when embedded on a work
// package, since the collection itself only links to them.
export { isoDurationHours };

function halTitle(link) {
  if (Array.isArray(link)) return link.map(halTitle).filter(Boolean).join(', ') || undefined;
  return (link && typeof link === 'object' && typeof link.title === 'string' && link.title) || undefined;
}

function halId(link) {
  const href = link && typeof link === 'object' ? link.href : undefined;
  const m = typeof href === 'string' && /\/(\d+)\/?$/.exec(href);
  return m ? m[1] : undefined;
}

function openProjectJournal(workPackage, forSync, includePeople) {
  return embeddedElements(workPackage, 'activities').flatMap(activity => {
    if (!activity || (activity.internal !== undefined && activity.internal !== false)) return [];
    const comment = typeof activity.comment?.raw === 'string' && activity.comment.raw.trim() ? activity.comment.raw : '';
    const details = Array.isArray(activity.details) ? activity.details
      .map(detail => typeof detail?.raw === 'string' ? detail.raw.trim() : '').filter(Boolean) : [];
    if (!comment && !details.length) return [];
    return [{
      comment, details, author: halTitle(activity._links?.user), date: activity.createdAt,
      ...(!forSync && typeof activity.wekanCommentId === 'string' ? { ref: activity.wekanCommentId } : {}),
      ...(!forSync && typeof activity.wekanParentId === 'string' ? { reply_to: activity.wekanParentId } : {}),
      ...(!forSync && includePeople && Array.isArray(activity.wekanReactions) ? { reactions: activity.wekanReactions } : {}),
      ...(Number.isSafeInteger(activity.id) && activity.id > 0 ? { externalId: activity.id } : {}),
    }];
  });
}

function openProjectActivityNotes(journal) {
  return journal.map(({ comment, details, author, date, externalId, ref, reply_to, reactions }) => ({
    text: [comment, details.length ? [OPENPROJECT_ACTIVITY_HEADING, ...details].join('\n\n') : ''].filter(Boolean).join('\n\n'),
    author, date,
    ...(ref ? { ref } : {}),
    ...(reply_to ? { reply_to } : {}),
    ...(reactions ? { reactions } : {}),
    ...(details.length ? { openProjectActivityDetails: details,
      openProjectJournal: { ...(comment ? { comment } : {}), details, ...(externalId ? { id: String(externalId) } : {}), ...(author ? { author } : {}) } } : {}),
    ...(externalId ? { externalId } : {}),
  }));
}

const OPENPROJECT_RELATIONS = {
  blocks: 'blocks', blocked: 'is-blocked-by', duplicates: 'duplicates', duplicated: 'is-duplicated-by',
};

function openProjectWorklogs(rows, path, unsupported, warnings, includeId = false) {
  return rows.flatMap((row, index) => {
    const at = `${path}/${index}`;
    const hours = isoDurationHours(row?.hours, 3600);
    const seconds = Math.round(hours * 3600);
    if (row?.ongoing === true) {
      unsupported.push({ path: at, reason: 'An ongoing OpenProject time entry was skipped.' });
      return [];
    }
    if (!Number.isSafeInteger(seconds) || seconds <= 0 || hours > timeEntryLimits.MAX_HOURS) {
      unsupported.push({ path: at, reason: 'An OpenProject time entry with an invalid or unsupported duration was skipped.' });
      return [];
    }
    const date = typeof row.spentOn === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(row.spentOn)
      ? new Date(`${row.spentOn}T00:00:00Z`) : null;
    const day = date && Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === row.spentOn
      ? row.spentOn : undefined;
    if (row.spentOn != null && day === undefined) {
      warnings.push({ path: `${at}/spentOn`, reason: 'An invalid OpenProject time entry date was omitted.' });
    }
    const author = halTitle(row._links?.user);
    return [{ ...(includeId ? { id: String(row.id) } : {}), seconds, day, author, note: typeof row.comment === 'string' ? row.comment : row.comment?.raw }];
  });
}

export function openProjectTimeEntriesByPackage(rows, tasks, limit = 500) {
  const packages = new Map(tasks.map(task => [String(task.externalId), []]));
  for (const row of rows) {
    const href = row?._links?.entity?.href || row?._links?.workPackage?.href;
    const key = typeof href === 'string' && /\/api\/v3\/work_packages\/(\d+)\/?$/.exec(href)?.[1];
    if (packages.has(key)) packages.get(key).push(row);
  }
  for (const [key, entries] of packages) {
    const logs = openProjectWorklogs(entries, '', [], [], true).map(log => ({
      id: log.id,
      hours: Math.round(log.seconds / 3600 * 10000) / 10000,
      ...(log.day ? { date: log.day } : {}),
      ...(typeof log.author === 'string' && log.author.trim() ? { author: log.author.trim().slice(0, 200) } : {}),
      ...(typeof log.note === 'string' && log.note.trim() ? { note: log.note.trim().slice(0, 500) } : {}),
    }));
    if (logs.length > 500) {
      logs.sort((a, b) => (b.date || '').localeCompare(a.date || '') || Number(b.id) - Number(a.id));
    }
    packages.set(key, { entries: logs.slice(0, limit), omitted: Math.max(0, logs.length - limit) });
  }
  return packages;
}

const openProjectScalarLocalTypes = {
  String: 'text', Formattable: 'text', Link: 'text', Integer: 'number', Float: 'number',
  Boolean: 'checkbox', Date: 'date', DateTime: 'date',
};

function openProjectScalarSelection(type, value) {
  const localType = openProjectScalarLocalTypes[type];
  if (value !== null) {
    if (type === 'Formattable') value = value?.raw;
    if (type === 'Link' && !validOpenProjectCustomLink(value)) return undefined;
    if (type === 'Integer' && !Number.isSafeInteger(value)) return undefined;
    if (type === 'Float' && !Number.isFinite(value)) return undefined;
    if (type === 'Boolean' && typeof value !== 'boolean') return undefined;
    if (type === 'Date' && !isCalendarDate(value)) return undefined;
    if (type === 'DateTime' && !validOpenProjectTimestamp(value)) return undefined;
    if (localType === 'text' && typeof value !== 'string') return undefined;
  }
  return { type, localType, value };
}

export function parseOpenProject(data, importFields, { forSync = false } = {}) {
  const validContainerName = name => typeof name === 'string' && name.trim().length > 0;
  const includesField = field => !importFields?.length || importFields.includes(field);
  const includeLabels = !importFields?.length || importFields.includes('labels');
  const labelMetadataFields = new Set(['type', 'status', 'project', 'priority', 'category', 'projectPhase', 'parentReference', 'meetingAgendaRecords',
    'typeReference', 'statusReference', 'priorityReference', 'categoryReferences', 'labelReferences', ...Object.keys(OPENPROJECT_REPOSITORY_FIELDS), ...Object.keys(OPENPROJECT_VERSION_REFERENCE_FIELDS)]);
  const includeLabelMetadata = !importFields?.length || importFields.includes('custom-fields');
  const elements =
    (data._embedded && data._embedded.elements) ||
    data.elements ||
    (Array.isArray(data) ? data : []);
  const projectVersions = new Map(embeddedElements(data, 'versions').map(version => [String(version?.id), version?.name]));
  // The same custom field ID can have different schemas across work package types.
  const schemas = new Map();
  const fallbackSchema = Object.create(null);
  for (const schema of embeddedElements(data, 'schemas')) {
    if (!schema || typeof schema !== 'object') continue;
    const path = openProjectSchemaPath(schema._links?.self);
    if (path) schemas.set(path, schema);
    else Object.assign(fallbackSchema, schema);
  }
  const fieldTypes = new Map([['Date', 'openProjectDate'], ['DateTime', 'DateTime'], ['Formattable', 'openProjectFormattable'], ['Link', 'openProjectLink'],
    ['CustomOption', 'dropdown'], ['User', 'dropdown'], ['Version', 'dropdown'],
    ['[]User', 'dropdownMultiSelect'], ['[]Version', 'dropdownMultiSelect'],
    ['CustomField::Hierarchy::Item', 'dropdown'], ['[]CustomField::Hierarchy::Item', 'dropdownMultiSelect'],
    ['[]CustomOption', 'dropdownMultiSelect'], ['Integer', 'Integer'], ['Float', 'Float'], ['Boolean', 'Boolean'], ['String', 'String']]);
  const schemaFor = wp => {
    const path = openProjectSchemaPath(wp._links?.schema);
    return wp._embedded?.schema || (path ? schemas.get(path) : fallbackSchema);
  };
  const catalogs = data._embedded?.customFieldCatalogs || {};
  const hierarchyItems = new Map([...Object.values(catalogs).flat(), ...embeddedElements(data, 'customFieldItems')].map(item =>
    [openProjectChoicePath(item?._links?.self?.href), item]));
  const customChoiceNames = new Map(embeddedElements(data, 'customFieldOptions').flatMap(item => {
    const href = openProjectChoicePath(item?._links?.self?.href);
    return (href?.startsWith('/api/v3/custom_options/') || href?.startsWith('/api/v3/versions/') || isOpenProjectPrincipalPath(href)) &&
      typeof item.value === 'string' && item.value.trim()
      ? [[href, item.value]] : [];
  }));
  const choiceReference = link => {
    const href = openProjectChoicePath(link?.href);
    const item = hierarchyItems.get(href);
    const weight = openProjectChoiceWeight(href, item?.weight);
    const parent = openProjectChoiceParent(href, item?._links?.parent?.href);
    const label = openProjectChoiceText(href, item?.label);
    const short = openProjectChoiceText(href, item?.short);
    const suffix = short ?? openProjectChoiceText(href, item?.formattedWeight) ?? weight;
    const title = halTitle(link) || customChoiceNames.get(href) || halTitle(item?._links?.self) ||
      (label && suffix ? `${label} (${suffix})` : label) ||
      (href?.startsWith('/api/v3/custom_field_items/') ? `#${href.split('/').pop()}` : undefined);
    return { title, href, ...(label ? { label } : {}), ...(short ? { short } : {}),
      ...(weight !== undefined || item?.weight === null ? { weight: weight ?? null } : {}), ...(parent ? { parent } : {}) };
  };
  const exportedChoiceCatalogs = new Map(Object.entries(catalogs).flatMap(([key, items]) => {
    if (!Array.isArray(items) || !/^customField\d+$/.test(key)) return [];
    return [[key, items.flatMap(item => {
      const href = openProjectChoicePath(item?._links?.self?.href);
      const choice = choiceReference({ href, title: halTitle(item?._links?.self) });
      return choice.href && choice.title && (!href.startsWith('/api/v3/custom_field_items/') || choice.label) ? [choice] : [];
    })]];
  }));
  const customKeys = object => Object.keys(object || {}).filter(key => /^customField\d+$/.test(key));
  const commentKeys = object => Object.keys(object || {}).filter(key => /^customComment[1-9]\d{0,15}$/.test(key));
  const associatedFields = new Set();
  const fieldIdentity = (schema, key) => JSON.stringify([key, schema?.[key]?.type || '']);
  const definitions = new Map();
  const choiceResources = new Map([
    ['CustomOption', 'custom_options'],
    ['Version', 'versions'],
    ['CustomField::Hierarchy::Item', 'custom_field_items'],
  ]);
  const choiceResource = type => typeof type === 'string' ? choiceResources.get(type.replace(/^\[\]/, '')) : undefined;
  const schemaOwners = elements.length ? elements : [{}];
  for (const wp of schemaOwners) {
    const schema = schemaFor(wp);
    // A missing comment value must not change its parent's name or pairing.
    const comments = new Set([...commentKeys(schema), ...commentKeys(wp)]);
    for (const key of comments) associatedFields.add(key.replace('Comment', 'Field'));
    for (const key of [...customKeys(wp), ...customKeys(wp._links), ...comments, ...customKeys(schema)]) {
      const name = openProjectSchemaFieldName(schema, key);
      if (!definitions.has(name)) definitions.set(name, new Map());
      definitions.get(name).set(fieldIdentity(schema, key), key);
    }
  }
  const distinctNames = openProjectDistinctFieldNames(definitions);
  const unsupported = [];
  const warnings = [];
  if (includesField('dates')) {
    if (data.timeEntriesUnavailable === true) warnings.push({
      path: '/_embedded/timeEntries', reason: 'OpenProject did not provide the complete project time entry collection.',
    });
    const skipped = data.timeEntriesSkipped;
    if (Number.isSafeInteger(skipped) && skipped > 0) warnings.push({
      path: '/_embedded/timeEntries',
      reason: `Skipped ${skipped} OpenProject time entry records that do not match a work package in this import.`,
    });
  }
  const unavailableWeights = data.customFieldWeightsUnavailable;
  if (Number.isSafeInteger(unavailableWeights) && unavailableWeights > 0) warnings.push({
    path: '/_embedded/customFieldItems',
    reason: `OpenProject did not provide weight metadata for ${unavailableWeights} selected items.`,
  });
  const unavailableCatalogs = data.customFieldCatalogsUnavailable;
  if (Number.isSafeInteger(unavailableCatalogs) && unavailableCatalogs > 0) warnings.push({
    path: '/_embedded/customFieldCatalogs',
    reason: `OpenProject did not provide ${unavailableCatalogs} custom-field choice catalogs.`,
  });
  const hasProjectTime = Array.isArray(data._embedded?.timeEntries);
  const projectTime = new Map();
  for (const row of embeddedElements(data, 'timeEntries')) {
    const href = row?._links?.entity?.href || row?._links?.workPackage?.href;
    const id = typeof href === 'string' && /\/work_packages\/(\d+)\/?$/.exec(href)?.[1];
    if (!id) continue;
    if (!projectTime.has(id)) projectTime.set(id, []);
    projectTime.get(id).push(row);
  }
  const resolvedOpenProjectFieldName = (schema, key) => {
    const title = openProjectSchemaFieldName(schema, key);
    return distinctNames.get(title)?.get(fieldIdentity(schema, key)) || title;
  };
  const catalogChoicesFor = schema => Object.fromEntries(customKeys(schema).flatMap(key => {
    const property = schema[key];
    const type = fieldTypes.get(property?.type);
    const resource = choiceResource(property?.type);
    const allowed = property?._links?.allowedValues;
    const versionCatalogs = data._embedded?.customFieldVersionCatalogs;
    const versionChoices = resource === 'versions' && versionCatalogs && typeof allowed?.href === 'string' &&
      Object.hasOwn(versionCatalogs, allowed.href) ? versionCatalogs[allowed.href] : undefined;
    const embedded = versionChoices || property?._embedded?.allowedValues;
    const choices = resource ? (exportedChoiceCatalogs.get(key) || [
      ...(Array.isArray(allowed) ? allowed.map(choiceReference) : []),
      ...(Array.isArray(embedded) ? embedded.map(item => choiceReference({
        href: item?._links?.self?.href, title: item?._links?.self?.title || item?.name || item?.value,
      })) : []),
    ]).filter(choice => choice.href?.startsWith('/api/v3/' + resource + '/') && choice.title) : [];
    return choices.length && ['dropdown', 'dropdownMultiSelect'].includes(type)
      ? [[resolvedOpenProjectFieldName(schema, key), { type, choices }]] : [];
  }));
  const openProjectHierarchyLinkKeys = new Map();
  const openProjectScalarFieldKeys = new Map();
  const tasks = elements.map((wp, index) => {
    const at = `/_embedded/elements/${index}`;
    const links = wp._links || {};
    const custom = Object.create(null);
    const customTypes = Object.create(null);
    const choiceLinks = Object.create(null);
    const hierarchySelections = Object.create(null);
    const choiceFieldTypes = Object.create(null);
    const scalarSelections = Object.create(null);
    const commentKeysByName = Object.create(null);
    const pairNames = Object.create(null);
    const schema = schemaFor(wp);
    const fieldType = key => fieldTypes.get(schema?.[key]?.type);
    const resolvedFieldName = key => resolvedOpenProjectFieldName(schema, key);
    const catalogChoices = catalogChoicesFor(schema);
    const addField = (key, value, type = fieldType(key), references) => {
      if (value === undefined || (value === null && !['Integer', 'Float', 'Boolean', 'String', 'openProjectDate', 'DateTime', 'openProjectLink', 'openProjectFormattable'].includes(type)) ||
          (value === '' && !['dropdown', 'String', 'openProjectFormattable'].includes(type))) return;
      const name = resolvedFieldName(key);
      custom[name] = value;
      if (type) customTypes[name] = type;
      if (references?.length) choiceLinks[name] = references;
      if (associatedFields.has(key) || /^customComment/.test(key)) {
        commentKeysByName[name] = key;
        const other = key.startsWith('customComment') ? key.replace('Comment', 'Field') : key.replace('Field', 'Comment');
        const title = schema?.[key]?.name;
        if (typeof title === 'string' && title.trim() && title === schema[other]?.name &&
            title.trim() === openProjectSchemaFieldName(schema, key)) pairNames[name] = title.trim();
      }
    };
    const objectSource = Object.fromEntries(Object.entries(wp)
      .filter(([key]) => schema?.[key]?.type !== 'WeKan::StringTemplate'));
    const portableObjects = !forSync && openProjectTextValue({ customFieldObjects: wp.customFieldObjects }, 'customFieldObjects');
    const preservedObjects = portableObjects || openProjectTextValue(objectSource, 'customFieldObjects');
    const preservedObjectFields = preservedObjects ? JSON.parse(preservedObjects) : {};
    for (const [key, value] of Object.entries(wp)) {
      if (/^customField[1-9]\d{0,15}Errors$/.test(key) &&
          !(Array.isArray(value) && value.length === 0) && !Object.hasOwn(preservedObjectFields, key)) {
        unsupported.push({ path: at + '/' + key, reason: 'Unsupported OpenProject calculated field errors.' });
      }
    }
    const addScalar = (key, property, value) => {
      const selection = openProjectScalarSelection(property.type, value);
      if (!selection) {
        unsupported.push({ path: `${at}/${key}`, reason: 'Value does not match the OpenProject scalar field type.' });
        return;
      }
      // A clipped value must never become the baseline for the next Sync.
      if (selection.localType === 'text' && selection.value?.length > MAX_OPENPROJECT_TEXT) {
        unsupported.push({ path: `${at}/${key}`, reason: `OpenProject text exceeds ${MAX_OPENPROJECT_TEXT} UTF-16 code units.` });
        return;
      }
      scalarSelections[resolvedFieldName(key)] = { ...selection, key };
      const keys = openProjectScalarFieldKeys.get(index) || new Set();
      keys.add(key);
      openProjectScalarFieldKeys.set(index, keys);
      addField(key, selection.value);
    };
    customKeys(wp).forEach(key => {
      const value = wp[key];
      const property = schema?.[key];
      if (property?.type === 'WeKan::StringTemplate') {
        if (!forSync && isPortableStringTemplateValue(value)) addField(key, value, 'stringtemplate');
        return;
      }
      if (property?.location == null && Object.hasOwn(openProjectScalarLocalTypes, property?.type)) {
        addScalar(key, property, value);
        return;
      }
      if (isOpenProjectCustomFieldObject(value)) {
        if (!Object.hasOwn(preservedObjectFields, key)) {
          unsupported.push({ path: `${at}/${key}`, reason: 'Unsupported OpenProject custom field object.' });
        }
      } else if (value && typeof value === 'object' && !Array.isArray(value)) {
        addField(key, value.raw, typeof value.raw === 'string' ? 'openProjectFormattable' : undefined);
      } else {
        addField(key, value);
      }
    });
    commentKeys(wp).forEach(key => {
      const property = schema?.[key];
      if (['String', 'Formattable'].includes(property?.type) && property.location == null) {
        addScalar(key, property, wp[key]);
      } else if (typeof wp[key] === 'string') addField(key, wp[key], 'String');
    });
    customKeys(links).forEach(key => {
      const link = links[key];
      const schemaType = schema?.[key]?.type;
      const resource = choiceResource(schemaType);
      const selectedLinks = Array.isArray(link) ? link : [link];
      const choices = catalogChoices[resolvedFieldName(key)]?.choices;
      const references = selectedLinks.map(link => {
        const choice = choiceReference(link);
        return choice.title ? choice : choices?.find(option => option.href === choice.href) || choice;
      });
      const paths = references.map(choice => choice.href);
      const kind = resource || (!schemaType ? 'custom_field_items' : undefined);
      const principal = schemaType === 'User' || schemaType === '[]User';
      const validPrincipals = principal && (Array.isArray(link) === (schemaType === '[]User')) &&
        paths.every((path, position) => isOpenProjectPrincipalPath(path) && selectedLinks[position]?.href === path);
      const multi = typeof schemaType === 'string' && schemaType.startsWith('[]');
      const validShape = !schemaType || Array.isArray(link) === multi;
      const hasSelection = validShape && paths.length && (validPrincipals ||
        (kind && paths.every(path => path?.startsWith('/api/v3/' + kind + '/'))));
      const clearsSelection = (resource || principal) && validShape &&
        (multi ? link.length === 0 : link === null || link?.href === null);
      // WeKan JSON can have display-only choices. Preserve those and any
      // valid entries in a partially readable list without syncing a partial selection.
      const displayChoices = resource || principal ? references.filter((choice, index) => {
        if (!validShape) return false;
        const href = selectedLinks[index]?.href;
        if (href === undefined) return Boolean(choice.title);
        return principal ? isOpenProjectPrincipalPath(choice.href) && href === choice.href
          : choice.href?.startsWith('/api/v3/' + resource + '/');
      }) : references;
      if (!clearsSelection && (!validShape || displayChoices.length !== references.length) && (resource || principal)) {
        unsupported.push({ path: `${at}/_links/${key}`, reason: 'Selection does not match the OpenProject choice field type.' });
        if (!displayChoices.length) return;
      }
      if (hasSelection || clearsSelection) {
        const name = resolvedFieldName(key);
        hierarchySelections[name] = hasSelection ? paths : [];
        if (resource || principal) {
          choiceFieldTypes[name] = { key, type: fieldTypes.get(schemaType), resource: principal ? 'principals' : resource };
        }
        const keys = openProjectHierarchyLinkKeys.get(index) || new Set();
        keys.add(key);
        openProjectHierarchyLinkKeys.set(index, keys);
      }
      if (Array.isArray(link)) {
        const selected = displayChoices.filter(choice => choice.title);
        if (selected.length || clearsSelection) addField(key, selected.map(choice => choice.title), 'dropdownMultiSelect', selected);
      } else {
        const [reference] = displayChoices;
        if (clearsSelection) addField(key, '', 'dropdown');
        else addField(key, reference.title, reference.href ? 'dropdown' : fieldType(key), reference.href ? [reference] : undefined);
      }
    });
    for (const { remote, name, duration, unit, nullable } of OPENPROJECT_WORK_FIELDS) {
      if (nullable && wp[remote] === null) {
        custom[name] = null;
        customTypes[name] = 'number';
        continue;
      }
      const value = duration ? isoDurationHours(wp[remote], 3600) : wp[remote];
      if (validOpenProjectWorkValue(value, duration, unit)) {
        custom[name] = value;
        delete customTypes[name];
      }
    }
    for (const [remote, name] of Object.entries(OPENPROJECT_DERIVED_DATES)) {
      if (wp[remote] === null || isCalendarDate(wp[remote])) {
        custom[name] = wp[remote];
        customTypes[name] = 'openProjectDerivedDate';
      }
    }
    for (const [remote, name] of Object.entries(OPENPROJECT_BOOLEAN_FIELDS)) {
      if (typeof wp[remote] === 'boolean') {
        custom[name] = wp[remote];
        delete customTypes[name];
      }
    }
    for (const [remote, { name, valid }] of Object.entries(OPENPROJECT_TEXT_FIELDS)) {
      if (!includeLabelMetadata && (labelMetadataFields.has(remote) || Object.hasOwn(OPENPROJECT_COST_TOTAL_FIELDS, remote))) continue;
      const value = remote === 'customFieldObjects' ? preservedObjects : openProjectTextValue(wp, remote, { projectVersions });
      if (valid(value)) {
        custom[name] = value;
        delete customTypes[name];
      } else if (remote === 'duration' && value === null) {
        custom[name] = null;
        customTypes[name] = 'openProjectDuration';
      } else if (remote === 'revisionRecords') {
        const path = at + '/_embedded/revisions';
        if (wp._embedded?.revisionsUnavailable === true) {
          warnings.push({ path, reason: 'OpenProject did not provide the revision collection.' });
        } else if (Object.hasOwn(wp._embedded || {}, 'revisions')) {
          unsupported.push({ path, reason: 'The OpenProject revision collection is incomplete, invalid, or too large to store.' });
        }
      } else if (remote === 'customActionRecords') {
        const path = at + '/_embedded/customActions';
        if (wp._embedded?.customActionsUnavailable === true) {
          warnings.push({ path, reason: 'OpenProject did not provide the custom action details.' });
        } else if (Object.hasOwn(wp._embedded || {}, 'customActions')) {
          unsupported.push({ path, reason: 'The OpenProject custom action details are invalid or too large to store.' });
        }
      } else if (remote === 'activityReactionRecords') {
        const path = at + '/_embedded/activityEmojiReactions';
        if (wp._embedded?.activityEmojiReactionsUnavailable === true) {
          warnings.push({ path, reason: 'OpenProject did not provide a complete activity reaction collection.' });
        } else if (Object.hasOwn(wp._embedded || {}, 'activityEmojiReactions')) {
          unsupported.push({ path, reason: 'The OpenProject activity reaction collection is invalid or too large to store.' });
        }
      } else if (remote === 'fileLinkRecords' && includeLabelMetadata) {
        const path = `${at}/_embedded/fileLinks`;
        if (wp._embedded?.fileLinksUnavailable === true) {
          warnings.push({ path, reason: 'OpenProject did not provide the file link collection.' });
        } else if (Object.hasOwn(wp._embedded || {}, 'fileLinks')) {
          unsupported.push({ path, reason: 'The OpenProject file link collection is incomplete, invalid, or too large to store.' });
        }
      } else if (Object.hasOwn(OPENPROJECT_REPOSITORY_FIELDS, remote) && includeLabelMetadata) {
        const { key } = OPENPROJECT_REPOSITORY_FIELDS[remote];
        const path = `${at}/_embedded/${key}`;
        if (wp._embedded?.[key + 'Unavailable'] === true) {
          warnings.push({ path, reason: 'OpenProject did not provide the repository collection.' });
        } else if (Object.hasOwn(wp._embedded || {}, key)) {
          unsupported.push({ path, reason: 'The OpenProject repository collection is incomplete, invalid, or too large to store.' });
        }
      }
    }
    const milestone = Object.hasOwn(wp, 'date');
    if (milestone) {
      custom[OPENPROJECT_MILESTONE_FIELD] = true;
      delete customTypes[OPENPROJECT_MILESTONE_FIELD];
    }
    const sourcePosition = openProjectBacklogPosition(wp);
    if (sourcePosition === null || validOpenProjectBacklogPosition(sourcePosition)) {
      custom[OPENPROJECT_BACKLOG_POSITION_FIELD] = sourcePosition;
      if (sourcePosition === null) customTypes[OPENPROJECT_BACKLOG_POSITION_FIELD] = 'number';
    }
    // Backlogs story points: the board's Scrum estimate (externalScrumPlanning.js).
    if (wp.storyPoints === null || (typeof wp.storyPoints === 'number' && Number.isFinite(wp.storyPoints) && wp.storyPoints >= 0)) {
      custom[STORY_POINTS_FIELD] = wp.storyPoints;
      if (wp.storyPoints === null) customTypes[STORY_POINTS_FIELD] = 'number';
    }

    const id = wp.id !== undefined && wp.id !== null ? String(wp.id) : undefined;
    const entries = projectTime.get(id) || (hasProjectTime ? [] : embeddedElements(wp, 'timeEntries'));
    const worklogs = openProjectWorklogs(entries, `${at}/timeEntries`, unsupported, warnings);
    const loggedSeconds = worklogs.reduce((sum, entry) => sum + entry.seconds, 0);
    const logHours = Math.round(loggedSeconds / 3600 * 10000) / 10000;
    const sourceHours = isoDurationHours(wp.spentTime, 10000);
    // Sync mirrors the reported total. Visible time entries can be incomplete.
    const spentHours = !forSync && worklogs.length ? Math.max(sourceHours || 0, logHours) : sourceHours;
    const dependencies = [];
    const relationCollection = wp._embedded?.relations;
    const relations = openProjectRelationRows(relationCollection) || [];
    if (!forSync && (wp._embedded?.relationsUnavailable === true ||
        (!Array.isArray(relationCollection) && Number.isSafeInteger(relationCollection?.total) &&
          relationCollection.total > relations.length))) {
      warnings.push({ path: at + '/_embedded/relations', reason: 'OpenProject did not provide all work package relations.' });
    }
    relations.forEach(rel => {
      const relLinks = (rel && rel._links) || {};
      const from = halId(relLinks.from);
      const to = halId(relLinks.to);
      // Each relation is listed on both work packages; keep the "from" side.
      if (!id || from !== id || !to) return;
      dependencies.push({ ref: to, type: Object.hasOwn(OPENPROJECT_RELATIONS, rel.type) ? OPENPROJECT_RELATIONS[rel.type] : 'related-to' });
    });
    // Watchers become card watchers when mapped to a board member (the
    // importer decides, models/lib/importedTaskPlan.js); others are reported.
    if (!forSync && wp._embedded?.activitiesUnavailable === true) {
      warnings.push({ path: at + '/_embedded/activities', reason: 'OpenProject did not provide all work package comments.' });
    }
    if (!forSync && wp._embedded?.watchersUnavailable === true) {
      warnings.push({ path: at + '/_embedded/watchers', reason: 'OpenProject did not provide all work package watchers.' });
    }
    const watchers = embeddedElements(wp, 'watchers').map(w => w && (w.name || w.login)).filter(Boolean);
    // The files are downloaded from each one's documented downloadLocation,
    // relative to the instance, with the API key the import page asks for
    // (models/lib/importAttachmentAuth.js); without it, they are reported.
    const syncAttachments = includesField('attachments')
      ? openProjectSyncAttachmentSnapshot(wp._embedded?.attachments, wp.id) : undefined;
    const files = embeddedElements(wp, 'attachments').map((file, index) => {
      const fileLinks = (file && file._links) || {};
      const href = (fileLinks.downloadLocation && fileLinks.downloadLocation.href)
        || (fileLinks.staticDownloadLocation && fileLinks.staticDownloadLocation.href);
      if (typeof href !== 'string' || !href) return null;
      const name = (file.fileName || file.title || 'attachment').toString();
      const snapshot = syncAttachments?.[index];
      if (snapshot && href === snapshot.path) return snapshot;
      return /^https?:\/\//i.test(href) ? { name, url: href } : { name, path: href };
    }).filter(Boolean);
    if (!forSync && includesField('attachments')) {
      if (wp._embedded?.attachmentsUnavailable) {
        warnings.push({ path: at + '/_embedded/attachments', reason: 'OpenProject did not provide attachments for this work package.' });
      }
      files.push(...importedPortableAttachments(wp.wekanAttachments, at + '/wekanAttachments', unsupported));
    }

    const labelCollections = {};
    const partialOpenProjectLabels = {};
    const sourceLabels = [];
    const versions = new Map(openProjectEmbeddedVersions(wp).map(version => [String(version?.id), version?.name]));
    const observedVersions = new Map(openProjectEmbeddedObservedVersions(wp)
      .map(version => [String(version?.id), version?.name]));
    for (const { remote, legacy, single, field, prefix } of OPENPROJECT_LABEL_COLLECTIONS) {
      const singleKey = single ? remote : legacy && !Object.hasOwn(links, remote) ? legacy : undefined;
      if (singleKey && Object.hasOwn(links, singleKey)) {
        const link = links[singleKey];
        const title = typeof link?.title === 'string' ? link.title.trim() : '';
        if (link === null || link?.href === null) labelCollections[field] = [];
        else if (title) {
          labelCollections[field] = [prefix + title];
          sourceLabels.push(prefix + title);
        }
        continue;
      }
      const source = remote === 'targetVersions' ? openProjectVersionLinks(wp) : links[remote];
      if (!Array.isArray(source)) continue;
      const versionCollection = remote === 'targetVersions' || remote === 'observedInVersions';
      const titles = source.map(link => {
        const title = typeof link?.title === 'string' ? link.title.trim() : '';
        if (title || !versionCollection) return title;
        const id = openProjectPlanningLinkId(link?.href, 'version');
        const sources = remote === 'observedInVersions' ? [observedVersions, versions] : [versions, observedVersions];
        for (const names of [...sources, projectVersions]) {
          const name = names.get(id);
          if (typeof name === 'string' && name.trim()) return name.trim();
        }
        return '';
      });
      const names = [...new Set(titles.filter(Boolean))].map(title => prefix + title);
      sourceLabels.push(...names);
      if (titles.every(Boolean)) labelCollections[field] = names;
      else if (names.length) partialOpenProjectLabels[field] = names;
    }
    // Complete links replace portable tags for OpenProject metadata. Keep
    // version tags alongside planning records and use saved tags for partial links.
    const authoritativeLabelPrefixes = OPENPROJECT_LABEL_COLLECTIONS
      .filter(({ remote, field }) => !['targetVersions', 'observedInVersions'].includes(remote) && Object.hasOwn(labelCollections, field))
      .map(({ prefix }) => prefix);
    const portableLabels = !forSync && Array.isArray(wp.wekanLabels)
      ? wp.wekanLabels.filter(name => typeof name === 'string' && name.trim() &&
        !authoritativeLabelPrefixes.some(prefix => name.startsWith(prefix))) : [];
    const labelColors = new Map();
    if (includeLabels && !forSync && Array.isArray(wp.wekanLabelColors)) {
      for (const label of wp.wekanLabelColors) {
        const color = importedColor(label?.color, ALLOWED_COLORS);
        if (typeof label?.name === 'string' && color && !labelColors.has(label.name)) labelColors.set(label.name, color);
      }
    }
    const tags = includeLabels
      ? [...new Set([openProjectTextValue(wp, 'type'), ...sourceLabels, ...portableLabels].filter(Boolean))]
        .map(name => labelColors.has(name) ? { name, color: labelColors.get(name) } : name) : [];
    const journal = openProjectJournal(wp, forSync, includesField('people'));
    const color = forSync ? undefined : importedColor(wp.wekanCardColor, ALLOWED_COLORS);
    const portableDate = value => !forSync && includesField('dates') && OPENPROJECT_TEXT_FIELDS.updatedAt.valid(value)
      ? value : undefined;
    const cardKind = !forSync && cardKinds.cleanCardKind(wp.wekanCardKind);
    const closed = !forSync && typeof wp.wekanDueComplete === 'boolean' ? wp.wekanDueComplete : wp.openProjectStatusClosed;
    return {
      ...(forSync ? (syncAttachments ? { attachments: syncAttachments } : {})
        : files.length ? { attachments: files } : {}),
      // The work package's id: what List Sync matches a card by.
      ...(id !== undefined ? { externalId: id } : {}),
      ref: id,
      parent_ref: links.parent?.href === null ? null : halId(links.parent),
      dependencies,
      title: wp.subject || wp.name || 'Imported work package',
      description: wp.description?.raw ?? wp.description?.html ?? '',
      column_name: (!forSync && validContainerName(wp.wekanListName) && wp.wekanListName) ||
        openProjectTextValue(wp, 'status') || 'Imported',
      swimlane_name: !forSync && validContainerName(wp.wekanSwimlane) ? wp.wekanSwimlane : 'Default',
      date_due: milestone ? wp.date : wp.dueDate || wp.due_date,
      date_received: portableDate(wp.wekanReceivedAt),
      date_end: portableDate(wp.wekanEndAt),
      date_reminder: portableDate(wp.wekanReminderAt),
      ...(typeof closed === 'boolean' ? { dueComplete: closed, due_complete: closed } : {}),
      ...(color ? { color } : {}),
      ...(!forSync && includesField('dates') && RECURRENCES.includes(wp.wekanRecurrence)
        ? { recurrence: wp.wekanRecurrence } : {}),
      ...(cardKind ? { cardKind } : {}),
      ...(!forSync && wp.wekanSplitDone === true ? { splitDone: true } : {}),
      ...(!forSync && wp.wekanBlocked === true ? {
        blocked: true,
        ...(typeof wp.wekanBlockedReason === 'string' ? { blocked_reason: wp.wekanBlockedReason } : {}),
      } : {}),
      date_started: wp.startDate,
      date_creation: wp.createdAt,
      date_modified: OPENPROJECT_TEXT_FIELDS.updatedAt.valid(wp.updatedAt) ? wp.updatedAt : undefined,
      spent_hours: spentHours,
      ...(spentHours !== undefined ? { spentTime: spentHours } : {}),
      ...(worklogs.length ? { worklogs } : {}),
      owner_username: halTitle(links.assignee),
      assignees: [halTitle(links.responsible)].filter(Boolean),
      requested_by: halTitle(links.author),
      tags,
      ...labelCollections,
      ...(Object.keys(partialOpenProjectLabels).length ? { partialOpenProjectLabels } : {}),
      custom_fields: { ...custom },
      ...(Object.keys(hierarchySelections).length ? { openProjectHierarchySelections: hierarchySelections } : {}),
      ...(Object.keys(choiceFieldTypes).length ? { openProjectChoiceFieldTypes: choiceFieldTypes } : {}),
      ...(Object.keys(scalarSelections).length ? { openProjectScalarSelections: scalarSelections } : {}),
      ...(Object.keys(catalogChoices).length ? { openProjectChoiceCatalogs: catalogChoices } : {}),
      ...(Object.keys(customTypes).length ? { custom_field_types: { ...customTypes } } : {}),
      ...(Object.keys(pairNames).length ? { openProjectPairNames: pairNames } : {}),
      ...(Object.keys(commentKeysByName).length ? { openProjectCommentKeys: commentKeysByName } : {}),
      ...(Object.keys(choiceLinks).length ? { custom_field_choice_links: choiceLinks } : {}),
      ...(watchers.length ? { watchers } : {}),
      ...(!forSync && (!importFields?.length || importFields.includes('checklists')) &&
        Array.isArray(wp.wekanChecklists) ? { checklists: wp.wekanChecklists.filter(Boolean).map(checklist => ({
          title: checklist.title,
          items: (Array.isArray(checklist.items) ? checklist.items : []).filter(Boolean).map(item => ({
            title: item.title,
            done: item.done,
            ...(includesField('dates') && item.due ? { due: item.due } : {}),
            ...(includesField('people') && item.assignee ? { assignee: item.assignee } : {}),
          })),
        })) } : {}),
      comments: openProjectActivityNotes(journal),
    };
  });
  const listNames = uniq([
    ...(!forSync && Array.isArray(data.wekanLists) ? data.wekanLists.filter(validContainerName) : []),
    ...tasks.map(task => task.column_name),
  ]);
  const importedStatuses = !forSync && !data.wekanLists && !elements.some(wp => validContainerName(wp.wekanListName))
    ? statusIdsByList(elements.map((wp, index) => {
      const href = wp._links?.status?.href;
      const match = typeof href === 'string' && /\/api\/v3\/statuses\/(\d+)\/?$/.exec(href);
      return [tasks[index].column_name, match?.[1]];
    }))
    : new Map();
  const listLimits = importedListLimits(!forSync && data.wekanListLimits);
  const listColors = importedContainerColors(!forSync && data.wekanListColors, ALLOWED_COLORS, true);
  const listFlow = importedListFlow(!forSync && data.wekanListFlow);
  const laneNames = uniq([
    ...(!forSync && Array.isArray(data.wekanSwimlanes) ? data.wekanSwimlanes.filter(validContainerName) : []),
    ...tasks.map(task => task.swimlane_name),
  ]);
  const laneColors = importedContainerColors(!forSync && data.wekanSwimlaneColors, ALLOWED_COLORS);
  const boardLabels = new Map();
  if (includeLabels && !forSync && Array.isArray(data.wekanBoardLabels)) {
    for (const label of data.wekanBoardLabels) {
      if (!validContainerName(label?.name) || boardLabels.has(label.name)) continue;
      boardLabels.set(label.name, importedColor(label.color, ALLOWED_COLORS) || 'black');
    }
  }
  const emptyBoardCatalogs = tasks.length ? {} : catalogChoicesFor(fallbackSchema);
  const project = elements[0] && elements[0]._links && halTitle(elements[0]._links.project);
  // Versions as releases, sprints, backlog position and story points.
  const scrum = openProjectScrumPlanning(data, elements);
  const unavailable = Array.isArray(data.planningCatalogUnavailable) ? data.planningCatalogUnavailable : [];
  const scrumLosses = [...scrum.losses, ...['sprints', 'versions'].filter(kind => unavailable.includes(kind))
    .map(kind => ({ path: `/_embedded/${kind}`, reason: `OpenProject did not provide the complete project ${kind} catalog.` }))];
  return {
    board: { name: (data._links && data._links.self && data._links.self.title) || project || 'Imported OpenProject',
      ...(typeof data.description?.raw === 'string' ? { description: data.description.raw } : {}),
      ...(!forSync && typeof data.wekanAllowsListPolicies === 'boolean' ? { allowsListPolicies: data.wekanAllowsListPolicies } : {}),
      ...(!forSync && isPersonWipLimit(data.wekanPersonWipLimit)
        ? { personWipLimit: data.wekanPersonWipLimit } : {}),
      ...(!forSync && listNames.includes(data.wekanCommitmentList) ? { commitmentList: data.wekanCommitmentList } : {}),
      ...(!forSync ? importedBoardAppearance(data, includesField('description')) : {}),
      ...(!forSync && typeof data.wekanAllowsSplitLists === 'boolean' ? { allowsSplitLists: data.wekanAllowsSplitLists } : {}),
    },
    columns: listNames.map(title => ({
      title, ...listColors.get(title), ...listFlow.get(title), ...listLimits.get(title),
    })),
    ...(importedStatuses.size ? { importStatusIds: Object.fromEntries(importedStatuses) } : {}),
    swimlanes: (laneNames.length ? laneNames : ['Default']).map(name => ({
      name, ...laneColors.get(name),
    })),
    ...(boardLabels.size ? { boardLabels: [...boardLabels].map(([name, color]) => ({ name, color })) } : {}),
    tasks,
    ...(openProjectHierarchyLinkKeys.size ? { openProjectHierarchyLinkKeys } : {}),
    ...(openProjectScalarFieldKeys.size ? { openProjectScalarFieldKeys } : {}),
    ...(Object.keys(emptyBoardCatalogs).length ? { openProjectChoiceCatalogs: emptyBoardCatalogs } : {}),
    ...(!forSync && includeLabelMetadata && Array.isArray(data.wekanDropdownCatalogs)
      ? { portableDropdownCatalogs: data.wekanDropdownCatalogs } : {}),
    ...(!forSync && includeLabelMetadata && Array.isArray(data.wekanCustomFieldDefinitions)
      ? { portableFieldDefinitions: data.wekanCustomFieldDefinitions } : {}),
    warnings,
    unsupported,
    // Applied by the creator only when Scrum is part of the import selection.
    ...(scrum.transfer ? { scrumTransfer: scrum.transfer } : {}),
    ...(scrumLosses.length ? { scrumLosses } : {}),
  };
}

// --- Shared issue-tracker mapping (GitHub / Gitea / Forgejo) -----------------
// Accepts an array of issues (GET /repos/{o}/{r}/issues) - or several such
// pages concatenated into one array, since completing pagination is the API
// client's job, not this parser's (it only ever sees whatever JSON it was
// handed). Pull requests are skipped. Issues are grouped into Open / Closed
// lists.
//
// The Kanboard shape this returns (board/columns/swimlanes/tasks) has no
// field for what does not fit a task - a second assignee, a state reason, an
// issue number. Rather than silently drop it, `warnings`/`unsupported` are
// attached as extra top-level keys alongside the normalized shape (the
// `{ normalized, warnings, unsupported }` contract from
// docs/Features/Board-Sidebar/Board-Settings/Import-Export/Format-Coverage.md, flattened here so the
// existing KanboardCreator call site in models/import.js keeps working
// unchanged): every caller that only reads board/columns/swimlanes/tasks is
// unaffected, and Problems -> Recovery can still show what a full audit of
// this parser would otherwise lose silently.
// An issue's comments, when the export embeds them: `comments_data`, or
// `comments` itself as an array, of REST comment objects (GitHub's
// GET /repos/{o}/{r}/issues/{n}/comments and Gitea/Forgejo's equivalent:
// body, user.login, created_at). Each becomes a card comment, attributed to
// the mapped user or prefixed with the author's name (importedTaskPlan.js).
// The API's own `comments` is a COUNT; comments it counts that the file does
// not carry are reported.
function issueComments(issue, path, unsupported) {
  const embeddedKey = Array.isArray(issue.comments_data) ? 'comments_data'
    : Array.isArray(issue.comments) ? 'comments' : null;
  const embedded = embeddedKey ? issue[embeddedKey] : [];
  const comments = [];
  const threaded = embedded.some(row => row?.in_reply_to_id);
  embedded.forEach((c, index) => {
    const body = c && typeof c === 'object' && typeof c.body === 'string' ? c.body.trim() : '';
    if (!body) {
      unsupported.push({ path: `${path}/${embeddedKey}/${index}`, reason: 'comment has no text; not imported' });
      return;
    }
    const user = (c.user && typeof c.user === 'object' && c.user) || (c.author && typeof c.author === 'object' && c.author) || {};
    const author = user.login || user.username || user.name
      || (typeof c.author === 'string' ? c.author : undefined);
    comments.push({
      text: body,
      ...(author ? { author: String(author) } : {}),
      ...(c.created_at || c.date ? { date: c.created_at || c.date } : {}),
      ...(threaded && c.id != null ? { ref: String(c.id) } : {}),
      ...(c.in_reply_to_id ? { reply_to: String(c.in_reply_to_id) } : {}),
      // The tracker's comment id: list sync keys the card comment by it
      // (models/lib/listSyncIssueDetails.js).
      ...(c.id != null ? { externalId: String(c.id) } : {}),
    });
  });
  const counted = Number(issue.comments);
  if (!Array.isArray(issue.comments) && Number.isFinite(counted) && counted > embedded.length) {
    const missing = counted - embedded.length;
    unsupported.push({
      path: `${path}/comments`,
      reason: `${missing} comment(s) exist upstream but were not embedded in this export`,
    });
  }
  return comments;
}

// The files an issue links or carries (models/lib/issueAttachments.js), as the
// task's `attachments`; KanboardCreator downloads them into the card.
function withAttachments(issue) {
  const attachments = issueAttachments(issue);
  return attachments.length ? { attachments } : {};
}

// GitHub's and Gitea's reaction summary ({ total_count, "+1": 2, ... }) and
// GitLab's upvotes/downvotes are counts, without who reacted; a WeKan reaction
// is kept by who reacted (models/lib/importedReactions.js), so they are counted
// in the loss report rather than dropped without a word.
function reactionCount(summary) {
  if (!summary || typeof summary !== 'object') return 0;
  if (Number(summary.total_count) > 0) return Number(summary.total_count);
  return Object.entries(summary).filter(([key]) => key !== 'url' && key !== 'total_count')
    .reduce((sum, [, value]) => sum + (Number(value) > 0 ? Number(value) : 0), 0);
}
function reportReactionCounts(unsupported, path, count) {
  if (count > 0) {
    unsupported.push({ path: `${path}/reactions`,
      reason: `${count} reaction(s) are counts without who reacted, and are not imported` });
  }
}

function parseIssuesArray(data, system) {
  const issues = Array.isArray(data) ? data : data.issues || [];
  const unsupported = [];
  const tasks = issues
    .filter(issue => !issue.pull_request)
    .map((issue, index) => {
      const path = `/${index}`;
      const milestoneTitle = issue.milestone && (issue.milestone.title || issue.milestone.name);
      const extraAssignees = Array.isArray(issue.assignees) ? issue.assignees.slice(1) : [];
      const tags = (issue.labels || []).map(l => (typeof l === 'string' ? l : l.name));
      if (milestoneTitle) tags.push(`milestone:${milestoneTitle}`);
      extraAssignees.forEach(a => {
        const login = a && (a.login || a.username || a.name);
        if (login) tags.push(`assignee:${login}`);
      });
      if (extraAssignees.length) {
        unsupported.push({
          path: `${path}/assignees`,
          reason: 'only the first assignee becomes the task Owner; the rest are kept as tags',
        });
      }
      if (issue.state_reason && issue.state_reason !== 'completed') {
        tags.push(`state_reason:${issue.state_reason}`);
      }
      // GitHub's issue type (2025): { name, color, ... } - a "type:" label,
      // as the GitLab import keeps issue_type.
      if (issue.type && typeof issue.type === 'object' && typeof issue.type.name === 'string' && issue.type.name.trim()) {
        tags.push(`type:${issue.type.name.trim()}`);
      }
      const footer = [
        issue.number != null ? `Source: #${issue.number}` : null,
        issue.html_url || issue.url || null,
      ].filter(Boolean).join(' ');
      const comments = issueComments(issue, path, unsupported);
      // Gitea and Forgejo (1.23+): the time estimate, in seconds.
      const estimate = Number(issue.time_estimate);
      reportReactionCounts(unsupported, path, reactionCount(issue.reactions)
        + (Array.isArray(issue.comments) ? issue.comments : []).reduce((sum, c) => sum + reactionCount(c && c.reactions), 0));
      const description = [issue.body || issue.description || '', footer]
        .filter(Boolean).join('\n\n').trim();
      return {
        // Sync match key (models/lib/listSyncReconcile.js): the issue number
        // alone can collide across repos synced into different lists on the
        // same board, but is unique WITHIN one list's sync source, which is
        // all reconcile ever compares against.
        externalId: issue.number != null ? String(issue.number) : issue.id != null ? String(issue.id) : undefined,
        title: issue.title || 'Imported issue',
        description,
        column_name: issue.state === 'closed' ? 'Closed' : 'Open',
        swimlane_name: 'Default',
        date_due: (issue.milestone && (issue.milestone.due_on || issue.milestone.due_date)) || issue.due_date,
        owner_username:
          (issue.assignee && (issue.assignee.login || issue.assignee.username)) || undefined,
        // Who OPENED the issue is who asked for the work - WeKan's "Requested
        // By", as opposed to the assignee who does it. Free text, so it survives
        // an import from a tracker nobody on this board has an account on.
        requested_by: (issue.user && (issue.user.login || issue.user.name))
          || (issue.author && (issue.author.login || issue.author.username || issue.author.name))
          || undefined,
        tags,
        // Created, and closed for a closed issue.
        ...(issue.created_at ? { date_creation: issue.created_at } : {}),
        ...(issue.state === 'closed' && issue.closed_at ? { date_end: issue.closed_at } : {}),
        ...(Number.isFinite(estimate) && estimate > 0 ? { custom_fields: { 'Time estimate (hours)': Math.round(estimate / 36) / 100 } } : {}),
        ...(comments.length ? { comments } : {}),
        // The issue's files, downloaded into the board's attachments.
        ...withAttachments(issue),
      };
    });
  return {
    board: { name: `Imported ${system} issues` },
    columns: [{ title: 'Open' }, { title: 'Closed' }],
    swimlanes: [{ name: 'Default' }],
    tasks,
    warnings: [],
    unsupported,
  };
}

export function parseGithub(data) {
  return parseIssuesArray(data, 'GitHub');
}

// Gitea and Forgejo share the same issue API shape.
export function parseGitea(data) {
  return parseIssuesArray(data, 'Gitea/Forgejo');
}

// --- GitLab -----------------------------------------------------------------
// Accepts an array of issues (GET /projects/{id}/issues, Issues API v4) or
// { issues }. Brought to the Format-Coverage contract (#2698) the way the
// GitHub/Gitea adapter was: state, labels (strings or with_labels_details
// objects), every assignee, author, milestone, iteration, weight, due date,
// time stats, task completion, links and URL, plus embedded `notes` and
// `links` when the exporting client fetched them. Anything with no place in
// a card is kept as a tag or reported in `unsupported`, never dropped.
const GITLAB_LINK_TYPES = { relates_to: 'related-to', blocks: 'blocks', is_blocked_by: 'is-blocked-by' };
function gitlabUser(user) {
  return (user && (user.username || user.name)) || undefined;
}
export function parseGitlab(data) {
  const issues = Array.isArray(data) ? data : data.issues || [];
  const unsupported = [];
  const warnings = [];
  const tasks = issues.map((issue, index) => {
    const path = `/${index}`;
    const tags = (issue.labels || []).map(l => (typeof l === 'string' ? l : l && l.name)).filter(Boolean);
    // Milestones and iterations are releases and sprints now
    // (externalScrumPlanning.js); the tags stay, because List Sync writes
    // tags and not Scrum planning, and boards imported before keep filtering
    // by them. Not twice, when a re-imported export already carries them.
    const tag = name => { if (!tags.includes(name)) tags.push(name); };
    const milestoneTitle = issue.milestone && issue.milestone.title;
    if (milestoneTitle) tag(`milestone:${milestoneTitle}`);
    if (issue.iteration && issue.iteration.title) tag(`iteration:${issue.iteration.title}`);
    if (issue.issue_type && issue.issue_type !== 'issue') tags.push(`type:${issue.issue_type}`);
    // An issue's health status (on_track, needs_attention, at_risk) and an
    // incident's severity (Issues API v4): labels, as the type is.
    if (typeof issue.health_status === 'string' && issue.health_status) tag(`health:${issue.health_status.replace(/_/g, ' ')}`);
    if (typeof issue.severity === 'string' && issue.severity && issue.severity.toUpperCase() !== 'UNKNOWN') tag(`severity:${issue.severity.toLowerCase()}`);
    if (issue.confidential) {
      tags.push('confidential');
      warnings.push(`${path}: confidential in GitLab; on the board, the board's visibility decides who can read it`);
    }
    const assignees = (Array.isArray(issue.assignees) && issue.assignees.length ? issue.assignees
      : (issue.assignee ? [issue.assignee] : [])).map(gitlabUser).filter(Boolean);
    const custom = {};
    if (typeof issue.weight === 'number') custom.Weight = issue.weight;
    const stats = issue.time_stats || {};
    if (Number(stats.time_estimate) > 0) custom['Time estimate (hours)'] = Math.round(Number(stats.time_estimate) / 36) / 100;
    const completion = issue.task_completion_status;
    if (completion && Number(completion.count) > 0) {
      custom.Tasks = `${Number(completion.completed_count) || 0}/${Number(completion.count)}`;
    }
    reportReactionCounts(unsupported, path, (Number(issue.upvotes) || 0) + (Number(issue.downvotes) || 0));
    const notes = Array.isArray(issue.notes) ? issue.notes : null;
    const comments = (notes || [])
      .filter(note => note && !note.system && typeof note.body === 'string' && note.body.trim())
      .map(note => ({ text: note.body, author: gitlabUser(note.author), authorName: note.author && note.author.name,
        date: note.created_at, ...(note.id != null ? { externalId: String(note.id) } : {}) }));
    if (!notes && Number(issue.user_notes_count) > 0) {
      unsupported.push({ path: `${path}/user_notes_count`,
        reason: `${issue.user_notes_count} comment(s) exist upstream but were not embedded in this export` });
    }
    const dependencies = (Array.isArray(issue.links) ? issue.links : [])
      .filter(link => link && link.iid != null)
      .map(link => ({ ref: String(link.iid), type: GITLAB_LINK_TYPES[link.link_type] || 'related-to' }));
    if (issue.epic || issue.epic_iid) {
      unsupported.push({ path: `${path}/epic`, reason: 'epics are group-level in GitLab; the parent epic is not imported' });
    }
    const reference = (issue.references && issue.references.full)
      || (issue.iid != null ? `#${issue.iid}` : null);
    const footer = [reference ? `Source: ${reference}` : null, issue.web_url || null].filter(Boolean).join(' ');
    const description = [issue.description || '', footer].filter(Boolean).join('\n\n').trim();
    const spent = Number(stats.total_time_spent);
    return {
      // Sync match key: the project-scoped iid, unique within one list's source.
      externalId: issue.iid != null ? String(issue.iid) : issue.id != null ? String(issue.id) : undefined,
      ref: issue.iid != null ? String(issue.iid) : undefined,
      title: issue.title || 'Imported issue',
      description,
      column_name: issue.state === 'closed' ? 'Closed' : 'Open',
      swimlane_name: 'Default',
      date_due: issue.due_date || (issue.milestone && issue.milestone.due_date) || undefined,
      date_creation: issue.created_at || undefined,
      date_end: issue.state === 'closed' ? (issue.closed_at || undefined) : undefined,
      owner_username: assignees[0],
      assignees: assignees.slice(1),
      requested_by: gitlabUser(issue.author),
      spent_hours: spent > 0 ? Math.round(spent / 36) / 100 : undefined,
      tags,
      ...(Object.keys(custom).length ? { custom_fields: custom } : {}),
      ...(comments.length ? { comments } : {}),
      ...(dependencies.length ? { dependencies } : {}),
      ...withAttachments(issue),
    };
  });
  // Iterations as sprints and milestones as releases.
  const scrum = gitlabScrumPlanning(issues);
  return {
    board: { name: 'Imported GitLab issues' },
    columns: [{ title: 'Open' }, { title: 'Closed' }],
    swimlanes: [{ name: 'Default' }],
    tasks,
    warnings,
    unsupported,
    // Applied by the creator only when Scrum is part of the import selection.
    ...(scrum.transfer ? { scrumTransfer: scrum.transfer } : {}),
    ...(scrum.losses.length ? { scrumLosses: scrum.losses } : {}),
  };
}

// --- Asana ----------------------------------------------------------------
// Accepts an Asana tasks response { data: [ task ] } (GET /tasks with
// opt_fields). A task: { gid, name, notes, completed, completed_at,
// created_at, start_on|start_at, due_on|due_at, assignee, followers,
// memberships:[{section:{name}}], tags, parent:{gid}, subtasks,
// dependencies:[{gid}], custom_fields, stories, attachments, permalink_url }.
// Subtasks fetched as tasks of their own link to their parent card; compact
// subtasks embedded on a task (not listed separately) become a checklist.
// Comments are the `comment_added` stories, when the export embedded them.
function asanaCustomValue(field) {
  if (!field || typeof field !== 'object') return undefined;
  if (typeof field.number_value === 'number') return field.number_value;
  if (typeof field.text_value === 'string' && field.text_value) return field.text_value;
  if (field.enum_value && field.enum_value.name) return field.enum_value.name;
  if (Array.isArray(field.multi_enum_values) && field.multi_enum_values.length) {
    return field.multi_enum_values.map(v => v && v.name).filter(Boolean);
  }
  if (field.date_value && (field.date_value.date_time || field.date_value.date)) {
    return field.date_value.date_time || field.date_value.date;
  }
  if (Array.isArray(field.people_value) && field.people_value.length) {
    return field.people_value.map(p => p && (p.name || p.email)).filter(Boolean);
  }
  return typeof field.display_value === 'string' && field.display_value ? field.display_value : undefined;
}

function asanaUser(user) {
  return user && (user.email || user.name || user.gid) || undefined;
}

// A task without a membership in the selected project follows its nearest
// ancestor with one. Cache chains so deep or unordered exports stay linear.
function asanaProjectSections(items, projectId) {
  const resolved = new Map();
  if (typeof projectId !== 'string' || !/^\d{1,32}$/.test(projectId)) return resolved;
  const byId = new Map(items.map(item => [item.gid, item]));
  for (const item of items) {
    const chain = new Set();
    let task = item;
    while (task && !resolved.has(task) && !chain.has(task)) {
      const memberships = (Array.isArray(task.memberships) ? task.memberships : [])
        .filter(membership => membership?.project?.gid === projectId);
      if (memberships.length) {
        resolved.set(task, memberships.length === 1 ? memberships[0].section : undefined);
        break;
      }
      chain.add(task);
      task = task.parent?.gid ? byId.get(task.parent.gid) : undefined;
    }
    const section = resolved.get(task);
    for (const child of chain) resolved.set(child, section);
  }
  return resolved;
}

export function parseAsana(data) {
  const sectionIds = new Map();
  const unsectionedTitles = new Set();
  const items = Array.isArray(data) ? data : (Array.isArray(data.data) ? data.data : []);
  const sections = asanaProjectSections(items, data.project?.gid);
  const listed = new Set(items.map(t => t && t.gid).filter(Boolean).map(String));
  const unsupported = [];
  const tasks = items.map((t, index) => {
    const at = `/data/${index}`;
    const membershipSection = sections.has(t) ? sections.get(t) : t.memberships?.[0]?.section;
    const section = membershipSection?.name || (t.completed ? 'Done' : 'In Progress');
    if (sections.has(t)) {
      if (membershipSection === null) unsectionedTitles.add(section);
      const id = membershipSection === null ? '~' : typeof membershipSection?.gid === 'string' && /^\d{1,32}$/.test(membershipSection.gid) &&
        typeof membershipSection.name === 'string' && membershipSection.name.trim() ? membershipSection.gid : null;
      if (!sectionIds.has(section)) sectionIds.set(section, id);
      else if (sectionIds.get(section) !== id) sectionIds.set(section, null);
    }
    const custom = {};
    (Array.isArray(t.custom_fields) ? t.custom_fields : []).forEach(field => {
      const value = asanaCustomValue(field);
      if (field && field.name && value !== undefined) custom[field.name] = value;
    });
    const embedded = (Array.isArray(t.subtasks) ? t.subtasks : []).filter(sub => !(sub && sub.gid && listed.has(String(sub.gid))));
    const followers = (Array.isArray(t.followers) ? t.followers : []).map(asanaUser).filter(Boolean);
    // A file the export embeds (export_boards.pl writes it as base64), or one
    // Asana stores, fetched by its gid with the access token the import page
    // asks for (models/lib/importAttachmentAuth.js). One kept on Google Drive,
    // Dropbox and the like is a link there, not a file in Asana.
    const files = [];
    (Array.isArray(t.attachments) ? t.attachments : []).forEach((file, i) => {
      if (!file || typeof file !== 'object') return;
      const name = String(file.name || 'attachment');
      if (typeof file.file === 'string' && file.file) {
        files.push({ name, file: file.file });
      } else if (file.host && file.host !== 'asana') {
        unsupported.push({ path: `${at}/attachments/${i}`, reason: `${name}: a link to ${file.host}, not a file stored in Asana` });
      } else if (file.gid !== undefined && file.gid !== null) {
        files.push({ name, asanaGid: String(file.gid), ...(typeof file.download_url === 'string' ? { url: file.download_url } : {}) });
      } else {
        unsupported.push({ path: `${at}/attachments/${i}`, reason: `${name}: no file and no Asana id in the export` });
      }
    });
    const footer = t.permalink_url ? `Source: ${t.permalink_url}` : '';
    return {
      ...(files.length ? { attachments: files } : {}),
      ref: t.gid !== undefined && t.gid !== null ? String(t.gid) : undefined,
      ...(t.gid !== undefined && t.gid !== null ? { externalId: String(t.gid) } : {}),
      parent_ref: t.parent && t.parent.gid !== undefined ? String(t.parent.gid) : undefined,
      // Each dependency is also listed on the other task as a dependent; keep
      // one side: this task is blocked by what it depends on.
      dependencies: (Array.isArray(t.dependencies) ? t.dependencies : [])
        .filter(d => d && d.gid !== undefined)
        .map(d => ({ ref: String(d.gid), type: 'is-blocked-by' })),
      title: t.name || 'Imported task',
      // An API export asked for html_notes may carry only those: the rich text
      // as text (the same careful stripping as the Microsoft To Do body).
      description: [t.notes || (typeof t.html_notes === 'string' ? mstodoBodyText({ contentType: 'html', content: t.html_notes }) : ''),
        footer].filter(Boolean).join('\n\n'),
      column_name: section,
      swimlane_name: 'Default',
      date_due: t.due_at || t.due_on,
      date_started: t.start_at || t.start_on,
      // Asana's time tracking: the minutes logged on the task.
      ...(Number(t.actual_time_minutes) > 0 ? { spent_hours: Math.round(Number(t.actual_time_minutes) / 0.6) / 100 } : {}),
      ...(typeof t.completed === 'boolean' ? { due_complete: t.completed } : {}),
      date_end: t.completed ? t.completed_at : undefined,
      date_creation: t.created_at,
      owner_username: asanaUser(t.assignee),
      tags: [...(t.tags || []).map(tag => (typeof tag === 'string' ? tag : tag && tag.name)).filter(Boolean),
        // An approval task's state: approved, rejected, changes requested.
        ...(t.resource_subtype === 'approval' && typeof t.approval_status === 'string' && t.approval_status !== 'pending'
          ? [`approval:${t.approval_status.replace(/_/g, ' ')}`] : [])],
      custom_fields: custom,
      ...(followers.length ? { watchers: followers } : {}),
      checklists: embedded.length ? [{
        title: 'Subtasks',
        items: embedded.map(sub => ({ title: sub && sub.name, done: Boolean(sub && sub.completed) })),
      }] : [],
      comments: (Array.isArray(t.stories) ? t.stories : [])
        .filter(story => story && story.resource_subtype === 'comment_added')
        .map(story => {
          // A story's likes are who liked the comment: its 👍 reactions
          // (models/lib/importedReactions.js).
          const likes = (Array.isArray(story.likes) ? story.likes : []).map(like => asanaUser(like && like.user)).filter(Boolean);
          const count = Math.max(Number(story.num_likes) || 0, likes.length);
          return { text: story.text, author: asanaUser(story.created_by), date: story.created_at,
            ...(story.comment_gid ? { ref: String(story.comment_gid) } : {}),
            ...(story.anchor_gid && String(story.anchor_gid) !== String(t.gid) ? { reply_to: String(story.anchor_gid) } : {}),
            ...(count ? { reactions: [{ emoji: '👍', authors: likes, count }] } : {}) };
        }),
    };
  });
  // Unsectioned tasks can be split between Done and In Progress. A
  // single Sync target cannot be suggested for both lists.
  if (unsectionedTitles.size > 1) {
    for (const title of unsectionedTitles) sectionIds.delete(title);
  }
  // Milestone tasks as releases; Asana has no sprint record.
  const scrum = asanaScrumPlanning(items);
  return {
    importStatusIds: Object.fromEntries([...sectionIds].filter(([, id]) => id)),
    board: { name: (data.project && data.project.name)
      || (items[0] && items[0].memberships && items[0].memberships[0] && items[0].memberships[0].project
        && items[0].memberships[0].project.name)
      || 'Imported Asana project' },
    columns: uniq(tasks.map(t => t.column_name)).map(title => ({ title })),
    swimlanes: [{ name: 'Default' }],
    tasks,
    warnings: [],
    unsupported,
    // Applied by the creator only when Scrum is part of the import selection.
    ...(scrum.transfer ? { scrumTransfer: scrum.transfer } : {}),
    ...(scrum.losses.length ? { scrumLosses: scrum.losses } : {}),
  };
}

// --- ZenKit ----------------------------------------------------------------
// Two shapes are accepted.
//
// The Zenkit API: { list:{name}, elements:[{uuid, name, elementcategory,
// isPrimary}], entries:[entry] } where an entry is { uuid, displayString,
// sortOrder, created_at, deprecated_at, comment_count, checklists:[{name,
// items:[{text, checked}]}] } plus one key per field value, named after the
// element: `<uuid>_text`, `_number`, `_date`, `_categories_sort`,
// `_persons_sort` or `_references_sort` (as the zenkit Rust client
// deserializes them). Zenkit documents no single-file JSON export schema, so
// element kinds whose value key is not documented are reported, not guessed.
//
// The adapter shape: { title, stages:[{name}], items:[{title, description,
// stage_name, due, tags, id, parent_id, assignees, fields:{name: value},
// comments, checklists}] }. Keys it does not know are reported too, because
// Zenkit products differ.
const ZENKIT = { text: 1, number: 2, url: 3, date: 4, checkbox: 5, categories: 6, formula: 7,
  persons: 14, files: 15, references: 16, hierarchy: 17, subEntries: 18, dependencies: 19 };
const ZENKIT_ADAPTER_KEYS = new Set(['title', 'name', 'description', 'notes', 'stage_name', 'stageName', 'list',
  'due', 'dueDate', 'due_date', 'tags', 'assignee', 'assignees', 'id', 'uuid', 'parent_id', 'parentId',
  'fields', 'comments', 'checklists', 'created_at', 'start']);

function zenkitNames(list, key) {
  return (Array.isArray(list) ? list : []).map(v => v && v[key]).filter(v => typeof v === 'string' && v);
}

function zenkitChecklists(checklists) {
  return (Array.isArray(checklists) ? checklists : []).map(c => ({
    title: c && c.name,
    items: (Array.isArray(c && c.items) ? c.items : []).map(i => ({ title: i && (i.text || i.title), done: Boolean(i && (i.checked || i.done)) })),
  }));
}

function zenkitSyncDate(value) {
  if (value === null || value === '' || value === 'null') return '';
  if (typeof value !== 'string' || !isCalendarDate(value.slice(0, 10))) return undefined;
  if (value.length === 10) return value + 'T00:00:00.000Z';
  if (!/^\d{4}-\d{2}-\d{2}T(?:[01]\d|2[0-3]):[0-5]\d:[0-5]\d(?:\.\d{1,9})?(?:Z|[+-]\d{2}:?\d{2})$/.test(value)) return undefined;
  const instant = Date.parse(value);
  return Number.isFinite(instant) ? new Date(instant).toISOString() : undefined;
}

function parseZenkitApi(data, syncFields, stageTarget, linkedZenkit) {
  const elements = data.elements.filter(e => e && typeof e.uuid === 'string');
  const kind = e => Number(e.elementcategory);
  const named = (category, pattern) => elements.find(e => kind(e) === category && pattern.test(e.name || ''));
  const categories = elements.filter(e => kind(e) === ZENKIT.categories);
  const stage = zenkitStageElement(elements);
  const labelFields = categories.filter(element => element !== stage && !element.isPrimary);
  const descriptionField = elements.find(e => kind(e) === ZENKIT.text && !e.isPrimary && /description|notes?|details/i.test(e.name || ''));
  const due = named(ZENKIT.date, /due|deadline|end/i);
  const start = named(ZENKIT.date, /start|begin/i);
  const people = elements.filter(e => kind(e) === ZENKIT.persons);
  const hierarchy = elements.find(e => kind(e) === ZENKIT.hierarchy);
  const dependencies = elements.filter(e => kind(e) === ZENKIT.dependencies);
  const unsupported = [];
  const warnings = [];
  const entries = (data.entries || data.listEntries).filter(Boolean);
  const live = entries.filter(e => !e.deprecated_at);
  const syncParents = syncFields.includes('subtasks');
  const syncDependencies = syncFields.includes('dependencies');
  const liveEntryIds = syncParents || syncDependencies ? new Set(live.map(entry => entry.uuid)) : null;
  if (live.length !== entries.length) warnings.push({ path: '/entries', reason: `${entries.length - live.length} deleted entr(ies) skipped` });
  live.sort((a, b) => (Number(a.sortOrder) || 0) - (Number(b.sortOrder) || 0));
  const reported = new Set();
  const report = (element, reason) => {
    if (reported.has(element.uuid)) return;
    reported.add(element.uuid);
    unsupported.push({ path: `/elements/${elements.indexOf(element)}`, reason: `${element.name || element.uuid}: ${reason}` });
  };
  const selected = stageTarget ? live.filter(entry => {
    const categories = entry[stageTarget.field + '_categories_sort'];
    return Array.isArray(categories) && (stageTarget.categoryId === null
      ? categories.length === 0 : categories.some(category => category?.id === stageTarget.categoryId));
  }) : live;
  const mapping = linkedZenkit && zenkitImportStages(elements, stage, selected);
  const tasks = selected.map((entry, index) => {
    const column = (stage && zenkitNames(entry[stage.uuid + '_categories_sort'], 'name')[0]) || 'Inbox';
    const value = (element, suffix) => entry[`${element.uuid}_${suffix}`];
    const custom = {};
    const tags = [];
    elements.forEach(element => {
      if (element.isPrimary || [stage, descriptionField, due, start, hierarchy].includes(element)) return;
      switch (kind(element)) {
        case ZENKIT.text: case ZENKIT.url: {
          const v = value(element, 'text');
          if (typeof v === 'string' && v) custom[element.name] = v;
          break;
        }
        case ZENKIT.number: {
          const v = value(element, 'number');
          if (typeof v === 'number' && Number.isFinite(v)) custom[element.name] = v;
          break;
        }
        case ZENKIT.date: {
          const v = value(element, 'date');
          if (typeof v === 'string' && v) custom[element.name] = v;
          break;
        }
        case ZENKIT.categories:
          tags.push(...zenkitNames(value(element, 'categories_sort'), 'name'));
          break;
        case ZENKIT.persons: case ZENKIT.dependencies: case ZENKIT.subEntries:
          break;
        case ZENKIT.files:
          report(element, 'files are not part of the export');
          break;
        case ZENKIT.references:
          report(element, 'references to other lists are not imported');
          break;
        case ZENKIT.formula:
          report(element, 'formula results are computed by Zenkit and not imported');
          break;
        default:
          if ([8, 9, 10, 11, 12, 13].includes(kind(element))) break; // entry metadata, read below
          report(element, 'this field type has no documented value format');
      }
    });
    const labelValues = syncFields.includes('labels') && labelFields.map(element => value(element, 'categories_sort'));
    const completeLabels = labelValues?.length > 0 && labelValues.every(rows => Array.isArray(rows) &&
      rows.every(row => typeof row?.name === 'string' && row.name.trim()));
    const persons = people.flatMap(p => zenkitNames(value(p, 'persons_sort'), 'displayname'));
    const parents = hierarchy && value(hierarchy, 'references_sort');
    const parent = zenkitNames(parents, 'uuid')[0];
    const syncParent = !syncParents ? parent : Array.isArray(parents) && parents.length === 0 ? null
      : Array.isArray(parents) && parents.length === 1 && parent !== entry.uuid && liveEntryIds.has(parent) ? parent : undefined;
    const dependencyValues = dependencies.map(element => value(element, 'references_sort'));
    const dependencyRefs = uniq(dependencyValues.flatMap(rows => zenkitNames(rows, 'uuid')));
    const completeDependencies = !syncDependencies || (dependencyValues.length > 0 && dependencyValues.every(rows =>
      Array.isArray(rows) && rows.every(row => typeof row?.uuid === 'string' &&
        row.uuid !== entry.uuid && liveEntryIds.has(row.uuid))));
    const comments = Number(entry.comment_count) || 0;
    if (comments) unsupported.push({ path: `/entries/${index}/comment_count`, reason: `${comments} comment(s) are fetched separately from Zenkit` });
    return {
      ref: entry.uuid,
      ...(stageTarget ? { exclusiveMappedChoice: entry[stageTarget.field + '_categories_sort'].length <= 1 } : {}),
      ...(typeof entry.uuid === 'string' && entry.uuid.trim() ? { externalId: entry.uuid } : {}),
      parent_ref: syncParent,
      ...(completeDependencies ? { dependencies: dependencyRefs.map(ref => ({ ref, type: 'related-to' })) } : {}),
      title: entry.displayString || 'Imported item',
      description: (descriptionField && value(descriptionField, 'text')) || '',
      column_name: mapping ? mapping.column(entry, column) : column,
      swimlane_name: 'Default',
      date_due: due && value(due, 'date'),
      date_started: start && value(start, 'date'),
      ...(syncFields.includes('dueDate') && due ? { dueDate: zenkitSyncDate(value(due, 'date')) } : {}),
      ...(syncFields.includes('startDate') && start ? { startDate: zenkitSyncDate(value(start, 'date')) } : {}),
      date_creation: entry.created_at,
      owner_username: persons[0],
      assignees: persons.slice(1),
      requested_by: entry.created_by_displayname || undefined,
      tags: uniq(tags),
      ...(completeLabels ? { zenkitLabels: uniq(tags.map(tag => tag.trim())) } : {}),
      custom_fields: custom,
      checklists: zenkitChecklists(entry.checklists),
    };
  });
  const stageNames = stage && stage.elementData && Array.isArray(stage.elementData.predefinedCategories)
    ? zenkitNames(stage.elementData.predefinedCategories, 'name') : [];
  const columns = uniq((mapping ? [...mapping.choices.values()] : stageNames).concat(tasks.map(t => t.column_name)));
  return {
    ...(mapping ? { importStatusIds: Object.fromEntries([...mapping.choices].map(([key, title]) => [title, key])) } : {}),
    board: { name: (data.list && data.list.name) || data.title || data.name || 'Imported ZenKit list' },
    columns: columns.map(title => ({ title })),
    swimlanes: [{ name: 'Default' }],
    tasks,
    warnings,
    unsupported,
  };
}

export function parseZenkit(data, { syncFields = [], stageTarget, linkedZenkit } = {}) {
  if (data && !Array.isArray(data) && Array.isArray(data.elements)
    && (Array.isArray(data.entries) || Array.isArray(data.listEntries))) {
    return parseZenkitApi(data, syncFields, stageTarget, linkedZenkit);
  }
  const items = Array.isArray(data) ? data : (data.items || []);
  const stages = data.stages || [];
  const unsupported = [];
  const tasks = items.map((t, index) => {
    const unknown = Object.keys(t || {}).filter(key => !ZENKIT_ADAPTER_KEYS.has(key));
    if (unknown.length) {
      unsupported.push({ path: `/items/${index}`, reason: `unrecognized field(s): ${unknown.slice(0, 10).join(', ')}` });
    }
    const people = (Array.isArray(t.assignees) ? t.assignees : [t.assignee])
      .map(a => (typeof a === 'string' ? a : a && (a.email || a.name))).filter(Boolean);
    const id = t.id !== undefined && t.id !== null ? t.id : t.uuid;
    const parent = t.parent_id !== undefined && t.parent_id !== null ? t.parent_id : t.parentId;
    return {
      ref: id !== undefined && id !== null ? String(id) : undefined,
      parent_ref: parent !== undefined && parent !== null ? String(parent) : undefined,
      title: t.title || t.name || 'Imported item',
      description: t.description || t.notes || '',
      column_name: t.stage_name || t.stageName || t.list || 'Inbox',
      swimlane_name: 'Default',
      date_due: t.due || t.dueDate || t.due_date,
      date_started: t.start,
      date_creation: t.created_at,
      owner_username: people[0],
      assignees: people.slice(1),
      tags: Array.isArray(t.tags) ? t.tags.map(tag => (typeof tag === 'string' ? tag : tag && tag.name)).filter(Boolean) : [],
      custom_fields: t.fields && typeof t.fields === 'object' && !Array.isArray(t.fields) ? t.fields : {},
      checklists: zenkitChecklists(t.checklists),
      comments: (Array.isArray(t.comments) ? t.comments : []).map(c => ({
        text: typeof c === 'string' ? c : c && (c.text || c.message),
        author: c && typeof c === 'object' ? (c.author || c.user) : undefined,
        date: c && typeof c === 'object' ? (c.date || c.created_at) : undefined,
      })),
    };
  });
  const derivedColumns = uniq(tasks.map(t => t.column_name)).map(title => ({ title }));
  return {
    board: { name: data.title || data.name || 'Imported ZenKit list' },
    columns: stages.length ? stages.map(s => ({ title: s.name || s.title })) : derivedColumns,
    swimlanes: [{ name: 'Default' }],
    tasks,
    warnings: [],
    unsupported,
  };
}

// --- Markdown "task list" kanban --------------------------------------------
// The convention several markdown-kanban tools use (Obsidian Kanban and
// similar, and it degrades gracefully for a plain GitHub-flavored-Markdown
// task list too): a `## List name` heading starts a list, `- [ ]`/`- [x]`
// items underneath are its cards, and further-indented lines under an item
// are its description. A `- ` bullet with no checkbox is still accepted as an
// open (unchecked) card, so an ordinary bulleted to-do list imports too, not
// only one written specifically for a kanban tool. Round-trips with the
// `markdown` formatter in externalExporters.js.
// On a card line, the conventions markdown-kanban tools share:
//   #tag                    -> a label (a word starting with a letter: not
//                              "#123", not "C#")
//   @{2026-12-24}, @@{14:30} -> the due date and its time (Obsidian Kanban's)
//   📅 2026-12-24, due: 2026-12-24 -> the due date (Obsidian Tasks, todo.txt)
// and an indented "- [ ]" / "- [x]" line under it is an item of its checklist.
// A description line that starts "\- [" is a description line: the export
// escapes it so it does not read back as a checklist item.
const MD_TAG = /(^|\s)#([A-Za-z][\w/-]*)/g;
const MD_DUE = /(?:@\{(\d{4}-\d{2}-\d{2})\}|📅\s*(\d{4}-\d{2}-\d{2})|\bdue:(\d{4}-\d{2}-\d{2}))/u;
const MD_TIME = /@@\{(\d{1,2}):(\d{2})\}/;
function markdownCardLine(text) {
  let title = text;
  let due;
  const day = MD_DUE.exec(title);
  if (day) {
    const iso = day[1] || day[2] || day[3];
    const time = MD_TIME.exec(title);
    const date = new Date(`${iso}T${time ? `${time[1].padStart(2, '0')}:${time[2]}` : '00:00'}:00Z`);
    if (!Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === iso) due = date.toISOString();
    title = title.replace(day[0], ' ');
    if (time) title = title.replace(time[0], ' ');
  }
  const tags = [];
  title = title.replace(MD_TAG, (all, space, tag) => { tags.push(tag); return space; });
  return { title: title.replace(/\s+/g, ' ').trim(), tags, due, dayText: day && !due ? day[0] : '' };
}

export function parseMarkdownKanban(text) {
  const lines = String(text == null ? '' : text).split(/\r\n|\r|\n/);
  const tasks = [];
  const unsupported = [];
  let boardName = 'Imported Markdown board';
  let sawTitle = false;
  let currentList = 'Imported';
  let currentTask = null;

  lines.forEach((line, index) => {
    const titleMatch = /^#\s+(.+?)\s*$/.exec(line);
    const listMatch = /^##\s+(.+?)\s*$/.exec(line);
    const taskMatch = /^[-*]\s*(?:\[([ xX])\]\s*)?(.+?)\s*$/.exec(line);

    if (titleMatch && !sawTitle) {
      boardName = titleMatch[1];
      sawTitle = true;
      currentTask = null;
      return;
    }
    if (listMatch) {
      currentList = listMatch[1];
      currentTask = null;
      return;
    }
    if (taskMatch) {
      const done = (taskMatch[1] || '').toLowerCase() === 'x';
      const card = markdownCardLine(taskMatch[2]);
      if (card.dayText) unsupported.push({ path: `/${index}`, reason: `${card.dayText} is not a date` });
      currentTask = {
        title: card.title || taskMatch[2],
        description: '',
        column_name: currentList,
        swimlane_name: 'Default',
        tags: [...new Set([...(done ? ['done'] : []), ...card.tags])],
        ...(card.due ? { date_due: card.due } : {}),
      };
      tasks.push(currentTask);
      return;
    }
    const item = currentTask && /^\s+[-*+]\s+\[([ xX])\]\s+(.+?)\s*$/.exec(line);
    if (item) {
      if (!currentTask.checklists) currentTask.checklists = [{ title: 'Checklist', items: [] }];
      currentTask.checklists[0].items.push({ title: item[2], done: item[1].toLowerCase() === 'x' });
      return;
    }
    if (currentTask && /^\s+\S/.test(line)) {
      const body = line.trim().replace(/^\\(?=[-*+]\s+\[)/, '');
      currentTask.description = currentTask.description
        ? `${currentTask.description}\n${body}`
        : body;
      return;
    }
    if (line.trim() && !/^#{1,6}\s/.test(line)) {
      unsupported.push({ path: `/${index}`, reason: 'line matched no known markdown-kanban construct' });
    }
  });

  const columns = [...new Set(tasks.map(t => t.column_name))];
  return {
    board: { name: boardName },
    columns: columns.map(title => ({ title })),
    swimlanes: [{ name: 'Default' }],
    tasks,
    warnings: [],
    unsupported,
  };
}

// --- Jira -------------------------------------------------------------------
// Accepts the same shape models/jiraCreator.js consumes for a one-time board
// import (the Jira Cloud REST search API's `{ issues: [...] }`, or a bare
// array of issues): { key, fields: { summary, description, status:{name},
// labels, assignee, duedate, reporter } }. Used by BOTH the one-time import
// (via JiraCreator, which maps this shape directly) and the periodic sync job
// (server/listSync.js), which is why `externalId` (the issue key, e.g.
// "PROJ-1") is included here - JiraCreator does not need it, sync does, to
// match a re-fetched issue back to the card it already created.
export function parseJira(data, { forSync = false, resolveReference } = {}) {
  const issues = Array.isArray(data) ? data : data.issues || [];
  const referenceKey = resolveReference || jiraIssueReferenceResolver(issues);
  // Server and Data Center (REST v2) give wiki markup; Cloud v3 gives ADF.
  const markdown = jiraTextIsMarkdown(data);
  const tasks = issues.map(issue => {
    const fields = issue.fields || {};
    const textOptions = { markdown: markdown || data.jiraXmlExport === true, baseUrl: jiraWikiBaseUrl(issue) };
    const reporter = fields.reporter;
    const parentKey = referenceKey(fields.parent);
    const time = jiraTimeTracking(fields);
    const history = jiraIssueHistory(issue, { forSync });
    const attachments = forSync && jiraPublicSyncAttachments(fields.attachment, data.jiraPublicAttachmentSource);
    return {
      ...(history !== undefined ? { jiraHistory: history } : {}),
      ...(attachments ? { attachments } : {}),
      ...(forSync && Array.isArray(issue.jiraRemoteLinks) ? { jiraRemoteLinks: issue.jiraRemoteLinks } : {}),
      ...(time.spent !== undefined ? { spentTime: time.spent } : {}),
      externalId: issue.key,
      ...(Array.isArray(issue.syncComments) ? { comments: issue.syncComments.map(comment => {
        const deliveryId = jiraDeliveryId(comment);
        return {
          externalId: `jira:${comment.id}`,
          ...(deliveryId ? { jiraDeliveryId: deliveryId } : {}),
          text: jiraTextToMarkdown(comment.body, adfPlainText, textOptions),
          authorName: comment.author?.displayName || comment.author?.name,
          date: comment.created,
        };
      }) } : {}),
      title: jiraImportTitle(issue, markdown && !forSync),
      ...(markdown && issue.wekanArchived === true ? { archived: true } : {}),
      description: jiraTextToMarkdown(fields.description, adfPlainText, textOptions),
      column_name: jiraImportListName(issue, markdown && !forSync),
      swimlane_name: (!forSync && markdown && jiraPortableSwimlane(issue.wekanSwimlane)) || 'Default',
      date_due: fields.duedate,
      parent_ref: fields.parent === null ? null : typeof parentKey === 'string' && parentKey ? parentKey : undefined,
      owner_username:
        fields.assignee &&
        (fields.assignee.accountId || fields.assignee.name || fields.assignee.emailAddress),
      requested_by: reporter && (reporter.displayName || reporter.name || reporter.emailAddress),
      tags: fields.labels || [],
      jiraFieldLabels: jiraSyncFieldLabels(fields),
      jiraPriority: fields.priority,
      jiraOptionValues: { components: fields.components, fixVersions: fields.fixVersions, versions: fields.versions },
    };
  });
  return {
    board: { name: (data.board && data.board.name) || 'Imported Jira Board' },
    columns: uniq(tasks.map(t => t.column_name)).map(title => ({ title })),
    swimlanes: [{ name: 'Default' }],
    tasks,
  };
}

export function parseTasksOrgCalDav(data, { forSync = false } = {}) {
  const name = data?.name;
  if (!Array.isArray(data?.calendarData) || data.calendarData.some(item => typeof item !== 'string')) {
    throw new Error('Invalid CalDAV task collection.');
  }
  const parsed = parseICalendar(data.calendarData, { name, strictTodos: true });
  if (forSync) parsed.tasks = parsed.tasks.map(task => ({
    ...task, dueDate: task.date_due || '', startDate: task.date_started || '',
    dueComplete: task.due_complete === true,
  }));
  return parsed;
}

// Map an import source name to its parser (forgejo reuses the Gitea parser).
export const EXTERNAL_PARSERS = {
  kanboard: parseKanboard,
  deck: parseNextcloudDeck,
  openproject: parseOpenProject,
  github: parseGithub,
  gitlab: parseGitlab,
  gitea: parseGitea,
  forgejo: parseGitea,
  asana: parseAsana,
  youtrackapi: parseYouTrackApi,
  zenkit: parseZenkit,
  markdown: parseMarkdownKanban,
  todotxt: parseTodoTxt,
  taskwarrior: parseTaskwarrior,
  focalboard: parseFocalboard,
  focalboardapi: parseFocalboardApi,
  todoist: parseTodoistCsv,
  // Microsoft Planner's Excel export, as rows of cells (server/lib/plannerWorkbook.js).
  planner: parsePlannerRows,
  // MeisterTask's project CSV, its import or export shape (meistertaskCsvFormat.js).
  meistertask: parseMeisterTaskCsv,
  // The Obsidian Kanban plugin's board file (obsidianKanbanFormat.js).
  obsidian: parseObsidianKanban,
  // Linear's CSV export (linearCsvFormat.js).
  linear: parseLinearCsv,
  // TickTick's backup CSV (ticktickCsvFormat.js).
  ticktick: parseTickTickCsv,
  ticktickapi: parseTickTickApi,
  // ClickUp's task CSV, export or importer shape (clickupCsvFormat.js).
  clickup: parseClickUpCsv,
  // A Nullboard .nbx board file, JSON text (nullboardFormat.js).
  nullboard: parseNullboard,
  // Kanri's JSON export: one board, or all data (its first board).
  kanri: parseKanri,
  // Pivotal Tracker's stories CSV, columns matched by name (pivotalCsvFormat.js).
  pivotal: parsePivotalCsv,
  // Redmine's issues CSV, English column names (redmineCsvFormat.js).
  redmine: parseRedmineCsv,
  redmineapi: parseRedmineApi,
  wrikeapi: parseWrikeApi,
  clickupapi: parseClickUpApi,
  linearapi: parseLinearApi,
  // A Tasks.org backup JSON (tasksorgFormat.js).
  tasksorg: parseTasksOrgBackup,
  tasksorgcaldav: parseTasksOrgCalDav,
  // monday.com's Excel export, as sheets of rows (server/lib/mondayWorkbook.js).
  monday: parseMondaySheets,
  mondayapi: parseMondayApi,
  // A Businessmap (Kanbanize) Excel workbook, as sheets of rows (server/lib/businessmapWorkbook.js).
  businessmap: parseBusinessmapSheets,
  businessmapapi: parseBusinessmapApi,
  plannerapi: parsePlannerApi,
  mslistsapi: parseMsListsApi,
  // A Super Productivity backup, as JSON text (superProductivityFormat.js).
  superproductivity: parseSuperProductivity,
  // A Taiga project dump (JSON), see taigaFormat.js.
  taiga: parseTaiga,
  notionapi: parseNotionApi,
  // Vikunja's data export: data.json, as server/lib/vikunjaArchive.js reads it from the zip.
  vikunja: parseVikunjaExport,
  planeapi: parsePlaneApi,
  vikunjaapi: parseVikunjaApi,
  fizzy: parseFizzyExport,
  fizzyapi: parseFizzyApi,
  // Wrike's Excel import template, as rows of its Tasks sheet (server/lib/wrikeWorkbook.js).
  wrike: parseWrikeRows,
  // Teamwork.com's Excel task import template, as a sheet of rows (server/lib/teamworkWorkbook.js).
  teamwork: parseTeamworkSheet,
  teamworkapi: parseTeamworkApi,
  // A Quire project CSV, columns matched by name (quireCsvFormat.js).
  quire: parseQuireCsv,
  // Notion's Markdown & CSV export: a database CSV, or what server/lib/notionArchive.js reads from the zip.
  notion: parseNotionExport,
  // Plane's issue export (JSON, CSV or XLSX), as server/lib/planeArchive.js reads it from the zip.
  plane: parsePlaneExport,
  orgmode: parseOrgMode,
  jira: parseJira,
  jirapostgres: parseJira,
  // Fetched from the service's API (server/apiImport.js, models/lib/apiImport/).
  planka: parsePlankaApi,
  mstodo: parseMicrosoftTodoApi,
  // Azure DevOps Boards' and Microsoft Lists' CSV, Microsoft Project's XML.
  azuredevops: parseAzureDevOpsCsv,
  azuredevopsapi: parseAzureDevOpsApi,
  mslists: parseMsListsCsv,
  msproject: parseMsProjectXml,
  // OneNote and Teams, fetched from Microsoft Graph or read from a file
  // (server/lib/microsoftArchives.js opens the .zip and the .tar).
  onenote: parseOnenoteApi,
  teams: parseTeamsExport,
  kanbanflow: parseKanbanflowApi,
  basecamp: parseBasecampApi,
  confluence: parseConfluenceApi,
  googletasks: parseGoogleTasksApi,
  todoistapi: parseTodoistApi,
  trellolist: parseTrelloListApi,
  googlekeep: parseGoogleKeepApi,
  quireapi: parseQuireApi,
  meistertaskapi: parseMeisterTaskApi,
  // Calendars and chats. Mail, Slack, Google Takeout and Evernote are read on
  // the server (models/import.js): their decoders are server-only.
  ical: parseICalendar,
  mattermost: parseMattermostBulk,
  rocketchat: parseRocketChatExport,
  telegram: parseTelegramExport,
  whatsapp: parseWhatsAppChat,
  discord: parseDiscordExport,
  // Sandstorm grains: what server/lib/sandstormGrain.js read from the .zip.
  ...Object.fromEntries(SANDSTORM_APPS.map(app => [app.key, sandstormParser(app.key)])),
};

// Compatibility export for callers that pair the capabilities with these parsers.
export { SYNC_CAPABLE_SOURCES } from './apiSyncSources.js';
