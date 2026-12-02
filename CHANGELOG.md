The upcoming WeKan release and the 5 newest, in short. Everything
each one changed and the project status are in
[CHANGELOG-big.md](CHANGELOG-big.md), and older releases in [old-CHANGELOG](old-CHANGELOG/).

Written by `node releases/changelog-short.mjs` from CHANGELOG-big.md:
make changes there.

# Upcoming WeKan ® release

A native **WeKan board import** keeps the required fields for
moving cards into lists. The import checks also cover **Notion** and
**Planka** synchronization metadata. New board labels save correctly,
including names with multiple lines. OpenProject imports honor the
People selection, and API exports can match assignees to users in the
destination project. OpenProject API exports also preserve milestone dates
when the destination type supports them. List Sync clears the old start date
when an OpenProject work package becomes a milestone and can send compatible
work package type changes back to OpenProject. Jira API exports preserve
underlines, subscripts and superscripts. Jira Data Center List Sync retains
panels and their code blocks when descriptions are edited.

[All changes so far](CHANGELOG-big.md#upcoming-wekan--release)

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

# v13.36 2026-11-27 WeKan ® release

Filtering a board by **yourself as assignee** now survives a page
refresh, as filtering by anybody else already did.

[All changes in v13.36](CHANGELOG-big.md#v1336-2026-11-27-wekan--release)

# v13.35 2026-11-27 WeKan ® release

A **due date that is not due soon is grey** again, on the card
and the minicard, instead of a yellow that looked almost like the amber of
"due soon".

[All changes in v13.35](CHANGELOG-big.md#v1335-2026-11-27-wekan--release)
