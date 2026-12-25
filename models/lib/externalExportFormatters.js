import { fieldDecimal } from './customFieldDecimal.js';
// Export to other tools: one formatter per format, each emitting the shape that
// WeKan's own importer for that tool reads (externalParsers.js, jiraCreator.js,
// jiraIssueExtras.js), so a board round-trips. Pure - the collection from the
// database is externalExporters.js - so tests/externalExportRoundTrip.test.cjs
// runs every export back through its parser in plain Node.
//
// Each exported item is what collect() gathered for one card, already gated by
// the export selection (#1173): title, description, listTitle, swimlaneTitle,
// labels, dueAt, and - when selected and the format has a place for them -
// startAt, endAt, createdAt, owner, assignees, creator, requestedBy, comments,
// checklists, parentCardId and customFields. A format drops what it has no
// field for; that is the honest answer, not a loss this module invents.
import { SCOPED_PORTABLE_CUSTOM_FIELD_TYPES } from './importedTaskPlan.js';
import { validJiraStatusCategory } from './jiraScrumMetadata.js';
import { isPersonWipLimit } from './boardFlowPolicies.js';
import { JIRA_CREATOR_FIELD, JIRA_RESOLUTION_FIELD, JIRA_STATUS_FIELD, JIRA_STATUS_CATEGORY_FIELD, validJiraResolution, JIRA_SYNC_TIMESTAMPS, validJiraResolutionTimestamp } from './jiraSyncTextFields.js';
import { JIRA_WATCH_COUNT_FIELD, JIRA_COMPUTED_TIME_FIELDS, validJiraCount } from './jiraVotes.js';
import { JIRA_VOTES_FIELD, JIRA_AFFECTED_VERSION_PREFIX, JIRA_ENVIRONMENT_FIELD, jiraDescriptionWithoutLinks, jiraRemoteLinkRecords, JIRA_PORTABLE_CUSTOM_FIELD_SCHEMAS } from './jiraIssueExtras.js';
import { OPENPROJECT_CHOICE_TYPES_BY_RESOURCE, OPENPROJECT_LABEL_COLLECTIONS, openProjectChoiceWeight, openProjectChoiceParent, openProjectChoiceText } from './openProjectVersions.js';
import { STORY_POINTS_FIELD } from './externalScrumPlanning.js';
import { isCalendarDate } from './listSyncIssueDueDates.js';
import { jiraWorklogStarted } from './jiraTimeEntries.js';
import { OPENPROJECT_WORK_FIELDS, OPENPROJECT_BACKLOG_POSITION_FIELD, validOpenProjectBacklogPosition, OPENPROJECT_DERIVED_DATES, OPENPROJECT_BOOLEAN_FIELDS, OPENPROJECT_MILESTONE_FIELD, OPENPROJECT_ACTIVITY_HEADING, OPENPROJECT_TEXT_FIELDS, OPENPROJECT_PEOPLE_FIELDS, OPENPROJECT_CLEARABLE_JSON_FIELDS, OPENPROJECT_LINK_COLLECTION_FIELDS, readOpenProjectLinkCollection, readOpenProjectRevisionRecords, readOpenProjectCustomActionRecords, readOpenProjectFileLinks, readOpenProjectActivityReactions, OPENPROJECT_REPOSITORY_FIELDS, readOpenProjectRepositoryRecords, matchesOpenProjectJournalText, validOpenProjectWorkValue } from './openProjectDurations.js';
import { pagingOf, blockersOf } from './exportPaging.js';
import { kanboardExtraFields, kanboardRecurrenceOf, KANBOARD_ESTIMATE_FIELD, kanboardColorId } from './kanboardFields.js';
import { formatMarkdownKanban } from './markdownKanbanFormat.js';
import { formatLeo } from './leoOutlineFormat.js';
import { formatTodoTxt } from './todoTxtFormat.js';
import { formatTaskwarrior } from './taskwarriorFormat.js';
import { formatFocalboard } from './focalboardFormat.js';
import { formatTodoistCsv } from './todoistCsvFormat.js';
import { formatPlannerRows } from './plannerFormat.js';
import { formatMeisterTaskCsv } from './meistertaskCsvFormat.js';
import { formatObsidianKanban } from './obsidianKanbanFormat.js';
import { formatLinearCsv } from './linearCsvFormat.js';
import { formatTickTickCsv } from './ticktickCsvFormat.js';
import { formatClickUpCsv } from './clickupCsvFormat.js';
import { formatNullboard } from './nullboardFormat.js';
import { formatKanri } from './kanriFormat.js';
import { formatPivotalCsv } from './pivotalCsvFormat.js';
import { formatRedmineCsv } from './redmineCsvFormat.js';
import { formatTasksOrgBackup } from './tasksorgFormat.js';
import { formatMondaySheets } from './mondayFormat.js';
import { formatBusinessmapSheets } from './businessmapFormat.js';
import { formatSuperProductivity } from './superProductivityFormat.js';
import { formatTaiga } from './taigaFormat.js';
import { formatVikunja } from './vikunjaFormat.js';
import { formatFizzy } from './fizzyFormat.js';
import { formatAzureDevOpsCsv } from './azureDevOpsCsvFormat.js';
import { formatMsListsCsv } from './msListsCsvFormat.js';
import { formatMsProjectXml } from './msProjectXmlFormat.js';
import { formatJiraHtml, formatJiraIssueXml, formatJiraRss } from './jiraXmlExport.js';
import { formatJiraCsv } from './jiraCsvExport.js';
import { formatOutlookEml } from './outlookMsgFormat.js';
import { formatOnenote } from './onenoteApiFormat.js';
import { SANDSTORM_APPS, formatSandstormGrain } from './sandstorm/grainApps.js';
import { formatWrikeRows } from './wrikeFormat.js';
import { formatWrikeWorkflow } from './wrikeWorkflow.js';
import { formatTeamworkSheet } from './teamworkFormat.js';
import { formatQuireCsv } from './quireCsvFormat.js';
import { formatNotionCsv } from './notionFormat.js';
import { formatOpml } from './opmlOutlineFormat.js';
import { formatMbox } from './mailFormat.js';
import { formatEnex } from './enexFormat.js';
import { formatWxr, formatWordPressJson, formatGhost, formatBlogger, markdownSiteFiles, htmlSiteFiles } from './websiteFormat.js';
import { formatMattermostBulk, formatRocketChat, formatTeams } from './chatExportFormats.js';
import { jiraChoiceSchema, validJiraSourceFieldName } from './jiraCustomFieldTypes.js';
import { formatOrgMode } from './orgModeFormat.js';

function portableFieldMetadata({ scoped, portableFieldDefinitions }) {
  const definitions = scoped ? portableFieldDefinitions?.flatMap(field => {
    const { name, type, currencyCode, stringtemplateFormat, stringtemplateSeparator, jiraSourceFieldName } = field;
    if (jiraChoiceSchema(field.jiraFieldType, type)) {
      return [{ name, type, jiraFieldType: field.jiraFieldType,
        ...(validJiraSourceFieldName(jiraSourceFieldName) ? { jiraSourceFieldName } : {}) }];
    }
    if (validJiraSourceFieldName(jiraSourceFieldName)) return [{ name, type, jiraSourceFieldName }];
    if (!SCOPED_PORTABLE_CUSTOM_FIELD_TYPES.includes(type)) return [];
    return [{ name, type, ...(type === 'currency' ? { currencyCode } : { stringtemplateFormat, stringtemplateSeparator }) }];
  })
    : portableFieldDefinitions;
  return definitions?.length ? { wekanCustomFieldDefinitions: definitions } : {};
}

// A WeKan list maps to a "closed" issue state when its name looks terminal.
function isClosed(listTitle) {
  return /done|closed|complete|archiv|finished/i.test(listTitle || '');
}

const has = value => value !== undefined && value !== null && value !== '';
const list = value => (Array.isArray(value) ? value : []);
const checklistItems = item => list(item.checklists).flatMap(c => list(c.items));

// The comments go along as comments_data, the embedded comments the issues
// parser reads (models/lib/externalParsers.js issueComments) - the shape
// `gh issue view --json comments` and similar clients write.
const githubLike = ({ items }) =>
  items.map(i => ({
    title: i.title,
    body: i.description,
    state: isClosed(i.listTitle) ? 'closed' : 'open',
    labels: i.labels.map(name => ({ name })),
    due_date: i.dueAt,
    // What parseGithub / parseGitea read back: who it is for and who asked,
    // when it was made and closed, and Gitea's time estimate in seconds.
    ...(has(i.owner) ? { assignee: { login: i.owner }, assignees: [i.owner, ...list(i.assignees)].filter(has).map(login => ({ login })) } : {}),
    ...(has(i.creator) ? { user: { login: i.creator } } : {}),
    ...(has(i.createdAt) ? { created_at: i.createdAt } : {}),
    ...(isClosed(i.listTitle) && has(i.endAt) ? { closed_at: i.endAt } : {}),
    ...(Number((i.customFields || {})['Time estimate (hours)']) > 0 ? { time_estimate: Math.round(Number(i.customFields['Time estimate (hours)']) * 3600) } : {}),
    ...(list(i.comments).some(c => c && has(c.text)) ? { comments_data: list(i.comments).filter(c => c && has(c.text)).map(c => ({
      body: String(c.text), ...(has(c.author) ? { user: { login: c.author } } : {}), ...(has(c.date) ? { created_at: c.date } : {}) })) } : {}),
  }));

// OpenProject reads ids from HAL hrefs ending in a number.
const numericIds = items => new Map(items.map((item, index) => [item.cardId, index + 1]));

// Sprints and releases, for the formats with a place for them (GitLab
// iterations and milestones, OpenProject sprints and versions), numbered as
// those APIs number theirs. What the importer reads back is
// models/lib/externalScrumPlanning.js. A cancelled sprint or release has no
// equivalent in either and is left out, with its cards unassigned.
function openProjectTimeEntries(item) {
  const entries = list(item.timeEntries).filter(entry => entry && typeof entry.date === 'string' &&
    /^\d{4}-\d{2}-\d{2}$/.test(entry.date) && Number.isFinite(entry.hours) && entry.hours > 0 && entry.hours <= 1000);
  // OpenProject worklogs are positive. When a negative adjustment makes their
  // sum exceed the card total, preserve the total without those worklogs.
  const sum = entries.reduce((total, entry) => total + Math.round(entry.hours * 10000), 0);
  if (sum > Math.round((Number(item.spentTime) || 0) * 10000)) return [];
  return entries.map(entry => ({
    _type: 'TimeEntry',
    hours: `PT${entry.hours}H`,
    spentOn: entry.date,
    ...(entry.note ? { comment: { raw: entry.note } } : {}),
    ...(entry.author ? { _links: { user: { title: entry.author } } } : {}),
  }));
}

function portableBoardAppearance(collected) {
  if (collected.scoped) return {};
  const board = collected.board;
  return {
    ...(collected.portableAnnouncement ? { wekanAnnouncement: collected.portableAnnouncement } : {}),
    ...(board?.color ? { wekanBoardTheme: { color: board.color,
      ...(board.customThemeColors?.length ? { customColors: board.customThemeColors } : {}),
    } } : {}),
  };
}

function portableBoardFlow(collected) {
  if (collected.scoped) return {};
  const lists = list(collected.lists);
  const commitmentId = collected.board?.commitmentListId;
  const title = commitmentId ? lists.find(item => item._id === commitmentId)?.title : undefined;
  const personWipLimit = collected.board?.personWipLimit;
  return {
    ...(title && lists.filter(item => item.title === title).length === 1 ? { wekanCommitmentList: title } : {}),
    ...(isPersonWipLimit(personWipLimit) ? { wekanPersonWipLimit: personWipLimit } : {}),
  };
}

function portableContainerSettings(lists, swimlanes) {
  const listColors = lists.flatMap(({ title, color, cardsUseListColor }) => color || typeof cardsUseListColor === 'boolean'
    ? [{ title, ...(color ? { color } : {}), ...(typeof cardsUseListColor === 'boolean' ? { cardsUseListColor } : {}) }] : []);
  const swimlaneColors = swimlanes.filter(lane => lane.color).map(({ title, color }) => ({ title, color }));
  const listLimits = lists.flatMap(({ title, wipLimit }) =>
    Number.isSafeInteger(wipLimit?.value) && wipLimit.value > 0
      ? [{ title, value: wipLimit.value, enabled: wipLimit.enabled === true, soft: wipLimit.soft === true }] : []);
  const listFlow = lists.flatMap(({ title, policy, split }) => has(policy) || typeof split === 'boolean'
      ? [{ title, ...(has(policy) ? { policy } : {}), ...(typeof split === 'boolean' ? { split } : {}) }] : []);
  return {
    ...(listColors.length ? { wekanListColors: listColors } : {}),
    ...(listLimits.length ? { wekanListLimits: listLimits } : {}),
    ...(listFlow.length ? { wekanListFlow: listFlow } : {}),
    ...(swimlaneColors.length ? { wekanSwimlaneColors: swimlaneColors } : {}),
  };
}

function openProjectLabelLinks(item) {
  const links = {};
  for (const { remote, prefix, single, legacy } of OPENPROJECT_LABEL_COLLECTIONS) {
    const titles = new Set(list(item.labels).filter(label => typeof label === 'string' && label.startsWith(prefix))
      .map(label => label.slice(prefix.length).trim()).filter(Boolean));
    if (single && titles.size === 1) links[remote] = { title: titles.values().next().value };
    else if (!single && titles.size) {
      links[remote] = [...titles].map(title => ({ title }));
      if (legacy && titles.size === 1) links[legacy] = links[remote][0];
    }
  }
  return links;
}

function threadedComments(comments, formatComment) {
  const rows = list(comments);
  const ids = new Map(rows.filter(comment => comment.id).map((comment, index) => [comment.id, String(index + 1)]));
  const result = rows.map(comment => {
    const id = ids.get(comment.id);
    const parent = ids.get(comment.parentId);
    return {
      ...formatComment(comment),
      ...(id ? { wekanCommentId: id } : {}),
      ...(parent && parent !== id ? { wekanParentId: parent } : {}),
      ...(list(comment.reactions).length ? { wekanReactions: comment.reactions } : {}),
    };
  });
  // Thread import resolves a reply against comments already seen.
  return [...result.filter(comment => !comment.wekanParentId), ...result.filter(comment => comment.wekanParentId)];
}

function jiraComment(comment) {
  return {
    body: comment.text,
    ...(comment.author ? { author: { name: comment.author } } : {}),
    ...(comment.date ? { created: comment.date } : {}),
  };
}

function jiraWorklogs(item) {
  const rows = list(item.timeEntries)
    .filter(entry => entry && isCalendarDate(entry.date) && Number.isFinite(entry.hours) && entry.hours > 0 && entry.hours <= 1000)
    .map(entry => ({
      started: jiraWorklogStarted(entry),
      timeSpentSeconds: Math.round(entry.hours * 3600),
      ...(entry.author ? { author: { name: entry.author } } : {}),
      ...(entry.note ? { comment: entry.note } : {}),
    }))
    .filter(row => row.timeSpentSeconds > 0);
  const totalSeconds = item.timetracking?.timeSpentSeconds;
  // Jira has no negative worklogs. Keep any net adjustment in time tracking.
  if (!rows.length || rows.reduce((sum, row) => sum + row.timeSpentSeconds, 0) > (totalSeconds ?? 0)) return undefined;
  return { startAt: 0, total: rows.length, maxResults: rows.length, worklogs: rows };
}

export function openProjectActivity(comment) {
  const original = typeof comment.text === 'string' ? comment.text : '';
  const journal = comment.openProjectJournal;
  if (journal?.details?.length) {
    const raw = journal.comment || '';
    // Keep an independently edited local note intact.
    if (matchesOpenProjectJournalText(original, journal)) {
      const id = Number(journal.id);
      return {
        _type: raw ? 'Activity::Comment' : 'Activity',
        ...(Number.isSafeInteger(id) && id > 0 ? { id } : {}),
        comment: { raw }, createdAt: comment.date,
        _links: { user: { title: comment.includeJournalAuthor === false ? undefined : journal.author || comment.author } },
        details: journal.details.map(detail => ({ format: 'custom', raw: detail })),
      };
    }
  }
  const lengths = list(comment.openProjectActivityDetailLengths);
  const heading = OPENPROJECT_ACTIVITY_HEADING;
  const details = [];
  let body = original;
  if (lengths.length && lengths.every(length => Number.isSafeInteger(length) && length > 0)) {
    const suffixLength = heading.length + lengths.reduce((sum, length) => sum + 2 + length, 0);
    const start = original.length - suffixLength;
    const prefix = original.slice(0, start);
    if (start >= 0 && (!prefix || prefix.endsWith('\n\n') || prefix.endsWith(': ')) &&
        original.startsWith(heading, start)) {
      let cursor = start + heading.length;
      for (const length of lengths) {
        if (!original.startsWith('\n\n', cursor)) break;
        cursor += 2;
        details.push({ format: 'custom', raw: original.slice(cursor, cursor + length) });
        cursor += length;
      }
      if (details.length === lengths.length) body = prefix.trimEnd();
      else details.length = 0;
    }
  }
  return {
    _type: details.length && !body ? 'Activity' : 'Activity::Comment',
    comment: { raw: body }, createdAt: comment.date,
    _links: { user: { title: comment.author } },
    ...(details.length ? { details } : {}),
  };
}

function openProjectRelations(items, ids) {
  const rows = new Map();
  const seen = new Set();
  const types = new Map([
    ['blocks', 'blocks'], ['is-blocked-by', 'blocked'], ['duplicates', 'duplicates'],
    ['is-duplicated-by', 'duplicated'], ['related-to', 'relates'],
  ]);
  for (const item of items) {
    const from = ids.get(item.cardId);
    for (const dependency of list(item.dependencies)) {
      const to = ids.get(dependency?.cardId);
      const type = types.get(dependency?.type);
      if (!type || !to || from === to) continue;
      let identity = [type, from, to];
      if (type === 'blocked') identity = ['blocks', to, from];
      if (type === 'duplicated') identity = ['duplicates', to, from];
      if (type === 'relates') identity = [type, Math.min(from, to), Math.max(from, to)];
      const key = JSON.stringify(identity);
      if (seen.has(key)) continue;
      seen.add(key);
      if (!rows.has(item.cardId)) rows.set(item.cardId, []);
      rows.get(item.cardId).push({
        _type: 'Relation', type,
        _links: { from: { href: `/api/v3/work_packages/${from}` }, to: { href: `/api/v3/work_packages/${to}` } },
      });
    }
  }
  return rows;
}

const day = value => (value ? new Date(value).toISOString().slice(0, 10) : undefined);
function planningIndex({ scrumSprints, scrumReleases }) {
  const numbered = rows => new Map(list(rows).filter(row => row && row.state !== 'cancelled')
    .map((row, index) => [row._id, { ...row, number: index + 1 }]));
  return { sprints: numbered(scrumSprints), releases: numbered(scrumReleases) };
}
const GITLAB_ITERATION_STATE = { planned: 1, active: 2, closed: 3 };
const OPENPROJECT_SPRINT_STATUS = { planned: 'in_planning', active: 'active', closed: 'completed' };
const OPENPROJECT_SPRINT_TITLE = { planned: 'In planning', active: 'Active', closed: 'Completed' };
const sprintOf = (planning, item) => (item.scrum && planning.sprints.get(item.scrum.sprintId)) || null;
const itemReleaseIds = item => item.scrum?.releaseIds ?? (item.scrum?.firstReleaseId ? [item.scrum.firstReleaseId] : []);
const releaseOf = (planning, item) => planning.releases.get(itemReleaseIds(item)[0]) || null;
// Backlog rank as OpenProject's integer position: 1..n in rank order.
function positions(items) {
  const ranked = items.filter(i => i.scrum && typeof i.scrum.backlogRank === 'number')
    .sort((a, b) => a.scrum.backlogRank - b.scrum.backlogRank);
  return new Map(ranked.map((item, index) => [item.cardId, index + 1]));
}

// Kanboard task links, as getAllTaskLinks returns them for each task: `task_id`
// is the OTHER task and `label` the link type read from this task. Kanboard
// keeps every link from both ends, so each parent card and each dependency is
// written twice, the second time with the opposite label; the importer
// (parseKanboard) folds the two back into one. A link to a card that is not in
// the export has no task to point at and is left out.
const KANBOARD_LINK_LABEL = {
  'related-to': 'relates to', blocks: 'blocks', 'is-blocked-by': 'is blocked by',
  duplicates: 'duplicates', 'is-duplicated-by': 'is duplicated by',
  fixes: 'fixes', 'is-fixed-by': 'is fixed by',
};
const KANBOARD_OPPOSITE_LABEL = {
  'relates to': 'relates to', blocks: 'is blocked by', 'is blocked by': 'blocks',
  duplicates: 'is duplicated by', 'is duplicated by': 'duplicates',
  fixes: 'is fixed by', 'is fixed by': 'fixes',
  'is a child of': 'is a parent of', 'is a parent of': 'is a child of',
};
function kanboardTaskLinks(items) {
  const number = new Map(items.map((item, index) => [item.cardId, index + 1]));
  const links = items.map(() => []);
  const written = new Set();
  let id = 0;
  const add = (from, to, label) => {
    const key = `${from}>${to}:${label}`;
    if (from === to || written.has(key)) return;
    written.add(key);
    written.add(`${to}>${from}:${KANBOARD_OPPOSITE_LABEL[label]}`);
    links[from - 1].push({ id: id += 1, task_id: to, label });
    links[to - 1].push({ id: id += 1, task_id: from, label: KANBOARD_OPPOSITE_LABEL[label] });
  };
  items.forEach((item, index) => {
    const self = index + 1;
    const parent = number.get(item.parentCardId);
    if (parent) add(self, parent, 'is a child of');
    list(item.dependencies).forEach(dep => {
      const other = dep && number.get(dep.cardId);
      if (other) add(self, other, KANBOARD_LINK_LABEL[dep.type] || 'relates to');
    });
  });
  return links;
}

// An attachment's file name in a Trello .zip, the same in board.json and in
// the archive: no path separators, never empty.
export const trelloZipFileName = att => String((att && att.name) || (att && att.id) || 'file').replace(/[\\/\0]/g, '_').slice(0, 200) || 'file';

function trelloDocument(collected, { withAttachments = false } = {}) {
  const { board, lists } = collected;
  const { items, all, offset } = pagingOf(collected);
  // The board's people - card owners, assignees, comment authors - over the
  // whole board, as Trello members named by username; the import maps them
  // to users by username (client/components/import/trelloMembersMapper.js).
  const peopleOf = i => [i.owner, ...list(i.assignees)].filter(has).map(String);
  const people = [...new Set(all.flatMap(i => [...peopleOf(i),
    ...list(i.comments).map(c => c && c.author).filter(has).map(String)]))];
  // Custom fields: one Trello field per name the board's cards use, its type
  // what every value of it is (checkbox, number, date, else text), and each
  // card's values as Trello's customFieldItems (models/trelloCreator.js).
  const fieldNames = [...new Set(all.flatMap(i => Object.keys(i.customFields || {})))];
  const ISO_DAY = /^\d{4}-\d{2}-\d{2}(T|$)/;
  const typeOf = name => {
    const values = all.map(i => (i.customFields || {})[name]).filter(has);
    if (values.length && values.every(v => typeof v === 'boolean')) return 'checkbox';
    // Exact decimal amounts can be stored as text. Only interpret strings
    // as numbers when the field definition identifies them as numeric.
    if (values.length && all.every(item => {
      const value = item.customFields?.[name];
      return !has(value) || Number.isFinite(value) ||
        (item.customFieldTypes?.[name] === 'number' && fieldDecimal(value) !== null);
    })) return 'number';
    if (values.length && values.every(v => typeof v === 'string' && ISO_DAY.test(v) && !Number.isNaN(Date.parse(v)))) return 'date';
    return 'text';
  };
  const fields = fieldNames.map((name, n) => ({ id: `${board._id || 'board'}-field-${n + 1}`, name, type: typeOf(name) }));
  const valueOf = (field, raw) => {
    if (field.type === 'checkbox') return { checked: raw ? 'true' : 'false' };
    if (field.type === 'number') return { number: fieldDecimal(raw).toFixed() };
    if (field.type === 'date') return { date: new Date(raw).toISOString() };
    return { text: Array.isArray(raw) ? raw.join(', ') : String(raw) };
  };
  // What models/trelloCreator.js checks every card for: an ISO date of its
  // last activity and a position - without them a Trello export did not
  // import into WeKan at all.
  const isoOf = value => {
    const date = value ? new Date(value) : null;
    return date && !Number.isNaN(date.getTime()) ? date.toISOString() : new Date(0).toISOString();
  };
  const checklistsOf = i => list(i.checklists).map((c, n) => ({
    id: `${i.cardId}-checklist-${n + 1}`,
    idBoard: String(board._id || ''),
    idCard: String(i.cardId),
    name: String(c.title || 'Checklist'),
    pos: n + 1,
    checkItems: list(c.items).map((x, m) => ({
      id: `${i.cardId}-checklist-${n + 1}-item-${m + 1}`,
      name: String(x.title || ''),
      state: x.done ? 'complete' : 'incomplete',
      pos: m + 1,
    })),
  }));
  return {
    name: board.title,
    prefs: { background: 'blue', permissionLevel: 'private' },
    members: people.map(username => ({ id: username, username, fullName: username })),
    customFields: fields.map((field, n) => ({ id: field.id, idModel: String(board._id || ''), modelType: 'board',
      name: field.name, type: field.type, pos: n + 1, display: { cardFront: true } })),
    labels: (board.labels || []).map(l => ({ id: l._id, name: String(l.name || ''), color: l.color })),
    // Archived lists and cards are Trello's closed ones (the Trello
    // export collects them; models/trelloCreator.js reads closed back).
    lists: lists.map((l, n) => ({ id: l._id, name: l.title, closed: Boolean(l.archived), pos: n + 1 })),
    cards: items.map((i, n) => ({
      id: i.cardId,
      name: i.title,
      desc: String(i.description || ''),
      pos: offset + n + 1,
      dateLastActivity: isoOf(i.modifiedAt || i.createdAt),
      idList: i.listId,
      due: i.dueAt || null,
      ...(has(i.startAt) ? { start: i.startAt } : {}),
      dueComplete: Boolean(i.dueComplete),
      closed: Boolean(i.archived),
      idLabels: list(i.labelIds),
      idMembers: [...new Set(peopleOf(i))],
      idChecklists: checklistsOf(i).map(c => c.id),
      // The Trello .zip: each attachment named as its file in the archive
      // (attachments/<id>_<name>), which the Trello .zip import matches by
      // fileName (server/routes/importTrelloZip.js).
      ...(withAttachments ? { attachments: list(i.attachments).map(att => ({ id: att.id, name: trelloZipFileName(att),
        fileName: trelloZipFileName(att), bytes: att.size || 0, mimeType: att.type || '', isUpload: true })) } : {}),
      customFieldItems: fields.filter(field => has((i.customFields || {})[field.name])).map(field => ({
        id: `${i.cardId}-${field.id}`, idCustomField: field.id, idModel: i.cardId, modelType: 'card',
        value: valueOf(field, i.customFields[field.name]) })),
    })),
    checklists: items.flatMap(checklistsOf),
    actions: items.flatMap(i => list(i.comments).filter(c => c && has(c.text)).map((c, n) => ({
      id: `${i.cardId}-comment-${n + 1}`,
      type: 'commentCard',
      date: isoOf(c.date || i.createdAt),
      idMemberCreator: c.author || null,
      memberCreator: c.author ? { username: c.author, fullName: c.author } : null,
      data: { text: String(c.text), card: { id: i.cardId, name: i.title }, board: { id: String(board._id || '') } },
    }))),
  };
}

export const formatters = {
  // NextCloud Deck: board with stacks, each stack carrying its cards.
  // A card is in the stack of its own list (by id; by title when either has
  // none), so two lists of one name do not each carry the other's cards.
  deck: ({ board, lists, items }) => ({
    title: board.title,
    stacks: lists.map(l => ({
      title: l.title,
      cards: items
        .filter(i => (l._id && i.listId ? i.listId === l._id : i.listTitle === l.title))
        .map(i => ({
          title: i.title,
          description: i.description,
          duedate: i.dueAt,
          ...(Object.keys(i.timetracking || {}).length ? { timetracking: i.timetracking } : {}),
          labels: i.labels.map(name => ({ title: name })),
          ...(has(i.createdAt) ? { createdAt: i.createdAt } : {}),
          // Deck's done: the end date, or done without one when the due
          // date is ticked done (the import reads both).
          ...(has(i.endAt) ? { done: i.endAt } : i.dueComplete ? { done: true } : {}),
          ...(has(i.owner) || list(i.assignees).length
            ? { assignedUsers: [i.owner, ...list(i.assignees)].filter(has).map(uid => ({ participant: { uid } })) } : {}),
          ...(has(i.creator) ? { owner: { uid: i.creator } } : {}),
          ...(list(i.comments).length ? { comments: i.comments.map(c => ({
            message: c.text, actorId: c.author, creationDateTime: c.date })) } : {}),
        })),
    })),
  }),
  // Kanboard: columns, swimlanes and tasks, the shape the Kanboard importer reads.
  // Tasks are numbered 1..n; parent cards and dependencies become task links.
  kanboard: collected => {
    const { board, lists, swimlanes, projectDescription } = collected;
    const { items, all, offset } = pagingOf(collected);
    const links = kanboardTaskLinks(all);
    return {
      board: { name: board.title, ...(projectDescription ? { description: projectDescription } : {}) },
      columns: lists.map(l => ({ title: l.title,
        ...(l.policy ? { description: l.policy } : {}),
        ...(l.wipLimit?.enabled && !l.wipLimit.soft && Number.isSafeInteger(l.wipLimit.value) && l.wipLimit.value > 0
          ? { task_limit: l.wipLimit.value } : {}),
      })),
      swimlanes: swimlanes.map(s => ({ name: s.title })),
      tasks: items.map((i, index) => ({
        id: offset + index + 1,
        ...kanboardExtraFields(i),
        ...(i.attachmentRefs?.length ? { wekanAttachments: i.attachmentRefs } : {}),
        title: i.title,
        description: i.description,
        column_name: i.listTitle,
        swimlane_name: i.swimlaneTitle,
        date_due: i.dueAt,
        ...(has(i.startAt) ? { date_started: i.startAt } : {}),
        ...(has(i.endAt) ? { date_completed: i.endAt } : {}),
        ...(has(i.createdAt) ? { date_creation: i.createdAt } : {}),
        ...(has(i.owner) ? { owner_username: i.owner } : {}),
        ...(has(i.creator) ? { creator_username: i.creator } : {}),
        tags: i.labels,
        ...(checklistItems(i).length ? { subtasks: checklistItems(i).map(x => ({ title: x.title, status: x.done ? 2 : 0 })) } : {}),
        ...(list(i.comments).length ? { comments: i.comments.map(c => ({
          comment: c.text, username: c.author, date_creation: c.date })) } : {}),
        ...(links[offset + index].length ? { links: links[offset + index] } : {}),
        // What parseKanboard reads back: spent time, recurrence, and the
        // estimate, score and reference custom fields.
        ...(Number(i.spentTime) > 0 ? { time_spent: Number(i.spentTime) } : {}),
        ...(kanboardColorId(i.color) ? { color_id: kanboardColorId(i.color) } : {}),
        ...(kanboardRecurrenceOf(i.recurrence) && !has(i.endAt) ? { recurrence_status: 1, recurrence_trigger: 0,
          recurrence_factor: kanboardRecurrenceOf(i.recurrence)[0], recurrence_timeframe: kanboardRecurrenceOf(i.recurrence)[1] } : {}),
        ...(Number((i.customFields || {})[KANBOARD_ESTIMATE_FIELD]) > 0 ? { time_estimated: Number(i.customFields[KANBOARD_ESTIMATE_FIELD]) } : {}),
        ...(Number((i.customFields || {}).Score) > 0 ? { score: Number(i.customFields.Score) } : {}),
        ...(has((i.customFields || {}).Reference) ? { reference: String(i.customFields.Reference) } : {}),
      })),
    };
  },
  // OpenProject: a work-packages collection with HAL links.
  // A page of the board, or all of it (models/lib/exportPaging.js): the
  // numbers, ranks and custom field columns are counted over the whole board.
  openproject: collected => {
    const { items, all } = pagingOf(collected);
    const ids = numericIds(all);
    const relations = openProjectRelations(all, ids);
    const planning = planningIndex(collected);
    const ranks = positions(all);
    const boardLabelsById = new Map(list(collected.board?.labels).map(label => [label._id, label]));
    const lists = collected.scoped ? [collected.scopedList].filter(Boolean) : list(collected.lists);
    const swimlanes = collected.scoped ? [collected.scopedSwimlane].filter(Boolean) : list(collected.swimlanes);
    if (collected.scoped) {
      const sprintIds = new Set(all.map(item => item.scrum?.sprintId).filter(Boolean));
      const releaseIds = new Set(all.flatMap(itemReleaseIds));
      for (const id of planning.sprints.keys()) if (!sprintIds.has(id)) planning.sprints.delete(id);
      for (const id of planning.releases.keys()) if (!releaseIds.has(id)) planning.releases.delete(id);
    }
    const versions = [...planning.releases.values()].map(release => {
      const source = release.provenance?.system === 'openproject' ? release.provenance : {};
      const status = release.state === 'released' ? 'closed' : (source.openProjectVersionLocked ? 'locked' : 'open');
      return { _type: 'Version', id: release.number, name: release.name, status,
        ...(has(release.notes) ? { description: { raw: release.notes } } : {}),
        ...(release.plannedStart ? { startDate: day(release.plannedStart) } : {}),
        ...(release.plannedEnd ? { endDate: day(release.plannedEnd) } : {}),
        ...(source.openProjectVersionSharing ? { sharing: source.openProjectVersionSharing } : {}),
      };
    });
    const sprints = [...planning.sprints.values()].map(sp => ({ _type: 'Sprint', id: sp.number, name: sp.name,
      ...(has(sp.goal) ? { description: { raw: sp.goal } } : {}),
      ...(sp.plannedStart ? { startDate: day(sp.plannedStart) } : {}), ...(sp.plannedEnd ? { finishDate: day(sp.plannedEnd) } : {}),
      _links: { self: { href: `/api/v3/sprints/${sp.number}`, title: sp.name },
        status: { href: `urn:openproject-org:api:v3:sprints:status:${OPENPROJECT_SPRINT_STATUS[sp.state] || 'in_planning'}`,
          title: OPENPROJECT_SPRINT_TITLE[sp.state] || 'In planning' } } }));
    const workFieldsByName = new Map(OPENPROJECT_WORK_FIELDS.map(field => [field.name, field]));
    workFieldsByName.set(STORY_POINTS_FIELD, { remote: 'storyPoints', unit: 'integer', nullable: true });
    const workFieldOf = (item, name, value) => {
      const field = workFieldsByName.get(name);
      const type = item.customFieldTypes?.[name];
      if (!field) return null;
      if (field.nullable && value === null && (!type || type === 'number')) return field;
      return !type && validOpenProjectWorkValue(value, field.duration, field.unit) ? field : null;
    };
    const textFieldsByName = new Map(Object.entries(OPENPROJECT_TEXT_FIELDS)
      .map(([remote, { name, valid }]) => [name, { remote, valid }]));
    const clearableTextFields = new Set([...OPENPROJECT_CLEARABLE_JSON_FIELDS, 'duration', 'reporter', ...Object.keys(OPENPROJECT_PEOPLE_FIELDS)]);
    const workPackageTextField = (item, name, value) => {
      const field = textFieldsByName.get(name);
      const type = item.customFieldTypes?.[name];
      if (!field || (type && !(field.remote === 'duration' && type === 'openProjectDuration'))) return undefined;
      return field.valid(value) || (value === null && clearableTextFields.has(field.remote)) ? field.remote : undefined;
    };
    const flagNames = new Map(Object.entries(OPENPROJECT_BOOLEAN_FIELDS).map(([remote, name]) => [name, remote]));
    const flagOf = (item, name, value) => !item.customFieldTypes?.[name] && typeof value === 'boolean'
      ? flagNames.get(name) : undefined;
    const dateNames = new Map(Object.entries(OPENPROJECT_DERIVED_DATES).map(([remote, name]) => [name, remote]));
    const derivedDateOf = (item, name, value) => {
      const remote = dateNames.get(name);
      const type = item.customFieldTypes?.[name];
      if (!remote || !['date', 'openProjectDerivedDate'].includes(type)) return null;
      if (value === null && type === 'openProjectDerivedDate') return remote;
      if (!value) return null;
      const timestamp = new Date(value).getTime();
      if (!Number.isFinite(timestamp) || timestamp % 86400000 !== 0) return null;
      return remote;
    };
    const isSourcePosition = (item, name, value) =>
      name === OPENPROJECT_BACKLOG_POSITION_FIELD && (!item.customFieldTypes?.[name] || item.customFieldTypes[name] === 'number') &&
      (value === null || validOpenProjectBacklogPosition(value));
    const isMilestoneMarker = (item, name, value) =>
      name === OPENPROJECT_MILESTONE_FIELD && !item.customFieldTypes?.[name] && value === true;
    const fieldNames = [...new Set(all.flatMap(item => Object.entries(item.customFields || {})
      .filter(([name, value]) => !workFieldOf(item, name, value) && !workPackageTextField(item, name, value) && !derivedDateOf(item, name, value) && !flagOf(item, name, value) && !isMilestoneMarker(item, name, value) && !isSourcePosition(item, name, value))
      .map(([name]) => name)))];
    const choiceCatalogs = collected.openProjectChoiceCatalogs || [];
    for (const { name } of choiceCatalogs) if (!fieldNames.includes(name)) fieldNames.push(name);
    const commentKeys = new Map(all.flatMap(item => Object.entries(item.openProjectCommentKeys || {})));
    const pairNames = new Map(all.flatMap(item => Object.entries(item.openProjectPairNames || {})));
    const fieldKeys = new Map();
    const pairs = new Map();
    const usedKeys = new Set();
    let nextFieldId = 1;
    for (const name of fieldNames) {
      const match = /^custom(Field|Comment)([1-9]\d{0,15})$/.exec(commentKeys.get(name));
      const sourceId = match?.[2];
      const id = pairs.get(sourceId) || nextFieldId++;
      if (sourceId) pairs.set(sourceId, id);
      let key = `custom${match?.[1] || 'Field'}${id}`;
      if (usedKeys.has(key)) key = `customField${nextFieldId++}`;
      usedKeys.add(key);
      fieldKeys.set(name, key);
    }
    const fieldTypes = new Map(all.flatMap(item => Object.entries(item.customFieldTypes || {})));
    for (const { name, type } of choiceCatalogs) if (!fieldTypes.has(name)) fieldTypes.set(name, type);
    const schemaTypes = new Map([['stringtemplate', 'WeKan::StringTemplate'], ['date', 'DateTime'], ['DateTime', 'DateTime'], ['openProjectDate', 'Date'], ['dropdown', 'CustomOption'], ['dropdownMultiSelect', '[]CustomOption'], ['openProjectFormattable', 'Formattable'], ['openProjectLink', 'Link'],
      ['openProjectDerivedDate', 'Date'], ['Integer', 'Integer'], ['Float', 'Float'], ['Boolean', 'Boolean'], ['String', 'String']]);
    const linkedTypesByField = new Map();
    const hierarchyItems = new Map();
    const noteLinkType = (name, type) => {
      if (!type) return;
      if (!linkedTypesByField.has(name)) linkedTypesByField.set(name, new Set());
      linkedTypesByField.get(name).add(type);
    };
    for (const { name, type, jiraFieldType } of collected.portableFieldDefinitions || []) {
      noteLinkType(name, jiraChoiceSchema(jiraFieldType, type));
    }
    for (const item of all) {
      for (const name of item.openProjectHiddenPrincipalFields || []) noteLinkType(name, 'User');
      for (const [name, resources] of Object.entries(item.openProjectEmptyChoiceResources || {})) {
        for (const resource of resources) noteLinkType(name, OPENPROJECT_CHOICE_TYPES_BY_RESOURCE[resource]);
      }
      for (const [name, links] of Object.entries(item.openProjectChoiceLinks || {})) {
        for (const { href, title, weight, parent, label, short } of links) {
          if (href) noteLinkType(name, OPENPROJECT_CHOICE_TYPES_BY_RESOURCE[href.split('/')[3]]);
          const decimal = openProjectChoiceWeight(href, weight);
          const parentHref = openProjectChoiceParent(href, parent);
          const itemLabel = openProjectChoiceText(href, label);
          const shortCode = openProjectChoiceText(href, short);
          if (decimal !== undefined || weight === null || parentHref || itemLabel || shortCode) {
            const previous = hierarchyItems.get(href);
            hierarchyItems.set(href, { _type: 'HierarchyItem', label: itemLabel ?? previous?.label ?? title,
              short: shortCode ?? previous?.short ?? null,
              ...((decimal !== undefined || weight === null || previous?.weight !== undefined)
                ? { weight: weight === null ? null : decimal ?? previous?.weight } : {}),
              _links: { self: { href }, ...previous?._links, ...(parentHref ? { parent: { href: parentHref } } : {}) } });
          }
        }
      }
    }
    const customFieldCatalogs = Object.fromEntries(choiceCatalogs.map(({ name, choices }) => {
      const type = OPENPROJECT_CHOICE_TYPES_BY_RESOURCE[choices[0]?.href.split('/')[3]];
      noteLinkType(name, type);
      return [fieldKeys.get(name), choices.map(({ href, title, label, short, weight, parent }) => type === 'CustomField::Hierarchy::Item'
        ? { _type: 'HierarchyItem', label: label || title, short: short ?? null, ...(weight !== undefined ? { weight } : {}),
          _links: { self: { href, title }, ...(parent ? { parent: { href: parent } } : {}) } }
        : { _links: { self: { href, title } } })];
    }));
    const choiceLink = ({ title, href }) => ({ title, ...(href ? { href } : {}) });
    const namesByKey = new Map([...fieldKeys].map(([name, key]) => [key, name]));
    const schemas = Object.fromEntries(fieldNames.map(name => {
      const fieldType = fieldTypes.get(name);
      const candidates = linkedTypesByField.get(name);
      const linkType = candidates?.size === 1 ? [...candidates][0] : undefined;
      let type = schemaTypes.get(fieldType);
      if (linkType && fieldType === 'dropdown') type = linkType;
      if (linkType && fieldType === 'dropdownMultiSelect') type = `[]${linkType}`;
      const key = fieldKeys.get(name);
      const other = key.startsWith('customComment') ? key.replace('Comment', 'Field') : key.replace('Field', 'Comment');
      const shared = pairNames.get(name);
      const title = shared && pairNames.get(namesByKey.get(other)) === shared ? shared : name;
      return [key, { name: title, ...(type ? { type } : {}) }];
    }));
    return {
      ...(has(collected.board?.title) ? { _links: { self: { title: collected.board.title } } } : {}),
      ...(has(collected.projectDescription) ? { description: { raw: collected.projectDescription } } : {}),
      ...(lists.length ? { wekanLists: lists.map(list => list.title) } : {}),
      ...(!collected.scoped && collected.openProjectBoardLabels?.length
        ? { wekanBoardLabels: collected.openProjectBoardLabels } : {}),

      ...portableContainerSettings(lists, swimlanes),

      ...portableBoardAppearance(collected),
      ...(collected.portableDropdownCatalogs?.length ? { wekanDropdownCatalogs: collected.portableDropdownCatalogs } : {}),
      ...portableFieldMetadata(collected),
      ...portableBoardFlow(collected),
      ...(!collected.scoped || lists.length ? {
        ...(typeof collected.board?.allowsListPolicies === 'boolean' ? { wekanAllowsListPolicies: collected.board.allowsListPolicies } : {}),
        ...(typeof collected.board?.allowsSplitLists === 'boolean' ? { wekanAllowsSplitLists: collected.board.allowsSplitLists } : {}),
      } : {}),
      ...(swimlanes.length ? { wekanSwimlanes: swimlanes.map(lane => lane.title) } : {}),

      _embedded: {
        ...(fieldNames.length ? { schemas: [schemas] } : {}),
        ...(choiceCatalogs.length ? { customFieldCatalogs } : {}),
        ...(hierarchyItems.size ? { customFieldItems: [...hierarchyItems.values()] } : {}),
        ...(versions.length ? { versions } : {}),
        ...(sprints.length ? { sprints } : {}),
        elements: items.map(i => {
          const timeEntries = openProjectTimeEntries(i);
          const customValues = {};
          const customLinks = {};
          const workPackageFields = {};
          let revisions, fileLinkRecords, activityReactions, customActions;
          const repositoryRecords = {};
          for (const [name, value] of Object.entries(i.customFields || {})) {
            if (isMilestoneMarker(i, name, value) || isSourcePosition(i, name, value)) continue;
            const textField = workPackageTextField(i, name, value);
            if (textField) {
              const { sourceHrefProperty, linked } = OPENPROJECT_TEXT_FIELDS[textField];
              if (textField === 'revisionRecords') {
                revisions = readOpenProjectRevisionRecords(value);
              } else if (textField === 'customActionRecords') {
                customActions = readOpenProjectCustomActionRecords(value);
              } else if (textField === 'activityReactionRecords') {
                activityReactions = readOpenProjectActivityReactions(value);
              } else if (textField === 'fileLinkRecords') {
                fileLinkRecords = readOpenProjectFileLinks(value);
              } else if (Object.hasOwn(OPENPROJECT_REPOSITORY_FIELDS, textField)) {
                repositoryRecords[OPENPROJECT_REPOSITORY_FIELDS[textField].key] = readOpenProjectRepositoryRecords(value, textField);
              } else if (sourceHrefProperty) {
                // The exported custom fields use the generated schema, independent of the source reference.
                workPackageFields[sourceHrefProperty] = value;
              } else if (OPENPROJECT_LINK_COLLECTION_FIELDS.includes(textField)) {
                customLinks[textField] = readOpenProjectLinkCollection(value, textField);
              } else if (linked) {
                customLinks[textField] = value === null || Object.hasOwn(OPENPROJECT_PEOPLE_FIELDS, textField)
                  ? { href: value } : { title: value };
              }
              else workPackageFields[textField] = value;
              continue;
            }
            const workField = workFieldOf(i, name, value);
            if (workField) {
              workPackageFields[workField.remote] = workField.duration && value !== null ? `PT${Math.round(value * 3600)}S` : value;
              continue;
            }
            const derivedDate = derivedDateOf(i, name, value);
            if (derivedDate) {
              workPackageFields[derivedDate] = value === null ? null : day(value);
              continue;
            }
            const flag = flagOf(i, name, value);
            if (flag) {
              workPackageFields[flag] = value;
              continue;
            }
            const key = fieldKeys.get(name);
            const type = fieldTypes.get(name);
            if (type === 'dropdown') customLinks[key] = value === '' ? { href: null }
              : choiceLink(i.openProjectChoiceLinks?.[name]?.[0] || { title: value });
            else if (type === 'dropdownMultiSelect' && Array.isArray(value)) customLinks[key] = i.openProjectChoiceLinks?.[name]?.map(choiceLink) || value.map(title => ({ title }));
            else if (value === null) customValues[key] = null;
            else if (type === 'openProjectDate' || type === 'openProjectDerivedDate') {
              if (Number.isFinite(new Date(value).getTime())) customValues[key] = day(value);
            } else if (type === 'openProjectFormattable') customValues[key] = { raw: value };
            else customValues[key] = value;
          }
          const labelLinks = openProjectLabelLinks(i);
          const labelColors = list(i.labelIds).flatMap(id => {
            const label = boardLabelsById.get(id);
            return label?.name && label.color ? [{ name: label.name, color: label.color }] : [];
          });
          if (Object.hasOwn(customLinks, 'category')) delete labelLinks.categories;
          const sourceStatus = customLinks.status?.title;
          const backlogValue = i.customFields?.[OPENPROJECT_BACKLOG_POSITION_FIELD];
          const sourcePosition = isSourcePosition(i, OPENPROJECT_BACKLOG_POSITION_FIELD, backlogValue) ? backlogValue : undefined;
          const rank = ranks.get(i.cardId);
          const position = rank ?? sourcePosition;
          const localParent = ids.get(i.parentCardId);
          return {
            id: ids.get(i.cardId),
            subject: i.title,
            description: { raw: i.description },
            ...(isMilestoneMarker(i, OPENPROJECT_MILESTONE_FIELD, i.customFields?.[OPENPROJECT_MILESTONE_FIELD])
              ? { date: day(i.dueAt) ?? null } : { dueDate: i.dueAt }),
            ...(typeof i.dueComplete === 'boolean'
              ? { wekanDueComplete: i.dueComplete } : {}),
            ...(i.recurrence ? { wekanRecurrence: i.recurrence } : {}),
            ...(has(i.receivedAt) ? { wekanReceivedAt: i.receivedAt } : {}),
            ...(has(i.endAt) ? { wekanEndAt: i.endAt } : {}),
            ...(has(i.reminderAt) ? { wekanReminderAt: i.reminderAt } : {}),
            ...(i.color ? { wekanCardColor: i.color } : {}),
            ...(list(i.labels).length ? { wekanLabels: [...new Set(i.labels)] } : {}),
            ...(labelColors.length ? { wekanLabelColors: labelColors } : {}),
            ...(list(i.checklists).length ? { wekanChecklists: i.checklists } : {}),
            ...(i.attachmentRefs?.length ? { wekanAttachments: i.attachmentRefs } : {}),
            ...(i.cardKind ? { wekanCardKind: i.cardKind } : {}),
            ...(i.splitDone === true ? { wekanSplitDone: true } : {}),
            ...(i.blocked === true ? { wekanBlocked: true,
              ...(i.blockedReason ? { wekanBlockedReason: i.blockedReason } : {}),
            } : {}),
            ...(has(i.swimlaneTitle) ? { wekanSwimlane: i.swimlaneTitle } : {}),
            ...(has(i.startAt) ? { startDate: i.startAt } : {}),
            ...(has(i.createdAt) ? { createdAt: i.createdAt } : {}),
            ...(has(i.modifiedAt) ? { updatedAt: i.modifiedAt } : {}),
            ...(position !== undefined ? { position } : {}),
            // Keep the source position when the exported Scrum order differs.
            ...(sourcePosition !== undefined && sourcePosition !== position
              ? { wekanSourceBacklogPosition: sourcePosition } : {}),
            ...(localParent !== undefined ? { wekanSourceParent: null } : {}),
            // Hours spent as OpenProject's ISO 8601 duration, which parseOpenProject reads back.
            ...(Number(i.spentTime) > 0 || i.spentTime === 0
              ? { spentTime: `PT${Math.round(Number(i.spentTime) * 10000) / 10000}H` } : {}),
            ...workPackageFields,
            ...customValues,
            ...(sourceStatus && has(i.listTitle) && sourceStatus !== i.listTitle
              ? { wekanListName: i.listTitle } : {}),
            _links: {
              status: { title: i.listTitle },
              ...labelLinks,
              ...customLinks,
              ...(releaseOf(planning, i) ? { version: { href: `/api/v3/versions/${releaseOf(planning, i).number}`,
                title: releaseOf(planning, i).name } } : {}),
              ...(itemReleaseIds(i).length ? { targetVersions: itemReleaseIds(i)
                .map(id => planning.releases.get(id)).filter(Boolean)
                .map(release => ({ href: `/api/v3/versions/${release.number}`, title: release.name })) } : {}),
              ...(sprintOf(planning, i) ? { sprint: { href: `/api/v3/sprints/${sprintOf(planning, i).number}`,
                title: sprintOf(planning, i).name } } : {}),
              ...(!Object.hasOwn(customLinks, 'assignee') && has(i.owner) ? { assignee: { title: i.owner } } : {}),
              ...(!Object.hasOwn(customLinks, 'responsible') && list(i.assignees).length ? { responsible: { title: i.assignees[0] } } : {}),
              ...(!Object.hasOwn(customLinks, 'author') && has(i.creator) ? { author: { title: i.creator } } : {}),
              ...(localParent !== undefined ? { parent: { href: `/api/v3/work_packages/${localParent}` } } : {}),
            },
            // Comments and relations use the work package API shapes.
            ...(revisions || fileLinkRecords || activityReactions || customActions || Object.keys(repositoryRecords).length || timeEntries.length || list(i.watchers).length || list(i.comments).length || relations.has(i.cardId) ? { _embedded: {
              ...(revisions ? { revisions } : {}),
              ...(activityReactions ? { activityEmojiReactions: activityReactions } : {}),
              ...(customActions ? { customActions } : {}),
              ...(fileLinkRecords ? { fileLinks: fileLinkRecords } : {}),
              ...repositoryRecords,
              ...(timeEntries.length ? { timeEntries } : {}),
              ...(list(i.watchers).length ? { watchers: { elements: i.watchers.map(login => ({ login })) } } : {}),
              ...(list(i.comments).length ? { activities: threadedComments(i.comments, openProjectActivity) } : {}),
              ...(relations.has(i.cardId) ? { relations: relations.get(i.cardId) } : {}),
            } } : {}),
          };
        }),
      },
    };
  },
  // GitHub / Gitea / Forgejo: an issues array.
  github: githubLike,
  gitea: githubLike,
  forgejo: githubLike,
  // GitLab: an Issues API v4 array, carrying what parseGitlab reads (#2698):
  // every assignee, the author, creation and close dates and comments as
  // notes. No iid: a re-import would then add a second "Source:" line.
  // Sprints and releases go out as each issue's iteration and milestone.
  gitlab: collected => {
    const planning = planningIndex(collected);
    const { items, offset } = pagingOf(collected);
    return items.map((i, index) => ({
      // A file-local ID identifies the row without inventing a GitLab issue number.
      id: offset + index + 1,
      title: i.title,
      description: i.description,
      state: isClosed(i.listTitle) ? 'closed' : 'opened',
      labels: i.labels,
      due_date: i.dueAt,
      // Hours spent, as GitLab's time_stats seconds - what parseGitlab reads back.
      ...(Number(i.spentTime) > 0 ? { time_stats: { total_time_spent: Math.round(Number(i.spentTime) * 3600) } } : {}),
      ...(has(i.owner) ? { assignees: [i.owner, ...list(i.assignees)].map(username => ({ username })) } : {}),
      ...(has(i.creator) ? { author: { username: i.creator } } : {}),
      ...(has(i.createdAt) ? { created_at: i.createdAt } : {}),
      ...(isClosed(i.listTitle) && has(i.endAt) ? { closed_at: i.endAt } : {}),
      ...(list(i.comments).length ? { notes: i.comments.map(c => ({ body: c.text,
        author: { username: c.author }, created_at: c.date, system: false })) } : {}),
      ...(sprintOf(planning, i) ? { iteration: (sp => ({ id: sp.number, iid: sp.number, title: sp.name,
        description: sp.goal || '', state: GITLAB_ITERATION_STATE[sp.state] || 1,
        start_date: day(sp.plannedStart), due_date: day(sp.plannedEnd) }))(sprintOf(planning, i)) } : {}),
      ...(releaseOf(planning, i) ? { milestone: (r => ({ id: r.number, iid: r.number, title: r.name,
        description: r.notes || '', state: r.state === 'released' ? 'closed' : 'active',
        start_date: day(r.plannedStart), due_date: day(r.plannedEnd) }))(releaseOf(planning, i)) } : {}),
    }));
  },
  // Trello board JSON (round-trips with WeKan's Trello import).
  // The card's checklists are Trello checklists and its comments commentCard
  // actions, the shapes models/trelloCreator.js reads back (checkChecklists,
  // parseActions); each card's arrays depend only on the card, so a page
  // writes its own (server/lib/renderExternalExport.js JSON_PAGED).
  trello: collected => trelloDocument(collected),
  // The same, with the cards' attachments, as a .zip beside board.json
  // (server/lib/renderExternalExport.js streamTrelloZip).
  trellozip: collected => trelloDocument(collected, { withAttachments: true }),
  // Jira issues collection (round-trips with WeKan's Jira import).
  // The issue keys and custom field names are counted over the whole board,
  // whichever page is written (models/lib/exportPaging.js).
  jira: collected => {
    const { board, jiraEstimateMapping, jiraProjectVersions, jiraBoardLabels, projectDescription, jiraProjectSprints, jiraProjectComponents, jiraSprintSnapshots, jiraProjectCategory, jiraProjectIdentity, jiraProjectStatuses } = collected;
    const { items, all } = pagingOf(collected);
    const keys = new Map(all.map((item, idx) => [item.cardId, `WEKAN-${idx + 1}`]));
    const listNames = new Map((collected.lists || []).map(list => [list._id, list.title]));
    const archivedLists = collected.scoped ? new Map() : new Map(
      (collected.jiraArchivedSnapshotLists || []).map(list => [list._id, list.title]));
    const activeListNames = new Set(listNames.values());
    const statusNameOf = item => {
      const status = item.customFields?.[JIRA_STATUS_FIELD];
      return validJiraResolution(status) ? status : item.listTitle;
    };
    const listNameOf = item => item.listTitle || archivedLists.get(item.listId) || statusNameOf(item);
    const exportedListNames = new Set(all.map(listNameOf));
    const activeStatusNames = new Set(all.filter(item => !item.archived).map(listNameOf));
    const historicalListNames = new Set();
    const archivedHistoryNames = new Set();
    for (const item of all) {
      const name = archivedLists.get(item.listId);
      if (item.archived && name && name === listNameOf(item) && !activeListNames.has(name) && !activeStatusNames.has(name)) {
        archivedHistoryNames.add(name);
      }
    }
    const exportSnapshot = snapshot => {
      const cards = snapshot.cards.flatMap(row => {
        const cardId = keys.get(row.cardId);
        const archivedName = archivedLists.get(row.listId);
        const listId = listNames.get(row.listId) ?? archivedName;
        if (!cardId || typeof listId !== 'string' || !listId.trim() || listId.length > 200 || listId.includes('\0')) return [];
        if (!exportedListNames.has(listId)) {
          if (collected.scoped) return [];
          historicalListNames.add(listId);
          if (archivedName && !activeListNames.has(listId)) archivedHistoryNames.add(listId);
        }
        return [{ ...row, cardId, listId }];
      });
      return { ...snapshot, cards,
        estimateCustomFieldId: snapshot.estimateSource === 'customField' ? 'jira-estimate' : null,
        missingEstimates: cards.filter(row => row.estimate === null).length,
        totalEstimate: cards.reduce((sum, row) => sum + (row.estimate ?? 0), 0),
        ...(cards.length !== snapshot.cards.length ? { partial: true } : {}),
      };
    };
    const referenced = new Set((jiraProjectSprints || []).map(sprint => sprint.id));
    for (const item of all) {
      if (item.jiraSprint) referenced.add(item.jiraSprint.id);
      for (const sprint of item.jiraPastSprints || []) referenced.add(sprint.id);
    }
    const localSprints = (collected.jiraLocalSprintIds || []).filter(({ id }) => referenced.has(id));
    const snapshots = (jiraSprintSnapshots || []).filter(sprint => referenced.has(sprint.id)).map(sprint => ({
      id: sprint.id,
      ...(sprint.metadataOnly === true ? { metadataOnly: true } : {}),
      ...(sprint.startSnapshot ? { startSnapshot: exportSnapshot(sprint.startSnapshot) } : {}),
      ...(sprint.closeSnapshot ? { closeSnapshot: exportSnapshot(sprint.closeSnapshot) } : {}),
    }));
    const isVoteCount = (name, value) => name === JIRA_VOTES_FIELD && Number.isSafeInteger(value) && value > 0;
    const environmentOf = item => {
      const value = item.customFields?.[JIRA_ENVIRONMENT_FIELD];
      return typeof value === 'string' && value.trim() ? value : undefined;
    };
    const resolutionOf = item => item.customFields?.[JIRA_RESOLUTION_FIELD];
    const statusCategoryOf = item => {
      const key = item.customFields?.[JIRA_STATUS_CATEGORY_FIELD];
      return validJiraStatusCategory(key) ? { key } : item.jiraScrum?.statusCategory;
    };
    const timestampFields = Object.values(JIRA_SYNC_TIMESTAMPS);
    const timestampsOf = item => Object.fromEntries(timestampFields
      .filter(({ name }) => validJiraResolutionTimestamp(item.customFields?.[name]))
      .map(({ name, sourceField }) => [sourceField, item.customFields[name]]));
    const computedTimeFields = Object.values(JIRA_COMPUTED_TIME_FIELDS);
    const computedTimeOf = item => {
      const fields = {};
      for (const { name, sourceField, sourcePart, max } of computedTimeFields) {
        const value = item.customFields?.[name];
        if (!validJiraCount(value, max)) continue;
        if (sourcePart) (fields[sourceField] ??= {})[sourcePart] = value;
        else fields[sourceField] = value;
      }
      return fields;
    };
    const customFieldsOf = item => Object.entries(item.customFields || {}).filter(([name, value]) =>
      !(name === JIRA_CREATOR_FIELD && validJiraResolution(value)) &&
      !(name === JIRA_WATCH_COUNT_FIELD && validJiraCount(value)) && !isVoteCount(name, value) && !(name === JIRA_ENVIRONMENT_FIELD && environmentOf(item)) &&
      !([JIRA_RESOLUTION_FIELD, JIRA_STATUS_FIELD].includes(name) && validJiraResolution(value)) &&
      !(name === JIRA_STATUS_CATEGORY_FIELD && validJiraStatusCategory(value)) &&
      !(validJiraResolutionTimestamp(value) && timestampFields.some(field => field.name === name)) &&
      !(computedTimeFields.some(field => field.name === name && validJiraCount(value, field.max))));
    const typesByName = new Map();
    const longLinks = new Set();
    for (const item of all) {
      for (const [name, value] of customFieldsOf(item)) {
        const types = typesByName.get(name) || new Set();
        const kind = item.customFieldTypes?.[name];
        // Jira uses one schema per field. Preserve every value as text
        // if even one OpenProject link exceeds Jira's URL length limit.
        if (kind === 'openProjectLink' && value?.length > 255) longLinks.add(name);
        types.add(kind === 'openProjectLink' ? 'jiraUrl' : kind);
        typesByName.set(name, types);
      }
    }
    const fieldNames = [...typesByName.keys()];
    const versionLabel = label => label.startsWith(JIRA_AFFECTED_VERSION_PREFIX) &&
      label.slice(JIRA_AFFECTED_VERSION_PREFIX.length).trim();
    const versionIdsByName = new Map();
    for (const { id, name } of list(collected.jiraVersionCatalog ?? jiraProjectVersions)) {
      if (versionIdsByName.has(name)) versionIdsByName.set(name, undefined);
      else versionIdsByName.set(name, /^[1-9]\d{0,15}$/.test(id) ? id : undefined);
    }
    const affectedVersionsOf = labels => [...new Set(list(labels).filter(versionLabel))].map(label => {
      const name = label.slice(JIRA_AFFECTED_VERSION_PREFIX.length);
      const id = versionIdsByName.get(name);
      return { name, ...(id ? { id } : {}) };
    });
    const priorityCatalog = list((jiraProjectIdentity ?? board.jiraProjectIdentity)?.priorities);
    const priorityOf = labels => {
      const priorities = [...new Set(list(labels).filter(label => /^priority:\S/.test(label)))];
      if (priorities.length !== 1) return undefined;
      const [label] = priorities;
      const name = label.slice('priority:'.length);
      const matches = priorityCatalog.filter(priority => priority.name === name);
      const id = matches.length === 1 ? matches[0].id : undefined;
      return { name, ...(id ? { id } : {}) };
    };
    const componentPrefix = 'component:';
    const componentsOf = labels => {
      const names = new Set(list(labels));
      const components = [];
      const representedLabels = new Set();
      for (const label of names) {
        if (!label.startsWith(componentPrefix)) continue;
        const name = label.slice(componentPrefix.length);
        // Jira import generates both labels for each component.
        if (!name.trim() || !names.has(name)) continue;
        const matches = list(jiraProjectComponents).filter(component => component.name === name);
        const id = matches.length === 1 ? matches[0].id : undefined;
        components.push({ name, ...(id ? { id } : {}) });
        representedLabels.add(label);
        representedLabels.add(name);
      }
      return { components, representedLabels };
    };
    const fixVersionPrefix = 'version:';
    const fixVersionsOf = item => {
      const releases = list(item.jiraScrum?.fixVersions);
      if (releases.length) return releases;
      // Label-only imports have a version name but no release assignment ID.
      return [...new Set(list(item.labels))]
        .filter(label => label.startsWith(fixVersionPrefix) && label.slice(fixVersionPrefix.length).trim())
        .map(label => ({ name: label.slice(fixVersionPrefix.length) }));
    };
    const estimateKey = jiraEstimateMapping?.estimateFieldId;
    const usedFieldKeys = new Set([estimateKey]);
    const fieldKeys = new Map();
    for (const name of fieldNames) {
      if (!/^customfield_\d+$/.test(name) || usedFieldKeys.has(name)) continue;
      fieldKeys.set(name, name);
      usedFieldKeys.add(name);
    }
    let sprintFieldId = 90000;
    while (usedFieldKeys.has(`customfield_${sprintFieldId}`)) sprintFieldId--;
    const sprintKey = `customfield_${sprintFieldId}`;
    let nextFieldId = 90001;
    for (const name of fieldNames) {
      if (fieldKeys.has(name)) continue;
      while (usedFieldKeys.has(`customfield_${nextFieldId}`)) nextFieldId++;
      fieldKeys.set(name, `customfield_${nextFieldId++}`);
    }
    const fieldKey = name => fieldKeys.get(name);
    const names = Object.fromEntries(fieldNames.map(name => [fieldKey(name), name]));
    const hasSprint = all.some(item => item.jiraSprint);
    if (hasSprint) names[sprintKey] = 'Sprint';
    const schema = {
      ...(jiraEstimateMapping ? { [jiraEstimateMapping.estimateFieldId]: { type: 'number' } } : {}),
      ...(hasSprint ? { [sprintKey]: { custom: 'com.pyxis.greenhopper.jira:gh-sprint' } } : {}),
    };
    for (const [name, types] of typesByName) {
      if (types.size !== 1) continue;
      const [kind] = types;
      const type = longLinks.has(name) ? 'jiraSingleLine'
        : kind === 'jiraSelect' ? 'dropdown' : kind === 'jiraMultiSelect' ? 'dropdownMultiSelect' : kind;
      if (Object.hasOwn(JIRA_PORTABLE_CUSTOM_FIELD_SCHEMAS, type)) {
        schema[fieldKey(name)] = JIRA_PORTABLE_CUSTOM_FIELD_SCHEMAS[type];
      }
    }
    const webLinks = new Map(items.map(item => [item.cardId, jiraRemoteLinkRecords(item.jiraRemoteLinks)]));
    const priorities = new Map(items.map(item => [item.cardId, priorityOf(item.labels)]));
    const issueComponents = new Map(items.map(item => [item.cardId, componentsOf(item.labels)]));
    const issueFixVersions = new Map(items.map(item => [item.cardId, fixVersionsOf(item)]));
    return {
      board: { name: board.title, ...(jiraBoardLabels?.length ? { labels: jiraBoardLabels } : {}),
        ...(jiraProjectCategory ? { projectCategory: jiraProjectCategory } : {}),
        ...(jiraProjectIdentity ? { projectIdentity: jiraProjectIdentity } : {}),
        ...(typeof projectDescription === 'string' && projectDescription ? { description: projectDescription } : {}) },
      // The text below is WeKan's Markdown, not Jira's wiki markup: WeKan's
      // import keeps it as it is (models/lib/jiraWikiMarkup.js).
      wekanTextFormat: 'markdown',
      ...portableBoardAppearance(collected),
      ...portableBoardFlow(collected),
      ...(!collected.scoped || collected.scopedList ? {
        ...(typeof board.allowsListPolicies === 'boolean' ? { wekanAllowsListPolicies: board.allowsListPolicies } : {}),
        ...(typeof board.allowsSplitLists === 'boolean' ? { wekanAllowsSplitLists: board.allowsSplitLists } : {}),
      } : {}),
      ...portableContainerSettings(
        collected.scoped ? [collected.scopedList].filter(Boolean) : list(collected.lists),
        collected.scoped ? [collected.scopedSwimlane].filter(Boolean) : list(collected.swimlanes),
      ),
      ...(collected.scopedList ? { wekanLists: [collected.scopedList.title] }
        : !collected.scoped && collected.lists?.length ? { wekanLists: collected.lists.map(list => list.title) } : {}),
      ...(collected.jiraListCategories?.length && (!collected.scoped || collected.scopedList)
        ? { wekanListCategories: collected.jiraListCategories } : {}),
      ...(collected.scopedSwimlane ? { wekanSwimlanes: [collected.scopedSwimlane.title] }
        : !collected.scoped && collected.swimlanes?.length ? { wekanSwimlanes: collected.swimlanes.map(lane => lane.title) } : {}),
      ...(jiraProjectVersions?.length ? { jiraProjectVersions } : {}),
      ...(jiraProjectSprints?.length ? { jiraProjectSprints } : {}),
      ...(jiraProjectStatuses?.length ? { jiraProjectStatuses } : {}),
      ...(snapshots.length ? { wekanSprintSnapshots: snapshots } : {}),
      ...(localSprints.length ? { wekanLocalSprintIds: localSprints } : {}),
      ...(historicalListNames.size ? { wekanSprintSnapshotLists: [...historicalListNames] } : {}),
      ...(archivedHistoryNames.size ? { wekanArchivedSprintSnapshotLists: [...archivedHistoryNames] } : {}),
      ...(jiraProjectComponents?.length ? { jiraProjectComponents } : {}),
      ...(collected.jiraLabelColors?.length ? { wekanLabelColors: collected.jiraLabelColors } : {}),
      ...(collected.portableDropdownCatalogs?.length ? { wekanDropdownCatalogs: collected.portableDropdownCatalogs } : {}),
      ...portableFieldMetadata(collected),
      ...(jiraEstimateMapping ? {
        wekanScrumMapping: { estimateFieldId: jiraEstimateMapping.estimateFieldId, estimateUnit: jiraEstimateMapping.estimateUnit },
      } : {}),
      ...(Object.keys(schema).length ? { schema } : {}),
      ...(Object.keys(names).length ? { names } : {}),
      issues: items.map(i => ({
        key: keys.get(i.cardId),
        ...(i.archived ? { wekanArchived: true } : {}),
        ...(i.attachmentRefs?.length ? { wekanAttachments: i.attachmentRefs } : {}),
        ...(i.cardKind ? { wekanCardKind: i.cardKind } : {}),
        ...(i.splitDone === true ? { wekanSplitDone: true } : {}),
        ...(listNameOf(i) && listNameOf(i) !== statusNameOf(i) ? { wekanListName: listNameOf(i) } : {}),
        ...(has(i.swimlaneTitle) ? { wekanSwimlane: i.swimlaneTitle } : {}),
        ...(typeof i.dueComplete === 'boolean' ? { wekanDueComplete: i.dueComplete } : {}),
        ...(i.startAt || i.receivedAt || i.endAt || i.reminderAt || i.recurrence ? {
          wekanCardDates: { startAt: i.startAt, receivedAt: i.receivedAt, endAt: i.endAt,
            reminderAt: i.reminderAt, recurrence: i.recurrence },
        } : {}),
        ...(i.color ? { wekanCardColor: i.color } : {}),
        ...(i.blocked === true ? { wekanBlocked: true,
          ...(i.blockedReason ? { wekanBlockedReason: i.blockedReason } : {}),
        } : {}),
        ...(list(i.checklists).length ? { wekanChecklists: i.checklists } : {}),
        ...(list(i.jiraPastSprints).length ? { wekanPastSprints: i.jiraPastSprints } : {}),
        ...(list(i.jiraIssueHistory).length ? { changelog: {
          histories: i.jiraIssueHistory.map(({ id, created, author, changes }) => ({
            id, created, ...(author ? { author: { displayName: author } } : {}), items: changes,
          })),
        } } : {}),
        ...(list(i.watchers).length ? { watchers: { watchers: i.watchers.map(name => ({ name })) } } : {}),
        ...(webLinks.get(i.cardId).length ? { remotelinks: webLinks.get(i.cardId).map(({ relationship, ...object }) => ({
          object, ...(relationship ? { relationship } : {}),
        })) } : {}),
        fields: {
          summary: i.title,
          description: jiraDescriptionWithoutLinks(i.description, webLinks.get(i.cardId)),
          ...(environmentOf(i) ? { environment: environmentOf(i) } : {}),
          ...(validJiraResolution(resolutionOf(i)) ? { resolution: { name: resolutionOf(i) } } : {}),
          status: { name: statusNameOf(i), ...(statusCategoryOf(i) ? { statusCategory: statusCategoryOf(i) } : {}) },
          ...(i.jiraScrum?.issuetype ? { issuetype: i.jiraScrum.issuetype } : {}),
          ...(issueFixVersions.get(i.cardId).length ? { fixVersions: issueFixVersions.get(i.cardId) } : {}),
          ...(i.jiraSprint ? { [sprintKey]: [i.jiraSprint] } : {}),
          ...(i.jiraEstimate || {}),
          ...(priorities.get(i.cardId) ? { priority: priorities.get(i.cardId) } : {}),
          ...(issueComponents.get(i.cardId).components.length ? { components: issueComponents.get(i.cardId).components } : {}),
          labels: list(i.labels).filter(label => !versionLabel(label) && !issueComponents.get(i.cardId).representedLabels.has(label) &&
            (!priorities.get(i.cardId) || label !== `priority:${priorities.get(i.cardId).name}`) &&
            !issueFixVersions.get(i.cardId).some(version => label === fixVersionPrefix + version.name)),
          versions: affectedVersionsOf(i.labels),
          ...(isVoteCount(JIRA_VOTES_FIELD, i.customFields?.[JIRA_VOTES_FIELD]) || list(i.voters).length
            ? { votes: {
              votes: Math.max(isVoteCount(JIRA_VOTES_FIELD, i.customFields?.[JIRA_VOTES_FIELD])
                ? i.customFields[JIRA_VOTES_FIELD] : 0, list(i.voters).length),
              ...(list(i.voters).length ? { voters: i.voters.map(name => ({ name })) } : {}),
            } } : {}),
          ...(validJiraCount(i.customFields?.[JIRA_WATCH_COUNT_FIELD])
            ? { watches: { watchCount: i.customFields[JIRA_WATCH_COUNT_FIELD] } } : {}),
          duedate: i.dueAt,
          ...(Object.keys(i.timetracking || {}).length ? { timetracking: i.timetracking } : {}),
          worklog: jiraWorklogs(i),
          ...(has(i.createdAt) ? { created: i.createdAt } : {}),
          ...(has(i.modifiedAt) ? { updated: i.modifiedAt } : {}),
          ...(has(i.endAt) ? { resolutiondate: i.endAt } : {}),
          ...timestampsOf(i),
          ...computedTimeOf(i),
          ...(validJiraResolution(i.customFields?.[JIRA_CREATOR_FIELD])
            ? { creator: { displayName: i.customFields[JIRA_CREATOR_FIELD] } } : {}),
          ...(has(i.owner) ? { assignee: { name: i.owner } } : {}),
          ...(has(i.requestedBy || i.creator) ? { reporter: { displayName: i.requestedBy || i.creator } } : {}),
          ...(keys.has(i.parentCardId) ? { parent: { key: keys.get(i.parentCardId) } } : {}),
          // Card dependencies as Jira issue links, read back by
          // models/jiraCreator.js createDependencies.
          ...(list(i.dependencies).some(dep => keys.has(dep.cardId)) ? { issuelinks: list(i.dependencies)
            .filter(dep => keys.has(dep.cardId)).map(dep => {
              const key = keys.get(dep.cardId);
              const kind = { blocks: ['Blocks', 'outward'], 'is-blocked-by': ['Blocks', 'inward'],
                duplicates: ['Duplicate', 'outward'], 'is-duplicated-by': ['Duplicate', 'inward'],
                fixes: ['Fixes', 'outward'], 'is-fixed-by': ['Fixes', 'inward'] }[dep.type] || ['Relates', 'outward'];
              return { type: { name: kind[0] }, [kind[1] === 'outward' ? 'outwardIssue' : 'inwardIssue']: { key } };
            }) } : {}),
          ...(checklistItems(i).length ? { subtasks: checklistItems(i).map(x => ({
            fields: { summary: x.title, status: { statusCategory: { key: x.done ? 'done' : 'new' } } } })) } : {}),
          ...(list(i.comments).length ? { comment: { comments: threadedComments(i.comments, jiraComment) } } : {}),
          ...Object.fromEntries(customFieldsOf(i).map(([name, value]) => {
            const type = i.customFieldTypes?.[name];
            if (type === 'jiraProject' || type === 'jiraVersion') return [fieldKey(name), value ? { name: value } : null];
            if (type === 'jiraVersions') return [fieldKey(name), value.map(version => ({ name: version }))];
            return [fieldKey(name), value];
          })),
        },
      })),
    };
  },
  jiraxml: collected => formatJiraIssueXml(formatters.jira(collected)),
  jirahtml: collected => formatJiraHtml(formatters.jira(collected)),
  jiraword: collected => formatJiraHtml(formatters.jira(collected), true),
  jiracsv: collected => formatJiraCsv(formatters.jira(collected)),
  jiraexcelcsv: collected => formatJiraCsv(formatters.jira(collected), true),
  jirarss: collected => formatJiraRss(formatters.jira(collected), false, collected.board?.absoluteUrl?.()),
  jiracommentrss: collected => formatJiraRss(formatters.jira(collected), true, collected.board?.absoluteUrl?.()),
  // Asana tasks (sections become the board columns).
  // A task's dependencies are what it waits for, as the Asana import reads
  // them (models/lib/externalParsers.js parseAsana): over the whole board.
  asana: collected => {
    const { items, all } = pagingOf(collected);
    const blockers = blockersOf(all);
    const scopedIds = collected.scoped ? new Set(all.map(item => item.cardId)) : null;
    return {
      project: { name: collected.board?.title },
      data: items.map(i => {
        const completed = typeof i.dueComplete === 'boolean' ? i.dueComplete : isClosed(i.listTitle);
        return {
          ...(blockers.has(i.cardId) ? { dependencies: blockers.get(i.cardId).map(gid => ({ gid })) } : {}),
          gid: i.cardId,
          name: i.title,
          notes: i.description,
          completed,
          ...(completed && has(i.endAt) ? { completed_at: i.endAt } : {}),
          due_on: i.dueAt,
          // Asana's time tracking, in minutes - what parseAsana reads back.
          ...(Number(i.spentTime) > 0 ? { actual_time_minutes: Math.round(Number(i.spentTime) * 60) } : {}),
          ...(has(i.startAt) ? { start_on: i.startAt } : {}),
          ...(has(i.createdAt) ? { created_at: i.createdAt } : {}),
          ...(has(i.owner) ? { assignee: { name: i.owner } } : {}),
          ...(has(i.parentCardId) && (!scopedIds || scopedIds.has(i.parentCardId)) ? { parent: { gid: i.parentCardId } } : {}),
          memberships: [{ section: { ...(has(i.listId) ? { gid: i.listId } : {}), name: i.listTitle } }],
          tags: i.labels.map(name => ({ name })),
          ...(Object.keys(i.customFields || {}).length ? { custom_fields: Object.entries(i.customFields).map(([name, value]) =>
            (typeof value === 'number' ? { name, number_value: value } : { name, text_value: Array.isArray(value) ? value.join(', ') : String(value) })) } : {}),
          ...(checklistItems(i).length ? { subtasks: checklistItems(i).map(x => ({ name: x.title, completed: Boolean(x.done) })) } : {}),
          ...(list(i.comments).length ? { stories: i.comments.map(c => ({
            resource_subtype: 'comment_added', text: c.text, created_by: { name: c.author }, created_at: c.date })) } : {}),
        };
      }),
    };
  },
  // ZenKit-style export (stages + items), the adapter shape the importer reads.
  zenkit: collected => {
    const { board, lists, scoped } = collected;
    const { items, all } = pagingOf(collected);
    const cardIds = scoped ? new Set(all.map(item => item.cardId)) : null;
    const listIds = scoped ? new Set(all.map(item => item.listId)) : null;
    return {
      title: board.title,
      stages: lists.filter(stage => !listIds || listIds.has(stage._id)).map(l => ({ name: l.title })),
      items: items.map(i => ({
        id: i.cardId,
        title: i.title,
        description: i.description,
        stage_name: i.listTitle,
        due: i.dueAt,
        tags: i.labels,
        ...(has(i.startAt) ? { start: i.startAt } : {}),
        ...(has(i.createdAt) ? { created_at: i.createdAt } : {}),
        ...(has(i.parentCardId) && (!cardIds || cardIds.has(i.parentCardId)) ? { parent_id: i.parentCardId } : {}),
        ...(has(i.owner) || list(i.assignees).length ? { assignees: [i.owner, ...list(i.assignees)].filter(has) } : {}),
        ...(Object.keys(i.customFields || {}).length ? { fields: i.customFields } : {}),
        ...(list(i.checklists).length ? { checklists: i.checklists.map(c => ({
          name: c.title, items: list(c.items).map(x => ({ text: x.title, checked: Boolean(x.done) })) })) } : {}),
        ...(list(i.comments).length ? { comments: i.comments.map(c => ({ text: c.text, author: c.author, date: c.date })) } : {}),
      })),
    };
  },
  // Markdown "task list" kanban - the convention several markdown-kanban tools
  // use (Obsidian Kanban and similar): `## List name` headings, `- [ ]`/`- [x]`
  // items underneath, indented continuation lines as the item's description.
  // Round-trips with parseMarkdownKanban in externalParsers.js. Returns a
  // plain string, not an object - the one formatter here that does.
  markdown: formatMarkdownKanban,
  // The Leo literate editor's .leo outline (XML): lists, cards and checklists
  // as nested nodes. Round-trips with parseLeo in leoOutline.js.
  leo: formatLeo,
  // todo.txt: one task per line; round-trips with parseTodoTxt (todoTxtFormat.js).
  todotxt: formatTodoTxt,
  // Taskwarrior's `task import` JSON; round-trips with parseTaskwarrior (taskwarriorFormat.js).
  taskwarrior: formatTaskwarrior,
  // Focalboard's archive text (header line and board.jsonl); round-trips with
  // parseFocalboard (focalboardFormat.js).
  focalboard: data => formatFocalboard(data),
  // A Todoist project template (CSV); round-trips with parseTodoistCsv (todoistCsvFormat.js).
  todoist: formatTodoistCsv,
  // Microsoft Planner's Excel export: rows that models/export.js writes as .xlsx
  // (server/lib/plannerWorkbook.js); round-trips with parsePlannerRows.
  planner: formatPlannerRows,
  // MeisterTask's CSV import shape; round-trips with parseMeisterTaskCsv.
  meistertask: formatMeisterTaskCsv,
  // The Obsidian Kanban plugin's board file; round-trips with parseObsidianKanban.
  obsidian: formatObsidianKanban,
  // Linear's CSV export columns; round-trips with parseLinearCsv.
  linear: formatLinearCsv,
  // TickTick's backup CSV; round-trips with parseTickTickCsv.
  ticktick: formatTickTickCsv,
  // ClickUp's workspace export columns; round-trips with parseClickUpCsv.
  clickup: formatClickUpCsv,
  // A Nullboard .nbx board file; round-trips with parseNullboard.
  nullboard: formatNullboard,
  // Kanri's single-board JSON export; round-trips with parseKanri (kanriFormat.js).
  kanri: formatKanri,
  // The stories CSV Pivotal Tracker's import reads; round-trips with parsePivotalCsv.
  pivotal: formatPivotalCsv,
  // The English CSV Redmine's issue import maps; round-trips with parseRedmineCsv.
  redmine: formatRedmineCsv,
  // A Tasks.org backup that its Import backup reads; round-trips with parseTasksOrgBackup.
  tasksorg: formatTasksOrgBackup,
  // monday.com's Excel import table: sheets models/export.js writes as .xlsx
  // (server/lib/mondayWorkbook.js); round-trips with parseMondaySheets.
  monday: formatMondaySheets,
  // Businessmap's Excel import columns: sheets models/export.js writes as .xlsx
  // (server/lib/businessmapWorkbook.js); round-trips with parseBusinessmapSheets.
  businessmap: formatBusinessmapSheets,
  // A Super Productivity backup its "Import from File" reads; round-trips
  // with parseSuperProductivity.
  superproductivity: collected => formatSuperProductivity(collected),
  // A Taiga project dump that Taiga's load_dump reads; round-trips with parseTaiga (taigaFormat.js).
  taiga: data => formatTaiga(data),
  // Vikunja's data export: projects that models/export.js writes as the .zip
  // (vikunjaArchiveFiles, server/lib/vikunjaArchive.js); round-trips with parseVikunjaExport.
  vikunja: data => formatVikunja(data),
  // Fizzy's account export, which its account import reads: rows here, the
  // .zip written by server/lib/renderExternalExport.js (fizzyArchiveFiles).
  fizzy: data => formatFizzy(data),
  // Wrike's Excel import template: rows models/export.js writes as .xlsx
  // (server/lib/wrikeWorkbook.js); round-trips with parseWrikeRows.
  wrike: formatWrikeRows,
  // The board's lists as a Wrike workflow, in the JSON Wrike's GET /workflows
  // returns (models/lib/wrikeWorkflow.js): the workflow the wrike export's
  // Workflow and Custom Status cells name.
  wrikeworkflow: formatWrikeWorkflow,
  // Teamwork.com's Excel task import template: rows models/export.js writes as
  // .xlsx (server/lib/teamworkWorkbook.js); round-trips with parseTeamworkSheet.
  teamwork: formatTeamworkSheet,
  // The CSV Quire's Import CSV reads; round-trips with parseQuireCsv (quireCsvFormat.js).
  quire: formatQuireCsv,
  // The CSV Notion's CSV import reads; round-trips with parseNotionExport (notionFormat.js).
  notion: formatNotionCsv,
  // An OPML outline; round-trips with parseOpml (opmlOutline.js, server-only).
  opml: formatOpml,
  // An Org mode outline; round-trips with parseOrgMode (orgModeFormat.js).
  orgmode: formatOrgMode,
  // Mail, notes and chat: an .mbox (models/lib/mailFormat.js), an Evernote
  // .enex (enexFormat.js) and a Mattermost bulk import file (chatExportFormats.js),
  // each read back by WeKan's import of the same format.
  mbox: formatMbox,
  enex: data => formatEnex(data),
  mattermost: formatMattermostBulk,
  // The .zip Rocket.Chat's CSV importer reads: rows here, the files written by
  // server/lib/renderExternalExport.js (rocketChatCsvFiles).
  rocketchat: formatRocketChat,
  // Websites (models/lib/websiteFormat.js), each read back by WeKan's import
  // of the same format: WordPress's WXR and REST JSON, Ghost, Blogger, and a
  // .zip of a Markdown site or of the HTML pages
  // (server/lib/renderExternalExport.js zips those two).
  wordpress: data => formatWxr(data),
  wordpressjson: data => formatWordPressJson(data),
  ghost: data => formatGhost(data),
  blogger: data => formatBlogger(data),
  markdownsite: data => markdownSiteFiles(data),
  htmlsite: data => htmlSiteFiles(data),
  // Microsoft: the CSV Azure DevOps Boards' and Microsoft Lists' imports read,
  // the XML Microsoft Project opens, .eml files for Outlook and OneNote pages
  // (both a .zip, server/lib/renderExternalExport.js), and Teams chats as
  // Graph chat messages.
  azuredevops: formatAzureDevOpsCsv,
  mslists: formatMsListsCsv,
  msproject: formatMsProjectXml,
  outlook: data => formatOutlookEml(data),
  onenote: data => formatOnenote(data),
  teams: data => formatTeams(data),
  // Sandstorm grains of the apps WeKan writes: plain values here, the .zip
  // written after the export boundary (server/lib/renderExternalExport.js).
  ...Object.fromEntries(SANDSTORM_APPS.filter(app => app.export).map(app => [app.key, data => formatSandstormGrain(app.key, data)])),
};

export const EXTERNAL_EXPORT_FORMATS = Object.keys(formatters);
