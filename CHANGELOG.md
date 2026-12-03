The upcoming WeKan release and the 5 newest, in short. Everything
each one changed and the project status are in
[CHANGELOG-big.md](CHANGELOG-big.md), and older releases in [old-CHANGELOG](old-CHANGELOG/).

Written by `node releases/changelog-short.mjs` from CHANGELOG-big.md:
make changes there.

# Upcoming WeKan ® release

The bulk card API now skips cards with invalid parent IDs and
continues processing valid cards in the same request. **DOMPurify** has been
updated to 3.4.18.

[All changes so far](CHANGELOG-big.md#upcoming-wekan--release)

# v13.41 2026-12-03 WeKan ® release

IGES attachments keep their .igs or .iges extension when uploaded.
This also applies when file detection reports them as plain text. Board admins
can turn due dates red before the deadline. REST list moves between boards
honor the requested position and keep moved cards on visible lists.

[All changes in v13.41](CHANGELOG-big.md#v1341-2026-12-03-wekan--release)

# v13.40 2026-12-02 WeKan ® release

Native **WeKan board imports** preserve required list fields
and handle **Notion** and **Planka** synchronization metadata. Multiline
board labels save correctly. **OpenProject** transfers preserve assignees and
milestone dates and budgets. List Sync can write back compatible type
changes and budget choices.
**Jira** transfers retain description panels and API exports preserve inline
formatting. List Sync can also read and update Jira start dates. The
**Univention App Center** package starts with the shell-free WeKan image.

[All changes in v13.40](CHANGELOG-big.md#v1340-2026-12-02-wekan--release)

# v13.39 2026-12-02 WeKan ® release

The export menu sends selected WeKan cards to a chosen **Jira**
project and issue type, including start and due dates, labels, dependencies and
subtasks
where Jira supports them. Direct **OpenProject** exports can preserve parent
relationships and supported dependencies between exported cards. **Checkboxes**
use the same style in Legal Pages, board settings, and other forms. **Planka**
List Sync sends new checklists and tasks to Planka and synchronizes edits and
deletions in both directions. The **REST API** can update several cards in one
request while checking each card’s revision. Administrators can set a default
board template per feature profile.

[All changes in v13.39](CHANGELOG-big.md#v1339-2026-12-02-wekan--release)

# v13.38 2026-12-02 WeKan ® release

**Jira**, **OpenProject**, **Redmine**, **Asana**, **ClickUp**
and **Linear** imports and List Sync carry more planning details, comments,
files and dependencies. **REST** supports board-wide card sync and threaded
comments, and hides deleted lists and cards. **History** shows archive and
restore statuses, **Docker** checks application and database readiness, and
**LDAP** supports ordered fallback servers. **Workload** uses each
assignee’s remaining effort. **Auto-archive** keeps recently active subtasks.

[All changes in v13.38](CHANGELOG-big.md#v1338-2026-12-02-wekan--release)

# v13.37 2026-11-30 WeKan ® release

Jira imports from **Jira Server and Data Center** as formatted
text, with its people, watchers, worklogs and attachments, checked against
**OpenProject's Jira Migrator**. A list can be synced with **OpenProject**,
**Microsoft To Do**, **Google Tasks**, **KanbanFlow**, **Planka** and **Trello**
too. The Problems panel shows the latest History integrity check and opens
Data health findings for review. Todoist projects can be imported, and
their active tasks can sync into a WeKan list.

[All changes in v13.37](CHANGELOG-big.md#v1337-2026-11-30-wekan--release)
