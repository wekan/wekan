# Design: Universal change History (view + restore) — the basis for Undo/Redo

## What it is

History is the list of every change made to a card, a list, a swimlane or a
whole board: who changed what, when, from which value to which. Any row (or
several) can be selected and **restored**, and `Ctrl+Z` / `Ctrl+Y` undo and
redo your own last change from the same store. Rows are append-only and
hash-chained per board, so a changed or removed row is detected rather than
trusted.

## Read more

- [Undo](https://en.wikipedia.org/wiki/Undo),
  [Version control](https://en.wikipedia.org/wiki/Version_control),
  [Audit trail](https://en.wikipedia.org/wiki/Audit_trail),
  [Append-only](https://en.wikipedia.org/wiki/Append-only),
  [Hash chain](https://en.wikipedia.org/wiki/Hash_chain) and
  [SHA-2](https://en.wikipedia.org/wiki/SHA-2) on Wikipedia.
- WeKan pages: [Undo / Redo](../Undo/README.md), [Table Page](../Table.md),
  [Version Control view](../Board-Header/Board-Views/Version-Control-View.md),
  [Original positions](../Original-Positions/README.md).

## How to use it

**Open a History.**

1. A card: open the card, open its hamburger menu and click **History**.
2. A list: open the list's hamburger menu and click **History**.
3. A swimlane: open the swimlane's hamburger menu and click **History**.
4. The whole board: Board → View → **Version Control**, which shows the board's
   History (and each card's).

**Find and restore a change.**

1. Type in **Search** to narrow the rows.
2. Click a contributor's avatar on the left to see only that person's changes
   (the number beside it is how many of the rows are theirs); **History** shows
   everyone again.
3. Page with the arrows; the footer reads *page / pages*.
4. Tick one or more rows and click **Restore**. Several rows are restored oldest
   to newest as one change, which can itself be undone.

**Undo and redo your own last change.** Press `Ctrl+Z` (`Cmd+Z`) to undo, and
`Ctrl+Y` or `Ctrl+Shift+Z` (`Cmd+Shift+Z`) to redo. If the answer does not come,
a notice offers **Try again** and **Forget it**.

## How the numbers are calculated

- **Rows per page.** The History table asks for 25 rows per page (`PAGE_SIZE`
  in [client/components/history/historyTable.js](../../../client/components/history/historyTable.js));
  the server accepts 1 to 200 (`MAX_PAGE_SIZE` in
  [server/models/changeHistory.js](../../../server/models/changeHistory.js))
  and uses 25 when none is given. This is not the app-wide
  `TABLE_PAGE_ROWS_PER_PAGE` of 10 that the [Table Page](../Table.md) describes.
- **Pages.** `pages = max(1, ceil(total / 25))`; a page number past the end is
  clamped to the last page (`pageInfo()` in
  [models/lib/tablePage.js](../../../models/lib/tablePage.js)).
- **Total and contributor counts** count only the rows the reader may read and
  that match the search: rows are read newest first in batches of 100, checked
  for permission, then counted (`scanHistoryPage()` in
  [server/lib/historyPageScan.js](../../../server/lib/historyPageScan.js));
  contributors are sorted by their count, highest first. This is an exact count,
  so it scans the whole scope.
- **Undo and redo** pick from your latest 50 rows on the board that are not
  undone (undo) or are undone (redo), newest first.
- **Integrity.** `integrityHash` is SHA-256 over a canonical serialization of the
  restore-relevant fields plus `previousHash`, the previous row's hash, which
  makes one chain per board (see below).

## How it works in WeKan

> **This page uses the shared [Table Page](../Table.md) design.**
> Layout, search, pagination, column spec, per-page data loading and RTL rules are
> defined there and are not repeated here. Below is only what is specific to
> History: its store, its scopes, and restore/undo.

Status: **Phase 1 implemented · phases 2-6 outstanding** · Owner: xet7 · Related: card details
view, Member settings, `Activities`, `userPositionHistory`, `docs/Features/Undo/README.md`

> **What is live.** Phases 1-3, 5 and 6 of §10, and the write half of 2.
>
> * **The store** — `models/changeHistory.js` (append-only, one row per change,
>   carrying every container id so a scope is a plain equality),
>   `models/lib/changeHistoryQuery.js` (scope / search / selection, pure) and
>   `models/lib/changeHistoryGroups.js` (which field belongs to which group, and
>   the content shape, pure).
> * **The write side** — `server/models/changeHistoryHooks.js`, the choke point
>   §5 asks for: an `after.update` diff per collection, plus insert/remove for
>   the sub-entities. It records card, list, swimlane, checklist, checklist-item
>   and comment changes across every group of §3, and because it is a collection
>   hook it also catches the REST API, the importers and the rules engine, none
>   of which go through the client setters. Moves and the list soft delete record
>   themselves, as one change each, rather than as several field edits.
> * **List deletion batches** — undo/restore clears the deletion markers from
>   the list and the cards deleted with it. Redo reapplies the deletion to live
>   cards in that list. Cards deleted independently retain their own batch and
>   are not revived by list undo. Queries remain scoped to the same board/list;
>   moving a list to another board makes its old lifecycle row inapplicable.
>   Permanent purges cannot be undone.
> * **The read side and restore** — `server/models/changeHistory.js`:
>   `changeHistory.page`, `.restore` (dual re-logging, oldest-to-newest, one
>   batch), `.undoLast` and `.redoLast`.
> * **The UI** — ONE `historyTable` (§7a), with the contributor pane, search,
>   pagination, row selection, Restore and RTL. The card, list and swimlane
>   menus each open it with a different scope; that is one menu item and one
>   two-line handler each, as §7a promises.
> * `Ctrl+Z`/`Ctrl+Y` read this store, for any recorded change.
> * `changeHistory` is in the snap's `MERGE_COLLECTIONS` (§9a.4).
>
> Tests: `changeHistoryQuery`, `changeHistoryGroups`, `changeHistoryWiring`,
> `historyOneTemplate`, `undoRecordsWhatItClaims`.
>
> **What is NOT live.** The Member-settings and Board-settings entries of §7a —
> the table serves those scopes and is tested, but no menu item opens it there
> yet. The retention cron of §9. Restoring a REMOVED sub-entity re-creates
> nothing: the row stores the whole document, so it can be built, but §11 asks
> whether it should be and that is a product decision. Attachments and custom
> fields record their scalar changes only, not their files.
>
> **Verified how.** Everything above is covered by unit tests and source guards,
> and the whole of it has since been exercised against a running WeKan, which
> §10 asks for. What was actually done, in a browser: a card renamed through the
> UI recorded one row with the right group and both values; the card, list and
> swimlane menus each opened the table with their own scope reaching the template
> (`scope: 'swimlane'`, the swimlane's own id, and so on); selecting the row and
> pressing Restore put the title back and left exactly two rows — the edit and
> the restore; search narrowed the table and showed *no results* for a term
> nothing matched; clicking a contributor's avatar filtered to that person; and
> with 32 rows the footer read *1 / 2*, the second page held the remaining seven
> in sequence, and the *next* arrow disabled itself there.
>
> That pass found four faults, three of them fatal to the feature, and none of
> them visible in the source: the table rendered one row of empty cells because
> `{{#each row in rows}}` leaves the data context alone, so bare field names
> resolved against the outer one; the row's checkbox was 0×0 because WeKan hides
> every bare `input[type="checkbox"]` app-wide and draws its own; the panel was
> 380px wide, which left 201px for a four-column table; and a restore was
> recorded twice, once by the very `after.update` hook that §8.2 deliberately
> keeps running. Each now has a regression test.
>
> One design decision is worth keeping: the collection imports **no other model**.
> Its predecessor imported Cards, Lists and the rest so its `undo()` could write
> to them, which made it unimportable from those same files — the direct cause of
> the inert recording in the appendix. Applying a change lives in
> `server/models/changeHistory.js`, which nothing imports.

### Tamper-evident undo and redo

Every immutable history row carries `previousHash` and `integrityHash`. The latter
is SHA-256 over a canonical serialization of the restore-relevant fields plus the
previous row's hash, producing a per-board hash chain. Mutable stack state
(`undone`, `undoneAt`) is excluded; changing the content, actor, entity, board,
time, provenance or chain link invalidates the row.

Before restore, undo or redo applies content, the server verifies the selected row
and its chain link. A mismatch refuses the operation, records
`history-integrity-failed` in Problems → Security Report and Recovery, and schedules a
low-load full-chain audit. It never attempts to infer or silently repair historical
content. Concurrent appenders serialize the per-board chain head so two valid rows
cannot claim the same predecessor unnoticed.

A new change invalidates the redo branch by marking it superseded; it does not
delete the old rows, because deletion would break both auditability and the hash
chain. Retention, when implemented, replaces an expired prefix with a checkpoint
containing the removed prefix hash rather than silently severing it.

The canonicalizer sorts object keys, preserves array order, distinguishes null,
dates, strings, numbers and booleans, and rejects unsupported/non-finite values.
Tests mutate every protected field, remove/reorder rows, alter a predecessor and
exercise valid undo/redo so integrity enforcement cannot become a feature outage.

---

### 1. Goal (from the request)

On the card open-details view, each group menu gains an option **History**. Clicking it opens a
big popup:

- **Left column** (always visible):
  - Top: **History** entry — the current, newest history for that group.
  - Below: an **avatar** (or initials when there is no avatar) for **each user** who has added or
    changed something in that group. Clicking an avatar shows **all changes that user made to that
    group**, newest first.
- **Right area** (always the same table layout):
  - **Above the table** (LTR, left → right): **Search** (left), **pagination controls** (middle),
    **Restore** (right).
  - **Table columns** (LTR, left → right): **select checkbox** (per row), **what was changed**
    (translatable — added / removed / edited / …), **content of change** (e.g. the new text),
    **datetime** (formatted with the card's selected date format).
- Only the **current page** is loaded/rendered (server-side pagination).
- **RTL**: every element and the text order is mirrored (search right, pagination middle, restore
  left; columns reversed).
- **Restore**: restores the selected change to that group. The restore is itself recorded in
  history — on **both** the source contributor's history *and* the restorer's history (who restored
  what to become current). History is **append-only**: you can restore *from* it, but never edit it.

### 2. The core blocker (why this is more than a UI)

WeKan already logs actions in the **`Activities`** collection, but that collection records *what
happened* (an `activityType` plus references: `cardId`, `listId`, `memberId`, …) — **not the
before/after values**. Example: editing a description logs `activityType: 'changedDescription'`
with the card id, but **not the previous text**.

Consequences:

- The **viewer** (what changed, when, by whom) can largely be built from `Activities`.
- **Restore** generally **cannot** be built from `Activities`, because the previous content is not
  stored. Only `userPositionHistory` stores before/after (for positions).

Therefore the feature splits into two efforts:

1. A **content-versioning subsystem** that captures before/after content per group change (the large,
   invasive part; prerequisite for restore).
2. The **history viewer + restore UI**.

### 3. Groups and change types

"Group" maps to the sections of the card details view. Proposed coverage (phase order later):

| Group | Entity / field | Change types |
| --- | --- | --- |
| Description | `cards.description` | edited |
| Title | `cards.title` | edited |
| Labels | `cards.labelIds[]` | added, removed |
| Members / Assignees | `cards.members[]`, `cards.assignees[]` | added, removed |
| Dates | received/start/due/end | added, edited, removed |
| Checklists | checklist + items | added, removed, edited, checked/unchecked, moved |
| Subtasks | linked subtask cards | added, removed, moved |
| Attachments | files/avatars | added, removed, renamed |
| Comments | `card_comments` | added, edited, removed |
| Custom fields | `cards.customFields[]` | edited |

Change types are a small closed set with i18n keys, e.g. `history-change-added`,
`history-change-removed`, `history-change-edited`, `history-change-moved`,
`history-change-restored`. Added to `imports/i18n/data/en.i18n.json` only (translations follow via
Transifex; see the translation-pull auto-heal note in the changelog).

### 4. Data model

One new append-only Mongo collection **`changeHistory`** (working name) covering **every** change,
whatever the entity. One document per change:

Field snapshots preserve nested Date values with millisecond values and explicit
`datePaths` metadata inside the content. This keeps date-valued custom fields
as dates after JSON transport and restore, while ISO-looking text remains text.
Each path is stored as a JSON string, `'["3","value"]'`, not as an array:
FerretDB v1 does not store an array inside an array, and a row with
`[["3","value"]]` was refused there and the change was not recorded (#6832).
Rows written in the array form on MongoDB still restore, and Admin Panel →
Attachments → database migration rewrites them to strings on the way to
FerretDB. That migration counts every document the target refuses and
reports the run as failed, with the count per collection, instead of
success.
Malformed paths or values are rejected instead of coercing data during restore.
Older rows without this metadata keep their original interpretation: dates
already flattened to strings cannot safely be distinguished from actual text.

History page reads stream database rows in batches of 100. Permission filtering
precedes search, counts and page selection; assigned-only checks load only card
IDs present in the current batch. The reader retains the requested page and the
last page so an out-of-range request still clamps to the final page. It closes
the cursor on success and failure. Exact totals and contributor counts still
require a full scan of the selected scope, and contributor memory scales with
the number of distinct authors. This reduces retained row memory, not scan time,
and does not provide a consistent snapshot across concurrent writes or access
changes. Existing newest-first indexes and ordering remain in use.

```js
{
  _id,
  boardId,          // for permission scoping + publications (null for non-board changes, if any)
  // What was changed — general, not card-only:
  entityType,       // 'card' | 'list' | 'swimlane' | 'board' | 'checklist' | 'checklistItem'
                    //   | 'comment' | 'attachment' | 'customField' | ...
  entityId,         // the changed entity's _id
  cardId,           // set when the change belongs to a card (drives the card-group view); optional
  group,            // logical group for the card view: 'description' | 'labels' | 'members'
                    //   | 'dates' | 'checklists' | 'title' | ...  (optional for non-card changes)
  changeType,       // 'added' | 'removed' | 'edited' | 'moved' | 'restored'
  // Content for display + restore — structured, not just strings:
  previousContent,  // blackbox; null for 'added'
  newContent,       // blackbox; null for 'removed'
  userId,           // WHO made the change — the axis the Member-settings view filters on
  createdAt,        // Date; formatted client-side with the viewer's/card's date format
  // Undo/redo stack (folds in #6478's userPositionHistory fields):
  undone,           // Boolean — restored/undone, redoable until superseded
  undoneAt,         // Date — orders the redo stack
  batchId,          // groups a multi-entity change (e.g. multi-select move / multi-restore)
  // Restore provenance (set only when changeType === 'restored'):
  restoredFromId,   // the changeHistory _id whose content was restored
  restoredByUserId, // who performed the restore
}
```

Notes:

- **Append-only.** No client-exposed update/remove (except the internal `undone`/`undoneAt` flip for
  the undo/redo stack). Retention cap via a server cron (à la `userPositionHistory.cleanup`).
- `previousContent`/`newContent` are `blackbox` so each entity/group stores what it needs
  (`{ text }` for description, `{ labelId }` for a label, `{ millis }` for a date, `{ sort,
  swimlaneId, listId, boardId }` for a move, …).
- **Supersedes `userPositionHistory`.** That collection's move rows map 1:1 onto this schema
  (`entityType` card/list/swimlane, `changeType: 'moved'`, previous/new = the position). Migration:
  keep `userPositionHistory` writing during transition, or one-time copy its rows in; the undo/redo
  methods move to read `changeHistory`.
- Alternative considered: **extend `Activities`** with before/after content. Rejected for v1 —
  `Activities` is deliberately schemaless/high-volume and drives notifications/webhooks; overloading
  it risks those paths. A dedicated collection keeps concerns separate and independently cappable.

### 5. Write side (recording every change)

Record on the **server**, in **every** mutation path (not only card groups), capturing the value
**before** and **after**. A single helper:

```js
ChangeHistory.record({ boardId, entityType, entityId, cardId?, group?, changeType, previousContent, newContent, userId, batchId? });
```

called from the existing setters/methods — card fields (`Cards.setDescription`, title, label
add/remove, member/assignee add/remove, date setters, custom fields), card sub-entities
(checklist/checklist-item, comment, attachment mutations), and **structural** changes (list/swimlane
create/rename/move/archive, board-level changes). Position **moves** come in via the same helper
(replacing `userPositionHistory.trackChange`).

- **Best-effort:** never fail the mutation if recording throws (try/catch).
- **Import the collection** — do not reference it as an assumed global. The shipped position history
  was inert precisely because its guard `typeof UserPositionHistory !== 'undefined'` was false
  without an import (fixed in #6478). This is the single most important implementation lesson.
- Consider a thin, central choke point: many mutations already emit an `Activity`; recording history
  next to `Activities.insert` (with the extra before/after content) avoids sprinkling calls
  everywhere. Evaluate during phase 1.

### 6. Read side (one paginated/searchable method for all three views)

Only the current page is loaded. One method (not a naive reactive publication of the whole log)
serves the card-group view, the per-user Member-settings view, and any filter combination:

```js
Meteor.call('changeHistory.page', {
  // scope (any subset; container scopes match the entity AND its descendants):
  scope,          // 'board' | 'swimlane' | 'list' | 'card' — the container kind
  scopeId,        // that container's _id (boardId / swimlaneId / listId / cardId)
  group,          // narrow a card scope to one group (card-group view)
  userId,         // one contributor — Member view, or an avatar click within another scope
  // list controls:
  search,         // matches changeType label + content text
  page, pageSize, // 1-based page, server clamps pageSize
}) -> { rows, total, page, pageSize, contributors: [{ userId, count }] }
```

The server turns `{scope, scopeId}` into the id-column filter (`board`→`boardId`; `swimlane`→
`swimlaneId` OR its lists'/cards' rows; `list`→`listId` OR its cards'; `card`→`cardId`), then applies
`userId`/`group`/`search` on top. Member-settings view passes just `{ userId }` (optionally
`+ scope:'board'` to limit to the current board).

- **Permission:** caller must have board-visible access to the scoped board(s) (reuse
  `requireBoardVisible`). The Member-settings view is scoped to boards the **caller** can see; it
  never leaks a user's changes on boards the caller can't access.
- **Search:** case-insensitive over the rendered change-type label and a text projection of
  `newContent`/`previousContent` (same cross-environment numeric/text caveat as card search).
- **contributors** powers the card view's left-column avatar list (distinct `userId` + counts);
  unused when the view is already pinned to one `userId`.
- Paging uses the shared `pageInfo()` from `models/lib/tablePage.js` (see
  [Table Page](../Table.md)) — do not add a second paginator. The History-specific
  pure helpers are `matchesSearch(row, term)` and `selectionToIds(selected)`, in `models/lib/…`
  with tests, mirroring `models/lib/undoRedoSelection.js`.

### 7. UI

A [table page](../Table.md) inside one popup opened from the group menu's
**History** item. Only the History-specific parts are listed here:

- **Left pane** (`historyNav`) — a **History** button (default view = newest, all users) plus a
  list of `+userAvatar` (fallback initials) built from `contributors`. Selecting one sets the
  `userId` filter. This pane is unique to History; no other table page has one.
- **Columns** — a row-select checkbox, the change-type label (`{{_ changeTypeKey}}`), the content,
  and the datetime.
- **Extra control** — **Restore** (`.js-history-restore`) next to the shared search and
  pagination, acting on the checked rows (section 8).
- **State** — current `group`, `userId` filter, `search`, `page` and the `Set` of selected row ids
  live in a `ReactiveDict` on the template instance, **not** on the Blaze data context (#6479).

### 7a. Scoped views (card / member / board / swimlane / list / …)

Every non-card-group surface in the table above is **the same `historyTable`** with a different
`changeHistory.page` scope; there is **one** implementation, parametrised by scope. They share the
columns, search, pagination, RTL, and restore (+ dual re-logging) of section 7/8.

- **Contributor avatars** (left column) appear whenever the scope can span more than one user —
  card, board, swimlane, list. They are omitted for the Member view (already one user). Clicking an
  avatar adds `{ userId }` to the current scope (that user's changes **within** this scope).
- **Permission** per scope, reusing existing guards:
  - card / swimlane / list → board-visible (write access to restore);
  - board (Board Settings) → board **admin**;
  - member (Member settings) → the user themselves, or an admin over boards the admin can see. A
    Member view **never** leaks changes on boards the caller can't access.
- **Nesting** (see the table note): container scopes match the entity **and its descendants** via an
  OR over id columns, so a swimlane's view includes its lists'/cards' changes, etc.

Concretely, adding "History" to a new menu = (1) a menu item that opens `historyPopup` with a scope,
(2) — nothing else. No new method, table, or restore code.

### 7c. Undo / Redo = restore the last own change

`Ctrl+Z` / `Ctrl+Y` are the keyboard front-end to this history for the **current user on the current
board**:

- **Undo** = restore the caller's **most recent, not-yet-undone** `changeHistory` row (mark it
  `undone`), for **any** `entityType`/`changeType` — not just moves.
- **Redo** = re-apply the caller's **most-recently-undone** row.
- A **new change clears the redo stack** (delete/flag this user+board's `undone` rows).

This **generalises** the shipped #6478 methods: `userPositionHistory.undoLast/redoLast` become
`changeHistory.undoLast/redoLast` reading the unified store; the selection rule stays the pure,
tested `pickUndo`/`pickRedo`; the key bindings in `client/lib/keyboard.js` are unchanged. "Restore
selected row" (History UI) and "undo last" (keyboard) are the **same operation** on the same data.

> Undo restores content via the **same setters** as a normal edit (so validation/Activities run),
> and the restore is itself appended to history (see section 8) — so undo is auditable and itself
> undoable/redoable.

### 8. Restore

`Meteor.call('cardGroupHistory.restore', historyId)`:

1. Load the target history row; require board write access.
2. Apply `previousContent` (or `newContent`, per the row's semantics) back to the live group via the
   **same setters** used for normal edits (so validation/activities still run).
3. Append **two** `cardGroupHistory` rows with `changeType: 'restored'` and `restoredFromId`:
   - one attributed to the **source contributor** (`userId` of the restored row) — "their" data was
     restored,
   - one attributed to the **restorer** (`Meteor.userId()`) — who restored what to become current.
4. Restore of **multiple selected** rows applies in a defined order (oldest→newest of the selection)
   and is a single logical batch (shared `batchId`).
5. History rows themselves are **never edited or deleted** by restore.

Per-change-type restore functions live next to each group's setter (description/labels/dates/…), so
each knows how to re-apply its own `previousContent`.

### 9. Security & integrity

- All read/restore methods gate on board access (`requireBoardVisible` / write access), like
  `updateListSort` and `userPositionHistory.*`.
- No client-exposed update/delete on `cardGroupHistory` (append-only invariant).
- Retention cap per card/board via a server cron (reuse the `userPositionHistory.cleanup` pattern).

### 9a. Append-only is what makes two copies of a database mergeable

This section is here because the snap now depends on it (#6583, #6585). It is a
consequence of section 9's invariant, not a new rule.

**The situation.** A WeKan snap can end up holding TWO copies of its data that
have both been written to since they were copies of each other: the MongoDB to
FerretDB migration is a snapshot and nothing keeps it in step, `snap revert` does
not roll back `$SNAP_COMMON`, and both databases can be written to
back and forth. Which copy gets served then decides what a user sees, and getting
it wrong looks exactly like data loss — that is what both of those issues were.

**Why history decides it.** File timestamps cannot answer "which copy holds the
work": an mtime says when a file was touched, and merely starting a database
touches its files. The DATA can answer it, and history is the part of the data
that answers it best — every change a user makes writes a row, so the newest
history row is the newest moment somebody was actually working, on either side.
`snap-src/bin/db-eval.mjs evidence` reads exactly that (per-collection counts plus
the newest timestamp any document carries) and `snap-src/bin/database-choose.mjs`
compares the two.

**Why the other copy is not lost.** Because history is APPEND-ONLY — never
rewritten in place, never updated, only added to — rows from one copy can be
inserted into the other without contradicting anything already there. So the snap
serves the copy holding the newer work and copies into it every document whose
`_id` is ABSENT from it (`snap-src/bin/database-merge-missing.mjs`):

- nothing that exists in the served copy is overwritten, so the newer version of
  a card that was edited on both sides stands;
- nothing is deleted, on either side, and the copy that was not chosen stays on
  disk — switching back is still one `snap set` away;
- the activities, comments and (once this design ships) `changeHistory` rows
  written on the other copy become part of the served copy's history, so the work
  done there is READABLE IN THE CARD'S HISTORY rather than stranded in a database
  nobody opens.

**What is deliberately not attempted.** Reconciling two edits of the same field —
a three-way merge — is a decision about somebody's work and is not made by a
script. When the two copies cannot be told apart (their newest moments are within
hours of each other, or neither carries a timestamp), the snap changes nothing and
says so, which is the behaviour #6583 arrived at the hard way.

**What this design owes the snap**, when it ships:

1. Every `changeHistory` row keeps a stable, content-derived or random `_id` that
   is never reused, so "absent by `_id`" is a safe test for "this row is not here".
2. Rows stay immutable after insert (section 9 already requires this); a row that
   could be updated in place would make two copies of it disagree, and the merge
   would then have to choose between them.
3. The retention cron prunes by age, not by rewriting rows, so a pruned copy and a
   full copy merge to the full one rather than to a contradiction.
4. `changeHistory` is listed in the merge's collection list
   (`MERGE_COLLECTIONS` in `snap-src/bin/database-choose.mjs`) the moment the
   collection exists — the list is the only place the snap learns which
   collections carry history.

### 10. Phasing (each phase verified live before the next)

1. **`changeHistory` model + write helper + pure helpers (paging/search/selection/pick undo-redo) +
   unit tests.** Migrate the shipped position undo/redo onto it: point
   `changeHistory.undoLast/redoLast` at the new store and record card/list/swimlane **moves** there
   (this both proves the model and keeps #6478 working). Ctrl+Z/Ctrl+Y now read `changeHistory`.
2. **First content group — Description:** record before/after on edit; **read method**
   (`changeHistory.page`) + the **viewer UI** (table, search, pagination, avatars); LTR then RTL.
   Ctrl+Z now also undoes a description edit.
3. **Restore** UI for Description (single + multi-select) with dual re-logging (identical to the
   keyboard undo path).
4. **Member-settings "History"** (per-user) and **Board-settings "History"** (per-board) views —
   both are just the same `changeHistory.page` method + `historyTable` UI with a different scope
   (`{ userId }` vs `{ boardId }`), so they land together once step 3's table/restore exist.
5. **Roll out** to every remaining group/entity (title, labels, dates, members/assignees, checklists,
   subtasks, attachments, comments, custom fields, board/swimlane structural changes), one per PR,
   reusing the shared write helper + `page` method + UI.
6. **"History" menu item** wired into every card group menu (and the Member-settings menu from
   step 4).

### 11. Open questions (need product decisions)

- Scope of "content of change" for non-text groups (label = its name/color? member = avatar+name?
  attachment = filename?). Proposal above; confirm.
- Retention: how many history rows per card/board before pruning?
- Does history need to survive card **archive/restore** and **copy/move** across boards?
- Should restore of a **removed** entity re-create it (attachments, comments) or only text/scalar
  fields in v1? **Decided for attachments in §12:** nothing is re-created because nothing is
  destroyed - a deleted attachment is soft-deleted and Restore clears the mark. Comments remain
  open.
- Per-board on/off setting for history (storage cost)?

---

### 12. Attachments: soft delete, history, restore, purge

Decided (maintainer, 2026-09). These are rules, not proposals; the tests under
`tests/attachmentSoftDelete*.test.cjs` pin each one.

#### 12.1 Deleting an attachment from a card is a soft delete

- "Delete" on an attachment in the opened card calls `attachments.softDelete`. It sets
  `deletedAt`, `deletedBy` and `deleteBatchId` on the attachment document (the same three
  fields and the same `models/lib/softDelete.js` helpers lists use) and **keeps the file**. No
  bytes are removed from any storage backend.
- If the attachment was the card's **cover**, the soft delete unsets the cover. Restore does
  **not** set it back: cover is a choice made about a live attachment, and the person restoring
  can make it again.
- A soft-deleted attachment is **invisible everywhere a card is drawn**: the opened card's
  gallery, the "Attachments (N)" section count, the minicard paperclip badge, the slideshow's
  next/previous, the cover picker, the board-background picker, the API list endpoints, the
  exporters and the My Attachments page. Every one of those reads goes through the live filter
  (`{ deletedAt: null }`, `notDeleted()` / `liveAttachments()`), which matches documents where
  the field is absent, so no backfill is needed. The publications still send soft-deleted
  attachments to the client, because the card history has to reach them (12.2).
- The `deleteAttachment` **activity** is still written (same actor rules as before, #5504), so
  the card's activity feed and the outgoing webhooks see the delete as they always did.

#### 12.2 The card history shows who deleted it, and restores it

- The soft delete records a `changeHistory` row: `entityType: 'attachment'`, `group:
  'lifecycle'`, `changeType: 'removed'`, `userId` = who deleted it, `createdAt` = when. The
  content carries the **filename** (`{ name, deleted }`), so the row reads "Removed ·
  photo.png" and the summary needs no lookup. The row is written with `previousContent:
  { deleted: false, name }` and **no** `newContent`: §8 says Restore applies what the row
  shows, and a removal shows what it removed, so Restore of a removal brings it back (the
  `contentForDirection` fallback already does exactly this). Restore records the mirror row
  (`changeType: 'added'`, `newContent: { deleted: false, name }`), and the generic §8.3 pair of
  `restored` rows on top.
- An attachment's upload and rename are recorded too (`added`, `edited` on `name`), through the
  same `changeHistoryHooks.js` choke point, located by `meta.cardId` → card.
- **Restore** — either the table's selection + Restore (the generic `changeHistory.restore`,
  dispatched to `applyAttachmentContent`) or the row's own Restore button (which calls the same
  method with that one row) — clears the three bookkeeping fields with `restoreModifier()`.
  The card, its count and the minicard badge include it again at once, because they read the
  live filter reactively. Restoring an attachment that is already live is a no-op.
- **The history row has the card's controls, minus two.** For an `attachment` row the table
  renders the same **preview** (the existing `attachmentViewer` slideshow overlay, opened by
  `openAttachmentSlideshow` with the row's attachment id, which accepts a soft-deleted
  attachment) and the same **download** link the gallery has, and a **Restore** button when
  the attachment is currently deleted. It **never** renders `js-add-cover` /
  `js-add-background-image`: only a live attachment on a card can be a cover or a board
  background, and the history row is not a place to set either.

#### 12.3 There is no per-attachment hard delete

- No board member, board admin, or global admin can permanently delete one attachment from a
  card, a board, the Files report, the REST API, or the DDP API. Every one of those paths is
  either a soft delete now (`api.attachment.delete`, `DELETE /api/attachment/delete/:id`,
  `DELETE /api/boards/:boardId/attachments/:attachmentId`, `removeBoardBackground`) or gone
  (`permanentlyDeleteAttachmentFromFilesReport` and its Files-report button). The REST API
  restores with `POST /api/boards/:boardId/attachments/:attachmentId/restore` and lists what
  is restorable with `GET /api/boards/:boardId/attachments/deleted`, through the same
  `attachments.softDelete` / `attachments.restore` methods the card and the history use.
- The client cannot remove an attachment document at all: `Attachments.allow({ remove })`
  returns `false` and `onBeforeRemove` refuses every `_FilesCollectionRemove_attachments` call,
  logged as an attempt under Admin Panel → Problems.
- The `Attachments.removeAsync` calls that remain are not deletes of a user's attachment:
  the **upload rejections** in `models/attachments.server.js` (an exploit-looking filename, a
  file that fails the size/MIME validation) discard bytes that never became an attachment,
  and the CollectionFS export in `attachmentBulkMove.js` converts a storage format and keeps
  the file. A source-reading test lists these and fails on any other.

#### 12.4 The only hard delete: Admin Panel / Settings / Delete → archive → delete

- With **Enable permanent delete** on (Admin Panel / Settings / Delete, `enablePermanentDelete`),
  a global admin can archive a board and then delete it from the archive
  (`permanentlyDeleteArchivedBoards`). Removing the board removes **every attachment whose
  `meta.boardId` is that board — live and soft-deleted alike — and their files** from the
  storage backend, through `boardRemover`. That is the one place attachment bytes are ever
  removed, and it is recorded in Recovery like the board deletion itself.

#### Appendix: lessons already banked from this session

- **Import your collection helpers.** `userPositionHistory` recording was dead because
  `trackChange` was guarded by `typeof … !== 'undefined'` without importing the collection (fixed in
  #6478). The new history helper must be a real import.
- **Don't stash state on Blaze data contexts.** #6479 showed a re-render drops ad-hoc fields; keep
  popup/table state on the template instance / `ReactiveDict`.
- **Pagination/search/selection as pure functions** (à la `models/lib/undoRedoSelection.js`) so the
  logic is unit-testable without the Meteor/Blaze runtime.

### Dependency history for flow reports

The card field map also records `cardDependencies`, including dependencies on
newly inserted cards. This uses the existing timestamped before/after rows and
restore mechanism. [Blocker Analysis](../Board-Header/Board-Views/Charts/Flow-Analytics.md) replays those
rows together with date, lifecycle and position history to derive per-stage
blocked intervals. No second history collection is introduced. Links created
before recording began retain unknown starts instead of fabricated dates.


#### Move reasons and retained time records (#1598)

Card moves now record one whole position in the central collection update hook,
including `lastMoveReason`. Direct REST card updates call that same recorder
with their authenticated before/after documents. Undo and redo restore the
position and reason together. **Board Settings → Card Settings → Ask for a
reason when moving cards** enables an optional prompt for interactive list
moves. The Move Card dialog always offers the optional reason field. REST
card updates accept `moveReason` alongside the destination; reasons are trimmed
and limited to 1,000 characters. Automated moves do not display a prompt.

Deleting a card, checklist or checklist item keeps its timestamped Activities
in the board feed. A card deletion also stores its last document in a lifecycle
History row, for historical chart inputs. This does not make permanent card
removal reversible: child documents and attachment bytes are not restored by
that snapshot. Previously purged activity cannot be recovered. Whole-board
purging keeps its existing retention behavior.

**Board View → Time** adds an adjustment audit: each recorded `spentTime`
change, its exact timestamp, card, author, delta and resulting total, plus
net adjustments grouped by author. PDF/Excel exports include the same rows.
Negative deltas represent corrections; setting the total to zero is supported
through REST as well as the existing editor. These are changes to a shared
counter, not evidence of individual work sessions. The existing current-card
and current-assignee totals keep their meaning. Older totals with no change
history cannot be attributed retrospectively.

Undo/redo also append timestamped reversal checkpoints to History. These rows
remain outside the undo stack, but reports replay them so reversing a dependency
or hour adjustment does not leave the chart showing the pre-undo state. Restore
provenance rows are counted once in the time audit, under the restoring author.

Rules REST create, edit and delete operations use the same compound History
wrapper as the Rules/Blocks editors. The entry is attributed to the API's
authenticated user and contains the rule, trigger and action snapshots. Editing
several fields in one request records one operation; a no-op records none.
Deleting a rule can be undone with its trigger and action. Board administrator
checks still apply before writes, and History restoration retains its existing
permission and conflict checks. The wrapper records the resulting state if a
compound write fails partway; it does not make those writes transactional.

Rule deletion through the editor or REST removes a linked trigger/action only
when no remaining rule references it. This also applies when History removes
a rule. Restoring a deleted rule may reuse a shared trigger/action only if its
current content still equals the recorded snapshot; it never overwrites a
changed shared component. Deleting the last referencing rule removes the now
unused components. These reference checks are not a multi-document transaction.

Rule editors and REST updates isolate changed shared components by creating a
private trigger/action for the edited rule. Unshared component IDs stay stable.
REST keeps its partial-update behavior, while the Rules/Blocks editor replaces
component content. History undo/redo restores the appropriate IDs and removes
superseded components only when they are no longer referenced. Sibling rule
content remains unchanged. Concurrent component updates are not transactional.

Changing a manual button rule to an automatic trigger clears its rule-level
button type and label, removing it from the board/card button menus. REST
creation and trigger updates synchronize this metadata too. Undo/redo restores
the matching trigger and button metadata together, so restored manual buttons
reappear and redoing an automatic trigger removes them again.

#### Interrupted Scrum redo after a newer edit

A pending Scrum checkpoint identifies the interrupted operation; it does not
make a superseded redo eligible again. If a newer ordinary change invalidates
that user's redo branch, retry reports a Scrum conflict and retains the pending
checkpoint. It does not reapply the old Scrum values, append another restoration
event or clear the source row's undone flag. Repeating the request preserves
the same recovery evidence.

Source identity, immutable hash and superseded state are rechecked before
preparing/resuming the operation, at entity writes, before restoration events
and during finalization. A reloaded source already marked superseded is refused
for redo even when the captured row has the same flag. A completed, valid redo
can still finish checkpoint cleanup after an interrupted response.

These checks detect stale recovery work; they do not make the source row,
entity writes and checkpoint cleanup one transaction. A change arriving between
checks can leave partial work requiring the retained checkpoint. Shared
operation-level writer coordination and a resolution workflow for superseded
partial restores remain unfinished. Do not discard the checkpoint merely to
make the conflict disappear.

#### Checkpoint ownership during Scrum recovery

Legacy checkpoints without an operation ID acquire one with a conditional
update of the captured identity, before/after values and revisions. Concurrent
workers adopt the first persisted ID; they cannot replace it with a second
random ID. Lost acknowledgements are reconciled from the unchanged saved plan.
An invalid or replaced plan fails before recovery can use its identity.

Recovery rechecks ownership together with source validity at entity writes and
before restoration events. Finalization checks the same plan before updating
the source undo/redo flag, and checkpoint deletion matches its full captured
before/after plan and revisions. Reusing the old operation ID on a changed
checkpoint cannot make an old worker delete the replacement.

Independent MongoDB clients verify concurrent legacy upgrades and replacement
refusal. Ordinary undo/redo and interrupted legacy recovery remain covered by
browser tests. These ownership checks retain exact recovery evidence; they do
not serialize simultaneous workers on the same unchanged plan or make separate
entity and checkpoint writes atomic. Shared operation-level coordination is
still required for those guarantees.

#### Revision evidence for already-applied Scrum writes

Recovery no longer treats matching target values alone as proof that a saved
step is complete. It also requires the operation's expected revision: unchanged
steps retain the captured revision, updates advance it by exactly one, and
newly recreated planning records begin at revision one. A pending write must
still match both its captured before-values and original revision.

This applies to board/card/list/swimlane Scrum metadata and sprint, release
and event records. A newer writer that returns to the same visible values
still changes the revision, so the older recovery fails with a Scrum conflict
and retains its checkpoint. It does not rewrite the newer revision, append
another timeline event or acknowledge cleanup. Invalid numeric revisions and
mismatched before/after record identities are also refused.

A missing document after a planned deletion has no stored revision to check;
absence alone cannot distinguish this operation's deletion from a later
create/delete cycle. Same-revision external writes and the interval between
validation and mutation still require stronger operation-level coordination.
The existing conditional update guards remain in place, and this change does
not claim cross-document atomicity.

#### Confirming persisted restoration results

A successful collection update reply is not enough to acknowledge a Scrum
restoration. Each applied write is read back and checked against its captured
target values and expected revision. The whole target set is checked again
before each restoration event and before source-flag finalization. Checkpoint
ownership and source validity are checked around those reads.

Missing or unapplied targets, unexpected revisions, failed confirmation reads
and lost ownership stop completion and retain the checkpoint. A subsequent
retry can finish using the same operation ID once the saved writes are actually
confirmed. In full-app regression coverage, a card adapter falsely reports a
successful write: no restoration event or undone flag is saved and the
checkpoint survives. Restoring the actual adapter lets the retry complete once.

The batch checks also revisit earlier targets after later writes. They are
verification, not a database snapshot or transaction: another writer can still
change a target after its readback. Multi-process operation fencing and atomic
entity/History/checkpoint changes remain unfinished.

#### Conditional placement and content checks

Scrum restoration updates now include the captured Scrum values and revision
in their database predicate. Non-board metadata also matches its board ID;
card updates additionally match the list, swimlane and assignees read during
validation. Missing fields remain distinct from explicit null or zero. A card
moved after validation therefore cannot receive the old board's restoration
merely because its Scrum revision stayed the same.

Planning-record updates and deletes match all captured fields, including an
explicit absence check for a missing legacy revision. Metadata writes leave
unrelated fields such as a card title outside their predicate, so ordinary
unrelated edits are preserved. The existing persisted-result checks still
verify the resulting values before acknowledging recovery.

A full-app test moves a real card between read and write without advancing its
Scrum revision. The conditional write refuses the change, retains the pending
operation, and creates no restoration event. This is a concurrency conflict,
not evidence of an attack; it does not create a security-attempt log entry.
Permissions stored in other documents and fields added by writers outside the
revision protocol still require shared operation-level coordination. These
predicates do not provide a multi-document transaction.

#### Preflight before resuming a compound restoration

Before writing another target, Scrum recovery inspects every target in the
saved batch under checkpoint/source checks. Each must be either still at its
captured before-values and revision or already at the exact expected result.
Mixed pending/applied batches remain resumable. A later target with conflicting
values, an unexpected revision, a missing read or mismatched identity prevents
new entity writes even when the first target could have been restored.

The full-app test retains a two-card checkpoint, changes only the second
card's revision, and retries. The first card stays unchanged, no restoration
event appears, and the same checkpoint survives. With the isolated fixture
restored to its captured revisions, both writes complete normally. Existing
false-acknowledgement and raced-placement cases remain covered.

Preflight does not replace conditional writes or post-write confirmation:
other workers may change data after the scan. Those checks still run at each
write and before finalization. Full operation serialization and atomic
cross-document changes remain unfinished.

## Commits

 - [Clearing a card title or description can be undone and redone](https://github.com/wekan/wekan/commit/aacb2fd4d68c4873bd01685dceee172c24e48379)
 - [Indexes for History by entity and hash](https://github.com/wekan/wekan/commit/8dc77a89d8b2ac27c2b5f5c8f2d2f58be8905640)
 - [History on FerretDB: date paths stored as strings](https://github.com/wekan/wekan/commit/01968fc6376064bdc97d1e5a49fec4742a704f49)
 - [Two changes at once no longer fork a board's History chain](https://github.com/wekan/wekan/commit/66dd9b0938459e4d6662f0dad94d8c826bf28797)
 - [Close and undo very large sprints in the background](https://github.com/wekan/wekan/commit/600fc3b4dec22351b78874c9ee4c5730d5eb294b)
 - [Link Sync History rows to the chain when they are written](https://github.com/wekan/wekan/commit/76f6eba249ee8719b9efb13d29af59511e671782)
 - [Apply a raced undo or redo once](https://github.com/wekan/wekan/commit/f2af24351209b8465c62fa43bb1232626a05672a)
 - [Bind keyed Scrum undo and redo to their original selection](https://github.com/wekan/wekan/commit/6b44f61b2a684cfe5b2cc1524e6b9d68a21372e1)
 - [Admin-only custom fields hidden in History too](https://github.com/wekan/wekan/commit/89a65ee7ce765217b57f9c6be35422b9f3d9a3c4)
 - [Route History records through persistent writer admission](https://github.com/wekan/wekan/commit/1442809b4b8390a0fdc8008432a0af9f34a14bd7)
 - [Stream History pages through bounded permission batches](https://github.com/wekan/wekan/commit/6465fd28e12fd10c82bb44b4a171e8053365b5e3)
 - [Preserve nested dates in History field snapshots](https://github.com/wekan/wekan/commit/0da7d2d41efa2e2257e13b4d421ae3e8dae866bb)
 - [Card activities and History only after matched writes](https://github.com/wekan/wekan/commit/96dba34609be949e211ba06b49bdf69be82c51dd)
 - [Scrum changes in recoverable History undo and redo](https://github.com/wekan/wekan/commit/ceb19bc77c91a5aeb2b3e0b374729338edf3e3c2)
 - [Current access enforced when reading and restoring History](https://github.com/wekan/wekan/commit/285c1db24f6def03a8aa5771f41d85f974db5729)
 - [Rule configuration changes in undoable board History](https://github.com/wekan/wekan/commit/539aef4aa58ec26308d364b864e16002af8b92c8)
 - [Restore list deletion batches through undo and redo](https://github.com/wekan/wekan/commit/08a164661805c2aa9b09e44f9a1d6c156202198b)
 - [Time history kept and move reasons recorded reversibly](https://github.com/wekan/wekan/commit/6d99ad73c4361a44a0445cf396ddaaf697575833)
 - [Reversible dependency history for flow analytics](https://github.com/wekan/wekan/commit/0b411b54769db56f6a5a2d9473e11e70dec9300f)
 - [Attachments: soft delete, restore from the card history](https://github.com/wekan/wekan/commit/dce28983820f99927b2cb3626e586488c962e084)
 - [Verified low-load recovery and integrity audits](https://github.com/wekan/wekan/commit/506c2697a009a66264a86eafbb861a05f35bfbf6)
 - [Restore the version you picked, not the one before it](https://github.com/wekan/wekan/commit/4286186a9d309078601d212df32c0a23d47bd57b)
 - [Make History work when it is opened](https://github.com/wekan/wekan/commit/92b5ce8614de59cb5379d5853370f992adf75ffd)
 - [Record every group, and one History table for every scope](https://github.com/wekan/wekan/commit/1fe46c60442233b59d01da1b4b2a32fe50d66d64)
 - [Build the universal change history, and put undo on top of it](https://github.com/wekan/wekan/commit/898643eea9612616f3cd9c30f6180fa62fa0aad9)


### Authors and request sources

History shows the recorded author on each row. New changes made through a
tracked REST route show **REST API**. Changes made through a connected DDP
client, including the web app, show **Web / DDP**. Older rows and changes
without a recorded request source leave the source blank.

Deleting a board label through REST records the deleted label and the cards
that had it. Board administrators can undo, redo, or restore that deletion
from the board's history. A restored label is reapplied to the saved cards
that still belong to the same board.
