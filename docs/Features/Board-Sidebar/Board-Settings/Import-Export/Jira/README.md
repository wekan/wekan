# Jira

## Jira-to-WeKan mass-import status

Implemented: Jira API and file imports, partial Data Center PostgreSQL
snapshots, supported Jira exports and List Sync, with the limitations below.
Worklog start timestamps are retained when available. See the
[outstanding Jira work](#outstanding-jira-work) for missing features and live
verification.

Local tests against Jira Data Center 12.0.0 covered API import and sync,
read-only PostgreSQL import, and rejection of a restricted comment and
worklog. Chromium also covered worklog timestamp display and Jira JSON
round-tripping. These checks do not establish complete Jira data or
permission coverage, and the Cloud and other live checks below remain open.

Status checked against the current import code. One row is one Jira feature
area, not one Jira record or field.

| Summary | Status |
| --- | ---: |
| Feature areas with some data imported through Jira API (partial mappings included) | 15 |
| Feature areas with no Jira API import path | 4 |
| Feature areas with some data imported through PostgreSQL (partial mappings included) | 13 |
| Feature areas with no PostgreSQL import path | 6 |
| Total feature areas | 19 |
| Jira API import-path coverage | 79% (15 of 19) |
| PostgreSQL import-path coverage | 68% (13 of 19) |

The percentages measure feature areas with at least some import through each
path; they are **not** percentages of all Jira data copied. A red WeKan
feature means its mapping is missing or incomplete even if an import path can
supply some of its data. A green check means that an import path exists for
some of the data described in that row, not that every setting or record is
preserved.

| Jira Feature | WeKan Feature | API | PostgreSQL |
| --- | --- | :---: | :---: |
| Jira project | WeKan board created from the selected project | ✅ | ✅ |
| Issues and issue fields | Cards with issue key, title, description, status and available standard fields | ✅ | ✅ |
| Workflow statuses | Lists; each issue is placed in its status list | ✅ | ✅ |
| Jira users and issue people | <span style="color:#cf222e">Issue people can be mapped by username; Jira profile fields and project role memberships are not preserved</span> | ✅ | ✅ |
| Issue comments | Card comments with available author and date | ✅ | ✅ |
| Issue attachments | <span style="color:#cf222e">API imports can fetch file bytes; PostgreSQL imports preserve metadata only, without the file</span> | ✅ | ❌ |
| Labels, priority, components and versions | <span style="color:#cf222e">Board labels; Jira priority, component and version semantics are flattened into labels</span> | ✅ | ✅ |
| Custom fields | <span style="color:#cf222e">WeKan custom fields; supported Jira field types and value shapes are only a subset</span> | ✅ | ✅ |
| Issue dates | Card creation, modified and due dates, plus supported WeKan dates | ✅ | ✅ |
| Estimates, time tracking and worklogs | <span style="color:#cf222e">Card estimates and time entries with available author, date and note; restricted PostgreSQL worklogs are omitted and per-entry details are not preserved in full</span> | ✅ | ✅ |
| Issue links, parents and subtasks | Card dependencies and parent/subtask relationships when referenced issues are included | ✅ | ✅ |
| Remote issue links | Card description link references | ✅ | ✅ |
| Issue changelog | <span style="color:#cf222e">Jira issue history is shown on cards; it is not replayed as WeKan Undo history</span> | ✅ | ✅ |
| Jira Software sprints, epics and rank | <span style="color:#cf222e">WeKan Scrum planning fields and available sprint snapshots; not every Jira planning record is represented</span> | ✅ | ❌ |
| Project description, category, roles and configuration | <span style="color:#cf222e">Board description and role definitions are reference metadata; role membership, permission schemes and most Jira configuration are not recreated</span> | ✅ | ✅ |
| Issue security and restricted comment visibility | <span style="color:#cf222e">No equivalent Jira issue-security or comment-visibility permissions in WeKan</span> | ❌ | ❌ |
| Jira Agile board filters, columns and board settings | <span style="color:#cf222e">No Jira Agile board configuration import</span> | ❌ | ❌ |
| Jira Service Management forms, request types and SLAs | <span style="color:#cf222e">Some issue and comment data can become cards; forms, request types and SLA behavior are not mapped</span> | ❌ | ❌ |
| Global Jira configuration, audit logs and app-specific records | <span style="color:#cf222e">No equivalent full-site configuration or plugin-data import</span> | ❌ | ❌ |

**Visibility limitation:** WeKan does not reproduce Jira's issue, comment or
worklog restrictions. Import stops when it detects an explicit restriction or
an unrecognized explicit comment visibility flag rather than copying that
record without its permissions. API import verifies
that each Service Management comment appears as explicitly public in the
service request comments API; if verification fails, the import stops. API
import and sync also stop if an issue has a security level or its security
cannot be verified. Data Center may omit the security field for unrestricted
issues; WeKan checks those issues against a `level IS EMPTY` search and
requires their IDs and update timestamps to match before importing or syncing.
This is not an atomic Jira snapshot: permissions can change after the check.
Jira may omit issues the sync account can no longer see, so absence from a
search cannot establish why an issue is missing. Previously
synchronized data is not automatically secured or removed when access changes
and must be reviewed separately. For
other records and exported files, omitted visibility metadata does not prove
that records are unrestricted. Only share an
imported board with people authorized to see every record; do not use this
import when Jira visibility differences must be preserved.

**PostgreSQL column:** ✅ means the admin-only Jira Data Center 12.0.0
PostgreSQL import path maps at least some data in that row. It is not a
complete database migration: it uses the `JIRA_POSTGRESQL_URL`,
`JIRA_POSTGRESQL_TIMEZONE`, and optional `JIRA_POSTGRESQL_SSL` server
environment variables, requires a read-only unprivileged database role, and
imports only Jira issues with no issue-security level and comments with no
visibility restriction. It also excludes worklogs with group or role
restrictions, reporting their count. Affected issues show the sum of imported
unrestricted worklogs instead of Jira's total, and omit the remaining estimate.
It cannot copy attachment bytes or recreate Jira's
visibility rules. Project descriptions and role definitions are imported as
reference metadata; role memberships are not imported or applied as WeKan
permissions. The database reader refuses Service Management and unknown
project types because it cannot verify their comment visibility. It also does
not cover Jira Software planning records, Service Management,
global configuration, audit, or installed-app schemas represented by the
remaining rows.

## Outstanding Jira work

These items have not been completed or verified. Where a live Cloud or Data
Center project, specific permissions, or representative export is required,
fixture coverage alone is not a substitute for that verification.

- **Record-level access:** implement and verify per-issue, per-comment and
  per-worklog read permissions, principal and role mapping, revocation, and
  protection across exports, sync, notifications and time totals. Current
  safeguards reject or omit known restricted records; they do not reproduce
  Jira access controls or automatically secure previously synchronized data.
- **Additional sync:** extend card and swimlane write-back and two-way sync
  to remaining Jira operations and custom fields.
- **Current export formats:** compare a real export from the newest Jira
  release with the parsers and loss reports; the view formats are not a full
  backup.

- **Jira Cloud and Data Center** need live verification of moves between
  mapped statuses. Add a local note to an imported issue, then rename it
  in Jira and change its status before the first Sync. Sync the origin
  first. After a destination read with reduced visibility, restore access
  and confirm the renamed card keeps its ID and local note.

- **Jira Cloud and Data Center** still need additional rich formatting
  in write-back. Verify that a live Jira Cloud project accepts edits to
  descriptions containing inline media, embedded links, Jira-managed
  links with metadata, or a block link card inside an expandable section
  or table cell. Include an embedded link next to media in an expandable
  section. Verify centered and end-aligned headings and paragraphs,
  including text in table cells. Use the [read-only Jira Cloud description check](../../../../../../releases/live-tests/README.md#jira-cloud-description)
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
  the [read-only Data Center description check](../../../../../../releases/live-tests/README.md#jira-data-center-description).
  Verify that a live Data Center project accepts description edits around
  an inline image with a Unicode filename, spaces, a thumbnail, a colored
  border, and a hover title. Check a clickable image in a table cell with
  the [read-only Data Center description check](../../../../../../releases/live-tests/README.md#jira-data-center-description).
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
  [offline Sprint Report comparison](#compare-reconstructed-snapshots-with-a-jira-sprint-report).
  Preserve other project-wide records. Verify field scheme import, including
  field-to-work-type associations and per-work-type settings, on a live
  tenant with the [Field Schemes API](https://developer.atlassian.com/cloud/jira/platform/rest/v3/api-group-field-schemes/)
  beta enabled and global Jira administration permission. Verify the legacy
  field configuration fallback on a company-managed Jira Cloud project where
  the beta API is unavailable. Both modes are covered by the
  [read-only Jira metadata check](../../../../../../releases/live-tests/README.md#jira-project-metadata).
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

- Verify that Jira attachment List Sync skips files restricted to private
  comments or private projects. Use the
  [read-only Jira Cloud attachment check](../../../../../../releases/live-tests/README.md#jira-cloud-attachment-visibility)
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

## What it is

WeKan imports boards from [Jira](https://www.atlassian.com/software/jira) and
exports a board in the same shape. It reads the JSON of Jira's REST API issue
search, `{ "issues": [...] }`: statuses become lists and issues become cards.
Jira Data Center issue-navigator XML, issue or comment RSS feeds, and
issue-navigator CSV exports can also be imported.
Jira issue-navigator HTML, printable, full-content and Word HTML views can
be imported too.
Comments, sub-tasks, custom fields, time tracking, estimates, issue types,
status categories, sprints, fix versions, rank, epics and issue links are
mapped as described below.

## Read more

- [Wikipedia: Jira, the issue tracker](https://en.wikipedia.org/wiki/Jira_(software))
- [Issue search](https://developer.atlassian.com/cloud/jira/platform/rest/v3/api-group-issue-search/):
  `GET /rest/api/3/search/jql`, its `fields`, `expand` and `nextPageToken`
- [Issues](https://developer.atlassian.com/cloud/jira/platform/rest/v3/api-group-issues/)
  and [Jira Software issue API](https://developer.atlassian.com/cloud/jira/software/rest/api-group-issue/):
  the issue fields and estimates
- [StatusCategory](https://developer.atlassian.com/cloud/jira/platform/rest/v3/api-group-workflow-status-categories/):
  the stable status category keys
- [Issue-linking model](https://developer.atlassian.com/cloud/jira/platform/issue-linking-model/)
  and [Data Center link types](https://developer.atlassian.com/server/jira/platform/rest/v11000/api-group-issuelink/):
  link directions
- [Import and export your data](https://support.atlassian.com/jira-cloud-administration/docs/import-and-export-your-data-to-and-from-jira-cloud/):
  what Jira Cloud imports

### Migrate from Jira Server (Atlassian) to Wekan

Originally from @webenefits at https://github.com/wekan/wekan/discussions/3504

Hello all,

I wanted to share here my experience with migrating data from Jira (Server) to Wekan. It took me 1 - 2 days to find a solution and I think it makes sense to record it here so that successors have it easier.

In order to not transfer everything manually and still keep all comments and (at least) links to attachments from Jira, my plan was to first migrate everything from **Jira → Trello** and then from **Trello → Wekan**, since importing from Trello works very well. :ok_hand:

Unfortunately there is no "easy" variant to transfer data from Jira to Tello.
First of all, I found "TaskAdpater" through various threads, which allows you to transfer data between different tools (including Jira and Trello). This would have been a nice way to do it, since the data would not have gone through a third party. Unfortunately, this didn't work because of the newer API token authentication in combination with Jira server. Also other suggested things like "Zapier" were not really functional.

When I had almost given up, I had the idea to look for "Power Ups" (Addons) in Trello. And indeed, I found what I was looking for! The power up is called "Unito Sync". It allows you to synchronize individual projects in both directions between tools like Jira and Trello. And the best: There is a 14-day trial version.

That's how it worked in the end. You have to migrate each project separately and make some fine adjustments afterwards. However, all data including comments and attachments (as links) are integrated!

Here again briefly the way:

1. Create a Trello dummy account
2. Create a new board there
3. Install and register Power Up Unito Sync
4. Create a new "flow" for the current project in Unito Sync
5. Synchronize
6. Export data from Trello again afterwards
7. Import JSON into Wekan


I hope I could save you some work with this. Good luck! :four_leaf_clover:
Greetings
Alexander

### Related

- https://www.theregister.com/2023/10/16/atlassian_cloud_migration_server_deprecation/
- https://news.ycombinator.com/item?id=37897351

See also: [format coverage](../Format-Coverage.md),
[all formats](../External-Tools.md), [Trello](../Trello/README.md).

## How to use it

Each task has its own steps below: importing one board, importing many
boards at once, exporting one board, exporting all boards at once, and the
same from a script through the REST API.

### How to import

#### Import a Jira Data Center database snapshot

The PostgreSQL option appears in **Import from API** for site administrators.
Configure it on the WeKan server (never in a browser or client-visible
setting):

```sh
JIRA_POSTGRESQL_URL='postgresql://wekan_reader:<password>@<jira-db-host>:5432/<jira-database>'
JIRA_POSTGRESQL_TIMEZONE='UTC'
JIRA_POSTGRESQL_SSL='false'
```

`JIRA_POSTGRESQL_SSL` is optional and accepts only `true` or `false`. The
database role must be non-superuser, have no elevated role memberships, have
SELECT access to the Jira tables, have no write or schema-creation privileges,
and set `default_transaction_read_only=on`. The importer independently checks
these restrictions and opens a repeatable-read, read-only transaction. It
supports Jira Data Center **12.0.0** only. The WeKan server must be able to
reach the Jira PostgreSQL host; use the database container's private network
address when both services share a Docker network.

Select **Jira PostgreSQL (Data Center 12.0.0)**, choose one or more projects,
and import. The reader omits issue-secured issues, comments and worklogs with
role or group visibility, and links involving an issue-secured issue. This is deliberate:
WeKan does not implement Jira's per-issue visibility permissions. Most project
configuration, role memberships, installed-app/global records and attachment
file bytes are not included, so this is not a full Jira backup or a
permission-preserving migration.
Opening an imported board from the batch results first shows its import-loss
report when one is available.

For a Jira Data Center issue-navigator **XML** export, select the `.xml` file
on the Jira import page, or paste its contents. Multiple XML and JSON files
can also be imported together. Issue descriptions and comments are converted
from the HTML in the export; available labels, people, dates, custom-field
values and subtask references are mapped. Attachment bytes require access to
the originating Jira server and the attachment sign-in on the import page.
This XML is a search view, not a Jira backup: it omits issue history and other
data, and WeKan reports this and any missing result pages. Jira backup XML is
a different format and is not accepted as issue-navigator XML.

Jira issue and comment RSS feeds (`.xml` or `.rss`) can also be imported.
Issue feeds include the visible description, comments and identifiable fields;
field names in the rendered feed are recognized in English. A comment feed
creates cards from its issue titles and groups its comments by issue; it does
not merge them into existing cards. Feeds are partial views, not backups:
missing fields, full comment dates in issue feeds and attachment bytes cannot
be recovered. WeKan warns about missing pages and these limitations.

Jira Data Center's **CSV (All fields)**, **CSV (Current fields)** and
Excel CSV variants can be selected or pasted on the Jira import page. They
require the `Issue key` and `Issue id` columns; if `Summary` is absent the
issue key becomes the card title. Repeated labels, comments and attachment
columns are recognized, and other columns are retained as custom-field text.
The source issue ID is retained as custom-field text when custom fields are
selected for import.
Jira CSV timestamps without a timezone remain text rather than being assigned
an invented timezone. Comment dates and attachment metadata are retained as
custom-field text. Attachment files are not included in CSV and require the
attachment sign-in to the originating Jira server.

### Format coverage

| Jira view | Import | Export | Important limits |
| --- | --- | --- | --- |
| REST issue-search JSON | yes | yes | Only fields and pages in the response are available. |
| Issue-navigator XML | yes | yes | Not a Jira backup; attachment bytes require Jira access. |
| Issue and comment RSS | yes | yes | Partial views; a comment feed creates cards rather than merging comments. |
| CSV and Excel CSV | yes | yes | Timezone-free dates remain text; files are not included. |
| HTML and printable issue table | yes | HTML table | Only visible columns; comments and files are absent. |
| Full-content and Word HTML | yes | Word HTML | Visible descriptions and comments; Word export omits custom fields and files. |
| Jira Cloud form-data XLSX | no | no | Form responses are a separate Cloud export and cannot be reconstructed from issue views. |
| Jira PostgreSQL database | yes (admin-only) | no | Jira Data Center 12.0.0 only; partial project snapshot; restricted issues/comments omitted; attachment bytes unavailable. |

HTML table, printable, full-content and Word import were compared with exports
from an evaluation Jira Data Center instance. WeKan's HTML and Word output
round-trips through WeKan; importing those files into Jira itself has not been
verified. These views cannot reconstruct Jira history or omitted fields.
[Jira Cloud form-data XLSX exports](https://support.atlassian.com/jira-software-cloud/docs/export-search-results/)
contain only issues with the selected form and are not Jira Excel CSV files.

The PostgreSQL API import reads a Jira Data Center 12.0.0 snapshot using
server-side configuration. It is visible only to site administrators and
requires an unprivileged read-only database role. Because the database read
bypasses Jira permissions and WeKan cannot reproduce Jira's issue and comment
visibility rules, restricted issues and comments are deliberately omitted;
attachment metadata may be present, but file bytes are not imported. Project
role definitions are imported as reference metadata without their assigned
users or groups, and do not alter WeKan permissions.

Create a dedicated login on the Jira database, as its database administrator;
use an actual secret in place of the placeholder and keep it out of source
control:

```sql
CREATE ROLE wekan_reader LOGIN PASSWORD '<secret>'
  NOSUPERUSER NOCREATEDB NOCREATEROLE NOREPLICATION NOBYPASSRLS NOINHERIT;
GRANT CONNECT ON DATABASE jira TO wekan_reader;
GRANT USAGE ON SCHEMA public TO wekan_reader;
GRANT SELECT ON ALL TABLES IN SCHEMA public TO wekan_reader;
ALTER ROLE wekan_reader SET default_transaction_read_only = on;
```

Set the three server environment variables before starting WeKan. Grant
SELECT again after Jira adds new tables. The importer refuses database roles
with write privileges or elevated role memberships.

Jira's HTML issue table and printable table contain only the displayed
columns. WeKan imports identifiable fields and preserves other visible cell
text as custom fields; labels and dates in these views remain text. They are
not backups and cannot restore omitted issues, fields, comments, attachment
bytes or history. Full-content and Word exports include visible descriptions
and comments; their labels are recognized in English. Jira's `.doc` export is
HTML, not a generic binary Word document. Other displayed field values,
issue dates and comment headers remain custom-field text rather than parsed
timestamps or structured Jira data.
WeKan can also export an issue-table HTML view or a full-content Word HTML
view. These formats are for viewing and reimport into WeKan, not complete Jira
backups; the table excludes comments and the Word view excludes custom fields.

The export menu also offers Jira-style issue and comment RSS views. They
contain only the selected fields represented by each feed and can be
reimported into WeKan. They are not a Jira backup or a Jira database import.

1. In Jira, save the issues of the project from the REST API issue search.
   On Jira Cloud this is
   [`GET /rest/api/3/search/jql`](https://developer.atlassian.com/cloud/jira/platform/rest/v3/api-group-issue-search/).
   Ask for every field and for the field names and schema, for example
   `?jql=project=KEY&fields=*all&expand=names,schema`: without `fields` the
   search returns only issue ids, and the schema is what lets WeKan find the
   Sprint, Rank, Epic Link and story points fields.
2. The search is paged with `nextPageToken`. Put every page's `issues` into
   one `issues` array: WeKan imports what is in the file, and reports when the
   file says more pages exist.
3. In WeKan, go to **All Boards → Add Board → Import → Import board → Jira**.
4. Paste the JSON into the text box. Tick the parts to import. Optionally
   enter the Scrum estimate field and its unit (see
   [Explicit Scrum estimate mapping](#explicit-scrum-estimate-mapping)).
5. Click **Import**. WeKan then asks you to map the Jira assignees to WeKan
   users. Map them and click **Done**, or click **Import without mapping
   members (map later)**.
6. Read the loss report on the import page. It is also kept in **Admin Panel →
   Problems → Recovery**.

The import page's instruction text names the current search,
`GET /rest/api/3/search/jql` with `fields=*all&expand=names,schema`; without
`fields` it returns only issue ids. A large project comes in pages, each with a
`nextPageToken` for the next: join the pages' `issues` into one array, or
import each page as its own board with **Import many boards**. The older
`/rest/api/2/search` answer, `{ "issues": [...] }` with `startAt` and `total`,
is read too. The file may also carry an `automationRules` array, which is
imported as rules (see Format details).

#### Large exports

A Jira issue carries some 250 values even without comments, most of them null
custom fields, so a search export is large: 858 issues are about 5 MB. An
import of that size used to fail ([#6792](https://github.com/wekan/wekan/issues/6792)):
the import boundary refused documents over 250,000 values, and the import was
stopped after two minutes whatever its size. The boundary now allows four
million values, and the deadline is `WEKAN_IMPORT_TIMEOUT_MS` (default two
minutes) plus half a second per issue. A file over the boundary is refused
with "The file is too large to import at once" - split it into smaller
searches, for example by project or by date, and import each one.

### How to import many boards at once

- On the import page, under **Import many boards**, choose several Jira JSON, XML, RSS or CSV
  files, or one `.zip` that holds them. Each file becomes its own board,
  imported without member mapping. Members can be mapped later. Click **Import**
  to import them.
- The checkbox **One board per project** is not offered for Jira: Jira is
  imported by its own importer, and a Jira file is always one board, in one
  swimlane. To get one board per Jira project, search each project into its
  own file and import the files together.
- From a script:
  `python3 api.py importboardsfrom jira FILE_OR_DIR ...` takes files,
  directories of files, or `.zip` files containing Jira JSON. XML, RSS and
  CSV are currently supported through the WeKan import UI, not this script.

The generic **CSV / TSV** importer remains available for column mapping.
Direct access to Jira's PostgreSQL database is not an import source.

### How to export

1. In WeKan, open the board, then **Board Settings → Export**.
2. Under **Select what to include:**, tick the parts to export. **Dates**
   controls spent time, **Custom Fields** the estimates, and **Scrum
   settings** the issue types, status categories and fix versions.
3. Under **JSON**, choose **Jira**. The board downloads as a `.json` file in
   the issue search shape.
4. Jira does not import this file. Jira Cloud's External System Import reads
   CSV and a JSON layout of its own, not search results
   ([Import and export your data](https://support.atlassian.com/jira-cloud-administration/docs/import-and-export-your-data-to-and-from-jira-cloud/)).
   The file is what WeKan's own Jira import reads, so a board round-trips
   through it.

The export menu also offers **Jira (.xml)** for a Jira issue-navigator-style
XML view. It includes the available issue titles, descriptions, statuses,
labels, people, dates, comments, custom-field values and parent relationships.
Jira remote links are included in the description as Markdown links.
It is not a Jira backup: typed custom-field definitions, checklists, issue
history, and attachment bytes are not included. Attachment names and sizes
are recorded, but the XML does not contain a download address for their bytes,
so WeKan reports them as unavailable when the file is reimported. Use WeKan's
native ZIP export when those bytes are needed.

The **Jira CSV** and **Jira Excel CSV** options export issue-navigator-style
CSV with the selected WeKan fields. Excel CSV adds a UTF-8 byte-order mark.
They include repeated label, component, version and comment columns; custom
values are text, with structured values serialized as JSON. Issue keys and IDs
are generated for the export, not original Jira identifiers. Spreadsheet
formula-like cells receive a leading apostrophe for safety, which remains in
the text if reimported. These views omit attachment bytes, board structure,
checklists, issue relationships, history and typed custom-field definitions;
use the native ZIP for a fuller backup. They are not Jira database backups.

### How to export all boards at once

1. **All Boards → sidebar → Export all boards**, then choose **Jira**.
   This downloads one `.zip` with one Jira file per board you can
   export: boards you are a member of, that are not archived and are not
   templates. A board you may not export is left out and named in
   `skipped.txt` in the `.zip`.
2. To export only some boards, use **Multi-Selection** in the All Boards
   sidebar, select the boards, then **Export**.

From a script: `python3 api.py exportallboards jira boards.zip`.

### REST API

```bash
python3 api.py importboardfrom jira issues.json               # POST /api/boards/import/jira
python3 api.py importboardsfrom jira a.json b.json dir/       # one board per file
python3 api.py exportboardformat BOARDID jira issues.json     # GET /api/boards/BOARDID/export/jira?authToken=TOKEN
python3 api.py exportallboards jira boards.zip                # GET /api/export-all-boards/jira?authToken=TOKEN
```

`GET /api/export-all-boards/jira?authToken=TOKEN&boardIds=ID1,ID2` exports
only the boards listed.

Jira is also a source for list Sync, which re-fetches issues into an existing
list; see [Sync](../Sync.md).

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
[models/jiraCreator.js](../../../../../../models/jiraCreator.js),
[models/lib/jiraEstimateMapping.js](../../../../../../models/lib/jiraEstimateMapping.js),
[models/lib/jiraIssueExtras.js](../../../../../../models/lib/jiraIssueExtras.js),
[models/lib/jiraScrumMetadata.js](../../../../../../models/lib/jiraScrumMetadata.js),
[models/lib/jiraScrumPlanning.js](../../../../../../models/lib/jiraScrumPlanning.js),
[models/lib/jiraTimeTracking.js](../../../../../../models/lib/jiraTimeTracking.js).

The tests that pin it:
[tests/externalExportRoundTrip.test.cjs](../../../../../../tests/externalExportRoundTrip.test.cjs),
[tests/jiraEstimateMapping.test.cjs](../../../../../../tests/jiraEstimateMapping.test.cjs),
[tests/jiraIssueExtras.test.cjs](../../../../../../tests/jiraIssueExtras.test.cjs),
[tests/jiraScrumMetadata.test.cjs](../../../../../../tests/jiraScrumMetadata.test.cjs),
[tests/jiraScrumPlanning.test.cjs](../../../../../../tests/jiraScrumPlanning.test.cjs),
[tests/jiraTimeTracking.test.cjs](../../../../../../tests/jiraTimeTracking.test.cjs),
[tests/kanboardJiraCreator.import.test.cjs](../../../../../../tests/kanboardJiraCreator.import.test.cjs),
[tests/playwright/specs/import-export-format-audit.e2e.js](../../../../../../tests/playwright/specs/import-export-format-audit.e2e.js).

The details of the format, what is kept and how it is tested are below.

### Format details

From the [format coverage](../Format-Coverage.md) audit:

- **Current authoritative shape:**
  [REST API v3 issue search](https://developer.atlassian.com/cloud/jira/platform/rest/v3/api-group-issue-search/)
  and per-project/type schemas.
- **Required import coverage:** ADF or string descriptions, status, type,
  priority, reporter/assignee, labels, components, versions, sprint/epic/parent
  links, subtasks, dates, estimates, comments, attachments and
  schema-described custom fields.
- Jira single-project pickers keep their type and project name through
  import and Jira JSON export. Explicit empty selections stay empty.
  Export resolves the name on the destination site and ignores same-name
  ordinary select fields for these imported pickers.
- On issue creation, a plain WeKan dropdown can fill a same-name Jira
  single-project picker when there is no matching select field. Choose the
  exact project name. Export needs one matching entry in the picker's
  allowed values and skips archived, deleted or disabled projects. It
  checks the saved project ID after creation.
- Jira project metadata keeps privacy, archive and deletion flags when
  supplied. Archived projects can include the archive date. Deleted projects
  can include deletion and retention dates. These records do not change
  WeKan board visibility or archive status.
- Jira is one of the external adapters that map the listed fields that have a
  WeKan equivalent: comments (posted by the mapped user, otherwise by the
  importer with the source author's name leading the text), sub-tasks as child
  cards when they are imported too and as a checklist otherwise, parent
  hierarchy and dependencies between issues of the same import, custom-field
  values as typed board custom fields, source order, and the attachment
  files, downloaded with the sign-in the import page asks for (below).

What the current code does (`models/jiraCreator.js`,
`models/lib/jiraIssueExtras.js`):

- The board is named after `board.name`, else the first issue's project.
- A card's title is `[KEY] summary`. Atlassian Document Format descriptions
  and comments become plain text, keeping paragraph breaks.
- Labels, the priority (`priority:<name>`), components and fix versions
  (`version:<name>`) become black board labels.
- Sub-tasks that are not in the file become a checklist **Sub-tasks**; a
  sub-task whose status category is `done` is a finished item. A sub-task or
  child issue that is in the file keeps its parent.
- `customfield_NNNNN` values become custom fields, named from the search
  response's `names` map when it is there. Include `expand=names,schema`
  for Data Center multiline text fields that use the wiki renderer. WeKan
  converts those values to Markdown and keeps single-line fields literal.
  The schema also identifies date pickers, date-time pickers, and single-
  and multi-select dropdowns. WeKan stores them as matching custom field
  types and includes those types in Jira JSON exports. Date-time values
  are stored and exported in UTC so their instant survives re-import,
  even when the source offset changes the calendar day. Date pickers show
  and edit the imported calendar day without a time-of-day control.
  In a scoped import, a board admin can add missing options to an existing
  dropdown used only on the destination board. Shared dropdowns keep their
  existing options. The import report counts selections it could not match.
- With **Description** selected, Jira web links appear in the card's
  **Links** section. Jira JSON export includes their original titles,
  URLs, summaries, and relationships. Re-import restores that section
  from the saved link records. Anonymized exports keep only the links
  in the anonymized description.
- The reporter is kept as **Requested by**, as text, so it survives an import
  from a Jira nobody on the board has an account on.
- Issues are kept in search order, which is the JQL's `ORDER BY`.
- `automationRules`: rules that already use, or closely resemble, WeKan's
  `{ title, trigger, action }` shape are imported. Jira's native automation
  export is proprietary; rules that cannot be mapped are skipped.

#### Native JSON time-tracking import

The native Jira JSON import reuses WeKan's spent-time field (hours) and
numeric custom fields for original and remaining estimates (hours). It creates
only fields supplied by the export, hides them from minicards by
default, and allows selecting the original estimate through existing Scrum
estimate settings.
It accepts numeric second values from `fields.timetracking`, or the equivalent
flat issue fields when the nested value is absent. Explicit zeroes are preserved.
Validation runs before creating the board. Localized duration strings are not
parsed, partial worklog pages are not summed, and no historical sessions are
fabricated. Native WeKan export retains these values. Jira sprint mapping and
synchronization remain separate implementation work.

The numeric fields follow [Atlassian's issue API](https://developer.atlassian.com/cloud/jira/software/rest/api-group-issue/).
The two numeric custom fields are named `Jira original estimate (hours)` and
`Jira remaining estimate (hours)`. Native WeKan custom-field settings control
their visibility; no new permission or external service is introduced.

On the import page, Dates selects spent time and Custom Fields selects
original/remaining estimates. Both nested and flat source values are removed
when their section is excluded, so fallback values cannot restore them.

Jira JSON export converts these hours back to integer seconds. Dates selection
controls spent time; Custom Fields controls original/remaining estimates.
Imported estimate fields carry `settings.jiraTimeField` markers, so renaming
one does not break export. Export does not infer meaning from matching names.
Older fields without markers, duplicate mappings and invalid values are omitted.
Native WeKan export/import and whole-board duplication retain the markers,
remap custom-field IDs and preserve Scrum's selected estimate field. Browser
regression coverage exports the resulting boards back to Jira and verifies
the original numeric seconds. Jira worklogs with an available start timestamp
retain its time and timezone in their WeKan time entry and in Jira JSON or
API export. The time entry displays that timestamp; changing its day clears it
and a later Jira export uses midnight on the new day. Native WeKan board
export preserves the time total, not the individual worklog entries. Not all
Jira Scrum data is preserved.

#### Explicit Scrum estimate mapping

On the Jira import page, optionally enter the numeric estimate field ID
(for example `customfield_10016`) and its unit (for example `points`). Both
Scrum and Custom Fields must be selected. The importer uses this exact field,
never a guessed field name or a fixed installation-specific field number.
It creates one hidden numeric custom field and selects it as the board's Scrum
estimate source. Scrum remains disabled and its optional fields remain hidden.

The JSON equivalent is `wekanScrumMapping: { estimateFieldId:
"customfield_10016", estimateUnit: "points" }` at the document root.
Missing/null estimates stay unknown and explicit zero is preserved. Non-numeric,
negative or excessive values fail before board creation. The selected field must
occur in the issues or have a numeric entry in the root `schema`; an included
schema entry must declare it numeric. Jira export retains the original field ID
and mapping. Native export and board duplication retain the custom-field markers
and remap the local estimate field. Duplicate export mappings are omitted.
This mapping does not reconstruct historical sprint estimates or enable Sync.

When the export includes its field schema (search with `expand=names,schema`),
the field box offers the numeric fields it declares, story points first. If
exactly one field has Jira Software's story points type
(`com.pyxis.greenhopper.jira:jsw-story-points`) and no field is entered, that
field is used, in points - it is identified by its type, not by its name. With
two such fields, or none, nothing is chosen for you.

#### Scrum issue types and workflow categories

The Jira importer maps `fields.issuetype.name` to the existing hidden Scrum
issue-type field. It maps stable `status.statusCategory.key` values `new`,
`indeterminate` and `done` to list categories `todo`, `doing` and `done`.
It never infers completion from translated status names. Board administrators
can select the existing done-list completion policy in Scrum settings; import
does not enable Scrum or change the default completion policy or visibility.

The Scrum import selection controls both mappings. Invalid issue-type values
and conflicting known categories for statuses merged into the same named list
are rejected before creating the board. Unknown category keys remain unmapped.
Jira export includes the same fields when Scrum is selected. A WeKan `backlog`
list category has no distinct Jira status category and is omitted.

Status names are treated as literal text, including names such as `constructor`
or `__proto__`. Dependency references resolve only to issue keys present in
the imported file; missing keys cannot resolve to JavaScript object properties.

These mappings follow the [Jira issue field representation](https://developer.atlassian.com/cloud/jira/platform/rest/v3/api-group-issues/)
and [stable status category keys](https://developer.atlassian.com/cloud/jira/platform/rest/v3/api-group-workflow-status-categories/).
Native WeKan export retains imported issue types and list categories
through the Scrum transfer format.

#### Project category

With **Description** selected, Jira API import preserves the project
category name, ID, and description, including for projects with no issues.
The category appears in the board sidebar. Whole-board Jira JSON and
native WeKan JSON preserve the category for reimport. A WeKan board admin
can select **Change Category** in whole-board Jira API export. WeKan uses
the category with the same name on the destination Jira site and confirms
the update after exporting the cards. The Jira credential needs permission
to administer the destination project.
[Jira project API](https://developer.atlassian.com/cloud/jira/platform/rest/v3/api-group-projects/)

#### Project issue type scheme

With **Description** and **Scrum** selected, WeKan reads the issue type
scheme of a company-managed Jira Cloud project when the token can
administer Jira. Expand the scheme in the sidebar to see the issue types
it contains. Whole-board Jira and WeKan JSON retain the scheme details,
default issue type, and member type IDs for reimport.
[Jira Cloud issue type schemes API](https://developer.atlassian.com/cloud/jira/platform/rest/v3/api-group-issue-type-schemes/#api-rest-api-3-issuetypescheme-project-get)

#### Project priorities

With **Description** and **Scrum** selected, WeKan reads the priorities
available to the Jira project. On Data Center the priority scheme supplies the
order and default, and WeKan adds names from the Jira priority catalog when
available. Expand the priorities in the sidebar to see the imported choices.
Whole-board Jira and WeKan JSON exports retain the priority catalog.
[Jira Cloud priority search](https://developer.atlassian.com/cloud/jira/platform/rest/v3/api-group-issue-priorities/#api-rest-api-3-priority-search-get)
[Jira Data Center project API](https://developer.atlassian.com/server/jira/platform/rest/v11003/api-group-project/)

#### Project workflow scheme

With **Description** and **Scrum** selected, WeKan reads the workflow scheme
assigned to the project when the Jira credential has access. Expand the
scheme in the sidebar to see the default workflow and issue type mappings.
Whole-board Jira and WeKan JSON exports retain this project metadata.
[Jira Cloud workflow scheme API](https://developer.atlassian.com/cloud/jira/platform/rest/v3/api-group-workflow-scheme-project-associations/)
[Jira Data Center project API](https://developer.atlassian.com/server/jira/platform/rest/v11003/api-group-project/)

#### Project issue type scope

When Jira supplies the project scope of an issue type, the board sidebar
shows its source project ID beside the type name. Whole-board Jira and
WeKan JSON exports retain the scope and the issue type's entity UUID when
present.
[Jira Cloud issue types API](https://developer.atlassian.com/cloud/jira/platform/rest/v3/api-group-issue-types/)

#### Project roles

WeKan keeps the Jira project's role IDs and names as reference information.
When **Description** and **People** are selected, API import also checks the
project's role catalog. On Jira Cloud it reads role details when the
account can administer the project. On Data Center it reads descriptions
for up to 50 project roles. The sidebar shows role names and descriptions.
Whole-board Jira and WeKan JSON exports also retain the role type,
translated name, and configuration flags when available.
WeKan board roles and membership still use the board's own permissions.
[Jira Cloud project roles API](https://developer.atlassian.com/cloud/jira/platform/rest/v3/api-group-project-roles/)
[Jira Data Center project role API](https://developer.atlassian.com/server/jira/platform/rest/v11003/api-group-project/)

#### Project activity snapshot

With **Description** selected, WeKan preserves the total issue count and
latest issue update time when Jira includes them in the project response.
The board sidebar shows the imported snapshot, and whole-board Jira and
WeKan JSON exports retain it for reimport.
[Jira Cloud project API](https://developer.atlassian.com/cloud/jira/platform/rest/v3/api-group-projects/#api-rest-api-3-project-projectidorkey-get)

#### Previous project keys

With **Description** selected, Jira Data Center API import asks Jira for
previous project keys. WeKan shows the keys beside the current key in the
board sidebar. Whole-board Jira and native WeKan JSON exports keep them for
reimport. When you select a former key, WeKan uses the current project
metadata if Jira confirms the alias and the returned issues agree.
[Jira Data Center project API](https://developer.atlassian.com/server/jira/platform/rest/v10007/api-group-project/)

When a parent, subtask, or dependency still uses a previous issue key,
import finds the target by its Jira issue ID if that issue is in the
import. List Sync uses the same lookup for parents and dependencies in
the source response. If Jira returns a dependency with conflicting key and
ID information, Sync keeps the saved relationships and reports the error.

#### Sprints, fix versions, rank and epics

Search with `expand=names,schema` so the export says which custom fields are
the Sprint, Rank and Epic Link fields. WeKan finds them by their schema type
(`gh-sprint`, `gh-lexo-rank`, `gh-epic-link`) or, without a schema, by those
names; it never guesses a `customfield_*` number. Then:

| Jira | WeKan |
| --- | --- |
| Future sprint | Planned sprint with its goal and dates; the card's sprint |
| Active sprint | Active when the import can establish a starting snapshot. Otherwise it is imported as planned and reported under Admin Panel → Problems → Recovery. |
| Closed sprint | A closed sprint, with its start and close snapshots rebuilt from the issues and marked partial (below); one without a start and completion date is reported instead |
| Fix version | Release, released with its date or planned. Every fix version is one of the card's releases (a card can be in several since 2026-10-08). Versions still also become `version:` labels |
| Rank | Backlog order: backlog rank 1, 2, ... in Jira's rank order |
| Epic Link | The card's parent when the epic is imported too; otherwise reported. Newer Jira's `parent` was already followed |

Jira JSON export includes sprints created in WeKan as well as Jira sprints.
WeKan assigns local sprints numeric IDs for the file and keeps their WeKan
identity on import. Planned and actual activation dates are stored separately.

A WeKan Jira JSON export can include separate sprint snapshots. Import
prefers each saved boundary when its timestamp matches the sprint's
activation or completion, and its cards, statuses and estimate field
are present in the import. Each remaining usable boundary is rebuilt
from available Jira history and marked partial. Jira JSON export checks
the estimate mapping for each boundary separately. A snapshot that uses
a custom estimate field is included when that field is in the export.
Whole-board Jira JSON also carries the names of empty lists referenced
by exported sprint snapshots. Import restores those lists so the snapshot
rows still point to the list the card occupied at the time. A referenced
archived list is restored in the archive.

Both of Jira's sprint forms are read: sprint objects, and the older
`com.atlassian.greenhopper.service.sprint.Sprint@...[id=...,state=...]`
strings. The board's Scrum settings are turned on when sprints or releases are
imported. These fields are not also imported as text custom fields.

Jira export writes each of a card's releases as one of its `fixVersions` when
Scrum is selected: the original Jira version id when the release came from
Jira (the WeKan release id otherwise), whether it is released, its planned end
as `releaseDate` and its notes as `description`. Importing that file gives the
card the same releases again. Whole-board Jira JSON also includes releases
with no assigned cards. A release created in WeKan retains its identity,
state, and exact planned and actual timestamps when imported back.

#### Duplicate issue links

Standard Jira `Duplicate` issue links now import as `duplicates` for
`outwardIssue` and `is-duplicated-by` for `inwardIssue`, following the
[Atlassian issue-link model](https://developer.atlassian.com/cloud/jira/platform/issue-linking-model/)
and [Data Center link types](https://developer.atlassian.com/server/jira/platform/rest/v11000/api-group-issuelink/).
Both endpoints must be included in the imported board. Self-links and missing
targets are skipped; the existing one-relation-per-target rule still applies.
The names `Duplicate` and `Duplicates` are recognized case-insensitively.
Custom/localized link names retain the existing generic relation fallback.

The relation is editable in card details and survives native WeKan board
export/import and History restoration. It does not merge duplicate cards or
change blocker analytics. The separate Jira JSON exporter currently omits
issue links; native WeKan export is the supported transfer path for these links.

Other issue links: a link type whose name contains `block` becomes blocks
(outward) or is-blocked-by (inward); any other type becomes related-to.

### What is kept

| Jira | WeKan |
| --- | --- |
| `board.name`, else the project name | Board title |
| `status.name` | List |
| `status.statusCategory.key` | List category (with Scrum) |
| `key`, `summary` | Card title `[KEY] summary` |
| `description` (ADF or text) | Description |
| `labels`, `priority`, `components`, `fixVersions` | Labels |
| `assignee` | Card member, when mapped |
| `reporter` | Requested by |
| `created`, `duedate`, `updated` | Creation date, due date, modified date |
| `timetracking` (or flat time fields) | Spent time; original and remaining estimate fields |
| Chosen estimate field | Hidden number field, the Scrum estimate |
| `issuetype.name` | Scrum issue type (with Scrum) |
| `parent`, Epic Link | Parent card |
| `subtasks` not in the file | Checklist **Sub-tasks** |
| `issuelinks` | Dependencies |
| `comment.comments` | Comments |
| `customfield_NNNNN` | Custom fields |
| Sprint, fix version, Rank | Scrum sprint, release, backlog rank |
| `automationRules` | Rules |

The export writes `board.name`, and per card an issue `WEKAN-1`, `WEKAN-2`...
with `summary`, `description`, `status` (the list, with its category when
Scrum is selected), `issuetype` and `fixVersions` (with Scrum), `labels`,
`duedate`, `timetracking`, `created`, the owner as `assignee`, Requested by
(else the creator) as `reporter`, `parent`, every checklist item as a
`subtasks` entry, the comments and the custom fields as `customfield_90001`, `customfield_90002`...
with a `names` map. With an estimate mapping it also writes
`wekanScrumMapping` and `schema`.

### What is not kept

WeKan reconstructs partial sprint snapshots from issue data, including
timestamped Sprint and status changes when Jira supplies them. A present-day
Sprint assignment or status alone cannot establish the state at a historical
boundary. Estimates at the boundary can be reconstructed when the issue's
estimate history supplies them.

#### Independent sprint history in Jira

Jira administrators can check the reconstructed snapshots against these sources:

- **Jira Cloud with Atlassian Insights (formerly Analytics).** In the Data Lake,
  use `jsw_sprint.activated_at` and `completed_at` for actual sprint boundaries
  and `jsw_issue_sprint_history` for additions and removals. Join on workspace
  and sprint IDs. To find the work item's state at a boundary, join its
  `jira_issue_status_history` by workspace and issue IDs and use the status
  interval that contains the boundary. The status history includes the initial
  status at issue creation. Check coverage before relying on an empty result.
  [Jira Software schema](https://support.atlassian.com/analytics/docs/schema-for-jira-software/)
  and [Jira status history schema](https://support.atlassian.com/analytics/docs/schema-for-jira-family-of-products/).
- **Jira Data Center.** The Sprint Report and scope change log show dates and
  recorded activity. A database administrator can also corroborate the actual
  start and close in the Jira Software `SprintOpenClose` audit events, when
  those events are present for that sprint. These events establish the sprint
  dates. Issue membership and status still require separate evidence.
  [Jira sprint date and audit entry documentation](https://support.atlassian.com/jira/kb/how-to-update-the-dates-of-a-closed-sprint-in-jira/).

For a Jira Data Center JSON import with Scrum selected, add a top-level
`jiraSprintAuditEvents` array to the issue document. You can supply the
`SprintOpenClose` database rows directly with `CATEGORY`, `ENTITY_CLASS`,
`ENTITY_ID`, `DATA`, and `TIME`. For normalized rows, use `ENTITY_ID` as
`sprintId`, the operation in `DATA` as `operation` (`OPEN` or `CLOSE`), and
`TIME` as `time` (integer Unix milliseconds). Export only events for
sprints in the import.

```json
{
  "jiraSprintAuditEvents": [
    { "sprintId": "3", "operation": "OPEN", "time": 1685137938152 },
    { "sprintId": "3", "operation": "CLOSE", "time": 1685150997718 }
  ]
}
```

WeKan fills missing actual dates for known sprints when the audit events
identify an unambiguous opening or closing. Existing actual dates take
precedence. Raw audit entries remain outside the exported board. Recovered
dates and any partial snapshots are included in whole-board Scrum exports.

For a Jira Cloud JSON import with Scrum selected, a top-level
`jiraDataLakeSprintHistory` object accepts `sprints`, `membership`,
`statuses`, and `estimates` arrays. Join the Data Lake tables within one workspace and use
the issue key and numeric sprint reference from that workspace's Jira
export alongside the timestamps. Only export evidence for issues and sprints in the import.
For example:

```json
{
  "jiraDataLakeSprintHistory": {
    "sprints": [
      { "sprintId": "97", "activatedAt": "2028-04-04T10:00:00Z", "completedAt": "2028-04-09T12:00:00Z" }
    ],
    "membership": [
      { "issueKey": "DEMO-1", "sprintId": "97", "action": "added", "at": "2028-04-04T10:00:00Z" }
    ],
    "statuses": [
      { "issueKey": "DEMO-1", "start": "2028-04-04T10:30:00Z", "end": null, "name": "In Review", "category": "In progress" }
    ]
  }
}
```

In the `sprints` array, use `jsw_sprint.activated_at` as `activatedAt` and
`jsw_sprint.completed_at` as `completedAt`. Use timestamps with an explicit
timezone. WeKan uses these rows to fill missing actual dates on already known
sprints. Existing actual dates take precedence, and conflicting evidence for
the same sprint is ignored.

You can also put unrenamed `jsw_sprint` rows in `sprints`. Set
`jiraDataLakeSprintHistory.workspaceId` to the workspace that supplied the
Jira issue export. WeKan reads `sprint_ref`, `activated_at`, and `completed_at`
from rows whose `workspace_id` matches. The warehouse's `sprint_id` is a join
key and does not identify a sprint in the Jira issue export.

For SQL exports, join `jsw_issue_sprint_history` to `jira_issue` on
`issue_id` and to `jsw_sprint` on `sprint_id`. Include `workspace_id` in
both joins. Put the result in `membership` with `workspace_id`, `issue_ref`,
`sprint_ref`, `action`, and `action_at`. WeKan matches these rows to the
selected `workspaceId` and uses `issue_ref` to look up the issue's Jira REST
ID. Export `action_at` with an explicit timezone.

Use `added` or `removed` for membership actions and `To do`, `In progress`,
or `Done` for status categories. Use timestamps with an explicit timezone
and `null` for a status interval still open. The Jira issue must explicitly
show that it has no issue security level (`fields.security: null`). A
matching membership event supplies the state from that event time. An
unambiguous status interval supplies the status at the boundary. The import
ignores conflicting events and intervals, keeps the snapshots partial, and
exports the resulting snapshots without the source history rows.

For status intervals from SQL, join `jira_issue_status_history` to
`jira_issue` on both `workspace_id` and `issue_id`. Put `workspace_id`,
`issue_ref`, `started_at`, `ended_at`, `status`, and `status_category` in
`statuses`. Use timezone-qualified timestamps and preserve SQL NULL as JSON
`null`. If you have the site's REST status ID, include it as `status_ref` for
matching boundary column configuration. The warehouse `status_id` is omitted
from this lookup.

To supply historical numeric estimates, join Data Lake work item field
history to the issue key and identify the same Jira custom field selected
as the WeKan estimate mapping. Use the field history's `started_at` and
`ended_at` as `start` and `end`. Use a numeric estimate for `value`, or
`null` if the estimate was explicitly cleared. For example:

```json
{
  "jiraDataLakeSprintHistory": {
    "estimates": [
      { "issueKey": "DEMO-1", "fieldId": "customfield_10", "start": "2028-04-04T10:00:00Z", "end": null, "value": 3.5 }
    ]
  }
}
```

For SQL exports, join `jira_issue_history` to `jira_issue` on
`workspace_id` and `issue_id`. Include `workspace_id`, `issue_ref`,
`started_at`, `ended_at`, and `value` in `estimates`. Include the Jira REST
custom field ID as `field_ref`. It can come from `jira_issue_field.field_ref`
when joined on `workspace_id`, `issue_id`, and `field_id`. Use
timezone-qualified timestamps. WeKan accepts nonnegative decimal strings
such as `"3.5"` or JSON numbers for SQL exports. Preserve an explicit clear
as JSON `null`.

Select both Scrum and Custom Fields. These rows affect sprint snapshot
totals and leave the card's current estimate intact. An interval supplies
an estimate only when it covers the boundary and any overlapping intervals
agree. [Jira work item field history schema](https://support.atlassian.com/analytics/docs/schema-for-jira-family-of-products/).

Atlassian Insights counts completion using the Done status category. Jira's
Sprint Report uses the rightmost board column. When you have the board configuration from the actual sprint boundary, supply it as a
top-level `jiraSprintBoardColumns` array:

```json
{
  "jiraSprintBoardColumns": [
    { "sprintId": "97", "at": "2028-04-04T10:00:00Z", "columns": [["1", "4"], ["3"], ["5"]] }
  ]
}
```

Copy the Jira status IDs from each column in order, keeping an empty column
as `[]`, and use the exact start or close timestamp for `at`. To match Data Lake status intervals, include the
Jira status ID as `statusId` on those rows. WeKan uses the configuration
only for the matching sprint boundary and statuses mapped on that board.
Equivalent records at the same boundary are accepted. Conflicting records
and configurations that place a status in multiple columns are ignored. A board's current configuration is
evidence for a past boundary only if you can establish that it was the same
then. See [Jira board configuration](https://developer.atlassian.com/cloud/jira/software/rest/api-group-board/#api-rest-agile-1-0-board-boardid-configuration-get).

Compare the board scope and these completion rules before treating a
difference in counts as a missing item.
[Atlassian's comparison of sprint templates and Jira reports](https://support.atlassian.com/atlassian-analytics/kb/comparing-sprint-template-data-in-atlassian-analytics-and-jira/).

#### Compare reconstructed snapshots with a Jira Sprint Report

Use a Jira issue export for the same board and sprint, with the audit or Data
Lake history and boundary columns described above. Record the expected start
and close snapshots from Jira. Use issue keys, their completion state, and
optionally the estimate at each boundary. An estimate of `null` means
explicitly unestimated. Leave out `estimate` when the report has no value to
compare.

```json
{
  "sprintId": "97",
  "start": { "at": "2028-04-04T10:00:00Z", "issues": { "DEMO-1": { "done": false, "estimate": 3.5 } } },
  "close": { "at": "2028-04-09T12:00:00Z", "issues": { "DEMO-1": { "done": true, "estimate": 3.5 } } }
}
```

Run `node releases/compare-jira-sprint-report.cjs JIRA_EXPORT.json EXPECTED_REPORT.json`
to compare the timestamps, memberships, completion flags and supplied estimates.
The command exits with status 1 if either snapshot differs. It reads local
files and uses the same reconstruction and estimate mapping as the Jira
import. It does not import the board or contact Jira.

The import reports these on the loss report:

- an attachment that could not be downloaded, and why (no sign-in given, a
  refused address, an HTTP error);
- a parent or Epic Link to an issue that is not in the file;
- result pages missing before or after the file (`startAt`, `nextPageToken`,
  or `total`);
- active sprints without enough data to establish a commitment (imported as
  planned), and closed sprint snapshots rebuilt from the issues or unavailable
  because a boundary date is missing;
- more than 50 custom fields.

Invalid estimate values, invalid issue types and conflicting status categories
stop the import before the board is created.

Assignees who are not mapped do not become card members. Only the first
assignee is read.

Whole-board Jira JSON includes archived cards and lists referenced by
exported sprint snapshots and restores their archive state on import.
Jira JSON leaves out other archived cards and lists, swimlanes, issue
links, attachments and checklists other than as sub-task entries. Several checklists
are flattened into one sub-task list.

### Attachment files

The search carries each attachment's `content` address,
`/rest/api/3/attachment/content/<id>`, which Jira's REST API documents as the
attachment's contents. Under **Attachment files** on the import page, give the
Jira address (`https://your-site.atlassian.net`), the account's email and an
[API token](https://id.atlassian.com/manage-profile/security/api-tokens); the
import downloads each file with them. Jira answers with a redirect to its media
store, which is followed without the sign-in.

The address and the sign-in go with that one import: they are sent only to the
address typed there (an export file names any URL it likes, and one pointing
an attachment elsewhere gets no sign-in), never stored and never logged, and
the token field is emptied when Import is pressed. Every download goes through
the import's SSRF guard, which checks each redirect and drops the sign-in on a
redirect to another host, and lands in Admin Panel → Attachments → Default
Storage like any upload. A file that cannot be fetched is on the loss report
with the reason, and the import goes on. Leaving the fields empty imports the
board without its files. Unticking **Attachments** under what to include
leaves them out too. A service on a private address is refused by the same
guard. `models/lib/importAttachmentAuth.js` decides what is asked of whom.
Through the REST API (`POST /api/boards/import/<source>`), send the same as
`"attachmentAuth": { "url": ..., "username": ..., "token": ... }` beside
`"board"`.

### How it is built and tested

- `models/jiraCreator.js` creates the board. `models/lib/jiraIssueExtras.js`,
  `models/lib/jiraTimeTracking.js`, `models/lib/jiraEstimateMapping.js`,
  `models/lib/jiraScrumMetadata.js` and `models/lib/jiraScrumPlanning.js`
  read the parts of an issue. `client/components/import/jiraMembersMapper.js`
  lists the assignees to map.
- `models/lib/externalExportFormatters.js` (`jira`) writes the export, from
  what `models/lib/externalExporters.js` collects.
- Unit tests: `tests/jiraIssueExtras.test.cjs`,
  `tests/jiraTimeTracking.test.cjs`, `tests/jiraEstimateMapping.test.cjs`,
  `tests/jiraScrumMetadata.test.cjs`, `tests/jiraScrumPlanning.test.cjs`,
  `tests/kanboardJiraCreator.import.test.cjs` and
  `tests/externalExportRoundTrip.test.cjs`. The fixture is
  `tests/fixtures/import-formats/jira.json`.
- Playwright: `tests/playwright/specs/import-export-format-audit.e2e.js`
  (importing the fixture through the page, refusing malformed JSON),
  `jira-time-import.e2e.js`, `jira-estimate-import.e2e.js`,
  `jira-scrum-import.e2e.js`, `duplicate-dependencies.e2e.js` (Jira duplicate
  links through native board transfer), and the `list-sync-*.e2e.js` cases
  for Sync, all in `tests/playwright/specs/`.
- The optional live tests in `api-import.e2e.js` use
  `WEKAN_LIVE_JIRA_URL`, `WEKAN_LIVE_JIRA_PROJECT`, and
  `WEKAN_LIVE_JIRA_TOKEN`. The restricted-record test additionally requires
  `WEKAN_LIVE_JIRA_MUTATION=1`, a loopback URL, and a disposable Jira
  project with a Task issue type and an Administrators role. It creates and
  deletes a test issue, comment and worklog; do not run it on production.
  The WeKan test server must allow the Jira loopback host for API import and
  List Sync. These checks do not establish that WeKan preserves Jira permissions.

## Commits

 - [Jira and Taskwarrior exports carry the card dependencies; the round trip of every export checks them](https://github.com/wekan/wekan/commit/d613a00030a7827d4d6318c50d6feb5d80d008ce)
 - [JSON exports whose cards are one array are written a page at a time: Trello, Jira, Asana, Zenkit, OpenProject, GitHub ](https://github.com/wekan/wekan/commit/f293ae4076092a387505b1909053cd66a62441c8)
 - [Jira and CSV / TSV files are uploaded too; their people and columns are read from the file on the server](https://github.com/wekan/wekan/commit/60bbf69164766746718c1792f228b6f2809cd715)
 - [Large Jira exports import, and an existing board can be saved as a board template](https://github.com/wekan/wekan/commit/14a43da557985bb85e8a73134eda6b243e8521c7)
 - [Import: attachment files of Jira, Nextcloud Deck, OpenProject, Asana and GitLab](https://github.com/wekan/wekan/commit/51238ed8ad80179fa54517ab429b7a14c31510e8)
 - [Jira import: closed sprints, rebuilt from the issues](https://github.com/wekan/wekan/commit/cc0b8c60ba3c4b815d1689683fe088fd02c73226)
 - [Discover the Jira estimate field from the export's schema](https://github.com/wekan/wekan/commit/47a603a63f9d66716a1a92d0bf4c69a0e124e13d)
 - [Import Jira sprints, fix versions, rank and epic links as Scrum planning data](https://github.com/wekan/wekan/commit/b0803ffeaa09e4f7cf3ab2fc4bded0f3229dba7d)
 - [Import Jira comments, sub-tasks, parents, custom fields and more labels](https://github.com/wekan/wekan/commit/be13dd663a1adee0332b019011bf51ba9203a05a)
 - [Add directed duplicate card relationships and Jira import mapping](https://github.com/wekan/wekan/commit/eb527dd13fee74de89381cfd9b07e088c641eaaa)
 - [Map explicit Jira numeric estimates to existing Scrum custom fields](https://github.com/wekan/wekan/commit/a76c97461ded0fd107b4d165b59e78a196e72416)
 - [Treat Jira status names and issue keys as dictionary data](https://github.com/wekan/wekan/commit/9d60f7bf0df73306a3d74fb5bd53a327a48b3f2a)
 - [Preserve Jira issue types and workflow categories in Scrum transfers](https://github.com/wekan/wekan/commit/59a13f40d6731acbaeb875bec8cf6ce369c4ce5c)
 - [Add opt-in Jira spent-time synchronization](https://github.com/wekan/wekan/commit/4aa61c6d56878562a199687ec70e14e3e07ef176)
 - [Honor Jira time sections in the import selector](https://github.com/wekan/wekan/commit/1ebc4e3b841d834e6539f1ac4d58278171f15691)
 - [Verify Jira estimate mappings across native import and board copies](https://github.com/wekan/wekan/commit/14a4d62fb9899b9a53f4f486a2c4c1b4cc9f451d)
 - [Round-trip Jira time tracking through external export](https://github.com/wekan/wekan/commit/c72b9a4a0681556d7e92bb456c7101fa15803e95)
 - [Preserve Jira time tracking through existing WeKan fields](https://github.com/wekan/wekan/commit/ef5c7d00c73a7026cf38c2fb3b23c081faffdbee)
 - [Add a list-sync job that keeps a list up to date from Jira (and GitHub/GitLab/Gitea)](https://github.com/wekan/wekan/commit/a01e8478c30cce9569c6e68f5eb374031b162191)
 - [Add regression tests for CSV, Kanboard and Jira import parsing](https://github.com/wekan/wekan/commit/baec475febba98a6fff15e342d8830d2bc0d0009)
