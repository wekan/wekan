The upcoming WeKan release and the 5 newest, in short. Everything
each one changed and the project status are in
[CHANGELOG-big.md](CHANGELOG-big.md), and older releases in [old-CHANGELOG](old-CHANGELOG/).

Written by `node releases/changelog-short.mjs` from CHANGELOG-big.md:
make changes there.

# Upcoming WeKan ® release

**Taiga** imports suggest status mappings and leave mixed
lists blank. The first Sync applies renames from **Jira, OpenProject,
Azure DevOps, KanbanFlow, Plane, Taiga, TickTick, Todoist, YouTrack,
Zenkit, Teamwork, MeisterTask, Quire, Businessmap, OneNote, Notion, Wrike,
Linear, monday.com, ClickUp, Asana, Basecamp, Fizzy, Redmine, Microsoft
Planner and Microsoft Lists** to existing cards, and **OpenProject** now
supports comment export and write-back for scalar and linked fields,
including same-name pairs across projects and cleared comments in JSON exports.
Intel Mac ZIPs now include the MongoDB Database Tools, and Mac disk
images can build without write access to `/Volumes`. BSD and Linux musl
builds keep FerretDB test data out of downloads, and startup retries a
schema check once if SQLite reports a concurrent schema change.
Admin CSV downloads keep session tokens out of links. The Problems
summary shows board repair progress and lets admins resolve duplicate
card numbers one card at a time.

[All changes so far](CHANGELOG-big.md#upcoming-wekan--release)

# v13.69 2026-12-17 WeKan ® release

The recovered v13.66 **RISC-V Snaps** for WeKan and Ondra
passed startup checks. Both served the sign-in page with bundled FerretDB.
Snap startup now repairs older OAuth and Sandstorm indexes that could
still cause repeated restarts after upgrading to v13.68.

[All changes in v13.69](CHANGELOG-big.md#v1369-2026-12-17-wekan--release)

# v13.68 2026-12-17 WeKan ® release

A typo in a card member or assignee ID sent through the
REST API no longer locks the caller out of WeKan.
The recovered v13.66 **FreeBSD ARM64** ZIP and single-file
executable passed startup checks. Both served the sign-in page with
bundled FerretDB. **Release All Missing** now checks the tagged Node.js
version to detect skipped FreeBSD ARM64 builds.

[All changes in v13.68](CHANGELOG-big.md#v1368-2026-12-17-wekan--release)

# v13.67 2026-12-17 WeKan ® release

The recovered v13.65 **FreeBSD ARM64** packages and
**RISC-V Snaps** passed startup checks. All four served the sign-in
page with bundled FerretDB. The **Snap** now repairs older FerretDB
account indexes that caused WeKan to restart repeatedly after an update.

[All changes in v13.67](CHANGELOG-big.md#v1367-2026-12-17-wekan--release)

# v13.66 2026-12-17 WeKan ® release

The recovered v13.64 **FreeBSD ARM64** ZIP and single-file
executable passed startup checks. Both served the sign-in page with
bundled FerretDB. **Release All Missing** now detects the skipped
v13.65 FreeBSD ARM64 packages. Snap startup now includes the running
database when comparing MongoDB and FerretDB after migration.

[All changes in v13.66](CHANGELOG-big.md#v1366-2026-12-17-wekan--release)

# v13.65 2026-12-17 WeKan ® release

The v13.63 **FreeBSD ARM64** packages and v13.63 and v13.64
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

[All changes in v13.65](CHANGELOG-big.md#v1365-2026-12-17-wekan--release)
