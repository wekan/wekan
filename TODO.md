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
| wepica | - | Enable the dependency graph and rerun Dependency Review on PR #30 |

## For the maintainer: needs a person, not code

- Verify hosted CodeQL results for Caddy WeKan after the typed history
  selector fix. The December 16 hosted report still lists history alerts
  176–177, 189–190 and 192–198 on the previous source. The local
  `go/sql-injection` query reports zero findings after the fix.
- Dependabot reports returned HTTP 403 in 15 repositories: migratemongo,
  minio-express, waxe, we, webhook, wedos, wekan-aws,
  wekan-ondra, wekan-openstore, wekan-openstore2, wekan-prometheus-exporter,
  wekan-sandstorm-meteor3, wekan-test-alpha, wekanstudio and wodello.
- WePica's [Docker metadata update](https://github.com/wekan/wepica/pull/30)
  is still open. GitHub's [job annotation](https://github.com/wekan/wepica/actions/runs/28718811508/job/85164793426)
  says Dependency Review is unsupported for the repository and points to
  the dependency graph setting. Enable the graph in the repository's
  security settings, then rerun the check on that pull request.
- wena: attach the native-tested v0.09 AROS i386 and Haiku amd64
  recoveries staged in `.tools/recovery/wena-v0.09-desktop/` and verify
  the two published checksums. The [original release run](https://github.com/wekan/wena/actions/runs/37212647032)
  failed during SDL compilation on AROS and workspace creation on Haiku.
- weror: decide whether the demo account `user@demo.test` may sign in with any
  password, as its tests ask; restored as tested, and a risk if weror is
  public.
- Verify Wekango's native and browser jobs after publishing the FerretDB
  provenance fix. The [last hosted matrix](https://github.com/wekan/wekango/actions/runs/49346483259)
  stopped before compilation because the imported module did not match
  its manifest. The local fix passes provenance verification from clean
  checkouts with Git line-ending conversion enabled and disabled. A local
  Linux ARM64 build also passed the database tools, API, Chromium, Firefox
  and restart checks. The hosted matrix still needs to run on the fix.
- wekango: confirm the mongo-tools license notice review. The byte comparison,
  changed notice inventory and packaging checks are recorded in the changelog.

## Repositories left out, and why

- wekan-meteor3-html4: left out for now (decided 2026-11-22). Its failing
  Dependency Review needs the dependency graph turned on in its settings; its
  own TODO.md says so.
- sandstorm-io/sandstorm under `.tools/sandstorm`: somebody else's project,
  cloned for reference only.

## Feature requests: Import, Export and Sync with other programs

Asked on 2026-11-28. One Import, Export and Sync of OpenProject and Jira with
WeKan, so that all their data can be imported and shown in WeKan.
Completed import, export and sync changes are recorded in the
[Upcoming changelog](CHANGELOG-big.md#upcoming-wekan--release).

- **Provider coverage for Import, Export and Sync** (asked 2026-11-28):
  extend board-wide mapping to additional provider-specific filters.
  Card and swimlane Sync currently require linked sources. Keep the
  remaining provider checks below open until verified on those services.
  - **GitHub and GitLab** need a live check of milestone
    mappings. Map issues without a milestone and a numbered milestone to
    separate lists. Add a local note, assign the issue, then clear the
    milestone again. Sync the origin first each time and check that the
    destination keeps the same card ID and note.
  - **Jira Cloud and Data Center** need live verification of moves between
    mapped statuses. Add a local note to an imported issue, then rename it
    in Jira and change its status before the first Sync. Sync the origin
    first. After a destination read with reduced visibility, restore access
    and confirm the renamed card keeps its ID and local note.
  - **Zenkit** needs a live API import and List Sync check with a
    collection containing more than one page of entries. Use the
    `zenkit-import` [live check](releases/live-tests/README.md#zenkit-import-and-sync).
    Rename a second-page entry and clear its due date before the first Sync.
    Confirm the existing card updates and reduced source visibility keeps it.
    Check mappings across multiple category fields, including same-name
    categories and explicitly empty values. Verify that changing the
    category moves the same card between mappings for that field. Check dates, labels,
    and links between cards in separate stage mappings in a
    [live synced list](docs/Features/Board-Sidebar/Board-Settings/Import-Export/ZenKit/README.md#sync-a-collection-with-a-wekan-list).
  - **YouTrack** needs live verification of project discovery, issue
    pagination, label updates, resolved and reopened issues, issue renames,
    comment import and updates, and card moves between same-name states and
    explicitly empty values of one workflow field. Check separate workflow
    fields and repeat with an account that has limited visibility.
    Change an issue and its comment before the first Sync. Confirm both
    WeKan IDs stay the same and a locally added label survives tag removal.
    Use the [read-only YouTrack check](releases/live-tests/README.md#youtrack-import-and-sync).
  - **Microsoft Lists** needs live SharePoint verification. Use a list
    with more than one page of items. Start with
    `node releases/live-tests/run.mjs mslistsapi-import`. Import the list,
    then rename an item and clear its due date before the first List Sync.
    Check that the existing card ID stays the same and that Sync sends
    no changes back to SharePoint for those source edits.
    Repeat with a token that cannot see one of the imported items and
    confirm that its card stays in place. Import a list with a complete
    Status choice column. Check the suggested mappings in Board Settings,
    including an unused choice and an explicit empty value. Change a status
    before first Sync and verify the same card moves with its local note.
    Repeat with an omitted status and verify whole-list import into Items.
    Run the [read-only choice check](releases/live-tests/README.md#microsoft-lists-import-and-sync)
    on both lists. In Board Settings, check that a literal `(empty)`
    choice stays distinct from a null status.
    Verify API export of titles,
    plain-text descriptions and dates into writable columns of a scratch
    list, including the item IDs and skipped-field counts. Verify title,
    description and date write-back, including date clears, a read-only
    column and an edit that makes the item ETag stale. See the
    [Microsoft Lists guide](docs/Features/Board-Sidebar/Board-Settings/Import-Export/Microsoft-Lists/README.md#api-import-and-list-sync).
  - **KanbanFlow** needs live verification of moves between mapped columns.
    Check a board with multiple swimlanes and a paginated destination
    column. Use the [read-only destination check](releases/live-tests/README.md#kanbanflow-mapped-columns),
    then move and rename an imported task before its first Sync. Sync the
    origin first, then verify the destination keeps its card ID, swimlane
    and local checklist in WeKan.
  - **Tasks.org CalDAV** needs a live check against Tasks.org Cloud using
    an authorized account with shared and recurring tasks. Verify the
    reported local times and the card IDs after renames and reduced access.
    Verify direct export to a scratch collection and a repeated export that
    leaves the already-created task in place. The live Radicale test covered
    named time zones, recurrence exceptions, stable card IDs, missing tasks,
    and repeated export. Repeat those checks with Tasks.org Cloud and its
    shared collection permissions.
  - **Other file-only providers** still need API import and Sync using
    stable external task IDs. See
    [the API package review](docs/Features/Board-Sidebar/Board-Settings/Import-Export/Sync.md#api-packages-on-npm-checked-2026-11-28).
  - **Jira Cloud and Data Center** still need additional rich formatting
    in write-back. Verify that a live Jira Cloud project accepts edits to
    descriptions containing inline media, embedded links, Jira-managed
    links with metadata, or a block link card inside an expandable section
    or table cell. Include an embedded link next to media in an expandable
    section. Verify centered and end-aligned headings and paragraphs,
    including text in table cells. Use the [read-only Jira Cloud description check](releases/live-tests/README.md#jira-cloud-description)
    with the alignment issue to verify the outgoing document before testing
    the write. Use its indentation issue option to verify the outgoing
    description before testing indented headings, paragraphs and table
    cells in a live write.
    Run the read-only check with `WEKAN_LIVE_JIRA_PANEL_EMPHASIS_ISSUE`.
    Check adjacent strikethrough, bold and italic text after editing a
    paragraph in a Jira Cloud panel. Confirm that no literal tildes appear.
    Run the read-only check with `WEKAN_LIVE_JIRA_TASK_ISSUE` before
    testing writes. On that issue with adjacent and nested lists, edit open and
    completed tasks, including a subtask with multiple paragraphs. Confirm
    Jira retains each task ID, parent, paragraph boundary and state.
    Repeat inside a panel, disclosure, table cell and ordinary list item,
    adding a paragraph before the container during the edit. Export to
    a new Cloud issue and verify that Jira shows the same open, completed
    and nested tasks, including tasks in table cells.
    Run the read-only check with `WEKAN_LIVE_JIRA_SMALL_TEXT_ISSUE`, then
    verify a live text edit in a small paragraph inside a panel, list item,
    expandable section and table disclosure. Confirm Jira retains the size.
    Use its panel issue option to verify outgoing code blocks, dividers and
    block link cards in panels, and dividers in table disclosures, before
    testing the write. Include wrapped code and hidden line numbers and
    verify that Jira keeps both settings after a code edit.
    Use its external media issue option to verify the outgoing media blocks
    in an expandable section and a table cell before testing the write.
    Include a media group with an external image and an uploaded file.
    Use the caption issue option to verify a captioned image at the top
    level, in an expandable section, and in a table cell before live write-back.
    For Data Center,
    [Atlassian documents multiline quotes and complex markup](https://confluence.atlassian.com/spaces/JIRA042/pages/231932484/Editing%2BRich-Text%2BFields).
    Nested multiline quote macros still need a Data Center renderer test
    before WeKan writes that combination. Use the optional nested quote issue in
    the [read-only Data Center description check](releases/live-tests/README.md#jira-data-center-description).
    Verify that a live Data Center project accepts description edits around
    an inline image with a Unicode filename, spaces, a thumbnail, a colored
    border, and a hover title. Check a clickable image in a table cell with
    the [read-only Data Center description check](releases/live-tests/README.md#jira-data-center-description).
    Use the Data Center check’s optional attachment issue to verify
    exact attachment URLs and a clickable table thumbnail together in an
    original Jira comment.
- **Jira PostgreSQL import**: an admin-only Jira Data Center 12.0.0 import
  flow now uses server-configured read-only snapshots, reports restricted
  issues/comments, and has a passing multi-project UI test. It maps supported
  issue data, public comments, project descriptions and role definitions;
  role definitions are reference metadata and do not change WeKan
  permissions. Still outstanding: preserve user-profile fields and role
  memberships safely, import attachment bytes, cover remaining custom-field
  types and project configuration, and assess Jira audit and app-specific
  records. Audit events cannot be replayed as WeKan Undo actions unless their
  effects have a safe, reversible WeKan operation. Do not import credentials,
  password hashes or private Jira records into WeKan.
- **Jira-authoritative List Sync**: add an opt-in mode, mutually exclusive
  with write-back, that applies present Jira values across all selected
  supported field families. Preserve local-only items and previously synced
  comments, labels and attachments missing upstream; report omissions and
  keep concurrency safeguards and reversible history. Test each reconciler,
  incomplete responses, undo and resync, permissions and the UI. Current
  conflict-preserving sync remains the default.
- **Remaining Jira format compatibility**: obtain representative Jira Cloud
  form-data XLSX and applicable dashboard-chart exports, then implement and
  test formats whose data can be interpreted. Verify whether Jira itself
  accepts the generated CSV, HTML and Word output where supported. Document
  omissions and formats that cannot represent a complete Jira backup; current
  Data Center view exports were tested for import into WeKan, not for Jira
  consumption.
- **More Jira project records**: verify supplied SprintOpenClose events with
  a real Jira Data Center audit export. Verify supplied sprint dates,
  membership events, status intervals, and historical estimates from a
  real Jira Cloud Data Lake export. Compare the reconstructed
  snapshots with a Jira Sprint Report using the supplied boundary column
  configuration, including a rightmost column that differs from the Done
  status category. Use the
  [offline Sprint Report comparison](docs/Features/Board-Sidebar/Board-Settings/Import-Export/Jira/README.md#compare-reconstructed-snapshots-with-a-jira-sprint-report).
  Preserve other project-wide records. Verify field scheme import, including
  field-to-work-type associations and per-work-type settings, on a live
  tenant with the [Field Schemes API](https://developer.atlassian.com/cloud/jira/platform/rest/v3/api-group-field-schemes/)
  beta enabled and global Jira administration permission. Verify the legacy
  field configuration fallback on a company-managed Jira Cloud project where
  the beta API is unavailable. Both modes are covered by the
  [read-only Jira metadata check](releases/live-tests/README.md#jira-project-metadata).
  Verify classification configuration import on
  a live Jira Cloud project with data classification enabled, including the
  project default, organization default, and permitted levels.
- **Export to the service**: extend field coverage beyond the scalar,
  list, version, cascading select, single-project picker and custom label
  mappings. Verify Jira
  Cloud hierarchy export against a live project with levels above Epic.
  Jira issue descriptions link back to the original WeKan files. Linking
  descriptions to the uploaded copies still needs a Jira update that can
  reject concurrent description edits. Atlassian's published
  [Cloud edit issue API](https://developer.atlassian.com/cloud/jira/platform/rest/v3/api-group-issues/#api-rest-api-3-issue-issueidorkey-put)
  and [Data Center update guide](https://developer.atlassian.com/server/jira/platform/updating-an-issue-via-the-jira-rest-apis-6848604/)
  describe setting fields but document no precondition for this update.
- **Sync more than a list**: extend card and swimlane write-back to
  remaining operations and support more custom field types.
- **Two-way sync** for remaining Jira and OpenProject fields.
- **The rest of their data shown in WeKan**: preserve the remaining
  OpenProject work package fields across import, card or board display,
  JSON export, and Sync. Verify the read-only custom-field object mapping
  against a live OpenProject workspace. Include an array containing
  numbers, booleans or nulls and check their types and order. Start with
  `node releases/live-tests/run.mjs openproject-custom-field-objects`, then
  follow the [List Sync verification steps](docs/Features/Board-Sidebar/Board-Settings/Import-Export/Sync.md#openproject-source-custom-field-objects)
  in the running app. For the calculated-field case, use the
  [read-only recovery check](releases/live-tests/README.md#openproject-calculation-recovery)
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

- Verify Azure DevOps Boards API import and List Sync against a live
  organization. Check custom states, including same-name states mapped from
  different work item types in Board Settings. Set
  `WEKAN_LIVE_AZURE_DEVOPS_REQUIRE_SHARED_STATE=1` to require both mappings
  in the read-only comparison. On a live import, rename a work item, change
  its tags and completed hours, clear its due date and move it before the
  first Sync. Verify that the card keeps its ID and local edits. Check that
  an item the token can no longer read stays in place. See the
  [Azure DevOps live checklist](releases/live-tests/README.md#azure-devops-boards-import-and-sync).
- Verify TickTick API import and List Sync against a live Kanban project
  with several columns. Check task column IDs, unassigned tasks, and
  completion on undated tasks with `WEKAN_LIVE_TICKTICK_UNDATED_COMPLETED_TASK`.
  Before the first Sync, rename and complete a task, clear its due date,
  and move it between same-name columns. Check its ID and local note
  after Sync. Map Tasks to `project/~` and clear a task's column.
  Verify that only an explicit null or empty ID moves it to Tasks. See the
  [TickTick live checklist](releases/live-tests/README.md#ticktick-import-and-sync).
- Verify attachments in Fizzy API import and List Sync against a publicly
  reachable CDN. Check that the copied files open in WeKan and match the
  originals. Before the first Sync, rename the card in Fizzy, clear its tags
  and move it between mapped columns. Edit a step locally. Verify that the
  card and file IDs, local edits and step completion survive the move.
  Repeat with `board/~` after clearing the column. Verify that a card
  with an omitted column stays in place.
  Set `WEKAN_LIVE_FIZZY_ATTACHMENT_CARD` to compare attachment inventories
  in the board and mapped column reads before and after the move. See the
  [Fizzy live checklist](releases/live-tests/README.md#fizzy-import-and-sync).
- Verify Teamwork project import, assignee and subtask Sync, and title and
  completion write-back against a live account. The v3 update schema lists
  `descriptionContentType`, `startAt`, and `dueAt`. Verify which rich-text
  content types Teamwork accepts and how it clears dates before enabling
  write-back for those fields.
  Verify task-list mappings on a live project with duplicate list names.
  Before the first Sync, rename and complete a task, clear its date and
  tags, and move it with its subtasks. Sync the old list first. Confirm
  that the destination keeps both card IDs, the parent link and a local
  subtask note, and handles later write-back.
  See the
  [Teamwork live checklist](releases/live-tests/README.md#teamwork-import-and-sync).
- Verify MeisterTask API import and List Sync against a live account with
  multiple projects, sections, completed tasks, nested subtasks, labels,
  discussions, and work intervals. Verify write-back for titles, notes,
  completion, and due dates against the same account. Verify how the API
  clears a due date before enabling clear write-back. Verify section
  mappings with the [MeisterTask live check](releases/live-tests/README.md#meistertask-import-and-sync).
  Rename and move a subtask between same-name sections before first Sync.
  Sync the old section first and verify the card ID, parent link, local
  note, cleared labels and date, and later write-back.
- Verify Quire API import and List Sync against a live project with multiple
  task pages, nested subtasks, and custom completion statuses. Before first
  Sync, rename a subtask, edit a comment and move the task between completed
  statuses with different values. Reopen it and repeat the comparison with
  `WEKAN_LIVE_QUIRE_SUBTASK_OID`.
  Verify the card ID, parent, dependency, and comment history through both moves.
  Use the [Quire live check](releases/live-tests/README.md#quire-import-and-sync).
- Verify Microsoft Planner API import and List Sync against a live basic
  plan shared with a work or school account. Check paginated buckets and
  tasks, details permissions, due-date clears, completed tasks, label changes
  and attachment links. Verify assignee mapping with visible and hidden
  profiles and explicit unassignment. Verify checklist Sync with edits,
  removals and incomplete task details. Verify write-back for titles, plain-text
  descriptions, start and due dates, completion and concurrent edits.
  Use the [Planner live check](releases/live-tests/README.md#microsoft-planner-import-and-sync).
  If Graph returns a null bucket ID, map `planID/~` separately. Confirm
  that assigning a bucket moves the same card and preserves its checklist.
  Rename and move a task between mapped buckets before the first Sync.
  Clear its due date and categories. Confirm that it keeps the same card
  and checklist items, that local checklist edits survive, and that later
  write-back uses the destination. Verify direct export to a selected bucket,
  creation receipts, and checklist ordering, completion and skipped-item counts.
- Verify Businessmap API import and List Sync against a live board with
  multiple card pages, workflows, lanes, tags, plain comments, subtasks, and
  completed, reopened and archived cards. Verify card and subtask owner mapping,
  including redacted email and unassignment in List Sync. Extend Businessmap
  subtask import to copy file contents after verifying the download
  authentication on a live account. Verify checklist Sync against the
  same account, including remote removals and local edits. Verify imports
  and Sync of parent cards and dependencies. Run the
  [Businessmap live check](releases/live-tests/README.md#businessmap-import-and-sync).
  Rename and move a second-page card between same-name columns before
  the first Sync. Clear its deadline and tags and finish a subtask.
  Check that its ID, local edits, parent link, and dependencies survive and
  that it lands in the configured WeKan swimlane.
- Verify OneNote section mappings on a live notebook with nested section
  groups and duplicate section names. Use the
  [OneNote live check](releases/live-tests/README.md#onenote-import-and-sync)
  before and after renaming and moving a page in OneNote ahead of the first
  Sync. If Graph keeps the page ID, verify that the same WeKan
  card moves with its local edits. Verify a copy with a new ID gets its own
  card and that a missing page stays in place.
- Verify Notion status mappings on a live data source with renamed statuses.
  Before the first Sync, rename a page, clear its dates and tags, and
  move it between mapped statuses. Sync the old status first.
  Check the card ID, local edits, and relations from both mapped lists.
  Repeat with a connection that cannot see the page.
- Verify Wrike status mappings on a live account with account-wide and
  space-specific workflows. Before the first Sync, rename an imported
  descendant task, clear its dates and move it between mapped statuses.
  Sync the old status first. Check that the destination keeps its card
  ID, parent link, and local edits while another folder mapping stays put.
- Verify Linear workflow state mappings on a live team with renamed states.
  Before the first Sync, rename and move an imported issue, remove a Linear
  label and add a local label. With labels selected, sync the old state
  first. Check that the destination keeps only the local label and also
  keeps the card ID, local edits, parent link, and dependencies. Repeat with
  a token that cannot see the issue and check that its card stays in place.
- Verify monday.com group mappings on a live board with paginated items,
  subitems, and duplicate group names. Before the first Sync, rename an
  imported item and its subitem, clear the item dates, mark it complete
  and move it to another group. Sync the old group first. Check that the
  destination applies those changes and keeps both card IDs,
  their parent link, and local edits. Confirm that a hidden item stays put.
- Verify ClickUp status mappings on a live list with closed tasks. Move a
  renamed imported task to a closed status and clear its dates before the
  first Sync. Sync the old status first. Check the card ID, parent link,
  dates and local edits. Share a task across lists with different workflows and
  verify the home-list status mapping and whole-list visibility.
- Verify Asana section mappings on live projects in list and board views.
  Import a task with inherited subtasks and memberships in several projects.
  Before the first Sync, rename the task and a subtask, clear the task’s
  dates and move it to another section in just one project.
  Sync the old section first. Check that the destination keeps the card
  IDs, parent link, and local edits, and that other projects' cards stay put.
  Repeat with the `project/~` mapping. Remove the section in one project,
  then reassign it. Verify the inherited subtask follows the parent while
  a subtask with its own section stays in place.
- Verify Plane workflow state mappings against a live API v2 workspace.
  Before the first Sync, rename a state and move a renamed imported work
  item there. Clear its target date and labels. Sync the old state first,
  then confirm the destination keeps the card ID, local edits,
  and parent link. Use the [read-only Plane check](releases/live-tests/README.md#plane-import-and-sync)
  to compare both mappings and verify restricted visibility.
- Verify Basecamp List Sync against a live account with card tables and
  to-do lists, including both visible and redacted assignee email addresses.
  Start with the [read-only Basecamp import check](releases/live-tests/README.md)
  using the project ID, `WEKAN_LIVE_BASECAMP_REQUIRE_BOTH_TOOLS=1` and
  `WEKAN_LIVE_BASECAMP_COMPARE_SYNC=1`. Set `WEKAN_LIVE_BASECAMP_SYNC_MAPPING`
  to a column ID or `todos/<list ID>` to compare a mapped list. Use
  `WEKAN_LIVE_BASECAMP_MEMBER_TASK` and `WEKAN_LIVE_BASECAMP_MEMBER_VISIBILITY`
  to check visible, mixed or empty assignee snapshots without printing addresses.
  Use `WEKAN_LIVE_BASECAMP_COMMENT_TASK` to compare comment pages. Check
  edits, removals and restricted discussions in the running app. Check card
  and to-do step reordering, due-date clears, and preservation of local
  checklist edits. Use `WEKAN_LIVE_BASECAMP_CHECKLIST_TASK` to compare
  the source reads before checking local checklist edits in WeKan.
  Verify completion Sync for card-table cards and to-dos without due dates,
  and write-back for completing and reopening a to-do. Check card title and
  due-date write-back, including date clears, permission errors, and a
  concurrent edit between the source read and update. Verify attachment import
  and Sync with real Basecamp download redirects, restricted file inventories,
  and repeated attachment references. Set `WEKAN_LIVE_BASECAMP_ATTACHMENT_TASK`
  for a read-only comparison of file IDs and metadata before testing downloads.
  Before the first Sync, rename an imported card, clear its due date, mark
  it complete and move it between mapped columns. Sync the old column first
  and confirm the card keeps its ID and local checklist edits. Reference
  the same file twice and verify that the single copy keeps its WeKan ID
  through the move and the next Sync.
- Verify Todoist section mappings on a live project with duplicate section
  names. Add a local note to an imported recurring subtask. Rename,
  reschedule and move it in Todoist before the first Sync. Sync the old
  section first and check the card ID, local note, new date and parent
  link in the destination. Repeat with the `project/~` mapping by removing
  the section, then assigning a new one. Check that project discussions
  stay separate. Complete a separate task and verify that
  section Sync archives it only when archiving is enabled.
- Verify Todoist member Sync against a live shared project, including
  collaborator visibility and task unassignment.
- Verify KanbanFlow member Sync against a live board with responsible
  users and collaborators, including changes to both assignment types. See the
  [KanbanFlow live checklist](releases/live-tests/README.md#kanbanflow-member-sync).
- Verify Trello member Sync against a live list, including assignments to
  the token owner with the account scope and assignments to other members.
  See the [Trello live checklist](releases/live-tests/README.md#trello-member-sync).
- Verify direct sprint export on live Jira Cloud and Data Center projects.
  Check a renamed sprint selected by ID, duplicate sprint names, and an
  issue type without a writable Sprint field.
  Verify List Sync of a planned sprint rename, goal edit, and reschedule,
  including a conflicting local goal and a non-UTC Jira timestamp.
  Verify manual write-back from a board administrator for a future sprint,
  and check Jira’s behavior when clearing a sprint date.
- Verify that a Jira Cloud project with hidden time tracking fields omits
  them when explicitly requested. Verify behavior when tracking is disabled
  on Jira Data Center.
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
- Verify that Jira attachment List Sync skips files restricted to private
  comments or private projects. Use the
  [read-only Jira Cloud attachment check](releases/live-tests/README.md#jira-cloud-attachment-visibility)
  with a public issue containing a private-comment file and a credential
  that can read it. Set `WEKAN_LIVE_JIRA_PRIVATE_ISSUE` and
  `WEKAN_LIVE_JIRA_PRIVATE_ATTACHMENT` for the private project. Confirm
  that only the public file appears after two Sync runs on fresh cards.
- Verify issue type screen schemes, operation screens, tabs, and fields
  against a live company-managed Jira Cloud project with administrator
  access to the scheme.
- Verify issue type scheme import against a live company-managed Jira Cloud
  project with administrator access to the scheme.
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
  projects using credentials with access to role details.
- Verify project priority import against live Jira Cloud and Data Center
  projects with a restricted priority catalog and a configured default.
  The public projects checked returned HTTP 401 for the priority metadata
  endpoints. Use credentials that can read the project's priority settings.
- Verify workflow scheme import against live Jira Cloud and Data Center
  projects using a default scheme and a project-specific scheme.
- Verify dated worklog export against live Jira Cloud and Data Center projects
  with time tracking enabled. Check the logged day and duration, the remaining
  estimate, and the receipt when the account cannot log work.
- Verify numeric, single-line text, date, and date-time field export on live Jira
  Cloud and Data Center create screens, including duplicate source titles,
  destination fields of different types sharing a title, and a field missing
  from the create screen. Verify
  single- and multi-select dropdowns, radio buttons, checkboxes, and cascading
  selects in each issue type's option context. Include a radio group and a
  select with the same name, and a checkbox group and multi-select with the
  same name, after a Jira JSON round trip. Hide each select on the create
  screen and verify that exporting values or clears leaves the other
  controls untouched. Verify custom single- and multi-version pickers
  with different source and destination version IDs, an archived choice
  and an optional clear. Check custom labels alongside
  standard issue labels and same-name multi-select fields. Verify URL and
  multiline fields alongside same-name single-line fields, including Cloud
  ADF and the Data Center wiki renderer for multiline content. Export empty
  single-line and URL fields with destination defaults. Verify optional
  clears, skipped required fields and reporting of retained defaults.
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
