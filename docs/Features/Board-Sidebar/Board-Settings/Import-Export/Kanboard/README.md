# Kanboard

## What it is

WeKan imports boards from [Kanboard](https://kanboard.org/) and exports a board
in the same Kanboard JSON shape, so a board round-trips through it.

Kanboard has no single-file export of a project. The import reads an object that
is assembled from Kanboard's JSON-RPC API, or written by hand:
`{ board, columns, swimlanes, categories, tasks }`. Columns become lists,
swimlanes stay swimlanes and tasks become cards.

## Read more

- [Wikipedia: Kanboard, the kanban project management software](https://en.wikipedia.org/wiki/Kanboard)
- [Kanboard API](https://docs.kanboard.org/v1/api/): the JSON-RPC procedures
  the import shape is built from
- [API authentication](https://docs.kanboard.org/v1/api/authentication/): the
  endpoint, user name and token
- [Task procedures](https://docs.kanboard.org/v1/api/task_procedures/):
  `getAllTasks` and `createTask`
- [Internal task link procedures](https://docs.kanboard.org/v1/api/internal_task_link_procedures/):
  `createTaskLink`, `getTaskLinkById` and `getAllTaskLinks`
- Kanboard's source: the built-in link types in `app/Schema/Sql/mysql.sql`
  (the `links` table), and
  [`app/Model/TaskLinkModel.php`](https://github.com/kanboard/kanboard/blob/main/app/Model/TaskLinkModel.php),
  which stores each link from both tasks and lists the other task as
  `task_id`

See also: [format coverage](../Format-Coverage.md),
[all formats](../External-Tools.md),
[CSV/TSV import](../CSV/README.md), [Excel import](../Excel/Excel-and-VBA.md),
[Trello](../Trello/README.md), [Jira](../Jira/README.md).

## How to use it

Each task has its own steps below: importing one board, importing many
boards at once, exporting one board, exporting all boards at once, and the
same from a script through the REST API.

### Import and Sync from the API

Select **Kanboard** in WeKan's API import selector. Enter the Kanboard
installation URL, a user name, and a personal API token. With an
application API token, enter `jsonrpc` as the user name. List the
projects and choose one to fetch, or select several for a batch import.

Import and Sync automatically retry rate-limited JSON-RPC reads (HTTP 429)
up to twice. They wait for the server’s `Retry-After` delay up to two minutes,
or 61 seconds if no delay is supplied. Longer delays stop the request.
WeKan does not replay task updates.

For incoming List Sync, choose **Kanboard** in the WeKan list's Sync
settings and select the project. Sync matches active and closed tasks
by ID and can update titles, descriptions, start dates, due dates, and
completion. You can also select members, labels, comments, checklists,
spent time and custom fields. Enable write-back to send title and
description edits to Kanboard. Custom field sync updates existing values
on API-imported cards when their local field name and value still match
the last import or sync. It skips local edits, missing values, protected
fields and fields newly introduced after import.

The live importer reads tags, comments, subtasks, internal and external
links, task metadata and attachment contents separately from the task list.
It processes up to six tasks concurrently. The attachment budget is 16 MiB
per project on live import. Review the loss report for skipped files.
Use a trusted source and review plugin metadata before sharing the board.
A plugin may store private information under an ordinary field name.

### How to import

1. In Kanboard, find the API token on the settings page. The API is at
   `https://YOUR_SERVER/jsonrpc.php`, with the user name `jsonrpc` and that
   token ([authentication](https://docs.kanboard.org/v1/api/authentication/)).
2. Save the project as one JSON object. Use the results of the
   [JSON-RPC procedures](https://docs.kanboard.org/v1/api/) for the project's
   columns, swimlanes, categories and tasks (for example `getAllTasks`), and
   put each task's subtasks, comments, tags and links (`getAllSubtasks`,
   `getAllComments`, `getTaskTags`, `getAllTaskLinks`) on the task as
   `subtasks`, `comments`, `tags` and `links`. Keep each task's `id`: links
   name the other task by it. See the shape below.
3. In WeKan, go to **All Boards → Add Board → Import → Import board → Kanboard**.
4. Paste the JSON into the text box. Tick the parts to import.
5. Click **Import**. WeKan then asks you to map the task owners to WeKan users.
   Map them and click **Done**, or click **Import without mapping members (map
   later)**.
6. Read the loss report on the import page. It is also kept in **Admin Panel →
   Problems → Recovery**.

The accepted shape, with only `tasks` required:

```json
{
  "board":     { "name": "My Project" },
  "columns":   [ { "title": "Backlog" }, { "title": "Work", "task_limit": 3 }, { "title": "Done" } ],
  "swimlanes": [ { "name": "Default" } ],
  "tasks": [
    {
      "id": 1,
      "title": "Write report",
      "description": "...",
      "column_name": "Work",
      "swimlane_name": "Default",
      "date_due": "1718323200",
      "owner_username": "alice",
      "tags": ["urgent"],
      "links": [ { "id": 1, "task_id": 2, "label": "blocks" } ]
    },
    {
      "id": 2,
      "title": "Send report",
      "column_name": "Backlog",
      "links": [ { "id": 2, "task_id": 1, "label": "is blocked by" } ]
    }
  ]
}
```

If `columns` is left out, the column order comes from the tasks' `column_name`.
A task may name its column, swimlane and category by `column_id`,
`swimlane_id` and `category_id` instead; the ids are looked up in the
`columns`, `swimlanes` and `categories` arrays.

### How to import many boards at once

- For live projects, press **List**, choose projects or **Select all**, then
  press **Import many boards**. Each successful project becomes a board.
  Failed projects remain available for retry. The imported columns retain
  their project and column IDs for Sync. Enter your token again to enable Sync.
- On the import page, under **Import many boards**, choose several Kanboard JSON
  files, or one `.zip` that holds them. Each file becomes its own board,
  imported without member mapping. Members can be mapped later. Click **Import**
  to import them.
- Tick **One board per project** to make each swimlane the import would create
  its own board, named after that swimlane. For Kanboard these are the
  project's swimlanes: the `swimlanes` array, or the `swimlane_name` of the
  tasks. A parent card or a dependency between tasks that end up on different
  boards is not kept, and is listed in the loss report.
- From a script:
  `python3 api.py importboardsfrom kanboard FILE_OR_DIR ...` takes files,
  directories of files, or `.zip` files.

### How to export

1. In WeKan, open the board, then **Board Settings → Export**.
2. Under **Select what to include:**, tick the parts to export.
3. Under **JSON**, choose **Kanboard**. The board downloads as a `.json` file.
4. Kanboard has no import for this JSON. Its CSV import is for tasks in its
   own CSV layout. To create the tasks in Kanboard, send them through its API,
   for example with [`createTask`](https://docs.kanboard.org/v1/api/task_procedures/),
   matching column names to destination IDs and converting dates to the
   format configured in Kanboard (for example `2029-01-03 10:00`).
   Create the links with
   [`createTaskLink`](https://docs.kanboard.org/v1/api/internal_task_link_procedures/)
   (`task_id`, `opposite_task_id`, `link_id`), using the ids `createTask`
   returned in place of the file's task ids. Kanboard creates the opposite
   row itself, so create only one of the two rows of each link. The file is
   also what WeKan's own Kanboard import reads.

### How to export all boards at once

1. **All Boards → sidebar → Export all boards**, then choose **Kanboard**.
   This downloads one `.zip` with one Kanboard file per board you can
   export: boards you are a member of, that are not archived and are not
   templates. A board you may not export is left out and named in
   `skipped.txt` in the `.zip`.
2. To export only some boards, use **Multi-Selection** in the All Boards
   sidebar, select the boards, then **Export**.

From a script: `python3 api.py exportallboards kanboard boards.zip`.

### REST API

```bash
python3 api.py importboardfrom kanboard board.json            # POST /api/boards/import/kanboard
python3 api.py importboardsfrom kanboard a.json b.json dir/   # one board per file
python3 api.py exportboardformat BOARDID kanboard board.json  # GET /api/boards/BOARDID/export/kanboard?authToken=TOKEN
python3 api.py exportallboards kanboard boards.zip            # GET /api/export-all-boards/kanboard?authToken=TOKEN
```

`GET /api/export-all-boards/kanboard?authToken=TOKEN&boardIds=ID1,ID2` exports
only the boards listed.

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

The tests that pin it:
[tests/externalExportRoundTrip.test.cjs](../../../../../../tests/externalExportRoundTrip.test.cjs),
[tests/importedTaskPlan.test.cjs](../../../../../../tests/importedTaskPlan.test.cjs),
[tests/kanboardImport.test.cjs](../../../../../../tests/kanboardImport.test.cjs),
[tests/kanboardJiraCreator.import.test.cjs](../../../../../../tests/kanboardJiraCreator.import.test.cjs),
[tests/kanboardLinksGithubComments.test.cjs](../../../../../../tests/kanboardLinksGithubComments.test.cjs),
[tests/playwright/specs/external-export-extras.e2e.js](../../../../../../tests/playwright/specs/external-export-extras.e2e.js),
[tests/playwright/specs/import-export-format-audit.e2e.js](../../../../../../tests/playwright/specs/import-export-format-audit.e2e.js).

The details of the format, what is kept and how it is tested are below.

### Format details

From the [format coverage](../Format-Coverage.md) audit:

- **Current authoritative shape:** Kanboard's
  [JSON-RPC API](https://docs.kanboard.org/v1/api/) and current project
  export.
- **Required import coverage:** project, columns, swimlanes, tasks,
  order/color/category, assignee/creator, dates/time estimates, subtasks,
  links, comments, tags, metadata and files.
- Kanboard is one of the external adapters that map the listed fields that have
  a WeKan equivalent: comments are posted by the mapped user, otherwise by the
  importer with the source author's name leading the text; subtasks become a
  checklist; task links become parent cards and dependencies; start, end and
  creation dates, archive state, colors and source order are kept. Creation
  dates survive the schema's `createdAt` autoValue through
  `writeImportedEntity`. What has no equivalent is listed in the loss report:
  files without embedded contents, a repeat other
  than every 1 day, 7 days or 1 month, and task links WeKan cannot keep (see
  below).

What the current code does (`parseKanboard` in
`models/lib/externalParsers.js`, `models/kanboardCreator.js`):

- Each task's subtasks become one checklist named **Subtasks**. A subtask with
  status `2` is a finished item.
- A task's category and its priority (as `priority:N`, when above 0) are added
  to its tags.
- A column's `task_limit` above 0 becomes the list's WIP limit.
- Dates may be Unix seconds (as Kanboard sends them) or ISO 8601. `"0"` means
  no date.
- `is_active` `0` makes the card archived.
- `color_id` is mapped to a WeKan card color (for example `grey` to gray,
  `dark_grey` to black, `teal` to paleturquoise).
- A task `url` is added at the end of the description as `Source: <url>`.
- Task links become parent cards and dependencies between the imported cards.
  A link row is read as `getAllTaskLinks` returns it (`task_id` is the OTHER
  task, `label` the link type), as `getTaskLinkById` returns it (`task_id`
  this task, `opposite_task_id` the other, `link_id` the type), or grouped
  by label as `{ "blocks": [ { "task_id": 2 } ] }`. The other task is found by
  the tasks' `id`. Kanboard keeps every link twice, once from each task with
  the opposite label; the two rows become one parent link or one dependency.

  | Kanboard link (`link_id`) | WeKan |
  | --- | --- |
  | is a child of (6) | This card's parent is the other card |
  | is a parent of (7) | The other card's parent is this card |
  | blocks (2) / is blocked by (3) | Dependency **blocks** / **is blocked by** |
  | duplicates (4) / is duplicated by (5) | Dependency **duplicates** / **is duplicated by** |
  | fixes (10) / is fixed by (11) | Dependency **fixes** / **is fixed by** |
  | relates to (1) | Dependency **related to** |
  | targets milestone (8) / is a milestone of (9) | Dependency **related to**, and reported |

- Plugin values exposed by `getTaskMetadata` become text fields named
  `Kanboard metadata: <key>`. This includes MetaMagik task values. The
  shared planner allows 50 fields, names up to 100 characters and text up
  to 10,000 characters. Empty values, names suggesting credentials and
  oversized metadata are reported as losses. Plugin configuration, custom
  tables, project and user metadata and private plugin procedures are
  outside this mapping.

### What is kept

| Kanboard | WeKan |
| --- | --- |
| `board.name` (or `name`) | Board title |
| `board.description` | Board description |
| Column (`title`, `task_limit`, `description`) | List, WIP limit and list policy (first 2,000 characters) |
| Task metadata | Named text custom fields |
| Task files with embedded contents | Card attachments |
| Swimlane | Swimlane |
| Task `title`, `description` | Card title, description |
| `column_name` / `column_id` | The card's list |
| `swimlane_name` / `swimlane_id` | The card's swimlane |
| `date_due`, `date_started`, `date_completed`, `date_creation` | Due, start, end and creation dates |
| `owner_username` (or `assignee_username`, `owner_id`, `owner_name`) | Card member, when mapped |
| `creator_username` (or `creator_name`) | Requested by |
| `tags`, category, `priority` | Board labels |
| `color_id` | Card color, written back on export |
| `time_spent` | Spent time (hours) |
| `time_estimated` | Custom field **Time estimate (hours)** |
| `score`, `reference` | Custom fields **Score** and **Reference** |
| `recurrence_status`, `recurrence_factor`, `recurrence_timeframe`: every 1 day, 7 days or 1 month | The card repeats daily, weekly or monthly |
| `external_links` (`url`, `title`) | A line each at the end of the description |
| `is_active` `0` | Archived card |
| `subtasks` (`title`, `status`) | Checklist **Subtasks** |
| `links` "is a child of" / "is a parent of" | The card's parent card |
| `links` blocks, duplicates, fixes, relates to, milestone | Card dependencies |
| `comments` (`comment`, `username`, `date_creation`) | Comments |
| Task order in the file | Card order |

The export writes `board.name`, the lists as `columns`, the swimlanes, and for
each card: an `id` (1, 2, 3 ... in card order), `title`, `description`,
`column_name`, `swimlane_name`, `date_due`, `date_started`, `date_completed`,
`date_creation`, `owner_username`, `creator_username`, the labels as `tags`,
every checklist item as a `subtasks` entry (status `2` when finished, `0`
otherwise), the comments, `time_spent`, a repeating open card's
`recurrence_status`, `recurrence_factor` and `recurrence_timeframe`, the
custom fields **Time estimate (hours)**, **Score** and **Reference** as
`time_estimated`, `score` and `reference`, and the card's parent and dependencies as `links`
in the `getAllTaskLinks` shape (`{ "id", "task_id", "label" }`, `task_id`
being the other task). Like Kanboard, each link is written from both tasks,
the second time with the opposite label, and the import folds the two back
into one. The parent is written when **Subtasks** is selected, dependencies
when **Dependencies** is.

### What is not kept

The import reports these on the loss report:

- `files` entries without embedded contents, including skipped downloads;
- a repeat other than every 1 day, 7 days or 1 month (the task is imported
  once);
- task links to a task that is not in the file;
- task links whose label is not one of Kanboard's built-in link types
  (a link type added in Kanboard's settings);
- a second "is a child of" link of one task (a WeKan card has one parent);
- a second link between the same two tasks, seen from the same task (a card
  keeps one dependency per other card);
- milestone links ("targets milestone", "is a milestone of"), which are kept
  as **related to**;
- duplicate task `id`s and parent links that would form a cycle, as for every
  source that goes through the shared importer.

Owners who are not mapped do not become card members. Tag colors are not
read: labels are created black.

Single-board and bulk downloads include closed tasks, hard WIP limits,
card colors, category names, priority labels, mapped custom fields and
task metadata. Selected attachments are embedded as `wekanAttachments`.
Archived swimlanes, additional assignees and links to cards outside the
export are omitted. Multiple checklists become one subtask list.
Kanboard Board and List correspond to WeKan Swimlanes and Table.
See also [Overview](../../../../Board-Header/Board-Views/Overview.md).

### How it is built and tested

Run the following with Docker available. For the browser test, use a
local test server with `API_IMPORT_ALLOWED_PRIVATE_HOSTS=127.0.0.1` and
`LIST_SYNC_ALLOWED_PRIVATE_HOSTS=127.0.0.1`. Optionally set
`KANBOARD_METAMAGIK_DIR` to an absolute path to the unpacked MetaMagik
plugin directory to exercise its form model inside the temporary container.

```sh
KANBOARD_DOCKER_TEST=1 node --test tests/kanboardDocker.test.cjs
KANBOARD_DOCKER_TEST=1 bash build.sh --playwright-spec kanboard-docker chromium
```

- `models/lib/externalParsers.js` (`parseKanboard`) reads the file.
  `models/kanboardCreator.js` creates the board; it is the shared creator of
  every source that goes through `EXTERNAL_PARSERS`.
  `models/lib/importedTaskPlan.js` decides what each task becomes.
- `models/lib/externalExportFormatters.js` (`kanboard`) writes the export, from
  what `models/lib/externalExporters.js` collects.
- The owners to map come from the server's parser, through the people step every
  generalized import source shares (`client/components/import/import.js`).
- Unit tests: `tests/kanboardImport.test.cjs`,
  `tests/kanboardLinksGithubComments.test.cjs` (task links: every link type,
  the two rows of one link, missing and unknown links, export round trip),
  `tests/kanboardJiraCreator.import.test.cjs`,
  `tests/importedTaskPlan.test.cjs` and
  `tests/externalExportRoundTrip.test.cjs`. The fixture is
  `tests/fixtures/import-formats/kanboard.json`.
- Playwright: `tests/playwright/specs/import-export-format-audit.e2e.js`
  (importing the fixture through the page, refusing malformed JSON, and task
  links becoming a parent card and a dependency) and
  `tests/playwright/specs/external-export-extras.e2e.js` (the export carries
  comments and checklists, and the selection removes them).

## Commits

 - [Every export is held to what its own import reads back: Asana time tracking, Deck's done tick, Kanboard colors](https://github.com/wekan/wekan/commit/1a02de4b5b398018bbe2076d98cba10b01639e5a)
 - [Kanboard keeps its task recurrence, estimate, score, reference and external links, both ways](https://github.com/wekan/wekan/commit/28891103f6bec2d51e1dd1531103235d95a1a70c)
 - [Board View / Version Control, issue files and synced issue details](https://github.com/wekan/wekan/commit/326d9bbf619ed811e9db92896a67f0ea6fa60b24)
 - [Import Kanboard task links as parent cards and dependencies, and GitHub comments as card comments](https://github.com/wekan/wekan/commit/594867bab71e249f559eb6590286027d4be38d07)
 - [Import Kanboard subtasks, comments, categories, colors and dates](https://github.com/wekan/wekan/commit/ba4157ec188e1900000e2b8a5f8984c14e1ae7e5)
 - [Add regression tests for CSV, Kanboard and Jira import parsing](https://github.com/wekan/wekan/commit/baec475febba98a6fff15e342d8830d2bc0d0009)
 - [Fix Sandstorm export board from web. - Fix Error when logging in to Wekan REST API when using Sandstorm Wekan.   ](https://github.com/wekan/wekan/commit/32f896f19d31f92b5c2e540d0960d00fbf1bf9c3)
