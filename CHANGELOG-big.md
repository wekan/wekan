# Status

<details>
<summary>More status info</summary>

https://wekan.fi/status/

What is not done yet, and why, is in [TODO.md](TODO.md).

</details>

<details>
<summary>Newest WeKan at these platforms</summary>

- [Install](https://wekan.fi/install/)
- [Upgrade WeKan](https://wekan.fi/upgrade/)
- [Docs](https://wekan.fi/docs/)
- [Mac ChangeLog](https://github.com/wekan/wekan/wiki/Mac)
- Older releases: [2026-12](old-CHANGELOG/2026/12.md),
  [2026-12 part 2](old-CHANGELOG/2026/12-part2.md),
  [2026-11](old-CHANGELOG/2026/11.md), [2026-10](old-CHANGELOG/2026/10.md),
  [2026-10 part 2](old-CHANGELOG/2026/10-part2.md),
  [2026-10 part 3](old-CHANGELOG/2026/10-part3.md),
  [2026-10 part 4](old-CHANGELOG/2026/10-part4.md),
  [2026-10 part 5](old-CHANGELOG/2026/10-part5.md),
  [2026-10 part 6](old-CHANGELOG/2026/10-part6.md),
  [2026-10 part 7](old-CHANGELOG/2026/10-part7.md),
  [2026-10 part 8](old-CHANGELOG/2026/10-part8.md),
  [2026-09](old-CHANGELOG/2026/09.md),
  [2026-09 part 2](old-CHANGELOG/2026/09-part2.md),
  [2026-09 part 3](old-CHANGELOG/2026/09-part3.md),
  [2026-09 part 4](old-CHANGELOG/2026/09-part4.md),
  [2026-09 part 5](old-CHANGELOG/2026/09-part5.md),
  [2026-09 part 6](old-CHANGELOG/2026/09-part6.md),
  [2026-08](old-CHANGELOG/2026/08.md),
  [2026-08 part 2](old-CHANGELOG/2026/08-part2.md),
  [2026-08 part 3](old-CHANGELOG/2026/08-part3.md),
  [2026-08 part 4](old-CHANGELOG/2026/08-part4.md),
  [2026-07](old-CHANGELOG/2026/07.md),
  [2026-07 part 2](old-CHANGELOG/2026/07-part2.md),
  [2026-06](old-CHANGELOG/2026/06.md), [2026-05](old-CHANGELOG/2026/05.md),
  [2026-04](old-CHANGELOG/2026/04.md), [2026-03](old-CHANGELOG/2026/03.md),
  [2026-02](old-CHANGELOG/2026/02.md), [2026-01](old-CHANGELOG/2026/01.md),
  [2025](old-CHANGELOG/2025.md), [2024](old-CHANGELOG/2024.md),
  [2023](old-CHANGELOG/2023.md), [2022](old-CHANGELOG/2022.md),
  [2021](old-CHANGELOG/2021.md), [2020](old-CHANGELOG/2020.md),
  [2019](old-CHANGELOG/2019.md), [2018](old-CHANGELOG/2018.md),
  [2017](old-CHANGELOG/2017.md), [2016](old-CHANGELOG/2016.md),
  [2015](old-CHANGELOG/2015.md)

</details>

<details>
<summary>Databases</summary>

See [supported databases](https://wekan.fi/docs/Databases/Supported/) for
the full list of tested versions and FerretDB backends.

- FerretDB v1 with embedded SQLite is the default. PostgreSQL also works
  with the Meteor client. Other FerretDB v1 backends are experimental.
- FerretDB 2 with PostgreSQL 17 and DocumentDB passed a separate quick check.
- Direct connections require **MongoDB 4.4 or newer** for the application and
  the optional oplog. Older versions are migration sources only. Migrate to
  a newer MongoDB server or a supported database through FerretDB.
- MongoDB 4.4 and 5.x meet the driver minimum. The query conformance tests
  covered MongoDB 6.0.28, 7.0.43, 8.0.32 and 9.0.2. WeKan's Mocha tests and
  dev server use Meteor's bundled MongoDB 8.0.29. The MongoDB profile in
  docker-compose.yml uses MongoDB 7.
- MongoDB refuses to start on Linux kernels 6.19 to 7.0.13 (Ubuntu 26.04
  included) until MongoDB 8.0.35 or 9.0.4 or kernel 7.0.14; FerretDB is not
  affected.

</details>

<details>
<summary>Version</summary>

- Version numbers v11.33, v11.54, v11.57, v11.59 and v11.61 do not exist: a bug
  in `releases/release-all.sh` measured the version step from the two newest
  CHANGELOG headings instead of always advancing by one, so once a prepared-
  but-never-published release had its heading removed rather than renamed back
  to `# Upcoming WeKan ® release`, the resulting gap was read as the new normal
  cadence and re-applied on every later release, repeatedly skipping a number.
  Fixed to a fixed +1 step; nothing was lost, these numbers were simply never
  used.
- WeKan 8.75 and newer uses Meteor 3.5
- WeKan 8.43 upgraded to Meteor 3.x, huge thanks to harryadel:
  - https://harryadel.com/dev-diary-24/
  - https://harryadel.com/dev-diary-25/
  - https://harryadel.com/dev-diary-26/
- WeKan 8.00-8.24 used Colorful Unicode Emoji Icons, versions before and after
  use mostly Font Awesome 4.7 icons.
- WeKan 8.00-8.06 had wrong raw database directory setting
  /var/snap/wekan/common/wekan and some cards were not visible, it was fixed at
  WeKan 8.07 where database directory is back to /var/snap/wekan/common and all
  cards are visible.

</details>

# Upcoming WeKan ® release

**In short:** Choose a product once, then select your import method.
You can paste a Jira Cloud board link and use one sign-in for projects
and attachments. The new **Hierarchy** view shows epics, tasks and
subtasks in an expandable tree.

This release adds the following features:

<details>
<summary><a href="https://github.com/wekan/wekan/commit/789de0b5fe12e3d9902901aae2db727fd3becf8d">Choose Calendar or Address Book under Sandstorm Radicale</a>. Thanks to xet7.</summary>

Choose Sandstorm → Radicale once, then select Calendar for events and
tasks or Address Book for contacts before choosing the ZIP backup.
Existing links still open the corresponding backup type.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/c827ed615ae4b96fc57fba6667a732fd97c52413">Choose file or API import under one product name</a>. Thanks to xet7.</summary>

Select monday.com or another service to see its import methods. Each
method shows only its own fields. For a saved monday.com API response,
choose File and select API (.json) as the type. Find Planka and
KanbanFlow under Kanban and project tools.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/c5dbb307b81bae34afd42d7324df7a222aae8bab">Choose the Jira import method before entering credentials</a>. Thanks to xet7.</summary>

Under Atlassian → Jira, choose File, Jira Cloud API or Jira Data Center
12.0.0 API. Site administrators can also select Jira Data Center 12.0.0
PostgreSQL. Each method shows its own fields. API imports reuse the same
sign-in for attachments. Separate attachment credentials appear only for
file imports.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/15f567a4175e6f3b1b44bbafaedf7ffddffc0005">Explore parent cards and subtasks in the Hierarchy board view</a>. Thanks to xet7.</summary>

Choose Board View → Hierarchy to follow parent links across lists.
Expand a branch to see its subtasks or select a card title to open it.
Each card appears once, with its list and issue type where available.
Existing WeKan boards and Jira imports can use the view immediately.

</details>

This release fixes the following bugs:

<details>
<summary><a href="https://github.com/wekan/wekan/commit/9b590a39992ca25937b90e31ca1c8f87d21f375d">Accept Jira XML with whitespace before the declaration</a>. Thanks to xet7.</summary>

Jira XML validation and import now handle a leading byte order mark
and whitespace the same way.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/4fd03d2d723d6f3387b79cc42721af6e8da8034c">Clear stale JSON warnings during API imports and order Jira columns by workflow category</a>. Thanks to xet7.</summary>

Entering API credentials no longer submits the pasted text form. Starting
an API import clears earlier file or text errors. New Jira project imports
group columns by To Do, In Progress and Done, keeping the original order
within each category.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/c32bbe81abc2588c4dcd9a7ef9558253975e9a0f">Fix HTTP 404 when listing projects from a Jira Cloud board link</a>. Thanks to xet7.</summary>

WeKan appended the REST API path to the board address. It now uses the
Jira Cloud site root for API requests and keeps installation paths such
as `/jira` for self-hosted Jira Data Center.

</details>

This release updates the server build:

<details>
<summary><a href="https://github.com/wekan/wekan/commit/5cce41c3ff26ac96024afdf35046bad052c47eae">Reduce optional database driver warnings in Rspack</a>. Thanks to xet7.</summary>

The server build skips missing-module warnings when the MongoDB or PostgreSQL
driver checks for a package it declares optional. The drivers still load
installed packages and use their usual fallbacks.

</details>

Thanks to above GitHub users for their contributions and translators for their translations.

# v14.22 2026-12-31 WeKan ® release

**In short:** Choose a **workspace** for a batch of boards. Import selected
**GitHub repositories** together and run the import again to add missing
items while keeping local edits.

This release adds the following new features:

<details>
<summary><a href="https://github.com/wekan/wekan/commit/7211aa91b9a9c881ed63fd6b8da704df79396a66">Choose repositories and a workspace for bulk imports</a>. Thanks to xet7.</summary>

Enter `wekan/wekan,wekan/wami` to import two repositories or `wekan` for the
whole organization. By default, GitHub boards go into a personal workspace
named for their owner. Enter a workspace name to group the whole batch there.
WeKan creates the workspace if needed. The same choice works for file batches,
API projects, Trello imports, split projects and multi-sheet workbooks.
The `api.py importboardsfrom` command accepts `--workspace NAME`.

A repeat GitHub import looks for a board you imported and still administer.
It adds missing issues, comments, files, releases, workflow rules and wiki
pages. Wiki imports now read the response headers correctly. If GitHub
limits requests, the job pauses before creating the next board. Resume after
the displayed reset time or supply a GitHub token with available quota.

</details>

This release fixes the following build issue:

<details>
<summary><a href="https://github.com/wekan/wekan/commit/7694170d91912dfcb0db8f6bb60c79501831ae8c">Allow the GitHub reimport URLs in the release check</a>. Thanks to xet7.</summary>

The release check now recognizes the two GitHub URLs used to identify
repositories and older release cards. The exceptions apply only to the
GitHub importer.

</details>

This release updates the following tests:

<details>
<summary><a href="https://github.com/wekan/wekan/commit/3365b1b1b81d2aa2f2f6684f0c316131a9dcbef7">Check bookmark import permissions and Trello attachment limits</a>. Thanks to xet7.</summary>

The tests verify that disabling imports blocks bookmarks even when exports
remain enabled. They also stream attachments in chunks to check the default
and custom byte limits.

</details>

Thanks to above GitHub users for their contributions and translators for their translations.

# v14.21 2026-12-31 WeKan ® release

**In short:** **Version Control** history now shows custom field names
and values. The database guide explains the **MongoDB 4.4** minimum
for direct connections since WeKan 14.20. Older servers can supply data
for migration to a newer MongoDB server or to a database through **FerretDB**.

This release fixes the following bug:

<details>
<summary><a href="https://github.com/wekan/wekan/commit/228bd1a58c0ce206dd3633bbd472c9d4a89f5034">Show custom field values in History</a>. Thanks to xet7.</summary>

The Details column showed `[object Object]` for each custom field. It now
pairs saved values with current field names and shows dropdown choice names
when available.

</details>

This release updates the following documentation:

<details>
<summary><a href="https://github.com/wekan/wekan/commit/8f292e6ebb7beaa227a73790fe771ef7c35ee4c2">Clarify MongoDB requirements and migration options</a>. Thanks to xet7.</summary>

The README and Compose instructions cover both the application and oplog
connections. The [database guide](https://wekan.fi/docs/Databases/Supported/)
distinguishes the driver minimum from the versions tested with WeKan.

</details>

Thanks to above GitHub users for their contributions and translators for their translations.

# v14.20 2026-12-31 WeKan ® release

**In short:** **Meteor 3.6.5-beta.0** keeps server code out of browser
bundles and limits memory use when decompressing WebSocket messages.
Changing a password now revokes outstanding account recovery, enrollment
and email verification links. **Snap and Sandstorm** installations already
using FerretDB need no new migration. If you use an external MongoDB server,
check that both the application and oplog servers run **MongoDB 4.4 or newer**
before upgrading.

This release updates the following dependencies:

<details>
<summary><a href="https://github.com/wekan/wekan/commit/32b09764185672e4ac07ff35ece87aa4258c44a2">Update ws to 8.23.4 in development tools and Bun builds</a>. Thanks to dependabot and xet7 !</summary>

The update fixes two WebSocket denial-of-service issues. Parsing frames
could block the event loop
([GHSA-25qv-j4h4-x525](https://github.com/advisories/GHSA-25qv-j4h4-x525)),
and decompression could continue after a message exceeded the payload limit
([GHSA-8862-65x6-997w](https://github.com/advisories/GHSA-8862-65x6-997w)).
The npm lockfile moves from 8.23.2 and the Bun transport from 8.23.0.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/b5dcc287c2c8d8075ca55985135f092a885148ac">Update Meteor and Rspack for account and browser security fixes</a>. Thanks to the Meteor team and xet7 !</summary>

The [Meteor beta](https://forums.meteor.com/t/security-and-regression-fixes-in-meteor-3-6-5-beta-0-3-5-8-beta-0-and-3-4-7-beta-0/65004)
uses MongoDB driver 7.10.0. WeKan's local DDP and allow-deny packages
include the upstream fixes. Shared helpers for card copies, swimlane
labels and board membership now live in the models directory so Rspack
can include them in the browser.

**Snap** and **Sandstorm** continue to use FerretDB v1 with SQLite by
default. Older installations still use separate migration tools to read
the old databases. Snap can migrate bundled MongoDB 3.2 and 7 data.
Sandstorm first converts Niscu (MongoDB 2.x) data to MongoDB 3.0, then
imports the MongoDB 3.0 data into FerretDB.

If your Snap uses an external MongoDB server older than 4.4, upgrade that
server before refreshing WeKan. The bundled migration tools only handle
local data.

All 52 checks in seven Snap and Sandstorm test suites passed.
They did not run a full upgrade of an installed Snap or a Sandstorm grain.

</details>

Thanks to above GitHub users for their contributions and translators for their translations.

# v14.19 2026-12-31 WeKan ® release

**In short:** Linked card assignments now return the saved members and
assignees. Repeated ownership transfers select the active administrator,
and old invitations cannot restore a former owner's membership.
Windows builds skip macOS application links, and queued RISC-V snaps
get a second wait on a fresh runner.

This release updates dependencies:

<details>
<summary><a href="https://github.com/wekan/wekan/commit/19d41e124e">Update glob to 15.0.20 in WeKan and Jade tooling</a>. Thanks to xet7 !</summary>

The application and Jade's development tools now use a version that
escapes directory names when excluding child matches
(<a href="https://github.com/advisories/GHSA-ph72-6qx5-m2gq">CVE-2026-162270</a>).

</details>

This release fixes the following bugs:

**Cards and boards** — REST assignments, ownership transfers and invitations.

<details>
<summary><a href="https://github.com/wekan/wekan/commit/aa645ce22f">Return saved assignments for linked cards</a>. Thanks to AhmedLukman and xet7 !</summary>

Adding or removing a member or assignee through a link returns the source
card's updated lists and keeps the link's ID. The server checks the source
card's permissions and the restrictions on both lists.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/fc5f2cb483">Keep assignment changes on the list that granted access</a>. Thanks to xet7 !</summary>

If the card moves to another list or board during the permission checks,
the REST request stops without changing assignments at the new location.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/d41faea41f">Transfer the active board administrator role</a>. Thanks to AhmedLukman and xet7 !</summary>

An inactive entry for the same person could leave the previous owner in
charge. Transfers now use the active administrator entry and report which
boards were completed if another membership change interrupts the operation.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/7f4b79462f">Prevent stale membership edits after ownership transfers</a>. Thanks to xet7 !</summary>

Member and role changes check that the board still has the same members
before writing. Accepting an invitation clears the notification without
restoring a membership removed since the invitation was sent.

</details>

**Release builds** — Windows desktop packages and RISC-V snaps.

<details>
<summary><a href="https://github.com/wekan/wekan/commit/e19846ae1f">Skip macOS application bundles on Windows</a>. Thanks to xet7 !</summary>

The Windows Node.js and Bun builds now unpack the Lazarus sources without
trying to create four dangling symbolic links in the macOS IDE bundles.
Archive verification and extraction errors still stop the build.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/d39496b20f">Resume a queued RISC-V snap on a fresh runner</a>. Thanks to xet7 !</summary>

If Launchpad is still pending after 330 minutes, a second job reconnects
to the build for the same tag. The final store check waits for that job.
A second timeout remains visible for a manual retry.

</details>

Thanks to above GitHub users for their contributions and translators for their translations.

# v14.18 2026-12-30 WeKan ® release

**In short:** Automatic OpenDocument previews now stop before oversized
text can exhaust server memory. Windows desktop packaging uses 7-Zip,
and the security downloader can retrieve colored logs during a release.

This release fixes the following CRITICAL SECURITY ISSUE of [OdfTextBleed](https://wekan.fi/hall-of-fame/odftextbleed/):

<details>
<summary><a href="https://github.com/wekan/wekan/commit/0522c6c49f">Bound OpenDocument preview text while parsing</a>. Thanks to PH-Duong and xet7 !</summary>

Security Core limits each paragraph, heading and expanded spreadsheet
row to 1,048,576 UTF-16 code units. The preview keeps completed rows
and marks the result as truncated. Admin Panel → Problems groups these
events without storing document text. The original file stays intact.

</details>

and fixes the following bugs:

**Release builds** — Windows packaging and job log collection.

<details>
<summary><a href="https://github.com/wekan/wekan/commit/f6d2156c6b">Extract the Windows desktop build tool with 7-Zip</a>. Thanks to xet7 !</summary>

The Windows and Bun jobs now extract the verified compiler helper
with 7-Zip and check that the executable exists before running it.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/fa06c3af65">Recover colored job logs during an active release</a>. Thanks to xet7 !</summary>

When GitHub CLI refuses terminal escape sequences, the downloader
retries with captured output and removes terminal controls before
saving the log and its last 200 lines.

</details>

# v14.17 2026-12-30 WeKan ® release

**In short:** Invited users stay signed in after setting their first password.
If an invitation link has expired, WeKan shows the link error instead of
telling the user that their account does not exist. A **minimatch security
update** limits CPU use when compiling patterns. Release builds also fix
desktop and Android packaging and reduce the size of Sandstorm AOT grains.

This release fixes the following bugs:

<details>
<summary><a href="https://github.com/wekan/wekan/commit/5a9a0a4f63">Keep invited users signed in after enrollment</a>. Thanks to Chemist0601 and xet7 !</summary>

Meteor uses the same method for enrollment and password resets. WeKan now
keeps the session created for the matching invitee. Resetting an existing
password still signs out every session.

Rejected enrollment and reset links no longer count as password guesses
for an unknown user. The form shows the original token error.

Fixes <a href="https://github.com/wekan/wekan/issues/7086">#7086</a>.

</details>

This release updates dependencies:

<details>
<summary><a href="https://github.com/wekan/wekan/commit/63eda77cb4">Update minimatch to 11.0.31 in WeKan, ExcelJS and Jade</a>. Thanks to dependabot and xet7 !</summary>

The three lockfiles now include the fix for excessive CPU use during
pattern compilation (<a href="https://github.com/advisories/GHSA-p9q2-3w37-w9wr">CVE-2026-162207</a>).

</details>

This release improves packaging:

<details>
<summary><a href="https://github.com/wekan/wekan/commit/492c3a5692">Repair desktop and Android builds and shrink Sandstorm AOT packages</a>. Thanks to xet7 !</summary>

Windows builds extract the compiler directly. Intel Mac builds use the
same deployment target as Apple Silicon. OpenBSD and Linux builds can
ship the headless server when Free Pascal is unavailable. Android keeps
the launcher permissions set on the build host.

Sandstorm AOT packages compress the translation files and omit the server
scripts already compiled into Bun. The browser receives the original JSON
at the same address.

</details>

# v14.16 2026-12-29 WeKan ® release

**In short:** WeKan checks whole-list edits, deletions and restores against
the same access policy in Meteor. Archived and deleted boards refuse these
changes. WeLite and WeNe can now generate card settings from the same
field definitions as WeKan. A stale comment form no longer causes
WeKan to disable the account after a card moves to another board.

This release adds the following new features:

<details>
<summary><a href="https://github.com/wekan/wekan/commit/9052ef36b9">Share card settings and common operations across WeKan clients</a>. Thanks to xet7.</summary>

WeKan Core provides a portable card field catalog, including section order,
labels and visibility defaults. WeLite uses it for both card layouts.
WeNe uses it to generate the fields for its offline SQLite editor.

The Meteor application shares date handling, export checks, validation,
board repairs, notification settings and rule presets. The compatibility
APIs share batch reads. Checklist and subtask forms use one submit handler.

The [Core guide](releases/core/README.md) explains how to generate the tables and find repeated code.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/fb4592681d">Check whole-list changes with WeKan Security Core in Meteor</a>. Thanks to xet7.</summary>

Direct list updates and removals, soft deletion and restoration require
board-wide write access. Assigned-only roles cannot change a whole list.
The check uses current custom role capabilities and preserves instance
editing grants. List-specific restrictions still apply.

The JavaScript policy agreed with the FreePascal, SPARK Ada and Python
models on all 67,584 inputs. Tests cover revoked members, custom roles,
archived boards and list locks.

</details>

This release fixes the following bug:

<details>
<summary><a href="https://github.com/wekan/wekan/commit/004a8928f1">Keep accounts active when a comment form refers to a moved card</a>. Thanks to AhmedLukman and xet7.</summary>

If a card moves to another board while its comment form is open, WeKan
rejects the stale comment and keeps the account active. The server still
checks that the card belongs to the requested board before writing.

</details>

Developer changes:

<details>
<summary><a href="https://github.com/wekan/wekan/commit/f3c58a9147">Share Meteor handlers and import and export helpers</a>. Thanks to xet7.</summary>

The [Core audit](releases/core/README.md#audit-repeated-code) identified
44 remaining groups of repeated functions. Card popups, checklist updates,
attachment handling and report controls now share their implementations.
The server keeps one copy of the comment activity handler.

Tests cover format-specific CSV quoting, administrator access, file cleanup
and the difference between board exports and viewer-scoped charts.

</details>

Thanks to above GitHub users for their contributions and translators for their translations.

# v14.15 2026-12-29 WeKan ® release

**In short:** WeKan launchers keep configured URLs out of startup logs.
Bun still shows the local address when it generates one.

This release fixes the following SECURITY ISSUES found by GitHub CodeQL code scanning:

<details>
<summary><a href="https://github.com/wekan/wekan/commit/27274e325d">Keep credentials and tokens in configured URLs out of startup logs</a>. Thanks to GitHub CodeQL and xet7.</summary>

The Bun, standalone and development launchers no longer print the configured
ROOT_URL. WeKan still receives the full value from the environment or Bun
settings. The development launcher also omits the database URL. This changes
normal startup output, so there is no blocked attempt to record in Admin
Panel → Problems.

</details>

Thanks to above GitHub users for their contributions and translators for their translations.

# v14.14 2026-12-29 WeKan ® release

**In short:** WeKan Desktop brings server controls and logs to a native
window on supported standalone platforms. Bun bundles start with local
SQLite by default. Board members can export attachments with an API token.

This release adds the following new feature:

<details>
<summary><a href="https://github.com/wekan/wekan/commit/1d32e19871">Manage standalone WeKan with a native desktop window and tray icon</a>. Thanks to xet7.</summary>

The Lazarus dashboard replaces the Mac log window and browser settings
page. Start, stop or restart the local server, edit settings and view logs.
Open WeKan still opens the board in your browser. Release All and Release
All Missing package the dashboard for supported desktop targets. Termux
and systems without a suitable compiler keep the command-line launcher.

Bun ZIP, AOT and single-file launchers start the bundled FerretDB with
SQLite unless you set `MONGO_URL`. Tests exercise both database choices
and check that the dashboard saves settings and stops its child processes.

</details>

This release fixes the following bug:

<details>
<summary><a href="https://github.com/wekan/wekan/commit/c3415e24a3">Respect board access when exporting attachments with a Bearer token</a>. Thanks to AhmedLukman and xet7 !</summary>

Individual JSON exports now check the signed-in user's board permissions.
The earlier administrator filter rejected ordinary board members and could
disable their login. The browser test compares token and session exports,
checks continued API access and covers anonymous users and nonmembers.

</details>

Thanks to above GitHub users for their contributions and translators for their translations.

# v14.13 2026-12-29 WeKan ® release

**In short:** WeKan checks empty notification queues less often, reducing
database work on idle servers. New outgoing mail wakes the local worker.

This release fixes the following bugs:

<details>
<summary><a href="https://github.com/wekan/wekan/commit/50e668297f">Reduce idle database queries from notification workers</a>. Thanks to F-Stop and xet7 !</summary>

After repeated empty checks, tray and activity recovery and legacy email
migration wait up to 30 seconds between scans. The outgoing mail worker
waits up to five seconds. Together these workers schedule 18 checks per
minute at idle with the default settings, down from 240. An explicit
ACTIVITY_NOTIFICATION_RECOVERY_INTERVAL_MS still sets a fixed interval.
See [#7083](https://github.com/wekan/wekan/issues/7083).

</details>

# v14.12 2026-12-29 WeKan ® release

**In short:** Two **security fixes** protect private automation settings
and enforce list permissions when closing or reopening issues. Release
builds improve macOS signing, Sandstorm startup checks and the wait for
riscv64 Snaps. The **Veps** translation now covers account deletion,
imports and bookmarks. **Swedish and Occitan** now use the correct
administrator label on boards and in impersonation reports. Maintainers can
sign macOS packages locally without waiting for a hosted runner.

This release fixes the following CRITICAL SECURITY ISSUE of [RuleLinkBleed](https://wekan.fi/hall-of-fame/rulelinkbleed/):

<details>
<summary><a href="https://github.com/wekan/wekan/commit/8362d90ecf">Protect automation links and private action settings</a>. Thanks to sec-reex and xet7 !</summary>

Rule links now go through the server methods that check access. Scheduled
triggers select rules on their own board. The REST API checks access to
another board before showing its action settings. Admin Panel / Problems
records attempts to link rule components directly.

</details>

This release fixes the following CRITICAL SECURITY ISSUE of [IssueListBleed](https://wekan.fi/hall-of-fame/issuelistbleed/):

<details>
<summary><a href="https://github.com/wekan/wekan/commit/8c35e8907f">Respect list restrictions when closing or reopening an issue</a>. Thanks to sec-reex and xet7 !</summary>

Version Control checks the destination before moving or restoring a card.
A refused reopen leaves the issue archived. Ordinary use can reach this
refusal, so it does not generate an alert in Admin Panel / Problems.

</details>

This release improves packaging:

<details>
<summary><a href="https://github.com/wekan/wekan/commit/ebcef76320">Keep the temporary macOS signing identity available during packaging</a>. Thanks to xet7 !</summary>

Hosted builds add the temporary keychain to the search list and restore
the runner’s previous list on exit, including after a signing failure.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/26563a23a1">Provide writable storage during the Sandstorm Bun AOT startup check</a>. Thanks to xet7 !</summary>

The probe creates a temporary data directory and removes it on exit.
It still requires the compiled database driver to reach server selection.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/9a66b22de7">Allow more time for riscv64 Snap builds</a>. Thanks to xet7 !</summary>

The release workflow waits up to 330 minutes for Launchpad on riscv64.
Other architectures keep the 285-minute limit.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/eb9687775b">Sign macOS packages on a local Mac</a>. Thanks to xet7 !</summary>

The Releases menu signs a copy of a WeKan disk image, bundle ZIP or
executable with the local Developer ID Application certificate. Supplying
a notarytool profile also sends the copy to Apple for notarization.
Tests check team selection, rejection and the final checksum.

</details>

This release improves translations:

**Languages updated:** Occitan, Swedish and Veps

<details>
<summary><a href="https://github.com/wekan/wekan/commit/7d3e64460a">Correct Veps interface labels</a>. Thanks to xet7 !</summary>

Account deletion, bookmarks, import and export actions, and storage
settings now use Veps terms where the catalog contained Zulu text.
Tests check the corrected labels and their placeholders.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/d6f0aade73">Correct administrator labels in Swedish and Occitan</a>. Thanks to xet7 !</summary>

The board role and impersonation report now use “Administratör” in Swedish
and “Administrator” in Occitan. A regression test checks both labels and
their formatting tokens against the source.

</details>

# v14.11 2026-12-28 WeKan ® release

**In short:** Board search now finds matching cards on large boards without
filtering first. Full releases now publish the standard WeKan package to the
**Sandstorm App Market** and submit the Docker version to the **UCS App
Center** for review.

This release adds the following new feature:

<details>
<summary><a href="https://github.com/wekan/wekan/commit/41dea8b3eb">Automate Sandstorm and UCS submissions in the full release workflow</a>. Thanks to xet7 !</summary>

Sandstorm receives the standard .spk attached to that release. Publishing
the Bun AOT package remains a manual choice. Once Docker publishing succeeds,
the configured UCS workflow uploads and verifies a draft for the same
version. Testing and Univention approval still precede public availability.

</details>

and fixes the following bug:

<details>
<summary><a href="https://github.com/wekan/wekan/commit/2a99e2d3f4">Find cards beyond the visible lists in board search</a>. Thanks to cmagnuson-magfin and xet7 !</summary>

On large boards, the search sidebar could show only the matches already
loaded in the browser. It now loads matching cards in batches, including
those farther down a list, without requiring a text filter first.

</details>

Thanks to above GitHub users for their contributions and translators for their translations.

# v14.10 2026-12-28 WeKan ® release

**In short:** Shared profiles no longer reveal how other users sign in or
when they last connected. **macOS** downloads for Apple Silicon and Intel
now go through Developer ID signing and Apple notarization. Disk images
carry the approval ticket so Gatekeeper can verify it offline.
**Recurring cards and checklist resets** keep their scheduled hour,
including after an upgrade.

This release fixes the following CRITICAL SECURITY ISSUE of [LoginMetadataBleed](https://wekan.fi/hall-of-fame/loginmetadatableed/):

<details>
<summary><a href="https://github.com/wekan/wekan/commit/e3dcd66f68">Keep login metadata out of shared profiles</a>. Thanks to ch-ammar-abid and xet7 !</summary>

Profile previews exposed the sign-in method and last connection time of
other users. Board members now see the imported marker only for placeholder
accounts, so Remap User still works without exposing real sign-in methods.

</details>

and adds the following new features:

<details>
<summary><a href="https://github.com/wekan/wekan/commit/5d5a689e8b">Sign and notarize Mac apps, ZIP contents and single-file executables</a>. Thanks to xet7 !</summary>

The release workflows sign native code in Node.js, Bun and Bun AOT bundles
and submit each distribution to Apple before upload. A rejected file stays
off the release while independent builds continue. Checksums cover the
final downloads. Standalone executables rely on Apple's online tickets.

</details>

This release fixes the following bugs:

<details>
<summary><a href="https://github.com/wekan/wekan/commit/7a491dfb3a">Keep recurring cards and checklist resets on their scheduled hour</a>. Thanks to marden-melo and xet7 !</summary>

The hourly jobs now record the scheduled time. Small differences in when
the jobs start could previously delay a copy or reset by an hour.
See [#7081](https://github.com/wekan/wekan/pull/7081).

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/7bb8b141c3">Keep existing schedules on time after upgrading</a>. Thanks to marden-melo and xet7 !</summary>

At the scheduled second, a fractional second left by an earlier job no
longer delays the next run. The first run still waits the full interval
from creation.

</details>

Thanks to above GitHub users for their contributions and translators for their translations.

# v14.09 2026-12-28 WeKan ® release

**In short:** Releases now include a standard **Sandstorm** package and an
experimental **Bun AOT** package. Release recovery can rebuild either package
independently. Separate App Market workflows keep the two variants apart.

This release adds the following new features:

<details>
<summary><a href="https://github.com/wekan/wekan/commit/39584b44c8">Build both Sandstorm packages during a full release and recover missing packages</a>. Thanks to xet7 !</summary>

The full release builds `wekan-<VERSION>-sandstorm.spk` and
`wekan-<VERSION>-sandstorm-aot.spk` in parallel. Recovery checks each
filename and builds missing packages from the requested release tag.
Tags through v14.08 only need the standard package.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/8269d4502c">Build and publish Bun AOT packages for Sandstorm</a>. Thanks to xet7 !</summary>

Run `sandstorm-aot.yml` to attach a timestamped `-aot.spk` file to the
newest GitHub release. The grain uses Node.js for database migrations
and starts the compiled WeKan server with Bun. The manual
`sandstorm-store-aot.yml` workflow selects the newest AOT package on the
chosen release and publishes it as `wekan-<VERSION>-aot.spk`.

</details>

Thanks to above GitHub users for their contributions and translators for their translations.

# v14.08 2026-12-28 WeKan ® release

**In short:** Members of private boards can now use **Bearer tokens** to
download CSV, TSV and Excel files with the same permissions as in the
export menu. New **Sandstorm** boards are visible by default to everyone
with access to the grain, including anonymous readers. Translated **Website**
view instructions give the exact list and swimlane names to use.

This release fixes the following bugs:

**Exports** - Board permissions apply to downloads through the API.

<details>
<summary><a href="https://github.com/wekan/wekan/commit/f82897f930">Allow private board members to export CSV, TSV and Excel files with Bearer tokens</a>. Thanks to AhmedLukman and xet7 !</summary>

Board and card exports previously required site administrator privileges
for these requests. WeKan now checks the signed-in user's board permissions.
Tests compare the downloaded data with the export menu results and check
that anonymous visitors, nonmembers and users limited to assigned cards
cannot download the private board's data.

</details>

**Sandstorm** - Grain visitors can find boards shared with them.

<details>
<summary><a href="https://github.com/wekan/wekan/commit/12a46dad1e">Show shared boards to anonymous and signed-in Sandstorm grain visitors</a>. Thanks to ocdtrekkie and xet7 !</summary>

Anonymous visitors see Public Boards. Signed-in visitors see shared boards
in All Boards. To share an existing private board with everyone who can
open the grain, change its visibility to Public. Private boards keep their
current access rules, and viewing a board does not grant edit rights.

</details>

and adds the following regression test:

<details>
<summary><a href="https://github.com/wekan/wekan/commit/5e64424b96">Check that promoting a Sandstorm visitor grants admin rights only on the selected board</a>. Thanks to xet7 !</summary>

The test promotes a signed-in visitor from the board sidebar and checks
that they can change the board's visibility after reloading. It also checks
that they remain outside a second board and gain no site administrator role.

</details>

and improves translations:

**Languages updated:** Bashkir, Cornish, Dutch, Flemish, Latvian, Lithuanian,
Macedonian, Manx, Norwegian Bokmål, Occitan, Swedish, Tatar, Ukrainian,
Venetian, Veps and Yiddish

<details>
<summary><a href="https://github.com/wekan/wekan/commit/39f3143f05">Keep Published and Pages literal in translated Website view instructions</a>. Thanks to xet7 !</summary>

Name the list `Published` to show only cards from that list. Without a
recognized publication list, cards from every active list can appear.
Name the swimlane `Pages` to put its cards in the site menu.

</details>

Thanks to above GitHub users for their contributions and translators for their translations.

# v14.07 2026-12-28 WeKan ® release

**In short:** The **Yiddish** Board View menu and related help now use the same
Yiddish name. The translation checker accepts the standalone **3D** label.
The build menus put Git commands under **1** and release shortcuts under **6**.

This release improves the build menus:

<details>
<summary><a href="https://github.com/wekan/wekan/commit/61cb0d7759">Put Git and release shortcuts first in build menus 1 and 6</a>. Thanks to xet7 !</summary>

On Unix and Windows, choose 1 then 1 for git pull or 1 then 2 for git push.
Choose 6 then 1 for Release All or 6 then 2 for Release All Missing.

</details>

and improves translations:

**Languages updated:** Yiddish

<details>
<summary><a href="https://github.com/wekan/wekan/commit/91961124ff">Use Yiddish throughout the Board View menu and help</a>. Thanks to xet7 !</summary>

The menu, shop note and 3D help now use ברעט־אָנבליק. Translation checks
keep the standalone 3D label and still check the surrounding text and
placeholders.

</details>

# v14.06 2026-12-28 WeKan ® release

**In short:** The Kanban application loads smaller language files. Website
translations now live in wekan.fi, which still receives shared labels
from WeKan. You can also choose the website and search language by its
native name. Experimental Bun AOT builds now compile the WeKan application,
Meteor packages and their npm entry points.

This release fixes the following build issue:

<details>
<summary><a href="https://github.com/wekan/wekan/commit/a6286b7e27">Compile the Meteor application and package code in Bun AOT builds</a>. Thanks to dupontbertrand, hexsprite and xet7 !</summary>

The Bun workflow records the server files and npm requests for each
Meteor package. Each target resolves its dependencies and loads the compiled
application from the executable. Startup tests hide the application,
package directories and MongoDB driver entry file before launch. The
build restores them for the regular Bun launcher before packaging.
Keep the whole bundle together for native modules and runtime assets.

See the [Meteor forum discussion](https://forums.meteor.com/t/64775/20).

</details>

This release improves translations:

<details>
<summary><a href="https://github.com/wekan/wekan/commit/d1ba7f6501">Keep website translations out of the Kanban language files</a>. Thanks to xet7 !</summary>

Each application catalog drops 1,598 website entries. Releases refresh
shared labels without overwriting the website’s own translations.
Translation imports also skip old copies of the website entries.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/0d9b51a8b4">Share native language names with the website</a>. Thanks to xet7 !</summary>

The release script includes each language’s own name in the website
language registry. Visitors can choose a language even when the browser
reports a different one. This choice leaves their Kanban profile unchanged.

</details>

# v14.05 2026-12-27 WeKan ® release

**In short:** Converting HTML to Markdown now keeps bold, italic and
span text on the same line as the surrounding words.

This release fixes the following editor bug:

<details>
<summary><a href="https://github.com/wekan/wekan/commit/83e959e823">Keep inline Markdown formatting on one line</a>. Thanks to Chostakovitch and xet7 !</summary>

The bundled converter now matches version 1.0.4 of the standalone npm
package. WeKan 14.04 already included the security fix for MarkupBleed.
The standalone npm version 1.0.3 still needs the security update.

</details>

# v14.04 2026-12-27 WeKan ® release

**In short:** Incomplete HTML no longer stalls the editor during Markdown
conversion. The 3D elevator shows the active light and attendance beside
each occupied room. Empty rooms show only their names.

This release fixes the following CRITICAL SECURITY ISSUE of [MarkupBleed](https://wekan.fi/hall-of-fame/markupbleed/):

<details>
<summary><a href="https://github.com/wekan/wekan/commit/ef5e37d9e6">Prevent incomplete HTML from stalling Markdown conversion in the editor</a>. Thanks to salemalem and xet7 !</summary>

The bundled HTML converter now scans forward through each formatting
pass. It preserves unmatched tags and only generates Markdown headings
for HTML heading levels one through six.

</details>

and improves the 3D workspace menu:

<details>
<summary><a href="https://github.com/wekan/wekan/commit/facfaf84b9">Show the active light and attendance beside occupied rooms in the 3D elevator</a>. Thanks to xet7 !</summary>

The circle follows the room’s traffic light while the elevator menu
stays open. When the last participant leaves, the circle disappears.

</details>

# v14.03 2026-12-27 WeKan ® release

**In short:** Tall avatar photos in 3D rooms now show the mouth above the
shirt collar. Square photos keep their existing crop. Board admins can
open public boards in read-only 3D or hide the room. Visitors can choose
among the views available to them. Distant corridor doors stay visible
while walking. Occupied rooms show a count above the door in the colour
members choose on the traffic light. Red keeps newcomers at the door.
Green and yellow let them enter directly. A sign above the vase tells
members what public visitors see. File checks can finish large inventories
and show which reads failed.

This release improves file reports and the 3D board view:

<details>
<summary><a href="https://github.com/wekan/wekan/commit/d02c91d7a2">Keep the lower face visible on tall portraits in 3D rooms</a>. Thanks to xet7 !</summary>

The avatar fits the portrait width to the head and draws the face in
front of the shirt. The head stays connected to the collar.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/5f28ed0407">Let visitors choose public board views and admins hide a default 3D room</a>. Thanks to xet7 !</summary>

Signed-out visitors get a view menu when more than one view is available.
When an admin hides a public 3D default in Board Settings, WeKan chooses
Swimlanes or another visible view in the same update. If 3D is the only
public view, enable another first. Members keep their own settings.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/146be38f4e">Keep distant 3D corridor doors visible while walking and turning</a>. Thanks to xet7 !</summary>

Doors beyond the nearest two rows stay in view. Very large workspaces
keep a limited number of doors mounted in each direction.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/114ea6dceb">Stream file checks and report incomplete coverage</a>. Thanks to xet7 !</summary>

The full file audit reads local files in chunks and uses a temporary
SQLite index. It can continue beyond two minutes and 256 MiB of reads.
Admins can see how many files and checksums completed. Individual read
failures leave the other checks running and appear in the report.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/e1214030e7">Show meeting attendance and shared traffic lights in 3D rooms</a>. Thanks to xet7 !</summary>

Click the red, yellow or green lamp beside the count in the window.
The sign above the corridor door follows the selected colour. Each
member counts once across tabs. When the last member leaves, the sign
disappears and the next meeting starts green.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/d4879910b4">Keep new arrivals outside red 3D rooms and show who knocks</a>. Thanks to xet7 !</summary>

When the light is red, selecting 3D places newcomers in the corridor
facing the board’s door. A click on the door shows a temporary notice
above the vase inside. Choose yellow or green to let people enter.
Board permissions and access to other views stay the same.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/33209cce39">Show a single door for closed public rooms and explain visitor access above the vase</a>. Thanks to xet7 !</summary>

On a public board, a red light leaves a newcomer facing the door
without 3D navigation controls. Click the door to knock or enter once
the light changes. Inside, members can click the visibility sign to see
the default and available views for signed-out visitors.

</details>

# v14.02 2026-12-27 WeKan ® release

**In short:** Removing a shared custom field from one board keeps the
field and its values on other boards. Editing the shared definition or
its dropdown options requires write access on every linked board.

This release fixes the following CRITICAL SECURITY ISSUE of [SharedFieldBleed](https://wekan.fi/hall-of-fame/sharedfieldbleed/):

<details>
<summary><a href="https://github.com/wekan/wekan/commit/a35891f837">Protect shared custom fields across boards</a>. Thanks to carfeii and xet7 !</summary>

A board member could change a shared field on another board without
permission. Board removal now detaches the field locally. The server
checks all affected boards before editing a shared definition and logs
refused shared edits in Admin Panel → Problems → Security.

</details>

and updates the following bundled dependencies:

<details>
<summary><a href="https://github.com/wekan/wekan/commit/2662f483fa">Update the CSS minifier dependencies shipped in release bundles</a>. Thanks to xet7 !</summary>

The release build installs domutils 4.1.2 after svgo and updates
postcss-selector-parser to 6.1.6. This covers the six package findings
in the Artifact Hub report for the v13.99 image.

</details>

# v14.01 2026-12-27 WeKan ® release

**In short:** Site administrators can review all duplicate card numbers,
restore confirmed repairs from private backups and assign administrators
to boards and templates that need one.

This release improves the Problems reports and repairs:

<details>
<summary><a href="https://github.com/wekan/wekan/commit/3ea30de3c1">Review complete data health findings, recover repairs and assign missing board administrators</a>. Thanks to xet7 !</summary>

The overall check streams findings into the ZIP, counts archived copies
separately, runs a file audit and reports Node memory and error categories.
Fix all can renumber open cards, convert broken links to ordinary cards,
repair inconsistent fields and back up orphaned records before removal.
Files that cannot be backed up stay in place. The new administrator table
supports member avatars, user search and confirmed assignments by type.

</details>

# v14.00 2026-12-26 WeKan ® release

**In short:** Full and continuous backups work with the updated MongoDB
Node.js driver. Database migration keeps the source driver's handling of
document types when copying records to the destination.

This release updates the following dependencies:

- **mongodb 7.10.0 → 8.0.0** — driver, also 7.10.1 → 8.0.0 in tests.
- **bignumber.js 9.3.1 → 11.1.5** — decimal fields and shop prices.
- **sax 1.6.1 → 2.0.0** — XML parsing for Jira imports.
- **@aws-sdk/client-s3 3.1192.0 → 3.1197.0** — S3 storage.
- **imapflow 2.12.2 → 2.15.2** — incoming email.
- **filesize 11.0.36 → 11.0.40** — readable file sizes.
- **highlight.js 11.12.0 → 11.13.0** — code highlighting.
- **dhtmlx-gantt 10.1.1 → 10.1.2** — Gantt charts.
- **@babel/parser 8.1.6 → 8.1.9** — JavaScript parsing.
- **@swc/core 1.16.30 → 1.16.32** — compilation.
- **@playwright/test 1.66.0 → 1.66.1** — browser tests.
- **softprops/action-gh-release 3.0.6 → 3.1.0** — release workflow.

Thanks to dependabot.

This release fixes backups and database migration:

<details>
<summary><a href="https://github.com/wekan/wekan/commit/6a3df68630">Keep backups and migrations compatible with the MongoDB driver</a>. Thanks to xet7 !</summary>

BSON 8.0.0 matches the standalone driver so full backups can preserve
binary data, object IDs and large integers. Continuous backups use the
timestamp's seconds and increment to save and resume the oplog position.
Database migration uses Meteor's driver for both connections.

</details>

This release improves testing:

- [Keep deadline tests on their local transport when a proxy is configured](https://github.com/wekan/wekan/commit/a7c1cb4ead). Thanks to xet7.

Thanks to above GitHub users for their contributions and translators for their translations.

# v13.99 2026-12-26 WeKan ® release

**In short:** Players in the 3D board view stand out against the wooden
floor with black outlines and shoes that match their shirts. Walking
down a corridor now brings the entire scene closer with each step.
Doors show the colours or background images of the boards behind them.

This release improves the 3D board view:

<details>
<summary><a href="https://github.com/wekan/wekan/commit/08667f5785">Recognise boards by their 3D corridor doors</a>. Thanks to xet7 !</summary>

Doors use the destination board's theme, including custom colours and
gradients. On image backgrounds, a theme-coloured label behind the
outlined board name keeps it readable.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/4723fc03c0">Walk through the whole 3D corridor</a>. Thanks to xet7 !</summary>

The corridor grows with the number of door pairs. The floor, ceiling,
walls, doors and elevators share one camera movement. Windows and their
furnishings keep their positions relative to the doors.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/4ce72aa217">Frame avatar faces above the 3D shirt</a>. Thanks to xet7 !</summary>

The 3D view crops the sides and bottom of portrait photos to keep
photographed collars out of the player's shirt. Other views keep the
original avatar.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/e384da254b">Keep transparent avatar backgrounds in 3D</a>. Thanks to xet7 !</summary>

The room shows through transparent areas around the player's head.
Initials keep their own background colour.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/954d8c7b5e">Outline shirts, arms and shoes in the 3D board view</a>. Thanks to xet7 !</summary>

Each shoe faces the viewer and moves with its leg. Both shoes use the
player's shirt colour, with a black edge around each rounded toe.

</details>

# v13.98 2026-12-26 WeKan ® release

**In short:** Administrators can check data health, inspect broken links,
run repairs and download diagnostic ZIPs in **Problems**. Private restore
points protect records removed by repairs. Folding the board header keeps
the avatar and sidebar menu on the top row on narrow screens.

This release improves the board header, diagnostics and recovery:

<details>
<summary><a href="https://github.com/wekan/wekan/commit/eaac240583">Remove extra space above the 3D board controls on iPad</a>. Thanks to xet7 !</summary>

On iPad the 3D view keeps the header in the page layout in both
mobile and desktop modes. The room follows the visible window height
when the browser toolbar changes size.
[iPhone and other devices keep the previous layout](https://github.com/wekan/wekan/commit/a6fee142e6).

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/ae241376df">Save Problems reports and restore data after repairs</a>. Thanks to xet7 !</summary>

Summary shows progress and the latest check and repair ZIPs. All logs
lists older runs, failures and private backups. Diagnostic reports omit
personal details. Private backups retain the original data and downloads
are logged. Repairs that remove records require separate confirmation.

Administrators can back up a board with and without marked archived
duplicates, remove verified copies and restore either version. Restoring
first saves the current board. Permanent Delete controls ZIP removal.
The Attachments panel also offers compaction for FerretDB with SQLite.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/a1cb18dc8b">Fit the folded board header on one row</a>. Thanks to xet7 !</summary>

The double arrow beside Home now also hides the logo, full screen button,
board title and account name on a board. Expand the header to show them again.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/7a1c6d4391">Inspect missing references from the Problems summary</a>. Thanks to xet7 !</summary>

Open Details to see ten live findings at a time. Broken links show the
source card and missing destination. Checklists, comments and attachments
show their record and missing card IDs. Their CSV reports omit comment
text and filenames.

Board and duplicate number details show IDs alongside titles. The summary
also links each problem area to its report.

</details>

Thanks to above GitHub users for their contributions and translators for their translations.

# v13.97 2026-12-26 WeKan ® release

**In short:** **History** now checks current permission to move a card
back to another board. The **3D board view** uses one WeKan instance for all
four walls. The controls fit the visible window on phones and tablets.
After an interrupted start, you can retry or choose another board view.

This release fixes the following CRITICAL SECURITY ISSUE of [HistoryScopeBleed](https://wekan.fi/hall-of-fame/historyscopebleed/):

<details>
<summary><a href="https://github.com/wekan/wekan/commit/0b432d0ad5">Check destination access when History moves a card</a>. Thanks to kats1123 and xet7 !</summary>

After losing write access to a board, a member could still undo a move
and send a card back there. Undo, redo and restore now check the destination
in the same saved position they apply. A denied move leaves the card and
the undo stack unchanged. A permission change can happen during normal
use, so this refusal does not trigger an attack alert.

</details>

and improves the 3D board view:

<details>
<summary><a href="https://github.com/wekan/wekan/commit/05b256a08e">Share the board across walls and keep the door and controls visible</a>. Thanks to xet7 !</summary>

Turning to a wall displays its chosen view using the board already open.
The other walls show previews. The room fits below the header as the
browser window changes size. The wooden door hides the corridor until
you approach it and closes when you step back.

If the page stops while the room is starting, the next load in that tab
offers a retry or another available view. Browser tests cover opening
cards, turning, using the door, resizing the window and retrying.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/7536488451">Give room names the full width of the elevator menu</a>. Thanks to xet7 !</summary>

Each workspace shows its floor number, name and board count above the
room buttons. Long names wrap and the count stays visible on phones.

</details>

Thanks to above GitHub users for their contributions and translators for their translations.

# v13.96 2026-12-26 WeKan ® release

**In short:** **Scheduled rules** set for a time that the clocks skip
now run once in the first minute after the clocks move forward.

This release fixes scheduled rules:

<details>
<summary><a href="https://github.com/wekan/wekan/commit/b39ec1b68d">Run rules skipped by a forward clock change</a>. Thanks to liywjl and xet7 !</summary>

When the server clock jumps from 01:59 to 03:00, a daily rule set
for 02:30 runs at 03:00 that day. It returns to 02:30 the next day.
UTC cron schedules keep their usual times.

</details>

# v13.95 2026-12-26 WeKan ® release

**In short:** Scheduled **board actions** now run once per trigger, and
recurring cards produce copies with recurrence turned off. Background
jobs process cards in batches and skip unusually large creation runs.
The **3D board view** loads one live wall at a time and offers a retry
or another view after repeated reloads.

This release improves scheduled rules and card recurrence:

<details>
<summary><a href="https://github.com/wekan/wekan/commit/d3543fba33">Limit scheduled card creation and memory use on large boards</a>. Thanks to xet7.</summary>

A daily Create card rule previously read every card in the list and
could create a new card for each one. Board actions now run once.
Card actions process one card at a time. A scheduled rule that would
copy or link more than 1,000 cards skips the run and logs a warning.

Only the original card schedules future copies. The hourly job skips
boards with more than 1,000 active recurring cards and checks again
next hour. Existing cards and their settings are preserved.

</details>

This release improves the 3D board view:

<details>
<summary><a href="https://github.com/wekan/wekan/commit/d6df90bad7">Recover from repeated 3D reloads</a>. Thanks to xet7.</summary>

On the fourth load of the same room in a minute, the tab offers
another permitted view or a single retry. If the retry fails to
open the board in 30 seconds, the choices return.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/405d4a4de3">Reuse one board frame across all four walls</a>. Thanks to xet7.</summary>

Previously each wall loaded a full copy of WeKan, even behind the
player. Side walls now show the selected view name and icon. Turning
switches views within the same document, reducing browser memory
pressure and the number of simultaneous server connections.

</details>

# v13.94 2026-12-26 WeKan ® release

**In short:** Explore boards as **3D rooms** and work on a different
view on each wall, including **Chat**. See the board and workspace
above each view. Take the right-hand door to the corridor. Both
ends have elevators that take you to another
workspace’s corridor or directly to a board room. Send a temporary
**speech bubble** above your avatar. **Notifications** stay readable
across board themes.

This release adds the following new features:

<details>
<summary><a href="https://github.com/wekan/wekan/commit/72661b0a2e">Visit boards as rooms in the 3D view</a>. Thanks to xet7.</summary>

Use arrow keys to walk and turn. Pick a view for each wall and click
a card to work on it. Two elevators show the current workspace and
list floors in your All Boards order.

Board members in the room see one another’s names, avatar heads,
coloured T-shirts and black trousers. The 3D view is on by default.
Administrators can turn it off in Features or hide it for selected
users through Feature profiles.

Tests cover switching floors, opening wall cards, two members using
the same room and server checks when 3D is disabled.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/d690726e78">Talk to other members in a 3D room</a>. Thanks to xet7.</summary>

Type a message and press Enter. Close your bubble to clear it for
everyone or dismiss another person's message on your screen. A new
message replaces the previous one. Bubbles expire with the avatar
and leave no chat history.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/ffcd79a286">Walk through automatic doors to a corridor in 3D</a>. Thanks to xet7.</summary>

Doors swing open as you approach and close when you back away. Pick
a board along the corridor. At both ends,
<a href="https://github.com/wekan/wekan/commit/0feaca1636">windows look out on blue sky and clouds</a>.
As you turn, only the window on your left shows the sun.
Potted flowers and houseplants sit on
<a href="https://github.com/wekan/wekan/commit/c76c536b3d">wooden tables</a> on the right.
When you face a board door, the view adjusts to
<a href="https://github.com/wekan/wekan/commit/5894046f50">keep the flowers in sight</a>.
<a href="https://github.com/wekan/wekan/commit/aedae8cc0b">Ladybird now shows all three plants</a>
on both sides of the corridor.
On the left, a kitchen counter has a wall-mounted tap, a sink,
a pitcher and two glasses of water.
The <a href="https://github.com/wekan/wekan/commit/6a452fd5b7">board header logo</a>
appears above the workspace name over each pair of
elevators. Press Escape or tap the cube to return. Choosing
a <a href="https://github.com/wekan/wekan/commit/ac4abd6eb3">workspace</a>
takes you <a href="https://github.com/wekan/wekan/commit/d1e0344118">directly to its corridor</a>.
Choose a board in the elevator to enter its room directly.
The server chooses a free spot beside another member when possible.

Names appear on T-shirts. Speech bubbles stay above the avatar’s head.

</details>

This release fixes the following bugs:

<details>
<summary><a href="https://github.com/wekan/wekan/commit/15bf45f695">Keep cards clickable on the Swimlanes wall in 3D</a>. Thanks to xet7.</summary>

A short, visible height grip replaces the transparent strip that could
intercept clicks across a short swimlane. Wall controls are larger.
The fourth wall now opens Chat by default and respects saved choices.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/edabf3b61a">Centre profile photos on 3D avatar heads</a>. Thanks to xet7.</summary>

Profile photos now sit in the centre of the head. The line height
of the fallback icon could push them down over the shirt.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/4cbd2eafbe">Close the gap between the avatar and the T-shirt in 3D</a>. Thanks to xet7.</summary>

Both profile photos and initials now meet the shirt collar.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/4e88a92498">Keep notifications readable in every board theme</a>. Thanks to xet7.</summary>

The light drawer now uses dark text and blue links even when the
header uses white lettering. Dates and the unread alert have stronger
contrast. Browser tests cover both notification layouts in all 25
themes.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/c407b0e75b">Show each workspace’s boards on its own floor in the 3D elevators</a>. Thanks to xet7.</summary>

Both elevators used to repeat the current floor’s boards under every
workspace. Selecting a board on another floor now opens that room.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/0ef40e1337">Remove the list of board buttons from the 3D navigation bar</a>. Thanks to xet7.</summary>

The <a href="https://github.com/wekan/wekan/commit/d3cdec449b">elevator button</a>
beside the message field shows your workspace and
<a href="https://github.com/wekan/wekan/commit/6a4ba63dd4">current board in green</a>.
Both elevators are labelled Workspaces. Green text marks the current
board in the menu.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/0ade615f85">Show boards beside the workspace in each 3D elevator row</a>. Thanks to xet7.</summary>

Each floor groups its workspace and board buttons in one row. Long
board names wrap within that row on narrow screens.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/b63ab669da">Group the 3D movement arrows around a centred cube</a>. Thanks to xet7.</summary>

Tap up or down to walk and left or right to turn. Tap the cube in the
middle of the direction pad to return to the centre of the room.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/34050ccc17">Number 3D elevator floors from the bottom up</a>. Thanks to xet7.</summary>

The bottom row is floor 1 and the next row up is floor 2. Both
elevators keep the workspace order from All Boards. The
<a href="https://github.com/wekan/wekan/commit/23a9dc3394">workspace dialog</a>
uses the same elevator icon as the doors and the message bar.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/a5c328d623">Turn in 3D corridors and see the time in board rooms</a>. Thanks to xet7.</summary>

Use the left and right arrows to turn in place. Walk forward to enter
a room or click its door. Each board wall has one exit on the right.
The <a href="https://github.com/wekan/wekan/commit/cd7c2f5b8f">workspace name</a>
now follows the <a href="https://github.com/wekan/wekan/commit/e3bfab4b9a">green board title</a>
on <a href="https://github.com/wekan/wekan/commit/8228522ba9">each wall and the elevator button</a>.
The wall number comes first and updates as you turn.
The <a href="https://github.com/wekan/wekan/commit/c5a55a0bb5">clock above the door</a>
shows the weekday, date and time on a wooden sign above a
<a href="https://github.com/wekan/wekan/commit/03ef28e304">window overlooking blue sky and clouds</a>.
The board extends down to the bottom of the door. A
<a href="https://github.com/wekan/wekan/commit/60c46e3365">tall window</a>
stands to the left of the board. The
<a href="https://github.com/wekan/wekan/commit/7cb381fe73">sun shines through the tall window</a>
<a href="https://github.com/wekan/wekan/commit/9f64282be9">only on the wall you face</a>.
Beside the board you face, a
<a href="https://github.com/wekan/wekan/commit/36faa07fd5">glass table</a>
holds a pitcher of water, two glasses and a rose in a vase.

</details>

Thanks to above GitHub users for their contributions and translators for their translations.

# v13.93 2026-12-26 WeKan ® release

**In short:** Administrators can enable a **geographic map** where
members can save their location on a card and plan routes across a
board. They can also enable **website bookmarks** with previews, nested
folders and browser file exchange. Search stays visible as you scroll
through bookmarks, and internal page bookmarks load without the
50-page limit.

This release adds the following new features:

<details>
<summary><a href="https://github.com/wekan/wekan/commit/f1f9172b46">See card locations and plan visits on a geographic map</a>. Thanks to xet7.</summary>

In Admin Panel → Settings → Features, enable Geographic map. Open the
view to see matching card locations on OpenFreeMap or your configured
map. Filter markers, move them or click the map to add a card.

The crosshair centres the map on your current location. Choose Save
on the card to record your position. Route connects the stops on one
card or across the board. Exchange tracks and points as GPX or GeoJSON.

Address search and directions by car, bicycle or foot each require
openrouteservice configuration. The server keeps the API key.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/2e5751fde7">Save personal website links in Bookmarks</a>. Thanks to xet7.</summary>

In Admin Panel → Features, turn on Bookmarks – Custom URL to let members
save a name and a website address in their own profile. The switch is off
by default. Turning it off hides the links and keeps them for later.

Choose a link icon in Bookmarks to open the website. To remove a
bookmark, choose Manage bookmarks, select the bookmark, click
the trash button and confirm.

Tests cover the switch, profile updates, URL validation, opening a website
and confirming or cancelling removal.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/a512cbcfdf">Organize bookmarks in folders and import or export browser bookmarks</a>. Thanks to xet7.</summary>

Choose Manage bookmarks, select a bookmark and click the pencil to edit
it. Drag its handle to the middle of a folder to put it inside, or to the
top or bottom edge to place it before or after the folder.

The Bookmarks menu shows the same folders and order. Import Bookmarks and
Export Bookmarks use browser bookmark HTML. Import skips duplicate links.
Both operations require Bookmarks – Custom URL to be enabled.

Tests cover nested HTML files, editing, handle preferences, profile updates
and preventing a folder from being moved into its own descendants.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/d1b023f9fc">Apply the Bookmarks – Custom URL switch to bookmark tools and transfers</a>. Thanks to xet7.</summary>

With the switch off, members can still star internal pages. The extra
controls disappear and the server refuses custom links, bookmark editing,
folder changes, imports and exports. The server generates exports from the
signed-in member's bookmarks. Tests cover disabled and missing settings,
direct profile updates and turning the feature back on.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/925eefb068">Load bookmark tools on demand and isolate website previews</a>. Thanks to xet7.</summary>

The menu and Starred page load optional controls only when enabled. The
HTML reader loads when a member chooses a file. The server loads its file
handlers after checking access.

Tests cover a setting change during loading. Website previews run in
a sandbox inside the popup.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/2b40c9ed8d">Search and scroll through personal bookmarks and stream browser files</a>. Thanks to xet7.</summary>

On Bookmarks, type a name or address and press Enter. Search includes
links in closed folders. Clear the search to return to the tree. Internal
pages remain searchable with custom URLs disabled.

The Bookmarks menu, Bookmarks page and All Boards fetch visible bookmarks as you
scroll. Starring another internal page keeps the oldest stars. The profile
holds counts and each bookmark has a private record for its name, address,
folder and order.

Import reads small batches and discards scripts, icons and other markup.
When bookmarks already exist, each file gets a new top-level folder named
with the UTC date and time. Export builds fresh browser HTML from the
saved fields and streams it to the browser.

Admin Panel → Features explains the switch. Tests cover 10,000 imported
links, user isolation, search, folder order and blocked downloads.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/af79c7a2ef">Keep Search visible and expand long Bookmarks menus into columns</a>. Thanks to xet7.</summary>

Search stays at the top while you scroll through the Bookmarks menu or
page. Enter part of a name or address and press Enter to find bookmarks
even inside closed folders.

Short menus fit their contents. When the menu overflows, it fills the
screen and uses as many columns as fit. The browser requests rows as you
scroll or resize. Chromium and WebKit tests cover both sizes and search.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/348d328942">Explain why bookmark imports skipped links</a>. Thanks to xet7.</summary>

The Bookmarks page shows how many bookmarks were skipped for each reason,
including duplicate URLs, blocked protocols, invalid addresses, embedded
credentials and length or folder depth limits. A URL counts as a duplicate
even when saved in a different folder.

The summary keeps counts without displaying private addresses. Tests cover
mixed files, repeated links across batches and the browser import result.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/05eb8ba7bf">Group bookmark actions beside Edit on Bookmarks</a>. Thanks to xet7.</summary>

Folder rows group Edit, Add and Remove together. Bookmark rows group
Edit and Remove together. Tests check the row order and confirmation
before removal.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/345bb6b066">Delete all personal bookmarks from Bookmarks after confirmation</a>. Thanks to xet7.</summary>

Delete all appears at the right of the bookmark tools. It clears the
member's own page bookmarks, custom URLs and folders across all search
results. Other starred items stay in place. Tests cover confirmation,
cancellation, the feature switch and the owner restriction.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/8f5ac83159">Show bookmark branches and offer two ways to remove a folder</a>. Thanks to xet7.</summary>

Search and the bookmark buttons share one sticky row. Tree lines connect
folders to their contents. Select a name to show its actions on the right
and its drag handle on the left. Only the handle starts a move, regardless
of the general drag handle setting.

The trash button lets you remove a folder with its contents, move the
contents up one level and remove just the folder, or cancel.

Browser tests check the toolbar, dragging and folder choices. Database
tests cover tree lines while scrolling and deletion across nested folders.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/0768e9d87b">Open a selected bookmark from the link icon on Bookmarks</a>. Thanks to xet7.</summary>

The link opens a WeKan page directly or a custom URL in the WeKan
popup. Browser tests cover both actions.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/9712930cfb">Move the selected bookmark link to the left of the drag handle</a>. Thanks to xet7.</summary>

Selecting a WeKan page replaces its star with a link icon. Browser
tests check its position beside the handle.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/a8e39c4f7b">Always show the link icon for website bookmarks on Bookmarks</a>. Thanks to xet7.</summary>

Click the link icon to open the website without selecting the
row first. Browser tests cover both selected and unselected rows.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/6271d5ae61">Use the full available height for bookmarks on Bookmarks</a>. Thanks to xet7.</summary>

Long bookmark lists now reach the bottom of the window and scroll with
the page. Search stays visible as the page loads more rows. Browser tests
check the bottom edge after resizing and scrolling to the last bookmark.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/4e4193e363">Remove the white strip behind the Bookmarks search controls</a>. Thanks to xet7.</summary>

The sticky search row uses the page background and keeps scrolling
bookmarks from showing through. Browser tests compare the colors with
and without the bookmark import controls.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/3b36255ce6">Run JavaScript in isolated website previews inside WeKan</a>. Thanks to xet7.</summary>

The movable preview replaces the <a href="https://github.com/wekan/wekan/commit/aef41fb290">separate browser window</a>.
Use the link above the preview if the site blocks embedding or requires
a separate tab to sign in.

WeKan filters window messages from opaque origins before application
handlers run. Browser tests check script execution, parent page isolation,
messages from the preview and nested frames, and local message delivery.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/5a4ef2b8cf">Show a link icon for websites in the Bookmarks popup</a>. Thanks to xet7.</summary>

Website bookmarks now use the same link icon as on Bookmarks.
Browser tests check that internal pages keep their stars and folders
keep their folder icons.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/6a8d4c75d7">Use Bookmarks and Manage bookmarks in English and Finnish</a>. Thanks to xet7.</summary>

Choose Manage bookmarks in the Bookmarks menu to open the full page.
All Boards, the member menu and help use the same name. Existing links
still work. Tests cover both languages and the browser navigation.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/f4cb1245af">Translate Bookmarks and Manage bookmarks in all languages</a>. Thanks to xet7.</summary>

The Bookmarks menu, All Boards, account settings and help now use the
same name in each language. The instructions for managing bookmarks
use the exact command shown in the menu.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/1343dbfb3f">Sign in to several WeKan servers in separate bookmark previews</a>. Thanks to xet7.</summary>

Each preview has its own movable, resizable window. Sites on other
origins can read their own cookies and submit sign-in forms where the
browser permits it. Use distinct hostnames for separate sessions.
WeKan filters window messages from previews and their nested frames.
Signing out or disabling website bookmarks closes all previews.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/7dd866bd8a">Preview videos, maps and shared documents in Bookmarks</a>. Thanks to xet7.</summary>

Open a supported sharing link to see an embedded player or viewer.
YouTube links keep their start time. The link above the preview and
the exported bookmark keep the original address. Site permissions
and sign-in requirements still apply.

</details>

This release fixes the following bugs:

<details>
<summary><a href="https://github.com/wekan/wekan/commit/415d65592b">Let the release audit recognize bookmark and map URLs</a>. Thanks to xet7.</summary>

The source check accepts the reviewed preview links, map service URLs,
GPX namespace and MapLibre funding link in their respective files.
It still flags changed URLs and unexpected uses in other files.

</details>

Thanks to above GitHub users for their contributions and translators for their translations.

# v13.92 2026-12-25 WeKan ® release

**In short:** **Currency custom fields** once again save whole and
fractional amounts. WeKan now packages **Intel Mac installers** on Apple Silicon
to avoid disk eject timeouts. Release recovery can also reconnect to a
single cancelled **Launchpad** snap build. Finnish documentation now
covers browser compatibility, account security and accessibility.

This release fixes the following bug:

<details>
<summary><a href="https://github.com/wekan/wekan/commit/cffa7537dff066dcae653c34f5de0549c5b92224">Save whole and fractional amounts in Currency custom fields</a>. Thanks to F-Stop and xet7 !</summary>

In v13.91, saving an amount in a new or existing Currency field could
fail before the server wrote it to the card. The decimal parser and shop
now use the same named BigNumber export in both module formats.
Fixes [#7064](https://github.com/wekan/wekan/issues/7064#issuecomment-8076697214).

</details>

This release fixes the following release builds:

<details>
<summary><a href="https://github.com/wekan/wekan/commit/11193a7c70f9f44ce9b624fb6f440a4ac0c442cd">Package Intel Mac installers on Apple Silicon</a>. Thanks to xet7.</summary>

Intel runners timed out even after six attempts to eject the writable
disk image. The native Intel bundle still builds on Intel. Packaging now
checks that the bundled x64 Node.js runs under Rosetta before creating
the installer and testing the mounted app.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/b1e5ab35feafaa8ebb5b0a74d6c0689138e1a9c7">Recover a single cancelled Launchpad snap build</a>. Thanks to xet7.</summary>

The v13.91 release was cancelled while the RISC-V snap was still queued.
Release All Missing can now retry that job for the newest release when
only one job was cancelled and it stopped during the Launchpad build step.
Tests cover multiple cancellations and interrupted uploads, which remain
excluded from automatic retries.

</details>

This release adds the following documentation translations:

<details>
<summary><a href="https://github.com/wekan/wekan/commit/720f5503d488d9188147c477f5dedc413b1c1fd4">Translate the browser compatibility guide into Finnish</a>. Thanks to xet7.</summary>

The Finnish guide includes browser families, device support and installation
notes.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/3b2d1952525704099d64148f0e6a743022c75d6f">Translate the documentation menu and current guides into Finnish</a>. Thanks to xet7.</summary>

The Finnish menu distinguishes old status reports from current instructions.
The guides explain sign-in settings, keyboard navigation and the accessibility
statement.

</details>

# v13.91 2026-12-25 WeKan ® release

**In short:** OIDC profile updates now require provider confirmation
before marking an email address as verified. Number and Currency custom
fields now keep decimal precision when edited and summed. Mac installer builds
recover from stalled ejects, and release recovery can retry pending
Launchpad snaps. **WeKan documentation** now lives on wekan.fi. Release
builds update the Windows offline installation guide there alongside
the main installation page. The API overview and archive link to the
same current reference. The website and app now share translation
catalogs maintained in WeKan.

This release fixes the following CRITICAL SECURITY ISSUE of [OidcEmailBleed](https://wekan.fi/hall-of-fame/oidcemailbleed/):

<details>
<summary><a href="https://github.com/wekan/wekan/commit/c53c30293925064f36bc1c457bff475e18685afb">Preserve email verification during OIDC profile updates</a>. Thanks to inanna-malick and xet7 !</summary>

With `PROPAGATE_OIDC_DATA` enabled, changing the order or capitalization
of an address could mark it as verified. WeKan now matches addresses
regardless of case and requires provider confirmation to grant verification.
Existing verification stays intact. Administrators who used this option
should review previously synchronized addresses.

A provider can legitimately omit the verification claim, so this creates
no alert in Admin Panel → Problems.

</details>

and fixes the following bugs:

<details>
<summary><a href="https://github.com/wekan/wekan/commit/576f0e7a04b657022d8345dea929e2ee5f3e5a2a">Allow decimals in Number custom fields</a>. Thanks to F-Stop and xet7 !</summary>

The card editor could reject decimals or drop the fractional part when
saving. Existing Number fields now accept decimals without a fixed limit
on decimal places, including values imported from other boards.
Tests cover negative fractions, scientific notation, whole numbers, zero
and clearing a field. Fixes [#7064](https://github.com/wekan/wekan/issues/7064).

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/beb80635d15033704ee05e9c0f10076bd08305fe">Keep exact decimals in Number and Currency list totals</a>. Thanks to F-Stop and xet7 !</summary>

Adding 0.1 and 0.2 now gives 0.3. List totals and ranges use decimal
arithmetic. Currency values show all significant fractional digits, and
the shop rounds prices once when converting to the currency's minor unit.
WeKan stores amounts as decimal strings when a JavaScript number would
lose digits. Integrations reading these fields should accept both forms.
Tests cover long fractions, cancellation, localized currency and Trello
exports. See [#7064](https://github.com/wekan/wekan/issues/7064).

</details>

and updates the following documentation links and release steps:

<details>
<summary><a href="https://github.com/wekan/wekan/commit/ec3b07c12f9305a76043190fdf38fa18e5501a02">Retry pending Launchpad snaps and report failed release jobs</a>. Thanks to xet7.</summary>

When the local wait ends before Launchpad produces a snap, the job now
fails so Release All Missing can reconnect to the build. Release recovery
and security reports fetch 30 jobs per page to avoid the HTTP 502 seen
with 100 jobs on v13.90.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/5a8452114dc3c76e1b6e33dc118d121688b8bbb3">Recover when ordinary Mac disk ejects keep timing out</a>. Thanks to xet7.</summary>

After two failed attempts, packaging flushes writes and can force an
eject only for the disk identified from its own temporary image. An
unresolved mount still blocks conversion and cleanup.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/ce39945cfec738ed9b82c2bdc24fe755f5c6ba67">Finish building the Mac disk image after a delayed eject</a>. Thanks to xet7.</summary>

The Intel Mac build for v13.90 ejected its writable disk image during
cleanup, too late to create the installer. Packaging now uses all six
eject attempts before giving up. A successful retry lets the build
compress and verify the DMG and write its checksum. If the disk stays
busy, the build preserves the working directory.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/c8dd065ec8340b1e65c81af40875631c8f28ef83">Update the Windows guide in the website release job and point readers to wekan.fi</a>. Thanks to xet7.</summary>

The version bump no longer needs a local copy of the Windows guide.
The website job checks out wekan.fi under `.tools/w/` and updates the
download URL and archive filenames together. Documentation tests and
report generators use the same companion checkout. Release tests verify
that a stale link is updated and that a missing link fails the job.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/ea7a9a6507b4eeb2a1987b933f5c307a267afed5">Keep both API entry points on the current release</a>. Thanks to xet7.</summary>

Release All checks that the new API archive contains HTML and YAML before
updating the link. It replaces stale versions even after skipped releases.
The [API documentation](https://wekan.fi/docs/API/) uses that same link
directly below the heading.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/57a1ed8e6c307b308f06e5f7889d71b445293a14">Keep development sandboxes with the WeKan checkout</a>. Thanks to xet7.</summary>

The [sandbox guides and launchers](releases/Sandboxes/README.md) for
Linux, macOS, Windows and KVM live under `releases/Sandboxes/`.
The desktop scripts resolve their checkout from that directory.
Website guides link to the same files.

</details>

This release updates the following translations:

**Languages updated:** 234 languages.

<details>
<summary><a href="https://github.com/wekan/wekan/commit/9af174aebfce1a232b7069a9ac54f771968c520b">Translate the Rules and IFTTT guides on wekan.fi</a>. Thanks to xet7.</summary>

Finnish, Swedish, German, Spanish and French readers can follow the
Rules and IFTTT guides in their language. Additional locales include
translated headings and API table labels. The examples keep the
original commands and API paths.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/d1c954b1bbf6dba465d2a3263667461719b18f7c">Translate the Finnish feature index and sidebar and membership labels</a>. Thanks to xet7.</summary>

The Finnish feature index now explains each menu and its links. Shared
documentation catalogs include labels for the right sidebar, board
members, card members and permissions.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/a2c1ec0a7deaea7bf465783987b2842c7beebd83">Translate recurring documentation headings and refine Finnish Kanban terminology</a>. Thanks to xet7.</summary>

Six shared headings now have translations in all non-English catalogs.
Release All also copies documentation translations from
`imports/i18n/docs/` so a label can have a different meaning on a
specific page. Finnish updates cover the documentation index, cards,
permissions and flow metrics.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/d53df335636475ed5055ec2e499e8d6c2ebdd520">Refresh website translations from WeKan during Release All</a>. Thanks to xet7.</summary>

WeKan maintains the application and website strings in
`imports/i18n/data/`. Release All exports the complete catalogs and
the browser language mapping to wekan.fi. The website keeps English
content visible when JavaScript is disabled or a translation is missing.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/b7a5677f03fa6208e2fe02e5e980d2bc5802ca39">Add website translations and check examples across locales</a>. Thanks to xet7.</summary>

The website uses the browser language when a translation is available.
Some passages still use English. Tests check that placeholders, domains,
download URLs and example file paths match the English source.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/2cbf7cf9ba1a8fd594c49347959cb28f53a60f84">Complete personal API token labels in 97 more catalogs</a>. Thanks to xet7.</summary>

All 234 non-English locales now include the token permissions, expiry,
board restrictions, copy warning and revocation action. Tests check for
empty labels, English fallbacks and changed placeholders.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/706caef40e626201a828fc19032305187855b0f1">Translate more website labels and guide text</a>. Thanks to xet7.</summary>

The website uses the updated catalogs for navigation, documentation
and installation instructions. Tests check that translated guides
keep the notices about REST API availability and retention of the
original MongoDB data. Some passages still use English.

</details>

# v13.90 2026-12-25 WeKan ® release

**In short:** **Planka imports** restore card covers. Batch imports can
match active usernames or keep people separate. Site admins can review
and combine numbered imported accounts. The **WeKan website** uses
existing translations for visitors who enable JavaScript. Untranslated
text stays in English.
Release updates keep the Markdown installation guide and version
manifest in sync.

This release improves board imports:

<details>
<summary><a href="https://github.com/wekan/wekan/commit/bfc923ff079688be7fb2c19684bdf9e2ed441880">Restore Planka covers and choose how batch imports match users</a>. Thanks to F-Stop and xet7.</summary>

[Issue #7062](https://github.com/wekan/wekan/issues/7062#issuecomment-8049341555)
reported missing covers and numbered users after importing several boards.
Repeat the Planka import with Attachments selected to fill empty covers.
WeKan uses the source attachment ID and keeps any local cover.

Under People, choose an exact active username match or separate numbered
inactive accounts. Unmatched people stay disabled. In Admin Panel → People
→ People, site admins can review and combine numbered imported accounts
without granting board access. Browser tests cover duplicate filenames,
repeat imports, account collisions and administrator permissions.

</details>

This release updates the website and release tools:

<details>
<summary><a href="https://github.com/wekan/wekan/commit/17207e4fb28ed75f0af532caf805cf3c7674dece">Add English source strings for wekan.fi</a>. Thanks to xet7.</summary>

The website reuses WeKan labels such as Home and Boards. New website
and documentation menu strings are in the English catalog only, ready
for future translation. The other catalogs retain their existing keys.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/d5fc0ed0365e25437d7c7cd82fc6324c307086a9">Update the Markdown installation guide during releases</a>. Thanks to xet7.</summary>

Both release paths update the version block and download links in
`install/index.md`. GitHub Pages builds the HTML at the existing
[installation address](https://wekan.fi/install/). Tests check that the
Markdown header survives and the displayed versions match `version.txt`.

</details>

# v13.89 2026-12-25 WeKan ® release

**In short:** Each **Bun** target now publishes its tested files as soon as
they are ready. Full releases and missing-build recovery include **Bun AOT**.
Mac disk image packaging and Windows Bun startup checks also have fixes.

This release fixes the following bugs:

<details>
<summary><a href="https://github.com/wekan/wekan/commit/604ed28c9e40c288bccc409c743fb36bea1e9493">Finish detaching Mac disk images after a timeout</a>. Thanks to xet7.</summary>

When the mount point disappears first, packaging looks up the backing
device for that image and retries the detach before converting the DMG.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/ac80c3bf970492451461c9a228118e09307c645b">Check Windows Bun startup through the MongoDB handshake</a>. Thanks to xet7.</summary>

The Windows runtime and AOT checks watch for a MongoDB greeting on a
private loopback port. This lets a silent process prove it reached the
database driver. A TCP connection alone still fails the check.

</details>

This release improves the following build workflows:

<details>
<summary><a href="https://github.com/wekan/wekan/commit/e7e61670af9b096e617646a1e9fada22a97eb7b4">Publish Bun builds independently for each target</a>. Thanks to xet7.</summary>

Each target uploads its tested runtime ZIP and checksum to GitHub Releases.
Its single-file and AOT builds can then run in parallel while other targets
are still building. Recovery checks all eight AOT targets and regenerates
incomplete archive and checksum pairs.

</details>

Thanks to above GitHub users for their contributions and translators for their translations.

# v13.88 2026-12-24 WeKan ® release

**In short:** This release fixes four **board security** issues and upgrades
to **Meteor 3.6.4** with **Node.js 26.15.1**. On macOS, zsh can follow the
Node version selected by setup. Experimental **Bun AOT** builds now include
Meteor's MongoDB driver and test database subscriptions on Linux.

This release fixes the following CRITICAL SECURITY ISSUES:

<details>
<summary><a href="https://github.com/wekan/wekan/commit/114f2583960c9b0a7db1a0178858bc9795e43a64">Protect board access and background styles</a>. Thanks to Morro888 and xet7 !</summary>

- [GroupGrantBleed](https://wekan.fi/hall-of-fame/groupgrantbleed/)
  Removing a team or organization member revokes access granted by that
  group. The upgrade also repairs stale grants while preserving direct
  memberships, board admins and access through other groups.
- [AssignedDeleteBleed](https://wekan.fi/hall-of-fame/assigneddeletebleed/)
  Assigned-only members cannot delete cards or change swimlanes through
  direct client writes.
- [ListDestinationBleed](https://wekan.fi/hall-of-fame/listdestinationbleed/)
  REST card moves now respect destination list restrictions on the same board.
- [BoardStyleBleed](https://wekan.fi/hall-of-fame/boardstylebleed/)
  Stored image URLs cannot add CSS declarations to board list or public
  board tiles.

Admin Panel → Problems summarizes denied writes and moves. Rendering a
stored background and repairing old memberships have no attempt to attribute.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/46679cb9b57b174fb58fcd1f34450935d814d68a">Upgrade WeKan to Meteor 3.6.4</a>. Thanks to the Meteor team and xet7.</summary>

The [Meteor security release](https://forums.meteor.com/t/meteor-3-6-4-security-release-for-node-js-26-15-1/64965)
includes the Node.js 26.15.1 fix for a critical `JSON.parse()` vulnerability.
The application, Docker configuration and Bun build use the same release.

</details>

and improves the following builds:

<details>
<summary><a href="https://github.com/wekan/wekan/commit/afa48144797c80bf09c8daf2149ed010fb7f6a06">Keep macOS zsh on the Node.js version selected by setup</a>. Thanks to xet7.</summary>

Setup → Install dependencies adds one PATH entry to `.zshrc`. The entry
follows nvm's current link, so later upgrades reach open shells using it.
Run `source ./build.sh` to activate Node in the original zsh process.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/a608ce9f7e9073e561f57790c2265fd6a532d178">Use the selected Node.js at the next macOS terminal prompt</a>. Thanks to xet7.</summary>

When you run `./build.sh` interactively from zsh and install dependencies,
setup opens a zsh prompt with the selected Node if the current shell still
uses another path. Type `exit` to return to the original shell. Repeating
setup from the configured prompt leaves that shell in place.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/cc2e181e4f362c9fa91ddac808b0eec2cfd02a15">Compile the MongoDB driver into portable Bun AOT executables</a>. Thanks to hexsprite and xet7 !</summary>

The build hides the driver's entry file during startup tests and restores
it for the regular Bun launcher. Linux tests subscribe to account settings,
wait for the data and unsubscribe. The workflow can target a release with
all eight Bun archives while newer builds are still running.

</details>

# v13.87 2026-12-24 WeKan ® release

**In short:** **SAML** sign-in now requires the browser that started
the login to receive the validated response as well. This applies to
both redirect and popup sign-in.

This release fixes the following CRITICAL SECURITY ISSUE of [SamlReturnBleed](https://wekan.fi/hall-of-fame/samlreturnbleed/):

<details>
<summary><a href="https://github.com/wekan/wekan/commit/0acea2e0839726f401f0b922b98c910ba9c36416">Bind SAML sign-in to the returning browser</a>. Thanks to kinetics-security and xet7 !</summary>

WeKan checks a one-time return secret alongside the initiating tab's
verifier before issuing a session. Admin Panel → Problems summarizes
rejected exchanges without storing credentials. Tests cover missing,
mismatched, expired and reused proofs across separate sign-in attempts.

</details>

# v13.86 2026-12-24 WeKan ® release

**In short:** **Admin Panel → People** now limits searches to supported
directory fields. Organization administrators can no longer include site
administrators in their People results or change their group memberships.

This release fixes the following CRITICAL SECURITY ISSUE of [PeopleBleed](https://wekan.fi/hall-of-fame/peoplebleed/):

<details>
<summary><a href="https://github.com/wekan/wekan/commit/5a1b6d8165defef8e5cab6f51566fea8194d736c">Protect private account fields in People searches</a>. Thanks to cybervuln2077 and xet7 !</summary>

The directory, user count and page IDs now accept the same filters.
Unsupported filters return no matches. Admin Panel → Problems records
blocked filters without storing search terms. Only site administrators
can change site administrator memberships in organizations and teams.
Regression tests cover the People search controls, restricted fields
and group membership permissions.

</details>

# v13.85 2026-12-24 WeKan ® release

**In short:** Choose individual **Planka** boards to retry an attachment
import. WeKan now extracts **PDF** search text in a separate process with
its own memory and time limits.

This release improves attachment imports:

<details>
<summary><a href="https://github.com/wekan/wekan/commit/a3b290e3b7325c1dc17def1ddef607843d20ab23">Select Planka boards with checkboxes and isolate PDF indexing</a>. <a href="https://github.com/wekan/wekan/issues/7062">#7062</a>. Thanks to F-Stop and xet7 !</summary>

Check one board to retry it, or select several boards for a batch.
WeKan processes one PDF at a time and reads text in chunks. If the
parser exits early, the attachment stays on the card and the next PDF
can still be indexed. Tests cover board selection and recovery after
invalid input or an interrupted PDF process.

</details>

# v13.84 2026-12-24 WeKan ® release

**In short:** **Snap** upgrades can start **FerretDB** when older account
indexes have lost their sparse setting. Failed starts preserve both SQLite
backup generations until the bundled database answers a ping.

This release fixes Snap database upgrades:

<details>
<summary><a href="https://github.com/wekan/wekan/commit/f7f63a16358107663f70661aa03b7be68843415f">Restore sparse account indexes before FerretDB starts accepting connections</a>. <a href="https://github.com/wekan/wekan/issues/7063">#7063</a>. Thanks to SylcoDev and xet7 !</summary>

Older SQLite catalogs could make users without verification tokens look
like duplicates during startup. The Snap supplies the known account fields
to the [FerretDB index upgrade](https://github.com/wekan/FerretDB/commit/370aa971782097b318287f49f83955ce8bc9d99b).
Missing tokens and empty token arrays no longer block startup. Duplicate
tokens still fail the uniqueness check. Tests cover reopening the database
and retaining both backup copies across repeated startup failures.

</details>

# v13.83 2026-12-23 WeKan ® release

**In short:** Select several projects at once from **Nextcloud Deck**,
**Vikunja**, **Focalboard**, **Taiga**, **Fizzy** and **Plane**. Repeating
a connected import can recover missing cards and files while preserving local
edits. **Redmine** and **OpenProject** keep journal IDs to prevent duplicate
comments during Sync.

This release improves bulk imports, exports and Sync:

<details>
<summary><a href="https://github.com/wekan/wekan/commit/6bc6a97ec49a1e1309704e52e3a488655a49cccf">Recover missing project data on repeat API imports</a>. Thanks to xet7.</summary>

WeKan checks the original import and current board administrator before
reusing a board. Deck now retrieves missing attachment listings and uses
the Nextcloud Files download path. Deck, Redmine and Vikunja stream files
and retry interrupted reads. Vikunja project selection ignores virtual rows
repeated across pages. Pause and resume now reach concurrent API reads.

The [self-hosted import guide](docs/Features/Board-Sidebar/Board-Settings/Import-Export/Self-Hosted-Imports.md)
links to field mappings and Docker checks. Playwright also checks that
every bulk export format includes both selected boards. The
[transfer tests](https://github.com/wekan/wekan/commit/5ed3d804e27e2642716363250230aabc4ede1661)
also check scoped cancellation and archived Kanboard exports.

</details>

# v13.82 2026-12-23 WeKan ® release

**In short:** **Planka** imports retry interrupted downloads, copy project
backgrounds
and fill gaps on repeat imports. Import several **Kanboard** projects,
pause and resume large downloads, retry missing files and sync task metadata.
**Overview** shows list counts and recent activity.
**Bigboard** lets members choose and fold boards and shows separate rows
for multiple swimlanes.

This release updates Planka and Kanboard imports and board views:

<details>
<summary><a href="https://github.com/wekan/wekan/commit/9f81cd34cb5c8d307c0d772c9e5dabcab3bf646a">Resume interrupted Planka imports</a>. Thanks to F-Stop and xet7.</summary>

[Planka imports](docs/Features/Board-Sidebar/Board-Settings/Import-Export/Planka/README.md)
show file progress and a retry countdown. Pause, resume, retry immediately
or cancel while keeping completed records. If Planka resends the whole file,
WeKan verifies the existing bytes before appending the rest.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/c17e450b047a95414a1a928a764875c125ce2af5">Resume Kanboard imports and skip completed records</a>. Thanks to xet7.</summary>

Repeat a live project import to add missing tasks, metadata and attachments
while keeping local edits. WeKan shows the retry wait after a timeout,
respects server rate limits and lets you pause, resume or cancel.
The [Kanboard guide](docs/Features/Board-Sidebar/Board-Settings/Import-Export/Kanboard/README.md)
explains how the streaming image resumes at the next byte.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/cb8eaec1b385fea126917656fc803448a329e991">Stream Planka files and import project background images</a>. Thanks to F-Stop and xet7.</summary>

WeKan streams attachments within the configured upload limit and keeps
existing board backgrounds on repeat imports. It also brings over empty
checklists, linked tasks, subscriptions and supported activity history.
The [Planka guide](docs/Features/Board-Sidebar/Board-Settings/Import-Export/Planka/README.md)
compares the fields available through import, Sync, write-back and export.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/ec61fe57399e85a8f58dde902b3094124bf4dbea">Stream Kanboard attachments using the WeKan upload limit</a>. Thanks to xet7.</summary>

Live imports transfer files individually without a project size cap.
The [Kanboard guide](docs/Features/Board-Sidebar/Board-Settings/Import-Export/Kanboard/README.md)
lists the fields supported by import, Sync and export. It also explains how
to use the optional Docker image to stream files larger than PHP memory.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/997967c2131795839fe12af47fe2264ac200b341">Keep Kanboard task details across imports and exports and add Board Overview</a>. Thanks to xet7.</summary>

[Kanboard imports](docs/Features/Board-Sidebar/Board-Settings/Import-Export/Kanboard/README.md)
read comments, subtasks, tags, links and files. List Sync can update tracked
task metadata, including MetaMagik values, while preserving local edits.
Single-board JSON and bulk ZIP exports include attachment contents.
[Overview](docs/Features/Board-Header/Board-Views/Overview.md) shows the
board description, members, list counts, work limits and recent activity.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/a88b6c5e4f7cd697a5d03984e131a0239ad11043">Copy Planka attachments and retry missing files without duplicating cards</a>. Thanks to F-Stop and xet7.</summary>

[Planka imports](docs/Features/Board-Sidebar/Board-Settings/Import-Export/Planka/README.md)
now copy files and covers, save links as text files and read archived cards.
Fetching the same board again adds missing records and keeps local edits.
The browser test retries a failed download and checks that two files with the
same name stay separate. This fixes [#7062](https://github.com/wekan/wekan/issues/7062).

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/c81aa21ce4240e0f7b7dd33cba493c8517132d99">Import multiple Kanboard projects and retry throttled reads</a>. Thanks to xet7.</summary>

Each selected project gets its own board and result. Import and Sync respect
HTTP 429 responses and retry reads up to twice. Task writes are never replayed
by this retry logic.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/437229fe306f9383a54df26f8974e2fa9750d117">Select and fold boards and keep shared columns scoped to each Bigboard swimlane</a>. Thanks to xet7.</summary>

Bigboard starts with active memberships. Boards with several swimlanes show each card in its own row. The [Bigboard guide](docs/Features/Board-Header/Board-Views/Bigboard.md) includes an optional patch for Kanboard’s Bigboard 1.5.2 plugin to show active projects and open tasks by default.

</details>

# v13.81 2026-12-23 WeKan ® release

**In short:** Select multiple **Planka** boards to import in one session. Import
and Sync wait for rate limits to reset. A blocked Planka import now leaves the
WeKan account active. The error points administrators to the setting for trusted
private hosts.

This release updates API imports and Sync.

<details>
<summary><a href="https://github.com/wekan/wekan/commit/f156baf2a1ff48006da3f401519261785b4d2f10">Import multiple Planka boards and retry throttled requests</a>. Thanks to xet7.</summary>

Select several Planka boards or all of them and choose **Import many boards**.
Each board gets its own result. Import and Sync wait and retry throttled
sign-ins and reads up to twice. Writes are never replayed by this retry logic.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/342f26d90ba213839816be45e06ca76f68c79703">Keep accounts active when an API import resolves to a private address</a>. Thanks to F-Stop and xet7 !</summary>

[Issue #7061](https://github.com/wekan/wekan/issues/7061) affected self-hosted services behind private DNS. WeKan still refuses and logs the request. Administrators can allow a trusted hostname with `API_IMPORT_ALLOWED_PRIVATE_HOSTS` and reactivate previously disabled accounts in People.

</details>

# v13.80 2026-12-23 WeKan ® release

**In short:** WeKan now uses **domutils 4.1.2** throughout its HTML and email
parsers. Searches through deeply nested documents no longer take quadratic time.
Release builds recover missing 32-bit binaries and delayed Mac disk image
detaches, and leave time to report queued Launchpad builds.

This release fixes the following security bug:

<details>
<summary><a href="https://github.com/wekan/wekan/commit/ebbeeb9a4e0b8d93bf00d86c61af5fdc470284ae">Use patched domutils across HTML and email parsers</a>. Thanks to xet7.</summary>

An npm override removes three nested copies of domutils 3.2.2 flagged by
Dependabot alert #200 while keeping mailparser at 3.15.4. Tests check every
locked copy and verify that nested HTML email still converts to plain text.

</details>

This release fixes the following build problems:

<details>
<summary><a href="https://github.com/wekan/wekan/commit/56410c82ee2cebc1b69f50ec60c3844d662e8ec5">Recover missing 32-bit bundle assets, delayed DMG detach and queued snap builds</a>. Thanks to xet7.</summary>

The FerretDB resolver checks up to 30 releases because the last published
Win32, i386, armhf and armv6 binaries had fallen outside the ten-release
window. Explicit pins still apply. Mac packaging retries a busy detach and
checks whether Disk Arbitration already removed the image after a timeout.
The Launchpad waiter stops after 285 minutes so that a queued build can
report its recovery link before the cancellation seen with v13.79.

</details>

# v13.79 2026-12-22 WeKan ® release

**In short:** Existing-file sanitization now fails closed if dangerous stored
XML/SVG cannot be safely processed. Export backpressure cleanup now handles
compression streams across board, admin CSV, and external exports. Regression
coverage also exercises uploaded SVG versions and rejection of unsigned SAML
responses.

This release fixes the following security bug:

<details>
<summary><a href="https://github.com/wekan/wekan/commit/e270bbf7e7a0232505a4089e8f0ba5f0a261bdbb">Refuse existing dangerous files that cannot be sanitized</a>. Thanks to xet7.</summary>

The serve-time sanitizer previously passed suspicious existing files through
unchanged when they exceeded its 8 MiB buffer or sanitization threw. The
download path now refuses those files instead of sending raw bytes. It also
stops a download if the sanitizer cannot be initialized, and rejects an
over-limit first chunk without buffering the whole chunk.

Regression tests cover sanitizing existing XML/SVG files, oversized documents
in both initial and later stream chunks, and sanitizer failures with no bytes
emitted. The upload test checks both original and thumbnail SVG versions, and
the SAML profile test verifies that unsigned responses are rejected.

</details>

# v13.78 2026-12-21 WeKan ® release

**In short:** Native ZIP imports can now place checklists and their items
beside an existing checklist without creating extra cards or lists. Destination
validation and permissions protect the selected card. The Jira project sidebar
no longer repeats its roles.

This release fixes the following bugs:

**Native imports** - place imported checklists at their intended destination.

<details>
<summary><a href="https://github.com/wekan/wekan/commit/21740cbb3dfd302453684a208619bb00228356a0">Place ZIP-imported checklists on the selected card</a>. Thanks to AhmedLukman and xet7.</summary>

A native ZIP import targeting a checklist previously imported the whole
archive into the board instead. It now inserts the imported checklists and
items after that checklist, preserves their relative order, respects selected
fields, and checks the destination card and list permissions before writing.
Invalid targets and ambiguous or exhausted sort positions are rejected.
Regression coverage checks placement validation, saved records, permissions
and visible checklist order. See [#7058](https://github.com/wekan/wekan/pull/7058).

</details>

**Jira sidebar** - show imported project roles once.

<details>
<summary><a href="https://github.com/wekan/wekan/commit/e15a60e2677df0ef1bd5fedad78ea4b48355d4b1">Remove duplicate project roles</a>. Thanks to xet7.</summary>

The project sidebar rendered the same Jira roles in two separate sections.
It now keeps the labeled section once, only when roles are present. A source
regression checks the conditional section, and the browser test requires
exactly one section. The OpenProject selective-import browser test also expects
the source author path retained when People is selected.

</details>

and fixes the following browser tests:

**Calendar** - test resizing from the actual grip.

- [Drag the popup by its resize grip](https://github.com/wekan/wekan/commit/c656adfdc739ed607a27d27244def145a6539739). Thanks to xet7.

**Jira import** - check placement and wait for project results reliably.

- [Verify scoped imports create the next list](https://github.com/wekan/wekan/commit/c818e392203ca8600eaf274c0a33d30df41f10cd). Thanks to xet7.
- [Avoid blocking PostgreSQL import test polling](https://github.com/wekan/wekan/commit/8469513b02774ac3d2551b5d6525231f539466af). Thanks to xet7.

**OpenProject export** - make mock responses confirm submitted values.

<details>
<summary><a href="https://github.com/wekan/wekan/commit/e200d981f5f3f97d4ee2ba8ffac1090e2aaf6009">Correct the browser export fixtures</a>. Thanks to xet7.</summary>

The simulated form and work package responses retain submitted fields and
links, so the exporter can verify assignments as it would against a real
response. The test checks the additional validation requests and reports
unconfirmed automatic-scheduling dates instead of treating them as saved.
The card and list scenarios passed in Chromium and WebKit.

</details>

and fixes the following export bug:

<details>
<summary><a href="https://github.com/wekan/wekan/commit/40dee274f8">Clean up drain listeners on compressed exports</a>. Thanks to titver968 and xet7.</summary>

The `compression@1.8.2` middleware proxies `res.on('drain')` to its
compression stream. Removing that listener from the response left it on the
stream after each backpressured write, so large exports could accumulate
listeners. A shared wait now removes the drain listener from the emitter that
accepted it, and clears the response's error and close listeners when settled.
Board JSON/CSV, admin CSV, and external exports all use the helper.

Regression tests repeat 100 backpressured writes through a compression-style
response proxy and verify cleanup after drain, error, and close. See
[#7059](https://github.com/wekan/wekan/issues/7059).

</details>

Thanks to above GitHub users for their contributions and translators for their translations.

# v13.77 2026-12-21 WeKan ® release

**In short:** WeKan JSON imports keep each list attached to its original
swimlane. The **List Watch** icon now renders correctly on desktop and mobile.
Dependency badge colors and icons are restricted to safe allowlisted values,
with rejected presentation values recorded in Admin Panel / Problems.
**FerretDB**'s causal readConcern fix has regression coverage for the driver's
`afterClusterTime` timestamp across all four write commands.

This release fixes the following bug:

<details>
<summary><a href="https://github.com/wekan/wekan/commit/e93836753c1f0dcb7ea2dd41e847cf5852bdcedd">Render the List Watch eye icon in both layouts</a>. Thanks to Nich01asFox and xet7.</summary>

Both responsive branches now apply Font Awesome's `fa` and `fa-eye` classes
to the watch marker itself. Previously, Jade rendered the icon shorthand as
literal text. The source regression guard checks both branches, and a browser
test covers the rendered icon and rejects the literal text. See [#7057](https://github.com/wekan/wekan/issues/7057).

</details>

and fixes the following bug:

<details>
<summary><a href="https://github.com/wekan/wekan/commit/efe9fdad11e7be03c1f6b6d5cb223bc42e24a71c">Keep imported lists in their original swimlanes</a>. Thanks to titver968 and xet7.</summary>

WeKan JSON imports now create swimlanes before lists and map each list's source
`swimlaneId` to the new lane ID. A missing or unknown source lane stays
unassigned, preserving the existing shared-list behavior. Regression coverage
checks the mapping and imports two separate swimlanes, where each lane renders
only its own list. Fixes [#7056](https://github.com/wekan/wekan/issues/7056).

</details>

and fixes the following security bug:

<details>
<summary><a href="https://github.com/wekan/wekan/commit/368919b051">Restrict dependency badge colors and icons</a>. Thanks to a1barad1 and xet7.</summary>

Card dependencies could store arbitrary CSS colors and Font Awesome icon names
that were rendered in dependency badges and overlays. The shared dependency
normalizer now accepts only six-digit hex colors and the curated dependency icon
list. DDP, REST and import paths reject or normalize invalid presentation
values,
and rejected attempts are summarized as DependencyBleed in Admin Panel /
Problems. The fix covers both Board Dependencies and My Dependencies.

</details>

and strengthens the following developer-facing test coverage:

<details>
<summary><a href="https://github.com/wekan/FerretDB/commit/132666c0b3bfb4f423e2ba5b76ae4bf64fb38072">Pin the causal readConcern timestamp in write-command parser tests</a>. Thanks to Alishara and xet7.</summary>

The FerretDB write-command parser fix accepts top-level `readConcern` on
insert, update, delete and find-and-modify. The follow-up test supplies the
driver-shaped `afterClusterTime` BSON timestamp to all four parsers, rather
than only testing `level: "local"`. This pins the causal-consistency form in
[#7055](https://github.com/wekan/wekan/issues/7055). The runtime fix is
already recorded in v13.76; this follow-up strengthens its regression
coverage. See the [FerretDB fix](https://github.com/wekan/FerretDB/commit/7a3b9fe826a654a1d8669048835a5275b8d09a79).

</details>

and improves the following developer-facing build and test tools:

<details>
<summary><a href="https://github.com/wekan/wekan/commit/1d0a243f3b609b6227c8de9542188c77b904f9b8">Keep Bun AOT helpers and test guards aligned with current behavior</a>. Thanks to xet7.</summary>

The local and target Bun AOT scripts now source `releases/tools-env.sh`, so
temporary files use `.tools/tmp` and the repository toolchain. Regression
guards now reflect the checkbox handler's updated `aria-checked` state, use a
curated List Sync dependency icon, and include DependencyBleed in the Hall of
Fame inventory. The REST 404 harness supplies the dependency helpers needed to
reach the intended missing-dependency behavior. The ZIP extractor names its
handle `archive` to avoid a false positive in the UTF-8 release-script guard.
Focused Node suites and shell/Python syntax checks pass.

</details>

# v13.76 2026-12-21 WeKan ® release

**In short:** **Bun AOT** is available as a separate experimental build, with
local builds and optional GitHub release assets gated by a startup check.
Pending invitations are also protected from reissue by an unauthorized inviter.
OIDC and OAuth login writes now remain compatible with FerretDB deployments
that include a `readConcern` option. Jira imports and List Sync now respect
board-local fields and literal project names, while release checks reject
bundled FerretDB instance state.

This release fixes the following CRITICAL SECURITY ISSUE:

<details>
<summary><a href="https://github.com/wekan/wekan/commit/c0ceeff89b">Prevent an unauthorized inviter from reissuing another user's pending board grant</a>. Thanks to a1barad1 and xet7.</summary>

The `sendInvitation` method could replace a pending invitation's board grant
when any domain-authorized caller re-invited the same email, including with an
empty board list. Re-invites now require the original invitation author or a
site administrator before changing the pending grant or sending the invitation
email again. Unit and browser regressions cover ownership, empty board lists
and unchanged pending invitation records.

</details>

This release fixes the following bugs:

**Database compatibility** - OAuth and OIDC login writes work across the
supported database backends.

<details>
<summary><a href="https://github.com/wekan/wekan/commit/dcd0bff708">Keep OAuth pending-credential writes compatible with FerretDB read concerns</a>. Thanks to Alishara and xet7.</summary>

The Meteor OAuth package can issue an update command that carries a top-level
`readConcern` option. FerretDB rejected that option as an unknown update field,
which stopped OIDC callback handling and could leave the browser unable to find
the matching login attempt. The FerretDB fork now ignores read concerns on
insert, update, delete and find-and-modify write commands, while the WeKan
database conformance catalogue verifies upsert and replace operations with the
option. Fixes [#7055](https://github.com/wekan/wekan/issues/7055).

</details>

and fixes the following bugs:

<details>
<summary><a href="https://github.com/wekan/wekan/commit/6004001c96">Fix import, sync and release validation regressions</a>. Thanks to xet7.</summary>

Jira dropdown imports now reuse only matching fields scoped to the destination
board, and Redmine List Sync escapes project and scope values before building
regular expressions. The admin custom-field checkbox uses its immediately
updated target state, and checklist date badges use their existing translated
titles.

Release bundle validation rejects symlinked, non-regular or initialized
FerretDB `state.json` files, and ZIP archives containing that file. Regression
tests also authenticate CSV exports with the Bearer header, exercise the
current import/export shapes, and keep the documented external-tool and
sandbox paths aligned with the repository.

Focused Node regression suites passed. The full browser and database test run
was still in progress when this entry was written, so it does not claim that
the whole run passed.

</details>

This release adds the following new feature:

<details>
<summary><a href="https://github.com/wekan/wekan/commit/5614cfe029">Build experimental Bun AOT release bundles</a>. Thanks to xet7.</summary>

The manually dispatched workflow builds AOT executables for the documented
Linux, musl Linux, macOS and Windows targets and attaches each tested archive
to the latest published release as `bunaot` assets. The local `build.sh bun-aot`
and `build.bat bun-aot` commands build the current host's archive without
uploading it. Each archive keeps the matching JIT bundle because Meteor still
loads manifests and modules from disk. Its smoke test checks that the AOT
executable boots WeKan through database selection; it does not claim full
database or production testing.

Bun AOT rejected `wekan-ldap`'s mutation of `Object.prototype`. LDAP attribute
lookups now use a local, case-insensitive own-property helper instead. Tests
cover the AOT workflow, safe and checksummed archive handling, release
attachment, and LDAP lookup behavior without the global prototype extension.

</details>

# v13.75 2026-12-20 WeKan ® release

**In short:** **REST API** board background uploads now activate validated
images reliably. **Card Settings** checkboxes change immediately, including on
slower connections.

This release fixes the following bugs:

**REST API** - board background uploads validate, authorize and activate
consistently.

<details>
<summary><a href="https://github.com/wekan/wekan/commit/495cb53564594914379cbdf0d4e82dc26c3887c9">Activate validated board backgrounds uploaded through the REST API</a>. Thanks to AhmedLukman and xet7.</summary>

JSON and raw background uploads could store an image without selecting it
because the board setter expected a Meteor user context that REST requests do
not have. Both formats now wait for image validation and use the authenticated
caller when checking board-admin access and activating the image. Cleanup
preserves an image if a board update hook throws after the board was saved.
Tests cover validation, permissions, both upload formats, failure cleanup and
the active background in board settings. Fixes
[#7054](https://github.com/wekan/wekan/pull/7054).

</details>

**Card Settings** - checkbox feedback stays responsive while board updates
arrive.

<details>
<summary><a href="https://github.com/wekan/wekan/commit/02e7124ad5">Fix delayed Card Settings checkbox state</a>. Thanks to mimZD and xet7.</summary>

Card Settings checkboxes waited for subscription and Blaze rerender timing
before changing their visual state. The shared toggle now updates its
`aria-checked` value and check mark immediately, while the reactive board
value remains authoritative. A focused regression test covers the shared
behavior. Fixes [#7053](https://github.com/wekan/wekan/issues/7053).

</details>

# v13.74 2026-12-20 WeKan ® release

**In short:** **Jira** issue views in XML, RSS, CSV and HTML formats can be
imported and exported. Jira imports report batch results and missing pages;
CSV labels retain hyphens without mistaking their suffixes for colors. An
admin-only PostgreSQL importer now creates boards from supported Jira Data
Center snapshots, with warnings for restricted or unsupported data.
**Nextcloud Assistant** can use WeKan with the signed-in user's permissions.

This release adds the following new features:

**Jira issue views** - exchange issue views with clear data-loss warnings.

<details>
<summary><a href="https://github.com/wekan/wekan/commit/72b5a8d64e">Import Jira issue-navigator XML</a>. Thanks to xet7.</summary>

Jira XML issue exports can be imported from the board import page or into a
selected board scope. Available issue fields, comments, attachments and subtask
references are mapped; missing pages and data not in the export are reported.
The XML reader rejects malformed documents and external entities. Browser and
unit tests cover both import paths and the loss warnings.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/16c29b8593">Export Jira issue-navigator XML</a>. Thanks to xet7.</summary>

Export selected cards or whole boards to Jira-style XML, including available
issue fields, comments and subtask references. The format does not carry
attachment bytes or all WeKan metadata. Tests cover round trips, field
selection, access checks and multi-board exports.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/30c6d4c5e2">Exchange issue and comment RSS views</a>. Thanks to xet7.</summary>

Jira RSS feeds import available issue or comment information, with warnings
about missing pages and fields. WeKan can export both views for a selected
scope or multiple boards. Tests cover real Jira feed shapes, round trips,
access checks and malformed or excessively complex input.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/8a3ec11124">Exchange CSV and HTML issue views</a>. Thanks to xet7.</summary>

Import Jira CSV, Excel CSV, HTML, printable, full-content and Word HTML views
and export Jira-style CSV, HTML and Word HTML. The importer preserves
available displayed fields and warns about information absent from these
partial views. Node and browser tests cover scoped and board imports, exports
and malformed input; imports were compared with an evaluation Jira instance.

</details>

**Jira Data Center snapshots** - import supported project data without
pretending a PostgreSQL snapshot preserves Jira's permissions or plugins.

<details>
<summary><a href="https://github.com/wekan/wekan/commit/d1185a655d">Import Jira Data Center project snapshots</a>. Thanks to xet7.</summary>

Site administrators can select one or more Jira Data Center 12.0.0 projects
for an import using a server-configured, read-only PostgreSQL account. The
snapshot maps supported issue data and public comments, reports restricted
issues and comments, and includes project descriptions and role definitions
as reference metadata. Role memberships do not change WeKan permissions.
Attachment file bytes, user profiles, audit logs, app records and most project
configuration are not imported. Node tests and a Chromium UI test verify
authorization, multi-project import and the visible role catalog.

</details>

**Nextcloud Assistant** - user-bound WeKan actions from the existing header.

<details>
<summary><a href="https://github.com/wekan/wekan/commit/9c72848ffa">Use WeKan from Nextcloud Assistant</a>. Thanks to xet7.</summary>

The [Nextcloud companion](https://github.com/wekan/nextcloud/commit/bf86094)
adds user-bound API tools and confirmation for actions. A local Ollama test
creates a private board through the existing Assistant; tests also check
administrator restrictions, private-board isolation and forged identities.

</details>

and fixes the following bugs:

**Dependency compatibility** - keep imports and installation working after
dependency updates.

<details>
<summary><a href="https://github.com/wekan/wekan/commit/5f3dd626ed">Fix AWS SDK and XML parser compatibility</a>. Thanks to xet7.</summary>

The S3 client now satisfies the storage library's peer dependency. Jira XML
and CalDAV imports use the updated XML parser's error callback, preserving
malformed-document rejection. Dependency and import tests cover the changes.

</details>

- [Keep BOM-prefixed Jira and CalDAV XML working](https://github.com/wekan/wekan/commit/0084d1200c). Thanks to xet7.

**Jira imports** - clearer results and safer handling of imported data.

<details>
<summary><a href="https://github.com/wekan/wekan/commit/d5d6a5a6b4">Fix batch and CSV imports from Jira</a>. Thanks to xet7.</summary>

Batch API imports wait for the server's result before reporting which boards
were imported. CSV labels retain hyphenated names unless their suffix is a
valid color. Browser and mapping tests cover both fixes.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/03a3403a34">Warn when earlier Jira result pages are missing</a>. Thanks to xet7.</summary>

Jira imports now report earlier pages omitted from an offset search response,
as well as later pages. Regression tests cover both directions and the
warning's scoped-import UI path.

</details>

**Jira XML export** - retain available links in exported issue views.

<details>
<summary><a href="https://github.com/wekan/wekan/commit/db77cfab62">Preserve remote links in issue descriptions</a>. Thanks to xet7.</summary>

Remote links are included in the exported description without duplicating an
existing links footer. The round-trip test also checks that unsafe links are
not exported.

</details>

and improves the following developer tooling:

**macOS sandbox** - narrowly scoped access to Docker Desktop settings.

<details>
<summary><a href="https://github.com/wekan/wekan/commit/c7d4db650d">Allow access to Docker Desktop settings files</a>. Thanks to xet7.</summary>

The editor launchers grant access to specific Docker Desktop settings files
while keeping the rest of the user's Library closed. The Docker opt-out
removes the settings grant too. Tests check each generated profile; live
Seatbelt checks still require an editor started outside the existing sandbox.

</details>

**Jira snapshots** - preparing and validating read-only snapshot access.

<details>
<summary><a href="https://github.com/wekan/wekan/commit/e33051b53f">Prepare a Jira PostgreSQL snapshot reader</a>. Thanks to xet7.</summary>

An experimental, read-only snapshot reader targets Jira Data Center 12.0.0.
Its records and timestamps were compared with an evaluation Jira instance,
and tests cover role, version, timestamp-schema and resource checks. The
subsequent admin-only import flow and its verified mapping limits are
documented in the Jira snapshot feature entry above.

</details>

**Nextcloud** - validating the ExApp and its publication workflow.

<details>
<summary><a href="https://github.com/wekan/wekan/commit/93389f204e">Check the ExApp before publication</a>. Thanks to xet7.</summary>

The workflow tests the companion and checks the bridge's version guard and
unauthorized requests against Docker Nextcloud 32 and 35. A container lifecycle
test checks the ExApp's graceful shutdown and retained storage. The companion
sets the stop signal explicitly, and the native test runner uses its current
checkout path. Full Assistant compatibility and deployment tests remain
separate.

</details>

and updates the following documentation:

- [Describe the Jira Cloud form-data export limitation](https://github.com/wekan/wekan/commit/dce1d4cc22). Thanks to xet7.

Thanks to above GitHub users for their contributions and translators for their translations.

# v13.73 2026-12-19 WeKan ® release

**In short:** **OpenProject** live checks cover List Sync in Chromium and can
require a custom-field array with typed values before reporting success. macOS
editor sandboxes can use **Docker Desktop**, with an opt-out and documented
security trade-offs. A shared editor entry point exposes the contributor rules.
Documentation now reflects Undo / Redo, custom board roles and the current
compliance and release-recovery information.

This release improves the following developer tests:

**OpenProject** - live import and List Sync verification.

<details>
<summary><a href="https://github.com/wekan/wekan/commit/680fbf57f6c5d182530ce24166ddc81741fc97d0">Verify typed arrays through the List Sync UI</a>. Thanks to xet7.</summary>

The Chromium test sends arrays containing numbers, booleans, nulls and strings
through a simulated OpenProject response. It checks initial Sync, updates,
sparse responses, clearing and JSON export while retaining unrelated records.
Verification against a real source returning typed arrays remains open.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/719dc19a456f6c26b547888aa57fff368dabcd9c">Test real List Sync in Chromium</a>. Thanks to xet7.</summary>

The opt-in UI test connects to a scratch OpenProject project, syncs its work
package through the list popup, changes its title remotely and verifies the
updated card. It restores the source title afterwards. The full affected
Chromium spec passed against OpenProject 18.0.2.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/b010e963a0ddf659c0c4388d355652f8626caa41">Check typed OpenProject custom-field arrays</a>. Thanks to xet7.</summary>

The read-only import, JSON round-trip and Sync planning check can now require
an array containing a number, boolean or null. It selects a matching work
package rather than passing on an unrelated object field. Local fixtures cover
each value type and missing arrays; live workspace verification remains open.

</details>

and improves the following developer tooling:

<details>
<summary><a href="https://github.com/wekan/wekan/commit/625d16610f6722a902a366b7e52ad2e962676245">Allow Docker Desktop in macOS editor sandboxes</a>. Thanks to xet7.</summary>

The three editor launchers grant access to the account's Docker Desktop
socket and report daemon availability in their checks. The grant can be
disabled and its effect on sandbox isolation is documented. Tests cover each
generated profile and opt-out; live Docker access still needs verification
from outside an existing macOS sandbox.

</details>

and documents the following repository guidance:

<details>
<summary><a href="https://github.com/wekan/wekan/commit/1bcf63debac922209121f41bc479019864bdba7e">Provide repository rules through an editor-specific entry point</a>. Thanks to xet7.</summary>

Editors that load repository-specific instructions now have an entry point
that directs them to the canonical `AGENTS.md` rather than maintaining a
second copy of workflow rules. A regression assertion keeps the entry point
linked to those rules.

</details>

and refreshes the following documentation:

<details>
<summary><a href="https://github.com/wekan/wekan/commit/96532fd1926cd564fc59e00476953d04a064297f">Refresh Undo, roles, compliance and release documentation</a>. Thanks to xet7.</summary>

The backup and testing guidance now names Undo / Redo controls and records
the role and compliance changes already implemented by the codebase.
Current release-recovery tasks no longer remain duplicated in the maintainer
backlog, and compliance inventory, data sources and API guidance use the
newest project names and evidence.

</details>

Thanks to above GitHub users for their contributions and translators for their translations.

# v13.72 2026-12-17 WeKan ® release

**In short:** The s390x launcher starts under QEMU. Sixteen v13.67 ZIPs,
sixteen single-file executables and two AppImages await testing.
Bun passed connection tests on Linux ARM64 with glibc and musl and
browser tests on FreeBSD ARM64, Linux x64 and both Mac architectures.
Twelve Snaps passed file checks.
Jira and OpenProject skip ambiguous options. Jira imports preserve privacy,
archive and deletion records and project picker types. Cloud checks cover
formatted edits. Redmine priority moves preserve notes and links.
Release inventories include shared dependencies and can be rebuilt from
v13.31 onward. ARM64 builds can use verified Node.js archives when Docker
tags lag. Advisory reports recover missing repository names.
Build reports identify skipped jobs.

This release updates ARM64 builds and advisory reports:

<details>
<summary><a href="https://github.com/wekan/wekan/commit/e2fcd54d429261742d90c01b9f26ae2a6c255666">Recover the v13.67 FreeBSD ARM64 Bun ZIP</a>. Thanks to xet7.</summary>

The extracted ZIP passed Argon2, bcrypt, Sharp, HTTP and DDP checks
on FreeBSD 14.5 with FerretDB. Chromium verified signup, private board
creation and rejection of anonymous board creation. After a restart,
the database health check and sign-in page worked and the board remained.
</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/e7cd53c6473111a7bc88fd317c6f7f6524a39212">Identify skipped jobs in build reports</a>. Thanks to xet7.</summary>

Reports list skipped jobs with the workflow and commit so maintainers can
tell when a failed prerequisite prevented Bun or other builds from starting.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/06e6a751475b5f05fafb41ec0336f005ed5bcec9">Recover the v13.67 Bun ZIP and single file for Linux ARM64 musl</a>. Thanks to xet7.</summary>

Both packages passed native addon, HTTP and DDP checks with FerretDB.
Linux builds now check Canvas pixel rendering and PNG encoding, including
when an older archive omits Canvas from its native module list. On musl
systems without Alpine detection, set <code>LIBC=musl</code> to load the
correct password addons.
</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/59d790ed8f0452017f4d1d924ead86917672d56a">Rebuild ARM64 modules without waiting for a Node.js Docker tag</a>. Thanks to xet7.</summary>

The ARM64 job uses the Node.js archive and checksum selected during
preflight. Packaging omits bcrypt development dependencies and recognizes
case aliases on Docker Desktop mounts. The Store job skips downloads when
all three Snap build jobs were skipped.
</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/52f2711dcbfa149a3deb2d7f69573b85f9ee93a2">Show repository names in organization advisory reports</a>. Thanks to xet7.</summary>

When GitHub omits the repository object, the report reads the owner and
repository from the advisory's GitHub web or API URL.
</details>

This release updates single-file builds and extends v13.67 recovery:

<details>
<summary><a href="https://github.com/wekan/wekan/commit/b98c30bf224ea76cd169de874e81d37d3bc89be1">Recover v13.67 Bun packages for Linux x64 with glibc and musl</a>. Thanks to xet7.</summary>

Both ZIPs and both single-file executables passed native addon, HTTP
and DDP checks with FerretDB under Rosetta in Linux VMs. Chromium
verified signup, board creation and rejection of anonymous board
creation on all four packages. Release All Missing now tracks all six
recovered Linux and macOS Bun executables.
</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/c629429a19dac1df471a8fb50fbaf6704d4e0052">Recover the v13.67 Bun ZIP and single file for Linux ARM64</a>. Thanks to xet7.</summary>

The native addon rebuild now runs through a symlinked release directory.
Bun ZIPs omit AppleDouble metadata carried over from macOS archives.
Both Linux ARM64 packages passed Argon2, bcrypt, Sharp and Canvas
checks and served WeKan over HTTP and DDP with FerretDB. The single
file also passed extraction and cache reuse checks.
</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/2eb3b47f2ede4e038b30c8009aaf3e373d0c284c">Recover five 32-bit v13.67 single-file executables</a>. Thanks to xet7.</summary>

Release All Missing now tracks Linux ARMHF, ARMv6, generic ARMv7 and
i386 and Windows x86 executables. All five passed checksum and archive
checks. The four Linux launchers printed help and version information
under QEMU. Native startup, sign-in and restart checks remain open.
</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/b4d22f9dc5dedf2d71d8c5ef29da3964a00ce8af">Fix the s390x single-file startup crash</a>. Thanks to xet7.</summary>

The builder keeps Node.js at its original load addresses when adding
the embedded archive. The recovered v13.67 executable passed checksum
and archive checks and printed help and version information under
QEMU on Linux. Native startup and sign-in checks remain open.
</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/8d91a71c5bfe5298ec39e4f0538f74e4fcb0a119">Check byte order when building single files</a>. Thanks to xet7.</summary>

Node.js writes the embedded archive header in its own byte order.
The builder now rejects a little-endian host for big-endian s390x.
The Linux release job uses the bundle's s390x Node.js through QEMU
and checks that the packaged launcher prints its help before upload.
</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/bdba15fed6a2ca0b94364982265aa9528ba185c9">Recover six more v13.67 single-file executables</a>. Thanks to xet7.</summary>

Android ARM64 and x64, Linux LoongArch, and x64 FreeBSD, NetBSD and
OpenBSD passed architecture, checksum and embedded archive checks.
The release inventory includes each file and its checksum. Native
startup tests are pending.
</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/ba56b1de58fe3f32b2ac744b8f1abc11de8be86d">Recover four Linux and Windows single-file executables</a>. Thanks to xet7.</summary>

The release inventory now tracks Linux RISC-V and ppc64le and Windows
x64 and ARM64 executables and their checksums. The recovered files
passed architecture, checksum and embedded archive checks against their
source ZIPs. Native startup and sign-in tests are still pending.
</details>

This release extends the Jira Cloud description checks:

<details>
<summary><a href="https://github.com/wekan/wekan/commit/9836a09fd21e171f6d1eeac6b7ed7d957970d03e">Check code and formatted text edits in Jira panels</a>. Thanks to xet7.</summary>

The read-only panel check edits each code block locally and verifies
wrapping, hidden line numbers and placement inside and outside tables.
A separate check edits the middle of adjacent strikethrough, bold and
italic text and checks for lost formatting or extra markup.
</details>

This release adds Redmine priority mappings:

<details>
<summary><a href="https://github.com/wekan/wekan/commit/65a0dc2464de96baccda0db7624c619a5cb72f72">Verify priority moves with Redmine 7.0.4</a>. Thanks to xet7.</summary>

A child issue changed from Normal to High and became private. Syncing
Normal first kept the card while the issue was hidden. Once the issue
was visible again, High picked up the same card with its local note,
parent and separate dependency intact. All four Redmine mapping tests
passed in the Meteor app.
</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/dd893b19f7896f89cdba0f509a6771821ec06272">Keep Redmine status and tracker choices available during priority outages</a>. Thanks to xet7.</summary>

If Redmine temporarily cannot list priorities, Board Sync still offers
status and tracker mappings. Priority lists wait for confirmation before
reading issues. A FerretDB test with fixture data verified that moving
a child issue from Normal to High kept its ID, note, parent and dependency.
</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/f3afcaefbc49fee823bb1c43171c48d7b86f87aa">Map Redmine priorities to separate lists</a>. Thanks to xet7.</summary>

Board Sync can separate Normal and High issues, including closed issues.
It checks each issue against the selected priority and prevents overlapping
status, tracker and priority mappings for the same project.
</details>

This release improves Jira Sync, import and export:

<details>
<summary><a href="https://github.com/wekan/wekan/commit/4dee07aebd198bae9d7b1b3b9848af06d50c7dfc">Skip conflicting Jira choices during Sync</a>. Thanks to xet7.</summary>

When changing priorities, components or versions, Sync skips disabled
choices and new selections whose ID has conflicting names. It can still
keep an archived version already attached to the issue.
</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/f76c75cd5682d95e91900003652bea33432e782c">Keep Jira project pickers through JSON round trips</a>. Thanks to xet7.</summary>

Imports preserve project names and empty selections. When a project
picker and an ordinary select share a name, export sends the imported
project choice to the picker.
</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/02e9254ca252d54169fc837400695ececf470464">Export dropdowns to Jira single-project pickers</a>. Thanks to xet7.</summary>

When creating an issue, WeKan matches a dropdown choice to a unique
project name in the picker's allowed values. It skips archived, deleted
or disabled projects and checks the saved project ID after creation.
</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/d3911f5102ac7f26937147823ae9ffe46f80c80d">Keep Jira project privacy and lifecycle records</a>. Thanks to xet7.</summary>

Imports keep supplied privacy, archive and deletion flags and the
associated archive, deletion and retention dates. When Jira reports a
restored project, WeKan drops stale dates from search results. The
imported metadata leaves board visibility and archive status unchanged.
</details>

This release adds Redmine tracker mappings:

<details>
<summary><a href="https://github.com/wekan/wekan/commit/4a898c7ee8f8072c667590d7e5c8c4c483b1aac3">Verify tracker moves with Redmine 7.0.4</a>. Thanks to xet7.</summary>

After a Bug became a Feature, syncing Bug first kept the same card ID
and local note when Feature picked it up. A closed bug stayed on the
board and an issue from a subproject stayed out. The Meteor tests also
cover parent and dependency links during a tracker change.
</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/2dd6a812465894fd42d5826cc87eb4ddf217ed5a">Map Redmine trackers to WeKan lists</a>. Thanks to xet7.</summary>

Choose a project and look up its trackers. Sync includes open and closed
issues and checks each issue against the selected tracker. Board setup
rejects overlapping status and tracker mappings for the same project.
</details>

This release fixes Jira and OpenProject exports and Sync:

<details>
<summary><a href="https://github.com/wekan/wekan/commit/206d704bf4e253a9d31e34d8ac4701b1aa36f373">Keep OpenProject selections when dropdown options share an ID or link</a>. Thanks to xet7.</summary>

Sync preserves the current selection and skips sending the ambiguous
field and its paired comment. Unrelated edits can still go through.
After the duplicate is repaired, the next Sync resumes updates.
</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/cc1c30d39aec85f6e1a406ffe6531e1b757a4ac6">Keep Jira Cloud code wrapping and line numbers when editing descriptions</a>. Thanks to xet7.</summary>

Import, export and List Sync preserve both display settings in code
blocks, including those in panels and table cells. Sync stops if an edit
drops or changes the settings.
</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/829fded76ba45a3c4a3aff0ca30ded5d0ad9adf6">Keep OpenProject JSON choice titles and links together</a>. Thanks to xet7.</summary>

Export skips dropdowns with ambiguous option IDs. If a selected option
was deleted, WeKan omits the selection so its internal ID cannot become
a new label on import. Valid selections keep their order and links.
</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/33f11874924f7e7d00469aa80e50275ed09a849c">Check the full OpenProject choice list before clearing a field</a>. Thanks to xet7.</summary>

WeKan skips ambiguous selections. It also skips a clear and its paired
comment when the list mixes people and versions or conflicts with the
declared field type.
</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/6b533adc7995cd2718f638d0f7b92da691bb692a">Skip ambiguous dropdown options in Jira JSON and API exports</a>. Thanks to xet7.</summary>

When two options shared a local ID, exporting a card could select the
wrong value. WeKan skips the affected field and still exports valid
fields with the same title.
</details>

This release improves recovery of missing packages:

<details>
<summary><a href="https://github.com/wekan/wekan/commit/2f00eda675f08c2066dfe9f80da365225100feec">Recover missing CycloneDX inventories in Release All Missing</a>. Thanks to xet7.</summary>

From v13.31 onward the release scan checks for the JSON inventory.
Recovery uses the tagged manifests and Node.js version and leaves
existing inventories alone. A local rebuild of v13.67 matched the
staged inventory apart from the generation time and serial number.
</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/6e30f008542125d9e06ffda880f8352fd218826d">Include production dependencies shared with development tools in the release inventory</a>. Thanks to xet7.</summary>

The original npm command omitted six direct dependencies for v13.67.
The rebuilt CycloneDX inventory includes 595 production components.
The release job checks for missing components and broken dependency
links before uploading the inventory.
</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/2f6d4da10ad81db73051f780af10d3c6c59a6ea1">Fix ARMv7 recovery coverage and Snap launcher checks</a>. Thanks to xet7.</summary>

The matrix test uses a release that includes generic ARMv7 and ARMHF.
The Snap verifier escapes the complete launcher name so the text-file
check no longer mistakes the launch command for a Python file operation.
</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/4584a44dd733576b643f3cba9171aefe2914b52b">Verify recovered WeKan and Ondra Snaps against their release ZIPs</a>. Thanks to xet7.</summary>

The offline verifier checks package metadata, desktop launchers and the
size and contents of application files. Both v13.67 variants passed on
all six target architectures. We also verified their SHA-256 files.
Testing under strict confinement on Linux is still pending.
</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/add4c3f01e4f725072af719d3d7b0cbac1179f79">Recover v13.67 ARMHF and i686 AppImages for Linux testing</a>. Thanks to xet7.</summary>

Both images passed extraction and checksum checks. All 62,268 files in
the extracted bundles matched their source ZIPs. Linux startup tests and
publication remain pending.
</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/c4f5bf28392845329d2cb74c8bea924018c8ba69">Recover v13.67 Bun packages for both Mac architectures</a>. Thanks to xet7.</summary>

Both extracted ZIPs and both standalone executables passed native addon,
HTTP, DDP and Chromium checks using the tagged WeKan source and Bun 1.4.5.
The release inventory includes the staged executables even before the
ZIPs are published. It also lists the staged v13.56 Bun executables when
run without a GitHub inventory.
</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/fbc9038ce618df063cdf6269b2659aa32dfae017">Recover sixteen v13.67 ZIPs and restore generic ARMv7 recovery</a>. Thanks to xet7.</summary>

The release inventory now tracks the staged Windows x86, generic ARMv7
and x64 BSD ZIPs alongside the other v13.67 packages. The ZIPs combine
v13.67 application files with verified v13.68 platform components.
Archive contents, Node architectures, telemetry and checksums passed
local checks. Native startup testing and publication remain pending.
</details>

# v13.71 2026-12-17 WeKan ® release

**In short:** Jira JSON import and export now preserve cleared URL fields
so an empty address stays distinct from a field missing from the issue.
Maintainers can compare recovered packages and checksum files with the
published GitHub release before deciding which files still need uploading.
**Sandstorm** repairs legacy account indexes that could leave a restored
grain stuck on “WeKan is starting”.

<details>
<summary><a href="https://github.com/wekan/wekan/commit/3d03b51db491d8a3550b387c1c6fad6475552dbf">Repair legacy account indexes before Sandstorm login starts</a>. Thanks to xet7.</summary>

Older SQLite databases could omit the sparse option on account indexes.
FerretDB then rejected the Sandstorm identity index with error 85 and
Meteor exited before serving the grain. The launcher now runs the same
selective repair as the Snap before loading Meteor. It preserves uniqueness
and leaves custom indexes alone.
</details>

This release includes the following release recovery work:

<details>
<summary><a href="https://github.com/wekan/wekan/commit/05f75ed1061ddbf1a3100f29ddf93c8801c80ef5">Recover v13.67 Windows packages for native testing</a>. Thanks to xet7.</summary>

The staged x64 and ARM64 ZIPs combine the v13.67 application with Windows
components from v13.68. Both passed archive integrity and telemetry checks.
The x64 EXE passed payload verification against the recovered ZIP.
Native Windows testing and publication remain pending.
</details>

This release adds the following release check:

<details>
<summary><a href="https://github.com/wekan/wekan/commit/529246e8a7f02703c8e2c1c39e21c332778a8456">Check recovered packages against GitHub release digests</a>. Thanks to xet7.</summary>

Run `node releases/verify-recovery-assets.mjs` with a release tag and
the local package paths. It verifies the staged checksums, then reports
missing files, different contents and uploads without a usable digest.
The check reads the public release without changing it.
</details>

This release fixes the following import and Sync issues:

<details>
<summary><a href="https://github.com/wekan/wekan/commit/feb2f1f734970a5827d228d41da758eeb95c7b0b">Preserve cleared Jira URL fields across JSON transfers</a>. Thanks to xet7.</summary>

WeKan records an empty URL as an explicit null. Export to Jira can then
clear an optional destination field without changing required fields.
</details>

# v13.70 2026-12-17 WeKan ® release

**In short:** **Taiga** and **Microsoft Lists** imports suggest status
mappings. Lists exports skip ambiguous columns. The first Sync applies
remote renames to existing cards. **OpenProject** supports comment export
and write-back for scalar and linked fields.
Intel Mac ZIPs include MongoDB Database Tools. Mac disk images can build
without writing to `/Volumes`. BSD and Linux musl downloads exclude
FerretDB test data. Startup batches list history checks and retries
SQLite schema checks after concurrent changes.
Admin CSV links omit session tokens. The Problems summary shows repair
progress and lets admins resolve duplicate card numbers individually.
Caddy templates retry connections during brief restarts.

This release fixes the following administration issues:

<details>
<summary><a href="https://github.com/wekan/wekan/commit/a1c91e3b0ef9ae5ff81f2dfb9a4a670cd4cce281">Speed up swimlane upgrades and reduce notification and proxy errors</a>. Thanks to xet7.</summary>

A new position history index supports list lookups across boards. The
upgrade checks up to 64 boards together and keeps their lists separate.
Notification and Sync workers now check existing reservations without
trying to insert a duplicate key. The Snap and Docker Caddy examples
retry refused connections for up to five seconds. Existing custom
Caddyfiles need the retry settings added manually.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/0caa152ecb1809f0a794825fccd6847dae7bb07c">Protect admin CSV downloads and repair card references</a>. Thanks to xet7.</summary>

Admin CSV requests now require the Authorization header. Broken cards
get a list on their own swimlane or a shared list. A second check after
insertion catches concurrent card number collisions. Admins can confirm
repairs for missing parent links and mismatched checklist items on the
same board. The summary removes duplicate warnings and improves Finnish
report labels.

</details>

This release fixes the following import and Sync issues:

<details>
<summary><a href="https://github.com/wekan/wekan/commit/81c9c51e0f8d90161c621aeef04be4f97b557763">Respect required Jira fields when exporting empty text and URLs</a>. Thanks to xet7.</summary>

Jira API export clears empty single-line and URL fields only when Jira
marks them as optional. If Jira keeps a default value, the export reports
the field as skipped.
</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/ddf4b4664a7f53fbac246c7416c9df7414fc35c6">Keep Microsoft Lists exports on the intended columns</a>. Thanks to xet7.</summary>

Export and Sync skip ambiguous and read-only columns. For example, a
read-only Description no longer sends card text to Notes. Sync clears a
description only when Graph marks the column as optional, so a required
description does not block other edits.
</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/ee10c8750027640b7a809790f72c74548c88f7f9">Keep invalid Microsoft Lists timestamps from changing card dates</a>. Thanks to xet7.</summary>

Import and Sync ignore impossible dates and timestamps without a time
zone. An explicit null from SharePoint still clears the date. Write-back
skips invalid dates while allowing other edits to proceed.
</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/be1b5e4333a17b9ecdc4cd800c92aee3ff7012e2">Distinguish Microsoft Lists choices in Board Sync</a>. Thanks to xet7.</summary>

The picker separates same-name columns, long labels and choices named
like the empty value. The read-only SharePoint check compares imported
card placement and status mappings with Board Sync by ID.
</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/2381b5e85de9d083a3049ea7f18561d06bd8620b">Import Microsoft Lists by status and prefill Sync mappings</a>. Thanks to xet7.</summary>

Import creates a list for each known status choice and an empty-value
list. A status change before the first Sync moves the existing card
with its local notes. If any status is missing or unknown, import keeps
the cards together in Items for whole-list Sync.
</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/db4db98e2a4eb44d196da95edc8bf0a82f3bca91">Avoid false conflicts on OpenProject timestamp and link comments</a>. Thanks to xet7.</summary>

Sync can now write a comment when OpenProject returns the same instant
in another time zone or normalizes a URL. Changes to fractional seconds
still count as conflicts. Plain text keeps its exact comparison.
</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/7016d3553e82ed11e93ee6d5ac1385c07c2de817">Reject duplicate OpenProject choices when checking field comments</a>. Thanks to xet7.</summary>

Duplicate or missing links could hide a concurrent selection change.
Sync now requires a distinct link for each choice before sending its
comment and when confirming saved selections. Choices can still change
order without causing a conflict.
</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/90a1ee3d1f6b23649784e1c1a7695cc36e20e53d">Recheck OpenProject field visibility before writing comments</a>. Thanks to xet7.</summary>

Sync keeps a comment local if its field appears or changes between a
scalar and a link before write-back, even when the work package lock
version stays the same. Independent edits can still proceed.
</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/606c730cadfa9337023615384880726dede59374">Refresh OpenProject custom choices for each exported card</a>. Thanks to xet7.</summary>

A failed lookup or a changed hierarchy during preview could cause later
cards to lose a valid choice and its comment. Export now checks the
catalog again for each card while sharing reads within each form.
</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/bd4d8eac2f42fd816e241fa7e61f03b4de2fc84c">Match OpenProject hierarchy choices by their full branch</a>. Thanks to xet7.</summary>

Export uses the original labels even when WeKan adds display suffixes.
A nested choice is skipped if its ancestors are missing or an extra
level in the destination would put it under a different parent.
</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/3c001871db8103d4115ecb276d8a37597cc50938">Keep OpenProject field comments out of Jira custom fields</a>. Thanks to xet7.</summary>

Jira API and JSON exports now preserve the text type and original name
of a field paired with a comment. A local rename still takes precedence.
Use OpenProject JSON to transfer both the value and its comment.
</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/7d6760f295f2a9ebc5c10d53babea765bd53a20b">Map Microsoft Planner tasks without a bucket to a separate list</a>. Thanks to xet7.</summary>

Use <code>planID/~</code> for tasks with an explicit null bucket ID.
These tasks no longer interrupt Sync for other buckets. Sync checks
bucket membership again before writing changes back to Planner.
<a href="https://github.com/wekan/wekan/commit/547b9835efac658dee4aaea7e5c941dbda361c6b">Meteor tests</a>
verify that assigning or clearing a bucket preserves the card, local
notes and checklist edits, including a move before the first Sync.
</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/6a7942ab7224b227b4505d6252179aaf9b2b5318">Reject conflicting task IDs when exporting new Jira Cloud issues</a>. Thanks to xet7.</summary>

New issue exports now reject a task that shares a local ID with a
paragraph. The read-only task check also verifies new issue exports,
including nested tasks in panels, disclosures, table cells and lists.
</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/05e60979e87f804f8842b68021559520c103fffa">Check adjacent and nested Jira Cloud tasks before write-back</a>. Thanks to xet7.</summary>

The read-only description check can now edit a local copy of each task
paragraph and verify task IDs, states, nesting and paragraph boundaries
after inserting a paragraph before the lists.
</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/de0580dbed30f7313399085d7148c08785ea5124">Keep adjacent Jira Cloud strikethrough, bold and italic text distinct</a>. Thanks to xet7.</summary>

Editing adjacent strikethrough spans could leave literal tildes in Jira.
Transfers now preserve the plain formatting tags that separate adjacent
spans, including inside panels. Tags with attributes remain blocked.
</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/d99ff35af8c822d59b3c5dfe4d423b6023fa1641">Merge independent OpenProject custom field object edits</a>. Thanks to xet7.</summary>

List Sync keeps local and remote edits to different entries in the same
JSON record. Conflict review shows both complete results, including
explicit clears and values omitted from the latest API response.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/cf822fb74c6275e36c906bd44e7f248f83068de5">Keep typed arrays in OpenProject custom fields</a>. Thanks to xet7.</summary>

Import, JSON export and List Sync preserve numbers, booleans and nulls
inside arrays in the read-only source custom field objects record. The
record keeps the order and repeated values. An empty array clears only
the corresponding entry.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/4fbb7c55bfd83b8d54d9270c6541f584f1693573">Check OpenProject field values before writing their comments</a>. Thanks to xet7.</summary>

Sync keeps a comment local when its previously synced field is missing or
in conflict. Before writing a comment by itself, Sync checks the field
again, even when the work package lock version has stayed the same.
Reordering the same selections still allows the comment update.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/54fb81ab60ce0491a77b572da5db8ba44b7a8d6d">Keep OpenProject comments with confirmed field edits</a>. Thanks to xet7.</summary>

When Sync submits a field and its comment together, it withholds the
comment if the field is rejected or changes before write-back. Independent
edits can still proceed. Export and Sync also recheck linked catalogs when
a preview omits the schema or a previously confirmed field.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/52551c8bf4e9cc0518c448556b02a79524b20bcb">Refresh OpenProject choices when a form reuses a catalog URL</a>. Thanks to xet7.</summary>

Export checks linked options, versions, hierarchies and people again
when the preview returns a schema. If the choice no longer matches,
WeKan skips the field and its comment. Sync rechecks linked versions
and hierarchies before accepting a combined edit.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/fe400bad725da2491a1ae33274a9430ef26335f9">Export OpenProject hierarchies as Jira cascading selects</a>. Thanks to xet7.</summary>

Jira API and JSON exports preserve the parent of a selected child in
two-level, single-select hierarchies. Duplicate child names under different
parents stay distinct. For deeper or incomplete catalogs, JSON keeps
dropdown labels and API export skips the field.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/b42a3cb0f1f3df7777e6b1a22e013fe9a8edfaa5">Export Jira cascading selects and custom labels to OpenProject</a>. Thanks to xet7.</summary>

OpenProject API export checks the original Jira field title and matches
a cascading selection to a unique root or root and child. Custom labels
must match destination list options. OpenProject JSON keeps both Jira
control types for reimport, including fields that share a title.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/c905ce45a8b14a27201a56c878ca9e3bffbcc908">Keep Jira choice controls distinct through OpenProject JSON</a>. Thanks to xet7.</summary>

OpenProject JSON distinguishes version pickers from ordinary list options.
WeKan restores Jira single and multiple selects, radio buttons, checkboxes
and both version pickers on reimport, even when they share a source name.
Choices with only a title carry no invented resource ID.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/997cb5767c02ac0462ebe86bb01626af6cde0cc5">Keep OpenProject version pickers in Jira JSON exports</a>. Thanks to xet7.</summary>

Jira JSON preserves single and multiple version selections and explicit
clears. It carries version names without OpenProject resource URLs. Mixed
catalogs keep their labels as ordinary dropdowns.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/a6f823c5d5c353862a735a5096528be485c0a3bf">Match version pickers between Jira and OpenProject during API export</a>. Thanks to xet7.</summary>

Single and multiple version selections use the destination's version IDs.
Jira selects, radio buttons and checkboxes map to OpenProject list options,
even when a version field has the same name. Empty selections keep their
field type too.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/2d84c0e3abe3c6bcb53106cf4613ad0c4b01a51a">Sync unassigned TickTick tasks to a separate list</a>. Thanks to xet7.</summary>

Map the Tasks list to `project/~`. When TickTick returns a null or empty
column ID, Sync moves the existing card there with its local edits. If
TickTick omits the assignment, the card stays in place.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/609af5aa2f81a6b2e6b75dfaf743de2fefaed6b3">Map Fizzy cards without a column to a separate list</a>. Thanks to xet7.</summary>

Choose `column=null` in Board Sync to collect cards whose column Fizzy
explicitly reports as empty. Moving between mapped lists keeps the card,
checklist steps and copied files. If Fizzy omits the column field, Sync
leaves the card in place.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/c07a4a840868307b1cf0240cda0481fc8821127d">Map Asana tasks without a section to a WeKan list</a>. Thanks to xet7.</summary>

Choose `section=null` in Board Sync or enter `project/~` in List Sync.
WeKan checks the selected project's membership and leaves other
projects alone. Subtasks without their own membership follow the parent.
Import suggests the mapping when the tasks share one unambiguous list.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/fd69359fc72d4bb5db1fdba1dc667d22230569f3">Map Todoist tasks without a section to their own list</a>. Thanks to xet7.</summary>

Choose `section_id=null` in Board Sync or enter `project/~` in List Sync.
Only tasks with an explicit null section qualify. Project discussions
stay separate. Moving a recurring subtask into or out of this list
keeps its card ID, local note and parent link.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/7bfc399634f109ede0e6321d53ac89959d2f76f7">Verify Import, Export and Sync in board, swimlane, list and card menus</a>. Thanks to xet7.</summary>

All four menus share the API import and direct export choices. Tests
check the selected destination, credential clearing on export and the
Sync settings each menu opens. Card and swimlane Sync use linked
sources. The tests simulate service calls.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/bb13d2cbef657a4944d8b3d3b2e5952a42d331a5">Separate custom and system fields with matching names in JSON exports</a>. Thanks to xet7.</summary>

Jira JSON gives imported custom fields a free numbered suffix when
their names are reserved. OpenProject JSON keeps scheduled duration
separate from same-name custom text and preserves Jira estimates as
custom numbers, including zero and explicit clears.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/9ef700c26aec5233effac00159bc842da8ca0964">Protect imported custom values from same-name system field mappings</a>. Thanks to xet7.</summary>

Jira and OpenProject Sync now ignore fields marked for other uses when
matching system fields by name. A custom field called Jira environment
keeps its own value. API exports also check field settings before using
a same-name value for a system field.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/1b6719bdf517ec105e8b465fd32fe9dd7bc822ae">Keep Jira formatting in multiline custom fields during JSON transfers</a>. Thanks to xet7.</summary>

Whole and streamed Jira exports preserve task IDs, dates and quote
markers in multiline fields. Board and scoped imports use the field
schema to retain those markers while removing active markup. Plain
text fields keep their usual filtering.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/a74fa7a5406842359b6d8f65dfc8272bf761b61f">Match single-line and multiline fields between Jira and OpenProject</a>. Thanks to xet7.</summary>

API and JSON exports map Jira multiline fields to OpenProject Formattable
fields and single-line fields to String fields in both directions. This
keeps same-name controls separate. Jira import also preserves explicit
blank single-line values without filling in missing fields.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/ca57ccde4108b18c4ac8c1639f2a0c5f4e08cf91">Map Jira URL and OpenProject Link custom fields in both directions</a>. Thanks to xet7.</summary>

API exports match links to writable URL fields even when a text field
has the same name. WeKan skips links over 255 characters on Jira API
export. Jira JSON keeps the whole field as text in that case so that
short links, long links and empty values survive reimport together.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/094fd5bf520172ef99918542a72e4f2aeb6d3019">Keep custom date types when exporting between Jira and OpenProject</a>. Thanks to xet7.</summary>

Jira calendar dates stay dates in OpenProject. OpenProject timestamps
keep their time in Jira. API and JSON exports use the imported field type
while ordinary WeKan date fields keep their existing defaults.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/f779dd0c25ac947cc53d1debc7cfde6907338e9f">Keep standalone Jira formatting through JSON export and reimport</a>. Thanks to xet7.</summary>

A date could turn into plain text when it was the only formatting in a
field. Round-trip tests now cover Cloud dates, highlighting and tables
as well as Data Center citations, panels and quotes in descriptions,
environment fields and comments. Scripts and event handlers are removed.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/11f1d96bda32e38890701c9739e702634d5d818d">Keep Jira Cloud task lists through Jira JSON export and reimport</a>. Thanks to xet7.</summary>

WeKan keeps task markers in descriptions, environment fields and comments
while removing scripts and event handlers. Tests cover whole and streamed
issue exports, board and scoped imports, and tasks inside tables.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/40d6f1b930d2dd55ccab8ccd76416abb2c65554b">Read Sync mapping metadata from the sanitized API import</a>. Thanks to xet7.</summary>

The parser and Sync setup now use the same checked provider document
when an import is sanitized before parsing. Integration tests cover
imported cards moving between mapped lists.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/012e7bbb92a511e187c293a9ce795e35f0802572">Export imported tasks to new Jira Cloud issues</a>. Thanks to xet7.</summary>

New imports record task type and completion state so export can recreate
tasks, including subtasks and tasks in tables. Ordinary bullets stay
bullets. Older imports without task markers still export as bullets.
Tests check the outgoing issue, invalid markers and both viewer sanitizers.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/871beeb075cedffd728c0f8ede2849e72b48a90b">Edit Jira Cloud tasks in panels, expandable sections, tables and lists</a>. Thanks to xet7.</summary>

WeKan displays task completion symbols and keeps task lists inside their
original containers during text edits. Tests cover six placements,
including panels and disclosures inside tables. Adding prose before a
panel works. Moving its task list to another panel stops write-back.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/bd887c1f0ffa1fc5906591c4e93d7d8776fd2b00">Edit nested Jira Cloud tasks and tasks with multiple paragraphs</a>. Thanks to xet7.</summary>

Sync preserves parent tasks, paragraph boundaries, IDs and completion
states during text edits. Tests cover three levels of tasks, adjacent
sublists, empty tasks and small text. Sync rejects changes that move
a sublist to another parent.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/e7fce89819fb1d54d5d402b3d711d3329b9ba103">Edit text in top-level Jira Cloud task lists</a>. Thanks to xet7.</summary>

WeKan shows open and completed tasks separately. Sync preserves the
task IDs and completion states when writing text edits back to Jira.
Tests cover adjacent lists, empty tasks, formatted text and a Jira
response that changes an ID or completion state.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/ca03c21a9a352b685ef465244b794ae9ff4a68e1">Check small paragraph edits before writing to Jira Cloud</a>. Thanks to xet7.</summary>

Set `WEKAN_LIVE_JIRA_SMALL_TEXT_ISSUE` for the read-only description
check. It edits text locally and compares paragraph size and placement
in panels, list items, expandable sections and table disclosures.
Fixture tests verify that missing examples fail the check.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/8a067541bb77e0607cc0c119d7eb8b246b2e2268">Keep small paragraphs in Jira Cloud descriptions</a>. Thanks to xet7.</summary>

Card details show small text in panels, lists and expandable sections,
including disclosures inside tables. Sync preserves the size when you
edit the text. Tests cover each container, sanitization and rejection
of unsupported sizes or placements.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/34ec3d1b70f9b0354943c64fe76d2e3cffd6fb1c">Verify milestone changes with Gitea and Forgejo</a>. Thanks to xet7.</summary>

With local Gitea 1.27.3 and Forgejo 17.0.3 servers, assigning and then
clearing a milestone moved the same WeKan card in both directions.
Syncing the origin first preserved the card ID and local note. A repeat
Sync created no duplicate. Regression tests also cover the return trip
with simulated GitHub and GitLab responses.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/b22eec11125faffa2723693eb33b1a5c2162460a">Move the existing card when a repository issue changes milestone</a>. Thanks to xet7.</summary>

GitHub, GitLab, Gitea and Forgejo Sync keep the original card until a
mapped destination confirms the move. Meteor tests with simulated
repository responses verify that assigning a milestone preserves the
card ID and local note and leaves a whole-repository copy independent.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/7a463544d140da88cb812d37ec0bf6525f56a45e">Map GitLab, Gitea and Forgejo issues without a milestone to a separate list</a>. Thanks to xet7.</summary>

Choose `milestone=none` in Board Sync or append `@none` to a GitLab
project or Gitea or Forgejo repository in Board or List Sync. Tests cover
multiple pages, missing milestone data and combining this filter with
numbered milestones on the same board.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/208d64c73c30de4491113b8f5e8880a543e39c76">Map GitHub issues without a milestone to a separate WeKan list</a>. Thanks to xet7.</summary>

Choose `milestone=none` in Board Sync or enter `owner/repo/none` in
Board or List Sync. The same repository can have separate lists for
numbered milestones. Tests cover lookup, overlapping mappings and
responses that omit the milestone field or include an assigned issue.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/b847ae06ef61cdfcd41a6b25382750c5a1f937c5">Keep existing cards when OpenProject reports conflicting page counts during Sync</a>. Thanks to xet7.</summary>

Sync stops before applying work packages if the last expected page
still advertises more results. Tests cover empty whole-project and
status lists and a saved query that reports another page after its
second and final expected result.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/46e99807ec003b577f30f093c7691357d136de00">Reject conflicting OpenProject page counts and links</a>. Thanks to xet7.</summary>

When OpenProject reports all rows received but still links to another
page, WeKan stops the work package import. Export skips version assignments
from such a catalog. Tests cover an empty project list, a second work
package page and a destination version catalog.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/a1275d76227964120bf068c175580e8817a2ae35">Read OpenProject hierarchy choices across pages</a>. Thanks to xet7.</summary>

Import, export and Sync now read later pages of a project's hierarchy
catalog. This lets WeKan match a choice to its parent branch even when
the two appear on separate pages. Tests cover duplicate labels, a
second-page selection and rejection of repeated or inconsistent pages.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/eb5ba998d700433cfffcd5c379c06d68661c45d9">Check linked OpenProject catalogs before writing custom choices</a>. Thanks to xet7.</summary>

Sync verifies hierarchy and version IDs against the current project's
linked catalog. It skips a selection when the catalog is unavailable
or incomplete. API export also rejects duplicate or mismatched hierarchy
IDs. Local tests verified branch selection with a URL prefix and matching
leaf names under different parents.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/1903bf1e2699be86ac041df78538cb81dc21989d">Respect OpenProject choice restrictions during write-back</a>. Thanks to xet7.</summary>

Sync checks every selection against the form's inline allowed values.
It skips a later edit if that edit would invalidate an earlier confirmed
change. Local tests cover catalogs under a URL prefix, optional clears,
form and save confirmations, and restricted choices.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/aae071374a819e28348e560df1dc3d7fc59baecd">Recheck OpenProject fields and choices before creating a work package</a>. Thanks to xet7.</summary>

When the preview returns a changed schema, API export skips a renamed,
missing or ambiguous field and its paired comment. It also skips a
selection that no longer resolves to the same destination IDs, even
when the preview echoes the submitted values.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/b0ba49c61c42b4cbdeaa13d9a8126415e03e47d6">Keep markup in OpenProject field comments</a>. Thanks to xet7.</summary>

When the schema declares a Formattable comment, WeKan keeps its raw
markup through import, Sync and JSON export. API export and write-back
require the form to confirm the matching comment type and value.
Only optional comments can be cleared.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/254d499970931e1e4f9be4001c9534dbd1e792ee">Import and export Jira custom version pickers</a>. Thanks to xet7.</summary>

Jira JSON preserves single and multiple version selections, including
explicit clears. API export looks up each name on the destination
create screen and uses its version ID. WeKan skips the entire field
when any selected version is unavailable or ambiguous.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/a4396f08046884b8098a8b52189d847f3f4b365c">Skip missing Jira selects on the destination create screen</a>. Thanks to xet7.</summary>

If an imported select or multi-select is missing, API export skips its
value or clear. A radio group, checkbox group or custom label field
with the same title stays untouched. WeKan dropdowns without a Jira
type can still populate compatible fields.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/277119ee9318ed15daa2ae71f57c83367fe3e881">Keep Jira radio buttons and checkboxes distinct from same-name dropdowns</a>. Thanks to xet7.</summary>

Jira JSON preserves the original control type when a card is exported
and reimported. API export matches each control to its own destination
options. If multiple writable fields have the same title and type,
WeKan skips the ambiguous field and exports the others.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/fb1ffdf998149b6eae99e3f2f42a410242f5a815">Apply Redmine changes when an imported issue moves before first Sync</a>. Thanks to xet7.</summary>

An imported issue keeps its card ID and local notes when it changes
status and the Redmine description stays the same. The first Sync can
update its title, tracker label, dates and completion even when the
issue was temporarily missing from a status list.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/5bc944339e3a372b942416b7b6361f5dc5f488e6">Keep imported Taiga files on first Sync and correct the move preview</a>. Thanks to xet7.</summary>

Taiga API imports record the attachment path and revision so Sync can
reuse the original copy. After a move between mapped statuses, preview
recognises unchanged files and reports a new revision when it appears.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/ba47fbef2450d6bde7975ab67a05d4ed5276aa5a">Reuse verified OpenProject attachments on first Sync</a>. Thanks to xet7.</summary>

When OpenProject supplies a complete attachment list and matching
content links, WeKan checks file sizes and supported checksums during
linked import. A work package moved between mapped statuses keeps its
existing file copies when their revisions match. This also works for
OpenProject installations under a URL prefix.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/0ed018c550e8b8d33f39f6f640b3ca01e43cf560">Check Jira Cloud attachment visibility across projects</a>. Thanks to xet7.</summary>

The read-only check now confirms that anonymous visitors can read the
public issue containing the restricted comment. An optional third file
checks that the signed-in account can read a private project, issue and
attachment while Jira denies anonymous access to all three.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/f60ef7d86db7511412dc85ffe3bf98ebd498bffe">Reuse imported Basecamp files after moving a card</a>. Thanks to xet7.</summary>

Basecamp imports now save the source, file ID and revision with each
downloaded attachment. Repeated references share one copy. Moving the
card between mapped columns before the first Sync keeps the original
WeKan file ID and avoids downloading the same revision again.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/2ca61f536fb7ccd970ab8a93515676ff6fc056cd">Keep Fizzy files and steps on the first Sync after import</a>. Thanks to xet7.</summary>

WeKan records the imported title, labels and a digest identifying each
copied file. Moving a renamed card between mapped columns keeps the same
card and file IDs. Clearing tags in Fizzy removes the imported labels,
and a local step edit survives a remote change to its completion status.

A local SeaweedFS check verified Fizzy's signed S3 redirect and the exact
bytes returned by storage. Public CDN verification remains in TODO.md.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/251abf4f033de90b20061538276099b8799a479f">Keep OpenProject field comments paired through JSON export and import</a>. Thanks to xet7.</summary>

Empty and cleared comments retain their field keys. When a field and
its comment share a name, JSON export restores that name in the schema
so a later API export can match the pair across projects. Local renames
remain intact.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/5040b1abce40fbefe475333ac25b39c04b06655a">Export same-name OpenProject fields and comments across projects</a>. Thanks to xet7.</summary>

New imports remember the shared name behind the distinct field and
comment labels. API export can now match the pair when destination
field numbers differ. Local renames take precedence. Older imports
keep their existing matching behavior.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/0b357fcc8f77ba94d11675a0ec13e0ccd5ed15eb">Keep OpenProject field names stable when a comment is missing</a>. Thanks to xet7.</summary>

Import and Sync use the schema to distinguish a field from a comment
with the same name even if the response omits the comment. API export
can match the pair while still skipping ambiguous destination fields.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/f93c32dc94427b07ce4edec294032b568577a9d6">Export comments with linked OpenProject fields</a>. Thanks to xet7.</summary>

API export now pairs comments with dropdown choices, versions, hierarchy
items, users and groups even when destination field numbers differ. If
the create form rejects the linked value, WeKan omits its comment too.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/97c175a694f449cccd9ea09160a2240d3de616ca">Export OpenProject scalar field comments and write back text edits</a>. Thanks to xet7.</summary>

API export pairs a comment with the destination field even when the
field number changes. Manual Sync checks the edit form and current
remote comment before writing. A concurrent change preserves the
remote value. Only optional comments can be cleared.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/2d9be46e007929ea96aa2912cb2c6ee58575c186">Sync comments attached to OpenProject custom fields</a>. Thanks to xet7.</summary>

Select Custom Fields to receive updates and clears for imported text
comments. Sync checks the comment key and field name. Comments cannot
fill ordinary text fields with the same name.
OpenProject JSON export keeps the pairing.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/11089268402a711793539401c9a57c7b0eedcf61">Apply Basecamp changes when imported cards move between columns</a>. Thanks to xet7.</summary>

Linked imports now distinguish open cards and to-dos from records with
no completion information. The first Sync can apply a rename, clear a
due date and mark a moved card complete. Server tests with simulated
responses verify that local step edits survive and an existing file
reference prevents a duplicate download.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/1f9e9e5d91f7a1ebc66566fa015bb3cf7c0039e0">Apply Asana changes when imported tasks move between sections</a>. Thanks to xet7.</summary>

The first Sync now uses imported values to apply renames and clear dates.
Server tests with simulated responses confirm that an inherited subtask
moves with its parent and keeps its local note. Both cards keep their IDs
and the other project's card stays unchanged.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/a8e1690abf283e06069833afb949e23afde93513">Apply ClickUp changes when imported tasks move to a closed status</a>. Thanks to xet7.</summary>

The first Sync now uses imported task values to apply renames and clear
selected dates. Server tests with simulated responses confirm that the
card keeps its ID, parent and local note. A shared task from another
workflow stays visible in the whole list and stays out of status moves.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/afda82e4cc0aa577ed4a193c61330c53cc195c37">Apply monday.com changes when imported items move between groups</a>. Thanks to xet7.</summary>

The first Sync can apply item and subitem renames, cleared dates and
completion changes. Server tests with simulated responses verify that
a move on the second page keeps both card IDs, the parent link and a
local note when the old group syncs first.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/7f7e249801fbf36b9a02a8dfdfe5bb94471119d1">Sync Linear labels and apply issue renames after import</a>. Thanks to xet7.</summary>

Select labels in List Sync to follow Linear label changes while keeping
local labels. Sync skips incomplete label lists. Server tests with
simulated responses verify that moving a renamed issue before the first
Sync preserves its card ID, local notes, parent and dependency.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/9648fce329cb55f83f1693545d4e720f0c254167">Apply Wrike changes when an imported task moves before the first Sync</a>. Thanks to xet7.</summary>

Sync now compares incoming changes with the original Wrike task values.
Server tests with simulated responses cover renaming a descendant task
and clearing its dates while moving it between statuses. The card keeps
its ID, parent and local notes, and the other folder stays independent.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/4397f2832cb9092e7bf127a18b2d0027e5d69b89">Apply Notion changes on the first Sync after import</a>. Thanks to xet7.</summary>

When a page moves between statuses, Sync can now apply a remote rename
and clear dates and tags while keeping local description edits. Server
tests with simulated Notion responses verify that the card keeps its ID
and relations even when the old status syncs first.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/19bcf9baef40a3974f1fa5435c2f395732c7d4e7">Keep local notes when a OneNote page moves before the first Sync</a>. Thanks to xet7.</summary>

WeKan remembers the title and description imported from OneNote. When
Graph keeps the page ID during a move, Sync applies a rename to the
existing card and keeps a local note. A server test with simulated Graph
responses also verified that a copy with a different ID gets its own
card and a temporarily hidden page stays in place.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/05c8f20430f2fc0f1d62a0edc8e15d1ac056e654">Accept Businessmap deadlines with offsets and keep imported cards linked across swimlanes</a>. Thanks to xet7.</summary>

Sync converts deadlines to UTC and keeps the original text for export.
A server test with simulated Businessmap responses moved a second-page
card before the first Sync. WeKan applied the new title and cleared the
deadline and labels. The card kept its parent, dependency and local note.
The completed checklist item kept its local title.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/bac408663d356176c5712e0f755d69e6dd071e9c">Accept Microsoft Planner timestamps and keep imported cards linked across bucket moves</a>. Thanks to xet7.</summary>

Sync now reads start and due dates with offsets, whole seconds or extra
fractional digits. Workbook exports keep the original timestamp text.
A server test with simulated Graph responses verified that the first
Sync applied a rename, completion and cleared labels and date. The card
kept its locally edited checklist item even when access to task details
was later denied.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/a8912556980f76d60dfcc2dbb13c381457d611cf">Update imported Quire comments in place when subtasks change status</a>. Thanks to xet7.</summary>

WeKan remembers Quire comment IDs and the original task values. The
first Sync can now apply a rename and clear a due date and labels.
A server test with simulated Quire responses moved a subtask between
completed statuses and reopened it. The card kept its parent, dependency
and local note, and the same comment received both edits.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/a731477eb1d00339316c6a1da79af2118218bf2d">Keep MeisterTask subtasks linked when they move before the first Sync</a>. Thanks to xet7.</summary>

The first Sync now uses imported values to apply a rename, completion,
and cleared labels and due dates to the existing card. A server test
with simulated MeisterTask responses verified the parent link, local
note and later title write-back. A new read-only check compares the
project import with two mapped sections that share a name.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/1fe9042cdc5310298df1642359428c1910680d7e">Keep Teamwork cards linked when tasks move before the first Sync</a>. Thanks to xet7.</summary>

WeKan now remembers the values and labels it imported from Teamwork.
When a task moves between mapped lists, the first Sync can apply a new
title and completion state, remove cleared dates and tags, and keep a
local subtask note. A server test with simulated Teamwork responses
also checked that later title edits go to the destination list.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/1f60da454a8808e80c16d0f09ab638f8183f5ccf">Keep local edits when imported Plane work items move</a>. Thanks to xet7.</summary>

New Plane imports remember the original fields and labels. A Meteor test
with simulated API v2 responses verified that a restricted read left the
card in place. Once visible, it moved to the renamed state with its ID,
local note and parent link intact. Sync also applied the new title and
completion flag and cleared the target date and imported label.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/bdce8371759cbb7332aa4bb241194a58a5b3dc68">Keep local notes when imported Todoist subtasks move</a>. Thanks to xet7.</summary>

Linked imports now use the same calendar day as Sync for scheduled
times without a timezone. A Meteor test with simulated Todoist responses
verified that a recurring subtask could move between same-name sections
before the first Sync. The card kept its ID, parent and local note while
picking up the new title and date.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/03d82631854c9b8ecd9890de80d5e89e6f69c918">Keep local notes when imported TickTick tasks move</a>. Thanks to xet7.</summary>

New TickTick imports save the original task values for the first Sync.
A Meteor test with simulated responses verified that a renamed task
moved between same-name columns with its original card ID and local
description. It also checked that clearing the due date and completing
the task worked together and that an unassigned task stayed in Tasks.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/54b39edec92c9fece043a49e4a086fcab3eeaa3e">Keep local edits when imported Azure DevOps work items move</a>. Thanks to xet7.</summary>

New imports remember the original work item fields and tags. A Meteor
test with simulated Azure DevOps responses verified that the first Sync
moved the same card and kept its local note and label. It also applied
a rename, replaced imported tags, cleared the due date and updated
completed hours and the completion flag.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/d538dca28581223155d9abcb9497347a14d6dfe3">Keep local notes when imported Jira and OpenProject cards move</a>. Thanks to xet7.</summary>

A rename and status change before the first Sync can now update an
imported card without conflicting with a local description edit.
Meteor tests with simulated Jira Cloud, Jira Data Center and OpenProject
responses verified that the original card moved after visibility returned.
Conflicting description edits still need review.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/f60d123f2c8ceafe69358285aeea7cb17f44fe15">Keep KanbanFlow edits when a task moves before its first Sync</a>. Thanks to xet7.</summary>

New API imports remember task titles and descriptions. A Meteor test with
simulated KanbanFlow responses synced the origin first and found the
renamed task on the second page of another column with the same name.
The original card kept its swimlane and completed local checklist item.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/f3b9db72671409d5acef2353f922c052b58ab5ee">Apply Zenkit edits on the first Sync after import</a>. Thanks to xet7.</summary>

New Zenkit API imports remember the original text, dates and imported
labels. A Meteor test with 101 simulated entries verified that a rename
and a cleared due date updated the same card. The card kept its local
label and dependency when it disappeared from the response and returned
in a different stage with the same name.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/add5b556414f3487993f9f9fbe0f3c3d8afbba59">Apply Microsoft Lists edits on the first Sync after import</a>. Thanks to xet7.</summary>

New API imports remember titles, descriptions and dates so changes in
SharePoint before the first Sync no longer cause false conflicts.
A Meteor test with simulated Graph responses verified that renaming an
item and clearing its due date updated the original card without writing
back. Later local edits sent one update with the expected item ETag.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/09aa09002219fd97d38d2c3b0d3cb282e63a0a2c">Apply YouTrack edits on the first Sync after import</a>. Thanks to xet7.</summary>

New imports remember the title, description and resolution state so a
source-only edit no longer triggers a conflict. Removing a tag in YouTrack
removes its imported label while keeping locally added labels. A Meteor
test with simulated API responses verified that the card and comment
retain their IDs after edits and that concurrent renames still need review.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/a46a3856be2fd8bccec05dc5253931c958dc36f2">Apply Taiga renames on the first Sync after import</a>. Thanks to xet7.</summary>

New Taiga API imports keep the initial title and description, including an
empty description. Sync can now distinguish a source rename from a local edit.
A local Taiga project confirmed that the first Sync updated a story, issue
and epic in place, kept a local note and accepted a changed issue description.
The list containing a story and its task stayed available for manual setup.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/651f237616680f058279adae85eaf655d0bc6d57">Import whole Taiga projects and suggest status mappings</a>. Thanks to xet7.</summary>

Taiga interpreted shared API options as a status filter and could reject
a project import. Only filtered Sync reads now apply that filter.
Importing an unchanged API document keeps the project ID and links cards
to their source references. Board Sync suggests unique user story, issue
and epic statuses. Lists containing tasks stay blank because tasks follow
the parent story or default column during import.

</details>

This release fixes the following database issue:

<details>
<summary><a href="https://github.com/wekan/wekan/commit/7a6483eb60c1ce0bfcf3cd55a9e5ea44e5000b4e">Retry startup checks interrupted by SQLite schema changes</a>. Thanks to xet7.</summary>

A concurrent schema change during a read could delay an upgrade check
for 24 hours. WeKan now retries the check once without repeating writes.
Replaying the recorded error against FerretDB verified that a board
missing its archived flag was repaired and the version check recorded.

</details>

This release fixes the following release packaging issues:

<details>
<summary><a href="https://github.com/wekan/wekan/commit/8a56095eb8bea17dfe1a58cc1c82712995b791a5">Reject leftover FerretDB state after BSD and musl startup checks</a>. Thanks to xet7.</summary>

The build now stops if the bundle still contains a root `state.json`
after shutdown, including files left by a previous run.

Restaged FreeBSD ARM64 ZIPs and single-file executables for v13.56
through v13.58 and v13.62 through v13.68 without that file. All other
archive entries retained their contents and permissions. Verified new
SHA-256 checksums for all twenty downloads. All ten executables reported
the expected version under FreeBSD 14.5 ARM64 in QEMU. The v13.56 and
v13.68 executables also passed health and sign-in checks with bundled
FerretDB.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/6e6ec5b40d12e79558f3c19ec7a58729eaa2b55b">Keep FerretDB test state out of BSD and Linux musl bundles</a>. Thanks to xet7.</summary>

Startup checks now write FerretDB's process UUID to a temporary
directory and remove it after the check. Single-file builds also skip
the root `state.json` left by earlier checks in older ZIPs.

Recovered the v13.67 Linux musl ZIPs and AppImages for ARM64 and
x86-64. All four passed health and sign-in checks in clean Alpine
containers, with x86-64 running under emulation. The downloads and
their checksums are staged locally for the maintainer to attach.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/60bf8f329d221cfc43ea553a16e0f59a7f8314b7">Count all thirteen staged v13.67 downloads in release checks</a>. Thanks to xet7.</summary>

Recovery scans now flag the missing Intel Mac ZIP and the four Linux
and Mac single-file builds even before any part of them is published.
Offline inventories include the staged FreeBSD ARM64 pairs for v13.67
and v13.68. A partial Intel Mac or Win32 upload also identifies a ZIP
that needs its matching checksum. A simulated scan counted all thirteen
recovered downloads only after their required checksums were present.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/94e409c5e9516fd25f40ee5c3620b22e67f82289">Verify the recovered v13.67 Mac disk images</a>. Thanks to xet7.</summary>

The packager now mounts each writable image inside its temporary
directory so builds can run without write access to `/Volumes`.
Rebuilt the Apple Silicon and Intel disk images from the recovered
macOS ZIPs. Both images passed checksum and disk verification. Mounted
read-only, each contained the Applications shortcut and an ad-hoc signed
app that served the sign-in page with bundled Node.js and FerretDB.
The Intel app ran under Rosetta on Apple Silicon.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/632be46ddcd06f2aff367621e56b0052781b4935">Include the MongoDB Database Tools in Intel Mac ZIPs</a>. Thanks to xet7.</summary>

The mac-x64 build now fetches the published mac-amd64 tools. A backup
and restore with the recovered v13.67 ZIP's tools preserved a sample
document. Both the ZIP and single-file executable passed checksum and
HTTP checks under Rosetta on Apple Silicon. The executable passed 22
Chromium checks. Its initial SQLite schema check needed a forced recheck,
which completed successfully. The automatic retry is in the next release.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/bef12fd38c7d11f9aff7df3e59d9fb5aece1fadd">Verify the recovered v13.67 macOS ARM64 packages</a>. Thanks to xet7.</summary>

Rebuilt the ZIP and single-file executable from the published amd64
ZIP and verified both SHA-256 checksums. On Apple Silicon both started
with bundled FerretDB and returned HTTP 200 for `/`, `/healthz` and
`/sign-in`. The ad-hoc signed executable passed all 22 Chromium checks
with the release workflow's polling interval and attachment directory.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/81a004e2a7ddf09a0f13a2e4aa9257c7caf14665">Recover the v13.67 x86_64 and aarch64 glibc AppImages</a>. Thanks to xet7.</summary>

Repacked the verified Linux ZIPs and checked both AppImages against
their SHA-256 and MD5 files. Both served `/healthz` and `/sign-in`
on Ubuntu 24.04 with bundled FerretDB. The x86_64 test used emulation.

One ARM64 startup logged a SQLite schema change during the card
migration. A fresh database passed the schema check and retained
the completion marker across a restart.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/d48b53047be26507bc34d6e4a0e961f6d6109457">Verify the recovered v13.67 Linux ARM64 packages</a>. Thanks to xet7.</summary>

Rebuilt the ZIP and single-file executable from the published amd64
ZIP and verified both SHA-256 checksums. On ARM64 Ubuntu 24.04, both
packages started with bundled FerretDB and returned HTTP 200 for
`/`, `/healthz` and `/sign-in`. The executable also passed all 22
Chromium tests covering board membership, attachments and startup.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/8a24d32e14e7a3c704bc79154c1b10b45ed56cb9">Verify the recovered v13.67 Linux amd64 executable</a>. Thanks to xet7.</summary>

The executable built from the published ZIP passed its SHA-256 check
and started with bundled FerretDB under x64 emulation on Ubuntu 24.04.
Chromium verified sign-in, board membership and attachment handling,
including a byte-for-byte comparison after download.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/80ed6be700794574dd9ed45b2ccb5139e9992296">Verify the recovered v13.67 and v13.68 FreeBSD ARM64 packages</a>. Thanks to xet7.</summary>

All four packages matched their SHA-256 checksums and served health and
sign-in with FerretDB 1.135.0 on FreeBSD 14.5 ARM64 in QEMU. Both
extracted ZIPs loaded the native bcrypt and Argon2 modules.

</details>

Thanks to above GitHub users for their contributions.

# v13.69 2026-12-17 WeKan ® release

**In short:** The recovered v13.66 **RISC-V Snaps** for WeKan and Ondra
passed startup checks. Both served the sign-in page with bundled FerretDB.
Snap startup now repairs older OAuth and Sandstorm indexes that could
still cause repeated restarts after upgrading to v13.68.

This release fixes the following Snap issues:

<details>
<summary><a href="https://github.com/wekan/wekan/commit/6d147a06b359a2de9df3cf5d7924cecce864625b">Repair legacy sign-in provider indexes on Snap startup</a>. <a href="https://github.com/wekan/wekan/issues/7037">#7037</a>. Thanks to markusst1982 and xet7 !</summary>

Meteor registers provider IDs separately from password tokens. The Snap
now repairs missing sparse options on nine built-in provider indexes
while preserving unique IDs and leaving custom indexes alone.

</details>

This release fixes the following release packaging issues:

<details>
<summary><a href="https://github.com/wekan/wekan/commit/b63893068102bae4ccfb38a2bc7e1fa9e6421f46">Verify the recovered v13.66 RISC-V Snaps</a>. Thanks to xet7.</summary>

Both packages include the v13.66 database selection fix. They matched
their SHA-256 checksums and served health and sign-in on Ubuntu 24.04.5
RISC-V in QEMU. AppArmor enforced both service profiles, and each
desktop entry used its own brand’s launcher.

</details>

Thanks to above GitHub users for their contributions.

# v13.68 2026-12-17 WeKan ® release

**In short:** A typo in a card member or assignee ID sent through the
REST API no longer locks the caller out of WeKan.
The recovered v13.66 **FreeBSD ARM64** ZIP and single-file
executable passed startup checks. Both served the sign-in page with
bundled FerretDB. **Release All Missing** now checks the tagged Node.js
version to detect skipped FreeBSD ARM64 builds.

This release fixes the following REST API issue:

<details>
<summary><a href="https://github.com/wekan/wekan/commit/56652bd5e1962febae35e6c399ac4bde6747a438">Reject unknown card member and assignee IDs without disabling the caller</a> (<a href="https://github.com/wekan/wekan/issues/7038">#7038</a>). Thanks to MaxWeissenborn and xet7 !</summary>

Single-card creates and updates return HTTP 400 with the refused values.
Bulk requests report the error for each affected card. Naming an existing
user who has never belonged to the board still triggers the security check.

</details>

This release fixes the following release packaging issues:

<details>
<summary><a href="https://github.com/wekan/wekan/commit/05c1ea48c1ecf693a51fcf0b8b8a9f93e99058f7">Detect skipped FreeBSD ARM64 builds from the release tag</a>. Thanks to xet7.</summary>

Starting with v13.67, Release All Missing checks for both FreeBSD ARM64
packages and checksums when the release uses Node.js v26.15.0. It stops
if it cannot read the tagged runtime version.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/0b6dfc2e5e3a0a0e20d2e7ade836ede0e1e6f664">Verify the recovered v13.66 FreeBSD ARM64 packages</a>. Thanks to xet7.</summary>

Both packages matched their SHA-256 checksums and served health and
sign-in on FreeBSD 14.5 ARM64 in QEMU. The extracted ZIP also loaded
the native bcrypt and Argon2 modules. The
<a href="https://github.com/wekan/wekan/commit/7617b9c8405278005fbc8c8cd3d6d8a7864fa57e">release recovery check</a>
detects both missing packages even when the hosted job skipped all uploads.

</details>

Thanks to above GitHub users for their contributions.

# v13.67 2026-12-17 WeKan ® release

**In short:** The recovered v13.65 **FreeBSD ARM64** packages and
**RISC-V Snaps** passed startup checks. All four served the sign-in
page with bundled FerretDB. The **Snap** now repairs older FerretDB
account indexes that caused WeKan to restart repeatedly after an update.

This release fixes the following Snap issues:

<details>
<summary><a href="https://github.com/wekan/wekan/commit/4908e1469923da0e0f6ce2f0d74d8a94fedb5a0d">Repair legacy FerretDB account indexes before Meteor starts</a>. <a href="https://github.com/wekan/wekan/issues/7037">#7037</a>. Thanks to markusst1982 and xet7 !</summary>

Older FerretDB versions omitted the sparse option on account indexes.
When the bundled database rejects a matching Meteor index with error 85,
the Snap rebuilds it with the requested options. User documents stay intact.

</details>

This release fixes the following release packaging issues:

<details>
<summary><a href="https://github.com/wekan/wekan/commit/5246b25e10e00a761d89e3bde37fe276151e799f">Verify the recovered v13.65 RISC-V Snaps</a>. Thanks to xet7.</summary>

WeKan and Ondra matched their SHA-256 checksums and served health and
sign-in on Ubuntu 24.04.5 RISC-V in QEMU. AppArmor enforced both service
profiles. Each desktop entry used its own brand’s launcher.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/b39f14b3aafed7ac9399e7179a089d696e948393">Verify the recovered v13.65 FreeBSD ARM64 packages</a>. Thanks to xet7.</summary>

Both packages matched their SHA-256 checksums and served health and
sign-in on FreeBSD 14.5 ARM64 in QEMU. The extracted ZIP also loaded
the native bcrypt and Argon2 modules.

</details>

Thanks to above GitHub users for their contributions.

# v13.66 2026-12-17 WeKan ® release

**In short:** The recovered v13.64 **FreeBSD ARM64** ZIP and single-file
executable passed startup checks. Both served the sign-in page with
bundled FerretDB. **Release All Missing** now detects the skipped
v13.65 FreeBSD ARM64 packages. Snap startup now includes the running
database when comparing MongoDB and FerretDB after migration.

This release fixes the following Snap issues:

<details>
<summary><a href="https://github.com/wekan/wekan/commit/951c1187ea3aaa97f49403c377465a9a3f99fbde">Keep live database results readable during Snap startup</a>. <a href="https://github.com/wekan/wekan/issues/7037">#7037</a>. Thanks to markusst1982 and xet7 !</summary>

A status message made the comparison ignore the running database.
With the reported data, WeKan now recognizes FerretDB as the newer
copy and no longer claims a merge happened when none ran.

</details>

This release fixes the following release packaging issues:

<details>
<summary><a href="https://github.com/wekan/wekan/commit/d4f14da46873a0595f813c6d74ca88e0301709f8">Detect missing v13.65 FreeBSD ARM64 packages</a>. Thanks to xet7.</summary>

Release All Missing checks for the standard ZIP, single-file executable
and both checksums even when the hosted job skipped all uploads.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/c4b6d36a47a5f5d10d89debc515a3a34286f627d">Verify the recovered v13.64 FreeBSD ARM64 packages</a>. Thanks to xet7.</summary>

Both packages matched their SHA-256 checksums and served health and
sign-in on FreeBSD 14.5 ARM64 in QEMU. The extracted ZIP also loaded
the native bcrypt and Argon2 modules.

</details>

Thanks to above GitHub users for their contributions.

# v13.65 2026-12-17 WeKan ® release

**In short:** The v13.63 **FreeBSD ARM64** packages and v13.63 and v13.64
**RISC-V Snaps** passed startup checks.
**Release All Missing** detects skipped FreeBSD ARM64 packages
for v13.62 through v13.64.
Three recovered v13.58 **Windows** executables passed checksum checks.
**KanbanFlow** import and Sync reject incomplete task pages.
**Jira** imports preserve explicitly cleared custom fields.
**YouTrack**, **TickTick** and **Azure DevOps** prefill Sync.
TickTick, KanbanFlow, **Fizzy**, **Kanboard**, **Focalboard** and
**Businessmap** suggest columns.
**Basecamp** suggests lists and columns.
**monday.com** suggests groups. **Todoist**, **Asana**, **MeisterTask**
and **OneNote** suggest sections. **Teamwork** and **Planka** suggest lists.
**Microsoft Planner** and **Vikunja** map buckets. **Deck** maps stacks.
**Plane**, **Linear**, YouTrack, **ClickUp**, **Quire**, **Wrike**,
**Notion**, **Redmine**, **Zenkit** and Azure DevOps suggest workflow states.
**Checklists** show date ranges and support ordering through the REST API.

This release adds the following new feature:

<details>
<summary><a href="https://github.com/wekan/wekan/commit/f65d57ea8f5ee556a9950b5e378b591883345c24">Set checklist start dates and order checklists over REST</a>. Thanks to rmb82 and xet7.</summary>

A checklist can start while another is still in progress. Its header shows
the start and due dates together, and integrations can read both dates
without guessing when each step begins. New checklists created over REST
go last unless the caller supplies a position. Tests cover clearing dates,
rejecting reversed ranges and moving a checklist with a fractional position.
Fixes [#7035](https://github.com/wekan/wekan/issues/7035).

</details>

and fixes the following import and sync issues:

<details>
<summary><a href="https://github.com/wekan/wekan/commit/5116ba0aa85cae48b2c36fd52250f77afdf8e598">Keep long OpenProject custom field text intact</a>. Thanks to xet7.</summary>

Import, JSON export and Sync preserve String and Formattable values
up to 65,536 UTF-16 code units per field. Import reports longer values
and Sync leaves existing card text alone.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/5d7a09c3d1685796fac3eadca0e461e376c2fbfb">Skip ambiguous column suggestions in Board Sync</a>. Thanks to xet7.</summary>

Board Sync leaves configured lists blank. It skips imported column
suggestions when another writable list already uses the target or
has the same suggestion. Archived lists do not block a match.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/461fa40cbe5a6fb0062b0486f46210e07088de61">Suggest Vikunja buckets after API import</a>. Thanks to xet7.</summary>

WeKan keeps the first unfiltered manual Kanban view's bucket order
and limits when every task has a confirmed bucket. Same-name buckets
stay separate. Without complete assignments, tasks remain grouped by
completion. Sync can match imported comments by ID.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/b845aa70765201d6695ac008330e1f1bc7c9a023">Suggest Focalboard view columns after API import</a>. Thanks to xet7.</summary>

Board Settings and List Sync use the grouping field and option IDs
to keep same-name columns separate, including empty columns. Sync
can match imported comments and checkboxes by their block IDs.
Editing the fetched JSON clears the suggestions.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/26b651440d9f6f3c1864cb26cb17480c15059316">Keep Zenkit import fields separate from stage filters</a>. Thanks to xet7.</summary>

Selecting fields during import no longer filters the collection by
stage. Board Settings and List Sync suggest stage IDs, even when
categories share a name. An empty selection gets its own filter.
Missing fields and multiple selections stay unmapped.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/cece0bfab7c5f8b211bd466a729bb06d19e0e9a2">Suggest Kanboard columns after API import</a>. Thanks to xet7.</summary>

Board Settings and List Sync suggest the server, project and column
IDs, including empty columns. Columns with identical titles keep
their own cards and work-in-progress limits. Editing the fetched JSON
clears the suggestions.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/b06268c4bc11f7a1bbdc7da4a2b7c9a69aee24e3">Suggest Planka lists after API import</a>. Thanks to xet7.</summary>

Board Settings and List Sync suggest the server, board and list IDs.
Lists with the same name stay separate. Sync can match imported
comments, task lists and tasks by ID, including legacy Planka tasks.
Editing the fetched JSON clears the suggestions.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/8c6b66fe90ae983dc567c8a316ed681d8e97d6b8">Suggest Nextcloud Deck stacks after API import</a>. Thanks to xet7.</summary>

Board Settings and List Sync suggest the instance, board and stack IDs.
Stacks with the same title keep separate mappings. Empty stacks get
suggestions too. Editing the fetched JSON clears the suggestions.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/225442dee87c7e0dbe99e01fe71b67dea5219e8c">Suggest Fizzy columns after API import</a>. Thanks to xet7.</summary>

Board Settings and List Sync suggest the account, board and confirmed
columns, including empty columns and those with identical names. Sync
can match imported steps and comments by ID. Editing the fetched JSON
clears the suggestions.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/cbd2c1253ca5bdaa7cc32831c1abd38927e86f0b">Suggest Redmine status filters after API import</a>. Thanks to xet7.</summary>

Board Settings and List Sync suggest the imported server and project.
Lists get a filter when their issues share one status ID unique to the
list. Conflicting IDs leave the filter blank. The temporary Sync
credential store accepts only Jira and OpenProject sign-ins.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/61fc7f74f0a266da56c927e53bfb7a198101c002">Keep Basecamp list and step IDs after API import</a>. Thanks to xet7.</summary>

Card columns and to-do lists with the same name stay separate.
Sync can match comments and complete checklists by their Basecamp IDs
even when steps arrive out of order. Editing the fetched JSON clears
the automatic suggestions.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/2afdd4248b9732b2cfbccb00931f3d067056da6f">Keep Notion status option IDs after API import</a>. Thanks to xet7.</summary>

Board Settings and List Sync suggest the original data source and
status options, including empty lists. The mappings use option IDs so
renamed and same-name statuses stay separate. Lists with conflicting
or missing status IDs get no status suggestion.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/180a31e4a069ccafae54fe33fec352e59308326d">Keep Wrike custom statuses separate after API import</a>. Thanks to xet7.</summary>

When multiple statuses share a category such as Active, each gets a
list with its status ID. Board Settings and List Sync suggest the folder
and status mappings. A Chromium test with a local Wrike fixture confirmed
that moving a subtask between statuses kept its card ID, parent and local
note even when the old list synced first.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/0144a275c40cf4405475f2340f075110d12b6356">Suggest OneNote sections after a Microsoft Graph import</a>. Thanks to xet7.</summary>

Board Settings and List Sync use the notebook and section IDs to keep
same-name sections in nested groups separate. Editing the fetched JSON
or importing a ZIP leaves the board unlinked.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/62d1e2c830dd0f24b788ef9bd0f35af20686074f">Keep Businessmap columns, comments and subtasks linked for Sync</a>. Thanks to xet7.</summary>

Board Settings and List Sync suggest the original board and column IDs
even when columns share a name. Imports keep comment IDs and match
complete subtask lists by ID so Sync can reuse the imported items and
recognize local edits.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/61cc181d62a06f926c2c6b0dcdb9675793ad62e3">Keep Microsoft Planner buckets and checklist items linked for Sync</a>. Thanks to xet7.</summary>

Board Settings and List Sync suggest the original plan and bucket,
including buckets with duplicate names. For complete checklists, import
uses the same item IDs as Sync and records the original values so Sync
can recognize local edits.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/a3b14c2eec10a590f547a71b226991a6f7c2abda">Suggest Quire status mappings after API import</a>. Thanks to xet7.</summary>

Board Settings and List Sync use Quire’s numeric status values, including
zero, to distinguish lists with the same status name. The import skips a
suggestion if a task in the list lacks a valid status value.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/8ed066d758805a2527d3dabdd7cb7c52c00f23d5">Keep Teamwork task list IDs for Sync after API import</a>. Thanks to xet7.</summary>

Board Settings and List Sync suggest the original project and task lists,
including empty lists and lists with duplicate names. Chromium tests with
the API fixture confirmed that Sync updates a renamed task on its original
card. Firefox tests in Docker also covered project import, subtask Sync
and write-back of titles and completion.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/0b3e63a87eac532c2bd96b4390e263985e063a00">Suggest MeisterTask sections in List Sync and Board Settings</a>. Thanks to xet7.</summary>

Importing a fetched project keeps the project and section IDs so lists
with the same section name stay separate. Editing the JSON before import
drops the suggestions. The import does not save the access token.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/2096bda50454965349fcdb8f7027c18e4d3bce66">Keep the selected project when importing a fetched board</a>. Thanks to xet7.</summary>

The import form now carries the project and server into List Sync and
keeps the original item IDs on imported cards. The API token stays out
of the board import request. Editing the fetched JSON clears the link.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/b353608e9b729982d27e374154f52b514711f6e9">Start board mapping from the imported project</a>. Thanks to xet7.</summary>

Board Settings preselects the imported YouTrack, TickTick or Azure DevOps
project, or the Microsoft Lists site and list. Enter a token to look up
workflow states, columns or choices. Switching providers clears the
previous selection.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/d72d903d0b87a5a5a810bc61c5d7d850975f8628">Match imported Plane lists to workflow states</a>. Thanks to xet7.</summary>

Board Settings and List Sync suggest the original Plane state for each
imported list. Cards use the same project and state IDs for Sync. States
with identical names stay separate. A list containing items with unknown
states gets no state suggestion.

[Chromium tests with Plane v1 and v2 fixtures](https://github.com/wekan/wekan/commit/02ee940b3acb3b7ba56dd569e5364c9d41bb85be)
verified that a child kept its card ID, parent and local color after a
state rename and a move with the old list synced first. The card stayed
in place when the API stopped returning it.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/8166be7fa8f37463795bc63a4573abd7cc88764a">Suggest TickTick columns in Board Settings and List Sync</a>. Thanks to xet7.</summary>

TickTick imports keep the column ID for each list, including columns with
the same name. The fallback Tasks list for unassigned tasks and unknown
columns has no column suggestion.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/bd51fb3fa66cc88e9bcf3f3dd7fa04125bda68b8">Match Azure DevOps lists by work item type and state</a>. Thanks to xet7.</summary>

Board Settings and List Sync suggest separate mappings when different
work item types share a state name. The import skips suggestions for
states it cannot confirm in the project's workflow metadata.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/b3427e1365744e880ffadb5b4827379ff7784dd9">Suggest YouTrack workflow states for imported lists</a>. Thanks to xet7.</summary>

List Sync and Board Settings use field and state IDs to distinguish
states with the same name. An explicitly empty state gets its own choice.
Missing values and ambiguous workflow fields leave the mapping open.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/0bbeb040a89dfbfb06929438835eca4d95f6b4e8">Suggest Linear team and workflow state mappings after import</a>. Thanks to xet7.</summary>

List Sync and Board Settings use the team and state IDs from a fetched
Linear board. Imported cards keep their issue IDs. Lists with the same
state name stay separate, and editing the JSON clears the suggestions.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/c0a1f17344e8b8a9a04e3d5957bbc707e470e3fe">Suggest Todoist sections after API import</a>. Thanks to xet7.</summary>

List Sync and Board Settings distinguish sections with the same name by
their IDs. A section named Inbox gets its own list. Project discussions
and tasks outside active sections stay in the default Inbox.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/d7880e69cfeaa21aef3702f7e083660907801173">Suggest active monday.com groups after API import</a>. Thanks to xet7.</summary>

List Sync and Board Settings use group IDs to distinguish groups with
the same name. Imported subitems keep their parent link and use the
same group as their parent.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/a4f2f6f6343eeeab0d04ad511ffa56c448e49b97">Keep Asana subtasks in the selected project's sections</a>. Thanks to xet7.</summary>

When a subtask has no membership in the selected project, import follows
the nearest ancestor that does. Subtasks with their own section keep it.
List Sync and Board Settings suggest the imported section IDs.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/f285839af358a8d3a7c88e244fc3ad1300090b00">Suggest ClickUp statuses for tasks in their home list</a>. Thanks to xet7.</summary>

List Sync and Board Settings suggest a status when the selected ClickUp
list confirms its ID and every task in the column belongs to that home
list. Columns with shared tasks or missing home list IDs stay visible
without a status suggestion.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/8c8a2cb99b463e5974b4e8bd665f7ff630e6a465">Stop KanbanFlow imports and Sync on incomplete task pages</a>. Thanks to xet7.</summary>

WeKan checks that each continuation page matches the requested column
and swimlane. Missing or ambiguous pages, repeated cursors and unfinished
reads at the page limit now stop the operation before it applies changes.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/e13715fb3d515d0d6390be54ef49c906af9aa950">Suggest KanbanFlow column mappings across swimlanes</a>. Thanks to xet7.</summary>

After a direct API import, List Sync and Board Settings use the original
board and column IDs. Columns with identical names stay separate, and
cards in the same column share a mapping across swimlanes.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/277b5636472ede4405c151ae8f074c77f89755cb">Preserve empty Jira select and radio fields</a>. Thanks to xet7.</summary>

Jira import keeps explicit nulls in single-select, multi-select and radio
fields as empty selections. They survive Jira JSON transfers. API export
clears only writable, optional fields and skips omitted source fields.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/5fcf9769f95401db2e89bdd1269c7b533735fab8">Keep cleared Jira custom fields distinct from omitted values</a>. Thanks to xet7.</summary>

Jira import and JSON export preserve explicit nulls for number, URL,
single-line text, date and date-time fields. Numeric zero stays zero.
API export can carry these clears to writable, optional fields.

[Verified board and list JSON exports](https://github.com/wekan/wekan/commit/5dbd33e8f5b04c2a9b5762566b954c70090e6e62)
with a running WeKan server. Reimport preserved nine cleared fields on
one card and a zero with all other fields omitted on another.

</details>

This release updates build recovery and records completed verification:

<details>
<summary><a href="https://github.com/wekan/wekan/commit/3dbd74f530b65ea6870b79fa2ad7f0d6996a4926">Verify the v13.58 Windows single-file checksums</a>. Thanks to xet7.</summary>

On macOS, the patched workflow step accepted the staged x64, ARM64 and
x86 executables. It rejected a changed file and a mismatched filename
for each target. The regression test now hashes binary data and checks
the Git Bash output format for all three targets.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/7e85f06c77583fc62b54f31b8f64a7b6a01c0188">Detect missing FreeBSD ARM64 packages for v13.62 through v13.64</a>. Thanks to xet7.</summary>

Release All Missing now checks for the standard ZIP and single-file
executable even when the hosted build skipped both. Rebuilding requires
the verified FreeBSD ARM64 Node.js v26.15.0 runtime to be published.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/fd27b5078d193cfa181b29e88bedbdf3d771401a">Verify the recovered v13.63 FreeBSD ARM64 packages</a>. Thanks to xet7.</summary>

Both packages matched their SHA-256 checksums and served health and
sign-in with bundled FerretDB on FreeBSD 14.5 ARM64 in QEMU. The extracted
ZIP also loaded the native bcrypt and Argon2 modules.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/f89048d88535f18e46c1a3aae6ab75d4202b4f1b">Verify the recovered v13.64 RISC-V Snaps</a>. Thanks to xet7.</summary>

The recovered WeKan and Ondra packages matched their SHA-256 checksums.
Both served the health endpoint and sign-in page with bundled FerretDB
on Ubuntu 24.04.5 RISC-V in QEMU. AppArmor enforced both service
profiles and each package registered its desktop launchers.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/5cac89e25684f36f2f43652307b34eaea2eaec17">Verify the recovered v13.63 RISC-V Snaps</a>. Thanks to xet7.</summary>

WeKan and Ondra both served health and sign-in with bundled FerretDB on
Ubuntu 24.04.5 RISC-V in QEMU. AppArmor enforced both service profiles,
and each package registered its desktop launchers.

</details>

Thanks to above GitHub users for their contributions.

# v13.64 2026-12-16 WeKan ® release

**In short:** The recovered **RISC-V Snaps** for v13.61 and v13.62
passed startup and desktop registration under strict confinement on Ubuntu.
Imported **YouTrack** boards can retain their Sync source.
With self-registration off, only site admins can invite people to register
unless an admin explicitly enables domain invitations.

This release fixes the following registration issue:

<details>
<summary><a href="https://github.com/wekan/wekan/issues/7034">#7034</a> <a href="https://github.com/wekan/wekan/commit/b0e8cf42058cd3d97b544a0985dfafbb512d877d">Require permission to invite new accounts</a>. Thanks to titver968 and xet7.</summary>

To keep allowing members to invite new accounts after upgrading, tick the
checkbox beside the invitation domain in Admin Panel / Settings / E-mail
and save. Members need a verified address at that exact domain. Password
and OIDC signup also check the sender's current permission for older codes.
Board invitations to existing users are unchanged.

</details>

This release records completed build verification:

<details>
<summary><a href="https://github.com/wekan/wekan/commit/96d3bd11ad3630e10c1360734c5396566bb5ffb4">Verify recovered v13.61 RISC-V Snaps</a>. Thanks to xet7.</summary>

Both packages matched their SHA-256 checksums. On Ubuntu 24.04.5 RISC-V,
both started bundled FerretDB, served health and sign-in under enforced
AppArmor profiles, and registered their desktop launchers.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/a4d560081ec55971ae939526b92175e35758b5dd">Verify recovered v13.62 RISC-V Snaps</a>. Thanks to xet7.</summary>

The recovered WeKan and Ondra packages include the semver security update.
Both matched their SHA-256 checksums, served health and sign-in with bundled
FerretDB under enforced AppArmor, and registered their desktop launchers
on Ubuntu 24.04.5 RISC-V.

</details>

This release fixes the following import and sync issue:

<details>
<summary><a href="https://github.com/wekan/wekan/commit/56a3b0f38b3e0f4a02e673282b81e4a1974a0ebf">Keep YouTrack API import sources on boards</a>. Thanks to xet7.</summary>

The board schema now accepts the YouTrack project and server recorded by
API import. A Chromium test against a fresh build verified that the
import keeps the issue ID and that List Sync receives the saved source.

</details>

Thanks to above GitHub users for their contributions.

# v13.63 2026-12-16 WeKan ® release

**In short:** WeKan checks the destination before saving a **template**.
Domain sharing and automatic organization membership now
require a **verified email address**. The recovered **RISC-V Snaps** for
v13.60 passed startup and desktop registration under strict confinement.

This release fixes the following CRITICAL SECURITY ISSUES:

<details>
<summary><a href="https://github.com/wekan/wekan/commit/70b778a6da814fbb202741813a45d944c454292f">Prevent profile changes from redirecting template saves to private boards</a>. Thanks to Subhan1794 and xet7.</summary>

[TemplatePointerBleed](https://wekan.fi/hall-of-fame/templatepointerbleed/)
([GHSA-f3jc-rx74-57pg](https://github.com/wekan/wekan/security/advisories/GHSA-f3jc-rx74-57pg)).
Before saving a card or board as a template, WeKan checks that the user
administers the template container and that the swimlane belongs to it.
Admin Panel → Problems records blocked attempts to change template
references directly through the user profile.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/f0983ca1d89d3022782e045b00ebaf2d9508d53c">Require verified email addresses for domain shares and organization signup</a>. Thanks to Subhan1794 and xet7.</summary>

[DomainProofBleed](https://wekan.fi/hall-of-fame/domainproofbleed/)
([GHSA-mprq-vg65-wjvw](https://github.com/wekan/wekan/security/advisories/GHSA-mprq-vg65-wjvw)).
WeKan now checks each email address separately before showing private
boards shared with its domain or adding a user to an organization at
signup. Administrators should review existing memberships in organizations
that used domain auto-add. Ordinary signups and board listings can include
unverified addresses, so filtering them does not trigger a security alert.

</details>

This release updates the following dependencies:

<details>
<summary><a href="https://github.com/wekan/wekan/commit/6cb112f6580e432338f48a1b448dbcabd71689f6">Update semver in Meteor release bundles</a>. Thanks to dellalibera and xet7.</summary>

The release build updates Meteor's server dependency before npm installs
it and raises bundled copies to the fixed version in their own major.
The [upstream advisory](https://github.com/advisories/GHSA-rfgr-cjwv-66j6)
lists 5.7.3, 6.3.2 and 7.8.6 as the fixes for CVE-2026-137201.

</details>

This release records completed build verification:

<details>
<summary><a href="https://github.com/wekan/wekan/commit/469773b77080d6241e9661eec42ef7a8f4e2a1d2">Verify the v13.60 RISC-V Snaps under strict confinement</a>. Thanks to xet7.</summary>

In Ubuntu 24.04.5 on RISC-V, snapd installed both rebuilt packages.
Both services ran under enforced AppArmor profiles, served health and
sign-in, and registered the desktop launchers for their respective brands.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/dc7e1a5446382acd66594125ec07dc65934f0a73">Verify PDF preview navigation in a Linux ARM64 single file</a>. Thanks to xet7.</summary>

The upload, navigation and reopening test passed in Chromium against a
single-file executable rebuilt from the released v13.59 Linux ARM64 ZIP.
The same test passed against the published ARM64 Docker image.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/858923f99df0a89bcba462043e2a836ee3e64683">Use typed values in Caddy WeKan history replay filters</a>. Thanks to xet7.</summary>

History replay accepts typed BSON scalar comparisons and rejects invalid
snapshot keys before writes. The focused replay tests passed and the
local CodeQL SQL injection query reported zero findings. The December 16
hosted report also confirmed closure of history alert 199 and webhook
alert 207.
[Caddy WeKan fix](https://github.com/wekan/caddy-wekan-plugin/commit/d802bc1b1efd9f2d8a138adec53bcb8eeda4ae6c)

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/5eba8118c6e53f7dfd2ca24996f8031d9082e891">Keep distribution APT sources during release retries</a>. Thanks to xet7.</summary>

When the build runner retries its package index update, it moves aside
only the known third-party source files. Ubuntu and Debian keep their
distribution sources, so QEMU and other build dependencies remain
available on the fallback attempt. The
[update treats partial refreshes as failures](https://github.com/wekan/wekan/commit/f85e7ae4d96a8c4a253e628a87bca4e4e4f5156f).
In Ubuntu 24.04, the fallback moved the unavailable source aside, kept
the Ubuntu source file byte-identical, and installed QEMU utilities.
The [v13.62 NetBSD x64 job](https://github.com/wekan/wekan/actions/runs/49776394038/job/153355942847)
passed host QEMU setup and guest startup with the released QEMU preinstall
change. The public ZIP matched its SHA-256 file and passed an archive
integrity check.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/dc1e5b3f7e5376b9b8caecb1f5a9feeb3e637530">Verify default startup of staged v13.54 LoongArch packages</a>. Thanks to xet7.</summary>

The staged ZIP and single-file executable passed SHA-256 verification.
Both started with bundled FerretDB and default Node settings in a Debian
LoongArch QEMU guest and served the health and sign-in endpoints. The ZIP
also passed its archive integrity check.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/41f2f34feec9730c5ce2eaaa87e097cf175fb237">Verify recovered v13.62 FreeBSD ARM64 packages</a>. Thanks to xet7.</summary>

The ZIP and single-file executable served health and sign-in with bundled
FerretDB on FreeBSD 14.5 ARM64. Both matched their SHA-256 checksums, and
the ZIP passed its archive integrity check. The runtime npm audit found
zero advisories after updating semver.

</details>

Thanks to above GitHub users for their contributions.

# v13.62 2026-12-16 WeKan ® release

**In short:** Assigned-only members can no longer delete or restore
**whole lists**. BSD builds refresh QEMU packages before starting a guest.
The recovered **LoongArch** executables for v13.55 and v13.56
passed startup with default Node.js settings in a full QEMU guest.

This release fixes the following CRITICAL SECURITY ISSUES:

<details>
<summary><a href="https://github.com/wekan/wekan/commit/bb0e1debc8b133f92db0d1553150ddc4b9da758e">Protect lists and their cards from changes by assigned-only members</a>. Thanks to Subhan1794 and xet7.</summary>

[ListDeleteBleed](https://wekan.fi/hall-of-fame/listdeletebleed/)
([GHSA-jw3p-pffx-r44m](https://github.com/wekan/wekan/security/advisories/GHSA-jw3p-pffx-r44m)).
Deleting or restoring a list affects cards that assigned-only members
cannot see. The server now requires unrestricted board write access for
both actions and for direct list updates and removals. The list menu and
sidebar can request these changes during ordinary use, so a refusal does
not trigger a security alert.

</details>

This release fixes the following build issue:

<details>
<summary><a href="https://github.com/wekan/wekan/commit/423d87ad8c06b4e092a0947ff41caa5c262bf73d">Refresh QEMU packages before BSD builds</a>. Thanks to xet7.</summary>

The Ubuntu runner used an outdated package index and requested QEMU files
that the mirror had removed. The v13.61 NetBSD job stopped before the guest
could start. BSD jobs now refresh the host index with the release package
installer, which retries temporary mirror failures.

</details>

This release records completed build verification:

<details>
<summary><a href="https://github.com/wekan/wekan/commit/e784b4b2a9727f124638cfbc6c4084fb53683593">Verify default startup for the v13.55 and v13.56 LoongArch recoveries</a>. Thanks to xet7.</summary>

Both staged single-file executables started their bundled FerretDB and
served the health and sign-in endpoints in a LoongArch Linux guest under
QEMU 10.0.13.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/5c8b052f3ad99cf34e586f5dba1b9b79010d7658">Fix bundled FerretDB startup in Docker</a>. Thanks to xet7.</summary>

Bundled FerretDB now writes its process state in the writable database
directory by default. The patched entrypoint passed a password sign-in
test in the published v13.59 ARM64 image. The published image also passed
password sign-in with external MongoDB, and confirmed the removal of
standalone Caddy and bcrypt's development copy of glob. Artifact Hub's
v13.59 scan reports zero findings.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/0d5060b0fa42f8279a7c4eb102841cd34553e972">Verify the Caddy WeKan Excel thumbnail test on Windows</a>. Thanks to xet7.</summary>

The Windows runner passed the Go suite after the Excel thumbnail test
stopped using a colon in its fixture filename. Linux and macOS also
passed the same test matrix.
[Windows test job](https://github.com/wekan/caddy-wekan-plugin/actions/runs/49759785045/job/153291557713)

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/e1a89313b129a8ed8fb91e572402849bf1160898">Verify the Wekango FerretDB provenance fix on Linux ARM64</a>. Thanks to xet7.</summary>

The Wekango build verified the imported FerretDB module against its
manifest. The resulting Linux ARM64 executable passed database tools,
client address, and API checks. Chromium and Firefox opened the existing
SQLite board, and the executable passed the process restart checks.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/29f116ef6bc66cb1738d16341b1bc3057f4b231e">Verify Wekango's pinned mongo-tools notices</a>. Thanks to xet7.</summary>

The upstream license file is byte-identical across the two pinned
revisions. The eight added or modified notice sections identify MIT, BSD,
ISC, or Apache-2.0 terms. Both files match the pinned SHA-256 digests,
and all 19 notice collection and packaging tests passed.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/6dc8521ce0e4c5815bdb1062aa57bc8abaf5ef2d">Rebuild the v13.60 WeKan and Ondra RISC-V Snaps</a>. Thanks to xet7.</summary>

Both packages were rebuilt from the published v13.60 ZIP using the
RISC-V Snap template. The recovery verified 31,165 staged application
files against the ZIP, passed the telemetry audit, and checked both
package manifests and checksums.

</details>

Thanks to above GitHub users for their contributions.

# v13.61 2026-12-16 WeKan ® release

**In short:** **Boards** have larger list and card titles, more consistent
spacing and a softer default blue. **Keyboard users** can rename boards,
lists and swimlanes from their titles. Collapse controls announce their
state, and menu icons and destructive buttons have stronger contrast.
Regression tests now cover all ten **Planning Poker** choices on linked cards.

This release improves the user interface and accessibility:

<details>
<summary><a href="https://github.com/wekan/wekan/commit/d95219c5dc9c3603c33b5dd552863cc79249ff66">Make boards easier to scan and title editing accessible by keyboard</a>. Thanks to xet7.</summary>

Desktop list headings now start at 16 px and card titles at 14 px.
The default header and existing Belize boards share the new blue. Card
details, menus and forms use the same spacing and corner sizes.
[Design plan and results](docs/Design/Pass/2026-12-16.md).

Tab used to skip editable titles. Enter now opens their editors, and
Space works on the full-screen and collapse controls. The
[accessibility audit](docs/Features/Accessibility/Audit.md) records
the keyboard checks, contrast measurements and browser coverage.

</details>

and improves regression testing:

<details>
<summary><a href="https://github.com/wekan/wekan/commit/c5974bc50fff5d24ce8c082a7770fd9a7bcf8a97">Check linked-card voting and track six more security advisories</a>. Thanks to xet7.</summary>

The tests verify that each Planning Poker choice targets the source card
and check link creation permissions separately from voting permissions.
The security inventory now links six advisories to their existing tests.

</details>

Thanks to above GitHub users for their contributions and translators for their translations.

# v13.60 2026-12-16 WeKan ® release

**In short:** **Card voting** and **Planning Poker** now enforce deadlines and
card assignments. Only members with full-list write access can change a
list’s **Sync source**. Release builds can find a missing platform binary
in an earlier FerretDB release.

This release fixes the following CRITICAL SECURITY ISSUES:

<details>
<summary><a href="https://github.com/wekan/wekan/commit/82faad6ec27d8f37bbfa580a9772224e5ec0c8af">Enforce card voting and list Sync permissions</a>. Thanks to Subhan1794 and xet7.</summary>

[VoteScopeBleed](https://wekan.fi/hall-of-fame/votescopebleed/)
([GHSA-4c76-w5pg-2qjj](https://github.com/wekan/wekan/security/advisories/GHSA-4c76-w5pg-2qjj)).
Voting and withdrawing a vote require an open question. Admin Panel → Problems
records attempts to vote outside a member’s assignment. A stale dialog can
submit a vote after the deadline, so that refusal stays out of the log.

[ListSyncSourceBleed](https://wekan.fi/hall-of-fame/listsyncsourcebleed/)
([GHSA-7m6p-v2vj-r39h](https://github.com/wekan/wekan/security/advisories/GHSA-7m6p-v2vj-r39h)).
Assigned-only members can still run manual Sync on their cards. The server
rechecks full-list access before changing the source or its credentials.
The shared Sync dialog can trigger this refusal during ordinary use.

</details>

This release fixes the following build issues:

<details>
<summary><a href="https://github.com/wekan/wekan/commit/dc7e1a5446382acd66594125ec07dc65934f0a73">Handle incomplete FerretDB releases and missing Snap bundles</a>. Thanks to xet7.</summary>

When the latest release lacks a platform’s full binary, the resolver checks
recent releases for that platform. [Access refusals and rate limits](https://github.com/wekan/wekan/commit/1b7cf72b58182a25e02eaaff7943d9b1b2653284)
keep the selected version. Explicit pins stay fixed. Launchpad audits
source only when checkout ran. The PDF navigation test finds each uploaded
file by the preview button’s accessible label.

</details>

This release updates the following dependencies:

<details>
<summary><a href="https://github.com/wekan/wekan/commit/3f8348730c27edef8658d5339df1d1374fdc46a5">Update semver in Meteor globals and the vendored Jade lockfile</a>. Thanks to xet7.</summary>

The nested locks use semver 5.7.3, 6.3.2 and 7.8.6 for their respective
major versions. A regression test checks every tracked npm lockfile for
versions affected by [CVE-2026-137201](https://github.com/advisories/GHSA-rfgr-cjwv-66j6).

</details>

# v13.59 2026-12-15 WeKan ® release

**In short:** The **Unix bundle launcher** now shuts down WeKan and its
bundled FerretDB when it receives a stop signal. **List permissions** now
apply when moving entire lists and swimlanes in a selection. WeKan also
checks **Cloud Panel customer identities**, **OIDC invitations** and
**Shop order destinations** before granting access.

This release fixes the following CRITICAL SECURITY ISSUES:

<details>
<summary><a href="https://github.com/wekan/wekan/commit/c7932ca806ed05a3a34652cbc724104efe743b7c">Verify Cloud Panel customers and Shop order destinations</a>. Thanks to a1barad1 and xet7.</summary>

Local Cloud Panel customers need a verified customer or billing email.
Accounts from a customer database stay limited to their own domain.
[CloudCustomerBleed](https://wekan.fi/hall-of-fame/cloudcustomerbleed/)
([GHSA-r7rm-7pr6-hfjv](https://github.com/wekan/wekan/security/advisories/GHSA-r7rm-7pr6-hfjv)).

Board creation rejects client-supplied Shop settings. The administrator
who chose the Orders list must still administer both boards at checkout.
[ShopInsertBleed](https://wekan.fi/hall-of-fame/shopinsertbleed/)
([GHSA-v3v2-wh4q-7pf2](https://github.com/wekan/wekan/security/advisories/GHSA-v3v2-wh4q-7pf2)).

Admin Panel / Problems records direct requests for unrelated customer
domains and attempts to set Shop settings during board creation.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/948ea5b45b3766b9478f5bafc7752dadfd7238dc">Check invitations before creating OIDC accounts</a>. Thanks to a1barad1 and xet7.</summary>

On invitation-only instances, new OIDC accounts require a verified email
and a matching invitation. If the invitation has already been used or
revoked, WeKan removes the pending account. An ordinary first login can
reach this refusal, so it does not generate an alert.
[OidcInviteBleed](https://wekan.fi/hall-of-fame/oidcinvitebleed/)
([GHSA-wvjg-94fp-mw4g](https://github.com/wekan/wekan/security/advisories/GHSA-wvjg-94fp-mw4g)).

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/4aa5a2ea27ea79115b5ecb990b234e03a8ea0d37">Respect list permissions when moving selected lists and swimlanes</a>. Thanks to stilwel and xet7.</summary>

If a source list refuses the member's role write access, WeKan cancels
the entire move before changing anything. This includes lists bound to
a selected swimlane and shared lists holding its cards. Ordinary moves
can reach this refusal, so it does not trigger a security alert.

[ListLockSelectionBleed](https://wekan.fi/hall-of-fame/listlockselectionbleed/)
([GHSA-4f4j-9q5g-3fgg](https://github.com/wekan/wekan/security/advisories/GHSA-4f4j-9q5g-3fgg), moderate severity).

</details>

This release fixes the following bundle behavior:

<details>
<summary><a href="https://github.com/wekan/wekan/commit/e7e7f4e7724ac4b7259fb02e6ee61e823a2bb29d">Leave unused components out of the container image</a>. Thanks to xet7.</summary>

The container uses an external reverse proxy, so its build drops the
standalone Caddy binary. Standalone packages keep Caddy. Native bcrypt
rebuilds omit development dependencies that brought in glob 7.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/27a5e305582473ef7cf475643fc6da5f4bbe8f67">Track verification of Caddy WeKan history queries</a>. Thanks to xet7.</summary>

[History replay](https://github.com/wekan/caddy-wekan-plugin/commit/559bd8c673206d51d7f0b1d532d8a57a47b49a38)
uses fixed checklist and voting fields and checks the types
of work-in-progress limits. The plugin also
[updates its accessibility tests and translations](https://github.com/wekan/caddy-wekan-plugin/commit/6af933dd514ec022da00ac7225ceb42b5fa5bb41).
Both Caddy plugins include FerretDB’s PCRE2 and decimal dependencies.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/3914b4162897ef48250d71cbf70d0fa672d4f9b7">Stop bundled WeKan and FerretDB together</a>. Thanks to xet7.</summary>

The Unix bundle launcher now forwards shutdown to WeKan and bundled
FerretDB and waits for them to exit. Sending TERM to the launcher from
a service manager or smoke test no longer leaves the stack running.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/78b67fcc023fa8ba1f6617d49d399cbc15eb8654">Verify the ARMHF AppImage startup fix in v13.58</a>. Thanks to xet7.</summary>

The [v13.58 ARMHF job](https://github.com/wekan/wekan/actions/runs/49443141739/job/152209738492)
ran bundled Node.js v26.15.0 and reached the database health and sign-in
endpoints under QEMU. The attached AppImage matched its published SHA-256
and MD5 checksums.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/f371e2df0f76773940ca582ddf876112d4cb0e27">Clean up when the single-file WeKan server cannot start</a>. Thanks to xet7.</summary>

If the single-file launcher cannot spawn the server, it reports the
error, stops the stack, removes its PID file, and unregisters its
shutdown handlers.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/5c50e3ca67f09e8d0ec28f5e0a30e0918565a787">Report FerretDB startup errors in single-file WeKan</a>. Thanks to xet7.</summary>

The single-file launcher verifies that the bundled FerretDB process can
start before launching the server. If the operating system cannot run
FerretDB, the launcher reports the error and removes its PID file.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/8dbecf5bb6fdc58b0e2b5105fbd9bf061550a4b2">Wait for the single-file recovery page to close before startup</a>. Thanks to xet7.</summary>

The single-file launcher waits for the temporary recovery page to
release its port before starting WeKan. Stopping the launcher during
recovery also stops the temporary page.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/593350dc70e5dcccba6e9deeb563439a350cb42b">Stop single-file WeKan when bundled FerretDB exits unexpectedly</a>. Thanks to xet7.</summary>

The single-file launcher stops the WeKan server and reports the
FerretDB exit status if its bundled database process exits first.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/9a926c9c34de2ad2367a265f276295567261974b">Include v13.58 FreeBSD ARM64 in release recovery</a>. Thanks to xet7.</summary>

Release All Missing now includes the FreeBSD ARM64 ZIP and single-file
executable for v13.58. The planner includes both even before either has
been attached to the release.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/733e17f6310b8dee1f91cde9974735e92e79ca82">Rebuild and verify the v13.57 ARMHF AppImage</a>. Thanks to xet7.</summary>

The recovered AppImage uses the original v13.57 ARMHF bundle. Under QEMU in
Ubuntu 24.04 ARMHF, bundled Node.js v26.15.0 and FerretDB started and WeKan
served the health and sign-in endpoints. The AppImage and its verified
SHA-256 and MD5 files are staged for attachment to v13.57.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/f225d40a319992ff3cb488399331716c16f6783d">Verify Windows single-file executables by digest before smoke tests</a>. Thanks to xet7.</summary>

The release smoke step hashes the executable in binary mode and compares
the digest and exact filename against the manifest. The checksum program's
mode marker no longer affects verification. A mismatch identifies the
affected target.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/87cc0a49fa77612dcb6bddb5a8e1bbfc1d40fe37">List the missing v13.58 Windows single-file executables for recovery</a>. Thanks to xet7.</summary>

Release All Missing recognizes the x64, ARM64 and x86 targets when their
published input ZIP and checksum are present. It counts the missing
executables even when neither the executable nor its checksum was attached.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/305e5d89bff212bf38a79064652a88f176cea7ab">Rebuild and verify the v13.58 FreeBSD ARM64 packages</a>. Thanks to xet7.</summary>

The recovered standard bundle uses Node.js v26.15.0, npm 12.2.3, and
FerretDB v1.125.0. It passed native addon checks and returned HTTP 200 in a
FreeBSD 14.5 ARM64 guest under QEMU. The single-file executable served
health and sign-in there. Both artifacts and their verified SHA-256 files
are staged for attachment to v13.58.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/9ed5c95eb69ee78c534db787477faf74c83a1858">Run the single-file builder through symlinked directories</a>. Thanks to xet7.</summary>

The builder recognizes itself as Node.js's entry point when its script is
invoked through a symlinked directory. Build and argument errors are
reported normally in that layout.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/8a5887b5b58a4e3170f99b3a2dbb2b032de90f90">Rebuild and verify the v13.57 FreeBSD ARM64 packages</a>. Thanks to xet7.</summary>

The recovered v13.57 bundle uses the original release ZIP, Node.js
v26.15.0, npm 12.2.3 and FerretDB v1.121.0. It passed the native addon and
telemetry checks and returned HTTP 200 on FreeBSD 14.5 ARM64 under QEMU.
The single-file executable served health and sign-in there. Both packages
and their verified SHA-256 files are staged for attachment to v13.57.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/3aadb2ac3cd3f7e60b6dd758df88c619899b4b9f">Rebuild and verify the v13.57 RISC-V Snaps</a>. Thanks to xet7.</summary>

WeKan and WeKan Ondra were repacked from the checksummed v13.57 RISC-V
bundle and the previously tested RISC-V Snap. Both passed health, sign-in,
desktop registration and AppArmor enforcement checks with strict snapd
confinement on Ubuntu 24.04 RISC-V under QEMU. The packages and verified
SHA-256 files are staged for attachment to v13.57.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/5e328549f82b4d0a18f422e1f0b3d87593141192">Rebuild and verify the v13.58 RISC-V Snaps</a>. Thanks to xet7.</summary>

WeKan and WeKan Ondra were repacked from the checksummed v13.58 RISC-V
bundle and the previously tested RISC-V Snap. Both passed health, sign-in,
desktop registration and AppArmor enforcement checks with strict snapd
confinement on Ubuntu 24.04 RISC-V under QEMU. The packages and verified
SHA-256 files are staged for release recovery.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/b1016ce6d5d2b8a9a1b13dd517bfa298904ad4bf">Verify OpenProject cost visibility in live List Sync</a>. Thanks to xet7.</summary>

A disposable OpenProject 18.0.2 workspace returned two cost types to a
project-wide reader and only the reader's own entries to a restricted
account. The read-only check verified import and JSON round trips. In
Chromium, WeKan v13.58 kept the same card while switching between those
credentials and exported the restored project-wide totals.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/588c84e6b0f68764fdef11fa88323f609e31abd0">Verify the Wena AROS i386 recovery build</a>. Thanks to xet7.</summary>

The [Wena SDL fix](https://github.com/wekan/wena/commit/4540d52995bf9fd59ed795f5338600a6fe2c93ab)
removed unresolved audio and atomic symbols. The pinned cross-toolchain
built and packaged the executable, and its SHA-256 was verified locally.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/4e26e8178aca90e37d5328dfc338ff6ee21ce65e">Verify Wena workspace creation on native Haiku</a>. Thanks to xet7.</summary>

The [Wena fix](https://github.com/wekan/wena/commit/6e3e31c37d934478c16eb5fe933853a505db34ed)
selects Haiku's workspace implementation in C89 builds. Native tests on BFS
passed, including rollback, concurrent creation and preservation of an
existing workspace.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/25c9edb0ba77dea05493532097526aa9a285ab69">Stage the tested Wena Haiku amd64 recovery</a>. Thanks to xet7.</summary>

The desktop release smoke test created and reopened the same board in Haiku
amd64. The packaged executable passed the dependency and license checks, and
its SHA-256 was verified locally.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/52b05ccd09cae00fdf8aa213abc6c88ddef551f3">Stage the tested Wena AROS i386 recovery</a>. Thanks to xet7.</summary>

The [Wena video fix](https://github.com/wekan/wena/commit/9767f8d6feb7a291723de5091b270a0aa92cb72a)
restored native SDL startup and software rendering. The packaged desktop
created and reopened a workspace in AROS 20250313-1, and its SHA-256 was
verified locally.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/6a0f35102c1d01a26b3d1ec280e0e927101156eb">Stage the v13.58 Windows single-file executables</a>. Thanks to xet7.</summary>

Rebuilt the x64, ARM64 and x86 executables from the verified release ZIPs.
The PE architectures, embedded archive contents, FerretDB and Caddy
payloads, and SHA-256 files passed local checks. The native startup and
release publication checks remain on the TODO list.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/a7abb4df4219e05a20f67d6909266a9c1860f8ba">Verify both v13.56 Bun Linux ARM64 single files</a>. Thanks to xet7.</summary>

The staged glibc and musl executables served health and sign-in and completed
a DDP version 1 handshake with a disposable MongoDB on Ubuntu and Alpine.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/36e1834e4f593f744a38c359651e61b528072b09">Verify both v13.56 Bun Linux x64 single files</a>. Thanks to xet7.</summary>

The staged executables passed health, sign-in, and DDP version 1 checks in
a full x64 VM. The glibc build ran on Debian and the musl build ran in an
Alpine userspace against a disposable MongoDB.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/7054f12e6de0c03031748d7100b679270a4e80d7">Verify both v13.56 Bun Android bundles</a>. Thanks to xet7.</summary>

The staged ARM64 and x64 bundles served health and sign-in and completed a DDP
version 1 handshake in Termux. Chromium verified signup, private board
creation and anonymous rejection on both builds. The native ARM64 addon
checks passed with Termux's libvips installed.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/9ff459c15189c28f5c58de8e628d01429e59660c">Verify both v13.56 Bun FreeBSD bundles</a>. Thanks to xet7.</summary>

The staged ARM64 and x64 bundles served health and sign-in and completed a DDP
version 1 handshake on FreeBSD 14.5 with a disposable MongoDB. Chromium
verified signup, private board creation and anonymous rejection.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/21944b408edf4ce883b76e06217825fda3c5f7f4">Harden Caddy WeKan mail, webhooks and checklist history</a>. Thanks to xet7.</summary>

[Caddy WeKan](https://github.com/wekan/caddy-wekan-plugin/commit/238eae93c474311a133b101142e0af9e8ab44058)
keeps raw mail delivery errors out of logs and grows webhook replacements
without calculating capacity from the input map. Checklist history uses
typed positions and requires an item identity for snapshot writes. A
database regression verifies that replay preserves concurrent edits and
other items, and a local CodeQL scan verified the mail and webhook fixes.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/5b7f507eadb42ca6ecf3e93489fe6cfc8bdd5c18">Verify OpenProject's version catalog for API export</a>. Thanks to xet7.</summary>

OpenProject 18.0.2 saved and returned both target and observed version
assignments. The public OpenProject Community workspace returned all 365
versions even with a page size of three, consistent with the
[unpaginated version catalog in OpenProject 18.0.2](https://github.com/opf/openproject/blob/v18.0.2/lib/api/v3/versions/version_collection_representer.rb).
WeKan's export regression verifies both assignments across multiple
catalog pages when supplied by the destination.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/0e46cd81d678663421a876441715ab4a3a8ed539">Verify minicard visibility saves in desktop Chrome</a>. Thanks to sirup and xet7.</summary>

Chrome for Testing 159.0.8154.59 on macOS ARM64 passed the minicard
controls and spacing checks for [#6943](https://github.com/wekan/wekan/issues/6943).
The Admin Panel test now saves both visibility settings through the UI
and confirms they apply after a board member reloads. Board Settings
changes still propagate between desktop and narrow tabs.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/f493828c77a04272c7f006c4971b2358f0a07ba7">Verify CalDAV import, List Sync and export against Radicale</a>. Thanks to xet7.</summary>

With Radicale 3.9.3, the Tasks.org CalDAV integration imported a task in
the Europe/Helsinki time zone and kept its recurrence exception from
becoming a plain weekly schedule. List Sync updated the due date and then
renamed and completed the same card. Its subtask stayed linked when the
source stopped returning it. Repeating an export returned HTTP 412 and the
existing task was unchanged.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/42e401cfe39be3607b2d06676cc3c76b4bf826cd">Preserve absolute OpenProject Markdown and time entry references</a>. Thanks to xet7.</summary>

Import and List Sync preserve browser links to Markdown and time entries
when OpenProject returns absolute URLs under the configured workspace
address. The source paths survive a JSON export and re-import.

</details>

Thanks to above GitHub users for their contributions.

# v13.58 2026-12-15 WeKan ® release

**In short:** **OpenProject** API export and List Sync handle people
assignments on servers installed under a URL prefix. Export resolves
assignees and responsible users from the destination catalog, and List
Sync checks that the edit form and saved work package confirm the change.
Export also preserves workspace label IDs when labels share a name.
The database guide and Compose cover Amazon DocumentDB and Azure Cosmos DB.
Security reports can recover cancelled build logs from GitHub Actions archives.

This release fixes the following import, export and Sync behavior:

<details>
<summary><a href="https://github.com/wekan/wekan/commit/fcf5ecb056734446fafc035b5d97d53dc8416fd0">Preserve OpenProject people assignments under URL prefixes</a>. Thanks to xet7.</summary>

The assignment fix entered the v13.57 preparation commit. Local tests
cover prefixed assignment catalogs, login matching, and people fields
confirmed by both the edit form and the saved work package.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/e058e24e97d4f5e2027f0729e786e066f3637aeb">Preserve OpenProject workspace label export under URL prefixes</a>. Thanks to xet7.</summary>

API export reads prefixed destination label catalogs and confirms assigned
labels in the form and saved work package. Same-name labels retain their
distinct IDs when the destination catalog includes both.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/53d49eb42f3d7213c149a3d912e63a5a638e5494">Preserve OpenProject sprint assignments under URL prefixes</a>. Thanks to xet7.</summary>

API export reads prefixed shared and project sprint catalogs and verifies
the sprint saved on the work package. List Sync handles prefixed form and
save responses and preserves assignments changed upstream.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/7501cbe5906c7487793544e1380f8fdcdd8b521b">Load OpenProject List Sync status choices under URL prefixes</a>. Thanks to xet7.</summary>

The List Sync status picker accepts links under the configured OpenProject
prefix and still checks that each returned ID matches its status link.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/4163ac9f6ac38e271665250479e16aed7bc160d4">Preserve concurrent OpenProject people assignments in List Sync</a>. Thanks to xet7.</summary>

List Sync rechecks the assignee and responsible user before saving and
preserves assignments that changed upstream. An independent confirmed
edit can still save. The mapped assignment flow passed in Chromium.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/99b89c5dc8267ccb2be1a98d3bbccdaa535f5ec2">Preserve concurrent OpenProject custom-field changes in List Sync</a>. Thanks to xet7.</summary>

List Sync checks custom fields again after the edit form confirms the
proposed values. Chromium verified that a scalar value changed upstream
during that interval is preserved and can be selected in conflict preview.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/70ceda3358f11e0563adcb2bde0fcee4c8af98ee">Stop OpenProject type write-back when the remote type changes</a>. Thanks to xet7.</summary>

When a type edit has passed the OpenProject form preview, List Sync
checks the work package type again. A concurrent type change stops
the pending update because it may change the workflow or form fields.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/5fcbe7a733352b57ae81fe76cb0d9ddfc44987d0">Resolve untitled OpenProject phase choices on API export</a>. Thanks to xet7.</summary>

When the destination form lists a phase by ID alone, export resolves
its name from the selected project. Duplicate names and unavailable
choices prevent an ambiguous assignment.
[List Sync also checks the owning project and active state of untitled
phases](https://github.com/wekan/wekan/commit/6ef8463d7b5c0d8063c8342db7863b3abb3ae6d3).

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/d6d5d5a9be6dfdfd7ac9ad7b40408628cda700eb">Keep the OpenProject default type in prefixed export previews</a>. Thanks to xet7.</summary>

When the destination form reports a default work package type under a
URL prefix, export passes that type to the custom-field preview so
OpenProject can validate the selected values.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/b9a8b0124725a42dec6ca996a5a45afc4d778afe">Confirm OpenProject time entries under URL prefixes</a>. Thanks to xet7.</summary>

Export validates prefixed activity defaults and confirms saved time
entries. List Sync handles prefixed responses when creating, correcting,
or removing time entries and checks that action links identify the
expected entry.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/68e92e1f622dde3b1184a5ef221956196f322d37">Export OpenProject watchers under URL prefixes</a>. Thanks to xet7.</summary>

Export reads pagination and confirms watcher additions when the server
returns prefixed links. It preserves existing watchers and adds each
matching destination user at most once.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/fc71c83fa0e62a7bfa420eecf2840582d5e73506">Report unconfirmed OpenProject parent relationships on export</a>. Thanks to xet7.</summary>

API export checks whether the saved child confirms the expected parent,
including on servers under a URL prefix. Missing or different parent
links are reported as skipped relationships.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/4ab8750281c7be32f23ced4120e82f7aa1613554">Confirm OpenProject attachment uploads under URL prefixes</a>. Thanks to xet7.</summary>

Export recognizes saved attachments whose container link uses the
configured server prefix. Description links can point to the uploaded
copy after the destination confirms the work package and file size.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/e282aaa31208a1df4a0a00d70ff56062ee8bada6">Verify OpenProject comment receipts against the destination work package</a>. Thanks to xet7.</summary>

Export and List Sync verify the exact work package link in the comment
receipt. They accept the configured server prefix and reject receipts
that point to another server, prefix, or work package.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/4ccbf6bbc76803e155eb03692a91ee174123d62b">Preserve Docker ARM emulation in the AppImage smoke test</a>. Thanks to xet7.</summary>

Install the explicit emulator before registering Docker ARM emulation.
The v13.57 ARMHF smoke job had packed the AppImage but failed to start
the ARM container shell.
[Launch the shell through the mounted emulator](https://github.com/wekan/wekan/commit/12f18598809d0447e9731524d11a3c444cd58b6c)
and keep both HTTP startup checks before upload.
[Check ARM subprocess emulation before startup](https://github.com/wekan/wekan/commit/55ad0549c840b3dbd27456099e663aeb33fd04ab)
and bound the time each HTTP probe can wait for a response.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/50357802c3e4666c0a53a117358d967949de5849">Validate OpenProject time entry work package links</a>. Thanks to xet7.</summary>

API import and List Sync recognize work package links from the configured
OpenProject server, including installations under a URL prefix. Import
skips entries linked outside that server or prefix. List Sync rejects an
unexpected entry before applying the batch.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/fa721e38c16c704e3336e31cf4292fd7b8674e4c">Verified public Helm charts for WeKan v13.56 and v13.57</a>. Thanks to xet7.</summary>

GitHub Pages now serves the [v13.56.0](https://wekan.github.io/charts/wekan-13.56.0.tgz)
and [v13.57.0](https://wekan.github.io/charts/wekan-13.57.0.tgz) chart
archives. Both match the SHA-256 values in the
[public Helm index](https://wekan.github.io/charts/index.yaml) and contain
the expected chart and app versions.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/a260f12564dc2f8eb08cfefa6caaf34f441e46d3">Keep packed AppImages when startup checks fail</a>. Thanks to xet7.</summary>

The workflow keeps the packed AppImage and its checksums in a diagnostic
artifact for seven days when startup checks fail. Attaching the AppImage
to a release still requires a successful smoke test.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/35ab084bba981f601edbfcdda18862feb83d0206">Recognize absolute OpenProject attachment owner links in List Sync</a>. Thanks to xet7.</summary>

List Sync accepts attachment metadata that links to its work package on
the configured server, including absolute links under an installation
prefix. Downloads still use the OpenProject attachment content endpoint.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/8edb85c4c519aa0423dcccac423dabe3f4b1c0b4">Read OpenProject cost summaries with absolute API links</a>. Thanks to xet7.</summary>

Import and List Sync recognize absolute report and cost type links from
the configured OpenProject server, including installations under a URL
prefix. A report that identifies itself outside that service is unavailable.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/9362acda81b00bd1c27100cd150a27aff7adefc9">Preserve absolute OpenProject file links under URL prefixes</a>. Thanks to xet7.</summary>

Import and List Sync preserve file link metadata, including open and
download paths, when OpenProject returns absolute links under its configured
URL. A collection with an unexpected work package owner is unavailable.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/f567c2259b5cf2a96026e1a5ecb0f893c4c97414">Edit untitled expandable sections in Jira Cloud descriptions</a>. Thanks to xet7.</summary>

Description write-back can edit text inside a top-level expandable
section that Jira supplies without attributes. The section and its
existing link cards are preserved.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/7824a19d6ac05ad9e7f923ec914912664b892288">Preserve OpenProject meeting agenda records with absolute links</a>. Thanks to xet7.</summary>

Import and List Sync preserve agenda items linked to a work package
directly or through a meeting outcome when OpenProject supplies absolute
links under its configured URL. Responses from an unexpected server or
installation path are treated as unavailable.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/1bb0a102c158b7dd2578412dc0f6c119c3a396b3">Preserve OpenProject repository metadata with absolute API links</a>. Thanks to xet7.</summary>

Import and List Sync preserve repository issues, branches, commits,
merge requests and pipelines when OpenProject advertises their
collections with absolute links under its configured URL. Pipeline
responses that identify an unexpected merge request are unavailable.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/9d9250ef25f755f95e76c9994ac96744c1652a62">Preserve OpenProject revision records with absolute links</a>. Thanks to xet7.</summary>

Import and List Sync preserve revision metadata from installations that
use absolute links under their configured URL. Links to the revision
in OpenProject retain the installation prefix.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/15a1fab55e471bfce472de6eaf6f072a90dc8051">Read OpenProject custom action descriptions from absolute API links</a>. Thanks to xet7.</summary>

Import and List Sync preserve read-only custom action descriptions when
the source advertises them with absolute links under its configured URL.
Each response must identify the action that WeKan requested.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/7faa97bbc5a46d3ef65aa419955c9bfa9331e5d1">Preserve OpenProject dependencies with absolute work package links</a>. Thanks to xet7.</summary>

Import and List Sync recognize dependency links from the configured
OpenProject server, including installations under a URL prefix. Import
can retry an incomplete embedded relation collection through the source API.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/839f9ef72bc8bc48a63a03dbdb4e236ef18b9c48">Keep OpenProject custom-field schemas scoped to their work package type</a>. Thanks to xet7.</summary>

API import looks up the correct schema when embedded fields identify a
different work package type. If the correct schema is unavailable,
import keeps the source field keys and values.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/da6a85e4d8fc4b9eab4b87a5d0afa89977fe44fc">Validate OpenProject write-back schemas against the source</a>. Thanks to xet7.</summary>

List Sync checks that the schema used for write-back comes from the
configured OpenProject server and identifies the expected work package
type. Progress edits require a matching schema that reports the field
as writable.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/3b787c5f8ca398fa964b6f6215bae6625a0b0401">Recognize absolute OpenProject people links in List Sync</a>. Thanks to xet7.</summary>

List Sync resolves assignees, responsible users, and watchers when the
configured OpenProject server returns absolute links. Incomplete watcher
lists remain distinct from lists confirmed to be empty.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/472a57466247a1a2d2bab129f3ca852a3e5b9748">Resolve absolute OpenProject field links during import and Sync</a>. Thanks to xet7.</summary>

Import and List Sync resolve names for untitled field references, such
as work package types and authors, when OpenProject returns absolute
links under the configured server URL.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/a6590942ad8a169c12ded9f2252dc75f20f5009d">Read OpenProject version catalogs with absolute service links</a>. Thanks to xet7.</summary>

Import, export, and List Sync read paginated version choices when
OpenProject uses absolute links under its configured URL. A page
containing a version linked outside the configured service makes
the catalog unavailable.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/4e5ba2fe4d31bb701ed535934e3e2ef2dd3982b7">Resolve absolute OpenProject custom-field choices</a>. Thanks to xet7.</summary>

API import and export resolve untitled custom options, version choices,
and people from absolute links under the configured OpenProject URL.
Each lookup checks that the returned resource matches the reference.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/e0e32ce3217fc0cc00970b14d407a58fc1ee9f9a">Preserve OpenProject hierarchy choice branches with absolute links</a>. Thanks to xet7.</summary>

API import and export use absolute hierarchy choice and parent links
under the configured OpenProject URL. Choices with the same name can
still be distinguished by their parent branch.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/efa693f1fc049d3f50bfafa051ddb8caecefe0df">Confirm OpenProject planning assignments with absolute service links</a>. Thanks to xet7.</summary>

API export and List Sync recognize absolute version links from the
configured OpenProject server when checking an edit form, a saved work
package, or the assignments on a work package before updating it.

Chromium tests on a fresh build verified observed-version write-back
and concurrent edits, assignee and responsible-user edits, hierarchy and
allocation references, and the conflict preview for same-name choices.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/2cfa6e6ca0e39697c9c5b559e7b6f2d9d66e0d1b">Confirm absolute OpenProject people links in Sync edit forms</a>. Thanks to xet7.</summary>

List Sync accepts assignee and responsible-user confirmations when the
edit form returns absolute links under the configured OpenProject URL.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/2a81624042b51f6cd5ed77765661e317124085b1">Confirm absolute OpenProject status, label and sprint links</a>. Thanks to xet7.</summary>

API export recognizes status, label and sprint links from the configured
OpenProject server in create-form responses. List Sync uses the same
source URL when confirming status and type changes.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/b1bdd0ecf754e96e2ab1ea33fb966ec496e8c36f">Read OpenProject budget and category catalogs with absolute links</a>. Thanks to xet7.</summary>

API export and List Sync resolve budget and category choices from
catalogs advertised with absolute links under the configured OpenProject
URL. Category choices that identify another project are excluded.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/37dad1dc9b8972e7ef72a37d0f6db7374d015e48">Resolve OpenProject phase and sprint choices with absolute links</a>. Thanks to xet7.</summary>

WeKan reads sprint catalogs and resolves project phase choices when
OpenProject supplies absolute links under its configured URL. Export
still checks the selected project's phase and sprint choices.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/5d747b4b998510ad3aa720cfdd02eeee01c6005a">Preserve Jira Cloud media captions during description write-back</a>. Thanks to xet7.</summary>

Editing description text around Jira Cloud images preserves their
captions, including text formatting and line breaks. This also applies
to images inside expandable sections and table cells. The
[read-only description check](https://github.com/wekan/wekan/commit/e1c6652950b4a4814718fffff8b41644dccef2f7)
can compare captioned images before and after a proposed edit.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/b1b470dc1f245a8974be5a8fda8e70091fbb3377">Read OpenProject completion from absolute status links</a>. Thanks to xet7.</summary>

Import and List Sync read completion and status metadata when
OpenProject supplies absolute status links under its configured URL.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/186003f52323e3e173bb7055630df5e698d25198">Reject mismatched OpenProject hierarchy catalog identities</a>. Thanks to xet7.</summary>

Import and List Sync reject a hierarchy catalog with duplicate choices
or links outside the configured server URL. WeKan can still look up the
selected choices individually.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/0aace407577bdd6226b38e2ae23dd44f5cd05e86">Verify OpenProject sprint and version detail links against the source</a>. Thanks to xet7.</summary>

Import and List Sync verify that sprint and version details identify a
record on the configured OpenProject server, including servers installed
under a URL prefix.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/552b4da7558b8ecc89945dd65b1d8f4a641981ba">Preserve OpenProject reaction counts on prefixed server URLs</a>. Thanks to xet7.</summary>

Import and List Sync preserve activity reaction counts when OpenProject
returns absolute activity links under its configured URL. A complete
response clears the earlier unavailable state.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/e9d06fe2846f90e2a930bba9b42c532250ba6117">Check OpenProject comment activity against its work package</a>. Thanks to xet7.</summary>

Import and List Sync check activity links against the requested work
package and configured server. Import retries the collection when
embedded activity points to a different work package or server.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/8d57c560c7dbefa0400df26163dfa68fd92ead28">Resolve OpenProject export people from absolute catalog links</a>. Thanks to xet7.</summary>

API export resolves assignees and responsible users when OpenProject
advertises its project people catalog and choices with absolute links
under the configured URL. Login matching still distinguishes people
with the same display name.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/c920e5c01428f795de65299a1e9959d593a74bc9">Download OpenProject imports from the configured installation path</a>. Thanks to xet7.</summary>

Attachment import and List Sync use the configured OpenProject
installation prefix for API content paths. Links that already include
the prefix keep it once.

Chromium tests on a fresh build verified attachment replacement and
preservation after denied reads. They also verified comment delivery
and work package project checks.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/1d3e15059cb832f25ac7d1c02632d6dd2734c4ad">Preserve blank lines around Jira Data Center descriptions</a>. Thanks to xet7.</summary>

Description write-back preserves blank lines before and after the
existing wiki markup. WeKan still checks that the rest of the
description survives conversion before sending the edit.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/5cd590607274de6b1aa9c2016c0842a66172f94f">Verify attachment ownership during OpenProject API import</a>. Thanks to xet7.</summary>

Import retries an embedded attachment collection when a file points to
another work package or server. If the source still cannot provide the
correct collection, WeKan reports that its attachments are unavailable.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/5df50057fc6c5a463c9957b5ba6f7b3548b042d7">Check OpenProject time entries against their requested project</a>. Thanks to xet7.</summary>

Import skips time entries that identify a different project than the
one requested. List Sync rejects a batch containing an unexpected
project link before applying it.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/d4d9583235b481373dfd8b98b8a8722cca8d226c">Report OpenProject time entries skipped during API import</a>. Thanks to xet7.</summary>

When time entry links identify an unexpected server, project, or resource,
OpenProject import reports how many entries it skipped and still imports
the valid entries. The
[project time-entry response takes precedence](https://github.com/wekan/wekan/commit/14464ce9df0f2908c6b4499d461ac18a1b3f3801)
over embedded work logs. Entries for work packages outside the import
are also reported as skipped.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/3837cd904e63871b29c925e0c1bec2ef13359aab">Verify OpenProject project lookup responses before using their IDs</a>. Thanks to xet7.</summary>

Import and List Sync reject project lookup responses that identify a
different project, resource type, or server. They also
[reject structured or out-of-range project IDs](https://github.com/wekan/wekan/commit/294bdb848170f5df0b44c22e757dc73df0fc6f59)
before making reads scoped to the returned ID.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/ea3a6998df0a8ab3bec79a43288224a4453882f2">Find OpenProject saved queries with string project IDs</a>. Thanks to xet7.</summary>

Board Settings can list saved queries when OpenProject returns the
selected project's numeric ID as text. List Sync also
[checks the saved query response type and ID](https://github.com/wekan/wekan/commit/4ab240193913dc9a3e10edcf34d6a3021c8d2564)
before importing results.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/5d82882459f29aa60997711dc19be4ee31a0d8d5">Verify work package statuses in mapped OpenProject List Sync</a>. Thanks to xet7.</summary>

When a status-filtered response explicitly identifies a different or
invalid status, List Sync stops before applying the snapshot.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/ae6634d57c89bb439c0cf932e956a6da6ca0b0f6">Verify OpenProject work package identities during import and Sync</a>. Thanks to xet7.</summary>

Import and List Sync reject a work package response with an explicit
type or self link that identifies a different resource.
[API export verifies creation receipts](https://github.com/wekan/wekan/commit/6cb743952c746eb69745899549a7dd5fd7959e6a)
and stops with an unknown outcome if a receipt repeats an ID from the
same export or identifies a different work package.
[List Sync write-back checks the work package identity](https://github.com/wekan/wekan/commit/a7ef1f0d4eb98c1371ed2be0faab1000019acefd)
before updating it and when confirming the saved changes.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/d2b8aa326780d41b6e81a0d9842cbd4994bd0aa0">Report missing Bun single-file executables in release jobs</a>. Thanks to xet7.</summary>

A build fails if it produces no uploadable files.
[Each target attaches its tested executable and checksum from its own job](https://github.com/wekan/wekan/commit/bdd25932249df36325214a6cdfcfab8a2b32bbdb),
so a slow or cancelled sibling does not hold up finished targets.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/ff6d9795abaa09bd7b98f6f4f33c1f536a44ec87">Report missing BSD packages in release asset audits</a>. Thanks to xet7.</summary>

The audit lists the recovered v13.56 FreeBSD ARM64 ZIP and single-file
executable until they are attached. It also checks the ZIP and checksum
when a release already contains a matching BSD asset.
[Release All Missing rebuilds missing BSD ZIPs](https://github.com/wekan/wekan/commit/615b0dede5060329b2f47793c1fb3fd2f9cf7aa0)
before looking for single-file outputs. Its manifest also includes the
v13.57 FreeBSD ARM64 target, which uses the same staged Node.js version.
[BSD builds retry downloads of the source ZIP and its checksum](https://github.com/wekan/wekan/commit/f4ffb9669c4fbacb2e5411a7521a4409e342dd31)
and verify the download before unpacking it.
[The FreeBSD ARM64 single file must serve both health and sign-in](https://github.com/wekan/wekan/commit/42b552566c4461f3407ae249627c96bccefb2b6e)
in a FreeBSD VM before the workflow attaches it.
[The ARM64 ZIP and single-file jobs both use FreeBSD 14.5](https://github.com/wekan/wekan/commit/7c8a5cb300baee83e690992b704506c2ccc93c46),
the version used to build and verify the staged Node.js runtime.

The staged v13.56 FreeBSD ARM64 artifacts passed checksum verification.
The ZIP contains the staged Node.js runtime byte for byte, and the
single-file executable contains a Node SEA note.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/faddda1b8148c89894d8083cd426c6de70cf3a2c">Verify the OpenProject project before sending comments and time entries</a>. Thanks to xet7.</summary>

Write-back accepts links to the same project through the projects and
workspaces API paths, including absolute links under an installation
prefix. It checks the current work package before sending the write.
[Comment export and write-back verify the activity type and self link](https://github.com/wekan/wekan/commit/c5962efd392a684c2da6fae03ac92812761e9591)
when the API includes them.
[Export treats a repeated comment activity ID as an unconfirmed write](https://github.com/wekan/wekan/commit/2845489999835c3c5e44035e372196d8d452a31d).
[Editing and removing sent time entries verify the same project](https://github.com/wekan/wekan/commit/125bfca22d3407f17c3406e7cf38df65d6e8d83c)
and accept absolute action links on the configured server.
[Time-entry export accepts absolute links in forms and creation receipts](https://github.com/wekan/wekan/commit/ca0b34625d4e3d20cf771ccf46298e45c5e01030)
when they resolve to the requested resources on that server.
[Export reports repeated receipt IDs and mismatched self links as unconfirmed](https://github.com/wekan/wekan/commit/c1bc346e8d1f8af3d910f102b4b09c94cad62418).
[List Sync verifies a time entry's self link and the project on creation receipts](https://github.com/wekan/wekan/commit/9968e5ac9dea7df1bb26a4107ecb5085342a970a)
when the API includes those links.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/702a52f0bcd93623ea3cebf0d8c178c51e37d55f">Verify OpenProject dependency creation receipts</a>. Thanks to xet7.</summary>

Export accepts absolute work package links on the configured server.
A duplicate relation ID or a self link to a different relation stops
dependency export and preserves the confirmed work packages.
[Parent links in creation receipts accept the same absolute URL format](https://github.com/wekan/wekan/commit/66bd932789085b89dbf1ca8dc5744ef28b23e095)
when the link identifies the expected parent on the configured server.
[Import and List Sync verify relation types and self links when present](https://github.com/wekan/wekan/commit/7f63604a77c876268e949cc642731139bd50a78d)
before attaching dependency records to cards.
[Import keeps valid dependencies and warns when a relation is malformed](https://github.com/wekan/wekan/commit/9ed21fd29b07bdb3555e30f235a4c97b85da5415).
[Invalid relation pagination leaves the board import running with a warning](https://github.com/wekan/wekan/commit/be32894447508fbde65e014848c28714718b62d4).
[Invalid watcher pagination also produces an import warning](https://github.com/wekan/wekan/commit/e218e50261c3ec98798b4d7e20107481dc8394d0)
while the other board data is imported.
[Board import also warns when attachment pagination is invalid](https://github.com/wekan/wekan/commit/7cb28d5bf070baab36db73d6f8a6a2bdfd46b539)
and continues without the affected work package's attachments.
[Invalid comment pagination produces an import warning](https://github.com/wekan/wekan/commit/1e8488d17aa8de9740b3c1572c157887d8107115)
while the work package and its other data are imported.
[Invalid revision pagination also produces a warning during board import](https://github.com/wekan/wekan/commit/59db3ee353cfcb04d34a2c2219220d56ed5e6214).
List Sync still rejects the incomplete snapshot to preserve saved links.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/0401c6f6088799e5cad6a2dffecb69346723d2eb">Verify OpenProject attachment receipts before rewriting links</a>. Thanks to xet7.</summary>

Export accepts absolute work package links on the configured server.
A receipt whose self link identifies a different attachment leaves the
original file link in the exported description or comment.
[Description updates verify the work package identity before and after saving](https://github.com/wekan/wekan/commit/c80eb5087fa0cf297f30783f7b8aaab636d31b33)
and retain the existing check for concurrent edits.
[Repeated attachment IDs leave the later upload unconfirmed](https://github.com/wekan/wekan/commit/e03394e9770ed306ff42bad07a9e69ac0abf740c),
so its description and comment links continue to point to the source file.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/2e0d24f5ccb3060553ccb5180a8a52a2dc0dbe20">Verify OpenProject watcher links and user identities in export</a>. Thanks to xet7.</summary>

Watcher export accepts absolute links on the configured server. It
rejects links to an unrelated watcher collection and user records
whose ID conflicts with their self link.
[Watcher catalogs with duplicate user identities are skipped](https://github.com/wekan/wekan/commit/53ce3792632c357a90ce3aec1d0152b634598d4f)
before any watcher is added.
[Paginated export catalogs with inconsistent row counts are rejected](https://github.com/wekan/wekan/commit/e4a8395486339c6bf6db70a61d68544ca5bae27c)
before selecting destination values.
[User and group choices for custom fields accept same-server absolute links](https://github.com/wekan/wekan/commit/7f00ef84e41c6a859d6af712954c1b7462e6a75c)
and reject records whose ID conflicts with their self link.
[Absolute principal catalog links retain their filters](https://github.com/wekan/wekan/commit/4590c1b1c22b1e613a287a8cc160e5b29c103949)
when the catalog is on the configured server.
[Assignee and responsible-person catalogs also verify record identities](https://github.com/wekan/wekan/commit/51db41acceedb250a4a2de1e14678c992d382604)
before selecting a destination user or group.
[The same check applies to choices embedded in the create form](https://github.com/wekan/wekan/commit/2720310cc4aa8920751497d749ceb985cf25ad6d),
including assignees matched by login.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/5eb1315827d0b7fc825b31bc579e39e45862fa79">Accept absolute category and observed version choices in OpenProject Sync</a>. Thanks to xet7.</summary>

List Sync resolves absolute category and observed version links offered
by an edit form when they point to the configured OpenProject server.
[Export accepts the same absolute links in create forms](https://github.com/wekan/wekan/commit/25a093350e57114db33cf4ac0f741ab4fc7a36bc)
for categories, phases, versions, and other linked fields.
[Version creation and status updates verify absolute version and project links](https://github.com/wekan/wekan/commit/a44e7f8d423af97e4da0779d19880a8aab34a80b)
when the API returns them on the destination server.
[Export verifies new version IDs, requested dates, and notes in creation receipts](https://github.com/wekan/wekan/commit/2b3fe394fc3f437f6a1619cca35cc3e2515febfa)
before reporting the version as created. It also
[checks that the new version is open before assigning work packages](https://github.com/wekan/wekan/commit/10c1f97e168c2729382c92ed9ecc869e357a98c9).
[Status, priority and type catalogs accept absolute links](https://github.com/wekan/wekan/commit/2c45d4457249adb8bab34fefcd159de8ce07bc7b)
when they identify the expected resources on the configured server.
[Export follows the absolute type catalog link offered by the create form](https://github.com/wekan/wekan/commit/1623ac0cfe0693dd851d44d6e944a456e0b8a32c)
when it belongs to the selected destination project.
[If the create preview overrides the requested type, export uses the original form](https://github.com/wekan/wekan/commit/016a42af12fd9dbbbea4aba66f917ad2f6ea198d)
and reports the type as skipped.
[HTTP 400 and 422 validation responses use the same fallback](https://github.com/wekan/wekan/commit/a937585a4759fc7695e59210e24b83672fa8f62d).
[List Sync skips inactive priorities in embedded choices and lookup results](https://github.com/wekan/wekan/commit/2b99746ec8b919f080eabd1f257194605bcd6f83)
before writing a priority change.
[A titled link cannot override an inactive priority in the same form](https://github.com/wekan/wekan/commit/0cf8efebcd19896ad98ae552bf7ee253983c216f).
[Export skips an inactive priority even if the form offers a titled link for it](https://github.com/wekan/wekan/commit/585f15b8b378c054d588536dea5225f20dc643e9).
[Workspace label export also resolves absolute catalog and record links](https://github.com/wekan/wekan/commit/07fddec6c637a290126972cfad8433910bcecee6)
on the configured server.
[Label and status previews must match the selected project when they identify one](https://github.com/wekan/wekan/commit/85e5dc672d5258465efef7415401495e51b20965).
[The same project check applies to create forms and type, custom field, author, and sprint previews](https://github.com/wekan/wekan/commit/9737128659df46acd607df47937d202272f847dd).
[Target and observed version assignment previews also check the destination project](https://github.com/wekan/wekan/commit/c79e2296e657ce7577fdc43346b7ca44e0b22d3f).
[Export verifies embedded phase choices against the destination project](https://github.com/wekan/wekan/commit/365947caf3afe771358601d27d32fbde7171c2f5)
before using their names.
[List Sync also verifies embedded phase choices](https://github.com/wekan/wekan/commit/764a7649997a51e6bac93c483328cdeffddae13a)
before using them in a write-back.


</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/7bc03aea8a58e59b183fe5895ec7909469cdcb32">Verify automatic scheduling previews in OpenProject export</a>. Thanks to xet7.</summary>

Export skips the automatic scheduling update if the preview keeps
manual scheduling or identifies another work package. It also checks
the work package identity in the saved response.
[List Sync also verifies the work package in edit previews](https://github.com/wekan/wekan/commit/858e8ffd93771f14f338b89d54ba0a39a752ea0f)
before writing planning and custom field changes. The same check applies
[to people assignments, status transitions, and type changes](https://github.com/wekan/wekan/commit/1c7e4226dc5a80963a21a9031743aaa241cefd6c).
[An edit preview that identifies a different project cannot confirm the write](https://github.com/wekan/wekan/commit/9e6f9e0577e3f0abc2b05abff2d370eb63ed3018).
[List Sync stops when the pre-save read shows a project move](https://github.com/wekan/wekan/commit/c7b2c5fdae8c03aed25601132b19e219b806a147)
and reports a mismatched save receipt as unconfirmed.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/f0276badc3615986afe05c4e70b85a3b1758b664">Keep OpenProject board imports running with incomplete planning catalogs</a>. Thanks to xet7.</summary>

When OpenProject returns invalid pagination for a sprint or release catalog,
board import keeps the work packages and individually resolved planning
records. It reports which catalog could not be read completely. List Sync
continues to reject invalid pagination.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/7219b42ca61928caa4d3b9a691adb0ca22804422">Preserve OpenProject board imports with incomplete time entry pagination</a>. Thanks to xet7.</summary>

Board import keeps the work packages and available spent-time totals if
OpenProject returns invalid time entry pagination. The import report records
that the worklog collection could not be read completely.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/5ada93bae360c6cab8a9ab1f660a4c208f4cc32b">Keep OpenProject board imports running with incomplete linked records</a>. Thanks to xet7.</summary>

Board import keeps the work packages when a file link, repository record,
or pipeline collection returns invalid pagination. The import report
identifies the missing records.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/745f7667f329b9ce291f92b675b924829e06c440">Confirm absolute OpenProject custom choice links during API export</a>. Thanks to xet7.</summary>

OpenProject export keeps a custom choice assignment when the destination
create form confirms it with an absolute URL on the configured instance.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/7b8ec40e244c0758ac8d0f5093f8549d75e0bc4a">Verify default OpenProject type before exporting custom fields</a>. Thanks to xet7.</summary>

OpenProject export recognizes absolute default type links on the configured
instance and omits custom fields when their create form rejects or changes
the requested type.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/a01991d48b4758dc854a295858ebf3242401a274">Verify absolute OpenProject field links in create responses</a>. Thanks to xet7.</summary>

OpenProject export recognizes same-instance absolute links when confirming
work package fields, authors and completion status. Links to other
instances remain unconfirmed.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/799be1aed0028c43e1b85d5996930270c77dfd0d">Report uncertain OpenProject release status updates</a>. Thanks to xet7.</summary>

When OpenProject returns a mismatched version or omits its status after
a close or lock request, export reports the update as uncertain and stops
sending further release status updates.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/ce856aa00fc20f1018e0b99460b154235a450b17">Verify destination project for OpenProject export follow-up updates</a>. Thanks to xet7.</summary>

OpenProject export checks the destination project before rewriting uploaded
attachment links or enabling automatic scheduling. It reports either update
as unconfirmed if the save response identifies another project.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/9de4ae1306e2b87ce5fd1a7126ceeecba62552ec">Stop Jira exports on duplicate issue creation receipts</a>. Thanks to xet7.</summary>

Jira API export stops with an uncertain outcome if a create response
reuses a confirmed issue key or ID. It preserves the confirmed export
progress and avoids adding the next card's data to an earlier issue.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/0890d133cc617f8aa5826ec47e6e2bdc8c912bc6">Keep original links for duplicate Jira attachment receipts</a>. Thanks to xet7.</summary>

Jira Cloud and Data Center export report an upload as unconfirmed if its
response repeats a previously confirmed attachment ID. Comments keep the
original WeKan file link for the unconfirmed upload.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/3fe123a3b5482f175242cbe4b9c38d6186a4bd1e">Report repeated Jira worklog IDs as unconfirmed</a>. Thanks to xet7.</summary>

Jira Cloud and Data Center export report an uncertain worklog write if
the destination returns an ID already seen for that issue during export.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/21dd65e9ae2d777fa457dbfc9005c0ebf8941f13">Report repeated Jira comment and web link IDs as unconfirmed</a>. Thanks to xet7.</summary>

Jira Cloud and Data Center export report an uncertain write when a comment
or web link creation response repeats an ID already seen for that issue.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/ea40bcfd2392feb602bd6f45904ad9554c89f96c">Stop Jira release version creation on reused IDs</a>. Thanks to xet7.</summary>

Jira export stops creating release versions if Jira returns an ID that
belongs to an existing or previously confirmed version. The export
reports the uncertain version creation and continues exporting issues.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/323803c1d15e60fda30997210b006b6c513bbe78">Verify Jira issue identity before archiving exported versions</a>. Thanks to xet7.</summary>

Jira export archives a newly created version after confirming that the
destination issues saved the submitted fix version assignments. The
confirmation checks each issue's ID, key and project.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/1c2e48e227653751f698f0e85d9a94c594ccc7d1">Require AppImage health and sign-in smoke checks</a>. Thanks to xet7.</summary>

Native and musl AppImage startup tests now require both health and sign-in
responses and bound each HTTP request. The musl test checks the server
inside its Alpine container without sharing the runner's network.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/38dcba76be4ea1e39bcea0aaa66c2c2881eb65a3">Retry AppImage release inventory reads before skipping bundles</a>. Thanks to xet7.</summary>

AppImage builds and their publication summary retry failed release
inventory reads. A build skips a missing bundle only after a successful
inventory read establishes that it is absent.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/05d42ff70737292aed3ecbcf70bfc2dcdddbe341">Verify AppImage checksum pairs before release attachment</a>. Thanks to xet7.</summary>

AppImage release jobs verify the packed image against its SHA-256 and MD5
checksums after the startup test and attach only that architecture's three
verified files.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/8ac8812392fd2f2409092086d595bbe3eca4f382">Check published AppImage checksums even without the source bundle</a>. Thanks to xet7.</summary>

The AppImage publication summary checks the full artifact set whenever
any of its files are present, including releases where the source ZIP
was removed. It reports incomplete image and checksum sets.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/617b63d81429cf23b7c3032fadf19cbb3cfb60c7">Reuse active full release before retrying a failed dispatch</a>. Thanks to xet7.</summary>

Release All Missing waits for a matching full release that is still active,
even if a newer dispatch for the same version has already failed. This
avoids starting duplicate builds while recovery inventories the release.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/5173e82ceba4f1a896d25c4cc3d8a84d6fa8dc81">Recover cancelled GitHub Actions job logs in security reports</a>. Thanks to xet7.</summary>

When the job log endpoint fails, the downloader requests the full log
of a cancelled job from the run archive. A cancelled job can have no
failed steps to include in a failure-only log.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/0b944316ed8230b65d7e6ae7663d0912cf63d8a8">Smoke-test the exact checksummed single-file release artifact</a>. Thanks to xet7.</summary>

Single-file release workflows verify the executable for the selected
version and architecture before startup and before publication.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/a1f998049b483f33d94237c0dd8835b6317e5a42">Bind single-file publication to its verified checksum</a>. Thanks to xet7.</summary>

Single-file publication compares the executable's checksum with the
checksum recorded by its verification job before uploading the asset.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/9b3498ef0d0ca3393bd1ff5a6c627cb2aa67624d">Use the tagged Node version and require checksums for BSD builds</a>. Thanks to xet7.</summary>

Full and BSD release workflows read the exact Node.js version from the
release tag across major versions. BSD bundles require the resolved
runtime's SHA-256 checksum before downloading and verifying the binary.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/a2f14ebbd99797aeefe625941e9f6a0ece8abbda">Use the exact Dockerfile Node version in Sandstorm workflows</a>. Thanks to xet7.</summary>

The Sandstorm and Meteor SPK build workflows read the exact Node.js
version from the selected checkout's Dockerfile across major versions.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/bfd3bfed6f770a5d2d4296d15c79c9421f4a43eb">Classify standalone benchmark dependency audit hints</a>. Thanks to xet7.</summary>

The release audit identifies the exact Sentry and OpenTelemetry dependency
entries in the standalone database benchmark as outside the release
runtime. New or changed dependency entries still produce advisory hints.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/4a5928d856793a2004e81b202d3a9f59d1795290">Target a populated Basecamp project in the live import check</a>. Thanks to xet7.</summary>

The read-only Basecamp import check accepts a project ID and can require
both card-table cards and to-dos before reporting success.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/5ebbb88d11371f1bef38c9d6abadea140cee673f">Compare Basecamp board import and List Sync source reads</a>. Thanks to xet7.</summary>

The read-only Basecamp check can compare separate import and List Sync
reads for task IDs, titles, dates and completion without writing to
either service.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/b1e9ce9ad5b61e9ddfeefdc2dc84ed2f98b1613d">Compare mapped Basecamp columns and to-do lists in the live check</a>. Thanks to xet7.</summary>

The read-only Basecamp check can compare a mapped card-table column or
to-do list with the corresponding items from a full project import.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/802753197d6cc463167fedc5a730259fd14ecd38">Compare Basecamp attachment inventories in the read-only live check</a>. Thanks to xet7.</summary>

The Basecamp check can compare attachment IDs and metadata for a selected
task, including attachments repeated in comments. It requires a complete
List Sync inventory and leaves file downloads to the running app check.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/804be0204e69ec2e4838c12d5de410a68dcd4951">Recognize explicit empty Basecamp discussions without a URL</a>. Thanks to xet7.</summary>

Basecamp List Sync recognizes an explicit zero comment count when the
recording omits its discussion URL. This lets Sync reconcile removed
comments and verify the recording's own attachment inventory.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/525c140ea1a793f697aaf7659406b409e98ac96f">Keep Basecamp board imports running with restricted discussions</a>. Thanks to xet7.</summary>

Basecamp board import keeps cards and to-dos when a discussion is
restricted or missing. It imports available comments from a partial
read and reports that the discussion is incomplete.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/cfd7522f23c1de141900bc4342907d25662c4423">Match Basecamp import comment URLs to their recording</a>. Thanks to xet7.</summary>

Basecamp board import reads comments only from URLs for the card or to-do
being imported. Project-scoped URLs must match the selected project, as
they do in List Sync.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/0789d1fb567eab5a2de8f2282d6baf0dfd8aef60">Deduplicate overlapping Basecamp import comments</a>. Thanks to xet7.</summary>

Board import keeps one copy per Basecamp comment ID and reports an
incomplete discussion when comment pages overlap.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/1f2a2aae6f004430658daed202ccce9048c07590">Verify Basecamp board import project and item membership</a>. Thanks to xet7.</summary>

Basecamp import verifies the selected project and card tables. When
Basecamp supplies parent or project information for a card or to-do,
import and List Sync reject an item that belongs to another list or project.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/1ebf22602710b2acf76ca739bb14c252c49c9462">Reject duplicate Basecamp task IDs during board import</a>. Thanks to xet7.</summary>

Basecamp board import reports repeated card or to-do IDs before creating
the board, preventing duplicate cards when source pages overlap.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/dac2d9fd4ed2162b970f006c052e58b0550dcab4">Check Basecamp assignee visibility in the read-only live check</a>. Thanks to xet7.</summary>

The Basecamp check can verify visible, mixed visible and redacted, or
empty assignee snapshots from List Sync without printing email addresses.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/c586f37baa24eb0c2799f24f5904db8478347bb5">Check Basecamp checklist snapshots against reported step counts</a>. Thanks to xet7.</summary>

Basecamp List Sync preserves the existing checklist when the supplied
steps disagree with the reported total or completed count. Board import
keeps the available steps and reports the incomplete list.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/a536a7d6dda2b12f1583092bc8fc652dcf732b9a">Recover missing Basecamp card steps from the paginated subtask API</a>. Thanks to xet7.</summary>

Basecamp import and List Sync read the card's subtask endpoint when
embedded steps are missing or incomplete. WeKan accepts the returned
steps only after checking their IDs, card, project and count.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/740839acbf7c2570ec5b5184d392b00b124f8d14">Import and sync Basecamp to-do subtasks as checklists</a>. Thanks to xet7.</summary>

Basecamp to-dos now import their subtasks as WeKan checklists. List Sync
mirrors confirmed subtasks and reads additional pages when the embedded
steps are incomplete.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/52483bcc9d4beb2b901d02dbdb50e5af5871cb2b">Respect excluded Basecamp checklists during board import</a>. Thanks to xet7.</summary>

When checklists are excluded from a Basecamp import, WeKan skips the
subtask API and removes embedded steps from cards and to-dos.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/33c56a1d57ce3ca8f508edd03f21458c6509bb80">Preserve Basecamp checklist order on board import</a>. Thanks to xet7.</summary>

Basecamp board import orders checklist items by their reported step
positions when those positions are valid and unique. Otherwise, it keeps
the order in which the source returned the steps.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/a4ad8b2d01d8b0d9786e3914f6d9cf43caa06458">Refresh stale Basecamp checklist completion snapshots</a>. Thanks to xet7.</summary>

Basecamp import and List Sync read the subtask endpoint when embedded
steps disagree with the reported completed count. The replacement steps
must match both the total and completed counts.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/9f374a425fffcb70533e6910a2069507447ab90c">Compare Basecamp checklist order and dates in the live check</a>. Thanks to xet7.</summary>

The read-only Basecamp check can compare checklist order, completion and
due dates between board import and List Sync for a selected card or to-do.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/9051f7743a8051ed44020e7c20a73d2429410626">Compare Basecamp discussion reads without printing comments</a>. Thanks to xet7.</summary>

The read-only Basecamp check can compare comment text and dates between
board import and List Sync without writing comment contents to its log.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/d6f527e405be9e67fba2c0b22ff242c6dc6d4ee9">Include AppStream metadata in WeKan AppImages</a>. Thanks to xet7.</summary>

WeKan AppImages include AppStream metadata matched to their desktop
launcher, so software catalogs can read the application details and the
packer can find the metadata.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/31a776d71e69546bc2a95dd41c67dde3cae1e5be">Keep AppImage startup logs with failed release artifacts</a>. Thanks to xet7.</summary>

Failed AppImage startup checks retain the available server logs with
the packed image. The ARMHF job also retains Docker output even if the
emulated shell fails to start.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/6ca59bdd3680c41908f31a166f5165814735fea5">Retry and report FreeBSD ARM64 smoke VM package failures</a>. Thanks to xet7.</summary>

FreeBSD ARM64 single-file startup tests retry installing curl up to five
times and report package setup failures separately from startup failures.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/8478bd8387e25d41c034a2d136a0fc1067fe02fa">Record hosted Caddy CodeQL and test workflow results</a>. Thanks to xet7.</summary>

The Caddy plugin test workflow uses the nested project's Go dependency
lockfile for its cache instead of searching at the workflow checkout root.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/722a0ed98417fa43b1444f90d46d3a2489f45c0e">Record Caddy settings and translation test fixes</a>. Thanks to xet7.</summary>

The Caddy plugin checks nested feature settings against WeKan's feature
catalog and includes the six missing interface strings from WeKan's
language catalogs.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/a49d9b959ad13212040db3e1033369cf485de3ab">Allow the Basecamp account URL in the release audit</a>. Thanks to xet7.</summary>

The release audit accepts the documented Basecamp List Sync URL examples
in the two source files that use them. The audit still flags unexpected
URLs in those files.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/11053d7aac73f9c20981545a555bbdced01114c4">Complete the Caddy plugin query audit</a>. Thanks to xet7.</summary>

The Caddy plugin applies explicit database comparisons to board, lane, label,
checklist and user query values. The local selector audit passes and now
distinguishes stored documents and response payloads from query filters.
[Plugin change](https://github.com/wekan/caddy-wekan-plugin/commit/96d515e6130de1649a3bd9846bc83ef5c9d4fade).

The Caddy plugin also uses typed maps when building imported flow and Scrum
records, and reads nested BSON fields through the existing conversion helper
during bulk edits.
[Plugin BSON change](https://github.com/wekan/caddy-wekan-plugin/commit/bc122e8c45060b0a705509368254870247ea086f).

The plugin verifies that a bulk edit refuses a locked card and updates an open
card in the same request. Its source checks recognize the existing guards for
constructed database paths and the Scrum view audience check.
[Plugin permission checks](https://github.com/wekan/caddy-wekan-plugin/commit/6fecd160c51730287bbd33cb4ce63bcb8f595f22).

The Caddy plugin checks Excel export with a valid image, minicard covers
with a stored attachment, card labels with accessible tooltips, and ZIP
imports that reuse a matching destination label. It also checks list
creation after both shared and swimlane-specific lists and verifies that a
current REST revision still cannot authorize a protected field edit.
Jira import updates Scrum snapshots through the Scrum persistence code.
[Plugin change](https://github.com/wekan/caddy-wekan-plugin/commit/1758ac709a67b9d57063e19b3630127e84797f86).


</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/16a37126a541da878638b266337619bf91789e0e">Preserve completion in Asana and Pivotal imports</a>. Thanks to xet7.</summary>

Asana exports include the project name and section IDs. Asana imports keep
explicit completion states, and Pivotal imports mark accepted stories as
complete. The Caddy plugin also preserves Kanboard task IDs, normalized
dates, and estimates and matches WeKan's fixtures for these formats.
[Plugin change](https://github.com/wekan/caddy-wekan-plugin/commit/e874b2f66816f999792d94050dd11efe4cdae589).

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/e393c9920219d70f474daaaa44581f857d4aaa5e">Preserve Jira resolution dates in board exports</a>. Thanks to xet7.</summary>

Jira exports use the card end date as the resolution date when the card has
no stored Jira resolution timestamp. The Caddy plugin matches current
WeKan Jira and OpenProject exports, including local list names when they
differ from source statuses. Its OpenProject parser fixtures now cover
preserved project and card metadata.
[Plugin change](https://github.com/wekan/caddy-wekan-plugin/commit/6a50b372d64f049d5eb99ef6b429dc8eb6e86251).

Caddy imports retain validated OpenProject source references for authors,
reporters, work package types, statuses, priorities, and attachments, as
well as the original creation and update timestamps.
[Plugin import change](https://github.com/wekan/caddy-wekan-plugin/commit/56b3fbb8cfec7dae9bb26d688f5987cafc8c6c2c).

The plugin normalizes OpenProject card colors and preserves completion,
time spent, and the source priority label in the parsed card.
[Plugin card fields](https://github.com/wekan/caddy-wekan-plugin/commit/46e0c5c37b6b1048cd0f3e36856508ddcb8b228d).

The plugin keeps the original offsets on valid OpenProject timestamps and
omits end, received, and reminder dates when the import excludes dates.
[Plugin timestamp change](https://github.com/wekan/caddy-wekan-plugin/commit/8c4016fd781b8af762ab684299abc8b59e18bb46).

The plugin imports OpenProject multi-select fields when the export includes
selected options without a full catalog. It keeps distinct options with
the same title and removes repeated selections of the same option.
[Plugin choice import](https://github.com/wekan/caddy-wekan-plugin/commit/64996ff0332aabf4bcc2d22b32b36764e161eda4).

OpenProject imports normalize valid label colors, keep label names when
their colors are invalid, and omit absent comment and catalog metadata.
[Plugin import metadata](https://github.com/wekan/caddy-wekan-plugin/commit/18fd5abc8f47c06be5d1ec4f0c0a34619ed2f4ac).

OpenProject imports retain board labels, list colors and work-in-progress
limits, swimlane colors, and explicit card color inheritance settings.
[Plugin container settings](https://github.com/wekan/caddy-wekan-plugin/commit/9e2a305ac11c485ddb631cd06bac916fdaf4c8a4).

The plugin's OpenProject parser preserves a status ID for a list when every
work package in the list agrees and no other imported list uses that ID.
[Plugin status mapping](https://github.com/wekan/caddy-wekan-plugin/commit/33475ef87f1d28625f73b7d07de9f6b405136baf).

OpenProject imports retain the display names and source links of selected
dropdown options. Local selections resolve by source link, so two options
with the same display name remain distinct.
[Plugin choice metadata](https://github.com/wekan/caddy-wekan-plugin/commit/aa084c989af80ebecec3b0f171b5b8c63473df5b).

OpenProject imports retain scalar field types and source keys, report
invalid values, and store date fields as dates on imported cards.
[Plugin scalar metadata](https://github.com/wekan/caddy-wekan-plugin/commit/b7e39d31fba0218dd17a09c158ee83d078765c20).

The Caddy plugin's native and round-trip OpenProject fixtures match WeKan's
shared parser output. Separate import tests cover Caddy's dropdown
definitions, Scrum estimates, and empty checklist handling. The full local
Caddy test suite and Go vet passed.
[Plugin parser tests](https://github.com/wekan/caddy-wekan-plugin/commit/fbac7ffe2b4be0507eddf37d66a7da67a938b8d2).

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/450d5fa5ff470cdab607a85c0e175c4fd9fd45d7">Verify OpenProject cost visibility in List Sync planning</a>. Thanks to xet7.</summary>

The read-only OpenProject cost check now compares List Sync plans in both
directions between project-wide and own cost views. It verifies that the
new summary updates the existing card without creating or archiving a card.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/d7d3a5987e5ae7c35b77b810a0d46bba77aaaec1">Check bundled ARMHF Node.js before AppImage startup</a>. Thanks to xet7.</summary>

The ARMHF smoke job checks the bundled Node.js inside the emulated Ubuntu
container before starting the AppImage and probing its HTTP endpoints.
The startup log identifies whether the shell, bundled runtime, or packed
application failed.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/b9399b57b8856d435daf98a07c523ef45f03a25e">Report staged and partial Bun executables in release audits</a>. Thanks to xet7.</summary>

Release audits list the six staged v13.56 Bun single-file executables
even while their ZIPs are missing. They also report an incomplete
executable and checksum pair if either file is published. Recovery
builds still require a published, checksummed ZIP.

The v13.56 staged Bun ZIPs and single-file executables passed checksum
verification, and all ten ZIPs passed CRC checks. The macOS ARM64 single
file extracted successfully and matched the staged ZIP's hash and entry
point. It started against a temporary local FerretDB database and
returned HTTP 200 for both health and sign-in on macOS ARM64.
The x64 single file served both endpoints under Rosetta.
Both macOS single files also opened a DDP version 1 session.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/78052a8861b051b71a640c968e510998b594967d">Test Canvas rendering in Windows Bun builds</a>. Thanks to xet7.</summary>

Windows Bun package checks now test drawing and PNG encoding with Canvas
when the addon is present. The same probe passed using the staged macOS
ARM64 Bun runtime and Canvas addon.

[Recovery checks include Canvas in older Windows ZIPs](https://github.com/wekan/wekan/commit/5d17ad050fb3e47df4e1f1de944fb80640ed4d7e)
when the addon is present and the ZIP's native-package manifest omits it.

[Single-file recovery checks use a disposable extraction cache](https://github.com/wekan/wekan/commit/6ce301a6e38644b4c55092dfe30a62537c32410d)
and confirm that startup fails for the expected missing database setting.
The updated build and checks passed with the staged v13.56 macOS ARM64 ZIP.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/8805640e1493f1e54d15599dcc0e3321130c4c17">Reject unknown live test names</a>. Thanks to xet7.</summary>

The live test runner reports unknown test names and exits before making
any service requests. This prevents a mistyped name from reporting success
with zero checks or running only part of the requested selection.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/255809d6f71df173a5cf5b624fafaf41d827083f">Verify OpenProject DateTime values at full precision</a>. Thanks to xet7.</summary>

OpenProject API export and List Sync compare all fractional second digits
when checking a DateTime field. Equivalent timestamps with different
timezone offsets still match.

[The write-back regression check](https://github.com/wekan/wekan/commit/88b9312bff8591eade4b6e902c308cffe0fe934d)
confirms that List Sync preserves a newer remote timestamp while still
sending an unrelated edit in the same update.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/f8d7de5a2d5369fcdd3e9801e4185f51bebeb956">Verify Jira DateTime exports at full fractional precision</a>. Thanks to xet7.</summary>

Jira export reports a saved custom DateTime field as unconfirmed if its
value differs by less than a millisecond. Equivalent timestamps with
different UTC offsets or trailing zeroes still verify successfully.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/b4f7f37c8295d7383ef4366e3368aeab69d28431">Verify Jira worklog start timestamps at full precision</a>. Thanks to xet7.</summary>

Jira worklog export reports an uncertain receipt if the returned start
timestamp is missing a time or differs by even a fraction of a
millisecond. Equivalent timestamps with different UTC offsets verify.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/5567fd48af61a4a4279e571e6755a4911c4ec167">Preserve supplied fractional precision in Jira DateTime exports</a>. Thanks to xet7.</summary>

Jira API export preserves up to nine fractional digits when a custom
DateTime value is supplied as a timestamp string. It sends the timestamp
in UTC and reports a field as unconfirmed if Jira returns a rounded value.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/9bc9ef9b455d1d727e75decec927ce7237b186e1">Use bundled libraries in the ARMHF AppImage Node probe</a>. Thanks to xet7.</summary>

The ARMHF AppImage smoke test gives its Node.js version probe access
to the bundled runtime libraries, as the WeKan launcher does.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/4280d550b269342a3b3a86fbebdd5904a8a775dc">Verify embedded v13.56 Bun recovery bundles</a>. Thanks to xet7.</summary>

Verified the embedded ZIP of each staged macOS and Linux Bun single-file
replacement against the corresponding ZIP's SHA-256. The executable
headers match ARM64 and x64, and the Linux interpreters match the glibc
and musl targets.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/4313c052e93e94b4e7c3d42871c1b4aac98cc1e1">Verify that Jira saved exported time estimates</a>. Thanks to xet7.</summary>

Jira API export reads back original and remaining estimates after issue
creation. The export receipt counts each missing or changed estimate
among the skipped fields, including when Jira silently omits a zero.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/8ca24cf31f60cbedc3bdaa3c6ef09a9e9a478cd4">Verify that Jira saved exported start and due dates</a>. Thanks to xet7.</summary>

Jira API export reads back the start and due dates it sends when
creating an issue and includes any missing or changed dates in the
export receipt.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/ae3987438bba09c6460a83e1579bb384674083a1">Verify that Jira saved exported hierarchy links</a>. Thanks to xet7.</summary>

Jira API export reads back the parent of each newly created child issue.
The receipt counts missing or changed parents as skipped, including in
Cloud hierarchies with issue types above Epic.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/f0c686d6fd90b8e50effbe699dd9750dd68fab2e">Verify that Jira saved exported issue labels</a>. Thanks to xet7.</summary>

Jira API export reads back issue labels and reports each missing or
changed label in the export receipt. Additional destination labels
and changes to label order are accepted.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/4b1c740b514c0da88e7b784f1ab517c24b143faa">Verify that Jira saved exported story points</a>. Thanks to xet7.</summary>

Jira API export reads back the destination's story points field and
reports missing or changed values in the export receipt. An explicitly
saved zero verifies successfully.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/2926a78b48cd374152297bd93e63e653119c1543">Verify that Jira saved the exported Environment field</a>. Thanks to xet7.</summary>

Jira API export reads back Environment and reports when the destination
omits or changes it. Cloud rich text and Data Center wiki markup use
their existing comparison rules.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/48daac0f25124fd8d96db790a0d63b1e4f566f48">Verify that Jira saved the exported issue description</a>. Thanks to xet7.</summary>

Jira API export reads back the new issue's description and reports
missing or changed content. The comparison covers Cloud rich text and
Data Center wiki markup, including links back to WeKan attachments.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/774373329ef23d77c0b1e1b2e841d4dd27d334ff">Verify that OpenProject saved the exported description</a>. Thanks to xet7.</summary>

OpenProject API export checks the saved work package description and
reports missing or changed text. When attachment links are rewritten,
the receipt reflects the result of the guarded description update.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/2383e3c8a04b24083b3203f289d0c77ecf609faf">Report OpenProject work package titles changed on export</a>. Thanks to xet7.</summary>

When OpenProject returns a work package subject in the creation
response, WeKan compares it with the submitted title. If the response
omits the subject but identifies the work package by its self link,
WeKan reads it back and reports a changed or unconfirmed title.

[Read-back verification](https://github.com/wekan/wekan/commit/c9b2ead90603db7cce9953c975685c55897612ee).

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/3fb58ba6c7522e9a483019e9cb798b5612b2d798">Report Jira description links that still point to WeKan</a>. Thanks to xet7.</summary>

The Jira export receipt flags a description when its attachment links
still point back to WeKan even though matching copies were uploaded.
Comments can link directly to the confirmed copies.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/47c2f0c90985b05d4e8fa318b8d4a7e9e694c632">Confirm the duration OpenProject derives from exported dates</a>. Thanks to xet7.</summary>

When WeKan exports both scheduling dates, OpenProject calculates the
work package duration. The export receipt accepts a matching calculated
duration and reports a missing or different value. For automatic
scheduling, verification uses the final schedule after relationships
have been created. The receipt also verifies start, due, and milestone
dates against that final schedule.

[Verify the final automatic schedule](https://github.com/wekan/wekan/commit/8746342db206b40f408ee40140189173b9682b07). [Verify exported dates](https://github.com/wekan/wekan/commit/105cb38cfddcaa477af61eae3f4657ca8a31034f).

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/11d89fa4b186f9f960e838b63b06d275ebbf68cf">Bound PFM dimensions before thumbnail allocation in the Caddy plugin</a>. Thanks to xet7.</summary>

PFM thumbnail decoding checks positive dimensions and the pixel limit
before multiplying the dimensions or allocating an image.

[Caddy plugin change](https://github.com/wekan/caddy-wekan-plugin/commit/73db188b48c560051e39cb8ae595cb03e2a68e05).

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/25418fd3c1f3c74ff6ca027888f34ab2ad504266">Escape quoted values in Caddy webhook messages</a>. Thanks to xet7.</summary>

Webhook messages escape quotes within substituted names and titles.
Placeholder-shaped text in a substituted value stays literal, and the
structured JSON fields still carry the original values.

[Caddy plugin change](https://github.com/wekan/caddy-wekan-plugin/commit/3625c4c47eeee4201cc275b3c6d3ebae50881ca5).

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/ec7fca22747cdb850f1d1786d8c9744b12039d4b">Keep Caddy sign-in colors under template escaping</a>. Thanks to xet7.</summary>

The sign-in template renders fixed CSS declarations and escapes each
validated color value. Invalid background settings are ignored.

[Caddy plugin change](https://github.com/wekan/caddy-wekan-plugin/commit/c46e3c2acc3107e70cef8b8ead86becacaddc48a).

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/fb1317bfcfbc233ccf451928aa65b790d7b7dc08">Verify closure of two Caddy plugin CodeQL alerts</a>. Thanks to xet7.</summary>

The December 15 GitHub CodeQL export marks alerts 178 and 179 fixed.
[Alert 178](https://github.com/wekan/caddy-wekan-plugin/security/code-scanning/178)
and [alert 179](https://github.com/wekan/caddy-wekan-plugin/security/code-scanning/179)
were removed from the verification backlog.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/6680e8fcb87cff9c60b980e156cf45934d223f7a">Verify closure of ferretdb-test Dependabot alerts 99–101</a>. Thanks to xet7.</summary>

The December 15 GitHub Dependabot export confirms that alerts 99–101
are fixed. The published Node, Bun, and Deno lockfiles no longer contain
the reported dependency.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/cf7aa67aa7142df6fae95aa50d2704703f6ebaab">Use one scoped lookup for Caddy REST card reads</a>. Thanks to xet7.</summary>

Caddy reads the card response with one board- and list-scoped query.
A card moved or deleted before that lookup now returns the usual
missing-card response.

[Caddy plugin change](https://github.com/wekan/caddy-wekan-plugin/commit/72748b91c3a245cce8fcc76928d68c4790c6b6b3).

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/4e1cf5ea63fb7ec71c087261c52cefdf377cec1e">Restore the MongoDB 3.2 fixture with a compatible driver</a>. Thanks to xet7.</summary>

The ferretdb-test fixture pins driver 3.2.7 for MongoDB 3.2. Driver
4.17.2 rejected the server's wire protocol version. Node, Bun, and Deno
all passed a live insert and read against MongoDB 3.2.22 on loopback.
The modern driver remains the choice for DNS SRV connections.

[Fixture change](https://github.com/wekan/ferretdb-test/commit/bb3c2669e689ef19e6e26de02e6d04c9655193d4).

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/7d2b93d2c59fb8022ac45b9e0f4d16c71c439c41">Resume FreeBSD ARM64 Node runtime builds across CI stages</a>. Thanks to xet7.</summary>

The Node runtime workflow now saves the FreeBSD ARM64 build before the
runner's time limit and resumes it in the staged BSD build chain. The
finished binary still has to pass the runtime checks before publication.
[Local stage handoff verification](https://github.com/wekan/wekan/commit/82036552d7adb086ade4ff695a0b827edd616b92)
covers the deadline, resume, and restored timestamps.

[Node runtime workflow change](https://github.com/wekan/node-patches/commit/96760ce17afcbb38a32707f7154d6208798f181d).

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/7fb6d4620557a2764bcbcff4b46ee5728d4f500d">Verify v13.57 FreeBSD ARM64 recovery inputs</a>. Thanks to xet7.</summary>

Verified the published v13.57 source bundle's SHA-256 and ZIP integrity,
the checksum of the exact Node.js v26.15.0 runtime, and the checksum and
architecture of FreeBSD ARM64 FerretDB v1.121.0.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/1ed13891c2d25190d809df4619629cc78fb4ab95">Use the tagged npm version when rebuilding BSD bundles</a>. Thanks to xet7.</summary>

BSD bundle recovery reads Node.js and npm versions from the release
tag. The v13.57 FreeBSD ARM64 recovery inputs now include the verified
npm 12.2.3 archive and the exact Node.js runtime.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/8a94bb524fc2980a05d925e982dbb76de6400cec">Align the Caddy FerretDB plugin with its FerretDB dependency</a>. Thanks to xet7.</summary>

The plugin uses the Go version and module dependencies required by the
current FerretDB fork. Its test workflow caches dependencies using the
nested plugin's go.sum. The CGO-disabled local test suite passed on
macOS ARM64, and both test packages cross-compiled for Linux and
Windows amd64.

[Plugin change](https://github.com/wekan/caddy-ferretdb-plugin/commit/af951342f5eaf62f128aaf4e2e661a5fc87ba41a).

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/d06d50c36cf5adb4c172e68f484f9ede0c8b3516">Preserve explicit Jira Environment clears on export</a>. Thanks to xet7.</summary>

Jira API export sends an explicit Environment clear when the destination
create field is writable and optional. The receipt reports clears that
cannot be sent or verified. A synced card retains the clear on export
when its saved source state identifies the same Environment field.

[Preserve synced clears in card export](https://github.com/wekan/wekan/commit/b1eb67657c5e1ab29a0f4cdae06bcca89863f6e0).

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/709f00afa45a1ddf6acd07445766ea6b010c7d94">Preserve explicit Jira Resolution clears on export</a>. Thanks to xet7.</summary>

Jira API export retains an explicit Resolution clear, including one
recorded in a synced card's source state. It sends a clear only to a
writable, optional create field and can also confirm a clear performed
by a workflow transition.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/4258c042a9954d97916b1d8f7f58fda88599ec00">Submit optional Jira Resolution clears during workflow transitions</a>. Thanks to xet7.</summary>

Jira List Sync and API export can send an explicit Resolution clear
during a transition when the transition screen marks the field writable
and optional. WeKan reads back the result, including clears done by
Jira's workflow rules.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/e27a9f208a70d99e62887de6b775082c02534776">Preserve explicitly unassigned Jira cards on export</a>. Thanks to xet7.</summary>

Jira API export can send an explicit unassigned value when the
destination's Assignee field is optional and writable. The receipt
reports when Jira assigns the issue anyway or the unassigned state
cannot be verified.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/333b047709dd6bf1dc817e3f2cb586322b15595b">Verify assignees and reporters saved by Jira export</a>. Thanks to xet7.</summary>

Jira API export reads back the assignee and reporter of the created
issue. The receipt reports missing or changed assignments using
account IDs on Jira Cloud and usernames on Data Center.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/cfe2c9020fdba8e16b209094ff7f239d060f002a">Check Jira due date edit permissions before List Sync writes</a>. Thanks to xet7.</summary>

Jira List Sync checks the issue's edit metadata before sending a due
date change. A hidden or read-only date, or a requested clear of a
required date, is skipped while permitted edits can still be saved.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/6f85a67ca0fb0e7de979315fe762c7b64921d6e4">Keep current Jira edits when a date changed upstream</a>. Thanks to xet7.</summary>

Jira List Sync skips a start or due date whose source value changed
before write-back. Other edits on the card can still be saved when their
source values are current.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/8173421ce1012b982d038ea94f2b9966b06d4c02">Check Jira time tracking edit metadata before List Sync writes</a>. Thanks to xet7.</summary>

Jira List Sync checks that the issue's Time Tracking field permits the
edit operation before sending original or remaining estimates. It
reports omitted estimates and still saves other permitted edits.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/4f211ed109084089fcfef934166389e5ab56cdda">Preserve Jira estimates changed upstream during List Sync</a>. Thanks to xet7.</summary>

Jira List Sync checks original and remaining estimates independently
before write-back. It reports an estimate that changed upstream or
could not be read, while saving other eligible edits.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/44a8773f52d38b37bfbef44da79edfe6c60e555d">Verify Jira custom estimate edit permissions before List Sync writes</a>. Thanks to xet7.</summary>

Jira List Sync checks that the mapped estimate is still a writable
numeric field. It only clears an optional field and reports unavailable
estimate edits while allowing other eligible edits to proceed.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/b450b31406477639cd5c4bc708260165c91bdffd">Verify minicard settings in desktop Brave</a>. Thanks to xet7.</summary>

On macOS ARM64, all three #6943 Playwright tests passed with Brave
159.1.101.63 against the local Meteor release bundle. They cover Board
Settings, saving and reloading across two board tabs, and the site-wide
Admin Panel setting. The board controls also passed in Chrome for Testing
159.0.8154.59.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/616234d7b3fde77aec88e782323876b01ea92631">Confirm Jira priority edits during List Sync</a>. Thanks to xet7.</summary>

List Sync checks the saved Jira issue after setting or clearing its
priority. If Jira returns a different value or the saved issue cannot
be verified, WeKan keeps the local edit pending and reports the failed
confirmation.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/23cbaddd1f11fbbf983e5efa420f98ba8361253c">Confirm Jira component and version changes during List Sync</a>. Thanks to xet7.</summary>

List Sync reads the saved component, fix version, and affected version
assignments after writing them. Missing or different values are reported
as unconfirmed, leaving the local label edits pending.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/f443f01c4937df7c36ef399dd90e68a5a14b6a2b">Confirm Jira label additions and removals during List Sync</a>. Thanks to xet7.</summary>

WeKan reads the saved Jira labels after an update to confirm every
requested addition and removal. Unconfirmed edits remain pending.
Unrelated Jira labels can still change while the update runs.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/c21e3c275c410793a09b436772370e758cd5f278">Preserve changed Jira story points during List Sync</a>. Thanks to xet7.</summary>

When the Jira issue's mapped story-point field has changed or is
no longer visible, List Sync skips the estimate edit and still sends
eligible edits such as a title change.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/b5209d22a2f4d84f71c9264503710818c6b9cca3">Preserve concurrent Jira description and environment edits</a>. Thanks to xet7.</summary>

Jira List Sync skips a description or Environment edit if the field
changed upstream or became unavailable. Other eligible fields can
still be saved in the same sync.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/0ed17d02ab1da2ef8ce2a78228eccda60a3cf198">Preserve concurrent Jira title and fix version edits</a>. Thanks to xet7.</summary>

Jira List Sync preserves a title or fix version assignment that changed
upstream while continuing to send other eligible field edits.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/33314911fd83c9e433abeb8816b32c0bf2100f1f">Preserve concurrent Jira assignee and reporter edits</a>. Thanks to xet7.</summary>

Jira List Sync skips a changed or unavailable assignee or reporter
field while continuing to send other eligible edits.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/8c8eaff66a047d1f1d84cc7aebe0fd0cf7685143">Preserve concurrent Jira resolution edits</a>. Thanks to xet7.</summary>

Jira List Sync skips a resolution correction when the resolution
changed upstream or became unavailable. Other eligible issue edits
can still be saved in the same sync.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/ae0d8c41edcb2928ec550ddae4d3943b413ca3d1">Stop Jira workflow write-back when the issue type changes</a>. Thanks to xet7.</summary>

If Jira changes or hides the issue type while WeKan is preparing a
type edit, List Sync reports the conflict and skips the pending edit
and any accompanying workflow transition.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/411207d2dba9423bf8cf0867416014361b86f231">Recheck OpenProject work package type before saving custom fields</a>. Thanks to xet7.</summary>

List Sync checks the work package type again after form validation.
If the type changed or disappeared, WeKan reports the conflict and
skips the pending update because the edit form may have changed.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/a24d17b03bdf5dae79b7dcac7456f81724ac14ca">Require matching OpenProject work package before write-back</a>. Thanks to xet7.</summary>

When the pre-write check returns a different work package or omits its
ID, List Sync reports the mismatch and skips the entire pending update.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/8e50d98d5fdbe0b87ced2d305ee7c37ca46608f7">Require OpenProject project confirmation before write-back</a>. Thanks to xet7.</summary>

When WeKan knows the original project, the pre-write check must
confirm it. A missing or unrecognized project reference leaves
the pending update unsent.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/327f80cc8a362009e1c9f87f6ee9668db5c37b69">Stop OpenProject write-back when the lock version changed</a>. Thanks to xet7.</summary>

If the pre-write check returns a different work package lock version,
List Sync reports the concurrent edit before sending the pending update.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/41ad9dc36c632ee9b735bd50e7cec5fc08057aac">Check OpenProject lock version in edit form previews</a>. Thanks to xet7.</summary>

When an OpenProject edit form includes a lock version, List Sync
only accepts the preview if it matches the version being edited.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/50a5503f6e241f9a1b662d633cfccf53473b944c">Validate OpenProject assignment schema previews</a>. Thanks to xet7.</summary>

When an assignment form includes a preview, List Sync checks that it
matches the work package, project, and lock version being edited before
using the form to determine writable fields or allowed assignments.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/7ae32ccb61076a40de05db4ba3b4518e1280d468">Check OpenProject scheduling preview revision during export</a>. Thanks to xet7.</summary>

When the scheduling form previews a different lock version, API export
keeps the work package it created and reports the automatic scheduling
change as skipped.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/5e525f14e561e73909b97c7695f208b37ecf6097">Detect reused OpenProject version identities from catalog links</a>. Thanks to xet7.</summary>

API export checks new version responses against the version links already
in the destination catalog. A response that reuses an existing identity
is reported as unconfirmed even if the catalog omitted the numeric ID.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/7e031e837b23e6df076b10856a5044bcf231795f">Validate the first OpenProject version catalog response</a>. Thanks to xet7.</summary>

WeKan checks version identities in the initial catalog response as
well as the paginated results. An inconsistent ID or resource type
leaves version assignments unconfirmed.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/49dc7d84a809ce53f0a1253fb0816642f525bce1">Check Jira project before direct List Sync writes</a>. Thanks to xet7.</summary>

List Sync asks Jira for the current project before applying a direct
issue edit. If Jira reports a different or invalid project, WeKan leaves
the edit unsent.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/bd9a49c1eaa8e0ff6ecb707e915184307aee6838">Save GitHub check annotations when job logs are unavailable</a>. Thanks to xet7.</summary>

When GitHub cannot supply a failed or cancelled job log, the security
report downloader saves available check annotations alongside the log
error. The summary still identifies the log as unavailable.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/4aa189fdbb930700b7620b70739229ed9bfc9e38">Verify the hosted Caddy FerretDB plugin test matrix</a>. Thanks to xet7.</summary>

The [updated test matrix](https://github.com/wekan/caddy-ferretdb-plugin/actions/runs/49440815506)
passed Go vet and tests on Linux, macOS, and Windows at Caddy FerretDB
plugin commit `2cfa9220db`, which includes the module and cache path fix
and the S2 geometry dependency.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/d471f105233f5c4036486fd45652bcff1b6ebf7a">Fix Windows filenames in the Caddy Excel thumbnail test</a>. Thanks to xet7.</summary>

The [Caddy WeKan fixture](https://github.com/wekan/caddy-wekan-plugin/commit/1535cec07a91a921d96ed8bd9952d4d0f738cdc1)
uses decimal attachment IDs so Windows accepts every thumbnail filename.
The previous hosted matrix passed on Linux and macOS. The corrected test
passed on macOS ARM64 and cross-compiled for Windows amd64.

</details>

Thanks to above GitHub users for their contributions.

This release updates Docker Compose:

<details>
<summary><a href="https://github.com/wekan/wekan/commit/2d22673f3789ef6374b2a4704947dba820ecfbf1">Document the Amazon DocumentDB proxy in Docker Compose</a>. Thanks to xet7.</summary>

The commented example shows the FerretDB proxy, the AWS CA bundle mount,
and the WeKan connection settings for an existing cluster.

</details>


<details>
<summary><a href="https://github.com/wekan/wekan/commit/a79e2eb5bb6db803a2fb7250d54dadef4d7457d0">List Amazon DocumentDB as a FerretDB proxy option</a>. Thanks to xet7.</summary>

The database guide links to the deployment steps and documents the
verification status separately from the live database test matrix.

</details>


<details>
<summary><a href="https://github.com/wekan/wekan/commit/e60bcc1037e38a57d62cfc9f26a1e9a2298ef585">Document Azure Cosmos DB for MongoDB in Compose</a>. Thanks to xet7.</summary>

The commented example connects directly over TLS and uses polling for
Meteor reactivity. The database guide links to the setup and records
the verification status.

</details>

# v13.57 2026-12-14 WeKan ® release

**In short:** The Jira Cloud description check verifies block link cards
inside expandable sections while checking that existing media and managed
links survive the same edit. The v13.55 hosted builds also confirmed the
AppImage and LoongArch build fixes. WeKan ZIP imports now recover uniquely
named attachments from older exports. Jira imports reconnect attachments
whose names use different Unicode forms, and Board Sync supports Tasks.org
CalDAV collections. OpenProject imports preserve work package cost totals
and meeting agenda records. Node and Bun release bundles receive the
MongoDB driver, WebSocket driver, and CSS parser security updates.

This release improves List Sync previews and tests:

- [Resolve OpenProject custom principal choices under URL prefixes](https://github.com/wekan/wekan/commit/3ccd53b4a8521d52ac63189f71ef01b15dc04102).
  API export can read prefixed destination principal links and catalogs,
  resolve untitled choices, and confirm the saved assignment. Duplicate
  names and unreadable candidates still prevent an ambiguous assignment.
  Thanks to xet7.

- [Import OpenProject custom version and list options under URL prefixes](https://github.com/wekan/wekan/commit/cc07d4d55e0927383fdec820978aea820cb68df1).
  API import and List Sync resolve inline options, workspace version
  catalogs, and individual option links while retaining the selected IDs.
  Thanks to xet7.

- [Preserve prefixed OpenProject hierarchy choices in import and Sync](https://github.com/wekan/wekan/commit/1bffd9a3000eb232389df6cc9af3a88c29790d14).
  Import keeps hierarchy item IDs, parents, and exact weights when the
  server uses a URL prefix. List Sync verifies assignments and optional
  clears through the edit form and the saved work package.
  Thanks to xet7.

- [Preserve OpenProject custom choice export under URL prefixes](https://github.com/wekan/wekan/commit/e2d817aa2edff947ad87e0a5ad9dc4fe71aaf7e7).
  Export reads prefixed destination choice links and verifies the saved
  choices. Hierarchy options with identical leaf labels still require a
  unique matching branch.
  Thanks to xet7.

- [Resolve OpenProject workflow choices under URL prefixes](https://github.com/wekan/wekan/commit/c46b5034b63236112768f576b69c5aa07de4d52b).
  API export and List Sync resolve status, priority, and type through the
  destination's form and catalogs. Prefixed form responses can confirm
  completion and workflow transitions.
  Thanks to xet7.

- [Resolve OpenProject budget choices under URL prefixes](https://github.com/wekan/wekan/commit/bcfcbc33805943f75836d71a163db9705c8187f0).
  Export and List Sync use the destination form's allowed budgets and
  confirm the saved assignment when the server uses a URL prefix.
  Thanks to xet7.

- [Support OpenProject category catalogs under URL prefixes](https://github.com/wekan/wekan/commit/e849023eb9742bb217cfe42664efd27b443a9d8b).
  API export and List Sync use the destination workspace's allowed categories.
  Chromium confirmed that adding and removing category labels preserves
  categories changed upstream.
  Thanks to xet7.

- [Confirm OpenProject version exports under URL prefixes](https://github.com/wekan/wekan/commit/640ec163fb599e163f436c3f75cc42ee2b18fbb2).
  Chromium verified that a card export can read a paginated destination
  catalog and confirm two target versions and one observed version when
  the server uses a URL prefix.
  [Create and finalize new releases under the same prefix](https://github.com/wekan/wekan/commit/4e6458afaa26d1b4593174c0ea26588cab4ed122).
  Chromium verified that the export assigns the release before locking it.
  [Confirm List Sync version write-back under the same prefix](https://github.com/wekan/wekan/commit/dc242641286ba9ba251df69a6fd7f2b325e91c37).
  Chromium verified that a card can update and clear observed versions,
  and that Sync preserves assignments changed upstream.
  Thanks to xet7.

- Preserve OpenProject work-package source paths in API import, List Sync,
  and JSON export when the server uses a URL prefix. Selecting path fields
  keeps source references without requesting the linked collections.
  Chromium verified that a prefixed watcher path is saved on the card.
  [Work-package paths](https://github.com/wekan/wekan/commit/7189389b6a569df82e9257f989a7cf0138f236f0).
  [Resolve prefixed resource links and completion](https://github.com/wekan/wekan/commit/0376dacff047918934fee07e95de3c17e14858ff),
  including status and type titles. Chromium checked the work-package
  and schema references.
  [Preserve prefixed link collections](https://github.com/wekan/wekan/commit/ae9cd766b0728fbeb8983a6ddeb03773a5f396ea),
  including versions, labels, categories, and hierarchy. Import and JSON
  export kept separate IDs for versions with the same name. Chromium
  verified observed versions, labels, and hierarchy links. Thanks to xet7.

- Sync OpenProject assignees, responsible users, and watchers when the
  source server uses a URL prefix. Chromium verified that Sync preserves
  local watchers and keeps existing mappings when source data is unavailable.
  [Implementation](https://github.com/wekan/wekan/commit/3935b9e0e622f071dcb488f7f3f866143fac3660).
  Thanks to xet7.

- Preserve author, project, and revision references when importing or
  syncing repository revisions from OpenProject servers with a URL prefix.
  Chromium verified that OpenProject JSON export keeps the references and
  the prefixed path to the repository view.
  [Implementation](https://github.com/wekan/wekan/commit/4e408fe2a869868b3e9f129f6b9d2d35ba00efe0).
  Thanks to xet7.

- Preserve external file-link metadata in API import, List Sync, and
  OpenProject JSON export when OpenProject uses a URL prefix. Chromium
  verified that Sync keeps saved links when access is denied and clears
  them after a complete empty response.
  [Implementation](https://github.com/wekan/wekan/commit/bc567c305caf9fec8d868c8b084aaaaf9030589d).
  Thanks to xet7.

- Verify recovery when an OpenProject calculated field returns an error.
  The optional live check reads the same work package before and after the
  correction. Chromium verified that a calculated zero clears the saved
  error on the existing card and keeps unrelated custom-field records.
  [Implementation](https://github.com/wekan/wekan/commit/2a319e9a9a96a8a62310df5f2a335855b2a0797d).
  Thanks to xet7.

- Queue overlapping development builds and test runs in the same checkout.
  The runner keeps the shared bundle and dependencies available until the
  active test run finishes. Two Chromium runs started together on macOS
  built and passed in order.
  [Implementation](https://github.com/wekan/wekan/commit/7f4df314089785bacdafd9f3f610209bfbb319a7).
  Thanks to xet7.

- Preserve OpenProject work package meeting agenda items and outcomes in
  import, List Sync, and JSON export. Chromium verified that a denied
  read keeps the saved items and a complete empty report clears them.
  [Implementation](https://github.com/wekan/wekan/commit/4c261b8538f7d517dc1d017428561e2a470ca51f).
  Thanks to xet7.

- Preserve OpenProject overall, labor, and unit costs in import, List Sync,
  and JSON export. WeKan keeps the source currency formatting. Chromium
  verified that Sync accepts a reported zero and keeps totals when later
  reads omit them.
  [Implementation](https://github.com/wekan/wekan/commit/029c1a52894687e4d9b7abbd427b7b7d8249ead6).
  Thanks to xet7.

- Report CalDAV recurrence exceptions during task import. A series with
  excluded, additional, or rescheduled occurrences keeps its UID on one
  card and is flagged in the import report. Chromium verified that a series
  with an excluded occurrence has no automatic card recurrence.
  [Implementation](https://github.com/wekan/wekan/commit/4daef103f8b9c8f4844b5e4897e5cdc641300c69).
  Thanks to xet7.

- Calculate CalDAV due dates when a task provides a start and duration.
  Calendar days follow the task's time zone, and hours use elapsed time.
  Radicale verified both cases across a daylight-saving transition.
  Chromium confirmed that Sync updates the existing card, keeps its due
  date when a duration is invalid, and clears the due date when the source
  removes it.
  [Implementation](https://github.com/wekan/wekan/commit/21bd60e1327a24bfb98be8d21de5edcbb28ab2fd).
  Thanks to xet7.

- Set up Tasks.org CalDAV from Board Settings → Sync. Select the collection
  for a WeKan list and save its credentials. Chromium verified authenticated
  lookup, saving and syncing with a password that contains leading and
  trailing spaces.
  [Implementation](https://github.com/wekan/wekan/commit/4128c6000022a643dee8e896fd21538ba76e20f1).
  Thanks to xet7.

- Export cards to Tasks.org CalDAV collections. WeKan creates tasks with
  stable UIDs, preserves selected dates and parent links, and reports a
  conflict if a destination object already exists. Chromium verified a
  single synced-card export. Radicale confirmed the created task contents
  and refused the retry without overwriting them.
  [Implementation](https://github.com/wekan/wekan/commit/24224f6e621375cc5db7735af8b0e5b086e71495).
  Thanks to xet7.

- Import Tasks.org CalDAV collections and sync them into WeKan lists. Task
  UIDs keep the same cards when titles change. Sync reads dates, completion
  and parent links and keeps cards when later reports omit their tasks.
  Dates with a named IANA time zone keep the correct instant through
  daylight-saving changes. Verified in Chromium and against local Radicale.
  [Implementation](https://github.com/wekan/wekan/commit/ed1374119f6ac43c8f8f0dc68aae3cc4fda5880c).
  Thanks to xet7.

- Import OpenProject cost summaries and keep them current with List Sync.
  WeKan preserves the spent units and supplied unit names for each cost
  type and keeps the saved summary when the report is denied or incomplete.
  Chromium verified that WeKan exports the saved units and clears them after
  a complete empty read. Cost reports also work when OpenProject runs under
  a URL prefix.
  [Implementation](https://github.com/wekan/wekan/commit/cc92ff7b8834246061ce55cf12eeaa1f5e034556).
  Thanks to xet7.

- Preserve an OpenProject work package’s cost-summary reference in import,
  List Sync and JSON export. The source path is kept only when it belongs
  to that work package. All 83 references returned in a public OpenProject
  API sample survived export and reimport unchanged.
  [Implementation](https://github.com/wekan/wekan/commit/6ef36824c86c923c60280a8a774510e3c68699b1).
  Thanks to xet7.

- Match canonically equivalent Unicode attachment names in Jira imports.
  Named links and inline images resolve to the copied file even when Jira's
  wiki text and attachment list use different Unicode forms. If more than
  one attachment matches, the name stays unresolved even when a download
  fails. Chromium confirmed both board and scoped comment imports. The
  original description in [JRASERVER-29757](https://jira.atlassian.com/browse/JRASERVER-29757)
  verified both link forms against the public attachment inventory.
  [Implementation](https://github.com/wekan/wekan/commit/c2813c195655a3b467683743c5481fe7bac1f984).
  Thanks to xet7.

- Verify that a skipped Jira Data Center attachment download leaves a
  duplicate filename unresolved in an imported comment. Chromium used an
  original comment from [JRACLOUD-3156](https://jira.atlassian.com/browse/JRACLOUD-3156)
  and confirmed that the other file was still copied byte-for-byte.
  Thanks to xet7.

- Verify exact Jira Data Center attachment links and clickable table
  thumbnails in a running WeKan board. Chromium imported three public
  files from [JRACLOUD-3156](https://jira.atlassian.com/browse/JRACLOUD-3156)
  and checked their bytes. A locally prepared comment linked to the right
  copy by both absolute URL and site-relative path, retained both thumbnail
  destinations, and left the duplicate filename unresolved. Thanks to xet7.

- Verify copying a public Jira Data Center comment image into a running
  WeKan board. Chromium confirmed that the saved comment pointed to the
  copied file and WeKan served exactly the bytes from
  [JRASERVER-1391](https://jira.atlassian.com/browse/JRASERVER-1391).
  Thanks to xet7.

- Verify Jira Data Center comment attachment mapping with live issue data.
  Ten inline images and two named file references resolved to their
  corresponding local links. A duplicate filename stayed unresolved.
  [Named files and images](https://jira.atlassian.com/browse/JRASERVER-1391)
  and [duplicate filename](https://jira.atlassian.com/browse/JRACLOUD-3156).
  Thanks to xet7.

- Copy public Jira attachments during List Sync. WeKan requests the
  bytes without credentials, refuses redirects, and checks the file size
  before storing a copy. Existing copies stay available when later
  source reads lose visibility. Chromium verified that a second sync of
  [HTTP-1](https://jira.atlassian.com/browse/HTTP-1) keeps a single copy.
  [Implementation](https://github.com/wekan/wekan/commit/06e842c085).
  Thanks to xet7.

- Verify OpenProject target and observed version references with a
  [live work package](https://community.openproject.org/work_packages/83606).
  Import, JSON export, and List Sync retained both collections. WeKan's
  catalog reader returned the same 365 version IDs from the project and
  workspace endpoints. Thanks to xet7.

- Remove stale OpenProject object values from List Sync when the API
  explicitly returns a number, checkbox, plain or formatted text, or a
  list of scalar values for the same custom field, even when the response
  also contains a saved copy of the object. Sync keeps saved objects for
  unrelated fields even when the response contains newer objects elsewhere.
  Thanks to xet7.

- Preserve Jira worklog durations to the second when importing time
  entries. Short entries no longer accumulate rounding differences or
  create an extra undated entry when the worklogs already account for
  the reported total. Thanks to xet7.

- Preserve indentation on Jira Data Center code macros and keep lists
  adjacent to their preceding prose. A read-only edit check preserved the
  full description of [JRASERVER-71341](https://jira.atlassian.com/browse/JRASERVER-71341),
  including its image, lists, and literal blocks. Thanks to xet7.

- Preserve whitespace on Jira Data Center wiki prose lines and keep
  indented prose adjacent to literal blocks. A read-only edit check
  preserved an image and a multiline log from
  [JRASERVER-71341](https://jira.atlassian.com/browse/JRASERVER-71341).
  Thanks to xet7.

- Preserve indentation at the start and end of multiline Jira Data Center
  wiki panels. A read-only edit check on
  [JRASERVER-61600](https://jira.atlassian.com/browse/JRASERVER-61600)
  preserved its colored panel and thumbnail markup. Thanks to xet7.

- Preserve Jira Data Center wiki headings next to non-breaking spaces.
  A read-only edit check on
  [JRASERVER-76209](https://jira.atlassian.com/browse/JRASERVER-76209)
  retained the original headings, lists, and image markup. Thanks to xet7.

- Preserve spaces around standalone Jira Data Center thumbnails during
  description edits. Read-only checks kept the original wiki text while
  appending a paragraph to
  [JRASERVER-71514](https://jira.atlassian.com/browse/JRASERVER-71514) and
  [JRASERVER-74412](https://jira.atlassian.com/browse/JRASERVER-74412).
  Thanks to xet7.

- Preserve Jira Data Center wiki list spacing during description edits.
  A read-only check on [JRASERVER-76205](https://jira.atlassian.com/browse/JRASERVER-76205)
  kept the original lists, file references, and thumbnails with spaces in
  their filenames while preparing an appended paragraph. Thanks to xet7.

- Preserve original line endings inside unchanged Jira Cloud code blocks
  when editing the surrounding description. Verified both code blocks in
  [FRGE-450](https://ecosystem.atlassian.net/browse/FRGE-450). Thanks to xet7.

- Verify that local Jira Cloud description edits retain uploaded media,
  inline link cards, and other rich content from live issues.
  Checks covered [media in list items](https://ecosystem.atlassian.net/browse/FRGE-450),
  [mentions beside uploaded media](https://ecosystem.atlassian.net/browse/FRGE-2118),
  and [an inline card inside a panel](https://ecosystem.atlassian.net/browse/FRGE-1366).
  Thanks to xet7.

- Verify anonymous Jira Cloud access to public attachments. One-byte
  requests returned HTTP 206 with a Content-Range matching the reported
  file size for four public issues, including
  [AMPS-1616](https://ecosystem.atlassian.net/browse/AMPS-1616).
  Thanks to xet7.

- Preserve Helm release archives that GitHub Pages serves before their
  index entries appear. Release recovery now requires both the index
  entry and the public archive to be missing before treating a chart as
  absent from Pages. Thanks to xet7.

- Verify OpenProject relation records with a live work package pair.
  Import, JSON export, and List Sync retain the original direction and the
  Includes and Part of relation types in the source relation field.
  WeKan also shows the link as a related card.
  [OpenProject relation](https://community.openproject.org/api/v3/relations/71842).
  Thanks to xet7.

- Verify that Jira imports continue when project role details require
  sign-in. A public [Cloud project](https://ecosystem.atlassian.net/browse/ABD)
  supplied issues and project metadata. A public
  [Data Center project](https://jira.atlassian.com/browse/SER) also supplied
  seven role names. JSON export retained the metadata available on both
  projects. Thanks to xet7.

- Sum OpenProject worklog durations before rounding imported card time.
  This keeps rounding differences from accumulating across time entries.
  Thanks to xet7.

- Verify Jira Cloud import when administrative scheme reads require sign-in.
  WeKan imported two issues and five issue types from a
  [company-managed Jira project](https://ecosystem.atlassian.net/browse/ABD)
  even though both scheme endpoints returned HTTP 401. JSON export
  preserved the available metadata. Thanks to xet7.

- Preserve the OpenProject relation candidate path in import, card custom
  fields, JSON export, and List Sync. Verified with a
  [live OpenProject work package](https://community.openproject.org/work_packages/15339).
  Thanks to xet7.

- Use the assigned priority scheme to identify the default priority in
  Jira Data Center imports. If the scheme does not identify a default among
  its options, WeKan leaves the default unset. Thanks to xet7.

- Continue Jira import when the optional Agile catalog requires sign-in.
  WeKan marks sprint catalog data as unavailable and can still import
  visible issues and project metadata. Live checks verified that selected
  custom avatars survived import and Jira JSON export for
  [Jira Cloud](https://ecosystem.atlassian.net/browse/ABD) and
  [Jira Data Center](https://jira.atlassian.com/browse/SER). Thanks to xet7.

- Verify Jira assignee List Sync mapping against live [Cloud](https://ecosystem.atlassian.net/browse/AMPS-536)
  and [Data Center](https://jira.atlassian.com/browse/JRASERVER-9) issue data.
  Cloud used account IDs when the API withheld email addresses. Data Center
  used usernames. Both mapped unassigned issues to an empty field.
  Thanks to xet7.

- Verify Jira Cloud status category timestamps against [a live issue's history](https://ecosystem.atlassian.net/browse/AMPS-536).
  Import and List Sync preserved the timestamp of the move from New to
  Resolved. Jira kept that timestamp through four later transitions within
  the Done category. Thanks to xet7.

- Verify Jira Cloud time tracking against [an issue with logged subtask work](https://ecosystem.atlassian.net/browse/AMPS-536).
  Import and List Sync mapping preserved Jira's estimates, time spent, and
  progress across the parent and all 12 subtasks. Two worklog entries
  totaled 15 hours, matching the parent's aggregate time spent. Thanks to xet7.

- Verify missing Jira Cloud durations against [a live issue](https://ecosystem.atlassian.net/browse/FRGE-1000).
  Import kept the unreported estimates and spent time empty. The List Sync
  planner kept an existing card's values when a second API read omitted
  the time fields. Thanks to xet7.

- Verify Jira Data Center time tracking against [an issue with logged subtask work](https://jira.atlassian.com/browse/JSWCLOUD-521).
  Import and List Sync mapping preserved the source estimates, work totals,
  and progress. The two subtasks’ worklogs totaled 12 hours, matching the
  parent’s aggregate while its own time stayed empty. Thanks to xet7.

- Verify REST v2 import against [Atlassian’s public Jira Data Center instance](https://jira.atlassian.com/rest/api/2/serverInfo).
  On December 14, WeKan fetched both issues in the HTTP project from Jira
  10.3.29. The parser also preserved the keys and descriptions of five
  OAuth 2.0 issues and all 26 comments returned for them.
  Legacy REST v2 checks fetched all five issues in XWiki’s Back To Top project
  on [Jira 9.3.0](https://jira.xwiki.org/rest/api/2/serverInfo) and parsed five
  MariaDB issues with all 70 returned comments on
  [Jira 8.20.16](https://jira.mariadb.org/rest/api/2/serverInfo). Thanks to xet7.

- [Preserve legacy OpenProject GitHub pull-request records](https://github.com/wekan/wekan/commit/f02f311d8a1aa5bdb66d62db215a3ae25584099a).
  OpenProject import, JSON export, and List Sync retain pull requests
  from the older GitHub integration in the repository merge-request field,
  including draft and merge state, the merge author, counts, labels with
  their colors, and check-run results and summaries.
  Sync coverage reports these records under the merge-request field. A live
  OpenProject 18 test verified a populated pull request, its linked check
  run, and the WeKan JSON round trip. Thanks to xet7.

- [Reserve all mapped Sync origins before moving cards](https://github.com/wekan/wekan/commit/eff9f4a3a356b06057f78c0cc63247bb4c250f4a).
  When another run is using any origin list, Sync leaves every card in the
  batch in its original list and reports that Sync is busy. Thanks to xet7.

- [Use consistent workspace links for OpenProject saved queries](https://github.com/wekan/wekan/commit/a1417eaddd3da59e58f5474a54a34a10bf0baac4).
  Board Settings and List Sync verify query ownership using links from the
  configured OpenProject instance, including URL prefixes. Thanks to xet7.

- [Preserve OpenProject program and portfolio source paths](https://github.com/wekan/wekan/commit/ce2559edd19334d4425496ef42c844331435b3f4).
  Import, JSON export, and List Sync retain these work package references
  in the source workspace field. Import and Sync also look up missing
  workspace names when the API confirms the linked resource. Thanks to xet7.

- [Block scoped Sync while list recovery is pending](https://github.com/wekan/wekan/commit/b40e20fd1aaefa2bf70d37f39f242e96beac1aa3).
  Card and swimlane previews and runs now report the pending list operation
  before contacting the source. Thanks to xet7.

- [Preserve Jira Cloud list items that start with nested lists](https://github.com/wekan/wekan/commit/392d99bc9bb4aa7622b95e2e03379304c9ddf921).
  Editing description text keeps nested lists and their numbering in place,
  including in table cells. Chromium verified that imported cards render
  the nested list with the original start number. Thanks to xet7.

- [Preserve external images in Jira Cloud media groups](https://github.com/wekan/wekan/commit/013911ea20eb50ce0f49bc4c24d30469aeef4b4b).
  Editing nearby description text keeps external images and existing files
  together in their original group. Thanks to xet7.

- [Verify Azure DevOps scoped live field reads](https://github.com/wekan/wekan/commit/10e0bf142734aae666d7980bb3c7f7aeec572755).
  The checker compares dates, tags and completion, and can require two
  populated mappings with the same state name. Thanks to xet7.

- [Check undated completion in TickTick live reads](https://github.com/wekan/wekan/commit/4838069f3224c8ccd7273732d06869cf5d05424f).
  Verify that a selected completed task produces an undated card from
  both project and mapped column reads. Thanks to xet7.

- [Verify attachment inventories in the Fizzy live check](https://github.com/wekan/wekan/commit/0d9131a934e642a6ca32a4fc37049e5cdee7fb5c).
  The checker compares the selected card’s attachments in the board and
  mapped column API reads. Thanks to xet7.

- [Check all mapped Sync origins before moving cards](https://github.com/wekan/wekan/commit/de9d83527386acf32ccbf15f3f026f6d391e990f).
  Preview and Sync report a pending operation on any affected list before
  moving cards from the batch. Thanks to xet7.

- [Check all mapped Sync destinations before moving cards](https://github.com/wekan/wekan/commit/d823a1f3b0af623b8578652842ff90c6537efa6b).
  When an incoming card needs an unavailable swimlane, Sync reports the
  problem before moving any cards in the batch. Thanks to xet7.

- [Validate mapped Sync preview destination swimlanes](https://github.com/wekan/wekan/commit/6d216934c4836bd60cfa9b97d829b7f7b0753e68).
  Preview and Sync both reject moves into an archived swimlane and keep the
  existing card in its current list. Thanks to xet7.

- [Preview field changes on cards moving between mapped lists](https://github.com/wekan/wekan/commit/f2e09ac91476f29441f8af29cef69a64fec70b24).
  A single preview row shows the move and the incoming field changes, while
  the card stays in place until Sync is applied. Thanks to xet7.

- [Use shared source validation in standalone List Sync tests](https://github.com/wekan/wekan/commit/918b6dc39b9fcee16eaf3e4746687cca012f162e).
  Response validation and board setup tests load the same source identity
  rules as the running app. Thanks to xet7.

- [Restore the Google Tasks and Zenkit parent Sync tests](https://github.com/wekan/wekan/commit/3fca0aa35ad9ac07397ab7511e5c620ba28c1ab9).
  Both tests now use the same mapped-list identity check as the running app.
- [Verify durable List Sync routing through the shared project lease](https://github.com/wekan/wekan/commit/2c9169446ba80751ace925bbc63dff82b2fa09c1).
  The test checks that both manual and scheduled runs use the lease before
  reconciling a list. Thanks to xet7.
- [Classify the checklist source key in the card email audit](https://github.com/wekan/wekan/commit/28ad1d9cab6952d510ed3027fbd09e4fdfe61da0).
  The inventory records that card emails omit this internal Sync field.
  Thanks to xet7.

This release improves API import and verification:

- [Preserve Jira Cloud external media during description edits](https://github.com/wekan/wekan/commit/6855b3acb00072eece3fad2655cbb87eff725207).
  Sync retains the original media block and its formatting in descriptions,
  expandable sections, and table cells. The read-only Jira check verifies
  the original media positions. Thanks to xet7.

- Verified target and observed version export against OpenProject 18.0.2.
  The live workspace saved and returned both version assignments. Its
  version catalog returned all results despite a reduced API page limit.
  The automated export test covers paginated catalogs. Thanks to xet7.

- [Include the default OpenProject type when exporting custom fields](https://github.com/wekan/wekan/commit/463581d9efcc8dc325fe1d0c21fb9fd3b8ca21bb).
  OpenProject 18.0.2 saved single- and multi-user custom fields using a
  reviewer from the third page of the allowed principals. Thanks to xet7.

- [Reuse verified OpenProject label IDs in API export](https://github.com/wekan/wekan/commit/804e04873ad7079d37d667a0e2292396cbd34936).
  Same-instance export preserves same-name assignments whose saved IDs
  the destination workspace and create form confirm. Chromium verified the
  same-name fixture. A live OpenProject 18.0.2 workspace confirmed import
  and re-export of an existing label by its saved ID. Thanks to xet7.

- [Use synced OpenProject label IDs for write-back](https://github.com/wekan/wekan/commit/45082baae1d4bcb5224cbd219e1979e9b1c040e2).
  List Sync can edit labels when multiple assignments share a name and
  their source IDs match the saved mapping. Thanks to xet7.

- [Keep OpenProject reference baselines in the card schema](https://github.com/wekan/wekan/commit/c1674a5db7b7085ff40b0271bffa141a3b60e479).
  List Sync saves source references and their field mappings for later
  comparisons. This covers versions, categories, project metadata, and
  work package links. Thanks to xet7.

- [Preserve OpenProject source label references](https://github.com/wekan/wekan/commit/289098dd9b334f4028df24bb7267445a60cbbfdf).
  Import, JSON export, and List Sync retain source label paths and titles
  independently of editable WeKan card labels. The board JSON round trip
  was verified in Chromium. Thanks to xet7.

- [Preserve OpenProject author and reporter references](https://github.com/wekan/wekan/commit/b467abcba03f6c54b023a4b6e94956321a12e6f9).
  Import and List Sync retain the original user paths as read-only metadata.
  OpenProject JSON export includes them when People is selected.
  Thanks to xet7.

- [Preserve OpenProject calculated custom field errors](https://github.com/wekan/wekan/commit/155b809f7e958390902ee32fed1088fc55e42846).
  Import, JSON export, and List Sync preserve source error codes and
  messages. Sync clears a saved error when the same field reports a numeric
  result without errors. Thanks to xet7.

- [Check paginated KanbanFlow column mappings](https://github.com/wekan/wekan/commit/ad3ff79c8fee74f325762f5a9363c9a8ac622ca4).
  The read-only check compares task IDs and swimlanes across the mapped
  destination and whole-board reads. Thanks to xet7.

- [Preserve embedded Jira Cloud links inside expandable sections](https://github.com/wekan/wekan/commit/3c8bcbe84d67634c996a7d011b7ea9262724e908).
  Description edits keep the original embedded link and its layout beside
  existing media. The read-only check verifies its original position.
  Thanks to xet7.

- [Recover attachments from older WeKan ZIP exports](https://github.com/wekan/wekan/commit/6047a8d2e4f059f8111e5f0391eb8976a72cae80).
  Imports match complete attachment IDs, including IDs with dashes, and recover
  uniquely named files from older archives. Ambiguous files are skipped.
  Thanks to AhmedLukman and xet7.

- [Move Jira and OpenProject cards between mapped statuses](https://github.com/wekan/wekan/commit/0090abfbcf4b5537a820d1ecd69230d7b94c1c03).
  The destination status moves the same card and keeps its local data.
  Missing cards stay in their current list while the destination is
  unconfirmed. Saved queries keep separate cards. Verified against OpenProject
  18.0.2 with a real status change and a restricted project credential.
  Thanks to xet7.

- [Preserve omitted OpenProject custom field objects during Sync](https://github.com/wekan/wekan/commit/4e5f22541728b63c16aa3a444ee7401e928fcdbd).
  Sync updates objects by field ID and clears a saved object when the source
  explicitly returns null or an empty collection.
  [Preserve OpenProject plugin objects that contain raw values](https://github.com/wekan/wekan/commit/a1d78c393f2bd93ea554ccdde74e579c292035b8)
  keeps their metadata intact across import, JSON export and Sync.
  [The read-only OpenProject check](https://github.com/wekan/wekan/commit/26731fa84c6580ad20b194bec5cac3a273995b06)
  verifies the round-trip, Sync plan and coverage report with workspace data.
  Thanks to xet7.
- [Register Microsoft Lists API in the import coverage checks](https://github.com/wekan/wekan/commit/2f6e7a0a414d0d9c154a865e08f0b28c1db440fe).
  The import-source and documentation checks now include the API option.
  [Board Settings → Sync offers Microsoft Lists](https://github.com/wekan/wekan/commit/496e55c0d88513c3499b8bdc63c9be48b920c531).
  [The full-app test](https://github.com/wekan/wekan/commit/0648f0c57b6a3e5fa33e39319f10879d2ddd48e9)
  saves a board mapping and uses it to update the imported card.
  Thanks to xet7.

- [Import and sync Microsoft Lists through Microsoft Graph](https://github.com/wekan/wekan/commit/c6e9d15cf03d24d69c537ba8558cba7ce3156f9d).
  Choose a SharePoint list in API import or List Sync. Sync matches cards by
  item ID and refreshes titles, plain-text descriptions and dates while
  retaining cards the credential can no longer read.
  [Export cards directly to a Microsoft List](https://github.com/wekan/wekan/commit/1888f58d0518174712cf7bca82daef71139c948c)
  sends titles, plain-text descriptions and dates into writable columns.
  The result reports created item IDs and skipped fields.
  [Export tests](https://github.com/wekan/wekan/commit/e750655cc8ca14c1b49617ec8aef3206013963d1)
  verify the selected card and destination in Chromium and confirm that
  losing board access stops the next item from being created.
  [Write back Microsoft Lists edits with item ETags](https://github.com/wekan/wekan/commit/fd90365898941c72e9bfa7b5188523cfb120fa8c)
  sends selected title, plain-text description and date changes after
  checking the saved baseline. Graph rejects a stale item ETag.
  [The provider check](https://github.com/wekan/wekan/commit/694f0b304142b73d717a6d7c4362d8bd226136ff)
  includes Microsoft Lists alongside the other write-back services.
  [The full-app test](https://github.com/wekan/wekan/commit/aa506e68fb94178b079256ec4eb09c6e5272b595)
  imports a card, renames it and clears its due date through Sync, then
  confirms it stays on the board after it disappears from the source read.
  Thanks to xet7.

- [Map Microsoft Lists choice values to WeKan lists](https://github.com/wekan/wekan/commit/bc263bd85f93e0de0be76ff07bcd2699317bfec0).
  Board Sync can map dropdown and radio button choices separately. A remote
  choice change moves the existing card between lists and keeps local data.
  [Validate item IDs before filtering choices](https://github.com/wekan/wekan/commit/0e6974aec5ccbeeb093e8c885576b687b7127672)
  rejects repeated IDs across Graph pages before they can affect Sync.
  [Show the SharePoint site field in Board Sync](https://github.com/wekan/wekan/commit/ef725d744fdff8678e0bbad6503a9da712d379c5)
  enables choice lookup and mapping from the board settings.
  [The read-only choice check](https://github.com/wekan/wekan/commit/250076d893d280b692e92d38376c7acd806c296e)
  compares scoped item IDs with the full-list read, including case-sensitive
  choices and an explicitly empty value.
  Thanks to xet7.

- [Move Zenkit cards between mapped categories](https://github.com/wekan/wekan/commit/797a0479b5c2178d2c3d5bfec8d2d9ab896db401).
  A change to a single mapped category or a mapped empty value keeps the
  existing card and its local data. Mappings for other fields stay separate.
  Thanks to xet7.

- [Move Focalboard cards between mapped property options](https://github.com/wekan/wekan/commit/8ae34c478073bbd5355bd40b00a7e35ded372cab).
  A change to a single mapped option or a mapped empty value keeps the
  existing card and its checklist items. Verified both moves on standalone
  Focalboard 7.11.3, including checklist completion and retention of a local
  checklist edit. Thanks to xet7.

- [Move Redmine cards between mapped issue statuses](https://github.com/wekan/wekan/commit/76d21f6a00e230f68783c64c855af0760d2a2a61).
  The destination sync keeps the card, its local data, and its links to
  parent and dependency cards in the same project. Verified on Redmine 7.0.4
  by closing and reopening an issue and testing a restricted project read.
  Thanks to xet7.

- [Move Taiga cards between mapped work-item statuses](https://github.com/wekan/wekan/commit/07260d43e7bc3aa52109458d17b4fee7f3455af6).
  The destination sync keeps the card, copied attachments, and links to
  the epic or user story. Both Taiga server URL forms work with existing
  mappings. Verified on Taiga 6.10.2 with a story, its epic and a signed
  attachment, including a restricted project read. Thanks to xet7.

- [Move Kanboard cards between mapped columns](https://github.com/wekan/wekan/commit/3086a5ee6d21b7a02409be10668deb557d2255d6).
  The destination sync keeps the card and its local data. Later title and
  description write-back uses the destination mapping. Verified on Kanboard
  v1.2.59 that moving and closing a task keeps its WeKan card and that a
  later title edit reaches Kanboard. Thanks to xet7.

- [Move Nextcloud Deck cards between mapped stacks](https://github.com/wekan/wekan/commit/1ccb141492d5bb67e7b2636a8c446457c1d21a66).
  The destination sync keeps the card and its local data, including moves
  between stacks with the same title or lists in separate swimlanes.
  Verified the move, due-date clear, and completion update on Deck 1.16.9.
  Thanks to xet7.

- [Accept empty Nextcloud Deck stacks in API import and List Sync](https://github.com/wekan/wekan/commit/12f9e38ab973b80a33b874ccfa393d247e954819).
  Deck omits the cards property for empty stacks. WeKan accepts those
  stacks and still validates returned card data. Thanks to xet7.

- [Move Planka cards between mapped lists](https://github.com/wekan/wekan/commit/ba918e2f4b5ef003f335e71e3fa6adcfc04471b7).
  The destination sync keeps the card and checklist item IDs. Pending comment,
  checklist and label changes can write back through the destination mapping.
  Verified on Planka 2.3.1, including comment and checklist edits and
  deletions, label removal, and a title edit. Thanks to xet7.

- [Move KanbanFlow cards between mapped columns](https://github.com/wekan/wekan/commit/305aff7be8b72807ef8e38a200e435172dd9669a).
  The destination sync keeps the card and its local checklist, including
  moves between source columns that share a title. Thanks to xet7.

- [Move Vikunja cards between mapped manual buckets](https://github.com/wekan/wekan/commit/998828821da93bda6458ee142773b43a68991e36).
  A move within the same view keeps the card, its parent and its dependency
  links. Verified the move and title write-back through the destination
  mapping on Vikunja 2.8.0. Thanks to xet7.

- [Keep Microsoft Graph pagination on the configured origin](https://github.com/wekan/wekan/commit/573ad888c654be911d3c50d09edc307a7c24f1f4).
  Microsoft To Do now uses the shared Graph pagination check, which also
  rejects next-page links with a different HTTPS port.
- [Verify moved checklist identity in native import and regex audits](https://github.com/wekan/wekan/commit/6072141c0debadb8fa5beaf9a5747bcd6aa59aa1).
  Native board import omits the original checklist Sync key. The regex audit
  checks that the pattern uses an escaped prefix and fixed provider suffixes.
  Thanks to xet7.

This release updates import and export documentation:

- [Document the Planner and monday.com API import options](https://github.com/wekan/wekan/commit/6bd369f9b2a0df1b800ea0e08adbc42a5165bb08).
  The guides distinguish the API options from Excel import. Thanks to xet7.

This release improves Jira Cloud verification:

- [Preserve Jira Cloud paragraph and heading alignment](https://github.com/wekan/wekan/commit/8a1db746161fcae0dbdbe72cf971702d2ca3a839).
  Centered and end-aligned text keeps its alignment through import and
  description write-back, including in table cells.
  [The read-only check](https://github.com/wekan/wekan/commit/dce441afc3b4efd33a5a827686bccc278d530b0b)
  tests whether the marks stay in place after a local edit.
  [Preserve Jira Cloud paragraph and heading indentation](https://github.com/wekan/wekan/commit/8691e15918cbf51d05fc1c5e8bae58919449875b)
  retains indentation levels one through six, including in table cells.
  [The indentation check](https://github.com/wekan/wekan/commit/1d7c4aed25b84a6eec6ce3330b5d570e1c702230)
  compares the original and outgoing ADF blocks. Thanks to xet7.


- [Preserve layout on empty Jira Cloud list paragraphs](https://github.com/wekan/wekan/commit/0fbc70c01d0815a46324d2fbfba6517c23f4b000).
  Editing nearby list text keeps the empty paragraph and its formatting.
  Thanks to xet7.

- [Preserve code blocks in Jira Cloud panels](https://github.com/wekan/wekan/commit/21fdc1a7d6a398e63a63a231dadb1a36d1774f0a).
  Editing nearby prose keeps the code, its language and its identifier,
  including in panels inside table cells. Thanks to xet7.

- [Preserve Jira Cloud dividers in panels and table disclosures](https://github.com/wekan/wekan/commit/b35453db4f6e335168729c771665dda78cf08bce).
  Editing nearby text keeps the divider and its original identifier.
  Thanks to xet7.

- [Preserve block link cards inside Jira Cloud panels](https://github.com/wekan/wekan/commit/eeb2971f7b904ba8dc9edd89497015a8c3a571c7).
  Editing nearby text keeps the link card and its identifier, including
  in panels inside table cells.
  [The read-only panel check](https://github.com/wekan/wekan/commit/afa00c993303c7459de61581e56c23a67a39ed6d)
  compares those blocks, code, and dividers at their original positions.
  Thanks to xet7.

- [Check Jira Cloud attachment visibility without copying files](https://github.com/wekan/wekan/commit/ef4e53248053c1fbc36a4ec24a00227990d3b43e).
  The check compares authenticated and anonymous reads of public and
  restricted attachment controls. Thanks to xet7.


<details>
<summary><a href="https://github.com/wekan/wekan/commit/9f2781c4b9b102b4073a72eff8c6a00dd526d4f3">Verify expandable Jira Cloud block links in the live checker</a>. Thanks to xet7.</summary>

The read-only check compares the link card and its position in the
expandable section before and after a local description edit.
[Block links in Jira Cloud tables](https://github.com/wekan/wekan/commit/dbc79778fc97ea1d502c5bd26e60f650fdedcaab)
retain their card type and local ID after edits to surrounding text.
[The read-only check](https://github.com/wekan/wekan/commit/f97d586ce69043bde73d194f13537559f1ac6199)
verifies that each block link card stays in its original table cell.
[The Jira Data Center check](https://github.com/wekan/wekan/commit/987cb1ad57fee484477c64a210026050ff764afa)
checks a linked image in Jira’s rendered table and verifies that a local
description edit preserves the wiki image markup.
[The read-only nested quote check](https://github.com/wekan/wekan/commit/52dae330d73917ba08c4e0c5113a1297d06ae1ba)
verifies that Jira renders both inner paragraphs inside the outer quotation
and preserves the surrounding text.
[Duplicate Jira attachment names](https://github.com/wekan/wekan/commit/c9ba03b69b00c6187691c5c784e76de91ea86bbf)
stay unresolved in imported comments and descriptions even if only one
copy downloads successfully.
[Exact Jira attachment URLs](https://github.com/wekan/wekan/commit/b23ae5bfdab3cf644ae1092315593000b0b334de)
resolve to the corresponding imported files even when filenames are shared.
[Bare attachment URLs](https://github.com/wekan/wekan/commit/9ac83aec9a8636de3eebee4e2b4113679a66be25)
resolve to those files too and retain their original visible text.
[Attachment URLs with parentheses or entity-like query text](https://github.com/wekan/wekan/commit/c3e9877f37d9985b6358966c8698e4f34042bcdd)
also resolve while preserving the original Markdown link structure.
[The Data Center check can verify comment attachments](https://github.com/wekan/wekan/commit/644e82f72d266ed25f46f7ae1fb68cc90c1b112e)
using duplicate filenames, unique file references, and exact URLs.
[Site-relative Jira attachment links](https://github.com/wekan/wekan/commit/c11cf05ed584fd9ba9637cd2529c4dd9cdc8d8f1)
resolve in imported descriptions and comments when the URL on the issue’s
origin matches an imported file.
[Site-relative attachment links in Jira Data Center tables](https://github.com/wekan/wekan/commit/d4af0695c8b1b422ce2fe6e3ad5a4a872bbf47c2)
stay in their original cells and link to the imported file when available.
[The read-only Data Center check](https://github.com/wekan/wekan/commit/5094be675f6f360d679882ec5eaf228f69497407)
can verify a site-relative attachment link in a comment table.
[Clickable Jira table thumbnails](https://github.com/wekan/wekan/commit/63a789027efb98311ad364567942f72984ff796a)
retain their image options and link to the imported file when the
site-relative destination matches that file.
[The read-only checker verifies both destinations](https://github.com/wekan/wekan/commit/1fab41199852e3f841a5664200b50329058921fd)
in a clickable comment-table thumbnail.
[Site-relative Jira image links with query strings](https://github.com/wekan/wekan/commit/920c54793511d761ca7f16a5d9156c2834e7a73c)
retain their image options and match the full download URL in table cells.

</details>

[The import menu offers the YouTrack API under issue trackers and groups Focalboard API with Kanban tools](https://github.com/wekan/wekan/commit/5eb161cbd55dfb2aae8a833b829bde240987e32d).
[The format index links the API import instructions for both tools](https://github.com/wekan/wekan/commit/f7a88789f380e042aaeb37b024b80d417130f0d2).

[Focalboard and release regression checks](https://github.com/wekan/wekan/commit/a0630579251ce24d4cb37230700337ad3a517b3a)
now distinguish the provider client from platform fetch calls, pass fixture
paths through the shell environment, and verify Launchpad links by URL.
[The Meteor startup test](https://github.com/wekan/wekan/commit/5bbd4ddac93e0133054ebe169307bba15b446a4f)
checks the configured release in an isolated app directory without relying
on the repository’s generated dev-bundle link.
[BSD bundle builds verify the Node.js operating system and CPU architecture](https://github.com/wekan/wekan/commit/29691e2be7bc202eb33ace04411c78e2b73a3244)
before rebuilding native dependencies.
[Helm releases verify the public Pages index and archive SHA-256](https://github.com/wekan/wekan/commit/8d5bfb56a68192cc3cc7ae1ebb11dc34539b9959)
before reporting publication. Recovery also verifies archives that the
public index already lists.
[Helm recovery preserves packages already on gh-pages](https://github.com/wekan/wekan/commit/17ee56c66b11179dd7cd301831865a198fb054e2)
when the public Pages deployment is still pending.

[Admin Panel Problems records comment reactions refused by per-list permissions](https://github.com/wekan/wekan/commit/373679617e0721c35731ee58e96c2e046f836da6).
The event records the signed-in caller and does not lock the account.
[Problems also records a mismatched SAML browser verifier](https://github.com/wekan/wekan/commit/fb10fc5b00d000a464cbcf7a79b1d4931735f1a3)
for a completed login without recording the credential or verifier.

[The Caddy plugin’s History view shows legacy attachment filenames and standalone dates](https://github.com/wekan/caddy-wekan-plugin/commit/c1e428bf7ba983287d8e1d9193fa9e1ef5933b43).
The History and time-correction tests passed locally. The
[History view regressions](https://github.com/wekan/caddy-wekan-plugin/commit/91978f25850cb3b6e40ba51c5215097428f534ad)
use distinct edit timestamps and check the translated Planning Poker label and
a stored lifecycle date. The suite passed three consecutive runs.

This release fixes development build audit findings:

- [Clean up release dependency patcher workspaces](https://github.com/wekan/wekan/commit/42b0c21c6816346ae3047e446876c0da6f9ec6e7).
  Dry runs skip temporary directory creation. The patcher removes its
  install directory after success or failure, so an npm retry starts with
  a fresh workspace. Thanks to xet7.

- [Update Meteor test bundle dependencies before installation](https://github.com/wekan/wekan/commit/b449481ec23bda962a772bc68233a8f4a9f0712c).
  Use node-gyp 13.2.0, Underscore 1.13.8, and a patched tar for node-pre-gyp.
  The macOS test bundle install reported zero npm audit findings and
  passed the Chromium smoke test. Thanks to xet7.

- [Resolve package aliases before pruning release bundles](https://github.com/wekan/wekan/commit/e1cf3956e20c0e6f4a7923948b53c7b65161d855).
  The macOS ARM64 release bundle passed pruning, the startup smoke test,
  and the artifact audit after the case-insensitive path fix. The packaged
  launcher started WeKan with bundled FerretDB, created its SQLite database,
  and served the health and sign-in endpoints. Thanks to xet7.

- [Allow the exact Preact funding URL in Meteor's generated FullCalendar shrinkwrap](https://github.com/wekan/wekan/commit/d7ae3cc47d53de53296e2809e148d5e23b0104db).
  The audit still flags the URL in application code and flags unreviewed URLs
  in the same shrinkwrap. Thanks to xet7.

This release records a FreeBSD ARM64 build fix:

- [Fix the Node.js v26.15.0 zlib link on FreeBSD ARM64](https://github.com/wekan/node-patches/commit/c3576148f8aa431deae834dcf68843504341d155).
  Node.js passed the JavaScript, V8 context, crypto and zlib smoke tests on
  FreeBSD 14.5 ARM64. The rebuilt v13.56 standard ZIP loaded its native
  addons, served HTTP with bundled FerretDB on SQLite, and passed the
  archive integrity, telemetry and SHA-256 checks. Thanks to xet7.

- [Build the v13.56 FreeBSD ARM64 single file without moving ELF load addresses](https://github.com/wekan/wekan/commit/ab7e61a78d2fc1d1fe7741264feb3396ce771e1c).
  The [patched Node.js runtime](https://github.com/wekan/node-patches/commit/97ad5514e4bfeb9d80592e4b159b72b4f759344d)
  reads the embedded resource on FreeBSD. The executable printed its version
  and served `/healthz` and `/sign-in` using bundled FerretDB on FreeBSD 14.5
  ARM64. Both release packages matched their staged SHA-256 files. Thanks to
  xet7.

This release fixes the Ondra Snap desktop shortcut:

- [Use the Ondra app command when building or renaming its Snap](https://github.com/wekan/wekan/commit/734017f97e46254815749a307db0e46a59321d1d).
  Snapd can register the desktop shortcut with the installed package name.
  Thanks to xet7.

This release records the v13.54 Snap recovery:

- Rebuilt the WeKan and Ondra Snaps for ARMHF, PowerPC and s390x from the
  [v13.54 bundles](https://github.com/wekan/wekan/releases/tag/v13.54) and
  matching core24 files in the [v13.55 Snaps](https://github.com/wekan/wekan/releases/tag/v13.55).
  All six extracted payloads served `/healthz` and `/sign-in` using FerretDB
  on emulated Ubuntu 24.04. All six packages also passed those requests
  with strict Snap confinement enforced. The corrected Ondra
  packages registered `/snap/bin/wekan-ondra.open` in the desktop menu.
  Each Snap matched its SHA-256 file. Thanks to xet7.

This release adds integration improvements:

- [Move Basecamp cards between mapped columns without duplicating attachments](https://github.com/wekan/wekan/commit/ceb19bc63220f844044af0b8a3098595cdf9eb65).
  When the destination confirms the move, Sync keeps the card ID, local
  edits, checklist steps, and copied attachments. Thanks to xet7.

- [Move Todoist cards between sections and verify completion before archiving](https://github.com/wekan/wekan/commit/1efa8cd61ce594d45d9382741ab17950c49d4d2d).
  Sync preserves the card ID, local edits, and parent link. Mapped sections
  archive missing tasks only when recent completion history confirms them
  and no active task remains. Thanks to xet7.

- [Move Fizzy cards between columns without duplicating files or steps](https://github.com/wekan/wekan/commit/9054fe2fc8e59511cab1630504932ca526a89ec3).
  A confirmed column move preserves the card ID, copied attachments, and
  checklist items. A card without a reported column stays in place.
  Thanks to xet7.

- [Move Planner cards between buckets without duplicating checklists](https://github.com/wekan/wekan/commit/3f28c1b2b036e322903363c7e42e033f5d38d690).
  A confirmed move keeps the card, checklist items, and local edits.
  Later write-back uses the destination bucket. Checklist identity also
  survives a move between mapped Businessmap columns. Thanks to xet7.

- [Move existing Quire cards between mapped status values](https://github.com/wekan/wekan/commit/163452a0da3a8028990067227e6b84e41e695d30).
  Sync preserves the card, parent and dependency links, and conversation
  when a task moves between two completed statuses or reopens into a
  mapped open status. Thanks to xet7.

- [Move existing Businessmap cards between mapped columns](https://github.com/wekan/wekan/commit/a3279b2c0236b9e3bab264b4aa96afe32226d01b).
  Sync uses the confirmed column ID to move the card into the mapped
  WeKan swimlane. It preserves the card ID, local edits, parent link, and
  tracked dependencies. Thanks to xet7.

- [Move existing MeisterTask cards between mapped sections](https://github.com/wekan/wekan/commit/7266da574bd1b4d245d852d1ce723fc720b2b278).
  A confirmed move keeps the card ID, local edits, and parent link, even
  when a subtask moves on its own. Later write-back uses the destination
  mapping. Thanks to xet7.

- [Move existing Teamwork cards between mapped task lists](https://github.com/wekan/wekan/commit/25a92a8635778bde6db5827d72d547a4da9e8662).
  A confirmed move preserves card IDs, parent links, and local edits.
  Later write-back uses the destination list mapping. Thanks to xet7.

- [Move existing OneNote cards between mapped sections by page ID](https://github.com/wekan/wekan/commit/435f5a9caa752edfdc2c97c460cd12abfb393150).
  When Graph returns the same page ID in another mapped section, Sync
  preserves the card and local edits. A page with a new ID gets its own
  card. Thanks to xet7.

- [Move existing Notion cards between mapped statuses](https://github.com/wekan/wekan/commit/1c300cfd11614b28bc30b2647c225d5614548787).
  Sync preserves the card ID, local edits, and page relations when the
  destination confirms a status change. A missing page stays in place.
  Thanks to xet7.

- [Move existing Wrike cards between mapped workflow statuses](https://github.com/wekan/wekan/commit/583e66d2fa5a52b7e9e29cb3bd474db3cc945698).
  A confirmed status change keeps the card ID, parent link, and local edits.
  This also works for tasks in descendant folders. A separate mapping for
  another folder keeps its own card. Thanks to xet7.

- [Move existing Asana cards between mapped project sections](https://github.com/wekan/wekan/commit/2e2cdfe56ad839ef70f2f732047f5ffb69db9ce3).
  Sync preserves the card and its inherited subtasks when the destination
  confirms the new section. The same task's cards in other projects stay
  in their own lists. Thanks to xet7.

- [Move existing ClickUp cards between home-list statuses](https://github.com/wekan/wekan/commit/185e028da7f0ac7cb0f54ca41fc9566f506a3a09).
  Status mappings use the home list's workflow, including closed tasks.
  A confirmed move keeps the card ID, parent link, and local edits.
  Whole-list Sync still includes shared tasks. Thanks to xet7.

- [Move existing monday.com cards and subitems between mapped groups](https://github.com/wekan/wekan/commit/60edc0fd608c59e9ea424ae5743a9df98a9f9168).
  When the destination confirms the new group, Sync keeps the card IDs,
  parent links, and local edits. Missing items stay in their current list.
  Thanks to xet7.

- [Move existing Linear cards between mapped workflow states](https://github.com/wekan/wekan/commit/6e221339d341f7b9fe90d28f0319bc2fb72a4842).
  When the destination confirms the state change, Sync keeps the card ID,
  local edits, parent link, and tracked dependencies. An issue missing
  from the state response stays in its current list. Thanks to xet7.

- [Add a read-only Plane API v2 workflow check](https://github.com/wekan/wekan/commit/328c7bdbb8a7387265ed0d462b0b5b30095899df).
  The check compares project import with two mapped state reads and verifies
  that a restricted token cannot see the selected work item. Thanks to xet7.

- [Move existing Plane cards between mapped workflow states](https://github.com/wekan/wekan/commit/1df8b7c94f873567fad04c0aff5bef0bc52baef6).
  Sync preserves the card ID, local edits, and parent links when the
  destination confirms a move. A card missing from a state response stays
  in place. Thanks to xet7.

- [Move YouTrack cards between values of the same workflow field](https://github.com/wekan/wekan/commit/a1ccfda589458acfa1141d850ab7e42e624f6b36).
  Sync preserves the card when a destination confirms the new state, including
  an explicitly empty value. Lists mapped to separate workflow fields keep
  their own cards. Thanks to xet7.

- [Preserve TickTick cards across column moves and import task completion](https://github.com/wekan/wekan/commit/298022a291f98c7a9bbeb7be78ac9dd84a06a540).
  Sync moves the same card when the destination column confirms a task's
  move. A task missing from a column response keeps its card in place.
  API import preserves completion even for undated tasks. Thanks to xet7.

- [Move existing Azure DevOps cards between mapped workflow states](https://github.com/wekan/wekan/commit/b2783abc90b76046d5741e01e7f65e6784d94c68).
  The destination list moves a uniquely linked card after confirming the
  new state. The card keeps its ID, comments, and local edits. Missing,
  archived, or ambiguous work items stay in place. Thanks to xet7.

- [Separate Azure DevOps import lists for same-named workflow states](https://github.com/wekan/wekan/commit/a3a78a042e88e567f13a62eeffc13927b8c7f8f6).
  API import qualifies shared state names by work item type. State-scoped
  Sync requires complete classification before filtering, and the read-only
  live check compares the imported lists with the scoped work item IDs.
  Thanks to xet7.

- [Close and reopen GitLab issues from independent Sync scopes](https://github.com/wekan/wekan/commit/59bd8edcc55b0e2b7cfa399bac0475a5acff62da).
  Card or Swimlane Sync can close a linked issue after a local archive
  and reopen it after the card is restored. The opt-in rechecks the issue
  state before writing and records confirmed closes. Thanks to xet7.

- [Archive and reopen Trello cards from independent Sync scopes](https://github.com/wekan/wekan/commit/2e149e75ea1b7365cc7335c3e2fcb1903053aeae).
  The opt-in uses the card or swimlane source's Trello API key and token.
  Sync checks list membership and archive state before sending a change.
  Restoring a WeKan card reopens the Trello card if Sync closed it after
  activation. Thanks to xet7.

- [Complete and restore Microsoft To Do tasks from independent Sync scopes](https://github.com/wekan/wekan/commit/267760a088215e721d25da5a7a4d59cc9498b64f).
  Card or Swimlane Sync can complete a non-recurring task after a local
  archive. Restoring the card returns a task completed by WeKan to its
  previous status. The option uses the task's ETag and is off by default.
  Thanks to xet7.

- [Complete and reopen Google Tasks from independent Sync scopes](https://github.com/wekan/wekan/commit/51c41d97251c41f5464384420cdfd7eb1a4d9dac).
  With the archive and restore option enabled, Card or Swimlane Sync can
  send new local archive and restore actions using Google's task ETag.
  A concurrent upstream completion stays complete. Thanks to xet7.

- [Send public Jira Service Management replies from independent Sync scopes](https://github.com/wekan/wekan/commit/ef0a827fb7ed8c699aa9f983f50fb796faa1f200).
  Board admins can enable public replies for an independent card or swimlane
  source. Sync uses the scope's credential and sends eligible comments written
  after that scope's opt-in. Thanks to xet7.

- [Complete and reopen ordinary Todoist tasks from independent Sync scopes](https://github.com/wekan/wekan/commit/63d8fcde37e3471d043d660d5202aa33010bb6de).
  With the archive and restore option enabled, Card or Swimlane Sync can
  complete a Todoist task after a local archive and reopen it after the card
  is restored. Thanks to xet7.

- [Complete Todoist recurring occurrences from independent Sync scopes](https://github.com/wekan/wekan/commit/520df97bd5e5ea265b0d09efcab9bdc6e11fe3a7).
  With the recurring archive option enabled, a card or swimlane Sync can
  complete the confirmed Todoist occurrence and restore the card when
  Todoist advances it to its next date. Thanks to xet7.

- [Preserve same-named observed versions during OpenProject label edits](https://github.com/wekan/wekan/commit/43acb6d6ff85e4e75adcd98dd4310cb40a35f9d5).
  Sync retains each existing version by ID when the saved references match
  and the destination form still permits those assignments. Thanks to xet7.

- [Enable independent Microsoft To Do and Planka label write-back](https://github.com/wekan/wekan/commit/5d65a5f64560ab0beaa176f3a1528eb343ef5142).
  Card and swimlane Sync establish a baseline before sending category or
  label changes to either service. Thanks to xet7.

- [Write back Google Tasks parent and order changes from independent scopes](https://github.com/wekan/wekan/commit/4305f79dd939d58274b630d428689ce3121038cc).
  Independent card and swimlane Sync establish their own baselines.
  A scoped reorder checks all siblings and moves only selected cards.
  [Meteor integration tests](https://github.com/wekan/wekan/commit/bbe631507810e154238b439bc00c39eb51cc1662)
  verified parent changes and reordering from both scopes. Thanks to xet7.

- [Enable Jira label write-back for independent Sync scopes](https://github.com/wekan/wekan/commit/04967e4d711398367d46b3ce89371c3d8e11f71e).
  Card and swimlane Sync establish a label baseline before sending edits
  to Jira. Re-enabling label write-back starts a fresh baseline.
  Thanks to xet7.

- [Write back OpenProject time entries from independent Sync scopes](https://github.com/wekan/wekan/commit/2eb58a9bd813c6a4c06ffe82082d09bb6451e920).
  Cards and swimlanes with their own OpenProject source can use a separate
  activity ID and credential. Chromium verified that both scopes send new
  manual entries once and leave earlier entries local. Thanks to xet7.

- [Preserve Plane workflow order in Import and Sync](https://github.com/wekan/wekan/commit/a32ef2210e17a34d58a1a4d7d82ae4c4629fb8d2).
  Imported lists and the Sync state picker use Plane's configured workflow
  sequence, including when two states share a name. Thanks to xet7.

- [Support Plane API v2 offset pagination](https://github.com/wekan/wekan/commit/6744216e4ceab0b4de484c397ca48dc4468eb5ce).
  Import and Sync follow offset responses and retain the workflow state filter
  across pages. Thanks to xet7.

- [Reject incomplete Plane workflow state responses during Sync](https://github.com/wekan/wekan/commit/f339ad4994d4d6cae76c1e653aef9289fb2a9a3b).
  State-scoped Sync stops when the selected state has no name or a returned
  work item lacks a valid state ID, preserving linked cards. Thanks to xet7.

- [Resolve embedded observed versions during OpenProject Sync](https://github.com/wekan/wekan/commit/5c6bba12c28d5c81d81ea3a1b4b4c60e37571668).
  Two-way Sync checks observed version IDs in embedded records, including when
  rechecking that the remote assignments have stayed the same before writing.
  Thanks to xet7.

- [Exclude deleted cards from OpenProject write-back](https://github.com/wekan/wekan/commit/f2504a68c8176aa7f9d139a2096074186405a6cb).
  Sync leaves out deleted cards when selecting changes and checks again before
  sending edits to OpenProject. Thanks to xet7.

- [Reject OpenProject version catalog changes between reads](https://github.com/wekan/wekan/commit/8baceb81e1aefe08f846a2baa6f1d8bff6938ef7).
  Import and export reject a paginated catalog when the first response
  contains a version that disappeared or changed names before pagination,
  even when the reported total stays the same. Thanks to xet7.

- [Support compact OpenProject version update forms](https://github.com/wekan/wekan/commit/44779a76fd05e6e8af6cdbfadbbf2af871e113e4).
  OpenProject 18.0.2 confirmed the work package assignment, then accepted the
  change from open to locked through a form that returned only writable fields.
  Thanks to xet7.

- [Confirm embedded legacy OpenProject version receipts](https://github.com/wekan/wekan/commit/af9979d8c72cfc4bae9a35a8602b687a03720fab).
  Export confirms a title-only single target version when the response embeds
  the requested version record. Thanks to xet7.

- [Confirm embedded versions in OpenProject export responses](https://github.com/wekan/wekan/commit/314985853285ebe020bb82e2fdaaaa2335c5e18d).
  Export can confirm title-only target and observed version links when
  OpenProject
  embeds records that uniquely identify the requested versions. Thanks to xet7.

- [Confirm embedded sprint records during OpenProject export](https://github.com/wekan/wekan/commit/ad67ff9f50395f292f9ef79da077784976443059).
  Export can verify a title-only sprint link when the form or creation
  response embeds the matching sprint ID. A title alone remains unconfirmed.
  Thanks to xet7.

- [Require confirmed assignments before finalizing OpenProject versions](https://github.com/wekan/wekan/commit/6b29bd9a65641bc18b45f22860e7d901d1b64222).
  Newly exported versions stay open when a work package assignment was omitted
  from the create request or the destination response cannot confirm it.
  Thanks to xet7.

- [Report unconfirmed OpenProject effort and progress on export](https://github.com/wekan/wekan/commit/4714624563c5b80c5a2974162c46dfd4988cd4e8).
  API export checks whether the work package retained its estimated and
  remaining effort, progress, and story points. Live OpenProject 18.0.2
  confirmed both effort durations and progress. Its create form did not expose
  story points, which the receipt counted as skipped. Thanks to xet7.

- [Report unconfirmed OpenProject export scheduling values](https://github.com/wekan/wekan/commit/2dbedfa33a488bce2c91d655bcd530c6aa9fd3d9).
  API export reports submitted dates, scheduled durations and scheduling flags
  that OpenProject changes or omits. Confirmed work packages still appear in
  the list of created items. Live OpenProject 18.0.2 confirmed both calendar
  dates, both scheduling flags, and a four-day duration. Thanks to xet7.

- [Confirm named OpenProject workflow fields in export receipts](https://github.com/wekan/wekan/commit/c97f92d7249615c6840641acb15e483cf80133ea).
  API export checks that the created work package retained its requested type,
  status and priority, including when those fields were selected by name.
  Live OpenProject 18.0.2 confirmed all three named assignments after creation.
  Completion omissions are counted separately. Thanks to xet7.

- [Report unconfirmed OpenProject people assignments](https://github.com/wekan/wekan/commit/35ad8d682eddbfca897c21aff2395d3f3fecfdbf).
  API export counts assignee and responsible assignments as skipped if the
  created work package omits or changes them. The work package still appears
  in the list of created items. Thanks to xet7.

- [Skip conflicting OpenProject assignee names and logins](https://github.com/wekan/wekan/commit/55b4800a2e3d792118e973e1db10e782d1034aa1).
  When an offered login names a different person, API export skips the
  assignee while preserving other accepted work package fields. Tested against
  OpenProject 18.0.2 with two actual destination users. The exact match was
  assigned and the conflicting assignment was left blank. Thanks to xet7.

- [Keep OpenProject custom field object arrays in the source record](https://github.com/wekan/wekan/commit/f05cdc92f4cbad77086395c9525b418a43efeab0).
  Import stores object arrays once in the source metadata field and still
  imports ordinary choice arrays. Omitting Custom Fields also omits that
  metadata when re-importing OpenProject JSON. Thanks to xet7.

- [Preserve OpenProject workflow status metadata](https://github.com/wekan/wekan/commit/93fbfb5ff67121f66440fa2669c6c55a7f905bd8).
  Import and List Sync can retain the status category, color, default and
  read-only flags, totals behavior, default completion, and ordering.
  Live OpenProject 18.0.2 import and JSON round-trip checks preserved both
  a categorized status and an explicit empty category. Chromium also
  verified that changing the source status updates the existing WeKan
  card through List Sync. The
  [durable Sync test](https://github.com/wekan/wekan/commit/96aa998c9ff9d003a7f799006eec5b362cc78c7d)
  covers creating, updating, and clearing the status metadata. Thanks to xet7.

- [Map Azure DevOps work item states from Board Settings](https://github.com/wekan/wekan/commit/eda6f5c1c4a92957bc4fdcfa8115762ede8371d4).
  Assign individual work item types and states to WeKan lists. States with the
  same name under different work item types can be mapped independently.
  Existing whole-project Sync continues to use the same work item identities.
  A Chromium test verified that Board Settings saves separate mappings after
  fixture-based discovery. The read-only live check now compares scoped
  results to the project snapshot, including same-name states when the project
  contains them. Thanks to xet7.

This release records completed build verification:

- Verified the [minicard controls reported in #6943](https://github.com/wekan/wekan/issues/6943)
  with Chrome for Testing 158.0.8127.89 on macOS ARM64. Board Settings
  saved both controls after reload, changes appeared across desktop and
  narrow tabs, and the Admin Panel could hide both controls. Earlier
  Chromium, WebKit and Docker Firefox runs also passed. Thanks to sirup
  and xet7.

- [Report missing PyYAML before checking Helm releases](https://github.com/wekan/wekan/commit/63e84766c5b6d84c3300ac9b5f28d01a8d2a20a3).
  The release and verification scripts identify the missing parser directly,
  before checking the container image or published chart. Thanks to xet7.

- Prepared v13.56 Windows ARM64 and x64 Bun bundles for native tests by
  applying the shared npm security updates to the published ZIPs. All
  bundled Windows executables and native addons matched the original bytes,
  including the Bun executable for each architecture. Both updated ZIPs
  passed CRC and SHA-256 verification. Thanks to xet7.

- Rebuilt the v13.51–v13.53, v13.55 and v13.56 RISC-V WeKan and Ondra
  Snaps using each release's verified application bundle and the matching
  RISC-V core24 Snap recipe. All ten manifests identify the matching release
  and architecture. All ten packages matched their staged SHA-256 files.
  All ten also served `/healthz` and `/sign-in` using FerretDB under strict
  snapd confinement and registered their desktop shortcuts.
  Thanks to xet7.

- Built the v13.54 RISC-V WeKan Snap from its tagged recipe and repackaged
  it as WeKan Ondra. Both matched their SHA-256 files, served `/healthz`
  and `/sign-in` using FerretDB under strict snapd confinement, and
  registered their desktop shortcuts. Thanks to xet7.

- [Preserve protection on Excel notes when reading XLSX files](https://github.com/wekan/wekan/commit/cb14d6a01634081509992bf3345c64f675bcac5d).
  The vendored workbook reader preserves VML note protection and positioning
  while continuing to accept prefixed HAN CELL worksheet tags.
  All 201 ExcelJS integration tests passed. Thanks to xet7.

- [Preserve completion on imported Plane work items without due dates](https://github.com/wekan/wekan/commit/a29f4325ba045256e8fb93c4a5906eb873a6d386).
  Chromium imported 54 work items across two pages from Plane Community
  Edition 1.5.1. Sync kept the renamed state’s ID and put the moved work
  item in the mapped destination list with its completion flag set.
  Thanks to xet7.

- [Authenticate Fizzy attachment requests before signed redirects](https://github.com/wekan/wekan/commit/7b68156547b307e6b83e5b64b4b619da7a67150f).
  WeKan authenticates the Fizzy blob request and follows signed storage
  redirects without the bearer token. A live self-hosted Fizzy test verified
  the exact disk-backed attachment bytes in import and List Sync, published
  card states, steps, comments, capped assignees, and stable mappings when
  a column was renamed and a card moved. A separate local test confirmed
  Fizzy returned a signed SeaweedFS S3 redirect and the storage endpoint
  served the exact bytes without a Fizzy bearer token. Thanks to xet7.

- [Verify live Focalboard import and List Sync](https://github.com/wekan/wekan/commit/74c8b87d39fd951d0125c5596f18416742a2f16b).
  Chromium verified WeKan API import and Sync with Focalboard 7.11.3
  standalone and Boards 8.0.0 on Mattermost Team Edition 11.7.16. Same-name
  columns, unassigned cards, and a secondary multi-select mapped to the
  expected cards. Source edits updated the existing card and comment while
  preserving the local comment, date, label, and checklist. Thanks to xet7.

- [Recover the v13.56 Linux and Android x64 Bun builds](https://github.com/wekan/wekan/commit/a50ec853b79e12e07d6b2bdd32d48b4f648b0b49).
  Rebuilt and verified the glibc and musl ZIPs and single-file executables
  and the Android ZIP in a full-system x64 guest. All three builds passed
  the native addon checks. Musl and Android started up to the database
  connection check. The extracted glibc ZIP passed HTTP, DDP, and Chromium
  signup, anonymous-write rejection, and board creation. Thanks to xet7.

- [Recover the v13.56 FreeBSD x64 Bun ZIP](https://github.com/wekan/wekan/commit/9855ac2d67e8990a1835b11831a452793e6b83df).
  The ZIP matched its checksum and passed archive integrity checks.
  The extracted bundle loaded argon2, bcrypt, and sharp and started up
  to the database connection check in a FreeBSD 14.5 x64 guest. Thanks to xet7.

- [Recover the v13.56 FreeBSD ARM64 Bun ZIP](https://github.com/wekan/wekan/commit/e35a8ef0eec5831e3a9637a9dfaabcd5e904ab4a).
  The ZIP matched its checksum and passed archive integrity checks.
  The extracted bundle loaded argon2, bcrypt, and sharp and started up
  to the database connection check on FreeBSD 14.5 ARM64. Thanks to xet7.

- [Verify OpenProject custom action permissions in import and List Sync](https://github.com/wekan/wekan/commit/2decdb36f129d9b6d4fcf9111c6129afe0d12770).
  A live OpenProject 18.0.2 workspace returned action details to the
  administrator and HTTP 403 to a reader who could see the work package.
  Import and List Sync kept the permitted metadata and treated the denied
  details as unavailable. Thanks to xet7.

- [Verify OpenProject version references with live List Sync responses](https://github.com/wekan/wekan/commit/9c90c5f433cb939280b7ef36960549bb3d530b7d).
  OpenProject 18.0.2 returned two same-title versions with distinct IDs
  in both target and observed fields. The fetcher and mapper kept the IDs
  distinct and preserved explicit clears in both fields. Thanks to xet7.

- [Patch Meteor dependencies in Node and Bun release bundles](https://github.com/wekan/wekan/commit/ca2d5666437343cc0eec64ecba90a88b4d7273d7).
  Upgrade Meteor's MongoDB driver to 7.10.0, SockJS's WebSocket driver to
  0.8.3, and the CSS selector parser to 8.1.0. The updated macOS ARM64
  Bun bundle passed the native addon, Chromium, and DDP checks. A patched
  macOS ARM64 Node bundle also loaded the updated dependencies and reached
  its database connection. Thanks to xet7.

- [Apply the shared npm security updates to Bun release packages](https://github.com/wekan/wekan/commit/42b825dfb9641c32dd4b1c1c236ddf5cb9f31c61).
  Reapply the updates after npm reinstalls the bundle dependencies and
  omit dangling npm command symlinks left at obsolete paths.
  Recovered the v13.56 Linux ARM64 glibc and musl bundles and single-file
  executables and the Android ARM64 ZIP. Refreshed the staged macOS ARM64
  and x64 bundles and single-file executables. The Linux glibc bundle also
  passed Chromium signup, anonymous rejection, and board creation.
  Thanks to xet7.

- [Preserve LoongArch ELF load addresses when adding the single-file archive](https://github.com/wekan/wekan/commit/9655db957268503baa9e628fa4e9f1ce4b913e2e).
  The previous injector moved the original ELF load segments and the
  resulting executable crashed at startup. The rebuilt v13.54 ZIP and
  single-file executable and the v13.55 and v13.56 single-file replacements
  passed checksum and HTTP startup checks under QEMU with Node.js JIT disabled.
  Thanks to xet7.

- [Pack and verify the six v13.54 AppImages locally](https://github.com/wekan/wekan/commit/d7049a29fe4cf2ebaf7239cab5bceb8a8ea65b3c).
  The x86-64, ARM64, i686, ARMHF, and two musl packages matched their
  checksums and ELF targets and served the health and sign-in endpoints.
  The packages are staged for upload with their checksums. Thanks to xet7.

- The [v13.55 hosted release jobs](https://github.com/wekan/wekan/actions/runs/49132832433)
  built the LoongArch bundle and scheduled all six AppImage jobs.
  The [v13.55 release assets](https://github.com/wekan/wekan/releases/tag/v13.55)
  include the LoongArch ZIP and single-file bundle and all six AppImages.
- The [v13.56 LoongArch ZIP and single-file executable](https://github.com/wekan/wekan/releases/tag/v13.56)
  matched their published SHA-256 files. The ZIP passed its CRC check, and
  the bundled Node.js and the single-file executable identified as 64-bit
  LoongArch ELF binaries.
- [Link a pending Launchpad Snap recipe](https://github.com/wekan/wekan/commit/62cd03fcbbfb9af05194ce33cdcd020ef1db9e42)
  when the waiter times out before logging the individual build URL.
- [Report the Launchpad recipe when a Snap job is cancelled](https://github.com/wekan/wekan/commit/273b427873074f6e0e1880cb54d1c3eed7e6f57c)
  so the remote build can be tracked after the runner stops.
- [Recover missing ARMv6 bundles](https://github.com/wekan/wekan/commit/e005f5a75ec18c31c9798e4656667d658d322f2b)
  with the same ARMv7 build container used by the full release.
- [Keep Launchpad Snap builds running](https://github.com/wekan/wekan/commit/95f0875b0f8cd37fd45d8e685fa564c80b83ce53)
  for architectures with a published bundle when another repack fails.
- The [v13.56 ppc64el Snap job](https://github.com/wekan/wekan/actions/runs/49150430507/job/151204089180)
  finished and attached both WeKan and Ondra packages. The release
  inventory also lists the ARMHF and s390x Snap pairs.
- [Trim Android Bun manifests owned by the runner](https://github.com/wekan/wekan/commit/2f7c657db53ef56cdfede429f0980ac8d5818738)
  without changing permissions when the Termux user can already write them.
  Both v13.56 Android Bun jobs stopped while trying to change permissions
  on the runner-owned `programs/web.browser/program.json`.
- [Remove npm shims for pruned build tools](https://github.com/wekan/wekan/commit/330d57f525ac610f10bd86cf09f4f6fba844a6b5)
  so dangling `node-gyp` links no longer break Bun ZIP packaging.
  The completed v13.56 job logs show that this link stopped all eight
  Linux, macOS and FreeBSD Bun jobs.
  [Retries clean up stale links](https://github.com/wekan/wekan/commit/e114d64d3b15268d8b234a88f1d2654e5c93104f)
  left by older trims that already removed the toolchain.
- [Keep smoke verification after a failed packaging attempt](https://github.com/wekan/wekan/commit/657bfd8d69c5f7d349f64b42d5eae10c19a7f0e4)
  so the Bun ZIP and checksum can be regenerated from the tested bundle.
- Rebuilt the v13.56 macOS ARM64 Bun ZIP and single-file executable from
  its [original ESM build](https://github.com/wekan/wekan/actions/runs/49150430507/artifacts/16692293048)
  with the corrected packaging tools. Both passed native addon and checksum
  checks. The ZIP reached database selection, and the executable passed
  its launch and extraction checks. The macOS x64 ZIP and single-file
  executable passed the same checks under Rosetta.
- Verified the two published [v13.56 Windows Bun ZIPs and checksums](https://github.com/wekan/wekan/releases/tag/v13.56).
  Both passed archive integrity and SHA-256 checks, and each includes a
  Bun executable for its declared Windows architecture and the tagged
  WeKan source revision.
  The [x64](https://github.com/wekan/wekan/actions/runs/49150430507/job/151213047551)
  and [ARM64](https://github.com/wekan/wekan/actions/runs/49150430507/job/151213047519)
  single-file executables then passed native launch and addon checks.
  Both published executable headers identify the expected CPU, and each
  SHA-256 file matches the release asset digest.
- [Validate Bun single-file recovery targets](https://github.com/wekan/wekan/commit/ae4d2aefdc8fdcd12497f8f8013ec95385a758a2)
  before planning the build matrix.
- [Plan Bun single files only from published bundles](https://github.com/wekan/wekan/commit/5ae2be50e7d6e2c9a58d402b2a6cb4129a4e3287)
  so release jobs run only for missing executables with verified inputs.
- [Reuse the pinned MongoDB image in Bun smoke recovery](https://github.com/wekan/wekan/commit/94682ebd93158ce0ab817c3e678c17c2055e8580)
  so a restart uses the same runner-compatible image as the initial test.

Thanks to above GitHub users for their contributions and translators for their translations.

# v13.56 2026-12-13 WeKan ® release

**In short:** **Bun** release bundles take less space to download and install.
The release checks exercise browser loading and board operations after trimming.

This release improves the Bun bundles:

<details>
<summary><a href="https://github.com/wekan/wekan/commit/ea05e306d67f2a4cd41edea28dcf5674047e6c94">Trim Bun release bundles</a>. Thanks to dupontbertrand and xet7.</summary>

Drop uWebSockets.js and ordinary source maps from the shared ESM artifact.
After native rebuilds, remove the build toolchain and foreign addon prebuilds
when the target has a matching prebuild. Check Chromium script loading, DDP
over WebSocket, signup, board creation and anonymous mutation rejection.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/cc63b54775eb12b88ee45d45fc5ac92f62c485e7">Use the Bun transport in the bundled DDP fork</a>. Thanks to xet7.</summary>

Apply the Meteor transport patch to WeKan's local DDP package in the Bun
release build. This preserves WeKan's DDP diagnostics and lets Chromium
connect directly to the WebSocket endpoint.

</details>

Thanks to above GitHub users for their contributions and translators for their translations.
