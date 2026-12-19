# Live tests

Tests against the real services, with your own accounts. They are human-run
only, from build.sh / build.bat → Tests → Live tests, or:

```
node releases/live-tests/run.mjs              # every test
node releases/live-tests/run.mjs planka-import # one
```

An unknown test name stops the command before any tests run.
A test whose login is not set is skipped, not failed. The log goes to
`.tools/log/<datetime>/live-tests.log`. Keep the variables out of the
repository, for example in your shell's profile.

| Test | What it does | Login |
| --- | --- | --- |
| `gitlab-write-back` | List Sync's write-back ([#2698](https://github.com/wekan/wekan/issues/2698)): edits, a comment, close and reopen on one scratch issue in a private `wekan-live-test` project of your account, deleted at the end | the `glab` login `releases/mirror.sh` uses, or `GITLAB_TOKEN`; `WEKAN_LIVE_GITLAB_PROJECT`, `WEKAN_LIVE_GITLAB_URL` optional |
| `planka-import` | lists your boards, fetches the first, parses it - read only | `WEKAN_LIVE_PLANKA_URL`, `WEKAN_LIVE_PLANKA_USERNAME`, `WEKAN_LIVE_PLANKA_PASSWORD` |
| `mslistsapi-import` | discovers the list, reads multiple pages, and compares import and Sync item IDs | `WEKAN_LIVE_MSLISTS_URL`, `WEKAN_LIVE_MSLISTS_TOKEN` (Microsoft Graph, Sites.Read.All), `WEKAN_LIVE_MSLISTS_LIST` (list UUID) |
| `mstodo-import` | Microsoft To Do: all lists - read only | `WEKAN_LIVE_MSTODO_TOKEN` (Microsoft Graph, Tasks.Read) |
| `onenote-import` | [OneNote notebook and section comparison](#onenote-import-and-sync) | `WEKAN_LIVE_ONENOTE_TOKEN` (Microsoft Graph, Notes.Read) |
| `teams-import` | Microsoft Teams: the first chat or channel - read only | `WEKAN_LIVE_TEAMS_TOKEN` (Microsoft Graph, Chat.Read; channels also ChannelMessage.Read.All) |
| `kanbanflow-import` | the token's board, with optional member and mapped column checks | `WEKAN_LIVE_KANBANFLOW_TOKEN`, optionally `WEKAN_LIVE_KANBANFLOW_VERIFY_MEMBERS=1` or `WEKAN_LIVE_KANBANFLOW_COLUMN` |
| `azuredevopsapi-import` | discovers the configured project and parses its work items into workflow-state lists | `WEKAN_LIVE_AZURE_DEVOPS_URL`, `WEKAN_LIVE_AZURE_DEVOPS_TOKEN`, `WEKAN_LIVE_AZURE_DEVOPS_PROJECT` (project UUID) |
| `ticktickapi-import` | checks Kanban column lookup, unassigned tasks and column-scoped reads | `WEKAN_LIVE_TICKTICK_TOKEN` (tasks:read), `WEKAN_LIVE_TICKTICK_PROJECT` (project ID) |
| `fizzyapi-import` | checks card states, steps, comments, assignees and a column-scoped read | `WEKAN_LIVE_FIZZY_URL`, `WEKAN_LIVE_FIZZY_TOKEN`, `WEKAN_LIVE_FIZZY_BOARD` (board ID) |
| `jira-cloud-attachment-visibility` | compares authenticated and anonymous one-byte reads of public and restricted Jira Cloud attachment controls | `WEKAN_LIVE_JIRA_URL`, `WEKAN_LIVE_JIRA_USERNAME`, `WEKAN_LIVE_JIRA_TOKEN`, `WEKAN_LIVE_JIRA_ATTACHMENT_ISSUE`, `WEKAN_LIVE_JIRA_PUBLIC_ATTACHMENT`, `WEKAN_LIVE_JIRA_RESTRICTED_ATTACHMENT` |
| `jira-cloud-description` | reads a real issue and checks an in-memory ADF edit around embedded links, inline media, managed link metadata and block links in expandable sections and tables | `WEKAN_LIVE_JIRA_URL`, `WEKAN_LIVE_JIRA_TOKEN`, `WEKAN_LIVE_JIRA_USERNAME`, `WEKAN_LIVE_JIRA_DESCRIPTION_ISSUE` |
| `jira-data-center-description` | checks a linked image in Jira’s rendered table and preserves its wiki markup in a local edit | `WEKAN_LIVE_JIRA_URL`, `WEKAN_LIVE_JIRA_TOKEN` (Data Center personal access token), `WEKAN_LIVE_JIRA_DC_DESCRIPTION_ISSUE` |
| `openproject-custom-field-objects` | checks object-valued custom fields through API import, JSON reimport and Sync planning, with an optional [calculation recovery check](#openproject-calculation-recovery) | `WEKAN_LIVE_OPENPROJECT_URL`, `WEKAN_LIVE_OPENPROJECT_TOKEN`, `WEKAN_LIVE_OPENPROJECT_PROJECT` (numeric project ID) |
| `openproject-cost-summary` | compares project-wide and own cost units on one work package and verifies JSON reimport and read-only List Sync planning | `WEKAN_LIVE_OPENPROJECT_URL`, `WEKAN_LIVE_OPENPROJECT_TOKEN`, `WEKAN_LIVE_OPENPROJECT_OWN_COST_TOKEN`, `WEKAN_LIVE_OPENPROJECT_COST_WORK_PACKAGE`, `WEKAN_LIVE_OPENPROJECT_EXPECTED_COSTS`, `WEKAN_LIVE_OPENPROJECT_EXPECTED_OWN_COSTS` |
| `jira-project-metadata` | verifies the selected custom avatar, Cloud classification and JSON export | `WEKAN_LIVE_JIRA_URL`, `WEKAN_LIVE_JIRA_PROJECT`, `WEKAN_LIVE_JIRA_TOKEN`, `WEKAN_LIVE_JIRA_USERNAME` (Cloud account email, optional for Data Center bearer authentication) |
| `businessmapapi-import` | compares two same-name Businessmap columns with a paginated board import | `WEKAN_LIVE_BUSINESSMAP_URL`, `WEKAN_LIVE_BUSINESSMAP_TOKEN` (API key), `WEKAN_LIVE_BUSINESSMAP_BOARD` (numeric ID) |
| `plannerapi-import` | compares Planner tasks and checklists across populated buckets | `WEKAN_LIVE_PLANNER_TOKEN` (Graph access token), `WEKAN_LIVE_PLANNER_PLAN` (plan ID) |
| `meistertaskapi-import` | compares project tasks with two same-name sections | `WEKAN_LIVE_MEISTERTASK_TOKEN`, `WEKAN_LIVE_MEISTERTASK_PROJECT` (numeric project ID) |
| `teamworkapi-import` | checks subtasks, assignee data and two same-name task-list mappings | `WEKAN_LIVE_TEAMWORK_URL`, `WEKAN_LIVE_TEAMWORK_TOKEN` (API key), `WEKAN_LIVE_TEAMWORK_PROJECT` (numeric project ID) |
| `trello-members` | checks member Sync for assigned and unassigned cards | `WEKAN_LIVE_TRELLO_KEY`, `WEKAN_LIVE_TRELLO_TOKEN` (read and account scopes), `WEKAN_LIVE_TRELLO_LIST` (list ID) |
| `basecamp-import` | reads and parses the selected or first project and can compare a List Sync read | `WEKAN_LIVE_BASECAMP_ACCOUNT`, `WEKAN_LIVE_BASECAMP_TOKEN`; optional `WEKAN_LIVE_BASECAMP_PROJECT`, `WEKAN_LIVE_BASECAMP_REQUIRE_BOTH_TOOLS=1`, `WEKAN_LIVE_BASECAMP_COMPARE_SYNC=1`, `WEKAN_LIVE_BASECAMP_SYNC_MAPPING` (column ID or `todos/<list ID>`), `WEKAN_LIVE_BASECAMP_ATTACHMENT_TASK` (task ID for metadata comparison), `WEKAN_LIVE_BASECAMP_CHECKLIST_TASK` (task ID for checklist comparison), `WEKAN_LIVE_BASECAMP_COMMENT_TASK` (task ID for comment comparison), and `WEKAN_LIVE_BASECAMP_MEMBER_TASK` with `WEKAN_LIVE_BASECAMP_MEMBER_VISIBILITY` (`visible`, `partial` for mixed addresses, or `empty`) |
| `googletasks-import` | all task lists - read only | `WEKAN_LIVE_GOOGLE_TASKS_TOKEN` (tasks.readonly) |
| `focalboardapi-import` | checks board discovery, imported fields and List Sync planning | `WEKAN_LIVE_FOCALBOARD_URL`, `WEKAN_LIVE_FOCALBOARD_TOKEN`, `WEKAN_LIVE_FOCALBOARD_BOARD` (board ID) |
| `quireapi-import` | checks cursor pagination, nested subtasks and separate completed status mappings | `WEKAN_LIVE_QUIRE_TOKEN`, `WEKAN_LIVE_QUIRE_PROJECT` (project OID) |
| `zenkit-import` | checks pagination, dates, labels, parent links and dependencies for more than 100 active entries | `WEKAN_LIVE_ZENKIT_TOKEN`, `WEKAN_LIVE_ZENKIT_COLLECTION` (collection short ID) |
| `youtrackapi-import` | checks issue pagination, labels, completion, comments, and limited visibility | `WEKAN_LIVE_YOUTRACK_URL`, `WEKAN_LIVE_YOUTRACK_TOKEN`, `WEKAN_LIVE_YOUTRACK_LIMITED_TOKEN`, `WEKAN_LIVE_YOUTRACK_PROJECT` (project database ID) |
| `googlekeep-import` | all notes - read only | `WEKAN_LIVE_GOOGLE_KEEP_TOKEN` (keep.readonly, Google Workspace) |

The import tests only read. The GitLab test writes, to the scratch issue it
creates and removes.

## Jira Cloud attachment visibility

Use an existing issue that anonymous visitors can read. The issue should
have two nonempty attachments. Put one on the issue where anonymous
visitors can download it and one on a restricted comment. Use a test
account that can read both files. Set the variables in the table and run
`node releases/live-tests/run.mjs jira-cloud-attachment-visibility`.
The check asks for one byte from each attachment with and without the
credential. It discards the response bodies and rejects redirects.
The check also verifies that the issue itself is readable anonymously.

To check a private project too, set both `WEKAN_LIVE_JIRA_PRIVATE_ISSUE`
(an issue key in a different project) and `WEKAN_LIVE_JIRA_PRIVATE_ATTACHMENT`
(a third attachment ID on that issue). The same account must be able to
read the project, issue and file. Each anonymous read must return HTTP
401, 403 or 404. The log says when this check was omitted.

Then run List Sync with attachments selected for both projects. On fresh
cards, verify that only the public file is copied. Repeat Sync and check
that no second copy appears. The read-only check does not run List Sync.

## OpenProject custom-field arrays

Set `WEKAN_LIVE_OPENPROJECT_REQUIRE_SCALAR_ARRAY=1` when running
`openproject-custom-field-objects` to require a visible custom-field array
containing a number, boolean or null. The check compares the imported values
and their order with the source, then checks the JSON round trip and Sync
planning. It fails instead of passing on an unrelated object field.
The Chromium List Sync spec also exercises typed arrays with a simulated
OpenProject response; that fixture does not replace this real-service check.

## OpenProject List Sync UI

For the Chromium test in `list-sync-time-estimates.e2e.js`, set
`WEKAN_LIVE_OPENPROJECT_URL`, `WEKAN_LIVE_OPENPROJECT_TOKEN`,
`WEKAN_LIVE_OPENPROJECT_PROJECT` and
`WEKAN_LIVE_OPENPROJECT_UI_WORK_PACKAGE`. The last two are numeric IDs.
Use a dedicated scratch project containing only that open work package: the test
changes its title and restores it afterwards. It checks initial sync and a source
update via the list popup. The WeKan server must be allowed to reach the
OpenProject host, including `LIST_SYNC_ALLOWED_PRIVATE_HOSTS` when applicable.
Without the work package variable the test is skipped. Run it with
`./build.sh --playwright-spec list-sync-time-estimates.e2e.js chromium`.

## OpenProject calculation recovery

Use a test work package whose calculated field returns an error. Add
`WEKAN_LIVE_OPENPROJECT_CALCULATION_WORK_PACKAGE` (numeric work package ID)
and `WEKAN_LIVE_OPENPROJECT_CALCULATED_FIELD` (for example `customField7`)
to the variables for `openproject-custom-field-objects`. Run the check and
wait for its prompt before correcting the calculation in OpenProject.

The check reads that work package every five seconds, up to 300 seconds by
default. Set `WEKAN_LIVE_OPENPROJECT_CALCULATION_WAIT_SECONDS` to an integer
from 1 to 900 to change the wait. When OpenProject returns a numeric value
without a calculation error, the check verifies that List Sync planning
clears the saved error on the same WeKan card and keeps unrelated records
the response still omits.

## YouTrack import and Sync

Use a project that spans at least two issue pages and includes a resolved
issue, an unresolved issue, a tagged issue, and an unrestricted comment.
Include issues with the same state name in two workflow fields and an issue
with an explicitly empty state field. The check compares the IDs returned
by those mappings with the full project snapshot.
Give the second token access to the project and only some of its issues.
Keep the project stable during the check. Run
`node releases/live-tests/run.mjs youtrackapi-import` with the variables
listed above. The check reads from YouTrack and compares import and Sync
plans locally.

In WeKan, run List Sync on an imported list before and after renaming an
issue, reopening it, changing a tag, and editing a comment. Confirm that
the existing card and comment are updated. Map two values of the same
state field, including an explicit empty value, to separate lists. Change
the issue's value and Sync the destination list. Check that the card moves
with the same ID and that its comments stay attached. Check that a card
mapped through a different state field stays in its own list. Run Sync
with the limited token and confirm that WeKan keeps the cards the token
cannot see.

## Zenkit import and Sync

Use a collection with more than 100 active entries, a child with an active
parent, a dependency between active entries, and a card with a label and
due date. Include two stages with the same name and at least one item in
each, plus an item with an explicitly empty Stage field. Include a
secondary category that matches only some active entries. The check
compares each mapping with the full collection snapshot.
Run `node releases/live-tests/run.mjs zenkit-import` with the
collection short ID and read token. Then run List Sync in WeKan and confirm
that renaming the source entry updates the existing card and that reduced
source visibility preserves it.

## OneNote import and Sync

With a Graph token that has Notes.Read, set `WEKAN_LIVE_ONENOTE_NOTEBOOK`
to the test notebook ID. The default is the first visible notebook.
Use two sections with the same name, one inside nested section groups.

1. Set `WEKAN_LIVE_ONENOTE_SECTION` and `WEKAN_LIVE_ONENOTE_PAGE` to
   the source section and original page IDs. Run
   `node releases/live-tests/run.mjs onenote-import`. This compares
   notebook and section reads without logging names or IDs.
2. Import the notebook, map the sections and record the WeKan card URL.
   Add a local note. Before the first Sync, rename and move the page
   in OneNote. Change only the section ID and repeat the check.
3. If the original ID is absent, confirm the new ID in Graph and check
   that the original card stays in place. If the ID is unchanged, sync
   the origin then the destination. Check the original card URL, new
   title and local note.
4. Copy the page into the destination. Set `WEKAN_LIVE_ONENOTE_PAGE`
   to the current page ID and `WEKAN_LIVE_ONENOTE_COPY` to the copy ID.
   Repeat the check and confirm that Sync creates a separate card.

## Quire import and Sync

Use a project that returns multiple task pages, a subtask under another
subtask, and tasks in two statuses with distinct values of 100 or above.
Run `node releases/live-tests/run.mjs quireapi-import` with the project OID
and a read token. The check compares both status-scoped reads with the
complete project snapshot. Keep the fixture stable during the check.

For a small project, set `WEKAN_LIVE_QUIRE_SUBTASK_OID` to a subtask
with a visible parent, dependency and comment. This requests comments for
every task and compares the selected discussion and dependency links with
the status read. Keep two completed statuses populated throughout the test.

Import the project and map two completed statuses and one open status.
Record the card URL and add a local note. Before the first Sync, rename
the subtask in Quire, edit its comment, clear its date and labels and move
it between completed statuses. Sync the old status first. Verify the
destination keeps the card URL, local note, parent and dependency, and
updates the comment once. Reopen the subtask and check the same card and
comment in the open list. Repeat the read-only check after each move.

## Focalboard import and Sync

Run `node releases/live-tests/run.mjs focalboardapi-import` once with a
standalone Focalboard server and once with a Mattermost Boards plugin URL,
including the plugin prefix. Use a board with a card that has the first board
date property set, a select label and a completed checkbox. Include two
columns with the same name and at least one card in each, plus a card
with no column value. Include a secondary select or multi-select option
that matches only some cards.

The read-only check exercises board discovery, fetch, parsing and Sync
planning, then compares the mapped columns and secondary filter with the
complete board.
Keep the board stable during those reads. In WeKan, also import the board, configure a list mapping with date,
label, checklist and comment fields enabled. Rename a source card, edit
one of its comments and run Sync again. Check that the existing card and
comment update, the card retains its mirrored fields and comments written
in WeKan are preserved. In Board Settings, find the Focalboard board,
then find its lists and map two source columns to separate WeKan lists.
Use columns with the same name to verify that each mapping follows its
source option ID. Also open Sync from a single list, find and select the
Focalboard board, then use **Search · Lists** to choose a column. Verify that
a secondary select or multi-select value can also scope the list.

## Azure DevOps Boards import and Sync

Use a test project containing work items in custom states, including one in a
completed category. Include work items from two types with the same state name
to check both mappings. Run `node releases/live-tests/run.mjs azuredevopsapi-import`
with a personal access token that can read the project and its work items.
Keep the source project unchanged during the check so the full and filtered
reads can be compared. Set `WEKAN_LIVE_AZURE_DEVOPS_REQUIRE_SHARED_STATE=1`
to require two populated mappings with the same state name. The scoped
reads also compare dates, completion and tags with the full project.

1. Import the project through the WeKan import wizard and check that each
   work item lands in its state list with the expected completion flag.
   The read-only check also verifies that distinct type and state pairs
   use separate imported list names.
   Connect two imported state lists for the same work item type. Enable
   title, description, dates, completion, labels and spent time. Before
   the first Sync, note a card ID and add a local label and description
   edit. In Azure DevOps, rename the item, replace its tags, clear its
   due date, update Completed Work and move it to the completed state.
   Sync the origin and then the destination. Verify that the original
   card moved with its local edits, new title, replacement tags, cleared
   date, updated hours and completion flag.
2. On a separate WeKan test board, map the whole project to a single list
   through Board Settings → Sync. Select Dates and Labels in List Sync and
   run Sync to create the cards. Record the ID of one card to verify it
   stays the same on subsequent runs.
3. In Azure DevOps, change that work item's start date, due date, and tags.
   Run Sync and check that the existing card reflects the changes. Run Sync
   again and verify that it reports no further changes to those fields.
4. Remove the token owner's read access to a work item while leaving the
   project and another work item readable. Run Sync again and verify that
   the existing WeKan card for the inaccessible item stays in place. If the
   service refuses the snapshot, check that Sync reports the error and the
   previously synced cards remain in place.

On a separate board, choose a project in Board Settings → Sync and look up its
work item states. Map two work item types that share a state name to different
lists. Run List Sync and verify each list only receives the work items of its
selected type and state. If an Azure DevOps administrator renames a work item
type or state, choose the new target for that list. On this test board,
also map a second state for one of the work item types. Record a linked
card's ID and add a local comment. Change the work item's state in Azure
DevOps, then run Sync for the destination list. Check that the card moves
with the same ID and comment, and that running Sync for either list again
does not create another card. Repeat with a token that cannot read the
item and check that its card stays in place.

## TickTick import and Sync

Use a test Kanban project with tasks in at least two columns and an unassigned
task. Run `node releases/live-tests/run.mjs ticktickapi-import` with a
`tasks:read` OAuth token. Leave the project unchanged while the script compares
the project and column reads. Set `WEKAN_LIVE_TICKTICK_UNDATED_COMPLETED_TASK`
to a completed task without a due date in a mapped column to verify that
both reads produce an undated, completed card.

1. Import the project and check that assigned tasks land in their columns and
   the unassigned task lands in **Tasks**. Connect two imported columns
   with the same name by their distinct IDs. On an open task with a due
   date, record the card ID and edit its description in WeKan. Before
   the first Sync, rename the task in TickTick, clear its due date, move
   it to the other column and complete it. Sync the origin and then the
   destination. If TickTick returns the completed task, check that the
   original card moved with its local description, new title, completion
   flag and no due date. Verify the unassigned task stayed in **Tasks**.
   Map **Tasks** to `project/~`, clear the column on a visible task and
   sync again. If TickTick returns a null or empty `columnId`, check that
   the same card moved to **Tasks** with its local description. If the
   field is missing, verify that the card stayed in its previous list.
2. On a separate WeKan test board, map two lists to distinct TickTick columns
   in **Board Settings → Sync**. Run Sync and check that each list contains
   its column's tasks. Record one existing card ID.
3. Complete that task and run Sync again. If TickTick still returns the task,
   check the completion flag on the same card. If the task disappears from the
   API response, check that the card stays in place. Reopen the task and
   verify that the same card reflects the open state when TickTick returns it.
4. Move a task to the other column and Sync the WeKan destination list.
   Verify that the task is returned only under the destination column,
   that its card keeps the recorded ID and local data, and that running
   Sync for either list again does not create another card. Remove the
   task's column and verify that column Sync leaves its card in place.

## Plane import and Sync

Use a test API v2 project with two workflow states. Choose a work item with
a parent and a second token that can see other items in both states but
cannot see the selected work item. Set these environment variables:

| Variable | Value |
| --- | --- |
| `WEKAN_LIVE_PLANE_URL` | HTTPS API server URL followed by the workspace slug |
| `WEKAN_LIVE_PLANE_TOKEN` | API key with access to the project and selected work item |
| `WEKAN_LIVE_PLANE_LIMITED_TOKEN` | API key with the restricted view |
| `WEKAN_LIVE_PLANE_PROJECT` | Project UUID |
| `WEKAN_LIVE_PLANE_WORK_ITEM` | Selected work item UUID |
| `WEKAN_LIVE_PLANE_STATE` | UUID of the work item's current state |
| `WEKAN_LIVE_PLANE_OTHER_STATE` | UUID of the other state |

Run `node releases/live-tests/run.mjs planeapi-import`. The read-only check
compares both state reads with the project import and verifies that the
restricted read can see an item in the current state without seeing the
selected work item. Keep the project stable during each run.

1. Import the project with the work item and its parent in the same state.
   Map the two imported lists to their states and enable title, description,
   dates, completion, labels and **Subtasks**. Record the card URL and add
   a local description edit.
2. Before the first Sync, rename the destination state and move the work
   item there in Plane. Rename the item, clear its target date and remove
   its labels. Check these changes on the original card after step 3. Swap
   the two environment state values and rerun the read-only check. Confirm
   WeKan still offers the renamed state under its original UUID.
3. Sync the old list first and confirm the card stays in place. Sync the
   destination with the limited token and check again. Restore the full
   token and sync the destination. Verify the same card URL, local edit,
   and parent link. Sync both lists again and check for duplicates.

## Fizzy import and Sync

Use a test board with open, closed and postponed cards, a populated custom
column, and cards with steps, comments and assignees. Run
`node releases/live-tests/run.mjs fizzyapi-import` with the account URL
including its numeric path and a token that can read the board. Set
`WEKAN_LIVE_FIZZY_VERIFY_CAPPED_ASSIGNEES=1` to check a card with more
than five assignees whose email addresses are visible to the token. The check
expects to discover more than five addresses while reporting the assignment
snapshot as incomplete.

1. Import the board and check each card state and its imported steps,
   comments and assignees. Include a card with more than five assignees.
   Check the Sync preview for incomplete assignee data when someone is
   missing from the board's access directory.
2. On a separate WeKan test board, map two lists to distinct Fizzy columns.
   Rename one column and move a card between the columns. Verify that lookup
   reports the new name for the same ID and that the scoped API reads report
   the moved card only in the destination.
3. Repeat with published cards containing attachments on both disk-backed
   and CDN-backed Fizzy test installations. Set
   `WEKAN_LIVE_FIZZY_ATTACHMENT_CARD` to a Fizzy card ID to verify the board
   and mapped column reads return the same attachment inventory. Run it
   before and after the move. Repeat with the column cleared and `board/~`
   mapped to a separate list. Confirm Fizzy returns `column: null` and keep
   another open card in a named column. Check in WeKan that the card ID and
   steps survive, and that the copied files open and match the originals.

## Microsoft Lists import and Sync

Run `node releases/live-tests/run.mjs mslistsapi-import` with a SharePoint
list spanning at least two pages. Set `WEKAN_LIVE_MSLISTS_CHOICE_COLUMN`
to a choice column UUID to compare the item IDs in two case-sensitive
choice mappings and an empty mapping with the full-list read. Populate
both choices, such as `Review` and `review`, and include an item whose
field Graph returns as null. When this is the recognized status column,
the check compares imported mappings and item placement with Board Sync
discovery. Include an unused choice. Repeat with one missing status to
check the whole-list fallback. Keep the fixture stable during each run.
To verify card movement, separately change an item’s choice in SharePoint
and run Sync on the destination WeKan list.

## Jira Cloud description

Run `node releases/live-tests/run.mjs jira-cloud-description` with an issue
key whose description contains an embedded link, inline media, a Jira
link with managed metadata, and block link cards inside an expandable
section and a table cell. The check reads the issue, prepares an edit
locally, and confirms that WeKan preserves those nodes in its outgoing ADF.
Include an embedded link inside an expandable section to verify that its
layout and position are preserved alongside other media in the section.
To check alignment separately, set `WEKAN_LIVE_JIRA_ALIGNMENT_ISSUE`
to an issue with centered and end-aligned text, including a heading,
a paragraph and text in a table cell. With this variable set, the check
uses the alignment issue and verifies the marks at their original
positions after preparing a local edit.

Set `WEKAN_LIVE_JIRA_INDENTATION_ISSUE` to check indentation separately.
Use at least two indentation levels, including an indented heading,
paragraph and table cell. The indentation issue takes precedence when
both optional issue keys are set.

Set `WEKAN_LIVE_JIRA_TASK_ISSUE` to select the task check ahead of all
other description checks. Include two adjacent task lists, open and
completed tasks, and a nested task with at least two paragraphs.
Start every task paragraph with plain text. The check adds a paragraph
before the description and prefixes each task paragraph with `Verified `
locally. It compares task IDs, states, nesting, positions and paragraph
boundaries for both an update and a new issue export. Neither operation
sends changes to Jira.

Set `WEKAN_LIVE_JIRA_PANEL_EMPHASIS_ISSUE` to check a panel paragraph with
three consecutive formatted text runs covering strikethrough, bold and
italic. The check edits the middle run locally and compares the resulting
text, marks and panel positions. Only the task issue takes precedence.

Set `WEKAN_LIVE_JIRA_SMALL_TEXT_ISSUE` to an issue with small paragraphs in
a panel, a list item, an expandable section and a disclosure inside a
table cell. Start each small paragraph with plain text. The check adds
`Verified ` to each one locally and compares the resulting text, size
and position without writing to Jira. This key takes precedence over
indentation, alignment and the main description key. Clear the panel,
external media and caption keys to select this check.

Set `WEKAN_LIVE_JIRA_PANEL_ISSUE` to check panels separately. Include a
code block, divider, and block link card in panels both inside and outside
a table. Enable wrapping and hide line numbers on at least one
panel code block. The check makes a different local edit in each code
block and compares its contents, position and display settings.
Include a divider in a table cell’s expandable section. The panel
issue takes precedence over the alignment, indentation, and main description keys.

Set `WEKAN_LIVE_JIRA_EXTERNAL_MEDIA_ISSUE` to check external media separately.
Use an issue with an external media block inside an expandable section and
another inside a table cell. The check compares the original media blocks
and their positions after preparing the edit. The external media issue takes
precedence over the panel, indentation, alignment, and main description keys.

Set `WEKAN_LIVE_JIRA_CAPTION_ISSUE` to check captioned images. Use an issue
with captioned images at the top level, in an expandable section, and in
a table cell. The check compares the entire image and caption at their
original positions. This issue key takes precedence over the other keys.

To verify Jira accepts the write, separately use a scratch issue and run
the write-back from WeKan.

## Jira Data Center description

Run `node releases/live-tests/run.mjs jira-data-center-description` with an
issue containing a linked thumbnail in a wiki table. Use an attached image
with spaces and Unicode in its filename, a colored border, and a hover title.
The check reads Jira’s rendered description, verifies that a table cell
contains a linked image, and prepares a local edit that preserves the source
markup. Use a scratch issue to confirm live write-back separately.

To check comments too, set `WEKAN_LIVE_JIRA_DC_ATTACHMENT_ISSUE` to an issue
with two attachments sharing a filename, a uniquely named file, and a
uniquely named preview image.
Include a comment with an inline image named by the duplicate filename, a
wiki file reference to the unique filename, and a link to one duplicate
attachment’s exact download URL. Include a wiki table in a comment with a
site-relative link to an attachment’s download URL and a clickable preview
using `[!Preview.png|thumbnail!|/path/to/attachment]`. The check uses
placeholder WeKan links to verify how the importer resolves those
references, including both destinations in the clickable thumbnail.

To test whether Jira renders nested multiline quotes, set
`WEKAN_LIVE_JIRA_DC_NESTED_QUOTE_ISSUE` to a separate issue whose wiki
description is exactly this fixture:

```text
{quote}
Outer before
{quote}
Inner first

Inner second
{quote}
Outer after
{quote}
```

The check reads the raw description and rendered HTML and verifies that the
inner paragraphs and surrounding outer text are inside their respective
blockquotes. This checks the renderer on the selected instance.

## Jira project metadata

Run `node releases/live-tests/run.mjs jira-project-metadata` once for a Jira
Cloud project and once for a Jira Data Center project. Use a project with a
selected custom avatar. For Cloud, also configure a project default, an
organization default, and one or more permitted classification levels. The
read-only test compares the imported selection and Cloud classification IDs
with the API responses and checks the exported project's metadata.

To check Jira Cloud field configuration instead, set
`WEKAN_LIVE_JIRA_FIELD_SCHEME=modern` or `WEKAN_LIVE_JIRA_FIELD_SCHEME=legacy`
when running the same command. For modern mode, use a project with an
admin-readable Field Scheme, a field restricted to a work type, and at least
one work-type override of its required setting. For legacy mode, use a
company-managed project where the modern API is unavailable and a legacy
field configuration identifies a work type and at least one required
or optional field. Each mode verifies the imported settings and JSON export.

## Businessmap import and Sync

Use a test board with more than 200 active cards, two populated columns
sharing a name, multiple lanes, archived and completed cards, tags, plain
comments, subtasks, a parent card and a dependency. Set the account URL to
your HTTPS kanbanize.com site. Run
`node releases/live-tests/run.mjs businessmapapi-import` while the board
is stable. This read-only check compares the first pair of populated
same-name columns with the board import. It skips profiles and file
downloads. A column read can confirm parents in that column only.

1. Import the board and map those two columns by ID. Choose a destination
   swimlane. Record a linked card URL, add a local note and edit a
   checklist item title in WeKan.
2. Before the first Sync, rename and complete the card in Businessmap,
   clear its deadline and tags, finish the subtask and move the card.
   Sync the old column first, preview the destination and then sync it.
3. Check the original URL, destination swimlane, title, completion, cleared
   date and labels, local note, parent and dependency. Verify that the
   checked item kept its local title. Move the card back and reopen it.

## Microsoft Planner import and Sync

Use a basic plan visible to a work or school account. Populate at least
two buckets and include a finished task, a category, a due date and a
checklist. Run `node releases/live-tests/run.mjs plannerapi-import`.
The read-only check compares the plan with each populated bucket and
reports the number of bucket and task pages. If the plan includes tasks
with a null bucket ID, it also compares the `planID/~` mapping.
To verify pagination, check
that both counts exceed one. Keep the plan unchanged during each run.
This check reads task details and skips user profiles and attachments.

1. Import the plan. Map two buckets, including a pair with the same name.
   Select titles, dates, completion, labels and checklists. Record the card
   URL and edit a checklist item title in WeKan.
2. Before the first Sync, rename and complete the task in Planner, clear
   its due date and categories, check the item and move the task. Sync
   the original list first. Preview and sync the destination. Verify the
   original card URL, new task title, completion, cleared date and labels,
   and one checked item with the local title.
3. Repeat with restricted task details and verify the checklist survives.
   Restore access. On a scratch plan, enable write-back and edit the card
   title. Confirm that only syncing the destination updates Planner.

## MeisterTask import and Sync

Use an account with at least two visible projects. Choose a small test
project with two populated sections sharing a name, a subtask with its
own subtask, a completed task, a label, a comment and a finished work
interval. Run `node releases/live-tests/run.mjs meistertaskapi-import`.
The read-only check compares the first two populated sections sharing
a name with the project import. Keep tasks unchanged during the check.

1. Import the project and map the sections by ID. Select titles, due
   dates, completion, subtasks and labels. Record the parent and child
   card URLs. Add a local note to the child in WeKan.
2. Before the first Sync, rename and complete the child in MeisterTask,
   remove its due date and labels, then move it to the other section.
   Sync the origin first. Check that the parent stays there.
3. Preview and sync the destination. Verify the same child URL, parent
   link and local note, the changed title and completion, and the cleared
   date and labels. Enable write-back on the test lists and edit the
   title locally. Confirm that syncing only the origin leaves the remote
   title unchanged and syncing the destination updates it.

## Teamwork import and Sync

Use a test project with two populated lists sharing a name, a subtask with
a visible parent, and a task with a visible assignee email in one of those
lists. Run `node releases/live-tests/run.mjs teamworkapi-import`.

1. Import the project into WeKan. Check that the lists are distinct, the
   subtask links to its parent, and the assignee name appears.
   Record both card URLs. On this imported board, map both lists by ID.
   Select titles, descriptions, due dates, completion, labels and subtasks.
   Before the first Sync, add a local note to the subtask description.
   In Teamwork rename and complete the parent, remove its due date and
   tags, and move both tasks to the other list. Sync the origin first,
   then the destination. Check both URLs, the parent link and local note.
   Confirm that the parent shows the new title and completion state and
   that its old date and tags are gone.
2. On a separate WeKan test board, map the two lists by ID. Enable Members
   and Subtasks, then verify the assignee and parent links after Sync.
3. Edit a linked test card's title and completion state in WeKan with
   write-back enabled. Verify the edits in Teamwork and run Sync again
   to check that the state stays consistent.
4. Record the card URL and move the source task to the other Teamwork list.
   Sync the old list first and confirm that the card stays in place. Sync
   the destination and check the same card URL, subtask links, and local
   edits. Edit its title and verify that write-back uses the destination.
   Keep at least one task in each list for the read-only check.

## KanbanFlow mapped columns

On a scratch board, put tasks in at least two swimlanes of the destination
column and enough tasks in one swimlane to require another page.
Set `WEKAN_LIVE_KANBANFLOW_COLUMN` to the destination column ID and run
`node releases/live-tests/run.mjs kanbanflow-import`. Keep the board unchanged
during this read-only check, which compares stable task IDs and swimlanes in
the mapped read with the whole-board read.

In WeKan, map the two columns to different lists. Sync the origin, add a
local checklist, and record the card URL. Move the source task, then Sync
the origin before the destination. Verify that the card still opens at
the same URL and retains the checklist in the destination list.

## KanbanFlow member Sync

On a test board, give a task a responsible user and a different collaborator
with visible email addresses. Leave another task unassigned. Set
`WEKAN_LIVE_KANBANFLOW_VERIFY_MEMBERS=1` and run
`node releases/live-tests/run.mjs kanbanflow-import`.

Map the test board to a WeKan list with Members enabled. Run Sync, change the
responsible user and collaborator in KanbanFlow, then run Sync again. Check
that the linked card shows the new members. Clear both assignments on the
source and verify that the synced members are cleared in WeKan.

## Trello member Sync

Use an open test list with one card assigned only to the token owner, one
assigned only to someone else, and one unassigned. Run
`node releases/live-tests/run.mjs trello-members` with a token that can
read the list and the owner's account profile.

In WeKan, map the list and enable Members. Run Sync and check that the owner
maps to the WeKan account with the matching email. A card assigned only to an
unresolved member should keep its existing WeKan members. Clear the source
assignment on the owner-only card, run Sync again, and check that the synced
member is removed.
