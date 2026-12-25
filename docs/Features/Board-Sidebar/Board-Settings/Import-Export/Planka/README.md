# Planka

## What it is

WeKan imports a board from [Planka](https://github.com/plankanban/planka),
the self-hosted kanban app, by reading it from Planka's REST API. Planka v1
and v2 are both read. Lists become lists and cards keep their description,
due date, labels, members, task lists, comments and attachments.

## Which fields transfer?

Use **Import** for a first copy or to fill gaps. Use **List Sync** for ongoing
changes to selected fields. Write-back is optional and applies to linked cards.
The last column describes what Planka 2.3.1 reads from WeKan's **Trello JSON**
export. WeKan has no native Planka export.

| Data | Import into WeKan | Sync from Planka | Write back to Planka | Via Trello JSON into Planka |
| --- | --- | --- | --- | --- |
| Board and project | Board title, project name and description in board description, card counter setting when supplied | No | No | Choose the destination project and board name |
| Project background | Selected image copied to board storage | No | No | No |
| Lists and order | Active and closed lists in source order | Cards can move between mapped lists | No | Open lists and positions |
| Cards | Titles, descriptions, order, creation dates, archived cards | Titles and descriptions on synced cards | Titles and descriptions on linked cards | Titles, descriptions, positions and archive state |
| Due dates | Date and completion flag | Both | Both | Both when a due date exists |
| People | Map creators, card members, task assignees and comment authors | Card members matched by email | No | No account or assignment mapping |
| Subscriptions | Importing user's board and card watches on creation | No | No | No |
| Labels | Board labels, including unused labels, colors and card assignments | Card labels | Attach or detach existing labels | Labels and assignments with approximate colors |
| Task lists and tasks | Names, order, completion, empty lists and same-board task links | Checklists and completion | Create, edit and delete supported v2 lists and tasks | Names, positions and completion |
| Comments | Text, mapped author and timestamp | Comments | Send comments and update or delete comments previously sent by WeKan | Text with author and date appended by Planka |
| Activity history | Supported card creation, moves, membership and task completion events | No | No | No |
| Stopwatch | Recorded seconds converted to hours, rounded to two decimals | Spent time | Spent time | No |
| Custom fields | Nonempty v2 text values, prefixed with group for duplicate names | No | No | No |
| Files, covers and links | Local files, card covers and URL text files | No | No | No |

## Read more

- [Wikipedia: kanban boards](https://en.wikipedia.org/wiki/Kanban_board)
- [Planka](https://github.com/plankanban/planka): the app
- [server/config/routes.js](https://github.com/plankanban/planka/blob/master/server/config/routes.js):
  the REST routes
- [boards/show.js](https://github.com/plankanban/planka/blob/master/server/api/controllers/boards/show.js):
  what a board answer includes
- [the models](https://github.com/plankanban/planka/tree/master/server/api/models):
  `List.js` (list types), `Card.js`, `Label.js` (label colors), `TaskList.js`,
  `Task.js`, `Comment.js`
- [styles.module.scss](https://github.com/plankanban/planka/blob/master/client/src/styles.module.scss):
  the colors Planka draws its labels with

See also: [format coverage](../Format-Coverage.md),
[all formats](../External-Tools.md).

## How to use it

Each task has its own steps below: importing one board, importing many
boards at once, exporting one board, exporting all boards at once, and the
same from a script through the REST API.

### How to import

1. In WeKan, go to **All Boards → Add Board → Import → Import board → Planka**.
2. Type the Planka address (for example `https://planka.example.com`), your
   Planka username (or e-mail address) and password. Fetch clears the password
   field. When files are selected, the import page keeps the login in memory
   for the unchanged board until you import it. WeKan does not save it.
3. Press **List**. WeKan logs in to Planka and lists every board you can see,
   as "Project / Board".
4. Check one board and press **Fetch**. WeKan reads the board, every card's
   comments, and logs out of Planka again.
5. Continue the import as usual: map the members, then **Import**.
6. Read the loss report on the import page. It is also kept in **Admin Panel →
   Problems → Recovery**.

For several boards, check the boards, choose
[how to match people](../README.md#people-in-batch-imports) and press
**Import many boards**. The default creates numbered inactive users. If
Planka and WeKan share usernames, choose **Map to existing user** to reuse
active accounts. The same guide explains how to combine numbered accounts
from earlier imports.

The WeKan server makes the requests, so it must be able to reach the Planka
address. A Planka on the server's own network (a private address) is refused
unless the WeKan administrator allows its host in
`API_IMPORT_ALLOWED_PRIVATE_HOSTS`. For example, if
`https://planka.example.org` resolves to a private reverse proxy, set
`API_IMPORT_ALLOWED_PRIVATE_HOSTS=planka.example.org` in the WeKan service
environment and recreate the container. Use only trusted hostnames, without
a scheme, port or path. The exception applies to all API imports on that host.
A refused private address leaves the importing account active. If an earlier
attempt disabled it, an administrator must reactivate it in **People**.

Complete any first-login terms prompt in Planka before importing. The importer
cannot answer a terms prompt or a two-factor challenge.

### Attachments and repeat imports

Leave **Attachments** selected. WeKan downloads files from the Planka server
into its configured attachment storage, keeps cover images and saves each link
as a text file containing the URL. It never visits the link. A pasted or edited
JSON document has no login for downloading private files.

WeKan uses the attachment Planka marked as the cover, even when several
images have the same filename. Repeat the import with **Attachments**
selected to restore a missing cover from an already downloaded file.
An existing local cover stays in place.

To retry a failed file or backfill an earlier API import, fetch the same board
from the same Planka address using the original WeKan account. If you still
administer the active board, WeKan reuses it. It matches cards and files by
source ID, so two files with the same name stay separate. It adds missing
lists, cards, comments, checklist items and attachments and fills empty card
fields. It keeps local titles, existing values and card positions. It does
not propagate deletions. If several completed imports match, WeKan stops
to avoid choosing the wrong board.

This applies to single and batch board imports with saved source IDs. Pasted
JSON, scoped imports into a list or card, and Sandstorm board replacement
follow their own import flows.

### Pause, retry or cancel an import

Keep the import page open. During a Planka API import the progress panel
shows the current card, file and byte count when available. If a connection
times out or drops, WeKan retries the interrupted request after 2, 5 and 10
seconds. The panel shows the attempt and a countdown. After three unsuccessful
retries, the import pauses for your decision.

- **Pause** stops the transfer and keeps the partial file. A database write
  already in progress may finish.
- **Resume** continues with the remaining records and bytes.
- **Try again** skips the countdown or restarts retries after a pause.
- **Cancel** stops the import and discards the unfinished file. Completed
  records stay in WeKan. To finish a cancelled board import, fetch and
  import the same Planka board again with the same WeKan account.

WeKan requests the remaining bytes with an HTTP range. If the server sends
the whole file again, WeKan checks the prefix against the bytes already
written before appending the rest. A changed prefix or invalid range fails
that file. Completed files are left alone. In a Docker test Planka 2.3.1
returned the entire file with HTTP 200 after an interruption. This can
repeat network traffic even though WeKan only appends missing bytes.

Pause and byte-level resume apply to a live import. A pause expires after
30 minutes. A server restart loses the live transfer. Repeating an import
into an individual list or card can create duplicates, so use **Resume**
for a paused scoped import.

### Large files and background images

WeKan streams each file directly from the configured Planka server to storage.
The browser handles metadata. File bytes do not count toward the 32 MiB API
response limit. There is no fixed Planka file size cap or total transfer
deadline. The connection can time out after two minutes without progress.
WeKan checks the downloaded length against the source size when available.
An incomplete file can be retried by importing again.

Check **Admin Panel → Attachments → Limits** or
`ATTACHMENTS_UPLOAD_MAX_SIZE`. Zero means unlimited. Allow enough space
for the local file and check any limits on the storage backend or proxy.
Rejected downloads appear in the loss report.

With **Attachments** selected, each imported board receives a local copy of
its project's selected background image. WeKan keeps an existing WeKan
background on repeat import. Gradients and unselected project images are
skipped.

### How to import many boards at once

Press **List**, check the boards you want or use **Select all**, then press
**Import many boards**. Each source board has its own WeKan board.
To retry one board, check only that board and press **Import many boards**.
A repeat import uses the matching board as described above.

WeKan indexes PDF text separately, one file at a time. If a PDF exceeds
the indexing time or memory limit, its text may be missing from search.
The original file remains available on the card.

WeKan signs in once for the batch and signs out at the end. Import and Sync
retry throttled logins and reads up to twice. They follow `Retry-After` delays
of up to two minutes and otherwise wait 61 seconds when no delay is supplied.
Longer delays stop the request. WeKan never retries a write automatically
because of a rate limit.

### How to sync

Open **Sync** on the WeKan list, choose **Planka**, enter the server address,
username and password, and select the board or list. A board ID reads the
board. A board ID followed by a slash and list ID limits the source to that
list. Review the field selection before enabling write-back. Importing alone
does not enable write-back or save the Planka password for Sync.

Sync uses source IDs to match cards. It checks the source again before
writing changes. A conflicting remote edit can prevent a write. Task links,
task assignees and attachments are outside checklist Sync. To copy a new
file or restore a missing cover, repeat the board import.

### How to export

Choose **Board Settings → Export → JSON → Trello** in WeKan, then
**Import from Trello** in Planka. Include comment authors if exporting
comments. Planka 2.3.1 expects author details for each comment. It archives
cards whose list is closed or missing. Check the last column above before
using this route, especially if you need attachments or custom fields.

### How to export all boards at once

Choose **Export all boards** and select **Trello**. Extract the ZIP, then use
**Import from Trello** in Planka for each JSON file. Only data represented
in Trello JSON can make this round trip.

### REST API

The import page's **List** and **Fetch** are Meteor methods on the WeKan
server (`server/apiImport.js`). The fetched JSON can also be imported without
the page, by posting it to WeKan's import route:

```bash
python3 api.py importboardfrom planka planka.json      # POST /api/boards/import/planka
```

- `POST /api/boards/import/planka` with the fetched JSON as `board`.

## How the numbers are calculated

The limits and conversions of this format, from its own code:

- Comments are read for at most 5,000 cards; the rest are counted as skipped.
  (`MAX_COMMENT_CARDS` in
  [models/lib/apiImport/planka.js](../../../../../../models/lib/apiImport/planka.js#L16))
- At most 100 pages of comments are read for one card. (`MAX_COMMENT_PAGES` in
  [models/lib/apiImport/planka.js](../../../../../../models/lib/apiImport/planka.js#L17))
- Comments are fetched 50 per request; a shorter page is the last. (`PAGE` in
  [models/lib/apiImport/planka.js](../../../../../../models/lib/apiImport/planka.js#L18))
- At most 20,000 cards. More stops the import with an error. (`MAX_PLANKA_CARDS`
  in
  [models/lib/plankaApiFormat.js](../../../../../../models/lib/plankaApiFormat.js#L20))
- The id of what to import (a project or a board of the service) is at most 200
  characters; a longer one is refused. (`MAX_ID_LENGTH` in
  [server/apiImport.js](../../../../../../server/apiImport.js#L23))

The numbers every import has, this one included:

- **For noninteractive imports without streamed files**, the time limit is `WEKAN_IMPORT_TIMEOUT_MS` (default 120,000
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
- **Reading API metadata**: each request may take 30 seconds and
  answer at most 32 MB, with no redirects followed
  ([server/lib/apiImportRequest.js](../../../../../../server/lib/apiImportRequest.js));
  each text field read is cut to 4,096 characters
  ([models/lib/apiImportServices.js](../../../../../../models/lib/apiImportServices.js)).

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

This format's own code:
[models/lib/apiImport/planka.js](../../../../../../models/lib/apiImport/planka.js),
[models/lib/plankaApiFormat.js](../../../../../../models/lib/plankaApiFormat.js),
[releases/live-tests/planka-import.mjs](../../../../../../releases/live-tests/planka-import.mjs),
[server/apiImport.js](../../../../../../server/apiImport.js).

The tests that pin it:
[tests/plankaApiImport.test.cjs](../../../../../../tests/plankaApiImport.test.cjs).

The details of the format, what is kept and how it is tested are below.

### Format details

What is fetched (`models/lib/apiImport/planka.js`), with a Bearer token from
`POST /api/access-tokens` (`{ emailOrUsername, password }`):

- `GET /api/projects`: the projects and their boards, for the list;
- `GET /api/boards/:id`: the board as `item`, and as `included` its `users`,
  `labels`, `lists`, `cards`, `cardMemberships`, `cardLabels`, `taskLists`
  (v2), `tasks`, `attachments` and custom fields;
- `GET /api/lists/:listId/cards` for v2 archive pages omitted from the board;
- `GET /api/boards/:id/actions` for v2 history and `GET /api/projects/:id` for the selected v2 image;
- `GET /attachments/:id/download/file` with the session cookie for file bytes;
- each card's comments: Planka v2's `GET /api/cards/:cardId/comments`, or, when
  that answers 404, Planka v1's `GET /api/cards/:cardId/actions`, where a
  comment is an action of type `commentCard` with its text in `data.text`.
  Both answer 50 at a time, newest first, and are read page by page
  (`beforeId`). A v2 card whose `commentsTotal` is 0 is not asked. Comments are
  fetched for at most 5,000 cards;
- `DELETE /api/access-tokens/me` logs out at the end.

The fetched JSON can also include activities and a background path. Its core is `{ planka: <board answer>, comments: { cardId: [{ id, text,
userId, createdAt }] }, commentUsers: { userId: { username, name } } }`, and
`models/lib/plankaApiFormat.js` reads it:

- lists by `position` (a repeated name gets ` (2)`). Planka v2's list `type`:
  `active` and `closed` lists are imported as lists; the cards of the
  `archive` list are imported archived, into the list they were in
  (`prevListId`, otherwise the first list); the cards in the `trash` are not
  imported;
- cards by `position`: `name`, `description`, `dueDate`, the due date being
  done (v1 `isDueDateCompleted`, v2 `isDueCompleted`), `createdAt`, the card
  id as the source reference;
- `creatorUserId` as the card's owner and `cardMemberships` as its assignees,
  both by Planka `username`, which the members step maps to WeKan users;
- `cardLabels` as labels. Planka's label colors are names (`berry-red`,
  `lagoon-blue` …): each maps to the closest WeKan color, or keeps the hex
  Planka draws it with. A label without a name is named after its color;
- task lists (v2 `taskLists`, with each task's `taskListId`) as checklists
  with their names; Planka v1's tasks, straight on the card, as one "Tasks"
  checklist. `isCompleted` is done;
- comments with their author and date. An author who is no longer a board
  member is still named, from the users the comments answer included.

Limit: 20,000 cards. Every card goes to the swimlane Default.

### What is kept

See the [field comparison](#which-fields-transfer) for the differences between
a board import, List Sync, write-back and a Trello JSON transfer. Repeat
imports also retain existing local values and the selected board background.

### What is not kept

The import reports these on the loss report:

- cards in the Planka trash;
- files that could not be downloaded or stored;
- a custom field value of a field the export does not name;
- a due date that is not a date;
- a second list with the same name (it is imported as `<name> (2)`);
- a card whose list is not on the board;
- the comments of cards beyond the first 5,000.

WeKan skips project permissions, notification settings, other users'
subscriptions and tasks' links to cards outside the import. The history
reader requests up to 100 pages of v2 board actions. Actions without a
matching WeKan event cannot be reproduced.

### How it is built and tested

- `models/lib/apiImportServices.js` lists the service and the fields the page
  asks for; `models/lib/apiImport/planka.js` is the client and
  `server/lib/apiImportRequest.js` the request it is given on the server,
  through the SSRF guard. File and background downloads use
  `server/lib/plankaAttachment.js` and the shared streaming storage writer.
- `models/lib/plankaApiFormat.js` reads the fetched JSON into the normalized
  board, and `models/kanboardCreator.js` creates it, with label colors from
  `models/lib/importedTaskPlan.js`.
- `tests/plankaApiImport.test.cjs` is the unit test: Planka v1 and v2
  fixtures, every field of the mapping, wrong shapes refused, and the client
  with a fake Planka (login, listing, fetching with comment pages, the v2 to
  v1 fallback, an error keeping its HTTP status, and the password never in a
  URL).
- `releases/live-tests/planka-import.mjs` is the live test against a real
  Planka, run by hand from **build.sh → Tests → Live tests** with
  `WEKAN_LIVE_PLANKA_URL`, `WEKAN_LIVE_PLANKA_USERNAME` and
  `WEKAN_LIVE_PLANKA_PASSWORD`. It is read-only: it lists the boards, fetches
  and parses the first one, and writes nothing to Planka except the login
  token it creates and deletes.

## Commits

 - [Copy Planka attachments and retry missing files without duplicating cards](https://github.com/wekan/wekan/commit/a88b6c5e4f7cd697a5d03984e131a0239ad11043)
 - [Import and export Azure DevOps Boards, Microsoft Lists, Project, Outlook, Teams and OneNote](https://github.com/wekan/wekan/commit/01e88410cd7440b26c5f845d98ae058f93c16a85)
 - [Planka 2: custom fields and stopwatch time come across](https://github.com/wekan/wekan/commit/0d65eec4f2f36ba6df3b0fcf2d26aa023a02fa75)
 - [Live tests: no log line carries anything from a login (CodeQL #586)](https://github.com/wekan/wekan/commit/de95789e4568ea2424a471f2e5ceac3001f2d3f9)
 - [Import: Planka, Microsoft To Do, KanbanFlow, Basecamp, Google Tasks and Google Keep from their APIs](https://github.com/wekan/wekan/commit/46e30f01e48f2676a47c0052007f5c4ea951a923)
