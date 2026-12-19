The upcoming WeKan release and the 5 newest, in short. Everything
each one changed and the project status are in
[CHANGELOG-big.md](CHANGELOG-big.md), and older releases in [old-CHANGELOG](old-CHANGELOG/).

Written by `node releases/changelog-short.mjs` from CHANGELOG-big.md:
make changes there.

# Upcoming WeKan ® release

**Jira** issue views in XML, RSS, CSV and HTML formats can be
imported and exported. Jira imports report batch results and missing pages;
CSV labels retain hyphens without mistaking their suffixes for colors. An
admin-only PostgreSQL importer now creates boards from supported Jira Data
Center snapshots, with warnings for restricted or unsupported data.
**Nextcloud Assistant** can use WeKan with the signed-in user's permissions.

[All changes so far](CHANGELOG-big.md#upcoming-wekan--release)

# v13.73 2026-12-19 WeKan ® release

**OpenProject** live checks cover List Sync in Chromium and can
require a custom-field array with typed values before reporting success. macOS
editor sandboxes can use **Docker Desktop**, with an opt-out and documented
security trade-offs. A shared editor entry point exposes the contributor rules.
Documentation now reflects Undo / Redo, custom board roles and the current
compliance and release-recovery information.

[All changes in v13.73](CHANGELOG-big.md#v1373-2026-12-19-wekan--release)

# v13.72 2026-12-17 WeKan ® release

The s390x launcher starts under QEMU. Sixteen v13.67 ZIPs,
sixteen single-file executables and two AppImages await testing.
Bun passed connection tests on Linux ARM64 with glibc and musl and
browser tests on FreeBSD ARM64, Linux x64 and both Mac architectures.
Twelve Snaps passed file checks.
Jira and OpenProject skip ambiguous options. Jira imports preserve privacy,
archive and deletion records and project picker types. Cloud checks cover
formatted edits. Redmine priority moves preserve notes and links.
Release inventories include shared dependencies and can be rebuilt from
v13.31 onward. ARM64 builds can use verified Node.js archives when Docker
tags lag. Advisory reports recover missing repository names.
Build reports identify skipped jobs.

[All changes in v13.72](CHANGELOG-big.md#v1372-2026-12-17-wekan--release)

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
