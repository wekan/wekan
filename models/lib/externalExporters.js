import { availableForNamedMapping } from './systemFieldMappings.js';
import { pairedExportName } from './openProjectFieldNames.js';
import { jiraChoiceSchema, jiraPortableFieldType, jiraTextValue, validJiraSourceFieldName } from './jiraCustomFieldTypes.js';
import { PORTABLE_CUSTOM_FIELD_TYPES, SCOPED_PORTABLE_CUSTOM_FIELD_TYPES, portableCurrencyCode, portableCustomFieldDisplay, portableStringTemplateSettings, isPortableStringTemplateValue } from './importedTaskPlan.js';
import { jiraCascadeSelection } from './jiraCascadingSelect.js';
import { jiraComponentMetadata } from './jiraProjectComponents.js';
import { isOpenProjectPrincipalPath, openProjectChoicePath, openProjectChoiceWeight, openProjectChoiceParent, openProjectChoiceText } from './openProjectVersions.js';
import { ReactiveCache } from '/imports/reactiveCache';
import { formatters, EXTERNAL_EXPORT_FORMATS } from './externalExportFormatters';
import { exportDay, exportDropdownOptions, openProjectSelectedOptions, jiraExportDefinition, jiraExportDateType, jiraExportFieldType, jiraHierarchyChoices, openProjectExportDateType, openProjectExportNumberType, openProjectExportTextType, jiraJsonFieldNames, openProjectJsonFieldNames } from './exportFields';
const { jiraTimeTrackingExport } = require('./jiraTimeTracking');
const { jiraScrumMetadataExport, jiraFixVersion } = require('./jiraScrumMetadata');
const { jiraEstimateExportMapping, jiraEstimateExportValue } = require('./jiraEstimateMapping');
const { OPENPROJECT_WORK_FIELDS, OPENPROJECT_TEXT_FIELDS, OPENPROJECT_PEOPLE_FIELDS, OPENPROJECT_PERSON_FIELD_KEYS, OPENPROJECT_CLEARABLE_JSON_FIELDS, OPENPROJECT_BACKLOG_POSITION_FIELD, openProjectHasClearedLink } = require('./openProjectDurations');
const { OPENPROJECT_TIME_FIELDS, openProjectHasClearedMappedValue } = require('./openProjectDurations');
const { OPENPROJECT_READ_ONLY_FIELDS } = require('./listSyncTimeEstimates');
const { STORY_POINTS_FIELD } = require('./externalScrumPlanning');
const { isImportedPersonField, rewriteMentionsInText } = require('./importExportSecurity');
const { buildCustomFieldsWD } = require('./customFieldsWD');
const { notDeleted } = require('./softDelete');
// Formats that export the archived cards and lists as well (collect below).
const ARCHIVED_FORMATS = new Set(['trello', 'trellozip', 'kanboard']);
// Formats that list each card's attachments (the Trello .zip carries the files).
const ATTACHMENT_FORMATS = new Set(['trellozip']);

function hierarchyChoiceDetails(href, option) {
  const weight = openProjectChoiceWeight(href, option?.openProjectWeight);
  const parent = openProjectChoiceParent(href, option?.openProjectParentHref);
  const label = openProjectChoiceText(href, option?.openProjectLabel);
  const short = openProjectChoiceText(href, option?.openProjectShort);
  return { ...(weight !== undefined || option?.openProjectUnweighted ? { weight: weight ?? null } : {}), ...(parent ? { parent } : {}),
    ...(label ? { label } : {}), ...(short ? { short } : {}) };
}

export { EXTERNAL_EXPORT_FORMATS, formatters };

// Generalized export: collect a WeKan board into a neutral intermediate, then a
// per-format formatter (externalExportFormatters.js) emits the target
// platform's JSON shape. This mirrors the generalized import
// (externalParsers.js): one collector + a map of formatters.

// #1173: what the export selection can reach in these formats. Selection
// gates the parts that ARE here - description, labels, dates, people,
// comments, checklists, subtasks and custom fields - and each formatter drops
// what its format has no field for.
function gateItem(item, wanted) {
  if (!wanted) return item;
  const out = { ...item };
  if (!wanted.has('description')) out.description = '';
  if (!wanted.has('labels')) { out.labelIds = []; out.labels = []; }
  if (!wanted.has('dates')) { delete out.dueAt; delete out.recurrence; }
  return out;
}

const iso = value => (value ? new Date(value).toISOString() : undefined);

// Formats with a place for sprints and releases: GitLab iterations and
// milestones, OpenProject sprints and versions, Taiga milestones
// (externalExportFormatters.js).
const SCRUM_FORMATS = new Set(['gitlab', 'openproject', 'taiga']);
const PLANNING_FIELDS = { _id: 1, name: 1, goal: 1, notes: 1, state: 1, plannedStart: 1, plannedEnd: 1, releasedAt: 1 };
async function scrumPlanning(boardId) {
  const ScrumSprints = require('/models/scrumSprints').default;
  const ScrumReleases = require('/models/scrumReleases').default;
  const [sprints, releases] = await Promise.all([
    ScrumSprints.find({ boardId }, { fields: PLANNING_FIELDS, sort: { plannedStart: 1, name: 1 } }).fetchAsync(),
    ScrumReleases.find({ boardId }, { fields: { ...PLANNING_FIELDS, provenance: 1 }, sort: { plannedEnd: 1, name: 1 } }).fetchAsync(),
  ]);
  return { sprints, releases };
}

const WRIKE_FORMATS = new Set(['wrike', 'wrikeworkflow']);

// The board's rules as { trigger, action } with only the fields a Wrike
// status group is read from: the list a moveCard trigger names, and the
// action's type.
async function moveCompletionRules(boardId) {
  const rules = await ReactiveCache.getRules({ boardId });
  const out = [];
  for (const rule of rules || []) {
    const [trigger, action] = await Promise.all([ReactiveCache.getTrigger(rule.triggerId), ReactiveCache.getAction(rule.actionId)]);
    if (!trigger || !action) continue;
    out.push({ trigger: { activityType: trigger.activityType, listName: trigger.listName }, action: { actionType: action.actionType } });
  }
  return out;
}

// pageCardIds: only these cards (one page of a streamed export), else all.
// (Not `cardIds`: the body declares a const of that name, and a parameter of
// the same name is a SyntaxError the server died of on 2026-11-20.)
// light: the board's references for a paged export (models/lib/exportPaging.js
// `all`) - no description and no comment text, each comment only counted.
async function collect(boardId, fields, format, pageCardIds, light, cardSelector, portableAttachments = false) {
  const board = await ReactiveCache.getBoard(boardId);
  // The formats whose own exports carry the archived cards and lists too
  // (Trello's closed ones); every other format, the open ones. Never a
  // deleted one.
  const open = ARCHIVED_FORMATS.has(format) ? notDeleted({}) : { archived: false };
  const lists = await ReactiveCache.getLists({ boardId, ...open }, { sort: { sort: 1 } });
  const swimlanes = await ReactiveCache.getSwimlanes({ boardId, archived: false }, { sort: { sort: 1 } });
  const listById = {};
  const listRecords = new Map(lists.map(list => [list._id, list]));
  lists.forEach(l => { listById[l._id] = l.title; });
  const swById = {};
  swimlanes.forEach(s => { swById[s._id] = s.title; });
  const labelById = {};
  (board.labels || []).forEach(l => { labelById[l._id] = l.name; });
  const wanted = fields && fields.length ? new Set(fields) : null;
  const want = key => !wanted || wanted.has(key);
  const timeFields = format === 'jira' && want('custom-fields')
    ? await ReactiveCache.getCustomFields({ boardIds: boardId, type: 'number' }) : [];
  const estimateMapping = format === 'jira' ? jiraEstimateExportMapping(timeFields, wanted) : null;
  // Each card's releases become its fix versions (jiraScrumMetadata.js).
  const releases = format === 'jira' && want('scrum')
    ? new Map((await require('/models/scrumReleases').default.find({ boardId }, { fields: { _id: 1, boardId: 1, name: 1,
      state: 1, plannedStart: 1, plannedEnd: 1, releasedAt: 1, notes: 1, provenance: 1 } }).fetchAsync()).map(release => [release._id, release]))
    : null;
  const jiraVersionCatalog = releases ? [...releases.values()]
    .filter(release => typeof release.name === 'string' && release.name.trim())
    .map(jiraFixVersion) : [];
  const jiraSprints = format === 'jira' && want('scrum')
    ? await require('/models/scrumSprints').default.find({ boardId,
      state: { $in: ['planned', 'active', 'closed'] } }, {
      fields: { _id: 1, name: 1, goal: 1, state: 1, plannedStart: 1, plannedEnd: 1, startedAt: 1, completedAt: 1, startSnapshot: 1, closeSnapshot: 1, provenance: 1 },
      sort: { name: 1, _id: 1 },
    }).fetchAsync() : [];
  const jiraId = sprint => sprint.provenance?.system === 'jira' && /^\d+$/.test(sprint.provenance.recordId)
    ? sprint.provenance.recordId : undefined;
  const reservedSprintIds = new Set(jiraSprints.map(jiraId).filter(Boolean));
  const jiraLocalSprintIds = [];
  let nextSprintId = 1;
  const jiraSprintsById = new Map(jiraSprints.map(sprint => {
    let id = jiraId(sprint);
    if (!id) {
      while (reservedSprintIds.has(String(nextSprintId))) nextSprintId += 1;
      id = String(nextSprintId++);
      const recordId = sprint.provenance?.system === 'wekan' && sprint.provenance.recordId
        ? sprint.provenance.recordId : sprint._id;
      jiraLocalSprintIds.push({ id, recordId });
    }
    return [sprint._id, {
      id, name: sprint.name, goal: sprint.goal || '',
      state: sprint.state === 'planned' ? 'future' : sprint.state,
      ...(sprint.plannedStart ? { startDate: iso(sprint.plannedStart) } : {}),
      ...(sprint.startedAt && iso(sprint.startedAt) !== iso(sprint.plannedStart)
        ? { activatedDate: iso(sprint.startedAt) } : {}),
      ...(sprint.plannedEnd ? { endDate: iso(sprint.plannedEnd) } : {}),
      ...(sprint.completedAt ? { completeDate: iso(sprint.completedAt) } : {}),
    }];
  }));
  const jiraSprintSnapshots = [];
  if (!pageCardIds) {
    for (const sprint of jiraSprints) {
      if (!['active', 'closed'].includes(sprint.state)) continue;
      const { id } = jiraSprintsById.get(sprint._id);
      const compatible = snapshot => snapshot?.estimateSource !== 'customField' ||
        snapshot.estimateCustomFieldId === estimateMapping?.localFieldId;
      const boundaries = {
        ...sprint,
        startSnapshot: compatible(sprint.startSnapshot) ? sprint.startSnapshot : undefined,
        closeSnapshot: compatible(sprint.closeSnapshot) ? sprint.closeSnapshot : undefined,
      };
      if (!boundaries.startSnapshot && !boundaries.closeSnapshot) {
        if (sprint.startedAt || sprint.completedAt) {
          jiraSprintSnapshots.push({ id, metadataOnly: true });
        }
        continue;
      }
      const { withSnapshotRows } = require('/server/lib/scrumSnapshotStore');
      const { startSnapshot, closeSnapshot } = await withSnapshotRows(boundaries);
      jiraSprintSnapshots.push({ id, startSnapshot, closeSnapshot });
    }
  }
  const includeJiraHistory = format === 'jira' && !cardSelector && want('scrum');
  const snapshotCardIds = new Set();
  const historicalIds = new Set();
  if (includeJiraHistory) {
    for (const { startSnapshot, closeSnapshot } of jiraSprintSnapshots) {
      for (const snapshot of [startSnapshot, closeSnapshot]) {
        for (const row of snapshot?.cards || []) {
          historicalIds.add(row.listId);
          snapshotCardIds.add(row.cardId);
        }
      }
    }
  }
  const cardsQuery = {
    boardId,
    ...(includeJiraHistory && pageCardIds ? notDeleted({})
      : snapshotCardIds.size ? notDeleted({ $or: [{ archived: false }, { _id: { $in: [...snapshotCardIds] } }] })
        : open),
    ...(pageCardIds ? { _id: { $in: pageCardIds } } : {}),
  };
  const cards = await ReactiveCache.getCards(cardSelector ? { $and: [cardsQuery, cardSelector] } : cardsQuery,
    { sort: { sort: 1 } });
  let jiraArchivedSnapshotLists = [];
  if (includeJiraHistory) {
    for (const card of cards) {
      if (card.archived) historicalIds.add(card.listId);
    }
    for (const list of lists) historicalIds.delete(list._id);
    if (historicalIds.size) {
      jiraArchivedSnapshotLists = await ReactiveCache.getLists(notDeleted({
        boardId, archived: true, _id: { $in: [...historicalIds] },
      }), { fields: { _id: 1, title: 1 } });
      for (const list of jiraArchivedSnapshotLists) listById[list._id] = list.title;
    }
  }
  const planning = SCRUM_FORMATS.has(format) && want('scrum') ? await scrumPlanning(boardId) : null;
  // A Wrike status group comes from the board's move-and-complete rules
  // (models/lib/wrikeWorkflow.js), so both Wrike exports read them.
  const workflowRules = WRIKE_FORMATS.has(format) ? await moveCompletionRules(boardId) : null;

  // The rest of a card, read once per board and only when selected. Custom
  // fields reach this export only after server/lib/adminOnlyCustomFields
  // assertFieldExport has let this caller read every value on the board.
  const cardIds = cards.map(c => c._id);
  const comments = want('comments') && cardIds.length
    ? await ReactiveCache.getCardComments(notDeleted({ cardId: { $in: cardIds } }),
      { sort: { createdAt: 1 }, ...(light ? { fields: { cardId: 1, userId: 1, createdAt: 1 } } : {}) }) : [];
  const commentReactions = !light && want('people') && ['jira', 'openproject'].includes(format) && comments.length
    ? await ReactiveCache.getCardCommentReactions({ boardId, cardCommentId: { $in: comments.map(comment => comment._id) } }) : [];
  const reactionsByComment = new Map(commentReactions.map(row => [row.cardCommentId, row.reactions]));
  const checklists = want('checklists') && cardIds.length
    ? await ReactiveCache.getChecklists(notDeleted({ cardId: { $in: cardIds } }), { sort: { sort: 1 } }) : [];
  const attachments = (portableAttachments || ATTACHMENT_FORMATS.has(format)) && want('attachments') && cardIds.length
    ? await ReactiveCache.getAttachments(require('./attachmentSoftDelete').liveAttachments({
      'meta.cardId': { $in: cardIds }, ...(portableAttachments ? { 'meta.boardId': boardId } : {}),
    }), { fields: { _id: 1, name: 1, size: 1, type: 1, 'meta.cardId': 1 } }) : [];
  const checklistItems = checklists.length
    ? await ReactiveCache.getChecklistItems(notDeleted({ checklistId: { $in: checklists.map(c => c._id) } }), { sort: { sort: 1 } }) : [];
  const wantsOpenProjectTimestamp = format === 'openproject' && want('dates');
  const timestampNames = [OPENPROJECT_TEXT_FIELDS.createdAt.name, OPENPROJECT_TEXT_FIELDS.updatedAt.name];
  const openProjectPeopleNames = OPENPROJECT_PERSON_FIELD_KEYS.map(field => OPENPROJECT_TEXT_FIELDS[field].name);
  const wantsOpenProjectPeople = format === 'openproject' && want('people');
  const keepChecklistDetails = ['jira', 'openproject'].includes(format);
  const keepChecklistPeople = keepChecklistDetails && want('people');
  const dedicatedNames = [
    ...(wantsOpenProjectTimestamp ? timestampNames : []),
    ...(wantsOpenProjectPeople ? openProjectPeopleNames : []),
  ];
  const choiceOptions = new Map();
  const definitions = want('custom-fields') || dedicatedNames.length
    ? (await ReactiveCache.getCustomFields({ boardIds: boardId, ...(!want('custom-fields') ? { name: { $in: dedicatedNames }, type: 'text' } : {}) }))
      .map(field => format === 'jira' ? jiraExportDefinition(field) : field).filter(Boolean)
      // Jira's time tracking and estimate carry these already.
      .filter(d => format !== 'jira' || !(d.settings && (d.settings.jiraTimeField || d.settings.jiraEstimateFieldId)))
      .filter(field => {
        if (format === 'openproject' && ['dropdown', 'dropdownMultiSelect'].includes(field.type)) {
          const options = exportDropdownOptions(field);
          if (!options) return false;
          choiceOptions.set(field, options);
        }
        if (format !== 'openproject' || field.type !== 'text' || !timestampNames.includes(field.name)) return true;
        return availableForNamedMapping(field) ? wantsOpenProjectTimestamp : want('custom-fields');
      })
    : [];
  const timeEntriesByCard = new Map();
  if (['jira', 'openproject'].includes(format) && want('dates') && !light && cardIds.length) {
    const TimeEntries = require('/models/timeEntries').default;
    const entries = await TimeEntries.find({ boardId, openProjectTimeRemovedAt: { $exists: false }, cardId: { $in: cardIds }, date: { $type: 'string' }, hours: { $gt: 0, $lte: 1000 } },
      { fields: { cardId: 1, date: 1, hours: 1, userId: 1, note: 1, jiraStartedAt: 1 }, sort: { date: 1, _id: 1 } }).fetchAsync();
    for (const entry of entries) {
      if (!timeEntriesByCard.has(entry.cardId)) timeEntriesByCard.set(entry.cardId, []);
      timeEntriesByCard.get(entry.cardId).push(entry);
    }
  }
  const watchersByCard = new Map();
  const votersByCard = new Map();
  const activeVoterIds = new Set();
  if (want('people') && !light && ['jira', 'openproject'].includes(format)) {
    const activeMembers = new Set((board.members || []).filter(member => member?.isActive === true)
      .map(member => member.userId));
    const boardMemberIds = new Set((board.members || []).map(member => member.userId));
    for (const card of cards) {
      const watchers = [...new Set((Array.isArray(card.watchers) ? card.watchers : [])
        .filter(id => activeMembers.has(id)))];
      if (watchers.length) watchersByCard.set(card._id, watchers);
      if (format === 'jira' && card.vote?.public === true && Array.isArray(card.vote.positive)) {
        const voters = [...new Set(card.vote.positive.filter(id => boardMemberIds.has(id)))];
        voters.filter(id => activeMembers.has(id)).forEach(id => activeVoterIds.add(id));
        if (voters.length) votersByCard.set(card._id, voters);
      }
    }
  }
  const userIds = new Set();
  if (want('people')) cards.forEach(c => [c.userId, ...(c.assignees || []), ...(c.members || [])].forEach(id => id && userIds.add(id)));
  if (keepChecklistPeople) {
    for (const item of checklistItems) if (item.assigneeId) userIds.add(item.assigneeId);
  }
  for (const watchers of watchersByCard.values()) watchers.forEach(id => userIds.add(id));
  for (const voters of votersByCard.values()) voters.forEach(id => userIds.add(id));
  comments.forEach(c => c.userId && userIds.add(c.userId));
  for (const row of commentReactions) {
    for (const reaction of row.reactions || []) for (const id of reaction.userIds || []) userIds.add(id);
  }
  if (want('people')) {
    for (const entries of timeEntriesByCard.values()) {
      for (const entry of entries) if (entry.userId) userIds.add(entry.userId);
    }
  }
  const users = userIds.size ? await ReactiveCache.getUsers({ _id: { $in: [...userIds] } }) : [];
  // Admin Panel / Anonymize export users, for every external format: the names
  // and the cards' and comments' text (CrossBoardExportBleed - only the JSON
  // export anonymized).
  const anonymized = await require('./importExportSecurity').anonymizeExportIdentities({ boardId, users, cards, comments });
  const usersById = new Map(users.map(user => [user._id, user]));
  const username = id => usersById.get(id)?.username;
  const portableReactions = commentId => (reactionsByComment.get(commentId) || []).flatMap(reaction => {
    const point = Number(/^&#(\d{4,6});$/.exec(reaction.reactionCodepoint)?.[1]);
    const authors = [...new Set((reaction.userIds || []).map(username).filter(Boolean))];
    return Number.isInteger(point) && point >= 1000 && point <= 999999 && authors.length
      ? [{ emoji: String.fromCodePoint(point), authors }] : [];
  });
  const eligibleDefinitions = definitions.filter(field => (!anonymized && want('people')) || !isImportedPersonField(field));
  const exportNames = format === 'openproject' ? openProjectJsonFieldNames(eligibleDefinitions)
    : format === 'jira' ? jiraJsonFieldNames(eligibleDefinitions) : new Map();
  const scopedCustomFieldIds = ['jira', 'openproject'].includes(format) && want('custom-fields') && cardSelector
    ? new Set(cards.flatMap(card => (card.customFields || []).map(field => field?._id))) : null;
  const openProjectChoiceCatalogs = format === 'openproject' && want('custom-fields')
    ? definitions.flatMap(field => {
      if (field.adminOnly || !exportNames.has(field._id) || (scopedCustomFieldIds && !scopedCustomFieldIds.has(field._id)) ||
          !['dropdown', 'dropdownMultiSelect'].includes(field.type)) return [];
      const options = field.settings?.dropdownItems || [];
      const choices = options.flatMap(option => {
        const href = openProjectChoicePath(option?.openProjectHref);
        if (!href || isOpenProjectPrincipalPath(href)) return [];
        return { href, title: option.name, ...hierarchyChoiceDetails(href, option) };
      });
      return choices.length === options.length && choices.length &&
        choices.every(choice => choice.href.split('/')[3] === choices[0].href.split('/')[3])
        ? [{ name: exportNames.get(field._id), type: field.type, choices }] : [];
    }) : [];

  const portableDropdownCatalogs = ['jira', 'openproject'].includes(format) && want('custom-fields') ? definitions.flatMap(field => {
    if (!['dropdown', 'dropdownMultiSelect'].includes(field.type) || field.adminOnly ||
        ((anonymized || !want('people')) && isImportedPersonField(field)) ||
        (scopedCustomFieldIds && !scopedCustomFieldIds.has(field._id))) return [];
    const items = field.settings?.dropdownItems || [];
    if (format === 'openproject' && (!exportNames.has(field._id) ||
        items.every(option => option.openProjectHref) ||
        items.some(option => isOpenProjectPrincipalPath(option.openProjectHref)))) return [];
    const hierarchy = format === 'jira' && jiraHierarchyChoices(field);
    const options = items.map(option => {
      if (hierarchy) return hierarchy.get(option._id);
      const href = format === 'openproject' ? openProjectChoicePath(option.openProjectHref) : undefined;
      return href ? { title: option.name, href, ...hierarchyChoiceDetails(href, option) } : option.name;
    }).filter(Boolean);
    return options.length ? [{ name: exportNames.get(field._id) ?? field.name, type: field.type, options }] : [];
  }) : [];

  const portableFieldDefinitions = ['jira', 'openproject'].includes(format) && want('custom-fields')
    ? definitions.flatMap(field => {
      const jiraSourceFieldName = field.settings?.jiraSourceFieldName;
      const kind = jiraPortableFieldType(field);
      const portableChoice = format === 'openproject' && jiraChoiceSchema(kind, field.type);
      const hasJiraSourceName = (format === 'jira' || portableChoice) && validJiraSourceFieldName(jiraSourceFieldName);
      if (field.adminOnly || !PORTABLE_CUSTOM_FIELD_TYPES.includes(field.type) ||
          (cardSelector && ((!SCOPED_PORTABLE_CUSTOM_FIELD_TYPES.includes(field.type) && !hasJiraSourceName && !portableChoice) ||
            !scopedCustomFieldIds.has(field._id))) ||
          ((anonymized || !want('people')) && isImportedPersonField(field)) ||
          !exportNames.has(field._id)) return [];
      const currencyCode = field.type === 'currency' ? portableCurrencyCode(field.settings?.currencyCode) : undefined;
      if (field.type === 'currency' && !currencyCode) return [];
      const jiraFieldType = format === 'jira' ? jiraExportFieldType(field) : portableChoice ? kind : undefined;
      return [{ name: exportNames.get(field._id) ?? field.name, type: field.type,
        ...(jiraFieldType ? { jiraFieldType } : {}),
        ...(hasJiraSourceName ? { jiraSourceFieldName } : {}),
        ...(!cardSelector ? portableCustomFieldDisplay(field) : {}), ...(currencyCode ? { currencyCode } : {}),
        ...(field.type === 'stringtemplate' ? portableStringTemplateSettings(field.settings) : {}) }];
    }) : [];

  const voterUsername = id => {
    const voter = usersById.get(id);
    if (activeVoterIds.has(id) || voter?.authenticationMethod === 'imported') {
      return voter?.username;
    }
  };

  const openProjectClearableFields = format === 'openproject'
    ? [...(want('custom-fields') ? OPENPROJECT_CLEARABLE_JSON_FIELDS : []),
      ...(wantsOpenProjectPeople && !anonymized ? ['reporter', ...Object.keys(OPENPROJECT_PEOPLE_FIELDS)] : [])].flatMap(remote => {
      const fields = definitions.filter(field => field.type === 'text' && field.name === OPENPROJECT_TEXT_FIELDS[remote].name &&
        availableForNamedMapping(field));
      return fields.length === 1 && !fields[0].adminOnly ? [[remote, fields[0]._id]] : [];
    }) : [];
  const nullableOpenProjectWorkNames = new Set(OPENPROJECT_WORK_FIELDS.filter(field => field.nullable).map(field => field.name));
  nullableOpenProjectWorkNames.add(OPENPROJECT_BACKLOG_POSITION_FIELD);
  nullableOpenProjectWorkNames.add(STORY_POINTS_FIELD);
  const phaseFieldId = openProjectClearableFields.find(([remote]) => remote === 'projectPhase')?.[1];
  const clearableSyncFields = format === 'openproject' && want('custom-fields')
    ? Object.entries({ ...OPENPROJECT_READ_ONLY_FIELDS, ...OPENPROJECT_TIME_FIELDS,
      estimate: { name: STORY_POINTS_FIELD, remote: 'openproject:storyPoints', unit: 'points' },
    }).flatMap(([key, spec]) => {
      const { name, remote, unit = 'hours', identityUnit = unit } = spec;
      if (key !== 'duration' && unit !== 'date' && !nullableOpenProjectWorkNames.has(name)) return [];
      const type = ['date', 'text'].includes(unit) ? unit : 'number';
      const fields = definitions.filter(field => field.name === name && field.type === type && availableForNamedMapping(field));
      return fields.length === 1 && !fields[0].adminOnly && exportNames.get(fields[0]._id) === name
        ? [{ key, name, id: fields[0]._id, remote, unit, identityUnit }] : [];
    }) : [];

  const items = cards.map(c => {
    const people = want('people') ? [...(c.assignees || []), ...(c.members || [])].map(username).filter(Boolean) : [];
    const cardChecklists = checklists.filter(cl => cl.cardId === c._id).map(cl => ({
      title: cl.title,
      items: checklistItems.filter(it => it.checklistId === cl._id).map(it => {
        const assignee = keepChecklistPeople ? username(it.assigneeId) : undefined;
        const due = keepChecklistDetails && want('dates') ? iso(it.dueAt) : undefined;
        return { title: it.title, done: Boolean(it.isFinished), ...(due ? { due } : {}), ...(assignee ? { assignee } : {}) };
      }),
    }));
    const customFields = Object.create(null);
    for (const [remote, fieldId] of openProjectClearableFields) {
      if (openProjectHasClearedLink(c, remote, fieldId)) customFields[OPENPROJECT_TEXT_FIELDS[remote].name] = null;
    }
    const customFieldTypes = Object.create(null);
    for (const { key, name, id, remote, unit, identityUnit } of clearableSyncFields) {
      if (openProjectHasClearedMappedValue(c, key, id, remote, identityUnit)) {
        customFields[name] = null;
        if (unit === 'date') customFieldTypes[name] = 'openProjectDerivedDate';
      }
    }
    const openProjectCommentKeys = Object.create(null);
    const openProjectPairNames = Object.create(null);
    const openProjectHiddenPrincipalFields = [];
    const openProjectChoiceLinks = Object.create(null);
    const openProjectEmptyChoiceResources = Object.create(null);
    for (const field of buildCustomFieldsWD(c.customFields, definitions)) {
      if ((anonymized || !want('people')) && isImportedPersonField(field.definition)) continue;
      const value = field.trueValue;
      const { type, settings } = field.definition;
      const name = exportNames.get(field._id) ?? field.definition.name;
      let scalarType = type === 'number' ? openProjectExportNumberType(settings) : settings?.openProjectScalarType;
      if (type === 'date') scalarType = openProjectExportDateType(settings);
      else if (type === 'text') scalarType = openProjectExportTextType(field.definition);
      if (['jira', 'openproject'].includes(format) && type === 'stringtemplate') {
        if (isPortableStringTemplateValue(field.value)) {
          customFieldTypes[name] = type;
          customFields[name] = field.value;
        }
        continue;
      }
      const multi = type === 'dropdownMultiSelect' && Array.isArray(field.value);
      const jiraTextKind = format === 'jira' && type === 'text' ? jiraExportFieldType(field.definition) : undefined;
      if (format === 'jira' && type === 'number' && (value === null || Number.isFinite(value))) {
        customFieldTypes[name] = 'number';
        customFields[name] = value;
        continue;
      }
      if (jiraTextKind) {
        if (value === null || typeof value === 'string') {
          customFieldTypes[name] = settings?.openProjectLink ? 'openProjectLink' : jiraTextKind;
          customFields[name] = jiraTextValue(jiraTextKind, value);
        }
        continue;
      }
      if (format === 'jira' && type === 'date') {
        const dateTime = jiraExportDateType(settings) === 'jiraDateTime';
        const day = exportDay(value);
        const date = dateTime && day ? iso(value) : day;
        if (date || value === null) {
          customFieldTypes[name] = dateTime ? 'jiraDateTime' : 'date';
          customFields[name] = value === null ? null : date;
        }
        continue;
      }
      const hierarchy = format === 'jira' && type === 'dropdown' && jiraHierarchyChoices(field.definition);
      if (format === 'jira' && type === 'dropdown' && (settings?.jiraCascade === true || hierarchy)) {
        const nameOfChoice = field.value === '' ? '' : hierarchy?.get(field.value) ?? settings.dropdownItems?.find(item => item._id === field.value)?.name;
        const selection = jiraCascadeSelection(nameOfChoice);
        if (selection !== undefined) {
          customFieldTypes[name] = 'jiraCascade';
          customFields[name] = selection;
        }
        continue;
      }
      if (format === 'jira' && (type === 'dropdown' || multi)) {
        const options = new Map((settings?.dropdownItems || []).map(item => [item._id, item.name]));
        const selected = multi ? field.value.map(id => options.get(id))
          : [field.value === '' ? '' : options.get(field.value)];
        if (selected.every(option => typeof option === 'string')) {
          customFieldTypes[name] = jiraExportFieldType(field.definition) || type;
          customFields[name] = multi ? selected : selected[0];
        }
        continue;
      }
      const options = choiceOptions.get(field.definition);
      const selected = options && openProjectSelectedOptions(options, type, field.value);
      if (options && !selected) continue;
      // Explicit clears still belong to their original field/comment pair.
      if (format === 'openproject' && settings?.openProjectCommentKey) {
        openProjectCommentKeys[name] = settings.openProjectCommentKey;
        const shared = pairedExportName(field.definition);
        if (name === field.definition.name && shared !== name) openProjectPairNames[name] = shared;
      }
      const emptyChoice = selected?.length === 0;
      if (!emptyChoice && (value === undefined || value === null || value === '')) {
        if (field._id === phaseFieldId && (value === null || value === '')) customFields[name] = null;
        if (format === 'openproject') {
          if ((value === null && ['Integer', 'Float', 'Boolean', 'String', 'openProjectDate',
            'date', 'DateTime', 'openProjectDerivedDate', 'openProjectFormattable', 'openProjectLink'].includes(scalarType)) ||
              (value === '' && ['String', 'openProjectFormattable'].includes(scalarType))) {
            customFields[name] = value;
            customFieldTypes[name] = scalarType;
          } else if (value === null && type === 'number' && !scalarType && nullableOpenProjectWorkNames.has(name)) {
            customFields[name] = null;
          } else if (value === null && type === 'text' && !scalarType && name === OPENPROJECT_TEXT_FIELDS.duration.name) {
            customFields[name] = null;
          }
        }
        continue;
      }
      if (['trello', 'trellozip'].includes(format) && ['number', 'currency'].includes(type)) {
        customFieldTypes[name] = 'number';
      }
      if (format === 'openproject') {
        if (scalarType) customFieldTypes[name] = scalarType;
        else if (type === 'currency') customFieldTypes[name] = type;
        else if (['dropdown', 'dropdownMultiSelect'].includes(type)) customFieldTypes[name] = type;
      }
      if (selected) {
        // Keep each choice intact, including names containing commas.
        if (emptyChoice) {
          const resources = [...options.values()].map(item => openProjectChoicePath(item.openProjectHref)?.split('/')[3]).filter(Boolean);
          if (!resources.length && settings?.openProjectEmptyChoiceResource) resources.push(settings.openProjectEmptyChoiceResource);
          if (resources.length) openProjectEmptyChoiceResources[name] = [...new Set(resources)];
          customFields[name] = multi ? [] : '';
          continue;
        }
        let hiddenPrincipal = false;
        const links = selected.map(option => {
          const href = openProjectChoicePath(option?.openProjectHref);
          const hideReference = isOpenProjectPrincipalPath(href) && (Boolean(anonymized) || !want('people'));
          hiddenPrincipal ||= hideReference;
          return { title: option.name, ...(href && !hideReference ? { href } : {}),
            ...hierarchyChoiceDetails(href, option) };
        });
        customFields[name] = multi ? links.map(link => link.title) : links[0].title;
        if (hiddenPrincipal) openProjectHiddenPrincipalFields.push(name);
        if (links.some(link => link.href)) openProjectChoiceLinks[name] = links;
      } else {
        customFields[name] = value;
      }
    }
    const dueComplete = ['jira', 'openproject'].includes(format)
      ? (want('dates') && typeof c.dueComplete === 'boolean' ? c.dueComplete : undefined)
      : (c.dueAt && c.dueComplete ? true : undefined);
    return {
      ...(format === 'jira' ? { jiraEstimate: jiraEstimateExportValue(c, estimateMapping) } : {}),
      ...(format === 'jira' ? { timetracking: jiraTimeTrackingExport(c, timeFields, wanted) } : {}),
      ...(format === 'jira' && !light && !anonymized && want('description') && c.jiraRemoteLinks?.length
        ? { jiraRemoteLinks: c.jiraRemoteLinks } : {}),
      ...(format === 'jira' && !light && !anonymized && want('comments') && c.jiraIssueHistory?.length
        ? { jiraIssueHistory: want('people') ? c.jiraIssueHistory : c.jiraIssueHistory.map(({ author, ...event }) => event) } : {}),
      ...(jiraSprintsById.has(c.scrum?.sprintId) ? { jiraSprint: jiraSprintsById.get(c.scrum.sprintId) } : {}),
      ...(jiraSprintsById.size && c.scrum?.pastSprintIds?.length ? {
        jiraPastSprints: c.scrum.pastSprintIds.map(id => jiraSprintsById.get(id)).filter(sprint => sprint?.state === 'closed'),
      } : {}),
      ...(format === 'jira' ? { jiraScrum: jiraScrumMetadataExport(c, listRecords.get(c.listId), wanted, releases) } : {}),
      ...(planning && c.scrum ? { scrum: { sprintId: c.scrum.sprintId || undefined,
        releaseIds: require('./scrum').cardReleaseIds(c.scrum), backlogRank: c.scrum.backlogRank ?? undefined } } : {}),
      cardId: c._id,
      ...(c.archived ? { archived: true } : {}),
      ...(attachments.length ? {
        [portableAttachments ? 'attachmentRefs' : 'attachments']: attachments.filter(att => att.meta?.cardId === c._id)
          .map(att => ({ id: att._id, name: att.name, size: att.size, type: att.type, ...(portableAttachments ? { cardId: c._id } : {}) })),
      } : {}),
      listId: c.listId,
      ...(['kanboard', 'taiga'].includes(format) ? { swimlaneId: c.swimlaneId } : {}),
      title: c.title,
      description: light ? '' : c.description || '',
      listTitle: listById[c.listId] || '',
      swimlaneTitle: swById[c.swimlaneId] || 'Default',
      dueAt: iso(c.dueAt),
      ...(dueComplete !== undefined ? { dueComplete } : {}),
      ...(c.color ? { color: c.color } : {}),
      labelIds: c.labelIds || [],
      labels: (c.labelIds || []).map(id => labelById[id]).filter(Boolean),
      ...(want('dates') ? { startAt: iso(c.startAt), endAt: iso(c.endAt), createdAt: iso(c.createdAt) } : {}),
      ...(['jira', 'openproject'].includes(format) && want('dates') ? { receivedAt: iso(c.receivedAt), reminderAt: iso(c.reminderAt) } : {}),
      ...(want('dates') && ['jira', 'openproject', 'trello', 'trellozip'].includes(format) ? { modifiedAt: iso(c.modifiedAt) } : {}),
      ...(want('people') ? {
        owner: people[0], assignees: people.slice(1), creator: username(c.userId), requestedBy: c.requestedBy || undefined,
      } : {}),
      ...(watchersByCard.has(c._id) ? { watchers: watchersByCard.get(c._id).map(username).filter(Boolean) } : {}),
      ...(!anonymized && votersByCard.has(c._id) ? { voters: votersByCard.get(c._id).map(voterUsername).filter(Boolean) } : {}),
      ...(want('subtasks') && c.parentId ? { parentCardId: c.parentId } : {}),
      // Card dependencies, for formats with relations of their own (Redmine).
      ...(want('dependencies') && Array.isArray(c.cardDependencies) && c.cardDependencies.length ? {
        dependencies: c.cardDependencies.filter(dep => dep && dep.cardId).map(dep => ({ cardId: dep.cardId, type: dep.type })),
      } : {}),
      ...(['jira', 'openproject'].includes(format) && c.cardKind ? { cardKind: c.cardKind } : {}),
      ...(['jira', 'openproject'].includes(format) && c.listId && c.flow?.splitDoneListId === c.listId ? { splitDone: true } : {}),
      ...(c.flow?.blocked ? { blocked: true, ...(c.flow.blockedReason ? {
        blockedReason: anonymized ? rewriteMentionsInText(c.flow.blockedReason, anonymized.byUsername) : c.flow.blockedReason,
      } : {}) } : {}),
      // How the card repeats, for formats with a repeat rule (models/lib/recurrenceMap.js).
      ...(want('dates') && ['daily', 'weekly', 'monthly'].includes(c.recurrenceInterval) ? { recurrence: c.recurrenceInterval } : {}),
      // Hours spent, for formats with a place for tracked time (Super Productivity).
      ...(want('dates') && (Number(c.spentTime) > 0 || (format === 'openproject' && c.spentTime === 0))
        ? { spentTime: Number(c.spentTime) } : {}),
      ...(timeEntriesByCard.has(c._id) ? { timeEntries: timeEntriesByCard.get(c._id).map(entry => ({
        date: entry.date, hours: entry.hours,
        ...(format === 'jira' && entry.jiraStartedAt ? { jiraStartedAt: entry.jiraStartedAt } : {}),
        ...(want('people') && entry.userId ? { author: username(entry.userId) } : {}),
        ...(!anonymized && want('comments') && entry.note ? { note: entry.note } : {}),
      })) } : {}),
      ...(comments.length ? { comments: comments.filter(cm => cm.cardId === c._id)
        // A light comment is only counted; its text is read with its page.
        .map(cm => ({ text: light ? '\u00b7' : cm.text, author: username(cm.userId), date: iso(cm.createdAt),
          ...(['jira', 'openproject'].includes(format) && !light ? {
            id: cm._id, parentId: cm.parentId,
            author: want('people') ? username(cm.userId) : undefined,
            date: want('dates') ? iso(cm.createdAt) : undefined,
            ...(reactionsByComment.has(cm._id) ? { reactions: portableReactions(cm._id) } : {}),
          } : {}),
          ...(format === 'openproject' && !light && !anonymized && cm.openProjectJournal
            ? { openProjectJournal: cm.openProjectJournal, includeJournalAuthor: want('people') } : {}),
          ...(format === 'openproject' && !light && !anonymized && cm.openProjectActivityDetailLengths?.length
            ? { openProjectActivityDetailLengths: cm.openProjectActivityDetailLengths } : {}),
        })) } : {}),
      ...(cardChecklists.length ? { checklists: cardChecklists } : {}),
      // A card that came from mail keeps its sender, recipients and
      // Message-ID in an .mbox - not when Admin Panel anonymizes the export,
      // since they name people.
      ...((format === 'mbox' || format === 'outlook') && !anonymized && want('people') && c.email && c.email.from ? { email: {
        from: { name: c.email.from.name || '', address: c.email.from.address || '' },
        to: Array.isArray(c.email.to) ? c.email.to : [],
        // Without brackets: the export boundary reads "<id@host>" as a tag.
        messageId: String(c.email.messageId || '').replace(/^<|>$/g, ''), at: iso(c.email.at),
      } } : {}),
      ...(Object.keys(customFields).length ? { customFields } : {}),
      ...(Object.keys(openProjectPairNames).length ? { openProjectPairNames } : {}),
      ...(Object.keys(openProjectCommentKeys).length ? { openProjectCommentKeys } : {}),
      ...(Object.keys(customFieldTypes).length ? { customFieldTypes } : {}),
      ...(openProjectHiddenPrincipalFields.length ? { openProjectHiddenPrincipalFields } : {}),
      ...(Object.keys(openProjectChoiceLinks).length ? { openProjectChoiceLinks } : {}),
      ...(Object.keys(openProjectEmptyChoiceResources).length ? { openProjectEmptyChoiceResources } : {}),
    };
  });
  const scopedLabelIds = format === 'jira' && want('labels') && cardSelector
    ? new Set(items.flatMap(item => item.labelIds)) : null;
  return { board, lists, swimlanes, jiraEstimateMapping: estimateMapping, jiraSprintSnapshots,
    ...(['jira', 'openproject'].includes(format) && cardSelector ? { scoped: true } : {}),
    ...(['jira', 'openproject'].includes(format) && cardSelector ? {
      scopedList: listRecords.get(cardSelector.listId),
      scopedSwimlane: swimlanes.find(lane => lane._id === cardSelector.swimlaneId),
    } : {}),
    ...(format === 'jira' && want('scrum') ? {
      jiraListCategories: lists.filter(list => !cardSelector || list._id === cardSelector.listId)
        .map(list => ({ title: list.title, category: list.scrum?.category ?? null })),
    } : {}),
    ...(format === 'jira' && !cardSelector && want('scrum') && board.jiraProjectStatuses?.length
      ? { jiraProjectStatuses: board.jiraProjectStatuses } : {}),
    ...(format === 'jira' && !cardSelector && want('description') && board.jiraProjectIdentity
      ? { jiraProjectIdentity: board.jiraProjectIdentity } : {}),
    ...(format === 'jira' && !cardSelector && want('description') && board.jiraProjectCategory
      ? { jiraProjectCategory: board.jiraProjectCategory } : {}),
    ...(jiraArchivedSnapshotLists.length ? { jiraArchivedSnapshotLists } : {}),
    ...(jiraLocalSprintIds.length ? { jiraLocalSprintIds } : {}),
    ...(['jira', 'openproject', 'kanboard'].includes(format) && !cardSelector && want('description') && typeof board.description === 'string'
      ? { projectDescription: anonymized ? rewriteMentionsInText(board.description, anonymized.byUsername) : board.description } : {}),
    ...(openProjectChoiceCatalogs.length ? { openProjectChoiceCatalogs } : {}),
    ...(portableDropdownCatalogs.length ? { portableDropdownCatalogs } : {}),
    ...(portableFieldDefinitions.length ? { portableFieldDefinitions } : {}),
    ...(['jira', 'openproject'].includes(format) && !cardSelector && want('description') && typeof board.announcement?.body === 'string'
      ? { portableAnnouncement: {
        enabled: board.announcement.enabled === true,
        body: anonymized ? rewriteMentionsInText(board.announcement.body, anonymized.byUsername) : board.announcement.body,
        updatedAt: iso(board.announcement.updatedAt),
      } } : {}),
    ...(format === 'openproject' && !cardSelector && want('labels') && board.labels?.length
      ? { openProjectBoardLabels: board.labels.map(({ name, color }) => ({ name, color })) } : {}),
    ...(format === 'jira' && want('labels') ? {
      ...(!cardSelector ? { jiraBoardLabels: Object.values(labelById).filter(Boolean) } : {}),
      jiraLabelColors: (board.labels || []).filter(label => label.name && label.color &&
        (!scopedLabelIds || scopedLabelIds.has(label._id))).map(({ name, color }) => ({ name, color })),
      jiraProjectComponents: (board.labels || []).filter(label => label.name && label.jiraComponent &&
        (!scopedLabelIds || scopedLabelIds.has(label._id)))
        .map(({ name, jiraComponent }) => ({ name, ...jiraComponentMetadata(jiraComponent) })),
    } : {}),
    ...(jiraVersionCatalog.length ? { jiraVersionCatalog,
      ...(!cardSelector ? { jiraProjectVersions: jiraVersionCatalog } : {}),
    } : {}),
    ...(!cardSelector && jiraSprintsById.size ? { jiraProjectSprints: [...jiraSprintsById.values()] } : {}),
    ...(planning ? { scrumSprints: planning.sprints, scrumReleases: planning.releases } : {}),
    ...(workflowRules ? { workflowRules } : {}),
    items: items.map(item => gateItem(item, wanted)) };
}

// A text export a page of cards at a time (server/lib/renderExternalExport.js
// streams the formats that are a sequence of independent parts): the board's
// card ids are read first, then each page is collected and passed through the
// export boundary as the whole document is, so only one page is in memory.
// With { paged: true } each page also carries the board's light references
// and its place (models/lib/exportPaging.js), for the formats whose rows refer
// to other cards; { byList: true } orders the cards list by list, as the
// formats that group by list write them. There is always at least one page,
// so a formatter writes its head and tail for an empty board too.
export async function* externalExportPages(boardId, format, fields, pageSize = 500, options = {}) {
  const { secureTransfer } = require('/server/lib/secureTransfer');
  const context = { direction: 'export', source: `export:${format}` };
  let all = null;
  let jiraSprintSnapshots;
  let jiraArchivedSnapshotLists;
  let jiraLabelColors;
  let portableDropdownCatalogs;
  let portableFieldDefinitions;
  let jiraProjectComponents;
  let openProjectChoiceCatalogs;
  let ids;
  let scopedOutlineLists, scopedLanes;
  // The board's, lists' and swimlanes' titles pass the boundary as the cards
  // do, on every page as in buildExternalExport below.
  const safeTitle = doc => (doc && typeof doc.title === 'string'
    ? Object.assign(Object.create(Object.getPrototypeOf(doc)), doc, { title: secureTransfer(doc.title, context) }) : doc);
  const safeParts = collected => ({ board: safeTitle(collected.board),
    lists: (collected.lists || []).filter(list => !scopedOutlineLists || scopedOutlineLists.has(list._id)).map(safeTitle),
    swimlanes: (collected.swimlanes || []).filter(lane => !scopedLanes || scopedLanes.has(lane._id)).map(safeTitle) });
  if (options.paged) {
    const light = await collect(boardId, fields, format, null, true, options.cardSelector);
    all = secureTransfer(light.items, context);
    if (options.cardSelector && format === 'kanboard') {
      scopedOutlineLists = new Set(all.map(item => item.listId));
      if (options.cardSelector.listId) scopedOutlineLists.add(options.cardSelector.listId);
      const lanes = new Set(all.map(item => item.swimlaneId));
      if (options.cardSelector.swimlaneId) lanes.add(options.cardSelector.swimlaneId);
      scopedLanes = lanes;
    }
    if (options.cardSelector && options.byList === 'lists') {
      scopedOutlineLists = new Set(all.map(item => item.listId));
      if (options.cardSelector.listId) scopedOutlineLists.add(options.cardSelector.listId);
    }
    jiraSprintSnapshots = light.jiraSprintSnapshots;
    jiraLabelColors = light.jiraLabelColors;
    portableDropdownCatalogs = light.portableDropdownCatalogs;
    portableFieldDefinitions = light.portableFieldDefinitions;
    jiraProjectComponents = light.jiraProjectComponents;
    jiraArchivedSnapshotLists = light.jiraArchivedSnapshotLists?.map(safeTitle);
    openProjectChoiceCatalogs = light.openProjectChoiceCatalogs;
    const paging = require('./exportPaging');
    // `order`: a format's own order of the cards (Teamwork's task tree).
    if (options.order) all = options.order(all);
    // 'lists': in the board's list order, as the outlines group them;
    // true: in the order the cards first name their lists (Todoist).
    if (options.byList === 'lists') all = paging.byListOrder(all, paging.listTitlesOf(safeParts(light).lists, all));
    // 'listIds': by list id, for the documents that nest cards in their lists.
    else if (options.byList === 'listIds') all = paging.byListIdOrder(all, (light.lists || []).map(l => l._id));
    // 'listIdsThenTitles': a card of a list that is not exported by its list's title (Nullboard).
    else if (options.byList === 'listIdsThenTitles') {
      all = paging.byListIdOrder(all, (light.lists || []).map(l => l._id), item => String(item.listTitle || 'List'));
    }
    else if (options.byList) all = paging.byFirstListOrder(all, item => item.listTitle || '');
    ids = all.map(item => item.cardId);
  } else {
    const query = format === 'kanboard' ? notDeleted({ boardId }) : { boardId, archived: false };
    const selector = options.cardSelector ? { $and: [query, options.cardSelector] } : query;
    ids = (await ReactiveCache.getCards(selector, { sort: { sort: 1 }, fields: { _id: 1 } })).map(c => c._id);
  }
  const pages = Math.max(1, Math.ceil(ids.length / pageSize));
  for (let n = 0; n < pages; n += 1) {
    const pageIds = ids.slice(n * pageSize, (n + 1) * pageSize);
    // eslint-disable-next-line no-await-in-loop
    const collected = await collect(boardId, fields, format, pageIds, false, options.cardSelector, options.portableAttachments);
    // A page is in the order of its ids (the board's order, or list by list).
    const rank = new Map(pageIds.map((id, i) => [id, i]));
    const items = secureTransfer(collected.items, context).sort((a, b) => rank.get(a.cardId) - rank.get(b.cardId));
    yield { ...collected, ...safeParts(collected), items, jiraSprintSnapshots: n === 0 ? jiraSprintSnapshots : undefined,
      jiraArchivedSnapshotLists: n === 0 ? jiraArchivedSnapshotLists : undefined, scoped: Boolean(options.cardSelector),
      ...(format === 'openproject' && all ? { openProjectChoiceCatalogs, portableDropdownCatalogs, portableFieldDefinitions } : {}),
      ...(format === 'jira' && all ? { jiraLabelColors, jiraProjectComponents, portableDropdownCatalogs, portableFieldDefinitions } : {}),
      ...(all ? { page: { all, offset: n * pageSize, first: n === 0, last: n === pages - 1 } } : {}) };
  }
}

export async function buildExternalExport(boardId, format, fields, cardSelector) {
  const formatter = formatters[format];
  if (!formatter) return null;
  const { secureTransfer } = require('/server/lib/secureTransfer');
  const context = { direction: 'export', source: `export:${format}` };
  // A JSON document is checked as it is sent. A formatter that writes a
  // document of its own - OPML, Leo's XML, Markdown, CSV - returns text in that
  // format's syntax, which is not HTML: passing the finished document through
  // the HTML sanitizer stripped its markup (OPML's <outline text="..."> lost
  // every card), logged its own tags as unsafe markup on every export, and held
  // a whole board to the size of one string.
  const jiraView = ['jiraxml', 'jirarss', 'jiracommentrss', 'jiracsv', 'jiraexcelcsv', 'jirahtml', 'jiraword'].includes(format);
  const collected = await collect(boardId, fields, jiraView ? 'jira' : format, undefined, false, cardSelector,
    format === 'jiraxml');
  if (cardSelector && format === 'kanboard') {
    const listIds = new Set(collected.items.map(item => item.listId));
    const laneIds = new Set(collected.items.map(item => item.swimlaneId));
    // An explicitly selected container belongs in the document even when
    // there are no cards. The collections below already belong to this board.
    if (cardSelector.listId) listIds.add(cardSelector.listId);
    if (cardSelector.swimlaneId) laneIds.add(cardSelector.swimlaneId);
    collected.lists = collected.lists.filter(list => listIds.has(list._id));
    collected.swimlanes = collected.swimlanes.filter(lane => laneIds.has(lane._id));
  }
  const formatted = formatter(collected);
  if (typeof formatted !== 'string') return secureTransfer(formatted, context);
  // A text document is made again from the board's values passed through the
  // boundary: the cards (plain objects collect builds) and the board's, lists'
  // and swimlanes' titles. The board, its lists and swimlanes are collection
  // documents with helpers, so each keeps its prototype and gets a checked
  // title - the boundary refuses a non-plain object as a whole.
  const safeTitle = doc => (doc && typeof doc.title === 'string'
    ? Object.assign(Object.create(Object.getPrototypeOf(doc)), doc, { title: secureTransfer(doc.title, context) }) : doc);
  return formatter({ ...collected, board: safeTitle(collected.board), lists: (collected.lists || []).map(safeTitle),
    swimlanes: (collected.swimlanes || []).map(safeTitle), items: secureTransfer(collected.items, context) });
}
