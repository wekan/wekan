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

**Where things are** (2026-12-08). Each repository's own TODO.md has the
details; WeKan's are below.

| Repository | In progress, or not verified yet | Needs a person |
| --- | --- | --- |
| WeKan | Remaining OpenProject and Jira Import, Export and Sync work; full browser verification on Meteor 3.6.2 | Verify hosted security scans and restore Dependabot access where reports are unavailable |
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
| wena | Hosted verification of AROS, Haiku, ARMv5 and MIPS64LE artifacts | Run Release All Missing |
| wepica | Hosted browser and coverage verification after the startup retry | Rerun Dependency Review if the old update branch is still used |

## For the maintainer: needs a person, not code

- Publish the local hx and caddy-wekan-plugin fixes, then verify the
  scanner results. The December 8 snapshot still shows one Fullmoon
  CodeQL alert and two Caddy history selector alerts.
- Dependabot reports returned HTTP 403 in 15 repositories: migratemongo,
  minio-express, waxe, we, webhook, wedos, wekan-aws,
  wekan-ondra, wekan-openstore, wekan-openstore2, wekan-prometheus-exporter,
  wekan-sandstorm-meteor3, wekan-test-alpha, wekanstudio and wodello. Of those,
  we and wekan-sandstorm-meteor3 have a medium Babel advisory
  (GHSA-968p-4wvh-cqc8, @babel/helpers and @babel/runtime below 7.26.10).
- caddy-ferretdb-plugin and caddy-wekan-plugin: push the `.github/dependabot.yml`
  that ignores go.opentelemetry.io/otel/sdk/log, whose update fails on every run
  (`42c839f`, `cdab5e43`).
- wena: run Release All Missing to verify aros-i386, haiku-amd64,
  linux-armel and linux-mips64le on the hosted runners. Local release
  configuration checks passed, but this machine has no Docker daemon.
- weror: decide whether the demo account `user@demo.test` may sign in with any
  password, as its tests ask; restored as tested, and a risk if weror is
  public.
- wekango: confirm the review of the new mongo-tools license notices (only
  permissive attributions changed).

## Dependency fixes awaiting upstream

- Nekan's Genkit dependencies still use Zod 3
  (GHSA-mrhx-c7xc-m3w5). Ranking requests have a size limit, and the
  transitive copies still need a patched compatible release. Genkit 1.44's
  schema converter drops object properties when fed the installed Zod 4
  schemas, so a dependency override alone would break model validation.

## Repositories left out, and why

- wekan-meteor3-html4: left out for now (decided 2026-11-22). Its failing
  Dependency Review needs the dependency graph turned on in its settings; its
  own TODO.md says so.
- sandstorm-io/sandstorm under `.tools/sandstorm`: somebody else's project,
  cloned for reference only.

## Need the running app to reproduce/verify

- [#6943](https://github.com/wekan/wekan/issues/6943#issuecomment-7190880990):
  investigate the reporter's desktop Chrome settings changes failing while
  Brave on a phone works. On 2026-12-08, the Board Settings / Card test
  saved both minicard controls and retained the settings after reload in
  desktop Chromium and WebKit. Reproducing the report still needs the
  affected popup, the reporter's board role, and any console error.
- Finish the full Chromium, Firefox and WebKit Playwright verification on
  Meteor 3.6.2 in Everything mode. On this macOS runner, native Firefox can fail before
  reaching WeKan, either opening its profile or initializing its sandbox.
  The Docker fallback needs a running daemon and the macOS account's
  `DOCKER_HOST` socket setting.
  A standalone Firefox probe with isolated app data still fails at renderer
  sandbox initialization, before loading WeKan.
  On 2026-12-08, the Jira import, export, and Environment List Sync tests
  passed in Chromium and WebKit on a fresh bundle. A later bundle also
  passed all 24 Jira Server and Jira Scrum import
  checks across Chromium and WebKit, including the four cases that failed
  in the older full run.
  Expanded runs passed 34 Jira integration cases and 34 OpenProject
  integration cases in each of Chromium and WebKit. The runs covered API
  import and export, JSON round trips, Scrum import, and List Sync.
  Native Firefox still crashed at page creation before reaching WeKan.
  With Docker Desktop running and `DOCKER_HOST` pointed at its per-user
  socket, Firefox passed all eight Jira Scrum import cases in Docker.
  In the December 8 Everything run, Chromium recorded 4,233 passes,
  12 failures and 61 skips. Docker Firefox passed its first 101 cases,
  then MongoDB ran out of disk space and Playwright eventually stopped
  with ENOSPC. WebKit then reported MongoDB connection refusals. The
  complete matrix still needs a run with sufficient disk space.
  All 12 Chromium failures from that run passed in focused December 9
  reruns on fresh bundles. These covered nine List Sync cases, two Jira
  import cases, and the collapsed-swimlane drag case. WebKit also passed
  all three collapsed-selection drag cases on a fresh December 9 bundle.
- Finish the full Node sweep on the current checkout. The December 9 run
  found 13 failing suites out of 2,392. After correcting integration test
  fixtures and rerunning the Snap fixture with Node on PATH, seven passed.
  The remaining reports concern checklist cleanup, comment boundaries,
  history templates, the data inventory, hostname patterns, and tool groups.

## Feature requests: Import, Export and Sync with other programs

Asked on 2026-11-28. One Import, Export and Sync of OpenProject and Jira with
WeKan, so that all their data can be imported and shown in WeKan.
Completed import, export and sync changes are recorded in the
[Upcoming changelog](CHANGELOG-big.md#upcoming-wekan--release).

- **One Import / Export / Sync in every hamburger menu** (asked 2026-11-28):
  the swimlane's, the list's, the card's and the board's menus each offer
  Import, Export and Sync with any program that can, choosing the program and
  typing its API key, token or password in the popup. Extend the shared
  capability definitions to new API providers and additional Sync targets.
  - **Other file-only providers** still need API import and Sync using
    stable external task IDs. See
    [the API package review](docs/Features/Board-Sidebar/Board-Settings/Import-Export/Sync.md#api-packages-on-npm-checked-2026-11-28).
  - **Jira Cloud and Data Center** still need additional rich formatting
    in write-back. Verify that a live Jira Cloud project accepts edits to
    descriptions that already contain inline media. On Data Center, verify
    whether Jira supports multiline quote macros nested inside other quote
    macros before adding that combination.
- **More Jira project records**: find independent evidence of commitments
  and completion for sprint boundaries where issue timestamps, category
  change dates, and changelogs cannot establish the historical state.
  Preserve other project-wide records.
- **Export to the service**: support more fields in both services. Verify Jira Cloud hierarchy export
  against a live project with levels above Epic.
- **Sync more than a list**: extend swimlane and single-card execution
  to the remaining provider details.
  Support more custom field types.
- **Two-way sync** for remaining Jira and OpenProject fields.
- **The rest of their data shown in WeKan**: other OpenProject work package
  fields in Sync and custom field types without a WeKan equivalent remain open.
  Preserve each remaining record in import, card or board display, JSON
  export, and Sync. Add API export and write-back for fields the source
  permits clients to set.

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

- Verify Teamwork project import, assignee and subtask Sync, and title and
  completion write-back against a live account. The v3 update schema lists
  `descriptionContentType`, `startAt`, and `dueAt`. Verify which rich-text
  content types Teamwork accepts and how it clears dates before enabling
  write-back for those fields. Docker Firefox passed the project import,
  subtask Sync, and title and completion write-back cases with the API fixture.
- Verify Basecamp List Sync against a live account with card tables and
  to-do lists, including both visible and redacted assignee email addresses.
- Verify Todoist member Sync against a live shared project, including
  collaborator visibility and task unassignment.
- Verify KanbanFlow member Sync against a live board with responsible
  users and collaborators, including changes to both assignment types.
- Verify Trello member Sync against a live list, including assignments to
  the token owner with the account scope and assignments to other members.
- Verify Jira assignee List Sync against live Cloud and Data Center projects,
  including Cloud accounts with hidden email addresses.
- Verify that live Jira Cloud and Data Center projects accept release date
  clears through the version API and explicitly confirm both fields.
- Jira Server and Data Center, checked with a real instance: WeKan's Jira
  import was compared on 2026-11-28 with OpenProject's Jira Migrator
  (opf/openproject `app/workers/import/jira_*`, which reads
  `/rest/api/2/search?fields=*all&expand=changelog`) without one; what is
  not imported yet is in the feature requests above.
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
