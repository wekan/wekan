import { Meteor } from 'meteor/meteor';
import { Mongo } from 'meteor/mongo';
import { ReactiveCache } from '/imports/reactiveCache';
import { SWIMLANE_COLORS } from '/models/metadata/colors';
import { isHexColor, contrastText } from '/models/lib/contrastColor';
import PositionHistory from './positionHistory';
import Activities from '/models/activities';
import Boards from '/models/boards';
import Cards from '/models/cards';
import Lists, { normalizeListColor } from '/models/lists';
import { remapLabelIds } from '/models/lib/labelRemap';
import { createdAtAutoValue, modifiedAtAutoValue } from '/models/lib/schemaTimestamps';
const { SimpleSchema } = require('/imports/simpleSchema');

const Swimlanes = new Mongo.Collection('swimlanes');

/**
 * A swimlane is an line in the kaban board.
 */
Swimlanes.attachSchema(
  new SimpleSchema({
    // Scrum metadata is optional and hidden by default; only validated methods write it.
    scrum: { type: Object, optional: true, blackbox: true },
    scrumRevision: { type: Number, optional: true, min: 0 },
    kanboardId: { type: String, optional: true },
    title: {
      /**
       * the title of the swimlane
       */
      type: String,
    },
    archived: {
      /**
       * is the swimlane archived?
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
       * latest archiving date of the swimlane
       */
      type: Date,
      optional: true,
    },
    boardId: {
      /**
       * the ID of the board the swimlane is attached to
       */
      type: String,
    },
    createdAt: {
      /**
       * creation date of the swimlane
       */
      type: Date,
      autoValue: createdAtAutoValue,
    },
    sort: {
      /**
       * the sort value of the swimlane
       */
      type: Number,
      // XXX We should probably provide a default
      optional: true,
    },
    color: {
      /**
       * the color of the swimlane
       */
      type: String,
      optional: true,
      // silver is the default
      // #5514: accept a named palette color OR a custom '#rrggbb' hex chosen
      // from the color wheel (instead of a fixed allowedValues enum).
      custom() {
        const v = this.value;
        if (v === undefined || v === null || v === '') return undefined;
        if (SWIMLANE_COLORS.includes(v) || isHexColor(v)) return undefined;
        return 'notAllowed';
      },
    },
    updatedAt: {
      /**
       * when was the swimlane last edited
       */
      type: Date,
      optional: true,
      autoValue: modifiedAtAutoValue,
    },
    modifiedAt: {
      type: Date,
      autoValue: modifiedAtAutoValue,
    },
    type: {
      /**
       * The type of swimlane
       */
      type: String,
      defaultValue: 'swimlane',
    },
    height: {
      /**
       * The height of the swimlane in pixels.
       * -1 = auto-height (default)
       * 50-2000 = fixed height in pixels
       */
      type: Number,
      optional: true,
      defaultValue: -1,
      custom() {
        const h = this.value;
        if (h !== -1 && (h < 50 || h > 2000)) {
          return 'heightOutOfRange';
        }
      },
    },
    // NOTE: collapsed state is per-user only, stored in user profile.collapsedSwimlanes
    // and localStorage for non-logged-in users
    // NOTE: height is per-board (shared with all users), stored in swimlanes.height
  }),
);

Swimlanes.helpers({
  async copy(boardId, targetSwimlaneId = null, position = 'below', title = '', cardIdMap = null, withoutCards = false, copyOptions, copyMaps = null) {
    const oldId = this._id;
    const oldBoardId = this.boardId;
    const desiredTitle = typeof title === 'string' && title.trim().length > 0
      ? title.trim()
      : this.title;
    const { copiedScrumMetadata } = require('./lib/scrumCopy');
    // On another board: its sprint and release linked by name.
    const planning = Meteor.isServer && oldBoardId !== boardId && !copyMaps
      ? await require('/server/lib/scrumPlanningPair').scrumPlanningPair(oldBoardId, boardId) : null;
    const copiedMetadata = copiedScrumMetadata(this, boardId, { omit: !!copyMaps || copyOptions?.scrum === false, planning });

    if (process.env.DEBUG === 'true') {
      console.log('[copySwimlane] start', {
        oldSwimlaneId: oldId,
        oldBoardId,
        boardId,
        targetSwimlaneId,
        position,
        desiredTitle,
      });
    }

    const boardSwimlanes = (await ReactiveCache.getSwimlanes(
      { boardId, archived: false },
      { sort: { sort: 1 } },
    ))
      .sort((a, b) => a.sort - b.sort);

    let targetSort = boardSwimlanes.length;
    if (targetSwimlaneId) {
      const targetIndex = boardSwimlanes.findIndex(
        swimlane => swimlane._id === targetSwimlaneId,
      );
      if (targetIndex >= 0) {
        const selected = boardSwimlanes[targetIndex];
        if (position === 'above') {
          const prev = boardSwimlanes[targetIndex - 1];
          targetSort =
            prev && Number.isFinite(prev.sort)
              ? (prev.sort + selected.sort) / 2
              : selected.sort - 1;
        } else {
          const next = boardSwimlanes[targetIndex + 1];
          targetSort =
            next && Number.isFinite(next.sort)
              ? (selected.sort + next.sort) / 2
              : selected.sort + 1;
        }
      }
    }

    const copy = { ...this, boardId, sort: targetSort, title: desiredTitle };
    delete copy._id;
    delete copy.scrum;
    delete copy.scrumRevision;
    Object.assign(copy, copiedMetadata);
    const newSwimlaneId = await Swimlanes.insertAsync(copy);
    if (copyMaps) copyMaps.swimlanes[oldId] = newSwimlaneId;

    if (copyOptions && !copyOptions.lists) return newSwimlaneId;

    const sourceBoard = oldBoardId ? await ReactiveCache.getBoard(oldBoardId) : null;
    // Use the ASYNC default-swimlane getter here (this runs on the server): the
    // sync getDefaultSwimline() self-heals a swimlane-less board via a synchronous
    // Swimlanes.upsert(), which throws "update is not available on the server.
    // Please use updateAsync() instead." on Meteor 3 and aborted the whole board
    // copy (POST /api/boards/:id/copy). getDefaultSwimlineAsync() does the same
    // pick + idempotent upsertAsync self-heal.
    const sourceDefaultSwimlane =
      sourceBoard && typeof sourceBoard.getDefaultSwimlineAsync === 'function'
        ? await sourceBoard.getDefaultSwimlineAsync()
        : null;
    const sourceDefaultSwimlaneId = sourceDefaultSwimlane?._id;
    const isDefaultSourceSwimlane = sourceDefaultSwimlaneId === oldId;

    const listQuery = {
      boardId: oldBoardId,
      archived: false,
      swimlaneId: isDefaultSourceSwimlane ? { $in: [oldId, '', null] } : oldId,
    };

    // Copy all lists in swimlane
    const sourceLists = (await ReactiveCache.getLists(listQuery, { sort: { sort: 1 } }))
      .sort((a, b) => a.sort - b.sort);

    if (process.env.DEBUG === 'true') {
      console.log('[copySwimlane] source lists found', {
        count: sourceLists.length,
        listQuery,
      });
    }

    // #5158 "Copy Swimlane does not copy labels".
    // Card.copy() remaps each card's labels to the destination board BY NAME,
    // but it never CREATES labels that are missing on the destination board, so
    // when a swimlane is copied to ANOTHER board those label assignments are
    // silently lost. Pre-create the missing labels here (by name + color) so the
    // per-card remap inside card.copy() finds a match for every label.
    if (!withoutCards && oldBoardId && oldBoardId !== boardId && (!copyOptions || copyOptions.labels)) {
      const sourceBoardLabels =
        (sourceBoard && sourceBoard.labels) || [];
      const destBoard = await ReactiveCache.getBoard(boardId);
      if (destBoard) {
        // Collect every label id referenced by the cards being copied.
        const referencedLabelIds = new Set();
        for (const sourceList of sourceLists) {
          const cards = await ReactiveCache.getCards({
            listId: sourceList._id,
            archived: false,
            swimlaneId: isDefaultSourceSwimlane ? { $in: [oldId, '', null] } : oldId,
          });
          for (const card of cards) {
            for (const labelId of card.labelIds || []) {
              referencedLabelIds.add(labelId);
            }
          }
        }

        const { missingNames } = remapLabelIds(
          sourceBoardLabels,
          [...referencedLabelIds],
          destBoard.labels || [],
        );

        for (const name of missingNames) {
          const sourceLabel = sourceBoardLabels.find(
            label => label && label.name === name,
          );
          await destBoard.addLabel(name, sourceLabel && sourceLabel.color);
        }
      }
    }

    for (const sourceList of sourceLists) {
      // Always create a new list for the copied swimlane, even if title already exists.
      const newListId = await Lists.insertAsync({
        title: sourceList.title,
        boardId,
        sort: sourceList.sort,
        type: sourceList.type || 'list',
        archived: false,
        wipLimit: sourceList.wipLimit,
        swimlaneId: newSwimlaneId,
        color: sourceList.color,
        width: sourceList.width,
        ...copiedScrumMetadata(sourceList, boardId, { omit: !!copyMaps || copyOptions?.scrum === false }),
      });
      if (copyMaps) copyMaps.lists[sourceList._id] = newListId;

      // #4726 "Clone Board without cards": when withoutCards is set, the
      // board/swimlane/list/label/custom-field structure above is still
      // copied in full; only the per-card copy below is skipped.
      if (!withoutCards) {
        const cardQuery = {
          listId: sourceList._id,
          archived: false,
          swimlaneId: isDefaultSourceSwimlane ? { $in: [oldId, '', null] } : oldId,
        };
        const cards = await ReactiveCache.getCards(cardQuery, { sort: { sort: 1 } });

        for (const card of cards) {
          await card.copy(boardId, newSwimlaneId, newListId, cardIdMap, copyOptions, !!copyMaps);
        }
      }
    }

    return newSwimlaneId;
  },

  async move(toBoardId, targetSwimlaneId = null, position = 'below', title = '', actorId = null) {
    const desiredTitle = typeof title === 'string' && title.trim().length > 0
      ? title.trim()
      : this.title;
    const boardSwimlanes = (await ReactiveCache.getSwimlanes(
      { boardId: toBoardId, archived: false },
      { sort: { sort: 1 } },
    ))
      .filter(swimlane => swimlane._id !== this._id)
      .sort((a, b) => a.sort - b.sort);

    let targetSort = boardSwimlanes.length;
    if (targetSwimlaneId) {
      const targetIndex = boardSwimlanes.findIndex(
        swimlane => swimlane._id === targetSwimlaneId,
      );
      if (targetIndex >= 0) {
        const selected = boardSwimlanes[targetIndex];
        if (position === 'above') {
          const prev = boardSwimlanes[targetIndex - 1];
          targetSort =
            prev && Number.isFinite(prev.sort)
              ? (prev.sort + selected.sort) / 2
              : selected.sort - 1;
        } else {
          const next = boardSwimlanes[targetIndex + 1];
          targetSort =
            next && Number.isFinite(next.sort)
              ? (selected.sort + next.sort) / 2
              : selected.sort + 1;
        }
      }
    }

    if (Meteor.isServer && actorId && this.boardId !== toBoardId) {
      return require('/server/lib/restartOperations').startOperation('lane', this._id, {
        source: this.boardId, destination: toBoardId, laneId: this._id, sort: targetSort, title: desiredTitle,
      }, actorId);
    }
    for (const list of await this.lists()) {
      const toList = await ReactiveCache.getList({
        boardId: toBoardId,
        title: list.title,
        archived: false,
      });

      let toListId;
      if (toList) {
        toListId = toList._id;
      } else {
        const { copiedScrumMetadata } = require('./lib/scrumCopy');
        toListId = await Lists.insertAsync({
          ...copiedScrumMetadata(list, toBoardId),
          title: list.title,
          boardId: toBoardId,
          type: list.type,
          archived: false,
          wipLimit: list.wipLimit,
          swimlaneId: this._id,
        });
      }

      const cards = await ReactiveCache.getCards({
        listId: list._id,
        swimlaneId: this._id,
      });
      for (const card of cards) {
        await card.move(toBoardId, this._id, toListId);
      }
    }

    await Swimlanes.updateAsync(this._id, {
      $set: {
        boardId: toBoardId,
        sort: targetSort,
        title: desiredTitle,
      },
    });

    if (toBoardId !== this.boardId) {
      // Older active swimlanes may have no archived field.
      const remaining = await Swimlanes.findOneAsync(
        { boardId: this.boardId, archived: { $ne: true } },
        { fields: { _id: 1 } },
      );
      if (!remaining) {
        const sourceBoard = await this.board();
        await sourceBoard.ensureDefaultSwimlaneIdAsync();
      }
    }
  },

  cards() {
    const ret = ReactiveCache.getCards(
      Filter.mongoSelector({
        swimlaneId: this._id,
        archived: false,
      }),
      { sort: ['sort'] },
    );
    return ret;
  },

  lists() {
    return this.draggableLists();
  },
  newestLists() {
    // Revert to shared lists across swimlanes: filter by board only
    return ReactiveCache.getLists(
      {
        boardId: this.boardId,
        archived: false,
      },
      { sort: { modifiedAt: -1 } },
    );
  },
  draggableLists() {
    // Revert to shared lists across swimlanes: filter by board only
    return ReactiveCache.getLists(
      {
        boardId: this.boardId,
        //archived: false,
        deletedAt: null, // soft delete: hide deleted lists (docs/Features/Undo/README.md)
      },
      { sort: ['sort'] },
    );
  },

  myLists() {
    // Return per-swimlane lists: this swimlane's own lists.
    // Also include "shared" / pre-migration lists whose swimlaneId is empty or
    // null — they existed before the per-swimlane model and should remain
    // visible in EVERY swimlane as a fallback (matching old shared-list
    // behaviour) without requiring a database migration.
    return ReactiveCache.getLists(
      {
        boardId: this.boardId,
        $or: [
          { swimlaneId: this._id },
          { swimlaneId: null },   // null covers null AND missing field
          { swimlaneId: '' },     // empty string from old shared-lists era
        ],
        archived: false,
        deletedAt: null, // soft delete: hide deleted lists
      },
      { sort: ['sort'] },
    );
  },

  // Lists whose swimlaneId references a swimlane that no longer exists
  // (e.g. the swimlane was deleted after the per-swimlane migration).
  // These are collected separately so the template can display them in the
  // first swimlane as a fallback — keeping them visible without touching DB.
  orphanedSwimlaneLists(validSwimlaneIds) {
    // validSwimlaneIds: array of _id strings for currently-existing swimlanes.
    // A list is "orphaned" when its swimlaneId is a non-empty string that is
    // not among the valid IDs (so it can never appear via myLists()).
    const excluded = [...validSwimlaneIds, null, ''];
    return ReactiveCache.getLists(
      {
        boardId: this.boardId,
        archived: false,
        swimlaneId: { $nin: excluded },
      },
      { sort: ['sort'] },
    );
  },

  allCards() {
    const ret = ReactiveCache.getCards({ swimlaneId: this._id });
    return ret;
  },

  isCollapsed() {
    if (Meteor.isClient) {
      const user = ReactiveCache.getCurrentUser();
      if (user && user.getCollapsedSwimlaneFromStorage) {
        const stored = user.getCollapsedSwimlaneFromStorage(this.boardId, this._id);
        if (typeof stored === 'boolean') {
          return stored;
        }
      }
      if (!user && Users.getPublicCollapsedSwimlane) {
        const stored = Users.getPublicCollapsedSwimlane(this.boardId, this._id);
        if (typeof stored === 'boolean') {
          return stored;
        }
      }
    }
    return this.collapsed === true;
  },

  board() {
    return ReactiveCache.getBoard(this.boardId);
  },

  // A swimlane can be linked to, the same way a card and a list can.
  // models/lib/boardItemUrl.js
  originRelativeUrl(board) {
    const { buildSwimlaneRelativeUrl } = require('./lib/boardItemUrl');
    return buildSwimlaneRelativeUrl(this, board || this.board());
  },
  absoluteUrl(board) {
    const relativeUrl = this.originRelativeUrl(board);
    if (!relativeUrl) return undefined;
    return Meteor.absoluteUrl(relativeUrl.replace(/^\//, ''));
  },

  colorClass() {
    // #5514: a custom '#rrggbb' hex has no CSS class; it is applied inline via
    // colorStyle(). Named palette colors keep using their `swimlane-<name>` class.
    if (this.color && !isHexColor(this.color)) return `swimlane-${this.color}`;
    return '';
  },

  colorStyle() {
    // #5514: for a custom hex color, set the background inline plus an
    // automatically readable text color (contrastText) so the header title
    // stays visible. Empty for named colors (their CSS class sets both).
    if (isHexColor(this.color)) {
      return `background-color:${this.color} !important;color:${contrastText(this.color)} !important;`;
    }
    return '';
  },

  isTemplateSwimlane() {
    return this.type === 'template-swimlane';
  },

  isTemplateContainer() {
    return this.type === 'template-container';
  },

  isListTemplatesSwimlane() {
    const user = ReactiveCache.getCurrentUser();
    return (user.profile || {}).listTemplatesSwimlaneId === this._id;
  },

  isCardTemplatesSwimlane() {
    const user = ReactiveCache.getCurrentUser();
    return (user.profile || {}).cardTemplatesSwimlaneId === this._id;
  },

  isBoardTemplatesSwimlane() {
    const user = ReactiveCache.getCurrentUser();
    return (user.profile || {}).boardTemplatesSwimlaneId === this._id;
  },

  async remove() {
    return await Swimlanes.removeAsync({ _id: this._id });
  },

  async rename(title) {
    return await Swimlanes.updateAsync(this._id, { $set: { title } });
  },

  // NOTE: collapse() removed - collapsed state is per-user only
  // Use user.setCollapsedSwimlane(boardId, swimlaneId, collapsed) instead

  async archive() {
    if (this.isTemplateSwimlane()) {
      for (const list of await this.myLists()) {
        await list.archive();
      }
    }
    // #2292: archive the swimlane's cards WITH it, mirroring the card cascade
    // of Lists.archive() (models/lists.js). Without this the cards stayed
    // `archived: false` under an archived swimlane — invisible in every board
    // view AND in the Archive sidebar, and reassigned to another swimlane by
    // the startup rescue of #1959/#1971 (server/lib/schemaUpgradeSteps.js),
    // so restoring the swimlane later found it empty. The swimlane's
    // archivedAt is captured BEFORE the per-card archive() calls stamp each
    // card's archivedAt, so restore() below can recognise the cards that were
    // archived with the swimlane. Cards already archived by the user keep
    // their own archivedAt (see models/lib/swimlaneArchive.js).
    const { cardsToArchiveWithSwimlane } = require('./lib/swimlaneArchive');
    const archivedAt = new Date();
    for (const card of cardsToArchiveWithSwimlane(await this.allCards())) {
      await card.archive();
    }
    return await Swimlanes.updateAsync(this._id, { $set: { archived: true, archivedAt } });
  },

  async restore() {
    if (this.isTemplateSwimlane()) {
      for (const list of await this.myLists()) {
        await list.restore();
      }
    }
    // #2292: restore the cards that were archived WITH this swimlane by
    // archive() above (their archivedAt is at/after the swimlane's),
    // mirroring the card cascade of Lists.restore() (models/lists.js). Cards
    // the user archived individually BEFORE archiving the swimlane stay
    // archived (see models/lib/swimlaneArchive.js).
    const { cardsToRestoreWithSwimlane } = require('./lib/swimlaneArchive');
    for (const card of cardsToRestoreWithSwimlane(await this.allCards(), this.archivedAt)) {
      await card.restore();
    }
    return await Swimlanes.updateAsync(this._id, { $set: { archived: false } });
  },

  async setColor(newColor) {
    // Normalize so an offered-but-unsupported color (or a removal) becomes None
    // instead of being silently saved as the wrong color or rejected (#5382).
    // normalizeListColor returns '' for None; store null so the optional,
    // allowedValues-constrained schema field accepts it (as cards do).
    const color = normalizeListColor(newColor) || null;
    return await Swimlanes.updateAsync(this._id, { $set: { color } });
  },
});

Swimlanes.userArchivedSwimlanes = async userId => {
  return await ReactiveCache.getSwimlanes({
    boardId: { $in: await Boards.userBoardIds(userId, null) },
    archived: true,
  })
};

// The userId is what makes this the USER's archived swimlanes: it was declared
// with no parameter and called the finder with none either, so the finder asked
// for the boards of `undefined` and the answer was always empty - the archived
// half of a global search matched nothing (#6537).
Swimlanes.userArchivedSwimlaneIds = async userId => {
  const swimlanes = await Swimlanes.userArchivedSwimlanes(userId);
  return swimlanes.map(swim => { return swim._id; });
};

Swimlanes.archivedSwimlanes = async () => {
  return await ReactiveCache.getSwimlanes({ archived: true });
};

Swimlanes.archivedSwimlaneIds = async () => {
  const swimlanes = await Swimlanes.archivedSwimlanes();
  return swimlanes.map(swim => {
    return swim._id;
  });
};

Swimlanes.hookOptions.after.update = { fetchPrevious: false };

// Position history tracking methods
Swimlanes.helpers({
  /**
   * Track the original position of this swimlane
   */
  trackOriginalPosition() {
    const selector = {
      boardId: this.boardId,
      entityType: 'swimlane',
      entityId: this._id,
    };
    const document = {
      boardId: this.boardId,
      entityType: 'swimlane',
      entityId: this._id,
      originalPosition: {
        sort: this.sort,
        title: this.title,
      },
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
   * Get the original position history for this swimlane
   */
  getOriginalPosition() {
    const selector = {
      boardId: this.boardId,
      entityType: 'swimlane',
      entityId: this._id,
    };
    if (Meteor.isServer) {
      return PositionHistory.findOneAsync(selector);
    }
    return PositionHistory.findOne(selector);
  },

  /**
   * Check if this swimlane has moved from its original position
   */
  hasMovedFromOriginalPosition() {
    const history = this.getOriginalPosition();
    if (!history) return false;

    return history.originalPosition.sort !== this.sort;
  },

  /**
   * Get a description of the original position
   */
  getOriginalPositionDescription() {
    const history = this.getOriginalPosition();
    if (!history) return 'No original position data';

    return `Original position: ${history.originalPosition.sort || 0}`;
  },
});

export default Swimlanes;

// Prevent direct DDP writes bypassing Scrum reference and lifecycle validation.
if (Meteor.isServer) {
  Swimlanes.deny({
    insert(userId, doc) { return doc.scrum !== undefined || doc.scrumRevision !== undefined; },
    update(userId, doc, fields) {
      return fields.some(field => field === 'scrum' || field.startsWith('scrum.') || field === 'scrumRevision');
    },
  });
}
