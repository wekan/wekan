# [Big Picture Roadmap](../../../../../FUTURE.md): Import/Export/Sync with WeKan

## What it is

**List sync** keeps a WeKan list in step with an external tracker: a list is
marked as synced from Jira, GitHub, GitLab, Gitea, Forgejo or another source,
and every 15 minutes WeKan fetches the source's items and creates, updates or
archives the list's cards to match, never deleting one. This page also holds
the big-picture roadmap of importing, exporting and syncing with WeKan: what is
implemented, the historical issues and the wishes.

## Read more

- [Wikipedia: Data synchronization](https://en.wikipedia.org/wiki/Data_synchronization)
- [Wikipedia: Jira (software)](https://en.wikipedia.org/wiki/Jira_(software))
- [Big Picture Roadmap](../../../../../FUTURE.md)
- [Import / Export with other tools](External-Tools.md)
- [Format coverage](Format-Coverage.md)

## How to use it

1. Open the list's menu (☰ at the list header), then **Sync**
   (`js-list-sync`). You can also open **Board Settings → Sync** and choose
   a writable list on the current board.
2. Choose the **Source**, and fill in the **URL**, the **Project key** and the
   **Credential** the source needs. The credential is write-only: it is never
   sent back to the browser.
3. Tick **Sync enabled** and click **Save**. The list is then synced every 15
   minutes by the account that saved it; **Sync now** runs it at once, and
   **Stop syncing** ends it.

For a public GitHub repository, enter `owner/repo` and leave the token
blank. If the same repository already has a saved token, leaving the
field blank keeps that token.

Jira and OpenProject API imports retain the source issue or work package
ID on their cards. When an imported list corresponds to a single source
status, List Sync pre-fills that status ID. Review the project and status
before saving.
On an imported board, **Board Settings → Sync** shows the lists that can
be configured together. Enter the project's credential once or leave it
blank to reuse your saved import credential. Each listed status becomes
its own List Sync filter. Lists with existing Sync settings can still be
edited individually.
For manual setup, expand **Source** in the same popup. Choose Jira or
OpenProject and enter the project details and credential. Fill in the
status IDs beside the lists you want to configure and leave other lists
blank. Use a different status for each selected list.
Use **List what can be imported** to find projects, then choose a
project and run the lookup again to find status IDs by name. Jira
shows statuses for the selected project. OpenProject shows its
instance-wide status catalog. When an issue or work package moves between
mapped statuses in the same project, Sync on the destination list moves the
existing WeKan card and keeps its local data. New API imports remember
the original title and description. If the source title changes before the
first Sync and you edited the description locally, the card keeps both
changes. Conflicting edits to the same field need review. Descriptions
with generated Jira link footers or rewritten attachment links may also
require review. The old list retains a missing card until a destination
mapping confirms the move. Saved-query and
whole-project lists keep their own cards.
To map saved queries, select **Filter**, choose the project, and select
**List what can be imported** again. Start typing the saved filter or query
name in a list's mapping field and choose a suggestion. You can also enter
its ID directly.
Jira Cloud shows filters available to your account, Jira Data Center shows
your favorites, and OpenProject shows saved queries for the selected project.
Use distinct queries whose results do not overlap if the same source item
should appear only once.
If OpenProject still links to another page after returning the reported
number of work packages, Sync stops before applying the results to that
list. This also applies to status mappings and whole projects.
For imported column mappings, Board Sync leaves configured lists blank.
It also leaves a suggestion blank if another writable list already uses
the target or has the same import hint. Archived lists are ignored.

Board setup rejects a mix of statuses and filters for the same project.
For GitHub, enter `owner/repo` for a whole repository, `owner/repo/7`
for milestone number 7, or `owner/repo/none` for issues without a milestone.
Board Sync offers `milestone=none` in the milestone lookup. You can use it
alongside numbered milestones. Sync stops if GitHub omits the milestone
field or returns an assigned issue for that filter.
Distinct milestones in the same
repository can map to separate lists. Choose either the whole repository
or milestone mappings for that repository.
Leave the credential blank for public repositories or enter one token
with read access to all the selected repositories. Existing list Sync
settings are kept.
For GitLab, leave the URL blank for GitLab.com or enter your server URL.
Enter one token with read access to all the selected projects. Enter a
numeric project ID or full namespace path for a whole project, or append
a project milestone's global ID, such as `group/project@42` or `123@42`.
Use the same project identifier for all its lists. You can map distinct
milestones in a project to separate lists. Use `group/project@none`
or `123@none` for issues without a milestone. This uses the GitLab
[project issues filter](https://docs.gitlab.com/api/issues/#list-all-project-issues)
`milestone_id=None`.
To find GitHub or GitLab milestones by name, enter the repository or
project in the lookup field and select **List what can be imported**.
Then start typing a milestone title in a list's mapping field. For a public
GitHub repository, enter the repository path and leave the token blank.
For Gitea or Forgejo, enter the server URL and one API token with read
access to the selected repositories. Enter `owner/repo` for a whole
repository or `owner/repo@7` for milestone ID 7. To look up milestone
titles, enter the repository in the lookup field and select
**List what can be imported**. Each scoped Sync reads the repository's
issue pages and selects issues assigned to the configured milestone ID.
Use `owner/repo@none` for issues without a milestone. Sync stops if the
server omits the milestone field. GitLab, Gitea and Forgejo all offer
`milestone=none` in the milestone lookup.
For GitHub, GitLab, Gitea and Forgejo, use the same repository path
or project ID for every milestone mapping. When an issue changes
milestone, the destination list moves the existing card on its next
Sync. This includes issues moving to or from the list for issues without
a milestone. A missing issue stays in its current list until a mapped
destination confirms it. Whole-repository lists keep independent cards.

For GitHub, GitLab, Gitea and Forgejo, enter a token and use
**List what can be imported** to display repositories the token can
list. GitLab lookup lists projects the account belongs to. You can
still paste a repository path directly, including public GitHub
repositories without a token.
For Trello, enter the API key and token once. Use **List what can be
imported** to look up open Trello lists, then fill in one Trello list
beside each WeKan list you want to configure. You can also enter a
Trello list ID directly.
For Google Tasks or Microsoft To Do, enter one access token and use the
same lookup to choose an individual task list for each selected WeKan
list. Enter the exact list ID when filling it in manually.
For ClickUp or Asana, the lookup lists ClickUp lists or Asana projects.
Choose a ClickUp list and look up its statuses to map WeKan lists by
`list/status` ID. Direct API imports suggest a status only when every
task in the column identifies the selected list as its home and the
list confirms the status ID. Columns with shared tasks or missing home
list IDs stay visible without a status suggestion.
Status mappings use the task's home list and move
the existing card when the destination confirms the new status. Missing
tasks stay in their current WeKan lists. Whole-list mappings include
shared tasks and block status mappings for the same ClickUp list.
Choose an Asana project and look up its sections to map individual
WeKan lists by `project/section` ID. A direct API import suggests the
selected project's sections in List Sync and Board Settings. To map
tasks outside a section, choose `section=null` or enter `project/~`.
Only an explicit null section in the selected project's membership
qualifies. WeKan skips the suggestion if those tasks span both **Done**
and **In Progress**, or share a list with another mapping.

A subtask without a membership in that project follows its nearest
ancestor with one, including when that ancestor has no section.
A subtask with its own membership keeps its own section.
When the destination confirms the
task's section, Sync moves the existing card within that project. Cards
for the task's other project memberships stay in their own lists. A
whole-project mapping blocks section mappings for that project.
Enter one access token and assign a different list or project to each
selected WeKan list. You can also paste its numeric ID directly.

After a Nextcloud Deck API import, Board Settings and List Sync suggest
the instance URL and the board and stack IDs, even for empty stacks or
stacks with identical names. Editing the fetched JSON clears these
suggestions. Enter your username and app password again to start Sync.
Use `boardID/stackID` beside each selected WeKan list, for example
`7/12`. Each mapping reads one stack. Existing whole-board Sync for the
same source board takes precedence over new stack mappings. After a card
changes stacks in Deck, syncing the destination moves the same WeKan
card, including across mapped swimlanes. Columns with identical titles
remain distinct by stack ID.

After importing a Planka board directly from the API, Board Settings
and List Sync suggest its server, board and list IDs. Lists with the
same name keep separate mappings. Archive and trash lists have no
mapping. Editing the fetched JSON clears the suggestions. Enter your
Planka username and password again when configuring Sync. Use
`boardID/listID` beside each selected WeKan list. Sync reads only the
selected Planka list. When a Planka card changes lists on the same board,
syncing the destination moves the existing WeKan card and keeps its
checklist items. With the corresponding write-back fields enabled on the
destination, pending edits and deletions follow the card. Sync checks
the card’s current Planka list before sending each write.
For KanbanFlow, enter one board's API token and use `boardID/columnID`
beside each WeKan list. Direct API imports suggest these IDs in List Sync
and Board Settings, even for columns with identical names. Editing the
fetched JSON clears the suggestions. Each mapping reads one column across
its swimlanes. When a task changes to another mapped column, the destination
sync moves the existing card and keeps its local checklist. New API imports
remember the original title and description, so the first Sync can apply
a rename or description edit made along with the move. A whole-board
mapping for the same source blocks new column mappings. Import and Sync
stop before applying changes if a requested continuation page is missing
or ambiguous, a cursor repeats, or the page limit is reached with more
tasks still to read.
Use the lookup to find boards for Deck and Planka, then choose a board
in **Project key** and run the lookup again to find its stacks or lists.
For KanbanFlow, the lookup goes directly to the token's board columns.
For Todoist, use an API token to look up projects. Choose a project and
run lookup again to assign its active sections by `project/section` ID.
After a direct API import, Board Settings and List Sync suggest these
IDs even when sections share a name. Choose `section_id=null` or enter
`project/~` in a separate list to sync tasks without a section. WeKan
reads all project task pages and includes only explicit null section IDs.
It rechecks membership before writing edits. A missing section ID does
not count as an empty one.

The imported **Inbox** can also contain project discussions and tasks
from inactive sections, so WeKan leaves that mapping for you to choose.
A Todoist section named **Inbox** gets its own numbered list and section ID.
Sync keeps the card when another mapped section confirms the move.
With archiving enabled, section Sync archives missing tasks only when
recent completion history confirms them and they have no active record.
A whole-project mapping blocks section mappings for that project. For
Linear, use an API token to look up teams. Choose a team and look up its
workflow states to map lists by `team/state` ID. When you import a team
directly from Linear, List Sync and Board Settings suggest the original
team and state IDs. States with the same name stay separate. Editing the
fetched JSON before import clears the suggestions. A whole-team mapping
blocks state mappings for that team. With two mapped states, Sync moves the same card when the destination
confirms the issue's new state. A missing issue stays in its current list.
For Teamwork,
enter the site URL and API key to look up projects. Choose a project
and look up its task lists before mapping WeKan lists by
`project/task-list` ID. A confirmed move between mapped task lists keeps
the same card and local data. The old list retains a missing task until a
destination confirms the move. A whole-project mapping blocks task-list
mappings for the same project.
For Quire and MeisterTask, enter one access token to look up projects.
Choose a Quire project and look up its task statuses to map lists by
`project/status` value. Sync follows the exact status value when a task
moves, including between two completed statuses. The same card keeps its
local edits, discussion, and existing links. A whole-project mapping blocks
status mappings for that project.
For MeisterTask, choose a project in **Project key** and run the lookup
again to find its sections. Assign each section to a separate WeKan list
using its `project/section` ID. Sync moves an existing task or subtask
when the destination confirms its section. An existing parent link stays
in place when the parent is outside the section. A whole-project mapping
for the same source blocks section mappings on that board.
For Fizzy, enter the account URL with its numeric account path and an
access token. Look up boards, then choose a board in **Project key** and
look up its columns. Assign a column using its `board/column` ID. Sync
keeps the existing card, checklist steps, and copied files when Fizzy
confirms the destination column. Choose `column=null` (`board/~`) to map
cards with an explicitly cleared column to a separate list, regardless
of their state. If Fizzy omits the column, the card stays in its current
WeKan list. A whole-board mapping blocks column mappings
for that Fizzy board.
For Businessmap, enter the HTTPS address of your account
on kanbanize.com and an API key. Look up boards, then look up the
selected board's columns. Map each WeKan list to a `board/column` ID
to sync cards from that column across swimlanes. When the destination
confirms the new column ID, Sync moves the same card into the mapped
WeKan list and swimlane and keeps local edits and links. A whole-board
mapping for the same source blocks column mappings.

After a Redmine API import, Board Settings and List Sync suggest the
server and project. A list also gets a status filter when its issues
agree on a single status ID unique to that list. Check the filter
before saving, especially if several statuses share a name.
Enter your Redmine API key again to start Sync. If an issue changes
status before the first Sync, the existing card follows it to the mapped
list. Sync can apply a rename, new tracker label, changed start date or
cleared due date while keeping a local note when the source description
is unchanged. Select the corresponding fields when setting up Sync.

For Taiga and Redmine, enter the server URL and a Taiga access token or
Redmine API key. Use the lookup to assign individual projects to WeKan
lists. For Taiga, select a project and look up its statuses for user
stories, tasks, issues, and epics. Assign a status using its
`project/resource/status` ID. A whole-project mapping blocks
status mappings for that project.

After importing an unchanged Taiga API document, open **Board Settings →
Sync**. Check the suggested server, project and status IDs before saving.
An empty user story column can have a suggestion. Lists shared by different
statuses stay blank, as do lists containing tasks, because imported tasks
follow their parent story or the default column. Map those lists manually
if you want to filter tasks by their own status. On the first Sync, WeKan
compares titles and descriptions with the values from the import. A rename
in Taiga updates the existing card and keeps a local description if the
Taiga description has not changed. Editing the fetched JSON
or selecting a file clears the connection details.

For Redmine, choose a project and look up its trackers, statuses and
[priorities](https://www.redmine.org/projects/redmine/wiki/Rest_Enumerations).
Map lists by status (`5/2`), tracker (`5/tracker-7`) or priority
(`5/priority-4`). For example, assign Normal and High to separate lists.
Choose one mapping scheme per project because an issue can match all
three filters. A whole-project mapping blocks all three schemes.
Tracker and priority Sync include open and closed issues, exclude
subprojects and stop if Redmine cannot confirm the filter or returns
an issue outside it. See Redmine's [project tracker lookup](https://www.redmine.org/projects/redmine/wiki/Rest_Projects)
and [issue filters](https://www.redmine.org/projects/redmine/wiki/Rest_Issues).

For Plane, enter the workspace URL and API key. Choose a project and
look up its workflow states. Map each WeKan list by its
`project/state` ID. A whole-project mapping blocks mappings for
that project's states. For Vikunja, enter
the instance URL and API token. Choose a project and look up its Kanban
buckets. Assign a bucket using the value offered by lookup. A whole-project
mapping blocks bucket mappings for that project. Manual buckets use their
`project/view/bucket` IDs. A task move between mapped manual buckets of
the same view keeps the WeKan card and its parent and dependency links.
Subsequent write-back uses the destination mapping. Filter-based buckets
can overlap. They require the Vikunja v2 task-list API and use a key
derived from the query and search term.
Renaming or reordering rules preserves a mapping. When a rule is edited,
removed, or duplicated, select a unique rule again before syncing.
After a Kanboard API import, Board Settings and List Sync suggest the
server, project and column IDs. Columns with identical titles keep
their own cards and work-in-progress limits. Empty columns also get
suggestions. Editing the fetched JSON clears the suggestions.

For Kanboard, enter the URL, username and API token to look up
projects. Choose a project and look up its columns, then map separate
WeKan lists using the `project/column` IDs. A whole-project mapping
blocks mappings for that project's columns. When a Kanboard task changes
to another mapped column, the destination sync moves the existing card.
It keeps local data and uses the new mapping for later write-back.

For Notion, enter an integration token to look up data
sources the integration can access, then assign them to selected
WeKan lists. Choose a data source and look up its Status options to
map lists by `data-source/status` ID. When the destination confirms the
new status, Sync moves the same card and keeps existing relation links.
A page missing from the response stays in its current list. A whole-source
mapping blocks status mappings for that source.
For Wrike, enter the API server URL and access token to look up folders
or projects. Choose a folder to look up account-wide workflow statuses
and custom status IDs reported by tasks in that folder and its descendants.
Map a WeKan list by its `folder/status` ID. Enter a space-specific custom
status ID manually when no task in the folder tree reports it.
When the destination confirms the new status, Sync moves the existing
card within that folder mapping and preserves its parent link. A task
missing from a status response stays in its current list. A whole-folder
mapping blocks its status mappings.
For monday.com, enter an API token to look up boards.
Choose a board and look up its groups. Assign each group to a WeKan
list using its `board/group` ID. A direct API import suggests active
groups in List Sync and Board Settings. Groups with identical names
stay separate. Subitems use the same group as their parent. Editing
the fetched JSON clears the suggestions.
A whole-board mapping blocks group
mappings for the same monday.com board. When a destination confirms the
new group, Sync moves the same card and any linked subitems with
**Subtasks** enabled. Items missing from a group response stay in their
current list.
For OneNote or Teams, use one Microsoft Graph access token to look up
notebooks or conversations and map them to selected WeKan lists.
Choose a OneNote notebook and look up its sections, including those
inside nested section groups. Map by `notebook/section` ID. When Graph
returns the same page ID in the destination section, Sync moves the
existing card and keeps its local edits. A page with a new Graph ID gets
its own card. A whole notebook mapping blocks its section mappings.
Enable **Comments** in a Teams list's Sync settings to include messages.
For Google Keep, enter an access token and choose the all-notes source
for one WeKan list. Sync reads the notes visible to that token.
For Microsoft Planner, use an access token to look up basic plans.
To Sync one bucket, choose a plan in **Project key**, then use
**List what can be imported** again to look up that plan's buckets.
Choose a bucket beside each selected WeKan list, or enter
`planID/bucketID` directly. Use `planID/~` for tasks whose `bucketId` is
explicitly null. A missing bucket field stops bucket Sync. This mapping
is available only for Sync. Choose a real bucket when exporting new tasks.
Whole-plan and bucket mappings for the same plan cannot overlap in board setup.
For Basecamp, enter the API account URL (for example
`https://3.basecampapi.com/123456`) and an access token to look up projects.
Choose a project in **Project key** and use **List what can be imported**
again to look up that project's card-table columns and to-do lists.
You can also enter `projectID/columnID` for one card-table column or
`projectID/todos/listID` for one to-do list. Board setup rejects
overlapping whole-project and scoped mappings. When the destination
confirms a card-table move, Sync keeps the card, steps, and copied files.
When write-back is enabled, Sync checks the card's current column or to-do
list before sending an update.

From **Board Settings → Sync**, **Sync now** runs the enabled Sync sources
on writable, active lists in that board. Each list keeps its own source,
credential and Sync settings. Results appear next to each list. Open a
list's settings to review and resolve its conflicts.

### List sync (implemented, Jira end to end)

A WeKan list can be marked as synced from an external tracker through
`setListSyncSource`. It stores public settings in `Lists.syncSource`
(`models/lists.js`) and the credential separately, server-only, in `ListSyncCredentials`
(`models/listSyncCredentials.js` - no publication exists for it anywhere, so
it can never reach the client). `server/listSync.js` registers a
`quave:synced-cron` job (the same scheduling infrastructure
`server/checklistResetSchedule.js` and `server/scheduledRules.js` use) that,
every 15 minutes, fetches each synced list's current items
(`server/lib/listSyncFetch.js`) and reconciles them against WeKan
(`models/lib/listSyncReconcile.js`, pure and unit-tested in
`tests/listSyncReconcile.test.cjs`):

- a new external item creates a WeKan card;
- upstream title/description changes update the card when local text still
  matches the last synchronized source value; local-only text edits are retained;
- whole-project Sync can **archive** missing items. Status mappings keep
  missing cards in place while they wait for a confirmed destination.

For Jira, select **Jira · History** to mirror the history of unrestricted
issues. The card displays source events under **Jira · History**. WeKan's
undo history continues to record changes made in WeKan. Jira Cloud history
is paginated. Data Center Sync uses complete expanded changelogs, and an
incomplete response leaves the last stored history in place. Card, swimlane,
and list Sync can preview and apply history changes in their own scope.
Jira import and JSON export include source history with **Comments** selected.
When a changelog is unavailable, closed-sprint import can use the current
fields of an unrestricted issue whose last update was at or before the
sprint boundary. A status-category change date can establish completion
for an issue already counted in the snapshot when the current category
was set at or before that boundary. Rebuilt snapshots are marked partial.
An active sprint stays active if issue history or unchanged issue fields
establish at least one member of its starting commitment. WeKan's Jira
JSON export preserves that snapshot for reimport.

For Teamwork, enter the site URL and API key, then choose a project.
Board import brings in its task lists and tasks. List Sync uses the Teamwork
task ID to update the same card when its title, description, dates or
completion change. Enable write-back to rename, complete, or reopen a
Teamwork task from its WeKan card. Select **Subtasks** to mirror parent
changes for cards in the same Sync list. An omitted parent leaves the current
link alone. An explicit top-level task removes the link created by Sync.
Select **Members** to match Teamwork task assignees to active WeKan board
members by verified email address. An incomplete assignee response preserves
current assignments. When Teamwork explicitly clears the assignees, Sync
removes the members it added and preserves members assigned in WeKan.

For Quire, enter an access token and choose a project. List Sync uses
Quire task IDs to track changes to the same cards. Select **Comments** to
mirror discussions, and **Spent time** to update the logged-hour total
when Quire supplies time logs. Cards stay in place when Quire omits a
task. See the [Quire guide](./Quire/README.md#how-to-import-or-sync-through-the-quire-api).

For Fizzy, enter the account URL including its numeric account path, enter
an access token, and choose a board. List Sync mirrors titles, descriptions,
labels, and completion by Fizzy card ID. Select **Checklists** to mirror
steps by their source IDs, leaving local edits in place. Cards stay in
place when Fizzy omits them.
[Fizzy guide](./Fizzy/README.md#how-to-import-or-sync-through-the-fizzy-api)

For ClickUp, Asana, Linear and Planka, select **Members** to match task
assignees or Planka card members to active WeKan board members by verified
email. ClickUp and Planka can match multiple people on a card. Hidden or
missing email addresses leave existing memberships in place. A complete
response removes only members that Sync added and the provider no longer
lists. For Asana OAuth credentials, reading assignee emails requires the
`users:read` scope.

For Wrike and monday.com, **Members** resolves only the user IDs assigned
to synced tasks or items. Wrike matches contact emails for the task’s
account. monday.com reads individual assignees in People columns,
including on subitems. Reading monday.com users requires the
`users:read` scope. Missing People values or unavailable user emails
preserve existing memberships.

For GitHub, GitLab, Gitea and Forgejo, **Members** matches issue assignees
using email addresses visible to the Sync credential. GitHub and GitLab
use public profile emails. An unavailable email or missing assignee list
preserves current memberships. An empty assignee list removes memberships
created by Sync. When a GitLab issue becomes confidential, Sync removes
its own memberships and skips profile lookups for the issue.

For Taiga and Kanboard, select **Members** to match assigned accounts to
active WeKan board members by verified email. Taiga reads the selected
project’s membership list. Kanboard reads the assigned user’s profile.
Sync keeps existing memberships if the credential cannot see the account
email. A cleared assignment removes only memberships that Sync added.

For Redmine, select **Members** to match a public issue's assignee to an
active WeKan board member by verified email. If the profile or its email
is unavailable, Sync keeps existing memberships. When the issue is
unassigned or becomes private, Sync removes only memberships it added.
Sync skips profile lookups for private issues.

For Basecamp, select **Members** to match card table and to-do assignees to
active WeKan board members by verified email. Basecamp returns full addresses
only to account owners, administrators, and the person whose address it is.
When an address is redacted or missing, Sync keeps existing memberships.
An empty assignee list removes only memberships added by Sync.

For Nextcloud Deck, select **Members** to match local user assignees to
active WeKan board members by verified email. Sync uses the Nextcloud
user provisioning API on the same instance and keeps existing memberships
when an assignment or its email cannot be resolved. An empty assignee
list removes only memberships added by Sync.

For Todoist, select **Members** to match task assignees to active WeKan
board members by verified email. Sync checks collaborators in the selected
project. An unavailable collaborator or email preserves existing
memberships. An explicit unassignment removes only memberships Sync added.

For KanbanFlow, select **Members** to match the responsible user and
collaborators to active WeKan board members by verified email. Sync uses
the selected board's member directory. If an assigned account or its
email is unavailable, existing memberships stay in place. Clearing all
assignments removes only memberships added by Sync.

For Trello, select **Members** and use a token with the `read` and
`account` scopes. Trello exposes the token owner's email only, so Sync can
match that assigned account to an active WeKan board member by verified
email. Other assigned accounts keep the membership update incomplete.
When a card has no Trello members, Sync removes only memberships it added.
See [Trello token authorization](https://developer.atlassian.com/cloud/trello/guides/rest-api/authorization/#accessing-user-emails).

Google Tasks exposes assignment context for the current user's tasks.
Microsoft To Do's task resource has no assignee field. The documented APIs
provide no assignee IDs for verified-email matching.
See [Google Tasks fields](https://developers.google.com/workspace/tasks/reference/rest/v1/tasks)
and [Microsoft To Do fields](https://learn.microsoft.com/en-us/graph/api/resources/todotask?view=graph-rest-1.0).

For OpenProject, select **Members** to match a work package's individual
assignee to an active board member by verified email. If OpenProject
does not provide the user's email or omits the assignee link, the current
assignment stays in place. A cleared assignee, group, or placeholder
removes the assignment made by Sync. Locally assigned members remain.
Select **OpenProject responsible · Members** to include the responsible
person, with or without the assignee. When both roles are selected, Sync
keeps existing assignments until it can resolve both roles.
Member and watcher Sync support servers installed under a URL prefix,
such as `/openproject`. Enter the OpenProject URL including that prefix.

For Jira, select **Members** to match an unrestricted issue's assignee
to an active board member by verified email. If Jira hides the email or
omits the assignment, the current assignment stays in place. Clearing the
assignee or adding an issue security level removes the assignment made by
Sync. Locally assigned members remain.

For Jira, selecting **Labels** with write-back enabled sends additions and
removals made after the first successful label pull. Sync sends individual
changes and preserves other labels already in Jira. Disabling and
re-enabling the field starts with a fresh pull.

To sync Jira issue types, add one board-visible text field named
**Jira issue type** and select it in List Sync. With write-back enabled, enter
the exact name of a type allowed by Jira's edit metadata. Sync only switches
between types with the same subtask status and hierarchy level. An empty field
does not clear the issue type.
Sync reads the issue back to confirm its type. If the same run also requests
a status transition, Jira must confirm the type change before Sync proceeds.

To sync Jira people, add board-visible text fields named **Jira assignee**
and **Jira reporter**, then select the fields you need in List Sync.
Use Jira Cloud account IDs or Jira Data Center usernames in these fields.
With write-back enabled, List Sync checks Jira's edit metadata before sending
an edit, then reads each assignment back using its Jira identity. A clear
requires both Jira permission and an explicit empty role in the response.
Omitted or hidden Jira identities leave the mapped field alone.

For OpenProject, select **OpenProject assignee reference** and
**OpenProject responsible reference** to sync those work package roles through
board-visible text fields of the same names. Use canonical OpenProject
references such as \`/api/v3/users/42\`. Write-back on an unfiltered list checks
the work package form before sending the change. Clear the mapped value to
remove an optional assignment.

For Jira Service Management, select **Comments**, enable write-back, then
enable **WeKan → Jira Service Management (Comments · Public)**. New
top-level WeKan comments on eligible customer requests become public replies
visible to the request participants. Board admins can also enable this
option for an independent card or swimlane source, using that scope's
credential and activation date. Comments written before activation stay in
WeKan. Turning the option, Comments, or write-back off and on starts a new
activation date. If delivery is unconfirmed, check the Jira request before
sending the comment again.

For Jira, select **Jira · Show who voted what** to display mapped active board
members under Voting on each synced card. Cloud matches visible Jira email
addresses to verified WeKan addresses. Data Center can also match usernames.
The Jira votes count has its own setting, and WeKan votes stay independent.
A confirmed empty voter list clears the names. An unavailable or incomplete
list leaves the previous names in place.

When Sync looks up a system field by name, it skips fields already
marked as Jira or OpenProject custom fields, time estimates or field
comments. For example, a Jira multiline custom field renamed to
**Jira environment** keeps its own value. Provide a separate board-visible
text field with that name to sync the issue environment.

Jira JSON export adds a numbered suffix to an imported custom field
that uses a reserved Jira name. For example, if **Jira environment (2)**
already exists, the custom field becomes **Jira environment (3)**.
OpenProject JSON keeps Jira estimates as custom numbers even when their
names match work package hours.

For Jira, select **Jira watcher count** to mirror the source count into a
single board-visible number field with that name. Zero is a valid count.
When Jira omits the count, Sync keeps the previous value. The field is
read-only in the integration and independent of WeKan card watchers.
Jira import and JSON export also carry the count.

Select **Jira status category changed time** to mirror the timestamp returned
by Jira Cloud when an issue moves between status categories. Changes between
two statuses in the same category leave this timestamp unchanged. Jira JSON
import and export retain the source offset. The field is read-only in Sync.

Select **Jira source creation time** or **Jira source update time** to mirror
Jira's original issue timestamps into board-visible text fields with those
names. Sync preserves the time zone offset and keeps the previous value
when Jira omits a timestamp. Jira import and JSON export preserve these
source timestamps separately from edits made in WeKan.

Select **Jira source status category** to keep Jira's read-only category
key in a board-visible text field. The values are `new`, `indeterminate` and
`done`. Sync keeps the value when the category is omitted. This field is
separate from the workflow status name and the card's WeKan list.
[Jira workflow status category API](https://developer.atlassian.com/cloud/jira/platform/rest/v3/api-group-workflow-status-categories/).

Select **Jira source status** to mirror the issue's workflow status name
into a board-visible text field of that name. A status change leaves the
card in its WeKan list. Jira import and JSON export preserve the source
status name. With write-back enabled, entering a status name uses a single
available transition to that status. Jira must allow the transition without
additional required fields. Write-back skips ambiguous destinations and
scoped sources that use a status or saved filter.
When **Custom Fields** is selected in Jira API export, a card's source
status is applied after issue creation with the same transition checks.
An unconfirmed transition is reported as a skipped custom field while
the created issue stays in the export results.
If the create form leaves out Resolution, the export can send it with that
transition when Jira offers a unique matching resolution on the transition
screen. The export checks that Jira saved the resolution.
On an unfiltered Jira Sync source, local changes to both the mapped status and
resolution can use the same transition. Sync checks that both source values
are current before writing and reports any unconfirmed resolution separately.
If the local resolution was cleared, Sync lets Jira's workflow clear it and
checks that the response explicitly reports an empty resolution.
When Sync corrects the resolution of an already resolved issue without a
status change, it reads the issue back to confirm the new resolution.
Sync also reads Jira description and Environment edits back in their source
format. It reports either field as unconfirmed if the saved value differs.

When importing a Jira project with **Description** and **Scrum**, WeKan
keeps the source's system and custom avatar IDs and their selection state.
The board sidebar displays the selected source ID. Jira board JSON carries
the metadata without loading avatar images.

For company-managed Jira Cloud projects, **Description** and **Custom Fields**
also preserve the source field scheme. If Jira does not provide a current
field scheme, WeKan reads the legacy field configuration scheme when available.
The sidebar and Jira board JSON retain verified issue type mappings, required
and hidden flags, and renderers from the source configuration.

With **Custom Fields** selected, Jira API export matches board-visible
numbers, single-line text, calendar dates, date-times, and single- and
multi-select dropdowns to writable Jira custom fields of the same name
and type. WeKan verifies saved date-times by their instant. Each
match must be unique. Dropdown options match by name within the destination
field. If any selected option is unavailable, the export skips that field.
Jira custom version pickers import as single- or multi-select dropdowns.
Jira JSON preserves their type and selected version names separately
from fix versions and affected versions. For API export, a writable
picker of the same name and type must offer each selected version by
its exact name. WeKan sends the destination version IDs. If a name is
missing, archived, disabled or ambiguous, the whole field is skipped.
An empty selection clears only an explicitly optional picker.

When exporting between Jira and OpenProject, version pickers map to
version fields with the same name and selection count (single or multiple).
Jira selects, radio buttons and checkboxes map to OpenProject list options.
A version and a list option can share a name without sharing a destination
field. WeKan skips mixed OpenProject catalogs containing both versions
and other resources when exporting to Jira.

Jira JSON also preserves single and multiple OpenProject version pickers,
including empty selections. It stores version names without OpenProject
resource URLs. A mixed catalog exports as an ordinary dropdown in JSON.

In the other direction, OpenProject JSON uses version fields for Jira
version pickers, hierarchy fields for cascading selects and list options
for selects, radio buttons, checkboxes and custom labels.
WeKan records the original control and source name in the file so that
reimport keeps same-name controls separate. Choices with only a title
remain display values until matched to destination options.

During API export, a Jira cascading select must match a unique OpenProject
root or a root and its direct child. WeKan skips the field if it cannot
confirm that branch. Custom labels must all match list options. When a
name collision made WeKan use a Jira field ID as the local name, export
uses the original title and the destination field type.

Jira API and JSON exports map a single-select OpenProject hierarchy to
a cascading select when every option is a root or a direct child of a
known root. The parent distinguishes children with the same label. If
the catalog has deeper branches, missing parents, duplicate paths or
multiple selections, JSON keeps the dropdown labels and API export
skips the field. An empty selection clears only an optional Jira picker.

Jira radio buttons import as single-select dropdowns, and checkboxes import
as multi-select dropdowns. Jira JSON keeps the original control type.
When a radio group and a select share a name, API export matches each
to its own control. The same applies to checkboxes and multi-selects.
If two writable controls share both name and type, WeKan skips that
ambiguous match. If an imported select is missing from the create screen,
export skips it even when a radio group has the same name. The same rule
keeps a missing multi-select from changing checkboxes or custom labels.
WeKan dropdowns without a Jira type can still populate a compatible
control when there is a unique match. An explicit null in a Jira select, radio, multi-select or checkbox field preserves an empty
selection. API export sends that clear only when the destination field is
writable and optional. The same rule applies to explicit nulls in Jira
number, single-line text, URL, date and date-time fields. API export also
treats an empty string in a single-line text or URL field as a clear.
If Jira retains a default value, WeKan reports the field as skipped.
A numeric zero
stays zero. A field absent from the source issue stays omitted.
Jira custom label fields
also import as multi-select dropdowns. Jira JSON preserves the custom label
type, and API export sends the selected names to a matching Jira custom
label field. Jira's standard issue labels map to WeKan board labels.
Jira cascading selects import as single dropdown choices such as
**Web › Shared**. Jira JSON keeps the parent and child values separately.
API export resolves the parent first, then finds the child among that
parent's enabled options in the destination issue type.
Jira URL fields import as text fields that retain the Jira URL type for
Jira JSON and API export. API export writes HTTP and HTTPS addresses up to
255 characters to matching Jira URL fields.
When moving cards between Jira and OpenProject, API and JSON exports
keep the imported custom field's date type. A Jira calendar day maps to
an OpenProject Date. An OpenProject DateTime maps to a Jira date-time
field and keeps its time in UTC. For API export, provide a writable field
with the matching name and type.

Jira URL and OpenProject Link custom fields map to each other on API
and JSON export. WeKan skips links longer than 255 characters when sending
issues to Jira. If any OpenProject link in a field exceeds that limit,
Jira JSON export stores the entire field as single-line text so that
reimport keeps both short and long links.

Jira multiline custom fields map to OpenProject Formattable fields.
Jira single-line fields map to OpenProject String fields. API and JSON
exports use the same mapping in both directions. Jira JSON import keeps
an explicitly blank single-line field separate from an omitted field.
When an OpenProject field has a comment, Jira API and JSON exports keep
the field value and omit its comment. If WeKan added a suffix to separate
a field and comment with the same name, Jira receives the original field
name. A local rename takes precedence. Use OpenProject JSON to transfer
both the field and its comment.

Full board Jira JSON transfers also preserve custom label, URL, date-only,
and date-time field definitions when no card has a value for the field.
Imported single-line and multiline text fields keep their Jira type in board
JSON. Multiline custom fields also keep Jira task IDs, dates and quote
markers through streamed JSON export and board or scoped reimport.
WeKan sends Atlassian Document Format to Jira Cloud and wiki markup
to Jira Data Center for multiline fields. A Data Center field configured
with the plain text renderer displays the markup literally.

When two Jira source fields share a title, WeKan stores them under distinct
source IDs. Jira JSON keeps the original title for API export, which matches
by title and type and skips ambiguous destinations.
The exporter reads the created issue to check the saved values and reports
omitted or unconfirmed fields in the receipt.

Select **Jira creator** in List Sync to copy the issue creator's display
name to a board-visible text field named **Jira creator**. The creator is
read-only in Jira. If Jira hides the display name, Sync keeps the saved
value. Jira import and JSON export carry the display name when People is
selected and anonymization is off.

Select **Jira · Link** in List Sync to show Jira web links in the card's
Description section. List, card, and swimlane Sync can preview and apply
link changes. The links are read-only and stored separately from editable
description text. A complete empty response clears the synced links. If
Jira returns an error or an incomplete response, Sync keeps the saved
links. When synced links change, Sync removes an older import's generated
link list if it still exactly matches the previously saved links. The
rest of the description stays as entered.

With **Description** selected, Jira API export recreates saved Jira web
links on the new issue. The export checks their titles, URLs, summaries,
and relationships through the destination Jira API and reports skipped or
unconfirmed links. Anonymized exports carry the anonymized description.

When **Comments** is selected in Jira API export, WeKan posts comments
after creating the issue in a verified software or business project. It
converts supported formatting to Atlassian Document Format on Cloud and
wiki markup on Data Center. Jira Service Management comments require
a separate customer or internal visibility choice and are skipped.
The export lists skipped comments and posts whose result is unknown.

With **Attachments** selected in Jira List Sync, WeKan copies files that
Jira serves directly without credentials. A download must match the size
reported by Jira and be at most 32 MiB. Redirects and unavailable files are
skipped. A later sync keeps existing copies if the source visibility changes.

With **Attachments** selected in Jira API export, WeKan uploads files from
the selected cards after creating their issues. It sends one file at a time,
up to 32 MiB per file. The receipt counts files that were skipped or whose
upload could not be confirmed. WeKan skips missing files, files over this
limit, and uploads Jira rejects. Unconfirmed uploads are never retried
automatically. [Jira attachment API](https://developer.atlassian.com/cloud/jira/platform/rest/v3/api-group-issue-attachments/).

With **Dates** selected in Jira API export, dated positive time entries
become Jira worklogs. Jira records them under the exporting account and
keeps the existing remaining estimate. Each worklog starts at midnight UTC
on the entry's date and carries its duration. Notes and original authors
stay in WeKan. If positive entries
would exceed the card's corrected time total, WeKan skips those entries.
The receipt counts skipped and unconfirmed worklogs. Unconfirmed posts
are never retried automatically.

For OpenProject, **Comments** also mirrors public journal changes. On the
card, each journal groups its field changes under **OpenProject · Activity**.
An OpenProject JSON export keeps those changes and the accompanying note
in separate fields.

With **Comments** selected in OpenProject API export, comment text becomes
a note on the new work package, posted by the account used for export.
Imported journal changes remain available through JSON export. The API
export reports rejected or unconfirmed notes and submits them with
notifications disabled.

Jira and OpenProject JSON exports embed selected card attachments up to
32 MiB per file. Reimporting the JSON into WeKan restores the files in the
destination's default storage without contacting the source server.
Inline Markdown links and images in card descriptions and comments point to
the restored copies. The import report lists missing or oversized files that the export could
only name. Standard attachment links in source JSON remain supported.

When you select **Attachments** for OpenProject API import and List Sync,
Sync reuses an unchanged file even if the work package moves between
mapped statuses. This requires a complete attachment list with matching
work package IDs and OpenProject content links. WeKan checks the download
size and any supported checksum before saving a linked copy. The import
report lists mismatches.

With **Attachments** selected in OpenProject API export, WeKan uploads files
from the selected cards to their new work packages. It sends one file at a time,
up to 32 MiB per file. The receipt counts files that were skipped or whose
upload could not be confirmed. WeKan skips missing files, files over this
limit, and uploads OpenProject rejects. Unconfirmed uploads are never
retried automatically. [OpenProject attachment API](https://www.openproject.org/docs/api/endpoints/attachments/).

With **Dates** selected in OpenProject API export, dated positive time
entries can be booked on the new work packages. Enter the destination
activity ID or leave it blank to use the activity supplied by OpenProject's
create form. WeKan only submits a time entry after OpenProject confirms its
activity, date, duration, and work package in that form. OpenProject books
time under the exporting account. Original authors and notes stay in WeKan.
If the positive entries would exceed the card's corrected time, the export
skips them. The receipt counts skipped and unconfirmed bookings.

Select **OpenProject source ancestors** and **OpenProject source children**
to refresh visible work package references in the corresponding text
fields. A missing link array leaves the field alone. An empty array records
that the source returned no links. OpenProject JSON export restores these
arrays while the card's WeKan parent relationship is managed separately.

OpenProject import and JSON export preserve the source paths for relations,
activities, watchers, and the booked-time page in board-visible text fields.
Select **OpenProject source relations path**, **OpenProject source activities
path**, **OpenProject source watchers path**, or **OpenProject source time
entries path** in List Sync to refresh those fields. A missing path keeps
the saved value. These fields retain the references without requesting the
linked pages. For servers installed under a URL prefix, WeKan stores the
work-package paths relative to that installation.

**OpenProject source target versions** and **OpenProject source observed
versions** retain the source version paths and any supplied titles during
import, JSON export, and List Sync. The paths distinguish versions that
share a title, including on OpenProject servers installed under a URL prefix.
Sync saves a complete empty collection and keeps the previous
value if the collection is missing or invalid. These fields are read-only
in Sync. Version edits still use the destination's version choices.

Select **OpenProject activity reactions** to mirror the reaction emoji,
count, activity reference, and first reaction time into the board-visible
text field of that name. OpenProject API import and OpenProject JSON export
preserve the same summaries. Sync retains the previous field value when the
source collection is unavailable or incomplete. A complete empty collection
is saved as an empty list.
[OpenProject activity reactions API](https://www.openproject.org/docs/api/endpoints/work-packages/#list-emoji-reactions-by-work-package-activities).

Select **OpenProject custom action details** to mirror the names and
descriptions of actions advertised on a work package. API import and
OpenProject JSON export carry the same details. Sync keeps saved details
when an action cannot be read and records an empty list when no actions
are explicitly advertised. These records are read-only.

Select **OpenProject source revisions path** to mirror the work package's
read-only revisions link in a board-visible text field of that name. JSON
import and export preserve the source path. Sync keeps the existing value
if the link is absent. To copy the revision records, select
**OpenProject source revisions**. The credential needs permission to view
changesets. WeKan stores revision IDs, identifiers, timestamps, author names,
plain commit messages, and validated author, project, revision, and repository
paths. JSON export preserves these records. If the revisions link is missing,
or OpenProject responds with HTTP 403 or 404, Sync keeps the saved revision
records and continues with the other fields. A successful response mirrors
the records visible to that credential, including an empty collection.
Incomplete or oversized revision data leaves the saved records in place.
Anonymized exports exclude revision records.
[OpenProject work package revisions API](https://www.openproject.org/docs/api/endpoints/work-packages/#revisions).

Select **OpenProject source repository merge requests** to mirror the
read-only records linked to each work package. If OpenProject only
advertises its legacy GitHub pull-request collection, WeKan uses that
collection. The records include pull-request status, labels, review counts,
and embedded check results when OpenProject provides them. JSON export
preserves the records. An empty collection clears the field. An omitted or
unreadable collection leaves the last saved value in place.
[OpenProject GitHub integration](https://www.openproject.org/docs/system-admin-guide/integrations/github-integration/)

Select **OpenProject custom action references** to copy the paths and
titles of custom actions into a board-visible text field of the same name.
JSON import and export preserve these references. Sync replaces them with
an empty list if OpenProject returns one and keeps the previous value if
OpenProject omits the field. The references are stored as text for display.
[OpenProject work package API](https://www.openproject.org/docs/api/endpoints/work-packages/#actions)

Select **OpenProject allocated people** to refresh read-only resource
allocation references, including placeholder users. A missing array leaves
the field alone, and an empty array clears it. OpenProject JSON export
restores the references when **People** is selected and anonymization is off.

Select **OpenProject source work package** to copy the original API path
into a board-visible text field of that name. JSON export stores the
source path separately from the work package IDs generated for the export.
The source path is preserved on import and the existing Sync identity
continues to use the numeric work package ID.
[OpenProject work package API](https://www.openproject.org/docs/api/endpoints/work-packages/#linked-properties)

Select **OpenProject source schema** to refresh the source work package's
schema reference. OpenProject JSON export records this reference as
`wekanSourceSchema`, alongside the generated field definitions for the export.

For OpenProject, a board administrator can select **Custom Fields** to refresh
the list, version, or hierarchy choices of an existing board-local dropdown.
Sync matches fields by name and type. Each option needs a distinct WeKan
ID and OpenProject link. If either is repeated, Sync keeps the current
selection and skips write-back of the field and its paired comment.
Repair the duplicate and sync again to resume updates.
Once a shared OpenProject choice
confirms the match, WeKan remembers the source connection and field ID.
An imported choice field with a known OpenProject type and an empty
catalog can also be matched by name and type. Sync records the connection and
field ID when it adds the first confirmed choices.
That lets later runs add a newly selected option even if OpenProject
omits the catalog. Sync keeps existing WeKan option IDs and display labels. When a list selection contains
only an option ID, import and Sync can recover its label from OpenProject.
For matching fields, an explicit
OpenProject selection replaces the card's selection. An explicit clear is
recorded as an empty single or multi-choice selection even when the
response omits the choice catalog, provided the
schema identifies a single matching imported dropdown by name, type, and
resource. If the source omits the field or a choice cannot be matched, Sync
keeps the existing card value. Custom Fields also mirrors text, long text,
numbers, checkboxes, dates and HTTP or HTTPS links into an existing field
with the same name and a compatible type. If more than one board field is
compatible, Sync leaves their values alone. Card and swimlane Sync can add
newly selected choices to matching board-local dropdowns. List Sync also
refreshes catalog metadata and adds choices beyond the selected cards.
OpenProject String and Formattable custom fields support up to 65,536
UTF-16 code units each. Import reports longer values as unsupported.
Sync skips those values and keeps the existing card text.
An explicit null clears the card's scalar value. Missing or invalid values
leave the current value intact.

Select **Custom Fields** to refresh comments attached to OpenProject
custom fields. The source schema must identify the comment as `String`
or `Formattable`. For a `Formattable` comment, WeKan stores and edits the
original markup in `raw`. API export and write-back require a matching
comment type on the destination form.
Sync matches the imported field by name and comment key, such as
`customComment17`. An explicit null clears the comment. A missing comment
leaves the card unchanged. With write-back enabled, a manual Sync can send
a local edit to the original comment after the form confirms the value and
the work package still has the expected lock version and comment. Only
optional comments can be cleared. When the same Sync submits both the
field and its comment, WeKan checks the field first. If the form rejects
the field or its value changes before the update, WeKan also holds back
the comment. A read-only comment does not block a valid field edit.
If a previously synced field is missing or in conflict when Sync plans
the update, its comment stays local. For a comment-only edit, Sync checks
the original field value again just before writing. If the field appears,
disappears or switches between a scalar and a link during that check,
Sync keeps the comment local. Reordering the same set of selected links
does not count as a change. Duplicate links or missing link addresses
prevent Sync from confirming a selection or writing its comment.
When the form identifies a DateTime or Link field, Sync accepts equivalent
time zones or normalized URLs before writing a comment. It compares all
fractional seconds and treats ordinary text literally.

OpenProject JSON export keeps comments paired with their fields. API
export pairs a text comment with its exported field, including dropdown
choices, versions, hierarchy items, users and groups. Select both Custom
Fields and People for user and group fields. The destination can use a
different field number. For example, when
`customField17` maps to `customField9`, its comment can go only to
`customComment9`. The create form must confirm the field and the writable
comment. When the preview returns a schema, WeKan checks the mapping
again. If the parent field disappears, changes name or becomes ambiguous,
WeKan skips the field and its comment. The same applies if a selected
choice disappears or maps to a different ID. A same-name ordinary text field cannot
receive the comment.

When a field and its comment share a name, WeKan adds their source keys
to the board labels to distinguish them. New imports remember the shared
name for API export to a project with different field numbers. OpenProject
JSON export restores the shared schema name when both original labels
are present. Empty and cleared comments keep their field pairing. Renaming
a field in WeKan makes export use the edited name. Older imports without
the recorded name keep their existing matching behavior.

During write-back, Sync checks each selected choice against any allowed
values listed in the OpenProject form. If the form links to a hierarchy
or version catalog, Sync checks the selected IDs against that project's
catalog. Import, export and Sync can match hierarchy choices across pages
when OpenProject reports a consistent page size and total. Sync skips
the entire selection if the catalog is unavailable,
incomplete or missing a choice. Clearing an optional field needs no
catalog read. When a later edit would invalidate an earlier
confirmed edit, Sync skips the later edit and reports it.

When exporting hierarchy choices to another OpenProject project, WeKan
matches the original labels from the root to the selected item. Display
suffixes do not affect the match. A missing ancestor or an extra level
prevents export of that selection. A form that lists only flat links can
still match an OpenProject root choice by a unique title.

OpenProject board JSON export includes known list, version, and hierarchy
choices even when no card selects them. Import restores the catalogs without
assigning choices to cards.
Card, list, and swimlane JSON exports include catalogs for fields present on
the exported cards.
Board administrators importing into an existing board can merge list, version,
and hierarchy catalogs. The import keeps existing option IDs and matches
selections to the destination choices.

For OpenProject, select **OpenProject budget name**, **OpenProject phase
definition name**, **OpenProject workspace name**, **OpenProject work package
type**, **OpenProject work package status**, **OpenProject work package
priority**, or **OpenProject work package category** to mirror the title into
a board text field with that name. Mirroring the status keeps the card in its WeKan
list. The workspace name is the title on each
work package's project link, which can differ between cards. Sync keeps the
previous value if the source omits the title and clears it when the source
explicitly removes the link. The preview reports a supplied link without a title
as unmapped and counts an explicit clear as a conversion.

With write-back enabled on an unfiltered OpenProject list, enter an allowed
status name in the editable **OpenProject work package status** field.
WeKan checks the work package's edit form for a unique allowed transition
and updates the status using its current version. If the form does not allow
the transition, Sync reports it and sends other valid edits. A status or
saved-query filter limits this field to inbound Sync. The editable
**OpenProject work package priority** field can write back a priority on
an unfiltered list in the same way. JSON exports use the priority field
when present and otherwise use an unambiguous priority label.
**OpenProject work package category** reads the category from the source's
single link or a collection with one entry. An empty collection clears the
mapped field. On an unfiltered list, write-back can set the category if the
form marks it writable and the name matches exactly one allowed category.
For work packages with multiple categories, use **Labels** to mirror the
assignments. Sync leaves those assignments intact when you edit the mapped
single-category field. On an unfiltered list with write-back enabled,
**OpenProject budget name** and **OpenProject project phase** can also set
their links. Enter a name that matches exactly one choice allowed by the
work package edit form. Sync clears a budget, single category, or project
phase when the form explicitly marks it writable and optional. It reports
skipped edits and sends other valid changes.

When exporting cards to the OpenProject API, select custom fields to send the
card's **OpenProject budget name**, **OpenProject project phase**, and
**OpenProject work package category**. The destination create form must
allow the selected value. A mapped phase or category value takes precedence
over its imported labels. If the card has no mapped value or recorded clear,
select labels to export its imported phase or category labels.
When OpenProject returns only some label or category names, List Sync
adds the names it can resolve and keeps the existing synced assignments.
A complete response replaces the synced assignments, and an empty collection
clears them. Sync reuses native board labels when OpenProject changes only
the capitalization of their names.

On an unfiltered OpenProject list, enable write-back and select **Labels**.
Run Sync to load the source assignments. Adding or removing a board label
with the `OpenProject label: ` prefix then updates the linked work package
when the source assignments still match the last Sync. WeKan checks the
edit form and sends the current work package revision. Changes made in
OpenProject take precedence when the source assignments have changed.
Select **OpenProject source labels** as well to compare source assignments
by ID. If several source labels share one name, keeping the board label
keeps all matching source assignments, and removing it removes them together
when their IDs still match the last Sync.
If OpenProject refuses a removal and the source assignments stay the
same, the card keeps the removal pending for the next Sync.
List, card, and swimlane previews mark label edits that WeKan plans to send
to OpenProject. OpenProject validates them when Sync is applied.

OpenProject API export checks native label assignments against the destination
form before creating a work package. When the destination exposes a complete
workspace label catalog, export reuses a case-insensitive match or asks
OpenProject to create a missing label alongside the work package. This applies
to imported native labels with the `OpenProject label: ` prefix. If the
form declines a request that mixes new and existing labels, export checks
the existing labels on their own and keeps them when confirmed. The receipt
reports a skipped label field if any requested assignment is missing.
With **Labels** and **Custom Fields** selected, export can also reuse the
source label IDs from the last Sync on the same OpenProject instance.
The selected card labels must still match the saved names. The destination
workspace catalog and create form must confirm all referenced IDs.
[OpenProject work package API](https://www.openproject.org/docs/api/endpoints/work-packages/)
For custom list fields, export resolves unlabeled options from the
destination's allowed choices. It sends a selection only when the label
matches one allowed option and the create form confirms that option.
Export reads linked custom-field choices for each card and again at
preview, even if the catalog URL is unchanged. If a catalog is temporarily
unavailable, export retries the lookup for the next card. When the preview omits the schema, WeKan checks the
original catalog again. If a selection no longer matches,
export skips the field and its paired comment. Sync also rechecks linked
version and hierarchy catalogs when a later form combines edits. If the
combination fails, Sync keeps the earlier confirmed edit.

For OpenProject, select **OpenProject manual scheduling** or **OpenProject
allow non-working days** and enable write-back to send changes to the
mapped checkboxes. If the work package schema marks a scheduling field
read-only, Sync reports the skipped field and sends other valid edits.
OpenProject still applies its scheduling rules to the remaining edits.

With write-back enabled, **OpenProject scheduled duration** sends whole-day
values such as `P2D` from the mapped text field. Equivalent durations such as
`PT48H` are sent as days. A work package can have a duration without dates.
Sync can clear it when OpenProject marks duration writable and optional and
the two schedule dates do not determine it. A skipped duration edit is
reported while other valid updates are sent.

OpenProject booked hours mirror the total reported by the work package.
If the source omits the total, Sync keeps the previous value. The
completed entries shown under **Time by day** depend on the credential's
access and can cover only part of the total.

For OpenProject, select **Time by day** and enable write-back, then enter the
numeric OpenProject time-entry activity ID. New manual WeKan entries are
posted under the configured OpenProject credential. Changing the activity
starts a new window for eligible entries. Use **Edit** in the card's time
log to change the date, hours, or note of a manual entry. Sync sends edits
and removals for entries it created when the original OpenProject destination
and last confirmed values still match. If OpenProject changed the entry,
Sync reports the conflict and leaves it in place. If OpenProject does not confirm delivery, check the
work package's time log before entering the time again.

For Linear and Redmine, select **Dependencies** in the list's Sync settings
to mirror issue links such as blocking and duplicates. Both issues need a
synced card in that list. If a link disappears upstream, Sync removes it
when Sync created it. Links added or restyled in WeKan are retained.

For Asana, select **Subtasks** to load nested tasks and mirror their parent
links between cards in the synced list. Parent links added in WeKan are
preserved. If an Asana parent disappears while its child stays in the
project, Sync first updates the child's parent links. The next run
archives the missing parent if card archiving is enabled.

For Todoist, select **Comments** to sync comments of active tasks and the
project discussion. The discussion goes on its own project-named card in
the list when the entire project is mapped. Section mappings sync comments
from their own tasks. Sync adds new comments and updates their text by comment ID. Comments
written in WeKan and previously imported comments without a Sync ID are
preserved.

The **WeKan → Todoist** option writes changes to the selected title and
description fields of an active task when the Todoist value still matches
the last synced value. Edits on both sides appear as a Sync conflict.
When a section is mapped, Sync checks the task's section before sending edits.
With **Comments** selected, new WeKan comments also go to the matching
task or project. Todoist's command ID prevents duplicates if a reply is
lost. An unconfirmed send older than 14 days is reported for review.
The separate **WeKan → Todoist (Archive card, Restore)** option sends
new local archive and restore actions. An independent card or swimlane
source has separate options for ordinary tasks and recurring occurrences.
The ordinary task option sends archives made after it is enabled and
reopens tasks that WeKan recorded closing from those archives.
Run Sync with recurring completion enabled before archiving a recurring
task so WeKan records its current occurrence.
Archiving then completes that occurrence. When Todoist reports the next
occurrence, WeKan restores the card. List, card, and swimlane Sync can
send a recorded recurring completion. If the scheduled occurrence changed
upstream before the completion, the new occurrence stays open. Tasks
with active subtasks must be completed in Todoist.

For Google Tasks, **WeKan → Google Tasks** writes back selected title
and description changes on active tasks. Use an OAuth token with the
`https://www.googleapis.com/auth/tasks` scope. A card's description
mirrors task notes and can include links that Google manages separately.
Keep those source links in the description when editing the notes.
Select **Due date** to synchronize the UTC calendar day. Google Tasks
stores a date without a time of day. Select **Subtasks** to synchronize
child tasks as cards with their own notes and dates. WeKan links each
child to its synced parent and updates links when they change in Google
Tasks. Disabling **Subtasks** preserves the child cards already synced.
With write-back enabled, selected text and dates can be written back on
child cards as on other cards. With **Subtasks** and write-back enabled,
save the settings and run Sync once to record the parent. Later Sync runs
can send a change to a single mapped parent in the same Google Tasks
list or move the task to the top level. A concurrent Google Tasks parent
change takes precedence for the remote task. Select **Sort** to apply the order from
Google Tasks among siblings from the same source list and in the same
WeKan swimlane. WeKan rearranges the synced cards in their existing
positions and leaves unrelated cards' sort values alone. With write-back
enabled, save settings and run Sync before reordering cards. WeKan can
send a new order when all active siblings are mapped in the same
swimlane and Google still matches the last agreed order. If Google
has reordered those siblings, Sync applies the Google order.
The separate archive and restore option completes tasks when a member
archives the card and reopens a task that WeKan completed. An archive
applied by List Sync stays local.

For Microsoft To Do, **WeKan → Microsoft To Do** writes selected title
and description changes with a delegated Graph token that has
`Tasks.ReadWrite`. When you edit a description, WeKan sends its plain
text as HTML, preserving line breaks. Keep the source links at the end
of the description so WeKan can distinguish them from the task body.
Save Sync settings with **Labels** and write-back enabled, then run Sync
once to establish the comparison state. After that, adding or removing
an Outlook category label updates the task's categories. Use **High importance**
or **Low importance** for task importance and remove both for normal
importance. A concurrent change to task importance in Microsoft To Do takes
precedence. Categories already seen on tasks can be assigned with
`Tasks.ReadWrite`. Add `MailboxSettings.Read` to discover other categories
defined in Outlook.
The separate archive and restore option completes non-recurring tasks
when their cards are archived in WeKan. Restoring a card returns a task
that WeKan completed to its previous status. A board admin can also enable
this option for an independent card or swimlane source. Those scopes use
the task's ETag and send archive actions made after activation.
Select **Due date** to synchronize the timestamp in UTC, including changes and removals.
WeKan resolves IANA zones and the world-default CLDR mappings for
Windows zones. An ambiguous or nonexistent local time needs an explicit
UTC offset.

Select **Microsoft To Do · Reminder** to synchronize reminder timestamps
separately from due dates. Open **Date → Notifications** on the card to
set or clear its timestamp. With write-back enabled, setting a timestamp
enables the alert in Microsoft To Do and clearing the timestamp disables
it there. A missing or unreadable Graph timestamp leaves the card unchanged.

For Planka, **WeKan → Planka** sends selected title and description edits
back to the matching card. **Due Date** synchronizes the timestamp in UTC
in both directions when write-back is enabled. Select **Due complete** to
synchronize the due date checkbox independently. Clearing the description or
due date in WeKan clears the corresponding field in Planka. WeKan checks the card's list and edited fields before sending an
update. Planka can still accept a write over a change made between that
check and the write.
Select **Spent time** to sync the stopped Planka stopwatch total.
With write-back enabled, local spent time can update the stopwatch
when the remote total still matches the last synced value and the
local duration is representable in whole seconds. A running Planka
stopwatch is skipped.
Select **Labels** to mirror the labels assigned to a Planka card. If an
assignment disappears in Planka, Sync removes its mirrored label from
the card and preserves independently added WeKan labels. With **WeKan → Planka**
enabled, adding or removing a card label also updates its assignment in
Planka when exactly one label on each board has that name. The first
sync after enabling this option records the starting assignments.

Select **Comments** to mirror Planka comments into the matching WeKan cards.
Sync updates edits and removes deleted mirrored comments after receiving a
complete comment list. Local WeKan comments stay on the card.
On Planka versions with the card Comments API, enable **WeKan → Planka** to
send new top-level WeKan comments. Confirmed deliveries are kept on their
original WeKan comment. If delivery cannot be confirmed, check Planka before
sending the comment again.
Edits to comments sent after edit tracking was added also sync to Planka.
The remote comment must still match the last version sent by WeKan. If it
changed independently, WeKan reports the conflict and preserves both versions.
Deleting a comment previously sent by WeKan also deletes the matching Planka
comment if its text still matches the last confirmed version. If the remote
text changed, Sync reports a conflict and leaves the Planka comment in place.

Select **Checklists** to bring Planka task lists and task completion states
into matching WeKan cards. Sync recognizes lists and tasks by their Planka IDs
and applies source updates to fields that have no independent local edit.
With **WeKan → Planka** enabled, List Sync can send checklists and tasks
created after write-back was enabled to Planka v2. The WeKan originals stay
on their cards and are linked to the new Planka IDs. If Planka does not
confirm creation, Sync holds that entry for review to avoid creating a
second copy. Check Planka before attempting to recreate it.
List Sync also sends checklist and task renames and changes to completion.
A source change to the same field is reported as a conflict. If a complete
Planka v2 response omits a previously synchronized list or task, Sync removes
its unchanged WeKan counterpart. Local edits and independently added items
are preserved. Deleting a synchronized checklist or task in WeKan queues a
deletion for the next sync. Sync checks that the Planka title, task completion
and checklist membership still match the last synchronized values. Remote
changes and linked Planka tasks prevent deletion and produce a conflict.
Previously mirrored checklists and tasks gain outbound deletion tracking
after they are seen again during sync.

For Jira, **WeKan → Jira** sends selected title and due date edits back
to Jira Cloud or Data Center. Clear the date on the card to clear it in Jira.
The card keeps its Jira issue key prefix. WeKan re-reads the fields before
writing and skips the update if they changed. Jira's edit API can still
accept an update over a concurrent change made between that read and the
write.

Selecting **Scrum estimate** with write-back sends local changes to the
configured numeric Jira field. An empty card value clears the Jira field.
The destination is checked again before the write, and estimates restricted
to WeKan administrators cannot be sent.

With write-back enabled, **Original estimate** and **Remaining estimate**
send edits to the corresponding Jira time-tracking fields. Edits use whole
minutes, including zero. The mapped WeKan number fields store hours.
Jira must expose Time Tracking for editing on the issue. WeKan supports
setting an estimate to zero. Clearing an estimate in WeKan has no supported
write-back operation.

Selecting **Description** sends supported Markdown back as ADF on
Jira Cloud and as wiki markup on Data Center. The Data Center description
field needs Jira’s wiki renderer to display formatting. WeKan supports
paragraphs, headings, code blocks, nested lists, block quotes, horizontal
rules and common inline formatting. Cloud paragraphs and headings retain
center and end alignment and indentation, including text in table cells.
Small paragraphs keep their size when editing text in Jira Cloud panels,
list items, expandable sections and disclosures inside tables. Keep the
size marker in place when editing the Markdown.
In Jira Cloud task lists, ☐ indicates an open task and ☑ a completed
task. You can edit text in tasks, their subtasks and tasks with multiple
paragraphs. This includes task lists in panels, expandable sections,
table cells, table disclosures and ordinary list items. Keep each task
list in its original container. Keep the symbols, indentation, paragraph
boundaries, item order and ID markers intact. Change completion in Jira.
Sync skips description write-back for tasks containing unsupported
extensions or a sublist without a preceding parent task.
When creating a new issue, Jira Cloud export uses the task markers from
import to recreate open and completed tasks. Older imports without these
markers export as ordinary bullets. Sync can still recover their task
states from the original issue. WeKan's Jira JSON files retain these task
markers in descriptions, environment fields and comments during export
and reimport. These fields also retain Cloud dates, table metadata and
highlighting, and Data Center panel and quote markers, even when the
field contains no tasks.
Jira Cloud keeps adjacent bold, italic and strikethrough spans distinct
during transfer and write-back, including inside panels. When you edit
the Markdown, keep the plain `<strong>`, `<em>` and `<s>` tags that
separate these spans.
Use `<u>text</u>` for inline underline in either format. On Data Center, use
`<cite>title</cite>` for an inline citation. A fenced block with the info
string `noformat` writes back as a literal `{noformat}` block. Explicit Markdown
line breaks write back as Jira wiki forced line breaks. Jira wiki en and
em dashes separated from surrounding text by whitespace keep their original
notation during write-back, including a standalone em dash. Escaped braces
and formatting marks such as `\{quote\}` and `\*text\*` display literally
and keep their escapes when written back. Data Center
headings keep the spacing after the wiki prefix. Headings and horizontal
rules keep the line breaks around adjacent prose. Quotes can also contain
headings, horizontal rules and basic tables. The Data Center wiki renderer also accepts inline Markdown images
with HTTP(S) URLs
or an existing Jira attachment filename, and preserves plain alternative
text. Imported images keep their thumbnail, alignment, pixel size and
spacing options when surrounding text is edited and written back.
[Atlassian image notation](https://genomate.atlassian.net/secure/WikiRendererHelpAction.jspa?section=images)

Compact Data Center panels with one paragraph keep their options and
spacing when the text is edited. Panels inside quotes and quotes inside
panels keep their formatting during write-back. Prose immediately before or
after a panel, color block, or literal code block keeps its original line
breaks, including inside a multiline quote.
Data Center same-issue attachment references such as `[^results.pdf]`
keep their wiki notation during description edits and write-back, including
when the reference shares emphasis or color with nearby text. WeKan
displays the reference as text. It resolves to an attachment in Jira if
the named file exists on the destination issue.
[Jira attachment notation](https://ipland.atlassian.net/secure/WikiRendererHelpAction.jspa?section=all#Links)

Jira Data Center alternate dash lists import as Markdown plus lists and
write back with their original dash markers. Descriptions imported before
this mapping need a fresh import of the list to retain the marker.
[Jira list notation](https://ipland.atlassian.net/secure/WikiRendererHelpAction.jspa?section=all#Lists)

Both formats support basic tables with a header row and one paragraph per
cell. Cloud preserves the start number of ordered lists, including zero.
Inline Jira Cloud dates are displayed in UTC and retain their original
timestamp when the description is synced back.
An optional date local ID travels with the timestamp through API export and
Description List Sync.
[Jira ADF date node](https://developer.atlassian.com/platform/framework/adf-builder/reference/nodes/date/).

An inline Jira Cloud Smart Link with a URL imports as a clickable Markdown
link. Export and Description List Sync restore the `inlineCard`, including
its local ID when present. Ordinary links to the same URL keep their type.
[Jira ADF inlineCard node](https://developer.atlassian.com/platform/framework/adf-builder/reference/nodes/inlineCard/).

Jira Cloud hard line breaks preserve the optional newline text attribute
through import, API export and Description List Sync.
[Jira ADF hard break](https://developer.atlassian.com/cloud/jira/platform/apis/document/nodes/hardBreak/).

Jira Cloud bulleted and numbered lists retain their optional local IDs,
including item IDs, through import, API export and Description List Sync.
This applies to nested lists and lists inside tables.
[Jira ADF bulleted list](https://developer.atlassian.com/platform/framework/adf-builder/reference/nodes/bulletList/).
[Jira ADF numbered list](https://developer.atlassian.com/platform/framework/adf-builder/reference/nodes/orderedList/).
[Jira ADF list item](https://developer.atlassian.com/platform/framework/adf-builder/reference/nodes/listItem/).

Jira Cloud paragraphs and headings preserve optional local IDs through
import, API export and Description List Sync, including text in table cells.
[Jira ADF paragraph](https://developer.atlassian.com/platform/framework/adf-builder/reference/nodes/paragraph/).
[Jira ADF heading](https://developer.atlassian.com/platform/framework/adf-builder/reference/nodes/heading/).

Jira Cloud tables preserve optional row IDs through import, API export and
Description List Sync, including rows that begin under a merged cell.
[Jira ADF table row](https://developer.atlassian.com/platform/framework/adf-builder/reference/nodes/tableRow/).

Jira Cloud horizontal rules retain their optional local IDs through import,
API export and Description List Sync. Rules inside table cells also survive
export sanitization.
[Jira ADF rule node](https://developer.atlassian.com/platform/framework/adf-builder/reference/nodes/rule/).

Jira Cloud code blocks retain their language and optional local and unique
IDs in Markdown, including code blocks inside tables. API export and
Description List Sync restore the IDs when rebuilding the ADF and retain whether the
code ended with a newline. The `jira-code-display:` marker records line
wrapping and hidden line numbers in that order. Each setting can be
`true`, `false` or `default` (unspecified). Table cells use the same
values in `data-jira-code-display`. Keep these markers when editing code.
See the [ADF schema](https://go.atlassian.com/adf-json-schema) and the
[Jira ADF codeBlock node](https://developer.atlassian.com/platform/framework/adf-builder/reference/nodes/codeBlock/).

A standalone Jira Cloud Smart Link with a URL imports as a clickable Markdown
link. Export and Description List Sync restore the link as a `blockCard`
and keep its local ID when present. Description List Sync refuses to overwrite
existing cards that store embedded data or a datasource.
[Jira ADF blockCard node](https://developer.atlassian.com/platform/framework/adf-builder/reference/nodes/blockCard/).

Inline Jira Cloud statuses appear as labels. API export and List Sync
write-back retain the label, original color and any local identifier.
Custom hexadecimal colors use a neutral outline in WeKan.
[Jira ADF status node](https://developer.atlassian.com/cloud/jira/platform/apis/document/nodes/status/).

Imported Jira Cloud mentions display the Jira label in WeKan. Jira Cloud API
export and List Sync write-back use the original account ID or collection.
[Jira ADF mention node](https://developer.atlassian.com/cloud/jira/platform/apis/document/nodes/mention/).

Imported Jira Cloud emoji show the supplied text or the emoji's short name.
Jira Cloud API export and List Sync write-back preserve the short name,
text and any emoji service ID.
Mentions and emoji preserve optional local IDs through import, API export
and Description List Sync. Mentions also retain the source access level,
including an empty value.
[Jira ADF emoji node](https://developer.atlassian.com/cloud/jira/platform/apis/document/nodes/emoji/).

Top-level Jira Cloud expandable sections open and close on the card.
API export and List Sync write-back preserve their title and supported
content, including headings, lists, and paragraphs.
[Jira ADF expand node](https://developer.atlassian.com/cloud/jira/platform/apis/document/nodes/expand/).

Jira Cloud media blocks at the top level, inside expandable sections, and
in panels, blockquotes, and table cells in those locations appear as numbered
references in WeKan. List Sync uses those references to
keep the original media when it writes a description back to the same Jira
issue. Keep each reference in its original section and relative order.
Single-media blocks in list items, including nested lists and lists in
table cells, keep their original media on write-back.
Export to a new Jira issue keeps the references as text.
[Jira ADF mediaSingle](https://developer.atlassian.com/cloud/jira/platform/apis/document/nodes/mediaSingle/).
[Jira ADF mediaGroup](https://developer.atlassian.com/cloud/jira/platform/apis/document/nodes/mediaGroup/).

Expandable sections in table cells also open and close on the card.
Export and write-back preserve their title, headings, paragraphs, and
neighboring paragraphs in the same cell. Write-back to the original issue
also keeps media inside those sections, including media in their panels and
blockquotes.
[Jira ADF nestedExpand node](https://developer.atlassian.com/cloud/jira/platform/apis/document/nodes/nestedExpand/).
It also supports empty list items and items that start with a fenced code
block or contain only a nested list. Sync reports a write-back error when
conversion would lose formatting from an existing Jira description or a
WeKan edit.

For Jira Software and Business projects, select **Comments** to mirror
unrestricted issue comments. Edits replace the corresponding card comment,
and a successful refresh removes synced comments that are no longer visible.
Comments added in WeKan stay on the card. For Jira Service Management,
**Comments** mirrors public customer request comments through the request
API. If the request API returns 404 for an issue, its previous comment
copies stay in place and other issues continue syncing. Issues with an issue
security level are excluded from comment sync.

Preview marks cards whose selected Jira or OpenProject comments would
change. Comment text and author names stay out of the preview.

For Jira, select **Labels** to mirror issue labels onto WeKan cards. Sync
creates missing board labels and only removes labels it applied. A label
already on the card stays locally owned, even if Jira uses the same name.
Preview marks cards whose labels would change without showing label names.

Select **Jira resolution** to mirror the resolution name into a single
board-visible text field of that name. Jira sends a null resolution when
an issue becomes unresolved, clearing the field. Omission keeps the current
value. Jira JSON transfers carry the resolution separately from status.
Select **Jira resolution timestamp** to keep Jira's exact time and offset in
a separate text field. JSON transfers also preserve that timestamp.

For OpenProject, **WeKan → OpenProject** sends selected title, description,
start and due date edits back to the work package. OpenProject checks the work package version
before accepting an edit, and concurrent changes appear as Sync conflicts.

For OpenProject, **Original time estimate** and **Remaining time estimate**
mirror the work package's estimated and remaining work in hours. Each
selected field needs exactly one numeric board field named
`Estimated time (hours)` or `Remaining time (hours)`, respectively. An
OpenProject import creates these fields when the source has estimate values.
An explicit empty estimate clears the mapped value. Omitted estimates leave
it in place, and simultaneous edits are reviewed as Sync conflicts. With
write-back enabled, local edits to the selected estimates go back to
OpenProject with the work package version. Enter values in hours using
whole-second precision, or clear a field to clear it in OpenProject.
Administrator-only board fields can be used for inbound estimates.

For OpenProject, select **Scrum estimate** and choose a numeric board field
visible to members, such as the imported `Story points` field. Sync reads
points when the OpenProject project and work package type use Backlogs.
An omitted value leaves the card's estimate in place. With write-back
enabled, local whole-number point edits and clears are sent using the
work package version. Concurrent changes appear as Sync conflicts.
Sync reports unsupported numeric edits and sends other valid changes.
Work estimates need whole-second precision, story points need nonnegative
whole numbers, and progress needs a whole percentage.

For OpenProject, select **Progress** to mirror percentage complete into the
numeric board field `Progress (%)`. The field must be unique on the board
and visible to board members. Sync keeps the current value when OpenProject
omits progress and clears it when OpenProject sends an explicit null. With
write-back enabled, Sync can also send a whole percentage from 0 to 100 if
the work package schema marks that field writable. Clearing the value
requires the schema to mark it optional as well. If OpenProject requires
progress, Sync reports the skipped clear and sends other valid edits.

OpenProject's descendant totals also sync into board-visible number fields.
Select **Total estimated time (hours)**, **Total remaining time (hours)** or
**Total progress (%)** after creating or importing a single board field with
the corresponding name. Each total includes the work package and its
descendants. Changes flow from OpenProject to WeKan. Null clears the field
and an omitted total leaves it intact.

Select **OpenProject backlog position** to mirror the rank reported by
OpenProject Backlogs into a single board-visible numeric field with that name.
An omitted position keeps the current value and an explicit null clears it.
The field does not change the WeKan list order. OpenProject JSON import
creates the field when the source reports a position. JSON export preserves
that value alongside any Scrum ranking already set in WeKan.

Select **OpenProject source revision** to mirror the last observed work
package revision into a board-visible number field with that name. JSON import
and export preserve the revision, including zero. API writes use the latest
revision returned by OpenProject for optimistic locking.
[OpenProject work package API](https://www.openproject.org/docs/api/endpoints/work-packages/).

Select **OpenProject author name** to mirror the displayed source author in
a single board-visible text field of that name. A link without a title leaves
the field intact, and an explicit clear removes it. JSON import and export
carry the name with the work package. **OpenProject source author path**
and **OpenProject source reporter path** carry the original user references
as read-only text. Import and export include those paths with **People**.
The paths do not change the WeKan card's author or members.

Select **OpenProject source labels** to mirror the original label paths and
any supplied titles in a board-visible text field. An empty source label
list replaces the saved references with an empty list. An omitted or
invalid response leaves the saved references intact. OpenProject JSON
keeps these references with custom fields, independently of editable card
labels.

Select **OpenProject source budget path** to mirror the original budget
reference into a board text field. JSON import and export preserve this path
even when OpenProject omits the budget name. In Sync, an explicit null clears
the field and an omitted link leaves it intact. Use **OpenProject budget
name** to edit the assignment through an allowed budget choice.
API export can reuse a budget ID from a verified Sync mapping on the same
server when the destination form allows it. An edited budget name takes
precedence over the saved reference.


Select **OpenProject source type path**, **OpenProject source status path**,
or **OpenProject source priority path** to mirror the original resource
reference into a board text field. JSON import and export preserve these paths
alongside the display names.

Select **OpenProject source categories** to mirror the original category
links in a board text field. JSON import and export preserve every distinct
category ID, including categories with the same display name. Category
labels continue to control category write-back. When **OpenProject source
categories** is also mapped, Sync can retain multiple existing assignments
for a shared label if their IDs still match the saved source references.
Removing the shared label removes those assignments together.

When API export includes both Labels and Custom Fields, it can reuse the
source category IDs on the same server if the saved Sync references still
match the card's category labels and the destination form allows every ID.


OpenProject exposes read-only origin metadata for some work packages.
Select **OpenProject origin source**, **OpenProject origin identifier**,
**OpenProject origin host** or **OpenProject origin URL** to mirror the
corresponding value into a board-visible text field of the same name.
JSON import and export carry these fields. Sync keeps the current value
on omission and clears it on explicit null. The numeric work package ID
continues to identify cards during Sync.

To mirror the schedule calculated from descendants, select **Derived start
date** or **Derived due date**. Each requires a board-visible date field with
the matching name. Sync applies these values to those fields. Null clears the
date and an omitted value leaves it intact.

For OpenProject, select **OpenProject manual scheduling** or **OpenProject
allow non-working days** to mirror the corresponding work package flag. Each
selection needs one board-visible checkbox field with that name. Sync
preserves both checked and unchecked values, and leaves the field alone when
OpenProject omits the flag. With write-back enabled, local checkbox edits
can also flow to OpenProject.

Select **OpenProject milestone** to mirror the work package type into the
board-visible checkbox of that name. A milestone can be undated. If the
response includes none of its date properties, Sync leaves the checkbox alone.

For OpenProject, select **Time by day** to mirror completed time entries
visible to the Sync credential for the selected work packages. The card’s
Time section lists the date, hours, author and note. These read-only rows
are separate from WeKan’s time entries and billing. If the time-entry
endpoint denies access or returns 404, Sync keeps the previous rows and
continues with the other selected fields. If a work package has more than 500 completed entries,
Sync shows 500 by the latest work dates, with the total count. Members who
can edit the card can select **View All** to browse older entries in pages
of 50, or **Export CSV** to download the completed entries. Both fetch
current work-package entries, up to the 20,000-entry source limit. Notes show
up to 500 characters.
The card displays the rows while the matching source and Time by day are
enabled on its list. Preview marks cards whose time entries would change
without showing author names or notes. The run report includes the number
of cards whose time entries were updated.

For OpenProject, select **Comments** to mirror public work package comments.
Edits update the matching card comment. A successful activity fetch removes
synced copies that are no longer public. If the fetch fails, WeKan keeps the
last synced copies.
Redmine also supports **Comments**. It mirrors public journal notes and
removes synced copies that disappear from the public journal.
Select **Labels** to mirror the Redmine issue's tracker name as a card
label. A tracker change replaces the previous synced label and keeps local
labels. Sync leaves the existing label in place if Redmine omits the tracker
name.
Select **Due complete** to mirror the open or closed flag for the issue's
current Redmine status. Reopening an issue clears the WeKan completion
flag. Missing or unavailable status information leaves it as it was.

Map two statuses from the same Redmine project in **Board Settings → Sync**
to follow an issue between them. The destination sync moves the existing
card by issue ID. On a status mapping, Sync keeps a card if its issue leaves
the filtered read before the destination is synced. With **Subtasks** and
**Dependencies** selected, Sync can resolve the parent and dependency cards
in other mapped statuses of the same project.

For Jira, Linear and OpenProject, select **Due Date** to mirror the issue or work
package's calendar date, including OpenProject milestone dates. WeKan stores
these dates at midnight UTC. An explicitly cleared date clears the card's
due date. An omitted date keeps the card's current value.
For OpenProject, **Start Date** follows the same rules for the work package's
scheduled start. Redmine supports both calendar date fields. ClickUp syncs
both dates with the UTC time returned by its API. Asana syncs UTC times or
stores date-only values at midnight UTC. Todoist mirrors deadlines as due
dates. If a task has both a deadline and a scheduled date, the scheduled
date is the start date. A floating time mirrors only its calendar date.

For Jira and OpenProject, select **Dependencies** to mirror issue links
and work package relations between cards in the synced list. When a source
relation is removed, WeKan removes the dependency it added and keeps local
dependencies.

For Jira, OpenProject, ClickUp, Linear and Todoist, select **Subtasks** to mirror parent-child links within the
synced list. An explicitly empty parent removes the link made by Sync. A
parent field omitted from the response leaves the current link in place.
Redmine also supports **Subtasks** and omits the parent field for issues
without a parent, which clears the link made by Sync.

For Trello, select **Start Date** or **Due Date** to sync dates and times
in UTC. **WeKan → Trello** sends edits to selected titles, descriptions
and dates, including date removals. Use a Trello API key and a token with read and write
access. The separate archive and restore option updates the state of
cards that members archive or restore in WeKan. A board admin can also
enable this option for an independent card or swimlane source. Enter the
Trello API key and a token for that scope. It sends archives made after
activation and reopens cards that WeKan recorded closing from those
archives. Sync checks that each card still belongs to the selected Trello
list before writing.

Scheduled runs use the account that last saved the Sync settings. The server
stores that account ID only in the selected private credential version, alongside
the token; clients cannot choose a different author. Saving settings again binds
the next version to the saving user even when the token is retained. Before
fetching and at subsequent guarded writes, the job requires an existing account
with login enabled and current full-list board write access. Assigned-only
access is insufficient for a scheduled full-list run. Collection hooks execute
with that user context so activities and ordinary History have an author.

After upgrading, save existing Sync configurations once to authorize their
scheduled runs. Versions without an author remain paused and display an error
in Sync; they do not guess an account. Deleted/disabled accounts and removed or
reduced board permissions also stop scheduled runs. Save with an authorized
account to resume. Manual Sync retains the invoking user's existing access
checks. These guards do not cancel writes already in flight or make card writes,
History, activities and downstream notifications one durable transaction.

Before reconciliation, Sync validates the response using the same source-shape
validator as import. A malformed response or parser failure records the existing
last-sync error and leaves cards unchanged; it is not an empty source.
Parsed tasks must also have unique, valid external IDs and text fields. Missing
IDs, duplicates and malformed normalized tasks abort instead of being silently
dropped or overwritten during reconciliation. A valid
empty issue array retains the existing archive behavior.

Fetchers collect every advertised page before reconciliation. Standard Jira
Cloud tenant URLs ending in `.atlassian.net` use REST v3 enhanced JQL search,
request the fields used by the shared parser, and follow `nextPageToken` until
`isLast` is true. Missing termination metadata and repeated tokens abort.
Other Jira URLs retain REST v2 search, which follows `startAt`/`total`, rejects changing totals and
stalled offsets, and advances by the actual returned issue count. GitHub,
Gitea/Forgejo and GitLab follow `Link: rel="next"`; GitLab's `X-Next-Page` is
also supported. Pagination stays on the configured origin and HTTP redirects
are refused. Use the provider's canonical URL. Loops, malformed pages, later
request failures and limits (1,000 pages or 100,000 items) abort the run without
returning a partial collection. Normal per-request timeouts still apply.

Provider contracts: [Jira search](https://developer.atlassian.com/server/jira/platform/rest/v11002/api-group-search),
[Jira Cloud enhanced search](https://developer.atlassian.com/cloud/jira/platform/rest/v3/api-group-issue-search/),
[GitHub pagination](https://docs.github.com/en/rest/using-the-rest-api/using-pagination-in-the-rest-api),
[GitLab REST](https://docs.gitlab.com/api/rest/) and
[Gitea pagination](https://docs.gitea.com/1.26/development/api-usage).
Automated coverage uses mocked provider responses; live-account verification
remain outstanding; Jira Cloud custom domains and government-cloud hostnames
need explicit endpoint configuration in a future change. Pagination cannot
provide an atomic upstream snapshot. Title/description synchronization now stores the last accepted source text on
the card. If both sides change a field differently, the run stops before card
writes and the existing Sync popup identifies up to five conflicting source IDs
and fields. Align the local and upstream text, then retry to accept a common
baseline. Older synced cards without a baseline are adopted only when their
text matches; differing legacy text requires the same resolution.

Sync text writes preserve empty strings and surrounding whitespace in both
the card and its source baseline while retaining schema validation. An empty
source description therefore survives storage and does not cause a repeated
baseline update on every run. Older missing baselines are adopted only when
the local text agrees with the source.

Updates compare the original title, description, archive state, baseline and
board/list location before writing. A concurrent edit aborts the remaining run.
This is not a transaction: earlier successful updates or creations may remain.
New Sync cards use a deterministic database ID for the list, source identity
and external issue ID. Concurrent creation attempts therefore cannot insert
two cards for the same item. A duplicate insertion stops the run with a
creation-conflict error rather than overwriting local work or reporting success.
Retry to reconcile the winning card. If it was moved out of the watched list,
return it before retrying or review **Create replacement here** in the popup.
Existing cards retain their IDs and continue matching by source identity.
This protects new creations only; existing legacy IDs are unchanged.

Scheduled Sync, manual Sync and settings saves now share a private database
reservation per list. A competing request reports that Sync is busy before
fetching or changing credentials. Each operation rereads the list after claiming
the reservation. It expires after 60 seconds and renews every 15 seconds, also
checking ownership before application writes. A replacement worker can reclaim
an expired reservation; the old owner stops at its next check and cannot release
the replacement's reservation. These records contain no provider secrets.

Settings saves first stage an immutable credential version, then update public
settings and `Lists.syncRevision` together in one conditional list write.
Readers select only that revision's credential for that list, never another
staged version. A stop before activation leaves the old pair active; a stop
after activation leaves the new pair active even if cleanup did not finish.
Clearing settings also advances the revision, preventing an old save from
matching a previous empty state. Cleanup removes only the previously selected
credential, so delayed cleanup cannot delete a newer save's token. Legacy
unversioned credentials are adopted on the next same-source settings save.
No token is included in public list data.
Upgrade all server processes that save Sync settings together: older code
updates credential rows in place and does not honor these revisions.

An hourly credential sweep snapshots up to 500 unselected version IDs per list
without reading tokens. Before deleting that snapshot, it conditionally changes
the server-owned `syncCredentialFence` and advances `syncCredentialGeneration`.
Every settings save compares both values when activating its staged credential.
A delayed save from before the sweep cannot select a retired token. Deletion
uses only the snapshotted immutable IDs: later staging stays intact even if
another sweep or counter repair finishes before the first deletion resumes.
Larger backlogs are collected over subsequent sweeps.

Malformed, negative, fractional and exhausted counters reset to zero with a
fresh fence. Ordinary settings saves can repair them too, including a list with
no credential rows; the repair and settings activation are one conditional
write. A numeric reset cannot make an old save eligible again. Unselected rows
with malformed generation values are retired by identity, without trusting
their counters. Selected tokens remain usable; saving settings replaces their
old metadata with a new immutable version. A late abandoned insert is reclaimed
on a later sweep. Failed or uncertain cleanup can be retried.

The scan streams credential IDs and lifetime metadata without reading tokens,
includes disabled Sync configurations, and isolates failures between lists.
Legacy unversioned rows remain protected while a legacy configuration can
select them. Saving settings
binds an explicit version; later sweeps can retire those old rows too. Rows for
missing lists are removed by exact credential identity after checking that
the list is absent.
The sweep does not publish or log credential contents. Upgrade **all** processes
before relying on this cleanup: an older writer that ignores the opaque
fence can still issue unsafe activation writes.

New lists receive a server-generated `syncCredentialIncarnation` on insertion,
including imports that bypass collection hooks. Copies and same-ID recreation
receive a fresh value. New credential versions carry that value, and both
credential reads and settings activation require the same lifetime. Existing
lists without a lifetime field continue using their existing credentials;
a recreated list cannot fall back to those legacy tokens.

Orphan cleanup snapshots each credential identity before checking list absence
and deletes only that identity. Recreating a list between the check and deletion
cannot lose the new list's token. A delayed old save cannot activate on the new
list, and late abandoned staging is collected on a later sweep. Deleted-list
credentials are retained until the next successful hourly scan, not necessarily
removed at the moment of deletion. Soft-deleted lists still exist and keep their
selected credential for undo. Upgrade all writers together, and stop writers
before restoring a database backup; raw database restores bypass this lifecycle.

Reservations do not make card writes a multi-document transaction or durable
job queue. A card write already issued before lease loss cannot be fenced by a
later ownership check. Fencing of in-flight card writes and persisted
reconciliation checkpoints remain pending. Unselected private credential
versions are never used as a fallback credential, including before cleanup.
Server clocks must be synchronized
for the expiry comparisons. A failed run still requires a retry from the start.
Card and subtask copies omit external Sync IDs, source type and text baselines,
so independent work does not become a second target for an upstream issue.
Existing duplicate local mappings stop the run before updates or archives;
resolve the duplicate mapping before retrying.
Source-absence archives use the same conditional card selector. Sync does not
recursively archive subtasks: each archived card must be matched to an absent
source item. If an active subtask is outside the archive plan, the run stops
before card writes. Concurrent child creation is not covered by a transaction.
New Scrum metadata mappings and fully atomic synchronization remain pending.

#### Resolve field conflicts

Open the list's Sync popup and run Sync. For conflicting title, description or
spent-time or mapped estimate values, the popup shows the current WeKan value and freshly fetched
source value. Choose **Keep WeKan value** or **Use source value** for one field
at a time. Keeping local text accepts the source value as the new comparison
baseline, so an unchanged upstream value does not raise the same conflict on
the next run. Neither choice writes to the external provider.

Each choice fetches the source again and verifies the displayed comparison
against the current card, baseline and selected configuration. A changed
comparison must be reviewed again. The conditional card write also rejects a
local change made after that fetch. Only the chosen field and its source
baseline change; Sync then retries and shows remaining conflicts, up to 50 at
a time. The existing popup reports provider and concurrency failures.

Resolution requires board write access. For assigned-only writers, **Sync now**
reviews only their assigned existing cards and reports that full-list Sync was
not run. It does not create, update or archive the whole list or change shared
Sync status. Such users can resolve conflicts on their assigned cards; the
database write also requires their assignment to still exist. Removing an
assignment invalidates an old preview. Restricted previews omit all other
cards, including their identifiers. New shared conflict status uses generic text.
Permissions and assignment scope are checked again after fetching. Scheduled
Sync and manual runs by unrestricted writers retain full-list behavior.
Moved-card creation conflicts still require manual repair. This does not make
the whole Sync run transactional or fence
already-issued card writes after lease loss. New UI strings are English source
entries with the normal English fallback; translation filling remains outside
the current work queue.

#### Preview saved Sync changes

**Preview changes** fetches the saved source and uses the same merge, operation
selection and conflict checks as Sync now. It shows create/update/archive
counts and up to 100 card summaries. When a provider supports moves between
mapped lists, the preview shows the incoming card's move and field changes
together. Changed comparison baselines are included in the write plan and
named in the preview.
Conflicts prevent a ready plan; existing conflict choices remain available.

The preview does not change cards, configuration or the shared Sync status,
including on fetch failure. It uses the normal private per-list reservation
while reading, then releases it. It can inspect a saved disabled source too.
Only unrestricted board writers can request the full-list preview. Restricted
writers are refused before fetching, and access is checked again before a
result is returned. Normal assigned-card conflict review remains available.

The omission inventory counts normalized fields excluded by saved settings or
lacking a Sync mapping, such as labels, owners, dates and upstream status. It
also shows counts of parser warnings and unsupported entries. No omitted field
values, credential values or parser warning bodies enter this inventory.
Fields/rows and title lengths are bounded. Titles render as text.

A second inventory inspects the fetched issue data before normalization. It
reports source paths for unmapped fields (including attachments, comments,
estimates and custom extensions), fields excluded by the saved selection,
alternate values unused by the parser, and values converted to text or another
representation. GitHub/Gitea/Forgejo pull requests excluded by the issue parser
are counted too. Unknown objects are reported at their first unmapped path as
a whole. Counts group occurrences across items; they are not byte-loss counts.
The report contains no field values. It shows at most 100 path/reason rows,
counts additional occurrences separately, and shortens field names to 80
characters. Paths use JSON Pointer escaping for literal slashes and tildes.
Pagination envelopes discarded by the fetcher are outside this inventory.

The preview uses saved settings; changing the form clears the displayed plan.
Sync now fetches and validates again, so the preview is not an approval token
for a frozen plan. The source inventory follows the current parsers; it is not
a complete provider schema or a mapping editor. Binary and history transport
and complete source schema coverage remain unfinished.

#### Card and swimlane sources

Card and swimlane Sync normally use the containing list’s server and
project. A board admin can select a source from the links on cards in
that scope, including a different provider or a source for cards on a
list with Sync unconfigured. Save a separate credential for that
connection. Each run updates only cards linked to the selected source.
An independent source uses its own write-back start time and board-local
field mappings. Mapped fields are offered when the board has a matching
definition. For **Estimate**, choose a board-visible numeric field in the
scope. Jira fields need source field metadata, and GitLab also asks whether
to use weight or time estimate. Save the scope again after replacing a
mapped field.
When the scope uses a different provider or the list has no saved source,
a board admin can enable supported write-back and archival in the scope
itself. For an independent OpenProject source, select **Time by day**,
enable write-back, and enter the time-entry activity ID in the card or
swimlane Sync settings. Sync sends manual entries logged after activation
under the scope's credential. Changing the activity ID starts a new window.
For independent Jira, Microsoft To Do, and Planka sources, the first Sync
with **Labels** and write-back enabled records the baseline. Later runs
send edits using the scope's credential. Turning labels or write-back off
and on starts a new baseline. For independent Google Tasks sources, **Subtasks** and
**Task order** also establish a baseline before write-back. Ordering can
move selected cards around unchanged siblings when the complete sibling
group is linked in the same list and swimlane. An independent Google Tasks
scope can also enable **WeKan → Google Tasks (Move Card to Archive, Restore)**.
Sync uses the task's ETag to send archives made after activation and reopens
tasks that WeKan recorded completing from those archives. With independent
Todoist Sync, enable the recurring archive option and run Sync before archiving a
linked recurring card. The next Sync completes that confirmed occurrence
and restores the card when Todoist advances it to the next date.

#### Recent Sync runs

**Recent Sync runs** reads the latest 20 full-list run reports from the last 30
days. Manual and scheduled runs persist a private starting record before
fetching or changing cards, then store bounded normalized/source field coverage
and a final status. Successful runs include created, updated and archived card
counts. A run with omitted, excluded or converted fields is shown as completed
with warnings. Changing source settings does not erase the list's history.

An unfinished report means the run may still be active or its outcome was never
recorded. Failed and unfinished runs may have changed some cards. Reports do
not infer partial counts, replay writes or roll them back. If the starting
record cannot be stored, the run does not start; a lost final acknowledgement
may leave an unfinished or failed report even after card writes committed.
Previews, disabled/unsupported sources and assigned-only conflict reviews do
not start full-run reports. Individual conflict resolutions are not full runs.

The collection has no publication or client writes. Reading checks full-list
write access and the list's board/lifetime before and after fetching. A new list
reusing an old ID cannot read its reports. The method returns a bounded,
explicit projection; source URLs, credentials, error bodies and card/omitted
field values are never copied into these reports. Refresh explicitly to read
new results. MongoDB expires records after 30 days through a TTL index; reads
also exclude older records. Backends without TTL support need operator-managed
cleanup of old diagnostic records. This is diagnostic retention, not a durable
operation plan: restart/replay checkpoints and in-flight write fencing remain
unfinished. Instance administrators can also inspect reports across boards in
[Problems → Recovery](../../../Admin-Panel/Problems/Recovery.md#sync-run-diagnostics),
with status filters, literal board/list ID search and ten-row server pagination.
That view checks administrator permission before and after reading; it includes
retained diagnostics for deleted lists and offers no replay or undo action.
**Export CSV** downloads retained run IDs, timestamps, statuses and counters
across boards, regardless of the current table filters.

If a list's saved Sync operation can no longer be finished - for example the
list was reconfigured or the user who started it lost write access - that list
cannot Sync and its popup reports it. An instance administrator can discard the
operation in
[Problems → Recovery](../../../Admin-Panel/Problems/Recovery.md#list-sync-operations-that-cannot-be-replayed);
changes already applied stay and the next Sync compares the list with its
source again.

#### Repair duplicate mappings

If multiple visible cards map to the same source item, the popup shows each
extra card and the card whose mapping will remain. Choose **Keep duplicate as
a local card** to remove only that extra card's Sync identity and source
baseline. Its title, description, assignments and other content remain intact;
later Sync runs ignore it. No card or upstream item is deleted.

The retained mapping is selected consistently by card ID, independent of
database cursor order. It is never offered for detachment, so simultaneous
repairs cannot each choose to remove the other's retained mapping. The full
visible mapping group is included in the preview comparison: an added,
removed or edited member requires a new review. The selected card also uses
the existing conditional write and assignment checks. Sync retries after
each successful repair. If the source item has disappeared, normal configured
archival rules still apply to the retained synced card.

Assigned-only writers see only their assigned group members. A duplicate that
is visible only across different users' assignments needs an unrestricted
writer to review the full group. This repair does not merge card contents,
or choose arbitrary replacement IDs. Creation collisions have a separate
replacement action below.

#### Replace a moved or detached Sync card

A card occupying the next creation ID stops the plan before normal card writes.
The popup offers **Create replacement here** to unrestricted writers. Its preview
contains only the incoming source title and description, never the old card's
content or location: that card may now belong to a private board.

The action refetches the source and checks the source settings, selected target
and preview fingerprint. A changed or missing source item or disabled creation
invalidates the choice. It records a conditional decision in the private
`listSyncTargets` collection, then the popup retries Sync to create the card.
The old card stays unchanged. Assigned-only writers cannot choose replacements.

The target is deterministic and stored before insertion. Another worker or a
retry after a lost acknowledgement uses the same target; concurrent inserts
still meet the unique card ID constraint. Later replacements form a new target
from the previous one, and stale decisions cannot overwrite a newer choice.
These private decisions persist across reconnects and process restarts and
contain no credentials. They must not be reset when cleaning up credentials.
This does not provide transactions or fence a card write already issued by a
worker that subsequently loses its lease.

#### Keep a parent whose archival is blocked

When the source item disappears but active subcards outside the archive plan
remain, Sync stops before applying the normal reconciliation plan. The popup
offers **Keep this card local** for the affected parent. This removes only its
Sync mapping and baseline. The parent stays intact, and no subcard is edited,
archived, detached or deleted by this action.

The choice refetches the source and checks that the same parent still has an
archive conflict. A returned source item, removed blocker, changed parent or
disabled archival invalidates the old preview. Subcard identifiers and content
are not returned in the preview. Assigned-only writers can resolve their own
assigned parents, with the assignment checked in the conditional write; full
list reconciliation remains disabled for those callers.

Sync retries afterward. Independently synced subcards retain their own source
rules. If the source item later returns, the existing stable-ID collision guard
preserves the detached local parent and may report a creation conflict. An
unrestricted writer can then explicitly choose a replacement as described above.

#### Which servers List Sync may reach

List Sync requests go through the same SSRF guard as webhooks and imports
([SyncBleed](https://wekan.fi/hall-of-fame/syncbleed/), GHSA-5q84-p3vr-f3xv).
A server address on a private, loopback or link-local network - `127.0.0.1`,
`localhost`, `10.x`, `172.16-31.x`, `192.168.x`, `169.254.x` (cloud metadata),
`::1` and the like - is refused when Sync settings are saved and again on every
request, DNS is resolved once and pinned, and redirects are refused. A refusal
is shown as *The Sync server address is not allowed* and recorded as SyncBleed
in Admin Panel → Problems.

When a failed request is reported to the board, only the server's origin and
the HTTP status are shown, never what the server answered.

A self-hosted Gitea, Forgejo, GitLab or Jira on the server's own network is
allowed by the server administrator only, with the environment variable
`LIST_SYNC_ALLOWED_PRIVATE_HOSTS`: a comma-separated list of exact host names
or addresses as written in the Sync server URL, for example
`LIST_SYNC_ALLOWED_PRIVATE_HOSTS=gitea.lan,10.0.0.20`. Board members cannot
change it. Requests to an allowed host still refuse redirects and time out.

#### Source identity and switching projects

Each card mapping now includes the provider, normalized server URL (including
its path), and project. Equal issue IDs from different projects are separate
cards. Switching source leaves the previous source's cards and baselines intact;
they are neither updated nor archived by the new source. Reconnecting the same
source reuses its mappings. Card and subtask copies omit this identity.

Credentials are bound to the same source. A blank token preserves a credential
only when the source is unchanged. Enter a credential again when changing the
provider, server or project; the previous credential cannot authorize a fetch
for the new source. GitHub uses its fixed API server, while an omitted GitLab
URL means gitlab.com. Equivalent URL casing/default ports and trailing slashes
retain identity; project names remain case-sensitive. URL credentials, query
parameters and fragments are rejected.

After upgrading, save existing Sync settings once before resuming Sync. Saving
the same source binds its legacy cards and credential. Changing or clearing an
existing source first binds its legacy cards to the **old** configuration. If
the old configuration was already removed and unbound Sync cards remain, use a
new list: their original project cannot be inferred safely. Clearing a source
retains card identities and removes its saved credential.

A configuration change detected after fetching aborts before reconciliation.
Status updates are conditional on the fetched configuration, so an old run
cannot recreate cleared settings. This is still not transactional: concurrent
jobs, configuration/credential writes and changes during card writes require
further coordination. Local Chromium tests exercise overlapping IDs, source
switches, empty sources, credential replacement, legacy adoption and reconnects
against an HTTP provider fixture; live-provider verification remains separate.

Fetching and parsing REUSE the existing one-time-import code in
`models/lib/externalParsers.js` (`parseJira`, `parseGithub`, `parseGitlab`,
`parseGitea`) rather than a second implementation; `SYNC_CAPABLE_SOURCES`
lists which of those parsers emit the `externalId` reconcile matches on.
Jira works end to end (fetch, parse, reconcile, create/update/archive).
GitHub/GitLab/Gitea/Forgejo share the exact same job and reconcile logic -
their own fetchers exist in `listSyncFetch.js` - but are less exercised in
this pass; see the CHANGELOG's TODO Later for what remains (moving a card
across lists on an upstream status change, and covering more than issues).
The existing list Sync popup has Title and Description switches. Both default
to selected, including configurations saved before this feature. Excluded text
is not compared, overwritten or advanced in the conflict baseline. New cards
still require a title: with Title excluded they use `Imported item`; an
excluded description starts empty. Selecting no text fields is supported.

The same popup also has **Add Card** and **Move Card to Archive** switches.
Both default to enabled, preserving existing configurations. Disable Add Card
to update matched cards without creating newly discovered items. Disable Move
Card to Archive to retain cards whose items disappear from the source. The
switches are independent of field selection. Disabled archival skips child
archive checks; updates still use conflict detection and conditional writes.
Results count only the selected operations. These settings use the existing
board write permission and do not change manual card creation or archival.

For Jira, **Spent time (hours)** is an additional opt-in switch, off for existing
configurations. The shared Jira parser converts numeric seconds using the same
conversion as import. Zero is a real value; an absent total never clears local
time. The source baseline and conditional update include spent hours, so timer
or manual time edits participate in conflict detection. This syncs the aggregate
total, not individual worklogs. Sprints and releases sync through their own
opt-in switches; see "Sprints and releases (Scrum planning)" below.

Jira aggregate time fields mirror the combined time of the issue and its
subtasks in seconds. Use board-visible numeric fields named **Jira aggregate
original estimate (seconds)**, **Jira aggregate remaining estimate (seconds)**,
and **Jira aggregate time spent (seconds)**. These read-only totals stay
separate from the issue's own estimates and time spent. Jira JSON import and
export preserve the totals, including zero.

To mirror Jira's calculated progress, add board-visible numeric fields
named **Jira progress elapsed (seconds)** and **Jira progress total (seconds)**.
Use **Jira aggregate progress elapsed (seconds)** and **Jira aggregate
progress total (seconds)** for the issue and its subtasks together.
Use **Jira progress (%)** and **Jira aggregate progress (%)** for the
percentages Jira supplies. The read-only values are also preserved in Jira
JSON import and export.

Jira also offers **Original time estimate (hours)** and **Remaining time estimate
(hours)**. Each is opt-in and uses the numeric field created by Jira import,
identified by its original/remaining time marker. Exactly one matching numeric
field must exist on this board for each selection; missing, foreign-board or
ambiguous fields are refused. These fields must be distinct from a separately
selected custom estimate field. Saving records the mapping identities, and
changed mappings require another settings save before Sync can write.

Numeric `originalEstimateSeconds` and `remainingEstimateSeconds` become hours;
flat `timeoriginalestimate` and `timeestimate` are fallbacks when the nested
field is absent. Localized duration strings are not parsed. Zero is retained,
missing values leave the local field unchanged, and explicit null removes only
the selected value. Original, remaining and custom estimates can update together
without replacing unrelated custom fields. Local edits use the same baseline,
Keep local/Use source review and conditional array writes as other estimates.
These values are aggregate issue totals, not sprint scope history or individual
worklogs. The existing History/activity hooks still lack durable effect replay.

Jira also offers an opt-in **Estimate** switch. Select a numeric custom field on
this board whose settings contain a Jira field ID and estimate unit, as created
by a mapped Jira import. The popup displays that ID and unit. Saving records the
mapping identity; a changed/deleted field, unit or mapping stops Sync until the
settings are saved again. Jira Cloud search explicitly requests the selected
custom field. Other custom fields remain unmapped in source-coverage reports.

The selected field stores the estimate as a number without unit conversion.
Zero is a real value. An absent source field leaves the local value untouched;
explicit null removes only the mapped custom-field entry. Other card custom
fields are retained. Accepted source values and the mapping identity form the
comparison baseline. Local edits survive an unchanged upstream value; competing
changes require the existing Keep local/Use source review. Switching mappings
invalidates the old estimate baseline. The card write compares the entire
previous custom-field array so a concurrent edit causes a retry, not a lost edit.
The existing entity History hook records the custom-field change. Successful
array and dotted writes also emit one ordinary custom-field activity per changed
field identity, after the card is saved. Reordering and unchanged values emit
nothing; zero and false remain real values, and clearing a valued field emits
an unset activity. Advanced-filter rules evaluate the saved values using the
board's custom-field definitions. Empty field assignment alone emits no value
activity. Conflicts and rejected writes do not emit success activities.

These hooks compare the collection's previous and post-write snapshots. They do
not provide durable effect replay or exactly-once delivery across crashes or
concurrent writes between snapshot reads. Card storage, activity insertion,
History and downstream rules/notifications remain separate operations.

The private write-plan engine can now store and validate mapped-estimate
snapshots for recovery, preserving unrelated custom fields and source mapping
identities. Real MongoDB tests verify interrupted update/clear replay through
a test adapter. Manual and scheduled Sync are not yet connected to that engine.
A shared mutation planner now builds conditional field patches for saved steps,
preserving unrelated metadata. Production Sync shares its literal-value
selector helper; the complete recovery/application/effect adapter is still
unfinished. Stable caller-persisted intents and private completion records now
let that engine recognize a finished request after cleanup, without rebuilding
its plan. Production Sync does not yet persist or use those intents/records.

Automatic Jira schema discovery, arbitrary mapping creation in this popup,
original/remaining time-estimate mapping, other providers' estimates and durable
replay remain unfinished. Mapping/permission checks and card writes are still
separate operations; these checks do not provide cross-document atomicity.

Configuration methods: `setListSyncSource`, `hasListSyncCredential`,
`syncListNow`, `previewListSync` (`server/methods/listSync.js`), all requiring board write
access.

#### Comments, labels, state and files (GitHub, GitLab, Gitea, Forgejo)

A sync option of its own, off by default, beside **Add card** and **Archive
card** in the Sync popup. With it, a list synced from an issue tracker also
brings each issue's comments, labels, open or closed state and files, so the
board works as that repository's issue tracker in
[Board View / Version Control](../../../Board-Header/Board-Views/Version-Control-View.md), where the
details are described. Cards and swimlanes using that list's settings can
preview and refresh these details in their own scope.

Repository details run after title and description Sync. Any failure is
reported in the Sync result so you can retry it. Everything is keyed by the tracker's own ids
(the comment id, the file's URL, the labels sync itself added), so a second
run writes only what changed upstream, and nothing written in WeKan is
changed or removed.

#### Write changes back to GitLab

[#2698](https://github.com/wekan/wekan/issues/2698). For a list synced from
GitLab, a sync option of its own, off by default: **Write changes back to
GitLab**. With it, what members change on the list's cards in WeKan goes to
the issues at the start of every Sync run, before the run reads GitLab, so the
read that follows finds both sides agreeing:

- **Title and description** edited in WeKan, when the issue still has the
  text both sides last agreed on. The `Source: ... <url>` line Sync adds to a
  card's description is not sent. When both sides changed the same field,
  nothing is written: it stays a [conflict to resolve](#resolve-field-conflicts).
- **Archiving** a card closes its issue, if the issue is open. **Restoring**
  a card WeKan closed this way reopens it. An issue closed in GitLab is not
  reopened by WeKan. For an independent card or swimlane source, a board
  admin can enable **WeKan → GitLab (Move Card to Archive, Restore)**.
  That scope sends archives made after activation and rechecks the issue
  state before closing or reopening it.
- **Comments** written on the card become notes on the issue, with the text
  as written. The note is written by the account of the Sync token. With
  **Comments, labels, state and files** on too, the note is recognised by its
  id and not brought back as a second comment.

Only what happens after write-back was switched on is written: an old
archived card or an old comment is never sent. Text edits waiting on the
cards are sent, because the text baseline says which side changed. At most
100 writes go out in one run; the rest go in the next run.

The Sync token needs the `api` scope. A refused write (an expired token, a
missing permission) is shown in the Sync popup as "Writing back to GitLab
failed", and the read sync still runs. Every write is checked against the
list's Sync reservation right before it, like the run's other writes.
Write-back is not available in Sandstorm, whose network bridge only reads.

A live test against gitlab.com, with the GitLab login that
`releases/mirror.sh` uses (`glab`), is in build.sh / build.bat → Tests →
Live tests (`releases/live-tests/gitlab-write-back.mjs`). It writes only to
one scratch issue in a private `wekan-live-test` project of that account,
which it creates if needed, and deletes the issue at the end.

#### Sprints and releases (Scrum planning)

The Sync settings offer **Sprint (Scrum planning)** and **Releases (Scrum
planning)** as opt-in switches, off for existing configurations, and only for
the sources whose issues carry them. A switch a source cannot carry is refused
when the settings are saved. The mapping is applied only while Scrum is enabled
on the list's board; otherwise, and while a Scrum import, Scrum History restore
or sprint rollover is unfinished, the run syncs everything else, leaves planning
alone and reports `planningSkipped` with the reason.

| Source | Card sprint | Card releases |
| --- | --- | --- |
| Jira | the Sprint custom field: its active sprint, otherwise the last future one listed | every entry of `fixVersions`, in Jira's order |
| GitLab | `iteration` (Premium) | `milestone` |
| GitHub, Gitea, Forgejo | none (their issues have no sprint) | `milestone` |

Jira's Sprint field id differs per site, so Sync finds it the way the Jira
import does: by its schema (`com.pyxis.greenhopper.jira:gh-sprint`) in Jira's own
field list (`GET /rest/api/2/field`). Exactly one field must say it is the Sprint.
Jira Cloud search then requests that field and `fixVersions` explicitly; Jira
Server already returns every navigable field. Both the legacy string form and
the object form of a sprint are read (`models/lib/jiraScrumPlanning.js`).

What a source value means:

- **absent, or malformed** (an attribute the payload does not carry, a sprint
  value in an unknown form, a fix version without an id or name): the card's
  planning is left as it is. A source never clears planning by omission.
- **only finished**: a Jira issue whose only sprints are closed, or a GitLab
  issue in a closed iteration (`state` 3), names no sprint the card can be in;
  the card keeps its sprint. A finished WeKan sprint is never given new work.
- **null or empty** (`iteration: null`, `milestone: null`, an empty Sprint
  field, `fixVersions: []`): the source says the issue has no sprint or release.
- **a sprint or releases**: the card is put in them.

Each source sprint or release is found on the list's board by its source id
first (the record's `provenance` - the source system, the server URL and the
id, as the Jira import also records it). Matching by name ignores case and
surrounding spaces and requires one source record and one eligible local
record. A local record claimed by another source id of the same server is
ineligible. Closed or cancelled sprints are also ineligible. Matching uses
the list's board. A record that is not found is created on the
board with the source's name, goal or description and dates (a GitLab
iteration without a title is named by its dates), as a planned sprint, or as a
planned or released release (Jira's `released`, a closed milestone). A date that
is not a real calendar date is dropped; the record is still created. A sprint is
always created planned: an active Jira sprint or current GitLab iteration has no
commitment snapshot in issue JSON, as the Jira import also reports. A created
record has an id derived from the board and its source, so a retried or replayed
run finds it instead of making another; it is recorded in Scrum History like a
sprint or release made by hand. The default is to create records needed
by card assignments. For an
unfiltered Jira list, **Releases** also creates missing releases from the
project version catalog, and **Sprint** creates missing future and active
sprints from the project's Scrum boards as planned WeKan sprints. These
records can be created even without issue assignments. An unfiltered
OpenProject list also creates missing sprints defined by its project and
releases for versions available to that project, including records with no
work package assignments. An OpenProject link that gives only a title uses
a unique match embedded on the work package first, then a unique match in
the available catalog. A filtered list fetches the catalog when a named
assignment needs it and creates only records attached to its cards.
Unresolved links leave existing assignments in place. A preview reports
resolved links, explicit clears and unresolved links without creating records.

For linked Jira and OpenProject releases on an unfiltered list, Sync tracks
catalog names, descriptions, planned dates and release status separately. A
remote edit applies when the WeKan field still matches its last synced value. A board
admin can run Sync with write-back enabled to send a local edit when the
remote field still matches its last synced value. Date changes must leave
the start on or before the end. Date clears can flow in either direction
when the provider confirms the date is unset. Planned and Released
map to Jira's unreleased and released states and OpenProject's Open and Closed
states. Sync preserves WeKan's Cancelled and OpenProject's Finished states.
WeKan keeps its separate Released at timestamp when Sync changes a status.

The Scrum release editor can queue changes to the Jira archive flag or to
OpenProject’s version sharing and lock settings. A manual unfiltered Sync
with Releases and write-back enabled sends the changes from a board admin
after checking that the provider still has the value the admin edited.
OpenProject lock changes apply only to planned releases and an Open or
Locked version. OpenProject checks the changes against its version form.

The card's planning is compared with the planning Sync last applied, stored in
the card's source baseline (`syncLastSource.sprint`, an empty string for no
sprint, and
`syncLastSource.releases`, both in this board's record ids):

- when the source's planning for the issue changed since that baseline, or there
  is no baseline yet, the source's value is applied - except that a clear is
  applied only against a baseline, so a first Sync never removes a card's
  existing planning;
- when the source's planning did not change, the card keeps what it has: a local
  sprint or release change stays until the source changes that issue's planning.

Releases merge as sets: releases the source removed since the baseline leave the
card, releases it added join it, and a release only WeKan gave the card stays.
Moving a card out of a sprint adds that sprint to the card's past sprints, as a
manual move does, and every planning change moves the card's Scrum revision on
by one, so an open Scrum editor sees the change. Running Sync again with the
same source changes nothing. Planning never produces a field conflict review.

The writes take the same paths as every other Sync field. On the direct path the
card's planning and revision are part of the conditional update's comparison, so
a Scrum edit made meanwhile stops the update with "Sync card changed while
applying updates" instead of being overwritten; the change is then recorded as
the same Scrum History row a manual planning change records. On the durable path
(Sync effects enabled) each card step carries the card's planning and revision
in its before and after snapshots (`server/lib/listSyncSteps.js`); the journal
accepts a planning change only when nothing but the sprint, past sprints and
releases changed, the revision moved on by exactly one, and the step's baseline
records the planning mapping (`server/lib/syncOperationJournal.js`). Its History
plan records the Scrum row, so undo and redo restore the card's planning through
Scrum History, and a replay after a restart applies the same step once
(`tests/listSyncPlanning.test.cjs`). A record created before a step that names
it was later deleted is not re-checked when that step replays.

The source-coverage report shows the mapped attributes as converted to `sprint`
or `releases` when selected; unselected, the GitLab and GitHub milestone and the
GitLab iteration are still reported as the tags the one-time import makes, and
Jira's `fixVersions` as unmapped. Sprint goals and release notes are written
only when a record is created; Jira's epic links, rank and closed-sprint history
are not synced.

### OpenProject source status metadata

Choose **OpenProject source status metadata** in List Sync with a board-visible
text custom field of the same name. Import with Custom Fields selected and
OpenProject JSON export also preserve this metadata. It describes the source
workflow status and is only read from OpenProject. Test a categorized status
and a status without a category, then change the source status and verify
that Sync updates the existing card's field.

## OpenProject meeting agenda items

Select **OpenProject meeting agenda items** in List Sync and map it to a
board-visible text custom field of the same name. Import with **Custom
Fields** selected and OpenProject JSON export also preserve the records.
The field keeps visible agenda items linked to the work package, including
links through meeting outcomes. It includes the source item and meeting
references, notes, and outcomes. Sync reads the agenda when the work package
advertises its meetings tab. A complete empty response clears the field.
A denied, missing, or incomplete response leaves the saved field in place.

## OpenProject cost totals

With **Custom Fields** selected, OpenProject import keeps the source's
formatted overall, labor, and unit costs. To update the totals with List Sync,
select **OpenProject overall costs**, **OpenProject labor costs**, and
**OpenProject unit costs**. Each selection uses a board-visible text field
with the same name. OpenProject controls which totals the credential can
read. Sync keeps a saved total when the source omits it and accepts a
formatted zero as an update. OpenProject JSON exports preserve the amounts
and currency formatting.

## OpenProject summarized costs by type

Select **OpenProject summarized costs by type** in List Sync and map it
to a text custom field. Each row keeps the source cost type and its spent
units. When the report embeds the cost type, WeKan also keeps its name and
singular and plural unit labels. OpenProject determines which rows the
Sync credential can read.

WeKan reads the work package's advertised cost report. If the read is
denied or the report is incomplete, Sync keeps the saved value. A complete
empty report updates the field to an empty list. OpenProject JSON exports
preserve the field for reimport.

## OpenProject source custom field objects

Select **OpenProject source custom field objects** in List Sync and map it
to a board text field with that name. OpenProject import stores unsupported
objects and collections there as JSON keyed by their source custom field
IDs. Arrays containing numbers, booleans or nulls keep their original
types, order and repeated values. Lists of strings still use the ordinary
field import. If the combined JSON exceeds 10,000 UTF-16 code units,
import reports the unsupported fields. OpenProject JSON export preserves
the same record. List Sync uses the
field as a read-only source mapping. Sync updates objects by field ID and
keeps previously saved objects when the API omits those fields. An explicit
null or empty collection clears that field's saved object. This mapping also
preserves the error codes and messages returned for calculated custom fields.
A numeric result without errors clears the previous errors for that field.

After the first successful Sync, WeKan compares the saved JSON by source
field ID. A local change to one entry and a remote change to another can
both apply. If both sides change the same entry differently, review shows
the full result of each choice, including entries omitted by the API.
Each array or nested object counts as one entry. Invalid JSON or a merged
record over the size limit requires whole-field review.

To verify on a live workspace, pick a work package whose API response
includes an object-valued custom field without a supported WeKan
representation or a calculated field with an error. Set `WEKAN_LIVE_OPENPROJECT_URL`,
`WEKAN_LIVE_OPENPROJECT_TOKEN` and `WEKAN_LIVE_OPENPROJECT_PROJECT`
(the numeric project ID), then run
`node releases/live-tests/run.mjs openproject-custom-field-objects`.
The check reads the workspace and runs import, JSON round-trip, and Sync
planning locally. The [calculation recovery check](../../../../../releases/live-tests/README.md#openproject-calculation-recovery)
can compare the same work package before and after a correction. In the
running app, compare the field's ID and value
with the JSON on the imported card. Export the card as OpenProject JSON and re-import it into a
test board, then compare the record again. On a synced test list, change
the value in OpenProject and confirm that the next sync updates the record
on the existing card. Check the Sync coverage report for the source path
and the conversion count.

### Sync from the services WeKan imports from through their API

For **YouTrack**, enter the installation URL and a permanent token. Choose
a project by its database ID. Use the list lookup to map a WeKan list to a
workflow state currently visible in that project's issues. The picker shows
the field and state names and uses their database IDs for the mapping. The
`∅` option selects issues where the state field explicitly has no value.
You can also configure these mappings in **Board Settings → Sync**. A list
can sync the whole project or one workflow target. When another mapped
list confirms a new value for the same field, Sync moves the existing card
and keeps its ID and local data. The Sync actor needs write access to both
lists. Different workflow fields have independent mappings because an
issue can have a value in each. If the issue or its state field is missing
from the response, its existing card stays in place.

New YouTrack API imports keep the initial title, description and resolution
state for comparison on the first Sync. If an issue changes before that
Sync, WeKan updates the existing card. Conflicting edits to the same field
need review. When syncing labels, removing a YouTrack tag removes its
imported label from the card and keeps labels added locally.

For **Azure DevOps Boards**, enter the Azure DevOps Services organization URL
(`https://dev.azure.com/your-organization`) and a personal access token that
can read projects and work items. In **Board Settings → Sync**, use the
project lookup to assign a whole Azure DevOps project or a work item state
to a WeKan list. The lookup identifies states by work item type and name.
Import groups work items by state and creates separate lists when different
work item types share a state name. It carries titles, description text,
tags, dates, completed work, and parent links within the import.

List Sync links cards by work item ID. When a destination list's mapped
state contains an item from another mapped list on the same board, Sync
moves the existing card before applying field changes. The card keeps its
ID, comments, and local data. The Sync actor needs write access to both
lists. Archived cards and ambiguous mappings stay in place.
A work item missing from the response leaves its WeKan card in place.
State-scoped Sync requires a type and state for every returned work item
before filtering the snapshot. Completion follows the state category for
the source work item type when available.

[Azure DevOps work item query API](https://learn.microsoft.com/en-us/rest/api/azure/devops/wit/wiql/query-by-wiql)

For **Notion**, select **Dependencies** to mirror relations as card links.
Both Notion data sources must be accessible to the connection. For a
relation to another data source, the target page must already have exactly
one synced card on the same WeKan board. Sync matches both the data source
and the page ID.
Select **Members** to read one People column named Assignee, Assignees,
Owner or Members. The Notion connection needs access to email addresses.
WeKan matches verified addresses to active members of this board and keeps
independently added card members. Incomplete results preserve existing
assignments.


For **monday.com**, enter your personal API token and choose a board. List
Sync reads active items by item ID. Select the dates, completion and direct
subitems you want synchronized. Dates and completion use uniquely named
Start Date, Due Date and Status columns. Changes flow from monday.com to
WeKan.

For **Microsoft Planner**, use a delegated Microsoft Graph token with
`Tasks.Read` and choose a basic plan. Select the title, description,
start date, deadline and completion fields to mirror by Planner task ID.
See [Microsoft Planner API import and List Sync](./Microsoft-Planner/README.md#api-import-and-list-sync).

For **Businessmap**, enter the HTTPS address of your account on kanbanize.com
and an API key, then choose a board. Sync reads active cards and mirrors
selected titles, plain-text descriptions, deadlines and completion. Cards
are matched by Businessmap card ID and retained if they leave the active set.
See [Businessmap API import and List Sync](./Businessmap/README.md#api-import-and-list-sync).

For **Wrike**, enter the base URL for your Wrike region and an access token,
then select a folder or project. WeKan reads its descendants and updates
existing cards by Wrike task ID. Select the dates, completion and subtask
fields you want synchronized. Changes flow from Wrike to WeKan.

For **Plane**, enter the API server URL followed by the workspace slug,
and an API key with project, state and work-item read access. For example,
use `https://api.plane.so/my-team` for the hosted workspace `my-team`.
Choose the project from the lookup results. WeKan uses API v2 and falls back
to Community Edition’s API v1 when the v2 project API is unavailable.
API import creates lists from project states and preserves the work item hierarchy. List Sync follows
work item UUIDs and can mirror titles, descriptions, start and target
dates, completion, labels, and parent links. Select **Members** to match
Plane assignees with verified WeKan board-member emails. Missing emails
keep existing assignments. A confirmed unassignment removes only the
assignments added by Sync. When a destination state confirms a move, Sync
keeps the existing card ID, local edits, and parent links. A work item
missing from the state response stays in its current list.

For **Vikunja**, enter the instance URL and an API token with permission
to read projects and their tasks, then select a project. WeKan reads an
unfiltered List, Table or Gantt view, including completed tasks. API import
uses the first unfiltered manual Kanban view for list order, names and
limits when every task has one confirmed bucket there. Otherwise, tasks
stay grouped by completion. Import the fetched JSON unchanged to prefill
the project and any confirmed bucket mappings in Sync. Enter your API
token again to start Sync.

List Sync follows task IDs and can
mirror titles, descriptions, start dates, due dates and completion.
Select **Labels**, **Subtasks** or **Dependencies** to mirror the
corresponding task data. A confirmed removal clears links or labels
added by Sync. Missing label or relation data stops the selected run
before it changes cards. Select **Comments** to mirror edits and deletions
by Vikunja comment ID. If the token cannot read a task's comments, Sync
keeps the previous copies. Comments added in WeKan stay on the card.
Comment reads are limited to 5,000 tasks and 20,000 comments per project.
Enable write-back to send selected title, description, start date and due date changes.
Sync writes the WeKan description as escaped text in Vikunja HTML and
carries over checklist headings, item text and checked states when replacing
or clearing the description. Checklist formatting is converted to plain text.
The token must have the Tasks **Read One** and **Update** permissions
on a server with Vikunja's v2 API.
Sync tests the source project and previous field values before applying
the patch. Clearing either date sends Vikunja's empty date value.
Write-back can also complete or reopen a non-repeating task. Sync checks
its repeat settings before sending the change. It reports skipped
completion edits for repeating tasks and sends other eligible edits.

For **Taiga**, enter the server address and access token, then select a
project using **List what can be imported**. List Sync brings in its user
stories, tasks, issues and epics. Select **Subtasks** to mirror the parent
relationships between them. Select **Comments** to mirror the visible
comments, including later edits and deletions. Select **Attachments** to
mirror Taiga files in list, card, or swimlane Sync. When you select files
during API import, the first Sync reuses unchanged copies. Preview shows
which cards have attachment changes, including after a move between
mapped statuses. A changed file replaces the previous
synced copy after a successful download. Deleted copies can be recovered
from card history.
Files added directly in WeKan stay on the card. Changes flow from Taiga to WeKan.

Map statuses for the same Taiga work-item type in **Board Settings → Sync**
to follow an upstream move. Sync keeps the card, its local data, and its
copied attachments. With **Subtasks** selected, Sync resolves an epic or
user-story parent in another mapped list in that project. When the source
read omits the parent record, the existing relationship stays in place.

Since 2026-11-28 a list can be kept in step, one way, with a **Microsoft To
Do** list, a **Google Tasks** task list, a **KanbanFlow** board, a
**Planka** board or a **Trello** list (`models/lib/apiSyncSources.js`). For
Trello, type the API key (https://trello.com/app-key) in the username field
and the token as the credential; they go only to api.trello.com, in the
Authorization header. A Trello list is a Sync source only: a whole board is
imported by Add Board / Import / Trello. They use the same clients
(`models/lib/apiImport/<service>.js`), parsers and SSRF-guarded request
(`server/lib/apiImportRequest.js`) as Add Board / Import from the service's
API, and each task's own id is the card's external id, so a re-fetched task
updates its card. In the list's Sync settings, choose the service, type its
sign-in (an access token, or Planka's address, username and password) and
press "List what can be imported" to pick what to sync; a hosted service has
no address to type. Nothing is written back: WeKan's clients for these
services only read.

For **Microsoft OneNote**, use a Microsoft Graph access token with
`Notes.Read` and select a notebook. List Sync uses each page's ID to
update its card, including pages in nested section groups. Select
**Description** to fetch page text and **Subtasks** to mirror subpage
relationships. Edits flow from OneNote to WeKan. Use the OneNote board
import for to-do checklists.

For **Microsoft Teams**, use a Microsoft Graph access token from a work or
school account. Select a chat with `Chat.Read` or a channel with
`Team.ReadBasic.All`, `Channel.ReadBasic.All`, and administrator consent for
`ChannelMessage.Read.All`. Sync keeps one card for the conversation. Select
**Comments** to mirror messages and channel replies, including edits and
deletions. Comments written in WeKan stay on the card. Changes flow from
Teams to WeKan.

For **Google Keep**, use a Google Workspace OAuth access token with the
`keep.readonly` scope and select **Google Keep (all notes)**. Sync matches
cards by note resource name. **Description** mirrors note text or list items
with their checked state. If a note disappears from the accessible results,
its card stays in WeKan. Use the Google Keep board import to create native
WeKan checklists from list notes.
[Google Keep API reference](https://developers.google.com/workspace/keep/api/reference/rest/v1/notes/list)

#### TickTick

For **TickTick**, use an OAuth access token with the `tasks:read` scope.
Select a project to import its visible tasks, columns, and checklists.
Import keeps the completion status even when a task has no due date.
In Board Settings Sync, choose a project or look up a column within it.
Enter `project/column` to map a column by ID. Choose one mapping per
column and use column mappings on boards imported with several columns.
A scoped sync needs the API to provide task column assignments. When the
destination column reports a task linked to another mapped list on the same
board, Sync moves the existing card and keeps its ID and local data. The
Sync actor needs write access to both lists. To collect unassigned tasks,
map **Tasks** to `project/~`. This mapping accepts only tasks with an
explicitly null or empty `columnId`. Without it, unassigned tasks stay
in place. An omitted assignment never triggers a move.
List Sync uses the task ID to mirror the title, description, start and due
dates, and completion when TickTick returns it. The API can omit completed
tasks, so a missing task leaves its WeKan card in place. Use the CSV backup
import when you need completed tasks that the API omits.
[TickTick Open API](https://developer.ticktick.com/docs#/openapi)

### API packages on npm (checked 2026-11-28)

Ready-made API clients exist for many of these services. None is a WeKan
dependency yet, on purpose: WeKan's own clients send every request through its
SSRF guard (the address is chosen by a board member, so private, loopback and
link-local addresses are refused, DNS is resolved once, and no redirect is
followed), and most of these packages bring their own HTTP client, which
would go around it. A package can be used once it takes the request function
or `fetch` it is given, and it is at least two weeks old.

| Service | Package | License | Its dependencies | Note |
| --- | --- | --- | --- | --- |
| Jira | `jira.js` 6.4.0 | MIT | zod | |
| Trello | `trello.js` 2.3.0 | MIT | zod | |
| Microsoft Graph (To Do, OneNote, Teams) | `@microsoft/microsoft-graph-client` 3.1.0 | MIT | tslib, @babel/runtime | |
| GitHub | `@octokit/rest` 22.0.1 | MIT | @octokit/core and its plugins | |
| GitLab | `@gitbeaker/rest` 44.1.10 | MIT | @gitbeaker/core, requester-utils | |
| Asana | `asana` 3.4.0 | Apache-2.0 | superagent, @babel/cli | |
| Google Tasks | `@googleapis/tasks` 18.0.0 | Apache-2.0 | googleapis-common | |
| Notion | `@notionhq/client` 5.32.0 | MIT | none | |
| Linear | `@linear/sdk` 104.0.0 | MIT | @graphql-typed-document-node/core | |
| monday.com | `monday-sdk-js` 1.0.0-beta | MIT | node-fetch | |
| Gitea, Forgejo | `gitea-js` 1.23.0 | MIT | none | |
| ClickUp | `clickup.js` 5.0.0 | MIT | none | |
| Todoist | `@doist/todoist-api-typescript` 7.10.0 | none named on npm | @doist/todoist-sdk | ask before use |
| Basecamp | `basecamp-api` 1.5.1 | MIT | lodash, request, winston, xml2js | unmaintained since 2016 |
| Kanboard | `kanboard` 0.0.3 | MIT | none | unmaintained since 2017 |
| Redmine | `node-redmine` 0.2.2 | GPL-3.0 | | not usable: GPL |
| Nextcloud (Deck) | `@nextcloud/axios` 2.6.0 | GPL-3.0-or-later | | not usable: GPL |

Whether a package takes the request function it is given has to be read from
its source before it is used; that was not checked here.

## How the numbers are calculated

- **Schedule** ([server/listSync.js](../../../../../server/listSync.js)): the
  synced lists are scanned every 15 minutes; Sync operations interrupted by a
  restart are replayed every minute; stale credentials are cleaned up every
  hour.
- **Fetching** ([server/lib/listSyncFetch.js](../../../../../server/lib/listSyncFetch.js)):
  one request may take 20 seconds and answer at most 32 MB; a run reads at most
  1,000 pages and 100,000 items. A rate-limited answer is waited out once when
  the source frees up within 60 seconds; a longer wait ends the run, and the
  next scheduled run picks it up.

## How it works in WeKan

The list's settings are `Lists.syncSource`
([models/lists.js](../../../../../models/lists.js)); the credential is kept
server-only in `ListSyncCredentials`
([models/listSyncCredentials.js](../../../../../models/listSyncCredentials.js)),
which has no publication. The methods are in
[server/methods/listSync.js](../../../../../server/methods/listSync.js), the
scheduled job in [server/listSync.js](../../../../../server/listSync.js), the
fetch in [server/lib/listSyncFetch.js](../../../../../server/lib/listSyncFetch.js)
and the reconciliation in the pure
[models/lib/listSyncReconcile.js](../../../../../models/lib/listSyncReconcile.js),
pinned by [tests/listSyncReconcile.test.cjs](../../../../../tests/listSyncReconcile.test.cjs)
and the popup by
[tests/listSyncUiWiring.test.cjs](../../../../../tests/listSyncUiWiring.test.cjs).
The details are in the List sync section above.

### Implemented formats and completeness work

The current contract, newest provider/API references, complete field inventory,
loss accounting and restart behavior are maintained in
[Format-Coverage.md](./Format-Coverage.md). The historical issue table below is
retained as provenance; it is not the current format specification.

### Historical issue inventory

[More](https://github.com/wekan/wekan/issues/4578)

#### WeKan kanban

From | Import | Export | Sync | In Progress
------------ | ------------- | ------------- | -------------  | -------------
[CSV/TSV](./CSV/README.md) | CSV/TSV | [Custom Fields](https://github.com/wekan/wekan/issues/3386), [Hours](https://github.com/wekan/wekan/issues/1907), [Custom Fields value and name](https://github.com/wekan/wekan/issues/3769) | | [Error 500](https://github.com/wekan/wekan/issues/5132)
JSON | [Checklists](https://github.com/wekan/wekan/issues/904), [Sandstorm Header](https://github.com/wekan/wekan/issues/1850), [Upload](https://github.com/wekan/wekan/issues/4615) [File](https://github.com/wekan/wekan/issues/2178), [Templates Name](https://github.com/wekan/wekan/issues/2727), [Cards/Lists](https://github.com/wekan/wekan/issues/2340), [List Order](https://github.com/wekan/wekan/issues/1602), [Invisible](https://github.com/wekan/wekan/issues/5154), [List Color](https://github.com/wekan/wekan/issues/3615), [Comments](https://github.com/wekan/wekan/issues/4228), [Labels](https://github.com/wekan/wekan/issues/813), [Subtasks](https://github.com/wekan/wekan/issues/4420) | JSON, [Checklists](https://github.com/wekan/wekan/issues/904), [Cards/Lists](https://github.com/wekan/wekan/issues/2340), [Card](https://github.com/wekan/wekan/issues/4197), [Labels](https://github.com/wekan/wekan/issues/813), [List Order](https://github.com/wekan/wekan/issues/1602), [Version](https://github.com/wekan/wekan/issues/1922) | [Bidirectional](https://github.com/wekan/wekan/issues/1322) |
[Any](https://github.com/wekan/wekan/issues/3775)
Excel | | XLSX | |
Board HTML |  | [Card Content](https://github.com/wekan/wekan/issues/4004), [Link to Minicard](https://github.com/wekan/wekan/issues/3812) | |
Clipboard | [Markdown](https://github.com/wekan/wekan/issues/2142) | [Markdown](https://github.com/wekan/wekan/issues/2142), [Board JSON](https://github.com/wekan/wekan/issues/1918) | |
Text | [DragDrop](https://github.com/wekan/wekan/issues/1941) | [Boards/Swimlanes](https://github.com/wekan/wekan/issues/2185) | |
Print | | [Board](https://github.com/wekan/wekan/issues/2794) | |
CLI | [Sandstorm](https://github.com/wekan/wekan/issues/1695) | [Sandstorm](https://github.com/wekan/wekan/issues/1695) | |
WeKan All Boards  | | [ZIP](https://github.com/wekan/wekan/issues/4902) | | 

#### Other kanban

From | Import | Export | Sync | In Progress
------------ | ------------- | ------------- | -------------  | -------------
[Trello](./Trello/trello/Migrating-from-Trello.md) | JSON, [Feedback](https://github.com/wekan/wekan/issues/1467), [File Upload](https://github.com/wekan/wekan/issues/529) | | | [Attachments](https://github.com/wekan/wekan/issues/4877), [Sandstorm Attachments](https://github.com/wekan/wekan/issues/2893), [CheckLists UserId](https://github.com/wekan/wekan/issues/4417)
[Jira](./Jira/README.md) | | | |
[Asana](./Asana/README.md) | | | |
[Zenkit](./ZenKit/README.md) | API and JSON | JSON | [Zenkit → WeKan](./ZenKit/README.md#sync-a-collection-with-a-wekan-list) |

### Wishes

Done since these issues were opened: Focalboard, Todoist, Taskwarrior,
todo.txt, Notion, Redmine, Leo, Org mode and Microsoft Planner import and
export, and GitHub, GitLab and Gitea issues. See
[Import / Export with other tools](./External-Tools.md) for every format
supported now.

#### Other Kanban

From | Import | Export | Sync | In Progress
------------ | ------------- | ------------- | -------------  | -------------
[Focalboard](https://github.com/wekan/wekan/issues/4659) |  |  |  |
[Google Tasks](https://github.com/wekan/wekan/issues/5182) |  |  | |
[Notion](https://github.com/wekan/wekan/issues/4659) |  |  |  |
[TaskWarrior](https://github.com/wekan/wekan/issues/827)  |  |  |  |
[Todo.txt](https://github.com/wekan/wekan/issues/152) |  |  |  |
[Todoist](https://github.com/wekan/wekan/issues/4659) |  |  |  |
[Redmine](https://github.com/wekan/wekan/issues/1150) |  |  |  |
[RestyaBoard](https://github.com/wekan/wekan/issues/3181) |  |  |  |
[Rust Kanban](https://github.com/yashs662/rust_kanban) |  |  |  |
[Leo and Emacs Org mode](https://github.com/wekan/wekan/issues/2186)  |  |  |  |
[Microsoft Planner](https://github.com/wekan/wekan/issues/2642)  |  |  |  |

#### Issues and SCM

From | Import | Export | Sync | In Progress
------------ | ------------- | ------------- | -------------  | -------------
[GitHub](https://github.com/wekan/wekan/issues/5145) |  |  | |
[GitLab](https://github.com/wekan/wekan/issues/5145) |  |  | |
[Fossil SCM](https://github.com/wekan/wekan/issues/5145) |  |  | |
[Git-Bug](https://github.com/wekan/wekan/issues/5145) |  |  | |
Gitea
Gogs | | | [wekan-gogs](https://github.com/wekan/wekan-gogs) | 

#### Wiki

From | Import | Export | Sync | In Progress
------------ | ------------- | ------------- | -------------  | -------------
Confluence |  |  | |

#### Stored activity delivery coordinator (internal)

`server/lib/syncActivityDelivery.js` composes the durable delivery stages used
by a saved activity's `completeDelivery` callback. It requires a durable rules
adapter first, then confirms the existing stored notification and webhook plan
IDs. A fulfilled Promise without the correct receipt does not complete a stage.
All required adapters are checked before any effect. Ownership and captured
feature policy are checked before and after every stage; each adapter receives
an isolated copy of the original activity and policy.

When notifications are disabled in the saved policy, rules still run and must
confirm their receipt; notification and webhook adapters are not invoked.
Replay revisits the stages through their own receipt reconciliation, rather
than using in-memory success flags. The coordinator does not itself guarantee
that an arbitrary supplied adapter is durable.

`server/notifications/storedActivityDelivery.js` binds this coordinator to the
actual stored notification and webhook entry points and current feature flags.
It deliberately requires the caller to provide durable rule execution: calling
ordinary `RulesHelper.executeRules` is not enough to make rule effects safe to
replay. This internal binding is not invoked by manual or scheduled Sync yet.
Durable rules, shared History-chain coordination, job activation and lifecycle
remain prerequisites. The current tests exercise the coordinator and binding
with scripted adapters; they do not claim end-to-end rule execution or external
webhook delivery.

#### Stored rule selection plans (internal)

`server/lib/syncRulePlan.js` prepares and persists an immutable rule selection
for one saved activity/effect identity. It freezes the ordered rule documents
before awaiting action reads and saves each action definition or an explicit
null for an absent action. Duplicate matches remain separate invocations with
ordinal receipt identities, matching ordinary rule iteration. An empty result
is persisted too, so later rules cannot silently join a resumed operation.

The plan binds the exact activity hash, actor, board, card and effect ID. Its
checksum, shape, rule ownership and action references are validated on replay.
Preparation is bounded to 1,000 invocations and 14 MiB, with incremental size
checks; it does not repeatedly serialize an ever-growing complete plan. Lost
insert replies are reconciled by readback, and simultaneous first builders
reuse whichever valid plan was actually stored.

This is selection/configuration storage, not action execution. Cross-board
action definitions retain their destination so a future executor can validate
access there. Target resolution, substituted variables, relative dates, live
rule/action permission checks and durable per-action mutation receipts still
need implementation. No external side effect is performed by this module, and
it is not wired to ordinary rules or manual/cron Sync. Do not acknowledge the
rules stage merely because its selection plan was stored.

The internal `captureStoredSyncRulePlan` entry point now binds preparation to
`RulesHelper.findMatchingRules` and raw action documents. It stores plans in the
private `listSyncRulePlans` collection, with board/card indexes and no TTL.
Before preparing or reading a saved plan, it checks the owning journal guard,
current activity/notification policy, exact stored activity, enabled actor,
board write permission, assigned-only card restrictions and current board/list/
card scope. A moved card, deleted list, changed activity or revoked actor stops
capture. Stored plans are reused even if rule configuration later changes;
the future action executor must still apply its live permission/configuration
checks before effects.

The collection is registered at server startup but has no publication or client
write access, including for administrators. This entry point captures matching
configuration only: it never calls `performAction` or `executeRules` and is not
a rules-completion receipt. Ordinary rule behavior and manual/cron Sync remain
unchanged until durable command execution is implemented.

The internal `executeRulePlan` coordinator validates the complete saved plan,
reads all invocation checkpoints and resolves every required action adapter
before dispatch. Checkpoints bind the entire plan checksum and invocation
identity. Completed checkpoints must form an ordered prefix; damaged evidence,
unsupported pending actions or false acknowledgements stop execution. Explicit
missing-action and empty selections receive durable no-op completion evidence.
Lost insert replies are reconciled through exact stored readback, and a fresh
coordinator skips confirmed invocations before continuing the remaining order.

This coordinator requires a journal-owned lease and live scope/policy guard.
Each action adapter must prepare and reconcile its own durable command and
mutation receipts before returning the invocation ID. A crash after a mutation
but before its checkpoint revisits that adapter, so ordinary `performAction`
must not be supplied as an adapter. This module does not register production
storage or enable manual/cron Sync. Durable command preparation, target and
variable resolution, real action adapters and their integration remain TODO.

`runStoredSyncRules` now binds this coordinator to the actual saved selection
and private `listSyncRuleReceipts` storage. The collection has an effect index,
no TTL, no publication and denied client writes. The entry point shares the
capture guard for exact activity, live policy, actor permissions and current
board/list/card scope, including when reading completed receipts. It requires
explicit durable adapters for pending actions; no ordinary action fallback is
installed. Empty saved selections can be completed without action adapters.

This is still an internal entry point, not a manual/cron activation. The current
scope guard also stops after a rule moves the source card; durable movement
commands need explicit before/after scope handling before those adapters can be
implemented. Full-app coverage exercises actual rule selection and receipt
storage using a scripted action acknowledgement, not a real durable mutation.

Localized email preparation is now available separately through
`EmailLocalization.prepareEmail`. It resolves the recipient/site language,
loads its catalog and returns the final transport fields without sending.
Ordinary `sendEmail` uses the same preparation, preserving literal body, HTML,
sender and optional Reply-To behavior. A future rule-email command can persist
these final strings before dispatch, avoiding changes from later locale edits.
No durable rule-email command or dispatch worker is installed by this change.
The notification outbox is not a drop-in rule-email adapter: it groups messages
by user and resolves the delivery address later, whereas a rule may name an
external address and needs its captured message and recipient preserved.

The internal `ensureRuleEmailCommand` storage primitive freezes fully prepared
transport fields for one email invocation. It requires the complete validated
rule plan and invocation index, binds the command to the plan checksum,
activity hash, actor and board/card scope, and verifies exact stored shape and
content checksum on every read. The first persisted recipient, sender, subject,
text, HTML and optional Reply-To remain authoritative. Preparation must perform
no send or mutation; it runs only when no command exists.

Commands accept only those transport fields, bound header lengths and a 1 MiB
mail payload. Header line breaks, unknown transport options, mismatched plans,
corrupted content and unconfirmed writes are rejected. Concurrent builders and
lost insertion replies converge through stored readback. Callers provide the
operation lease and live access/policy guard; this primitive does not acquire
one. It neither enqueues nor sends mail and is not a rule-completion receipt.
Production collection registration, actual rule-variable preparation and a
recipient-aware durable dispatch worker remain unfinished.

`captureStoredSyncRuleEmailCommand` now connects command storage to actual rule
variable resolution and localization. It captures the saved selection first,
then prepares one indexed email action using the same recipient lookup, token
substitution and card-context footer as ordinary rule mail. Final localization
runs before insertion into the private indexed `listSyncRuleEmailCommands`
collection. Missing HTML is omitted rather than serialized into a null field.
The collection has no TTL or publication and denies all client writes.

Capture and replay both check exact activity, live policy, actor permission and
current board/list/card scope. A saved message remains unchanged when the card
title or action recipient later changes. This entry point only prepares and
stores: it does not enqueue mail or acknowledge a rule invocation. Dispatch,
recipient/configuration revocation handling at send time and operator recovery
still need implementation before manual/cron activation.

The internal rule-email acceptance helper derives intended recipients using
Meteor Email's own MailComposer envelope, including display names, quoted
commas, groups and internationalized domains. It rejects empty, malformed or
oversized recipient sets, deduplicates exact envelope addresses and preserves
local-part case. Confirmation requires the transport to accept every intended
address, report no rejected recipients and include no unexpected addresses.
Console-only sends, hook-suppressed results and partial acceptance cannot count
as successful delivery. These helpers do not send, persist delivery state or
install a worker. Ambiguous-send recovery and operator handling remain TODO.

The internal `dispatchRuleEmail` primitive now records an attempt before calling
its sender. It validates the immutable command against its complete parent
plan, compiles the native recipient envelope and reads back the exact unique
attempt before sending. A confirmed acceptance of every recipient permits a
conditional transition to `sent`; exact readback reconciles lost insertion or
completion replies. A confirmed sent receipt returns the invocation ID without
another send, including through a fresh database connection.

Any existing `sending` attempt stops replay. SMTP rejection, partial acceptance,
ownership loss or a crash after dispatch may leave that state; it is not safe
to infer whether the remote server accepted mail. Raw transport errors and
recipient payloads are not copied into attempt metadata. There is currently no
automatic retry or operator resolution for these attempts. The caller must
supply live scope/configuration checks, its operation lease and cancellable SMTP
capacity slot. Production collection registration, actual sender binding,
recovery controls and manual/cron integration remain unfinished.

`runStoredSyncRuleEmail` now binds attempts to private indexed
`listSyncRuleEmailAttempts` storage and dispatches final captured mail through
Meteor Email within the shared cancellable SMTP capacity slots. It requires
unchanged rule/action documents, unchanged currently resolved recipient/sender,
and the existing exact-activity, policy, actor and board/list/card guard.
Disabled matching local recipient accounts are refused; external recipients
remain supported. Account lookup ignores email address case while SMTP
acceptance still uses the native envelope exactly.

New version-2 email commands store a versioned source binding with the mail:
the ordered card IDs, board IDs, card types and link targets, plus any terminal
linked-board ID. The command checksum covers both. Capture resolves the source
once for content and binding, then rechecks access after localization. Dispatch
checks the persisted chain before and after its asynchronous policy reads;
retargeting, moving, deleting or losing read/assignment access stops delivery.
Source metadata is never passed to SMTP. Ordinary cards also receive a binding.

Version-2 source bindings also capture voting/Poker section visibility,
public-voter status and Poker end time for every card in the source chain.
Dispatch refuses changes to these visibility fields before sending captured
results or names. Version-1 source bindings remain readable for commands
captured before voting details were supported; new preparation always writes
version 5. This source-binding version is separate from the command version.
Version 3 adds terminal linked-board voting/Poker visibility to the evidence,
rechecking it independently of the wrapper card and board. Versions 1 and 2
remain valid for older snapshots that did not include linked-board voting;
all new preparation captures the target policy, including its Poker end time.
Version 4 additionally captures the six Scrum card-field visibility flags for
each source board. Changing any flag stops a stored dispatch, preventing a
previously visible Scrum value from surviving a later visibility restriction.
Earlier binding versions remain readable for pre-Scrum-content snapshots.
Version 5 records the source chains used for related-card titles and converted checklist subtasks,
including terminal linked boards. These are one-level reference chains, not recursive
card exports. Capture deduplicates references and permits up to 1,000 chains; dispatch rechecks their identity,
read/assignment access and disclosure settings even if the original card no
longer references them. Loss of board-admin access used during preparation
also blocks sending. Fingerprints of the custom-field definitions used in
Details are stored and rechecked, including later public-to-admin-only changes.
Commands including Details with an older binding require
operator recovery because their related sources cannot be inferred safely.
Commands, including source evidence and attachments, are bounded to 15 MiB.


Legacy version-1 commands remain valid for inspection, but the application
refuses dispatch without source evidence, including sent-receipt reconciliation
through this entry point. It does not guess a chain from today's links or
replace the saved mail. Operator resolution/migration remains pending.

This is an explicit internal entry point, not a scheduled worker or automatic
Sync activation. It reuses sent receipts and refuses uncertain attempts. The
full-app test uses real collections, slot ownership and command preparation,
but replaces Email.sendAsync with controlled transport responses; real network
delivery is not established by that test. Operator resolution, recovery UI and
manual/cron rule-stage wiring remain unfinished.

A second full-app test now drives `runStoredSyncRuleEmail` through the real
Meteor Email transport to a TCP SMTP server bound only to loopback. It verifies
captured subject/body/card-description content, accepted-delivery persistence
and no second connection on replay. Closing the socket after receiving DATA
but before acknowledgement leaves an uncertain attempt; replay opens no new
connection. A multi-recipient send with one accepted and one rejected address
likewise remains uncertain and is not automatically repeated. This covers the
actual local transport path, not external SMTP-provider interoperability or
operator resolution of uncertain attempts.

The stored rules coordinator now installs the durable email adapter by default.
It maps each frozen invocation to its plan index, dispatches through the stored
command/attempt entry point, and writes rule checkpoints only after the exact
invocation receipt returns. The shared saved-activity delivery binding now uses
this stored rules stage by default; explicit internal adapters remain possible.
Unsupported pending actions still fail preflight before any email dispatch.
Ordinary `performAction` is never used as a fallback.

This connects email and empty/missing-action selections through the internal
saved-activity pipeline, including when watcher notifications are disabled.
It does not activate manual/cron Sync. Other action adapters, shared History
coordination and operator resolution of uncertain sends remain unfinished.

The administrator-only `syncRuleEmailRecoveryReport` method now exposes paged
attempt metadata: command/invocation/attempt IDs, timestamps and sent,
unconfirmed or invalid status. It reads a metadata projection only, never the
command body or recipient address. Searches are literal ID matches, pages hold
ten rows, and out-of-range pages clamp to the current last page. Access is
checked before and after the read, with a per-connection request rate limit.

An unconfirmed attempt may still be in flight; the report does not infer
failure or authorize retry from its age. Counts and pages are separate reads,
so concurrent changes do not form a database snapshot. Admin Panel → Problems
shows this report; the method has no mutation, resend, discard or acknowledgement
action.

An offline maintainer can reconcile one uncertain attempt only after independent
SMTP evidence confirms acceptance of **every** recipient:

```sh
node releases/recover-rule-email.cjs --command <command-hash> \
  --attempt <attempt-UUID> --operator <maintainer-name> \
  --evidence <opaque-log-reference> --offline --confirm-accepted
```

Set `MONGO_URL` to the intended named database. Stop all application and delivery
workers, including other recovery processes, and keep them stopped throughout.
The flags are operator assertions; the tool cannot discover remote workers or
verify SMTP logs. Never use it for partial or unknown acceptance. Evidence is an
opaque reference, not recipient addresses, credentials or message content.

The tool first stores an immutable decision in `listSyncRuleEmailResolutions`,
then conditionally reconciles the exact attempt to `sent` and verifies readback.
It reads command identity metadata only and never sends, changes, discards or
resets mail. `finishedAt` records the confirmation time, not an inferred original
SMTP acceptance time. These are separate writes; if interrupted, repeat the
identical arguments while writers remain stopped. Conflicting evidence, changed
attempts and damaged decisions fail closed. A matching completed decision is
idempotent, and an already-sent attempt without a decision stays unchanged.
Normal dispatch still applies source-access guards before reusing the receipt.

Legacy unbound commands, obsolete Details bindings, partial/unknown acceptance
and online operator resolution remain unfinished. This tool does not make those
commands eligible for dispatch or activate manual/cron Sync.

#### Stored archive rule command preparation

`server/lib/syncRuleArchiveCommand.js` captures archive/unarchive rule cascades
before any card write. It binds the command to the saved rule plan, invocation,
actor, board and root card. Its single timestamp and bounded card snapshots
survive restart. Descendants precede parents, matching ordinary recursive
archive/restore; an already satisfied root captures only itself, matching the
rule helper's no-op behavior.

The owner must hold the operation lease and authorize every captured card,
including children in other lists. Capture rejects cross-board descendants,
cycles, duplicate cards, malformed topology and oversized plans. Unique insert
and exact readback reconcile competing builders and lost replies. Existing
commands are validated without reselecting live descendants.

This is preparation only. Production collection registration, conditional card
application, durable History/activity delivery and invocation receipts still
need integration. Replay must recheck current permissions and apply the saved
before/after states; it must not treat command storage as execution completion.
No browser or scheduled-job entry point invokes this helper yet.

`server/lib/syncRuleArchiveApply.js` provides the internal conditional executor.
It derives stable per-card effect IDs and exact before/after predicates from a
validated command, including missing versus null parent/timestamp fields.
Archive uses the captured timestamp; restore preserves the old archive time,
as ordinary card restore does. A satisfied root produces no card units.

Before writing, it verifies every saved receipt, each card's access and every
pending card state, then requires a separate preflight of all saved effects.
It reconciles lost write acknowledgements by reading the expected after-state.
An already changed card still needs its durable effect acknowledgement. Only
then is its receipt inserted and read back, before the next parent is changed.
A final receipt requires the complete ordered prefix of per-card receipts.

The owner must supply hook-preserving card access, a live lease/access guard,
and durable effect preparation/delivery. MongoDB tests use raw collections to
exercise conditional persistence only; they do not prove ordinary Meteor hook
integration. Production binding and History/activity plans remain pending.

`server/lib/syncRuleArchiveCards.js` binds the executor to the real Cards
collection. Only the validated command's exact selectors and archive modifiers
are accepted. Writes use the saved actor and ordinary schema/business hooks;
only the owning card's archive activity and History recording are deferred.
Unrelated hooks and later ordinary edits keep their normal recording, including
after a failed or interrupted write.

Full-app Meteor coverage exercises a parent/child archive with real schema
and hooks, interrupts the child effect callback, resumes the parent and then
checks ordinary restore activity/History recording. The test uses controlled
effect callbacks; saved effect plans and production rule-stage activation are
still required before this adapter can be enabled in ordinary Sync execution.

#### Stored archive History and activity plans

`server/lib/syncRuleArchiveEffects.js` prepares and persists the complete
cascade's effect plans before execution. Each card keeps a stable effect ID,
captured actor/time/list name, immutable History rows and activity payloads.
The History chain continues across unchanged children; redo candidates are
consumed only by the first actual History change. Parent identity remains in
the card mutation predicates and is omitted from field-change History inputs.

The envelope binds all effects to the archive command checksum, validates every
card plan and the cross-card hash chain, and is limited to 14 MiB. Unique insert
and readback handle lost acknowledgements without rebuilding names or events.
Disabled activity recording retains History while omitting activity plans.

The execution wrapper validates the entire stored envelope and required
adapters before card access, checks the captured live feature policy around
execution, and routes each card's completion through the shared durable
History/activity persistence coordinator. Pending delivery must acknowledge
its exact activity receipt before the next card advances. MongoDB coverage
interrupts after child History/activity insertion, then resumes on a fresh
connection without duplicate cards, History rows or activities.

Production collection registration, binding to the actual History/activity
collections and delivery service, shared History-writer coordination and
manual/cron activation remain unfinished. The test's delivery callback is
controlled; it does not prove real notification or recursive-rule delivery.

`server/lib/syncRuleArchiveActivities.js` binds every activity in a validated
archive effect envelope to ordinary Activities insertion. It accepts only the
saved IDs and exact payloads, preserves their actor and timestamp, and defers
ordinary rule/notification hooks to the separately acknowledged delivery stage.
Disabled activity plans expose no event IDs through this adapter.

The full-app archive collection test combines the real Cards, ChangeHistory
and Activities collections. It interrupts delivery after child History/activity
insertion, then resumes both child and parent, verifies exact stored payloads
and confirms replay creates no duplicates. Ordinary restore recording still
works afterward. The test controls only downstream delivery acknowledgements;
production delivery binding and shared History-writer coordination remain open.

#### Private archive command storage

`captureStoredSyncRuleArchiveCommand` uses actual saved rule selection and the
private `listSyncRuleArchiveCommands` collection. The internal entry point
requires the caller's journal lease/scope guard, current activity identity,
live feature policy, enabled actor and board write access. It checks the live
rule/action documents against their frozen snapshots and authorizes every
captured descendant, including assigned-only access and current parent/list
identity. Existing commands recheck descendant access without discovering new
children. Capture writes no cards or rule-completion receipt.

`listSyncRuleArchiveEffects` and `listSyncRuleArchiveReceipts` are registered
alongside commands for subsequent execution binding. All three collections deny
browser insert/update/remove, have recovery lookup indexes and no publication
or TTL. They are not wired into ordinary/manual/cron rule execution yet.

#### Internal stored archive execution

`runStoredSyncRuleArchive` now binds command/effect/receipt storage to real
Cards, ChangeHistory and Activities. It prepares effects once from current
actor/list display metadata, uses the saved actor for writes, and defaults to
`runStoredSyncActivityDelivery` for exact downstream receipts. It retains
configuration, descendant access, feature-policy and journal ownership checks
through preparation, mutation and delivery.

The caller MUST supply `withHistoryReservation(boardId, work)`. Its callback
provides `previousHash`, `redoRows` and `assertCurrent`, and must reserve the
board's History chain for the full operation. No default reservation exists.
The shared coordination of ordinary History writers is still unfinished, so
ordinary rules and manual/cron Sync do not install this archive adapter yet.
An isolated full-app test supplies a controlled reservation; that proves the
entry point's data flow, not multi-process History exclusivity.

#### Durable History append coordination primitive

`server/lib/historyChainAppend.js` introduces a single persisted head per board
(including a distinct null-board scope). Conditional head replacement reserves
one exact pending row before insertion; a pending-payload checksum protects its
full snapshot. Every appender finishes a pending row and confirms its readback
before advancing the head or reserving another successor. A stalled worker has
no expiring lease that could authorize a second successor. An older helper's
conditional replacement cannot clear a newer reservation.

This primitive handles lost row/head acknowledgements, process interruption,
matching retry IDs and ownership loss. Changed retry payloads, corrupt pending
rows and false write acknowledgements fail without discarding the reservation.
Mutable undo flags do not invalidate a row's protected integrity hash. The
bounded retry loop reports contention instead of spinning indefinitely.

MongoDB coverage uses four independent clients, equal timestamps, sixteen
concurrent appends and one row interrupted before head advancement. All
seventeen rows form one chain and retry does not insert duplicates.

Ordinary `ChangeHistory.record` now uses this primitive after explicit board
migration through the schema-backed binding below. Initial head creation
requires a verified `initialHash` while legacy writers are excluded. Redo
coordination and persistent multi-row Sync ownership remain unfinished.
It does not on its own provide the archive runner's History reservation.

`server/lib/historyChainBootstrap.js` validates existing History before installing
its first coordinated head. It scans in batches of 250 and follows validated
hash ancestry rather than timestamp or cursor order. Duplicate successors,
duplicate hashes, missing predecessors, disconnected chains and changed payloads
are refused. Truly pre-integrity rows remain unchanged and outside the hashed
chain; an unhashed row claiming a predecessor is rejected.

The scan defaults to 100,000 rows and 128 MiB of inspected BSON, with explicit
configurable limits. Exceeding either limit refuses initialization instead of
using a truncated history. Cursors close on success, validation failure or
ownership loss. Existing heads are validated and retained without rescanning or
resetting them; new heads require exact readback after insertion.

The caller must exclude all old and new writers for the complete scan and head
installation via `assertExclusive`. This helper does not create that exclusion.
Tests exercise reversed/equal timestamps, legacy data, invalid ancestry, bounded
scans, lost replies and real MongoDB iteration across multiple batches followed
by append on a new connection. The server binding below drains participating
writers; deployment-wide exclusion still needs a caller-provided guard.

#### Schema-backed coordinated History storage

`server/lib/storedHistoryChain.js` registers private `historyChainHeads` with a
unique board index and denied browser writes. No publication or TTL exposes or
expires it. `initializeStoredHistoryChain` binds verified bootstrap to the real
History collection and still requires the caller's exclusive writer guard.

`appendStoredHistoryChain` fills the existing History schema's defaults and
validates the complete input before reserving a pending row. It requires a
stable caller-supplied row ID and timestamp. Inserts use ordinary ChangeHistory
schema validation while preserving whitespace and captured timestamps. Missing
heads are refused; even if a head disappears after the initial read, append
cannot recreate it from an old cached hash.

Ordinary `ChangeHistory.record` now registers through private
`historyWriterGates`. Existing boards remain on the legacy append path until
explicit migration. Schema validation precedes admission, so an invalid input
cannot leave an uncertain writer token. The existing best-effort logging and
null result on failure remain in place. A migrated board never falls back to
legacy insertion when its coordinated head is missing.

#### Migration writer admission

`server/lib/historyWriterGate.js` provides persistent per-board admission for
participating writers. Legacy writes register unique tokens before their
callback. Beginning migration changes the gate to `draining`, refusing new
legacy writers while registered writers finish. Once their tokens are removed,
the same migration ID can enter `migrating` and provide the bootstrap helper's
exclusive guard. A verified ready head permits the final `coordinated` state;
later calls route only to the coordinated writer, with no legacy fallback.

Writer and migration ownership do not expire. Successful writes remove only
their own token with conditional readback; failed/uncertain callbacks retain
the token. Such evidence needs explicit recovery before migration can advance,
not a time-based takeover that could overlap a delayed write. Interrupted
migration resumes with its existing UUID; another UUID cannot take over.

MongoDB tests use separate clients to pause a legacy insertion, close admission,
finish the old row, validate/bootstrap its actual head and append through the
new coordinated path. Lost acknowledgements, invalid gates and uncertain writes
are covered separately. `migrateStoredHistoryChain` binds admission, bootstrap
and permanent switching to actual private collections. It requires a stable
migration UUID and `assertDeploymentExclusive`: the caller must exclude old
server versions and every writer outside this admission path throughout the
transition. No automatic migration, DDP method or deployment-exclusion detector
is provided. Completed retries validate the existing head. Before switching,
the shared migration routine rescans actual History and requires its head to
match the stored head with no pending append. A stale but structurally valid
head cannot authorize migration.

Full-app tests migrate an ordinary History row, append ten concurrent records
and verify one complete chain; removing the head refuses later recording
without legacy fallback. Existing card and archive hooks also pass. Browser
coverage checks member/admin denial across all nineteen private collections.

Offline retained-token retirement is available below. Online recovery,
mixed-version rollout, redo/undo coordination and multi-row Sync reservations
remain unfinished. Draining refuses new records;
the best-effort recorder currently returns null for those failures. Durable
recovery of such failed recording is still required before automatic rollout.

#### Online recovery of abandoned writers

Every legacy History writer on an upgraded server keeps a lease beside its gate
token, in `historyWriterLeases`, and renews it while it works. Before each
legacy History insert, it claims that row's id in the lease. A writer that
died, or whose write failed, stops renewing. Once the lease has been expired
for another full lease period, the writer can be taken over without stopping
anything:

```sh
node releases/recover-history-writer.cjs --board BOARD_ID --recover-expired
```

The command fences the lease, so the old writer can neither renew nor claim
again. If a row id was claimed, it inserts a tombstone under that id, so the
unique `_id` makes a late insert fail. A row that had already landed stays as
written. Only then does it remove the token. Tombstones use the reserved
board id `#history-writer-fence` and are never shown on a board. Live writers
and tokens without a lease are listed and left alone.

A chain migration does the same by itself while the board drains. The lease is
`HISTORY_WRITER_LEASE_MS`, 1,000 to 600,000 ms, default 30,000.

Safety comes from the fence, not the clock. Clock differences only decide when
an abandoned lease may be taken, and a slow writer that is taken loses its
write with an error. A token with no lease was written by an older server, or
before the upgrade; it still needs the offline procedure below.

#### Offline recovery of uncertain writer admission

With every application instance, maintenance command and other database writer
stopped, inspect the board gate using an explicitly named database:

```sh
node releases/recover-history-writer.cjs --board BOARD_ID
```

Set `MONGO_URL` in the environment. Inspection is read-only, returns the stored
gate or null, and never creates a gate. Use `--null-board` instead of `--board`
for global History. Record the writer UUID and, for a draining gate, its existing
migration UUID. Keep all writers stopped throughout recovery:

```sh
node releases/recover-history-writer.cjs --board BOARD_ID \
  --retire WRITER_UUID --migration MIGRATION_UUID --offline
```

For a legacy gate omit `--migration`. The command removes only that exact writer
from a legacy/draining gate with matching migration ownership. Conditional
replacement preserves other writer tokens and reconciles a lost acknowledgement
by exact readback. Repeating retirement is harmless while the gate remains in
the same recovery state; changed ownership or mode is refused. Concurrent gate
changes cause failure rather than a retry that could discard new evidence.

`--offline` is the operator's assertion, not an automatic process detector.
Removing a token cannot cancel an insert already in flight. Do not restart
writers until inspection confirms the result and the maintenance operation is
finished. A failed command can have applied its write before losing readback;
inspect again with writers stopped before deciding what to retry.

This action releases admission evidence only. It never inserts, deletes or
repairs History rows, proves that a missing change was recorded, initializes a
head, or completes migration. Subsequent bootstrap must still validate the
actual chain and refuses forks or damaged rows. Real MongoDB tests run the CLI
in separate processes after an insert with a lost reply, verify unchanged
History, reject missing offline confirmation/wrong ownership and bootstrap the
persisted row after retirement. Missing-row replay and online recovery remain
unfinished. There is no browser recovery action.

#### Offline board migration to coordinated History

After upgrading every application instance, stop all writers and keep them
stopped until this maintenance finishes. Supply a new lowercase UUID once for
the migration, save it, and reuse it for every retry:

```sh
node releases/recover-history-writer.cjs --board BOARD_ID \
  --migrate MIGRATION_UUID --offline
```

`MONGO_URL` must explicitly name the database. Use `--null-board` for global
History. This is an explicit permanent switch for one scope, not an automatic
rollout. Do not restart older application versions or writers that bypass the
admission/coordinated append path afterward.

The command uses the same migration routine as the server. It closes legacy
admission, drains registered writers, bootstraps the head from validated History
and then switches to coordinated mode. Uncertain tokens stop it in `draining`;
inspect and retire only confirmed stopped writers as described above, then
retry with the same migration UUID. A different UUID cannot take over.

Malformed chains, forks, missing predecessors, stale stored heads and pending
appends prevent the switch. A failed bootstrap retains `migrating` ownership
for inspection and retry. Neither the command nor a retry repairs, deletes or
silently resets History or an existing head. The scan remains bounded to
100,000 rows and 128 MiB; larger histories require a separate reviewed workflow.
A completed retry validates the head and preserves coordinated mode. Ordinary
writes after application restart use the coordinated writer for that board.

Tests run the actual command in separate processes across drain, token
retirement, failed stale-head verification and resume; they then append through
the ordinary writer-admission interface. Empty global History is supported.
Forked History is rejected without changing its rows or creating a head.
This command does not recover missing records, coordinate redo/undo operations,
provide multi-row Sync reservations or enable archive jobs automatically.

#### Coordinated Scrum restoration events

Scrum undo/redo's strict restoration-event writer now uses the same persistent
writer admission as ordinary History recording. Its deterministic event ID is
preserved by the schema-backed append binding. On a migrated board, concurrent
ordinary edits and restoration retries share one head; retries confirm the
original event rather than changing its timestamp, payload or predecessor.
Legacy random-ID events remain acceptable only after exact content and
integrity verification.

Before migration, restoration insert and persisted-event confirmation both run
inside legacy admission. A lost insert acknowledgement with a valid readback
can release its token. A failed confirmation propagates and keeps recovery
evidence. Closed admission or a missing migrated head never falls back to a
legacy insert. Existing verified restoration rows can still acknowledge a retry
without making another write.

Full-app coverage interleaves eight retries of one restoration with five
ordinary edits after an initial legacy event: seven rows form one chain. It
also rejects changed retry contents, migration-time insertion and a missing
coordinated head. This coordinates the restoration audit rows only. The
restored entity mutations, source-row undo/redo flags, redo invalidation and
multi-row Sync reservations still need shared operation-level coordination.

## Commits

 - [Sandstorm: Jira List Sync works from a grain](https://github.com/wekan/wekan/commit/1dc5b823698fab227e4816606aa2a89effda7218)
 - [List Sync: write WeKan's changes back to GitLab](https://github.com/wekan/wekan/commit/d6c1d6fce178691577ba8eabc67ce810a4527a63)
 - [Board View / Version Control, issue files and synced issue details](https://github.com/wekan/wekan/commit/326d9bbf619ed811e9db92896a67f0ea6fa60b24)
 - [On Sandstorm, sync lists from GitHub, GitLab, Gitea and Forgejo through the Powerbox](https://github.com/wekan/wekan/commit/d53b4da799496e2af39cc1f3188561ea0b125a88)
 - [Sync sprints and releases into Scrum planning](https://github.com/wekan/wekan/commit/c06bf8d0e9d3085a5e6513a0c3ec52977a071381)
 - [Let administrators discard List Sync operations that cannot be replayed](https://github.com/wekan/wekan/commit/cb69750b17bc1b1318e61ce058fe074d888cc264)
 - [List Sync records a refused address once, as SyncBleed, and no longer disables the member](https://github.com/wekan/wekan/commit/988d351c32fbf216ab77ea6698aa907bf58864f3)
 - [Sync GitLab's weight or time estimate into a numeric field](https://github.com/wekan/wekan/commit/4f4de145b1ebdaecbd290fe7288d866d25ec7e8b)
 - [Fix SyncBleed: send List Sync requests through the SSRF guard and keep responses out of errors](https://github.com/wekan/wekan/commit/2172f19d887bed4ca61c4326e4d061edff55558c)
 - [Run manual and scheduled Sync through the durable journal, with replay](https://github.com/wekan/wekan/commit/6ed28c41f7b1d33d3e47e9cc627e57e47a0940d4)
 - [Bind stored Sync rule execution to private receipt storage and live guards](https://github.com/wekan/wekan/commit/23022595239bc6ba5ebb501459b0c0a0322f2a05)
 - [Capture stored Sync rule plans through actual matching and scope guards](https://github.com/wekan/wekan/commit/d2c73b4225078bb5d4148c3d01f148ccf97a4d43)
 - [Persist immutable ordered Sync rule selection plans](https://github.com/wekan/wekan/commit/c7f30bfd42de7c2c199ed63e2247f6e0a0f6894d)
 - [Coordinate stored Sync activity delivery with exact stage receipts](https://github.com/wekan/wekan/commit/cc9a568c76b0115fc6ebd965c5a6a1a755a408a9)
 - [Register private Sync recovery storage with list-lifetime guards](https://github.com/wekan/wekan/commit/9f179eb7b527a68a9e373055f3395327f22e56c6)
 - [Sync Jira original and remaining time estimates with conflict review](https://github.com/wekan/wekan/commit/5e1ed32f58328551ee2a3f4a968ef329e46d93c4)
 - [Bind scheduled Sync to its authorizing account](https://github.com/wekan/wekan/commit/a00c009ba662811f365541ffbc37d58b8230fcc1)
 - [Retain Sync completion proofs across stable request retries](https://github.com/wekan/wekan/commit/617ba292f9cd0ab8b2b4d182a95c262d11e81f2b)
 - [Prepare conditional field patches for durable Sync steps](https://github.com/wekan/wekan/commit/0d2dd1d36eddc030e8bdb9f1b21941e6313bba7a)
 - [Preserve mapped estimate snapshots in durable Sync plans](https://github.com/wekan/wekan/commit/281d7f574be3a3fa6ff9ce777b99f4c00c0e13ef)
 - [Sync explicitly mapped Jira estimates with local conflict review](https://github.com/wekan/wekan/commit/79fcd0061e3bc589bf19e03d8fbde2eb69d9fa2e)
 - [Expose retained Sync diagnostics in Problems Recovery](https://github.com/wekan/wekan/commit/6a4e5e29a862c02f3c9843c4d6a5ed6cfa5708c6)
 - [Persist private Sync run outcomes and bounded coverage reports](https://github.com/wekan/wekan/commit/adf646177b75a62a0fcde67b8b82c34f4b277325)
 - [Report discarded source fields in Sync previews without their values](https://github.com/wekan/wekan/commit/e0f54fc93bde57743056caa8b2ffe422cfa27232)
 - [Preview Sync changes and normalized omissions without applying writes](https://github.com/wekan/wekan/commit/80ccf100a77975242d5711b331de1f9ab143b98c)
 - [Repair malformed Sync credential counters without reviving stale saves](https://github.com/wekan/wekan/commit/0210614a89b4164e622e8c1a90fbb3ee1e614d60)
 - [Retire deleted-list Sync credentials with list lifetime isolation](https://github.com/wekan/wekan/commit/210f1b59b733ac7593265c5c914035fe5cdab5f2)
 - [Create durable Sync replacements without changing moved or detached cards](https://github.com/wekan/wekan/commit/352dcbea879bef4162f0f70411117e05ee61812c)
 - [Keep Sync parents local when active subtasks block archival](https://github.com/wekan/wekan/commit/ed1615369cb4f67910d054c8da340ef6e0b41313)
 - [Add a list-sync job that keeps a list up to date from Jira, GitHub, GitLab and others](https://github.com/wekan/wekan/commit/a01e8478c30cce9569c6e68f5eb374031b162191)
