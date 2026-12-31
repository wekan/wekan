import { restorePortableAttachmentComment, restorePortableAttachmentLinks } from './lib/portableAttachments';
import { membersMode, membersMappingFor, importedPeople } from '/models/lib/importMembersMode';
import { Random } from 'meteor/random';
import { Meteor } from 'meteor/meteor';
import { ReactiveCache } from '/imports/reactiveCache';
import Activities from '/models/activities';
import Boards from './boards';
import Cards from '/models/cards';
import Lists from '/models/lists';
import Swimlanes from '/models/swimlanes';
import { CARD_COLORS, LABEL_COLORS } from '/models/metadata/colors';
import {
  importedCustomFieldValues,
  planImportedCustomFields,
  planImportedLabels,
  planImportedLinks,
  planImportedTask,
  importedDate,
} from '/models/lib/importedTaskPlan';
import { normalizeDependency } from '/models/metadata/dependencies';
const { normalizeScrumTransfer } = require('./lib/scrumTransfer');
const { taskCardId } = require('./lib/externalScrumPlanning');
const { importedColumnTypes, importedStatusHint, importedSyncCard } = require('./lib/importSyncMappings');
import CustomFields from '/models/customFields';
import { plannedBoardFields, writeImportedEntity } from '/models/lib/importPipeline';
import {
  insertImportedChecklists,
  insertImportedComments,
  recordImportLosses,
} from '/models/lib/importedCardChildren';

// Creates a WeKan board from a Kanboard export.
//
// Kanboard's JSON-RPC API (getBoard / getAllTasks) or a hand-assembled object of
// the shape below is accepted. Kanboard "columns" become WeKan lists, "tasks"
// become cards, swimlanes are preserved, task tags become board labels and the
// task owner becomes the card member (when mapped):
//
//   {
//     "board":     { "name": "..." },                         // optional
//     "columns":   [ { "title": "Backlog" }, ... ],           // optional (derived from tasks if absent)
//     "swimlanes": [ { "name": "Default" }, ... ],            // optional
//     "tasks": [ { "title", "description", "column_name", "swimlane_name",
//                  "date_due", "owner_id"|"owner_name"|"owner_username",
//                  "tags": [ ... ],
//                  "date_started", "date_end", "archived", "color", "spent_hours",
//                  "checklists": [ { "title", "items": [ { "title", "done" } ] } ],
//                  "comments": [ { "text", "author", "date" } ] }, ... ]
//   }
//
// What each task becomes is decided by models/lib/importedTaskPlan.js, which
// plain-Node tests exercise; this class only performs the inserts.
// The sign-in an import was given for its attachment files
// (models/lib/importAttachmentAuth.js), held beside the creator rather than on
// it, so nothing that reads the creator - the import run, a log - can see it.
const attachmentAuth = new WeakMap();

export class KanboardCreator {
  constructor(data, source = 'kanboard') {
    this.source = source;
    if (data && data.attachmentAuth) attachmentAuth.set(this, data.attachmentAuth);
    // Parser and planner losses, recorded once the board exists.
    this.losses = [];
    this._nowDate = new Date();
    // Who the file's people become - chosen users, placeholders, or the
    // person importing - the same for every source (models/lib/importMembersMode.js).
    this.membersMode = membersMode(data);
    this.members = membersMappingFor(data, () => Meteor.userId());
    this.lists = Object.create(null);
    this.listIdsByColumn = [];
    this.swimlanes = Object.create(null);
    this.cardIds = [];
    this.customFieldIds = Object.create(null);
    // The import selection (#1173). Raw external documents are not pruned of
    // Scrum data before parsing, so the creator leaves the parsed planning
    // out when Scrum settings were not selected.
    const fields = data && Array.isArray(data.importFields)
      ? data.importFields.filter(field => typeof field === 'string') : [];
    this.wantsScrum = fields.length === 0 || fields.includes('scrum');
    this.wantsWorklogPeople = fields.length === 0 || (fields.includes('dates') && fields.includes('people'));
    // A parser's attachments are nested in its tasks, where the pruning of
    // models/lib/importParts.js does not reach.
    this.wantsAttachments = fields.length === 0 || fields.includes('attachments');
  }

  _now(dateString) {
    if (dateString) {
      // Kanboard often uses unix timestamps (seconds) for dates.
      if (/^\d+$/.test(String(dateString))) {
        return new Date(parseInt(dateString, 10) * 1000);
      }
      return new Date(dateString);
    }
    if (!this._nowDate) this._nowDate = new Date();
    return this._nowDate;
  }

  _user(key) {
    if (key && this.members[key]) return this.members[key];
    return Meteor.userId();
  }

  _tasks(data) {
    if (Array.isArray(data)) return data;
    return data.tasks || [];
  }

  peopleForMapping(board) {
    const tasks = this._tasks(board);
    const actors = this.source === 'planka' && board.activities?.flatMap(action => [action.actor, action.member].filter(Boolean));
    const people = importedPeople(actors?.length ? [...tasks, { watchers: actors }] : tasks, { includeWorklogs: this.wantsWorklogPeople });
    if (['username', 'numbered'].includes(this.membersMode)) {
      const byId = new Map(tasks.filter(task => task?.owner_id)
        .map(task => [String(task.owner_id), task.owner_username || '']));
      const unverified = new Set(this.source === 'planka' ? board.unverifiedNames : []);
      for (const person of people) {
        if (byId.has(person.key)) person.username = byId.get(person.key);
        if (unverified.has(person.key)) person.username = '';
      }
    }
    return people;
  }

  _columnNames(data) {
    if (data.columns && data.columns.length) {
      return data.columns.map(c => c.title || c.name).filter(Boolean);
    }
    // Derive the column order from the tasks.
    const names = [];
    for (const task of this._tasks(data)) {
      const name = task.column_name || task.column || 'Imported';
      if (!names.includes(name)) names.push(name);
    }
    return names.length ? names : ['Imported'];
  }

  _swimlaneNames(data) {
    if (data.swimlanes && data.swimlanes.length) {
      return data.swimlanes.map(s => s.name || s.title).filter(Boolean);
    }
    const names = [];
    for (const task of this._tasks(data)) {
      const name = task.swimlane_name || task.swimlane || 'Default';
      if (!names.includes(name)) names.push(name);
    }
    return names.length ? names : ['Default'];
  }

  async createBoard(data) {
    const title =
      (data.board && (data.board.name || data.board.title)) ||
      `Imported Kanboard Board ${this._now()}`;
    const announcement = this.source === 'openproject' && data.board?.announcement;
    const boardToCreate = {
      ...plannedBoardFields(this),
      ...(['openproject', 'businessmapapi', 'kanboard', 'planka'].includes(this.source) && typeof data.board?.description === 'string' && data.board.description.trim()
        ? { description: data.board.description } : {}),
      ...(this.source === 'kanboard' && data.columns?.some(column => column.policy) ? { allowsListPolicies: true } : {}),
      ...(this.source === 'openproject' ? {
        ...(typeof data.board?.allowsListPolicies === 'boolean' ? { allowsListPolicies: data.board.allowsListPolicies } : {}),
        ...(typeof data.board?.allowsSplitLists === 'boolean' ? { allowsSplitLists: data.board.allowsSplitLists } : {}),
        ...(data.board?.personWipLimit ? { personWipLimit: data.board.personWipLimit } : {}),
      } : {}),
      ...(announcement ? { announcement: {
        ...announcement, updatedAt: announcement.updatedAt ? new Date(announcement.updatedAt) : this._now(),
      } } : {}),
      archived: false,
      color: this.source === 'openproject' && data.board?.color ? data.board.color : 'belize',
      ...(this.source === 'openproject' && data.board?.customThemeColors
        ? { customThemeColors: data.board.customThemeColors } : {}),
      createdAt: this._now(),
      labels: [],
      members: [
        {
          userId: Meteor.userId(),
          wekanId: Meteor.userId(),
          isActive: true,
          isAdmin: true,
          isNoComments: false,
          isCommentOnly: false,
          swimlaneId: false,
        },
      ],
      modifiedAt: this._now(),
      permission: 'private',
      ...(this.source === 'planka' && data.board?.subscribed ? { watchers: [{ userId: this._user(), level: 'watching' }] } : {}),
      ...(this.source === 'planka' && typeof data.board?.showCardCounter === 'boolean'
        ? { allowsCardCounterList: data.board.showCardCounter } : {}),
      slug: 'board',
      stars: 0,
      title,
    };
    // Placeholders are members of the board, inactive and with no rights, so
    // they show in its member list for an admin to map to real users.
    for (const userId of this.placeholderIds || []) {
      boardToCreate.members.push({ userId, wekanId: userId, isActive: false, isAdmin: false,
        isNoComments: false, isCommentOnly: false, swimlaneId: false });
    }
    // Tags -> board labels, black unless the source gives a color: on the tag
    // itself (Kanri), or in the board's `label_colors` { name: color } (Taiga's
    // tags_colors, already mapped to WeKan label colors).
    const sourceColors = data.label_colors && typeof data.label_colors === 'object' ? data.label_colors : {};
    const catalog = ['openproject', 'planka'].includes(this.source) ? data.boardLabels || [] : [];
    const importedLabels = new Map(catalog.map(label => [label.name, label]));
    for (const label of planImportedLabels(this._tasks(data), LABEL_COLORS)) {
      if (!importedLabels.has(label.name)) importedLabels.set(label.name, label);
    }
    for (const { name, color } of importedLabels.values()) {
      const named = Object.prototype.hasOwnProperty.call(sourceColors, name) ? sourceColors[name] : undefined;
      const chosen = color === 'black' && LABEL_COLORS.includes(named) ? named : color;
      boardToCreate.labels.push({ _id: Random.id(6), color: chosen, name });
    }

    // A blocked card's Blocked field is shown only where the board shows it
    // (Board Settings / Card): on, when the import has a blocked card.
    if (this._tasks(data).some(task => task && task.blocked === true)) {
      boardToCreate.allowsBlockedOnCard = true;
      boardToCreate.allowsBlockedOnMinicard = true;
    }
    if (this.resumeBoard) {
      const board = this.resumeBoard;
      if (!board.description && boardToCreate.description) {
        await Boards.direct.updateAsync({ _id: board._id, description: { $in: [null, ''] } },
          { $set: { description: boardToCreate.description } });
      }
      const labels = boardToCreate.labels.filter(label => !board.labels?.some(row => row.name === label.name));
      const members = boardToCreate.members.filter(member => this.placeholderIds.includes(member.userId));
      if (labels.length || members.length) {
        await Boards.direct.updateAsync(board._id, { $push: {
          ...(labels.length ? { labels: { $each: labels } } : {}),
          ...(members.length ? { members: { $each: members } } : {}),
        } });
      }
      return board._id;
    }
    const boardId = await Boards.direct.insertAsync(boardToCreate);
    if (this.importWorkspaceName) {
      await require('/server/lib/importWorkspace').placeImportedBoards(this._user(), [boardId], this.importWorkspaceName);
    }
    await Activities.direct.insertAsync({
      activityType: 'importBoard',
      boardId,
      createdAt: this._now(),
      source: { id: boardId, system: 'Kanboard' },
      userId: this._user(),
    });
    return boardId;
  }

  async createSwimlanes(data, boardId) {
    let sort = 0;
    const laneColors = this.source === 'openproject'
      ? new Map((data.swimlanes || []).map(lane => [lane.name, lane.color])) : new Map();
    for (const name of this._swimlaneNames(data)) {
      if (this.resumeBoard && this.swimlanes[name]) { sort += 1; continue; }
      const kanboardId = this.importSyncSource?.type === 'kanboard' && data.swimlanes?.[sort]?.kanboardId;
      const color = laneColors.get(name);
      const swimlaneId = await Swimlanes.direct.insertAsync({
        ...(kanboardId ? { kanboardId } : {}),
        archived: false,
        boardId,
        createdAt: this._now(),
        title: name,
        sort,
        ...(color ? { color } : {}),
      });
      this.swimlanes[name] = swimlaneId;
      sort += 1;
    }
  }

  // A column's limit: `wip_limit` (Obsidian Kanban's "## Lane (5)") or
  // Kanboard's own `task_limit`; 0 or nothing is no limit.
  _columnLimit(column) {
    if (column?.wipLimit) return column.wipLimit;
    const limit = column ? Number(column.wip_limit ?? column.task_limit) : NaN;
    return Number.isInteger(limit) && limit > 0 ? { value: limit, enabled: true, soft: false } : undefined;
  }

  _importStatusId(data, title, index) {
    const key = ['deck', 'kanboard'].includes(this.source) ? index : title;
    return data.importStatusIds && Object.hasOwn(data.importStatusIds, key) ? data.importStatusIds[key] : undefined;
  }

  async createLists(data, boardId) {
    let sort = 0;
    for (const name of this._columnNames(data)) {
      if (this.resumeBoard) {
        const existing = ['kanboard', 'deck'].includes(this.source) ? this.listIdsByColumn[sort] : this.lists[name];
        if (existing) {
          this.lists[name] = existing;
          sort += 1;
          continue;
        }
      }
      const columns = Array.isArray(data.columns) ? data.columns : [];
      const column = (columns[sort]?.title || columns[sort]?.name) === name
        ? columns[sort] : columns.find(c => (c.title || c.name) === name);
      const wipLimit = this._columnLimit(column);
      const { color, cardsUseListColor, policy, split } = ['openproject', 'kanboard'].includes(this.source) ? column || {} : {};
      const listId = await Lists.direct.insertAsync({
        archived: false,
        boardId,
        createdAt: this._now(),
        title: name,
        sort,
        ...importedStatusHint(this.importSyncSource, (this.source === 'openproject' || importedColumnTypes.includes(this.source)) &&
          this._importStatusId(data, name, sort)),
        ...(wipLimit ? { wipLimit } : {}),
        ...(color ? { color } : {}),
        ...(typeof cardsUseListColor === 'boolean' ? { cardsUseListColor } : {}),
        ...(policy ? { policy } : {}),
        ...(typeof split === 'boolean' ? { split } : {}),
      });
      this.lists[name] = listId;
      this.listIdsByColumn[sort] = listId;
      sort += 1;
    }
  }

  async createCards(board, boardId) {
    if (Meteor.isServer && this.source === 'planka' && this.wantsAttachments &&
        (board.board?.background || board.tasks.some(task => task.attachments?.some(file => !file.link)))) {
      const { withPlankaFiles } = require('/models/lib/apiImport/planka');
      const { apiImportRequest } = require('/server/lib/apiImportRequest');
      const transfer = this.plankaTransfer;
      const request = transfer ? transfer.request(apiImportRequest) : apiImportRequest;
      await withPlankaFiles(attachmentAuth.get(this), request, async auth => {
        attachmentAuth.set(this, { ...auth, transfer });
        try { await this.writeCards(board, boardId); }
        finally { attachmentAuth.delete(this); }
      });
    } else {
      await this.writeCards(board, boardId);
    }
  }

  async writeCards(data, boardId) {
    const board = await ReactiveCache.getBoard(boardId);
    const firstSwimlane = Object.values(this.swimlanes)[0];
    const tasks = this._tasks(data);
    const fieldIds = await this.createCustomFields(tasks, boardId, data.openProjectChoiceCatalogs, data.portableDropdownCatalogs, data.portableFieldDefinitions);
    const cardIds = this.cardIds;
    const items = new Map();
    const links = [];
    for (let index = 0; index < tasks.length; index += 1) {
      if (this.importAborted) throw new Meteor.Error('import-aborted');
      if (this.kanboardJob) {
        Object.assign(this.kanboardJob, { card: index + 1, cards: tasks.length });
        await this.kanboardJob.checkpoint();
      }
      if (this.plankaTransfer) {
        Object.assign(this.plankaTransfer, { card: index + 1, cards: tasks.length, file: null, bytes: 0, attempt: 0 });
        await this.plankaTransfer.checkpoint();
      }
      const task = tasks[index];
      const columnName = task.column_name || task.column || this._columnNames(data)[0];
      const sourceListId = ['deck', 'kanboard'].includes(this.source) && Number.isSafeInteger(task.column_index)
        ? this.listIdsByColumn[task.column_index] : undefined;
      const swimlaneName = task.swimlane_name || task.swimlane || 'Default';
      const plan = planImportedTask(task, { members: this.members, allowedColors: CARD_COLORS, source: this.source,
        boardMemberIds: (board.members || []).filter(m => m.isActive !== false).map(m => m.userId) });
      let cardSource = this.importSyncSource;
      if (importedColumnTypes.includes(cardSource?.type)) {
        const state = this._importStatusId(data, columnName, task.column_index);
        if (state) cardSource = { ...cardSource, projectKey: cardSource.projectKey + '/' + state };
      }
      const cardToCreate = {
        ...plan.card,
        ...importedSyncCard(cardSource, task.externalId),
        boardId,
        dateLastActivity: this._now(),
        listId: sourceListId || this.lists[columnName] || Object.values(this.lists)[0],
        swimlaneId: this.swimlanes[swimlaneName] || firstSwimlane,
        // Source order: parsers emit tasks in the order the source shows them.
        sort: index,
        userId: this._user(),
        labelIds: [],
      };
      if (this.whiteboard && index === 0) {
        cardToCreate.drawings = [{ ...this.whiteboard, _id: Random.id(), updatedAt: this._now() }];
      }
      // Keep the values read by the API import
      // so the normal three-way merge can distinguish a rename from a local edit.
      if ([
        'asana', 'azuredevopsapi', 'basecamp', 'businessmapapi', 'clickupapi', 'fizzyapi',
        'kanboard', 'kanbanflow', 'linearapi', 'meistertaskapi', 'mondayapi',
        'mslistsapi', 'notionapi', 'onenote', 'openproject', 'planeapi',
        'plannerapi', 'quireapi', 'redmineapi', 'taiga', 'teamworkapi', 'ticktickapi', 'todoistapi', 'wrikeapi', 'youtrackapi', 'zenkit',
      ].includes(cardToCreate.syncSourceType)) {
        cardToCreate.syncLastSource = {
          title: plan.card.title,
          ...(['azuredevopsapi', 'kanboard'].includes(cardToCreate.syncSourceType) && Number.isFinite(task.spentTime)
            ? { spentTime: task.spentTime } : {}),
          // Keep explicit clears ('') distinct from missing or invalid dates.
          ...(typeof task.startDate === 'string'
            ? { startDate: task.startDate } : {}),
          ...(typeof task.dueDate === 'string'
            ? { dueDate: task.dueDate } : {}),
          ...(typeof task.due_complete === 'boolean' ? { dueComplete: task.due_complete } : {}),
        };
        if (cardToCreate.syncSourceType === 'redmineapi') {
          const { isCalendarDate } = require('/models/lib/listSyncIssueDueDates');
          if (isCalendarDate(task.date_started)) cardToCreate.syncLastSource.startDate = task.date_started;
          if (isCalendarDate(task.date_due)) cardToCreate.syncLastSource.dueDate = task.date_due;
        }
        if (cardToCreate.syncSourceType === 'asana') {
          if (plan.card.startAt) cardToCreate.syncLastSource.startDate = plan.card.startAt.toISOString();
          if (plan.card.dueAt) cardToCreate.syncLastSource.dueDate = plan.card.dueAt.toISOString();
        }
        if (typeof task.description === 'string') {
          if (cardToCreate.syncSourceType !== 'notionapi') {
            cardToCreate.syncLastSource.description = plan.card.description;
          } else if (Meteor.isServer && !task.notionBodyOmitted) {
            const { setSyncDescriptionBaseline } = require('/models/lib/listSyncTextMerge');
            setSyncDescriptionBaseline(cardToCreate.syncLastSource, 'notionapi', plan.card.description);
          }
        }
      }
      if (this.source === 'openproject' && task.cardKind) cardToCreate.cardKind = task.cardKind;
      if (this.source === 'openproject' && task.splitDone && cardToCreate.listId) {
        cardToCreate.flow = { ...cardToCreate.flow, splitDoneListId: cardToCreate.listId };
      }
      if (cardToCreate.archived) cardToCreate.archivedAt = this._now();
      for (const t of task.tags || []) {
        const name = typeof t === 'string' ? t : t.name;
        const label = name && (board.labels || []).find(l => l.name === name);
        if (label) cardToCreate.labelIds.push(label._id);
      }
      if (cardToCreate.labelIds.length && [
        'azuredevopsapi', 'businessmapapi', 'fizzyapi', 'kanboard', 'linearapi', 'meistertaskapi', 'notionapi', 'planeapi', 'plannerapi',
        'quireapi', 'redmineapi', 'teamworkapi', 'youtrackapi', 'zenkit',
      ].includes(cardToCreate.syncSourceType)) {
        cardToCreate.syncLabelIds = [...cardToCreate.labelIds];
      }
      if (plan.memberIds.length) cardToCreate.members = plan.memberIds;
      if (this.source === 'planka' && task.plankaSubscribed) cardToCreate.watchers = [this._user()];
      if (plan.watcherIds.length) cardToCreate.watchers = plan.watcherIds;
      if (plan.unwatchedCount) {
        this.losses.push({ path: `/tasks/${index}/watchers`,
          reason: `${plan.unwatchedCount} watcher(s) are not members of this board and do not watch the card` });
      }
      const importedValues = importedCustomFieldValues(task, this.customFieldPlan);
      if (Meteor.isServer && cardToCreate.syncSourceType === 'kanboard' && importedValues.length) {
        const { kanboardFieldBaselines } = require('/models/lib/kanboardFieldSync');
        cardToCreate.syncLastSource.kanboardFields = kanboardFieldBaselines(importedValues, fieldIds);
      }
      const values = importedValues.map(({ name, value }) => ({ _id: fieldIds[name], value }));
      if (values.length) cardToCreate.customFields = values;
      const existing = this.importedCards?.get(task.externalId);
      if (existing) {
        const { fillImportedCard, missingImportedComments } = require('/server/lib/apiBoardReimport');
        await fillImportedCard(existing, cardToCreate);
        if (plan.comments.length) plan.comments = await missingImportedComments(boardId, existing._id, plan.comments);
        cardToCreate.syncSourceKey = existing.syncSourceKey;
      }
      const cardId = existing?._id || await writeImportedEntity(Cards, cardToCreate, {
        preserveModifiedAt: true,
        preserveEmptyStrings: !!cardToCreate.syncLastSource,
      });
      cardIds[index] = cardId;
      if (Meteor.isServer && !existing && task.worklogs?.length) {
        const TimeEntries = require('/models/timeEntries').default;
        const { jiraTimeEntries } = require('/models/lib/jiraTimeEntries');
        for (const entry of jiraTimeEntries(task.worklogs, this.members, cardToCreate.spentTime)) {
          await TimeEntries.insertAsync({ ...entry, cardId, boardId });
        }
      }
      let syncChecklist;
      if (Meteor.isServer && cardToCreate.syncSourceKey && cardSource.type === 'planka' && plan.checklists.length) {
        const { importedPlankaChecklists } = require('/server/lib/plankaSyncChecklists');
        syncChecklist = importedPlankaChecklists(task, cardToCreate.syncSourceKey, cardId, plan.checklists);
      } else if (Meteor.isServer && cardToCreate.syncSourceKey && plan.checklists.length === 1) {
        const { importedChecklistIdentity } = require('/server/lib/listSyncChecklists');
        syncChecklist = importedChecklistIdentity(cardSource.type, task, cardToCreate.syncSourceKey, cardId, plan.checklists[0]);
      }
      if (!existing || syncChecklist) {
        await insertImportedChecklists(plan.checklists, { boardId, cardId, now: this._now(), syncChecklist,
          missingOnly: Boolean(existing),
          onItem: this.source !== 'planka' ? undefined : (item, itemId, checklistId, sort) => {
            const remote = task.plankaChecklists?.[sort]?.items[item.sort]?.externalId;
            if (remote) items.set(remote, { cardId, checklistId, checklistItemId: itemId });
            if (item.linkedCard) links.push({ cardId, itemId, target: item.linkedCard });
          },
        });
      }
      const urls = await this.createAttachments(task.attachments, { boardId, cardId, index, syncSourceKey: cardToCreate.syncSourceKey });
      const comments = this.hackerNewsComments ? this.hackerNewsComments(index) : urls && Object.keys(urls).length
        ? plan.comments.map(comment => restorePortableAttachmentComment(comment, urls)) : plan.comments;
      await insertImportedComments(comments, { boardId, cardId, now: this._now(), importerId: this._user(),
        keepSyncIds: ['github', 'taiga', 'openproject', 'redmineapi', 'kanboard', 'quireapi', 'youtrackapi', 'businessmapapi', 'basecamp', 'fizzyapi', 'planka', 'focalboardapi', 'vikunjaapi'].includes(this.source) && !!cardToCreate.syncSourceKey });
      // Reactions WeKan could not keep (models/lib/importedReactions.js).
      const unknown = plan.comments.reduce((sum, c) => sum + (c.reactionsUnknown || 0), 0);
      const unmapped = plan.comments.reduce((sum, c) => sum + (c.reactionsUnmapped || 0), 0);
      if (unknown) {
        this.losses.push({ path: `/tasks/${index}/comments/reactions`,
          reason: `${unknown} reaction(s) with an emoji WeKan cannot store (a shortcode it does not know, or several code points) are not imported` });
      }
      if (unmapped) {
        this.losses.push({ path: `/tasks/${index}/comments/reactions`,
          reason: `${unmapped} reaction(s) of people not mapped to a WeKan user are not imported` });
      }
      if (urls && Object.keys(urls).length) {
        const description = restorePortableAttachmentLinks(cardToCreate.description, urls);
        if (description !== cardToCreate.description) {
          // Rewritten attachment URLs are generated locally, not user edits.
          await Cards.direct.updateAsync(cardId, {
            $set: { description },
            ...(cardToCreate.syncLastSource ? { $unset: { 'syncLastSource.description': 1 } } : {}),
          }, { getAutoValues: false });
        }
      }
    }
    await this.createLinks(tasks, cardIds);
    if (Meteor.isServer && this.source === 'planka') {
      const { finishPlankaBoard } = require('/server/lib/plankaBoardDetails');
      const ids = new Map(tasks.map((task, i) => [task.externalId, cardIds[i]]));
      await finishPlankaBoard(this, data, board, ids, items, links, attachmentAuth.get(this));
    }
  }

  // The files of a GitHub / GitLab / Gitea / Forgejo issue
  // (models/lib/issueAttachments.js), and those a Deck, OpenProject or Asana
  // export names: downloaded through the import's SSRF guard, which validates
  // every redirect hop (FollowBleed), with the import's sign-in where the
  // service needs one (models/lib/importAttachmentAuth.js), and written like
  // every upload, so the after-upload hook stores them in Admin Panel /
  // Attachments / Default Storage and checks their type and size. A file that
  // can not be fetched is recorded as a loss of the import, never fatal.
  async createAttachments(attachments, { boardId, cardId, index, syncSourceKey }, download) {
    if (!Meteor.isServer || !this.wantsAttachments || !Array.isArray(attachments) || !attachments.length) return;
    const urls = Object.create(null);
    const Attachments = require('/models/attachments').default;
    const downloadImportAttachment = download || require('/models/lib/importAttachmentDownload').downloadImportAttachment;
    const planka = this.source === 'planka';
    const existing = new Map();
    const legacy = [];
    const remoteKey = {
      github: 'syncUrl', deck: 'deckId', kanboard: 'kanboardFileId', redmineapi: 'redmineId',
      openproject: 'syncUrl', taiga: 'syncUrl', fizzyapi: 'syncUrl',
      planka: 'plankaId', vikunjaapi: 'vikunjaId',
    }[this.source];
    const matchLegacy = ['github', 'redmineapi', 'kanboard'].includes(this.source);
    if (remoteKey && this.resumeBoard) {
      const { liveAttachments } = require('/models/lib/attachmentSoftDelete');
      const files = await ReactiveCache.getAttachments(liveAttachments({ 'meta.boardId': boardId, 'meta.cardId': cardId }));
      for (const file of files) {
        const id = file.meta?.[remoteKey];
        if (id) existing.set(id, file._id);
        else if (matchLegacy && file.meta?.source === 'import') legacy.push(file);
      }
    }
    for (const att of attachments) {
      await this.plankaTransfer?.checkpoint();
      if (this.importAborted) throw new Meteor.Error('import-aborted');
      await this.kanboardJob?.checkpoint();
      const lost = reason => this.losses.push({ path: `/tasks/${index}/attachments`, reason: `${att.name || 'attachment'}: ${reason}` });
      try {
        let remoteId = this.source === 'github' ? att.url
          : this.source === 'deck' && att.deck ? String(att.deck.id)
          : remoteKey === 'syncUrl' ? att.path : remoteKey && att[remoteKey];
        if (this.source === 'fizzyapi' && syncSourceKey && !att.file) {
          const { planFizzyAttachments } = require('/server/lib/fizzySyncAttachments');
          const [transfer] = planFizzyAttachments({ attachments: [att] }, [], syncSourceKey, attachmentAuth.get(this)?.url);
          remoteId = transfer?.syncUrl;
        }
        if (remoteId && existing.has(remoteId)) {
          if (planka && att.cover) await Cards.direct.updateAsync({ _id: cardId, boardId, coverId: { $in: [null, ''] } },
            { $set: { coverId: existing.get(remoteId) } });
          continue;
        }
        // Earlier imports did not keep file IDs. Consume a matching imported
        // file once so distinct same-name files are still counted separately.
        if (matchLegacy && remoteId && !att.file) {
          const match = legacy.findIndex(file => file.name === att.name && (file.size === att.size || (this.source === 'github' && !att.size)));
          if (match >= 0) {
            legacy.splice(match, 1);
            continue;
          }
        }
        if (this.source === 'kanboard' && !att.file) {
          const { writeKanboardFile } = require('/server/lib/kanboardAttachment');
          const result = await writeKanboardFile(attachmentAuth.get(this), att, {
            userId: this._user(), meta: { boardId, cardId, source: 'import', kanboardFileId: att.kanboardFileId },
          }, this.kanboardJob);
          if (result.skipped) lost(result.skipped);
          continue;
        }
        const downloaded = await downloadImportAttachment(this.source, att, attachmentAuth.get(this), { transfer: this.plankaTransfer });
        if (downloaded.lost) {
          lost(downloaded.lost);
          continue;
        }
        const meta = { boardId, cardId, source: 'import' };
        if (remoteId && (remoteKey !== 'syncUrl' || this.source === 'github' || (this.source === 'fizzyapi' && syncSourceKey && !att.file))) {
          meta[remoteKey] = remoteId;
        }
        if (this.source === 'taiga' && syncSourceKey && !att.file && att.path) {
          const { taigaAttachmentRevision } = require('/models/lib/listSyncIssueDetails');
          meta.syncUrl = att.path;
          meta.taigaSyncSourceKey = syncSourceKey;
          meta.taigaSyncRevision = taigaAttachmentRevision(att);
        } else if (this.source === 'basecamp' && syncSourceKey && !att.file) {
          // The Basecamp parser deduplicates IDs and computes the same revision
          // as List Sync. Only claim files after a successful download.
          meta.syncUrl = att.path;
          meta.basecampSyncSourceKey = syncSourceKey;
          meta.basecampSyncRevision = att.revision;
        } else if (this.source === 'openproject' && syncSourceKey && !att.file && att.revision) {
          const { createHash } = require('node:crypto');
          if (downloaded.buffer.length !== att.size || (att.checksum &&
              createHash(att.checksum.algorithm).update(downloaded.buffer).digest('hex') !== att.checksum.hash)) {
            lost('download does not match the OpenProject attachment');
            continue;
          }
          meta.syncUrl = att.path;
          meta.openProjectSyncSourceKey = syncSourceKey;
          meta.openProjectSyncRevision = att.revision;
        }
        const options = {
          fileName: att.name || 'attachment',
          type: downloaded.type || 'application/octet-stream',
          userId: this._user(),
          meta,
        };
        const fileRef = downloaded.stream
          ? await require('/server/lib/plankaAttachment').storePlankaFile(downloaded, options)
          : await Attachments.writeAsync(downloaded.buffer, options, true);
        if (fileRef?.skipped) { lost(fileRef.skipped); continue; }
        if (remoteId && fileRef?._id) existing.set(remoteId, fileRef._id);
        if (planka && att.cover && fileRef?._id) {
          await Cards.direct.updateAsync({ _id: cardId, boardId, coverId: { $in: [null, ''] } }, { $set: { coverId: fileRef._id } });
        }
        if (att.reference && fileRef?._id) {
          const { generateUniversalAttachmentUrl } = require('/models/lib/universalUrlGenerator');
          urls[att.reference] = generateUniversalAttachmentUrl(fileRef._id);
        }
      } catch (error) {
        if (this.kanboardJob?.cancelled || this.plankaTransfer?.cancelled) throw error;
        lost(`download failed (${(error && error.message) || error})`);
      }
    }
    return urls;
  }

  // One board custom field per source field name (see planImportedCustomFields).
  async createCustomFields(tasks, boardId, openProjectChoiceCatalogs, portableDropdownCatalogs, fieldDefinitions) {
    const fieldSources = openProjectChoiceCatalogs ? [...tasks, { custom_fields: {}, openProjectChoiceCatalogs }] : tasks;
    const customFieldPlan = planImportedCustomFields(fieldSources, portableDropdownCatalogs, { allowLinkedCatalogs: this.source === 'openproject', fieldDefinitions });
    this.customFieldPlan = customFieldPlan.fields;
    this.losses.push(...customFieldPlan.unsupported);
    const ids = this.customFieldIds;
    for (const field of this.customFieldPlan) {
      if (this.resumeBoard && Object.hasOwn(ids, field.name)) continue;
      ids[field.name] = await writeImportedEntity(CustomFields, {
        boardIds: [boardId], name: field.name, type: field.type, settings: field.settings || {},
        showOnCard: false, automaticallyOnCard: false, alwaysOnCard: false,
        showLabelOnMiniCard: false, ...field.display, createdAt: this._now(),
      });
    }
    return ids;
  }

  // Parents and dependencies point at cards of this import, so they are set
  // once every card exists.
  async createLinks(tasks, cardIds) {
    const { parents, dependencies, unsupported } = planImportedLinks(tasks);
    this.losses.push(...unsupported);
    for (const { index, parent } of parents) {
      const selector = this.resumeBoard ? { _id: cardIds[index], parentId: { $in: [null, ''] } } : cardIds[index];
      await Cards.direct.updateAsync(selector, { $set: { parentId: cardIds[parent] } },
        { getAutoValues: !importedDate(tasks[index].date_modified) });
    }
    for (const { index, deps } of dependencies) {
      if (this.resumeBoard) {
        for (const dep of deps) {
          const cardId = cardIds[dep.target];
          await Cards.direct.updateAsync({ _id: cardIds[index], 'cardDependencies.cardId': { $ne: cardId },
            cardDependencies: { $ne: cardId } }, {
            $push: { cardDependencies: normalizeDependency({ cardId, type: dep.type }) },
          });
        }
        continue;
      }
      await Cards.direct.updateAsync(cardIds[index], { $set: {
        cardDependencies: deps.map(dep => normalizeDependency({ cardId: cardIds[dep.target], type: dep.type })),
      } }, { getAutoValues: !importedDate(tasks[index].date_modified) });
    }
  }

  // Sprints, releases, backlog rank and estimate a parser found
  // (models/lib/externalScrumPlanning.js: GitLab iterations and milestones,
  // OpenProject versions and sprints, Asana milestones), written through the
  // same journaled Scrum import stage as Jira and WeKan JSON
  // (server/lib/scrumTransferImport.js), so an interrupted import is
  // recovered like theirs (server/lib/scrumImportRecovery.js). The parser
  // names cards after their task index; here they are the cards just made.
  async createScrumPlanning(board, boardId) {
    if (!Meteor.isServer || !this.wantsScrum || !board.scrumTransfer) return;
    const transfer = board.scrumTransfer;
    const cards = {};
    this.cardIds.forEach((cardId, index) => { if (cardId) cards[taskCardId(index)] = cardId; });
    let settings = transfer.settings;
    const customFields = {};
    if (settings.estimateSource === 'customField') {
      const name = settings.estimateCustomFieldId;
      const field = (this.customFieldPlan || []).find(f => f.name === name);
      if (field && field.type === 'number' && this.customFieldIds[name]) {
        customFields[name] = this.customFieldIds[name];
      } else {
        const { estimateSource, estimateCustomFieldId, estimateUnit, ...rest } = settings;
        settings = rest;
        this.losses.push({ path: `/custom_fields/${name}`,
          reason: `"${name}" is not a numeric field on this board, so it is not the Scrum estimate` });
      }
    }
    const source = this.importSyncSource;
    const releases = source?.type === 'openproject' && source.url.length <= 500
      ? transfer.releases?.map(release => ({
        ...release, provenance: { ...release.provenance, projectId: source.url },
      }))
      : transfer.releases;
    const { importScrumTransfer } = require('/server/lib/scrumTransferImport');
    await importScrumTransfer({ cards, lists: {}, swimlanes: {}, members: {}, customFields },
      { scrumTransfer: { ...transfer, settings, ...(releases ? { releases } : {}) } }, boardId);
  }

  async create(board, currentBoardId) {
    // Checked as a native Scrum transfer before anything is written.
    if (this.wantsScrum && board && board.scrumTransfer) {
      try { normalizeScrumTransfer(board.scrumTransfer); }
      catch (error) { throw new Meteor.Error('invalid-scrum-transfer', error.message); }
    }
    const isSandstorm =
      Meteor.settings && Meteor.settings.public && Meteor.settings.public.sandstorm;
    if (isSandstorm && currentBoardId) {
      const currentBoard = await ReactiveCache.getBoard(currentBoardId);
      await currentBoard.archive();
    }
    // The people of the file nobody chose a user for become placeholders,
    // unless everyone is the person importing (models/lib/importMembersMode.js).
    if (this.resumeBoard) await require('/server/lib/apiBoardReimport').loadApiBoard(this, board);
    this.placeholderIds = [];
    if (Meteor.isServer && this.membersMode !== 'me') {
      const { createImportPlaceholders } = require('/server/lib/importPlaceholderUsers');
      this.placeholderIds = await createImportPlaceholders(this.peopleForMapping(board), this.members, {
        source: this.source, mode: this.membersMode, previous: this.previousPlaceholders,
      });
    }
    const boardId = await this.createBoard(board);
    await this.createSwimlanes(board, boardId);
    await this.createLists(board, boardId);
    if (this.source === 'openproject' && board.board?.commitmentList) {
      const commitmentListId = this.lists[board.board.commitmentList];
      if (commitmentListId) await Boards.updateAsync(boardId, { $set: { commitmentListId } });
    }
    try {
      await this.createCards(board, boardId);
      await this.plankaTransfer?.checkpoint();
    } catch (error) {
      // Keep completed data eligible for the normal missing-only reimport.
      if (this.plankaTransfer?.cancelled || this.kanboardJob?.cancelled) return boardId;
      throw error;
    }
    if (!this.resumeBoard) await this.createScrumPlanning(board, boardId);
    await recordImportLosses({
      source: this.source,
      warnings: board.warnings,
      unsupported: [...(Array.isArray(board.unsupported) ? board.unsupported : []),
        ...(this.wantsScrum && Array.isArray(board.scrumLosses) ? board.scrumLosses : []), ...this.losses],
      boardId,
      boardTitle: board.board && (board.board.name || board.board.title),
      userId: Meteor.userId(),
    });
    return boardId;
  }
}
