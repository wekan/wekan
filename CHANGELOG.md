The upcoming WeKan release and the 5 newest, in short. Everything
each one changed and the project status are in
[CHANGELOG-big.md](CHANGELOG-big.md), and older releases in [old-CHANGELOG](old-CHANGELOG/).

Written by `node releases/changelog-short.mjs` from CHANGELOG-big.md:
make changes there.

# Upcoming WeKan ® release

Existing-file sanitization now fails closed if dangerous stored
XML/SVG cannot be safely processed. Export backpressure cleanup now handles
compression streams across board, admin CSV, and external exports. Regression
coverage also exercises uploaded SVG versions and rejection of unsigned SAML
responses.

[All changes so far](CHANGELOG-big.md#upcoming-wekan--release)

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
