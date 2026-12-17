The upcoming WeKan release and the 5 newest, in short. Everything
each one changed and the project status are in
[CHANGELOG-big.md](CHANGELOG-big.md), and older releases in [old-CHANGELOG](old-CHANGELOG/).

Written by `node releases/changelog-short.mjs` from CHANGELOG-big.md:
make changes there.

# Upcoming WeKan ® release

Release recovery now handles generic ARMv7 separately from
ARMHF. Sixteen more v13.67 ZIPs and two 32-bit Linux AppImages are ready
for testing. The recovered macOS Bun ZIPs and standalone executables
passed browser and connection tests on Apple Silicon and under Rosetta.
Twelve recovered Snaps passed file checks and await Linux startup tests.
Jira and OpenProject exports and OpenProject Sync skip ambiguous options.
Jira imports keep privacy, archive and deletion records. Project pickers
retain their type through import and export.
Board Sync can now put Redmine bugs and features in separate lists.
Jira Cloud code blocks keep their wrapping and line-number settings.
Release inventories now include packages shared with development tools.
Release All Missing can rebuild absent inventories from v13.31 onward.

[All changes so far](CHANGELOG-big.md#upcoming-wekan--release)

# v13.71 2026-12-17 WeKan ® release

Jira JSON import and export now preserve cleared URL fields
so an empty address stays distinct from a field missing from the issue.
Maintainers can compare recovered packages and checksum files with the
published GitHub release before deciding which files still need uploading.
**Sandstorm** repairs legacy account indexes that could leave a restored
grain stuck on “WeKan is starting”.

[All changes in v13.71](CHANGELOG-big.md#v1371-2026-12-17-wekan--release)

# v13.70 2026-12-17 WeKan ® release

**Taiga** and **Microsoft Lists** imports suggest status
mappings. Lists exports skip ambiguous columns. The first Sync applies
remote renames to existing cards. **OpenProject** supports comment export
and write-back for scalar and linked fields.
Intel Mac ZIPs include MongoDB Database Tools. Mac disk images can build
without writing to `/Volumes`. BSD and Linux musl downloads exclude
FerretDB test data. Startup batches list history checks and retries
SQLite schema checks after concurrent changes.
Admin CSV links omit session tokens. The Problems summary shows repair
progress and lets admins resolve duplicate card numbers individually.
Caddy templates retry connections during brief restarts.

[All changes in v13.70](CHANGELOG-big.md#v1370-2026-12-17-wekan--release)

# v13.69 2026-12-17 WeKan ® release

The recovered v13.66 **RISC-V Snaps** for WeKan and Ondra
passed startup checks. Both served the sign-in page with bundled FerretDB.
Snap startup now repairs older OAuth and Sandstorm indexes that could
still cause repeated restarts after upgrading to v13.68.

[All changes in v13.69](CHANGELOG-big.md#v1369-2026-12-17-wekan--release)

# v13.68 2026-12-17 WeKan ® release

A typo in a card member or assignee ID sent through the
REST API no longer locks the caller out of WeKan.
The recovered v13.66 **FreeBSD ARM64** ZIP and single-file
executable passed startup checks. Both served the sign-in page with
bundled FerretDB. **Release All Missing** now checks the tagged Node.js
version to detect skipped FreeBSD ARM64 builds.

[All changes in v13.68](CHANGELOG-big.md#v1368-2026-12-17-wekan--release)

# v13.67 2026-12-17 WeKan ® release

The recovered v13.65 **FreeBSD ARM64** packages and
**RISC-V Snaps** passed startup checks. All four served the sign-in
page with bundled FerretDB. The **Snap** now repairs older FerretDB
account indexes that caused WeKan to restart repeatedly after an update.

[All changes in v13.67](CHANGELOG-big.md#v1367-2026-12-17-wekan--release)
