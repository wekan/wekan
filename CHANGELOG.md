The upcoming WeKan release and the 5 newest, in short. Everything
each one changed and the project status are in
[CHANGELOG-big.md](CHANGELOG-big.md), and older releases in [old-CHANGELOG](old-CHANGELOG/).

Written by `node releases/changelog-short.mjs` from CHANGELOG-big.md:
make changes there.

# Upcoming WeKan ® release

WeKan JSON imports keep each list attached to its original
swimlane. The **List Watch** icon now renders correctly on desktop and mobile.
Dependency badge colors and icons are restricted to safe allowlisted values,
with rejected presentation values recorded in Admin Panel / Problems.
**FerretDB**'s causal readConcern fix has regression coverage for the driver's
`afterClusterTime` timestamp across all four write commands.

[All changes so far](CHANGELOG-big.md#upcoming-wekan--release)

# v13.76 2026-12-21 WeKan ® release

**Bun AOT** is available as a separate experimental build, with
local builds and optional GitHub release assets gated by a startup check.
Pending invitations are also protected from reissue by an unauthorized inviter.
OIDC and OAuth login writes now remain compatible with FerretDB deployments
that include a `readConcern` option. Jira imports and List Sync now respect
board-local fields and literal project names, while release checks reject
bundled FerretDB instance state.

[All changes in v13.76](CHANGELOG-big.md#v1376-2026-12-21-wekan--release)

# v13.75 2026-12-20 WeKan ® release

**REST API** board background uploads now activate validated
images reliably. **Card Settings** checkboxes change immediately, including on
slower connections.

[All changes in v13.75](CHANGELOG-big.md#v1375-2026-12-20-wekan--release)

# v13.74 2026-12-20 WeKan ® release

**Jira** issue views in XML, RSS, CSV and HTML formats can be
imported and exported. Jira imports report batch results and missing pages;
CSV labels retain hyphens without mistaking their suffixes for colors. An
admin-only PostgreSQL importer now creates boards from supported Jira Data
Center snapshots, with warnings for restricted or unsupported data.
**Nextcloud Assistant** can use WeKan with the signed-in user's permissions.

[All changes in v13.74](CHANGELOG-big.md#v1374-2026-12-20-wekan--release)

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
