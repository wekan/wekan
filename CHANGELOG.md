The upcoming WeKan release and the 5 newest, in short. Everything
each one changed and the project status are in
[CHANGELOG-big.md](CHANGELOG-big.md), and older releases in [old-CHANGELOG](old-CHANGELOG/).

Written by `node releases/changelog-short.mjs` from CHANGELOG-big.md:
make changes there.

# Upcoming WeKan ® release

Choose individual **Planka** boards to retry an attachment
import. WeKan now extracts **PDF** search text in a separate process with
its own memory and time limits.

[All changes so far](CHANGELOG-big.md#upcoming-wekan--release)

# v13.84 2026-12-24 WeKan ® release

**Snap** upgrades can start **FerretDB** when older account
indexes have lost their sparse setting. Failed starts preserve both SQLite
backup generations until the bundled database answers a ping.

[All changes in v13.84](CHANGELOG-big.md#v1384-2026-12-24-wekan--release)

# v13.83 2026-12-23 WeKan ® release

Select several projects at once from **Nextcloud Deck**,
**Vikunja**, **Focalboard**, **Taiga**, **Fizzy** and **Plane**. Repeating
a connected import can recover missing cards and files while preserving local
edits. **Redmine** and **OpenProject** keep journal IDs to prevent duplicate
comments during Sync.

[All changes in v13.83](CHANGELOG-big.md#v1383-2026-12-23-wekan--release)

# v13.82 2026-12-23 WeKan ® release

**Planka** imports retry interrupted downloads, copy project
backgrounds
and fill gaps on repeat imports. Import several **Kanboard** projects,
pause and resume large downloads, retry missing files and sync task metadata.
**Overview** shows list counts and recent activity.
**Bigboard** lets members choose and fold boards and shows separate rows
for multiple swimlanes.

[All changes in v13.82](CHANGELOG-big.md#v1382-2026-12-23-wekan--release)

# v13.81 2026-12-23 WeKan ® release

Select multiple **Planka** boards to import in one session. Import
and Sync wait for rate limits to reset. A blocked Planka import now leaves the
WeKan account active. The error points administrators to the setting for trusted
private hosts.

[All changes in v13.81](CHANGELOG-big.md#v1381-2026-12-23-wekan--release)

# v13.80 2026-12-23 WeKan ® release

WeKan now uses **domutils 4.1.2** throughout its HTML and email
parsers. Searches through deeply nested documents no longer take quadratic time.
Release builds recover missing 32-bit binaries and delayed Mac disk image
detaches, and leave time to report queued Launchpad builds.

[All changes in v13.80](CHANGELOG-big.md#v1380-2026-12-23-wekan--release)
