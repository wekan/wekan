The upcoming WeKan release and the 5 newest, in short. Everything
each one changed and the project status are in
[CHANGELOG-big.md](CHANGELOG-big.md), and older releases in [old-CHANGELOG](old-CHANGELOG/).

Written by `node releases/changelog-short.mjs` from CHANGELOG-big.md:
make changes there.

# Upcoming WeKan ® release

Invited users stay signed in after setting their first password.
If an invitation link has expired, WeKan shows the link error instead of
telling the user that their account does not exist. A **minimatch security
update** limits CPU use when compiling patterns. Release builds also fix
desktop and Android packaging and reduce the size of Sandstorm AOT grains.

[All changes so far](CHANGELOG-big.md#upcoming-wekan--release)

# v14.16 2026-12-29 WeKan ® release

WeKan checks whole-list edits, deletions and restores against
the same access policy in Meteor. Archived and deleted boards refuse these
changes. WeLite and WeNe can now generate card settings from the same
field definitions as WeKan. A stale comment form no longer causes
WeKan to disable the account after a card moves to another board.

[All changes in v14.16](CHANGELOG-big.md#v1416-2026-12-29-wekan--release)

# v14.15 2026-12-29 WeKan ® release

WeKan launchers keep configured URLs out of startup logs.
Bun still shows the local address when it generates one.

[All changes in v14.15](CHANGELOG-big.md#v1415-2026-12-29-wekan--release)

# v14.14 2026-12-29 WeKan ® release

WeKan Desktop brings server controls and logs to a native
window on supported standalone platforms. Bun bundles start with local
SQLite by default. Board members can export attachments with an API token.

[All changes in v14.14](CHANGELOG-big.md#v1414-2026-12-29-wekan--release)

# v14.13 2026-12-29 WeKan ® release

WeKan checks empty notification queues less often, reducing
database work on idle servers. New outgoing mail wakes the local worker.

[All changes in v14.13](CHANGELOG-big.md#v1413-2026-12-29-wekan--release)

# v14.12 2026-12-29 WeKan ® release

Two **security fixes** protect private automation settings
and enforce list permissions when closing or reopening issues. Release
builds improve macOS signing, Sandstorm startup checks and the wait for
riscv64 Snaps. The **Veps** translation now covers account deletion,
imports and bookmarks. **Swedish and Occitan** now use the correct
administrator label on boards and in impersonation reports. Maintainers can
sign macOS packages locally without waiting for a hosted runner.

[All changes in v14.12](CHANGELOG-big.md#v1412-2026-12-29-wekan--release)
