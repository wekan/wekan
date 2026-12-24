// ============================================================================
// Startup schema upgrade (#6473 follow-up): bring TEXT DATA from EVERY old
// WeKan version to the newest database structure — on all platforms (Snap,
// Docker, Sandstorm, source) and regardless of database (MongoDB or
// FerretDB/SQLite, both speak the same wire protocol via the driver `Db`
// handle this module receives).
//
// WeKan v0.9–v8.00 ran `Migrations.add(...)` steps at startup; v8.01 disabled
// them (large databases caused long downtime) in favour of read-time
// compatibility — which covers the swimlane era but NOT everything. Data that
// jumped straight from an old version (or an old backup/Sandstorm grain) to
// current WeKan can still hold pre-migration shapes that today's code simply
// does not show: the text is in the database, but invisible.
//
// This module reinstates the safety net WITHOUT the downtime problem:
//  - VERSION-GATED: the `_wekan_migration` marker stores the WeKan version and
//    datetime of the last successful re-check. While the version is unchanged,
//    a boot costs ONE findOne — the re-check is mandatory only after a new
//    WeKan release (or WEKAN_FORCE_SCHEMA_UPGRADE=true).
//  - After a version change it RE-CHECKS everything and migrates ONLY what is
//    missing, using the fastest available query shapes for big databases
//    (thousands of cards): bounded findOne/countDocuments existence probes,
//    distinct() joins instead of full scans, and server-side updateMany
//    batches instead of per-document round trips.
//  - Every step is idempotent, so an interrupted boot resumes safely, and a
//    step failure never blocks WeKan from starting.
//  - Progress is published (getUpgradeState) for the migration dashboard,
//    which shows the Admin Panel product name when one is set.
//
// Steps (each replicates a v8.00 `server/migrations.js` step that has no
// replacement in current WeKan, verified against `git show v8.00:server/migrations.js`):
//   archived-flag-backfill   old docs missing `archived` never match the
//                            archived:false view queries -> invisible
//   type-defaults-backfill   docs from before the templates feature have no
//                            `type`; All Boards asks for type:'board' -> an
//                            old Sandstorm grain opened onto an empty page
//   card-list-other-board    #6814 / #5874: cards whose list belongs to ANOTHER
//                            board (moved before the move hook fixed that) are
//                            shown nowhere -> the board's first unarchived list;
//                            before swimlane-structure, which then rescues
//                            their swimlane in the same pass
//   swimlane-structure       add-swimlanes (v0.65) + dangling-listId rescue +
//                            #1959/#1971 Swimlanes-view visibility rescue
//                            (cards under deleted/archived/foreign swimlanes)
//   checklist-items-embedded add-checklist-items (v0.79): embedded
//                            checklist.items[] -> ChecklistItems collection
//   customfields-boardIds    mutate-boardIds-in-customfields (v2.49):
//                            scalar boardId -> boardIds array
//   board-allows-defaults    the add-*-allowed steps (v2.9–v5.43): missing
//                            allows* flags render as undefined=false and HIDE
//                            existing description/checklist/comment text
//   board-members-isactive   add-member-isactive-field: members without
//                            isActive are denied board access by
//                            isActiveMember()
//   board-permission-lowercase lowercase-board-permission: 'PUBLIC' boards
//                            silently became member-only
//   nonfinite-sort-repair    ±Infinity/NaN `sort` values (pre-#6472) break card
//                            ordering (board stuck on the spinner) and are
//                            rejected by FerretDB ("infinity values are not
//                            allowed"), aborting MongoDB->FerretDB migration ->
//                            reset to a finite 0
//   card-overtime-field      #6888: REST PUT stored isOverTime, which nothing
//                            reads; the schema and UI field is isOvertime ->
//                            folded into isOvertime where that is unset, and
//                            the stray field removed
//   spenttime-null-repair    #6940: imported cards (and boards) stored
//                            spentTime: null, which every $inc that logs time
//                            refuses -> 0, the schema default
//   card-children-boardid    #6793: comments/reactions/text notes/attachments
//                            still carrying the board their card was moved
//                            AWAY from -> the card's current board id
//   fs-path-heal             filesystem attachments/avatars whose recorded
//                            path predates the current WRITABLE_PATH layout
//                            (v6.10-18 uploads/<coll>, v6.19-v8.4x
//                            WRITABLE_PATH/<coll>, CFS->ostrio temp files):
//                            locate the binary and repoint/copy it
//   custom-fields-minicard-on #6812: boards with a "Show on card" custom
//                            field, whose minicards drew it before the switch
//                            allowsCustomFieldsOnMinicard (opt-in, false
//                            written into every board) -> switch on, once ever
//
// Pure, dependency-free (no Meteor imports) so it can be unit tested with
// plain Node against a driver-compatible Db object. The Meteor wrapper (and
// the /schema-upgrade-status dashboard) is server/startupSchemaUpgrade.js.
// ============================================================================

const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { computeStoragePaths } = require('../../models/lib/attachmentStoragePath');

const MARKER_COLL = '_wekan_migration';
const MARKER_ID = 'schema-upgrade';
// A step that must run ONCE EVER rather than once per version keeps its own marker
// beside that one: see checklist-minicard-unset.
const CHECKLIST_MINICARD_MARKER_ID = 'checklist-minicard-unset';
const COVER_ON_CARD_MARKER_ID = 'cover-on-card-on';
const CUSTOM_FIELDS_MINICARD_MARKER_ID = 'custom-fields-minicard-on';
// One server re-checks at a time (see runSchemaUpgrade).
const CLAIM_ID = 'schema-upgrade-running';
const CLAIM_STALE_MS = 2 * 60 * 60 * 1000;
// A re-check that left work it could not do (a file missing from every old
// location, an attachment whose kind cannot be told) is retried once a day,
// not at every start: each retry scans the large collections again.
const RETRY_UNCLEAN_MS = 24 * 60 * 60 * 1000;

// Meteor-style random document ids (Random.id(): 17 chars, unmistakable set),
// so upgraded documents look exactly like app-created ones.
const ID_CHARS = '23456789ABCDEFGHJKLMNPQRSTWXYZabcdefghijkmnopqrstuvwxyz';
// #6787: a list bound to the very swimlane it was CREATED in - recorded once,
// insert-only, in positionHistory - with none of its cards in another swimlane
// is per-swimlane by design. It is what Admin Panel / Problems / "Restore"
// (#6670, models/lib/listSwimlaneRestore.js) puts back, and it is not a v7.98
// stamp: those were stamped to the default swimlane AFTER the list existed.
// merge-per-swimlane-lists leaves these alone. Before this it un-bound them on
// every new WeKan release, so after each upgrade the Restore count came back
// to exactly the same number.
async function* listUpgradeBatches(db, boardIds) {
  // Keep the list and history reads bounded even on a large installation.
  // Never compare titles across boards, including boards with no lists.
  for (let start = 0; start < boardIds.length; start += 64) {
    const ids = boardIds.slice(start, start + 64);
    const groups = new Map(ids.map(id => [id, []]));
    const all = await db.collection('lists').find(
      { boardId: { $in: ids }, type: { $ne: 'template-list' } },
      { projection: { boardId: 1, title: 1, swimlaneId: 1, archived: 1, sort: 1, createdAt: 1 } },
    ).toArray();
    for (const list of all) groups.get(String(list.boardId)).push(list);
    const bound = all.filter(list => list.swimlaneId);
    const original = new Map();
    const mismatched = new Set();
    for (let i = 0; i < bound.length; i += 100) {
      const chunk = bound.slice(i, i + 100);
      const history = await db.collection('positionHistory').find(
        { entityType: 'list', entityId: { $in: chunk.map(l => String(l._id)) } },
        { projection: { _id: 0, entityId: 1, originalSwimlaneId: 1 } },
      ).toArray();
      for (const h of history) {
        if (typeof h.originalSwimlaneId === 'string' && h.originalSwimlaneId) {
          original.set(String(h.entityId), h.originalSwimlaneId);
        }
      }
      // Return at most one id per list, even if it has thousands of cards.
      const wrong = await db.collection('cards').distinct('listId', {
        $or: chunk.map(l => ({
          listId: String(l._id), swimlaneId: { $nin: [String(l.swimlaneId), null, ''] },
        })),
      });
      for (const id of wrong) mismatched.add(String(id));
    }
    for (const [boardId, rows] of groups) {
      const lists = rows.filter(l => !l.swimlaneId || mismatched.has(String(l._id)) ||
        original.get(String(l._id)) !== String(l.swimlaneId));
      yield { boardId, lists, mismatched };
    }
  }
}

function randomId(len = 17) {
  // Rejection sampling: 256 is not a multiple of ID_CHARS.length (55), so a
  // plain `byte % 55` skews toward the first characters (CodeQL
  // js/biased-cryptographic-random). Accept only bytes below the largest
  // multiple of the alphabet size and resample the rest.
  const limit = 256 - (256 % ID_CHARS.length);
  let out = '';
  while (out.length < len) {
    const bytes = crypto.randomBytes(len - out.length);
    for (let i = 0; i < bytes.length && out.length < len; i++) {
      if (bytes[i] < limit) out += ID_CHARS[bytes[i] % ID_CHARS.length];
    }
  }
  return out;
}

// ── live progress state for the migration dashboard ─────────────────────────
const upgradeState = {
  running: false,
  product: 'WeKan',        // Admin Panel product name when set
  appVersion: '',
  startedAt: null,
  finishedAt: null,
  currentStep: '',
  gated: false,            // true = skipped because the version was unchanged
  steps: {},               // name -> {status: pending|checking|running|done|skipped|error, fixed, unresolved, error}
  lastCheck: null,         // {version, at} of the previous successful re-check
};
function getUpgradeState() { return upgradeState; }
function resetState(appVersion) {
  upgradeState.running = true;
  upgradeState.product = 'WeKan';
  upgradeState.appVersion = appVersion || '';
  upgradeState.startedAt = new Date();
  upgradeState.finishedAt = null;
  upgradeState.currentStep = '';
  upgradeState.gated = false;
  upgradeState.steps = {};
  for (const s of steps) upgradeState.steps[s.name] = { status: 'pending', fixed: 0, unresolved: 0 };
}

// Board feature flags with schema defaultValue: true. SimpleSchema applies
// defaults ON INSERT ONLY, and the templates do raw property access — a board
// created before the flag existed reads `undefined`, which renders as FALSE
// and hides existing text (descriptions, checklists, comments, attachments).
// Kept in sync with models/boards.js by tests/schemaUpgradeSteps.test.cjs.
const BOARD_ALLOWS_TRUE_DEFAULTS = [
  'allowsSwimlaneDragging',
  'allowsListDragging',
  'allowsCardDragging',
  'allowsChecklistDragging',
  'allowsChecklistItemDragging',
  'allowsSubtaskDragging',

  'allowsMinicardCollapse',
  'allowsChecklistDueDate',
  'allowsChecklistTitle',
  'allowsSubtasks', 'allowsSubtasksOnMinicard',
  'allowsAttachments', 'allowsAttachmentsOnMinicard',
  'allowsChecklists', 'allowsChecklistsOnMinicard',
  'allowsComments',
  'allowsDescriptionTitle', 'allowsDescriptionTitleOnMinicard',
  'allowsDescriptionText',
  'allowsCoverAttachmentOnMinicard', 'allowsCoverAttachmentOnCard',
  'allowsActivities',
  'allowsLabels', 'allowsLabelsOnMinicard',
  'allowsCreator',
  'allowsCustomFields',
  'allowsAssignee', 'allowsAssigneeOnMinicard',
  'allowsMembers', 'allowsMembersOnMinicard',
  'allowsRequestedBy', 'allowsRequestedByOnMinicard',
  'allowsCardSortingByNumber',
  'allowsShowLists',
  'allowsAssignedBy', 'allowsAssignedByOnMinicard',
  'allowsReceivedDate', 'allowsReceivedDateOnMinicard',
  'allowsSpentTime', 'allowsSpentTimeOnMinicard',
  'allowsStartDate', 'allowsStartDateOnMinicard',
  'allowsEndDate', 'allowsEndDateOnMinicard',
  'allowsDueDate', 'allowsDueDateOnMinicard',
  // #6688: sections/badges that rendered unconditionally before they got a
  // toggle - true by default so an existing board keeps showing them.
  'allowsStickers', 'allowsStickersOnMinicard',
  'allowsLocation',
  'allowsDependencies', 'allowsDependenciesOnMinicard',
  'allowsFlowtime', 'allowsPomodoro',
  'allowsVote', 'allowsVoteOnMinicard',
  'allowsPoker', 'allowsPokerOnMinicard',
  'allowsTextNotes',
  'allowsCommentCountOnMinicard',
  // The work item type badge was on every minicard before it had a row.
  'allowsIssueTypeOnMinicard',
  // Sides added on 2026-10-02 for what the card or minicard already drew.
  'allowsCardColorOnCard',
  'allowsCardColorOnMinicard',
  'allowsParentCardOnCard',
  'allowsParentCardOnMinicard',
  'allowsLinkedCardOnCard',
  'allowsLinkedCardOnMinicard',
  'allowsCardButtonsOnCard',
  'allowsDescriptionBadgeOnMinicard',
  'allowsUnreadCommentsOnMinicard',
  'allowsCardCollapse',
  'allowsChecklistTitleOnMinicard',
  'allowsLabelTextOnCard',
];

const MISSING_OR_EMPTY = { $in: [null, ''] };   // matches missing, null and ''

// The `type` each collection's schema gives a new document (models/boards.js,
// swimlanes.js, lists.js, cards.js), for documents older than the field.
const TYPE_DEFAULTS = [
  ['boards', 'board'],
  ['swimlanes', 'swimlane'],
  ['lists', 'list'],
  ['cards', 'cardType-card'],
];

// #6481: match documents whose numeric `sort` is non-finite (+Infinity,
// -Infinity or NaN). A finite double satisfies BOTH bounds; +Inf fails $lte,
// -Inf fails $gte and NaN fails both, so the $nor selects exactly the non-finite
// numeric sorts. Crucially the predicate uses only FINITE literals
// (Number.MAX_VALUE), because FerretDB rejects Infinity/NaN even inside a query
// filter — so this is safe to run against FerretDB/SQLite as well as MongoDB.
const MAX_FINITE = 1.7976931348623157e308; // Number.MAX_VALUE
const NON_FINITE_SORT = {
  sort: { $type: 'number' },
  $nor: [{ sort: { $gte: -MAX_FINITE, $lte: MAX_FINITE } }],
};
// Collections that carry a numeric `sort` used for ordering.
const SORTED_COLLECTIONS = ['cards', 'lists', 'swimlanes', 'checklists', 'checklistItems'];

// ── individual steps ─────────────────────────────────────────────────────────
// Each step: { name, check(db,ctx) -> boolean (work exists),
//              run(db,ctx) -> {fixed, unresolved} } — all idempotent, and all
// using bounded/batched queries so big databases stay fast.

const SPENT_TIME_COLLECTIONS = ['cards', 'boards'];
const NULL_SPENT_TIME = { spentTime: { $type: 'null' } };

const steps = [
  {
    // Old (LibreBoard-era) documents can lack the `archived` field entirely —
    // and every board/list/card query in current WeKan filters with
    // `archived: false`, which a MISSING field does not match. Such boards,
    // swimlanes, lists and cards are invisible in BOTH the Swimlanes view and
    // the Lists view although their data is intact. One updateMany per
    // collection backfills the default. Must run FIRST: the visibility rescue
    // below relies on `archived: false` matching.
    name: 'archived-flag-backfill',
    async check(db) {
      for (const coll of ['boards', 'swimlanes', 'lists', 'cards']) {
        if (await db.collection(coll).findOne({ archived: { $exists: false } }, { projection: { _id: 1 } })) return true;
      }
      return false;
    },
    async run(db) {
      let fixed = 0;
      for (const coll of ['boards', 'swimlanes', 'lists', 'cards']) {
        const r = await db.collection(coll).updateMany(
          { archived: { $exists: false } },
          { $set: { archived: false } },
        );
        fixed += (r && r.modifiedCount) || 0;
      }
      return { fixed, unresolved: 0 };
    },
  },

  {
    // Documents made before the templates feature have no `type` at all: the
    // schemas' defaultValue fills it on insert only. All Boards publishes
    // `type: 'board'` (server/publications/boards.js) and the card queries ask
    // for `type: 'cardType-card'`, which a MISSING field does not match - so a
    // Sandstorm grain migrated from MongoDB 3 opened onto an empty All Boards
    // page, its one board intact in the database but shown nowhere. A missing,
    // null or empty type can only be an ordinary document from before types
    // existed; an explicit type (templates, linked cards) is never touched.
    name: 'type-defaults-backfill',
    async check(db) {
      for (const [coll] of TYPE_DEFAULTS) {
        if (await db.collection(coll).findOne({ type: MISSING_OR_EMPTY }, { projection: { _id: 1 } })) return true;
      }
      return false;
    },
    async run(db) {
      let fixed = 0;
      for (const [coll, type] of TYPE_DEFAULTS) {
        const r = await db.collection(coll).updateMany(
          { type: MISSING_OR_EMPTY },
          { $set: { type } },
        );
        fixed += (r && r.modifiedCount) || 0;
      }
      return { fixed, unresolved: 0 };
    },
  },

  {
    // #5874: a card moved to another board before the move hook kept it
    // consistent (server/lib/cardBoardConsistency.js) can still point at a list
    // of the board it LEFT. Every view of its own board selects cards by that
    // board's lists, so the card is shown nowhere - and swimlane-structure's
    // dangling-listId rescue does not see it, because the list does exist. One
    // production database had 706 such cards (391 not archived), the oldest moved
    // in early 2025. Give each its board's first unarchived list (or a "Rescued
    // Data" list when the board has none), like the dangling-listId rescue.
    //
    // The cards are read with a two-field projection; the work is one updateMany
    // per (list, board) pair that disagrees. Idempotent: a second pass finds
    // nothing.
    //
    // #6814: BEFORE swimlane-structure, which the steps run in order: a rescued
    // card whose new list is not bound to a swimlane keeps the swimlane of the
    // board it left, and swimlane-structure's foreign-swimlane rescue (#1959)
    // must see it in the same pass - after it, the card stayed hidden in the
    // Swimlanes view until the next release re-ran the checks.
    name: 'card-list-other-board',
    async check(db) {
      return (await foreignListPairs(db, { firstOnly: true })).length > 0;
    },
    async run(db) {
      let fixed = 0;
      const now = new Date();
      const pairs = await foreignListPairs(db);
      if (!pairs.length) return { fixed, unresolved: 0 };
      const lists = await db.collection('lists').find(
        { archived: { $ne: true }, type: { $ne: 'template-list' } },
        { projection: { _id: 1, boardId: 1, swimlaneId: 1, sort: 1 } },
      ).toArray();
      const firstListOf = new Map();
      for (const l of lists.sort((a, b) => (a.sort || 0) - (b.sort || 0))) {
        if (!firstListOf.has(String(l.boardId))) firstListOf.set(String(l.boardId), l);
      }
      for (const { listId, boardId } of pairs) {
        let target = firstListOf.get(boardId);
        if (!target) {
          target = { _id: randomId(), title: 'Rescued Data', boardId, swimlaneId: '', archived: false, sort: 0, type: 'list', createdAt: now, modifiedAt: now, updatedAt: now };
          await db.collection('lists').insertOne(target);
          firstListOf.set(boardId, target);
        }
        const set = { listId: String(target._id) };
        // a list bound to one swimlane only shows its cards in that swimlane
        if (target.swimlaneId) set.swimlaneId = String(target.swimlaneId);
        const r = await db.collection('cards').updateMany({ boardId, listId }, { $set: set });
        fixed += (r && r.modifiedCount) || 0;
      }
      return { fixed, unresolved: 0 };
    },
  },

  {
    // add-swimlanes (v0.65) + the dangling-listId rescue that the disabled
    // repair tools used to provide, PLUS the Swimlanes-view visibility rescue
    // of #1959/#1971: every board gets a swimlane, every list/card gets a
    // swimlaneId, cards whose listId points nowhere are rescued to a visible
    // list, and unarchived cards whose swimlaneId points at a DELETED,
    // ARCHIVED or other-board swimlane (invisible in Swimlanes view) are
    // reassigned to the board's first visible swimlane — so all lists and
    // cards are visible in both the Swimlanes view and the Lists view.
    name: 'swimlane-structure',
    async check(db) {
      // bounded existence probes — no scans. NOTE: lists with EMPTY swimlaneId
      // are deliberately NOT backfilled — a shared board-wide list ('') renders
      // in every swimlane via myLists()'s null/'' fallback, and stamping it to
      // one swimlane would HIDE it from all other swimlanes in Swimlanes view.
      if (await db.collection('cards').findOne({ swimlaneId: MISSING_OR_EMPTY }, { projection: { _id: 1 } })) return true;
      // set-joins via distinct(): result sizes are bounded by the number of
      // lists/swimlanes/boards, never by the number of cards
      const boardIds = (await db.collection('boards').distinct('_id')).map(String);
      const swimlaneBoards = new Set((await db.collection('swimlanes').distinct('boardId')).map(String));
      if (boardIds.some(b => !swimlaneBoards.has(b))) return true;
      const listIds = new Set((await db.collection('lists').distinct('_id')).map(String));
      const usedListIds = (await db.collection('cards').distinct('listId')).map(String);
      if (usedListIds.some(id => id && id !== 'null' && id !== 'undefined' && !listIds.has(id))) return true;
      // #1959/#1971: any unarchived card under a DELETED or foreign swimlane?
      //
      // Not an archived one, and that is a correction rather than a detail.
      // Archiving a swimlane leaves its cards where they are, `archived: false`,
      // hidden because their swimlane is hidden - so treating "swimlane is
      // archived" as breakage hoisted them into the first visible swimlane and
      // they came back, sometimes years later. Reported by email on 2026-08-13:
      // "Previously archived cards (some several years old) have reappeared.
      // These cards have incorrectly been placed in the top swimlane."
      //
      // A card is only orphaned when its swimlane does not exist at all, or
      // belongs to another board. existsById knows the difference.
      const swimlanes = await loadVisibleSwimlanes(db);
      const usedSwimlaneIds = (await db.collection('cards').distinct('swimlaneId', { archived: false })).map(String);
      for (const swId of usedSwimlaneIds) {
        if (!swId || swId === 'null' || swId === 'undefined') continue;
        const owner = swimlanes.existsById.get(swId);
        if (!owner) return true;   // deleted swimlane: the card has nowhere to be
        // same-board check needs the referencing boards (bounded by board count)
        const boards = (await db.collection('cards').distinct('boardId', { swimlaneId: swId, archived: false })).map(String);
        if (boards.some(b => b !== owner)) return true;   // foreign swimlane
      }
      return false;
    },
    async run(db) {
      let fixed = 0;
      const now = new Date();
      // a VISIBLE (unarchived, non-template) default swimlane per board —
      // boards and swimlanes are few. #1959: assigning to any first swimlane
      // could pick an archived one, and the card stayed invisible.
      const boards = await db.collection('boards').find({}, { projection: { _id: 1 } }).toArray();
      let visible = await loadVisibleSwimlanes(db);
      const defaultSwimlaneOf = new Map(visible.firstOfBoard);
      for (const b of boards) {
        const boardId = String(b._id);
        if (!defaultSwimlaneOf.has(boardId)) {
          const sw = { _id: randomId(), title: 'Default', boardId, archived: false, sort: 0, type: 'swimlane', createdAt: now, modifiedAt: now, updatedAt: now };
          await db.collection('swimlanes').insertOne(sw);
          defaultSwimlaneOf.set(boardId, String(sw._id));
          visible.byId.set(String(sw._id), boardId);
          fixed++;
        }
      }
      // missing swimlaneId on CARDS: ONE server-side updateMany per board — no
      // per-document round trips, no matter how many thousands of cards.
      // Lists are NOT stamped (see check() note: '' means shared across swimlanes).
      for (const [boardId, swId] of defaultSwimlaneOf) {
        const r = await db.collection('cards').updateMany(
          { boardId, swimlaneId: MISSING_OR_EMPTY },
          { $set: { swimlaneId: swId } },
        );
        fixed += (r && r.modifiedCount) || 0;
      }
      // dangling listId rescue: distinct() finds the bad ids (bounded by the
      // number of lists ever referenced), then one updateMany per (bad id, board)
      const lists = await db.collection('lists').find({}, { projection: { _id: 1, boardId: 1, swimlaneId: 1, sort: 1 } }).toArray();
      const listIds = new Set(lists.map(l => String(l._id)));
      const firstListOf = new Map();
      for (const l of lists.sort((a, b2) => (a.sort || 0) - (b2.sort || 0))) {
        if (!firstListOf.has(String(l.boardId))) firstListOf.set(String(l.boardId), l);
      }
      const rescuedListOf = new Map();
      const badListIds = (await db.collection('cards').distinct('listId'))
        .map(String).filter(id => id && id !== 'null' && id !== 'undefined' && !listIds.has(id));
      for (const badId of badListIds) {
        const boardsOfBad = (await db.collection('cards').distinct('boardId', { listId: badId })).map(String);
        for (const boardId of boardsOfBad) {
          let target = firstListOf.get(boardId) || rescuedListOf.get(boardId);
          if (!target) {
            target = { _id: randomId(), title: 'Rescued Data', boardId, swimlaneId: defaultSwimlaneOf.get(boardId) || '', archived: false, sort: 0, type: 'list', createdAt: now, modifiedAt: now, updatedAt: now };
            await db.collection('lists').insertOne(target);
            rescuedListOf.set(boardId, target);
          }
          const r = await db.collection('cards').updateMany(
            { boardId, listId: badId },
            { $set: { listId: String(target._id), swimlaneId: String(target.swimlaneId || defaultSwimlaneOf.get(boardId) || '') } },
          );
          fixed += (r && r.modifiedCount) || 0;
        }
      }
      // #1959/#1971: unarchived cards whose swimlaneId points at a DELETED or
      // other-board swimlane never render in the Swimlanes view. A card under an
      // ARCHIVED swimlane is NOT one of those: it is hidden on purpose, and
      // moving it to the first visible swimlane is how archived cards reappeared
      // years later (email, 2026-08-13). distinct() bounds the work by the
      // number of referenced swimlanes; the fix is one updateMany per (bad
      // swimlane, board).
      const usedSwimlaneIds = (await db.collection('cards').distinct('swimlaneId', { archived: false })).map(String);
      for (const swId of usedSwimlaneIds) {
        if (!swId || swId === 'null' || swId === 'undefined') continue;
        const owner = visible.existsById.get(swId);
        const boardsOfSw = (await db.collection('cards').distinct('boardId', { swimlaneId: swId, archived: false })).map(String);
        for (const boardId of boardsOfSw) {
          if (owner === boardId) continue;   // visible swimlane on the right board
          const target = defaultSwimlaneOf.get(boardId);
          if (!target || target === swId) continue;
          const r = await db.collection('cards').updateMany(
            { boardId, swimlaneId: swId, archived: false },
            { $set: { swimlaneId: target } },
          );
          fixed += (r && r.modifiedCount) || 0;
        }
      }
      return { fixed, unresolved: 0 };
    },
  },

  {
    // v7.98 'per-swimlane lists' era: the migrate-lists-to-per-swimlane step
    // stamped every list to the default swimlane (hiding it from every other
    // swimlane in today's Swimlanes view), and the v8.07–v8.19 board-open
    // repair DUPLICATED lists per swimlane (rendering duplicate columns per
    // title in today's board-wide Lists view). Current WeKan renders shared
    // lists (swimlaneId '') in every swimlane, so: merge same-title copies
    // back into ONE shared list — cards keep their own swimlaneId, preserving
    // per-swimlane grouping and order, and card/list drag between swimlanes
    // keeps working — then clear the stamped swimlaneIds. Copies the user
    // RENAMED differently per swimlane are deliberately kept as their own
    // lists (merging them would lose the distinct names). Boards are detected
    // by the era's own markers (fixMissingListsCompleted /
    // comprehensiveMigrationCompleted), duplicate titles, or a list whose
    // cards disagree with its stamped swimlane; healthy boards are untouched.
    name: 'merge-per-swimlane-lists',
    async check(db) {
      if (await db.collection('boards').findOne(
        { $or: [{ fixMissingListsCompleted: true }, { comprehensiveMigrationCompleted: true }] },
        { projection: { _id: 1 } },
      )) return true;
      const boardIds = (await db.collection('lists').distinct('boardId', { swimlaneId: { $nin: [null, ''] }, type: { $ne: 'template-list' } })).map(String);
      for await (const { lists, mismatched } of listUpgradeBatches(db, boardIds)) {
        const seen = new Set();
        for (const l of lists) {
          if (l.archived === true) continue;
          if (seen.has(l.title)) return true;   // per-swimlane duplicate copies
          seen.add(l.title);
        }
        if (lists.some(l => mismatched.has(String(l._id)))) return true;
      }
      return false;
    },
    async run(db) {
      let fixed = 0;
      const markerBoards = (await db.collection('boards').find(
        { $or: [{ fixMissingListsCompleted: true }, { comprehensiveMigrationCompleted: true }] },
        { projection: { _id: 1 } },
      ).toArray()).map(b => String(b._id));
      const stampedBoards = (await db.collection('lists').distinct('boardId', { swimlaneId: { $nin: [null, ''] }, type: { $ne: 'template-list' } })).map(String);
      const marked = new Set(markerBoards);
      const ids = [...new Set([...markerBoards, ...stampedBoards])];
      for await (const { boardId, lists, mismatched } of listUpgradeBatches(db, ids)) {
        // Only act on boards that actually show an era symptom (duplicate titles
        // or a card/list swimlane mismatch or the marker) — a healthy natively
        // per-swimlane board is left exactly as it is.
        const unarchived = lists.filter(l => l.archived !== true);
        const titleCount = new Map();
        for (const l of unarchived) titleCount.set(l.title, (titleCount.get(l.title) || 0) + 1);
        if (!marked.has(boardId) && ![...titleCount.values()].some(n => n > 1) &&
            !unarchived.some(l => mismatched.has(String(l._id)))) continue;
        // merge same-title unarchived copies into one canonical shared list
        const groups = new Map();
        for (const l of unarchived) {
          const g = groups.get(l.title) || [];
          g.push(l);
          groups.set(l.title, g);
        }
        for (const group of groups.values()) {
          if (group.length < 2) continue;
          group.sort((a, b) =>
            ((a.swimlaneId ? 1 : 0) - (b.swimlaneId ? 1 : 0)) ||
            ((a.createdAt || 0) - (b.createdAt || 0)) ||
            ((a.sort || 0) - (b.sort || 0)));
          const canonical = group[0];
          for (const m of group.slice(1)) {
            // cards KEEP their swimlaneId — only the column pointer moves
            await db.collection('cards').updateMany({ listId: String(m._id) }, { $set: { listId: String(canonical._id) } });
            try { await db.collection('activities').updateMany({ listId: String(m._id) }, { $set: { listId: String(canonical._id) } }); } catch { /* history relink is best-effort */ }
            await db.collection('lists').deleteOne({ _id: m._id });
            fixed++;
          }
        }
        // shared lists render in EVERY swimlane via the '' fallback
        const r = await db.collection('lists').updateMany(
          { boardId, type: { $ne: 'template-list' }, swimlaneId: { $nin: [null, ''] }, _id: { $in: lists.map(l => l._id) } },
          { $set: { swimlaneId: '' } },
        );
        fixed += (r && r.modifiedCount) || 0;
        // drop the era markers so the on-demand repair tools are usable again
        await db.collection('boards').updateOne(
          { _id: boardId },
          { $unset: { fixMissingListsCompleted: 1, fixMissingListsCompletedAt: 1, comprehensiveMigrationCompleted: 1 } },
        );
      }
      return { fixed, unresolved: 0 };
    },
  },

  {
    // add-checklist-items (v0.79): before 2018 checklist items lived embedded
    // in checklist.items[]; current WeKan reads ONLY the ChecklistItems
    // collection, so embedded items are invisible although their text is in
    // the database. Extract them exactly like the original migration did,
    // then $unset the embedded array. The find is targeted ('items.0' exists),
    // so only affected checklists are ever read.
    name: 'checklist-items-embedded',
    async check(db) {
      return !!await db.collection('checklists').findOne({ 'items.0': { $exists: true } }, { projection: { _id: 1 } });
    },
    async run(db) {
      let fixed = 0;
      const now = new Date();
      const cursor = db.collection('checklists').find({ 'items.0': { $exists: true } });
      for await (const checklist of cursor) {
        const items = (checklist.items || []).slice().sort((a, b) => (a.sort || 0) - (b.sort || 0));
        // one query for already-extracted duplicates (interrupted-boot resume)
        const existing = await db.collection('checklistItems')
          .find({ checklistId: String(checklist._id) }, { projection: { title: 1, sort: 1, isFinished: 1 } }).toArray();
        const seen = new Set(existing.map(i => `${i.title}\u0000${i.sort}\u0000${!!i.isFinished}`));
        const docs = [];
        for (let index = 0; index < items.length; index++) {
          const item = items[index] || {};
          const doc = {
            _id: randomId(),
            title: item.title ? item.title : 'Checklist',
            sort: index,
            isFinished: !!item.isFinished,
            checklistId: String(checklist._id),
            cardId: String(checklist.cardId || ''),
            createdAt: now,
            modifiedAt: now,
          };
          if (seen.has(`${doc.title}\u0000${doc.sort}\u0000${doc.isFinished}`)) continue;
          docs.push(doc);
        }
        if (docs.length) {
          // batched insert — one round trip per checklist, not per item
          await db.collection('checklistItems').insertMany(docs, { ordered: false });
          fixed += docs.length;
        }
        await db.collection('checklists').updateOne({ _id: checklist._id }, { $unset: { items: 1 } });
      }
      await cursor.close();
      return { fixed, unresolved: 0 };
    },
  },

  {
    // mutate-boardIds-in-customfields (v2.49): custom field definitions used a
    // scalar boardId; everything in current WeKan queries the boardIds array,
    // so old definitions (names, dropdown texts) and their card values were
    // orphaned.
    name: 'customfields-boardIds',
    async check(db) {
      return !!await db.collection('customFields').findOne({ boardId: { $exists: true } }, { projection: { _id: 1 } });
    },
    async run(db) {
      let fixed = 0;
      const cursor = db.collection('customFields').find({ boardId: { $exists: true } });
      for await (const cf of cursor) {
        const update = { $unset: { boardId: '' } };
        if (!Array.isArray(cf.boardIds) || cf.boardIds.length === 0) {
          update.$set = { boardIds: [String(cf.boardId)] };
        }
        await db.collection('customFields').updateOne({ _id: cf._id }, update);
        fixed++;
      }
      await cursor.close();
      return { fixed, unresolved: 0 };
    },
  },

  {
    // The add-*-allowed steps (v2.9–v5.43): schema defaults fire on insert
    // only, and the card-details templates do raw property access — a missing
    // allows* flag hides existing description/checklist/comment/attachment
    // text even though it is all still in the database. Backfill the
    // defaultValue:true flags with server-side updateMany batches.
    name: 'board-allows-defaults',
    async check(db) {
      return !!await db.collection('boards').findOne(
        { $or: BOARD_ALLOWS_TRUE_DEFAULTS.map(f => ({ [f]: { $exists: false } })) },
        { projection: { _id: 1 } },
      );
    },
    async run(db) {
      let fixed = 0;
      for (const f of BOARD_ALLOWS_TRUE_DEFAULTS) {
        const r = await db.collection('boards').updateMany(
          { [f]: { $exists: false } },
          { $set: { [f]: true } },
        );
        fixed += (r && r.modifiedCount) || 0;
      }
      return { fixed, unresolved: 0 };
    },
  },

  {
    // #6532: an attachment that came through a migration from WeKan 6 can lack
    // the flags Meteor-Files writes at upload time - isImage, isVideo, isPDF,
    // and sometimes `extension` and `type` as well. The card view renders from
    // exactly those flags, so a migrated image drew an empty white box while the
    // same file downloaded perfectly and showed as a board cover. The client
    // derives them (models/lib/attachmentKind.js) so the picture is back
    // immediately; this writes the same answer to the documents, so the REST
    // API, the exports and anything else reading the flags agree with the UI.
    name: 'attachment-kind-flags',
    async check(db) {
      return !!await db.collection('attachments').findOne(
        { isImage: { $exists: false }, isVideo: { $exists: false } },
        { projection: { _id: 1 } },
      );
    },
    async run(db) {
      const { attachmentKindFix } = require('/models/lib/attachmentKind');
      let fixed = 0;
      let unresolved = 0;
      const cursor = db.collection('attachments').find(
        {},
        { projection: { name: 1, type: 1, mime: 1, 'mime-type': 1, contentType: 1,
          extension: 1, ext: 1, versions: 1, isImage: 1, isVideo: 1, isAudio: 1,
          isPDF: 1, isJSON: 1, isText: 1, meta: 1 } },
      );
      for await (const doc of cursor) {
        const fix = attachmentKindFix(doc);
        if (!fix) continue;
        // A file whose kind cannot be told from either its type or its name is
        // left alone rather than guessed at.
        if (!fix.isImage && !fix.isVideo && !fix.isAudio && !fix.isPDF
            && !fix.isJSON && !fix.isText && !fix.extension && !fix.type) {
          unresolved += 1;
          continue;
        }
        await db.collection('attachments').updateOne({ _id: doc._id }, { $set: fix });
        fixed += 1;
      }
      return { fixed, unresolved };
    },
  },

  {
    // add-member-isactive-field: members without isActive are treated as
    // INACTIVE by isActiveMember()/activeMembers — pre-2015 board members
    // were silently denied access. Explicit isActive:false is respected.
    // $elemMatch keeps the query server-side; if the backend rejects it we
    // fall back to a projection scan of boards (a small collection).
    name: 'board-members-isactive',
    async check(db, ctx) {
      try {
        return !!await db.collection('boards').findOne(
          { members: { $elemMatch: { isActive: { $exists: false } } } },
          { projection: { _id: 1 } },
        );
      } catch (e) {
        ctx.log(`board-members-isactive: $elemMatch probe unsupported (${e.message}); scanning boards`);
        const cursor = db.collection('boards').find({ 'members.0': { $exists: true } }, { projection: { members: 1 } });
        for await (const b of cursor) {
          if ((b.members || []).some(m => m && m.isActive === undefined)) { await cursor.close(); return true; }
        }
        return false;
      }
    },
    async run(db) {
      let fixed = 0;
      let cursor;
      try {
        cursor = db.collection('boards').find(
          { members: { $elemMatch: { isActive: { $exists: false } } } },
          { projection: { members: 1 } },
        );
        // touch the cursor so an unsupported operator throws HERE
        await cursor.hasNext?.();
      } catch {
        cursor = db.collection('boards').find({ 'members.0': { $exists: true } }, { projection: { members: 1 } });
      }
      for await (const b of cursor) {
        const members = b.members || [];
        if (!members.some(m => m && m.isActive === undefined)) continue;
        const patched = members.map(m => (m && m.isActive === undefined ? { ...m, isActive: true } : m));
        await db.collection('boards').updateOne({ _id: b._id }, { $set: { members: patched } });
        fixed++;
      }
      await cursor.close();
      return { fixed, unresolved: 0 };
    },
  },

  {
    // Older group removals could leave active board grants behind. Compare
    // only recorded grants, never infer the origin of a direct membership.
    name: 'stale-group-grants',
    async check(db) {
      return !!await db.collection('boards').findOne(
        { members: { $elemMatch: { 'grantedBy.0': { $exists: true } } } },
        { projection: { _id: 1 } },
      );
    },
    async run(db) {
      const boards = db.collection('boards');
      let fixed = 0, unresolved = 0;
      const cursor = boards.find(
        { members: { $elemMatch: { 'grantedBy.0': { $exists: true } } } },
        { projection: { members: 1 } },
      );
      for await (const board of cursor) {
        const derived = board.members.filter(m => m && Array.isArray(m.grantedBy) && m.grantedBy.length);
        const users = await db.collection('users').find(
          { _id: { $in: derived.map(m => m.userId) } },
          { projection: { teams: 1, orgs: 1 } },
        ).toArray();
        const current = new Map(users.map(user => [user._id, new Set([
          ...(user.teams || []).filter(Boolean).map(t => 'team:' + t.teamId),
          ...(user.orgs || []).filter(Boolean).map(o => 'org:' + o.orgId),
        ])]));
        const changes = {};
        board.members.forEach((member, index) => {
          if (!Array.isArray(member?.grantedBy) || !current.has(member.userId)) return;
          const keep = member.grantedBy.filter(grant =>
            !/^(team|org):/.test(grant) || current.get(member.userId).has(grant));
          if (keep.length === member.grantedBy.length) return;
          const next = { ...member, grantedBy: keep };
          if (!keep.length && member.isAdmin) delete next.grantedBy;
          else if (!keep.length) next.isActive = false;
          changes['members.' + index] = next;
        });
        if (!Object.keys(changes).length) continue;
        // A concurrent membership edit invalidates the indexes above.
        const result = await boards.updateOne({ _id: board._id, members: board.members }, { $set: changes });
        if (result.matchedCount) fixed++;
        else unresolved++;
      }
      return { fixed, unresolved };
    },
  },

  {
    // lowercase-board-permission: LibreBoard-era 'PUBLIC'/'PRIVATE' values —
    // current code compares permission === 'public', so an uppercase public
    // board silently became member-only.
    name: 'board-permission-lowercase',
    async check(db) {
      return !!await db.collection('boards').findOne(
        { permission: { $in: ['PUBLIC', 'PRIVATE', 'Public', 'Private'] } },
        { projection: { _id: 1 } },
      );
    },
    async run(db) {
      let fixed = 0;
      for (const [from, to] of [['PUBLIC', 'public'], ['Public', 'public'], ['PRIVATE', 'private'], ['Private', 'private']]) {
        const r = await db.collection('boards').updateMany({ permission: from }, { $set: { permission: to } });
        fixed += (r && r.modifiedCount) || 0;
      }
      return { fixed, unresolved: 0 };
    },
  },

  {
    // #6481: repair non-finite numeric `sort` values (±Infinity / NaN) written
    // by old WeKan versions before #6472 guarded the rule-move sort math
    // (Math.min/Math.max of an empty list returns ±Infinity). A corrupt sort
    // breaks client-side card ordering — a board can hang forever on the
    // loading spinner — and is REJECTED outright by FerretDB/SQLite ("invalid
    // value { sort: +Inf } (infinity values are not allowed)"), which aborted
    // MongoDB->FerretDB migrations part-way through the cards collection. Reset
    // every non-finite sort to 0: a valid, renderable value (ties break by _id,
    // and the user can re-sort). Idempotent and cheap once healed.
    name: 'nonfinite-sort-repair',
    async check(db) {
      for (const coll of SORTED_COLLECTIONS) {
        if (await db.collection(coll).findOne(NON_FINITE_SORT, { projection: { _id: 1 } })) return true;
      }
      return false;
    },
    async run(db) {
      let fixed = 0;
      for (const coll of SORTED_COLLECTIONS) {
        const r = await db.collection(coll).updateMany(NON_FINITE_SORT, { $set: { sort: 0 } });
        fixed += (r && r.modifiedCount) || 0;
      }
      return { fixed, unresolved: 0 };
    },
  },

  {
    // card-overtime-field (#6888): the REST card PUT stored its isOverTime
    // parameter under that spelling (b895e61237 until #6888), while the
    // schema, the UI and every reader use isOvertime - so an overtime set
    // through the API answered 200 and was seen nowhere. #6888 writes the
    // right field from now on; this carries over what was written before.
    // Where a card has both, isOvertime - the one shown - is kept. Two
    // updateMany batches and an $unset; idempotent, nothing left after.
    name: 'card-overtime-field',
    async check(db) {
      return !!(await db.collection('cards').findOne({ isOverTime: { $exists: true } }, { projection: { _id: 1 } }));
    },
    async run(db) {
      const cards = db.collection('cards');
      let fixed = 0;
      for (const value of [true, false]) {
        const r = await cards.updateMany({ isOverTime: value, isOvertime: { $exists: false } }, { $set: { isOvertime: value } });
        fixed += (r && r.modifiedCount) || 0;
      }
      await cards.updateMany({ isOverTime: { $exists: true } }, { $unset: { isOverTime: '' } });
      return { fixed, unresolved: 0 };
    },
  },

  {
    // spenttime-null-repair (#6940): the board import wrote
    // `spentTime: card.spentTime || null`, so every imported card without
    // logged time holds an explicit null - 429,620 of them on the server that
    // reported it - and MongoDB and FerretDB refuse the $inc that logs time on
    // a null. The import now writes 0, the Cards and Boards hooks turn an $inc
    // of a stored null into a $set (models/lib/spentTime.js), and this resets
    // what is already stored. $type 'null' matches an explicit null only, not
    // a card that has no spentTime at all. One updateMany per collection.
    name: 'spenttime-null-repair',
    async check(db) {
      for (const coll of SPENT_TIME_COLLECTIONS) {
        if (await db.collection(coll).findOne(NULL_SPENT_TIME, { projection: { _id: 1 } })) return true;
      }
      return false;
    },
    async run(db) {
      let fixed = 0;
      for (const coll of SPENT_TIME_COLLECTIONS) {
        const r = await db.collection(coll).updateMany(NULL_SPENT_TIME, { $set: { spentTime: 0 } });
        fixed += (r && r.modifiedCount) || 0;
      }
      return { fixed, unresolved: 0 };
    },
  },

  {
    // checklist-minicard-unset: `showChecklistAtMinicard: false` written by the
    // old schema default, which now means something it did not mean then.
    //
    // The minicard used to ask `board.allowsChecklistsOnMinicard ||
    // checklist.showChecklistAtMinicard`, and the board flag is on by default - so
    // a checklist's own false meant "follow the board" and nothing else. It is an
    // OVERRIDE now (models/lib/minicardChecklistVisibility.js), so a stored false
    // means "hide this one", and leaving the ones the old default wrote in place
    // would hide every checklist on every minicard - the mirror image of the bug
    // being fixed. Unsetting them restores exactly the old meaning: no opinion,
    // follow the board.
    //
    // ONCE EVER, not once per version - every other step here may re-run on the
    // next release because re-running changes nothing. This one is different: after
    // it has run, a stored false is a CHOICE somebody made with the toggle, and
    // clearing those on the next upgrade would quietly put their checklists back on
    // the minicard. So it records itself in the marker collection and never looks
    // at the data again.
    name: 'checklist-minicard-unset',
    async check(db) {
      const done = await db.collection(MARKER_COLL)
        .findOne({ _id: CHECKLIST_MINICARD_MARKER_ID }, { projection: { _id: 1 } });
      if (done) return false;
      return !!await db.collection('checklists').findOne(
        { showChecklistAtMinicard: false },
        { projection: { _id: 1 } },
      );
    },
    async run(db) {
      const r = await db.collection('checklists').updateMany(
        { showChecklistAtMinicard: false },
        { $unset: { showChecklistAtMinicard: '' } },
      );
      await db.collection(MARKER_COLL).updateOne(
        { _id: CHECKLIST_MINICARD_MARKER_ID },
        { $set: { at: new Date() } },
        { upsert: true },
      );
      return { fixed: (r && r.modifiedCount) || 0, unresolved: 0 };
    },
  },

  {
    // The cover image on the opened card is ON by default now
    // (docs/Features/Cards/Card-Fields.md): a card shows its cover when it has
    // one. It was opt-in, and the schema's false was written into every board
    // created since, so a board that never chose is turned on here.
    //
    // ONCE EVER, like checklist-minicard-unset: after this has run, a false is a
    // choice somebody made in Board Settings / Card. Unlike that step its marker
    // does not wait for a board to change: with any board it runs (and marks);
    // with none - a new install, nothing created while it was opt-in - it marks
    // itself done here. Either way a board turned off later is never turned back
    // on by the next upgrade.
    name: 'cover-on-card-on',
    async check(db) {
      const markers = db.collection(MARKER_COLL);
      if (await markers.findOne({ _id: COVER_ON_CARD_MARKER_ID }, { projection: { _id: 1 } })) return false;
      if (await db.collection('boards').findOne({}, { projection: { _id: 1 } })) return true;
      await markers.updateOne({ _id: COVER_ON_CARD_MARKER_ID }, { $set: { at: new Date() } }, { upsert: true });
      return false;
    },
    async run(db) {
      const r = await db.collection('boards').updateMany(
        { allowsCoverAttachmentOnCard: { $ne: true } },
        { $set: { allowsCoverAttachmentOnCard: true } },
      );
      await db.collection(MARKER_COLL).updateOne(
        { _id: COVER_ON_CARD_MARKER_ID },
        { $set: { at: new Date() } },
        { upsert: true },
      );
      return { fixed: (r && r.modifiedCount) || 0, unresolved: 0 };
    },
  },

  {
    // Custom fields on minicards became a Board Settings / Card switch
    // (allowsCustomFieldsOnMinicard), opt-in, and the schema's false was written
    // into every board. A field marked "Show on card" was always drawn on the
    // minicard before, so after the upgrade those fields vanished from every
    // minicard until a board admin found the new switch. The switch is turned on
    // for each board that has at least one such field: that is the board's own
    // earlier choice. Boards without one keep the opt-in default.
    //
    // ONCE EVER, like cover-on-card-on: after this has run, a false is a choice
    // somebody made, and the next upgrade must not turn it back on. With no such
    // field anywhere it only marks itself done.
    // #6812.
    name: 'custom-fields-minicard-on',
    async check(db) {
      const markers = db.collection(MARKER_COLL);
      if (await markers.findOne({ _id: CUSTOM_FIELDS_MINICARD_MARKER_ID }, { projection: { _id: 1 } })) return false;
      if (await db.collection('customFields').findOne({ showOnCard: true }, { projection: { _id: 1 } })) return true;
      await markers.updateOne({ _id: CUSTOM_FIELDS_MINICARD_MARKER_ID }, { $set: { at: new Date() } }, { upsert: true });
      return false;
    },
    async run(db) {
      const boardIds = (await db.collection('customFields').distinct('boardIds', { showOnCard: true }))
        .filter(id => typeof id === 'string' && id);
      const r = boardIds.length ? await db.collection('boards').updateMany(
        { _id: { $in: boardIds }, allowsCustomFieldsOnMinicard: { $ne: true } },
        { $set: { allowsCustomFieldsOnMinicard: true } },
      ) : null;
      await db.collection(MARKER_COLL).updateOne(
        { _id: CUSTOM_FIELDS_MINICARD_MARKER_ID },
        { $set: { at: new Date() } },
        { upsert: true },
      );
      return { fixed: (r && r.modifiedCount) || 0, unresolved: 0 };
    },
  },

  {
    // #6793: comments (and reactions, text notes, attachments) of a card that was
    // moved to another board before the move hook re-homed them still carry the
    // board the card LEFT, so the board publication - which finds them by board
    // id - shows them nowhere the card is. Moving the card back "brought them
    // back". Copy the card's board id onto each such row. The list of
    // collections is the one the move hook uses (models/lib/cardChildrenBoard.js).
    //
    // Driven by the child rows, never by the cards collection (#6533): rows are
    // streamed with a two-field projection, their cards resolved a chunk at a
    // time, and only the rows that disagree are written - one updateMany per
    // card that needs it. A row whose card is gone has nothing to copy and is
    // skipped, not counted as unresolved, so it cannot keep the version gate
    // open forever. Idempotent: a second pass finds nothing.
    name: 'card-children-boardid',
    async check(db) {
      return (await scanCardChildBoardIds(db, { fix: false })).found > 0;
    },
    async run(db) {
      const { fixed } = await scanCardChildBoardIds(db, { fix: true });
      return { fixed, unresolved: 0 };
    },
  },

  {
    // fs-path-heal: filesystem-stored attachments/avatars whose recorded path
    // predates the current layout. WeKan's historical fs locations/naming:
    //   v6.10-18  WRITABLE_PATH/uploads/<coll>/<name>       (Meteor-Files temp)
    //   v6.10     WRITABLE_PATH/<oldId>-<name>              (CFS->ostrio migration)
    //   v6.19-8.4x WRITABLE_PATH/<coll>/<id>[-original-...] (pre-/files layout)
    //   current   <files root>/<coll>/<id> or <id>_<name> or <id>-<version>-<name>
    // A record whose version.path no longer exists gets its binary located in
    // those places and copied/repointed into the current directory. Records
    // with NO storage flag and NO gridFsFileId (failed v6.10-18 GridFS copies)
    // are healed the same way. Marked done only when nothing is left broken,
    // so a temporarily-unmounted volume retries on the next boot.
    name: 'fs-path-heal',
    async check(db, ctx) {
      return (await findBrokenFsVersions(db, ctx, true)).length > 0;
    },
    async run(db, ctx) {
      const broken = await findBrokenFsVersions(db, ctx, false);
      let fixed = 0, unresolved = 0;
      for (const item of broken) {
        const healed = await healOne(db, ctx, item);
        if (healed) fixed++; else unresolved++;
      }
      return { fixed, unresolved };
    },
  },
];

// card-children-boardid (#6793): stream each card-child collection, resolve the
// cards a chunk at a time, and (with fix) rewrite only the rows whose board id
// disagrees with their card's. Without fix it stops at the first stale row.
const CARD_CHILD_CHUNK = 500;
async function scanCardChildBoardIds(db, { fix }) {
  const { CARD_CHILD_COLLECTIONS, staleChildBoardId } = require('../../models/lib/cardChildrenBoard');
  const valueAt = (row, key) => key.split('.').reduce((v, k) => (v == null ? v : v[k]), row);
  let found = 0;
  let fixed = 0;
  for (const child of CARD_CHILD_COLLECTIONS) {
    const coll = db.collection(child.name);
    const cursor = coll.find({}, { projection: { _id: 1, [child.cardKey]: 1, [child.boardKey]: 1 } });
    let chunk = [];
    // Returns true when the scan can stop (a check that has its answer).
    const flush = async () => {
      if (chunk.length === 0) return false;
      const rows = chunk;
      chunk = [];
      const cardIds = [...new Set(rows.map(row => String(valueAt(row, child.cardKey))))];
      const cards = await db.collection('cards')
        .find({ _id: { $in: cardIds } }, { projection: { _id: 1, boardId: 1 } }).toArray();
      const boardOf = new Map(cards.map(card => [String(card._id), card.boardId]));
      const staleByCard = new Map();
      for (const row of rows) {
        const cardId = String(valueAt(row, child.cardKey));
        const boardId = staleChildBoardId(row, boardOf.get(cardId), child);
        if (!boardId) continue;
        found += 1;
        if (!fix) return true;
        if (!staleByCard.has(cardId)) staleByCard.set(cardId, { boardId, ids: [] });
        staleByCard.get(cardId).ids.push(row._id);
      }
      for (const { boardId, ids } of staleByCard.values()) {
        const r = await coll.updateMany({ _id: { $in: ids } }, { $set: { [child.boardKey]: boardId } });
        fixed += (r && r.modifiedCount) || 0;
      }
      return false;
    };
    let stop = false;
    for await (const row of cursor) {
      if (typeof valueAt(row, child.cardKey) !== 'string' || !valueAt(row, child.cardKey)) continue;
      chunk.push(row);
      if (chunk.length >= CARD_CHILD_CHUNK && await flush()) { stop = true; break; }
    }
    if (!stop) stop = await flush();
    if (typeof cursor.close === 'function') await cursor.close();
    if (stop) break;
  }
  return { found, fixed };
}

// card-list-other-board: the (listId, boardId) pairs of cards whose list exists
// but belongs to another board. Lists are held as id -> board; cards are
// streamed with two fields.
async function foreignListPairs(db, { firstOnly = false } = {}) {
  const listBoard = new Map();
  for (const l of await db.collection('lists').find({}, { projection: { _id: 1, boardId: 1 } }).toArray()) {
    listBoard.set(String(l._id), String(l.boardId));
  }
  const pairs = new Map();
  const cursor = db.collection('cards').find({}, { projection: { _id: 0, listId: 1, boardId: 1 } });
  for await (const c of cursor) {
    const owner = listBoard.get(String(c.listId));
    if (!owner || !c.boardId || owner === String(c.boardId)) continue;   // missing list: swimlane-structure
    const key = String(c.listId) + '\u0000' + String(c.boardId);
    if (!pairs.has(key)) pairs.set(key, { listId: String(c.listId), boardId: String(c.boardId) });
    if (firstOnly) break;
  }
  if (typeof cursor.close === 'function') await cursor.close();
  return [...pairs.values()];
}

// Visible swimlanes (not archived, not templates) — the ones the Swimlanes
// view actually renders. Swimlanes are few, so one projected fetch is cheap.
// byId: swimlaneId -> boardId; firstOfBoard: boardId -> swimlaneId (by sort).
async function loadVisibleSwimlanes(db) {
  const byId = new Map();
  const firstOfBoard = new Map();
  // existsById: EVERY swimlane, archived ones included. An archived swimlane is
  // not a missing one - it is a swimlane whose cards are meant to be out of
  // sight - and the difference is the whole of the report below.
  const existsById = new Map();
  const all = await db.collection('swimlanes')
    .find({}, { projection: { _id: 1, boardId: 1, archived: 1, type: 1, sort: 1 } }).toArray();
  for (const s of all.sort((a, b) => (a.sort || 0) - (b.sort || 0))) {
    existsById.set(String(s._id), String(s.boardId));
    if (s.archived === true || s.type === 'template-swimlane') continue;
    byId.set(String(s._id), String(s.boardId));
    if (!firstOfBoard.has(String(s.boardId))) firstOfBoard.set(String(s.boardId), String(s._id));
  }
  return { byId, firstOfBoard, existsById };
}

// A version needs healing when it is (or defaults to) filesystem storage but
// its recorded path does not exist on disk.
function versionNeedsHeal(doc, version) {
  if (!version || typeof version !== 'object') return false;
  const hasGridRef = !!(version.meta && version.meta.gridFsFileId);
  const isFs = version.storage === 'fs' || (!version.storage && !hasGridRef);
  if (!isFs) return false;
  if (version.path && fs.existsSync(version.path)) return false;
  return true;
}

async function findBrokenFsVersions(db, ctx, firstOnly) {
  const out = [];
  for (const coll of ['attachments', 'avatars']) {
    // The disk check cannot be expressed as a query, but the scan reads only
    // the metadata fields it needs; attachments collections hold metadata
    // documents (small), not binaries.
    const cursor = db.collection(coll).find({}, { projection: { name: 1, versions: 1 } });
    for await (const doc of cursor) {
      for (const [versionName, version] of Object.entries(doc.versions || {})) {
        if (versionNeedsHeal(doc, version)) {
          out.push({ coll, doc, versionName, version });
          if (firstOnly) { await cursor.close(); return out; }
        }
      }
    }
    await cursor.close();
  }
  return out;
}

async function healOne(db, ctx, { coll, doc, versionName, version }) {
  const destDir = coll === 'avatars' ? ctx.paths.avatars : ctx.paths.attachments;
  const writable = ctx.paths.writablePath;
  const filesRoot = path.dirname(destDir);   // <writable>[/files]
  const id = String(doc._id);
  // FloppyBleed / BackupFileBleed shape: `name` is user-supplied and was joined
  // into the candidate paths below as-is. path.join resolves `..`, so a record
  // named "../../../etc/passwd" (a client can insert one with no version path,
  // which is exactly what this step heals) found a file OUTSIDE the storage
  // directory, copied it in and pointed the attachment at it - an arbitrary
  // file read on the next upgrade boot. Only the last path component is a name.
  const name = path.basename(String(doc.name || id).replace(/\\/g, '/')) || id;
  const base = version.path ? path.basename(String(version.path).replace(/\\/g, '/')) : '';

  const candidates = [];
  if (base) candidates.push(path.join(destDir, base));
  candidates.push(path.join(destDir, id));                                     // v6.85+ naming
  candidates.push(path.join(destDir, `${id}-${versionName}-${name}`));         // moveToStorage naming
  candidates.push(path.join(destDir, `${id}_${name}`));                        // importer naming
  // v6.10-18 temp dir and v6.10 CFS->ostrio temp files lived directly under
  // WRITABLE_PATH; on layouts where the current root added '/files', check both.
  for (const root of new Set([filesRoot, writable])) {
    if (base) candidates.push(path.join(root, 'uploads', coll, base));
    candidates.push(path.join(root, 'uploads', coll, id));
    candidates.push(path.join(root, `${id}-${name}`));
    if (base) candidates.push(path.join(root, coll, base));                    // pre-/files layout
    candidates.push(path.join(root, coll, id));
  }

  let found = null;
  for (const c of candidates) {
    try { if (fs.statSync(c).isFile()) { found = c; break; } } catch { /* next */ }
  }
  if (!found) {
    // last resort: prefix scan of the current directory
    try {
      const p1 = `${id}-${versionName}-`, p2 = `${id}-original-`, p3 = `${id}_`;
      const hit = fs.readdirSync(destDir).find(e => e === id || e.startsWith(p1) || e.startsWith(p2) || e.startsWith(p3));
      if (hit) found = path.join(destDir, hit);
    } catch { /* ignore */ }
  }
  if (!found) return false;

  let finalPath = found;
  if (path.resolve(path.dirname(found)) !== path.resolve(destDir)) {
    // copy (never move — the old dir may be shared/backed up) into the current layout
    finalPath = path.join(destDir, `${id}-${versionName}-${path.basename(found)}`.slice(0, 220));
    try {
      fs.mkdirSync(destDir, { recursive: true });
      fs.copyFileSync(found, finalPath);
    } catch (e) {
      ctx.log(`heal ${coll}/${id}: copy failed: ${e.message}`);
      return false;
    }
  }
  const set = {
    [`versions.${versionName}.path`]: finalPath,
    [`versions.${versionName}.storage`]: 'fs',
  };
  try { set[`versions.${versionName}.size`] = fs.statSync(finalPath).size; } catch { /* keep */ }
  if (versionName === 'original') set.path = finalPath;
  await db.collection(coll).updateOne({ _id: doc._id }, { $set: set });
  return true;
}

// ── orchestrator ─────────────────────────────────────────────────────────────
/**
 * Check what is already migrated and migrate all the rest.
 *
 * VERSION-GATED: the marker records {version, at} of the last successful
 * re-check. While the running WeKan version is unchanged, the whole run is
 * ONE findOne — a full re-check is mandatory only after a release upgrade
 * (or with options.force / WEKAN_FORCE_SCHEMA_UPGRADE=true). A run that
 * leaves unresolved work (or a failed step) does NOT record the version; it
 * records `lastAttempt` instead, and the same version re-checks once
 * RETRY_UNCLEAN_MS has passed - not at every start of every server.
 *
 * ONE SERVER AT A TIME: the checks scan whole collections (a findOne for a
 * shape that no longer exists reads every document to prove it), so a run
 * claims CLAIM_ID first. With several WeKan servers on one database - a
 * Kubernetes Deployment of 24 replicas rolling to a new version - only the
 * first one re-checks; the others skip, and a later start reads the marker
 * that run left. A claim older than CLAIM_STALE_MS (a server killed
 * mid-run) is taken over.
 *
 * @param db mongodb driver Db (MongoDB or FerretDB — same wire protocol)
 * @param options {log?, writablePath?, appVersion?, force?}
 * @return {{ran: string[], skipped: string[], results: Object, gated: boolean}}
 */
async function runSchemaUpgrade(db, options = {}) {
  const log = options.log || (() => {});
  const appVersion = options.appVersion || '';
  const force = options.force || process.env.WEKAN_FORCE_SCHEMA_UPGRADE === 'true';
  const ctx = {
    log,
    paths: computeStoragePaths(options.writablePath !== undefined ? options.writablePath : process.env.WRITABLE_PATH),
  };
  const markerColl = db.collection(MARKER_COLL);
  const marker = (await markerColl.findOne({ _id: MARKER_ID })) || {};
  resetState(appVersion);
  upgradeState.lastCheck = marker.lastCheck || null;

  // Migration dashboards show the Admin Panel product name when one is set.
  try {
    const s = await db.collection('settings').findOne({ productName: { $exists: true } }, { projection: { productName: 1 } });
    if (s && typeof s.productName === 'string' && s.productName.trim()) upgradeState.product = s.productName.trim();
  } catch { /* keep default */ }

  const skipAll = reason => {
    log(reason);
    upgradeState.running = false;
    upgradeState.gated = true;
    upgradeState.finishedAt = new Date();
    for (const s of steps) upgradeState.steps[s.name].status = 'skipped';
    return { ran: [], skipped: steps.map(s => s.name), results: {}, gated: true };
  };

  // Version gate: unchanged release + previous re-check was clean -> one findOne, done.
  const gateReason = m => {
    if (force) return null;
    if (m.lastCheck && m.lastCheck.version === appVersion) {
      return `schema already re-checked for version ${appVersion} at ${m.lastCheck.at}; skipping (set WEKAN_FORCE_SCHEMA_UPGRADE=true to force).`;
    }
    const tried = m.lastAttempt;
    if (tried && tried.version === appVersion && Date.now() - Number(tried.atMs) < RETRY_UNCLEAN_MS) {
      return `schema re-check for version ${appVersion} left work unresolved at ${tried.at}; retrying after ${RETRY_UNCLEAN_MS / 3600000} hours (set WEKAN_FORCE_SCHEMA_UPGRADE=true to force).`;
    }
    return null;
  };
  const gated = gateReason(marker);
  if (gated) return skipAll(gated);

  const claimedAt = await claimRun(markerColl, appVersion);
  if (!claimedAt) return skipAll(`another WeKan server is re-checking the schema for version ${appVersion}; skipping.`);
  try {
    // That other server may have finished between the read above and the claim.
    const fresh = (await markerColl.findOne({ _id: MARKER_ID })) || {};
    const gatedNow = gateReason(fresh);
    if (gatedNow) return skipAll(gatedNow);
    return await runSteps(db, ctx, markerColl, appVersion, log);
  } finally {
    await markerColl.deleteOne({ _id: CLAIM_ID, sinceMs: claimedAt }).catch(() => {});
  }
}

// Returns the claim's time, or null when another server holds a live claim.
async function claimRun(markerColl, appVersion) {
  const now = Date.now();
  const claim = { sinceMs: now, since: new Date(now), version: appVersion };
  try {
    await markerColl.insertOne({ _id: CLAIM_ID, ...claim });
    return now;
  } catch (e) {
    if (!e || e.code !== 11000) throw e;
  }
  const r = await markerColl.updateOne(
    { _id: CLAIM_ID, sinceMs: { $lt: now - CLAIM_STALE_MS } },
    { $set: claim },
  );
  return r && r.modifiedCount ? now : null;
}

// FerretDB can report SQLITE_SCHEMA while startup creates indexes. Repeat
// only the read-only check once, never a migration that may have written data.
async function checkStep(step, db, ctx) {
  try {
    return await step.check(db, ctx);
  } catch (error) {
    if (!error?.message?.endsWith('database schema has changed (17)')) throw error;
    ctx.log(`${step.name}: SQLite schema changed during check, retrying once`);
    return step.check(db, ctx);
  }
}

async function runSteps(db, ctx, markerColl, appVersion, log) {
  const ran = [], skipped = [], results = {};
  let clean = true;

  for (const step of steps) {
    const st = upgradeState.steps[step.name];
    upgradeState.currentStep = step.name;
    try {
      st.status = 'checking';
      const needed = await checkStep(step, db, ctx);
      if (!needed) {
        st.status = 'skipped';
        skipped.push(step.name);
        continue;
      }
      log(`running ${step.name} ...`);
      st.status = 'running';
      const res = await step.run(db, ctx);
      st.status = 'done';
      st.fixed = res.fixed;
      st.unresolved = res.unresolved || 0;
      results[step.name] = res;
      ran.push(step.name);
      log(`${step.name}: fixed ${res.fixed}${res.unresolved ? `, unresolved ${res.unresolved} (will retry next start)` : ''}`);
      if (res.unresolved) clean = false;
      // per-step record for the dashboard/history
      await markerColl.updateOne(
        { _id: MARKER_ID },
        { $set: { [`steps.${step.name}`]: { doneAt: new Date(), fixed: res.fixed, unresolved: res.unresolved || 0 } } },
        { upsert: true },
      ).catch(() => {});
    } catch (e) {
      // Never break startup over an upgrade step — log and retry next boot.
      clean = false;
      st.status = 'error';
      st.error = e.message;
      log(`${step.name} FAILED (will retry next start): ${e.message}`);
      results[step.name] = { error: e.message };
    }
  }

  upgradeState.currentStep = '';
  upgradeState.running = false;
  upgradeState.finishedAt = new Date();

  // Record the re-check ONLY when everything is clean — an unresolved or
  // failed step keeps the version un-stamped so the next boot re-checks.
  if (clean) {
    const lastCheck = { version: appVersion, at: new Date() };
    upgradeState.lastCheck = lastCheck;
    await markerColl.updateOne(
      { _id: MARKER_ID },
      { $set: { lastCheck }, $unset: { lastAttempt: '' } },
      { upsert: true },
    ).catch(e => log('marker lastCheck update failed: ' + e.message));
  } else {
    const now = Date.now();
    await markerColl.updateOne(
      { _id: MARKER_ID },
      { $set: { lastAttempt: { version: appVersion, at: new Date(now), atMs: now } } },
      { upsert: true },
    ).catch(e => log('marker lastAttempt update failed: ' + e.message));
  }
  return { ran, skipped, results, gated: false };
}

module.exports = {
  runSchemaUpgrade,
  getUpgradeState,
  steps,
  BOARD_ALLOWS_TRUE_DEFAULTS,
  randomId,
  versionNeedsHeal,
  MARKER_COLL,
  MARKER_ID,
  CLAIM_ID,
  CLAIM_STALE_MS,
  RETRY_UNCLEAN_MS,
};
