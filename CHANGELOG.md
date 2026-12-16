The upcoming WeKan release and the 5 newest, in short. Everything
each one changed and the project status are in
[CHANGELOG-big.md](CHANGELOG-big.md), and older releases in [old-CHANGELOG](old-CHANGELOG/).

Written by `node releases/changelog-short.mjs` from CHANGELOG-big.md:
make changes there.

# Upcoming WeKan ® release

WeKan checks the destination before saving a **template**.
Domain sharing and automatic organization membership now
require a **verified email address**. The recovered **RISC-V Snaps** for
v13.60 passed startup and desktop registration under strict confinement.

[All changes so far](CHANGELOG-big.md#upcoming-wekan--release)

# v13.62 2026-12-16 WeKan ® release

Assigned-only members can no longer delete or restore
**whole lists**. BSD builds refresh QEMU packages before starting a guest.
The recovered **LoongArch** executables for v13.55 and v13.56
passed startup with default Node.js settings in a full QEMU guest.

[All changes in v13.62](CHANGELOG-big.md#v1362-2026-12-16-wekan--release)

# v13.61 2026-12-16 WeKan ® release

**Boards** have larger list and card titles, more consistent
spacing and a softer default blue. **Keyboard users** can rename boards,
lists and swimlanes from their titles. Collapse controls announce their
state, and menu icons and destructive buttons have stronger contrast.
Regression tests now cover all ten **Planning Poker** choices on linked cards.

[All changes in v13.61](CHANGELOG-big.md#v1361-2026-12-16-wekan--release)

# v13.60 2026-12-16 WeKan ® release

**Card voting** and **Planning Poker** now enforce deadlines and
card assignments. Only members with full-list write access can change a
list’s **Sync source**. Release builds can find a missing platform binary
in an earlier FerretDB release.

[All changes in v13.60](CHANGELOG-big.md#v1360-2026-12-16-wekan--release)

# v13.59 2026-12-15 WeKan ® release

The **Unix bundle launcher** now shuts down WeKan and its
bundled FerretDB when it receives a stop signal. **List permissions** now
apply when moving entire lists and swimlanes in a selection. WeKan also
checks **Cloud Panel customer identities**, **OIDC invitations** and
**Shop order destinations** before granting access.

[All changes in v13.59](CHANGELOG-big.md#v1359-2026-12-15-wekan--release)

# v13.58 2026-12-15 WeKan ® release

**OpenProject** API export and List Sync handle people
assignments on servers installed under a URL prefix. Export resolves
assignees and responsible users from the destination catalog, and List
Sync checks that the edit form and saved work package confirm the change.
Export also preserves workspace label IDs when labels share a name.
The database guide and Compose cover Amazon DocumentDB and Azure Cosmos DB.
Security reports can recover cancelled build logs from GitHub Actions archives.

[All changes in v13.58](CHANGELOG-big.md#v1358-2026-12-15-wekan--release)
