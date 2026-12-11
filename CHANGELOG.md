The upcoming WeKan release and the 5 newest, in short. Everything
each one changed and the project status are in
[CHANGELOG-big.md](CHANGELOG-big.md), and older releases in [old-CHANGELOG](old-CHANGELOG/).

Written by `node releases/changelog-short.mjs` from CHANGELOG-big.md:
make changes there.

# Upcoming WeKan ® release

Jira imports keep workflow status descriptions and category names
for the board sidebar and whole-board JSON export. Sprint imports also recover
commitments from changelogs when Jira omits the current Sprint field, and
fill missing actual dates from supplied Jira Data Center audit events. Jira
Cloud JSON imports can use supplied Data Lake dates, membership, status, and
estimate history to reconstruct partial sprint snapshots. A supplied board
column configuration can determine completion at the matching boundary.

[All changes so far](CHANGELOG-big.md#upcoming-wekan--release)

# v13.52 2026-12-11 WeKan ® release

Basecamp import and List Sync now carry more card and to-do
data, including attachments, comments and checklist items. List Sync can
write back supported Basecamp edits and lets board administrators resolve
field conflicts from card and swimlane previews. OpenProject transfers
preserve more planning and custom field data, and Jira description
write-back preserves more table formatting and link metadata. Telegram and
Discord ZIP imports work with uploaded archives, and checklist add controls
are visible on dark cards. Admins can opt in to card assignments through
write-scoped personal API tokens. Windows launcher downloads, release recovery
and GitHub Actions build cancellation were also improved.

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

# v13.49 2026-12-08 WeKan ® release

The vendored **ExcelJS** package uses a patched unzipper release
in standalone installations.

[All changes in v13.49](CHANGELOG-big.md#v1349-2026-12-08-wekan--release)

# v13.48 2026-12-08 WeKan ® release

**Global search** keeps active sessions long enough to finish
searches and navigate their results. Code in a selected **Modern Dark** card
title stays readable. **Jira Data Center** sync preserves single-line code,
noformat macros and local anchor links when writing back a description edit.
**Notion** can resume larger bulk imports and import pages with up to 10 MiB
of Markdown. **Desktop list headers** fit the title and controls on one row.

[All changes in v13.48](CHANGELOG-big.md#v1348-2026-12-08-wekan--release)
