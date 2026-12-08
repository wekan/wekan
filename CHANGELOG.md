The upcoming WeKan release and the 5 newest, in short. Everything
each one changed and the project status are in
[CHANGELOG-big.md](CHANGELOG-big.md), and older releases in [old-CHANGELOG](old-CHANGELOG/).

Written by `node releases/changelog-short.mjs` from CHANGELOG-big.md:
make changes there.

# Upcoming WeKan ® release

**Jira Data Center** description edits preserve quote markers
in code, nested single-line quotes, and color blocks around panels and
quotes. **Jira Cloud** table cells retain lists and literal code. Two-way
**Jira List Sync** covers Environment, issue type, assignee and reporter.
**OpenProject** List Sync saves mapped text fields when durable
Sync is enabled and preserves confirmed resource allocation in transfers.
OpenProject phase and people assignments are preserved in JSON transfers
and can be synced both ways.
**Basecamp** projects can now supply cards and to-dos to a WeKan list.
**Nextcloud Deck**, **Kanboard** and **Teamwork** can be imported and synced
from their APIs. Kanboard Sync writes back task text, and Teamwork Sync
mirrors subtasks and writes back titles and completion.

[All changes so far](CHANGELOG-big.md#upcoming-wekan--release)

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

# v13.47 2026-12-07 WeKan ® release

WeKan uses **Meteor 3.6.2**. The **tracker compatibility APIs**
can edit cards with WeKan's revision checks in place. The **card REST API**
returns HTTP 403 for protected custom-field edits, and personal API token
labels are present in every catalog. **Checklist text edits** now have a
preview and can be undone through History. **List role restrictions** also
apply to rule-driven card changes and comment edits and deletions.

[All changes in v13.47](CHANGELOG-big.md#v1347-2026-12-07-wekan--release)

# v13.46 2026-12-06 WeKan ® release

The **card dependency REST API** returns clearer validation
errors for invalid requests. This release also updates application and
build dependencies, aligns the **S3 client and upload SDK**, removes a
vulnerable copy of **glob**, and refreshes
the **QNAP installation instructions**.

[All changes in v13.46](CHANGELOG-big.md#v1346-2026-12-06-wekan--release)

# v13.45 2026-12-05 WeKan ® release

Card attachment tiles show previews for **DXF drawings** and
**legacy Word, Excel and PowerPoint files**. Previews follow the board's
attachment settings and the original file's access rules. The release also
updates **DOMPurify** to address a template sanitization advisory.

[All changes in v13.45](CHANGELOG-big.md#v1345-2026-12-05-wekan--release)
