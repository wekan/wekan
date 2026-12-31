The upcoming WeKan release and the 5 newest, in short. Everything
each one changed and the project status are in
[CHANGELOG-big.md](CHANGELOG-big.md), and older releases in [old-CHANGELOG](old-CHANGELOG/).

Written by `node releases/changelog-short.mjs` from CHANGELOG-big.md:
make changes there.

# Upcoming WeKan ® release

WeKan checks current permissions for comments, attachments,
automation and history. Board admins can remove members again.
**RSS and Atom** feeds can create cards, download podcast
episodes and notify you of new ones. Export lists as RSS. Imported boards
appear in the workspace you choose while the import runs.
Cross-board list and swimlane moves, storage moves, scheduled rules,
**GitHub imports** and **Admin Panel → Problems** checks
and repairs can continue after a WeKan update.
WeKan skips completed repositories and fills gaps in the current board.
If you use a token, you can save it encrypted for the duration of the job.

[All changes so far](CHANGELOG-big.md#upcoming-wekan--release)

# v14.23 2026-12-31 WeKan ® release

Edit **Apple Freeform and Confluence Whiteboard PDFs**
on WeKan cards. Import **Hacker News** discussions with nested replies.
Bring **Confluence Cloud** database entries into WeKan as cards.
Import spaces, sync page text and
export cards as new pages. Choose a product once, then select the
import method.
You can paste a Jira Cloud board link and use one sign-in for projects
and attachments. The new **Hierarchy** view shows epics, tasks and
subtasks in an expandable tree.

[All changes in v14.23](CHANGELOG-big.md#v1423-2026-12-31-wekan--release)

# v14.22 2026-12-31 WeKan ® release

Choose a **workspace** for a batch of boards. Import selected
**GitHub repositories** together and run the import again to add missing
items while keeping local edits.

[All changes in v14.22](CHANGELOG-big.md#v1422-2026-12-31-wekan--release)

# v14.21 2026-12-31 WeKan ® release

**Version Control** history now shows custom field names
and values. The database guide explains the **MongoDB 4.4** minimum
for direct connections since WeKan 14.20. Older servers can supply data
for migration to a newer MongoDB server or to a database through **FerretDB**.

[All changes in v14.21](CHANGELOG-big.md#v1421-2026-12-31-wekan--release)

# v14.20 2026-12-31 WeKan ® release

**Meteor 3.6.5-beta.0** keeps server code out of browser
bundles and limits memory use when decompressing WebSocket messages.
Changing a password now revokes outstanding account recovery, enrollment
and email verification links. **Snap and Sandstorm** installations already
using FerretDB need no new migration. If you use an external MongoDB server,
check that both the application and oplog servers run **MongoDB 4.4 or newer**
before upgrading.

[All changes in v14.20](CHANGELOG-big.md#v1420-2026-12-31-wekan--release)

# v14.19 2026-12-31 WeKan ® release

Linked card assignments now return the saved members and
assignees. Repeated ownership transfers select the active administrator,
and old invitations cannot restore a former owner's membership.
Windows builds skip macOS application links, and queued RISC-V snaps
get a second wait on a fresh runner.

[All changes in v14.19](CHANGELOG-big.md#v1419-2026-12-31-wekan--release)
