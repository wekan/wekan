import { jiraPortableFieldType, validJiraSourceFieldName } from '/models/lib/jiraCustomFieldTypes.js';
import { restorePortableAttachmentComment, restorePortableAttachmentLinks } from '/models/lib/portableAttachments';
import { fieldsCompatible } from '/models/lib/customFieldLinks';
import cardKinds from '/models/lib/cardKinds';
import { importedOpenProjectJournal, isOpenProjectSourceTimestampField, openProjectScopedFieldIdentity } from '/models/lib/openProjectDurations';
import { mergeOpenProjectHierarchyChoices, openProjectChoiceResource } from '/server/lib/openProjectHierarchyChoices';
import { createHash } from 'node:crypto';
import { writeImportedEntity } from '/models/lib/importPipeline';
import { ReactiveCache } from '/imports/reactiveCache';
import Boards from '/models/boards';
import Swimlanes from '/models/swimlanes';
import Lists from '/models/lists';
import Cards from '/models/cards';
import Checklists from '/models/checklists';
import ChecklistItems from '/models/checklistItems';
import CustomFields from '/models/customFields';
import TimeEntries from '/models/timeEntries';
import { gapIsExhausted, sortsAfter } from '/models/lib/insertPosition';
import { importedBlockedFlow, importedDate, planImportedLinks, threadImportedComments } from '/models/lib/importedTaskPlan';
import { insertImportedComments, recordImportLosses } from '/models/lib/importedCardChildren';
import { linkImportedJiraAttachments, jiraWikiAttachmentNameKey } from '/models/lib/jiraWikiMarkup';
import { CARD_COLORS, LABEL_COLORS } from '/models/metadata/colors';
import { isHexColor } from '/models/lib/contrastColor';
import { normalizeDependency } from '/models/metadata/dependencies';
import { CARD_EXPORT_FIELD_KEYS } from '/models/lib/exportFields';
import { RECURRENCES } from '/models/lib/recurrenceMap';
const { jiraTimeEntries } = require('/models/lib/jiraTimeEntries');
const { sumHours } = require('/models/lib/timeEntries');
const { openProjectChoicePath } = require('/models/lib/openProjectVersions');
const { isCalendarDate } = require('/models/lib/listSyncIssueDueDates');
const { importPlacementError } = require('/models/lib/importPlacement');

// Import a WeKan export INTO an existing board, beside the thing whose menu it
// was started from (#1173).
//
// The board importer creates a whole new board from a document. This does the
// other half: a swimlane's menu imports a swimlane BELOW that swimlane, a list's
// menu imports a list after it, a card's menu imports a card below it - into the
// board that is already open, with what is already in it left where it is.
//
// It reads the same document the export writes - `wekan-board-1.0.0`, whatever
// scope it was exported at - so exporting a list and importing it into another
// board is one round trip and not a conversion. It obeys the same `fields`
// selection, and on this side that selection means WHAT TO BRING IN: a document
// full of comments imported with `comments` unticked brings the cards and leaves
// the comments behind.
//
// What it does NOT do is merge. Everything it creates is new, with new ids: an
// import is never an edit of what is already there, so importing the same file
// twice gives two copies rather than a half-updated board nobody can undo.

const isPlainObject = value =>
  value !== null && typeof value === 'object' && !Array.isArray(value);

class ScopedImporter {
  // target: { boardId, swimlaneId?, listId?, cardId?, checklistId? }
  // The kind of target decides what is imported and where it goes.
  constructor(target, doc, options = {}) {
    this._target = target || {};
    this._doc = doc || {};
    this._userId = options.userId;
    this._externalSource = options.externalSource || null;
    this._attachmentAuth = options.attachmentAuth || null;
    this._mappedUserId = options.mappedUserId;
    this._peopleMapping = new Map((options.peopleMapping || []).map(row => [row.source, row.userId]));
    this._fields = options.fields && options.fields.length > 0
      ? new Set(options.fields)
      : null;
    // #1173: given by the .zip upload route - a function that opens a read
    // stream for one attachment, so a large file is piped from the archive
    // instead of arriving as base64 in the document.
    this._attachmentStream = options.attachmentStream || null;
    // Which route asked, for the Admin Panel → Problems record of a refusal.
    this._source = options.source || 'import:scoped';
    // The card whose menu was used, found ON the board by run().
    this._targetCard = null;
    this._targetChecklist = null;
    // Old id -> new id, so a card's checklists and comments find it again.
    this._cardIdMap = {};
    // Where each new card landed, so an attachment's meta points at the list and
    // swimlane it is in NOW rather than the ones it was exported from.
    this._cardListId = {};
    this._cardSwimlaneId = {};
    this._listIdMap = {};
    this._swimlaneIdMap = {};
    this._customFieldOptionsSkipped = 0;
    this._currencyFieldsSkipped = 0;
    this._counts = {
      swimlanes: 0, lists: 0, cards: 0, checklists: 0, comments: 0, attachments: 0,
    };
  }

  hasField(key) { return this._fields === null || this._fields.has(key); }

  _externalScrumFields(record) {
    if (!this._externalSource || !Object.keys(record.scrum || {}).length) return {};
    return { scrum: record.scrum, scrumRevision: 1 };
  }

  _now() { return new Date(); }

  // The document's arrays, defensively: a hand-edited file is a file somebody
  // will import, and an undefined `cards` should not be a stack trace.
  _rows(key) {
    const value = this._doc[key];
    return Array.isArray(value) ? value : [];
  }

  async run() {
    const board = await ReactiveCache.getBoard(this._target.boardId);
    if (!board) throw new Meteor.Error('board-not-found', 'Board not found');
    await this._checkPlacement(board);

    if (this._targetChecklist) {
      // This placement adds content to an existing card instead of creating a new one.
      const { assignedOnlyAllowsCard } = require('/models/lib/boardCardScope');
      if (!assignedOnlyAllowsCard(board, this._userId, this._targetCard)) {
        throw new Meteor.Error('not-authorized', 'Forbidden');
      }
      await require('/server/lib/listPermissionGate').assertListsWritable(this._userId, board,
        [this._targetCard.listId]);
      await this._importChecklists(board);
      return this._counts;
    }

    if (this._target.cardId) await this._importCards(board);
    else if (this._target.listId) await this._importLists(board);
    else if (this._target.swimlaneId) await this._importSwimlanes(board);
    else await this._importSwimlanes(board);

    if (this._externalSource && this._doc.scrumTransfer) await this._importExternalPlanning(board);
    else if (this._externalSource && this._doc.scrumPlanningLossCount) this._counts.scrumSkipped = this._doc.scrumPlanningLossCount;
    if (this._externalSource) await this._reportExternalLosses(board);
    return this._counts;
  }

  async _reportExternalLosses(board) {
    const warnings = this._doc.importWarnings;
    const unsupported = [...this._doc.importUnsupported];
    if (this._counts.attachmentsSkipped) unsupported.push({
      path: '/attachments', reason: `${this._counts.attachmentsSkipped} file(s) could not be imported.`,
    });
    if (this._customFieldOptionsSkipped) unsupported.push({
      path: '/customFields', reason: `The destination board lacked ${this._customFieldOptionsSkipped} of the selected dropdown options.`,
    });
    if (this._currencyFieldsSkipped) unsupported.push({
      path: '/customFields', reason: `${this._currencyFieldsSkipped} currency field(s) had no unambiguous writable destination in the same currency.`,
    });
    if (this._counts.scrumSkipped) unsupported.push({
      path: '/scrum', reason: `${this._counts.scrumSkipped} planning warning(s) or skipped item(s).`,
    });
    const count = warnings.length + unsupported.length;
    if (!count) return;
    this._counts.warnings = count;
    await recordImportLosses({
      source: this._externalSource, warnings, unsupported, boardId: board._id,
      boardTitle: board.title, userId: this._userId,
    });
  }

  async _importExternalPlanning(board) {
    const { scrumTransfer, scrumCardRefs, scrumPlanningLossCount } = this._doc;
    if (!board.hasAdmin(this._userId)) {
      this._counts.scrumSkipped = 1;
      return;
    }
    const newCardId = sourceId => this._cardIdMap[scrumCardRefs ? scrumCardRefs.get(sourceId) : sourceId];
    const sourceLists = this._rows('lists');
    const listsByTitle = new Map(sourceLists.map(list => [list.title, this._listIdMap[list._id]]));
    const sourceTitleById = new Map(sourceLists.map(list => [list._id, list.title]));
    const sourceTitleByCard = new Map(this._rows('cards').map(card => [
      this._cardIdMap[card._id], sourceTitleById.get(card.listId),
    ]));
    const historicalLists = new Map();
    const mapSnapshot = snapshot => {
      const cards = snapshot.cards.flatMap(row => {
        const cardId = newCardId(row.cardId);
        if (!cardId) return [];
        // Jira snapshots carry historical status names. Use an exact inserted
        // list when available, otherwise let the merge resolve a unique title.
        const mapped = listsByTitle.get(row.listId);
        if (mapped) return [{ ...row, cardId, listId: mapped }];
        // A card-scoped Jira import has no imported lists. Its own source
        // status maps to the placement list, while other historical statuses
        // still need an exact title match on the destination board.
        if (this._externalSource === 'jira' && sourceTitleByCard.get(cardId) === row.listId && this._cardListId[cardId]) {
          return [{ ...row, cardId, listId: this._cardListId[cardId] }];
        }
        if (!historicalLists.has(row.listId)) historicalLists.set(row.listId, `status-${historicalLists.size + 1}`);
        return [{ ...row, cardId, listId: historicalLists.get(row.listId) }];
      });
      return { ...snapshot, cards, partial: Boolean(snapshot.partial || cards.length !== snapshot.cards.length),
        missingEstimates: cards.filter(row => row.estimate === null).length,
        totalEstimate: cards.reduce((sum, row) => sum + (row.estimate ?? 0), 0) };
    };
    const sprints = scrumTransfer.sprints.map(sprint => ({
      ...sprint,
      ...(sprint.startSnapshot ? { startSnapshot: mapSnapshot(sprint.startSnapshot) } : {}),
      ...(sprint.closeSnapshot ? { closeSnapshot: mapSnapshot(sprint.closeSnapshot) } : {}),
    }));
    const cards = scrumTransfer.cards.flatMap(row => {
      const id = newCardId(row._id);
      return id ? [{ ...row, _id: id }] : [];
    });
    const { mergeScrumImport } = require('/server/scrum');
    const result = await mergeScrumImport(this._userId, board._id, {
      scrumTransfer: { ...scrumTransfer, sprints, cards },
      lists: [...historicalLists].map(([title, _id]) => ({ _id, title })),
      customFields: this._rows('customFields'),
    }, { preserveModifiedAt: true });
    this._counts.scrumSprints = result.sprints.created.length + result.sprints.matched.length;
    this._counts.scrumReleases = result.releases.created.length + result.releases.matched.length;
    this._counts.scrumSkipped = scrumPlanningLossCount + result.losses.length;
  }

  // ImportPlacementBleed: the list, swimlane, card or checklist the import is placed
  // beside are looked up ON this board - the caller was authorized for the
  // board, not for whatever ids came with it. An id of another board is
  // refused before anything is written, as the REST card create refuses it.
  async _checkPlacement(board) {
    const t = this._target;
    const found = {
      list: t.listId ? await ReactiveCache.getList({ _id: t.listId, boardId: board._id }) : null,
      swimlane: t.swimlaneId ? await ReactiveCache.getSwimlane({ _id: t.swimlaneId, boardId: board._id }) : null,
      card: t.cardId ? await ReactiveCache.getCard({ _id: t.cardId, boardId: board._id }) : null,
      checklist: t.checklistId ? await ReactiveCache.getChecklist({ _id: t.checklistId, boardId: board._id }) : null,
    };
    if (found.checklist && !t.cardId) {
      found.card = await ReactiveCache.getCard({ _id: found.checklist.cardId, boardId: board._id });
    }
    const wrong = importPlacementError({ ...t, boardId: board._id }, found);
    if (wrong) {
      try {
        require('/server/lib/securityLog').record({
          key: 'authz.import-placement', action: 'blocked', source: this._source,
          userId: this._userId || undefined,
          detail: `Import into board ${board._id} refused: ${wrong} is not on that board`,
        });
      } catch (e) { /* logging must never break the guard */ }
      throw new Meteor.Error('error-import-placement', `${wrong} does not belong to this board.`);
    }
    this._targetCard = found.card;
    this._targetChecklist = found.checklist;
  }

  // ── swimlanes ─────────────────────────────────────────────────────────────
  async _importSwimlanes(board) {
    const swimlanes = this._rows('swimlanes');
    if (!swimlanes.length) {
      // A document with no swimlane of its own still has cards to place; put
      // them in the swimlane whose menu was used, or the board's first.
      await this._importLists(board);
      return;
    }

    const existing = await ReactiveCache.getSwimlanes({ boardId: board._id });
    const target = this._target.swimlaneId
      ? existing.find(swimlane => swimlane._id === this._target.swimlaneId)
      : null;
    const sorts = sortsAfter(
      existing.map(swimlane => swimlane.sort),
      target ? target.sort : undefined,
      swimlanes.length,
    );

    for (const [index, swimlane] of swimlanes.entries()) {
      const newId = await Swimlanes.direct.insertAsync({
        archived: false,
        boardId: board._id,
        createdAt: this._now(),
        updatedAt: this._now(),
        title: swimlane.title || 'Swimlane',
        sort: sorts[index],
        ...(swimlane.color ? { color: swimlane.color } : {}),
        ...(swimlane.type ? { type: swimlane.type } : {}),
      });
      this._swimlaneIdMap[swimlane._id] = newId;
      this._counts.swimlanes += 1;
    }

    await this._importLists(board);
  }

  // ── lists ─────────────────────────────────────────────────────────────────
  async _importLists(board) {
    const lists = this._rows('lists');
    const existing = await ReactiveCache.getLists({ boardId: board._id });

    // A swimlane import brings its cards' lists with it, and those lists are
    // usually the board's own - matching by TITLE keeps the cards in the columns
    // they were in instead of adding a second "Doing" beside the first.
    const byTitle = new Map(existing.map(list => [String(list.title || ''), list._id]));

    const target = this._target.listId
      ? existing.find(list => list._id === this._target.listId)
      : null;

    // Only the lists that are not already here get created, and only a LIST
    // import places them relative to the target - a swimlane import is about
    // rows, not columns.
    const toCreate = lists.filter(list =>
      !byTitle.has(String(list.title || '')) || Boolean(this._target.listId));
    const sorts = sortsAfter(
      existing.map(list => list.sort),
      target ? target.sort : undefined,
      toCreate.length,
    );

    let created = 0;
    for (const list of lists) {
      const title = String(list.title || 'List');
      if (!this._target.listId && byTitle.has(title)) {
        this._listIdMap[list._id] = byTitle.get(title);
        continue;
      }
      const newId = await Lists.direct.insertAsync({
        archived: false,
        boardId: board._id,
        createdAt: this._now(),
        updatedAt: this._now(),
        title,
        sort: sorts[created],
        ...(list.color ? { color: list.color } : {}),
        ...(typeof list.width === 'number' ? { width: list.width } : {}),
        ...(typeof list.collapsed === 'boolean' ? { collapsed: list.collapsed } : {}),
        ...(this._externalSource === 'kanboard' && list.wipLimit
          ? { wipLimit: { value: list.wipLimit, enabled: true, soft: false } } : {}),
        ...(['jira', 'openproject'].includes(this._externalSource) && list.wipLimit ? { wipLimit: list.wipLimit } : {}),
        ...(['jira', 'openproject'].includes(this._externalSource) ? {
          ...(list.policy ? { policy: list.policy } : {}),
          ...(typeof list.split === 'boolean' ? { split: list.split } : {}),
        } : {}),
        ...(['jira', 'openproject'].includes(this._externalSource) && typeof list.cardsUseListColor === 'boolean'
          ? { cardsUseListColor: list.cardsUseListColor } : {}),
        ...this._externalScrumFields(list),
      });
      this._listIdMap[list._id] = newId;
      this._counts.lists += 1;
      created += 1;
    }

    await this._importCards(board);
  }

  // ── cards ─────────────────────────────────────────────────────────────────
  async _importCards(board) {
    const cards = this._rows('cards');
    if (!cards.length) {
      if (this._externalSource === 'openproject' && board.hasAdmin(this._userId)) {
        await this._customFieldMap(board, cards);
      }
      return;
    }

    // Where a card lands when the document does not say, or says something this
    // board does not have: the list and swimlane the menu was opened in.
    // Each of these was found on THIS board by _checkPlacement(); a raw id
    // from the request is never written onto a card.
    const targetCard = this._targetCard;
    const targetList = this._target.listId && !targetCard
      ? await ReactiveCache.getList({ _id: this._target.listId, boardId: board._id })
      : null;
    const targetSwimlane = this._target.swimlaneId && !targetCard
      ? await ReactiveCache.getSwimlane({ _id: this._target.swimlaneId, boardId: board._id })
      : null;
    const fallbackListId = (targetList && targetList._id)
      || (targetCard && targetCard.listId)
      || (await ReactiveCache.getLists({ boardId: board._id }, { sort: { sort: 1 } }))[0]?._id;
    const fallbackSwimlaneId = (targetSwimlane && targetSwimlane._id)
      || (targetCard && targetCard.swimlaneId)
      || (await ReactiveCache.getSwimlanes({ boardId: board._id }, { sort: { sort: 1 } }))[0]?._id;

    // A card import goes BELOW the card whose menu was used; everything else
    // lands at the end of the list it belongs to.
    const siblings = await ReactiveCache.getCards({
      boardId: board._id,
      listId: fallbackListId,
      swimlaneId: fallbackSwimlaneId,
      archived: false,
    });
    const sorts = sortsAfter(
      siblings.map(card => card.sort),
      targetCard ? targetCard.sort : undefined,
      cards.length,
    );

    // ListLockBulkBleed: every list a card lands in may refuse the importing
    // role new cards (#4527) - asked for all of them before the first insert.
    // Lists this import created have no exception, so they never refuse.
    await require('/server/lib/listPermissionGate').assertListsWritable(this._userId, board,
      cards.map(card => this._listIdMap[card.listId] || fallbackListId));

    const splitDoneListIds = ['jira', 'openproject'].includes(this._externalSource)
      ? [...new Set(cards.filter(card => card.splitDone === true)
        .map(card => this._listIdMap[card.listId] || fallbackListId).filter(Boolean))]
      : [];
    const splitLists = new Set(splitDoneListIds.length
      ? (await ReactiveCache.getLists({ boardId: board._id, _id: { $in: splitDoneListIds }, split: true })).map(list => list._id)
      : []);
    const customFieldMap = await this._customFieldMap(board, cards);
    const importedCardIds = [];
    const labelBySource = await this._labelMap(board, cards);

    for (const [index, card] of cards.entries()) {
      await this.kanboardJob?.checkpoint();
      await this.plankaTransfer?.checkpoint();
      const listId = this._listIdMap[card.listId] || fallbackListId;
      const swimlaneId = this._swimlaneIdMap[card.swimlaneId] || fallbackSwimlaneId;
      if (!listId || !swimlaneId) continue;

      const toCreate = {
        archived: Boolean(this._externalSource && card.archived === true),
        boardId: board._id,
        listId,
        swimlaneId,
        title: card.title || '',
        sort: sorts[index],
        createdAt: this._now(),
        dateLastActivity: this._now(),
        userId: this._userId,
        labelIds: Array.isArray(card.labelIds)
          ? [...new Set(card.labelIds.map(id => labelBySource.get(id)).filter(Boolean))] : [],
        members: [],
        assignees: [],
        ...this._externalScrumFields(card),
        ...(this._externalSource === 'jira' && this.hasField('description') && card.jiraRemoteLinks?.length
          ? { jiraRemoteLinks: card.jiraRemoteLinks } : {}),
        ...(this._externalSource === 'jira' && this.hasField('comments') && card.jiraIssueHistory?.length
          ? { jiraIssueHistory: card.jiraIssueHistory } : {}),
      };
      const cardKind = cardKinds.cleanCardKind(card.cardKind);
      if (cardKind) toCreate.cardKind = cardKind;
      if (toCreate.archived) toCreate.archivedAt = this._now();
      const blockedFlow = importedBlockedFlow(card.flow?.blocked, card.flow?.blockedReason);
      if (blockedFlow) toCreate.flow = blockedFlow;
      if (card.splitDone === true && splitLists.has(listId)) {
        toCreate.flow = { ...toCreate.flow, splitDoneListId: listId };
      }
      if (this._externalSource && (CARD_COLORS.includes(card.color) || isHexColor(card.color))) toCreate.color = card.color;
      if (this.hasField('description') && card.description) {
        toCreate.description = card.description;
      }
      // Who asked for the card and who assigned it: exported with it, so
      // imported with it. `people` is the section they belong to.
      if (this.hasField('people')) {
        if (card.requestedBy) toCreate.requestedBy = card.requestedBy;
        if (card.assignedBy) toCreate.assignedBy = card.assignedBy;
        const boardMemberIds = new Set((board.members || []).map(member => member.userId));
        if (this._externalSource) {
          const canMap = id => (id === this._userId || board.hasAdmin(this._userId)) && board.isActiveMember(id);
          toCreate.members = (card.members || []).filter(canMap);
          if (this._externalSource === 'openproject') {
            toCreate.assignees = (card.assignees || []).filter(canMap);
          }
          toCreate.watchers = (card.watchers || []).filter(canMap);
        }
        toCreate.requesters = (card.requesters || []).filter(userId => boardMemberIds.has(userId));
        toCreate.assigners = (card.assigners || []).filter(userId => boardMemberIds.has(userId));
      }
      const sourceCreatedAt = this.hasField('dates') ? importedDate(card.createdAt) : null;
      const sourceModifiedAt = this.hasField('dates') ? importedDate(card.modifiedAt) : null;
      if (this.hasField('dates')) {
        toCreate.createdAt = sourceCreatedAt || toCreate.createdAt;
        if (sourceModifiedAt) toCreate.modifiedAt = sourceModifiedAt;
        for (const key of ['receivedAt', 'startAt', 'dueAt', 'endAt']) {
          if (card[key]) toCreate[key] = new Date(card[key]);
        }
        const reminderAt = importedDate(card.reminderAt);
        if (reminderAt) toCreate.reminderAt = reminderAt;
        if (typeof card.spentTime === 'number') toCreate.spentTime = card.spentTime;
        if (['jira', 'openproject', 'redmineapi', 'fizzyapi', 'quireapi', 'meistertaskapi', 'businessmapapi', 'plannerapi'].includes(this._externalSource) && typeof card.dueComplete === 'boolean') {
          toCreate.dueComplete = card.dueComplete;
        } else if (this._externalSource && card.dueComplete && toCreate.dueAt) {
          toCreate.dueComplete = true;
        }
        if (RECURRENCES.includes(card.recurrenceInterval)) {
          toCreate.recurrenceInterval = card.recurrenceInterval;
          toCreate.lastRecurrenceAt = this._now();
        }
        if (typeof card.isOvertime === 'boolean') toCreate.isOvertime = card.isOvertime;
      }
      if (this.hasField('voting') && isPlainObject(card.vote)) toCreate.vote = card.vote;
      if (this.hasField('poker') && isPlainObject(card.poker)) toCreate.poker = card.poker;
      if (customFieldMap.size && Array.isArray(card.customFields)) {
        const mapped = card.customFields
          .map(field => {
            const match = customFieldMap.get(field?._id);
            if (!match) return null;
            const { source, destination } = match;
            const value = this._mappedCustomFieldValue(source, destination, field.value);
            if (this._externalSource && destination.type === 'dropdown' && field.value && value === undefined) {
              this._customFieldOptionsSkipped++;
            }
            if (this._externalSource && destination.type === 'dropdownMultiSelect' && Array.isArray(field.value) &&
                Array.isArray(value) && value.length < field.value.length) {
              this._customFieldOptionsSkipped += field.value.length - value.length;
            }
            return value === undefined ? null : { _id: destination._id, value };
          })
          .filter(Boolean);
        if (mapped.length) toCreate.customFields = mapped;
      }

      const entries = this._worklogEntries(board, card, toCreate.spentTime);
      if (entries.length) toCreate.spentTime = Math.max(toCreate.spentTime || 0, sumHours(entries));
      const newCardId = sourceCreatedAt || sourceModifiedAt
        ? await writeImportedEntity(Cards, toCreate, { preserveModifiedAt: true })
        : await Cards.direct.insertAsync(toCreate);
      for (const entry of entries) {
        await TimeEntries.insertAsync({ ...entry, boardId: board._id, cardId: newCardId });
      }
      importedCardIds[index] = newCardId;
      this._cardIdMap[card._id] = newCardId;
      this._cardListId[newCardId] = listId;
      this._cardSwimlaneId[newCardId] = swimlaneId;
      this._counts.cards += 1;
    }

    await this._importCardLinks(cards, importedCardIds);
    await this._importChecklists(board);
    let attachmentUrls;
    if (this._externalSource === 'planka' && this.hasField('attachments') && this._doc.attachments?.length) {
      const { withPlankaFiles } = require('/models/lib/apiImport/planka');
      const { apiImportRequest } = require('/server/lib/apiImportRequest');
      const transfer = this.plankaTransfer;
      const request = transfer ? transfer.request(apiImportRequest) : apiImportRequest;
      attachmentUrls = await withPlankaFiles(this._attachmentAuth, request, auth => this._importAttachments({ ...auth, transfer }));
      await transfer?.checkpoint();
    } else {
      attachmentUrls = await this._importAttachments();
    }
    await this._importComments(board, attachmentUrls);
  }

  async _labelMap(board, cards) {
    const map = new Map();
    if (!this.hasField('labels')) return map;
    const usedIds = new Set(cards.flatMap(card => Array.isArray(card.labelIds) ? card.labelIds : []));
    const source = this._rows('labels').filter(label => usedIds.has(label?._id) &&
      typeof label.name === 'string' && label.name.trim());
    if (!source.length) return map;
    const find = (labels, label) => labels.find(candidate => typeof candidate?.name === 'string' &&
      candidate.name.trim() === label.name.trim() && (!label.color || candidate.color === label.color));
    const attempted = new Set();
    for (const label of source) {
      if (find(board.labels || [], label)) continue;
      const name = label.name.trim();
      const color = LABEL_COLORS.includes(label.color) || isHexColor(label.color) ? label.color : 'black';
      const key = JSON.stringify([name, color]);
      if (attempted.has(key)) continue;
      attempted.add(key);
      await board.addLabel(name, color, undefined, {
        jiraComponent: label.jiraComponent,
        jiraComponentUserIds: this._externalSource === 'jira' ? label.jiraComponentUserIds : undefined,
      });
    }
    const labels = attempted.size ? (await Boards.findOneAsync(board._id))?.labels || [] : board.labels || [];
    for (const label of source) {
      const color = LABEL_COLORS.includes(label.color) || isHexColor(label.color) ? label.color : undefined;
      const match = find(labels, { ...label, color });
      if (match) map.set(label._id, match._id);
    }
    return map;
  }

  _worklogEntries(board, card, spentTime) {
    if (!this.hasField('dates') || !Array.isArray(card.worklogs)) return [];
    const people = this.hasField('people');
    const notes = this.hasField('comments');
    const members = Object.create(null);
    const logs = card.worklogs.filter(Boolean).map(log => {
      const authorName = log.authorName || log.author;
      const author = people && this._externalSource && typeof log.author === 'string' ? log.author.trim() : '';
      if (author) {
        const id = this._mappedUserId || this._peopleMapping.get(author);
        if (id && (id === this._userId || board.hasAdmin(this._userId)) && board.isActiveMember(id)) members[author] = id;
      }
      return {
        seconds: log.seconds,
        day: isCalendarDate(log.day) ? log.day : null,
        ...(typeof log.started === 'string' ? { started: log.started } : {}),
        ...(author ? { author } : {}),
        ...(people && typeof authorName === 'string' ? { authorName } : {}),
        ...(notes && typeof log.note === 'string' ? { note: log.note } : {}),
      };
    });
    return jiraTimeEntries(logs, members, spentTime).filter(entry => entry.hours <= 10000);
  }

  async _importCardLinks(cards, importedCardIds) {
    const subtasks = this.hasField('subtasks');
    const dependencies = this.hasField('dependencies');
    if (!subtasks && !dependencies) return;
    const links = planImportedLinks(cards.map((card, index) => importedCardIds[index] ? {
      ref: card._id,
      parent_ref: subtasks ? card.parentId : undefined,
      dependencies: dependencies && Array.isArray(card.cardDependencies)
        ? card.cardDependencies.map(dep => ({ ref: dep?.cardId, type: dep?.type })) : [],
    } : null));
    for (const { index, parent } of links.parents) {
      await Cards.direct.updateAsync({ _id: importedCardIds[index], boardId: this._target.boardId },
        { $set: { parentId: importedCardIds[parent] } }, { getAutoValues: false });
    }
    for (const { index, deps } of links.dependencies) {
      const edges = deps.map(dep => normalizeDependency({ cardId: importedCardIds[dep.target], type: dep.type }));
      await Cards.direct.updateAsync({ _id: importedCardIds[index], boardId: this._target.boardId },
        { $set: { cardDependencies: edges } }, { getAutoValues: false });
    }
  }

  // The FILES, from the same document. A WeKan export carries each attachment's
  // bytes as base64 under `file` (or, for an old export, a `url` to fetch), and
  // a .zip carries them as files beside the document - the client puts those
  // back on the same `file` field before calling, so there is one path here.
  //
  // This is the board importer's own approach (models/wekanCreator.js): the
  // server-side Meteor-Files `writeAsync`, one attachment at a time, and a
  // failure on one attachment must never abort the rest of the import - a card
  // that arrives without one of its files is worth more than no import at all.
  async _importAttachments(auth = this._attachmentAuth) {
    if (!this.hasField('attachments')) return;
    const rows = this._rows('attachments');
    if (!rows.length) return;

    // Default export, like models/wekanCreator.js imports it.
    const Attachments = require('/models/attachments').default;
    const attachmentUrls = ['jira', 'openproject'].includes(this._externalSource) && (this.hasField('description') || this.hasField('comments')) ? new Map() : null;
    const jiraNamesByCard = new Map();
    if (attachmentUrls && this._externalSource === 'jira') {
      for (const attachment of rows) {
        const name = jiraWikiAttachmentNameKey(attachment.name);
        if (!name) continue;
        if (!jiraNamesByCard.has(attachment.cardId)) jiraNamesByCard.set(attachment.cardId, new Map());
        const names = jiraNamesByCard.get(attachment.cardId);
        names.set(name, (names.get(name) || 0) + (attachment.ambiguousName ? 2 : 1));
      }
    }
    for (const attachment of rows) {
      await this.plankaTransfer?.checkpoint();
      const cardId = this._cardIdMap[attachment.cardId];
      if (!cardId) continue;
      try {
        // A stream if the caller has one: nothing is held whole in memory, and
        // `addFile` underneath it fires the collection's onAfterUpload, so the
        // file lands in the default storage configured in the Admin Panel just
        // as an ordinary upload does.
        if (this._attachmentStream) {
          const stream = this._attachmentStream(attachment);
          if (stream) {
            // Held to the Admin Panel's upload limit, as every imported
            // attachment is (server/lib/importAttachmentStream.js).
            const { writeImportedAttachment } = require('/server/lib/importAttachmentStream');
            const written = await writeImportedAttachment(stream, {
              fileName: attachment.name || 'attachment',
              type: attachment.type,
              userId: this._userId,
              declaredSize: attachment.size,
              meta: {
                boardId: this._target.boardId,
                cardId,
                listId: this._cardListId[cardId],
                swimlaneId: this._cardSwimlaneId[cardId],
                source: 'import',
              },
            });
            if (written && !written.skipped) this._counts.attachments += 1;
            continue;
          }
        }

        if (this._externalSource === 'kanboard' && !attachment.file) {
          const { writeKanboardFile } = require('/server/lib/kanboardAttachment');
          const result = await writeKanboardFile(auth, attachment, {
            userId: this._userId, meta: { boardId: this._target.boardId, cardId, source: 'import',
              listId: this._cardListId[cardId], swimlaneId: this._cardSwimlaneId[cardId] },
          }, this.kanboardJob);
          if (result.skipped) this._counts.attachmentsSkipped = (this._counts.attachmentsSkipped || 0) + 1;
          else this._counts.attachments += 1;
          continue;
        }
        let buffer = null;
        let type = attachment.type;
        if (this._externalSource) {
          const { downloadImportAttachment } = require('/models/lib/importAttachmentDownload');
          const result = await downloadImportAttachment(this._externalSource, attachment, auth, { transfer: this.plankaTransfer });
          if (result.stream) {
            const written = await require('/server/lib/plankaAttachment').storePlankaFile(result, {
              fileName: attachment.name, userId: this._userId,
              meta: { boardId: this._target.boardId, cardId, source: 'import', ...(attachment.plankaId ? { plankaId: attachment.plankaId } : {}),
                listId: this._cardListId[cardId], swimlaneId: this._cardSwimlaneId[cardId] },
            });
            if (written.skipped) this._counts.attachmentsSkipped = (this._counts.attachmentsSkipped || 0) + 1;
            else this._counts.attachments += 1;
            continue;
          }
          if (result.lost || !result.buffer?.length) {
            this._counts.attachmentsSkipped = (this._counts.attachmentsSkipped || 0) + 1;
            continue;
          }
          buffer = result.buffer;
          type = result.type || type;
        } else if (attachment.file) {
          buffer = Buffer.from(attachment.file, 'base64');
        } else if (attachment.url) {
          // FollowBleed (GHSA-j9p2-jm73-p549): a validated public URL can 302
          // to an internal address, so the download is validated and pinned at
          // every hop by the same helper the board import uses.
          const { fetchImportedAttachment } = require('/models/lib/importAttachmentDownload');
          const downloaded = await fetchImportedAttachment(attachment.url);
          if (downloaded.blocked) continue;
          buffer = downloaded.buffer;
        }
        if (!buffer || !buffer.length) continue;

        const written = await Attachments.writeAsync(
          buffer,
          {
            fileName: attachment.name || 'attachment',
            type: type || 'application/octet-stream',
            userId: this._userId,
            meta: {
              boardId: this._target.boardId,
              cardId,
              // The board and the swimlane the card actually landed in, not the
              // ones it came from: the file belongs where the card is now.
              listId: this._cardListId[cardId],
              swimlaneId: this._cardSwimlaneId[cardId],
              source: 'import',
            },
          },
          true,
        );
        this._counts.attachments += 1;
        const filename = jiraWikiAttachmentNameKey(attachment.name);
        const uniqueName = jiraNamesByCard.get(attachment.cardId)?.get(filename) === 1;
        if (attachmentUrls && written?._id && (attachment.reference || uniqueName)) {
          const { generateUniversalAttachmentUrl } = require('/models/lib/universalUrlGenerator');
          if (!attachmentUrls.has(cardId)) attachmentUrls.set(cardId, Object.create(null));
          const urls = attachmentUrls.get(cardId);
          const url = generateUniversalAttachmentUrl(written._id);
          if (attachment.reference && !Object.hasOwn(urls, attachment.reference)) urls[attachment.reference] = url;
          if (uniqueName) urls[attachment.name] = url;
        }
      } catch (error) {
        if (this.plankaTransfer?.cancelled || this.kanboardJob?.cancelled) throw error;
        // One unreadable attachment is not a reason to lose the rest.
        if (!this._externalSource) {
          console.warn('scoped import: could not import attachment',
            attachment.name, error && error.message);
        } else {
          this._counts.attachmentsSkipped = (this._counts.attachmentsSkipped || 0) + 1;
        }
      }
    }
    if (this.hasField('description') && attachmentUrls?.size) {
      for (const card of this._rows('cards')) {
        const cardId = this._cardIdMap[card._id];
        const urls = attachmentUrls.get(cardId);
        if (!urls) continue;
        const resolved = restorePortableAttachmentLinks(card.description, urls);
        const description = this._externalSource === 'jira' ? linkImportedJiraAttachments(resolved, urls) : resolved;
        if (description === card.description) continue;
        await Cards.direct.updateAsync({ _id: cardId, boardId: this._target.boardId, description: card.description },
          { $set: { description } }, { getAutoValues: false });
      }
    }
    return attachmentUrls;
  }

  // Reuse the target board's definitions by name and type. External formats
  // can also define a new ordinary field without inheriting board permissions.
  async _customFieldMap(board, cards) {
    const map = new Map();
    const openProject = this._externalSource === 'openproject';
    const jira = this._externalSource === 'jira';
    const dates = this.hasField('dates');
    const custom = this.hasField('custom-fields');
    if (!custom && !(openProject && dates)) return map;
    const incoming = this._rows('customFields');
    if (!incoming.length) return map;
    const existing = await ReactiveCache.getCustomFields({ boardIds: board._id });
    const isAdmin = board.hasAdmin(this._userId);
    const assertCatalogAccess = async () => {
      const current = await Boards.findOneAsync(board._id);
      if (!current?.hasAdmin(this._userId)) throw new Meteor.Error('not-authorized');
    };
    const usedIds = new Set(cards.flatMap(card => Array.isArray(card.customFields)
      ? card.customFields.map(field => field?._id) : []));
    for (const source of incoming) {
      if (typeof source?.name !== 'string') continue;
      if (!(openProject && isOpenProjectSourceTimestampField(source) ? dates : custom)) continue;
      const resource = openProjectChoiceResource(source);
      const openProjectCatalog = this._externalSource === 'openproject' && isAdmin && resource && resource !== 'principals' &&
        source.settings.dropdownItems.length > 0;
      const jiraEstimate = this._externalSource === 'jira' && isAdmin &&
        source._id === this._doc.scrumTransfer?.settings?.estimateCustomFieldId;
      if (!usedIds.has(source._id) && !openProjectCatalog && !jiraEstimate) continue;
      const jiraDate = jira && source.type === 'date';
      const jiraKind = jira ? jiraPortableFieldType(source) : undefined;
      const jiraSourceName = jira && validJiraSourceFieldName(source.settings?.jiraSourceFieldName) ? source.settings.jiraSourceFieldName : undefined;
      const jiraDropdown = jira && ['dropdown', 'dropdownMultiSelect'].includes(source.type);
      const identity = openProject ? openProjectScopedFieldIdentity(source, resource)
        : jiraSourceName ? [source.name, jiraKind, jiraSourceName]
          : jiraKind ? [source.name, jiraKind] : null;
      const signature = openProject && JSON.stringify(identity);
      const matches = existing.filter(field => {
        const fieldKind = jira ? jiraPortableFieldType(field) : undefined;
        return field.name === source.name &&
          (!source.type || field.type === source.type) && (!signature ||
            JSON.stringify(openProjectScopedFieldIdentity(field, openProjectChoiceResource(field))) === signature) &&
          (!jira || (field.settings?.jiraSourceFieldName === jiraSourceName &&
            (fieldKind === jiraKind || (jiraDropdown && !jiraSourceName && !fieldKind &&
              field.boardIds?.length === 1 && field.boardIds[0] === board._id))));
      });
      const currency = source.type === 'currency';
      const accessible = matches.filter(field => (isAdmin || !(field.adminOnly || field.readOnly)) &&
        (!currency || fieldsCompatible(source, field)));
      const stringTemplate = source.type === 'stringtemplate';
      let destination = (openProject || jiraDropdown || jiraDate || jiraKind || jiraSourceName || stringTemplate || currency) && accessible.length > 1 ? undefined : accessible[0];
      const exists = openProject || jiraDate || jiraKind || jiraSourceName ? matches.length : existing.some(field => field.name === source.name);
      if (!destination && this._externalSource && !exists) {
        if (openProjectCatalog) await assertCatalogAccess();
        destination = await this._createExternalField(board._id, source, identity);
        if (destination) existing.push(destination);
      } else if (destination && openProjectCatalog) {
        const { definition } = await mergeOpenProjectHierarchyChoices(board._id, source, destination, assertCatalogAccess);
        destination = definition;
      } else if (destination && jiraDropdown && isAdmin && source.settings?.dropdownItems?.length) {
        destination = await this._mergeJiraDropdownOptions(board._id, source, destination, assertCatalogAccess);
      }
      if (destination) map.set(source._id, { source, destination });
      else if (currency && this._externalSource) this._currencyFieldsSkipped++;
    }
    return map;
  }

  async _mergeJiraDropdownOptions(boardId, source, destination, assertCatalogAccess) {
    // Shared fields expose the same choices on other boards.
    const selector = { _id: destination._id, boardIds: [boardId], name: destination.name, type: destination.type,
      adminOnly: { $ne: true }, readOnly: { $ne: true } };
    let current = destination;
    for (let attempt = 0; attempt < 3; attempt++) {
      if (current.boardIds?.length !== 1 || current.boardIds[0] !== boardId ||
          current.settings?.dropdownItems?.some(option => option.openProjectHref)) return current;
      const options = current.settings?.dropdownItems;
      const names = new Set((options || []).map(option => option.name));
      const additions = [];
      for (const { name } of source.settings.dropdownItems) {
        if (names.has(name)) continue;
        names.add(name);
        additions.push({ name, _id: createHash('sha256').update(JSON.stringify([current._id, name])).digest('hex') });
      }
      if (!additions.length) return current;
      await assertCatalogAccess();
      const changed = await CustomFields.updateAsync({
        ...selector, 'settings.dropdownItems': options ?? { $exists: false },
      }, { $push: { 'settings.dropdownItems': { $each: additions } } });
      if (changed) return { ...current, settings: { ...current.settings, dropdownItems: [...(options || []), ...additions] } };
      current = await CustomFields.findOneAsync(selector);
      if (!current) return undefined;
    }
    return current;
  }

  async _createExternalField(boardId, source, identity) {
    // Two scoped imports of the same field use the same ID. A duplicate
    // insert means another import won, so read the field it created.
    const id = createHash('sha256').update(JSON.stringify([boardId, ...(identity || [source.name])])).digest('hex');
    try {
      await writeImportedEntity(CustomFields, {
        _id: id, boardIds: [boardId], name: source.name, type: source.type,
        settings: source.settings || {}, showOnCard: false, automaticallyOnCard: false,
        alwaysOnCard: false, showLabelOnMiniCard: false, createdAt: this._now(),
      });
    } catch (error) {
      if (error.code !== 11000) throw error;
    }
    return CustomFields.findOneAsync({
      _id: id, boardIds: boardId, name: source.name, type: source.type,
      ...(source.type === 'currency' ? { 'settings.currencyCode': source.settings.currencyCode } : {}),
      adminOnly: { $ne: true }, readOnly: { $ne: true },
    });
  }

  _mappedCustomFieldValue(source, destination, value) {
    if (destination.type !== 'dropdown' && destination.type !== 'dropdownMultiSelect') return value;
    if (['openproject', 'jira'].includes(this._externalSource) && destination.type === 'dropdown' && value === '') return value;
    const options = Array.isArray(destination.settings?.dropdownItems) ? destination.settings.dropdownItems : [];
    const sourceOptions = Array.isArray(source.settings?.dropdownItems) ? source.settings.dropdownItems : [];
    const optionId = id => {
      const sourceOption = sourceOptions.find(option => option?._id === id);
      if (!sourceOption) return options.find(option => option._id === id)?._id;
      const href = openProjectChoicePath(sourceOption.openProjectHref);
      const matchingNames = options.filter(option => option.name === sourceOption.name);
      if (this._externalSource === 'jira') return matchingNames.length === 1 ? matchingNames[0]._id : undefined;
      if (href) {
        const matchingLinks = options.filter(option => option.openProjectHref === href);
        if (matchingLinks.length === 1) return matchingLinks[0]._id;
        const matchingLabel = matchingLinks.find(option => option.name === sourceOption.name);
        if (matchingLabel) return matchingLabel._id;
      }
      const [match] = matchingNames;
      if (!href && matchingNames.every(option => !option.openProjectHref)) return match?._id;
      if (matchingNames.length === 1 && (!href || !match.openProjectHref)) return match._id;
    };
    if (destination.type === 'dropdown') return optionId(value);
    return Array.isArray(value) ? value.map(optionId).filter(Boolean) : undefined;
  }

  async _importChecklists(board) {
    if (!this.hasField('checklists')) return;
    const target = this._targetChecklist;
    let checklists = this._rows('checklists');
    const items = this._rows('checklistItems');
    const checklistIdMap = new Map();
    let sorts;
    if (target && checklists.length) {
      // The archive can list checklists in creation order even after a drag.
      checklists = [...checklists].sort((a, b) => (a.sort || 0) - (b.sort || 0));
      // A copy can have the same sort as its original. Include ties in the
      // boundary check because an import must leave existing checklists in place.
      const next = await ReactiveCache.getChecklist({
        cardId: target.cardId, _id: { $ne: target._id }, sort: { $gte: target.sort },
      }, { sort: { sort: 1 }, fields: { sort: 1 } });
      sorts = sortsAfter([target.sort, next?.sort], target.sort, checklists.length);
      if (gapIsExhausted([target.sort, ...sorts, next?.sort ?? Infinity])) {
        throw new Meteor.Error('error-import-placement', 'Reorder the destination checklists before importing.');
      }
    }

    for (const [index, checklist] of checklists.entries()) {
      const cardId = target ? target.cardId : this._cardIdMap[checklist.cardId];
      if (!cardId) continue;
      const newId = await Checklists.direct.insertAsync({
        boardId: board._id,
        cardId,
        title: checklist.title || 'Checklist',
        sort: sorts ? sorts[index] : (typeof checklist.sort === 'number' ? checklist.sort : 0),
        createdAt: this._now(),
        ...(typeof checklist.hideCheckedItems === 'boolean'
          ? { hideCheckedItems: checklist.hideCheckedItems } : {}),
      });
      checklistIdMap.set(checklist._id, { checklistId: newId, cardId });
      this._counts.checklists += 1;
    }

    for (const item of items) {
      const parent = checklistIdMap.get(item.checklistId);
      if (!parent) continue;
      const { checklistId, cardId } = parent;
      const dueAt = this.hasField('dates') ? importedDate(item.dueAt) : null;
      const id = item.assigneeId;
      const assigneeId = this._externalSource && this.hasField('people') && typeof id === 'string' &&
        (id === this._userId || board.hasAdmin(this._userId)) && board.isActiveMember(id) ? id : undefined;
      await ChecklistItems.direct.insertAsync({
        boardId: this._target.boardId,
        cardId,
        checklistId,
        ...(this._externalSource === 'planka' && !target && item.linkedCardId && this._cardIdMap[item.linkedCardId]
          ? { linkedCardId: this._cardIdMap[item.linkedCardId] } : {}),
        title: item.title || '',
        isFinished: Boolean(item.isFinished),
        sort: typeof item.sort === 'number' ? item.sort : 0,
        createdAt: this._now(),
        ...(dueAt ? { dueAt } : {}),
        ...(assigneeId ? { assigneeId } : {}),
      });
    }
  }

  async _importComments(board, attachmentUrls) {
    if (!this.hasField('comments')) return;
    const includeReactions = this.hasField('people') && ['jira', 'openproject'].includes(this._externalSource);
    const canMapOtherMembers = includeReactions && board.hasAdmin(this._userId);
    const byCard = new Map();
    for (const comment of this._rows('comments')) {
      const cardId = this._cardIdMap[comment.cardId];
      if (!cardId) continue;
      if (!byCard.has(cardId)) byCard.set(cardId, []);
      byCard.get(cardId).push({
        text: comment.text || '',
        createdAt: importedDate(comment.createdAt),
        ref: this._externalSource ? comment.ref : comment._id,
        replyTo: this._externalSource ? comment.replyTo : comment.parentId,
        ...importedOpenProjectJournal(comment, { includeAuthor: this.hasField('people') }),
        ...(includeReactions && Array.isArray(comment.reactions) ? {
          reactions: comment.reactions.flatMap(reaction => {
            const userIds = (reaction.userIds || []).filter(id =>
              (id === this._userId || canMapOtherMembers) && board.isActiveMember(id));
            return userIds.length ? [{ reactionCodepoint: reaction.reactionCodepoint, userIds }] : [];
          }),
        } : {}),
      });
    }
    for (const [cardId, comments] of byCard) {
      const urls = attachmentUrls?.get(cardId);
      const linked = urls ? comments.map(comment => {
        const restored = restorePortableAttachmentComment(comment, urls);
        return this._externalSource === 'jira' ? { ...restored, text: linkImportedJiraAttachments(restored.text, urls) } : restored;
      }) : comments;
      await insertImportedComments(threadImportedComments(linked), {
        boardId: this._target.boardId,
        cardId,
        now: this._now(),
        // The importing user, not the original author, owns the comment.
        importerId: this._userId,
      });
      this._counts.comments += comments.length;
    }
  }
}

export { ScopedImporter, CARD_EXPORT_FIELD_KEYS };
