The upcoming WeKan release and the 5 newest, in short. Everything
each one changed and the project status are in
[CHANGELOG-big.md](CHANGELOG-big.md), and older releases in [old-CHANGELOG](old-CHANGELOG/).

Written by `node releases/changelog-short.mjs` from CHANGELOG-big.md:
make changes there.

# Upcoming WeKan ® release

**Planka** imports retry interrupted downloads, copy project
backgrounds
and fill gaps on repeat imports. Import several **Kanboard** projects,
pause and resume large downloads, retry missing files and sync task metadata.
**Overview** shows list counts and recent activity.
**Bigboard** lets members choose and fold boards and shows separate rows
for multiple swimlanes.

[All changes so far](CHANGELOG-big.md#upcoming-wekan--release)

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

# v13.79 2026-12-22 WeKan ® release

Existing-file sanitization now fails closed if dangerous stored
XML/SVG cannot be safely processed. Export backpressure cleanup now handles
compression streams across board, admin CSV, and external exports. Regression
coverage also exercises uploaded SVG versions and rejection of unsigned SAML
responses.

[All changes in v13.79](CHANGELOG-big.md#v1379-2026-12-22-wekan--release)

# v13.78 2026-12-21 WeKan ® release

Native ZIP imports can now place checklists and their items
beside an existing checklist without creating extra cards or lists. Destination
validation and permissions protect the selected card. The Jira project sidebar
no longer repeats its roles.

[All changes in v13.78](CHANGELOG-big.md#v1378-2026-12-21-wekan--release)

# v13.77 2026-12-21 WeKan ® release

WeKan JSON imports keep each list attached to its original
swimlane. The **List Watch** icon now renders correctly on desktop and mobile.
Dependency badge colors and icons are restricted to safe allowlisted values,
with rejected presentation values recorded in Admin Panel / Problems.
**FerretDB**'s causal readConcern fix has regression coverage for the driver's
`afterClusterTime` timestamp across all four write commands.

[All changes in v13.77](CHANGELOG-big.md#v1377-2026-12-21-wekan--release)
