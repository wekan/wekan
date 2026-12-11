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
| WeKan | Remaining OpenProject and Jira Import, Export and Sync work | Verify hosted security scans and restore Dependabot access where reports are unavailable |
| [gitea-patches](https://github.com/wekan/gitea-patches/blob/main/TODO.md) | 90 new upstream Gitea strings not yet in Finnish | Run "Migrate all Gitea to backups" with `--dry-run` first |
| [omi](https://github.com/wekan/omi/blob/main/TODO.md) | Delete and import not yet run on a real Gitea folder or against the real GitHub; the import has no reactions, review comments, LFS, Actions or fork branches | Stop and back up Gitea before the first real write |
| [welite](https://github.com/wekan/welite/blob/main/TODO.md) | WeKan data folders: no zip archives, GridFS or object-storage downloads, avatars or cross-target builds yet; retro-browser acceptance | - |
| [weddy](https://github.com/wekan/weddy/blob/main/TODO.md) | 20 of WeKan's 174 templates in Go; attachments' Office preview and WebP thumbnails; more of WeKan's specs; Firefox and WebKit; netbsd/arm64 | Its "For the maintainer (on GitHub)" items |
| [caddy-ferretdb-plugin](https://github.com/wekan/caddy-ferretdb-plugin/blob/main/TODO.md) | - | - |
| [caddy-wekan-plugin](https://github.com/wekan/caddy-wekan-plugin/blob/main/TODO.md) | - | Verify the history selector CodeQL alerts |
| [wekango](https://github.com/wekan/wekango/blob/main/TODO.md) | - | Confirm the mongo-tools notice review |
| [weror](https://github.com/wekan/weror/blob/main/TODO.md) | - | Decide on the demo account that takes any password |
| [wekan.fi](https://github.com/wekan/wekan.fi/blob/main/TODO.md) | - | - |
| [wekan-meteor3-html4](https://github.com/wekan/wekan-meteor3-html4/blob/main/TODO.md) | Left out for now | - |
| wena | Hosted verification of AROS i386 and Haiku amd64 artifacts | Run Release All Missing |
| wepica | - | Rerun Dependency Review if the old update branch is still used |

## For the maintainer: needs a person, not code

- WeKan v13.51 still needs `wekan-13.51-win64.zip`,
  `wekan-13.51-win-arm64.zip`, `WeKan-13.51-win64.exe`, and the wekan
  and wekan-ondra release Snaps for armhf, s390x and riscv64. All nine
  were still absent from the
  [published asset inventory](https://github.com/wekan/wekan/releases/expanded_assets/v13.51)
  on December 11.
  The full release Windows jobs stopped in launcher staging because
  `shasum` was absent. The current staging scripts verified the real
  WinSW and Caddy downloads and staged the correct x64 and ARM64
  executables locally with both `shasum` and `unzip` disabled.
  Retrying the original workflow uses the original revision, so
  recovering these Windows bundles requires a build that includes both
  staging fixes. After publishing the
  x64 ZIP and its checksum, run Release All Missing to build the single EXE.
  The three source Snap jobs were cancelled in attempt 2 of the
  [full release run](https://github.com/wekan/wekan/actions/runs/48452107275).
  [Release All Missing](https://github.com/wekan/wekan/actions/runs/48494277234)
  skipped the variant jobs because the source Snaps were absent. This
  recovery workflow leaves cancelled full runs stopped. The
  [armhf retry](https://github.com/wekan/wekan/actions/runs/48452107275/job/148901320771)
  was cancelled during backoff after repeated Launchpad HTTP 503 errors
  while setting up the source repository. Its log contains no submitted
  build URL. The
  [s390x Launchpad build](https://launchpad.net/~xet7/xet7-craft-remote-build/+snap/snapcraft-wekan-4aeeb24d906f0a1a7a80b3aeb0dcef36/+build/3381578)
  succeeded. Its original Snap and a locally repacked Ondra Snap are
  staged in `.tools/recovery/v13.51-s390x/`. A comparison of 41,275
  extracted paths matched file modes, contents and symlink targets
  apart from the name and title in the Snap metadata. Runtime testing
  on s390x remains open. Attach both to the GitHub release while keeping
  v13.52 in the s390x Snap Store channels.
  The v13.51
  [RISC-V Launchpad build](https://launchpad.net/~xet7/xet7-craft-remote-build/+snap/snapcraft-wekan-fff919ba874d8cb00b34d633aa5d8664/+build/3381574)
  is still queued, with an estimated finish on December 12. Recover
  that build after Launchpad finishes. The current workflow's Launchpad
  retry and variant planner fixtures both pass.
- Verify the published v13.52 release assets when the
  [corrected hosted run](https://github.com/wekan/wekan/actions/runs/48802125238)
  finishes. The Linux amd64, arm64, i386, armhf, armv7, armv6, s390x and
  ppc64le, riscv64 and loong64 bundles, the Linux musl x64 and arm64 bundles, the macOS x64
  and arm64 bundles, the FreeBSD, NetBSD and OpenBSD x64 bundles, the
  Windows ARM64 and 32-bit bundles, and the Android x64, ARM64 and
  x86 bundles are published. The Bun bundles for
  Linux, Linux musl, macOS, Android, and Windows are also published
  on x64 and ARM64, including FreeBSD. Their
  [ZIP checksums](https://github.com/wekan/wekan/releases/tag/v13.52) match
  GitHub's reported digests. The macOS x64 and ARM64 DMGs and the aarch64,
  aarch64-musl, i686, x86_64 and x86_64-musl AppImages also have matching
  published checksums. The hosted SBOM job passed, and the
  published CycloneDX 1.5 SBOM identifies WeKan v13.52.0, lists 459
  components, and matches GitHub's reported digest. The Sandstorm build
  passed, and the downloaded SPK matches the job's reported byte count
  and the release page's SHA-256 digest. The downloaded wekan and
  wekan-ondra Snaps for AMD64 and ARM64 also match their release page
  digests. The Snap Store reports 13.52 for both packages on both
  architectures in stable, candidate, beta and edge. Both packages'
  ppc64el, armhf and s390x downloads also match GitHub's digests.
  Both packages are at 13.52 in all four channels on ppc64el,
  armhf and s390x. Both RISC-V packages remained at 13.37 in the
  Store. The v13.52
  [RISC-V Launchpad build](https://launchpad.net/~xet7/xet7-craft-remote-build/+snap/snapcraft-wekan-f224133ad03562c95ec8c41b3301f879/+build/3383783)
  was queued, with an estimated finish on December 13. If the hosted
  job exhausts its five-hour wait, rerun that job after Launchpad
  finishes so it can recover the same build and publish its Snap.
  Docker Hub, GHCR
  and Quay serve the same multi-architecture v13.52 manifest for
  Linux amd64, arm64, 386, arm/v7, ppc64le, riscv64 and s390x.
  The published Helm chart 13.52.0 declares app version 13.52 and
  matches the [chart index](https://wekan.github.io/charts/index.yaml)
  digest. The Linux AMD64 single-file executable passed all 22 hosted
  browser tests. The
  [single-file publish job](https://github.com/wekan/wekan/actions/runs/48802125238/job/150068856191)
  succeeded and attached 19 executables. All 19 published checksums
  match GitHub's digests. Verify the remaining Snaps once the
  Launchpad jobs finish.
  The two Flatpaks are absent from v13.52 and can be built by Release
  All Missing. The new Flatpak job in Release All needs a hosted run.
  The
  [Windows x64 job](https://github.com/wekan/wekan/actions/runs/48802125238/job/150049576684)
  verified the WinSW and Caddy checksums, then exited 127 because `unzip`
  was unavailable. The single EXE job was skipped. A hosted x64 build
  with the Python-based launcher extraction still needs verification.
  The ARMHF AppImage and Android ARMv7 jobs both hit executable format
  errors on their ARM64 runners. Hosted builds with the native AppImage
  packer and QEMU for Termux still need verification. The local
  Release All Missing planner identifies the ARMHF AppImage and
  Android ARMv7 bundle as the missing targets in those two families.
- Verify that a hosted CodeQL scan of the new caddy-wekan-plugin history
  selector closes alerts 176, 177 and 178. The December 10 snapshot lists
  all three as open. On December 11, the latest hosted main build was still
  [the December 10 Tests run](https://github.com/wekan/caddy-wekan-plugin/actions/runs/48481256898)
  on a revision that does not contain the fix. The local Go 1.27.4 tests
  passed for date-field history filtering, invalid fields, and time-correction
  history. The alert API requires authenticated access to verify closure.
- Dependabot reports returned HTTP 403 in 15 repositories: migratemongo,
  minio-express, waxe, we, webhook, wedos, wekan-aws,
  wekan-ondra, wekan-openstore, wekan-openstore2, wekan-prometheus-exporter,
  wekan-sandstorm-meteor3, wekan-test-alpha, wekanstudio and wodello.
- wena: run Release All Missing to verify aros-i386 and haiku-amd64 on
  the hosted runners. In the [v0.09 release run](https://github.com/wekan/wena/actions/runs/37212647032),
  AROS i386 failed while compiling SDL because the cross SDK lacked
  `devices/ahi.h`. Haiku compiled and failed while creating the smoke-test
  SQLite workspace. Wena's current source prepares AROS SDL with AHI
  disabled and uses a reservation and rename for workspace creation on
  Haiku. The prepared i386 source and both SQLite workspace test paths
  passed on macOS. On December 11, the current recovery planner returned
  exactly these two targets from the published v0.09 asset list. The AROS
  source preparation and both SQLite workspace paths passed again with the
  release’s cached sources. The two targets still need a clean hosted run.
- weror: decide whether the demo account `user@demo.test` may sign in with any
  password, as its tests ask; restored as tested, and a risk if weror is
  public.
- wekango: confirm the review of the new mongo-tools license notices (only
  permissive attributions changed).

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
  desktop Chromium and WebKit. The December 10 Everything runs also passed
  the per-board and Admin Panel minicard controls tests in Chromium, WebKit
  and Docker Firefox. On December 11, desktop Chromium also passed all three
  compact-layout cases, including both control visibility states and the drag
  handle. The compact spacing fix is recorded in the
  [November changelog](old-CHANGELOG/2026/11.md). On December 11, Google
  Chrome for Testing 159.0.8154.59 on macOS arm64 also saved both settings
  from the board's Card popup and kept them after reload. The test ran
  headless with a fresh browser profile. A separate Chromium regression
  passed with desktop and narrow tabs open together. Each tab could save
  a setting and see changes from the other without a reload. The reporter's
  failure still needs their Chrome version, affected popup, board role,
  and any console error.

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
    descriptions containing inline media or Jira-managed links with metadata.
    For Data Center,
    [Atlassian documents multiline quotes and complex markup](https://confluence.atlassian.com/spaces/JIRA042/pages/231932484/Editing%2BRich-Text%2BFields).
    Nested multiline quote macros still need a Data Center renderer test
    before WeKan writes that combination.
    Verify that a live Data Center project accepts description edits around
    an inline image with a Unicode filename, spaces, a thumbnail, a colored
    border, and a hover title. Check a clickable image in a table cell.
    Verify inline comment images and file references from a live Data Center
    export with attachments, including duplicate filenames.
- **More Jira project records**: verify supplied SprintOpenClose events with
  a real Jira Data Center audit export. Verify supplied sprint dates,
  membership events, status intervals, and historical estimates from a
  real Jira Cloud Data Lake export. Compare the reconstructed
  snapshots with a Jira Sprint Report using the supplied boundary column
  configuration, including a rightmost column that differs from the Done
  status category.
  Preserve other project-wide records. Verify field scheme import, including
  field-to-work-type associations and per-work-type settings, on a live
  tenant with the [Field Schemes API](https://developer.atlassian.com/cloud/jira/platform/rest/v3/api-group-field-schemes/)
  beta enabled and global Jira administration permission. Verify
  classification configuration import on a live Jira Cloud project
  with data classification enabled, including the project default,
  organization default, and permitted levels.
- **Export to the service**: support more fields in both services. Verify Jira Cloud hierarchy export
  against a live project with levels above Epic.
  Jira issue descriptions link back to the original WeKan files. Linking
  descriptions to the uploaded copies still needs a Jira update that can
  reject concurrent description edits.
- **Sync more than a list**: extend card and swimlane write-back to
  remaining operations and support more custom field types.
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

- Verify Fizzy API import and List Sync against an account with published,
  closed, and postponed cards, including steps, comments, and assignees.
  Verify attachment import and Sync against live Fizzy disk and CDN storage.
  Verify assignee discovery against a live board with more than five
  assignees per card and accounts missing from the board access directory.
- Verify Teamwork project import, assignee and subtask Sync, and title and
  completion write-back against a live account. The v3 update schema lists
  `descriptionContentType`, `startAt`, and `dueAt`. Verify which rich-text
  content types Teamwork accepts and how it clears dates before enabling
  write-back for those fields. Docker Firefox passed the project import,
  subtask Sync, and title and completion write-back cases with the API fixture.
- Verify MeisterTask API import and List Sync against a live account with
  multiple projects, sections, completed tasks, nested subtasks, labels,
  discussions, and work intervals. Verify write-back for titles, notes,
  completion, and due dates against the same account. Verify how the API
  clears a due date before enabling clear write-back.
- Verify Quire API import and List Sync against a live project with multiple
  task pages, nested subtasks, and custom completion statuses.
- Verify Microsoft Planner API import and List Sync against a live basic
  plan shared with a work or school account. Check paginated buckets and
  tasks, details permissions, due-date clears, completed tasks, label changes
  and attachment links. Verify assignee mapping with visible and hidden
  profiles and explicit unassignment. Verify checklist Sync with edits,
  removals and incomplete task details. Verify write-back for titles, plain-text
  descriptions, start and due dates, completion and concurrent edits.
  Verify direct export to a selected bucket, creation receipts, and checklist
  ordering, completion and skipped-item counts.
- Verify Businessmap API import and List Sync against a live board with
  multiple card pages, workflows, lanes, tags, plain comments, subtasks, and
  completed, reopened and archived cards. Verify card and subtask owner mapping,
  including redacted email and unassignment in List Sync. Extend Businessmap
  subtask import to copy file contents after verifying the download
  authentication on a live account. Verify checklist Sync against the
  same account, including remote removals and local edits. Verify imports
  and Sync of parent cards and dependencies.
- Verify Basecamp List Sync against a live account with card tables and
  to-do lists, including both visible and redacted assignee email addresses.
  Check comment pages, edits, removals and restricted discussions. Check card
  step reordering, due-date clears, and preservation of local checklist edits.
  Verify completion Sync for card-table cards and to-dos without due dates,
  and write-back for completing and reopening a to-do. Check card title and
  due-date write-back, including date clears, permission errors, and a
  concurrent edit between the source read and update. Verify attachment import
  and Sync with real Basecamp download redirects, restricted file inventories,
  and repeated attachment references.
- Verify Todoist member Sync against a live shared project, including
  collaborator visibility and task unassignment.
- Verify KanbanFlow member Sync against a live board with responsible
  users and collaborators, including changes to both assignment types.
- Verify Trello member Sync against a live list, including assignments to
  the token owner with the account scope and assignments to other members.
- Verify direct sprint export on live Jira Cloud and Data Center projects.
  Check a renamed sprint selected by ID, duplicate sprint names, and an
  issue type without a writable Sprint field.
  Verify List Sync of a planned sprint rename, goal edit, and reschedule,
  including a conflicting local goal and a non-UTC Jira timestamp.
  Verify manual write-back from a board administrator for a future sprint,
  and check Jira’s behavior when clearing a sprint date.
- Verify Jira assignee List Sync against live Cloud and Data Center projects,
  including Cloud accounts with hidden email addresses.
- Verify scalar custom-field write-back against a live OpenProject workspace,
  including date and time normalization, required and read-only fields, and
  concurrent edits. The Chromium fixture verified integer edits, optional
  clears, and preservation of conflicting local and remote values.
- Verify dropdown write-back against a live OpenProject workspace with list,
  user, version, hierarchy and weighted choices. Check destination option
  restrictions and optional clears. Chromium verified a single selection,
  multiple reviewers, explicit clears, and preservation of conflicting edits.
- Verify hierarchy choice export on a live OpenProject workspace with duplicate
  leaf labels in different branches and destination IDs that differ from the
  source. The local API fixture confirmed that the selected branch is retained.
- Verify native label export and Sync write-back against a live OpenProject
  workspace. Check existing labels, new labels, explicit clears, concurrent
  source edits, and the receipt when the account cannot create labels.
  Verify observed version and category label write-back with workspace
  choices, explicit clears, and conflicting remote assignments. Check both
  single-category and multiple-category work packages.
  Verify priority and phase label write-back with required priority and
  optional project phase fields.
  Verify target and observed version export against a destination with a
  paginated version catalog and duplicate version names.
- Verify direct sprint export on a live OpenProject project with Backlogs
  enabled. Check a planned sprint, an active sprint, a shared sprint, an
  ambiguous name, and a create form that does not allow assigning the sprint.
  The Chromium fixture verified shared sprint assignment and the skipped receipt.
  Verify import and List Sync on a project that receives shared sprints,
  including an unassigned sprint and an issue that names its sprint by title.
  Check a renamed or rescheduled sprint and a conflicting local change.
- Verify dated time entry export against a live OpenProject workspace with
  both the default and an explicitly selected logging activity. Check the
  booked dates and durations and the receipt for permission or form errors.
- Verify import and Sync of linked issues, merge requests, branches, commits,
  and CI pipelines against a live OpenProject workspace with repository
  integration and both granted and denied access.
- Verify OpenProject attachment List Sync with a live workspace using local
  or external file storage, including an installation under a URL prefix.
  Check repeated Sync, replacement, remote removal, and read and download
  permission errors. Chromium passed these
  reconciliation cases and rejected a same-size download with the wrong
  checksum against the local API fixture mounted under `/openproject`.
  The fixture also verified saved reports for denied reads and failed downloads.
- Jira attachment List Sync still needs a way to identify files restricted to
  private comments before copying them into a shared WeKan board. Jira's
  [attachment API](https://developer.atlassian.com/cloud/jira/platform/rest/v3/api-group-issue-attachments/)
  applies comment visibility when serving a file, but the attachment metadata
  does not expose that visibility.
- Verify OpenProject API attachment export against a live workspace with
  both upload permission and permission denied. Check the actual file bytes,
  a Unicode filename, and exported comment and description links. Check the
  receipt for a rejected file or a concurrent edit to the new description.
  The Chromium fixture verified the exported description and comment links,
  and excluded a deleted attachment and a file on another card.
- Verify issue type screen schemes, operation screens, tabs, and fields
  against a live company-managed Jira Cloud project with both granted and
  denied Jira administrator permissions.
- Verify issue type scheme import against a live company-managed Jira Cloud
  project with and without Jira administrator permission.
- Verify feature catalog import on live Jira Software Cloud team-managed and
  company-managed projects, including disabled features and locked toggles.
- Verify issue type hierarchy import on a live Jira Cloud team-managed project,
  including its named levels and issue types.
- Verify assigned issue security schemes on live Jira Cloud and Data Center
  projects, including a default level and a project without an assigned scheme.
- Verify assigned permission scheme and grant import on live Jira Cloud and
  Data Center projects with project administration access.
- Verify notification scheme import on live Jira Cloud and Data Center projects.
  Check which Data Center versions return event details and how they expose them.
- Verify project role detail import on live Jira Cloud and Data Center
  projects using credentials with and without access to role details.
- Verify project priority import against live Jira Cloud and Data Center
  projects with a restricted priority catalog and a configured default.
- Verify workflow scheme import against live Jira Cloud and Data Center
  projects using a default scheme and a project-specific scheme.
- Verify dated worklog export against live Jira Cloud and Data Center projects
  with time tracking enabled. Check the logged day and duration, the remaining
  estimate, and the receipt when the account cannot log work.
- Verify numeric, single-line text, date, and date-time field export on live Jira
  Cloud and Data Center create screens, including same-name fields of
  different types and a field missing from the create screen. Verify
  single- and multi-select dropdowns in each issue type's option context,
  and multiline text with Cloud ADF and the Data Center wiki renderer.
- Verify API attachment export on live Jira Cloud and Data Center projects.
  Check a Unicode filename, the attachment bytes, and exported comment links
  including one for an inline image. Check the receipt for an account without
  permission to attach files.
  The Chromium Data Center fixture verified the comment link to the uploaded
  copy and the description link back to WeKan. Node fixtures passed for both
  Cloud and Data Center.
- Verify web link export and List Sync on live Jira Cloud and Data Center
  projects with issue linking enabled. Check the export receipt when the
  account cannot link issues and confirm that a denied Sync lookup keeps
  saved links.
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
