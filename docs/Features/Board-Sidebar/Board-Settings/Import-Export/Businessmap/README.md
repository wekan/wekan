# Businessmap

## What it is

WeKan imports boards from [Businessmap](https://businessmap.io), formerly
Kanbanize, and exports boards to it as an Excel file.

- **Import** reads the Excel file of Businessmap's Advanced Search export, and
  also a file in the layout of Businessmap's import tool.
- **Export** writes the columns Businessmap's import tool reads, so the file
  can be imported there as it is.

Columns become lists, lanes become swimlanes, and cards keep their owners,
tags, color, dates, comments and parent links.

## Read more

- [Wikipedia: Kanban, the method Businessmap (Kanbanize) is built on](https://en.wikipedia.org/wiki/Kanban_(development))
- [How to Export Card Data](https://knowledgebase.businessmap.io/hc/en-us/articles/115003163029-How-to-Export-Data-from-Businessmap):
  Advanced Search, Configure results and the Excel download
- [How to Access the Import Tool and Format Your File for Successful Import](https://knowledgebase.businessmap.io/hc/en-us/articles/360010794520-How-to-Access-the-Import-Tool-and-Format-Your-File-for-Successful-Import):
  the import columns, their value forms, the 100-card limit and updating cards
  by Card ID

See also: [format coverage](../Format-Coverage.md),
[all formats](../External-Tools.md).

## How to use it

Each task has its own steps below: importing one board, importing many
boards at once, exporting one board, exporting all boards at once, and the
same from a script through the REST API.

### How to import

1. In Businessmap, open **Advanced Search** (the magnifying glass in the board
   header or the dashboard). Filter the cards you want, and use **Configure
   results** to pick the columns. Then download the results as an Excel file;
   see Businessmap's article
   [How to Export Card Data](https://knowledgebase.businessmap.io/hc/en-us/articles/115003163029-How-to-Export-Data-from-Businessmap)
   for the download button.
2. Columns are read by their **English** names (Title, Column, Lane, Owner,
   Deadline ...). Businessmap writes them in the account's language, so if
   your account uses another language, rename the header row to English first.
3. The file must be `.xlsx`. An old `.xls` file is refused: open it in a
   spreadsheet program and save it as `.xlsx`.
4. In WeKan, go to **All Boards → Add Board → Import → Import board → Businessmap (Kanbanize)**.
5. Choose the `.xlsx` file and click **Import**. Members are not mapped on the
   way in; they can be mapped later.
6. Read the loss report on the import page. It is also kept in **Admin Panel →
   Problems → Recovery**.

A file made for Businessmap's import tool, filled in by hand or from another
tool, imports the same way.

### How to import many boards at once

1. On the import page, under **Import many boards**, choose several `.xlsx`
   files, or one `.zip` that holds them. Each file becomes its own board,
   imported without member mapping (members can be mapped later).
2. Businessmap files are imported through the generalized importer, so there
   is also a checkbox **One board per project**. It makes each swimlane the
   import would create its own board, named after that swimlane. For
   Businessmap the swimlanes are the **Lane** values, or the **Workflow name**
   of cards that have no Lane, so each lane (or workflow) becomes its own
   board. Cards with neither go to a board named **Default**.
3. Parent cards and dependencies between cards that end up on different boards
   are reported in the loss report rather than kept.

From a script:

```bash
python3 api.py importboardsfrom businessmap FILE_OR_DIR ...
```

It takes files, directories of files, or `.zip` files.

### How to export

1. In WeKan, open the board, then **Board Settings → Export**. Choose which
   fields to include, then click **Businessmap (Kanbanize)**. The board
   downloads as an `.xlsx` file. This format is offered for a whole board only.
2. In Businessmap, open the board to import into, open the **Board Sidebar**
   on the right of the board and select the **Import** icon.
3. Click **Browse**, choose the file and follow the import tool's steps; see
   Businessmap's article
   [How to Access the Import Tool and Format Your File](https://knowledgebase.businessmap.io/hc/en-us/articles/360010794520-How-to-Access-the-Import-Tool-and-Format-Your-File-for-Successful-Import).

Businessmap creates or updates at most **100 cards** in one import, so a
larger board is imported there in parts.

### How to export all boards at once

1. In WeKan, go to **All Boards**, open the sidebar and choose **Export all
   boards**, then **Businessmap (Kanbanize)**. This downloads one `.zip` with
   one file per board you can export: boards you are a member of, that are not
   archived and are not templates.
2. To export only some boards, choose **Multi-Selection** in the All Boards
   sidebar, select the boards, then **Export**.

From a script:

```bash
python3 api.py exportallboards businessmap boards.zip
```

### REST API

```bash
python3 api.py importboardfrom businessmap cards.xlsx          # POST /api/boards/import/businessmap
python3 api.py importboardsfrom businessmap a.xlsx b.xlsx
python3 api.py exportboardformat BOARDID businessmap cards.xlsx
python3 api.py exportallboards businessmap boards.zip
```

- `POST /api/boards/import/businessmap` imports one file.
- `GET /api/boards/:boardId/export/businessmap?authToken=…` exports one board.
- `GET /api/export-all-boards/businessmap?authToken=…` exports all boards you
  can export; add `&boardIds=ID1,ID2` to export only those boards.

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
[models/lib/businessmapFormat.js](../../../../../../models/lib/businessmapFormat.js),
[server/lib/businessmapWorkbook.js](../../../../../../server/lib/businessmapWorkbook.js).

The tests that pin it:
[tests/businessmapFormat.test.cjs](../../../../../../tests/businessmapFormat.test.cjs),
[tests/playwright/specs/import-export-format-audit.e2e.js](../../../../../../tests/playwright/specs/import-export-format-audit.e2e.js).

The details of the format, what is kept and how it is tested are below.

### Format details

WeKan reads the Excel file of Businessmap's
[import tool](https://knowledgebase.businessmap.io/hc/en-us/articles/360010794520-How-to-Access-the-Import-Tool-and-Format-Your-File-for-Successful-Import)
and of its
[Advanced Search export](https://knowledgebase.businessmap.io/hc/en-us/articles/115003163029-How-to-Export-Data-from-Businessmap).
The export has the columns the user picked, plus `Links` and `Subtasks` tabs
when those were chosen.

- **Columns** are matched by their documented English names, in any order,
  without regard to case. Businessmap localizes them to the account language,
  so a file from an account in another language needs its headers renamed to
  English. A workbook with no Title, Card ID or Custom Card ID header is
  refused with that explanation.
- **Where the cards are.** The cards are read from the first sheet that has
  such a header in its first 20 rows. Rows above the header are skipped and
  reported.
- **.xlsx only.** An old `.xls` file is refused with a request to save it as
  `.xlsx`.
- **Tags** are comma-separated when a comma is present, otherwise
  space-separated.
- **Deadline** is read as `MM/DD/YYYY`, `DD-MM-YYYY` or `YYYY-MM-DD`, between
  1970 and 2037. The `MM/DD/YY` of the knowledge base's own example table
  (`10/28/21`) is read as 20YY. Created at, Start Date and End Date take the
  same forms without the year range. Excel date cells keep their time.
- **Links** look like `Parents: 1234; Children: 5678, 8765`, with the link
  types Parents, Children, Relatives, Predecessors and Successors. A relation
  written on both cards is kept once.
- **Board title.** The Board name column; else the sheet's name unless it is
  generic (`Sheet1`, `Export`, `Search results`); else *Imported Businessmap
  board*.

The export writes the documented import columns on the first sheet, with the
header in row 1:

- always Title, Description, Column, Lane, Owner, Co-Owners, Tags, Deadline
  and Color; Card ID, Custom Card ID, Workflow name, Priority, Size, Type,
  Start Date, End Date, Planned Start, Planned End, Track and Parent only when
  some card has a value. Other custom fields follow by name;
- dates as ISO dates (`YYYY-MM-DD`);
- **Card ID** and **Parent** only from the Card ID that an import from
  Businessmap kept. A Card ID updates that existing Businessmap card, which is
  the round trip Businessmap recommends; WeKan's own ids are not Businessmap
  ids;
- Priority synonyms mapped to low, average, high or critical (for example
  medium and normal become average, urgent and blocker become critical);
- WeKan palette colors as hex;
- the Default swimlane as an empty Lane;
- comments as repeated **Comment** columns, written as `author: text`;
- a single tag that contains a space with a trailing comma, so Businessmap
  does not split it.

Checklists have no column. Businessmap imports at most 100 cards per run, so
a larger board is imported there in parts.

### What is kept

| Businessmap | WeKan |
| --- | --- |
| Title | Card title (a blank Title with a Card ID becomes `Card <id>`) |
| Description | Card description |
| Column / Column name | List (**No column** when empty) |
| Lane / Lane name | Swimlane |
| Workflow name | Custom field Workflow name, and the swimlane when there is no Lane |
| Board name | Board title |
| Owner, Co-Owners | Owner, then assignees |
| Color (hex, `#067DB7`) | Card color |
| Tags | Labels |
| Deadline | Due date |
| Created at / Creation Date | Created date |
| Start Date, End Date | Start date, end date |
| Archived at / Archivation date | Archived card |
| Comment columns | Comments |
| Card ID | The card's reference, and custom field Card ID |
| Custom Card ID | Custom field (and the reference when there is no Card ID) |
| Parent, Links Parents and Children | Parent card (subtasks) |
| Links Predecessors, Successors | Blocking dependencies |
| Links Relatives | Related dependencies |
| Priority (low, average, high, critical), Size, Type, Planned Start, Planned End, Track | Custom fields |
| Any other column | Custom field of that name |

### What is not kept

The import reports these on the loss report, rather than dropping them
silently:

- the Template column, and Board ID (the cards go into one new board);
- other sheets, such as the `Links` and `Subtasks` tabs (the Links and Parent
  columns of the card sheet are read);
- rows above the header;
- rows without a Title or Card ID, and a blank Title (named `Card <id>`);
- a further parent (a WeKan card has one parent), children that are not in
  the import or already have another parent, and unknown link types;
- dates, deadlines, colors and sizes that cannot be read;
- priorities other than low, average, high or critical (kept as written);
- the archive date (the card is archived, the date is not kept).

The export does not write checklists, attachments or dependencies, and writes
Card ID and Parent only for cards that came from Businessmap.

### How it is built and tested

- `models/lib/businessmapFormat.js` reads and writes the sheets' rows.
  `server/lib/businessmapWorkbook.js` opens and writes the workbook.
- The parser is registered as `businessmap` in
  `models/lib/externalParsers.js`, and the formatter in
  `models/lib/externalExportFormatters.js`.
- `tests/businessmapFormat.test.cjs` is the unit test, for both directions.
- The Playwright case is in
  `tests/playwright/specs/import-export-format-audit.e2e.js`: *Businessmap: a
  workbook imports with its column, lane, deadline, priority, comment and
  parent*.

## Commits

 - [Monday.com, Businessmap and Wrike workbooks are streamed a page at a time too](https://github.com/wekan/wekan/commit/db9c06dc5eb5d5ff76867431f969da67eb3b0676)
 - [Defer ZIP and Excel initialization until first use](https://github.com/wekan/wekan/commit/3df146c164158d65901d0d29ba123282671d6080)
 - [Excel-based tool exports work again, and All Boards offers Export all boards in its bar](https://github.com/wekan/wekan/commit/8834cecea9c3db559ccc92da19bf7a0c20196ed4)
 - [Read every import source through one path and one file chooser, from one description of the sources](https://github.com/wekan/wekan/commit/c80a656901103bfd29b41843c7e255b4ed3bfa17)
 - [Import and export many boards at once for every format, and document each format in its own directory](https://github.com/wekan/wekan/commit/7858d84e127c2c6cd92134166352b9a4245d4ec2)
 - [Import and export boards as Businessmap (Kanbanize) Excel workbooks](https://github.com/wekan/wekan/commit/edb808e266ee214f91a1330535a8749a79001063)


## API import and List Sync

Choose **Businessmap (API)** in the Import menu. In the List Sync settings,
choose **Businessmap**. Enter the HTTPS address of your Businessmap account
on kanbanize.com and an API key, then choose a board accessible to the key.

After importing a fetched board, Board Settings and List Sync suggest the
site, board and columns. Check the IDs beside duplicate column names.
Editing the fetched JSON before import discards these suggestions.
For linked imports, Sync can match comments and complete subtask lists
by their Businessmap IDs, including after a rename.

Import reads active and archived cards and uses the board structure to
place them in lists and swimlanes. Archived cards stay archived and use
their last lane and column when those are still available. If the API key
cannot read archived cards, the import reports that and continues with
active cards. It carries titles, plain-text descriptions, deadlines,
creation times, tag names and colors, and completion from the Done and Ready to Archive sections.
List Sync mirrors the selected title, description, deadline and completion
fields by stable card ID. Select **Labels** to mirror tags. If a tag detail
is unavailable, Sync keeps the card's previous labels. Missing source cards
stay in WeKan.

Import keeps the source card order within each column and swimlane, along
with card colors and blocked status. Select **Custom Fields** to bring over
the Businessmap card ID, custom card ID, workflow, size and priority.
Businessmap workbook export writes those values to its matching columns.
A new board also keeps the
source description when **Description** is selected.

Select **People** in API import to map card owners through the member
picker. In List Sync, select **Members** to match owners to existing
board members with a verified WeKan email. A missing owner or unavailable
email leaves the previous assignment in place. An explicit unassignment
removes the previously synced member and preserves manual members.

Select **Checklists** to import Businessmap subtasks into a card's
**Subtasks** checklist. WeKan keeps their order, titles, completion and
due dates. Select **People** as well to map subtask owners. In a scoped
import, assignees must be active members of the destination board.
Select **Attachments** and **Description** to append links to Businessmap-hosted
subtask files. Open the links with a Businessmap account that can access
the files. Copying file contents still needs support.

Select **Checklists** in List Sync to mirror subtask titles, order,
completion and due dates by Businessmap subtask ID. Sync keeps local
edits and leaves the checklist as it was if the subtask response is
incomplete. It removes unchanged synced items when they disappear from
a complete source response.

Select **Subtasks** to import or sync parent card links within the selected
board. Select **Dependencies** for predecessor, successor and relative
links. Sync matches linked cards by Businessmap card ID and preserves local
links when the source response is missing or incomplete.

Select **Comments** to import or mirror plain comments. Sync keeps local
comments and uses Businessmap comment IDs to apply source edits and
removals. An inaccessible or incomplete comment response leaves existing
comments in place. Each run reads at most 900 card comment lists and
20,000 comments. The coverage report flags unread lists.

See the [Businessmap v2 API specification](https://demo.kanbanize.com/openapi/json).
