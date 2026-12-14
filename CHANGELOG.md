The upcoming WeKan release and the 5 newest, in short. Everything
each one changed and the project status are in
[CHANGELOG-big.md](CHANGELOG-big.md), and older releases in [old-CHANGELOG](old-CHANGELOG/).

Written by `node releases/changelog-short.mjs` from CHANGELOG-big.md:
make changes there.

# Upcoming WeKan ® release

The Jira Cloud description check verifies block link cards
inside expandable sections while checking that existing media and managed
links survive the same edit. The v13.55 hosted builds also confirmed the
AppImage and LoongArch build fixes. WeKan ZIP imports now recover uniquely
named attachments from older exports. Jira imports reconnect attachments
whose names use different Unicode forms, and Board Sync supports Tasks.org
CalDAV collections. OpenProject imports preserve work package cost totals
and meeting agenda records. Node and Bun release bundles receive the
MongoDB driver, WebSocket driver, and CSS parser security updates.

[All changes so far](CHANGELOG-big.md#upcoming-wekan--release)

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

# v13.54 2026-12-12 WeKan ® release

Import and sync YouTrack projects, Zenkit collections and
Focalboard boards directly through their APIs. Jira Cloud description edits
preserve embedded links, and OpenProject Sync preserves more source fields and
concurrent edits. Platform release jobs report missing artifacts and retry
bundle downloads. Continuous backup tests handle watcher startup failures.

[All changes in v13.54](CHANGELOG-big.md#v1354-2026-12-12-wekan--release)

# v13.53 2026-12-12 WeKan ® release

Card values and List Sync conflict previews distinguish
OpenProject choices with the same display name, including same-name reviewers.
Sync still resolves each choice by its stored ID. Windows bundle staging
uses Python to extract Caddy. ARMHF AppImage packing uses a native ARM64
packer, and the Android ARMv7 build uses QEMU to start Termux.
Keycloak group sync works on repeat sign-ins.

[All changes in v13.53](CHANGELOG-big.md#v1353-2026-12-12-wekan--release)

# v13.52 2026-12-11 WeKan ® release

SAML login redemption is bound to the initiating browser, and
comment reactions follow per-list permissions. API documentation builds
handle nested Jira schemas. Jira imports preserve workflow metadata and
use supplied audit, Data Lake and board configuration records to reconstruct
sprint history. Basecamp import and List Sync carry more card and to-do data,
while OpenProject transfers preserve more planning and custom field data.
Telegram and Discord ZIP uploads work, checklist add controls are visible on
dark cards, and admins can opt in to card assignments through write-scoped
personal API tokens. Windows launcher and release recovery checks were also
updated.

[All changes in v13.52](CHANGELOG-big.md#v1352-2026-12-11-wekan--release)
