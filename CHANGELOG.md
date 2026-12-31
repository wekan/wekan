The upcoming WeKan release and the 5 newest, in short. Everything
each one changed and the project status are in
[CHANGELOG-big.md](CHANGELOG-big.md), and older releases in [old-CHANGELOG](old-CHANGELOG/).

Written by `node releases/changelog-short.mjs` from CHANGELOG-big.md:
make changes there.

# Upcoming WeKan ® release

**Version Control** history now shows custom field names
and values. The database guide explains the **MongoDB 4.4** minimum
for direct connections since WeKan 14.20. Older servers can supply data
for migration to a newer MongoDB server or to a database through **FerretDB**.

[All changes so far](CHANGELOG-big.md#upcoming-wekan--release)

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

# v14.18 2026-12-30 WeKan ® release

Automatic OpenDocument previews now stop before oversized
text can exhaust server memory. Windows desktop packaging uses 7-Zip,
and the security downloader can retrieve colored logs during a release.

[All changes in v14.18](CHANGELOG-big.md#v1418-2026-12-30-wekan--release)

# v14.17 2026-12-30 WeKan ® release

Invited users stay signed in after setting their first password.
If an invitation link has expired, WeKan shows the link error instead of
telling the user that their account does not exist. A **minimatch security
update** limits CPU use when compiling patterns. Release builds also fix
desktop and Android packaging and reduce the size of Sandstorm AOT grains.

[All changes in v14.17](CHANGELOG-big.md#v1417-2026-12-30-wekan--release)

# v14.16 2026-12-29 WeKan ® release

WeKan checks whole-list edits, deletions and restores against
the same access policy in Meteor. Archived and deleted boards refuse these
changes. WeLite and WeNe can now generate card settings from the same
field definitions as WeKan. A stale comment form no longer causes
WeKan to disable the account after a card moves to another board.

[All changes in v14.16](CHANGELOG-big.md#v1416-2026-12-29-wekan--release)
