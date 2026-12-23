# Status

<details>
<summary>More status info</summary>

https://wekan.fi/status/

What is not done yet, and why, is in [TODO.md](TODO.md).

</details>

<details>
<summary>Newest WeKan at these platforms</summary>

- [Install](https://wekan.fi/install/)
- [Upgrade WeKan](https://wekan.fi/upgrade/)
- [Docs](https://wekan.fi/docs/)
- [Mac ChangeLog](https://github.com/wekan/wekan/wiki/Mac)
- Older releases: [2026-12](old-CHANGELOG/2026/12.md),
  [2026-12 part 2](old-CHANGELOG/2026/12-part2.md),
  [2026-11](old-CHANGELOG/2026/11.md), [2026-10](old-CHANGELOG/2026/10.md),
  [2026-10 part 2](old-CHANGELOG/2026/10-part2.md),
  [2026-10 part 3](old-CHANGELOG/2026/10-part3.md),
  [2026-10 part 4](old-CHANGELOG/2026/10-part4.md),
  [2026-10 part 5](old-CHANGELOG/2026/10-part5.md),
  [2026-10 part 6](old-CHANGELOG/2026/10-part6.md),
  [2026-10 part 7](old-CHANGELOG/2026/10-part7.md),
  [2026-10 part 8](old-CHANGELOG/2026/10-part8.md),
  [2026-09](old-CHANGELOG/2026/09.md),
  [2026-09 part 2](old-CHANGELOG/2026/09-part2.md),
  [2026-09 part 3](old-CHANGELOG/2026/09-part3.md),
  [2026-09 part 4](old-CHANGELOG/2026/09-part4.md),
  [2026-09 part 5](old-CHANGELOG/2026/09-part5.md),
  [2026-09 part 6](old-CHANGELOG/2026/09-part6.md),
  [2026-08](old-CHANGELOG/2026/08.md),
  [2026-08 part 2](old-CHANGELOG/2026/08-part2.md),
  [2026-08 part 3](old-CHANGELOG/2026/08-part3.md),
  [2026-08 part 4](old-CHANGELOG/2026/08-part4.md),
  [2026-07](old-CHANGELOG/2026/07.md),
  [2026-07 part 2](old-CHANGELOG/2026/07-part2.md),
  [2026-06](old-CHANGELOG/2026/06.md), [2026-05](old-CHANGELOG/2026/05.md),
  [2026-04](old-CHANGELOG/2026/04.md), [2026-03](old-CHANGELOG/2026/03.md),
  [2026-02](old-CHANGELOG/2026/02.md), [2026-01](old-CHANGELOG/2026/01.md),
  [2025](old-CHANGELOG/2025.md), [2024](old-CHANGELOG/2024.md),
  [2023](old-CHANGELOG/2023.md), [2022](old-CHANGELOG/2022.md),
  [2021](old-CHANGELOG/2021.md), [2020](old-CHANGELOG/2020.md),
  [2019](old-CHANGELOG/2019.md), [2018](old-CHANGELOG/2018.md),
  [2017](old-CHANGELOG/2017.md), [2016](old-CHANGELOG/2016.md),
  [2015](old-CHANGELOG/2015.md)

</details>

<details>
<summary>Databases</summary>

Which databases WeKan supports
([docs/Databases/Supported.md](docs/Databases/Supported.md)):

- FerretDB v1 with SQLite: the default on every platform - bundle, Docker, Snap
  and Kubernetes.
- FerretDB v1 with PostgreSQL: works. With MySQL or MariaDB: experimental. With
  SAP HANA: experimental, amd64 only.
- FerretDB 2 with PostgreSQL/DocumentDB: not tested.
- MongoDB 6, 7, 8 and 9: the query conformance catalogue answers the same on
  6.0.28, 7.0.43, 8.0.32 and 9.0.2. WeKan's Mocha tests and dev server run on
  Meteor's bundled MongoDB 8.0.29, and docker-compose-mongodb-v7.yml runs WeKan
  on MongoDB 7.
- MongoDB refuses to start on Linux kernels 6.19 to 7.0.13 (Ubuntu 26.04
  included) until MongoDB 8.0.35 or 9.0.4 or kernel 7.0.14; FerretDB is not
  affected.
- MongoDB 3.x to 5.x: not tested with current WeKan; only to dump an old
  database and restore it into a supported one.

</details>

<details>
<summary>Version</summary>

- Version numbers v11.33, v11.54, v11.57, v11.59 and v11.61 do not exist: a bug
  in `releases/release-all.sh` measured the version step from the two newest
  CHANGELOG headings instead of always advancing by one, so once a prepared-
  but-never-published release had its heading removed rather than renamed back
  to `# Upcoming WeKan ® release`, the resulting gap was read as the new normal
  cadence and re-applied on every later release, repeatedly skipping a number.
  Fixed to a fixed +1 step; nothing was lost, these numbers were simply never
  used.
- WeKan 8.75 and newer uses Meteor 3.5
- WeKan 8.43 upgraded to Meteor 3.x, huge thanks to harryadel:
  - https://harryadel.com/dev-diary-24/
  - https://harryadel.com/dev-diary-25/
  - https://harryadel.com/dev-diary-26/
- WeKan 8.00-8.24 used Colorful Unicode Emoji Icons, versions before and after
  use mostly Font Awesome 4.7 icons.
- WeKan 8.00-8.06 had wrong raw database directory setting
  /var/snap/wekan/common/wekan and some cards were not visible, it was fixed at
  WeKan 8.07 where database directory is back to /var/snap/wekan/common and all
  cards are visible.

</details>

# Upcoming WeKan ® release

**In short:** WeKan now uses **domutils 4.1.2** throughout its HTML and email
parsers. Searches through deeply nested documents no longer take quadratic time.
Release builds recover missing 32-bit binaries and delayed Mac disk image
detaches, and leave time to report queued Launchpad builds.

This release fixes the following security bug:

<details>
<summary><a href="https://github.com/wekan/wekan/commit/ebbeeb9a4e0b8d93bf00d86c61af5fdc470284ae">Use patched domutils across HTML and email parsers</a>. Thanks to xet7.</summary>

An npm override removes three nested copies of domutils 3.2.2 flagged by
Dependabot alert #200 while keeping mailparser at 3.15.4. Tests check every
locked copy and verify that nested HTML email still converts to plain text.

</details>

This release fixes the following build problems:

<details>
<summary><a href="https://github.com/wekan/wekan/commit/56410c82ee2cebc1b69f50ec60c3844d662e8ec5">Recover missing 32-bit bundle assets, delayed DMG detach and queued snap builds</a>. Thanks to xet7.</summary>

The FerretDB resolver checks up to 30 releases because the last published
Win32, i386, armhf and armv6 binaries had fallen outside the ten-release
window. Explicit pins still apply. Mac packaging retries a busy detach and
checks whether Disk Arbitration already removed the image after a timeout.
The Launchpad waiter stops after 285 minutes so that a queued build can
report its recovery link before the cancellation seen with v13.79.

</details>

# v13.79 2026-12-22 WeKan ® release

**In short:** Existing-file sanitization now fails closed if dangerous stored
XML/SVG cannot be safely processed. Export backpressure cleanup now handles
compression streams across board, admin CSV, and external exports. Regression
coverage also exercises uploaded SVG versions and rejection of unsigned SAML
responses.

This release fixes the following security bug:

<details>
<summary><a href="https://github.com/wekan/wekan/commit/e270bbf7e7a0232505a4089e8f0ba5f0a261bdbb">Refuse existing dangerous files that cannot be sanitized</a>. Thanks to xet7.</summary>

The serve-time sanitizer previously passed suspicious existing files through
unchanged when they exceeded its 8 MiB buffer or sanitization threw. The
download path now refuses those files instead of sending raw bytes. It also
stops a download if the sanitizer cannot be initialized, and rejects an
over-limit first chunk without buffering the whole chunk.

Regression tests cover sanitizing existing XML/SVG files, oversized documents
in both initial and later stream chunks, and sanitizer failures with no bytes
emitted. The upload test checks both original and thumbnail SVG versions, and
the SAML profile test verifies that unsigned responses are rejected.

</details>

# v13.78 2026-12-21 WeKan ® release

**In short:** Native ZIP imports can now place checklists and their items
beside an existing checklist without creating extra cards or lists. Destination
validation and permissions protect the selected card. The Jira project sidebar
no longer repeats its roles.

This release fixes the following bugs:

**Native imports** - place imported checklists at their intended destination.

<details>
<summary><a href="https://github.com/wekan/wekan/commit/21740cbb3dfd302453684a208619bb00228356a0">Place ZIP-imported checklists on the selected card</a>. Thanks to AhmedLukman and xet7.</summary>

A native ZIP import targeting a checklist previously imported the whole
archive into the board instead. It now inserts the imported checklists and
items after that checklist, preserves their relative order, respects selected
fields, and checks the destination card and list permissions before writing.
Invalid targets and ambiguous or exhausted sort positions are rejected.
Regression coverage checks placement validation, saved records, permissions
and visible checklist order. See [#7058](https://github.com/wekan/wekan/pull/7058).

</details>

**Jira sidebar** - show imported project roles once.

<details>
<summary><a href="https://github.com/wekan/wekan/commit/e15a60e2677df0ef1bd5fedad78ea4b48355d4b1">Remove duplicate project roles</a>. Thanks to xet7.</summary>

The project sidebar rendered the same Jira roles in two separate sections.
It now keeps the labeled section once, only when roles are present. A source
regression checks the conditional section, and the browser test requires
exactly one section. The OpenProject selective-import browser test also expects
the source author path retained when People is selected.

</details>

and fixes the following browser tests:

**Calendar** - test resizing from the actual grip.

- [Drag the popup by its resize grip](https://github.com/wekan/wekan/commit/c656adfdc739ed607a27d27244def145a6539739). Thanks to xet7.

**Jira import** - check placement and wait for project results reliably.

- [Verify scoped imports create the next list](https://github.com/wekan/wekan/commit/c818e392203ca8600eaf274c0a33d30df41f10cd). Thanks to xet7.
- [Avoid blocking PostgreSQL import test polling](https://github.com/wekan/wekan/commit/8469513b02774ac3d2551b5d6525231f539466af). Thanks to xet7.

**OpenProject export** - make mock responses confirm submitted values.

<details>
<summary><a href="https://github.com/wekan/wekan/commit/e200d981f5f3f97d4ee2ba8ffac1090e2aaf6009">Correct the browser export fixtures</a>. Thanks to xet7.</summary>

The simulated form and work package responses retain submitted fields and
links, so the exporter can verify assignments as it would against a real
response. The test checks the additional validation requests and reports
unconfirmed automatic-scheduling dates instead of treating them as saved.
The card and list scenarios passed in Chromium and WebKit.

</details>

and fixes the following export bug:

<details>
<summary><a href="https://github.com/wekan/wekan/commit/40dee274f8">Clean up drain listeners on compressed exports</a>. Thanks to titver968 and xet7.</summary>

The `compression@1.8.2` middleware proxies `res.on('drain')` to its
compression stream. Removing that listener from the response left it on the
stream after each backpressured write, so large exports could accumulate
listeners. A shared wait now removes the drain listener from the emitter that
accepted it, and clears the response's error and close listeners when settled.
Board JSON/CSV, admin CSV, and external exports all use the helper.

Regression tests repeat 100 backpressured writes through a compression-style
response proxy and verify cleanup after drain, error, and close. See
[#7059](https://github.com/wekan/wekan/issues/7059).

</details>

Thanks to above GitHub users for their contributions and translators for their translations.

# v13.77 2026-12-21 WeKan ® release

**In short:** WeKan JSON imports keep each list attached to its original
swimlane. The **List Watch** icon now renders correctly on desktop and mobile.
Dependency badge colors and icons are restricted to safe allowlisted values,
with rejected presentation values recorded in Admin Panel / Problems.
**FerretDB**'s causal readConcern fix has regression coverage for the driver's
`afterClusterTime` timestamp across all four write commands.

This release fixes the following bug:

<details>
<summary><a href="https://github.com/wekan/wekan/commit/e93836753c1f0dcb7ea2dd41e847cf5852bdcedd">Render the List Watch eye icon in both layouts</a>. Thanks to Nich01asFox and xet7.</summary>

Both responsive branches now apply Font Awesome's `fa` and `fa-eye` classes
to the watch marker itself. Previously, Jade rendered the icon shorthand as
literal text. The source regression guard checks both branches, and a browser
test covers the rendered icon and rejects the literal text. See [#7057](https://github.com/wekan/wekan/issues/7057).

</details>

and fixes the following bug:

<details>
<summary><a href="https://github.com/wekan/wekan/commit/efe9fdad11e7be03c1f6b6d5cb223bc42e24a71c">Keep imported lists in their original swimlanes</a>. Thanks to titver968 and xet7.</summary>

WeKan JSON imports now create swimlanes before lists and map each list's source
`swimlaneId` to the new lane ID. A missing or unknown source lane stays
unassigned, preserving the existing shared-list behavior. Regression coverage
checks the mapping and imports two separate swimlanes, where each lane renders
only its own list. Fixes [#7056](https://github.com/wekan/wekan/issues/7056).

</details>

and fixes the following security bug:

<details>
<summary><a href="https://github.com/wekan/wekan/commit/368919b051">Restrict dependency badge colors and icons</a>. Thanks to a1barad1 and xet7.</summary>

Card dependencies could store arbitrary CSS colors and Font Awesome icon names
that were rendered in dependency badges and overlays. The shared dependency
normalizer now accepts only six-digit hex colors and the curated dependency icon
list. DDP, REST and import paths reject or normalize invalid presentation
values,
and rejected attempts are summarized as DependencyBleed in Admin Panel /
Problems. The fix covers both Board Dependencies and My Dependencies.

</details>

and strengthens the following developer-facing test coverage:

<details>
<summary><a href="https://github.com/wekan/FerretDB/commit/132666c0b3bfb4f423e2ba5b76ae4bf64fb38072">Pin the causal readConcern timestamp in write-command parser tests</a>. Thanks to Alishara and xet7.</summary>

The FerretDB write-command parser fix accepts top-level `readConcern` on
insert, update, delete and find-and-modify. The follow-up test supplies the
driver-shaped `afterClusterTime` BSON timestamp to all four parsers, rather
than only testing `level: "local"`. This pins the causal-consistency form in
[#7055](https://github.com/wekan/wekan/issues/7055). The runtime fix is
already recorded in v13.76; this follow-up strengthens its regression
coverage. See the [FerretDB fix](https://github.com/wekan/FerretDB/commit/7a3b9fe826a654a1d8669048835a5275b8d09a79).

</details>

and improves the following developer-facing build and test tools:

<details>
<summary><a href="https://github.com/wekan/wekan/commit/1d0a243f3b609b6227c8de9542188c77b904f9b8">Keep Bun AOT helpers and test guards aligned with current behavior</a>. Thanks to xet7.</summary>

The local and target Bun AOT scripts now source `releases/tools-env.sh`, so
temporary files use `.tools/tmp` and the repository toolchain. Regression
guards now reflect the checkbox handler's updated `aria-checked` state, use a
curated List Sync dependency icon, and include DependencyBleed in the Hall of
Fame inventory. The REST 404 harness supplies the dependency helpers needed to
reach the intended missing-dependency behavior. The ZIP extractor names its
handle `archive` to avoid a false positive in the UTF-8 release-script guard.
Focused Node suites and shell/Python syntax checks pass.

</details>

# v13.76 2026-12-21 WeKan ® release

**In short:** **Bun AOT** is available as a separate experimental build, with
local builds and optional GitHub release assets gated by a startup check.
Pending invitations are also protected from reissue by an unauthorized inviter.
OIDC and OAuth login writes now remain compatible with FerretDB deployments
that include a `readConcern` option. Jira imports and List Sync now respect
board-local fields and literal project names, while release checks reject
bundled FerretDB instance state.

This release fixes the following CRITICAL SECURITY ISSUE:

<details>
<summary><a href="https://github.com/wekan/wekan/commit/c0ceeff89b">Prevent an unauthorized inviter from reissuing another user's pending board grant</a>. Thanks to a1barad1 and xet7.</summary>

The `sendInvitation` method could replace a pending invitation's board grant
when any domain-authorized caller re-invited the same email, including with an
empty board list. Re-invites now require the original invitation author or a
site administrator before changing the pending grant or sending the invitation
email again. Unit and browser regressions cover ownership, empty board lists
and unchanged pending invitation records.

</details>

This release fixes the following bugs:

**Database compatibility** - OAuth and OIDC login writes work across the
supported database backends.

<details>
<summary><a href="https://github.com/wekan/wekan/commit/dcd0bff708">Keep OAuth pending-credential writes compatible with FerretDB read concerns</a>. Thanks to Alishara and xet7.</summary>

The Meteor OAuth package can issue an update command that carries a top-level
`readConcern` option. FerretDB rejected that option as an unknown update field,
which stopped OIDC callback handling and could leave the browser unable to find
the matching login attempt. The FerretDB fork now ignores read concerns on
insert, update, delete and find-and-modify write commands, while the WeKan
database conformance catalogue verifies upsert and replace operations with the
option. Fixes [#7055](https://github.com/wekan/wekan/issues/7055).

</details>

and fixes the following bugs:

<details>
<summary><a href="https://github.com/wekan/wekan/commit/6004001c96">Fix import, sync and release validation regressions</a>. Thanks to xet7.</summary>

Jira dropdown imports now reuse only matching fields scoped to the destination
board, and Redmine List Sync escapes project and scope values before building
regular expressions. The admin custom-field checkbox uses its immediately
updated target state, and checklist date badges use their existing translated
titles.

Release bundle validation rejects symlinked, non-regular or initialized
FerretDB `state.json` files, and ZIP archives containing that file. Regression
tests also authenticate CSV exports with the Bearer header, exercise the
current import/export shapes, and keep the documented external-tool and
sandbox paths aligned with the repository.

Focused Node regression suites passed. The full browser and database test run
was still in progress when this entry was written, so it does not claim that
the whole run passed.

</details>

This release adds the following new feature:

<details>
<summary><a href="https://github.com/wekan/wekan/commit/5614cfe029">Build experimental Bun AOT release bundles</a>. Thanks to xet7.</summary>

The manually dispatched workflow builds AOT executables for the documented
Linux, musl Linux, macOS and Windows targets and attaches each tested archive
to the latest published release as `bunaot` assets. The local `build.sh bun-aot`
and `build.bat bun-aot` commands build the current host's archive without
uploading it. Each archive keeps the matching JIT bundle because Meteor still
loads manifests and modules from disk. Its smoke test checks that the AOT
executable boots WeKan through database selection; it does not claim full
database or production testing.

Bun AOT rejected `wekan-ldap`'s mutation of `Object.prototype`. LDAP attribute
lookups now use a local, case-insensitive own-property helper instead. Tests
cover the AOT workflow, safe and checksummed archive handling, release
attachment, and LDAP lookup behavior without the global prototype extension.

</details>

# v13.75 2026-12-20 WeKan ® release

**In short:** **REST API** board background uploads now activate validated
images reliably. **Card Settings** checkboxes change immediately, including on
slower connections.

This release fixes the following bugs:

**REST API** - board background uploads validate, authorize and activate
consistently.

<details>
<summary><a href="https://github.com/wekan/wekan/commit/495cb53564594914379cbdf0d4e82dc26c3887c9">Activate validated board backgrounds uploaded through the REST API</a>. Thanks to AhmedLukman and xet7.</summary>

JSON and raw background uploads could store an image without selecting it
because the board setter expected a Meteor user context that REST requests do
not have. Both formats now wait for image validation and use the authenticated
caller when checking board-admin access and activating the image. Cleanup
preserves an image if a board update hook throws after the board was saved.
Tests cover validation, permissions, both upload formats, failure cleanup and
the active background in board settings. Fixes
[#7054](https://github.com/wekan/wekan/pull/7054).

</details>

**Card Settings** - checkbox feedback stays responsive while board updates
arrive.

<details>
<summary><a href="https://github.com/wekan/wekan/commit/02e7124ad5">Fix delayed Card Settings checkbox state</a>. Thanks to mimZD and xet7.</summary>

Card Settings checkboxes waited for subscription and Blaze rerender timing
before changing their visual state. The shared toggle now updates its
`aria-checked` value and check mark immediately, while the reactive board
value remains authoritative. A focused regression test covers the shared
behavior. Fixes [#7053](https://github.com/wekan/wekan/issues/7053).

</details>

# v13.74 2026-12-20 WeKan ® release

**In short:** **Jira** issue views in XML, RSS, CSV and HTML formats can be
imported and exported. Jira imports report batch results and missing pages;
CSV labels retain hyphens without mistaking their suffixes for colors. An
admin-only PostgreSQL importer now creates boards from supported Jira Data
Center snapshots, with warnings for restricted or unsupported data.
**Nextcloud Assistant** can use WeKan with the signed-in user's permissions.

This release adds the following new features:

**Jira issue views** - exchange issue views with clear data-loss warnings.

<details>
<summary><a href="https://github.com/wekan/wekan/commit/72b5a8d64e">Import Jira issue-navigator XML</a>. Thanks to xet7.</summary>

Jira XML issue exports can be imported from the board import page or into a
selected board scope. Available issue fields, comments, attachments and subtask
references are mapped; missing pages and data not in the export are reported.
The XML reader rejects malformed documents and external entities. Browser and
unit tests cover both import paths and the loss warnings.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/16c29b8593">Export Jira issue-navigator XML</a>. Thanks to xet7.</summary>

Export selected cards or whole boards to Jira-style XML, including available
issue fields, comments and subtask references. The format does not carry
attachment bytes or all WeKan metadata. Tests cover round trips, field
selection, access checks and multi-board exports.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/30c6d4c5e2">Exchange issue and comment RSS views</a>. Thanks to xet7.</summary>

Jira RSS feeds import available issue or comment information, with warnings
about missing pages and fields. WeKan can export both views for a selected
scope or multiple boards. Tests cover real Jira feed shapes, round trips,
access checks and malformed or excessively complex input.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/8a3ec11124">Exchange CSV and HTML issue views</a>. Thanks to xet7.</summary>

Import Jira CSV, Excel CSV, HTML, printable, full-content and Word HTML views
and export Jira-style CSV, HTML and Word HTML. The importer preserves
available displayed fields and warns about information absent from these
partial views. Node and browser tests cover scoped and board imports, exports
and malformed input; imports were compared with an evaluation Jira instance.

</details>

**Jira Data Center snapshots** - import supported project data without
pretending a PostgreSQL snapshot preserves Jira's permissions or plugins.

<details>
<summary><a href="https://github.com/wekan/wekan/commit/d1185a655d">Import Jira Data Center project snapshots</a>. Thanks to xet7.</summary>

Site administrators can select one or more Jira Data Center 12.0.0 projects
for an import using a server-configured, read-only PostgreSQL account. The
snapshot maps supported issue data and public comments, reports restricted
issues and comments, and includes project descriptions and role definitions
as reference metadata. Role memberships do not change WeKan permissions.
Attachment file bytes, user profiles, audit logs, app records and most project
configuration are not imported. Node tests and a Chromium UI test verify
authorization, multi-project import and the visible role catalog.

</details>

**Nextcloud Assistant** - user-bound WeKan actions from the existing header.

<details>
<summary><a href="https://github.com/wekan/wekan/commit/9c72848ffa">Use WeKan from Nextcloud Assistant</a>. Thanks to xet7.</summary>

The [Nextcloud companion](https://github.com/wekan/nextcloud/commit/bf86094)
adds user-bound API tools and confirmation for actions. A local Ollama test
creates a private board through the existing Assistant; tests also check
administrator restrictions, private-board isolation and forged identities.

</details>

and fixes the following bugs:

**Dependency compatibility** - keep imports and installation working after
dependency updates.

<details>
<summary><a href="https://github.com/wekan/wekan/commit/5f3dd626ed">Fix AWS SDK and XML parser compatibility</a>. Thanks to xet7.</summary>

The S3 client now satisfies the storage library's peer dependency. Jira XML
and CalDAV imports use the updated XML parser's error callback, preserving
malformed-document rejection. Dependency and import tests cover the changes.

</details>

- [Keep BOM-prefixed Jira and CalDAV XML working](https://github.com/wekan/wekan/commit/0084d1200c). Thanks to xet7.

**Jira imports** - clearer results and safer handling of imported data.

<details>
<summary><a href="https://github.com/wekan/wekan/commit/d5d6a5a6b4">Fix batch and CSV imports from Jira</a>. Thanks to xet7.</summary>

Batch API imports wait for the server's result before reporting which boards
were imported. CSV labels retain hyphenated names unless their suffix is a
valid color. Browser and mapping tests cover both fixes.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/03a3403a34">Warn when earlier Jira result pages are missing</a>. Thanks to xet7.</summary>

Jira imports now report earlier pages omitted from an offset search response,
as well as later pages. Regression tests cover both directions and the
warning's scoped-import UI path.

</details>

**Jira XML export** - retain available links in exported issue views.

<details>
<summary><a href="https://github.com/wekan/wekan/commit/db77cfab62">Preserve remote links in issue descriptions</a>. Thanks to xet7.</summary>

Remote links are included in the exported description without duplicating an
existing links footer. The round-trip test also checks that unsafe links are
not exported.

</details>

and improves the following developer tooling:

**macOS sandbox** - narrowly scoped access to Docker Desktop settings.

<details>
<summary><a href="https://github.com/wekan/wekan/commit/c7d4db650d">Allow access to Docker Desktop settings files</a>. Thanks to xet7.</summary>

The editor launchers grant access to specific Docker Desktop settings files
while keeping the rest of the user's Library closed. The Docker opt-out
removes the settings grant too. Tests check each generated profile; live
Seatbelt checks still require an editor started outside the existing sandbox.

</details>

**Jira snapshots** - preparing and validating read-only snapshot access.

<details>
<summary><a href="https://github.com/wekan/wekan/commit/e33051b53f">Prepare a Jira PostgreSQL snapshot reader</a>. Thanks to xet7.</summary>

An experimental, read-only snapshot reader targets Jira Data Center 12.0.0.
Its records and timestamps were compared with an evaluation Jira instance,
and tests cover role, version, timestamp-schema and resource checks. The
subsequent admin-only import flow and its verified mapping limits are
documented in the Jira snapshot feature entry above.

</details>

**Nextcloud** - validating the ExApp and its publication workflow.

<details>
<summary><a href="https://github.com/wekan/wekan/commit/93389f204e">Check the ExApp before publication</a>. Thanks to xet7.</summary>

The workflow tests the companion and checks the bridge's version guard and
unauthorized requests against Docker Nextcloud 32 and 35. A container lifecycle
test checks the ExApp's graceful shutdown and retained storage. The companion
sets the stop signal explicitly, and the native test runner uses its current
checkout path. Full Assistant compatibility and deployment tests remain
separate.

</details>

and updates the following documentation:

- [Describe the Jira Cloud form-data export limitation](https://github.com/wekan/wekan/commit/dce1d4cc22). Thanks to xet7.

Thanks to above GitHub users for their contributions and translators for their translations.

# v13.73 2026-12-19 WeKan ® release

**In short:** **OpenProject** live checks cover List Sync in Chromium and can
require a custom-field array with typed values before reporting success. macOS
editor sandboxes can use **Docker Desktop**, with an opt-out and documented
security trade-offs. A shared editor entry point exposes the contributor rules.
Documentation now reflects Undo / Redo, custom board roles and the current
compliance and release-recovery information.

This release improves the following developer tests:

**OpenProject** - live import and List Sync verification.

<details>
<summary><a href="https://github.com/wekan/wekan/commit/680fbf57f6c5d182530ce24166ddc81741fc97d0">Verify typed arrays through the List Sync UI</a>. Thanks to xet7.</summary>

The Chromium test sends arrays containing numbers, booleans, nulls and strings
through a simulated OpenProject response. It checks initial Sync, updates,
sparse responses, clearing and JSON export while retaining unrelated records.
Verification against a real source returning typed arrays remains open.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/719dc19a456f6c26b547888aa57fff368dabcd9c">Test real List Sync in Chromium</a>. Thanks to xet7.</summary>

The opt-in UI test connects to a scratch OpenProject project, syncs its work
package through the list popup, changes its title remotely and verifies the
updated card. It restores the source title afterwards. The full affected
Chromium spec passed against OpenProject 18.0.2.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/b010e963a0ddf659c0c4388d355652f8626caa41">Check typed OpenProject custom-field arrays</a>. Thanks to xet7.</summary>

The read-only import, JSON round-trip and Sync planning check can now require
an array containing a number, boolean or null. It selects a matching work
package rather than passing on an unrelated object field. Local fixtures cover
each value type and missing arrays; live workspace verification remains open.

</details>

and improves the following developer tooling:

<details>
<summary><a href="https://github.com/wekan/wekan/commit/625d16610f6722a902a366b7e52ad2e962676245">Allow Docker Desktop in macOS editor sandboxes</a>. Thanks to xet7.</summary>

The three editor launchers grant access to the account's Docker Desktop
socket and report daemon availability in their checks. The grant can be
disabled and its effect on sandbox isolation is documented. Tests cover each
generated profile and opt-out; live Docker access still needs verification
from outside an existing macOS sandbox.

</details>

and documents the following repository guidance:

<details>
<summary><a href="https://github.com/wekan/wekan/commit/1bcf63debac922209121f41bc479019864bdba7e">Provide repository rules through an editor-specific entry point</a>. Thanks to xet7.</summary>

Editors that load repository-specific instructions now have an entry point
that directs them to the canonical `AGENTS.md` rather than maintaining a
second copy of workflow rules. A regression assertion keeps the entry point
linked to those rules.

</details>

and refreshes the following documentation:

<details>
<summary><a href="https://github.com/wekan/wekan/commit/96532fd1926cd564fc59e00476953d04a064297f">Refresh Undo, roles, compliance and release documentation</a>. Thanks to xet7.</summary>

The backup and testing guidance now names Undo / Redo controls and records
the role and compliance changes already implemented by the codebase.
Current release-recovery tasks no longer remain duplicated in the maintainer
backlog, and compliance inventory, data sources and API guidance use the
newest project names and evidence.

</details>

Thanks to above GitHub users for their contributions and translators for their translations.

# v13.72 2026-12-17 WeKan ® release

**In short:** The s390x launcher starts under QEMU. Sixteen v13.67 ZIPs,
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

This release updates ARM64 builds and advisory reports:

<details>
<summary><a href="https://github.com/wekan/wekan/commit/e2fcd54d429261742d90c01b9f26ae2a6c255666">Recover the v13.67 FreeBSD ARM64 Bun ZIP</a>. Thanks to xet7.</summary>

The extracted ZIP passed Argon2, bcrypt, Sharp, HTTP and DDP checks
on FreeBSD 14.5 with FerretDB. Chromium verified signup, private board
creation and rejection of anonymous board creation. After a restart,
the database health check and sign-in page worked and the board remained.
</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/e7cd53c6473111a7bc88fd317c6f7f6524a39212">Identify skipped jobs in build reports</a>. Thanks to xet7.</summary>

Reports list skipped jobs with the workflow and commit so maintainers can
tell when a failed prerequisite prevented Bun or other builds from starting.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/06e6a751475b5f05fafb41ec0336f005ed5bcec9">Recover the v13.67 Bun ZIP and single file for Linux ARM64 musl</a>. Thanks to xet7.</summary>

Both packages passed native addon, HTTP and DDP checks with FerretDB.
Linux builds now check Canvas pixel rendering and PNG encoding, including
when an older archive omits Canvas from its native module list. On musl
systems without Alpine detection, set <code>LIBC=musl</code> to load the
correct password addons.
</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/59d790ed8f0452017f4d1d924ead86917672d56a">Rebuild ARM64 modules without waiting for a Node.js Docker tag</a>. Thanks to xet7.</summary>

The ARM64 job uses the Node.js archive and checksum selected during
preflight. Packaging omits bcrypt development dependencies and recognizes
case aliases on Docker Desktop mounts. The Store job skips downloads when
all three Snap build jobs were skipped.
</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/52f2711dcbfa149a3deb2d7f69573b85f9ee93a2">Show repository names in organization advisory reports</a>. Thanks to xet7.</summary>

When GitHub omits the repository object, the report reads the owner and
repository from the advisory's GitHub web or API URL.
</details>

This release updates single-file builds and extends v13.67 recovery:

<details>
<summary><a href="https://github.com/wekan/wekan/commit/b98c30bf224ea76cd169de874e81d37d3bc89be1">Recover v13.67 Bun packages for Linux x64 with glibc and musl</a>. Thanks to xet7.</summary>

Both ZIPs and both single-file executables passed native addon, HTTP
and DDP checks with FerretDB under Rosetta in Linux VMs. Chromium
verified signup, board creation and rejection of anonymous board
creation on all four packages. Release All Missing now tracks all six
recovered Linux and macOS Bun executables.
</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/c629429a19dac1df471a8fb50fbaf6704d4e0052">Recover the v13.67 Bun ZIP and single file for Linux ARM64</a>. Thanks to xet7.</summary>

The native addon rebuild now runs through a symlinked release directory.
Bun ZIPs omit AppleDouble metadata carried over from macOS archives.
Both Linux ARM64 packages passed Argon2, bcrypt, Sharp and Canvas
checks and served WeKan over HTTP and DDP with FerretDB. The single
file also passed extraction and cache reuse checks.
</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/2eb3b47f2ede4e038b30c8009aaf3e373d0c284c">Recover five 32-bit v13.67 single-file executables</a>. Thanks to xet7.</summary>

Release All Missing now tracks Linux ARMHF, ARMv6, generic ARMv7 and
i386 and Windows x86 executables. All five passed checksum and archive
checks. The four Linux launchers printed help and version information
under QEMU. Native startup, sign-in and restart checks remain open.
</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/b4d22f9dc5dedf2d71d8c5ef29da3964a00ce8af">Fix the s390x single-file startup crash</a>. Thanks to xet7.</summary>

The builder keeps Node.js at its original load addresses when adding
the embedded archive. The recovered v13.67 executable passed checksum
and archive checks and printed help and version information under
QEMU on Linux. Native startup and sign-in checks remain open.
</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/8d91a71c5bfe5298ec39e4f0538f74e4fcb0a119">Check byte order when building single files</a>. Thanks to xet7.</summary>

Node.js writes the embedded archive header in its own byte order.
The builder now rejects a little-endian host for big-endian s390x.
The Linux release job uses the bundle's s390x Node.js through QEMU
and checks that the packaged launcher prints its help before upload.
</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/bdba15fed6a2ca0b94364982265aa9528ba185c9">Recover six more v13.67 single-file executables</a>. Thanks to xet7.</summary>

Android ARM64 and x64, Linux LoongArch, and x64 FreeBSD, NetBSD and
OpenBSD passed architecture, checksum and embedded archive checks.
The release inventory includes each file and its checksum. Native
startup tests are pending.
</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/ba56b1de58fe3f32b2ac744b8f1abc11de8be86d">Recover four Linux and Windows single-file executables</a>. Thanks to xet7.</summary>

The release inventory now tracks Linux RISC-V and ppc64le and Windows
x64 and ARM64 executables and their checksums. The recovered files
passed architecture, checksum and embedded archive checks against their
source ZIPs. Native startup and sign-in tests are still pending.
</details>

This release extends the Jira Cloud description checks:

<details>
<summary><a href="https://github.com/wekan/wekan/commit/9836a09fd21e171f6d1eeac6b7ed7d957970d03e">Check code and formatted text edits in Jira panels</a>. Thanks to xet7.</summary>

The read-only panel check edits each code block locally and verifies
wrapping, hidden line numbers and placement inside and outside tables.
A separate check edits the middle of adjacent strikethrough, bold and
italic text and checks for lost formatting or extra markup.
</details>

This release adds Redmine priority mappings:

<details>
<summary><a href="https://github.com/wekan/wekan/commit/65a0dc2464de96baccda0db7624c619a5cb72f72">Verify priority moves with Redmine 7.0.4</a>. Thanks to xet7.</summary>

A child issue changed from Normal to High and became private. Syncing
Normal first kept the card while the issue was hidden. Once the issue
was visible again, High picked up the same card with its local note,
parent and separate dependency intact. All four Redmine mapping tests
passed in the Meteor app.
</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/dd893b19f7896f89cdba0f509a6771821ec06272">Keep Redmine status and tracker choices available during priority outages</a>. Thanks to xet7.</summary>

If Redmine temporarily cannot list priorities, Board Sync still offers
status and tracker mappings. Priority lists wait for confirmation before
reading issues. A FerretDB test with fixture data verified that moving
a child issue from Normal to High kept its ID, note, parent and dependency.
</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/f3afcaefbc49fee823bb1c43171c48d7b86f87aa">Map Redmine priorities to separate lists</a>. Thanks to xet7.</summary>

Board Sync can separate Normal and High issues, including closed issues.
It checks each issue against the selected priority and prevents overlapping
status, tracker and priority mappings for the same project.
</details>

This release improves Jira Sync, import and export:

<details>
<summary><a href="https://github.com/wekan/wekan/commit/4dee07aebd198bae9d7b1b3b9848af06d50c7dfc">Skip conflicting Jira choices during Sync</a>. Thanks to xet7.</summary>

When changing priorities, components or versions, Sync skips disabled
choices and new selections whose ID has conflicting names. It can still
keep an archived version already attached to the issue.
</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/f76c75cd5682d95e91900003652bea33432e782c">Keep Jira project pickers through JSON round trips</a>. Thanks to xet7.</summary>

Imports preserve project names and empty selections. When a project
picker and an ordinary select share a name, export sends the imported
project choice to the picker.
</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/02e9254ca252d54169fc837400695ececf470464">Export dropdowns to Jira single-project pickers</a>. Thanks to xet7.</summary>

When creating an issue, WeKan matches a dropdown choice to a unique
project name in the picker's allowed values. It skips archived, deleted
or disabled projects and checks the saved project ID after creation.
</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/d3911f5102ac7f26937147823ae9ffe46f80c80d">Keep Jira project privacy and lifecycle records</a>. Thanks to xet7.</summary>

Imports keep supplied privacy, archive and deletion flags and the
associated archive, deletion and retention dates. When Jira reports a
restored project, WeKan drops stale dates from search results. The
imported metadata leaves board visibility and archive status unchanged.
</details>

This release adds Redmine tracker mappings:

<details>
<summary><a href="https://github.com/wekan/wekan/commit/4a898c7ee8f8072c667590d7e5c8c4c483b1aac3">Verify tracker moves with Redmine 7.0.4</a>. Thanks to xet7.</summary>

After a Bug became a Feature, syncing Bug first kept the same card ID
and local note when Feature picked it up. A closed bug stayed on the
board and an issue from a subproject stayed out. The Meteor tests also
cover parent and dependency links during a tracker change.
</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/2dd6a812465894fd42d5826cc87eb4ddf217ed5a">Map Redmine trackers to WeKan lists</a>. Thanks to xet7.</summary>

Choose a project and look up its trackers. Sync includes open and closed
issues and checks each issue against the selected tracker. Board setup
rejects overlapping status and tracker mappings for the same project.
</details>

This release fixes Jira and OpenProject exports and Sync:

<details>
<summary><a href="https://github.com/wekan/wekan/commit/206d704bf4e253a9d31e34d8ac4701b1aa36f373">Keep OpenProject selections when dropdown options share an ID or link</a>. Thanks to xet7.</summary>

Sync preserves the current selection and skips sending the ambiguous
field and its paired comment. Unrelated edits can still go through.
After the duplicate is repaired, the next Sync resumes updates.
</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/cc1c30d39aec85f6e1a406ffe6531e1b757a4ac6">Keep Jira Cloud code wrapping and line numbers when editing descriptions</a>. Thanks to xet7.</summary>

Import, export and List Sync preserve both display settings in code
blocks, including those in panels and table cells. Sync stops if an edit
drops or changes the settings.
</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/829fded76ba45a3c4a3aff0ca30ded5d0ad9adf6">Keep OpenProject JSON choice titles and links together</a>. Thanks to xet7.</summary>

Export skips dropdowns with ambiguous option IDs. If a selected option
was deleted, WeKan omits the selection so its internal ID cannot become
a new label on import. Valid selections keep their order and links.
</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/33f11874924f7e7d00469aa80e50275ed09a849c">Check the full OpenProject choice list before clearing a field</a>. Thanks to xet7.</summary>

WeKan skips ambiguous selections. It also skips a clear and its paired
comment when the list mixes people and versions or conflicts with the
declared field type.
</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/6b533adc7995cd2718f638d0f7b92da691bb692a">Skip ambiguous dropdown options in Jira JSON and API exports</a>. Thanks to xet7.</summary>

When two options shared a local ID, exporting a card could select the
wrong value. WeKan skips the affected field and still exports valid
fields with the same title.
</details>

This release improves recovery of missing packages:

<details>
<summary><a href="https://github.com/wekan/wekan/commit/2f00eda675f08c2066dfe9f80da365225100feec">Recover missing CycloneDX inventories in Release All Missing</a>. Thanks to xet7.</summary>

From v13.31 onward the release scan checks for the JSON inventory.
Recovery uses the tagged manifests and Node.js version and leaves
existing inventories alone. A local rebuild of v13.67 matched the
staged inventory apart from the generation time and serial number.
</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/6e30f008542125d9e06ffda880f8352fd218826d">Include production dependencies shared with development tools in the release inventory</a>. Thanks to xet7.</summary>

The original npm command omitted six direct dependencies for v13.67.
The rebuilt CycloneDX inventory includes 595 production components.
The release job checks for missing components and broken dependency
links before uploading the inventory.
</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/2f6d4da10ad81db73051f780af10d3c6c59a6ea1">Fix ARMv7 recovery coverage and Snap launcher checks</a>. Thanks to xet7.</summary>

The matrix test uses a release that includes generic ARMv7 and ARMHF.
The Snap verifier escapes the complete launcher name so the text-file
check no longer mistakes the launch command for a Python file operation.
</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/4584a44dd733576b643f3cba9171aefe2914b52b">Verify recovered WeKan and Ondra Snaps against their release ZIPs</a>. Thanks to xet7.</summary>

The offline verifier checks package metadata, desktop launchers and the
size and contents of application files. Both v13.67 variants passed on
all six target architectures. We also verified their SHA-256 files.
Testing under strict confinement on Linux is still pending.
</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/add4c3f01e4f725072af719d3d7b0cbac1179f79">Recover v13.67 ARMHF and i686 AppImages for Linux testing</a>. Thanks to xet7.</summary>

Both images passed extraction and checksum checks. All 62,268 files in
the extracted bundles matched their source ZIPs. Linux startup tests and
publication remain pending.
</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/c4f5bf28392845329d2cb74c8bea924018c8ba69">Recover v13.67 Bun packages for both Mac architectures</a>. Thanks to xet7.</summary>

Both extracted ZIPs and both standalone executables passed native addon,
HTTP, DDP and Chromium checks using the tagged WeKan source and Bun 1.4.5.
The release inventory includes the staged executables even before the
ZIPs are published. It also lists the staged v13.56 Bun executables when
run without a GitHub inventory.
</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/fbc9038ce618df063cdf6269b2659aa32dfae017">Recover sixteen v13.67 ZIPs and restore generic ARMv7 recovery</a>. Thanks to xet7.</summary>

The release inventory now tracks the staged Windows x86, generic ARMv7
and x64 BSD ZIPs alongside the other v13.67 packages. The ZIPs combine
v13.67 application files with verified v13.68 platform components.
Archive contents, Node architectures, telemetry and checksums passed
local checks. Native startup testing and publication remain pending.
</details>

# v13.71 2026-12-17 WeKan ® release

**In short:** Jira JSON import and export now preserve cleared URL fields
so an empty address stays distinct from a field missing from the issue.
Maintainers can compare recovered packages and checksum files with the
published GitHub release before deciding which files still need uploading.
**Sandstorm** repairs legacy account indexes that could leave a restored
grain stuck on “WeKan is starting”.

<details>
<summary><a href="https://github.com/wekan/wekan/commit/3d03b51db491d8a3550b387c1c6fad6475552dbf">Repair legacy account indexes before Sandstorm login starts</a>. Thanks to xet7.</summary>

Older SQLite databases could omit the sparse option on account indexes.
FerretDB then rejected the Sandstorm identity index with error 85 and
Meteor exited before serving the grain. The launcher now runs the same
selective repair as the Snap before loading Meteor. It preserves uniqueness
and leaves custom indexes alone.
</details>

This release includes the following release recovery work:

<details>
<summary><a href="https://github.com/wekan/wekan/commit/05f75ed1061ddbf1a3100f29ddf93c8801c80ef5">Recover v13.67 Windows packages for native testing</a>. Thanks to xet7.</summary>

The staged x64 and ARM64 ZIPs combine the v13.67 application with Windows
components from v13.68. Both passed archive integrity and telemetry checks.
The x64 EXE passed payload verification against the recovered ZIP.
Native Windows testing and publication remain pending.
</details>

This release adds the following release check:

<details>
<summary><a href="https://github.com/wekan/wekan/commit/529246e8a7f02703c8e2c1c39e21c332778a8456">Check recovered packages against GitHub release digests</a>. Thanks to xet7.</summary>

Run `node releases/verify-recovery-assets.mjs` with a release tag and
the local package paths. It verifies the staged checksums, then reports
missing files, different contents and uploads without a usable digest.
The check reads the public release without changing it.
</details>

This release fixes the following import and Sync issues:

<details>
<summary><a href="https://github.com/wekan/wekan/commit/feb2f1f734970a5827d228d41da758eeb95c7b0b">Preserve cleared Jira URL fields across JSON transfers</a>. Thanks to xet7.</summary>

WeKan records an empty URL as an explicit null. Export to Jira can then
clear an optional destination field without changing required fields.
</details>

# v13.70 2026-12-17 WeKan ® release

**In short:** **Taiga** and **Microsoft Lists** imports suggest status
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

This release fixes the following administration issues:

<details>
<summary><a href="https://github.com/wekan/wekan/commit/a1c91e3b0ef9ae5ff81f2dfb9a4a670cd4cce281">Speed up swimlane upgrades and reduce notification and proxy errors</a>. Thanks to xet7.</summary>

A new position history index supports list lookups across boards. The
upgrade checks up to 64 boards together and keeps their lists separate.
Notification and Sync workers now check existing reservations without
trying to insert a duplicate key. The Snap and Docker Caddy examples
retry refused connections for up to five seconds. Existing custom
Caddyfiles need the retry settings added manually.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/0caa152ecb1809f0a794825fccd6847dae7bb07c">Protect admin CSV downloads and repair card references</a>. Thanks to xet7.</summary>

Admin CSV requests now require the Authorization header. Broken cards
get a list on their own swimlane or a shared list. A second check after
insertion catches concurrent card number collisions. Admins can confirm
repairs for missing parent links and mismatched checklist items on the
same board. The summary removes duplicate warnings and improves Finnish
report labels.

</details>

This release fixes the following import and Sync issues:

<details>
<summary><a href="https://github.com/wekan/wekan/commit/81c9c51e0f8d90161c621aeef04be4f97b557763">Respect required Jira fields when exporting empty text and URLs</a>. Thanks to xet7.</summary>

Jira API export clears empty single-line and URL fields only when Jira
marks them as optional. If Jira keeps a default value, the export reports
the field as skipped.
</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/ddf4b4664a7f53fbac246c7416c9df7414fc35c6">Keep Microsoft Lists exports on the intended columns</a>. Thanks to xet7.</summary>

Export and Sync skip ambiguous and read-only columns. For example, a
read-only Description no longer sends card text to Notes. Sync clears a
description only when Graph marks the column as optional, so a required
description does not block other edits.
</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/ee10c8750027640b7a809790f72c74548c88f7f9">Keep invalid Microsoft Lists timestamps from changing card dates</a>. Thanks to xet7.</summary>

Import and Sync ignore impossible dates and timestamps without a time
zone. An explicit null from SharePoint still clears the date. Write-back
skips invalid dates while allowing other edits to proceed.
</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/be1b5e4333a17b9ecdc4cd800c92aee3ff7012e2">Distinguish Microsoft Lists choices in Board Sync</a>. Thanks to xet7.</summary>

The picker separates same-name columns, long labels and choices named
like the empty value. The read-only SharePoint check compares imported
card placement and status mappings with Board Sync by ID.
</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/2381b5e85de9d083a3049ea7f18561d06bd8620b">Import Microsoft Lists by status and prefill Sync mappings</a>. Thanks to xet7.</summary>

Import creates a list for each known status choice and an empty-value
list. A status change before the first Sync moves the existing card
with its local notes. If any status is missing or unknown, import keeps
the cards together in Items for whole-list Sync.
</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/db4db98e2a4eb44d196da95edc8bf0a82f3bca91">Avoid false conflicts on OpenProject timestamp and link comments</a>. Thanks to xet7.</summary>

Sync can now write a comment when OpenProject returns the same instant
in another time zone or normalizes a URL. Changes to fractional seconds
still count as conflicts. Plain text keeps its exact comparison.
</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/7016d3553e82ed11e93ee6d5ac1385c07c2de817">Reject duplicate OpenProject choices when checking field comments</a>. Thanks to xet7.</summary>

Duplicate or missing links could hide a concurrent selection change.
Sync now requires a distinct link for each choice before sending its
comment and when confirming saved selections. Choices can still change
order without causing a conflict.
</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/90a1ee3d1f6b23649784e1c1a7695cc36e20e53d">Recheck OpenProject field visibility before writing comments</a>. Thanks to xet7.</summary>

Sync keeps a comment local if its field appears or changes between a
scalar and a link before write-back, even when the work package lock
version stays the same. Independent edits can still proceed.
</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/606c730cadfa9337023615384880726dede59374">Refresh OpenProject custom choices for each exported card</a>. Thanks to xet7.</summary>

A failed lookup or a changed hierarchy during preview could cause later
cards to lose a valid choice and its comment. Export now checks the
catalog again for each card while sharing reads within each form.
</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/bd4d8eac2f42fd816e241fa7e61f03b4de2fc84c">Match OpenProject hierarchy choices by their full branch</a>. Thanks to xet7.</summary>

Export uses the original labels even when WeKan adds display suffixes.
A nested choice is skipped if its ancestors are missing or an extra
level in the destination would put it under a different parent.
</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/3c001871db8103d4115ecb276d8a37597cc50938">Keep OpenProject field comments out of Jira custom fields</a>. Thanks to xet7.</summary>

Jira API and JSON exports now preserve the text type and original name
of a field paired with a comment. A local rename still takes precedence.
Use OpenProject JSON to transfer both the value and its comment.
</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/7d6760f295f2a9ebc5c10d53babea765bd53a20b">Map Microsoft Planner tasks without a bucket to a separate list</a>. Thanks to xet7.</summary>

Use <code>planID/~</code> for tasks with an explicit null bucket ID.
These tasks no longer interrupt Sync for other buckets. Sync checks
bucket membership again before writing changes back to Planner.
<a href="https://github.com/wekan/wekan/commit/547b9835efac658dee4aaea7e5c941dbda361c6b">Meteor tests</a>
verify that assigning or clearing a bucket preserves the card, local
notes and checklist edits, including a move before the first Sync.
</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/6a7942ab7224b227b4505d6252179aaf9b2b5318">Reject conflicting task IDs when exporting new Jira Cloud issues</a>. Thanks to xet7.</summary>

New issue exports now reject a task that shares a local ID with a
paragraph. The read-only task check also verifies new issue exports,
including nested tasks in panels, disclosures, table cells and lists.
</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/05e60979e87f804f8842b68021559520c103fffa">Check adjacent and nested Jira Cloud tasks before write-back</a>. Thanks to xet7.</summary>

The read-only description check can now edit a local copy of each task
paragraph and verify task IDs, states, nesting and paragraph boundaries
after inserting a paragraph before the lists.
</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/de0580dbed30f7313399085d7148c08785ea5124">Keep adjacent Jira Cloud strikethrough, bold and italic text distinct</a>. Thanks to xet7.</summary>

Editing adjacent strikethrough spans could leave literal tildes in Jira.
Transfers now preserve the plain formatting tags that separate adjacent
spans, including inside panels. Tags with attributes remain blocked.
</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/d99ff35af8c822d59b3c5dfe4d423b6023fa1641">Merge independent OpenProject custom field object edits</a>. Thanks to xet7.</summary>

List Sync keeps local and remote edits to different entries in the same
JSON record. Conflict review shows both complete results, including
explicit clears and values omitted from the latest API response.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/cf822fb74c6275e36c906bd44e7f248f83068de5">Keep typed arrays in OpenProject custom fields</a>. Thanks to xet7.</summary>

Import, JSON export and List Sync preserve numbers, booleans and nulls
inside arrays in the read-only source custom field objects record. The
record keeps the order and repeated values. An empty array clears only
the corresponding entry.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/4fbb7c55bfd83b8d54d9270c6541f584f1693573">Check OpenProject field values before writing their comments</a>. Thanks to xet7.</summary>

Sync keeps a comment local when its previously synced field is missing or
in conflict. Before writing a comment by itself, Sync checks the field
again, even when the work package lock version has stayed the same.
Reordering the same selections still allows the comment update.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/54fb81ab60ce0491a77b572da5db8ba44b7a8d6d">Keep OpenProject comments with confirmed field edits</a>. Thanks to xet7.</summary>

When Sync submits a field and its comment together, it withholds the
comment if the field is rejected or changes before write-back. Independent
edits can still proceed. Export and Sync also recheck linked catalogs when
a preview omits the schema or a previously confirmed field.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/52551c8bf4e9cc0518c448556b02a79524b20bcb">Refresh OpenProject choices when a form reuses a catalog URL</a>. Thanks to xet7.</summary>

Export checks linked options, versions, hierarchies and people again
when the preview returns a schema. If the choice no longer matches,
WeKan skips the field and its comment. Sync rechecks linked versions
and hierarchies before accepting a combined edit.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/fe400bad725da2491a1ae33274a9430ef26335f9">Export OpenProject hierarchies as Jira cascading selects</a>. Thanks to xet7.</summary>

Jira API and JSON exports preserve the parent of a selected child in
two-level, single-select hierarchies. Duplicate child names under different
parents stay distinct. For deeper or incomplete catalogs, JSON keeps
dropdown labels and API export skips the field.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/b42a3cb0f1f3df7777e6b1a22e013fe9a8edfaa5">Export Jira cascading selects and custom labels to OpenProject</a>. Thanks to xet7.</summary>

OpenProject API export checks the original Jira field title and matches
a cascading selection to a unique root or root and child. Custom labels
must match destination list options. OpenProject JSON keeps both Jira
control types for reimport, including fields that share a title.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/c905ce45a8b14a27201a56c878ca9e3bffbcc908">Keep Jira choice controls distinct through OpenProject JSON</a>. Thanks to xet7.</summary>

OpenProject JSON distinguishes version pickers from ordinary list options.
WeKan restores Jira single and multiple selects, radio buttons, checkboxes
and both version pickers on reimport, even when they share a source name.
Choices with only a title carry no invented resource ID.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/997cb5767c02ac0462ebe86bb01626af6cde0cc5">Keep OpenProject version pickers in Jira JSON exports</a>. Thanks to xet7.</summary>

Jira JSON preserves single and multiple version selections and explicit
clears. It carries version names without OpenProject resource URLs. Mixed
catalogs keep their labels as ordinary dropdowns.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/a6f823c5d5c353862a735a5096528be485c0a3bf">Match version pickers between Jira and OpenProject during API export</a>. Thanks to xet7.</summary>

Single and multiple version selections use the destination's version IDs.
Jira selects, radio buttons and checkboxes map to OpenProject list options,
even when a version field has the same name. Empty selections keep their
field type too.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/2d84c0e3abe3c6bcb53106cf4613ad0c4b01a51a">Sync unassigned TickTick tasks to a separate list</a>. Thanks to xet7.</summary>

Map the Tasks list to `project/~`. When TickTick returns a null or empty
column ID, Sync moves the existing card there with its local edits. If
TickTick omits the assignment, the card stays in place.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/609af5aa2f81a6b2e6b75dfaf743de2fefaed6b3">Map Fizzy cards without a column to a separate list</a>. Thanks to xet7.</summary>

Choose `column=null` in Board Sync to collect cards whose column Fizzy
explicitly reports as empty. Moving between mapped lists keeps the card,
checklist steps and copied files. If Fizzy omits the column field, Sync
leaves the card in place.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/c07a4a840868307b1cf0240cda0481fc8821127d">Map Asana tasks without a section to a WeKan list</a>. Thanks to xet7.</summary>

Choose `section=null` in Board Sync or enter `project/~` in List Sync.
WeKan checks the selected project's membership and leaves other
projects alone. Subtasks without their own membership follow the parent.
Import suggests the mapping when the tasks share one unambiguous list.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/fd69359fc72d4bb5db1fdba1dc667d22230569f3">Map Todoist tasks without a section to their own list</a>. Thanks to xet7.</summary>

Choose `section_id=null` in Board Sync or enter `project/~` in List Sync.
Only tasks with an explicit null section qualify. Project discussions
stay separate. Moving a recurring subtask into or out of this list
keeps its card ID, local note and parent link.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/7bfc399634f109ede0e6321d53ac89959d2f76f7">Verify Import, Export and Sync in board, swimlane, list and card menus</a>. Thanks to xet7.</summary>

All four menus share the API import and direct export choices. Tests
check the selected destination, credential clearing on export and the
Sync settings each menu opens. Card and swimlane Sync use linked
sources. The tests simulate service calls.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/bb13d2cbef657a4944d8b3d3b2e5952a42d331a5">Separate custom and system fields with matching names in JSON exports</a>. Thanks to xet7.</summary>

Jira JSON gives imported custom fields a free numbered suffix when
their names are reserved. OpenProject JSON keeps scheduled duration
separate from same-name custom text and preserves Jira estimates as
custom numbers, including zero and explicit clears.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/9ef700c26aec5233effac00159bc842da8ca0964">Protect imported custom values from same-name system field mappings</a>. Thanks to xet7.</summary>

Jira and OpenProject Sync now ignore fields marked for other uses when
matching system fields by name. A custom field called Jira environment
keeps its own value. API exports also check field settings before using
a same-name value for a system field.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/1b6719bdf517ec105e8b465fd32fe9dd7bc822ae">Keep Jira formatting in multiline custom fields during JSON transfers</a>. Thanks to xet7.</summary>

Whole and streamed Jira exports preserve task IDs, dates and quote
markers in multiline fields. Board and scoped imports use the field
schema to retain those markers while removing active markup. Plain
text fields keep their usual filtering.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/a74fa7a5406842359b6d8f65dfc8272bf761b61f">Match single-line and multiline fields between Jira and OpenProject</a>. Thanks to xet7.</summary>

API and JSON exports map Jira multiline fields to OpenProject Formattable
fields and single-line fields to String fields in both directions. This
keeps same-name controls separate. Jira import also preserves explicit
blank single-line values without filling in missing fields.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/ca57ccde4108b18c4ac8c1639f2a0c5f4e08cf91">Map Jira URL and OpenProject Link custom fields in both directions</a>. Thanks to xet7.</summary>

API exports match links to writable URL fields even when a text field
has the same name. WeKan skips links over 255 characters on Jira API
export. Jira JSON keeps the whole field as text in that case so that
short links, long links and empty values survive reimport together.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/094fd5bf520172ef99918542a72e4f2aeb6d3019">Keep custom date types when exporting between Jira and OpenProject</a>. Thanks to xet7.</summary>

Jira calendar dates stay dates in OpenProject. OpenProject timestamps
keep their time in Jira. API and JSON exports use the imported field type
while ordinary WeKan date fields keep their existing defaults.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/f779dd0c25ac947cc53d1debc7cfde6907338e9f">Keep standalone Jira formatting through JSON export and reimport</a>. Thanks to xet7.</summary>

A date could turn into plain text when it was the only formatting in a
field. Round-trip tests now cover Cloud dates, highlighting and tables
as well as Data Center citations, panels and quotes in descriptions,
environment fields and comments. Scripts and event handlers are removed.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/11f1d96bda32e38890701c9739e702634d5d818d">Keep Jira Cloud task lists through Jira JSON export and reimport</a>. Thanks to xet7.</summary>

WeKan keeps task markers in descriptions, environment fields and comments
while removing scripts and event handlers. Tests cover whole and streamed
issue exports, board and scoped imports, and tasks inside tables.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/40d6f1b930d2dd55ccab8ccd76416abb2c65554b">Read Sync mapping metadata from the sanitized API import</a>. Thanks to xet7.</summary>

The parser and Sync setup now use the same checked provider document
when an import is sanitized before parsing. Integration tests cover
imported cards moving between mapped lists.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/012e7bbb92a511e187c293a9ce795e35f0802572">Export imported tasks to new Jira Cloud issues</a>. Thanks to xet7.</summary>

New imports record task type and completion state so export can recreate
tasks, including subtasks and tasks in tables. Ordinary bullets stay
bullets. Older imports without task markers still export as bullets.
Tests check the outgoing issue, invalid markers and both viewer sanitizers.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/871beeb075cedffd728c0f8ede2849e72b48a90b">Edit Jira Cloud tasks in panels, expandable sections, tables and lists</a>. Thanks to xet7.</summary>

WeKan displays task completion symbols and keeps task lists inside their
original containers during text edits. Tests cover six placements,
including panels and disclosures inside tables. Adding prose before a
panel works. Moving its task list to another panel stops write-back.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/bd887c1f0ffa1fc5906591c4e93d7d8776fd2b00">Edit nested Jira Cloud tasks and tasks with multiple paragraphs</a>. Thanks to xet7.</summary>

Sync preserves parent tasks, paragraph boundaries, IDs and completion
states during text edits. Tests cover three levels of tasks, adjacent
sublists, empty tasks and small text. Sync rejects changes that move
a sublist to another parent.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/e7fce89819fb1d54d5d402b3d711d3329b9ba103">Edit text in top-level Jira Cloud task lists</a>. Thanks to xet7.</summary>

WeKan shows open and completed tasks separately. Sync preserves the
task IDs and completion states when writing text edits back to Jira.
Tests cover adjacent lists, empty tasks, formatted text and a Jira
response that changes an ID or completion state.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/ca03c21a9a352b685ef465244b794ae9ff4a68e1">Check small paragraph edits before writing to Jira Cloud</a>. Thanks to xet7.</summary>

Set `WEKAN_LIVE_JIRA_SMALL_TEXT_ISSUE` for the read-only description
check. It edits text locally and compares paragraph size and placement
in panels, list items, expandable sections and table disclosures.
Fixture tests verify that missing examples fail the check.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/8a067541bb77e0607cc0c119d7eb8b246b2e2268">Keep small paragraphs in Jira Cloud descriptions</a>. Thanks to xet7.</summary>

Card details show small text in panels, lists and expandable sections,
including disclosures inside tables. Sync preserves the size when you
edit the text. Tests cover each container, sanitization and rejection
of unsupported sizes or placements.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/34ec3d1b70f9b0354943c64fe76d2e3cffd6fb1c">Verify milestone changes with Gitea and Forgejo</a>. Thanks to xet7.</summary>

With local Gitea 1.27.3 and Forgejo 17.0.3 servers, assigning and then
clearing a milestone moved the same WeKan card in both directions.
Syncing the origin first preserved the card ID and local note. A repeat
Sync created no duplicate. Regression tests also cover the return trip
with simulated GitHub and GitLab responses.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/b22eec11125faffa2723693eb33b1a5c2162460a">Move the existing card when a repository issue changes milestone</a>. Thanks to xet7.</summary>

GitHub, GitLab, Gitea and Forgejo Sync keep the original card until a
mapped destination confirms the move. Meteor tests with simulated
repository responses verify that assigning a milestone preserves the
card ID and local note and leaves a whole-repository copy independent.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/7a463544d140da88cb812d37ec0bf6525f56a45e">Map GitLab, Gitea and Forgejo issues without a milestone to a separate list</a>. Thanks to xet7.</summary>

Choose `milestone=none` in Board Sync or append `@none` to a GitLab
project or Gitea or Forgejo repository in Board or List Sync. Tests cover
multiple pages, missing milestone data and combining this filter with
numbered milestones on the same board.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/208d64c73c30de4491113b8f5e8880a543e39c76">Map GitHub issues without a milestone to a separate WeKan list</a>. Thanks to xet7.</summary>

Choose `milestone=none` in Board Sync or enter `owner/repo/none` in
Board or List Sync. The same repository can have separate lists for
numbered milestones. Tests cover lookup, overlapping mappings and
responses that omit the milestone field or include an assigned issue.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/b847ae06ef61cdfcd41a6b25382750c5a1f937c5">Keep existing cards when OpenProject reports conflicting page counts during Sync</a>. Thanks to xet7.</summary>

Sync stops before applying work packages if the last expected page
still advertises more results. Tests cover empty whole-project and
status lists and a saved query that reports another page after its
second and final expected result.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/46e99807ec003b577f30f093c7691357d136de00">Reject conflicting OpenProject page counts and links</a>. Thanks to xet7.</summary>

When OpenProject reports all rows received but still links to another
page, WeKan stops the work package import. Export skips version assignments
from such a catalog. Tests cover an empty project list, a second work
package page and a destination version catalog.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/a1275d76227964120bf068c175580e8817a2ae35">Read OpenProject hierarchy choices across pages</a>. Thanks to xet7.</summary>

Import, export and Sync now read later pages of a project's hierarchy
catalog. This lets WeKan match a choice to its parent branch even when
the two appear on separate pages. Tests cover duplicate labels, a
second-page selection and rejection of repeated or inconsistent pages.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/eb5ba998d700433cfffcd5c379c06d68661c45d9">Check linked OpenProject catalogs before writing custom choices</a>. Thanks to xet7.</summary>

Sync verifies hierarchy and version IDs against the current project's
linked catalog. It skips a selection when the catalog is unavailable
or incomplete. API export also rejects duplicate or mismatched hierarchy
IDs. Local tests verified branch selection with a URL prefix and matching
leaf names under different parents.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/1903bf1e2699be86ac041df78538cb81dc21989d">Respect OpenProject choice restrictions during write-back</a>. Thanks to xet7.</summary>

Sync checks every selection against the form's inline allowed values.
It skips a later edit if that edit would invalidate an earlier confirmed
change. Local tests cover catalogs under a URL prefix, optional clears,
form and save confirmations, and restricted choices.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/aae071374a819e28348e560df1dc3d7fc59baecd">Recheck OpenProject fields and choices before creating a work package</a>. Thanks to xet7.</summary>

When the preview returns a changed schema, API export skips a renamed,
missing or ambiguous field and its paired comment. It also skips a
selection that no longer resolves to the same destination IDs, even
when the preview echoes the submitted values.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/b0ba49c61c42b4cbdeaa13d9a8126415e03e47d6">Keep markup in OpenProject field comments</a>. Thanks to xet7.</summary>

When the schema declares a Formattable comment, WeKan keeps its raw
markup through import, Sync and JSON export. API export and write-back
require the form to confirm the matching comment type and value.
Only optional comments can be cleared.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/254d499970931e1e4f9be4001c9534dbd1e792ee">Import and export Jira custom version pickers</a>. Thanks to xet7.</summary>

Jira JSON preserves single and multiple version selections, including
explicit clears. API export looks up each name on the destination
create screen and uses its version ID. WeKan skips the entire field
when any selected version is unavailable or ambiguous.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/a4396f08046884b8098a8b52189d847f3f4b365c">Skip missing Jira selects on the destination create screen</a>. Thanks to xet7.</summary>

If an imported select or multi-select is missing, API export skips its
value or clear. A radio group, checkbox group or custom label field
with the same title stays untouched. WeKan dropdowns without a Jira
type can still populate compatible fields.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/277119ee9318ed15daa2ae71f57c83367fe3e881">Keep Jira radio buttons and checkboxes distinct from same-name dropdowns</a>. Thanks to xet7.</summary>

Jira JSON preserves the original control type when a card is exported
and reimported. API export matches each control to its own destination
options. If multiple writable fields have the same title and type,
WeKan skips the ambiguous field and exports the others.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/fb1ffdf998149b6eae99e3f2f42a410242f5a815">Apply Redmine changes when an imported issue moves before first Sync</a>. Thanks to xet7.</summary>

An imported issue keeps its card ID and local notes when it changes
status and the Redmine description stays the same. The first Sync can
update its title, tracker label, dates and completion even when the
issue was temporarily missing from a status list.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/5bc944339e3a372b942416b7b6361f5dc5f488e6">Keep imported Taiga files on first Sync and correct the move preview</a>. Thanks to xet7.</summary>

Taiga API imports record the attachment path and revision so Sync can
reuse the original copy. After a move between mapped statuses, preview
recognises unchanged files and reports a new revision when it appears.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/ba47fbef2450d6bde7975ab67a05d4ed5276aa5a">Reuse verified OpenProject attachments on first Sync</a>. Thanks to xet7.</summary>

When OpenProject supplies a complete attachment list and matching
content links, WeKan checks file sizes and supported checksums during
linked import. A work package moved between mapped statuses keeps its
existing file copies when their revisions match. This also works for
OpenProject installations under a URL prefix.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/0ed018c550e8b8d33f39f6f640b3ca01e43cf560">Check Jira Cloud attachment visibility across projects</a>. Thanks to xet7.</summary>

The read-only check now confirms that anonymous visitors can read the
public issue containing the restricted comment. An optional third file
checks that the signed-in account can read a private project, issue and
attachment while Jira denies anonymous access to all three.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/f60ef7d86db7511412dc85ffe3bf98ebd498bffe">Reuse imported Basecamp files after moving a card</a>. Thanks to xet7.</summary>

Basecamp imports now save the source, file ID and revision with each
downloaded attachment. Repeated references share one copy. Moving the
card between mapped columns before the first Sync keeps the original
WeKan file ID and avoids downloading the same revision again.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/2ca61f536fb7ccd970ab8a93515676ff6fc056cd">Keep Fizzy files and steps on the first Sync after import</a>. Thanks to xet7.</summary>

WeKan records the imported title, labels and a digest identifying each
copied file. Moving a renamed card between mapped columns keeps the same
card and file IDs. Clearing tags in Fizzy removes the imported labels,
and a local step edit survives a remote change to its completion status.

A local SeaweedFS check verified Fizzy's signed S3 redirect and the exact
bytes returned by storage. Public CDN verification remains in TODO.md.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/251abf4f033de90b20061538276099b8799a479f">Keep OpenProject field comments paired through JSON export and import</a>. Thanks to xet7.</summary>

Empty and cleared comments retain their field keys. When a field and
its comment share a name, JSON export restores that name in the schema
so a later API export can match the pair across projects. Local renames
remain intact.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/5040b1abce40fbefe475333ac25b39c04b06655a">Export same-name OpenProject fields and comments across projects</a>. Thanks to xet7.</summary>

New imports remember the shared name behind the distinct field and
comment labels. API export can now match the pair when destination
field numbers differ. Local renames take precedence. Older imports
keep their existing matching behavior.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/0b357fcc8f77ba94d11675a0ec13e0ccd5ed15eb">Keep OpenProject field names stable when a comment is missing</a>. Thanks to xet7.</summary>

Import and Sync use the schema to distinguish a field from a comment
with the same name even if the response omits the comment. API export
can match the pair while still skipping ambiguous destination fields.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/f93c32dc94427b07ce4edec294032b568577a9d6">Export comments with linked OpenProject fields</a>. Thanks to xet7.</summary>

API export now pairs comments with dropdown choices, versions, hierarchy
items, users and groups even when destination field numbers differ. If
the create form rejects the linked value, WeKan omits its comment too.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/97c175a694f449cccd9ea09160a2240d3de616ca">Export OpenProject scalar field comments and write back text edits</a>. Thanks to xet7.</summary>

API export pairs a comment with the destination field even when the
field number changes. Manual Sync checks the edit form and current
remote comment before writing. A concurrent change preserves the
remote value. Only optional comments can be cleared.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/2d9be46e007929ea96aa2912cb2c6ee58575c186">Sync comments attached to OpenProject custom fields</a>. Thanks to xet7.</summary>

Select Custom Fields to receive updates and clears for imported text
comments. Sync checks the comment key and field name. Comments cannot
fill ordinary text fields with the same name.
OpenProject JSON export keeps the pairing.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/11089268402a711793539401c9a57c7b0eedcf61">Apply Basecamp changes when imported cards move between columns</a>. Thanks to xet7.</summary>

Linked imports now distinguish open cards and to-dos from records with
no completion information. The first Sync can apply a rename, clear a
due date and mark a moved card complete. Server tests with simulated
responses verify that local step edits survive and an existing file
reference prevents a duplicate download.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/1f9e9e5d91f7a1ebc66566fa015bb3cf7c0039e0">Apply Asana changes when imported tasks move between sections</a>. Thanks to xet7.</summary>

The first Sync now uses imported values to apply renames and clear dates.
Server tests with simulated responses confirm that an inherited subtask
moves with its parent and keeps its local note. Both cards keep their IDs
and the other project's card stays unchanged.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/a8e1690abf283e06069833afb949e23afde93513">Apply ClickUp changes when imported tasks move to a closed status</a>. Thanks to xet7.</summary>

The first Sync now uses imported task values to apply renames and clear
selected dates. Server tests with simulated responses confirm that the
card keeps its ID, parent and local note. A shared task from another
workflow stays visible in the whole list and stays out of status moves.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/afda82e4cc0aa577ed4a193c61330c53cc195c37">Apply monday.com changes when imported items move between groups</a>. Thanks to xet7.</summary>

The first Sync can apply item and subitem renames, cleared dates and
completion changes. Server tests with simulated responses verify that
a move on the second page keeps both card IDs, the parent link and a
local note when the old group syncs first.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/7f7e249801fbf36b9a02a8dfdfe5bb94471119d1">Sync Linear labels and apply issue renames after import</a>. Thanks to xet7.</summary>

Select labels in List Sync to follow Linear label changes while keeping
local labels. Sync skips incomplete label lists. Server tests with
simulated responses verify that moving a renamed issue before the first
Sync preserves its card ID, local notes, parent and dependency.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/9648fce329cb55f83f1693545d4e720f0c254167">Apply Wrike changes when an imported task moves before the first Sync</a>. Thanks to xet7.</summary>

Sync now compares incoming changes with the original Wrike task values.
Server tests with simulated responses cover renaming a descendant task
and clearing its dates while moving it between statuses. The card keeps
its ID, parent and local notes, and the other folder stays independent.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/4397f2832cb9092e7bf127a18b2d0027e5d69b89">Apply Notion changes on the first Sync after import</a>. Thanks to xet7.</summary>

When a page moves between statuses, Sync can now apply a remote rename
and clear dates and tags while keeping local description edits. Server
tests with simulated Notion responses verify that the card keeps its ID
and relations even when the old status syncs first.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/19bcf9baef40a3974f1fa5435c2f395732c7d4e7">Keep local notes when a OneNote page moves before the first Sync</a>. Thanks to xet7.</summary>

WeKan remembers the title and description imported from OneNote. When
Graph keeps the page ID during a move, Sync applies a rename to the
existing card and keeps a local note. A server test with simulated Graph
responses also verified that a copy with a different ID gets its own
card and a temporarily hidden page stays in place.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/05c8f20430f2fc0f1d62a0edc8e15d1ac056e654">Accept Businessmap deadlines with offsets and keep imported cards linked across swimlanes</a>. Thanks to xet7.</summary>

Sync converts deadlines to UTC and keeps the original text for export.
A server test with simulated Businessmap responses moved a second-page
card before the first Sync. WeKan applied the new title and cleared the
deadline and labels. The card kept its parent, dependency and local note.
The completed checklist item kept its local title.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/bac408663d356176c5712e0f755d69e6dd071e9c">Accept Microsoft Planner timestamps and keep imported cards linked across bucket moves</a>. Thanks to xet7.</summary>

Sync now reads start and due dates with offsets, whole seconds or extra
fractional digits. Workbook exports keep the original timestamp text.
A server test with simulated Graph responses verified that the first
Sync applied a rename, completion and cleared labels and date. The card
kept its locally edited checklist item even when access to task details
was later denied.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/a8912556980f76d60dfcc2dbb13c381457d611cf">Update imported Quire comments in place when subtasks change status</a>. Thanks to xet7.</summary>

WeKan remembers Quire comment IDs and the original task values. The
first Sync can now apply a rename and clear a due date and labels.
A server test with simulated Quire responses moved a subtask between
completed statuses and reopened it. The card kept its parent, dependency
and local note, and the same comment received both edits.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/a731477eb1d00339316c6a1da79af2118218bf2d">Keep MeisterTask subtasks linked when they move before the first Sync</a>. Thanks to xet7.</summary>

The first Sync now uses imported values to apply a rename, completion,
and cleared labels and due dates to the existing card. A server test
with simulated MeisterTask responses verified the parent link, local
note and later title write-back. A new read-only check compares the
project import with two mapped sections that share a name.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/1fe9042cdc5310298df1642359428c1910680d7e">Keep Teamwork cards linked when tasks move before the first Sync</a>. Thanks to xet7.</summary>

WeKan now remembers the values and labels it imported from Teamwork.
When a task moves between mapped lists, the first Sync can apply a new
title and completion state, remove cleared dates and tags, and keep a
local subtask note. A server test with simulated Teamwork responses
also checked that later title edits go to the destination list.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/1f60da454a8808e80c16d0f09ab638f8183f5ccf">Keep local edits when imported Plane work items move</a>. Thanks to xet7.</summary>

New Plane imports remember the original fields and labels. A Meteor test
with simulated API v2 responses verified that a restricted read left the
card in place. Once visible, it moved to the renamed state with its ID,
local note and parent link intact. Sync also applied the new title and
completion flag and cleared the target date and imported label.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/bdce8371759cbb7332aa4bb241194a58a5b3dc68">Keep local notes when imported Todoist subtasks move</a>. Thanks to xet7.</summary>

Linked imports now use the same calendar day as Sync for scheduled
times without a timezone. A Meteor test with simulated Todoist responses
verified that a recurring subtask could move between same-name sections
before the first Sync. The card kept its ID, parent and local note while
picking up the new title and date.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/03d82631854c9b8ecd9890de80d5e89e6f69c918">Keep local notes when imported TickTick tasks move</a>. Thanks to xet7.</summary>

New TickTick imports save the original task values for the first Sync.
A Meteor test with simulated responses verified that a renamed task
moved between same-name columns with its original card ID and local
description. It also checked that clearing the due date and completing
the task worked together and that an unassigned task stayed in Tasks.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/54b39edec92c9fece043a49e4a086fcab3eeaa3e">Keep local edits when imported Azure DevOps work items move</a>. Thanks to xet7.</summary>

New imports remember the original work item fields and tags. A Meteor
test with simulated Azure DevOps responses verified that the first Sync
moved the same card and kept its local note and label. It also applied
a rename, replaced imported tags, cleared the due date and updated
completed hours and the completion flag.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/d538dca28581223155d9abcb9497347a14d6dfe3">Keep local notes when imported Jira and OpenProject cards move</a>. Thanks to xet7.</summary>

A rename and status change before the first Sync can now update an
imported card without conflicting with a local description edit.
Meteor tests with simulated Jira Cloud, Jira Data Center and OpenProject
responses verified that the original card moved after visibility returned.
Conflicting description edits still need review.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/f60d123f2c8ceafe69358285aeea7cb17f44fe15">Keep KanbanFlow edits when a task moves before its first Sync</a>. Thanks to xet7.</summary>

New API imports remember task titles and descriptions. A Meteor test with
simulated KanbanFlow responses synced the origin first and found the
renamed task on the second page of another column with the same name.
The original card kept its swimlane and completed local checklist item.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/f3b9db72671409d5acef2353f922c052b58ab5ee">Apply Zenkit edits on the first Sync after import</a>. Thanks to xet7.</summary>

New Zenkit API imports remember the original text, dates and imported
labels. A Meteor test with 101 simulated entries verified that a rename
and a cleared due date updated the same card. The card kept its local
label and dependency when it disappeared from the response and returned
in a different stage with the same name.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/add5b556414f3487993f9f9fbe0f3c3d8afbba59">Apply Microsoft Lists edits on the first Sync after import</a>. Thanks to xet7.</summary>

New API imports remember titles, descriptions and dates so changes in
SharePoint before the first Sync no longer cause false conflicts.
A Meteor test with simulated Graph responses verified that renaming an
item and clearing its due date updated the original card without writing
back. Later local edits sent one update with the expected item ETag.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/09aa09002219fd97d38d2c3b0d3cb282e63a0a2c">Apply YouTrack edits on the first Sync after import</a>. Thanks to xet7.</summary>

New imports remember the title, description and resolution state so a
source-only edit no longer triggers a conflict. Removing a tag in YouTrack
removes its imported label while keeping locally added labels. A Meteor
test with simulated API responses verified that the card and comment
retain their IDs after edits and that concurrent renames still need review.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/a46a3856be2fd8bccec05dc5253931c958dc36f2">Apply Taiga renames on the first Sync after import</a>. Thanks to xet7.</summary>

New Taiga API imports keep the initial title and description, including an
empty description. Sync can now distinguish a source rename from a local edit.
A local Taiga project confirmed that the first Sync updated a story, issue
and epic in place, kept a local note and accepted a changed issue description.
The list containing a story and its task stayed available for manual setup.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/651f237616680f058279adae85eaf655d0bc6d57">Import whole Taiga projects and suggest status mappings</a>. Thanks to xet7.</summary>

Taiga interpreted shared API options as a status filter and could reject
a project import. Only filtered Sync reads now apply that filter.
Importing an unchanged API document keeps the project ID and links cards
to their source references. Board Sync suggests unique user story, issue
and epic statuses. Lists containing tasks stay blank because tasks follow
the parent story or default column during import.

</details>

This release fixes the following database issue:

<details>
<summary><a href="https://github.com/wekan/wekan/commit/7a6483eb60c1ce0bfcf3cd55a9e5ea44e5000b4e">Retry startup checks interrupted by SQLite schema changes</a>. Thanks to xet7.</summary>

A concurrent schema change during a read could delay an upgrade check
for 24 hours. WeKan now retries the check once without repeating writes.
Replaying the recorded error against FerretDB verified that a board
missing its archived flag was repaired and the version check recorded.

</details>

This release fixes the following release packaging issues:

<details>
<summary><a href="https://github.com/wekan/wekan/commit/8a56095eb8bea17dfe1a58cc1c82712995b791a5">Reject leftover FerretDB state after BSD and musl startup checks</a>. Thanks to xet7.</summary>

The build now stops if the bundle still contains a root `state.json`
after shutdown, including files left by a previous run.

Restaged FreeBSD ARM64 ZIPs and single-file executables for v13.56
through v13.58 and v13.62 through v13.68 without that file. All other
archive entries retained their contents and permissions. Verified new
SHA-256 checksums for all twenty downloads. All ten executables reported
the expected version under FreeBSD 14.5 ARM64 in QEMU. The v13.56 and
v13.68 executables also passed health and sign-in checks with bundled
FerretDB.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/6e6ec5b40d12e79558f3c19ec7a58729eaa2b55b">Keep FerretDB test state out of BSD and Linux musl bundles</a>. Thanks to xet7.</summary>

Startup checks now write FerretDB's process UUID to a temporary
directory and remove it after the check. Single-file builds also skip
the root `state.json` left by earlier checks in older ZIPs.

Recovered the v13.67 Linux musl ZIPs and AppImages for ARM64 and
x86-64. All four passed health and sign-in checks in clean Alpine
containers, with x86-64 running under emulation. The downloads and
their checksums are staged locally for the maintainer to attach.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/60bf8f329d221cfc43ea553a16e0f59a7f8314b7">Count all thirteen staged v13.67 downloads in release checks</a>. Thanks to xet7.</summary>

Recovery scans now flag the missing Intel Mac ZIP and the four Linux
and Mac single-file builds even before any part of them is published.
Offline inventories include the staged FreeBSD ARM64 pairs for v13.67
and v13.68. A partial Intel Mac or Win32 upload also identifies a ZIP
that needs its matching checksum. A simulated scan counted all thirteen
recovered downloads only after their required checksums were present.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/94e409c5e9516fd25f40ee5c3620b22e67f82289">Verify the recovered v13.67 Mac disk images</a>. Thanks to xet7.</summary>

The packager now mounts each writable image inside its temporary
directory so builds can run without write access to `/Volumes`.
Rebuilt the Apple Silicon and Intel disk images from the recovered
macOS ZIPs. Both images passed checksum and disk verification. Mounted
read-only, each contained the Applications shortcut and an ad-hoc signed
app that served the sign-in page with bundled Node.js and FerretDB.
The Intel app ran under Rosetta on Apple Silicon.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/632be46ddcd06f2aff367621e56b0052781b4935">Include the MongoDB Database Tools in Intel Mac ZIPs</a>. Thanks to xet7.</summary>

The mac-x64 build now fetches the published mac-amd64 tools. A backup
and restore with the recovered v13.67 ZIP's tools preserved a sample
document. Both the ZIP and single-file executable passed checksum and
HTTP checks under Rosetta on Apple Silicon. The executable passed 22
Chromium checks. Its initial SQLite schema check needed a forced recheck,
which completed successfully. The automatic retry is in the next release.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/bef12fd38c7d11f9aff7df3e59d9fb5aece1fadd">Verify the recovered v13.67 macOS ARM64 packages</a>. Thanks to xet7.</summary>

Rebuilt the ZIP and single-file executable from the published amd64
ZIP and verified both SHA-256 checksums. On Apple Silicon both started
with bundled FerretDB and returned HTTP 200 for `/`, `/healthz` and
`/sign-in`. The ad-hoc signed executable passed all 22 Chromium checks
with the release workflow's polling interval and attachment directory.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/81a004e2a7ddf09a0f13a2e4aa9257c7caf14665">Recover the v13.67 x86_64 and aarch64 glibc AppImages</a>. Thanks to xet7.</summary>

Repacked the verified Linux ZIPs and checked both AppImages against
their SHA-256 and MD5 files. Both served `/healthz` and `/sign-in`
on Ubuntu 24.04 with bundled FerretDB. The x86_64 test used emulation.

One ARM64 startup logged a SQLite schema change during the card
migration. A fresh database passed the schema check and retained
the completion marker across a restart.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/d48b53047be26507bc34d6e4a0e961f6d6109457">Verify the recovered v13.67 Linux ARM64 packages</a>. Thanks to xet7.</summary>

Rebuilt the ZIP and single-file executable from the published amd64
ZIP and verified both SHA-256 checksums. On ARM64 Ubuntu 24.04, both
packages started with bundled FerretDB and returned HTTP 200 for
`/`, `/healthz` and `/sign-in`. The executable also passed all 22
Chromium tests covering board membership, attachments and startup.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/8a24d32e14e7a3c704bc79154c1b10b45ed56cb9">Verify the recovered v13.67 Linux amd64 executable</a>. Thanks to xet7.</summary>

The executable built from the published ZIP passed its SHA-256 check
and started with bundled FerretDB under x64 emulation on Ubuntu 24.04.
Chromium verified sign-in, board membership and attachment handling,
including a byte-for-byte comparison after download.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/80ed6be700794574dd9ed45b2ccb5139e9992296">Verify the recovered v13.67 and v13.68 FreeBSD ARM64 packages</a>. Thanks to xet7.</summary>

All four packages matched their SHA-256 checksums and served health and
sign-in with FerretDB 1.135.0 on FreeBSD 14.5 ARM64 in QEMU. Both
extracted ZIPs loaded the native bcrypt and Argon2 modules.

</details>

Thanks to above GitHub users for their contributions.

# v13.69 2026-12-17 WeKan ® release

**In short:** The recovered v13.66 **RISC-V Snaps** for WeKan and Ondra
passed startup checks. Both served the sign-in page with bundled FerretDB.
Snap startup now repairs older OAuth and Sandstorm indexes that could
still cause repeated restarts after upgrading to v13.68.

This release fixes the following Snap issues:

<details>
<summary><a href="https://github.com/wekan/wekan/commit/6d147a06b359a2de9df3cf5d7924cecce864625b">Repair legacy sign-in provider indexes on Snap startup</a>. <a href="https://github.com/wekan/wekan/issues/7037">#7037</a>. Thanks to markusst1982 and xet7 !</summary>

Meteor registers provider IDs separately from password tokens. The Snap
now repairs missing sparse options on nine built-in provider indexes
while preserving unique IDs and leaving custom indexes alone.

</details>

This release fixes the following release packaging issues:

<details>
<summary><a href="https://github.com/wekan/wekan/commit/b63893068102bae4ccfb38a2bc7e1fa9e6421f46">Verify the recovered v13.66 RISC-V Snaps</a>. Thanks to xet7.</summary>

Both packages include the v13.66 database selection fix. They matched
their SHA-256 checksums and served health and sign-in on Ubuntu 24.04.5
RISC-V in QEMU. AppArmor enforced both service profiles, and each
desktop entry used its own brand’s launcher.

</details>

Thanks to above GitHub users for their contributions.

# v13.68 2026-12-17 WeKan ® release

**In short:** A typo in a card member or assignee ID sent through the
REST API no longer locks the caller out of WeKan.
The recovered v13.66 **FreeBSD ARM64** ZIP and single-file
executable passed startup checks. Both served the sign-in page with
bundled FerretDB. **Release All Missing** now checks the tagged Node.js
version to detect skipped FreeBSD ARM64 builds.

This release fixes the following REST API issue:

<details>
<summary><a href="https://github.com/wekan/wekan/commit/56652bd5e1962febae35e6c399ac4bde6747a438">Reject unknown card member and assignee IDs without disabling the caller</a> (<a href="https://github.com/wekan/wekan/issues/7038">#7038</a>). Thanks to MaxWeissenborn and xet7 !</summary>

Single-card creates and updates return HTTP 400 with the refused values.
Bulk requests report the error for each affected card. Naming an existing
user who has never belonged to the board still triggers the security check.

</details>

This release fixes the following release packaging issues:

<details>
<summary><a href="https://github.com/wekan/wekan/commit/05c1ea48c1ecf693a51fcf0b8b8a9f93e99058f7">Detect skipped FreeBSD ARM64 builds from the release tag</a>. Thanks to xet7.</summary>

Starting with v13.67, Release All Missing checks for both FreeBSD ARM64
packages and checksums when the release uses Node.js v26.15.0. It stops
if it cannot read the tagged runtime version.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/0b6dfc2e5e3a0a0e20d2e7ade836ede0e1e6f664">Verify the recovered v13.66 FreeBSD ARM64 packages</a>. Thanks to xet7.</summary>

Both packages matched their SHA-256 checksums and served health and
sign-in on FreeBSD 14.5 ARM64 in QEMU. The extracted ZIP also loaded
the native bcrypt and Argon2 modules. The
<a href="https://github.com/wekan/wekan/commit/7617b9c8405278005fbc8c8cd3d6d8a7864fa57e">release recovery check</a>
detects both missing packages even when the hosted job skipped all uploads.

</details>

Thanks to above GitHub users for their contributions.

# v13.67 2026-12-17 WeKan ® release

**In short:** The recovered v13.65 **FreeBSD ARM64** packages and
**RISC-V Snaps** passed startup checks. All four served the sign-in
page with bundled FerretDB. The **Snap** now repairs older FerretDB
account indexes that caused WeKan to restart repeatedly after an update.

This release fixes the following Snap issues:

<details>
<summary><a href="https://github.com/wekan/wekan/commit/4908e1469923da0e0f6ce2f0d74d8a94fedb5a0d">Repair legacy FerretDB account indexes before Meteor starts</a>. <a href="https://github.com/wekan/wekan/issues/7037">#7037</a>. Thanks to markusst1982 and xet7 !</summary>

Older FerretDB versions omitted the sparse option on account indexes.
When the bundled database rejects a matching Meteor index with error 85,
the Snap rebuilds it with the requested options. User documents stay intact.

</details>

This release fixes the following release packaging issues:

<details>
<summary><a href="https://github.com/wekan/wekan/commit/5246b25e10e00a761d89e3bde37fe276151e799f">Verify the recovered v13.65 RISC-V Snaps</a>. Thanks to xet7.</summary>

WeKan and Ondra matched their SHA-256 checksums and served health and
sign-in on Ubuntu 24.04.5 RISC-V in QEMU. AppArmor enforced both service
profiles. Each desktop entry used its own brand’s launcher.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/b39f14b3aafed7ac9399e7179a089d696e948393">Verify the recovered v13.65 FreeBSD ARM64 packages</a>. Thanks to xet7.</summary>

Both packages matched their SHA-256 checksums and served health and
sign-in on FreeBSD 14.5 ARM64 in QEMU. The extracted ZIP also loaded
the native bcrypt and Argon2 modules.

</details>

Thanks to above GitHub users for their contributions.

# v13.66 2026-12-17 WeKan ® release

**In short:** The recovered v13.64 **FreeBSD ARM64** ZIP and single-file
executable passed startup checks. Both served the sign-in page with
bundled FerretDB. **Release All Missing** now detects the skipped
v13.65 FreeBSD ARM64 packages. Snap startup now includes the running
database when comparing MongoDB and FerretDB after migration.

This release fixes the following Snap issues:

<details>
<summary><a href="https://github.com/wekan/wekan/commit/951c1187ea3aaa97f49403c377465a9a3f99fbde">Keep live database results readable during Snap startup</a>. <a href="https://github.com/wekan/wekan/issues/7037">#7037</a>. Thanks to markusst1982 and xet7 !</summary>

A status message made the comparison ignore the running database.
With the reported data, WeKan now recognizes FerretDB as the newer
copy and no longer claims a merge happened when none ran.

</details>

This release fixes the following release packaging issues:

<details>
<summary><a href="https://github.com/wekan/wekan/commit/d4f14da46873a0595f813c6d74ca88e0301709f8">Detect missing v13.65 FreeBSD ARM64 packages</a>. Thanks to xet7.</summary>

Release All Missing checks for the standard ZIP, single-file executable
and both checksums even when the hosted job skipped all uploads.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/c4b6d36a47a5f5d10d89debc515a3a34286f627d">Verify the recovered v13.64 FreeBSD ARM64 packages</a>. Thanks to xet7.</summary>

Both packages matched their SHA-256 checksums and served health and
sign-in on FreeBSD 14.5 ARM64 in QEMU. The extracted ZIP also loaded
the native bcrypt and Argon2 modules.

</details>

Thanks to above GitHub users for their contributions.

# v13.65 2026-12-17 WeKan ® release

**In short:** The v13.63 **FreeBSD ARM64** packages and v13.63 and v13.64
**RISC-V Snaps** passed startup checks.
**Release All Missing** detects skipped FreeBSD ARM64 packages
for v13.62 through v13.64.
Three recovered v13.58 **Windows** executables passed checksum checks.
**KanbanFlow** import and Sync reject incomplete task pages.
**Jira** imports preserve explicitly cleared custom fields.
**YouTrack**, **TickTick** and **Azure DevOps** prefill Sync.
TickTick, KanbanFlow, **Fizzy**, **Kanboard**, **Focalboard** and
**Businessmap** suggest columns.
**Basecamp** suggests lists and columns.
**monday.com** suggests groups. **Todoist**, **Asana**, **MeisterTask**
and **OneNote** suggest sections. **Teamwork** and **Planka** suggest lists.
**Microsoft Planner** and **Vikunja** map buckets. **Deck** maps stacks.
**Plane**, **Linear**, YouTrack, **ClickUp**, **Quire**, **Wrike**,
**Notion**, **Redmine**, **Zenkit** and Azure DevOps suggest workflow states.
**Checklists** show date ranges and support ordering through the REST API.

This release adds the following new feature:

<details>
<summary><a href="https://github.com/wekan/wekan/commit/f65d57ea8f5ee556a9950b5e378b591883345c24">Set checklist start dates and order checklists over REST</a>. Thanks to rmb82 and xet7.</summary>

A checklist can start while another is still in progress. Its header shows
the start and due dates together, and integrations can read both dates
without guessing when each step begins. New checklists created over REST
go last unless the caller supplies a position. Tests cover clearing dates,
rejecting reversed ranges and moving a checklist with a fractional position.
Fixes [#7035](https://github.com/wekan/wekan/issues/7035).

</details>

and fixes the following import and sync issues:

<details>
<summary><a href="https://github.com/wekan/wekan/commit/5116ba0aa85cae48b2c36fd52250f77afdf8e598">Keep long OpenProject custom field text intact</a>. Thanks to xet7.</summary>

Import, JSON export and Sync preserve String and Formattable values
up to 65,536 UTF-16 code units per field. Import reports longer values
and Sync leaves existing card text alone.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/5d7a09c3d1685796fac3eadca0e461e376c2fbfb">Skip ambiguous column suggestions in Board Sync</a>. Thanks to xet7.</summary>

Board Sync leaves configured lists blank. It skips imported column
suggestions when another writable list already uses the target or
has the same suggestion. Archived lists do not block a match.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/461fa40cbe5a6fb0062b0486f46210e07088de61">Suggest Vikunja buckets after API import</a>. Thanks to xet7.</summary>

WeKan keeps the first unfiltered manual Kanban view's bucket order
and limits when every task has a confirmed bucket. Same-name buckets
stay separate. Without complete assignments, tasks remain grouped by
completion. Sync can match imported comments by ID.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/b845aa70765201d6695ac008330e1f1bc7c9a023">Suggest Focalboard view columns after API import</a>. Thanks to xet7.</summary>

Board Settings and List Sync use the grouping field and option IDs
to keep same-name columns separate, including empty columns. Sync
can match imported comments and checkboxes by their block IDs.
Editing the fetched JSON clears the suggestions.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/26b651440d9f6f3c1864cb26cb17480c15059316">Keep Zenkit import fields separate from stage filters</a>. Thanks to xet7.</summary>

Selecting fields during import no longer filters the collection by
stage. Board Settings and List Sync suggest stage IDs, even when
categories share a name. An empty selection gets its own filter.
Missing fields and multiple selections stay unmapped.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/cece0bfab7c5f8b211bd466a729bb06d19e0e9a2">Suggest Kanboard columns after API import</a>. Thanks to xet7.</summary>

Board Settings and List Sync suggest the server, project and column
IDs, including empty columns. Columns with identical titles keep
their own cards and work-in-progress limits. Editing the fetched JSON
clears the suggestions.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/b06268c4bc11f7a1bbdc7da4a2b7c9a69aee24e3">Suggest Planka lists after API import</a>. Thanks to xet7.</summary>

Board Settings and List Sync suggest the server, board and list IDs.
Lists with the same name stay separate. Sync can match imported
comments, task lists and tasks by ID, including legacy Planka tasks.
Editing the fetched JSON clears the suggestions.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/8c6b66fe90ae983dc567c8a316ed681d8e97d6b8">Suggest Nextcloud Deck stacks after API import</a>. Thanks to xet7.</summary>

Board Settings and List Sync suggest the instance, board and stack IDs.
Stacks with the same title keep separate mappings. Empty stacks get
suggestions too. Editing the fetched JSON clears the suggestions.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/225442dee87c7e0dbe99e01fe71b67dea5219e8c">Suggest Fizzy columns after API import</a>. Thanks to xet7.</summary>

Board Settings and List Sync suggest the account, board and confirmed
columns, including empty columns and those with identical names. Sync
can match imported steps and comments by ID. Editing the fetched JSON
clears the suggestions.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/cbd2c1253ca5bdaa7cc32831c1abd38927e86f0b">Suggest Redmine status filters after API import</a>. Thanks to xet7.</summary>

Board Settings and List Sync suggest the imported server and project.
Lists get a filter when their issues share one status ID unique to the
list. Conflicting IDs leave the filter blank. The temporary Sync
credential store accepts only Jira and OpenProject sign-ins.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/61fc7f74f0a266da56c927e53bfb7a198101c002">Keep Basecamp list and step IDs after API import</a>. Thanks to xet7.</summary>

Card columns and to-do lists with the same name stay separate.
Sync can match comments and complete checklists by their Basecamp IDs
even when steps arrive out of order. Editing the fetched JSON clears
the automatic suggestions.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/2afdd4248b9732b2cfbccb00931f3d067056da6f">Keep Notion status option IDs after API import</a>. Thanks to xet7.</summary>

Board Settings and List Sync suggest the original data source and
status options, including empty lists. The mappings use option IDs so
renamed and same-name statuses stay separate. Lists with conflicting
or missing status IDs get no status suggestion.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/180a31e4a069ccafae54fe33fec352e59308326d">Keep Wrike custom statuses separate after API import</a>. Thanks to xet7.</summary>

When multiple statuses share a category such as Active, each gets a
list with its status ID. Board Settings and List Sync suggest the folder
and status mappings. A Chromium test with a local Wrike fixture confirmed
that moving a subtask between statuses kept its card ID, parent and local
note even when the old list synced first.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/0144a275c40cf4405475f2340f075110d12b6356">Suggest OneNote sections after a Microsoft Graph import</a>. Thanks to xet7.</summary>

Board Settings and List Sync use the notebook and section IDs to keep
same-name sections in nested groups separate. Editing the fetched JSON
or importing a ZIP leaves the board unlinked.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/62d1e2c830dd0f24b788ef9bd0f35af20686074f">Keep Businessmap columns, comments and subtasks linked for Sync</a>. Thanks to xet7.</summary>

Board Settings and List Sync suggest the original board and column IDs
even when columns share a name. Imports keep comment IDs and match
complete subtask lists by ID so Sync can reuse the imported items and
recognize local edits.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/61cc181d62a06f926c2c6b0dcdb9675793ad62e3">Keep Microsoft Planner buckets and checklist items linked for Sync</a>. Thanks to xet7.</summary>

Board Settings and List Sync suggest the original plan and bucket,
including buckets with duplicate names. For complete checklists, import
uses the same item IDs as Sync and records the original values so Sync
can recognize local edits.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/a3b14c2eec10a590f547a71b226991a6f7c2abda">Suggest Quire status mappings after API import</a>. Thanks to xet7.</summary>

Board Settings and List Sync use Quire’s numeric status values, including
zero, to distinguish lists with the same status name. The import skips a
suggestion if a task in the list lacks a valid status value.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/8ed066d758805a2527d3dabdd7cb7c52c00f23d5">Keep Teamwork task list IDs for Sync after API import</a>. Thanks to xet7.</summary>

Board Settings and List Sync suggest the original project and task lists,
including empty lists and lists with duplicate names. Chromium tests with
the API fixture confirmed that Sync updates a renamed task on its original
card. Firefox tests in Docker also covered project import, subtask Sync
and write-back of titles and completion.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/0b3e63a87eac532c2bd96b4390e263985e063a00">Suggest MeisterTask sections in List Sync and Board Settings</a>. Thanks to xet7.</summary>

Importing a fetched project keeps the project and section IDs so lists
with the same section name stay separate. Editing the JSON before import
drops the suggestions. The import does not save the access token.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/2096bda50454965349fcdb8f7027c18e4d3bce66">Keep the selected project when importing a fetched board</a>. Thanks to xet7.</summary>

The import form now carries the project and server into List Sync and
keeps the original item IDs on imported cards. The API token stays out
of the board import request. Editing the fetched JSON clears the link.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/b353608e9b729982d27e374154f52b514711f6e9">Start board mapping from the imported project</a>. Thanks to xet7.</summary>

Board Settings preselects the imported YouTrack, TickTick or Azure DevOps
project, or the Microsoft Lists site and list. Enter a token to look up
workflow states, columns or choices. Switching providers clears the
previous selection.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/d72d903d0b87a5a5a810bc61c5d7d850975f8628">Match imported Plane lists to workflow states</a>. Thanks to xet7.</summary>

Board Settings and List Sync suggest the original Plane state for each
imported list. Cards use the same project and state IDs for Sync. States
with identical names stay separate. A list containing items with unknown
states gets no state suggestion.

[Chromium tests with Plane v1 and v2 fixtures](https://github.com/wekan/wekan/commit/02ee940b3acb3b7ba56dd569e5364c9d41bb85be)
verified that a child kept its card ID, parent and local color after a
state rename and a move with the old list synced first. The card stayed
in place when the API stopped returning it.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/8166be7fa8f37463795bc63a4573abd7cc88764a">Suggest TickTick columns in Board Settings and List Sync</a>. Thanks to xet7.</summary>

TickTick imports keep the column ID for each list, including columns with
the same name. The fallback Tasks list for unassigned tasks and unknown
columns has no column suggestion.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/bd51fb3fa66cc88e9bcf3f3dd7fa04125bda68b8">Match Azure DevOps lists by work item type and state</a>. Thanks to xet7.</summary>

Board Settings and List Sync suggest separate mappings when different
work item types share a state name. The import skips suggestions for
states it cannot confirm in the project's workflow metadata.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/b3427e1365744e880ffadb5b4827379ff7784dd9">Suggest YouTrack workflow states for imported lists</a>. Thanks to xet7.</summary>

List Sync and Board Settings use field and state IDs to distinguish
states with the same name. An explicitly empty state gets its own choice.
Missing values and ambiguous workflow fields leave the mapping open.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/0bbeb040a89dfbfb06929438835eca4d95f6b4e8">Suggest Linear team and workflow state mappings after import</a>. Thanks to xet7.</summary>

List Sync and Board Settings use the team and state IDs from a fetched
Linear board. Imported cards keep their issue IDs. Lists with the same
state name stay separate, and editing the JSON clears the suggestions.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/c0a1f17344e8b8a9a04e3d5957bbc707e470e3fe">Suggest Todoist sections after API import</a>. Thanks to xet7.</summary>

List Sync and Board Settings distinguish sections with the same name by
their IDs. A section named Inbox gets its own list. Project discussions
and tasks outside active sections stay in the default Inbox.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/d7880e69cfeaa21aef3702f7e083660907801173">Suggest active monday.com groups after API import</a>. Thanks to xet7.</summary>

List Sync and Board Settings use group IDs to distinguish groups with
the same name. Imported subitems keep their parent link and use the
same group as their parent.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/a4f2f6f6343eeeab0d04ad511ffa56c448e49b97">Keep Asana subtasks in the selected project's sections</a>. Thanks to xet7.</summary>

When a subtask has no membership in the selected project, import follows
the nearest ancestor that does. Subtasks with their own section keep it.
List Sync and Board Settings suggest the imported section IDs.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/f285839af358a8d3a7c88e244fc3ad1300090b00">Suggest ClickUp statuses for tasks in their home list</a>. Thanks to xet7.</summary>

List Sync and Board Settings suggest a status when the selected ClickUp
list confirms its ID and every task in the column belongs to that home
list. Columns with shared tasks or missing home list IDs stay visible
without a status suggestion.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/8c8a2cb99b463e5974b4e8bd665f7ff630e6a465">Stop KanbanFlow imports and Sync on incomplete task pages</a>. Thanks to xet7.</summary>

WeKan checks that each continuation page matches the requested column
and swimlane. Missing or ambiguous pages, repeated cursors and unfinished
reads at the page limit now stop the operation before it applies changes.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/e13715fb3d515d0d6390be54ef49c906af9aa950">Suggest KanbanFlow column mappings across swimlanes</a>. Thanks to xet7.</summary>

After a direct API import, List Sync and Board Settings use the original
board and column IDs. Columns with identical names stay separate, and
cards in the same column share a mapping across swimlanes.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/277b5636472ede4405c151ae8f074c77f89755cb">Preserve empty Jira select and radio fields</a>. Thanks to xet7.</summary>

Jira import keeps explicit nulls in single-select, multi-select and radio
fields as empty selections. They survive Jira JSON transfers. API export
clears only writable, optional fields and skips omitted source fields.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/5fcf9769f95401db2e89bdd1269c7b533735fab8">Keep cleared Jira custom fields distinct from omitted values</a>. Thanks to xet7.</summary>

Jira import and JSON export preserve explicit nulls for number, URL,
single-line text, date and date-time fields. Numeric zero stays zero.
API export can carry these clears to writable, optional fields.

[Verified board and list JSON exports](https://github.com/wekan/wekan/commit/5dbd33e8f5b04c2a9b5762566b954c70090e6e62)
with a running WeKan server. Reimport preserved nine cleared fields on
one card and a zero with all other fields omitted on another.

</details>

This release updates build recovery and records completed verification:

<details>
<summary><a href="https://github.com/wekan/wekan/commit/3dbd74f530b65ea6870b79fa2ad7f0d6996a4926">Verify the v13.58 Windows single-file checksums</a>. Thanks to xet7.</summary>

On macOS, the patched workflow step accepted the staged x64, ARM64 and
x86 executables. It rejected a changed file and a mismatched filename
for each target. The regression test now hashes binary data and checks
the Git Bash output format for all three targets.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/7e85f06c77583fc62b54f31b8f64a7b6a01c0188">Detect missing FreeBSD ARM64 packages for v13.62 through v13.64</a>. Thanks to xet7.</summary>

Release All Missing now checks for the standard ZIP and single-file
executable even when the hosted build skipped both. Rebuilding requires
the verified FreeBSD ARM64 Node.js v26.15.0 runtime to be published.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/fd27b5078d193cfa181b29e88bedbdf3d771401a">Verify the recovered v13.63 FreeBSD ARM64 packages</a>. Thanks to xet7.</summary>

Both packages matched their SHA-256 checksums and served health and
sign-in with bundled FerretDB on FreeBSD 14.5 ARM64 in QEMU. The extracted
ZIP also loaded the native bcrypt and Argon2 modules.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/f89048d88535f18e46c1a3aae6ab75d4202b4f1b">Verify the recovered v13.64 RISC-V Snaps</a>. Thanks to xet7.</summary>

The recovered WeKan and Ondra packages matched their SHA-256 checksums.
Both served the health endpoint and sign-in page with bundled FerretDB
on Ubuntu 24.04.5 RISC-V in QEMU. AppArmor enforced both service
profiles and each package registered its desktop launchers.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/5cac89e25684f36f2f43652307b34eaea2eaec17">Verify the recovered v13.63 RISC-V Snaps</a>. Thanks to xet7.</summary>

WeKan and Ondra both served health and sign-in with bundled FerretDB on
Ubuntu 24.04.5 RISC-V in QEMU. AppArmor enforced both service profiles,
and each package registered its desktop launchers.

</details>

Thanks to above GitHub users for their contributions.

# v13.64 2026-12-16 WeKan ® release

**In short:** The recovered **RISC-V Snaps** for v13.61 and v13.62
passed startup and desktop registration under strict confinement on Ubuntu.
Imported **YouTrack** boards can retain their Sync source.
With self-registration off, only site admins can invite people to register
unless an admin explicitly enables domain invitations.

This release fixes the following registration issue:

<details>
<summary><a href="https://github.com/wekan/wekan/issues/7034">#7034</a> <a href="https://github.com/wekan/wekan/commit/b0e8cf42058cd3d97b544a0985dfafbb512d877d">Require permission to invite new accounts</a>. Thanks to titver968 and xet7.</summary>

To keep allowing members to invite new accounts after upgrading, tick the
checkbox beside the invitation domain in Admin Panel / Settings / E-mail
and save. Members need a verified address at that exact domain. Password
and OIDC signup also check the sender's current permission for older codes.
Board invitations to existing users are unchanged.

</details>

This release records completed build verification:

<details>
<summary><a href="https://github.com/wekan/wekan/commit/96d3bd11ad3630e10c1360734c5396566bb5ffb4">Verify recovered v13.61 RISC-V Snaps</a>. Thanks to xet7.</summary>

Both packages matched their SHA-256 checksums. On Ubuntu 24.04.5 RISC-V,
both started bundled FerretDB, served health and sign-in under enforced
AppArmor profiles, and registered their desktop launchers.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/a4d560081ec55971ae939526b92175e35758b5dd">Verify recovered v13.62 RISC-V Snaps</a>. Thanks to xet7.</summary>

The recovered WeKan and Ondra packages include the semver security update.
Both matched their SHA-256 checksums, served health and sign-in with bundled
FerretDB under enforced AppArmor, and registered their desktop launchers
on Ubuntu 24.04.5 RISC-V.

</details>

This release fixes the following import and sync issue:

<details>
<summary><a href="https://github.com/wekan/wekan/commit/56a3b0f38b3e0f4a02e673282b81e4a1974a0ebf">Keep YouTrack API import sources on boards</a>. Thanks to xet7.</summary>

The board schema now accepts the YouTrack project and server recorded by
API import. A Chromium test against a fresh build verified that the
import keeps the issue ID and that List Sync receives the saved source.

</details>

Thanks to above GitHub users for their contributions.

# v13.63 2026-12-16 WeKan ® release

**In short:** WeKan checks the destination before saving a **template**.
Domain sharing and automatic organization membership now
require a **verified email address**. The recovered **RISC-V Snaps** for
v13.60 passed startup and desktop registration under strict confinement.

This release fixes the following CRITICAL SECURITY ISSUES:

<details>
<summary><a href="https://github.com/wekan/wekan/commit/70b778a6da814fbb202741813a45d944c454292f">Prevent profile changes from redirecting template saves to private boards</a>. Thanks to Subhan1794 and xet7.</summary>

[TemplatePointerBleed](https://wekan.fi/hall-of-fame/templatepointerbleed/)
([GHSA-f3jc-rx74-57pg](https://github.com/wekan/wekan/security/advisories/GHSA-f3jc-rx74-57pg)).
Before saving a card or board as a template, WeKan checks that the user
administers the template container and that the swimlane belongs to it.
Admin Panel → Problems records blocked attempts to change template
references directly through the user profile.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/f0983ca1d89d3022782e045b00ebaf2d9508d53c">Require verified email addresses for domain shares and organization signup</a>. Thanks to Subhan1794 and xet7.</summary>

[DomainProofBleed](https://wekan.fi/hall-of-fame/domainproofbleed/)
([GHSA-mprq-vg65-wjvw](https://github.com/wekan/wekan/security/advisories/GHSA-mprq-vg65-wjvw)).
WeKan now checks each email address separately before showing private
boards shared with its domain or adding a user to an organization at
signup. Administrators should review existing memberships in organizations
that used domain auto-add. Ordinary signups and board listings can include
unverified addresses, so filtering them does not trigger a security alert.

</details>

This release updates the following dependencies:

<details>
<summary><a href="https://github.com/wekan/wekan/commit/6cb112f6580e432338f48a1b448dbcabd71689f6">Update semver in Meteor release bundles</a>. Thanks to dellalibera and xet7.</summary>

The release build updates Meteor's server dependency before npm installs
it and raises bundled copies to the fixed version in their own major.
The [upstream advisory](https://github.com/advisories/GHSA-rfgr-cjwv-66j6)
lists 5.7.3, 6.3.2 and 7.8.6 as the fixes for CVE-2026-137201.

</details>

This release records completed build verification:

<details>
<summary><a href="https://github.com/wekan/wekan/commit/469773b77080d6241e9661eec42ef7a8f4e2a1d2">Verify the v13.60 RISC-V Snaps under strict confinement</a>. Thanks to xet7.</summary>

In Ubuntu 24.04.5 on RISC-V, snapd installed both rebuilt packages.
Both services ran under enforced AppArmor profiles, served health and
sign-in, and registered the desktop launchers for their respective brands.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/dc7e1a5446382acd66594125ec07dc65934f0a73">Verify PDF preview navigation in a Linux ARM64 single file</a>. Thanks to xet7.</summary>

The upload, navigation and reopening test passed in Chromium against a
single-file executable rebuilt from the released v13.59 Linux ARM64 ZIP.
The same test passed against the published ARM64 Docker image.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/858923f99df0a89bcba462043e2a836ee3e64683">Use typed values in Caddy WeKan history replay filters</a>. Thanks to xet7.</summary>

History replay accepts typed BSON scalar comparisons and rejects invalid
snapshot keys before writes. The focused replay tests passed and the
local CodeQL SQL injection query reported zero findings. The December 16
hosted report also confirmed closure of history alert 199 and webhook
alert 207.
[Caddy WeKan fix](https://github.com/wekan/caddy-wekan-plugin/commit/d802bc1b1efd9f2d8a138adec53bcb8eeda4ae6c)

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/5eba8118c6e53f7dfd2ca24996f8031d9082e891">Keep distribution APT sources during release retries</a>. Thanks to xet7.</summary>

When the build runner retries its package index update, it moves aside
only the known third-party source files. Ubuntu and Debian keep their
distribution sources, so QEMU and other build dependencies remain
available on the fallback attempt. The
[update treats partial refreshes as failures](https://github.com/wekan/wekan/commit/f85e7ae4d96a8c4a253e628a87bca4e4e4f5156f).
In Ubuntu 24.04, the fallback moved the unavailable source aside, kept
the Ubuntu source file byte-identical, and installed QEMU utilities.
The [v13.62 NetBSD x64 job](https://github.com/wekan/wekan/actions/runs/49776394038/job/153355942847)
passed host QEMU setup and guest startup with the released QEMU preinstall
change. The public ZIP matched its SHA-256 file and passed an archive
integrity check.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/dc1e5b3f7e5376b9b8caecb1f5a9feeb3e637530">Verify default startup of staged v13.54 LoongArch packages</a>. Thanks to xet7.</summary>

The staged ZIP and single-file executable passed SHA-256 verification.
Both started with bundled FerretDB and default Node settings in a Debian
LoongArch QEMU guest and served the health and sign-in endpoints. The ZIP
also passed its archive integrity check.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/41f2f34feec9730c5ce2eaaa87e097cf175fb237">Verify recovered v13.62 FreeBSD ARM64 packages</a>. Thanks to xet7.</summary>

The ZIP and single-file executable served health and sign-in with bundled
FerretDB on FreeBSD 14.5 ARM64. Both matched their SHA-256 checksums, and
the ZIP passed its archive integrity check. The runtime npm audit found
zero advisories after updating semver.

</details>

Thanks to above GitHub users for their contributions.

# v13.62 2026-12-16 WeKan ® release

**In short:** Assigned-only members can no longer delete or restore
**whole lists**. BSD builds refresh QEMU packages before starting a guest.
The recovered **LoongArch** executables for v13.55 and v13.56
passed startup with default Node.js settings in a full QEMU guest.

This release fixes the following CRITICAL SECURITY ISSUES:

<details>
<summary><a href="https://github.com/wekan/wekan/commit/bb0e1debc8b133f92db0d1553150ddc4b9da758e">Protect lists and their cards from changes by assigned-only members</a>. Thanks to Subhan1794 and xet7.</summary>

[ListDeleteBleed](https://wekan.fi/hall-of-fame/listdeletebleed/)
([GHSA-jw3p-pffx-r44m](https://github.com/wekan/wekan/security/advisories/GHSA-jw3p-pffx-r44m)).
Deleting or restoring a list affects cards that assigned-only members
cannot see. The server now requires unrestricted board write access for
both actions and for direct list updates and removals. The list menu and
sidebar can request these changes during ordinary use, so a refusal does
not trigger a security alert.

</details>

This release fixes the following build issue:

<details>
<summary><a href="https://github.com/wekan/wekan/commit/423d87ad8c06b4e092a0947ff41caa5c262bf73d">Refresh QEMU packages before BSD builds</a>. Thanks to xet7.</summary>

The Ubuntu runner used an outdated package index and requested QEMU files
that the mirror had removed. The v13.61 NetBSD job stopped before the guest
could start. BSD jobs now refresh the host index with the release package
installer, which retries temporary mirror failures.

</details>

This release records completed build verification:

<details>
<summary><a href="https://github.com/wekan/wekan/commit/e784b4b2a9727f124638cfbc6c4084fb53683593">Verify default startup for the v13.55 and v13.56 LoongArch recoveries</a>. Thanks to xet7.</summary>

Both staged single-file executables started their bundled FerretDB and
served the health and sign-in endpoints in a LoongArch Linux guest under
QEMU 10.0.13.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/5c8b052f3ad99cf34e586f5dba1b9b79010d7658">Fix bundled FerretDB startup in Docker</a>. Thanks to xet7.</summary>

Bundled FerretDB now writes its process state in the writable database
directory by default. The patched entrypoint passed a password sign-in
test in the published v13.59 ARM64 image. The published image also passed
password sign-in with external MongoDB, and confirmed the removal of
standalone Caddy and bcrypt's development copy of glob. Artifact Hub's
v13.59 scan reports zero findings.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/0d5060b0fa42f8279a7c4eb102841cd34553e972">Verify the Caddy WeKan Excel thumbnail test on Windows</a>. Thanks to xet7.</summary>

The Windows runner passed the Go suite after the Excel thumbnail test
stopped using a colon in its fixture filename. Linux and macOS also
passed the same test matrix.
[Windows test job](https://github.com/wekan/caddy-wekan-plugin/actions/runs/49759785045/job/153291557713)

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/e1a89313b129a8ed8fb91e572402849bf1160898">Verify the Wekango FerretDB provenance fix on Linux ARM64</a>. Thanks to xet7.</summary>

The Wekango build verified the imported FerretDB module against its
manifest. The resulting Linux ARM64 executable passed database tools,
client address, and API checks. Chromium and Firefox opened the existing
SQLite board, and the executable passed the process restart checks.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/29f116ef6bc66cb1738d16341b1bc3057f4b231e">Verify Wekango's pinned mongo-tools notices</a>. Thanks to xet7.</summary>

The upstream license file is byte-identical across the two pinned
revisions. The eight added or modified notice sections identify MIT, BSD,
ISC, or Apache-2.0 terms. Both files match the pinned SHA-256 digests,
and all 19 notice collection and packaging tests passed.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/6dc8521ce0e4c5815bdb1062aa57bc8abaf5ef2d">Rebuild the v13.60 WeKan and Ondra RISC-V Snaps</a>. Thanks to xet7.</summary>

Both packages were rebuilt from the published v13.60 ZIP using the
RISC-V Snap template. The recovery verified 31,165 staged application
files against the ZIP, passed the telemetry audit, and checked both
package manifests and checksums.

</details>

Thanks to above GitHub users for their contributions.

# v13.61 2026-12-16 WeKan ® release

**In short:** **Boards** have larger list and card titles, more consistent
spacing and a softer default blue. **Keyboard users** can rename boards,
lists and swimlanes from their titles. Collapse controls announce their
state, and menu icons and destructive buttons have stronger contrast.
Regression tests now cover all ten **Planning Poker** choices on linked cards.

This release improves the user interface and accessibility:

<details>
<summary><a href="https://github.com/wekan/wekan/commit/d95219c5dc9c3603c33b5dd552863cc79249ff66">Make boards easier to scan and title editing accessible by keyboard</a>. Thanks to xet7.</summary>

Desktop list headings now start at 16 px and card titles at 14 px.
The default header and existing Belize boards share the new blue. Card
details, menus and forms use the same spacing and corner sizes.
[Design plan and results](docs/Design/Pass/2026-12-16.md).

Tab used to skip editable titles. Enter now opens their editors, and
Space works on the full-screen and collapse controls. The
[accessibility audit](docs/Features/Accessibility/Audit.md) records
the keyboard checks, contrast measurements and browser coverage.

</details>

and improves regression testing:

<details>
<summary><a href="https://github.com/wekan/wekan/commit/c5974bc50fff5d24ce8c082a7770fd9a7bcf8a97">Check linked-card voting and track six more security advisories</a>. Thanks to xet7.</summary>

The tests verify that each Planning Poker choice targets the source card
and check link creation permissions separately from voting permissions.
The security inventory now links six advisories to their existing tests.

</details>

Thanks to above GitHub users for their contributions and translators for their translations.

# v13.60 2026-12-16 WeKan ® release

**In short:** **Card voting** and **Planning Poker** now enforce deadlines and
card assignments. Only members with full-list write access can change a
list’s **Sync source**. Release builds can find a missing platform binary
in an earlier FerretDB release.

This release fixes the following CRITICAL SECURITY ISSUES:

<details>
<summary><a href="https://github.com/wekan/wekan/commit/82faad6ec27d8f37bbfa580a9772224e5ec0c8af">Enforce card voting and list Sync permissions</a>. Thanks to Subhan1794 and xet7.</summary>

[VoteScopeBleed](https://wekan.fi/hall-of-fame/votescopebleed/)
([GHSA-4c76-w5pg-2qjj](https://github.com/wekan/wekan/security/advisories/GHSA-4c76-w5pg-2qjj)).
Voting and withdrawing a vote require an open question. Admin Panel → Problems
records attempts to vote outside a member’s assignment. A stale dialog can
submit a vote after the deadline, so that refusal stays out of the log.

[ListSyncSourceBleed](https://wekan.fi/hall-of-fame/listsyncsourcebleed/)
([GHSA-7m6p-v2vj-r39h](https://github.com/wekan/wekan/security/advisories/GHSA-7m6p-v2vj-r39h)).
Assigned-only members can still run manual Sync on their cards. The server
rechecks full-list access before changing the source or its credentials.
The shared Sync dialog can trigger this refusal during ordinary use.

</details>

This release fixes the following build issues:

<details>
<summary><a href="https://github.com/wekan/wekan/commit/dc7e1a5446382acd66594125ec07dc65934f0a73">Handle incomplete FerretDB releases and missing Snap bundles</a>. Thanks to xet7.</summary>

When the latest release lacks a platform’s full binary, the resolver checks
recent releases for that platform. [Access refusals and rate limits](https://github.com/wekan/wekan/commit/1b7cf72b58182a25e02eaaff7943d9b1b2653284)
keep the selected version. Explicit pins stay fixed. Launchpad audits
source only when checkout ran. The PDF navigation test finds each uploaded
file by the preview button’s accessible label.

</details>

This release updates the following dependencies:

<details>
<summary><a href="https://github.com/wekan/wekan/commit/3f8348730c27edef8658d5339df1d1374fdc46a5">Update semver in Meteor globals and the vendored Jade lockfile</a>. Thanks to xet7.</summary>

The nested locks use semver 5.7.3, 6.3.2 and 7.8.6 for their respective
major versions. A regression test checks every tracked npm lockfile for
versions affected by [CVE-2026-137201](https://github.com/advisories/GHSA-rfgr-cjwv-66j6).

</details>

# v13.59 2026-12-15 WeKan ® release

**In short:** The **Unix bundle launcher** now shuts down WeKan and its
bundled FerretDB when it receives a stop signal. **List permissions** now
apply when moving entire lists and swimlanes in a selection. WeKan also
checks **Cloud Panel customer identities**, **OIDC invitations** and
**Shop order destinations** before granting access.

This release fixes the following CRITICAL SECURITY ISSUES:

<details>
<summary><a href="https://github.com/wekan/wekan/commit/c7932ca806ed05a3a34652cbc724104efe743b7c">Verify Cloud Panel customers and Shop order destinations</a>. Thanks to a1barad1 and xet7.</summary>

Local Cloud Panel customers need a verified customer or billing email.
Accounts from a customer database stay limited to their own domain.
[CloudCustomerBleed](https://wekan.fi/hall-of-fame/cloudcustomerbleed/)
([GHSA-r7rm-7pr6-hfjv](https://github.com/wekan/wekan/security/advisories/GHSA-r7rm-7pr6-hfjv)).

Board creation rejects client-supplied Shop settings. The administrator
who chose the Orders list must still administer both boards at checkout.
[ShopInsertBleed](https://wekan.fi/hall-of-fame/shopinsertbleed/)
([GHSA-v3v2-wh4q-7pf2](https://github.com/wekan/wekan/security/advisories/GHSA-v3v2-wh4q-7pf2)).

Admin Panel / Problems records direct requests for unrelated customer
domains and attempts to set Shop settings during board creation.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/948ea5b45b3766b9478f5bafc7752dadfd7238dc">Check invitations before creating OIDC accounts</a>. Thanks to a1barad1 and xet7.</summary>

On invitation-only instances, new OIDC accounts require a verified email
and a matching invitation. If the invitation has already been used or
revoked, WeKan removes the pending account. An ordinary first login can
reach this refusal, so it does not generate an alert.
[OidcInviteBleed](https://wekan.fi/hall-of-fame/oidcinvitebleed/)
([GHSA-wvjg-94fp-mw4g](https://github.com/wekan/wekan/security/advisories/GHSA-wvjg-94fp-mw4g)).

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/4aa5a2ea27ea79115b5ecb990b234e03a8ea0d37">Respect list permissions when moving selected lists and swimlanes</a>. Thanks to stilwel and xet7.</summary>

If a source list refuses the member's role write access, WeKan cancels
the entire move before changing anything. This includes lists bound to
a selected swimlane and shared lists holding its cards. Ordinary moves
can reach this refusal, so it does not trigger a security alert.

[ListLockSelectionBleed](https://wekan.fi/hall-of-fame/listlockselectionbleed/)
([GHSA-4f4j-9q5g-3fgg](https://github.com/wekan/wekan/security/advisories/GHSA-4f4j-9q5g-3fgg), moderate severity).

</details>

This release fixes the following bundle behavior:

<details>
<summary><a href="https://github.com/wekan/wekan/commit/e7e7f4e7724ac4b7259fb02e6ee61e823a2bb29d">Leave unused components out of the container image</a>. Thanks to xet7.</summary>

The container uses an external reverse proxy, so its build drops the
standalone Caddy binary. Standalone packages keep Caddy. Native bcrypt
rebuilds omit development dependencies that brought in glob 7.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/27a5e305582473ef7cf475643fc6da5f4bbe8f67">Track verification of Caddy WeKan history queries</a>. Thanks to xet7.</summary>

[History replay](https://github.com/wekan/caddy-wekan-plugin/commit/559bd8c673206d51d7f0b1d532d8a57a47b49a38)
uses fixed checklist and voting fields and checks the types
of work-in-progress limits. The plugin also
[updates its accessibility tests and translations](https://github.com/wekan/caddy-wekan-plugin/commit/6af933dd514ec022da00ac7225ceb42b5fa5bb41).
Both Caddy plugins include FerretDB’s PCRE2 and decimal dependencies.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/3914b4162897ef48250d71cbf70d0fa672d4f9b7">Stop bundled WeKan and FerretDB together</a>. Thanks to xet7.</summary>

The Unix bundle launcher now forwards shutdown to WeKan and bundled
FerretDB and waits for them to exit. Sending TERM to the launcher from
a service manager or smoke test no longer leaves the stack running.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/78b67fcc023fa8ba1f6617d49d399cbc15eb8654">Verify the ARMHF AppImage startup fix in v13.58</a>. Thanks to xet7.</summary>

The [v13.58 ARMHF job](https://github.com/wekan/wekan/actions/runs/49443141739/job/152209738492)
ran bundled Node.js v26.15.0 and reached the database health and sign-in
endpoints under QEMU. The attached AppImage matched its published SHA-256
and MD5 checksums.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/f371e2df0f76773940ca582ddf876112d4cb0e27">Clean up when the single-file WeKan server cannot start</a>. Thanks to xet7.</summary>

If the single-file launcher cannot spawn the server, it reports the
error, stops the stack, removes its PID file, and unregisters its
shutdown handlers.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/5c50e3ca67f09e8d0ec28f5e0a30e0918565a787">Report FerretDB startup errors in single-file WeKan</a>. Thanks to xet7.</summary>

The single-file launcher verifies that the bundled FerretDB process can
start before launching the server. If the operating system cannot run
FerretDB, the launcher reports the error and removes its PID file.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/8dbecf5bb6fdc58b0e2b5105fbd9bf061550a4b2">Wait for the single-file recovery page to close before startup</a>. Thanks to xet7.</summary>

The single-file launcher waits for the temporary recovery page to
release its port before starting WeKan. Stopping the launcher during
recovery also stops the temporary page.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/593350dc70e5dcccba6e9deeb563439a350cb42b">Stop single-file WeKan when bundled FerretDB exits unexpectedly</a>. Thanks to xet7.</summary>

The single-file launcher stops the WeKan server and reports the
FerretDB exit status if its bundled database process exits first.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/9a926c9c34de2ad2367a265f276295567261974b">Include v13.58 FreeBSD ARM64 in release recovery</a>. Thanks to xet7.</summary>

Release All Missing now includes the FreeBSD ARM64 ZIP and single-file
executable for v13.58. The planner includes both even before either has
been attached to the release.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/733e17f6310b8dee1f91cde9974735e92e79ca82">Rebuild and verify the v13.57 ARMHF AppImage</a>. Thanks to xet7.</summary>

The recovered AppImage uses the original v13.57 ARMHF bundle. Under QEMU in
Ubuntu 24.04 ARMHF, bundled Node.js v26.15.0 and FerretDB started and WeKan
served the health and sign-in endpoints. The AppImage and its verified
SHA-256 and MD5 files are staged for attachment to v13.57.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/f225d40a319992ff3cb488399331716c16f6783d">Verify Windows single-file executables by digest before smoke tests</a>. Thanks to xet7.</summary>

The release smoke step hashes the executable in binary mode and compares
the digest and exact filename against the manifest. The checksum program's
mode marker no longer affects verification. A mismatch identifies the
affected target.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/87cc0a49fa77612dcb6bddb5a8e1bbfc1d40fe37">List the missing v13.58 Windows single-file executables for recovery</a>. Thanks to xet7.</summary>

Release All Missing recognizes the x64, ARM64 and x86 targets when their
published input ZIP and checksum are present. It counts the missing
executables even when neither the executable nor its checksum was attached.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/305e5d89bff212bf38a79064652a88f176cea7ab">Rebuild and verify the v13.58 FreeBSD ARM64 packages</a>. Thanks to xet7.</summary>

The recovered standard bundle uses Node.js v26.15.0, npm 12.2.3, and
FerretDB v1.125.0. It passed native addon checks and returned HTTP 200 in a
FreeBSD 14.5 ARM64 guest under QEMU. The single-file executable served
health and sign-in there. Both artifacts and their verified SHA-256 files
are staged for attachment to v13.58.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/9ed5c95eb69ee78c534db787477faf74c83a1858">Run the single-file builder through symlinked directories</a>. Thanks to xet7.</summary>

The builder recognizes itself as Node.js's entry point when its script is
invoked through a symlinked directory. Build and argument errors are
reported normally in that layout.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/8a5887b5b58a4e3170f99b3a2dbb2b032de90f90">Rebuild and verify the v13.57 FreeBSD ARM64 packages</a>. Thanks to xet7.</summary>

The recovered v13.57 bundle uses the original release ZIP, Node.js
v26.15.0, npm 12.2.3 and FerretDB v1.121.0. It passed the native addon and
telemetry checks and returned HTTP 200 on FreeBSD 14.5 ARM64 under QEMU.
The single-file executable served health and sign-in there. Both packages
and their verified SHA-256 files are staged for attachment to v13.57.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/3aadb2ac3cd3f7e60b6dd758df88c619899b4b9f">Rebuild and verify the v13.57 RISC-V Snaps</a>. Thanks to xet7.</summary>

WeKan and WeKan Ondra were repacked from the checksummed v13.57 RISC-V
bundle and the previously tested RISC-V Snap. Both passed health, sign-in,
desktop registration and AppArmor enforcement checks with strict snapd
confinement on Ubuntu 24.04 RISC-V under QEMU. The packages and verified
SHA-256 files are staged for attachment to v13.57.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/5e328549f82b4d0a18f422e1f0b3d87593141192">Rebuild and verify the v13.58 RISC-V Snaps</a>. Thanks to xet7.</summary>

WeKan and WeKan Ondra were repacked from the checksummed v13.58 RISC-V
bundle and the previously tested RISC-V Snap. Both passed health, sign-in,
desktop registration and AppArmor enforcement checks with strict snapd
confinement on Ubuntu 24.04 RISC-V under QEMU. The packages and verified
SHA-256 files are staged for release recovery.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/b1016ce6d5d2b8a9a1b13dd517bfa298904ad4bf">Verify OpenProject cost visibility in live List Sync</a>. Thanks to xet7.</summary>

A disposable OpenProject 18.0.2 workspace returned two cost types to a
project-wide reader and only the reader's own entries to a restricted
account. The read-only check verified import and JSON round trips. In
Chromium, WeKan v13.58 kept the same card while switching between those
credentials and exported the restored project-wide totals.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/588c84e6b0f68764fdef11fa88323f609e31abd0">Verify the Wena AROS i386 recovery build</a>. Thanks to xet7.</summary>

The [Wena SDL fix](https://github.com/wekan/wena/commit/4540d52995bf9fd59ed795f5338600a6fe2c93ab)
removed unresolved audio and atomic symbols. The pinned cross-toolchain
built and packaged the executable, and its SHA-256 was verified locally.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/4e26e8178aca90e37d5328dfc338ff6ee21ce65e">Verify Wena workspace creation on native Haiku</a>. Thanks to xet7.</summary>

The [Wena fix](https://github.com/wekan/wena/commit/6e3e31c37d934478c16eb5fe933853a505db34ed)
selects Haiku's workspace implementation in C89 builds. Native tests on BFS
passed, including rollback, concurrent creation and preservation of an
existing workspace.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/25c9edb0ba77dea05493532097526aa9a285ab69">Stage the tested Wena Haiku amd64 recovery</a>. Thanks to xet7.</summary>

The desktop release smoke test created and reopened the same board in Haiku
amd64. The packaged executable passed the dependency and license checks, and
its SHA-256 was verified locally.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/52b05ccd09cae00fdf8aa213abc6c88ddef551f3">Stage the tested Wena AROS i386 recovery</a>. Thanks to xet7.</summary>

The [Wena video fix](https://github.com/wekan/wena/commit/9767f8d6feb7a291723de5091b270a0aa92cb72a)
restored native SDL startup and software rendering. The packaged desktop
created and reopened a workspace in AROS 20250313-1, and its SHA-256 was
verified locally.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/6a0f35102c1d01a26b3d1ec280e0e927101156eb">Stage the v13.58 Windows single-file executables</a>. Thanks to xet7.</summary>

Rebuilt the x64, ARM64 and x86 executables from the verified release ZIPs.
The PE architectures, embedded archive contents, FerretDB and Caddy
payloads, and SHA-256 files passed local checks. The native startup and
release publication checks remain on the TODO list.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/a7abb4df4219e05a20f67d6909266a9c1860f8ba">Verify both v13.56 Bun Linux ARM64 single files</a>. Thanks to xet7.</summary>

The staged glibc and musl executables served health and sign-in and completed
a DDP version 1 handshake with a disposable MongoDB on Ubuntu and Alpine.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/36e1834e4f593f744a38c359651e61b528072b09">Verify both v13.56 Bun Linux x64 single files</a>. Thanks to xet7.</summary>

The staged executables passed health, sign-in, and DDP version 1 checks in
a full x64 VM. The glibc build ran on Debian and the musl build ran in an
Alpine userspace against a disposable MongoDB.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/7054f12e6de0c03031748d7100b679270a4e80d7">Verify both v13.56 Bun Android bundles</a>. Thanks to xet7.</summary>

The staged ARM64 and x64 bundles served health and sign-in and completed a DDP
version 1 handshake in Termux. Chromium verified signup, private board
creation and anonymous rejection on both builds. The native ARM64 addon
checks passed with Termux's libvips installed.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/9ff459c15189c28f5c58de8e628d01429e59660c">Verify both v13.56 Bun FreeBSD bundles</a>. Thanks to xet7.</summary>

The staged ARM64 and x64 bundles served health and sign-in and completed a DDP
version 1 handshake on FreeBSD 14.5 with a disposable MongoDB. Chromium
verified signup, private board creation and anonymous rejection.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/21944b408edf4ce883b76e06217825fda3c5f7f4">Harden Caddy WeKan mail, webhooks and checklist history</a>. Thanks to xet7.</summary>

[Caddy WeKan](https://github.com/wekan/caddy-wekan-plugin/commit/238eae93c474311a133b101142e0af9e8ab44058)
keeps raw mail delivery errors out of logs and grows webhook replacements
without calculating capacity from the input map. Checklist history uses
typed positions and requires an item identity for snapshot writes. A
database regression verifies that replay preserves concurrent edits and
other items, and a local CodeQL scan verified the mail and webhook fixes.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/5b7f507eadb42ca6ecf3e93489fe6cfc8bdd5c18">Verify OpenProject's version catalog for API export</a>. Thanks to xet7.</summary>

OpenProject 18.0.2 saved and returned both target and observed version
assignments. The public OpenProject Community workspace returned all 365
versions even with a page size of three, consistent with the
[unpaginated version catalog in OpenProject 18.0.2](https://github.com/opf/openproject/blob/v18.0.2/lib/api/v3/versions/version_collection_representer.rb).
WeKan's export regression verifies both assignments across multiple
catalog pages when supplied by the destination.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/0e46cd81d678663421a876441715ab4a3a8ed539">Verify minicard visibility saves in desktop Chrome</a>. Thanks to sirup and xet7.</summary>

Chrome for Testing 159.0.8154.59 on macOS ARM64 passed the minicard
controls and spacing checks for [#6943](https://github.com/wekan/wekan/issues/6943).
The Admin Panel test now saves both visibility settings through the UI
and confirms they apply after a board member reloads. Board Settings
changes still propagate between desktop and narrow tabs.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/f493828c77a04272c7f006c4971b2358f0a07ba7">Verify CalDAV import, List Sync and export against Radicale</a>. Thanks to xet7.</summary>

With Radicale 3.9.3, the Tasks.org CalDAV integration imported a task in
the Europe/Helsinki time zone and kept its recurrence exception from
becoming a plain weekly schedule. List Sync updated the due date and then
renamed and completed the same card. Its subtask stayed linked when the
source stopped returning it. Repeating an export returned HTTP 412 and the
existing task was unchanged.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/42e401cfe39be3607b2d06676cc3c76b4bf826cd">Preserve absolute OpenProject Markdown and time entry references</a>. Thanks to xet7.</summary>

Import and List Sync preserve browser links to Markdown and time entries
when OpenProject returns absolute URLs under the configured workspace
address. The source paths survive a JSON export and re-import.

</details>

Thanks to above GitHub users for their contributions.

# v13.58 2026-12-15 WeKan ® release

**In short:** **OpenProject** API export and List Sync handle people
assignments on servers installed under a URL prefix. Export resolves
assignees and responsible users from the destination catalog, and List
Sync checks that the edit form and saved work package confirm the change.
Export also preserves workspace label IDs when labels share a name.
The database guide and Compose cover Amazon DocumentDB and Azure Cosmos DB.
Security reports can recover cancelled build logs from GitHub Actions archives.

This release fixes the following import, export and Sync behavior:

<details>
<summary><a href="https://github.com/wekan/wekan/commit/fcf5ecb056734446fafc035b5d97d53dc8416fd0">Preserve OpenProject people assignments under URL prefixes</a>. Thanks to xet7.</summary>

The assignment fix entered the v13.57 preparation commit. Local tests
cover prefixed assignment catalogs, login matching, and people fields
confirmed by both the edit form and the saved work package.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/e058e24e97d4f5e2027f0729e786e066f3637aeb">Preserve OpenProject workspace label export under URL prefixes</a>. Thanks to xet7.</summary>

API export reads prefixed destination label catalogs and confirms assigned
labels in the form and saved work package. Same-name labels retain their
distinct IDs when the destination catalog includes both.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/53d49eb42f3d7213c149a3d912e63a5a638e5494">Preserve OpenProject sprint assignments under URL prefixes</a>. Thanks to xet7.</summary>

API export reads prefixed shared and project sprint catalogs and verifies
the sprint saved on the work package. List Sync handles prefixed form and
save responses and preserves assignments changed upstream.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/7501cbe5906c7487793544e1380f8fdcdd8b521b">Load OpenProject List Sync status choices under URL prefixes</a>. Thanks to xet7.</summary>

The List Sync status picker accepts links under the configured OpenProject
prefix and still checks that each returned ID matches its status link.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/4163ac9f6ac38e271665250479e16aed7bc160d4">Preserve concurrent OpenProject people assignments in List Sync</a>. Thanks to xet7.</summary>

List Sync rechecks the assignee and responsible user before saving and
preserves assignments that changed upstream. An independent confirmed
edit can still save. The mapped assignment flow passed in Chromium.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/99b89c5dc8267ccb2be1a98d3bbccdaa535f5ec2">Preserve concurrent OpenProject custom-field changes in List Sync</a>. Thanks to xet7.</summary>

List Sync checks custom fields again after the edit form confirms the
proposed values. Chromium verified that a scalar value changed upstream
during that interval is preserved and can be selected in conflict preview.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/70ceda3358f11e0563adcb2bde0fcee4c8af98ee">Stop OpenProject type write-back when the remote type changes</a>. Thanks to xet7.</summary>

When a type edit has passed the OpenProject form preview, List Sync
checks the work package type again. A concurrent type change stops
the pending update because it may change the workflow or form fields.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/5fcbe7a733352b57ae81fe76cb0d9ddfc44987d0">Resolve untitled OpenProject phase choices on API export</a>. Thanks to xet7.</summary>

When the destination form lists a phase by ID alone, export resolves
its name from the selected project. Duplicate names and unavailable
choices prevent an ambiguous assignment.
[List Sync also checks the owning project and active state of untitled
phases](https://github.com/wekan/wekan/commit/6ef8463d7b5c0d8063c8342db7863b3abb3ae6d3).

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/d6d5d5a9be6dfdfd7ac9ad7b40408628cda700eb">Keep the OpenProject default type in prefixed export previews</a>. Thanks to xet7.</summary>

When the destination form reports a default work package type under a
URL prefix, export passes that type to the custom-field preview so
OpenProject can validate the selected values.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/b9a8b0124725a42dec6ca996a5a45afc4d778afe">Confirm OpenProject time entries under URL prefixes</a>. Thanks to xet7.</summary>

Export validates prefixed activity defaults and confirms saved time
entries. List Sync handles prefixed responses when creating, correcting,
or removing time entries and checks that action links identify the
expected entry.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/68e92e1f622dde3b1184a5ef221956196f322d37">Export OpenProject watchers under URL prefixes</a>. Thanks to xet7.</summary>

Export reads pagination and confirms watcher additions when the server
returns prefixed links. It preserves existing watchers and adds each
matching destination user at most once.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/fc71c83fa0e62a7bfa420eecf2840582d5e73506">Report unconfirmed OpenProject parent relationships on export</a>. Thanks to xet7.</summary>

API export checks whether the saved child confirms the expected parent,
including on servers under a URL prefix. Missing or different parent
links are reported as skipped relationships.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/4ab8750281c7be32f23ced4120e82f7aa1613554">Confirm OpenProject attachment uploads under URL prefixes</a>. Thanks to xet7.</summary>

Export recognizes saved attachments whose container link uses the
configured server prefix. Description links can point to the uploaded
copy after the destination confirms the work package and file size.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/e282aaa31208a1df4a0a00d70ff56062ee8bada6">Verify OpenProject comment receipts against the destination work package</a>. Thanks to xet7.</summary>

Export and List Sync verify the exact work package link in the comment
receipt. They accept the configured server prefix and reject receipts
that point to another server, prefix, or work package.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/4ccbf6bbc76803e155eb03692a91ee174123d62b">Preserve Docker ARM emulation in the AppImage smoke test</a>. Thanks to xet7.</summary>

Install the explicit emulator before registering Docker ARM emulation.
The v13.57 ARMHF smoke job had packed the AppImage but failed to start
the ARM container shell.
[Launch the shell through the mounted emulator](https://github.com/wekan/wekan/commit/12f18598809d0447e9731524d11a3c444cd58b6c)
and keep both HTTP startup checks before upload.
[Check ARM subprocess emulation before startup](https://github.com/wekan/wekan/commit/55ad0549c840b3dbd27456099e663aeb33fd04ab)
and bound the time each HTTP probe can wait for a response.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/50357802c3e4666c0a53a117358d967949de5849">Validate OpenProject time entry work package links</a>. Thanks to xet7.</summary>

API import and List Sync recognize work package links from the configured
OpenProject server, including installations under a URL prefix. Import
skips entries linked outside that server or prefix. List Sync rejects an
unexpected entry before applying the batch.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/fa721e38c16c704e3336e31cf4292fd7b8674e4c">Verified public Helm charts for WeKan v13.56 and v13.57</a>. Thanks to xet7.</summary>

GitHub Pages now serves the [v13.56.0](https://wekan.github.io/charts/wekan-13.56.0.tgz)
and [v13.57.0](https://wekan.github.io/charts/wekan-13.57.0.tgz) chart
archives. Both match the SHA-256 values in the
[public Helm index](https://wekan.github.io/charts/index.yaml) and contain
the expected chart and app versions.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/a260f12564dc2f8eb08cfefa6caaf34f441e46d3">Keep packed AppImages when startup checks fail</a>. Thanks to xet7.</summary>

The workflow keeps the packed AppImage and its checksums in a diagnostic
artifact for seven days when startup checks fail. Attaching the AppImage
to a release still requires a successful smoke test.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/35ab084bba981f601edbfcdda18862feb83d0206">Recognize absolute OpenProject attachment owner links in List Sync</a>. Thanks to xet7.</summary>

List Sync accepts attachment metadata that links to its work package on
the configured server, including absolute links under an installation
prefix. Downloads still use the OpenProject attachment content endpoint.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/8edb85c4c519aa0423dcccac423dabe3f4b1c0b4">Read OpenProject cost summaries with absolute API links</a>. Thanks to xet7.</summary>

Import and List Sync recognize absolute report and cost type links from
the configured OpenProject server, including installations under a URL
prefix. A report that identifies itself outside that service is unavailable.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/9362acda81b00bd1c27100cd150a27aff7adefc9">Preserve absolute OpenProject file links under URL prefixes</a>. Thanks to xet7.</summary>

Import and List Sync preserve file link metadata, including open and
download paths, when OpenProject returns absolute links under its configured
URL. A collection with an unexpected work package owner is unavailable.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/f567c2259b5cf2a96026e1a5ecb0f893c4c97414">Edit untitled expandable sections in Jira Cloud descriptions</a>. Thanks to xet7.</summary>

Description write-back can edit text inside a top-level expandable
section that Jira supplies without attributes. The section and its
existing link cards are preserved.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/7824a19d6ac05ad9e7f923ec914912664b892288">Preserve OpenProject meeting agenda records with absolute links</a>. Thanks to xet7.</summary>

Import and List Sync preserve agenda items linked to a work package
directly or through a meeting outcome when OpenProject supplies absolute
links under its configured URL. Responses from an unexpected server or
installation path are treated as unavailable.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/1bb0a102c158b7dd2578412dc0f6c119c3a396b3">Preserve OpenProject repository metadata with absolute API links</a>. Thanks to xet7.</summary>

Import and List Sync preserve repository issues, branches, commits,
merge requests and pipelines when OpenProject advertises their
collections with absolute links under its configured URL. Pipeline
responses that identify an unexpected merge request are unavailable.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/9d9250ef25f755f95e76c9994ac96744c1652a62">Preserve OpenProject revision records with absolute links</a>. Thanks to xet7.</summary>

Import and List Sync preserve revision metadata from installations that
use absolute links under their configured URL. Links to the revision
in OpenProject retain the installation prefix.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/15a1fab55e471bfce472de6eaf6f072a90dc8051">Read OpenProject custom action descriptions from absolute API links</a>. Thanks to xet7.</summary>

Import and List Sync preserve read-only custom action descriptions when
the source advertises them with absolute links under its configured URL.
Each response must identify the action that WeKan requested.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/7faa97bbc5a46d3ef65aa419955c9bfa9331e5d1">Preserve OpenProject dependencies with absolute work package links</a>. Thanks to xet7.</summary>

Import and List Sync recognize dependency links from the configured
OpenProject server, including installations under a URL prefix. Import
can retry an incomplete embedded relation collection through the source API.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/839f9ef72bc8bc48a63a03dbdb4e236ef18b9c48">Keep OpenProject custom-field schemas scoped to their work package type</a>. Thanks to xet7.</summary>

API import looks up the correct schema when embedded fields identify a
different work package type. If the correct schema is unavailable,
import keeps the source field keys and values.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/da6a85e4d8fc4b9eab4b87a5d0afa89977fe44fc">Validate OpenProject write-back schemas against the source</a>. Thanks to xet7.</summary>

List Sync checks that the schema used for write-back comes from the
configured OpenProject server and identifies the expected work package
type. Progress edits require a matching schema that reports the field
as writable.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/3b787c5f8ca398fa964b6f6215bae6625a0b0401">Recognize absolute OpenProject people links in List Sync</a>. Thanks to xet7.</summary>

List Sync resolves assignees, responsible users, and watchers when the
configured OpenProject server returns absolute links. Incomplete watcher
lists remain distinct from lists confirmed to be empty.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/472a57466247a1a2d2bab129f3ca852a3e5b9748">Resolve absolute OpenProject field links during import and Sync</a>. Thanks to xet7.</summary>

Import and List Sync resolve names for untitled field references, such
as work package types and authors, when OpenProject returns absolute
links under the configured server URL.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/a6590942ad8a169c12ded9f2252dc75f20f5009d">Read OpenProject version catalogs with absolute service links</a>. Thanks to xet7.</summary>

Import, export, and List Sync read paginated version choices when
OpenProject uses absolute links under its configured URL. A page
containing a version linked outside the configured service makes
the catalog unavailable.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/4e5ba2fe4d31bb701ed535934e3e2ef2dd3982b7">Resolve absolute OpenProject custom-field choices</a>. Thanks to xet7.</summary>

API import and export resolve untitled custom options, version choices,
and people from absolute links under the configured OpenProject URL.
Each lookup checks that the returned resource matches the reference.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/e0e32ce3217fc0cc00970b14d407a58fc1ee9f9a">Preserve OpenProject hierarchy choice branches with absolute links</a>. Thanks to xet7.</summary>

API import and export use absolute hierarchy choice and parent links
under the configured OpenProject URL. Choices with the same name can
still be distinguished by their parent branch.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/efa693f1fc049d3f50bfafa051ddb8caecefe0df">Confirm OpenProject planning assignments with absolute service links</a>. Thanks to xet7.</summary>

API export and List Sync recognize absolute version links from the
configured OpenProject server when checking an edit form, a saved work
package, or the assignments on a work package before updating it.

Chromium tests on a fresh build verified observed-version write-back
and concurrent edits, assignee and responsible-user edits, hierarchy and
allocation references, and the conflict preview for same-name choices.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/2cfa6e6ca0e39697c9c5b559e7b6f2d9d66e0d1b">Confirm absolute OpenProject people links in Sync edit forms</a>. Thanks to xet7.</summary>

List Sync accepts assignee and responsible-user confirmations when the
edit form returns absolute links under the configured OpenProject URL.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/2a81624042b51f6cd5ed77765661e317124085b1">Confirm absolute OpenProject status, label and sprint links</a>. Thanks to xet7.</summary>

API export recognizes status, label and sprint links from the configured
OpenProject server in create-form responses. List Sync uses the same
source URL when confirming status and type changes.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/b1bdd0ecf754e96e2ab1ea33fb966ec496e8c36f">Read OpenProject budget and category catalogs with absolute links</a>. Thanks to xet7.</summary>

API export and List Sync resolve budget and category choices from
catalogs advertised with absolute links under the configured OpenProject
URL. Category choices that identify another project are excluded.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/37dad1dc9b8972e7ef72a37d0f6db7374d015e48">Resolve OpenProject phase and sprint choices with absolute links</a>. Thanks to xet7.</summary>

WeKan reads sprint catalogs and resolves project phase choices when
OpenProject supplies absolute links under its configured URL. Export
still checks the selected project's phase and sprint choices.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/5d747b4b998510ad3aa720cfdd02eeee01c6005a">Preserve Jira Cloud media captions during description write-back</a>. Thanks to xet7.</summary>

Editing description text around Jira Cloud images preserves their
captions, including text formatting and line breaks. This also applies
to images inside expandable sections and table cells. The
[read-only description check](https://github.com/wekan/wekan/commit/e1c6652950b4a4814718fffff8b41644dccef2f7)
can compare captioned images before and after a proposed edit.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/b1b470dc1f245a8974be5a8fda8e70091fbb3377">Read OpenProject completion from absolute status links</a>. Thanks to xet7.</summary>

Import and List Sync read completion and status metadata when
OpenProject supplies absolute status links under its configured URL.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/186003f52323e3e173bb7055630df5e698d25198">Reject mismatched OpenProject hierarchy catalog identities</a>. Thanks to xet7.</summary>

Import and List Sync reject a hierarchy catalog with duplicate choices
or links outside the configured server URL. WeKan can still look up the
selected choices individually.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/0aace407577bdd6226b38e2ae23dd44f5cd05e86">Verify OpenProject sprint and version detail links against the source</a>. Thanks to xet7.</summary>

Import and List Sync verify that sprint and version details identify a
record on the configured OpenProject server, including servers installed
under a URL prefix.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/552b4da7558b8ecc89945dd65b1d8f4a641981ba">Preserve OpenProject reaction counts on prefixed server URLs</a>. Thanks to xet7.</summary>

Import and List Sync preserve activity reaction counts when OpenProject
returns absolute activity links under its configured URL. A complete
response clears the earlier unavailable state.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/e9d06fe2846f90e2a930bba9b42c532250ba6117">Check OpenProject comment activity against its work package</a>. Thanks to xet7.</summary>

Import and List Sync check activity links against the requested work
package and configured server. Import retries the collection when
embedded activity points to a different work package or server.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/8d57c560c7dbefa0400df26163dfa68fd92ead28">Resolve OpenProject export people from absolute catalog links</a>. Thanks to xet7.</summary>

API export resolves assignees and responsible users when OpenProject
advertises its project people catalog and choices with absolute links
under the configured URL. Login matching still distinguishes people
with the same display name.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/c920e5c01428f795de65299a1e9959d593a74bc9">Download OpenProject imports from the configured installation path</a>. Thanks to xet7.</summary>

Attachment import and List Sync use the configured OpenProject
installation prefix for API content paths. Links that already include
the prefix keep it once.

Chromium tests on a fresh build verified attachment replacement and
preservation after denied reads. They also verified comment delivery
and work package project checks.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/1d3e15059cb832f25ac7d1c02632d6dd2734c4ad">Preserve blank lines around Jira Data Center descriptions</a>. Thanks to xet7.</summary>

Description write-back preserves blank lines before and after the
existing wiki markup. WeKan still checks that the rest of the
description survives conversion before sending the edit.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/5cd590607274de6b1aa9c2016c0842a66172f94f">Verify attachment ownership during OpenProject API import</a>. Thanks to xet7.</summary>

Import retries an embedded attachment collection when a file points to
another work package or server. If the source still cannot provide the
correct collection, WeKan reports that its attachments are unavailable.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/5df50057fc6c5a463c9957b5ba6f7b3548b042d7">Check OpenProject time entries against their requested project</a>. Thanks to xet7.</summary>

Import skips time entries that identify a different project than the
one requested. List Sync rejects a batch containing an unexpected
project link before applying it.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/d4d9583235b481373dfd8b98b8a8722cca8d226c">Report OpenProject time entries skipped during API import</a>. Thanks to xet7.</summary>

When time entry links identify an unexpected server, project, or resource,
OpenProject import reports how many entries it skipped and still imports
the valid entries. The
[project time-entry response takes precedence](https://github.com/wekan/wekan/commit/14464ce9df0f2908c6b4499d461ac18a1b3f3801)
over embedded work logs. Entries for work packages outside the import
are also reported as skipped.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/3837cd904e63871b29c925e0c1bec2ef13359aab">Verify OpenProject project lookup responses before using their IDs</a>. Thanks to xet7.</summary>

Import and List Sync reject project lookup responses that identify a
different project, resource type, or server. They also
[reject structured or out-of-range project IDs](https://github.com/wekan/wekan/commit/294bdb848170f5df0b44c22e757dc73df0fc6f59)
before making reads scoped to the returned ID.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/ea3a6998df0a8ab3bec79a43288224a4453882f2">Find OpenProject saved queries with string project IDs</a>. Thanks to xet7.</summary>

Board Settings can list saved queries when OpenProject returns the
selected project's numeric ID as text. List Sync also
[checks the saved query response type and ID](https://github.com/wekan/wekan/commit/4ab240193913dc9a3e10edcf34d6a3021c8d2564)
before importing results.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/5d82882459f29aa60997711dc19be4ee31a0d8d5">Verify work package statuses in mapped OpenProject List Sync</a>. Thanks to xet7.</summary>

When a status-filtered response explicitly identifies a different or
invalid status, List Sync stops before applying the snapshot.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/ae6634d57c89bb439c0cf932e956a6da6ca0b0f6">Verify OpenProject work package identities during import and Sync</a>. Thanks to xet7.</summary>

Import and List Sync reject a work package response with an explicit
type or self link that identifies a different resource.
[API export verifies creation receipts](https://github.com/wekan/wekan/commit/6cb743952c746eb69745899549a7dd5fd7959e6a)
and stops with an unknown outcome if a receipt repeats an ID from the
same export or identifies a different work package.
[List Sync write-back checks the work package identity](https://github.com/wekan/wekan/commit/a7ef1f0d4eb98c1371ed2be0faab1000019acefd)
before updating it and when confirming the saved changes.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/d2b8aa326780d41b6e81a0d9842cbd4994bd0aa0">Report missing Bun single-file executables in release jobs</a>. Thanks to xet7.</summary>

A build fails if it produces no uploadable files.
[Each target attaches its tested executable and checksum from its own job](https://github.com/wekan/wekan/commit/bdd25932249df36325214a6cdfcfab8a2b32bbdb),
so a slow or cancelled sibling does not hold up finished targets.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/ff6d9795abaa09bd7b98f6f4f33c1f536a44ec87">Report missing BSD packages in release asset audits</a>. Thanks to xet7.</summary>

The audit lists the recovered v13.56 FreeBSD ARM64 ZIP and single-file
executable until they are attached. It also checks the ZIP and checksum
when a release already contains a matching BSD asset.
[Release All Missing rebuilds missing BSD ZIPs](https://github.com/wekan/wekan/commit/615b0dede5060329b2f47793c1fb3fd2f9cf7aa0)
before looking for single-file outputs. Its manifest also includes the
v13.57 FreeBSD ARM64 target, which uses the same staged Node.js version.
[BSD builds retry downloads of the source ZIP and its checksum](https://github.com/wekan/wekan/commit/f4ffb9669c4fbacb2e5411a7521a4409e342dd31)
and verify the download before unpacking it.
[The FreeBSD ARM64 single file must serve both health and sign-in](https://github.com/wekan/wekan/commit/42b552566c4461f3407ae249627c96bccefb2b6e)
in a FreeBSD VM before the workflow attaches it.
[The ARM64 ZIP and single-file jobs both use FreeBSD 14.5](https://github.com/wekan/wekan/commit/7c8a5cb300baee83e690992b704506c2ccc93c46),
the version used to build and verify the staged Node.js runtime.

The staged v13.56 FreeBSD ARM64 artifacts passed checksum verification.
The ZIP contains the staged Node.js runtime byte for byte, and the
single-file executable contains a Node SEA note.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/faddda1b8148c89894d8083cd426c6de70cf3a2c">Verify the OpenProject project before sending comments and time entries</a>. Thanks to xet7.</summary>

Write-back accepts links to the same project through the projects and
workspaces API paths, including absolute links under an installation
prefix. It checks the current work package before sending the write.
[Comment export and write-back verify the activity type and self link](https://github.com/wekan/wekan/commit/c5962efd392a684c2da6fae03ac92812761e9591)
when the API includes them.
[Export treats a repeated comment activity ID as an unconfirmed write](https://github.com/wekan/wekan/commit/2845489999835c3c5e44035e372196d8d452a31d).
[Editing and removing sent time entries verify the same project](https://github.com/wekan/wekan/commit/125bfca22d3407f17c3406e7cf38df65d6e8d83c)
and accept absolute action links on the configured server.
[Time-entry export accepts absolute links in forms and creation receipts](https://github.com/wekan/wekan/commit/ca0b34625d4e3d20cf771ccf46298e45c5e01030)
when they resolve to the requested resources on that server.
[Export reports repeated receipt IDs and mismatched self links as unconfirmed](https://github.com/wekan/wekan/commit/c1bc346e8d1f8af3d910f102b4b09c94cad62418).
[List Sync verifies a time entry's self link and the project on creation receipts](https://github.com/wekan/wekan/commit/9968e5ac9dea7df1bb26a4107ecb5085342a970a)
when the API includes those links.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/702a52f0bcd93623ea3cebf0d8c178c51e37d55f">Verify OpenProject dependency creation receipts</a>. Thanks to xet7.</summary>

Export accepts absolute work package links on the configured server.
A duplicate relation ID or a self link to a different relation stops
dependency export and preserves the confirmed work packages.
[Parent links in creation receipts accept the same absolute URL format](https://github.com/wekan/wekan/commit/66bd932789085b89dbf1ca8dc5744ef28b23e095)
when the link identifies the expected parent on the configured server.
[Import and List Sync verify relation types and self links when present](https://github.com/wekan/wekan/commit/7f63604a77c876268e949cc642731139bd50a78d)
before attaching dependency records to cards.
[Import keeps valid dependencies and warns when a relation is malformed](https://github.com/wekan/wekan/commit/9ed21fd29b07bdb3555e30f235a4c97b85da5415).
[Invalid relation pagination leaves the board import running with a warning](https://github.com/wekan/wekan/commit/be32894447508fbde65e014848c28714718b62d4).
[Invalid watcher pagination also produces an import warning](https://github.com/wekan/wekan/commit/e218e50261c3ec98798b4d7e20107481dc8394d0)
while the other board data is imported.
[Board import also warns when attachment pagination is invalid](https://github.com/wekan/wekan/commit/7cb28d5bf070baab36db73d6f8a6a2bdfd46b539)
and continues without the affected work package's attachments.
[Invalid comment pagination produces an import warning](https://github.com/wekan/wekan/commit/1e8488d17aa8de9740b3c1572c157887d8107115)
while the work package and its other data are imported.
[Invalid revision pagination also produces a warning during board import](https://github.com/wekan/wekan/commit/59db3ee353cfcb04d34a2c2219220d56ed5e6214).
List Sync still rejects the incomplete snapshot to preserve saved links.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/0401c6f6088799e5cad6a2dffecb69346723d2eb">Verify OpenProject attachment receipts before rewriting links</a>. Thanks to xet7.</summary>

Export accepts absolute work package links on the configured server.
A receipt whose self link identifies a different attachment leaves the
original file link in the exported description or comment.
[Description updates verify the work package identity before and after saving](https://github.com/wekan/wekan/commit/c80eb5087fa0cf297f30783f7b8aaab636d31b33)
and retain the existing check for concurrent edits.
[Repeated attachment IDs leave the later upload unconfirmed](https://github.com/wekan/wekan/commit/e03394e9770ed306ff42bad07a9e69ac0abf740c),
so its description and comment links continue to point to the source file.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/2e0d24f5ccb3060553ccb5180a8a52a2dc0dbe20">Verify OpenProject watcher links and user identities in export</a>. Thanks to xet7.</summary>

Watcher export accepts absolute links on the configured server. It
rejects links to an unrelated watcher collection and user records
whose ID conflicts with their self link.
[Watcher catalogs with duplicate user identities are skipped](https://github.com/wekan/wekan/commit/53ce3792632c357a90ce3aec1d0152b634598d4f)
before any watcher is added.
[Paginated export catalogs with inconsistent row counts are rejected](https://github.com/wekan/wekan/commit/e4a8395486339c6bf6db70a61d68544ca5bae27c)
before selecting destination values.
[User and group choices for custom fields accept same-server absolute links](https://github.com/wekan/wekan/commit/7f00ef84e41c6a859d6af712954c1b7462e6a75c)
and reject records whose ID conflicts with their self link.
[Absolute principal catalog links retain their filters](https://github.com/wekan/wekan/commit/4590c1b1c22b1e613a287a8cc160e5b29c103949)
when the catalog is on the configured server.
[Assignee and responsible-person catalogs also verify record identities](https://github.com/wekan/wekan/commit/51db41acceedb250a4a2de1e14678c992d382604)
before selecting a destination user or group.
[The same check applies to choices embedded in the create form](https://github.com/wekan/wekan/commit/2720310cc4aa8920751497d749ceb985cf25ad6d),
including assignees matched by login.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/5eb1315827d0b7fc825b31bc579e39e45862fa79">Accept absolute category and observed version choices in OpenProject Sync</a>. Thanks to xet7.</summary>

List Sync resolves absolute category and observed version links offered
by an edit form when they point to the configured OpenProject server.
[Export accepts the same absolute links in create forms](https://github.com/wekan/wekan/commit/25a093350e57114db33cf4ac0f741ab4fc7a36bc)
for categories, phases, versions, and other linked fields.
[Version creation and status updates verify absolute version and project links](https://github.com/wekan/wekan/commit/a44e7f8d423af97e4da0779d19880a8aab34a80b)
when the API returns them on the destination server.
[Export verifies new version IDs, requested dates, and notes in creation receipts](https://github.com/wekan/wekan/commit/2b3fe394fc3f437f6a1619cca35cc3e2515febfa)
before reporting the version as created. It also
[checks that the new version is open before assigning work packages](https://github.com/wekan/wekan/commit/10c1f97e168c2729382c92ed9ecc869e357a98c9).
[Status, priority and type catalogs accept absolute links](https://github.com/wekan/wekan/commit/2c45d4457249adb8bab34fefcd159de8ce07bc7b)
when they identify the expected resources on the configured server.
[Export follows the absolute type catalog link offered by the create form](https://github.com/wekan/wekan/commit/1623ac0cfe0693dd851d44d6e944a456e0b8a32c)
when it belongs to the selected destination project.
[If the create preview overrides the requested type, export uses the original form](https://github.com/wekan/wekan/commit/016a42af12fd9dbbbea4aba66f917ad2f6ea198d)
and reports the type as skipped.
[HTTP 400 and 422 validation responses use the same fallback](https://github.com/wekan/wekan/commit/a937585a4759fc7695e59210e24b83672fa8f62d).
[List Sync skips inactive priorities in embedded choices and lookup results](https://github.com/wekan/wekan/commit/2b99746ec8b919f080eabd1f257194605bcd6f83)
before writing a priority change.
[A titled link cannot override an inactive priority in the same form](https://github.com/wekan/wekan/commit/0cf8efebcd19896ad98ae552bf7ee253983c216f).
[Export skips an inactive priority even if the form offers a titled link for it](https://github.com/wekan/wekan/commit/585f15b8b378c054d588536dea5225f20dc643e9).
[Workspace label export also resolves absolute catalog and record links](https://github.com/wekan/wekan/commit/07fddec6c637a290126972cfad8433910bcecee6)
on the configured server.
[Label and status previews must match the selected project when they identify one](https://github.com/wekan/wekan/commit/85e5dc672d5258465efef7415401495e51b20965).
[The same project check applies to create forms and type, custom field, author, and sprint previews](https://github.com/wekan/wekan/commit/9737128659df46acd607df47937d202272f847dd).
[Target and observed version assignment previews also check the destination project](https://github.com/wekan/wekan/commit/c79e2296e657ce7577fdc43346b7ca44e0b22d3f).
[Export verifies embedded phase choices against the destination project](https://github.com/wekan/wekan/commit/365947caf3afe771358601d27d32fbde7171c2f5)
before using their names.
[List Sync also verifies embedded phase choices](https://github.com/wekan/wekan/commit/764a7649997a51e6bac93c483328cdeffddae13a)
before using them in a write-back.


</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/7bc03aea8a58e59b183fe5895ec7909469cdcb32">Verify automatic scheduling previews in OpenProject export</a>. Thanks to xet7.</summary>

Export skips the automatic scheduling update if the preview keeps
manual scheduling or identifies another work package. It also checks
the work package identity in the saved response.
[List Sync also verifies the work package in edit previews](https://github.com/wekan/wekan/commit/858e8ffd93771f14f338b89d54ba0a39a752ea0f)
before writing planning and custom field changes. The same check applies
[to people assignments, status transitions, and type changes](https://github.com/wekan/wekan/commit/1c7e4226dc5a80963a21a9031743aaa241cefd6c).
[An edit preview that identifies a different project cannot confirm the write](https://github.com/wekan/wekan/commit/9e6f9e0577e3f0abc2b05abff2d370eb63ed3018).
[List Sync stops when the pre-save read shows a project move](https://github.com/wekan/wekan/commit/c7b2c5fdae8c03aed25601132b19e219b806a147)
and reports a mismatched save receipt as unconfirmed.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/f0276badc3615986afe05c4e70b85a3b1758b664">Keep OpenProject board imports running with incomplete planning catalogs</a>. Thanks to xet7.</summary>

When OpenProject returns invalid pagination for a sprint or release catalog,
board import keeps the work packages and individually resolved planning
records. It reports which catalog could not be read completely. List Sync
continues to reject invalid pagination.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/7219b42ca61928caa4d3b9a691adb0ca22804422">Preserve OpenProject board imports with incomplete time entry pagination</a>. Thanks to xet7.</summary>

Board import keeps the work packages and available spent-time totals if
OpenProject returns invalid time entry pagination. The import report records
that the worklog collection could not be read completely.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/5ada93bae360c6cab8a9ab1f660a4c208f4cc32b">Keep OpenProject board imports running with incomplete linked records</a>. Thanks to xet7.</summary>

Board import keeps the work packages when a file link, repository record,
or pipeline collection returns invalid pagination. The import report
identifies the missing records.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/745f7667f329b9ce291f92b675b924829e06c440">Confirm absolute OpenProject custom choice links during API export</a>. Thanks to xet7.</summary>

OpenProject export keeps a custom choice assignment when the destination
create form confirms it with an absolute URL on the configured instance.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/7b8ec40e244c0758ac8d0f5093f8549d75e0bc4a">Verify default OpenProject type before exporting custom fields</a>. Thanks to xet7.</summary>

OpenProject export recognizes absolute default type links on the configured
instance and omits custom fields when their create form rejects or changes
the requested type.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/a01991d48b4758dc854a295858ebf3242401a274">Verify absolute OpenProject field links in create responses</a>. Thanks to xet7.</summary>

OpenProject export recognizes same-instance absolute links when confirming
work package fields, authors and completion status. Links to other
instances remain unconfirmed.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/799be1aed0028c43e1b85d5996930270c77dfd0d">Report uncertain OpenProject release status updates</a>. Thanks to xet7.</summary>

When OpenProject returns a mismatched version or omits its status after
a close or lock request, export reports the update as uncertain and stops
sending further release status updates.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/ce856aa00fc20f1018e0b99460b154235a450b17">Verify destination project for OpenProject export follow-up updates</a>. Thanks to xet7.</summary>

OpenProject export checks the destination project before rewriting uploaded
attachment links or enabling automatic scheduling. It reports either update
as unconfirmed if the save response identifies another project.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/9de4ae1306e2b87ce5fd1a7126ceeecba62552ec">Stop Jira exports on duplicate issue creation receipts</a>. Thanks to xet7.</summary>

Jira API export stops with an uncertain outcome if a create response
reuses a confirmed issue key or ID. It preserves the confirmed export
progress and avoids adding the next card's data to an earlier issue.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/0890d133cc617f8aa5826ec47e6e2bdc8c912bc6">Keep original links for duplicate Jira attachment receipts</a>. Thanks to xet7.</summary>

Jira Cloud and Data Center export report an upload as unconfirmed if its
response repeats a previously confirmed attachment ID. Comments keep the
original WeKan file link for the unconfirmed upload.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/3fe123a3b5482f175242cbe4b9c38d6186a4bd1e">Report repeated Jira worklog IDs as unconfirmed</a>. Thanks to xet7.</summary>

Jira Cloud and Data Center export report an uncertain worklog write if
the destination returns an ID already seen for that issue during export.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/21dd65e9ae2d777fa457dbfc9005c0ebf8941f13">Report repeated Jira comment and web link IDs as unconfirmed</a>. Thanks to xet7.</summary>

Jira Cloud and Data Center export report an uncertain write when a comment
or web link creation response repeats an ID already seen for that issue.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/ea40bcfd2392feb602bd6f45904ad9554c89f96c">Stop Jira release version creation on reused IDs</a>. Thanks to xet7.</summary>

Jira export stops creating release versions if Jira returns an ID that
belongs to an existing or previously confirmed version. The export
reports the uncertain version creation and continues exporting issues.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/323803c1d15e60fda30997210b006b6c513bbe78">Verify Jira issue identity before archiving exported versions</a>. Thanks to xet7.</summary>

Jira export archives a newly created version after confirming that the
destination issues saved the submitted fix version assignments. The
confirmation checks each issue's ID, key and project.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/1c2e48e227653751f698f0e85d9a94c594ccc7d1">Require AppImage health and sign-in smoke checks</a>. Thanks to xet7.</summary>

Native and musl AppImage startup tests now require both health and sign-in
responses and bound each HTTP request. The musl test checks the server
inside its Alpine container without sharing the runner's network.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/38dcba76be4ea1e39bcea0aaa66c2c2881eb65a3">Retry AppImage release inventory reads before skipping bundles</a>. Thanks to xet7.</summary>

AppImage builds and their publication summary retry failed release
inventory reads. A build skips a missing bundle only after a successful
inventory read establishes that it is absent.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/05d42ff70737292aed3ecbcf70bfc2dcdddbe341">Verify AppImage checksum pairs before release attachment</a>. Thanks to xet7.</summary>

AppImage release jobs verify the packed image against its SHA-256 and MD5
checksums after the startup test and attach only that architecture's three
verified files.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/8ac8812392fd2f2409092086d595bbe3eca4f382">Check published AppImage checksums even without the source bundle</a>. Thanks to xet7.</summary>

The AppImage publication summary checks the full artifact set whenever
any of its files are present, including releases where the source ZIP
was removed. It reports incomplete image and checksum sets.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/617b63d81429cf23b7c3032fadf19cbb3cfb60c7">Reuse active full release before retrying a failed dispatch</a>. Thanks to xet7.</summary>

Release All Missing waits for a matching full release that is still active,
even if a newer dispatch for the same version has already failed. This
avoids starting duplicate builds while recovery inventories the release.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/5173e82ceba4f1a896d25c4cc3d8a84d6fa8dc81">Recover cancelled GitHub Actions job logs in security reports</a>. Thanks to xet7.</summary>

When the job log endpoint fails, the downloader requests the full log
of a cancelled job from the run archive. A cancelled job can have no
failed steps to include in a failure-only log.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/0b944316ed8230b65d7e6ae7663d0912cf63d8a8">Smoke-test the exact checksummed single-file release artifact</a>. Thanks to xet7.</summary>

Single-file release workflows verify the executable for the selected
version and architecture before startup and before publication.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/a1f998049b483f33d94237c0dd8835b6317e5a42">Bind single-file publication to its verified checksum</a>. Thanks to xet7.</summary>

Single-file publication compares the executable's checksum with the
checksum recorded by its verification job before uploading the asset.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/9b3498ef0d0ca3393bd1ff5a6c627cb2aa67624d">Use the tagged Node version and require checksums for BSD builds</a>. Thanks to xet7.</summary>

Full and BSD release workflows read the exact Node.js version from the
release tag across major versions. BSD bundles require the resolved
runtime's SHA-256 checksum before downloading and verifying the binary.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/a2f14ebbd99797aeefe625941e9f6a0ece8abbda">Use the exact Dockerfile Node version in Sandstorm workflows</a>. Thanks to xet7.</summary>

The Sandstorm and Meteor SPK build workflows read the exact Node.js
version from the selected checkout's Dockerfile across major versions.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/bfd3bfed6f770a5d2d4296d15c79c9421f4a43eb">Classify standalone benchmark dependency audit hints</a>. Thanks to xet7.</summary>

The release audit identifies the exact Sentry and OpenTelemetry dependency
entries in the standalone database benchmark as outside the release
runtime. New or changed dependency entries still produce advisory hints.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/4a5928d856793a2004e81b202d3a9f59d1795290">Target a populated Basecamp project in the live import check</a>. Thanks to xet7.</summary>

The read-only Basecamp import check accepts a project ID and can require
both card-table cards and to-dos before reporting success.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/5ebbb88d11371f1bef38c9d6abadea140cee673f">Compare Basecamp board import and List Sync source reads</a>. Thanks to xet7.</summary>

The read-only Basecamp check can compare separate import and List Sync
reads for task IDs, titles, dates and completion without writing to
either service.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/b1e9ce9ad5b61e9ddfeefdc2dc84ed2f98b1613d">Compare mapped Basecamp columns and to-do lists in the live check</a>. Thanks to xet7.</summary>

The read-only Basecamp check can compare a mapped card-table column or
to-do list with the corresponding items from a full project import.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/802753197d6cc463167fedc5a730259fd14ecd38">Compare Basecamp attachment inventories in the read-only live check</a>. Thanks to xet7.</summary>

The Basecamp check can compare attachment IDs and metadata for a selected
task, including attachments repeated in comments. It requires a complete
List Sync inventory and leaves file downloads to the running app check.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/804be0204e69ec2e4838c12d5de410a68dcd4951">Recognize explicit empty Basecamp discussions without a URL</a>. Thanks to xet7.</summary>

Basecamp List Sync recognizes an explicit zero comment count when the
recording omits its discussion URL. This lets Sync reconcile removed
comments and verify the recording's own attachment inventory.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/525c140ea1a793f697aaf7659406b409e98ac96f">Keep Basecamp board imports running with restricted discussions</a>. Thanks to xet7.</summary>

Basecamp board import keeps cards and to-dos when a discussion is
restricted or missing. It imports available comments from a partial
read and reports that the discussion is incomplete.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/cfd7522f23c1de141900bc4342907d25662c4423">Match Basecamp import comment URLs to their recording</a>. Thanks to xet7.</summary>

Basecamp board import reads comments only from URLs for the card or to-do
being imported. Project-scoped URLs must match the selected project, as
they do in List Sync.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/0789d1fb567eab5a2de8f2282d6baf0dfd8aef60">Deduplicate overlapping Basecamp import comments</a>. Thanks to xet7.</summary>

Board import keeps one copy per Basecamp comment ID and reports an
incomplete discussion when comment pages overlap.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/1f2a2aae6f004430658daed202ccce9048c07590">Verify Basecamp board import project and item membership</a>. Thanks to xet7.</summary>

Basecamp import verifies the selected project and card tables. When
Basecamp supplies parent or project information for a card or to-do,
import and List Sync reject an item that belongs to another list or project.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/1ebf22602710b2acf76ca739bb14c252c49c9462">Reject duplicate Basecamp task IDs during board import</a>. Thanks to xet7.</summary>

Basecamp board import reports repeated card or to-do IDs before creating
the board, preventing duplicate cards when source pages overlap.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/dac2d9fd4ed2162b970f006c052e58b0550dcab4">Check Basecamp assignee visibility in the read-only live check</a>. Thanks to xet7.</summary>

The Basecamp check can verify visible, mixed visible and redacted, or
empty assignee snapshots from List Sync without printing email addresses.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/c586f37baa24eb0c2799f24f5904db8478347bb5">Check Basecamp checklist snapshots against reported step counts</a>. Thanks to xet7.</summary>

Basecamp List Sync preserves the existing checklist when the supplied
steps disagree with the reported total or completed count. Board import
keeps the available steps and reports the incomplete list.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/a536a7d6dda2b12f1583092bc8fc652dcf732b9a">Recover missing Basecamp card steps from the paginated subtask API</a>. Thanks to xet7.</summary>

Basecamp import and List Sync read the card's subtask endpoint when
embedded steps are missing or incomplete. WeKan accepts the returned
steps only after checking their IDs, card, project and count.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/740839acbf7c2570ec5b5184d392b00b124f8d14">Import and sync Basecamp to-do subtasks as checklists</a>. Thanks to xet7.</summary>

Basecamp to-dos now import their subtasks as WeKan checklists. List Sync
mirrors confirmed subtasks and reads additional pages when the embedded
steps are incomplete.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/52483bcc9d4beb2b901d02dbdb50e5af5871cb2b">Respect excluded Basecamp checklists during board import</a>. Thanks to xet7.</summary>

When checklists are excluded from a Basecamp import, WeKan skips the
subtask API and removes embedded steps from cards and to-dos.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/33c56a1d57ce3ca8f508edd03f21458c6509bb80">Preserve Basecamp checklist order on board import</a>. Thanks to xet7.</summary>

Basecamp board import orders checklist items by their reported step
positions when those positions are valid and unique. Otherwise, it keeps
the order in which the source returned the steps.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/a4ad8b2d01d8b0d9786e3914f6d9cf43caa06458">Refresh stale Basecamp checklist completion snapshots</a>. Thanks to xet7.</summary>

Basecamp import and List Sync read the subtask endpoint when embedded
steps disagree with the reported completed count. The replacement steps
must match both the total and completed counts.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/9f374a425fffcb70533e6910a2069507447ab90c">Compare Basecamp checklist order and dates in the live check</a>. Thanks to xet7.</summary>

The read-only Basecamp check can compare checklist order, completion and
due dates between board import and List Sync for a selected card or to-do.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/9051f7743a8051ed44020e7c20a73d2429410626">Compare Basecamp discussion reads without printing comments</a>. Thanks to xet7.</summary>

The read-only Basecamp check can compare comment text and dates between
board import and List Sync without writing comment contents to its log.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/d6f527e405be9e67fba2c0b22ff242c6dc6d4ee9">Include AppStream metadata in WeKan AppImages</a>. Thanks to xet7.</summary>

WeKan AppImages include AppStream metadata matched to their desktop
launcher, so software catalogs can read the application details and the
packer can find the metadata.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/31a776d71e69546bc2a95dd41c67dde3cae1e5be">Keep AppImage startup logs with failed release artifacts</a>. Thanks to xet7.</summary>

Failed AppImage startup checks retain the available server logs with
the packed image. The ARMHF job also retains Docker output even if the
emulated shell fails to start.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/6ca59bdd3680c41908f31a166f5165814735fea5">Retry and report FreeBSD ARM64 smoke VM package failures</a>. Thanks to xet7.</summary>

FreeBSD ARM64 single-file startup tests retry installing curl up to five
times and report package setup failures separately from startup failures.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/8478bd8387e25d41c034a2d136a0fc1067fe02fa">Record hosted Caddy CodeQL and test workflow results</a>. Thanks to xet7.</summary>

The Caddy plugin test workflow uses the nested project's Go dependency
lockfile for its cache instead of searching at the workflow checkout root.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/722a0ed98417fa43b1444f90d46d3a2489f45c0e">Record Caddy settings and translation test fixes</a>. Thanks to xet7.</summary>

The Caddy plugin checks nested feature settings against WeKan's feature
catalog and includes the six missing interface strings from WeKan's
language catalogs.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/a49d9b959ad13212040db3e1033369cf485de3ab">Allow the Basecamp account URL in the release audit</a>. Thanks to xet7.</summary>

The release audit accepts the documented Basecamp List Sync URL examples
in the two source files that use them. The audit still flags unexpected
URLs in those files.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/11053d7aac73f9c20981545a555bbdced01114c4">Complete the Caddy plugin query audit</a>. Thanks to xet7.</summary>

The Caddy plugin applies explicit database comparisons to board, lane, label,
checklist and user query values. The local selector audit passes and now
distinguishes stored documents and response payloads from query filters.
[Plugin change](https://github.com/wekan/caddy-wekan-plugin/commit/96d515e6130de1649a3bd9846bc83ef5c9d4fade).

The Caddy plugin also uses typed maps when building imported flow and Scrum
records, and reads nested BSON fields through the existing conversion helper
during bulk edits.
[Plugin BSON change](https://github.com/wekan/caddy-wekan-plugin/commit/bc122e8c45060b0a705509368254870247ea086f).

The plugin verifies that a bulk edit refuses a locked card and updates an open
card in the same request. Its source checks recognize the existing guards for
constructed database paths and the Scrum view audience check.
[Plugin permission checks](https://github.com/wekan/caddy-wekan-plugin/commit/6fecd160c51730287bbd33cb4ce63bcb8f595f22).

The Caddy plugin checks Excel export with a valid image, minicard covers
with a stored attachment, card labels with accessible tooltips, and ZIP
imports that reuse a matching destination label. It also checks list
creation after both shared and swimlane-specific lists and verifies that a
current REST revision still cannot authorize a protected field edit.
Jira import updates Scrum snapshots through the Scrum persistence code.
[Plugin change](https://github.com/wekan/caddy-wekan-plugin/commit/1758ac709a67b9d57063e19b3630127e84797f86).


</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/16a37126a541da878638b266337619bf91789e0e">Preserve completion in Asana and Pivotal imports</a>. Thanks to xet7.</summary>

Asana exports include the project name and section IDs. Asana imports keep
explicit completion states, and Pivotal imports mark accepted stories as
complete. The Caddy plugin also preserves Kanboard task IDs, normalized
dates, and estimates and matches WeKan's fixtures for these formats.
[Plugin change](https://github.com/wekan/caddy-wekan-plugin/commit/e874b2f66816f999792d94050dd11efe4cdae589).

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/e393c9920219d70f474daaaa44581f857d4aaa5e">Preserve Jira resolution dates in board exports</a>. Thanks to xet7.</summary>

Jira exports use the card end date as the resolution date when the card has
no stored Jira resolution timestamp. The Caddy plugin matches current
WeKan Jira and OpenProject exports, including local list names when they
differ from source statuses. Its OpenProject parser fixtures now cover
preserved project and card metadata.
[Plugin change](https://github.com/wekan/caddy-wekan-plugin/commit/6a50b372d64f049d5eb99ef6b429dc8eb6e86251).

Caddy imports retain validated OpenProject source references for authors,
reporters, work package types, statuses, priorities, and attachments, as
well as the original creation and update timestamps.
[Plugin import change](https://github.com/wekan/caddy-wekan-plugin/commit/56b3fbb8cfec7dae9bb26d688f5987cafc8c6c2c).

The plugin normalizes OpenProject card colors and preserves completion,
time spent, and the source priority label in the parsed card.
[Plugin card fields](https://github.com/wekan/caddy-wekan-plugin/commit/46e0c5c37b6b1048cd0f3e36856508ddcb8b228d).

The plugin keeps the original offsets on valid OpenProject timestamps and
omits end, received, and reminder dates when the import excludes dates.
[Plugin timestamp change](https://github.com/wekan/caddy-wekan-plugin/commit/8c4016fd781b8af762ab684299abc8b59e18bb46).

The plugin imports OpenProject multi-select fields when the export includes
selected options without a full catalog. It keeps distinct options with
the same title and removes repeated selections of the same option.
[Plugin choice import](https://github.com/wekan/caddy-wekan-plugin/commit/64996ff0332aabf4bcc2d22b32b36764e161eda4).

OpenProject imports normalize valid label colors, keep label names when
their colors are invalid, and omit absent comment and catalog metadata.
[Plugin import metadata](https://github.com/wekan/caddy-wekan-plugin/commit/18fd5abc8f47c06be5d1ec4f0c0a34619ed2f4ac).

OpenProject imports retain board labels, list colors and work-in-progress
limits, swimlane colors, and explicit card color inheritance settings.
[Plugin container settings](https://github.com/wekan/caddy-wekan-plugin/commit/9e2a305ac11c485ddb631cd06bac916fdaf4c8a4).

The plugin's OpenProject parser preserves a status ID for a list when every
work package in the list agrees and no other imported list uses that ID.
[Plugin status mapping](https://github.com/wekan/caddy-wekan-plugin/commit/33475ef87f1d28625f73b7d07de9f6b405136baf).

OpenProject imports retain the display names and source links of selected
dropdown options. Local selections resolve by source link, so two options
with the same display name remain distinct.
[Plugin choice metadata](https://github.com/wekan/caddy-wekan-plugin/commit/aa084c989af80ebecec3b0f171b5b8c63473df5b).

OpenProject imports retain scalar field types and source keys, report
invalid values, and store date fields as dates on imported cards.
[Plugin scalar metadata](https://github.com/wekan/caddy-wekan-plugin/commit/b7e39d31fba0218dd17a09c158ee83d078765c20).

The Caddy plugin's native and round-trip OpenProject fixtures match WeKan's
shared parser output. Separate import tests cover Caddy's dropdown
definitions, Scrum estimates, and empty checklist handling. The full local
Caddy test suite and Go vet passed.
[Plugin parser tests](https://github.com/wekan/caddy-wekan-plugin/commit/fbac7ffe2b4be0507eddf37d66a7da67a938b8d2).

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/450d5fa5ff470cdab607a85c0e175c4fd9fd45d7">Verify OpenProject cost visibility in List Sync planning</a>. Thanks to xet7.</summary>

The read-only OpenProject cost check now compares List Sync plans in both
directions between project-wide and own cost views. It verifies that the
new summary updates the existing card without creating or archiving a card.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/d7d3a5987e5ae7c35b77b810a0d46bba77aaaec1">Check bundled ARMHF Node.js before AppImage startup</a>. Thanks to xet7.</summary>

The ARMHF smoke job checks the bundled Node.js inside the emulated Ubuntu
container before starting the AppImage and probing its HTTP endpoints.
The startup log identifies whether the shell, bundled runtime, or packed
application failed.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/b9399b57b8856d435daf98a07c523ef45f03a25e">Report staged and partial Bun executables in release audits</a>. Thanks to xet7.</summary>

Release audits list the six staged v13.56 Bun single-file executables
even while their ZIPs are missing. They also report an incomplete
executable and checksum pair if either file is published. Recovery
builds still require a published, checksummed ZIP.

The v13.56 staged Bun ZIPs and single-file executables passed checksum
verification, and all ten ZIPs passed CRC checks. The macOS ARM64 single
file extracted successfully and matched the staged ZIP's hash and entry
point. It started against a temporary local FerretDB database and
returned HTTP 200 for both health and sign-in on macOS ARM64.
The x64 single file served both endpoints under Rosetta.
Both macOS single files also opened a DDP version 1 session.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/78052a8861b051b71a640c968e510998b594967d">Test Canvas rendering in Windows Bun builds</a>. Thanks to xet7.</summary>

Windows Bun package checks now test drawing and PNG encoding with Canvas
when the addon is present. The same probe passed using the staged macOS
ARM64 Bun runtime and Canvas addon.

[Recovery checks include Canvas in older Windows ZIPs](https://github.com/wekan/wekan/commit/5d17ad050fb3e47df4e1f1de944fb80640ed4d7e)
when the addon is present and the ZIP's native-package manifest omits it.

[Single-file recovery checks use a disposable extraction cache](https://github.com/wekan/wekan/commit/6ce301a6e38644b4c55092dfe30a62537c32410d)
and confirm that startup fails for the expected missing database setting.
The updated build and checks passed with the staged v13.56 macOS ARM64 ZIP.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/8805640e1493f1e54d15599dcc0e3321130c4c17">Reject unknown live test names</a>. Thanks to xet7.</summary>

The live test runner reports unknown test names and exits before making
any service requests. This prevents a mistyped name from reporting success
with zero checks or running only part of the requested selection.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/255809d6f71df173a5cf5b624fafaf41d827083f">Verify OpenProject DateTime values at full precision</a>. Thanks to xet7.</summary>

OpenProject API export and List Sync compare all fractional second digits
when checking a DateTime field. Equivalent timestamps with different
timezone offsets still match.

[The write-back regression check](https://github.com/wekan/wekan/commit/88b9312bff8591eade4b6e902c308cffe0fe934d)
confirms that List Sync preserves a newer remote timestamp while still
sending an unrelated edit in the same update.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/f8d7de5a2d5369fcdd3e9801e4185f51bebeb956">Verify Jira DateTime exports at full fractional precision</a>. Thanks to xet7.</summary>

Jira export reports a saved custom DateTime field as unconfirmed if its
value differs by less than a millisecond. Equivalent timestamps with
different UTC offsets or trailing zeroes still verify successfully.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/b4f7f37c8295d7383ef4366e3368aeab69d28431">Verify Jira worklog start timestamps at full precision</a>. Thanks to xet7.</summary>

Jira worklog export reports an uncertain receipt if the returned start
timestamp is missing a time or differs by even a fraction of a
millisecond. Equivalent timestamps with different UTC offsets verify.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/5567fd48af61a4a4279e571e6755a4911c4ec167">Preserve supplied fractional precision in Jira DateTime exports</a>. Thanks to xet7.</summary>

Jira API export preserves up to nine fractional digits when a custom
DateTime value is supplied as a timestamp string. It sends the timestamp
in UTC and reports a field as unconfirmed if Jira returns a rounded value.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/9bc9ef9b455d1d727e75decec927ce7237b186e1">Use bundled libraries in the ARMHF AppImage Node probe</a>. Thanks to xet7.</summary>

The ARMHF AppImage smoke test gives its Node.js version probe access
to the bundled runtime libraries, as the WeKan launcher does.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/4280d550b269342a3b3a86fbebdd5904a8a775dc">Verify embedded v13.56 Bun recovery bundles</a>. Thanks to xet7.</summary>

Verified the embedded ZIP of each staged macOS and Linux Bun single-file
replacement against the corresponding ZIP's SHA-256. The executable
headers match ARM64 and x64, and the Linux interpreters match the glibc
and musl targets.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/4313c052e93e94b4e7c3d42871c1b4aac98cc1e1">Verify that Jira saved exported time estimates</a>. Thanks to xet7.</summary>

Jira API export reads back original and remaining estimates after issue
creation. The export receipt counts each missing or changed estimate
among the skipped fields, including when Jira silently omits a zero.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/8ca24cf31f60cbedc3bdaa3c6ef09a9e9a478cd4">Verify that Jira saved exported start and due dates</a>. Thanks to xet7.</summary>

Jira API export reads back the start and due dates it sends when
creating an issue and includes any missing or changed dates in the
export receipt.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/ae3987438bba09c6460a83e1579bb384674083a1">Verify that Jira saved exported hierarchy links</a>. Thanks to xet7.</summary>

Jira API export reads back the parent of each newly created child issue.
The receipt counts missing or changed parents as skipped, including in
Cloud hierarchies with issue types above Epic.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/f0c686d6fd90b8e50effbe699dd9750dd68fab2e">Verify that Jira saved exported issue labels</a>. Thanks to xet7.</summary>

Jira API export reads back issue labels and reports each missing or
changed label in the export receipt. Additional destination labels
and changes to label order are accepted.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/4b1c740b514c0da88e7b784f1ab517c24b143faa">Verify that Jira saved exported story points</a>. Thanks to xet7.</summary>

Jira API export reads back the destination's story points field and
reports missing or changed values in the export receipt. An explicitly
saved zero verifies successfully.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/2926a78b48cd374152297bd93e63e653119c1543">Verify that Jira saved the exported Environment field</a>. Thanks to xet7.</summary>

Jira API export reads back Environment and reports when the destination
omits or changes it. Cloud rich text and Data Center wiki markup use
their existing comparison rules.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/48daac0f25124fd8d96db790a0d63b1e4f566f48">Verify that Jira saved the exported issue description</a>. Thanks to xet7.</summary>

Jira API export reads back the new issue's description and reports
missing or changed content. The comparison covers Cloud rich text and
Data Center wiki markup, including links back to WeKan attachments.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/774373329ef23d77c0b1e1b2e841d4dd27d334ff">Verify that OpenProject saved the exported description</a>. Thanks to xet7.</summary>

OpenProject API export checks the saved work package description and
reports missing or changed text. When attachment links are rewritten,
the receipt reflects the result of the guarded description update.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/2383e3c8a04b24083b3203f289d0c77ecf609faf">Report OpenProject work package titles changed on export</a>. Thanks to xet7.</summary>

When OpenProject returns a work package subject in the creation
response, WeKan compares it with the submitted title. If the response
omits the subject but identifies the work package by its self link,
WeKan reads it back and reports a changed or unconfirmed title.

[Read-back verification](https://github.com/wekan/wekan/commit/c9b2ead90603db7cce9953c975685c55897612ee).

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/3fb58ba6c7522e9a483019e9cb798b5612b2d798">Report Jira description links that still point to WeKan</a>. Thanks to xet7.</summary>

The Jira export receipt flags a description when its attachment links
still point back to WeKan even though matching copies were uploaded.
Comments can link directly to the confirmed copies.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/47c2f0c90985b05d4e8fa318b8d4a7e9e694c632">Confirm the duration OpenProject derives from exported dates</a>. Thanks to xet7.</summary>

When WeKan exports both scheduling dates, OpenProject calculates the
work package duration. The export receipt accepts a matching calculated
duration and reports a missing or different value. For automatic
scheduling, verification uses the final schedule after relationships
have been created. The receipt also verifies start, due, and milestone
dates against that final schedule.

[Verify the final automatic schedule](https://github.com/wekan/wekan/commit/8746342db206b40f408ee40140189173b9682b07). [Verify exported dates](https://github.com/wekan/wekan/commit/105cb38cfddcaa477af61eae3f4657ca8a31034f).

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/11d89fa4b186f9f960e838b63b06d275ebbf68cf">Bound PFM dimensions before thumbnail allocation in the Caddy plugin</a>. Thanks to xet7.</summary>

PFM thumbnail decoding checks positive dimensions and the pixel limit
before multiplying the dimensions or allocating an image.

[Caddy plugin change](https://github.com/wekan/caddy-wekan-plugin/commit/73db188b48c560051e39cb8ae595cb03e2a68e05).

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/25418fd3c1f3c74ff6ca027888f34ab2ad504266">Escape quoted values in Caddy webhook messages</a>. Thanks to xet7.</summary>

Webhook messages escape quotes within substituted names and titles.
Placeholder-shaped text in a substituted value stays literal, and the
structured JSON fields still carry the original values.

[Caddy plugin change](https://github.com/wekan/caddy-wekan-plugin/commit/3625c4c47eeee4201cc275b3c6d3ebae50881ca5).

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/ec7fca22747cdb850f1d1786d8c9744b12039d4b">Keep Caddy sign-in colors under template escaping</a>. Thanks to xet7.</summary>

The sign-in template renders fixed CSS declarations and escapes each
validated color value. Invalid background settings are ignored.

[Caddy plugin change](https://github.com/wekan/caddy-wekan-plugin/commit/c46e3c2acc3107e70cef8b8ead86becacaddc48a).

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/fb1317bfcfbc233ccf451928aa65b790d7b7dc08">Verify closure of two Caddy plugin CodeQL alerts</a>. Thanks to xet7.</summary>

The December 15 GitHub CodeQL export marks alerts 178 and 179 fixed.
[Alert 178](https://github.com/wekan/caddy-wekan-plugin/security/code-scanning/178)
and [alert 179](https://github.com/wekan/caddy-wekan-plugin/security/code-scanning/179)
were removed from the verification backlog.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/6680e8fcb87cff9c60b980e156cf45934d223f7a">Verify closure of ferretdb-test Dependabot alerts 99–101</a>. Thanks to xet7.</summary>

The December 15 GitHub Dependabot export confirms that alerts 99–101
are fixed. The published Node, Bun, and Deno lockfiles no longer contain
the reported dependency.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/cf7aa67aa7142df6fae95aa50d2704703f6ebaab">Use one scoped lookup for Caddy REST card reads</a>. Thanks to xet7.</summary>

Caddy reads the card response with one board- and list-scoped query.
A card moved or deleted before that lookup now returns the usual
missing-card response.

[Caddy plugin change](https://github.com/wekan/caddy-wekan-plugin/commit/72748b91c3a245cce8fcc76928d68c4790c6b6b3).

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/4e1cf5ea63fb7ec71c087261c52cefdf377cec1e">Restore the MongoDB 3.2 fixture with a compatible driver</a>. Thanks to xet7.</summary>

The ferretdb-test fixture pins driver 3.2.7 for MongoDB 3.2. Driver
4.17.2 rejected the server's wire protocol version. Node, Bun, and Deno
all passed a live insert and read against MongoDB 3.2.22 on loopback.
The modern driver remains the choice for DNS SRV connections.

[Fixture change](https://github.com/wekan/ferretdb-test/commit/bb3c2669e689ef19e6e26de02e6d04c9655193d4).

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/7d2b93d2c59fb8022ac45b9e0f4d16c71c439c41">Resume FreeBSD ARM64 Node runtime builds across CI stages</a>. Thanks to xet7.</summary>

The Node runtime workflow now saves the FreeBSD ARM64 build before the
runner's time limit and resumes it in the staged BSD build chain. The
finished binary still has to pass the runtime checks before publication.
[Local stage handoff verification](https://github.com/wekan/wekan/commit/82036552d7adb086ade4ff695a0b827edd616b92)
covers the deadline, resume, and restored timestamps.

[Node runtime workflow change](https://github.com/wekan/node-patches/commit/96760ce17afcbb38a32707f7154d6208798f181d).

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/7fb6d4620557a2764bcbcff4b46ee5728d4f500d">Verify v13.57 FreeBSD ARM64 recovery inputs</a>. Thanks to xet7.</summary>

Verified the published v13.57 source bundle's SHA-256 and ZIP integrity,
the checksum of the exact Node.js v26.15.0 runtime, and the checksum and
architecture of FreeBSD ARM64 FerretDB v1.121.0.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/1ed13891c2d25190d809df4619629cc78fb4ab95">Use the tagged npm version when rebuilding BSD bundles</a>. Thanks to xet7.</summary>

BSD bundle recovery reads Node.js and npm versions from the release
tag. The v13.57 FreeBSD ARM64 recovery inputs now include the verified
npm 12.2.3 archive and the exact Node.js runtime.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/8a94bb524fc2980a05d925e982dbb76de6400cec">Align the Caddy FerretDB plugin with its FerretDB dependency</a>. Thanks to xet7.</summary>

The plugin uses the Go version and module dependencies required by the
current FerretDB fork. Its test workflow caches dependencies using the
nested plugin's go.sum. The CGO-disabled local test suite passed on
macOS ARM64, and both test packages cross-compiled for Linux and
Windows amd64.

[Plugin change](https://github.com/wekan/caddy-ferretdb-plugin/commit/af951342f5eaf62f128aaf4e2e661a5fc87ba41a).

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/d06d50c36cf5adb4c172e68f484f9ede0c8b3516">Preserve explicit Jira Environment clears on export</a>. Thanks to xet7.</summary>

Jira API export sends an explicit Environment clear when the destination
create field is writable and optional. The receipt reports clears that
cannot be sent or verified. A synced card retains the clear on export
when its saved source state identifies the same Environment field.

[Preserve synced clears in card export](https://github.com/wekan/wekan/commit/b1eb67657c5e1ab29a0f4cdae06bcca89863f6e0).

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/709f00afa45a1ddf6acd07445766ea6b010c7d94">Preserve explicit Jira Resolution clears on export</a>. Thanks to xet7.</summary>

Jira API export retains an explicit Resolution clear, including one
recorded in a synced card's source state. It sends a clear only to a
writable, optional create field and can also confirm a clear performed
by a workflow transition.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/4258c042a9954d97916b1d8f7f58fda88599ec00">Submit optional Jira Resolution clears during workflow transitions</a>. Thanks to xet7.</summary>

Jira List Sync and API export can send an explicit Resolution clear
during a transition when the transition screen marks the field writable
and optional. WeKan reads back the result, including clears done by
Jira's workflow rules.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/e27a9f208a70d99e62887de6b775082c02534776">Preserve explicitly unassigned Jira cards on export</a>. Thanks to xet7.</summary>

Jira API export can send an explicit unassigned value when the
destination's Assignee field is optional and writable. The receipt
reports when Jira assigns the issue anyway or the unassigned state
cannot be verified.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/333b047709dd6bf1dc817e3f2cb586322b15595b">Verify assignees and reporters saved by Jira export</a>. Thanks to xet7.</summary>

Jira API export reads back the assignee and reporter of the created
issue. The receipt reports missing or changed assignments using
account IDs on Jira Cloud and usernames on Data Center.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/cfe2c9020fdba8e16b209094ff7f239d060f002a">Check Jira due date edit permissions before List Sync writes</a>. Thanks to xet7.</summary>

Jira List Sync checks the issue's edit metadata before sending a due
date change. A hidden or read-only date, or a requested clear of a
required date, is skipped while permitted edits can still be saved.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/6f85a67ca0fb0e7de979315fe762c7b64921d6e4">Keep current Jira edits when a date changed upstream</a>. Thanks to xet7.</summary>

Jira List Sync skips a start or due date whose source value changed
before write-back. Other edits on the card can still be saved when their
source values are current.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/8173421ce1012b982d038ea94f2b9966b06d4c02">Check Jira time tracking edit metadata before List Sync writes</a>. Thanks to xet7.</summary>

Jira List Sync checks that the issue's Time Tracking field permits the
edit operation before sending original or remaining estimates. It
reports omitted estimates and still saves other permitted edits.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/4f211ed109084089fcfef934166389e5ab56cdda">Preserve Jira estimates changed upstream during List Sync</a>. Thanks to xet7.</summary>

Jira List Sync checks original and remaining estimates independently
before write-back. It reports an estimate that changed upstream or
could not be read, while saving other eligible edits.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/44a8773f52d38b37bfbef44da79edfe6c60e555d">Verify Jira custom estimate edit permissions before List Sync writes</a>. Thanks to xet7.</summary>

Jira List Sync checks that the mapped estimate is still a writable
numeric field. It only clears an optional field and reports unavailable
estimate edits while allowing other eligible edits to proceed.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/b450b31406477639cd5c4bc708260165c91bdffd">Verify minicard settings in desktop Brave</a>. Thanks to xet7.</summary>

On macOS ARM64, all three #6943 Playwright tests passed with Brave
159.1.101.63 against the local Meteor release bundle. They cover Board
Settings, saving and reloading across two board tabs, and the site-wide
Admin Panel setting. The board controls also passed in Chrome for Testing
159.0.8154.59.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/616234d7b3fde77aec88e782323876b01ea92631">Confirm Jira priority edits during List Sync</a>. Thanks to xet7.</summary>

List Sync checks the saved Jira issue after setting or clearing its
priority. If Jira returns a different value or the saved issue cannot
be verified, WeKan keeps the local edit pending and reports the failed
confirmation.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/23cbaddd1f11fbbf983e5efa420f98ba8361253c">Confirm Jira component and version changes during List Sync</a>. Thanks to xet7.</summary>

List Sync reads the saved component, fix version, and affected version
assignments after writing them. Missing or different values are reported
as unconfirmed, leaving the local label edits pending.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/f443f01c4937df7c36ef399dd90e68a5a14b6a2b">Confirm Jira label additions and removals during List Sync</a>. Thanks to xet7.</summary>

WeKan reads the saved Jira labels after an update to confirm every
requested addition and removal. Unconfirmed edits remain pending.
Unrelated Jira labels can still change while the update runs.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/c21e3c275c410793a09b436772370e758cd5f278">Preserve changed Jira story points during List Sync</a>. Thanks to xet7.</summary>

When the Jira issue's mapped story-point field has changed or is
no longer visible, List Sync skips the estimate edit and still sends
eligible edits such as a title change.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/b5209d22a2f4d84f71c9264503710818c6b9cca3">Preserve concurrent Jira description and environment edits</a>. Thanks to xet7.</summary>

Jira List Sync skips a description or Environment edit if the field
changed upstream or became unavailable. Other eligible fields can
still be saved in the same sync.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/0ed17d02ab1da2ef8ce2a78228eccda60a3cf198">Preserve concurrent Jira title and fix version edits</a>. Thanks to xet7.</summary>

Jira List Sync preserves a title or fix version assignment that changed
upstream while continuing to send other eligible field edits.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/33314911fd83c9e433abeb8816b32c0bf2100f1f">Preserve concurrent Jira assignee and reporter edits</a>. Thanks to xet7.</summary>

Jira List Sync skips a changed or unavailable assignee or reporter
field while continuing to send other eligible edits.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/8c8eaff66a047d1f1d84cc7aebe0fd0cf7685143">Preserve concurrent Jira resolution edits</a>. Thanks to xet7.</summary>

Jira List Sync skips a resolution correction when the resolution
changed upstream or became unavailable. Other eligible issue edits
can still be saved in the same sync.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/ae0d8c41edcb2928ec550ddae4d3943b413ca3d1">Stop Jira workflow write-back when the issue type changes</a>. Thanks to xet7.</summary>

If Jira changes or hides the issue type while WeKan is preparing a
type edit, List Sync reports the conflict and skips the pending edit
and any accompanying workflow transition.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/411207d2dba9423bf8cf0867416014361b86f231">Recheck OpenProject work package type before saving custom fields</a>. Thanks to xet7.</summary>

List Sync checks the work package type again after form validation.
If the type changed or disappeared, WeKan reports the conflict and
skips the pending update because the edit form may have changed.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/a24d17b03bdf5dae79b7dcac7456f81724ac14ca">Require matching OpenProject work package before write-back</a>. Thanks to xet7.</summary>

When the pre-write check returns a different work package or omits its
ID, List Sync reports the mismatch and skips the entire pending update.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/8e50d98d5fdbe0b87ced2d305ee7c37ca46608f7">Require OpenProject project confirmation before write-back</a>. Thanks to xet7.</summary>

When WeKan knows the original project, the pre-write check must
confirm it. A missing or unrecognized project reference leaves
the pending update unsent.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/327f80cc8a362009e1c9f87f6ee9668db5c37b69">Stop OpenProject write-back when the lock version changed</a>. Thanks to xet7.</summary>

If the pre-write check returns a different work package lock version,
List Sync reports the concurrent edit before sending the pending update.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/41ad9dc36c632ee9b735bd50e7cec5fc08057aac">Check OpenProject lock version in edit form previews</a>. Thanks to xet7.</summary>

When an OpenProject edit form includes a lock version, List Sync
only accepts the preview if it matches the version being edited.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/50a5503f6e241f9a1b662d633cfccf53473b944c">Validate OpenProject assignment schema previews</a>. Thanks to xet7.</summary>

When an assignment form includes a preview, List Sync checks that it
matches the work package, project, and lock version being edited before
using the form to determine writable fields or allowed assignments.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/7ae32ccb61076a40de05db4ba3b4518e1280d468">Check OpenProject scheduling preview revision during export</a>. Thanks to xet7.</summary>

When the scheduling form previews a different lock version, API export
keeps the work package it created and reports the automatic scheduling
change as skipped.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/5e525f14e561e73909b97c7695f208b37ecf6097">Detect reused OpenProject version identities from catalog links</a>. Thanks to xet7.</summary>

API export checks new version responses against the version links already
in the destination catalog. A response that reuses an existing identity
is reported as unconfirmed even if the catalog omitted the numeric ID.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/7e031e837b23e6df076b10856a5044bcf231795f">Validate the first OpenProject version catalog response</a>. Thanks to xet7.</summary>

WeKan checks version identities in the initial catalog response as
well as the paginated results. An inconsistent ID or resource type
leaves version assignments unconfirmed.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/49dc7d84a809ce53f0a1253fb0816642f525bce1">Check Jira project before direct List Sync writes</a>. Thanks to xet7.</summary>

List Sync asks Jira for the current project before applying a direct
issue edit. If Jira reports a different or invalid project, WeKan leaves
the edit unsent.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/bd9a49c1eaa8e0ff6ecb707e915184307aee6838">Save GitHub check annotations when job logs are unavailable</a>. Thanks to xet7.</summary>

When GitHub cannot supply a failed or cancelled job log, the security
report downloader saves available check annotations alongside the log
error. The summary still identifies the log as unavailable.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/4aa189fdbb930700b7620b70739229ed9bfc9e38">Verify the hosted Caddy FerretDB plugin test matrix</a>. Thanks to xet7.</summary>

The [updated test matrix](https://github.com/wekan/caddy-ferretdb-plugin/actions/runs/49440815506)
passed Go vet and tests on Linux, macOS, and Windows at Caddy FerretDB
plugin commit `2cfa9220db`, which includes the module and cache path fix
and the S2 geometry dependency.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/d471f105233f5c4036486fd45652bcff1b6ebf7a">Fix Windows filenames in the Caddy Excel thumbnail test</a>. Thanks to xet7.</summary>

The [Caddy WeKan fixture](https://github.com/wekan/caddy-wekan-plugin/commit/1535cec07a91a921d96ed8bd9952d4d0f738cdc1)
uses decimal attachment IDs so Windows accepts every thumbnail filename.
The previous hosted matrix passed on Linux and macOS. The corrected test
passed on macOS ARM64 and cross-compiled for Windows amd64.

</details>

Thanks to above GitHub users for their contributions.

This release updates Docker Compose:

<details>
<summary><a href="https://github.com/wekan/wekan/commit/2d22673f3789ef6374b2a4704947dba820ecfbf1">Document the Amazon DocumentDB proxy in Docker Compose</a>. Thanks to xet7.</summary>

The commented example shows the FerretDB proxy, the AWS CA bundle mount,
and the WeKan connection settings for an existing cluster.

</details>


<details>
<summary><a href="https://github.com/wekan/wekan/commit/a79e2eb5bb6db803a2fb7250d54dadef4d7457d0">List Amazon DocumentDB as a FerretDB proxy option</a>. Thanks to xet7.</summary>

The database guide links to the deployment steps and documents the
verification status separately from the live database test matrix.

</details>


<details>
<summary><a href="https://github.com/wekan/wekan/commit/e60bcc1037e38a57d62cfc9f26a1e9a2298ef585">Document Azure Cosmos DB for MongoDB in Compose</a>. Thanks to xet7.</summary>

The commented example connects directly over TLS and uses polling for
Meteor reactivity. The database guide links to the setup and records
the verification status.

</details>

# v13.57 2026-12-14 WeKan ® release

**In short:** The Jira Cloud description check verifies block link cards
inside expandable sections while checking that existing media and managed
links survive the same edit. The v13.55 hosted builds also confirmed the
AppImage and LoongArch build fixes. WeKan ZIP imports now recover uniquely
named attachments from older exports. Jira imports reconnect attachments
whose names use different Unicode forms, and Board Sync supports Tasks.org
CalDAV collections. OpenProject imports preserve work package cost totals
and meeting agenda records. Node and Bun release bundles receive the
MongoDB driver, WebSocket driver, and CSS parser security updates.

This release improves List Sync previews and tests:

- [Resolve OpenProject custom principal choices under URL prefixes](https://github.com/wekan/wekan/commit/3ccd53b4a8521d52ac63189f71ef01b15dc04102).
  API export can read prefixed destination principal links and catalogs,
  resolve untitled choices, and confirm the saved assignment. Duplicate
  names and unreadable candidates still prevent an ambiguous assignment.
  Thanks to xet7.

- [Import OpenProject custom version and list options under URL prefixes](https://github.com/wekan/wekan/commit/cc07d4d55e0927383fdec820978aea820cb68df1).
  API import and List Sync resolve inline options, workspace version
  catalogs, and individual option links while retaining the selected IDs.
  Thanks to xet7.

- [Preserve prefixed OpenProject hierarchy choices in import and Sync](https://github.com/wekan/wekan/commit/1bffd9a3000eb232389df6cc9af3a88c29790d14).
  Import keeps hierarchy item IDs, parents, and exact weights when the
  server uses a URL prefix. List Sync verifies assignments and optional
  clears through the edit form and the saved work package.
  Thanks to xet7.

- [Preserve OpenProject custom choice export under URL prefixes](https://github.com/wekan/wekan/commit/e2d817aa2edff947ad87e0a5ad9dc4fe71aaf7e7).
  Export reads prefixed destination choice links and verifies the saved
  choices. Hierarchy options with identical leaf labels still require a
  unique matching branch.
  Thanks to xet7.

- [Resolve OpenProject workflow choices under URL prefixes](https://github.com/wekan/wekan/commit/c46b5034b63236112768f576b69c5aa07de4d52b).
  API export and List Sync resolve status, priority, and type through the
  destination's form and catalogs. Prefixed form responses can confirm
  completion and workflow transitions.
  Thanks to xet7.

- [Resolve OpenProject budget choices under URL prefixes](https://github.com/wekan/wekan/commit/bcfcbc33805943f75836d71a163db9705c8187f0).
  Export and List Sync use the destination form's allowed budgets and
  confirm the saved assignment when the server uses a URL prefix.
  Thanks to xet7.

- [Support OpenProject category catalogs under URL prefixes](https://github.com/wekan/wekan/commit/e849023eb9742bb217cfe42664efd27b443a9d8b).
  API export and List Sync use the destination workspace's allowed categories.
  Chromium confirmed that adding and removing category labels preserves
  categories changed upstream.
  Thanks to xet7.

- [Confirm OpenProject version exports under URL prefixes](https://github.com/wekan/wekan/commit/640ec163fb599e163f436c3f75cc42ee2b18fbb2).
  Chromium verified that a card export can read a paginated destination
  catalog and confirm two target versions and one observed version when
  the server uses a URL prefix.
  [Create and finalize new releases under the same prefix](https://github.com/wekan/wekan/commit/4e6458afaa26d1b4593174c0ea26588cab4ed122).
  Chromium verified that the export assigns the release before locking it.
  [Confirm List Sync version write-back under the same prefix](https://github.com/wekan/wekan/commit/dc242641286ba9ba251df69a6fd7f2b325e91c37).
  Chromium verified that a card can update and clear observed versions,
  and that Sync preserves assignments changed upstream.
  Thanks to xet7.

- Preserve OpenProject work-package source paths in API import, List Sync,
  and JSON export when the server uses a URL prefix. Selecting path fields
  keeps source references without requesting the linked collections.
  Chromium verified that a prefixed watcher path is saved on the card.
  [Work-package paths](https://github.com/wekan/wekan/commit/7189389b6a569df82e9257f989a7cf0138f236f0).
  [Resolve prefixed resource links and completion](https://github.com/wekan/wekan/commit/0376dacff047918934fee07e95de3c17e14858ff),
  including status and type titles. Chromium checked the work-package
  and schema references.
  [Preserve prefixed link collections](https://github.com/wekan/wekan/commit/ae9cd766b0728fbeb8983a6ddeb03773a5f396ea),
  including versions, labels, categories, and hierarchy. Import and JSON
  export kept separate IDs for versions with the same name. Chromium
  verified observed versions, labels, and hierarchy links. Thanks to xet7.

- Sync OpenProject assignees, responsible users, and watchers when the
  source server uses a URL prefix. Chromium verified that Sync preserves
  local watchers and keeps existing mappings when source data is unavailable.
  [Implementation](https://github.com/wekan/wekan/commit/3935b9e0e622f071dcb488f7f3f866143fac3660).
  Thanks to xet7.

- Preserve author, project, and revision references when importing or
  syncing repository revisions from OpenProject servers with a URL prefix.
  Chromium verified that OpenProject JSON export keeps the references and
  the prefixed path to the repository view.
  [Implementation](https://github.com/wekan/wekan/commit/4e408fe2a869868b3e9f129f6b9d2d35ba00efe0).
  Thanks to xet7.

- Preserve external file-link metadata in API import, List Sync, and
  OpenProject JSON export when OpenProject uses a URL prefix. Chromium
  verified that Sync keeps saved links when access is denied and clears
  them after a complete empty response.
  [Implementation](https://github.com/wekan/wekan/commit/bc567c305caf9fec8d868c8b084aaaaf9030589d).
  Thanks to xet7.

- Verify recovery when an OpenProject calculated field returns an error.
  The optional live check reads the same work package before and after the
  correction. Chromium verified that a calculated zero clears the saved
  error on the existing card and keeps unrelated custom-field records.
  [Implementation](https://github.com/wekan/wekan/commit/2a319e9a9a96a8a62310df5f2a335855b2a0797d).
  Thanks to xet7.

- Queue overlapping development builds and test runs in the same checkout.
  The runner keeps the shared bundle and dependencies available until the
  active test run finishes. Two Chromium runs started together on macOS
  built and passed in order.
  [Implementation](https://github.com/wekan/wekan/commit/7f4df314089785bacdafd9f3f610209bfbb319a7).
  Thanks to xet7.

- Preserve OpenProject work package meeting agenda items and outcomes in
  import, List Sync, and JSON export. Chromium verified that a denied
  read keeps the saved items and a complete empty report clears them.
  [Implementation](https://github.com/wekan/wekan/commit/4c261b8538f7d517dc1d017428561e2a470ca51f).
  Thanks to xet7.

- Preserve OpenProject overall, labor, and unit costs in import, List Sync,
  and JSON export. WeKan keeps the source currency formatting. Chromium
  verified that Sync accepts a reported zero and keeps totals when later
  reads omit them.
  [Implementation](https://github.com/wekan/wekan/commit/029c1a52894687e4d9b7abbd427b7b7d8249ead6).
  Thanks to xet7.

- Report CalDAV recurrence exceptions during task import. A series with
  excluded, additional, or rescheduled occurrences keeps its UID on one
  card and is flagged in the import report. Chromium verified that a series
  with an excluded occurrence has no automatic card recurrence.
  [Implementation](https://github.com/wekan/wekan/commit/4daef103f8b9c8f4844b5e4897e5cdc641300c69).
  Thanks to xet7.

- Calculate CalDAV due dates when a task provides a start and duration.
  Calendar days follow the task's time zone, and hours use elapsed time.
  Radicale verified both cases across a daylight-saving transition.
  Chromium confirmed that Sync updates the existing card, keeps its due
  date when a duration is invalid, and clears the due date when the source
  removes it.
  [Implementation](https://github.com/wekan/wekan/commit/21bd60e1327a24bfb98be8d21de5edcbb28ab2fd).
  Thanks to xet7.

- Set up Tasks.org CalDAV from Board Settings → Sync. Select the collection
  for a WeKan list and save its credentials. Chromium verified authenticated
  lookup, saving and syncing with a password that contains leading and
  trailing spaces.
  [Implementation](https://github.com/wekan/wekan/commit/4128c6000022a643dee8e896fd21538ba76e20f1).
  Thanks to xet7.

- Export cards to Tasks.org CalDAV collections. WeKan creates tasks with
  stable UIDs, preserves selected dates and parent links, and reports a
  conflict if a destination object already exists. Chromium verified a
  single synced-card export. Radicale confirmed the created task contents
  and refused the retry without overwriting them.
  [Implementation](https://github.com/wekan/wekan/commit/24224f6e621375cc5db7735af8b0e5b086e71495).
  Thanks to xet7.

- Import Tasks.org CalDAV collections and sync them into WeKan lists. Task
  UIDs keep the same cards when titles change. Sync reads dates, completion
  and parent links and keeps cards when later reports omit their tasks.
  Dates with a named IANA time zone keep the correct instant through
  daylight-saving changes. Verified in Chromium and against local Radicale.
  [Implementation](https://github.com/wekan/wekan/commit/ed1374119f6ac43c8f8f0dc68aae3cc4fda5880c).
  Thanks to xet7.

- Import OpenProject cost summaries and keep them current with List Sync.
  WeKan preserves the spent units and supplied unit names for each cost
  type and keeps the saved summary when the report is denied or incomplete.
  Chromium verified that WeKan exports the saved units and clears them after
  a complete empty read. Cost reports also work when OpenProject runs under
  a URL prefix.
  [Implementation](https://github.com/wekan/wekan/commit/cc92ff7b8834246061ce55cf12eeaa1f5e034556).
  Thanks to xet7.

- Preserve an OpenProject work package’s cost-summary reference in import,
  List Sync and JSON export. The source path is kept only when it belongs
  to that work package. All 83 references returned in a public OpenProject
  API sample survived export and reimport unchanged.
  [Implementation](https://github.com/wekan/wekan/commit/6ef36824c86c923c60280a8a774510e3c68699b1).
  Thanks to xet7.

- Match canonically equivalent Unicode attachment names in Jira imports.
  Named links and inline images resolve to the copied file even when Jira's
  wiki text and attachment list use different Unicode forms. If more than
  one attachment matches, the name stays unresolved even when a download
  fails. Chromium confirmed both board and scoped comment imports. The
  original description in [JRASERVER-29757](https://jira.atlassian.com/browse/JRASERVER-29757)
  verified both link forms against the public attachment inventory.
  [Implementation](https://github.com/wekan/wekan/commit/c2813c195655a3b467683743c5481fe7bac1f984).
  Thanks to xet7.

- Verify that a skipped Jira Data Center attachment download leaves a
  duplicate filename unresolved in an imported comment. Chromium used an
  original comment from [JRACLOUD-3156](https://jira.atlassian.com/browse/JRACLOUD-3156)
  and confirmed that the other file was still copied byte-for-byte.
  Thanks to xet7.

- Verify exact Jira Data Center attachment links and clickable table
  thumbnails in a running WeKan board. Chromium imported three public
  files from [JRACLOUD-3156](https://jira.atlassian.com/browse/JRACLOUD-3156)
  and checked their bytes. A locally prepared comment linked to the right
  copy by both absolute URL and site-relative path, retained both thumbnail
  destinations, and left the duplicate filename unresolved. Thanks to xet7.

- Verify copying a public Jira Data Center comment image into a running
  WeKan board. Chromium confirmed that the saved comment pointed to the
  copied file and WeKan served exactly the bytes from
  [JRASERVER-1391](https://jira.atlassian.com/browse/JRASERVER-1391).
  Thanks to xet7.

- Verify Jira Data Center comment attachment mapping with live issue data.
  Ten inline images and two named file references resolved to their
  corresponding local links. A duplicate filename stayed unresolved.
  [Named files and images](https://jira.atlassian.com/browse/JRASERVER-1391)
  and [duplicate filename](https://jira.atlassian.com/browse/JRACLOUD-3156).
  Thanks to xet7.

- Copy public Jira attachments during List Sync. WeKan requests the
  bytes without credentials, refuses redirects, and checks the file size
  before storing a copy. Existing copies stay available when later
  source reads lose visibility. Chromium verified that a second sync of
  [HTTP-1](https://jira.atlassian.com/browse/HTTP-1) keeps a single copy.
  [Implementation](https://github.com/wekan/wekan/commit/06e842c085).
  Thanks to xet7.

- Verify OpenProject target and observed version references with a
  [live work package](https://community.openproject.org/work_packages/83606).
  Import, JSON export, and List Sync retained both collections. WeKan's
  catalog reader returned the same 365 version IDs from the project and
  workspace endpoints. Thanks to xet7.

- Remove stale OpenProject object values from List Sync when the API
  explicitly returns a number, checkbox, plain or formatted text, or a
  list of scalar values for the same custom field, even when the response
  also contains a saved copy of the object. Sync keeps saved objects for
  unrelated fields even when the response contains newer objects elsewhere.
  Thanks to xet7.

- Preserve Jira worklog durations to the second when importing time
  entries. Short entries no longer accumulate rounding differences or
  create an extra undated entry when the worklogs already account for
  the reported total. Thanks to xet7.

- Preserve indentation on Jira Data Center code macros and keep lists
  adjacent to their preceding prose. A read-only edit check preserved the
  full description of [JRASERVER-71341](https://jira.atlassian.com/browse/JRASERVER-71341),
  including its image, lists, and literal blocks. Thanks to xet7.

- Preserve whitespace on Jira Data Center wiki prose lines and keep
  indented prose adjacent to literal blocks. A read-only edit check
  preserved an image and a multiline log from
  [JRASERVER-71341](https://jira.atlassian.com/browse/JRASERVER-71341).
  Thanks to xet7.

- Preserve indentation at the start and end of multiline Jira Data Center
  wiki panels. A read-only edit check on
  [JRASERVER-61600](https://jira.atlassian.com/browse/JRASERVER-61600)
  preserved its colored panel and thumbnail markup. Thanks to xet7.

- Preserve Jira Data Center wiki headings next to non-breaking spaces.
  A read-only edit check on
  [JRASERVER-76209](https://jira.atlassian.com/browse/JRASERVER-76209)
  retained the original headings, lists, and image markup. Thanks to xet7.

- Preserve spaces around standalone Jira Data Center thumbnails during
  description edits. Read-only checks kept the original wiki text while
  appending a paragraph to
  [JRASERVER-71514](https://jira.atlassian.com/browse/JRASERVER-71514) and
  [JRASERVER-74412](https://jira.atlassian.com/browse/JRASERVER-74412).
  Thanks to xet7.

- Preserve Jira Data Center wiki list spacing during description edits.
  A read-only check on [JRASERVER-76205](https://jira.atlassian.com/browse/JRASERVER-76205)
  kept the original lists, file references, and thumbnails with spaces in
  their filenames while preparing an appended paragraph. Thanks to xet7.

- Preserve original line endings inside unchanged Jira Cloud code blocks
  when editing the surrounding description. Verified both code blocks in
  [FRGE-450](https://ecosystem.atlassian.net/browse/FRGE-450). Thanks to xet7.

- Verify that local Jira Cloud description edits retain uploaded media,
  inline link cards, and other rich content from live issues.
  Checks covered [media in list items](https://ecosystem.atlassian.net/browse/FRGE-450),
  [mentions beside uploaded media](https://ecosystem.atlassian.net/browse/FRGE-2118),
  and [an inline card inside a panel](https://ecosystem.atlassian.net/browse/FRGE-1366).
  Thanks to xet7.

- Verify anonymous Jira Cloud access to public attachments. One-byte
  requests returned HTTP 206 with a Content-Range matching the reported
  file size for four public issues, including
  [AMPS-1616](https://ecosystem.atlassian.net/browse/AMPS-1616).
  Thanks to xet7.

- Preserve Helm release archives that GitHub Pages serves before their
  index entries appear. Release recovery now requires both the index
  entry and the public archive to be missing before treating a chart as
  absent from Pages. Thanks to xet7.

- Verify OpenProject relation records with a live work package pair.
  Import, JSON export, and List Sync retain the original direction and the
  Includes and Part of relation types in the source relation field.
  WeKan also shows the link as a related card.
  [OpenProject relation](https://community.openproject.org/api/v3/relations/71842).
  Thanks to xet7.

- Verify that Jira imports continue when project role details require
  sign-in. A public [Cloud project](https://ecosystem.atlassian.net/browse/ABD)
  supplied issues and project metadata. A public
  [Data Center project](https://jira.atlassian.com/browse/SER) also supplied
  seven role names. JSON export retained the metadata available on both
  projects. Thanks to xet7.

- Sum OpenProject worklog durations before rounding imported card time.
  This keeps rounding differences from accumulating across time entries.
  Thanks to xet7.

- Verify Jira Cloud import when administrative scheme reads require sign-in.
  WeKan imported two issues and five issue types from a
  [company-managed Jira project](https://ecosystem.atlassian.net/browse/ABD)
  even though both scheme endpoints returned HTTP 401. JSON export
  preserved the available metadata. Thanks to xet7.

- Preserve the OpenProject relation candidate path in import, card custom
  fields, JSON export, and List Sync. Verified with a
  [live OpenProject work package](https://community.openproject.org/work_packages/15339).
  Thanks to xet7.

- Use the assigned priority scheme to identify the default priority in
  Jira Data Center imports. If the scheme does not identify a default among
  its options, WeKan leaves the default unset. Thanks to xet7.

- Continue Jira import when the optional Agile catalog requires sign-in.
  WeKan marks sprint catalog data as unavailable and can still import
  visible issues and project metadata. Live checks verified that selected
  custom avatars survived import and Jira JSON export for
  [Jira Cloud](https://ecosystem.atlassian.net/browse/ABD) and
  [Jira Data Center](https://jira.atlassian.com/browse/SER). Thanks to xet7.

- Verify Jira assignee List Sync mapping against live [Cloud](https://ecosystem.atlassian.net/browse/AMPS-536)
  and [Data Center](https://jira.atlassian.com/browse/JRASERVER-9) issue data.
  Cloud used account IDs when the API withheld email addresses. Data Center
  used usernames. Both mapped unassigned issues to an empty field.
  Thanks to xet7.

- Verify Jira Cloud status category timestamps against [a live issue's history](https://ecosystem.atlassian.net/browse/AMPS-536).
  Import and List Sync preserved the timestamp of the move from New to
  Resolved. Jira kept that timestamp through four later transitions within
  the Done category. Thanks to xet7.

- Verify Jira Cloud time tracking against [an issue with logged subtask work](https://ecosystem.atlassian.net/browse/AMPS-536).
  Import and List Sync mapping preserved Jira's estimates, time spent, and
  progress across the parent and all 12 subtasks. Two worklog entries
  totaled 15 hours, matching the parent's aggregate time spent. Thanks to xet7.

- Verify missing Jira Cloud durations against [a live issue](https://ecosystem.atlassian.net/browse/FRGE-1000).
  Import kept the unreported estimates and spent time empty. The List Sync
  planner kept an existing card's values when a second API read omitted
  the time fields. Thanks to xet7.

- Verify Jira Data Center time tracking against [an issue with logged subtask work](https://jira.atlassian.com/browse/JSWCLOUD-521).
  Import and List Sync mapping preserved the source estimates, work totals,
  and progress. The two subtasks’ worklogs totaled 12 hours, matching the
  parent’s aggregate while its own time stayed empty. Thanks to xet7.

- Verify REST v2 import against [Atlassian’s public Jira Data Center instance](https://jira.atlassian.com/rest/api/2/serverInfo).
  On December 14, WeKan fetched both issues in the HTTP project from Jira
  10.3.29. The parser also preserved the keys and descriptions of five
  OAuth 2.0 issues and all 26 comments returned for them.
  Legacy REST v2 checks fetched all five issues in XWiki’s Back To Top project
  on [Jira 9.3.0](https://jira.xwiki.org/rest/api/2/serverInfo) and parsed five
  MariaDB issues with all 70 returned comments on
  [Jira 8.20.16](https://jira.mariadb.org/rest/api/2/serverInfo). Thanks to xet7.

- [Preserve legacy OpenProject GitHub pull-request records](https://github.com/wekan/wekan/commit/f02f311d8a1aa5bdb66d62db215a3ae25584099a).
  OpenProject import, JSON export, and List Sync retain pull requests
  from the older GitHub integration in the repository merge-request field,
  including draft and merge state, the merge author, counts, labels with
  their colors, and check-run results and summaries.
  Sync coverage reports these records under the merge-request field. A live
  OpenProject 18 test verified a populated pull request, its linked check
  run, and the WeKan JSON round trip. Thanks to xet7.

- [Reserve all mapped Sync origins before moving cards](https://github.com/wekan/wekan/commit/eff9f4a3a356b06057f78c0cc63247bb4c250f4a).
  When another run is using any origin list, Sync leaves every card in the
  batch in its original list and reports that Sync is busy. Thanks to xet7.

- [Use consistent workspace links for OpenProject saved queries](https://github.com/wekan/wekan/commit/a1417eaddd3da59e58f5474a54a34a10bf0baac4).
  Board Settings and List Sync verify query ownership using links from the
  configured OpenProject instance, including URL prefixes. Thanks to xet7.

- [Preserve OpenProject program and portfolio source paths](https://github.com/wekan/wekan/commit/ce2559edd19334d4425496ef42c844331435b3f4).
  Import, JSON export, and List Sync retain these work package references
  in the source workspace field. Import and Sync also look up missing
  workspace names when the API confirms the linked resource. Thanks to xet7.

- [Block scoped Sync while list recovery is pending](https://github.com/wekan/wekan/commit/b40e20fd1aaefa2bf70d37f39f242e96beac1aa3).
  Card and swimlane previews and runs now report the pending list operation
  before contacting the source. Thanks to xet7.

- [Preserve Jira Cloud list items that start with nested lists](https://github.com/wekan/wekan/commit/392d99bc9bb4aa7622b95e2e03379304c9ddf921).
  Editing description text keeps nested lists and their numbering in place,
  including in table cells. Chromium verified that imported cards render
  the nested list with the original start number. Thanks to xet7.

- [Preserve external images in Jira Cloud media groups](https://github.com/wekan/wekan/commit/013911ea20eb50ce0f49bc4c24d30469aeef4b4b).
  Editing nearby description text keeps external images and existing files
  together in their original group. Thanks to xet7.

- [Verify Azure DevOps scoped live field reads](https://github.com/wekan/wekan/commit/10e0bf142734aae666d7980bb3c7f7aeec572755).
  The checker compares dates, tags and completion, and can require two
  populated mappings with the same state name. Thanks to xet7.

- [Check undated completion in TickTick live reads](https://github.com/wekan/wekan/commit/4838069f3224c8ccd7273732d06869cf5d05424f).
  Verify that a selected completed task produces an undated card from
  both project and mapped column reads. Thanks to xet7.

- [Verify attachment inventories in the Fizzy live check](https://github.com/wekan/wekan/commit/0d9131a934e642a6ca32a4fc37049e5cdee7fb5c).
  The checker compares the selected card’s attachments in the board and
  mapped column API reads. Thanks to xet7.

- [Check all mapped Sync origins before moving cards](https://github.com/wekan/wekan/commit/de9d83527386acf32ccbf15f3f026f6d391e990f).
  Preview and Sync report a pending operation on any affected list before
  moving cards from the batch. Thanks to xet7.

- [Check all mapped Sync destinations before moving cards](https://github.com/wekan/wekan/commit/d823a1f3b0af623b8578652842ff90c6537efa6b).
  When an incoming card needs an unavailable swimlane, Sync reports the
  problem before moving any cards in the batch. Thanks to xet7.

- [Validate mapped Sync preview destination swimlanes](https://github.com/wekan/wekan/commit/6d216934c4836bd60cfa9b97d829b7f7b0753e68).
  Preview and Sync both reject moves into an archived swimlane and keep the
  existing card in its current list. Thanks to xet7.

- [Preview field changes on cards moving between mapped lists](https://github.com/wekan/wekan/commit/f2e09ac91476f29441f8af29cef69a64fec70b24).
  A single preview row shows the move and the incoming field changes, while
  the card stays in place until Sync is applied. Thanks to xet7.

- [Use shared source validation in standalone List Sync tests](https://github.com/wekan/wekan/commit/918b6dc39b9fcee16eaf3e4746687cca012f162e).
  Response validation and board setup tests load the same source identity
  rules as the running app. Thanks to xet7.

- [Restore the Google Tasks and Zenkit parent Sync tests](https://github.com/wekan/wekan/commit/3fca0aa35ad9ac07397ab7511e5c620ba28c1ab9).
  Both tests now use the same mapped-list identity check as the running app.
- [Verify durable List Sync routing through the shared project lease](https://github.com/wekan/wekan/commit/2c9169446ba80751ace925bbc63dff82b2fa09c1).
  The test checks that both manual and scheduled runs use the lease before
  reconciling a list. Thanks to xet7.
- [Classify the checklist source key in the card email audit](https://github.com/wekan/wekan/commit/28ad1d9cab6952d510ed3027fbd09e4fdfe61da0).
  The inventory records that card emails omit this internal Sync field.
  Thanks to xet7.

This release improves API import and verification:

- [Preserve Jira Cloud external media during description edits](https://github.com/wekan/wekan/commit/6855b3acb00072eece3fad2655cbb87eff725207).
  Sync retains the original media block and its formatting in descriptions,
  expandable sections, and table cells. The read-only Jira check verifies
  the original media positions. Thanks to xet7.

- Verified target and observed version export against OpenProject 18.0.2.
  The live workspace saved and returned both version assignments. Its
  version catalog returned all results despite a reduced API page limit.
  The automated export test covers paginated catalogs. Thanks to xet7.

- [Include the default OpenProject type when exporting custom fields](https://github.com/wekan/wekan/commit/463581d9efcc8dc325fe1d0c21fb9fd3b8ca21bb).
  OpenProject 18.0.2 saved single- and multi-user custom fields using a
  reviewer from the third page of the allowed principals. Thanks to xet7.

- [Reuse verified OpenProject label IDs in API export](https://github.com/wekan/wekan/commit/804e04873ad7079d37d667a0e2292396cbd34936).
  Same-instance export preserves same-name assignments whose saved IDs
  the destination workspace and create form confirm. Chromium verified the
  same-name fixture. A live OpenProject 18.0.2 workspace confirmed import
  and re-export of an existing label by its saved ID. Thanks to xet7.

- [Use synced OpenProject label IDs for write-back](https://github.com/wekan/wekan/commit/45082baae1d4bcb5224cbd219e1979e9b1c040e2).
  List Sync can edit labels when multiple assignments share a name and
  their source IDs match the saved mapping. Thanks to xet7.

- [Keep OpenProject reference baselines in the card schema](https://github.com/wekan/wekan/commit/c1674a5db7b7085ff40b0271bffa141a3b60e479).
  List Sync saves source references and their field mappings for later
  comparisons. This covers versions, categories, project metadata, and
  work package links. Thanks to xet7.

- [Preserve OpenProject source label references](https://github.com/wekan/wekan/commit/289098dd9b334f4028df24bb7267445a60cbbfdf).
  Import, JSON export, and List Sync retain source label paths and titles
  independently of editable WeKan card labels. The board JSON round trip
  was verified in Chromium. Thanks to xet7.

- [Preserve OpenProject author and reporter references](https://github.com/wekan/wekan/commit/b467abcba03f6c54b023a4b6e94956321a12e6f9).
  Import and List Sync retain the original user paths as read-only metadata.
  OpenProject JSON export includes them when People is selected.
  Thanks to xet7.

- [Preserve OpenProject calculated custom field errors](https://github.com/wekan/wekan/commit/155b809f7e958390902ee32fed1088fc55e42846).
  Import, JSON export, and List Sync preserve source error codes and
  messages. Sync clears a saved error when the same field reports a numeric
  result without errors. Thanks to xet7.

- [Check paginated KanbanFlow column mappings](https://github.com/wekan/wekan/commit/ad3ff79c8fee74f325762f5a9363c9a8ac622ca4).
  The read-only check compares task IDs and swimlanes across the mapped
  destination and whole-board reads. Thanks to xet7.

- [Preserve embedded Jira Cloud links inside expandable sections](https://github.com/wekan/wekan/commit/3c8bcbe84d67634c996a7d011b7ea9262724e908).
  Description edits keep the original embedded link and its layout beside
  existing media. The read-only check verifies its original position.
  Thanks to xet7.

- [Recover attachments from older WeKan ZIP exports](https://github.com/wekan/wekan/commit/6047a8d2e4f059f8111e5f0391eb8976a72cae80).
  Imports match complete attachment IDs, including IDs with dashes, and recover
  uniquely named files from older archives. Ambiguous files are skipped.
  Thanks to AhmedLukman and xet7.

- [Move Jira and OpenProject cards between mapped statuses](https://github.com/wekan/wekan/commit/0090abfbcf4b5537a820d1ecd69230d7b94c1c03).
  The destination status moves the same card and keeps its local data.
  Missing cards stay in their current list while the destination is
  unconfirmed. Saved queries keep separate cards. Verified against OpenProject
  18.0.2 with a real status change and a restricted project credential.
  Thanks to xet7.

- [Preserve omitted OpenProject custom field objects during Sync](https://github.com/wekan/wekan/commit/4e5f22541728b63c16aa3a444ee7401e928fcdbd).
  Sync updates objects by field ID and clears a saved object when the source
  explicitly returns null or an empty collection.
  [Preserve OpenProject plugin objects that contain raw values](https://github.com/wekan/wekan/commit/a1d78c393f2bd93ea554ccdde74e579c292035b8)
  keeps their metadata intact across import, JSON export and Sync.
  [The read-only OpenProject check](https://github.com/wekan/wekan/commit/26731fa84c6580ad20b194bec5cac3a273995b06)
  verifies the round-trip, Sync plan and coverage report with workspace data.
  Thanks to xet7.
- [Register Microsoft Lists API in the import coverage checks](https://github.com/wekan/wekan/commit/2f6e7a0a414d0d9c154a865e08f0b28c1db440fe).
  The import-source and documentation checks now include the API option.
  [Board Settings → Sync offers Microsoft Lists](https://github.com/wekan/wekan/commit/496e55c0d88513c3499b8bdc63c9be48b920c531).
  [The full-app test](https://github.com/wekan/wekan/commit/0648f0c57b6a3e5fa33e39319f10879d2ddd48e9)
  saves a board mapping and uses it to update the imported card.
  Thanks to xet7.

- [Import and sync Microsoft Lists through Microsoft Graph](https://github.com/wekan/wekan/commit/c6e9d15cf03d24d69c537ba8558cba7ce3156f9d).
  Choose a SharePoint list in API import or List Sync. Sync matches cards by
  item ID and refreshes titles, plain-text descriptions and dates while
  retaining cards the credential can no longer read.
  [Export cards directly to a Microsoft List](https://github.com/wekan/wekan/commit/1888f58d0518174712cf7bca82daef71139c948c)
  sends titles, plain-text descriptions and dates into writable columns.
  The result reports created item IDs and skipped fields.
  [Export tests](https://github.com/wekan/wekan/commit/e750655cc8ca14c1b49617ec8aef3206013963d1)
  verify the selected card and destination in Chromium and confirm that
  losing board access stops the next item from being created.
  [Write back Microsoft Lists edits with item ETags](https://github.com/wekan/wekan/commit/fd90365898941c72e9bfa7b5188523cfb120fa8c)
  sends selected title, plain-text description and date changes after
  checking the saved baseline. Graph rejects a stale item ETag.
  [The provider check](https://github.com/wekan/wekan/commit/694f0b304142b73d717a6d7c4362d8bd226136ff)
  includes Microsoft Lists alongside the other write-back services.
  [The full-app test](https://github.com/wekan/wekan/commit/aa506e68fb94178b079256ec4eb09c6e5272b595)
  imports a card, renames it and clears its due date through Sync, then
  confirms it stays on the board after it disappears from the source read.
  Thanks to xet7.

- [Map Microsoft Lists choice values to WeKan lists](https://github.com/wekan/wekan/commit/bc263bd85f93e0de0be76ff07bcd2699317bfec0).
  Board Sync can map dropdown and radio button choices separately. A remote
  choice change moves the existing card between lists and keeps local data.
  [Validate item IDs before filtering choices](https://github.com/wekan/wekan/commit/0e6974aec5ccbeeb093e8c885576b687b7127672)
  rejects repeated IDs across Graph pages before they can affect Sync.
  [Show the SharePoint site field in Board Sync](https://github.com/wekan/wekan/commit/ef725d744fdff8678e0bbad6503a9da712d379c5)
  enables choice lookup and mapping from the board settings.
  [The read-only choice check](https://github.com/wekan/wekan/commit/250076d893d280b692e92d38376c7acd806c296e)
  compares scoped item IDs with the full-list read, including case-sensitive
  choices and an explicitly empty value.
  Thanks to xet7.

- [Move Zenkit cards between mapped categories](https://github.com/wekan/wekan/commit/797a0479b5c2178d2c3d5bfec8d2d9ab896db401).
  A change to a single mapped category or a mapped empty value keeps the
  existing card and its local data. Mappings for other fields stay separate.
  Thanks to xet7.

- [Move Focalboard cards between mapped property options](https://github.com/wekan/wekan/commit/8ae34c478073bbd5355bd40b00a7e35ded372cab).
  A change to a single mapped option or a mapped empty value keeps the
  existing card and its checklist items. Verified both moves on standalone
  Focalboard 7.11.3, including checklist completion and retention of a local
  checklist edit. Thanks to xet7.

- [Move Redmine cards between mapped issue statuses](https://github.com/wekan/wekan/commit/76d21f6a00e230f68783c64c855af0760d2a2a61).
  The destination sync keeps the card, its local data, and its links to
  parent and dependency cards in the same project. Verified on Redmine 7.0.4
  by closing and reopening an issue and testing a restricted project read.
  Thanks to xet7.

- [Move Taiga cards between mapped work-item statuses](https://github.com/wekan/wekan/commit/07260d43e7bc3aa52109458d17b4fee7f3455af6).
  The destination sync keeps the card, copied attachments, and links to
  the epic or user story. Both Taiga server URL forms work with existing
  mappings. Verified on Taiga 6.10.2 with a story, its epic and a signed
  attachment, including a restricted project read. Thanks to xet7.

- [Move Kanboard cards between mapped columns](https://github.com/wekan/wekan/commit/3086a5ee6d21b7a02409be10668deb557d2255d6).
  The destination sync keeps the card and its local data. Later title and
  description write-back uses the destination mapping. Verified on Kanboard
  v1.2.59 that moving and closing a task keeps its WeKan card and that a
  later title edit reaches Kanboard. Thanks to xet7.

- [Move Nextcloud Deck cards between mapped stacks](https://github.com/wekan/wekan/commit/1ccb141492d5bb67e7b2636a8c446457c1d21a66).
  The destination sync keeps the card and its local data, including moves
  between stacks with the same title or lists in separate swimlanes.
  Verified the move, due-date clear, and completion update on Deck 1.16.9.
  Thanks to xet7.

- [Accept empty Nextcloud Deck stacks in API import and List Sync](https://github.com/wekan/wekan/commit/12f9e38ab973b80a33b874ccfa393d247e954819).
  Deck omits the cards property for empty stacks. WeKan accepts those
  stacks and still validates returned card data. Thanks to xet7.

- [Move Planka cards between mapped lists](https://github.com/wekan/wekan/commit/ba918e2f4b5ef003f335e71e3fa6adcfc04471b7).
  The destination sync keeps the card and checklist item IDs. Pending comment,
  checklist and label changes can write back through the destination mapping.
  Verified on Planka 2.3.1, including comment and checklist edits and
  deletions, label removal, and a title edit. Thanks to xet7.

- [Move KanbanFlow cards between mapped columns](https://github.com/wekan/wekan/commit/305aff7be8b72807ef8e38a200e435172dd9669a).
  The destination sync keeps the card and its local checklist, including
  moves between source columns that share a title. Thanks to xet7.

- [Move Vikunja cards between mapped manual buckets](https://github.com/wekan/wekan/commit/998828821da93bda6458ee142773b43a68991e36).
  A move within the same view keeps the card, its parent and its dependency
  links. Verified the move and title write-back through the destination
  mapping on Vikunja 2.8.0. Thanks to xet7.

- [Keep Microsoft Graph pagination on the configured origin](https://github.com/wekan/wekan/commit/573ad888c654be911d3c50d09edc307a7c24f1f4).
  Microsoft To Do now uses the shared Graph pagination check, which also
  rejects next-page links with a different HTTPS port.
- [Verify moved checklist identity in native import and regex audits](https://github.com/wekan/wekan/commit/6072141c0debadb8fa5beaf9a5747bcd6aa59aa1).
  Native board import omits the original checklist Sync key. The regex audit
  checks that the pattern uses an escaped prefix and fixed provider suffixes.
  Thanks to xet7.

This release updates import and export documentation:

- [Document the Planner and monday.com API import options](https://github.com/wekan/wekan/commit/6bd369f9b2a0df1b800ea0e08adbc42a5165bb08).
  The guides distinguish the API options from Excel import. Thanks to xet7.

This release improves Jira Cloud verification:

- [Preserve Jira Cloud paragraph and heading alignment](https://github.com/wekan/wekan/commit/8a1db746161fcae0dbdbe72cf971702d2ca3a839).
  Centered and end-aligned text keeps its alignment through import and
  description write-back, including in table cells.
  [The read-only check](https://github.com/wekan/wekan/commit/dce441afc3b4efd33a5a827686bccc278d530b0b)
  tests whether the marks stay in place after a local edit.
  [Preserve Jira Cloud paragraph and heading indentation](https://github.com/wekan/wekan/commit/8691e15918cbf51d05fc1c5e8bae58919449875b)
  retains indentation levels one through six, including in table cells.
  [The indentation check](https://github.com/wekan/wekan/commit/1d7c4aed25b84a6eec6ce3330b5d570e1c702230)
  compares the original and outgoing ADF blocks. Thanks to xet7.


- [Preserve layout on empty Jira Cloud list paragraphs](https://github.com/wekan/wekan/commit/0fbc70c01d0815a46324d2fbfba6517c23f4b000).
  Editing nearby list text keeps the empty paragraph and its formatting.
  Thanks to xet7.

- [Preserve code blocks in Jira Cloud panels](https://github.com/wekan/wekan/commit/21fdc1a7d6a398e63a63a231dadb1a36d1774f0a).
  Editing nearby prose keeps the code, its language and its identifier,
  including in panels inside table cells. Thanks to xet7.

- [Preserve Jira Cloud dividers in panels and table disclosures](https://github.com/wekan/wekan/commit/b35453db4f6e335168729c771665dda78cf08bce).
  Editing nearby text keeps the divider and its original identifier.
  Thanks to xet7.

- [Preserve block link cards inside Jira Cloud panels](https://github.com/wekan/wekan/commit/eeb2971f7b904ba8dc9edd89497015a8c3a571c7).
  Editing nearby text keeps the link card and its identifier, including
  in panels inside table cells.
  [The read-only panel check](https://github.com/wekan/wekan/commit/afa00c993303c7459de61581e56c23a67a39ed6d)
  compares those blocks, code, and dividers at their original positions.
  Thanks to xet7.

- [Check Jira Cloud attachment visibility without copying files](https://github.com/wekan/wekan/commit/ef4e53248053c1fbc36a4ec24a00227990d3b43e).
  The check compares authenticated and anonymous reads of public and
  restricted attachment controls. Thanks to xet7.


<details>
<summary><a href="https://github.com/wekan/wekan/commit/9f2781c4b9b102b4073a72eff8c6a00dd526d4f3">Verify expandable Jira Cloud block links in the live checker</a>. Thanks to xet7.</summary>

The read-only check compares the link card and its position in the
expandable section before and after a local description edit.
[Block links in Jira Cloud tables](https://github.com/wekan/wekan/commit/dbc79778fc97ea1d502c5bd26e60f650fdedcaab)
retain their card type and local ID after edits to surrounding text.
[The read-only check](https://github.com/wekan/wekan/commit/f97d586ce69043bde73d194f13537559f1ac6199)
verifies that each block link card stays in its original table cell.
[The Jira Data Center check](https://github.com/wekan/wekan/commit/987cb1ad57fee484477c64a210026050ff764afa)
checks a linked image in Jira’s rendered table and verifies that a local
description edit preserves the wiki image markup.
[The read-only nested quote check](https://github.com/wekan/wekan/commit/52dae330d73917ba08c4e0c5113a1297d06ae1ba)
verifies that Jira renders both inner paragraphs inside the outer quotation
and preserves the surrounding text.
[Duplicate Jira attachment names](https://github.com/wekan/wekan/commit/c9ba03b69b00c6187691c5c784e76de91ea86bbf)
stay unresolved in imported comments and descriptions even if only one
copy downloads successfully.
[Exact Jira attachment URLs](https://github.com/wekan/wekan/commit/b23ae5bfdab3cf644ae1092315593000b0b334de)
resolve to the corresponding imported files even when filenames are shared.
[Bare attachment URLs](https://github.com/wekan/wekan/commit/9ac83aec9a8636de3eebee4e2b4113679a66be25)
resolve to those files too and retain their original visible text.
[Attachment URLs with parentheses or entity-like query text](https://github.com/wekan/wekan/commit/c3e9877f37d9985b6358966c8698e4f34042bcdd)
also resolve while preserving the original Markdown link structure.
[The Data Center check can verify comment attachments](https://github.com/wekan/wekan/commit/644e82f72d266ed25f46f7ae1fb68cc90c1b112e)
using duplicate filenames, unique file references, and exact URLs.
[Site-relative Jira attachment links](https://github.com/wekan/wekan/commit/c11cf05ed584fd9ba9637cd2529c4dd9cdc8d8f1)
resolve in imported descriptions and comments when the URL on the issue’s
origin matches an imported file.
[Site-relative attachment links in Jira Data Center tables](https://github.com/wekan/wekan/commit/d4af0695c8b1b422ce2fe6e3ad5a4a872bbf47c2)
stay in their original cells and link to the imported file when available.
[The read-only Data Center check](https://github.com/wekan/wekan/commit/5094be675f6f360d679882ec5eaf228f69497407)
can verify a site-relative attachment link in a comment table.
[Clickable Jira table thumbnails](https://github.com/wekan/wekan/commit/63a789027efb98311ad364567942f72984ff796a)
retain their image options and link to the imported file when the
site-relative destination matches that file.
[The read-only checker verifies both destinations](https://github.com/wekan/wekan/commit/1fab41199852e3f841a5664200b50329058921fd)
in a clickable comment-table thumbnail.
[Site-relative Jira image links with query strings](https://github.com/wekan/wekan/commit/920c54793511d761ca7f16a5d9156c2834e7a73c)
retain their image options and match the full download URL in table cells.

</details>

[The import menu offers the YouTrack API under issue trackers and groups Focalboard API with Kanban tools](https://github.com/wekan/wekan/commit/5eb161cbd55dfb2aae8a833b829bde240987e32d).
[The format index links the API import instructions for both tools](https://github.com/wekan/wekan/commit/f7a88789f380e042aaeb37b024b80d417130f0d2).

[Focalboard and release regression checks](https://github.com/wekan/wekan/commit/a0630579251ce24d4cb37230700337ad3a517b3a)
now distinguish the provider client from platform fetch calls, pass fixture
paths through the shell environment, and verify Launchpad links by URL.
[The Meteor startup test](https://github.com/wekan/wekan/commit/5bbd4ddac93e0133054ebe169307bba15b446a4f)
checks the configured release in an isolated app directory without relying
on the repository’s generated dev-bundle link.
[BSD bundle builds verify the Node.js operating system and CPU architecture](https://github.com/wekan/wekan/commit/29691e2be7bc202eb33ace04411c78e2b73a3244)
before rebuilding native dependencies.
[Helm releases verify the public Pages index and archive SHA-256](https://github.com/wekan/wekan/commit/8d5bfb56a68192cc3cc7ae1ebb11dc34539b9959)
before reporting publication. Recovery also verifies archives that the
public index already lists.
[Helm recovery preserves packages already on gh-pages](https://github.com/wekan/wekan/commit/17ee56c66b11179dd7cd301831865a198fb054e2)
when the public Pages deployment is still pending.

[Admin Panel Problems records comment reactions refused by per-list permissions](https://github.com/wekan/wekan/commit/373679617e0721c35731ee58e96c2e046f836da6).
The event records the signed-in caller and does not lock the account.
[Problems also records a mismatched SAML browser verifier](https://github.com/wekan/wekan/commit/fb10fc5b00d000a464cbcf7a79b1d4931735f1a3)
for a completed login without recording the credential or verifier.

[The Caddy plugin’s History view shows legacy attachment filenames and standalone dates](https://github.com/wekan/caddy-wekan-plugin/commit/c1e428bf7ba983287d8e1d9193fa9e1ef5933b43).
The History and time-correction tests passed locally. The
[History view regressions](https://github.com/wekan/caddy-wekan-plugin/commit/91978f25850cb3b6e40ba51c5215097428f534ad)
use distinct edit timestamps and check the translated Planning Poker label and
a stored lifecycle date. The suite passed three consecutive runs.

This release fixes development build audit findings:

- [Clean up release dependency patcher workspaces](https://github.com/wekan/wekan/commit/42b0c21c6816346ae3047e446876c0da6f9ec6e7).
  Dry runs skip temporary directory creation. The patcher removes its
  install directory after success or failure, so an npm retry starts with
  a fresh workspace. Thanks to xet7.

- [Update Meteor test bundle dependencies before installation](https://github.com/wekan/wekan/commit/b449481ec23bda962a772bc68233a8f4a9f0712c).
  Use node-gyp 13.2.0, Underscore 1.13.8, and a patched tar for node-pre-gyp.
  The macOS test bundle install reported zero npm audit findings and
  passed the Chromium smoke test. Thanks to xet7.

- [Resolve package aliases before pruning release bundles](https://github.com/wekan/wekan/commit/e1cf3956e20c0e6f4a7923948b53c7b65161d855).
  The macOS ARM64 release bundle passed pruning, the startup smoke test,
  and the artifact audit after the case-insensitive path fix. The packaged
  launcher started WeKan with bundled FerretDB, created its SQLite database,
  and served the health and sign-in endpoints. Thanks to xet7.

- [Allow the exact Preact funding URL in Meteor's generated FullCalendar shrinkwrap](https://github.com/wekan/wekan/commit/d7ae3cc47d53de53296e2809e148d5e23b0104db).
  The audit still flags the URL in application code and flags unreviewed URLs
  in the same shrinkwrap. Thanks to xet7.

This release records a FreeBSD ARM64 build fix:

- [Fix the Node.js v26.15.0 zlib link on FreeBSD ARM64](https://github.com/wekan/node-patches/commit/c3576148f8aa431deae834dcf68843504341d155).
  Node.js passed the JavaScript, V8 context, crypto and zlib smoke tests on
  FreeBSD 14.5 ARM64. The rebuilt v13.56 standard ZIP loaded its native
  addons, served HTTP with bundled FerretDB on SQLite, and passed the
  archive integrity, telemetry and SHA-256 checks. Thanks to xet7.

- [Build the v13.56 FreeBSD ARM64 single file without moving ELF load addresses](https://github.com/wekan/wekan/commit/ab7e61a78d2fc1d1fe7741264feb3396ce771e1c).
  The [patched Node.js runtime](https://github.com/wekan/node-patches/commit/97ad5514e4bfeb9d80592e4b159b72b4f759344d)
  reads the embedded resource on FreeBSD. The executable printed its version
  and served `/healthz` and `/sign-in` using bundled FerretDB on FreeBSD 14.5
  ARM64. Both release packages matched their staged SHA-256 files. Thanks to
  xet7.

This release fixes the Ondra Snap desktop shortcut:

- [Use the Ondra app command when building or renaming its Snap](https://github.com/wekan/wekan/commit/734017f97e46254815749a307db0e46a59321d1d).
  Snapd can register the desktop shortcut with the installed package name.
  Thanks to xet7.

This release records the v13.54 Snap recovery:

- Rebuilt the WeKan and Ondra Snaps for ARMHF, PowerPC and s390x from the
  [v13.54 bundles](https://github.com/wekan/wekan/releases/tag/v13.54) and
  matching core24 files in the [v13.55 Snaps](https://github.com/wekan/wekan/releases/tag/v13.55).
  All six extracted payloads served `/healthz` and `/sign-in` using FerretDB
  on emulated Ubuntu 24.04. All six packages also passed those requests
  with strict Snap confinement enforced. The corrected Ondra
  packages registered `/snap/bin/wekan-ondra.open` in the desktop menu.
  Each Snap matched its SHA-256 file. Thanks to xet7.

This release adds integration improvements:

- [Move Basecamp cards between mapped columns without duplicating attachments](https://github.com/wekan/wekan/commit/ceb19bc63220f844044af0b8a3098595cdf9eb65).
  When the destination confirms the move, Sync keeps the card ID, local
  edits, checklist steps, and copied attachments. Thanks to xet7.

- [Move Todoist cards between sections and verify completion before archiving](https://github.com/wekan/wekan/commit/1efa8cd61ce594d45d9382741ab17950c49d4d2d).
  Sync preserves the card ID, local edits, and parent link. Mapped sections
  archive missing tasks only when recent completion history confirms them
  and no active task remains. Thanks to xet7.

- [Move Fizzy cards between columns without duplicating files or steps](https://github.com/wekan/wekan/commit/9054fe2fc8e59511cab1630504932ca526a89ec3).
  A confirmed column move preserves the card ID, copied attachments, and
  checklist items. A card without a reported column stays in place.
  Thanks to xet7.

- [Move Planner cards between buckets without duplicating checklists](https://github.com/wekan/wekan/commit/3f28c1b2b036e322903363c7e42e033f5d38d690).
  A confirmed move keeps the card, checklist items, and local edits.
  Later write-back uses the destination bucket. Checklist identity also
  survives a move between mapped Businessmap columns. Thanks to xet7.

- [Move existing Quire cards between mapped status values](https://github.com/wekan/wekan/commit/163452a0da3a8028990067227e6b84e41e695d30).
  Sync preserves the card, parent and dependency links, and conversation
  when a task moves between two completed statuses or reopens into a
  mapped open status. Thanks to xet7.

- [Move existing Businessmap cards between mapped columns](https://github.com/wekan/wekan/commit/a3279b2c0236b9e3bab264b4aa96afe32226d01b).
  Sync uses the confirmed column ID to move the card into the mapped
  WeKan swimlane. It preserves the card ID, local edits, parent link, and
  tracked dependencies. Thanks to xet7.

- [Move existing MeisterTask cards between mapped sections](https://github.com/wekan/wekan/commit/7266da574bd1b4d245d852d1ce723fc720b2b278).
  A confirmed move keeps the card ID, local edits, and parent link, even
  when a subtask moves on its own. Later write-back uses the destination
  mapping. Thanks to xet7.

- [Move existing Teamwork cards between mapped task lists](https://github.com/wekan/wekan/commit/25a92a8635778bde6db5827d72d547a4da9e8662).
  A confirmed move preserves card IDs, parent links, and local edits.
  Later write-back uses the destination list mapping. Thanks to xet7.

- [Move existing OneNote cards between mapped sections by page ID](https://github.com/wekan/wekan/commit/435f5a9caa752edfdc2c97c460cd12abfb393150).
  When Graph returns the same page ID in another mapped section, Sync
  preserves the card and local edits. A page with a new ID gets its own
  card. Thanks to xet7.

- [Move existing Notion cards between mapped statuses](https://github.com/wekan/wekan/commit/1c300cfd11614b28bc30b2647c225d5614548787).
  Sync preserves the card ID, local edits, and page relations when the
  destination confirms a status change. A missing page stays in place.
  Thanks to xet7.

- [Move existing Wrike cards between mapped workflow statuses](https://github.com/wekan/wekan/commit/583e66d2fa5a52b7e9e29cb3bd474db3cc945698).
  A confirmed status change keeps the card ID, parent link, and local edits.
  This also works for tasks in descendant folders. A separate mapping for
  another folder keeps its own card. Thanks to xet7.

- [Move existing Asana cards between mapped project sections](https://github.com/wekan/wekan/commit/2e2cdfe56ad839ef70f2f732047f5ffb69db9ce3).
  Sync preserves the card and its inherited subtasks when the destination
  confirms the new section. The same task's cards in other projects stay
  in their own lists. Thanks to xet7.

- [Move existing ClickUp cards between home-list statuses](https://github.com/wekan/wekan/commit/185e028da7f0ac7cb0f54ca41fc9566f506a3a09).
  Status mappings use the home list's workflow, including closed tasks.
  A confirmed move keeps the card ID, parent link, and local edits.
  Whole-list Sync still includes shared tasks. Thanks to xet7.

- [Move existing monday.com cards and subitems between mapped groups](https://github.com/wekan/wekan/commit/60edc0fd608c59e9ea424ae5743a9df98a9f9168).
  When the destination confirms the new group, Sync keeps the card IDs,
  parent links, and local edits. Missing items stay in their current list.
  Thanks to xet7.

- [Move existing Linear cards between mapped workflow states](https://github.com/wekan/wekan/commit/6e221339d341f7b9fe90d28f0319bc2fb72a4842).
  When the destination confirms the state change, Sync keeps the card ID,
  local edits, parent link, and tracked dependencies. An issue missing
  from the state response stays in its current list. Thanks to xet7.

- [Add a read-only Plane API v2 workflow check](https://github.com/wekan/wekan/commit/328c7bdbb8a7387265ed0d462b0b5b30095899df).
  The check compares project import with two mapped state reads and verifies
  that a restricted token cannot see the selected work item. Thanks to xet7.

- [Move existing Plane cards between mapped workflow states](https://github.com/wekan/wekan/commit/1df8b7c94f873567fad04c0aff5bef0bc52baef6).
  Sync preserves the card ID, local edits, and parent links when the
  destination confirms a move. A card missing from a state response stays
  in place. Thanks to xet7.

- [Move YouTrack cards between values of the same workflow field](https://github.com/wekan/wekan/commit/a1ccfda589458acfa1141d850ab7e42e624f6b36).
  Sync preserves the card when a destination confirms the new state, including
  an explicitly empty value. Lists mapped to separate workflow fields keep
  their own cards. Thanks to xet7.

- [Preserve TickTick cards across column moves and import task completion](https://github.com/wekan/wekan/commit/298022a291f98c7a9bbeb7be78ac9dd84a06a540).
  Sync moves the same card when the destination column confirms a task's
  move. A task missing from a column response keeps its card in place.
  API import preserves completion even for undated tasks. Thanks to xet7.

- [Move existing Azure DevOps cards between mapped workflow states](https://github.com/wekan/wekan/commit/b2783abc90b76046d5741e01e7f65e6784d94c68).
  The destination list moves a uniquely linked card after confirming the
  new state. The card keeps its ID, comments, and local edits. Missing,
  archived, or ambiguous work items stay in place. Thanks to xet7.

- [Separate Azure DevOps import lists for same-named workflow states](https://github.com/wekan/wekan/commit/a3a78a042e88e567f13a62eeffc13927b8c7f8f6).
  API import qualifies shared state names by work item type. State-scoped
  Sync requires complete classification before filtering, and the read-only
  live check compares the imported lists with the scoped work item IDs.
  Thanks to xet7.

- [Close and reopen GitLab issues from independent Sync scopes](https://github.com/wekan/wekan/commit/59bd8edcc55b0e2b7cfa399bac0475a5acff62da).
  Card or Swimlane Sync can close a linked issue after a local archive
  and reopen it after the card is restored. The opt-in rechecks the issue
  state before writing and records confirmed closes. Thanks to xet7.

- [Archive and reopen Trello cards from independent Sync scopes](https://github.com/wekan/wekan/commit/2e149e75ea1b7365cc7335c3e2fcb1903053aeae).
  The opt-in uses the card or swimlane source's Trello API key and token.
  Sync checks list membership and archive state before sending a change.
  Restoring a WeKan card reopens the Trello card if Sync closed it after
  activation. Thanks to xet7.

- [Complete and restore Microsoft To Do tasks from independent Sync scopes](https://github.com/wekan/wekan/commit/267760a088215e721d25da5a7a4d59cc9498b64f).
  Card or Swimlane Sync can complete a non-recurring task after a local
  archive. Restoring the card returns a task completed by WeKan to its
  previous status. The option uses the task's ETag and is off by default.
  Thanks to xet7.

- [Complete and reopen Google Tasks from independent Sync scopes](https://github.com/wekan/wekan/commit/51c41d97251c41f5464384420cdfd7eb1a4d9dac).
  With the archive and restore option enabled, Card or Swimlane Sync can
  send new local archive and restore actions using Google's task ETag.
  A concurrent upstream completion stays complete. Thanks to xet7.

- [Send public Jira Service Management replies from independent Sync scopes](https://github.com/wekan/wekan/commit/ef0a827fb7ed8c699aa9f983f50fb796faa1f200).
  Board admins can enable public replies for an independent card or swimlane
  source. Sync uses the scope's credential and sends eligible comments written
  after that scope's opt-in. Thanks to xet7.

- [Complete and reopen ordinary Todoist tasks from independent Sync scopes](https://github.com/wekan/wekan/commit/63d8fcde37e3471d043d660d5202aa33010bb6de).
  With the archive and restore option enabled, Card or Swimlane Sync can
  complete a Todoist task after a local archive and reopen it after the card
  is restored. Thanks to xet7.

- [Complete Todoist recurring occurrences from independent Sync scopes](https://github.com/wekan/wekan/commit/520df97bd5e5ea265b0d09efcab9bdc6e11fe3a7).
  With the recurring archive option enabled, a card or swimlane Sync can
  complete the confirmed Todoist occurrence and restore the card when
  Todoist advances it to its next date. Thanks to xet7.

- [Preserve same-named observed versions during OpenProject label edits](https://github.com/wekan/wekan/commit/43acb6d6ff85e4e75adcd98dd4310cb40a35f9d5).
  Sync retains each existing version by ID when the saved references match
  and the destination form still permits those assignments. Thanks to xet7.

- [Enable independent Microsoft To Do and Planka label write-back](https://github.com/wekan/wekan/commit/5d65a5f64560ab0beaa176f3a1528eb343ef5142).
  Card and swimlane Sync establish a baseline before sending category or
  label changes to either service. Thanks to xet7.

- [Write back Google Tasks parent and order changes from independent scopes](https://github.com/wekan/wekan/commit/4305f79dd939d58274b630d428689ce3121038cc).
  Independent card and swimlane Sync establish their own baselines.
  A scoped reorder checks all siblings and moves only selected cards.
  [Meteor integration tests](https://github.com/wekan/wekan/commit/bbe631507810e154238b439bc00c39eb51cc1662)
  verified parent changes and reordering from both scopes. Thanks to xet7.

- [Enable Jira label write-back for independent Sync scopes](https://github.com/wekan/wekan/commit/04967e4d711398367d46b3ce89371c3d8e11f71e).
  Card and swimlane Sync establish a label baseline before sending edits
  to Jira. Re-enabling label write-back starts a fresh baseline.
  Thanks to xet7.

- [Write back OpenProject time entries from independent Sync scopes](https://github.com/wekan/wekan/commit/2eb58a9bd813c6a4c06ffe82082d09bb6451e920).
  Cards and swimlanes with their own OpenProject source can use a separate
  activity ID and credential. Chromium verified that both scopes send new
  manual entries once and leave earlier entries local. Thanks to xet7.

- [Preserve Plane workflow order in Import and Sync](https://github.com/wekan/wekan/commit/a32ef2210e17a34d58a1a4d7d82ae4c4629fb8d2).
  Imported lists and the Sync state picker use Plane's configured workflow
  sequence, including when two states share a name. Thanks to xet7.

- [Support Plane API v2 offset pagination](https://github.com/wekan/wekan/commit/6744216e4ceab0b4de484c397ca48dc4468eb5ce).
  Import and Sync follow offset responses and retain the workflow state filter
  across pages. Thanks to xet7.

- [Reject incomplete Plane workflow state responses during Sync](https://github.com/wekan/wekan/commit/f339ad4994d4d6cae76c1e653aef9289fb2a9a3b).
  State-scoped Sync stops when the selected state has no name or a returned
  work item lacks a valid state ID, preserving linked cards. Thanks to xet7.

- [Resolve embedded observed versions during OpenProject Sync](https://github.com/wekan/wekan/commit/5c6bba12c28d5c81d81ea3a1b4b4c60e37571668).
  Two-way Sync checks observed version IDs in embedded records, including when
  rechecking that the remote assignments have stayed the same before writing.
  Thanks to xet7.

- [Exclude deleted cards from OpenProject write-back](https://github.com/wekan/wekan/commit/f2504a68c8176aa7f9d139a2096074186405a6cb).
  Sync leaves out deleted cards when selecting changes and checks again before
  sending edits to OpenProject. Thanks to xet7.

- [Reject OpenProject version catalog changes between reads](https://github.com/wekan/wekan/commit/8baceb81e1aefe08f846a2baa6f1d8bff6938ef7).
  Import and export reject a paginated catalog when the first response
  contains a version that disappeared or changed names before pagination,
  even when the reported total stays the same. Thanks to xet7.

- [Support compact OpenProject version update forms](https://github.com/wekan/wekan/commit/44779a76fd05e6e8af6cdbfadbbf2af871e113e4).
  OpenProject 18.0.2 confirmed the work package assignment, then accepted the
  change from open to locked through a form that returned only writable fields.
  Thanks to xet7.

- [Confirm embedded legacy OpenProject version receipts](https://github.com/wekan/wekan/commit/af9979d8c72cfc4bae9a35a8602b687a03720fab).
  Export confirms a title-only single target version when the response embeds
  the requested version record. Thanks to xet7.

- [Confirm embedded versions in OpenProject export responses](https://github.com/wekan/wekan/commit/314985853285ebe020bb82e2fdaaaa2335c5e18d).
  Export can confirm title-only target and observed version links when
  OpenProject
  embeds records that uniquely identify the requested versions. Thanks to xet7.

- [Confirm embedded sprint records during OpenProject export](https://github.com/wekan/wekan/commit/ad67ff9f50395f292f9ef79da077784976443059).
  Export can verify a title-only sprint link when the form or creation
  response embeds the matching sprint ID. A title alone remains unconfirmed.
  Thanks to xet7.

- [Require confirmed assignments before finalizing OpenProject versions](https://github.com/wekan/wekan/commit/6b29bd9a65641bc18b45f22860e7d901d1b64222).
  Newly exported versions stay open when a work package assignment was omitted
  from the create request or the destination response cannot confirm it.
  Thanks to xet7.

- [Report unconfirmed OpenProject effort and progress on export](https://github.com/wekan/wekan/commit/4714624563c5b80c5a2974162c46dfd4988cd4e8).
  API export checks whether the work package retained its estimated and
  remaining effort, progress, and story points. Live OpenProject 18.0.2
  confirmed both effort durations and progress. Its create form did not expose
  story points, which the receipt counted as skipped. Thanks to xet7.

- [Report unconfirmed OpenProject export scheduling values](https://github.com/wekan/wekan/commit/2dbedfa33a488bce2c91d655bcd530c6aa9fd3d9).
  API export reports submitted dates, scheduled durations and scheduling flags
  that OpenProject changes or omits. Confirmed work packages still appear in
  the list of created items. Live OpenProject 18.0.2 confirmed both calendar
  dates, both scheduling flags, and a four-day duration. Thanks to xet7.

- [Confirm named OpenProject workflow fields in export receipts](https://github.com/wekan/wekan/commit/c97f92d7249615c6840641acb15e483cf80133ea).
  API export checks that the created work package retained its requested type,
  status and priority, including when those fields were selected by name.
  Live OpenProject 18.0.2 confirmed all three named assignments after creation.
  Completion omissions are counted separately. Thanks to xet7.

- [Report unconfirmed OpenProject people assignments](https://github.com/wekan/wekan/commit/35ad8d682eddbfca897c21aff2395d3f3fecfdbf).
  API export counts assignee and responsible assignments as skipped if the
  created work package omits or changes them. The work package still appears
  in the list of created items. Thanks to xet7.

- [Skip conflicting OpenProject assignee names and logins](https://github.com/wekan/wekan/commit/55b4800a2e3d792118e973e1db10e782d1034aa1).
  When an offered login names a different person, API export skips the
  assignee while preserving other accepted work package fields. Tested against
  OpenProject 18.0.2 with two actual destination users. The exact match was
  assigned and the conflicting assignment was left blank. Thanks to xet7.

- [Keep OpenProject custom field object arrays in the source record](https://github.com/wekan/wekan/commit/f05cdc92f4cbad77086395c9525b418a43efeab0).
  Import stores object arrays once in the source metadata field and still
  imports ordinary choice arrays. Omitting Custom Fields also omits that
  metadata when re-importing OpenProject JSON. Thanks to xet7.

- [Preserve OpenProject workflow status metadata](https://github.com/wekan/wekan/commit/93fbfb5ff67121f66440fa2669c6c55a7f905bd8).
  Import and List Sync can retain the status category, color, default and
  read-only flags, totals behavior, default completion, and ordering.
  Live OpenProject 18.0.2 import and JSON round-trip checks preserved both
  a categorized status and an explicit empty category. Chromium also
  verified that changing the source status updates the existing WeKan
  card through List Sync. The
  [durable Sync test](https://github.com/wekan/wekan/commit/96aa998c9ff9d003a7f799006eec5b362cc78c7d)
  covers creating, updating, and clearing the status metadata. Thanks to xet7.

- [Map Azure DevOps work item states from Board Settings](https://github.com/wekan/wekan/commit/eda6f5c1c4a92957bc4fdcfa8115762ede8371d4).
  Assign individual work item types and states to WeKan lists. States with the
  same name under different work item types can be mapped independently.
  Existing whole-project Sync continues to use the same work item identities.
  A Chromium test verified that Board Settings saves separate mappings after
  fixture-based discovery. The read-only live check now compares scoped
  results to the project snapshot, including same-name states when the project
  contains them. Thanks to xet7.

This release records completed build verification:

- Verified the [minicard controls reported in #6943](https://github.com/wekan/wekan/issues/6943)
  with Chrome for Testing 158.0.8127.89 on macOS ARM64. Board Settings
  saved both controls after reload, changes appeared across desktop and
  narrow tabs, and the Admin Panel could hide both controls. Earlier
  Chromium, WebKit and Docker Firefox runs also passed. Thanks to sirup
  and xet7.

- [Report missing PyYAML before checking Helm releases](https://github.com/wekan/wekan/commit/63e84766c5b6d84c3300ac9b5f28d01a8d2a20a3).
  The release and verification scripts identify the missing parser directly,
  before checking the container image or published chart. Thanks to xet7.

- Prepared v13.56 Windows ARM64 and x64 Bun bundles for native tests by
  applying the shared npm security updates to the published ZIPs. All
  bundled Windows executables and native addons matched the original bytes,
  including the Bun executable for each architecture. Both updated ZIPs
  passed CRC and SHA-256 verification. Thanks to xet7.

- Rebuilt the v13.51–v13.53, v13.55 and v13.56 RISC-V WeKan and Ondra
  Snaps using each release's verified application bundle and the matching
  RISC-V core24 Snap recipe. All ten manifests identify the matching release
  and architecture. All ten packages matched their staged SHA-256 files.
  All ten also served `/healthz` and `/sign-in` using FerretDB under strict
  snapd confinement and registered their desktop shortcuts.
  Thanks to xet7.

- Built the v13.54 RISC-V WeKan Snap from its tagged recipe and repackaged
  it as WeKan Ondra. Both matched their SHA-256 files, served `/healthz`
  and `/sign-in` using FerretDB under strict snapd confinement, and
  registered their desktop shortcuts. Thanks to xet7.

- [Preserve protection on Excel notes when reading XLSX files](https://github.com/wekan/wekan/commit/cb14d6a01634081509992bf3345c64f675bcac5d).
  The vendored workbook reader preserves VML note protection and positioning
  while continuing to accept prefixed HAN CELL worksheet tags.
  All 201 ExcelJS integration tests passed. Thanks to xet7.

- [Preserve completion on imported Plane work items without due dates](https://github.com/wekan/wekan/commit/a29f4325ba045256e8fb93c4a5906eb873a6d386).
  Chromium imported 54 work items across two pages from Plane Community
  Edition 1.5.1. Sync kept the renamed state’s ID and put the moved work
  item in the mapped destination list with its completion flag set.
  Thanks to xet7.

- [Authenticate Fizzy attachment requests before signed redirects](https://github.com/wekan/wekan/commit/7b68156547b307e6b83e5b64b4b619da7a67150f).
  WeKan authenticates the Fizzy blob request and follows signed storage
  redirects without the bearer token. A live self-hosted Fizzy test verified
  the exact disk-backed attachment bytes in import and List Sync, published
  card states, steps, comments, capped assignees, and stable mappings when
  a column was renamed and a card moved. A separate local test confirmed
  Fizzy returned a signed SeaweedFS S3 redirect and the storage endpoint
  served the exact bytes without a Fizzy bearer token. Thanks to xet7.

- [Verify live Focalboard import and List Sync](https://github.com/wekan/wekan/commit/74c8b87d39fd951d0125c5596f18416742a2f16b).
  Chromium verified WeKan API import and Sync with Focalboard 7.11.3
  standalone and Boards 8.0.0 on Mattermost Team Edition 11.7.16. Same-name
  columns, unassigned cards, and a secondary multi-select mapped to the
  expected cards. Source edits updated the existing card and comment while
  preserving the local comment, date, label, and checklist. Thanks to xet7.

- [Recover the v13.56 Linux and Android x64 Bun builds](https://github.com/wekan/wekan/commit/a50ec853b79e12e07d6b2bdd32d48b4f648b0b49).
  Rebuilt and verified the glibc and musl ZIPs and single-file executables
  and the Android ZIP in a full-system x64 guest. All three builds passed
  the native addon checks. Musl and Android started up to the database
  connection check. The extracted glibc ZIP passed HTTP, DDP, and Chromium
  signup, anonymous-write rejection, and board creation. Thanks to xet7.

- [Recover the v13.56 FreeBSD x64 Bun ZIP](https://github.com/wekan/wekan/commit/9855ac2d67e8990a1835b11831a452793e6b83df).
  The ZIP matched its checksum and passed archive integrity checks.
  The extracted bundle loaded argon2, bcrypt, and sharp and started up
  to the database connection check in a FreeBSD 14.5 x64 guest. Thanks to xet7.

- [Recover the v13.56 FreeBSD ARM64 Bun ZIP](https://github.com/wekan/wekan/commit/e35a8ef0eec5831e3a9637a9dfaabcd5e904ab4a).
  The ZIP matched its checksum and passed archive integrity checks.
  The extracted bundle loaded argon2, bcrypt, and sharp and started up
  to the database connection check on FreeBSD 14.5 ARM64. Thanks to xet7.

- [Verify OpenProject custom action permissions in import and List Sync](https://github.com/wekan/wekan/commit/2decdb36f129d9b6d4fcf9111c6129afe0d12770).
  A live OpenProject 18.0.2 workspace returned action details to the
  administrator and HTTP 403 to a reader who could see the work package.
  Import and List Sync kept the permitted metadata and treated the denied
  details as unavailable. Thanks to xet7.

- [Verify OpenProject version references with live List Sync responses](https://github.com/wekan/wekan/commit/9c90c5f433cb939280b7ef36960549bb3d530b7d).
  OpenProject 18.0.2 returned two same-title versions with distinct IDs
  in both target and observed fields. The fetcher and mapper kept the IDs
  distinct and preserved explicit clears in both fields. Thanks to xet7.

- [Patch Meteor dependencies in Node and Bun release bundles](https://github.com/wekan/wekan/commit/ca2d5666437343cc0eec64ecba90a88b4d7273d7).
  Upgrade Meteor's MongoDB driver to 7.10.0, SockJS's WebSocket driver to
  0.8.3, and the CSS selector parser to 8.1.0. The updated macOS ARM64
  Bun bundle passed the native addon, Chromium, and DDP checks. A patched
  macOS ARM64 Node bundle also loaded the updated dependencies and reached
  its database connection. Thanks to xet7.

- [Apply the shared npm security updates to Bun release packages](https://github.com/wekan/wekan/commit/42b825dfb9641c32dd4b1c1c236ddf5cb9f31c61).
  Reapply the updates after npm reinstalls the bundle dependencies and
  omit dangling npm command symlinks left at obsolete paths.
  Recovered the v13.56 Linux ARM64 glibc and musl bundles and single-file
  executables and the Android ARM64 ZIP. Refreshed the staged macOS ARM64
  and x64 bundles and single-file executables. The Linux glibc bundle also
  passed Chromium signup, anonymous rejection, and board creation.
  Thanks to xet7.

- [Preserve LoongArch ELF load addresses when adding the single-file archive](https://github.com/wekan/wekan/commit/9655db957268503baa9e628fa4e9f1ce4b913e2e).
  The previous injector moved the original ELF load segments and the
  resulting executable crashed at startup. The rebuilt v13.54 ZIP and
  single-file executable and the v13.55 and v13.56 single-file replacements
  passed checksum and HTTP startup checks under QEMU with Node.js JIT disabled.
  Thanks to xet7.

- [Pack and verify the six v13.54 AppImages locally](https://github.com/wekan/wekan/commit/d7049a29fe4cf2ebaf7239cab5bceb8a8ea65b3c).
  The x86-64, ARM64, i686, ARMHF, and two musl packages matched their
  checksums and ELF targets and served the health and sign-in endpoints.
  The packages are staged for upload with their checksums. Thanks to xet7.

- The [v13.55 hosted release jobs](https://github.com/wekan/wekan/actions/runs/49132832433)
  built the LoongArch bundle and scheduled all six AppImage jobs.
  The [v13.55 release assets](https://github.com/wekan/wekan/releases/tag/v13.55)
  include the LoongArch ZIP and single-file bundle and all six AppImages.
- The [v13.56 LoongArch ZIP and single-file executable](https://github.com/wekan/wekan/releases/tag/v13.56)
  matched their published SHA-256 files. The ZIP passed its CRC check, and
  the bundled Node.js and the single-file executable identified as 64-bit
  LoongArch ELF binaries.
- [Link a pending Launchpad Snap recipe](https://github.com/wekan/wekan/commit/62cd03fcbbfb9af05194ce33cdcd020ef1db9e42)
  when the waiter times out before logging the individual build URL.
- [Report the Launchpad recipe when a Snap job is cancelled](https://github.com/wekan/wekan/commit/273b427873074f6e0e1880cb54d1c3eed7e6f57c)
  so the remote build can be tracked after the runner stops.
- [Recover missing ARMv6 bundles](https://github.com/wekan/wekan/commit/e005f5a75ec18c31c9798e4656667d658d322f2b)
  with the same ARMv7 build container used by the full release.
- [Keep Launchpad Snap builds running](https://github.com/wekan/wekan/commit/95f0875b0f8cd37fd45d8e685fa564c80b83ce53)
  for architectures with a published bundle when another repack fails.
- The [v13.56 ppc64el Snap job](https://github.com/wekan/wekan/actions/runs/49150430507/job/151204089180)
  finished and attached both WeKan and Ondra packages. The release
  inventory also lists the ARMHF and s390x Snap pairs.
- [Trim Android Bun manifests owned by the runner](https://github.com/wekan/wekan/commit/2f7c657db53ef56cdfede429f0980ac8d5818738)
  without changing permissions when the Termux user can already write them.
  Both v13.56 Android Bun jobs stopped while trying to change permissions
  on the runner-owned `programs/web.browser/program.json`.
- [Remove npm shims for pruned build tools](https://github.com/wekan/wekan/commit/330d57f525ac610f10bd86cf09f4f6fba844a6b5)
  so dangling `node-gyp` links no longer break Bun ZIP packaging.
  The completed v13.56 job logs show that this link stopped all eight
  Linux, macOS and FreeBSD Bun jobs.
  [Retries clean up stale links](https://github.com/wekan/wekan/commit/e114d64d3b15268d8b234a88f1d2654e5c93104f)
  left by older trims that already removed the toolchain.
- [Keep smoke verification after a failed packaging attempt](https://github.com/wekan/wekan/commit/657bfd8d69c5f7d349f64b42d5eae10c19a7f0e4)
  so the Bun ZIP and checksum can be regenerated from the tested bundle.
- Rebuilt the v13.56 macOS ARM64 Bun ZIP and single-file executable from
  its [original ESM build](https://github.com/wekan/wekan/actions/runs/49150430507/artifacts/16692293048)
  with the corrected packaging tools. Both passed native addon and checksum
  checks. The ZIP reached database selection, and the executable passed
  its launch and extraction checks. The macOS x64 ZIP and single-file
  executable passed the same checks under Rosetta.
- Verified the two published [v13.56 Windows Bun ZIPs and checksums](https://github.com/wekan/wekan/releases/tag/v13.56).
  Both passed archive integrity and SHA-256 checks, and each includes a
  Bun executable for its declared Windows architecture and the tagged
  WeKan source revision.
  The [x64](https://github.com/wekan/wekan/actions/runs/49150430507/job/151213047551)
  and [ARM64](https://github.com/wekan/wekan/actions/runs/49150430507/job/151213047519)
  single-file executables then passed native launch and addon checks.
  Both published executable headers identify the expected CPU, and each
  SHA-256 file matches the release asset digest.
- [Validate Bun single-file recovery targets](https://github.com/wekan/wekan/commit/ae4d2aefdc8fdcd12497f8f8013ec95385a758a2)
  before planning the build matrix.
- [Plan Bun single files only from published bundles](https://github.com/wekan/wekan/commit/5ae2be50e7d6e2c9a58d402b2a6cb4129a4e3287)
  so release jobs run only for missing executables with verified inputs.
- [Reuse the pinned MongoDB image in Bun smoke recovery](https://github.com/wekan/wekan/commit/94682ebd93158ce0ab817c3e678c17c2055e8580)
  so a restart uses the same runner-compatible image as the initial test.

Thanks to above GitHub users for their contributions and translators for their translations.

# v13.56 2026-12-13 WeKan ® release

**In short:** **Bun** release bundles take less space to download and install.
The release checks exercise browser loading and board operations after trimming.

This release improves the Bun bundles:

<details>
<summary><a href="https://github.com/wekan/wekan/commit/ea05e306d67f2a4cd41edea28dcf5674047e6c94">Trim Bun release bundles</a>. Thanks to dupontbertrand and xet7.</summary>

Drop uWebSockets.js and ordinary source maps from the shared ESM artifact.
After native rebuilds, remove the build toolchain and foreign addon prebuilds
when the target has a matching prebuild. Check Chromium script loading, DDP
over WebSocket, signup, board creation and anonymous mutation rejection.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/cc63b54775eb12b88ee45d45fc5ac92f62c485e7">Use the Bun transport in the bundled DDP fork</a>. Thanks to xet7.</summary>

Apply the Meteor transport patch to WeKan's local DDP package in the Bun
release build. This preserves WeKan's DDP diagnostics and lets Chromium
connect directly to the WebSocket endpoint.

</details>

Thanks to above GitHub users for their contributions and translators for their translations.

# v13.55 2026-12-13 WeKan ® release

**In short:** This release upgrades to Meteor 3.6.3 and updates browser push
notifications, Google Cloud backup storage, and build and test dependencies.
Web Push 4 keeps Kerberos proxy authentication optional. Blockly stays at
13.4.0 until the new labels are translated. The server stays on PDFKit 0.20.2
for Meteor compatibility.
AppImage release jobs can select architectures again, and LoongArch repacks
run npm without the V8 JIT under QEMU and build native addons with verified
Node.js headers.

This release upgrades the application framework:

<details>
<summary><a href="https://github.com/wekan/wekan/commit/cc6be2f85ec8129e801e6e87d6dea19647f171e2">Upgrade WeKan to Meteor 3.6.3</a>. Thanks to the Meteor team and xet7.</summary>

The [Meteor release](https://docs.meteor.com/history#v3-6-3-2026-12-11) includes
Node.js 26.15.0 and fixes for DDP, account recovery, and collection permissions.
WeKan's local DDP, allow/deny, and Facebook OAuth packages include the
upstream changes.

</details>

This release updates the following dependencies:

- [Use PDFKit 0.21.0 in Playwright fixtures](https://github.com/wekan/wekan/commit/4903465b34c321b9ee5b88ff56d7acf966fa8ebf).
- [Update Web Push to 4.0.0](https://github.com/wekan/wekan/commit/94e7d830af966dedeb0b85532452f0be68cadb95).
- [Update Google Cloud Storage to 9.0.0](https://github.com/wekan/wekan/commit/3c98679cfcebb8ab9ec9e533a5f310d238e22b20).
- [Use MongoDB 7.10.0 in Playwright](https://github.com/wekan/wekan/commit/fdbaa58e421b407119b04fc2bedcf94b95ed9717).
- [Update enhanced-resolve to 5.27.2](https://github.com/wekan/wekan/commit/251bf1aefdd0fe4b57c54db720cfa30b5b9ea09d).
- [Update setup-go to 7.1.0](https://github.com/wekan/wekan/commit/953fcb28d067b721a6a5e5702a2aec9c4dfe931c).

Thanks to dependabot.

<details>
<summary><a href="https://github.com/wekan/wekan/commit/6ff6f8279b339616eb1489dfe5a12e10251805bf">Keep Web Push 4 buildable and Blockly labels translated</a>. Thanks to xet7.</summary>

The Web Push server uses the library's named exports. Its proxy dependency
can still load Kerberos at runtime when configured. Blockly 13.5.1 adds four
color-picker labels without upstream translations, so WeKan retains 13.4.0
until its catalogs can cover the new labels.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/17810c1d1bbb02447c7aa6a83735474eb4064613">Retain PDFKit 0.20.2 in the Meteor server</a>. Thanks to xet7.</summary>

The [0.21.0 app upgrade](https://github.com/wekan/wekan/commit/a349b51432e26df6f7b57c22734a1553a5b7de58)
introduced a Unicode trie module the packaged Meteor server failed to load.
Playwright's standalone PDF fixtures can use 0.21.0.

</details>

This release fixes platform builds:

<details>
<summary><a href="https://github.com/wekan/wekan/commit/0c971977520aa9475da15a148d0a8c84e425cdb7">Avoid V8 crashes during LoongArch repacks</a>. Thanks to xet7.</summary>

The shared release installer runs Node and npm in jitless mode during the
LoongArch repack. It checks JavaScript execution before starting npm. The
shipped Node binary and launcher keep their default runtime settings.

The installer also [verifies and stages matching Node headers](https://github.com/wekan/wekan/commit/8f4f8d3e0980dcb50af9db79403981de1ebdf55f)
so node-gyp can build bcrypt without its WebAssembly-based HTTP client.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/01b72117e6f96cd4e29a5c49593a15cf9c67cca5">Pass architecture selections to AppImage release jobs</a>. Thanks to xet7.</summary>

The shared planner receives the architecture selection for both regular and
musl AppImages. An empty selection schedules every supported architecture.

</details>

This release improves release tests:

<details>
<summary><a href="https://github.com/wekan/wekan/commit/711e3867be7aea8884c0755d6d5364e9b4adee0d">Harden release workflow test helpers</a>. Thanks to xet7.</summary>

The release inventory test passes its fixture script through standard input to
Bash. The single-file test reads the recovery job's dependency list directly.

</details>

Thanks to above GitHub users for their contributions and translators for their translations.

# v13.54 2026-12-12 WeKan ® release

**In short:** Import and sync YouTrack projects, Zenkit collections and
Focalboard boards directly through their APIs. Jira Cloud description edits
preserve embedded links, and OpenProject Sync preserves more source fields and
concurrent edits. Platform release jobs report missing artifacts and retry
bundle downloads. Continuous backup tests handle watcher startup failures.

This release improves release tests:

<details>
<summary><a href="https://github.com/wekan/wekan/commit/9f65bce828fcc450b183c38019399be8b8334e55">Update Jira and OpenProject Sync regression fixtures</a>. Thanks to xet7.</summary>

Exercise the Jira URL guard with its field catalog, and validate journal
and replay records for the new OpenProject work package references.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/92c4b82eacd2c0c37a5eb334b0c985a6a5424129">Match the literal fixture hostname in Jira avatar export tests</a>. Thanks to xet7.</summary>

The export test now escapes the host separator so the assertion matches
the fixture hostname exactly at that position.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/37ff3cbb46c54ef649cfd9ccb3b7316ef1179cf6">Verify backup restores when filesystem watchers are unavailable</a>. Thanks to xet7.</summary>

The test reports a skip for live watcher events when an independent watcher
fails with a host resource error. It still verifies the restore using a scan.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/55970744dcc7d4ef3bb637dac9746dab7fac1f99">Report backup watcher startup errors promptly</a>. Thanks to xet7.</summary>

The test registers cleanup before starting its backup engine and reports
watcher errors after the first scan finishes.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/a36386b4ffa807a520a51784bcb8d294a30f95d3">Check Zenkit dates, labels and task links</a>. Thanks to xet7.</summary>

The read-only live check verifies that a paginated collection preserves
parent and dependency references between active entries and exposes due
dates and labels to List Sync.
[Stage mappings](https://github.com/wekan/wekan/commit/1ae576ca2e44a3f80665db7341bd813550cc3f6f) let Board Settings discover Zenkit categories and Sync each stage into a separate list by ID.
[The list Sync popup](https://github.com/wekan/wekan/commit/967901f6068b23a6dc52b25fa0ec25b2a0a4dfae) can also discover stages for the selected collection.
[Parent and dependency links](https://github.com/wekan/wekan/commit/255b00e77fbfd9e351e9a4c55c66a5d574fe91c6) resolve across lists mapped to stages of the same Zenkit collection. Existing links survive temporarily unavailable targets.
[Unassigned Zenkit entries](https://github.com/wekan/wekan/commit/9fe12a81d6b6b1558b9619afd9951cead5d5eaa7) can sync to a separate list when the API confirms their stage is empty.
[The live check](https://github.com/wekan/wekan/commit/da1272e6d0d28807cf17c0f14dbdbcd936c43994) now compares same-name and unassigned stage mappings with the complete collection.
[Category field mappings](https://github.com/wekan/wekan/commit/a18b9196712be0860e4f5befb047e87d125a638e) can use any Zenkit category field. The stored field and category IDs survive renames.
[The read-only check compares secondary category filters](https://github.com/wekan/wekan/commit/e0cecee81f9516503055dcf8b08f8b5bba311013)
with the full collection and checks labels for same-name stages.
The [Zenkit setup guide](https://github.com/wekan/wekan/commit/bd670693cf86d54949d29e35a47fe12bdce22602)
explains how to import collections and configure List Sync.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/7d0bace0a416e2ce585edd86e534c32d0e7d2f5a">Add a live check for Quire import and Sync</a>. Thanks to xet7.</summary>

The read-only check verifies task pagination, nested subtask links and
separate mappings for two completed statuses.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/d7c8d93607315c38d14b31f630dd904b26b15850">Preserve embedded Jira Cloud links during description edits</a>. Thanks to xet7.</summary>

WeKan keeps top-level Jira embedded links and their layout data when
writing edits to the surrounding text back to Jira Cloud.
[Block links inside expandable sections](https://github.com/wekan/wekan/commit/d3da13b7f58a97b0c21d7c5f7ad0217c816f8731)
retain their Jira link card and local ID when surrounding text changes.
[Embedded links inside table cells](https://github.com/wekan/wekan/commit/c2f12385b9d824f3f133615bd0ee871c07b825ae) also retain their layout alongside existing media.
[Embedded links on WeKan cards](https://github.com/wekan/wekan/commit/e3a1cd30641a4ca4514e8a2014f9e5fa95bc671f) are clickable while retaining their Jira layout on write-back.
[Older embedded-link placeholders](https://github.com/wekan/wekan/commit/9560c7e49aa2075be25be648af56a93f3fd03b8e) remain compatible with description write-back.
[Export to a new Jira issue](https://github.com/wekan/wekan/commit/872b7d97200cbd80b771bb55c66a1b5590b36fc3) carries each embedded destination as an ordinary hyperlink.
[A read-only live check](https://github.com/wekan/wekan/commit/d5a55fd0c7c7c65a2e262a5c7d6976021bc0b86b) verifies the outgoing document against embedded links, inline media and metadata from a Jira Cloud issue.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/d21e974024bc30013256313a63d5e670db54f503">Import and sync YouTrack projects through the API</a>. Thanks to xet7.</summary>

Import issues with their titles, descriptions, creation dates, states and
tags. List Sync uses stable YouTrack database IDs to mirror titles,
descriptions and labels, and keeps cards when their issues are no longer
visible to the token.
[Issue resolution](https://github.com/wekan/wekan/commit/aa61663d2f504a9c1a7750e9cd628bcf9bf7a14f) sets the WeKan done tick, and a reopened issue clears it.
[Issue comments](https://github.com/wekan/wekan/commit/f60c182484b80769d540e3e6a2fa12f99cfe7fa4)
with unrestricted visibility can be imported and synced. Comment edits follow
the original comment ID, and List Sync preserves local comments.
A [read-only live check](https://github.com/wekan/wekan/commit/bbbde323e0dd0e5ce9743a740ca43300453f64c7)
checks pagination, planned card and comment updates, and limited issue
visibility.
[Workflow mappings](https://github.com/wekan/wekan/commit/388d67e96b186f71fffe34bc5d790857fa78d05f)
let board and list Sync select a YouTrack state by its stable field and
value IDs, including explicitly empty states.
The [live check verifies workflow mappings](https://github.com/wekan/wekan/commit/b303ae91d39808c404a59fd7a505a551c979e387)
for same-name states and explicitly empty values.

</details>

This release improves Focalboard import and Sync:

<details>
<summary><a href="https://github.com/wekan/wekan/commit/9d7954b971b539294c8c9ea926240f6dc2b1362a">Sync Focalboard boards into WeKan lists</a>. Thanks to xet7.</summary>

Map a Focalboard board to a WeKan list to mirror card titles and
descriptions. Sync matches cards by their source block IDs and keeps
cards whose source blocks are no longer visible.
[Date Sync](https://github.com/wekan/wekan/commit/451435c4b88b8249e41756ad1f988846a315b967) mirrors the first board date property as a due date or a start and due range.
[Label Sync](https://github.com/wekan/wekan/commit/403f104ffd10cd04979b32fb0aac9f0d70272053) mirrors complete select values and preserves labels added in WeKan.
[Checklist Sync](https://github.com/wekan/wekan/commit/29f708721b07a6e7c0363d4b789495576067de61) matches checkbox blocks by ID and keeps locally edited checklist items.
[Comment Sync](https://github.com/wekan/wekan/commit/17b3fec9e054ba2fb62d7112d31fd816e555469d) updates comments by block ID and preserves comments written in WeKan and comments missing from the source response.
[Column mappings](https://github.com/wekan/wekan/commit/b6032efc4adc1b9f6d2326d43a8cf3c13284070a) let Board Settings discover and map individual Focalboard columns.
Sync uses the grouping property and option IDs, so columns with identical
names can be mapped to separate lists.
[The picker distinguishes same-name choices](https://github.com/wekan/wekan/commit/f5686076a9d1499e9ed26f48d7c12d9dd50b5cc8)
and the read-only check compares secondary filters with the full board.
[The list Sync popup](https://github.com/wekan/wekan/commit/14015eaf04d955c0ba9f3489c4bf08ea76983c16) can also discover columns for the selected board.
[A Playwright regression](https://github.com/wekan/wekan/commit/a852dcc874d4b8ca37ca0002ba44f97bff7e738f) covers column discovery, selection and scoped Sync.
[Unassigned cards](https://github.com/wekan/wekan/commit/3dc1edc7db2a95ba4afd7a973eb84e6abd1a8496) can be synced into a separate list using the board's empty-column mapping.
[Secondary select and multi-select filters](https://github.com/wekan/wekan/commit/f61ba981f05c6b4967e45c0cf4ae934adad72ff6) let lists sync cards by any board option. The mapping keeps using the same property and option IDs after renames.
[A read-only live check](https://github.com/wekan/wekan/commit/59c5bcd7c90afb7c7c5f1790f116b02f736f12ed) verifies board discovery, field parsing and the update plan for an existing card. The [column checks](https://github.com/wekan/wekan/commit/6eac9ce4134e68a240e092955a22c10728860171) also compare same-name and unassigned mappings with a complete board snapshot.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/82051aefa9e9c7ecc585ef342d5f60508f5ede23">Import Focalboard boards directly through the API</a>. Thanks to xet7.</summary>

Use a Focalboard server or plugin URL and session token to choose a board.
WeKan imports its cards and content blocks using the archive parser's
existing mappings.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/902a5d6b3b86dcbfcbbd2e7ba17cdec9036323ab">Keep Focalboard card IDs in normalized imports</a>. Thanks to xet7.</summary>

Keep the source block ID as the card's external identity even when the
source title changes.

</details>

This release improves Zenkit import and Sync:

<details>
<summary><a href="https://github.com/wekan/wekan/commit/f6eaaf55e18a490dfdda8b6737222dc334f2e5d2">Sync Zenkit collections into WeKan lists</a>. Thanks to xet7.</summary>

Map a Zenkit collection to a list to mirror entry titles and descriptions.
Sync matches cards by the source entry UUID and keeps existing cards
when their source entries are no longer visible to the API key.
[Start and due date Sync](https://github.com/wekan/wekan/commit/1212ff027e9bbada3b0007a2457e06ad911d497b) keeps a saved date when the source omits it and clears it when Zenkit sends an empty value.
[Label Sync](https://github.com/wekan/wekan/commit/0dcacd1ed69332148c42ea09096d711dff4e8186) mirrors complete category values and preserves labels added in WeKan.
[Subtask Sync](https://github.com/wekan/wekan/commit/a728842439b7f71c4d1b2701c3d6f9df5aa9cf36) mirrors parent links between visible entries and preserves saved links when the parent is unavailable.
[Dependency Sync](https://github.com/wekan/wekan/commit/9e611a8d48ce98d1b7dcff09fd6dc56c2a0c08e4) mirrors related-card links when every reference is visible.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/3bd1b1f757ebf1a33e23b49eab8a42765fbe5ac9">Import Zenkit collections directly through the API</a>. Thanks to xet7.</summary>

Use a Zenkit profile API key to choose a collection and import its field
definitions and paginated entries into a WeKan board.
A [read-only live check](https://github.com/wekan/wekan/commit/014e16a7a9bd1fe39168929532110081b795d596) verifies pagination and entry IDs used by import and Sync.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/f42f2ba719fb410075d92bb28459910a10f7f2db">Keep Zenkit entry UUIDs in normalized API tasks</a>. Thanks to xet7.</summary>

Keep the source UUID when parsing an API-shaped export, independent of
the entry title and position.

</details>

This release improves OpenProject integration:

- [Document how to verify OpenProject object fields against a live project](https://github.com/wekan/wekan/commit/f3768e0ee86a0625c347dd453df7d99131c13cbb). Thanks to xet7.

<details>
<summary><a href="https://github.com/wekan/wekan/commit/35df489f2c64b483af9935a2e7eac50d5644f4cc">Preserve OpenProject custom field objects as source records</a>. Thanks to xet7.</summary>

Import stores custom-field objects without a native WeKan field type as
JSON text on the card, including [ordered collections of objects](https://github.com/wekan/wekan/commit/f28da31fc5b772a0eb1c6dc2f2efac163afa3c8b). OpenProject JSON export retains the record, and
List Sync can map it to a read-only source field. [Stable JSON key ordering](https://github.com/wekan/wekan/commit/099974a78e1e48bb4ff46d03462a8d600fe37571)
keeps reordered responses from appearing as changes. The [Sync coverage report](https://github.com/wekan/wekan/commit/87d2868ed6fe2895ff17e5450cabbc88c15af7d8)
counts preserved objects without showing their values. When the source
contains both live fields and saved JSON, the report [identifies the representation Sync used](https://github.com/wekan/wekan/commit/5ddbe44bb6069c9370d6a19bf9d9934490d9a4c2).
[The import report identifies each skipped source field](https://github.com/wekan/wekan/commit/f20dd25ee63d05ff97bc858bdda326a7c55c59e8),
including when other objects on the same work package were preserved.
[Sync journal tests](https://github.com/wekan/wekan/commit/8d77d0db47f6250b03ac5889a8b5d8ee2ac5cdf8) cover creation, updates, and clears of mapped object records.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/23e22f3763f43a5d5bd55e428d37bf26ba8ef9a3">Report unsupported OpenProject custom field objects</a>. Thanks to xet7.</summary>

The import report identifies each object-valued custom field that was
skipped because it had no supported representation.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/b27fd3c7dfda1ae88eb60c1190573a650f1ec601">Resolve OpenProject priority and category names when importing custom fields</a>. Thanks to xet7.</summary>

API import resolves these names even when Labels are deselected, so the
custom fields can show the names alongside the original resource IDs.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/ddeaaff33afafec7bb836907a3023132ad2de9a2">Detect concurrent OpenProject edits when assignment links supply only names</a>. Thanks to xet7.</summary>

Compare the reported assignment name when OpenProject omits its resource
link. This preserves remote edits to name-only status assignments.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/f580aa40dc88ff3bd8db5bce37c3b0a127f04605">Preserve concurrent OpenProject status transitions during List Sync</a>. Thanks to xet7.</summary>

WeKan rechecks the status assignment before a status or completion update.
A remote status transition is preserved while unrelated changes still sync.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/726150ee973f46be1a760b84c9ceb79a315e02c7">Preserve concurrent OpenProject priority edits in List Sync</a>. Thanks to xet7.</summary>

WeKan rechecks the priority assignment before writing. If OpenProject
changed it, Sync preserves the remote priority and sends independent edits.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/2af5bbcdf5c8f2010ec1fce9f596b89afcaa0fc3">Respect removed or ambiguous OpenProject priority labels in API export</a>. Thanks to xet7.</summary>

When Labels are selected, the exporter checks the current priority label
before reusing a saved reference. An explicit priority field still wins.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/e609c38c4678059de17e82d52ab65f8538e4d15c">Export reviewer choices from paginated OpenProject catalogs</a>. Thanks to xet7.</summary>

API export reads all pages of the form's filtered principal list before
matching a reviewer or another user or group field. Incomplete catalogs
leave the affected field unset.
[Embedded form choices](https://github.com/wekan/wekan/commit/5849ae8853a730969daa8a23b3c2072561120ba0) work for the same fields when the form includes the resources directly.
[Embedded resource link titles](https://github.com/wekan/wekan/commit/cf9cb355cade8a04eb7c4e0fd11daf8964e69ca6) also identify author and other linked fields when the destination omits the resource name.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/d2a8f44d5d9924f58b9ec8491d6cd96580b5fd67">Export OpenProject priority assignments from card labels</a>. Thanks to xet7.</summary>

API export can use one priority label to resolve an allowed destination
priority. A mapped priority field takes precedence.

</details>

This release fixes platform builds:

The [v13.53 GitHub release](https://github.com/wekan/wekan/releases/expanded_assets/v13.53)
and the [WeKan](https://api.snapcraft.io/v2/snaps/info/wekan) and
[WeKan Ondra](https://api.snapcraft.io/v2/snaps/info/wekan-ondra) stable Store
channels had the v13.53 amd64, arm64, armhf, ppc64el and s390x Snaps
on December 12.

<details>
<summary><a href="https://github.com/wekan/wekan/commit/0c43e5bb050e8914737b87f1a9e39397564823e9">Link pending Launchpad builds in release summaries</a>. Thanks to xet7.</summary>

When a Snap job stops waiting, its summary links to the Launchpad build
if the waiter logged a build URL.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/42ac8197cfcf4d98e3f18f4bd7dc894cdb149847">List missing release filenames and checksums</a>. Thanks to xet7.</summary>

Release All Missing lists each absent download and SHA-256 checksum in
the final job summary. The job still reports which workflow can build
each incomplete target.
[AppImage and Flatpak checks](https://github.com/wekan/wekan/commit/dc6419b861410c998c0c5a645f17286e2a529573) also require the published MD5 files. The v13.53 inventory contains both checksum files for all eight packages.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/8d0c6e4adeb8ac5947a1bcd5480e86504f86a78e">Check Playwright before building for a single spec</a>. Thanks to xet7.</summary>

On macOS and Linux, the single-spec runner starts the WeKan test server
only after a selected browser passes setup. If all browsers fail setup,
the runner reports their logs without rebuilding the app.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/d8abd7ea9a43d62048fcb8a467742ce2588f4c08">Verify hosted Windows Bun single-file builds</a>. Thanks to xet7.</summary>

The [v13.53 workflow](https://github.com/wekan/wekan/actions/runs/48941507513/job/150540283859)
built, smoke-tested, and published the Windows x64
and ARM64 Bun executables. Both downloads matched their published
SHA-256 checksums and had the expected Windows executable architecture.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/b6e6090d67b426a26af76de720543ce9f9536bb3">Retry Bun single-file bundle downloads</a>. Thanks to xet7.</summary>

Check the release inventory before downloading the input ZIP and its
checksum. Skip an unpublished ZIP and report transfer failures after
retrying a published ZIP.
[Bundle staging](https://github.com/wekan/wekan/commit/2218f25eda252d764b7a9ff6671b18342beba71c) requires the ZIP and checksum from the same download attempt before handing them to the build.
[AppImage and Flatpak](https://github.com/wekan/wekan/commit/d3688e3b1ba4fb88b9734302f8bee28d0c075bcb) use the same retryable download before verifying and unpacking their source ZIPs.
[Mac and Windows packaging](https://github.com/wekan/wekan/commit/e24868fed3363d9fad6fb3d5a7c8aa3c543d98b3) also retry ZIP and checksum transfers before checking the payload.
[Staging failures](https://github.com/wekan/wekan/commit/d8cc41febeff6af6030fbbb16c25246c04653c3a) identify the target, ZIP, and tag in Android, musl, and Bun single-file jobs.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/4f80596f582da45c00236ff95c0542aaeace3708">Verify the hosted Android ARMv7 bundle</a>. Thanks to xet7.</summary>

The [v13.53 ARMv7 job](https://github.com/wekan/wekan/actions/runs/48941507513/job/150534800989)
rebuilt the bundle and passed the Termux startup check under QEMU on
the x86-64 runner. The published ZIP passed its SHA-256 and archive
integrity checks.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/213937257c1cc8f7cdecaebaa078cdc8c6afa8fc">Verify the hosted ARMHF AppImage</a>. Thanks to xet7.</summary>

The [v13.53 ARMHF job](https://github.com/wekan/wekan/actions/runs/48941507513/job/150535054616)
packed the image with the native ARM64 packer, passed the QEMU ARM
startup check, and attached the image to the release. The published
download matched both the SHA-256 and MD5 checksum files.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/b1edaa8a3c5651c2ef9a33b497c1cabf1b86096d">Verify publication for the selected AppImage targets</a>. Thanks to xet7.</summary>

Check each selected target against its source ZIP. If that ZIP is published,
require the AppImage and its SHA-256 checksum for required targets. Report
missing files as warnings for optional targets or cancelled builds.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/fbcaea9933842b1135c7203fcb9a8672d6b59f01">Schedule only the requested AppImage architectures</a>. Thanks to xet7.</summary>

Filter AppImage targets before assigning runners. A musl-only build no
longer schedules unused glibc jobs, and a recovery run schedules only
its selected architectures.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/5b4048c3b94f11ff15b379bcc16dc4325d2ed506">Retry musl source bundle downloads</a>. Thanks to xet7.</summary>

Android and musl jobs share the inventory and download checks. Both report
failed transfers of published ZIPs and checksums after retrying.
The [release test fixture](https://github.com/wekan/wekan/commit/a52eb4fcb814a73092c710af47723d53d0570c94) passes its download mode through the environment.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/423cd5c8e0afeb790630e897c71d540964038f86">Report Node.js lookup failures in platform repack jobs</a>. Thanks to xet7.</summary>

Android, BSD and musl builds distinguish an unpublished runtime from a
failed runtime lookup or invalid resolver output.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/2155291f2254dc017c4470afc4d2b48dbf1e1649">Retry Android source bundle downloads</a>. Thanks to xet7.</summary>

Android builds check the release inventory before downloading. A missing
bundle skips the target, and a failed transfer of a published bundle or
checksum is retried and reported.

</details>

# v13.53 2026-12-12 WeKan ® release

**In short:** Card values and List Sync conflict previews distinguish
OpenProject choices with the same display name, including same-name reviewers.
Sync still resolves each choice by its stored ID. Windows bundle staging
uses Python to extract Caddy. ARMHF AppImage packing uses a native ARM64
packer, and the Android ARMv7 build uses QEMU to start Termux.
Keycloak group sync works on repeat sign-ins.

This release improves board Sync:

- [Clear board Sync mappings on server changes and reset credentials when switching providers](https://github.com/wekan/wekan/commit/1bb15c3c1f28b6e982548c52c4d36ba9648dc36f).

- [Clear stale board Sync mappings when the provider, shared project or mapping type changes](https://github.com/wekan/wekan/commit/2a9aa23b31dc72dca0bee93333243dafe6aa278d).

- [Show only distinct valid provider targets in board-wide Sync lookup](https://github.com/wekan/wekan/commit/aa8d27b6868997f0c3a1668ffa017264b872a212).

- [Reject malformed and noncanonical Notion status IDs before saving Sync mappings](https://github.com/wekan/wekan/commit/e2a3960a502ffe1bd904514ce6377637cea4bbcf).

- [Reject overlapping Notion board Sync mappings across different UUID casing while preserving status IDs](https://github.com/wekan/wekan/commit/ce81098a3db9776d65addc0b11a5c1bde814e4f9).

- [Reject overlapping Linear team and state mappings even when their UUIDs use different letter case](https://github.com/wekan/wekan/commit/a3feb891ca8e703118f3bbb68428f564a5aef3e6).

- [Preserve concurrent OpenProject budget and project phase changes during List Sync write-back](https://github.com/wekan/wekan/commit/f58f9e393e9a7cf84cb2ff2ee14832813f22bc52).

- [Keep OpenProject category Sync stable when the API reorders category links](https://github.com/wekan/wekan/commit/e8f31486f7752f2a45137473a92390a27569c515).

- [Retain verified same-name OpenProject category assignments when writing back category labels](https://github.com/wekan/wekan/commit/49e1dd5264059dbaa31d509b87f15d0a99b9c928).

- [Preserve OpenProject multi-category references in JSON import and export and List Sync](https://github.com/wekan/wekan/commit/d8e2f6c946ff7336b798ad8d480e461ee5492d3a).

- [Preserve OpenProject type, status and priority references in JSON import and export and List Sync](https://github.com/wekan/wekan/commit/5b0bede2b538672f392fd9d75b19bb819b6132dd).

- [Preserve OpenProject budget references in JSON import and export and List Sync](https://github.com/wekan/wekan/commit/1b2a73334db19953f6e4661b593962970a0938a5).

- [Import Jira Cloud Data Lake field history for historical sprint estimates](https://github.com/wekan/wekan/commit/d42d3d022fe91acee8a929419e05aa20f0e90561).

- [Import Jira Cloud Data Lake status intervals into reconstructed sprint snapshots](https://github.com/wekan/wekan/commit/7da4494867668fbe2cb96bc5ad012e6211ee8cb1).

- [Import workspace-scoped Jira Cloud Data Lake sprint membership using Jira REST IDs](https://github.com/wekan/wekan/commit/b14214b8279b90795aa76308ab8927e1459006d4).

- [Accept workspace-scoped Jira Cloud Data Lake sprint date rows](https://github.com/wekan/wekan/commit/b3a696cc482ff36fb766c92b95c32d27943122f9).
  Thanks to xet7.

- [Accept Jira Data Center sprint audit rows directly](https://github.com/wekan/wekan/commit/dee43af1898bd4ff3221372d5b815feccdc3054c).
  Thanks to xet7.

- [Reject invalid Jira resolution dates in reconstructed sprint snapshots](https://github.com/wekan/wekan/commit/af2f3e43045f80c39d45f9bbb4f4a6966a2db316).
  Thanks to xet7.

- [Ignore malformed Jira history timestamps when syncing past sprint memberships](https://github.com/wekan/wekan/commit/e32b302e5bd3bacc54c21ef2b02ceb9caffd71bf).
  Thanks to xet7.

- [Treat malformed Jira changelog rows as incomplete sprint history](https://github.com/wekan/wekan/commit/76cb39bf6bf759be7d5a92b465be18979f84cb69).
  Thanks to xet7.

- [Keep Jira board-column evidence when an agreeing history row omits its status ID](https://github.com/wekan/wekan/commit/41c61ee6b3c035bcaa8d6f54af841f8fe4766ac1).
  Thanks to xet7.

- [Keep equivalent Jira board-column evidence for sprint reconstruction](https://github.com/wekan/wekan/commit/42205317f8fce0abe9e0c2b6f46c697e68af279e).
  Thanks to xet7.

- [Respect the rightmost Jira sprint column and reject invalid history dates](https://github.com/wekan/wekan/commit/f0357004de7e367c1d0f8843a8e9409b6b361495).
  Thanks to xet7.

- [Keep Jira workflow and access scheme details across matching project responses](https://github.com/wekan/wekan/commit/45473dc6c2a48019547b20d9781ee5cabd4281de).
  Thanks to xet7.

- [Include Jira project permissions and Scrum metadata in all-fields API imports](https://github.com/wekan/wekan/commit/3f49371bab5625d7aa38a362ee2214e02160de24).
  Thanks to xet7.

- [Keep Jira scheme details when the project response contains only matching headers](https://github.com/wekan/wekan/commit/4e069ef592f9831097680415f76cb75506733390).
  Thanks to xet7.

- [Fetch Jira screens missing from an otherwise complete embedded catalog](https://github.com/wekan/wekan/commit/5200583f4dbe6b0628f7a8127449122ef314e829).
  Thanks to xet7.

- [Complete missing tabs and fields on embedded Jira screens](https://github.com/wekan/wekan/commit/d6658d73ed03780af1abea03a23caa73155fba40).
  Thanks to xet7.

- [Fetch missing configurations for partially embedded Jira field schemes](https://github.com/wekan/wekan/commit/f90bc6c6a82a166c53487c16eea75867b7ad31b3).
  Thanks to xet7.

- [Complete embedded legacy Jira field configuration schemes](https://github.com/wekan/wekan/commit/6c2660735914f194f5560e3b8d9cb29fb4ad8668).
  Thanks to xet7.

- [Keep Jira project roles when detailed lookup returns fewer entries](https://github.com/wekan/wekan/commit/f5385f150158f49f37f093359bb744bcbac505a7).
  Thanks to xet7.

- [Resolve missing names and defaults in embedded Jira priority catalogs](https://github.com/wekan/wekan/commit/430c7fe69149c000ccc2a4fd30dbc83499499317).
  Thanks to xet7.

- [Fetch missing Jira workflow scheme mappings and defaults](https://github.com/wekan/wekan/commit/3280a86e13196aaa4bf3451087c703817bc24445).
  Thanks to xet7.

- [Fetch missing Jira permission grants and issue security levels](https://github.com/wekan/wekan/commit/7b9c405b9034843e685e06545515018e75d749c4).
  Thanks to xet7.

- [Fetch missing Jira project notification events](https://github.com/wekan/wekan/commit/1f64fc0b8a36d1b78e57c70abe542dcf067e4aa9).
  Thanks to xet7.

- [Fetch missing Jira issue type scheme mappings](https://github.com/wekan/wekan/commit/5d7bb36634366e457737fef0bae101bddb8ede14).
  Thanks to xet7.

- [Fetch operation screens and tabs for partial Jira screen schemes](https://github.com/wekan/wekan/commit/70786ae7c2a34e58bbbfd52275919d458725f69e).
  Thanks to xet7.

- [Fetch details for partial Jira project field schemes](https://github.com/wekan/wekan/commit/65f053d46db7367b2088194db0c317115675d3da).
  Thanks to xet7.

- [Show imported Jira field scheme operations in the board sidebar](https://github.com/wekan/wekan/commit/fe364b1094b3ce53b87d7eb0e812821261b84f67).
  Thanks to xet7.

- [Preserve allowed operations on imported Jira field scheme fields](https://github.com/wekan/wekan/commit/eaa02a74690f13e97095f067a88227950d672fe0).
  Thanks to xet7.

- [Preserve available Jira project avatar groups when the response is partial](https://github.com/wekan/wekan/commit/60447a92dc0373162ab0ee5e2215b20d5167e27c).
  Thanks to xet7.

- [Complete partial Jira project classification metadata during import](https://github.com/wekan/wekan/commit/54b2680d469e78c03666614582fb227b21d17865).
  Thanks to xet7.

- [Confirm Jira versions and components after API export creates the issue](https://github.com/wekan/wekan/commit/568737724fde0d73a1162a564669612d307ebd17).
  Thanks to xet7.

- [Confirm Jira priorities after API export creates the issue](https://github.com/wekan/wekan/commit/96d477c973346beb442c628ec2185e8c9ea52078).
  Thanks to xet7.

- [Carry Jira resolution through required workflow transitions during export](https://github.com/wekan/wekan/commit/12c64e311e939b0043bbe7231597617fc717c701).
  Thanks to xet7.

- [Confirm Jira resolutions after API export creates the issue](https://github.com/wekan/wekan/commit/ab344094241c62708c01d901239dc0550ddcdd1e).
  Thanks to xet7.

- [Prefer exact Jira custom field types over legacy export matches](https://github.com/wekan/wekan/commit/4848dbd57f90412ee18fe152217055361b09cc1e).
  Thanks to xet7.

- [Preserve explicit clears for optional Jira scalar fields during API export](https://github.com/wekan/wekan/commit/94da806d2f3510024cfaf8a0fbddb435de01a3bb).
  Thanks to xet7.

- [Keep Jira export priority labels that do not fit the single priority field](https://github.com/wekan/wekan/commit/b0bc9fa9f4ee8eb7b9b78a09889a914e024ef451). [Apply the first matching priority and export the rest as labels](https://github.com/wekan/wekan/commit/59a8008c4aeca2eead7b744e4187230a86e28603).
  Thanks to xet7.

- [Verify reported relation endpoints in OpenProject API exports](https://github.com/wekan/wekan/commit/583a4025b344bb84c086a4dc7b7546f6f0dfcc95).
  Thanks to xet7.

- [Preserve unrecognized OpenProject relation types in card metadata and JSON](https://github.com/wekan/wekan/commit/554e328b33d8ff9d6a4dba9889f353ddcb7c0c44).
  Thanks to xet7.

- [Distinguish unavailable OpenProject relations from confirmed empty collections](https://github.com/wekan/wekan/commit/1880fdc38951e991d49895c053c3cb0dff0c9d91).
  Thanks to xet7.

- [Report partial OpenProject relations while importing the visible dependencies](https://github.com/wekan/wekan/commit/8bef6f861a685fbfa04fe8d9420fec6533ae5731).
  Thanks to xet7.

- [Preserve embedded OpenProject relation records from subpath installations](https://github.com/wekan/wekan/commit/46b172db93c48ebfd63d676bec406d6b5fc5e882).
  Thanks to xet7.

- [Import dependencies from nested OpenProject relation collections](https://github.com/wekan/wekan/commit/0ce8bac10b4ae40771452dcd18fe045b60852ec6).
  Thanks to xet7.

- [Preserve fetched OpenProject relations from subpath installations](https://github.com/wekan/wekan/commit/bdcab8308af9616181f26a99823ab76770d2639c).
  Thanks to xet7.

- [Import and sync OpenProject revisions from subpath installations](https://github.com/wekan/wekan/commit/cd064df2e568ef238bb3e8a30e659ae2c952ad91).
  Thanks to xet7.

- [Report unavailable OpenProject revision collections during import and Sync](https://github.com/wekan/wekan/commit/7c6b49699d75cbc1f83e2342e2ba49fd4ecb5d73).
  Thanks to xet7.

- [Preserve Teamwork labels when a tag name is missing on another page](https://github.com/wekan/wekan/commit/a1f6c9e5209bb95fb3d53cdbcf2fea4e92e74772).
  Thanks to xet7.

- [Preserve Teamwork member assignments when email visibility changes across pages](https://github.com/wekan/wekan/commit/2e204244c18bdabcc667f3277d000eb3e17c1c9d).
  Thanks to xet7.

- [Ignore malformed Teamwork scheduling dates during import and Sync](https://github.com/wekan/wekan/commit/6c7ef2bae0377947a83e46173a56004ea4705106).
  Thanks to xet7.

- [Prevent rounded Teamwork task IDs in estimate write-back](https://github.com/wekan/wekan/commit/6446b4bcc92f66c80f9d46528bfca77fbcb68453).
  Thanks to xet7.

- [Preserve Teamwork member assignments when email values are unavailable](https://github.com/wekan/wekan/commit/02aa67f4583b0efe7565e31da8c198611ae7ee71).
  Thanks to xet7.

- [Keep card-reported Fizzy columns distinct from same-name board columns during import](https://github.com/wekan/wekan/commit/6cf769be2a698d2708260205bcdaa7a963bdca15).
  Thanks to xet7.

- [Verify capped Fizzy assignee discovery in the live checker](https://github.com/wekan/wekan/commit/446cb92102624d7175fe87ac7a0561df0b2da340).
  Thanks to xet7.

- [Match confirmed Fizzy assignee emails omitted from the board access directory](https://github.com/wekan/wekan/commit/8bf3846c233996489aa70b6e9e8a4439772b16b2).
  Thanks to xet7.

- [Skip Fizzy assignee matches with conflicting contact details](https://github.com/wekan/wekan/commit/4edcaea52af76bb72b927659968621d0173bce63).
  Thanks to xet7.

- [Skip ambiguous Fizzy board access records during assignee discovery](https://github.com/wekan/wekan/commit/c6d63d8ee95f4bf9cee01bc9742dbbbd232e037d).
  Thanks to xet7.

- [Ignore ambiguous Fizzy assignee identities in List Sync](https://github.com/wekan/wekan/commit/16e438e48bb8c56ad74542a55a891908b9a4f848).
  Thanks to xet7.

- [Run the TickTick live check on case-sensitive filesystems](https://github.com/wekan/wekan/commit/e9617055b1e1ec2de50d77b5a1cb694e82547b87).
  Thanks to xet7.

- [Validate timed and all-day TickTick scheduling values during import and Sync](https://github.com/wekan/wekan/commit/332d1cfbc9ff5a36077fdf797db83738271b85d4).
  Thanks to xet7.

- [Report unknown TickTick column assignments before syncing scoped lists](https://github.com/wekan/wekan/commit/e04cb17132f7603903e0ddf7546423054613f54a).
  Thanks to xet7.

- [Verify stable work item IDs and completed workflow states in the Azure DevOps live check](https://github.com/wekan/wekan/commit/5a6cfaafc75e079fafd69e5ca66e5e2148c2b08d).
  Thanks to xet7.

- [Validate Azure DevOps snapshot and scheduling timestamps during import and Sync](https://github.com/wekan/wekan/commit/18e4f4a2bfaa1e2c66449f0b85cdb50e0579d9c1).
  Thanks to xet7.

- [Discard outdated board Sync choices when autofill changes the connection fields](https://github.com/wekan/wekan/commit/9d31ae79f34a7c7de2346dbd6ec21f9d3579506c).
  Thanks to xet7.

- [Preserve Jira members when assignee email is redacted](https://github.com/wekan/wekan/commit/053e1f6542c64ea4366d772874c717281e6333c5).
  Keep linked WeKan members when Jira omits the email or returns an
  invalid address. An explicit unassignment still removes synced members.
  Thanks to xet7.

- [Add a live Trello member Sync check](https://github.com/wekan/wekan/commit/1de0b04b15d8c87b16a71caf072b40264462a68c).
  Verify that the token owner resolves to an email, that assignments to
  other members remain incomplete, and that unassigned cards return an
  empty assignment. Thanks to xet7.

- [Add a live KanbanFlow member Sync check](https://github.com/wekan/wekan/commit/9ec83b194db916273f03564897ae644367ee580e).
  Verify that the responsible user and collaborators resolve to the
  expected members and that an unassigned task returns an empty assignment.
  Thanks to xet7.

- [Distinguish duplicate Todoist sections in Board Sync](https://github.com/wekan/wekan/commit/61ed85dedc855ec979d40edfe056d108f9ffe746).
  Show section IDs beside duplicate names and avoid clashes with names
  that already contain an ID suffix. Thanks to xet7.

- [Preserve Basecamp completion and distinguish Sync targets](https://github.com/wekan/wekan/commit/22e73e24944eba65f10a43833acb3d3426341112).
  Import completed cards and to-dos even when they have no due date, and
  show IDs beside duplicate names in the Board Sync picker. Thanks to xet7.

- [Keep duplicate Plane workflow state names distinct](https://github.com/wekan/wekan/commit/f62ef409f641b733dcbd21c4319a98ecacedb4ab).
  Import and Board Sync distinguish same-name states by ID and use the
  current workflow catalog name. Thanks to xet7.

- [Keep duplicate Asana project sections distinct](https://github.com/wekan/wekan/commit/ed0833c2ea388346cb3d0e80987eff082e9f2e27).
  Import and Board Sync distinguish same-name sections by ID and use the
  selected project's membership for tasks shared across projects.
  Thanks to xet7.

- [Keep ClickUp workflow status names distinct by ID](https://github.com/wekan/wekan/commit/364af1b095ee920fd84dc57f3a9e650ce0856c68).
  Import and Board Sync distinguish duplicate names. Imported tasks use the
  current list status name when its ID matches, and shared tasks from other
  workflows retain their own status IDs. Thanks to xet7.

- [Keep duplicate monday.com group names distinct](https://github.com/wekan/wekan/commit/04ea5fda0d39a9e2136c3d2090dabe4bddcffbc5).
  Show group IDs beside duplicate names in the Board Sync picker and keep
  imported items and subitems in the correct WeKan lists. Thanks to xet7.

- [Keep Linear workflow states distinct by ID](https://github.com/wekan/wekan/commit/b2d07755367d4bbeb5020e2c0c5be53088814338).
  Import and Board Sync distinguish same-name states, and a scoped Sync
  uses the selected state's current title. Thanks to xet7.

- [Discover Wrike status IDs from descendant tasks](https://github.com/wekan/wekan/commit/e9be73659b595ed3b424f41fd7cf17a86df7faed).
  The Board Sync picker lists account-wide workflow statuses and discovers
  space-specific status IDs already in use in the folder tree.
  Thanks to xet7.

- [Resolve Notion status names through option IDs](https://github.com/wekan/wekan/commit/48ccede891f1e3267d614ee6e2520ac84c496669).
  Keep duplicate status names distinct in import and Board Sync and use the
  current option title when a page still reports an old name. Thanks to xet7.

- [Import nested OneNote sections and distinguish same-name mappings](https://github.com/wekan/wekan/commit/3e0f8ac86ea09316cd16873dd5d583b9d18654f6).
  API import reads nested section groups and page levels. Use section IDs
  to distinguish duplicate names on import and in the Board Sync picker.
  Thanks to xet7.

- [Prevent Businessmap placement name collisions](https://github.com/wekan/wekan/commit/f0833370f570777457aa2161b1325da4374aebc5).
  Keep columns and swimlanes distinct when a source name already matches
  a generated name with an ID suffix. Thanks to xet7.

- [Keep duplicate Planner buckets distinct in import and lookup](https://github.com/wekan/wekan/commit/2408a5f44be8fa03abd2e9314ebf1c1ef58c6c8a).
  Show bucket IDs beside duplicate names in the Sync and export pickers
  and keep imported lists distinct. Thanks to xet7.

- [Keep same-name Quire statuses distinct](https://github.com/wekan/wekan/commit/97adedefa6b980e527de121ede45c8cd58662643).
  Use the numeric status to distinguish duplicate names in the Board Sync
  picker and create separate lists on import. Thanks to xet7.

- [Keep same-name MeisterTask sections distinct](https://github.com/wekan/wekan/commit/cc7968f785b3cadc9afa7aa83213fe8fb3b43259).
  Use section IDs to distinguish duplicate names in the Board Sync picker
  and keep imported tasks in separate lists. Thanks to xet7.

- [Add a live Teamwork task-list and assignee check](https://github.com/wekan/wekan/commit/fa300e252750a07ff54da0c1d9bfc6a878cf37c1).
  Read subtasks and assignee data and verify separate reads for two lists
  sharing a name. The live checklist also covers write-back after a task
  moves. Thanks to xet7.

- [Use distinct Teamwork list names in import and Board Sync](https://github.com/wekan/wekan/commit/ad752a82c353cac9352d8a79984ddf9608ae0c35).
  Identify duplicate task-list names by ID in the picker and keep imported
  lists separate even when a source name already includes that suffix.
  Thanks to xet7.

- [Distinguish duplicate Fizzy columns in Board Sync](https://github.com/wekan/wekan/commit/28a19144bb81b69690661757d1d08157f3ba394a).
  The column picker shows the stable ID beside duplicate names.
  Thanks to xet7.

- [Keep duplicate Fizzy API column names distinct on import](https://github.com/wekan/wekan/commit/d04fb3aadc2c0b0d5aa0084873b422d8e66d13af).
  Give same-name columns distinct WeKan list names and keep custom columns
  separate from Fizzy's special workflow lists. Thanks to xet7.

- [Resolve Fizzy card columns through the current board catalog](https://github.com/wekan/wekan/commit/bc42e7fb10f775090994c68a6f3051e4c16ee83a).
  Import and List Sync use the current column name for a known ID even when
  the card response omits the name or still carries the old one.
  Thanks to xet7.

- [Add a live Fizzy board import and Sync check](https://github.com/wekan/wekan/commit/819cd979b2003c3d84fce01dbf66e429178ec32a).
  Read open, closed and postponed cards with steps, comments and assignees,
  and compare a column-scoped read with the whole-board snapshot.
  Thanks to xet7.

- [Add a live TickTick Kanban import check](https://github.com/wekan/wekan/commit/429b67a6907096b7b2deefb52dc626a38d0d25b0).
  Verify column lookup, unassigned tasks and two column-scoped reads.
  The live checklist covers completing, reopening and moving a task.
  Thanks to xet7.

- [Compare TickTick completion against the current card](https://github.com/wekan/wekan/commit/b4d4e7cdbb7cb380063d030623f4f7da091e51f4).
  Sync applies completion and reopening changes and skips unchanged
  completion values on repeat runs. Thanks to xet7.

- [Add a live Azure DevOps Boards import check](https://github.com/wekan/wekan/commit/9ca24ceff7cd48a83750d33f4ca2cb2adcc546ff).
  Read a test project's work items and verify their workflow-state lists.
  The live checklist also covers date and tag changes and inaccessible work
  items in List Sync. Thanks to xet7.

- [Keep known Azure DevOps workflow states when metadata is incomplete](https://github.com/wekan/wekan/commit/62f82d0336c55332b1fb60210c388a1f64cc45b2).
  Import and Sync apply known completion categories and leave completion
  untouched when a state's category is missing or ambiguous. Thanks to xet7.

- [Configure Azure DevOps project Sync from Board Settings](https://github.com/wekan/wekan/commit/de6b4b5c1b1b8ba77c4d659500573bdc318cb569).
  Look up projects in the organization and assign each project to a WeKan
  list. Thanks to xet7.

- [Fix Azure DevOps Boards import provenance and Sync dates](https://github.com/wekan/wekan/commit/98a08682115cdbe39b39543e06baad0513f927bd).
  Save the source project when importing through the wizard and compare start
  and due dates by calendar day on repeat Sync runs. Thanks to xet7.

- [Import and sync Azure DevOps Boards projects through the API](https://github.com/wekan/wekan/commit/a9161974f357f860bd0537c31c60e48e47ed2cb2).
  Import work items by state with tags, dates and parent links. List Sync
  matches cards by work item ID and keeps cards when their source items
  become unavailable. Thanks to xet7.

- [Fix the Jira import field selection loader](https://github.com/wekan/wekan/commit/12c52c4edeb8ca6a2fa37973d7e36c8912993311).
  Load computed time field definitions through an ES module import.
  Thanks to xet7.

- [Map Todoist project sections to WeKan lists](https://github.com/wekan/wekan/commit/b1d9ad4ef897684246dbaa19feb447708271293a).
  Look up active sections by name, sync their tasks and comments, and
  verify section membership before sending edits.
  [List Sync integration coverage](https://github.com/wekan/wekan/commit/8a81b92ca7323ab5a74226f63e0215781950aa6a)
  verifies section-scoped edits, comment retries, close and reopen,
  and rejection when a task has moved. Thanks to xet7.

- [Preserve Jira direct and aggregate progress times](https://github.com/wekan/wekan/commit/d0d3674677585af0d91986fbbf04528178a1e4dd).
  Sync and round-trip the elapsed and total values for the issue and
  for the issue with its subtasks.
  [Preserve Jira progress percentages](https://github.com/wekan/wekan/commit/f255ed4670391920c2d84f423540a85c7c903f74)
  in both snapshots when Jira supplies them. Thanks to xet7.

- [Preserve Jira aggregate time tracking totals](https://github.com/wekan/wekan/commit/7d4a8eb755a77cc0936a99a525ecfde54a2ef1d2).
  Sync and round-trip the issue and subtask totals for original
  estimate, remaining estimate, and time spent. The totals are stored
  separately from direct issue time. Thanks to xet7.

- [Preserve Jira status category change timestamps](https://github.com/wekan/wekan/commit/5429db0d6ec2023668630ad44132e93e81fbaa21).
  Mirror the Jira Cloud timestamp when an issue changes status category,
  and retain the original value and offset in Jira JSON. Thanks to xet7.

- [Preserve OpenProject custom action details](https://github.com/wekan/wekan/commit/9eeb20b4d564008aca1ae1c101fcb14111e3b39c).
  Import and sync action names and descriptions as read-only card
  metadata, and include them in OpenProject JSON exports. Thanks to xet7.

- [Map Vikunja filter-based Kanban buckets to WeKan lists](https://github.com/wekan/wekan/commit/d319ca04ac5010bc7eddf9fff37285e8c77ce846).
  Keep mappings when a rule is renamed or reordered, and require
  remapping if it is changed, removed, or duplicated. Check the rule
  and task membership before writing edits back.
  [Browser and scheduled Sync tests](https://github.com/wekan/wekan/commit/630c3830a152d074003de6dc98befa76a654ceef)
  verify that reordering preserves each mapping and duplicate rules
  stop Sync for the affected list. Thanks to xet7.

- [Map manual Vikunja Kanban buckets to WeKan lists](https://github.com/wekan/wekan/commit/36da6c5cef344945c54d62d0173efce7c0fd6a7d).
  Look up buckets by view and name, sync the mapped tasks, and check
  bucket membership before writing edits back. Verified against Vikunja
  v2.8.0 with duplicate bucket names across two manual views and tasks
  moved before write-back. [Browser coverage](https://github.com/wekan/wekan/commit/7ddd05765ace4e611f544fd1fd723be8bd7d550f)
  verifies lookup, saved mappings, and Sync from Board Settings.
  [Scheduled Sync coverage](https://github.com/wekan/wekan/commit/a24c6716142c9e0ce6a9f32f9c570217a842a834)
  verifies that the saved bucket is used and that the runner stops
  reading when its authorizing account loses board access.
  [Document filter-based bucket IDs](https://github.com/wekan/wekan/commit/c808096d97f87cc1480d16ee4ce3402e14f94c6e)
  and why they change when rules are reordered. Thanks to xet7.

- [Map OneNote sections to WeKan lists](https://github.com/wekan/wekan/commit/bd32bf47e76b24c36b22741aa795db8f416d15c6).
  Look up sections inside a notebook, including nested section groups.
  Sync reads only the pages in the mapped section. Thanks to xet7.

- [Map Teamwork task lists to WeKan lists](https://github.com/wekan/wekan/commit/9ab3324156970d80e2e969072bf36081ba8cb13b).
  Look up task lists in a selected project and map them by ID.
  Sync includes completed tasks and checks the current task list
  before writing back. Thanks to xet7.

- [Resolve Notion relations across status mappings](https://github.com/wekan/wekan/commit/6d63d7c51b4214b00a3fd055c841f8051fc53635).
  Resolve page relations by data source and page ID across mapped
  lists on the same board. Keep the existing link when the target is
  ambiguous or the source relation data is incomplete. Thanks to xet7.

- [Map Notion status options to WeKan lists](https://github.com/wekan/wekan/commit/0db1117a9c0be864b919bef53f1feecc10ce061b).
  Look up the selected data source's status options and map each list
  by option ID. Sync checks every page of results before selecting
  matching pages. Thanks to xet7.

- [Map Wrike workflow statuses to WeKan lists](https://github.com/wekan/wekan/commit/00af0a9b36df62fcc2669b096ed5d7aeb11608da).
  Look up account-wide statuses by workflow name, or enter a
  space-specific status ID. Sync reads only tasks with the mapped
  status in the selected folder and its descendants. Thanks to xet7.

- [Map Quire task statuses to WeKan lists](https://github.com/wekan/wekan/commit/8ae989ec6bc46657b93b4e5a33600ec3e24b6d96).
  Look up a project's statuses and sync each one by its exact value.
  A matching subtask appears even when its parent is in another
  status. Thanks to xet7.

- [Map Linear workflow states to WeKan lists](https://github.com/wekan/wekan/commit/0f596c29d027cc3b54bec3ab58edf268b8ae4825).
  Look up a team's workflow states by name and sync each one to a
  separate list by state ID. Thanks to xet7.

- [Map monday.com groups to WeKan lists](https://github.com/wekan/wekan/commit/249d1e61442fa800d340de8783913f8407ef07a5).
  Look up a board's active groups and map each one by ID. Sync reads
  the group's paginated items and keeps their subitems. Thanks to xet7.

- [Verify Kanboard column mapping through Board Settings](https://github.com/wekan/wekan/commit/516734319ad381a3c03decfec4df8e01f802cd1a).
  A fresh build passed the Chromium test for named column lookup,
  saving both mappings, and syncing tasks across source swimlanes.
  [The lookup tests wait for provider-specific fields](https://github.com/wekan/wekan/commit/e6575408b9e376e679465ef99f3fdfa8a306fa01)
  before setting fixture credentials. GitLab milestone lookup, Jira
  saved filters, and OpenProject saved queries passed on the same build.
  Thanks to xet7.

- [Map ClickUp statuses to WeKan lists](https://github.com/wekan/wekan/commit/d7b81d803a6da860ae5af846579312207c1599da).
  Look up the selected ClickUp list's statuses and map them by ID.
  Whole-list Sync is still available. Thanks to xet7.

- [Map Asana sections to WeKan lists](https://github.com/wekan/wekan/commit/81aedc9cb9da25218f4fcd60db9d340be33b7417).
  Look up sections in a selected project and map them by ID. Sync uses
  the selected project's memberships to place tasks and keeps nested
  tasks when subtask Sync is enabled. Thanks to xet7.

- [Map Redmine issue statuses to WeKan lists](https://github.com/wekan/wekan/commit/e09e12075807d1b29d4f3c4a74a7a4ca7fee4973).
  Look up the server's issue statuses and map them to lists in the
  selected project. Each mapped list requests issues by status ID and
  preserves Redmine's open or closed flag. Verified against Redmine
  7.0.4 with custom open and closed statuses, child project exclusion,
  and an issue changing status. Thanks to xet7.

- [Map Taiga work item statuses to WeKan lists](https://github.com/wekan/wekan/commit/897fc698cc970b65f93e767d3aee9a5278405cab).
  Look up statuses for user stories, tasks, issues, and epics in the
  selected project. Each mapped list syncs the selected work-item type
  and status by ID. Verified against Taiga 6.10.2 with same-name
  statuses across work-item types and items moving between statuses.
  Thanks to xet7.

- [Map Plane workflow states to WeKan lists](https://github.com/wekan/wekan/commit/92d4c9d9f93baabd4cefdc1c796e277e3ac07da8).
  Look up the selected project's workflow states and sync each one
  into a separate list. Plane API v2 and the Community Edition API v1
  are supported. Thanks to xet7.

- [Map Kanboard columns to WeKan lists](https://github.com/wekan/wekan/commit/4930ec2c1ea8e7b6ed308ec5dade6ab61b76436f).
  Look up columns in a selected project and sync each one across
  swimlanes. Column-scoped write-back checks the task's current column
  before sending changes. Verified against Kanboard 1.2.58 with active
  and closed tasks in separate swimlanes, title and description edits,
  and a task moved out of the selected column. Thanks to xet7.

- [Map Businessmap columns across swimlanes](https://github.com/wekan/wekan/commit/952254fcd9064204bd5f303ef14808f5c6f60d15).
  Look up columns by name in a selected board. Each mapping uses the
  column ID and includes active cards in that column across swimlanes.
  Thanks to xet7.

- [Map Fizzy columns to WeKan lists](https://github.com/wekan/wekan/commit/dacd4582f381dff77605f9aca78fa2785e9bb99b).
  Choose a board, look up its columns by name, and map each WeKan list
  to a column ID. Whole-board Sync is still available. Thanks to xet7.

- [Map MeisterTask sections to WeKan lists](https://github.com/wekan/wekan/commit/34ab95ea5b2fabcb383a41ca2b1f84e2b69eea90).
  Choose a project and look up its sections by name. Each mapped list
  syncs tasks from its selected section. Before writing back, WeKan
  checks that the task is still in that section. Thanks to xet7.

- [Discard stale Board Settings Sync lookups](https://github.com/wekan/wekan/commit/04132a629f834ee6684085bd910aea10d7d5415d).
  Changing the provider, credentials, project, or mapping mode while a
  lookup is in progress discards the old choices and errors. Thanks to xet7.

- [Open list Sync from Board Settings](https://github.com/wekan/wekan/commit/449f907c568a13e5b738d9751faa626caa6cca0c).
  Choose a writable, active list on the current board to open its existing
  Sync settings. [Sync now runs enabled sources across writable lists](https://github.com/wekan/wekan/commit/05f257df4beb4495a45ce99b0a655e1823aa3f93)
  on the board and shows each list's outcome. Thanks to xet7.

- [Configure Sync across an imported Jira or OpenProject board](https://github.com/wekan/wekan/commit/e7d84495b58b3cf527bf0e19efd5ec4616aaebdc).
  Use one project credential to configure writable lists with unambiguous
  imported status IDs. The setup preserves existing Sync settings and
  skips those lists on retry. Local DDP checks verified both providers
  with saved and newly entered credentials. Thanks to xet7.

- [Configure board Sync with manual Jira and OpenProject mappings](https://github.com/wekan/wekan/commit/dac9a3450a4f639c11a4b83262d46dd81a443557).
  Enter one project credential and assign a source status ID to each
  selected list in Board Settings. Setup keeps existing configurations.
  Local DDP checks verified both providers, retries and board permissions.
  Thanks to xet7.

- [Configure GitHub repository mappings from Board Settings](https://github.com/wekan/wekan/commit/a5a0a93a8a79df6e33d1fe322e46ea4186007107).
  Assign a different repository to each selected list and supply one
  token if the repositories need it. A local production bundle configured
  two public repositories in one call and synced an issue without a token.
  Thanks to xet7.

- [Configure GitLab project mappings from Board Settings](https://github.com/wekan/wekan/commit/3595e244e53ac4308a41d0ae806694916c82d160).
  Use one token to map lists to different GitLab projects by numeric ID
  or full namespace path. A local production bundle used a GitLab API
  fixture to Sync both kinds of mapping from a self-hosted subpath.
  Thanks to xet7.

- [Configure Trello list mappings from Board Settings](https://github.com/wekan/wekan/commit/0f4853c5a76904c07b1e8e4a4f3d347ed7d570ca).
  Use one API key and token to look up open Trello lists and assign
  them to WeKan lists. A local production bundle browsed and configured
  two lists through a Trello API fixture and synced one card per list.
  Thanks to xet7.

- [Configure Google Tasks and Microsoft To Do mappings from Board Settings](https://github.com/wekan/wekan/commit/16ad2c8c7c6df6eb291f378d5b5bbfeaba783f35).
  Use one access token to look up and assign individual task lists.
  A local production bundle configured and synced two lists per provider
  with authenticated API fixtures. Thanks to xet7.

- [Configure ClickUp and Asana mappings from Board Settings](https://github.com/wekan/wekan/commit/af5e64d5d7222d5566e73d9104393229477af44e).
  Use one access token to look up ClickUp lists or Asana projects and
  map them to selected WeKan lists. A local production bundle configured
  and synced two mappings per provider with authenticated API fixtures.
  Thanks to xet7.

- [Sync individual Nextcloud Deck stacks from Board Settings](https://github.com/wekan/wekan/commit/d38b020ae485afcec3e81ba7669f060e0a12861a).
  Map a Deck board and stack ID to each selected WeKan list with one
  app password. A local production bundle synced two stacks from one
  board and kept each stack's card in its mapped list. Thanks to xet7.

- [Sync individual Planka lists from Board Settings](https://github.com/wekan/wekan/commit/65d9deb6c1c2da9119c7e9d984c3180c8b3dc260).
  Map a Planka board and list ID to each selected WeKan list. A local
  production bundle synced two lists from the same board. Write-back
  tests verified that cards moved to another source list are skipped.
  Thanks to xet7.

- [Sync individual KanbanFlow columns from Board Settings](https://github.com/wekan/wekan/commit/4a24970f2fc162345e60b91f72384c1e76fd0bdc).
  Use one board token to map KanbanFlow columns to separate WeKan lists.
  Incomplete column pages stop the run. A local production bundle
  synced two columns into their mapped lists with an authenticated API
  fixture. Thanks to xet7.

- [Configure Todoist, Linear and Teamwork mappings from Board Settings](https://github.com/wekan/wekan/commit/890b4509e9c0f0380803cd1a7af494f77984c27e).
  Use one credential to assign Todoist projects, Linear teams or Teamwork
  projects to selected WeKan lists. A local production bundle looked up,
  configured and synced two mappings per provider with authenticated API
  fixtures. Thanks to xet7.

- [Configure Microsoft Planner and Basecamp mappings from Board Settings](https://github.com/wekan/wekan/commit/e3e4930dd6b9b9ce4379a991f9ffab5f559378fa).
  Look up and assign basic Planner plans or Basecamp projects to
  selected WeKan lists with one credential. A local production bundle
  configured and synced two mappings per provider with authenticated API
  fixtures. Thanks to xet7.

- [Sync individual Microsoft Planner buckets from Board Settings](https://github.com/wekan/wekan/commit/9cde6e12186d14c4c11106a9161da8d151dea3c3).
  Map each selected WeKan list to a Planner plan and bucket ID.
  A local production bundle synced two buckets from one basic plan.
  Write-back tests verified that tasks already moved to another bucket
  are skipped. Thanks to xet7.

- [Sync individual Basecamp card-table columns from Board Settings](https://github.com/wekan/wekan/commit/fdbfab1cb1066c96f2c246c326af157d57618e98).
  Use a Basecamp project and column ID to map each selected WeKan list.
  A local production bundle synced two columns from one project. Tests
  verified that write-back skips cards found outside the mapped column.
  Thanks to xet7.

- [Sync individual Basecamp to-do lists from Board Settings](https://github.com/wekan/wekan/commit/99401581e13ce2f7583f701f0b6796819b042b4e).
  Use a project and to-do list ID to map each selected WeKan list.
  A local production bundle synced pending and completed tasks from two
  lists. Tests verified that completion write-back skips items it finds
  outside the selected list. Thanks to xet7.

- [Configure Quire and MeisterTask mappings from Board Settings](https://github.com/wekan/wekan/commit/a129a465d9efd84009496338c5af3841fb27f5a6).
  Look up projects with one access token and map each project to a
  selected WeKan list. A local production bundle configured and synced
  two projects per provider with authenticated API fixtures. Thanks to xet7.

- [Configure Fizzy and Businessmap mappings from Board Settings](https://github.com/wekan/wekan/commit/841751c1ac09eff105cd9a61511215516146e5b2).
  Look up boards with one account URL and credential, then map them
  to selected WeKan lists. A local production bundle configured and
  synced two boards per provider with authenticated API fixtures.
  Thanks to xet7.

- [Configure Taiga and Redmine mappings from Board Settings](https://github.com/wekan/wekan/commit/6af152ef311cd728d8bddac0bbd71b16550946c5).
  Look up projects on either server and assign them to selected WeKan
  lists with one credential. A local production bundle configured and
  synced two projects per provider with authenticated API fixtures.
  Thanks to xet7.

- [Configure Plane and Vikunja mappings from Board Settings](https://github.com/wekan/wekan/commit/ba8974c41cdde11ae3e798412bd4680dd828b5e7).
  Look up projects and assign them to selected WeKan lists with one
  server URL and credential. A local production bundle configured
  and synced two projects per provider with authenticated API
  fixtures served under URL subpaths. Thanks to xet7.

- [Configure Kanboard and Notion mappings from Board Settings](https://github.com/wekan/wekan/commit/5862cd624294cc18197a34f9cc65b491bb57dda9).
  Look up Kanboard projects or Notion data sources and map them to
  selected WeKan lists. A local production bundle configured and
  synced two mappings per provider with authenticated API fixtures.
  Thanks to xet7.

- [Configure Wrike and monday.com mappings from Board Settings](https://github.com/wekan/wekan/commit/8c69aca3f2a27c2234e8c9f31b0ae2ae3d8bb09b).
  Look up Wrike folders and projects or monday.com boards and assign
  them to selected WeKan lists. A local production bundle configured
  and synced two mappings per provider with authenticated API
  fixtures. Thanks to xet7.

- [Configure Gitea and Forgejo mappings from Board Settings](https://github.com/wekan/wekan/commit/3c847a3ed3406ee489fd674021603b36275146f4).
  Use one server URL and API token to map repositories to selected
  WeKan lists. A local production bundle configured and synced two
  repositories per provider with authenticated API fixtures on server
  subpaths. Thanks to xet7.

- [Look up repositories from Board Settings Sync](https://github.com/wekan/wekan/commit/800dd3d81e1f192243182581081679bfa7e42b75).
  Discover repositories with an access token for GitHub, GitLab, Gitea
  or Forgejo and select them when mapping WeKan lists. Authenticated API
  fixtures returned two usable repository mappings per provider.
  Thanks to xet7.

- [Look up Planner buckets from Board Settings Sync](https://github.com/wekan/wekan/commit/ea6784c4f45ce2b8083e7d953a2a7936c430ec2d).
  Choose a plan to look up its buckets and assign them to WeKan lists.
  An authenticated API fixture verified lookup and Sync for two buckets
  from one plan. Thanks to xet7.

- [Look up Basecamp columns and to-do lists from Board Settings](https://github.com/wekan/wekan/commit/4997e4e53b3b07b4231fe12784a6325bc03208af).
  Select a project to look up its card-table columns and to-do lists.
  An authenticated API fixture verified lookup and Sync for both kinds
  of mapping. Thanks to xet7.

- [Look up Deck stacks, Planka lists and KanbanFlow columns for Sync](https://github.com/wekan/wekan/commit/d70ffb6c110d292e3d28c661f7165d997438dd76).
  Select named stacks, lists or columns when mapping WeKan lists.
  Authenticated API fixtures verified lookup and Sync for two mappings
  per provider. Thanks to xet7.

- [Look up Jira and OpenProject statuses from Board Settings](https://github.com/wekan/wekan/commit/610f10df9e4f1e6e4ed75f37c3b482b3da8370b3).
  Select project statuses by name when mapping WeKan lists. A local
  production bundle verified both status lookups and filtered Sync
  using authenticated API fixtures. Thanks to xet7.

- [Configure OneNote and Teams mappings from Board Settings](https://github.com/wekan/wekan/commit/403e5a617823c0bc127a7b54301f788cc70c28a8).
  Use one Microsoft Graph token to look up notebooks or conversations
  and assign them to WeKan lists. An authenticated fixture verified
  two mappings per provider. Thanks to xet7.

- [Configure Google Keep from Board Settings Sync](https://github.com/wekan/wekan/commit/4b3c41597234ad6f021c3b2e5ebce36d5b0247e4).
  Assign the notes visible to one access token to a WeKan list. Board
  Settings now offers all 34 List Sync source types. An authenticated
  API fixture verified Google Keep setup and Sync. Thanks to xet7.

- [Map Jira saved filters and OpenProject queries from Board Settings](https://github.com/wekan/wekan/commit/43bcd609fad393b94bb541a0d658d384c93e2bb1).
  Enter a distinct saved filter or query ID for each selected WeKan
  list. A production bundle verified two mappings per provider with
  local API fixtures. Thanks to xet7.

- [Find Jira saved filters and OpenProject saved queries by name](https://github.com/wekan/wekan/commit/ba5e4da9b2bfce88dd353e6f87ae19e059de0ec2).
  In Board Settings Sync, choose a named filter or query for each list or
  enter its ID directly. Thanks to xet7.

- [Map TickTick project columns to separate WeKan lists](https://github.com/wekan/wekan/commit/c78d001dcc35514c760f9450c6c1fdd16d5edd03).
  Choose columns by name in Board Settings. Cards from a new TickTick
  API import retain their source identity when their lists are mapped
  to columns. Thanks to xet7.

- [Import and sync TickTick projects through the Open API](https://github.com/wekan/wekan/commit/ea592ab415b77a6cfdd5e9e9b0f4c92d7b14fd3e).
  Import visible tasks, columns, and checklists with a TickTick OAuth token.
  List Sync uses stable task IDs and retains cards for tasks that disappear
  from the API results. Thanks to xet7.

- [Preserve OpenProject activity reaction summaries](https://github.com/wekan/wekan/commit/58cde433cc9325ea3a728f30e48d3dd522fe468c).
  Import, JSON export, and List Sync preserve the emoji, count, activity
  reference, and first reaction time. An unavailable source collection
  leaves the saved summary in place. Thanks to xet7.

- [Find and sync Gitea and Forgejo repository milestones](https://github.com/wekan/wekan/commit/4b302c4aa3cc1eaa8578d4db7b7d1cefdd81dbb0).
  Choose milestones by name or enter their IDs to map separate WeKan
  lists. Renaming a milestone keeps the mapping. Thanks to xet7.

- [Find GitHub and GitLab milestones by name in Board Settings](https://github.com/wekan/wekan/commit/e9af1b3e814ddd8a51e11a6fb7e5fee410473cb8).
  Choose a repository or project, then pick the milestone for each list
  by title. Thanks to xet7.

- [Sync GitLab project milestones into separate WeKan lists](https://github.com/wekan/wekan/commit/05b2f42cc5bc15ea8523a446b3bb00c2206b9d3f).
  Append the milestone ID to the project path or ID to map each list to
  one milestone. Thanks to xet7.

- [Sync GitHub milestones into separate WeKan lists](https://github.com/wekan/wekan/commit/5b876c15cb12053aa022046cd88e276ba872079f).
  Enter an owner, repository and milestone number to map a list to that
  milestone. Board Settings rejects overlapping whole-repository and
  milestone mappings. Thanks to xet7.

- [Sync public GitHub repositories without a token](https://github.com/wekan/wekan/commit/5ebe248eddba786f7cf2a4294b8c2f9d11c8a045).
  WeKan identifies its requests to GitHub and retains saved tokens for
  unchanged sources. Board Sync read two public repositories and created
  the matching issue card on the configured list. Thanks to xet7.

- [Preserve Jira and OpenProject import mappings for Sync](https://github.com/wekan/wekan/commit/a8f982a66ead466546e1e10e59b6a36ab79335cf).
  API imports keep source card IDs and suggest an unambiguous status when
  opening List Sync. Local Jira and OpenProject fixtures confirmed that
  Sync filters by the suggested status and reuses the imported cards.
  Thanks to xet7.

This release improves OpenProject integration:

- [Preserve OpenProject project phases in API export using verified IDs](https://github.com/wekan/wekan/commit/900f14dfebf4e262fc7bbf84eb2e2c6cd4b28881).

- [Reuse verified OpenProject type, status and priority IDs in same-server API export](https://github.com/wekan/wekan/commit/b5e33a59fd3565443a7ad11236b74e0062b6f795).

- [Reuse verified OpenProject budget IDs in API export when the destination allows them](https://github.com/wekan/wekan/commit/b5063f4c56e5c7d588b81c03c79e7f713a6951b3).

- [Preserve same-name category assignments in API export using verified OpenProject category IDs](https://github.com/wekan/wekan/commit/b1b45c5025690e74341e1ef4d3711df7db110dbe).

- [Reject non-version records from OpenProject version choice catalogs](https://github.com/wekan/wekan/commit/017c1d410b6f580c46ac1b0ce4b6ebd1575ebb26).
  Thanks to xet7.

- [Continue importing OpenProject work packages when a version choice catalog changes mid-read](https://github.com/wekan/wekan/commit/f6a5c73c9b6f1170a5fd79a75e2d90c0315765b4).
  Thanks to xet7.

- [Reject changing OpenProject version catalogs before resolving export choices](https://github.com/wekan/wekan/commit/2c9ba9265932ba8e879023e7bbc09540054d5502).
  Thanks to xet7.

- [Resolve title-only OpenProject planning links from verified embedded records](https://github.com/wekan/wekan/commit/257f5eb36b633fae36b40a18a669cbafa387e8c3).
  Thanks to xet7.

- [Reject conflicting OpenProject version and sprint resource identities during import and Sync](https://github.com/wekan/wekan/commit/0ea4dc9ecd7f18c5953e48091225d2a9d515d346).
  Thanks to xet7.

- [Require complete embedded catalogs when resolving OpenProject version references by title](https://github.com/wekan/wekan/commit/413b221b87ea08573bcd3137c1a14ad35f5a3dea).
  Thanks to xet7.

- [Reject rollover timestamps in OpenProject custom field import and Sync](https://github.com/wekan/wekan/commit/64102cfce3c27db83868e8fd403a18df337ca1fe).
  Thanks to xet7.

- [Require valid timezone-aware date-time values for OpenProject export and write-back](https://github.com/wekan/wekan/commit/adce545c632a711feef7309001ca296296a5cd34).
  Thanks to xet7.

- [Skip custom fields whose destination type changes in the OpenProject export preview](https://github.com/wekan/wekan/commit/3d38a13d7459919df5dae42c56fc8cf54e5bcad3).
  Thanks to xet7.

- [Skip clears for custom fields that turn required in the OpenProject export preview](https://github.com/wekan/wekan/commit/2748b189d943089b127a95c3eab12d58c9370b4c).
  Thanks to xet7.

- [Require matching hierarchy branches when exporting OpenProject custom choices](https://github.com/wekan/wekan/commit/c90dd726ec41c039590af0e1f69275ee8de8c11a).
  Thanks to xet7.

- [Skip custom fields that turn read-only in the OpenProject export preview](https://github.com/wekan/wekan/commit/6351d5cd4df777550df7552452fe3dbe422c32db).
  Thanks to xet7.

- [Preserve previously confirmed OpenProject custom edits when the destination form returns conflicting values](https://github.com/wekan/wekan/commit/8e99eec6f5cae7e1bb363016c8a37012eb95f1ca).
  Thanks to xet7.

- [Preserve saved custom action details when OpenProject returns an incomplete action](https://github.com/wekan/wekan/commit/dfa0cf34c9b368a80b8641124e8861b87b0bb1ca).
  Thanks to xet7.

- [Keep verified OpenProject version IDs on same-server API export](https://github.com/wekan/wekan/commit/30670129e800079bceb2551a9eba01a206688c40).
  Use the last synced target and observed version IDs when the destination
  is the same server and its form allows those IDs. This preserves
  assignments to versions with the same title. Thanks to xet7.

- [Preserve embedded OpenProject version references in import and Sync](https://github.com/wekan/wekan/commit/522a1ff026618b2d8867da92f350970b6b3881c4).
  Resolve title-only target and observed version links when an embedded
  record identifies the version. Keep explicit clears and leave ambiguous
  links unresolved. Thanks to xet7.

- [Use embedded OpenProject target version IDs during write-back](https://github.com/wekan/wekan/commit/afeb8d95415f68a78e13fae902cb003d2032fa27).
  Sync verifies title-only assignments against embedded version IDs and
  preserves concurrent changes, including switches between same-title
  versions. Thanks to xet7.

- [Use embedded OpenProject sprint IDs during write-back](https://github.com/wekan/wekan/commit/a616ab2954107e88bac088928f9e829f90ff0b05).
  When a sprint link supplies only a title, Sync can verify the assignment
  from its embedded sprint ID and detect a switch to a different sprint with
  the same title. Thanks to xet7.

- [Export mapped OpenProject version references through the API](https://github.com/wekan/wekan/commit/034947d4c93a55907c8a610e1747080cd4850a23).
  Match imported target and observed version references by title in the
  destination's allowed values. Preserve explicit clears and report skipped
  assignments when a reference lacks a unique match. Thanks to xet7.

- [Preserve OpenProject version titles in selective imports](https://github.com/wekan/wekan/commit/52c8a2a5a81c3c36e86009510ee6f8a3f60cb037).
  Custom Fields imports resolve target and observed version titles without
  requiring Labels or Scrum. Same-title versions retain their distinct IDs.
  [REST coverage](https://github.com/wekan/wekan/commit/3a3c6c099281d542d5fc71ec17c6d22c93fc069f)
  verifies catalog-derived titles and explicit clears. Thanks to xet7.

- [Resolve OpenProject version reference titles during List Sync](https://github.com/wekan/wekan/commit/6c4244cafe972909e5a4c2969fc1093ca8cbddf5).
  Look up missing target and observed version titles by ID, even when Labels
  is off. Keep distinct IDs for versions with the same title and retain
  references whose titles are unavailable. Thanks to xet7.

- [Preserve concurrent OpenProject sprint and version assignments](https://github.com/wekan/wekan/commit/118b6193e7c9a523eddc6000b1e8fa4f60fb66d0).
  List Sync rechecks work package assignments before writing back. It
  reports a remote change and can still save independent edits.
  Thanks to xet7.

- [Preserve concurrent OpenProject category changes](https://github.com/wekan/wekan/commit/5e13c4d80b70c1bacda6af725ad1b952a61603b2).
  List Sync rechecks the current category assignment before writing a
  category custom field back. Thanks to xet7.

- [Keep OpenProject target and observed version references](https://github.com/wekan/wekan/commit/7031bc79c5bc23923ed2901700d7cbeb19e8abb9).
  Import, JSON export, and List Sync preserve source version IDs and
  distinguish versions with the same title. Thanks to xet7.

- [Preserve OpenProject activity collection paths](https://github.com/wekan/wekan/commit/0c867c0db49bfffb5db2b11adefdc8050b4b3dac).
  Import and export the source path and refresh it through List Sync.
  WeKan checks that it belongs to the source work package. Thanks to xet7.

<details>
<summary><a href="https://github.com/wekan/wekan/commit/0e164e4001bdf2563a1d3402d4196afc9e144b2c">Distinguish same-name OpenProject choices in Sync conflicts</a>. Thanks to xet7.</summary>

Card values and conflict previews use the same local numbering as the picker
when identical names cannot be distinguished by their hierarchy branch.

</details>

- [Use the default logging activity from the OpenProject form schema](https://github.com/wekan/wekan/commit/9205c6ef8096b8de0bd44040deff7f79d74be73d).
  Dated time entry export validates the declared default before booking time
  when the form payload leaves the activity blank. OpenProject 18.0.2
  confirmed the saved dates and durations with default and explicit
  activities, and the skip receipt for a rejected activity. Thanks to xet7.

- Verified [attachment export](https://github.com/wekan/wekan/commit/c2dd6f42df800efac6c834d0bc26cb0c29e17417)
  and [description link updates](https://github.com/wekan/wekan/commit/bcd152eb17bf9bb471aed0394d7b90c073b5d480)
  against OpenProject 18.0.2. The downloaded file matched the original
  bytes and retained its Unicode letters. Comment and description links
  resolved to the uploaded file. The export receipt reported an upload
  denied with HTTP 403 and a concurrent description edit rejected with
  HTTP 409. The concurrent edit remained intact. Thanks to xet7.

- Verified [target and observed version export](https://github.com/wekan/wekan/commit/fc84f3a1e65063d2051d7dec5502c9ba48165413)
  against an OpenProject 18.0.2 workspace with 127 versions. The export
  confirmed unique destination versions in both fields and reported
  ambiguous names shared by two workspaces. Each unambiguous companion
  field was still saved. Thanks to xet7.

- [Report stale OpenProject custom-field edit forms as conflicts](https://github.com/wekan/wekan/commit/6a819aefac18669eb5741584936b8e732c57f3ae).
  Write-back reports HTTP 409 from form validation and leaves the newer
  remote value in place. OpenProject 18.0.2 confirmed the conflict
  handling, UTC date-time normalization, saving numeric zero, clearing
  an optional date, and preserving a required value. Thanks to xet7.

- Verified [attachment List Sync under an OpenProject URL prefix](https://github.com/wekan/wekan/commit/cd343f3bd1dd790ae448569eb9db6c58270c0165)
  in Chromium against OpenProject 18.0.2 with local storage. Sync kept one
  copy across repeated runs, mirrored replacement and removal, and
  preserved local attachments. An unauthenticated download produced an
  attachment warning. An unauthenticated inventory read produced a failed
  run and preserved the mirrored file. Thanks to xet7.

- [Reuse existing OpenProject labels and recheck remote assignments before writing](https://github.com/wekan/wekan/commit/27c1e966a781d1d2222f1f314e415cb0cc9a891e).
  Sync accepts a catalog label that OpenProject resolves by name during
  validation. It rechecks remote labels before writing because OpenProject
  can change them without incrementing the work package's lock version.
  OpenProject 18.0.2 confirmed label creation, reuse, and clearing,
  preservation of an intervening label edit, and the export receipt when
  the account could assign existing labels but could not create new ones.
  Thanks to xet7.

- [Preserve concurrent OpenProject version and category assignments](https://github.com/wekan/wekan/commit/07f7dc9c2ee911bdba71876e84efcd8dcc9ad113).
  Sync rereads observed versions and category labels before write-back
  and reports stale edit forms. OpenProject 18.0.2 confirmed assignment,
  clearing, and preservation of intervening edits for observed versions
  and single categories. Thanks to xet7.

- Verified [priority and phase label write-back](https://github.com/wekan/wekan/commit/cb31b915b17cbe363d53e36ca0b3a2f91a7a6d31)
  against OpenProject 18.0.2. Sync used the edit form to change the
  required priority and assign an optional phase. Removing those labels
  cleared the phase and preserved the required priority on the work
  package. Thanks to xet7.

- Verified [shared sprint export](https://github.com/wekan/wekan/commit/2ba8f87ee777b89a5202ab8184a368f569c0a9fa)
  and [shared sprint import and Sync](https://github.com/wekan/wekan/commit/c4c1720d973ff0f3cc1d0c497f393fb29e185b72)
  against OpenProject 18.0.2 with Backlogs enabled. Export assigned
  planned, active, and shared sprints and reported skips for ambiguous
  names and denied assignment. Import found unassigned shared sprints.
  Chromium confirmed that Sync applied a shared sprint rename and
  reschedule and preserved a conflicting local edit. Thanks to xet7.

- Verified [mapped dropdown write-back](https://github.com/wekan/wekan/commit/259092441f38b956feb98cf8690ec1a1fd232041)
  against OpenProject 18.0.2 for a list choice, multiple reviewers, and
  a version. The edit form accepted allowed choices and optional clears,
  rejected a version from another workspace, and returned HTTP 409 for
  a stale edit. The newer choice remained intact. Thanks to xet7.

- Verified [repository record import and List Sync](https://github.com/wekan/wekan/commit/ce61969a163fe5c7c264f6b3c51c769fbc687b5f)
  against OpenProject 18.0.2 with linked issues, merge requests, branches,
  commits, and CI pipelines. Import omitted the records for a restricted
  account. Chromium confirmed that List Sync kept all five saved collections
  after switching to that account. Thanks to xet7.

This release fixes Jira release date Sync:

- [Ignore contradictory Jira release dates during import and Sync](https://github.com/wekan/wekan/commit/dbf5dd7818d423881202767638c8294bfb25f5f4).
  Thanks to xet7.

- [Require consistent Jira responses before confirming a cleared release date](https://github.com/wekan/wekan/commit/5a04a0800e4f24607fde7b4951e232e46315ca7f).
  Thanks to xet7.

This release improves Jira project import and export:

- [Confirm Jira sprint assignments returned as a single value after export or Sync](https://github.com/wekan/wekan/commit/f7a30a706b9d69d41f198bf7be51741050b64782).
  Thanks to xet7.

- [Skip Jira project sprints with conflicting board ownership during import and Sync](https://github.com/wekan/wekan/commit/7e6d7f3f8a46f386b9717201b9b5ff1bf2eafaca).
  Thanks to xet7.

- [Ignore malformed Jira sprint dates during import and Sync](https://github.com/wekan/wekan/commit/43854b140b9d5aea8fd8cf7e162964f23b17a31a).
  Thanks to xet7.

- [Require timezone-aware Jira sprint category timestamps](https://github.com/wekan/wekan/commit/e93ca56c4c704445eabc78b14571830482e65080).
  Sprint history uses the reported offset for category changes and avoids
  inferring completion from partial timestamps. Thanks to xet7.

- [Honor the Dates selection when fetching Jira worklogs](https://github.com/wekan/wekan/commit/19cb266bba3b9399a1b217888f322fc0321a8e87).
  Skip extra worklog requests when Dates is off. Full imports and imports
  with Dates selected still read missing worklog pages. Thanks to xet7.

- [Use verified Jira sprint IDs when another board is inaccessible](https://github.com/wekan/wekan/commit/d08d1ad8569fcb4c206bebc1b40238367dd989e0).
  Export can assign a sprint whose ID Jira confirmed on an accessible
  board. Name matching still requires the complete project sprint catalog.
  Thanks to xet7.

- [Keep legacy Jira Cloud field configuration schemes](https://github.com/wekan/wekan/commit/52875a4da203e1e9902ea24453657c17760cd5ae).
  When the newer Field Schemes API is unavailable, preserve verified
  issue type mappings, field visibility, required flags, and renderers.
  The sidebar and Jira board JSON carry the source settings. Thanks to xet7.

- [Keep Jira project avatar metadata](https://github.com/wekan/wekan/commit/4f8ad33faa1d4fbc1684d1cfaf960b7114fd3f0d).
  Jira Cloud and Data Center import preserve system and custom avatar IDs
  in board JSON. The sidebar displays the selected source ID. Thanks to xet7.

- [Keep Jira custom fields with the same title distinct](https://github.com/wekan/wekan/commit/0bfbde899d1e5035184793adc7c8eadd6c79052b).
  Preserve source titles in full and scoped Jira JSON. API export matches
  each field by title and type, including single-line and multiline fields.
  Thanks to xet7.

- [Keep Jira multiline custom field types](https://github.com/wekan/wekan/commit/98b148142ce8f4bd27d4728f06b0696b2e8ec647).
  Preserve multiline text in Jira JSON and match it to the destination
  multiline field when a single-line field shares its name. Thanks to xet7.

- [Preserve Jira cascading selects](https://github.com/wekan/wekan/commit/adae4120470aa0ebf6bec8dad702d03940ece50d).
  Keep each parent and child together as a WeKan dropdown choice and
  resolve both levels against the destination issue type on API export.
  Thanks to xet7.

- [Keep unused Jira custom field types in board JSON](https://github.com/wekan/wekan/commit/5e2d3d44e608ac929605d4908615d21be1f69855).
  Preserve custom label, URL, date-only, and date-time field definitions
  even when no card has a value. Thanks to xet7.

- [Preserve Jira URL custom fields](https://github.com/wekan/wekan/commit/0a43e6e1f2aca9a16e1466f36dbcb95d60fc9412).
  Keep the field type in Jira JSON transfers and use it to match
  destination URL fields on API export. Thanks to xet7.

- [Import and export Jira custom label fields](https://github.com/wekan/wekan/commit/9b46f40e4a7c04f981e9f06db9a2a553d796b723).
  Import custom labels as multi-select dropdowns and export the selected
  names to matching Jira fields. [Keep the custom label type in Jira JSON](https://github.com/wekan/wekan/commit/ba5417e214420d45640afd6b9101f99e3ee1639d)
  so API export can distinguish a label field from a same-name dropdown.
  Standard issue labels map to board labels. Thanks to xet7.

- [Import and export Jira radio buttons and checkboxes](https://github.com/wekan/wekan/commit/cf0753a6aa5dd221eee30249800d659d4c57ff36).
  Import the options as single- or multi-select dropdowns, and resolve
  the selected choices to the destination field’s option IDs on export.
  Thanks to xet7.

- [Preserve Jira work-type avatar references in project transfers](https://github.com/wekan/wekan/commit/687591e529031cb66d333382ff4d0396350a6021).
  Jira and WeKan board JSON keep the source avatar IDs in the project's
  work-type list and hierarchy. Thanks to xet7.

- [Preserve Jira Cloud project classification in board transfers](https://github.com/wekan/wekan/commit/cb6bd21b777a7d0d9c71c1a7eb6888eb2bfa48df).
  Board JSON carries the permitted levels, project and organization
  defaults, and override setting. The Jira sidebar displays the
  project default, available levels and their guidelines as source
  metadata. The import can also read the project default from Jira's
  [separate endpoint](https://github.com/wekan/wekan/commit/3fda9d307b10a6b3a5bb77b8c7e2a35f3396ceaa)
  when the full configuration is unavailable, or
  [complete a partial configuration](https://github.com/wekan/wekan/commit/0540a15ea4328a1691eeea728e7da90f3437d747)
  when Jira omits the project default.
  [Rich-text guidelines](https://github.com/wekan/wekan/commit/158d94981512df7e0a751fa57b3116280cdb4e48)
  are preserved in board JSON when Jira supplies them. The sidebar
  [shows their text](https://github.com/wekan/wekan/commit/27df84791dec90d96cafdf9a1fe92df98bcb93c3)
  when the plain-text guideline is missing. The sidebar also
  [shows the default guideline on its own](https://github.com/wekan/wekan/commit/83bfb0b44963587ec2fbab53504be584b02804bd)
  when Jira supplies only the project default and
  [displays the organization default](https://github.com/wekan/wekan/commit/38e5221f216cc53b43572d560bd11fe4c48030cf)
  with its guideline when supplied. Thanks to xet7.

This release fixes OAuth2 group sync:

<details>
<summary><a href="https://github.com/wekan/wekan/commit/524e9ec36f7baeb569cc5c5a0e00aa68c5ba70e9">Fix Keycloak group sync on repeat sign-in</a>. Thanks to mercedesllpontaut and xet7.</summary>

With OIDC data propagation enabled, Keycloak group names add users to
matching WeKan teams. Repeat sign-ins preserve team settings and avoid
duplicate memberships. [#7022](https://github.com/wekan/wekan/issues/7022).

</details>

This release improves release tests:

- [Update import registry checks for Azure DevOps Boards and TickTick API sources](https://github.com/wekan/wekan/commit/2c02d4b7bdda21182cd6de85660b196522b7e879).

- [Add an offline comparison for Jira Sprint Report snapshots](https://github.com/wekan/wekan/commit/cf0ac6debb02225cc764ae1e783b3c50d390ed03).
  Thanks to xet7.

- [Verify modern and legacy Jira field schemes in the read-only live check](https://github.com/wekan/wekan/commit/e3060964bfb3af56c5b3f7f82ef6eb8768fc2717).
  Thanks to xet7.

- [Add a read-only live check for Jira project classification and avatars](https://github.com/wekan/wekan/commit/d1f1d594ed3cbe91011ebf21bc88f7bbdcf0f421).
  Thanks to xet7.

- [Check the selected Chrome executable before starting a Windows single-spec test](https://github.com/wekan/wekan/commit/4022201c1a1b4e4f5243e7c5199723783355078b).
  Thanks to xet7.

- [Let Playwright reproduce browser-specific issues with a selected Chromium executable](https://github.com/wekan/wekan/commit/345806fa367397eb336746494223ea0e1b92f1eb).
  Thanks to xet7.

- [Reject duplicate YAML keys in the generated REST API specification test](https://github.com/wekan/wekan/commit/13d2f41f235c769ebdc2df3e79be7060fc8ca1da).
  Thanks to xet7.

This release fixes build reporting:

- [Retry and report failed downloads of published single-file source bundles](https://github.com/wekan/wekan/commit/948fad42bf3ddb077d955e3363d81f9f20e52763).

- [Schedule single-file recovery only when the source bundle and checksum are published](https://github.com/wekan/wekan/commit/6067e006007b55f7b0450c4a9822b2044b112439).

- [Report missing executables or checksums for partially published Node single-file builds](https://github.com/wekan/wekan/commit/033801fddf0bfa3c60de1a55c376fc9c458ec3a2).

- [Avoid falsely reporting published assets as missing on large releases](https://github.com/wekan/wekan/commit/d3c8f36fdf2972fde42a91fe36d03a364513dfd3).

- [Retry transient release asset lookup failures before wrapping the Windows x64 bundle](https://github.com/wekan/wekan/commit/a4d8b79f27a8dba89bc2b225fae303deb4f89a9c).

- [Wait for single-file builds before checking the final Release All Missing asset inventory](https://github.com/wekan/wekan/commit/8bbb31bbfaef8b23480e05f29f20bc3f0937f149).

- [Document Jira classification levels in the generated Boards API schema](https://github.com/wekan/wekan/commit/f11594709496420b20fed9a6cde90a4757a84745).
  Thanks to xet7.

- [Keep existing API docs when regeneration or rendering fails](https://github.com/wekan/wekan/commit/f14a2c17b08967fd5878dbdd5f371e91539add4d).
  Thanks to xet7.

- [Honor the selected Playwright runtime](https://github.com/wekan/wekan/commit/b0d73d53bbede7244a62b7b0128516a564510028).
  Native-only tests log browser startup errors directly. Automatic fallback
  checks that the Docker daemon is running. Thanks to xet7.

<details>
<summary><a href="https://github.com/wekan/wekan/commit/20e708aff1a10ff08e01cf71c3506429225ffea1">Show the newest active runs in security build reports</a>. Thanks to xet7.</summary>

The Builds table shows queued and in-progress runs and includes failed
or cancelled jobs from the current run when GitHub returns them.

</details>

This release fixes platform builds:

- [Install missing checksum and ZIP tools for Linux single-file release jobs](https://github.com/wekan/wekan/commit/0a3378b7082413095e0469c79f6102e2a64b84ae).

- [Reject truncated Launchpad Snaps before marking builds ready or publishing artifacts](https://github.com/wekan/wekan/commit/60435445c1edaf9add149bd349e70b2879c99cfc).
  Thanks to xet7.

- [Retry truncated Launchpad Snap downloads before cleanup](https://github.com/wekan/wekan/commit/78eb3e10455eee51300b4014e576403bba0c23af).
  Thanks to xet7.

- [Verify the published Linux ZIP checksum before wrapping it as an AppImage](https://github.com/wekan/wekan/commit/cf49c2efb5d8bf3075b18b4ed8a44903678591a9).
  Thanks to xet7.

- [Verify the published Linux ZIP checksum before wrapping it as a Flatpak](https://github.com/wekan/wekan/commit/7e013cfbc4fe58a65c3977b3e6b90ef48f33791f).
  Thanks to xet7.

- [Handle Windows paths in Bun single-file smoke tests](https://github.com/wekan/wekan/commit/e632c92a7fdfb61d57ac4d30ff6743b54bcf5cb4).
  Thanks to xet7.

- [Verify that Sharp can resize and encode an image in Android release builds](https://github.com/wekan/wekan/commit/53711ff87648fc3703ca706e09b5ae27fb0ea0f3).
  Thanks to xet7.

- [Verify the Windows single EXE contains the published release ZIP before running it](https://github.com/wekan/wekan/commit/00e2159dbff00c5574bdcfef246ecaadd7e29017).
  Thanks to xet7.

- [Verify and extract Bun single-file inputs with Python](https://github.com/wekan/wekan/commit/d8abd7ea9a43d62048fcb8a467742ce2588f4c08).
  The build checks the published SHA-256 and copies only the bundle's
  Bun executable. The published v13.52 Windows x64 and ARM64 ZIPs passed
  verification and contained the expected Windows runtimes. The build
  [writes output checksums with Bun](https://github.com/wekan/wekan/commit/1d785c0f65c33fd5273a8d31d1e592a97578826c)
  and uses the updated build tools for older release ZIPs. A local
  v13.52 macOS ARM64 rebuild passed extraction, cache reuse, native addon
  checks and independent SHA-256 verification.
  [Release All Missing recovers missing Bun single files](https://github.com/wekan/wekan/commit/a86dde43f690b7fcf758daa589dd3a9db7ff148c)
  after the input ZIPs are available.
  [The recovery report and release scanner](https://github.com/wekan/wekan/commit/a31c8187a7a91c1da5e1ef576babfef15bd3d45d)
  include missing executables and checksums for those inputs. For v13.52
  the planner and report identify Windows x64 and ARM64. Thanks to xet7.

- [Isolate Sharp build tools during Android repacks](https://github.com/wekan/wekan/commit/a3b27f39cf276e8764f440c4f7f5e0e4b318bcd1).
  npm installs node-addon-api and node-gyp in a temporary directory, and
  Sharp and its build subprocesses resolve them from there.
  [Use the matching Node.js headers](https://github.com/wekan/wekan/commit/dcf1cd0737d36660e6e1e039384d54d39e6adcff)
  and remove the NDK-only include from the temporary header copy for
  Termux's compiler. An ARMv7 Termux guest compiled Sharp 0.35.6 against
  libvips 8.19.0. Android Node.js 26.15.0 loaded the native addon and
  produced a PNG.
  [Build Sharp in a temporary directory](https://github.com/wekan/wekan/commit/346461edd832afe4c55bc3a96778e9fb17d5e300)
  and copy the native addon into the bundle. A repeat ARMv7 build
  generated a PNG with the copied addon and confirmed the compiler
  intermediates stayed outside the bundle. The local v13.52 ARMv7
  recovery bundle loaded bcrypt and Argon2 and served HTTP 200 with
  native Sharp and with the WebAssembly fallback. The two recovered ZIPs
  differ only by the native addon. Both passed their archive and SHA-256
  checks, contain underscore 1.13.8 and omit the build-time tar package.
  Thanks to xet7.

- [Extract the Windows Caddy launcher files with Python](https://github.com/wekan/wekan/commit/0efe8d8b2e8d95fbc5f36ec72b18ef94ac34b1d8).
  Launcher staging uses the runner's installed Python to extract Caddy and
  its license after verifying the ZIP checksum. It
  [removes the inherited Linux Caddy](https://github.com/wekan/wekan/commit/243666a7eed8e24be5ffd5614a64edf002edf99a)
  after installing the Windows executable. Local staging verified x64,
  ARM64 and x86 Caddy and WinSW. Thanks to xet7.

- [Verify Windows release ZIP launcher files directly](https://github.com/wekan/wekan/commit/e6df20a34fca383f09af55c787cc9d9f2bdd5988).
  Release jobs check that each required launcher file is present once and
  non-empty, then read the archive contents before writing the checksum.
  The published v13.52 Windows ARM64 and x86 ZIPs passed this check and
  matched their published SHA-256 files. The recovered v13.51 Windows x64
  and ARM64 ZIPs and the v13.52 x64 ZIP passed the archive audit and
  started under Wine with the tagged Node.js 26.15.0 and FerretDB SQLite.
  Thanks to xet7.

- [Extract native DLLs from the Windows single-file release](https://github.com/wekan/wekan/commit/f04fdf2eb19f9d86f9ff7b2acf138d69c0b43f0c).
  The launcher extracts DLLs alongside native addons such as Sharp. The
  recovered v13.51 and v13.52 EXEs with Node.js 26.13.1 passed first launch
  and relaunch under Wine with Windows bsdtar. Sharp generated a PNG through the
  v13.51
  mounted archive. The v13.52 launcher restored a removed DLL and
  preserved the existing data directory. Both EXEs also passed first
  launch and relaunch with the tagged Node.js 26.15.0. Thanks to xet7.

- [Read repack Node.js versions from their binaries](https://github.com/wekan/wekan/commit/4b053715b07a2ad0de501ecbaa02e955dc179ea3).
  Android, musl, and single-file builds use the version embedded in the
  packaged Node.js executable. Repeated matches are accepted when they
  agree. Missing or conflicting versions stop the build. Thanks to xet7.

- Rebuilt the v13.51 WeKan and Ondra ARMHF Snaps from the
  [v13.51 release bundle](https://github.com/wekan/wekan/releases/tag/v13.51).
  Both archives carry the expected version and architecture. The recovered
  payload started with SQLite FerretDB under QEMU and served the health and
  sign-in pages. Both Snaps also served those pages in an Ubuntu 24.04
  ARMHF guest with snapd enforcing each application's AppArmor profile.
  Thanks to xet7.

- [Fix ARMv7 AppImage packing and Android Termux startup](https://github.com/wekan/wekan/commit/b7a11c1d6199881d89ed25a3703a1064f208e9f8).
  The ARMHF AppImage embeds its 32-bit runtime using an ARM64 packer,
  and the Android ARMv7 build registers QEMU before launching Termux.
  The Termux job now
  [uses an x86-64 runner](https://github.com/wekan/wekan/commit/4f80596f582da45c00236ff95c0542aaeace3708)
  because Bionic's Linux32 personality was rejected on ARM64. The
  Termux entrypoint returned the build user's UID and GID in an x86-64
  Linux guest with QEMU ARM.
  The staged v13.52 ARMHF AppImage passed its checksum checks and served
  the health and home pages in extraction mode under QEMU ARM. The
  [release job requires the ARMHF smoke check](https://github.com/wekan/wekan/commit/213937257c1cc8f7cdecaebaa078cdc8c6afa8fc)
  before attaching the image. Its local run passed the health and
  sign-in checks against the staged v13.52 AppImage. Thanks to xet7.

- [Recover missing Android bundles and 32-bit and musl AppImages](https://github.com/wekan/wekan/commit/c7ac26e21afec686a04ea4ca72c1dac41d218ad4).
  Release All Missing checks the bundles and their checksums, rebuilds
  missing targets, and waits for Android before building single files.
  Thanks to xet7.

- [Build Flatpaks as part of Release All](https://github.com/wekan/wekan/commit/b2ebc1a9c9782370a343f959a3b518164d9062ad).
  The full release wraps the published amd64 and arm64 Linux bundles
  as Flatpaks and attaches them to the same release. The
  [Flatpak workflow uses Freedesktop 26.08](https://github.com/wekan/wekan/commit/5554c947a21e2f212f40177fc7598d88726e7d16)
  after 24.08 reached end of life. Both staged v13.52 recovery bundles
  passed checksum and OSTree checks, installed with 26.08, and served
  the health and home pages. Thanks to xet7.

- [Recover missing musl bundles before rebuilding AppImages](https://github.com/wekan/wekan/commit/0d416707332b07cb37a473ab635606a92c7a0af5).
  Release All Missing checks the musl ZIPs and their checksums. The
  AppImage job waits while the requested musl bundles are rebuilt.
  Thanks to xet7.

- [Build available AppImages when another architecture fails](https://github.com/wekan/wekan/commit/e98fe6581adf3786216d924a895bd37d2a5b91fd).
  Each AppImage checks for its own published Linux bundle after the
  bundle jobs finish. Thanks to xet7.

- [Keep historical release recovery out of Snap Store channels](https://github.com/wekan/wekan/commit/6466d47211f8eacfb70c386939544f55df105b85).
  Release All Missing can attach recoverable GitHub assets for older
  versions and automatically publishes Snaps only for the latest
  release. The staged v13.51 s390x WeKan and Ondra Snap payloads both
  started with their bundled Node.js and FerretDB under Linux s390x
  emulation and returned HTTP 200 on the health and home pages. A
  comparison of 41,275 extracted paths found only the Snap name and
  title changed. Recovery now
  [reports missing original Snaps as full-release prerequisites](https://github.com/wekan/wekan/commit/f3ad411fca185e0500e80d5fd6e836e55397e69c)
  and points to the matching run. Thanks to xet7.

- [Promote Snaps by release version before Store revision](https://github.com/wekan/wekan/commit/aeef98480afa50147c69b03547934e9457e0338a).
  The Store sweep and
  [release menu helper](https://github.com/wekan/wekan/commit/25a2e894c7b078475a822846fe3e16ab1fb590cd)
  choose the highest WeKan version per architecture and use the revision
  number to break ties. Thanks to xet7.
