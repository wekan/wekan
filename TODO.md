# TODO

What is not done yet in WeKan, with the reason it is not done. This used to be
the TODO Later block inside `# Status` of `CHANGELOG-big.md`; it lives here so
the changelog only says what changed.

- An item here is NOT done, so it thanks nobody and links no commit. Link the
  issue when there is one: `[#NNNN](https://github.com/wekan/wekan/issues/NNNN)`
  and a one-line reason.
- When an item is done, REMOVE it from this file and write its entry in the
  `# Upcoming WeKan ® release` section of `CHANGELOG-big.md`, linking the commit.
  A fixed item never stays here.
- An investigated issue that cannot be fixed or verified here is added under
  the category that says why. An emptied category is removed.

`tests/todoFile.test.cjs` checks this shape.

**Where things are** (2026-11-28). Each repository's own TODO.md has the
details; WeKan's are below.

| Repository | In progress, or not verified yet | Needs a person |
| --- | --- | --- |
| WeKan | Import, Export and Sync of OpenProject and Jira (planned) | The Firefox and WebKit stages, on a host; push the security fixes of ferretdb-test, hx, minio-metadata, trello-attachments-downloader and the caddy plugins; Dependabot off in 16 repositories; the dev-only glob 13 |
| [gitea-patches](https://github.com/wekan/gitea-patches/blob/main/TODO.md) | 90 new upstream Gitea strings not yet in Finnish | Run "Migrate all Gitea to backups" with `--dry-run` first |
| [omi](https://github.com/wekan/omi/blob/main/TODO.md) | Delete and import not yet run on a real Gitea folder or against the real GitHub; the import has no reactions, review comments, LFS, Actions or fork branches | Stop and back up Gitea before the first real write |
| [welite](https://github.com/wekan/welite/blob/main/TODO.md) | WeKan data folders: no zip archives, GridFS or object-storage downloads, avatars or cross-target builds yet; retro-browser acceptance | - |
| [weddy](https://github.com/wekan/weddy/blob/main/TODO.md) | 20 of WeKan's 174 templates in Go; attachments' Office preview and WebP thumbnails; more of WeKan's specs; Firefox and WebKit; netbsd/arm64 | Its "For the maintainer (on GitHub)" items |
| [caddy-ferretdb-plugin](https://github.com/wekan/caddy-ferretdb-plugin/blob/main/TODO.md) | The Windows SQLite URI fix, checked on Linux only | Push the otel ignore rule |
| [caddy-wekan-plugin](https://github.com/wekan/caddy-wekan-plugin/blob/main/TODO.md) | Weddy behind WeKan's newest settings; the Windows fixes, checked on Linux only | Push the otel ignore rule |
| [node-patches](https://github.com/wekan/node-patches/blob/main/TODO.md) | The clone retry, until the next Release All | - |
| [wekango](https://github.com/wekan/wekango/blob/main/TODO.md) | The Windows and macOS fixes, checked on Linux only | Confirm the mongo-tools notice review |
| [weror](https://github.com/wekan/weror/blob/main/TODO.md) | - | Decide on the demo account that takes any password |
| [wekan.fi](https://github.com/wekan/wekan.fi/blob/main/TODO.md) | - | - |
| [wekan-meteor3-html4](https://github.com/wekan/wekan-meteor3-html4/blob/main/TODO.md) | Left out for now | - |
| wena | aros-i386 without AHI audio | Rerun Release all for haiku-amd64; Release desktop's linux-armel and linux-mips64le |
| wepica | Left out: too old | - |

## For the maintainer: needs a person, not code

- Push the security fixes committed locally on 2026-11-24, which close every
  open Dependabot and CodeQL alert of the newest download once GitHub
  re-scans: ferretdb-test (93, `a3b3058`), minio-metadata (5, `1ce090d`), hx
  (47 Dependabot and 4 CodeQL, `02e5451` to `8f4699e` - htmx kept at 2.0.11, as
  4.x drops the `htmx:afterOnLoad` event the fullmoon board uses) and
  trello-attachments-downloader (6, and current upload/download-artifact,
  `9c65a9f`). hx's two htmx CodeQL alerts may come back on the new copy, as
  htmx still parses HTML and checks `javascript:` the same way: dismiss them as
  vendored code if they do. nekan has 1 high its Dependabot does not list as
  open (zod below 4.6.6, GHSA-mrhx-c7xc-m3w5).
- Dependabot is still off (403) in 16 repositories: migratemongo,
  minio-express, waxe, we, webhook, wedos, wekan-aws, wekan-gantt-gpl,
  wekan-ondra, wekan-openstore, wekan-openstore2, wekan-prometheus-exporter,
  wekan-sandstorm-meteor3, wekan-test-alpha, wekanstudio and wodello. Of those,
  we and wekan-sandstorm-meteor3 have a medium Babel advisory
  (GHSA-968p-4wvh-cqc8, @babel/helpers and @babel/runtime below 7.26.10).
- caddy-ferretdb-plugin and caddy-wekan-plugin: push the `.github/dependabot.yml`
  that ignores go.opentelemetry.io/otel/sdk/log, whose update fails on every run
  (`42c839f`, `cdab5e43`).
- wena: rerun Release all for haiku-amd64 (the Haiku VM never answered SSH);
  aros-i386 needs SDL's AHI audio driver off for i386, whose AROS toolchain has
  no AHI headers - not cloned or built here, as there is no Docker. Its
  "Release desktop" also failed (2026-10-03, not run since): linux-armel and
  linux-mips64le stopped with exit code 125 in their Docker emulation step.
- weror: decide whether the demo account `user@demo.test` may sign in with any
  password, as its tests ask; restored as tested, and a risk if weror is
  public.
- wekango: confirm the review of the new mongo-tools license notices (only
  permissive attributions changed).

## Needs a maintainer decision on the intended contract


- WeKan's dev-only `glob` 13.0.6 under `@babel/cli`, which builds the vendored
  `npm-packages/`, is in the range of GHSA-3g3m-2fjr-6pw4 (medium,
  CVE-2026-118773: 9.0.0 to 14.0.1). The bundle's own `glob` is 14.0.3, which
  is patched. `@babel/cli` 8.0.6 asks for `^13.0.0`, and the advisory names no
  patched 13 (13.0.7 is inside its range), so the fix is an override to glob
  14 - a major version over what `@babel/cli` asks for - or waiting for a
  `@babel/cli` that takes 14.

## Repositories left out, and why

- wepica: too old; its failing Dependabot runs are not fixed (decided
  2026-11-22).
- wekan-meteor3-html4: left out for now (decided 2026-11-22). Its failing
  Dependency Review needs the dependency graph turned on in its settings; its
  own TODO.md says so.
- sandstorm-io/sandstorm under `.tools/sandstorm`: somebody else's project,
  cloned for reference only.

## Need the running app to reproduce/verify

- [#6943](https://github.com/wekan/wekan/issues/6943) (from Chrome Desktop the
  reporter cannot change settings such as hiding something on the minicard,
  while Brave on a phone can. Board Settings / Card's checkboxes are drawn and
  saved the same on both, their sortables start only from a handle, and
  WeKan's Card Settings specs toggle them in desktop Chromium and pass; it
  needs the reporter's details to reproduce - which popup, whether as a board
  admin, and the browser console's error. The comment's spacing is fixed.)
- The WebKit stage cannot run in the Flatpak sandbox: MiniBrowser needs its own
  sandbox, and turning that off is not allowed there. Run it on a host.
- Firefox cannot run in the Flatpak sandbox either: Playwright's Firefox 159
  needs NSS 3.126, newer than the runtime's, and with a newer NSS supplied it
  still crashes, as its own sandbox cannot create a user namespace there -
  the same as WebKit, and turning that sandbox off is not allowed. Run the Firefox stage on a host -
  in particular the Shop, webhooks, Admin Panel addresses and accessibility
  (47) specs, which pass in Chromium.

## Feature requests: Import, Export and Sync with other programs

Asked on 2026-11-28. One Import, Export and Sync of OpenProject and Jira with
WeKan, so that all their data can be imported and shown in WeKan. What is there
already: importing a Jira or OpenProject file on Add Board / Import, exporting
a board as Jira or OpenProject JSON, and inbound List Sync from Jira and
OpenProject to a WeKan list. What is left:

- **One Import / Export / Sync in every hamburger menu** (asked 2026-11-28):
  the swimlane's, the list's, the card's and the board's menus each offer
  Import, Export and Sync with any program that can, choosing the program and
  typing its API key, token or password in the popup. What each program can
  do, and in which direction, is one table, so a menu offers only supported
  operations and directions for each program. The List Sync field picker,
  schema and save method share `models/lib/apiSyncSources.js`. The scoped
  external JSON menus and routes share a format list. A catalog for the
  remaining file operations across the menus is open. Jira, OpenProject,
  Nextcloud Deck and Kanboard JSON exports can target the board, swimlane, list
  or card. Scoped JSON
  imports can download attachments, merge Scrum planning and map assignees,
  watchers and time-entry authors to active board members.
  API import and the List Sync project picker share the service registry for
  API availability.
  There now: Import and Export in
  the swimlane, list and card menus (files), the import page's API import
  (Trello, Planka, Microsoft To Do, OneNote, Teams, KanbanFlow, Basecamp,
  Google Tasks, Google Keep), and List Sync with Jira, GitHub, GitLab (both
  ways), Gitea, Forgejo, OpenProject, Microsoft To Do, Google Tasks,
  KanbanFlow, Planka, Todoist projects and Trello lists. Left:
  - Sync of a **swimlane** and of a single **card**, with Sync settings in
    their menus, as the list's.
  - **monday.com, Notion, Wrike, Taiga** and the
    other file imports as API imports and Sync sources:
    each needs an API client through the SSRF guard and its tasks' ids as
    `externalId`. Todoist API imports active and completed tasks.
    List Sync can mirror active task and project comments, task hierarchy,
    scheduled dates and deadlines. Write-back supports
    task title and description, sends new comments and mirrors archive and
    restore for supported tasks. Recurring task completion remains in
    Todoist. Project-level comments
    import onto a card named after the project. The npm packages for the other
    services, their licenses and why none is a
    dependency yet are in
    [Sync.md](docs/Features/Board-Sidebar/Board-Settings/Import-Export/Sync.md#api-packages-on-npm-checked-2026-11-28).
  - Linear teams can be imported through GraphQL and synced into a list.
    Project import includes threaded issue comments, downloadable files and
    external attachment links, plus issue relations as card dependencies.
    Import also preserves estimate, priority, project, cycle and milestone
    fields. Scrum import maps upcoming cycles to sprints and project
    milestones to releases for imported issues. Active cycles import as
    planned, and ended cycles are reported because native sprint history
    needs commitment and close snapshots. List Sync can also mirror
    dependencies and parent-child links between cards synced into the same list,
    as well as issue due dates.
  - ClickUp lists can be imported through the API and synced one way.
    Project import includes custom fields, threaded task comments and
    downloadable task attachments. List Sync can mirror nested subtasks and
    start and due dates.
  - Asana project tasks can be imported through the API and synced into a
    list. Project import includes task comments, attachments and nested
    subtasks. List Sync can mirror nested subtasks and start and due dates.
  - Redmine projects can be imported through their API and synced one way
    into a list. Project import includes issue relations and public journal
    comments, field changes shown in those comments, and attachments.
    List Sync can mirror public comments, start and due dates, issue hierarchy
    and relations between cards synced into the same list.
  - Google Tasks writes back task titles, notes and opted-in archive and
    restore actions. List Sync reads and writes selected due dates. Other
    fields are still open.
  - Microsoft To Do writes back task titles, descriptions and opted-in
    archive and restore actions for non-recurring tasks. List Sync reads
    and writes selected due dates with their UTC time. Other fields
    remain open.
  - **Write-back** where the API allows it: Jira can write selected titles
    and due dates. Planka can write selected titles, descriptions, due dates and their
    completion flags.
    Jira Cloud and Data Center can write back supported Markdown descriptions.
    Both support nested lists, block quotes with lists and code blocks,
    horizontal rules, superscripts, subscripts and basic tables with links. Jira Cloud also supports
    additional paragraphs and fenced code within list items. More formatting and other fields
    for both remain open.
    Jira Cloud descriptions and comments keep common inline formatting
    and preserve headings and code blocks when read into WeKan. List Sync can
    mirror unrestricted Software and Business comments and public Service
    Management request comments, and can mirror Jira issue labels. Jira
    writes back new top-level comments on unrestricted Software and Business
    issues. Jira Cloud confirms interrupted sends through comment properties.
    Service Management comment write-back, remote comment edits and
    label write-back remain open. Mapped Jira Scrum estimates
    support write-back.
- **Mass import from the service itself**, not only from a file: on Add Board
  / Import / Jira and / OpenProject, give the address and the API key (Jira
  Cloud's email and API token, a Data Center personal access token, an
  OpenProject API key), choose projects, and import everything or what is
  selected - the same parts as the import page and its popups already choose
  (description, comments, checklists, custom fields, dates, people,
  attachments), with one board per project. OpenProject can fetch one selected
  project per import. Jira Cloud and Data Center can also fetch one selected
  project. Both also support selecting multiple projects to import, one board
  per project. OpenProject also fetches comments, attachment metadata, time entries,
  custom field names, work package relations, watchers and linked Scrum
  sprints and versions. OpenProject's multiple target versions are preserved
  by Scrum import, JSON export and List Sync. Import and Sync also read
  version details embedded on individual work packages. Observed versions
  round-trip by name as card labels and can be mirrored by List Sync.
  Jira also fetches truncated comment and worklog lists, watchers and remote
  issue links. Other Jira records beyond issue search results and OpenProject
  journals remain.
- **Export to the service**: the board's Jira and OpenProject JSON exist; a
  board, list or card is not written to a Jira or OpenProject project yet.
- **Sync more than a list**: one Jira or OpenProject list (a status, a board
  column, a JQL filter or a saved query) shown in a WeKan list. Jira and OpenProject List Sync can
  filter by status ID or use a saved search ID. Still to add: a Swimlane (an epic, a component, a version or a sprint), a single Card (one
  issue or work package) and other data (sprints and versions to WeKan Scrum,
  custom fields, people), each with Sync Settings in its own menu.
- **History of a sync**: List Sync records the previous and new values when
  it replaces a card's title or description, and records when it archives a
  card removed from the source. Durable Sync also records changes to start
  and due dates and to the due date completion flag. These changes appear
  newest first in the existing History views. Sync targets for a swimlane or
  an individual card are still pending as described above.
- **Two-way sync** for more Jira and OpenProject fields, as GitLab's write-back
  (`models/lib/listSyncWriteBack.js`).
- **The rest of their data shown in WeKan**: from Jira the issue history
  (`changelog.histories`) - WeKan's History rows are hash-chained and undoable,
  so how an imported row behaves under undo needs a decision first. Jira
  import can keep mapped voters as a closed vote and Jira JSON export carries
  public voters. List Sync can mirror the count into the numeric Jira votes
  field. Mirroring voter identities in List Sync remains open. From OpenProject,
  journal history as structured activity records and time entry write-back.
  Imported public journal details appear as source-labelled card notes.
  List Sync can write new top-level comments to OpenProject work packages.
  Older imports without detail boundaries still export as plain comments.
  List Sync can
  mirror visible time entries for the selected work packages on cards in a
  read-only section separate from WeKan billing, with a count when older entries
  exceed the display limit. Older entries can be browsed on the card or
  downloaded as CSV. Other work package fields in Sync and custom field
  types without a WeKan equivalent remain open. Linked OpenProject sprints and versions,
  total spent time, work package estimates, progress and story points are
  available in List Sync. The work estimates and story points can also be
  written back to OpenProject. Jira and OpenProject Sync
  can also mirror selected due dates. OpenProject can mirror start dates.
  Both can mirror dependencies
  within the synced list. Both can also mirror parent-child hierarchy.
  Each remaining record is
  imported, shown on the card or board, exported back, and kept by Sync.
  Watchers, affected versions, worklog entries, web links, votes and the
  markup's images came in on 2026-11-28 for Jira, and OpenProject is a Sync
  source.

## Need accounts on the tools, or a running copy of one

The import/export review asked on 2026-11-20 (everything each tool with a
WeKan import or export can hold comes across, whole or in part) went through
every parser and formatter against the export format its header documents.
What it found is fixed and released; the round trips are held
by `tests/playwright/specs/export-import-round-trip.e2e.js` (41 formats, the
description, checklist, comment, dependency, label and due date) and
`tests/exportRoundTripFields.test.cjs` (32 formats in plain Node: start and
creation dates, spent time, the done tick, recurrence, people, custom fields,
color, Blocked), and a WeKan board's every field by
`tests/wekanCardFields.test.cjs`. What is left needs what this checkout does
not have:

- Jira Server and Data Center, checked with a real instance: WeKan's Jira
  import was compared on 2026-11-28 with OpenProject's Jira Migrator
  (opf/openproject `app/workers/import/jira_*`, which reads
  `/rest/api/2/search?fields=*all&expand=changelog`) without one, and
  OpenProject's Sync against its documented API v3 without a running copy;
  what is not imported yet is in the feature requests above.
- Each tool's newest release, checked with a real export file of it: Planner,
  Wrike, Teamwork, Businessmap, MeisterTask, Quire and Jira - the
  proprietary ones, whose current export is only seen with an account
  (Planner's newer Status, Task title and Assignments columns are read, as
  Microsoft's help page names them; a real file would confirm their exact
  spelling). The parsers follow
  the formats the tools document and report what they do not read, so a new
  field shows up in the import's loss report; checking for one needs an
  account on each tool. (Checked against their current source on 2026-11-20:
  Plane's IssueExportSerializer, Kanri's kanban-types.d.ts, Obsidian Kanban's
  markers, Nullboard's board object, and Gitea's (and Forgejo's) Issue
  struct, whose created_at, closed_at and time_estimate are read now;
  GitHub's REST issue, whose issue type is read now; GitLab's Issues API v4,
  whose health status and incident severity are read now. Redmine and
  monday.com import every column they do not name as a custom field, so a
  column a new release adds comes across without a change. Focalboard's archive
  format is frozen: Mattermost stopped merging changes to Focalboard and
  Boards in September 2023.
  Pivotal Tracker was shut down in 2025, so there is no newer release.
  Linear's open-source importer, @linear/import, declares the columns the
  parser reads.)
