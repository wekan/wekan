The upcoming WeKan release and the 5 newest, in short. Everything
each one changed and the project status are in
[CHANGELOG-big.md](CHANGELOG-big.md), and older releases in [old-CHANGELOG](old-CHANGELOG/).

Written by `node releases/changelog-short.mjs` from CHANGELOG-big.md:
make changes there.

# Upcoming WeKan ® release

This release upgrades to Meteor 3.6.3 and updates browser push
notifications, Google Cloud backup storage, and build and test dependencies.
Web Push 4 keeps Kerberos proxy authentication optional. Blockly stays at
13.4.0 until the new labels are translated. The server stays on PDFKit 0.20.2
for Meteor compatibility.
AppImage release jobs can select architectures again, and LoongArch repacks
run npm without the V8 JIT under QEMU and build native addons with verified
Node.js headers.

[All changes so far](CHANGELOG-big.md#upcoming-wekan--release)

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

# v13.51 2026-12-10 WeKan ® release

WeKan release bundles use **Node.js 26.15.0** with
**npm 12.2.3** for dependency installs and **Meteor 3.6.2** for compilation.
The **standalone launcher** configures databases, HTTPS and startup
services, and updates WeKan, FerretDB and Caddy. Both Mac architectures
ship as drag-install **DMGs**.
The MongoDB snap uses **MongoDB 7.0.50**. **FerretDB v1** adds
Turso Database, DuckDB, remote libSQL and a SQL-table
backend for SAP HANA Express, with SQLite still the default in the unified
Compose file. The **MongoDB migration tools** validate DNS SRV targets with
an updated driver, and security reports show cancelled jobs. **Jira** and
**OpenProject** sync release dates and status in both directions, and
**OneNote**, **Teams** and **Google Keep** can sync into WeKan lists.

[All changes in v13.51](CHANGELOG-big.md#v1351-2026-12-10-wekan--release)

# v13.50 2026-12-08 WeKan ® release

**Jira Data Center** preserves description quote markers, and
**Jira Cloud** retains lists and code in table cells. **Jira List Sync** covers
Environment, issue type, assignee and reporter. **OpenProject** preserves
mapped text in durable List Sync, confirmed resource allocation in transfers,
and phase and people assignments in JSON transfers and two-way Sync.
**Basecamp** projects can supply cards and to-dos to a WeKan list.
**Nextcloud Deck**, **Kanboard** and **Teamwork** can be imported and synced
from their APIs. Kanboard Sync writes back task text, and Teamwork Sync mirrors
subtasks and writes back titles and completion. **PDF previews** in Chrome
show the selected attachment when navigating or reopening the viewer.

[All changes in v13.50](CHANGELOG-big.md#v1350-2026-12-08-wekan--release)
