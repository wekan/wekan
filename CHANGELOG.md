The upcoming WeKan release and the 5 newest, in short. Everything
each one changed and the project status are in
[CHANGELOG-big.md](CHANGELOG-big.md), and older releases in [old-CHANGELOG](old-CHANGELOG/).

Written by `node releases/changelog-short.mjs` from CHANGELOG-big.md:
make changes there.

# Upcoming WeKan ® release

**Jira** and **OpenProject** imports can load a selected project
through its API. **List Sync** can look up projects, narrow them by status,
and follow a Jira saved filter or an OpenProject saved query. **OpenProject**
import, export and Sync carry more work-package and Scrum planning details.
**Redmine**, **Asana**, **ClickUp** and **Linear** now support API imports
with comments and files, and one-way List Sync. Linear imports also carry
Scrum planning from cycles and project milestones. **Linear** and
**Redmine** List Sync can mirror issue dependencies. **Asana** List Sync can
mirror nested subtasks.
**History** shows readable archive and restore statuses. **REST** hides
soft-deleted lists and their cards and supports threaded comment replies.
**Docker** checks application and database readiness. **LDAP** supports
ordered fallback servers.

[All changes so far](CHANGELOG-big.md#upcoming-wekan--release)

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

# v13.34 2026-11-26 WeKan ® release

The **Docker image runs on musl** for amd64 and arm64, on a root
of Alpine packages only, without the glibc and GCC runtime that held every
finding of its security scan. WeKan's default database runs on **FerretDB
v1.116.0**, whose one static binary is also **mongosh, sh and bash, written in
Go**, so `docker exec -it wekan-ferretdb mongosh wekan` works again. The
**wekan-gantt-gpl** snap and Docker image are no longer published, and
**wekan-ondra** users get one script that moves them to the wekan snap.
**Minicards are compact again**, and a board sets its own **due date
colours**.

[All changes in v13.34](CHANGELOG-big.md#v1334-2026-11-26-wekan--release)

# v13.33 2026-11-26 WeKan ® release

The Docker entrypoint logs **no value read from the environment**
(two GitHub CodeQL alerts). A **board export without archived items** moves a
board to another WeKan without its archive, the **UCS App Center** publisher
works with the distroless FerretDB image again, and **Walloon** is Walloon
instead of French and invented words. Omi gets its Gitea orphan strings in every
language, and the Azure Blob test no longer hangs.

[All changes in v13.33](CHANGELOG-big.md#v1333-2026-11-26-wekan--release)
