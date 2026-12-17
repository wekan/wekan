import { LIST_SYNC_FIELDS } from '/models/lib/apiSyncSources';
import { Meteor } from 'meteor/meteor';
import { Random } from 'meteor/random';
import { Mongo } from 'meteor/mongo';
import { ReactiveCache } from '/imports/reactiveCache';
import { LIST_COLORS } from '/models/metadata/colors';
import { isHexColor, contrastText } from '/models/lib/contrastColor';
import PositionHistory from './positionHistory';
import Boards from '/models/boards';
import Cards from '/models/cards';
import {
  listCardsSelector,
  otherSwimlaneIdsForFirstActive,
} from '/models/lib/swimlaneFilter';
import { planListCopy, copiedCardSwimlaneId } from './lib/listCopyPlan';
import { planListMove } from './lib/listMovePlan';
import { createdAtAutoValue, modifiedAtAutoValue } from '/models/lib/schemaTimestamps';
const { SimpleSchema } = require('/imports/simpleSchema');

const Lists = new Mongo.Collection('lists');

// Pure, dependency-free helper for scoping a set of cards to a list and
// (optionally) a swimlane (#5623). Defined here (an isomorphic model file) so
// client and server share identical logic; server/lib/tests imports it from
// this file.
//
// - When `swimlaneId` is undefined (no swimlane context), every card in the
//   list is returned (preserves the historical "select all in list" behavior).
// - When `swimlaneId` is provided (a NON-first swimlane), a card matches only
//   when its `swimlaneId` equals the given value. Shared / pre-migration cards
//   (swimlaneId null / '' / missing) are NOT surfaced here — they surface once,
//   in the FIRST swimlane (the otherSwimlaneIds branch), so a card is never
//   selected in more than one swimlane (mirrors swimlaneMembershipSelector; the
//   "doubled cards" fix).
// - #6443: when `otherSwimlaneIds` is provided (the board's OTHER swimlane ids,
//   i.e. this is the FIRST swimlane), a card also matches when its swimlaneId is
//   "orphaned" — a non-empty value that is not one of the board's existing
//   swimlanes — so cards left pointing at a deleted swimlane stay visible. This
//   mirrors swimlaneMembershipSelector's `$nin` branch: match everything not
//   owned by another existing swimlane.
export function filterCardsByListAndSwimlane(cards, listId, swimlaneId, otherSwimlaneIds) {
  if (!Array.isArray(cards)) {
    return [];
  }
  const surfaceOrphaned = Array.isArray(otherSwimlaneIds);
  return cards.filter(card => {
    if (!card || card.listId !== listId) {
      return false;
    }
    if (swimlaneId === undefined) {
      return true;
    }
    const cardSwimlaneId = card.swimlaneId;
    if (surfaceOrphaned) {
      // First swimlane: match unless the card belongs to another existing
      // swimlane (own id, null/'', missing, or orphaned all pass).
      return !otherSwimlaneIds.includes(cardSwimlaneId);
    }
    // NON-first swimlane: ONLY its own cards — shared cards surface once, in the
    // first swimlane above.
    return cardSwimlaneId === swimlaneId;
  });
}

// Pure, dependency-free helper for list / swimlane colors (#5382). Defined here
// (an isomorphic model file) so client and server share identical logic;
// server/lib/tests imports it from this file.
//
// `ALLOWED_LIST_COLORS` is the single canonical list of colors allowed for
// lists and swimlanes (the same `LIST_COLORS` the schema allowedValues uses,
// which includes `silver`). `normalizeListColor` returns the color when allowed
// and '' (None) otherwise, so an offered-but-unsupported color is normalized
// rather than silently saved as None or rejected by the schema.
export const ALLOWED_LIST_COLORS = [...LIST_COLORS];

const ALLOWED_LIST_COLOR_SET = new Set(ALLOWED_LIST_COLORS);

export function normalizeListColor(color) {
  if (typeof color !== 'string') {
    return '';
  }
  if (ALLOWED_LIST_COLOR_SET.has(color)) {
    return color;
  }
  // #5514: also accept a custom '#rrggbb' hex chosen from the color wheel, so
  // lists / swimlanes can store an arbitrary color alongside the named palette.
  return isHexColor(color) ? color : '';
}

/**
 * A list (column) in the WeKan board.
 */
Lists.attachSchema(
  new SimpleSchema({
    // Scrum metadata is optional and hidden by default; only validated methods write it.
    scrum: { type: Object, optional: true, blackbox: true },
    scrumRevision: { type: Number, optional: true, min: 0 },
    title: {
      /**
       * the title of the list
       */
      type: String,
    },
    starred: {
      /**
       * if a list is stared
       * then we put it on the top
       */
      type: Boolean,
      optional: true,
      defaultValue: false,
    },
    archived: {
      /**
       * is the list archived
       */
      type: Boolean,
      // eslint-disable-next-line consistent-return
      autoValue() {
        if (this.isInsert && !this.isSet) {
          return false;
        }
      },
    },
    archivedAt: {
      /**
       * latest archiving date
       */
      type: Date,
      optional: true,
    },
    // Soft delete (docs/Features/Undo/README.md): a deleted list is MARKED, never
    // destroyed, so it can be restored/undone (#1023). `deletedAt: null` (or the
    // field being absent) means the list is live; a Date means soft-deleted.
    // deleteBatchId groups a list with the cards deleted alongside it, so restore
    // brings back exactly that set. Distinct from `archived` (a visible "set aside"
    // state with its own Archive UI).
    deletedAt: {
      // Absent (the default on insert) OR null both mean "live" — the
      // `{ deletedAt: null }` render-path filter matches both, so no defaultValue
      // is needed and none is set (a null default on a Date field would trip
      // SimpleSchema type validation on every insert).
      type: Date,
      optional: true,
    },
    deletedBy: {
      type: String,
      optional: true,
    },
    deleteBatchId: {
      type: String,
      optional: true,
    },
    boardId: {
      /**
       * the board associated to this list
       */
      type: String,
    },
    entryRequirements: { type: Array, optional: true, maxCount: 100 },
    'entryRequirements.$': { type: String },
    swimlaneId: {
      /**
       * the swimlane associated to this list. Optional for backward compatibility
       */
      type: String,
      optional: true,
      defaultValue: '',
    },
    createdAt: {
      /**
       * creation date
       */
      type: Date,
      autoValue: createdAtAutoValue,
    },
    sort: {
      /**
       * is the list sorted
       */
      type: Number,
      // XXX We should probably provide a default
      optional: true,
    },
    updatedAt: {
      /**
       * last update of the list
       */
      type: Date,
      optional: true,
      autoValue: modifiedAtAutoValue,
    },
    modifiedAt: {
      type: Date,
      // eslint-disable-next-line consistent-return
      autoValue() {
        // this is redundant with updatedAt
        /*if (this.isInsert || this.isUpsert || this.isUpdate) {
          return new Date();
        } else {
          this.unset();
        }*/
        if (!this.isSet) {
          return new Date();
        }
      },
    },
    policy: {
      /**
       * The list's explicit policy - when a card may come in and when it is
       * done here (models/lib/boardFlowPolicies.js). Shown at the list header
       * when the board shows list policies.
       */
      type: String,
      optional: true,
      max: 2000,
    },
    split: {
      /**
       * The list is split into Doing and Done (models/lib/boardFlowPolicies.js):
       * a card marked Done here waits in it to be pulled into the next list.
       */
      type: Boolean,
      optional: true,
    },
    wipLimit: {
      /**
       * WIP object, see below
       */
      type: Object,
      optional: true,
    },
    'wipLimit.value': {
      /**
       * value of the WIP
       */
      type: Number,
      defaultValue: 1,
    },
    'wipLimit.enabled': {
      /**
       * is the WIP enabled
       */
      type: Boolean,
      defaultValue: false,
    },
    'wipLimit.soft': {
      /**
       * is the WIP a soft or hard requirement
       */
      type: Boolean,
      defaultValue: false,
    },
    cardsUseListColor: {
      /**
       * #4756: cards without a colour of their own are shown in this list's
       * colour (models/lib/cardDisplayColor.js); nothing is written to them.
       */
      type: Boolean,
      optional: true,
    },
    color: {
      /**
       * the color of the list
       */
      type: String,
      optional: true,
      // silver is the default
      // #5514: accept a named palette color OR a custom '#rrggbb' hex chosen
      // from the color wheel (instead of a fixed allowedValues enum).
      custom() {
        const v = this.value;
        if (v === undefined || v === null || v === '') return undefined;
        if (LIST_COLORS.includes(v) || isHexColor(v)) return undefined;
        return 'notAllowed';
      },
    },
    type: {
      /**
       * The type of list
       */
      type: String,
      defaultValue: 'list',
    },
    linkedBoardId: {
      /**
       * #2809: a linked whole list mirrors a list of this other board
       * (models/lib/linkedList.js).
       */
      type: String,
      optional: true,
    },
    linkedListId: {
      /** #2809: the mirrored list. */
      type: String,
      optional: true,
    },
    width: {
      /**
       * The width of the list in pixels (100-1000).
       * #6465: default width is 220 pixels (was 272) so more lists fit on
       * screen; kept in sync with DEFAULT_LIST_WIDTH in models/lib/listWidth.js.
       */
      type: Number,
      optional: true,
      defaultValue: 220,
      custom() {
        const w = this.value;
        if (w < 100 || w > 1000) {
          return 'widthOutOfRange';
        }
      },
    },
    roleExceptions: {
      /**
       * #4527: what each role may do in this list, over the board's own rule:
       * { <role>: { write?: Boolean, comment?: Boolean } }
       * (models/lib/listPermissions.js). Only the lists.setRoleExceptions
       * method writes it; a direct client write is refused.
       */
      type: Object,
      optional: true,
      blackbox: true,
    },
    // NOTE: collapsed state is per-user only, stored in user profile.collapsedLists
    // and localStorage for non-logged-in users
    // NOTE: width is per-board (shared with all users), stored in lists.width
    //
    // List sync (docs/Features/Board-Sidebar/Board-Settings/Import-Export/Sync.md): marks this list as kept up
    // to date from an external tracker by the periodic job in
    // server/listSync.js, which reuses the SAME parsers models/lib/externalParsers.js
    // already has for one-time import (parseJira here, parseGithub/parseGitlab/
    // parseGitea for the others) rather than a second fetch/parse implementation.
    // The credential itself is NEVER stored here - `syncSource` is published to
    // the client like the rest of the list - it lives server-only in
    // models/listSyncCredentials.js, a collection with no publication at all.
    // Selects an immutable private credential version together with syncSource.
    // Retained across clears so a delayed save cannot match a previous state.
    syncRevision: { type: String, optional: true },
    // Regenerated on every server insertion, including same-ID recreation.
    syncCredentialIncarnation: {
      type: String,
      optional: true,
      autoValue() {
        // Schema insertion also covers importers using Lists.direct (no hooks).
        if (!Meteor.isServer) return;
        if (this.isInsert) return Random.id();
        if (this.isUpsert) return { $setOnInsert: Random.id() };
      },
    },
    // Server-maintained fence for retiring unselected credential versions.
    syncCredentialGeneration: { type: Number, optional: true, min: 0, max: Number.MAX_SAFE_INTEGER },
    // Changes on every cleanup, including a damaged numeric counter reset.
    syncCredentialFence: { type: String, optional: true },
    importSyncStatus: { type: Object, optional: true },
    'importSyncStatus.sourceKey': { type: String },
    // Graph section IDs can contain punctuation. Notion uses encoded option IDs.
    // YouTrack uses field/value.
    'importSyncStatus.statusId': {
      type: String,
      regEx: /^(?:(?!\.{1,2}$)[A-Za-z0-9!_.+@=:-]{1,256}|(?!\.{1,2}$)(?:[A-Za-z0-9_.~!*'()-]|%[A-F0-9]{2}){1,384}|[A-Za-z0-9_-]{1,100}\/(?:[A-Za-z0-9_-]{1,100}|~)|todos\/[1-9]\d{0,19}|\d{1,15}-\d{1,15}\/(?:\d{1,15}-\d{1,15}|~))$/,
    },
    syncSource: {
      type: Object,
      optional: true,
    },
    'syncSource.type': {
      /**
       * which parser/fetcher to use: 'jira' | 'github' | 'gitlab' | 'gitea' |
       * 'forgejo' | 'openproject'
       */
      type: String,
      optional: true,
    },
    'syncSource.url': {
      /**
       * base API URL of the external tracker, e.g. https://org.atlassian.net
       */
      type: String,
      optional: true,
    },
    'syncSource.projectKey': {
      /**
       * Jira project key, or "owner/repo" for GitHub/Gitea, or numeric project
       * id for GitLab, or the project's id or identifier for OpenProject
       */
      type: String,
      optional: true,
    },
    'syncSource.statusId': { type: String, optional: true },
    'syncSource.filterId': { type: String, optional: true },
    'syncSource.timeMappingIdentities': { type: Object, optional: true, blackbox: true },
    'syncSource.estimateCustomFieldId': { type: String, optional: true },
    'syncSource.estimateMappingIdentity': { type: String, optional: true },
    // GitLab's attribute the estimate comes from (models/lib/listSyncEstimate.js).
    'syncSource.estimateSourceField': { type: String, optional: true, allowedValues: ['weight', 'time_estimate'] },
    'syncSource.fields': { type: Array, optional: true },
    'syncSource.createCards': { type: Boolean, optional: true },
    'syncSource.archiveCards': { type: Boolean, optional: true },
    // Comments, labels, state and files of GitHub / GitLab / Gitea / Forgejo issues.
    'syncSource.issueDetails': { type: Boolean, optional: true },
    // #2698: WeKan's changes written back to GitLab, and since when
    // (server/lib/listSyncWriteBack.js); nothing older than that is written.
    'syncSource.writeBack': { type: Boolean, optional: true },
    'syncSource.openProjectTimeActivityId': { type: SimpleSchema.Integer, optional: true, min: 1 },
    'syncSource.openProjectTimeSince': { type: Date, optional: true },
    'syncSource.jiraServicePublicCommentsSince': { type: Date, optional: true },
    'syncSource.plankaLabelWriteBackSince': { type: Date, optional: true },
    'syncSource.msTodoLabelWriteBackSince': { type: Date, optional: true },
    'syncSource.jiraLabelWriteBackSince': { type: Date, optional: true },
    'syncSource.writeBackSince': { type: Date, optional: true },
    'syncSource.trelloStateSince': { type: Date, optional: true },
    'syncSource.mstodoStateSince': { type: Date, optional: true },
    'syncSource.googleTaskOrderWriteBackSince': { type: Date, optional: true },
    'syncSource.googleTaskParentWriteBackSince': { type: Date, optional: true },
    'syncSource.googleTasksStateSince': { type: Date, optional: true },
    'syncSource.todoistStateSince': { type: Date, optional: true },
    // `sprint` and `releases`: the card's Scrum planning (models/lib/listSyncPlanning.js).
    'syncSource.fields.$': { type: String, allowedValues: LIST_SYNC_FIELDS },
    'syncSource.enabled': {
      type: Boolean,
      optional: true,
      defaultValue: true,
    },
    'syncSource.notionBodyAfter': { type: String, optional: true, max: 36 },
    'syncSource.lastSyncedAt': {
      type: Date,
      optional: true,
    },
    'syncSource.lastSyncError': {
      /**
       * short message from the last failed sync attempt, cleared on success -
       * shown in the list's sync settings so a broken credential is visible
       * without needing Admin Panel -> Problems.
       */
      type: String,
      optional: true,
    },
    syncWriteBackError: {
      /**
       * #2698: why the last write-back to GitLab failed, cleared when one
       * succeeds. Beside syncSource, because a run's list writes match
       * syncSource as a whole.
       */
      type: String,
      optional: true,
    },
  }),
);

Lists.helpers({
  async copy(boardId, swimlaneId, cardIdMap = null) {
    // What this does is decided in models/lib/listCopyPlan.js, where it can be
    // unit-tested - the copy-side twin of List.move's planner. Two faults lived
    // in these lines, and both are described there:
    //
    // - the cards were selected by `swimlaneId: this.swimlaneId || null`, so a
    //   board-wide list (an empty or missing swimlaneId, which is every list on
    //   a board predating per-swimlane lists) asked for cards with NO swimlane
    //   while its cards carry real ones - the selector matched nothing and the
    //   copy came out EMPTY;
    // - the target board was searched for a same-titled list to reuse without
    //   first asking whether that board IS this list's own board. On a
    //   same-board copy the search finds THIS list, so the "copy" wrote the
    //   cards back into the source list and returned the source list's id.
    const oldId = this._id;
    const sameBoard = boardId === this.boardId;
    const existing = sameBoard
      ? null
      : await ReactiveCache.getList({
        boardId,
        title: this.title,
        archived: false,
      });

    const plan = planListCopy({
      listId: oldId,
      listBoardId: this.boardId,
      targetBoardId: boardId,
      targetSwimlaneId: swimlaneId,
      existingListId: existing ? existing._id : null,
    });

    let _id = plan.listId;
    if (plan.action === 'create') {
      const { copiedScrumMetadata } = require('./lib/scrumCopy');
      const copy = { ...this, boardId, swimlaneId: plan.swimlaneId };
      delete copy._id;
      delete copy.scrum;
      delete copy.scrumRevision;
      Object.assign(copy, copiedScrumMetadata(this, boardId));
      _id = await Lists.insertAsync(copy);
    }

    // Copy all cards in list. Every card of the source list travels, whatever
    // swimlane each one is in - a list is the unit of a copy, exactly as in
    // List.move - and each one lands in the swimlane the plan gives it: the
    // chosen one, or its own when a same-board copy named no swimlane.
    const cards = await ReactiveCache.getCards(plan.cardSelector);
    for (const card of cards) {
      await card.copy(boardId, copiedCardSwimlaneId(plan, card), _id, cardIdMap);
    }

    return _id;
  },

  async move(boardId, swimlaneId) {
    // #6670: what this does is decided in models/lib/listMovePlan.js, where it
    // can be unit-tested. The short version: a move within the SAME board is a
    // re-bind of this list to the chosen swimlane. It used to search the target
    // board for "a list with this title" to merge into - which on the same board
    // finds THIS list - and the merge branch was the one branch that never wrote
    // a swimlaneId, so choosing a swimlane for a list silently did nothing and
    // the list stayed board-wide under every swimlane.
    const targetSwimlaneId = typeof swimlaneId === 'string' ? swimlaneId : '';
    const sameBoard = boardId === this.boardId;
    const existing = sameBoard
      ? null
      : await ReactiveCache.getList({
        boardId,
        title: this.title,
        archived: false,
        deletedAt: null,
      });

    const plan = planListMove({
      listId: this._id,
      listBoardId: this.boardId,
      listSwimlaneId: this.swimlaneId,
      targetBoardId: boardId,
      targetSwimlaneId,
      existingListId: existing ? existing._id : null,
    });

    let listId = plan.listId;
    if (plan.action === 'create') {
      // A list with no usable title cannot be inserted: `title` is required by
      // the schema, so the insert fails validation - and collection2's own error
      // formatter then reads a property of the undefined field and throws
      //   ValidationError: Failed validation
      //   Cannot read properties of undefined (reading 'title')
      // which is what an admin actually saw in Admin Panel / Problems /
      // Database problems: an opaque crash naming neither the list nor the
      // real problem. Say what is wrong instead, and say it before the insert.
      if (typeof this.title !== 'string' || this.title.trim().length === 0) {
        throw new Meteor.Error(
          'list-has-no-title',
          'This list has no title, so it cannot be moved to another board. ' +
            'Give it a title first.',
        );
      }
      const { copiedScrumMetadata } = require('./lib/scrumCopy');
      listId = await Lists.insertAsync({
        ...copiedScrumMetadata(this, boardId),
        title: this.title,
        boardId,
        type: this.type,
        archived: false,
        wipLimit: this.wipLimit,
        swimlaneId: plan.swimlaneId, // Set the target swimlane for the moved list
      });
    } else if (plan.rebind) {
      await Lists.updateAsync(this._id, { $set: { swimlaneId: plan.swimlaneId } });
      this.swimlaneId = plan.swimlaneId;
    }

    // Every card in the list travels with it, into the chosen swimlane.
    //
    // Two bugs used to live in these few lines. The merge branch called
    // `card.move(boardId, this._id, boardList._id)` - Card.move's second
    // argument is a swimlaneId, so this set every card's swimlaneId to a LIST
    // id, i.e. to a swimlane that does not exist, and the cards became the
    // "orphaned cards" the board-open repair then has to rescue. And the second
    // loop selected `this.cards(swimlaneId)`, filtering the SOURCE list's cards
    // by a swimlaneId belonging to the TARGET board, which on a cross-board move
    // matches nothing and left the cards behind.
    for (const card of await this.cards()) {
      await card.move(boardId, plan.swimlaneId, listId);
    }
    return listId;
  },

  // #6443: the _ids of the board's OTHER non-archived swimlanes when `swimlaneId`
  // is the board's FIRST swimlane, otherwise undefined. Passed to the card
  // selector so orphaned cards (swimlaneId pointing at a deleted swimlane) are
  // surfaced in the first swimlane — mirroring Swimlanes.orphanedSwimlaneLists.
  orphanedCardsSwimlaneIds(swimlaneId) {
    if (!swimlaneId) {
      return undefined;
    }
    // Only the first swimlane surfaces orphaned cards. #6927: with the
    // archived swimlanes the client cache does not hold (they arrive only
    // while the Archive sidebar is open), so their cards stay hidden with them.
    const { archivedSwimlaneIdsOf, withArchivedSwimlanes } = require('./lib/archivedSwimlaneIds');
    const pick = swimlanes =>
      otherSwimlaneIdsForFirstActive(withArchivedSwimlanes(swimlanes, archivedSwimlaneIdsOf(this.boardId)), swimlaneId);
    const swimlanes = ReactiveCache.getSwimlanes(
      // Include archived swimlanes in the exclusion list. A card on one still
      // has a valid home and must not surface as an orphan in the first active
      // swimlane (#6659).
      { boardId: this.boardId },
      { sort: ['sort'] },
    );
    // On the SERVER ReactiveCache.getSwimlanes returns a Promise; reading
    // .length off it made this always return undefined there (the orphan
    // fallback silently never applied server-side). Resolve it instead; the
    // client path stays synchronous.
    if (swimlanes && typeof swimlanes.then === 'function') {
      return swimlanes.then(pick);
    }
    return pick(swimlanes);
  },

  cards(swimlaneId) {
    // #6441: express the swimlane-membership fallback as a single `swimlaneId:
    // { $in: [...] }` clause (via the shared, unit-tested helper) instead of a
    // bare top-level `$or`, so it never competes with the board Filter's own
    // top-level `$or` when the two selectors are combined.
    // #6443: also surface orphaned cards in the first swimlane.
    const query = (orphanedIds) => {
      const selector = listCardsSelector(this._id, swimlaneId, orphanedIds);
      const filterSelector =
        typeof Filter !== 'undefined' && typeof Filter.mongoSelector === 'function'
          ? Filter.mongoSelector(selector)
          : selector;
      return ReactiveCache.getCards(filterSelector, { sort: ['sort'] });
    };
    const orphaned = this.orphanedCardsSwimlaneIds(swimlaneId);
    if (orphaned && typeof orphaned.then === 'function') {
      return orphaned.then(query); // server (async ReactiveCache)
    }
    return query(orphaned);
  },

  cardsUnfiltered(swimlaneId) {
    // Same swimlane-membership fallback as cards() (#6441/#6443), without the Filter.
    const query = (orphanedIds) =>
      ReactiveCache.getCards(listCardsSelector(this._id, swimlaneId, orphanedIds), {
        sort: ['sort'],
      });
    const orphaned = this.orphanedCardsSwimlaneIds(swimlaneId);
    if (orphaned && typeof orphaned.then === 'function') {
      return orphaned.then(query); // server (async ReactiveCache)
    }
    return query(orphaned);
  },

  allCards(swimlaneId) {
    const ret = ReactiveCache.getCards({ listId: this._id });
    // When a swimlane context is given, scope the result to that swimlane
    // (plus orphaned cards) so "select all cards" stays contained within its
    // own swimlane. Without a swimlaneId, keep the historical list-wide result.
    return filterCardsByListAndSwimlane(
      ret,
      this._id,
      swimlaneId,
      this.orphanedCardsSwimlaneIds(swimlaneId),
    );
  },

  board() {
    return ReactiveCache.getBoard(this.boardId);
  },

  getWipLimit(option) {
    // On the SERVER, ReactiveCache.getList() is async - it returns a PROMISE, and
    // a promise has no `wipLimit`. So this helper read `undefined` and answered 0
    // for every option, which is what broke the WIP limit popup (#6465):
    //
    //   * `enableWipLimit` asked for the value, always got 0, and so reset the
    //     limit to 1 on EVERY click - "the counter always falls back to 1";
    //   * it then toggled `!enabled`, and `enabled` was always 0, so every click
    //     turned the limit ON - "the checkbox can not be unchecked".
    //
    // The document is `this`, so the server needs no lookup at all; a toggle also
    // WANTS the state as it was when the click happened, not after its own write.
    // On the client the lookup stays: it makes the popup's helpers reactive, so
    // the tick and the number follow the change (the popup's data context is the
    // list document captured when it opened, which does not update by itself).
    const list = Meteor.isServer ? this : (ReactiveCache.getList(this._id) || this);

    if (!list || !list.wipLimit) {
      // Necessary check to avoid exceptions for the case where the doc doesn't have the wipLimit field yet set
      return 0;
    } else if (!option) {
      return list.wipLimit;
    } else {
      return list.wipLimit[option] ? list.wipLimit[option] : 0; // Necessary check to avoid exceptions for the case where the doc doesn't have the wipLimit field yet set
    }
  },

  colorClass() {
    // #5514: a custom '#rrggbb' hex has no CSS class; it is applied inline via
    // colorStyle(). Named palette colors keep their `list-header-<name>` class.
    if (this.color && !isHexColor(this.color)) return `list-header-${this.color}`;
    return '';
  },

  colorStyle() {
    // #5514: for a custom hex color, set the background inline plus an
    // automatically readable text color. Empty for named colors.
    if (isHexColor(this.color)) {
      return `background-color:${this.color} !important;color:${contrastText(this.color)} !important;`;
    }
    return '';
  },

  isTemplateList() {
    return this.type === 'template-list';
  },

  isStarred() {
    return this.starred === true;
  },

  isCollapsed() {
    if (Meteor.isClient) {
      const user = ReactiveCache.getCurrentUser();
      // Logged-in users: prefer profile/cookie-backed state
      if (user && user.getCollapsedListFromStorage) {
        const stored = user.getCollapsedListFromStorage(this.boardId, this._id);
        if (typeof stored === 'boolean') {
          return stored;
        }
      }
      // Public users: fallback to cookie if available
      if (!user && Users.getPublicCollapsedList) {
        const stored = Users.getPublicCollapsedList(this.boardId, this._id);
        if (typeof stored === 'boolean') {
          return stored;
        }
      }
    }
    return this.collapsed === true;
  },

  // The list's OWN address, not a card's. This used to answer with the URL of
  // whichever card the cache returned first for this list, so "link to this
  // list" went to a card - and to nothing at all when the list was empty.
  // models/lib/boardItemUrl.js
  originRelativeUrl(board) {
    const { buildListRelativeUrl } = require('./lib/boardItemUrl');
    return buildListRelativeUrl(this, board || this.board());
  },
  absoluteUrl(board) {
    // Built from the relative path rather than FlowRouter.url(): FlowRouter is
    // client-only and answers with a generic link on the server.
    // Meteor.absoluteUrl() works on both sides and expects no leading slash.
    const relativeUrl = this.originRelativeUrl(board);
    if (!relativeUrl) return undefined;
    return Meteor.absoluteUrl(relativeUrl.replace(/^\//, ''));
  },
  async remove() {
    return await Lists.removeAsync({ _id: this._id });
  },

  async rename(title) {
    // Basic client-side validation - server will handle full sanitization
    if (typeof title === 'string') {
      // Basic length check to prevent abuse
      const sanitizedTitle = title.length > 1000 ? title.substring(0, 1000) : title;
      return await Lists.updateAsync(this._id, { $set: { title: sanitizedTitle } });
    }
    return await Lists.updateAsync(this._id, { $set: { title } });
  },
  async star(enable = true) {
    return await Lists.updateAsync(this._id, { $set: { starred: !!enable } });
  },
  async collapse(enable = true) {
    return await Lists.updateAsync(this._id, { $set: { collapsed: !!enable } });
  },

  // #6765: the list's cards are archived with it, and restored with it, by the
  // server (the Lists.after.update hook in server/models/lists.js), for every
  // kind of list and every way a list is archived.
  async archive() {
    if (this.isTemplateList()) {
      for (const card of await this.cards()) {
        await card.archive();
      }
    }
    return await Lists.updateAsync(this._id, { $set: { archived: true, archivedAt: new Date() } });
  },

  async restore() {
    if (this.isTemplateList()) {
      for (const card of await this.allCards()) {
        await card.restore();
      }
    }
    return await Lists.updateAsync(this._id, { $set: { archived: false } });
  },

  async toggleSoftLimit(toggle) {
    return await Lists.updateAsync(this._id, { $set: { 'wipLimit.soft': toggle } });
  },

  async toggleWipLimit(toggle) {
    return await Lists.updateAsync(this._id, { $set: { 'wipLimit.enabled': toggle } });
  },

  async setWipLimit(limit) {
    return await Lists.updateAsync(this._id, { $set: { 'wipLimit.value': limit } });
  },

  // #4756: show cards without a colour of their own in this list's colour.
  async setCardsUseListColor(enabled) {
    return await Lists.updateAsync(this._id, { $set: { cardsUseListColor: enabled === true } });
  },

  async setColor(newColor) {
    // Normalize so an offered-but-unsupported color (or a removal) becomes None
    // instead of being silently saved as the wrong color or rejected (#5382).
    // normalizeListColor returns '' for None; store null so the optional,
    // allowedValues-constrained schema field accepts it (as cards do).
    const color = normalizeListColor(newColor) || null;
    return await Lists.updateAsync(this._id, { $set: { color } });
  },
});

Lists.userArchivedLists = async userId => {
  return await ReactiveCache.getLists({
    boardId: { $in: await Boards.userBoardIds(userId, null) },
    archived: true,
  })
};

// See Swimlanes.userArchivedSwimlaneIds: the userId has to reach the finder, or
// this answers with the archived lists of nobody (#6537).
Lists.userArchivedListIds = async userId => {
  const lists = await Lists.userArchivedLists(userId);
  return lists.map(list => { return list._id; });
};

Lists.archivedLists = async () => {
  return await ReactiveCache.getLists({ archived: true });
};

Lists.archivedListIds = async () => {
  const lists = await Lists.archivedLists();
  return lists.map(list => {
    return list._id;
  });
};

// Position history tracking methods
Lists.helpers({
  /**
   * Track the original position of this list
   */
  trackOriginalPosition() {
    const selector = {
      boardId: this.boardId,
      entityType: 'list',
      entityId: this._id,
    };
    const document = {
      boardId: this.boardId,
      entityType: 'list',
      entityId: this._id,
      originalPosition: {
        sort: this.sort,
        title: this.title,
      },
      originalSwimlaneId: this.swimlaneId || null,
      originalTitle: this.title,
      createdAt: new Date(),
      updatedAt: new Date(),
    };

    if (Meteor.isServer) {
      return PositionHistory.findOneAsync(selector).then(existingHistory => {
        if (!existingHistory) {
          return PositionHistory.insertAsync(document);
        }
        return existingHistory;
      });
    }

    const existingHistory = PositionHistory.findOne(selector);
    if (!existingHistory) {
      PositionHistory.insert(document);
    }
  },

  /**
   * Get the original position history for this list
   */
  getOriginalPosition() {
    const selector = {
      boardId: this.boardId,
      entityType: 'list',
      entityId: this._id,
    };
    if (Meteor.isServer) {
      return PositionHistory.findOneAsync(selector);
    }
    return PositionHistory.findOne(selector);
  },

  /**
   * Check if this list has moved from its original position
   */
  hasMovedFromOriginalPosition() {
    const history = this.getOriginalPosition();
    if (!history) return false;

    const currentSwimlaneId = this.swimlaneId || null;
    return history.originalPosition.sort !== this.sort ||
           history.originalSwimlaneId !== currentSwimlaneId;
  },

  /**
   * Get a description of the original position
   */
  getOriginalPositionDescription() {
    const history = this.getOriginalPosition();
    if (!history) return 'No original position data';

    const swimlaneInfo = history.originalSwimlaneId ?
      ` in swimlane ${history.originalSwimlaneId}` :
      ' in default swimlane';
    return `Original position: ${history.originalPosition.sort || 0}${swimlaneInfo}`;
  },

  /**
   * Get the effective swimlane ID (for backward compatibility)
   */
  getEffectiveSwimlaneId() {
    return this.swimlaneId || null;
  },
});

export default Lists;

// Prevent direct DDP writes bypassing Scrum reference and lifecycle validation.
if (Meteor.isServer) {
  Lists.deny({
    insert(userId, doc) { return doc.scrum !== undefined || doc.scrumRevision !== undefined || doc.syncCredentialGeneration !== undefined || doc.syncCredentialFence !== undefined || doc.importSyncStatus !== undefined; },
    update(userId, doc, fields) {
      return fields.some(field => field === 'scrum' || field.startsWith('scrum.') || field === 'scrumRevision' ||
        field === 'syncCredentialGeneration' || field.startsWith('syncCredentialGeneration.') ||
        field === 'syncCredentialIncarnation' || field.startsWith('syncCredentialIncarnation.') ||
        field === 'syncCredentialFence' || field.startsWith('syncCredentialFence.') ||
        field === 'importSyncStatus' || field.startsWith('importSyncStatus.'));
    },
  });
}
