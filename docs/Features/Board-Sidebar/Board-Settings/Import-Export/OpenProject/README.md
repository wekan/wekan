# OpenProject

## API batch import, Sync and export

Enter the installation URL and an API key. Select one or more accessible
projects. In **Import from API**, list the projects or boards, select several
entries and import them together.

**Import** — Projects become boards. Work packages become cards grouped by
status. The table below covers the available fields, including dates,
hierarchy, relations, labels, journals, custom fields, time and planning data.

**[List Sync](../Sync.md)** — Map each list to its matching status. A
whole-project source on one list can add copies of work packages already on
other lists. Available fields include title, description, dates, completion,
time, estimates, progress, relations, hierarchy, people, watchers, comments,
files, labels and supported planning fields.

**Export** — Bulk export writes OpenProject JSON files. Direct API export
creates work packages in a selected destination. Repeating that create
operation can add new work packages. Repeat import skips existing time logs and
board planning records.

**Docker verification** — Tested OpenProject 17 with two demo projects,
status-filtered Sync and a separate direct API export read back from the
server. The test imported two boards, downloaded a bulk ZIP, ran Sync twice on
one list and repeated the import. See [repeat imports and test
coverage](../Self-Hosted-Imports.md) for limits.

## OpenProject-to-WeKan mass-import status

WeKan can import selected projects through the OpenProject API or import
one or more OpenProject-format JSON files. API import fetches pages and
available related records; JSON import reads only what the file contains.
There is no direct OpenProject PostgreSQL import. See
[outstanding OpenProject work](#outstanding-openproject-work) for missing
coverage and live checks.

The counts below describe feature areas with an import path, including partial
mappings. They are **not** percentages of all OpenProject data. ✅ means some
data in that row can be imported; ❌ means the listed feature has no import
path. Red WeKan text identifies missing or incomplete mappings. Related
records in a JSON file must be embedded, and API results depend on the
account's access, selected fields, available endpoints and valid responses.

| Summary | Status |
| --- | ---: |
| Feature areas with some API import | 16 |
| Feature areas without an API import path | 3 |
| Feature areas with some JSON file import | 16 |
| Feature areas without a JSON file import path | 3 |
| Total feature areas | 19 |
| API import-path coverage | 84% (16 of 19) |
| JSON file import-path coverage | 84% (16 of 19) |

| OpenProject Feature | WeKan Feature | API | JSON file |
| --- | --- | :---: | :---: |
| Project name and description | <span style="color:#cf222e">Board title and available description; broader project configuration is not recreated</span> | ✅ | ✅ |
| Work packages | Cards with title, description and source reference | ✅ | ✅ |
| Statuses | <span style="color:#cf222e">Lists based on work-package statuses; unused workflow configuration is not recreated</span> | ✅ | ✅ |
| Work-package dates | Card start, due and creation dates, with source update time as a custom field | ✅ | ✅ |
| Assignee, responsible, author and watchers | <span style="color:#cf222e">Mapped or placeholder users, requested-by and eligible card watchers; full user profiles and roles are not recreated</span> | ✅ | ✅ |
| Work-package activities and comments | <span style="color:#cf222e">Non-internal comments and available activity details become card comments, not native Undo history</span> | ✅ | ✅ |
| Work-package attachments | <span style="color:#cf222e">Card attachments when metadata and authenticated downloads are available; failed downloads are reported</span> | ✅ | ✅ |
| Parent and work-package relations | <span style="color:#cf222e">Parent cards and dependencies within the import; unsupported relation types become related-to</span> | ✅ | ✅ |
| Type, category, priority and versions | <span style="color:#cf222e">Labels and some reference metadata; source semantics are not fully reproduced</span> | ✅ | ✅ |
| Work-package custom fields | <span style="color:#cf222e">Supported typed custom fields, choices and reference metadata; unsupported values and behaviors remain incomplete</span> | ✅ | ✅ |
| Estimated, remaining and spent work | <span style="color:#cf222e">Card spent hours and custom fields for estimates, remaining work and progress</span> | ✅ | ✅ |
| Time entries | <span style="color:#cf222e">Supported completed time entries become card time entries; ongoing or invalid entries are skipped</span> | ✅ | ✅ |
| Versions | <span style="color:#cf222e">Available versions become Scrum releases and labels; incomplete references are reported</span> | ✅ | ✅ |
| Sprints, backlog position and story points | <span style="color:#cf222e">Scrum sprints, rank and estimate; active sprints become planned and completed sprints are not imported</span> | ✅ | ✅ |
| Repository revisions and external file links | <span style="color:#cf222e">Available records are retained as card custom-field metadata, not imported as repositories</span> | ✅ | ✅ |
| Work-package actions and related metadata | <span style="color:#cf222e">Some advertised records are retained as custom-field metadata; their behavior is not recreated</span> | ✅ | ✅ |
| Internal activity and source permissions | <span style="color:#cf222e">Internal activities are omitted; OpenProject access rules are not recreated in WeKan</span> | ❌ | ❌ |
| Workflow definitions, roles and project permissions | <span style="color:#cf222e">No equivalent full workflow, role or permission configuration import</span> | ❌ | ❌ |
| Site audit logs, global configuration and plugin data | <span style="color:#cf222e">No full-site audit, configuration or arbitrary plugin-record import</span> | ❌ | ❌ |

The table describes implemented code paths, not a guarantee of complete or
live-verified migration. Review the loss report and configure WeKan access
before sharing imported boards.

## Outstanding OpenProject work

The request is to import, export, synchronize and show OpenProject data in
WeKan. Completed changes are recorded in the
[Upcoming changelog](../../../../../../CHANGELOG-big.md#upcoming-wekan--release).

- **Two-way sync** for remaining OpenProject fields, including card and
  swimlane write-back operations and additional custom-field types.
- **The rest of the data shown in WeKan**: preserve the remaining
  OpenProject work package fields across import, card or board display,
  JSON export, and Sync. Verify the read-only custom-field object mapping
  against a live OpenProject workspace. Include an array containing
  numbers, booleans or nulls and check their types and order. Start with
  `node releases/live-tests/run.mjs openproject-custom-field-objects`, then
  follow the [List Sync verification steps](../Sync.md#openproject-source-custom-field-objects)
  in the running app. For the calculated-field case, use the
  [read-only recovery check](../../../../../../releases/live-tests/README.md#openproject-calculation-recovery)
  before correcting a live calculation. Confirm that the next List Sync
  clears the error on the existing card.
  Verify field comment updates, clears and write-back on a live OpenProject
  workspace. Submit a choice and its comment together, then change the
  choice remotely before write-back. Verify that neither local edit
  overwrites the remote values. Repeat with a comment-only edit and
  a concurrent change to its field. Include a field that becomes visible
  before write-back without a lock version change. Confirm the comment
  stays local and an independent title edit succeeds.
  For a Formattable comment, check
  that raw markup survives a JSON round trip and a confirmed edit. Export
  scalar and linked fields with comments to a project
  where the field numbers differ. Check the values and comments, including
  a read-only comment and a choice missing from the destination. Change
  allowed choices on the live service between lookup and preview while
  keeping the catalog URL unchanged. Confirm that export skips both
  the affected field and its comment. Restore the choice before the
  next card in the same batch and verify both values transfer on that
  card. Check a field and comment with the same name after renumbering and when
  the API omits the comment.
  Verify hierarchy export across live projects with different item IDs.
  Include duplicate labels under different parents and a destination
  with an extra ancestor. Confirm only the complete matching branch transfers.
  Add typed export and write-back for other fields whose forms permit edits.
- Verify scalar custom-field write-back against a live OpenProject form
  that exposes a read-only field. The unit test covers a read-only field
  alongside a permitted edit. A calculated field seeded in a disposable
  OpenProject 18.0.2 community workspace returned HTTP 500 on the work
  package and collection endpoints. The server reported a missing
  `calculated_value_errors` method. Retry with a workspace that provides
  a supported read-only custom field.
- Verify hierarchy and weighted dropdown write-back against a live
  OpenProject workspace, including destination option restrictions and
  optional clears. Change two fields together and check that the second
  edit is skipped if its form disallows the first selection.
- Verify hierarchy choice export on a live OpenProject workspace with duplicate
  leaf labels in different branches and destination IDs that differ from the
  source. Try a project that serves its hierarchy choices through a
  catalog link across multiple pages and verify the selected branch on the
  new work package.
- Verify category label write-back on a live OpenProject workspace with
  multiple categories per work package. Chromium covers this with a prefixed
  API fixture, including preservation of concurrent upstream changes.
  OpenProject 18.0.2 exposed a single category per work package.
- Verify shared-sprint List Sync against a live OpenProject response that
  identifies the sprint by title alone. The Chromium fixture covers that
  response shape. OpenProject 18.0.2 returned both the title and ID link.

## What it is

WeKan imports boards from [OpenProject](https://www.openproject.org/) and
exports a board in the same shape. It reads a work-packages collection from
OpenProject's API v3 (HAL+JSON): statuses become lists and work packages
become cards. Versions and sprints become Scrum releases and sprints.

## Read more

- [Wikipedia: OpenProject, the project management software](https://en.wikipedia.org/wiki/OpenProject)
- [API v3 introduction](https://www.openproject.org/docs/api/introduction/):
  HAL+JSON and the `apikey` basic authentication
- [Collections](https://www.openproject.org/docs/api/collections/): paging
  with `pageSize` and `offset`
- [Resource schemas](https://www.openproject.org/docs/development/concepts/resource-schemas/):
  custom-field names
- [Work packages](https://www.openproject.org/docs/api/endpoints/work-packages/),
  [Versions](https://www.openproject.org/docs/api/endpoints/versions/) and
  [Sprints](https://www.openproject.org/docs/api/endpoints/sprints/): the
  Scrum planning objects

See also: [format coverage](../Format-Coverage.md),
[all formats](../External-Tools.md).

## How to use it

Each task has its own steps below: importing one board, importing many
boards at once, exporting one board, exporting all boards at once, and the
same from a script through the REST API.

### How to import

For a direct API import, choose **OpenProject** under **Import from API**,
enter the instance URL and API token, select a project and the fields to
import, and review the import report. This reads the pages and available
related records for that project. List Sync can use the retained source
references; see [List Sync](../Sync.md).

For a JSON file instead:

1. In OpenProject, create an API token in your account settings. API v3 takes
   it with basic authentication, with the user name `apikey`
   ([API introduction](https://www.openproject.org/docs/api/introduction/)).
2. Save the work packages of the project:

   ```bash
   curl -u apikey:TOKEN \
     "https://YOUR_OPENPROJECT/api/v3/projects/PROJECT/work_packages?pageSize=1000" > work_packages.json
   ```

   The collection is paged ([collections](https://www.openproject.org/docs/api/collections/)).
   The file must hold every page you want: WeKan imports what is in the file.
   Comments, relations, watchers, attachments, versions and sprints are read
   only when they are embedded in the file (see Format details).
3. In WeKan, go to **All Boards → Add Board → Import → Import board → OpenProject**.
4. Paste the JSON into the text box. Tick the parts to import. **Scrum
   settings** decides whether versions, sprints, position and story points are
   imported.
5. Choose how to handle source people: map them to WeKan users, create
   placeholders, or use the importing user. Click **Import**. The source
   author is also kept as **Requested by**.
6. Read the loss report on the import page. It is also kept in **Admin Panel →
   Problems → Recovery**.

### How to import many boards at once

- On the import page, under **Import many boards**, choose several OpenProject
  JSON files, or one `.zip` that holds them. Each file becomes its own board,
  using placeholders or the importing user. Placeholder members can be mapped
  later. Click **Import** to import them.
- The checkbox **One board per project** makes no difference for OpenProject:
  every work package is imported into one swimlane, **Default**. To get one
  board per OpenProject project, save one collection per project and import
  the files together.
- From a script:
  `python3 api.py importboardsfrom openproject FILE_OR_DIR ...` takes files,
  directories of files, or `.zip` files.

### How to export

1. In WeKan, open the board, then **Board Settings → Export**.
2. Under **Select what to include:**, tick the parts to export. Tick **Scrum
   settings** to write sprints, versions and backlog position.
3. Under **JSON**, choose **OpenProject**. The board downloads as a `.json`
   file.
4. OpenProject has no import for a work-packages collection. To create the
   work packages, send them through its API v3 (see the
   [API documentation](https://www.openproject.org/docs/api/introduction/)).
   The file is also what WeKan's own OpenProject import reads.

### Export Responsible in the OpenProject API menu

Add a text custom field named **OpenProject responsible** to the WeKan board
and enter the person's exact display name on the card. Select **People** in
the card, list, swimlane or board export and choose **OpenProject API**.
The destination form must allow the field and list exactly one eligible user
with that name. WeKan skips the field on anonymized exports and when the
destination match is missing or ambiguous. For assignees, WeKan also skips
the assignment when the offered login belongs to someone with a different
display name.

### How to export all boards at once

1. **All Boards → sidebar → Export all boards**, then choose **OpenProject**.
   This downloads one `.zip` with one OpenProject file per board you can
   export: boards you are a member of, that are not archived and are not
   templates. A board you may not export is left out and named in
   `skipped.txt` in the `.zip`.
2. To export only some boards, use **Multi-Selection** in the All Boards
   sidebar, select the boards, then **Export**.

From a script: `python3 api.py exportallboards openproject boards.zip`.

### REST API

```bash
python3 api.py importboardfrom openproject wp.json                  # POST /api/boards/import/openproject
python3 api.py importboardsfrom openproject a.json b.json dir/      # one board per file
python3 api.py exportboardformat BOARDID openproject wp.json        # GET /api/boards/BOARDID/export/openproject?authToken=TOKEN
python3 api.py exportallboards openproject boards.zip               # GET /api/export-all-boards/openproject?authToken=TOKEN
```

`GET /api/export-all-boards/openproject?authToken=TOKEN&boardIds=ID1,ID2`
exports only the boards listed.

## How the numbers are calculated

The numbers every import has, this one included:

- **How long an import may take**: `WEKAN_IMPORT_TIMEOUT_MS` (default 120,000
  ms, two minutes; 0 turns the deadline off) plus 500 ms for each record of the
  file. A record is an item of a top-level array, a line of a text file, or the
  items of all top-level arrays of an object added together
  ([models/lib/importDeadline.js](../../../../../../models/lib/importDeadline.js),
  [models/import.js](../../../../../../models/import.js)).
- **Many boards at once**: at most 500 files and 200 MB together
  (`MAX_MANY_FILES`, `MAX_MANY_BYTES` in
  [models/lib/importManyFiles.js](../../../../../../models/lib/importManyFiles.js)).
- **One board per project**: at most 200 boards from one file
  (`MAX_SPLIT_BOARDS` in
  [models/lib/importSplit.js](../../../../../../models/lib/importSplit.js)).
- **The loss report** counts what was not imported and the warnings, and lists
  the first 20 of them, each cut to 200 characters, then "and N more"
  ([models/lib/importLossReport.js](../../../../../../models/lib/importLossReport.js)).
- **Every document** passes the one import and export boundary: at most 40
  levels deep, 4,000,000 values, 100,000 items in one array and 4 MB in one
  string
  ([models/lib/importExportBoundary.js](../../../../../../models/lib/importExportBoundary.js)).

## How it works in WeKan

An import is sent to the `importBoard` Meteor method in
[models/import.js](../../../../../../models/import.js). It checks the types of
every argument first, refuses a caller who is not logged in (and records that
attempt in Admin Panel → Problems), stops when Admin Panel has turned import off
([models/lib/importExportSecurity.js](../../../../../../models/lib/importExportSecurity.js)),
and asks
[server/lib/boardCreationGuard.js](../../../../../../server/lib/boardCreationGuard.js)
whether this user may create a board; an import into the current board replaces
it only for a board admin. The import sources and their file types are described
once, in
[models/lib/importSources.js](../../../../../../models/lib/importSources.js).

The file is read by this format's parser into one Kanboard-shaped board
(`EXTERNAL_PARSERS` in
[models/lib/externalParsers.js](../../../../../../models/lib/externalParsers.js)),
which [models/kanboardCreator.js](../../../../../../models/kanboardCreator.js)
writes as a WeKan board: the Boards, Swimlanes, Lists, Cards, Checklists,
ChecklistItems, CardComments and Attachments collections.

An export is a GET route of the REST API, the ones listed under REST API above:
a board's export is served by
[models/export.js](../../../../../../models/export.js)
(`/api/boards/:boardId/export/<format>` for the formats of other tools) or by
this format's own code below, and all boards at once by
`/api/export-all-boards/<format>`
([server/routes/exportAllBoards.js](../../../../../../server/routes/exportAllBoards.js)).
They stop first when Admin Panel has turned export off, need a logged-in user,
and export only a board that user may see; a member who sees only the cards
assigned to them gets no board-wide export
([models/lib/exportAccess.js](../../../../../../models/lib/exportAccess.js)).

This format's own code:
[server/lib/scrumTransferImport.js](../../../../../../server/lib/scrumTransferImport.js).

The tests that pin it:
[tests/externalExportRoundTrip.test.cjs](../../../../../../tests/externalExportRoundTrip.test.cjs),
[tests/externalScrumPlanning.test.cjs](../../../../../../tests/externalScrumPlanning.test.cjs),
[tests/importedTaskPlan.test.cjs](../../../../../../tests/importedTaskPlan.test.cjs),
[tests/openProjectImport.test.cjs](../../../../../../tests/openProjectImport.test.cjs),
[tests/playwright/specs/import-export-format-audit.e2e.js](../../../../../../tests/playwright/specs/import-export-format-audit.e2e.js).

The details of the format, what is kept and how it is tested are below.

### Format details

From the [format coverage](../Format-Coverage.md) audit:

- **Current authoritative shape:**
  [API v3 HAL+JSON](https://www.openproject.org/docs/api/introduction/),
  the work-package collection and its embedded per-project/type
  [schemas](https://www.openproject.org/docs/development/concepts/resource-schemas/).
- **Required import coverage:** HAL links, status/type/priority,
  assignee/responsible, dates/duration, hierarchy/relations, watchers,
  comments, attachments, schema-described custom fields, and versions,
  sprints, position and story points as Scrum planning.
- OpenProject is one of the external adapters that map the listed fields that
  have a WeKan equivalent: comments (posted by the mapped user, otherwise by
  the importer with the source author's name leading the text), parent
  hierarchy and dependencies between work packages of the same import,
  custom-field values as typed board custom fields, start and creation dates,
  several assignees and source order. Creation dates survive the schema's
  `createdAt` autoValue through `writeImportedEntity`. Attachment files are
  downloaded with the API key the import page asks for (below). OpenProject watchers become
  card watchers when they are mapped to a member of the new board; watching
  grants no access, but a non-member watching a private board would receive
  its notifications, so any other watcher is counted in the loss report
  instead.

Scrum planning (`models/lib/externalScrumPlanning.js`), written through the
same journaled Scrum import stage as Jira and WeKan JSON
(`server/lib/scrumTransferImport.js`), so an interrupted import is recovered
like theirs ([Scrum import recovery](../Scrum-Import-Recovery.md)):

- **Sprints:** a work package's `sprint` link
  ([Sprint](https://www.openproject.org/docs/api/endpoints/sprints/): `name`,
  `startDate`, `finishDate`, status URN `in_planning` is planned).
- **Releases:** a work package's `version` link
  ([Version](https://www.openproject.org/docs/api/endpoints/versions/):
  `name`, `description`, `startDate`, `endDate`; `open` and `locked` are
  planned, `closed` is released).
- **Also:** `position` as the backlog rank; `storyPoints` as a numeric
  **Story points** field that becomes the board's Scrum estimate.
- **Reported, not imported:** the collection only links versions and sprints.
  Their dates and status are read when embedded (on the work package, or as
  `_embedded.versions` / `_embedded.sprints` beside the elements); a link alone
  keeps its title and is reported. An `active` sprint is imported as planned
  (the export has no commitment snapshot), and a `completed` one is not
  imported at all (no commitment or close snapshot).
- Two records with the same name stay two records and are reported; one
  source id listed on many work packages is one record. A card in a sprint
  that is not imported stays in the backlog.
- The OpenProject export writes each card's sprint and release back as
  `sprint` and `version` links with `_embedded.sprints` /
  `_embedded.versions` and `position`, when Scrum settings are selected. A
  cancelled sprint or release has no equivalent there and is left out. The
  format carries no commitment snapshot, so an exported active or closed
  sprint comes back as described above.

What the current code does (`parseOpenProject` in
`models/lib/externalParsers.js`):

- The collection is read from `_embedded.elements`, `elements` or a bare
  array.
- Custom fields `customFieldN` are named from embedded schemas
  (`_embedded.schemas`, or a work package's `_embedded.schema`); without a
  schema the field keeps the name `customFieldN`. Values are read from the
  work package (`raw` for formatted text) and from `_links` (the title).
- `estimatedTime` and `remainingTime` (ISO 8601 durations) become the custom
  fields **Estimated time (hours)** and **Remaining time (hours)**, and
  `percentageDone` the custom field **Progress (%)**. `spentTime` becomes the
  card's spent hours, and the export writes a card's spent hours back as
  `spentTime` (`PT1.5H`).
- Relations embedded on a work package are kept from their `from` side:
  `blocks`, `blocked` (is blocked by), `duplicates`, `duplicated`; any other
  type is kept as related-to.
- Non-internal comments and available activity details are read from an
  embedded `activities` list.
- Type, category, priority (`priority:<name>`) and version (`version:<name>`)
  become labels.
- Repository revisions advertised by the work package appear in
  **OpenProject source revisions**. Import, List Sync, and OpenProject JSON
  export preserve the revision author, project, and source references on
  servers installed under a URL prefix. The repository-view path keeps
  that prefix.
- External file links advertised by the work package are kept as metadata
  in **OpenProject source file link records** and included in OpenProject
  JSON export. API import and List Sync support OpenProject servers installed
  under a URL prefix, such as `/openproject`.
  Sync keeps the saved records if the collection is unavailable and clears
  them when OpenProject returns a complete empty collection.
- The work package's `duration` becomes the **OpenProject scheduled duration**
  text field. JSON export preserves its ISO 8601 units, and List Sync can
  mirror the value into a text field with that name.
- **OpenProject last updated** holds the source work package's `updatedAt`
  separately from the card's WeKan modification time. Import and export carry
  it with **Dates** selected. List Sync can mirror it into a text field with
  that name.

### What is kept

| OpenProject | WeKan |
| --- | --- |
| Collection `_links.self.title`, else the first work package's project | Board title |
| `_links.status` (title) | List |
| `id` | Source reference, for parent and relation links |
| `subject`, `description.raw` (or `.html`) | Card title, description |
| `startDate`, `dueDate`, `createdAt` | Start, due and creation dates |
| `spentTime` | Spent time (hours) |
| `_links.assignee`, `_links.responsible` | Card members, when mapped |
| `_links.author` | Requested by |
| `_links.parent` | Parent card |
| Embedded `relations` | Dependencies |
| Embedded `watchers` | Card watchers, when mapped to a board member |
| Type, priority, category, version | Labels |
| `customFieldN`, `estimatedTime`, `remainingTime`, `percentageDone` | Custom fields |
| `storyPoints` | Number field **Story points**, the Scrum estimate |
| `version`, `sprint`, `position` | Scrum release, sprint, backlog rank |
| Embedded comment activities | Comments |

The export writes `_embedded.elements` with a numeric `id` per card,
`subject`, `description.raw`, `dueDate`, `startDate`, `createdAt`, the custom
fields as `customFieldN` with a schema naming them, and `_links` for status
(the list), assignee (the owner), responsible (the first further person),
author (the creator) and parent. Comments go out as `Activity::Comment`
activities. With Scrum selected, it adds `position`, `version` and `sprint`
links, and `_embedded.versions` and `_embedded.sprints`.

### What is not kept

The import reports these on the loss report:

- an attachment that could not be downloaded, and why (no sign-in given, a
  refused address, an HTTP error);
- watchers who are not members of the new board;
- version and sprint links whose records are not embedded, active sprints
  (imported as planned) and completed sprints;
- more than 50 custom fields, duplicate work package ids, and parents or
  relations that point outside the file.

The JSON export can carry labels, dates, watchers, relations, checklists and
attachment references, including WeKan-specific extension fields. It is not
a complete OpenProject backup: archived items and unsupported data are left
out, and attachment references are subject to download availability.

### Attachment files

Each embedded attachment carries `_links.downloadLocation`, which the API v3
documents as the direct download link, relative to the instance
(`/api/v3/attachments/<id>/content`). Under **Attachment files** on the import
page, give the OpenProject address and an API key (My account → Access tokens);
the import downloads each file with them, as Basic `apikey:<key>`, the way the
API documents. A work-package collection embeds attachments only when the
export asks for them.

The address and the sign-in go with that one import: they are sent only to the
address typed there (an export file names any URL it likes, and one pointing
an attachment elsewhere gets no sign-in), never stored and never logged, and
the token field is emptied when Import is pressed. Every download goes through
the import's SSRF guard, which checks each redirect and drops the sign-in on a
redirect to another host, and lands in Admin Panel → Attachments → Default
Storage like any upload. A file that cannot be fetched is on the loss report
with the reason, and the import goes on. Leaving the fields empty imports the
board without its files. Unticking **Attachments** under what to include
leaves them out too. A service on a private address is refused by the same
guard. `models/lib/importAttachmentAuth.js` decides what is asked of whom.
Through the REST API (`POST /api/boards/import/<source>`), send the same as
`"attachmentAuth": { "url": ..., "username": ..., "token": ... }` beside
`"board"`.

### How it is built and tested

- `models/lib/externalParsers.js` (`parseOpenProject`) reads the file.
  `models/lib/externalScrumPlanning.js` reads versions and sprints.
  `models/kanboardCreator.js` creates the board, and
  `models/lib/importedTaskPlan.js` decides what each work package becomes.
- `models/lib/externalExportFormatters.js` (`openproject`) writes the export,
  from what `models/lib/externalExporters.js` collects.
- Unit tests: `tests/openProjectImport.test.cjs`,
  `tests/externalScrumPlanning.test.cjs`, `tests/importedTaskPlan.test.cjs`
  and `tests/externalExportRoundTrip.test.cjs`. The fixture is
  `tests/fixtures/import-formats/openproject.json`.
- Playwright: `tests/playwright/specs/import-export-format-audit.e2e.js`
  (importing the fixture through the page, refusing malformed JSON, and parent
  hierarchy and relations linking the imported cards).

## Commits

 - [OpenProject: remaining time is imported, and spent time is exported, so it survives a round trip](https://github.com/wekan/wekan/commit/9bd503a71b22cfcf46c6e75e159c5bf0f5417331)
 - [Asana, OpenProject, Obsidian and Wrike exports carry what each card waits for](https://github.com/wekan/wekan/commit/c9da13b63e6f1fea86cb30b604093a8a120bcf53)
 - [JSON exports whose cards are one array are written a page at a time: Trello, Jira, Asana, Zenkit, OpenProject, GitHub ](https://github.com/wekan/wekan/commit/f293ae4076092a387505b1909053cd66a62441c8)
 - [Import: attachment files of Jira, Nextcloud Deck, OpenProject, Asana and GitLab](https://github.com/wekan/wekan/commit/51238ed8ad80179fa54517ab429b7a14c31510e8)
 - [Import Scrum sprints and releases from GitLab, OpenProject and Asana](https://github.com/wekan/wekan/commit/958e9e13f3d200fe321bdeee09cdb127cfb6629a)
 - [Import OpenProject watchers and Asana followers as card watchers](https://github.com/wekan/wekan/commit/d893d1791b8068b2d13486c758d88da6120b3d1f)
 - [Import OpenProject custom fields, comments, hierarchy and relations](https://github.com/wekan/wekan/commit/29785fcd2f247bb146e1bdc313267bad2e8b1cf8)
