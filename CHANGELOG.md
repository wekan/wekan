The upcoming WeKan release and the 5 newest, in short. Everything
each one changed and the project status are in
[CHANGELOG-big.md](CHANGELOG-big.md), and older releases in [old-CHANGELOG](old-CHANGELOG/).

Written by `node releases/changelog-short.mjs` from CHANGELOG-big.md:
make changes there.

# Upcoming WeKan ® release

**Card voting** and **Planning Poker** now enforce deadlines and
card assignments. Only members with full-list write access can change a
list’s **Sync source**. Release builds can find a missing platform binary
in an earlier FerretDB release.

[All changes so far](CHANGELOG-big.md#upcoming-wekan--release)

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

# v13.57 2026-12-14 WeKan ® release

The Jira Cloud description check verifies block link cards
inside expandable sections while checking that existing media and managed
links survive the same edit. The v13.55 hosted builds also confirmed the
AppImage and LoongArch build fixes. WeKan ZIP imports now recover uniquely
named attachments from older exports. Jira imports reconnect attachments
whose names use different Unicode forms, and Board Sync supports Tasks.org
CalDAV collections. OpenProject imports preserve work package cost totals
and meeting agenda records. Node and Bun release bundles receive the
MongoDB driver, WebSocket driver, and CSS parser security updates.

[All changes in v13.57](CHANGELOG-big.md#v1357-2026-12-14-wekan--release)

# v13.56 2026-12-13 WeKan ® release

**Bun** release bundles take less space to download and install.
The release checks exercise browser loading and board operations after trimming.

[All changes in v13.56](CHANGELOG-big.md#v1356-2026-12-13-wekan--release)

# v13.55 2026-12-13 WeKan ® release

This release upgrades to Meteor 3.6.3 and updates browser push
notifications, Google Cloud backup storage, and build and test dependencies.
Web Push 4 keeps Kerberos proxy authentication optional. Blockly stays at
13.4.0 until the new labels are translated. The server stays on PDFKit 0.20.2
for Meteor compatibility.
AppImage release jobs can select architectures again, and LoongArch repacks
run npm without the V8 JIT under QEMU and build native addons with verified
Node.js headers.

[All changes in v13.55](CHANGELOG-big.md#v1355-2026-12-13-wekan--release)
