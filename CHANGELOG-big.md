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
- Older releases: [2026-11](old-CHANGELOG/2026/11.md),
  [2026-10](old-CHANGELOG/2026/10.md),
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

**In short:** WeKan uses **Meteor 3.6.2**. The **tracker compatibility APIs**
can edit cards with WeKan's revision checks in place. The **card REST API**
returns HTTP 403 for protected custom-field edits, and personal API token
labels are present in every catalog.

This release adds the following features:

- [Preserve Jira Data Center panels and quotes nested together during description write-back](https://github.com/wekan/wekan/commit/844ee61643c68290ec705abc71cb7e5254aa911e). Thanks to xet7.

- [Preserve compact Jira Data Center panels during description write-back](https://github.com/wekan/wekan/commit/97f99530cf25e09b813a466b5415e08c5afbb47c). Thanks to xet7.

<details>
<summary><a href="https://github.com/wekan/wekan/commit/24ddff30e8d117ce01b241099ce314fe537a96c6">Preserve top-level Jira Cloud media during description write-back</a>. Thanks to xet7.</summary>

Card descriptions show numbered references for standalone media blocks. List
Sync preserves the original media when writing text back to the source issue.
Export to a new Jira issue keeps the references as text.

</details>

- [Export the OpenProject responsible user separately from the assignee](https://github.com/wekan/wekan/commit/8a75039f1df8b9e3884d3b74f48c0f523b9e64a9). Thanks to xet7.

This release fixes the following bugs:

- [Wait for the Add Card entrance animation before measuring Apple Glass Pastel contrast](https://github.com/wekan/wekan/commit/82e08b58b272ce55138e8a6d528bf603eb7abff3). Thanks to xet7.

- [Restore source-loaded browser startup on Meteor 3.6.2 by resolving the browser util stub and loading the shared Sandstorm entry](https://github.com/wekan/wekan/commit/69364dae4df8e71d0ea2c63ce0f11157a210134c). Thanks to xet7.

- [Keep the swimlane resize grip above the native horizontal scrollbar so it can be dragged in WebKit](https://github.com/wekan/wekan/commit/3f235a296d99b24fc2c6eedb9b817af53e46bfdd). Thanks to xet7.

- [Stabilize the Playwright drag tests for reordering board and card settings](https://github.com/wekan/wekan/commit/ef47972d32f5d37e939f0a624a65ab3eb8dd8392). Thanks to xet7.

- [Let the OpenProject label sync test retry a busy List Sync lease](https://github.com/wekan/wekan/commit/4900d670fd21a5b791ef8df44c67f8e512a85735). Thanks to xet7.

- [Forward the SMTP timeout and receipt retention test flags to Playwright Docker containers](https://github.com/wekan/wekan/commit/c7aeaf63b6eef1e3a17ea527f9de4e37785122b0). Thanks to xet7.

- [Run the site-wide legal acceptance test after parallel browser tests](https://github.com/wekan/wekan/commit/378e276a0ec55543027a089bd8cd808b41a13885). Thanks to xet7.

- [Isolate the oversized import test from other board fixtures](https://github.com/wekan/wekan/commit/5fd73fa6f01c47f0324dff8682bca103188f7838). Thanks to xet7.

- [Enable the encrypted backup test in Docker Playwright](https://github.com/wekan/wekan/commit/03a772cdf1ef0450d6a185e234fcc91870ffb90f). Thanks to xet7.

- [Preserve prefixed WeKan URLs in Docker Playwright tests](https://github.com/wekan/wekan/commit/c03d81a9f2dc3c21e54a3bad3544a7b189635ad7). Thanks to xet7.

- [Wait for navigation in the card reconnect regression test](https://github.com/wekan/wekan/commit/1325433068bef9fa24558e14129b2dda671bb41a). Thanks to xet7.

- [Count passing Mocha tests in the Everything dashboard](https://github.com/wekan/wekan/commit/084cdf322f34c22295a8a5bc66793d405edf9aef). Thanks to xet7.

- [Make cards and Add Card reachable with Tab in WebKit](https://github.com/wekan/wekan/commit/e3f1f1aba6a081e519375a89816e6156826f7b53). Thanks to xet7.

- [Improve Add Card contrast in the Modern Dark theme](https://github.com/wekan/wekan/commit/33dfbbc8115b88579609e392d6abc03c9a638633). Thanks to xet7.

- [Ignore callbacks from stopped card search subscriptions](https://github.com/wekan/wekan/commit/40cb1ba9ff31d2032cbe0abd77594805761b60d7). Thanks to xet7.

- [Keep DDP rejection reporting working for non-string message names](https://github.com/wekan/wekan/commit/a0a9fbb6e70f0942e01c01dd96431374ec6930a9). Thanks to xet7.

- [Wait for the last disk-space check before accepting an import upload](https://github.com/wekan/wekan/commit/617bba087fbf2b46ca0725b3f07313d574764855). Thanks to xet7.

- [Remove partial import uploads before reporting failure](https://github.com/wekan/wekan/commit/611a4608f27af21d62fa09884a8cd1f872ba121d). Thanks to xet7.

<details>
<summary><a href="https://github.com/wekan/wekan/commit/d820dc71b1f0775622ff5cd7a8032c4dd0bdc0ca">Upgrade WeKan to Meteor 3.6.2</a>. Thanks to xet7 and the Meteor team.</summary>

The update includes upstream fixes for WebSocket handling, async callbacks and
MongoDB oplog subscriptions. WeKan's DDP and dynamic-import package forks
carry the upstream changes and keep their Admin Panel reporting.

</details>

- [Size the native Admin date picker in WebKit](https://github.com/wekan/wekan/commit/7f2a0a94b5b4263db6ef0a2fc5cd8cd156929829). Thanks to xet7.

- [Enlarge the Admin date picker and repair script copying in Bash 3](https://github.com/wekan/wekan/commit/1d771dd23ad8206f10712c60dd63f71f6ddc794e). Thanks to xet7.

<details>
<summary><a href="https://github.com/wekan/wekan/commit/968f6cc0f655ca9129017a73534f974253a5d663">Restore compatibility API edits and report protected-field denials</a>. Thanks to xet7.</summary>

The Trello, Jira and GitHub-compatible adapters send the revision from their
read with each card edit. REST card updates return HTTP 403 when a protected
field change is refused. Admin Problems disclosure controls have larger
click targets, and the affected test fixtures cover the current behavior.

</details>

- [Normalize spent-time updates before list validation](https://github.com/wekan/wekan/commit/abeb8a6079). Thanks to xet7.

- [Erase personal API token data with its account](https://github.com/wekan/wekan/commit/2326baa1f820f45fe647d9f2637655ee20c050d3). Thanks to xet7.

and updates the following developer checks:

- [Clear stale Playwright reports before browser fallback](https://github.com/wekan/wekan/commit/1101fa40f93287793985f72bd4326eca55e5436a). Thanks to xet7.
- [Stabilize late-card label drop and due-date save tests](https://github.com/wekan/wekan/commit/08dff0045d921c0aaa46a91c92ae8b3e455027a9). Thanks to xet7.
- [Report query execution when only one conformance backend runs](https://github.com/wekan/wekan/commit/bafa43e326674c3feb86c18c08406a03128648a5). Thanks to xet7.
- [Report unavailable Docker backends while checking SQLite conformance](https://github.com/wekan/wekan/commit/f163e84065d7ce9d822206a102f3250d71c8bcce). Thanks to xet7.
- [Review Meteor's SockJS route matching in the regular-expression guard](https://github.com/wekan/wekan/commit/d957561654bd97ce9693b847513e9fd6d6e9439c). Thanks to xet7.
- [Fix Playwright tool discovery and popup focus verification](https://github.com/wekan/wekan/commit/79896afd01982dc35cb3b36b7b19e4539689c470). Thanks to xet7.
- [Fix Firefox thumbnail waits and ignore generated Sandstorm scan inputs](https://github.com/wekan/wekan/commit/a59733018e935c686814d8709efb87fce4bdc4d5). Thanks to xet7.
- [Fix board search dependency and MongoDB regression fixtures](https://github.com/wekan/wekan/commit/34967ff8d6b6c11883e704ce208e25703781128b). Thanks to xet7.
- [Verify Jira highlights are stripped before painting Markdown](https://github.com/wekan/wekan/commit/4a5da61f13f4d7bf6683b1bbcf258b1b24722ee2). Thanks to xet7.
- [Make the Snap migration portable and refresh regression guards](https://github.com/wekan/wekan/commit/a831ab8f2ef0315259e93fe5a694d019f800fa30). Thanks to xet7.
- [Fix LDAP and Snap test portability and refresh import checks](https://github.com/wekan/wekan/commit/dadd69689affd8de100d10b07624e9ae73947303). Thanks to xet7.
- [Refresh token, card, sync and release regression checks](https://github.com/wekan/wekan/commit/793c364fab66ee5261ff5409382c9e6dd4c53c47). Thanks to xet7.
- [Refresh REST and attachment regression fixtures](https://github.com/wekan/wekan/commit/3715582ec0). Thanks to xet7.
- [Declare the asynchronous file rename contract](https://github.com/wekan/wekan/commit/61adc403b4). Thanks to xet7.
- [Refresh webhook and batch import test dependencies](https://github.com/wekan/wekan/commit/7ad60e0034). Thanks to xet7.
- [Audit Notion member bookkeeping and current import providers](https://github.com/wekan/wekan/commit/3131e94c60). Thanks to xet7.
- [Update UI regression checks for current controls](https://github.com/wekan/wekan/commit/cd2af451a702a57dd0a8dc4219dbcaf7ccf93c49). Thanks to xet7.
- [Update import regression checks](https://github.com/wekan/wekan/commit/40582a21ece73f1c1a9f6ab1ab4f305faae90657). Thanks to xet7.
- [Update attachment and card flow regression checks](https://github.com/wekan/wekan/commit/0ed01015376c9685b2b9de5647540b1bb48abaf2). Thanks to xet7.

and updates the translation catalogs:

- [Fix the remaining personal API token language audits](https://github.com/wekan/wekan/commit/ca4aac5a5431442a941150059cba1922d87440b2). Thanks to xet7.

- [Translate personal API token labels in nine more locales](https://github.com/wekan/wekan/commit/6488538f90b4f92fb81a4cf47dad066be72d2ebe). Thanks to xet7.

- [Translate personal API tokens in more locale catalogs](https://github.com/wekan/wekan/commit/0d0525543bd8a2cc5334b5308ff2a87872916ab4). Thanks to xet7.

<details>
<summary><a href="https://github.com/wekan/wekan/commit/eb3ee29870f8386ad296f389641933aeeb8bae60">Add missing personal API token labels to locale catalogs</a>. Thanks to xet7.</summary>

All locale catalogs contain the eight labels in English source order.
The fallback text is tracked in the pending translation list.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/7265e177d9d4b193a054bd8e528c26b9c6920d04">Translate personal API token controls in 103 locale catalogs</a>. Thanks to xet7.</summary>

The token labels, permissions, expiration and copy instructions now use
local translations in these catalogs. Remaining fallback labels stay in
the pending translation list.

</details>

# v13.46 2026-12-06 WeKan ® release

**In short:** The **card dependency REST API** returns clearer validation
errors for invalid requests. This release also updates application and
build dependencies, aligns the **S3 client and upload SDK**, removes a
vulnerable copy of **glob**, and refreshes
the **QNAP installation instructions**.

This release updates the following dependencies:

<details>
<summary><a href="https://github.com/wekan/wekan/commit/63068c51352a9887b2b4ccc3145936aa2935d432">Remove vulnerable transitive glob from ESLint dependencies</a>. Thanks to dependabot and xet7.</summary>

Using flat-cache 4.0.1 removes the legacy rimraf dependency and its copy of
glob 7.2.3. All copies in the root npm lockfile now resolve above the affected
range for [CVE-2026-144291](https://github.com/advisories/GHSA-c6wh-w8c3-cv3g).

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/4fe92362ac14a910036d7e41cb2ca6f8b59ef74c">Update application, test and build dependencies</a>. Thanks to dependabot.</summary>

- [**minimatch 11.0.9 → 11.0.10**](https://github.com/wekan/wekan/commit/4fe92362ac14a910036d7e41cb2ca6f8b59ef74c) — glob matching.
- [**Playwright 1.65.1 → 1.65.2**](https://github.com/wekan/wekan/commit/e42a6be2346b2ffd1358355b75943b91f58b0169) — end-to-end testing.
- [**softprops/action-gh-release 3.0.4 → 3.0.5**](https://github.com/wekan/wekan/commit/ac7bf0f0dd1ad8ae02bde69696eae6c520411f99) — GitHub release publishing.
- [**actions/setup-node 7.1.0 → 7.2.0**](https://github.com/wekan/wekan/commit/7d96060b6786cbfa336e922e73764f5cf0af6b42) — Node.js setup in GitHub Actions.
- [**@aws-sdk/lib-storage 3.1161.0 → 3.1184.0**](https://github.com/wekan/wekan/commit/17918ee1a7174f833ec7a6842322113d7c2bc3af) — S3 uploads.
- [**@aws-sdk/client-s3 3.1172.0 → 3.1184.0**](https://github.com/wekan/wekan/commit/077cc4c33e8f77516897c5040aa0043f8e2b0280) — meets the S3 upload library's peer dependency.
- [**Puppeteer 25.18.1 → 26.0.0**](https://github.com/wekan/wekan/commit/47a820bf2765f5a92834c69b67c73cbc5b76f774) — browser automation.
- [**@fastify/busboy 3.2.6 → 3.2.7**](https://github.com/wekan/wekan/commit/5f86494230980c86bd42151e07e3c732df8f13da) — multipart form parsing.
- [**DHTMLX Gantt 10.0.3 → 10.1.1**](https://github.com/wekan/wekan/commit/1ae1cd8de2edff6d944c396596f47c98b10e4200) — Gantt chart rendering.

</details>

and fixes the following bugs:

<details>
<summary><a href="https://github.com/wekan/wekan/commit/6465a767632c5634ffc670131d61e27225673952">Return HTTP 400 for invalid card dependency requests</a>. Thanks to AhmedLukman and xet7.</summary>

Creating a dependency without a valid target or editing one without fields
now returns a JSON validation error with HTTP 400. The REST tests cover both
successful edits and rejected requests, including checks that rejected
requests leave existing dependency data intact.

[Pull request #7000](https://github.com/wekan/wekan/pull/7000).

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/be94027f4d514dfad025ef5169486998f21b4f25">Check card write access before processing update data</a>. Thanks to xet7.</summary>

Card updates check board write access before reading update fields. The REST
route audit follows the single-card route into the shared handler and checks
for its authorization call.

</details>

and updates the following documentation:

- [Recommend the WeKan AppImage for QNAP NAS](https://github.com/wekan/wekan/commit/d3ed540730b8a72d12193c4ae3a9e38d47d33c04). Thanks to xet7.
- [Remove a broken Vultr documentation link](https://github.com/wekan/wekan/commit/d884bec804387257e7d8760b1f66e8a45fd3f6e6). Thanks to xet7.
- [Remove obsolete SaaS hosting links](https://github.com/wekan/wekan/commit/5e009701a84540c3e5cca8915f932b0115572a4b). Thanks to xet7.

# v13.45 2026-12-05 WeKan ® release

**In short:** Card attachment tiles show previews for **DXF drawings** and
**legacy Word, Excel and PowerPoint files**. Previews follow the board's
attachment settings and the original file's access rules. The release also
updates **DOMPurify** to address a template sanitization advisory.

This release adds the following new features:

<details>
<summary><a href="https://github.com/wekan/wekan/commit/0f17b7b00bccd237ebaf3598358e427182ba83e0">Show DXF and legacy Office thumbnails on cards</a>. Thanks to SylcoDev and xet7.</summary>

ASCII DXF tiles show outlines of supported 2D model-space geometry. Legacy
Office tiles show the opening Word text, the first rows and columns of the
Excel worksheet, or text from the first PowerPoint slide. WeKan caches the
WebP previews and shows an extension tile when conversion is unavailable.

[Issue #6997](https://github.com/wekan/wekan/issues/6997) and
[Issue #6996](https://github.com/wekan/wekan/issues/6996).

</details>

and fixes the following bugs:

<details>
<summary><a href="https://github.com/wekan/wekan/commit/e6edeadc5759bd4ad1c6ea856efc8f27f7bfd2d6">Separate personal API token lookup and audit digests</a>. Thanks to xet7.</summary>

The personal API audit groups requests by metadata such as IP address and
country. Its grouping key is computed separately from the lookup digest for
random bearer tokens, addressing CodeQL alert 621. Existing tokens and stored
audit groups retain their keys.

</details>

and updates the following dependencies:

- [Update DOMPurify to 3.5.1](https://github.com/wekan/wekan/commit/2428d2833894ec4b7dd93763e2504632c7419b3d). Fixes [CVE-2026-144292](https://github.com/advisories/GHSA-hrxw-jjj6-2g2j). Thanks to dependabot and xet7.

# v13.44 2026-12-04 WeKan ® release

**In short:** Opened cards show thumbnails for PDFs, Word documents, Excel
sheets, PowerPoint slides and OpenDocument attachments. IFC building models
keep their original extensions when WeKan detects their STEP file format.

This release adds the following new features:

<details>
<summary><a href="https://github.com/wekan/wekan/commit/14fd0a6f639ed31ebb3c7a55f05431d03b31c1ff">Show document thumbnails on cards</a>. Thanks to SylcoDev and xet7.</summary>

Card attachment tiles use cached WebP previews for the first PDF or Word page,
the first PowerPoint slide and the first Excel worksheet. OpenDocument tiles
use the embedded preview when present or render the initial text or cell
values. Thumbnails retain attachment permissions and follow the board's
attachment preview setting. Unavailable previews show the file extension.

[Issue #6992](https://github.com/wekan/wekan/issues/6992).

</details>

and fixes the following bugs:

<details>
<summary><a href="https://github.com/wekan/wekan/commit/79ecea1e1a34008b7837c796a3a0eb20a6b680a8">Preserve IFC attachment extensions</a>. Thanks to SylcoDev and xet7.</summary>

WeKan recognizes `.ifc` as a valid extension for STEP-formatted IFC models
and preserves the original case. A different detected format can still
correct a mislabeled attachment.

[Issue #6991](https://github.com/wekan/wekan/issues/6991).

</details>

Thanks to above GitHub users for their contributions and translators for their translations.

# v13.43 2026-12-04 WeKan ® release

**In short:** CAD and CNC attachments keep their original extensions when file
detection identifies only plain text, XML or ZIP. Files such as `flange.nc` and
`flange.tap` keep distinct names.

This release fixes the following bugs:

<details>
<summary><a href="https://github.com/wekan/wekan/commit/4edacc01998b55b8f62ba05a0773f49a187214a7">Preserve custom attachment extensions</a>. Thanks to SylcoDev and xet7.</summary>

Generic file detection preserves custom extensions such as `.stl`, `.SPF`,
`.sym` and `.zzx`. WeKan still corrects misleading executable or script
extensions and mismatches with specifically identified formats, such as a PDF
named with a `.png` suffix.

[Issue #6990](https://github.com/wekan/wekan/issues/6990).

</details>

Thanks to above GitHub users for their contributions and translators for their translations.

# v13.42 2026-12-03 WeKan ® release

**In short:** The bulk card API now skips cards with invalid parent IDs and
continues processing valid cards in the same request. **DOMPurify** has been
updated to 3.4.18.

This release updates the following dependencies:

- [DOMPurify 3.4.17 → 3.4.18](https://github.com/wekan/wekan/commit/f560b3de0525c3b240b783634b601485f17ceaec) — HTML sanitizer.

Thanks to dependabot.

and fixes the following bugs:

<details>
<summary><a href="https://github.com/wekan/wekan/commit/f0309a80366d811d1a841b6bf5db01f7b1dc6ff4">Validate parent IDs in bulk card creation</a>. Thanks to AhmedLukman and xet7.</summary>

The bulk card endpoint returns an error for each card whose parent ID is a
number, boolean, object or array and continues processing the batch. The API
regression test checks that invalid cards are skipped and that a valid child
is saved with the requested parent.

[PR #6989](https://github.com/wekan/wekan/pull/6989).

</details>

Thanks to above GitHub users for their contributions and translators for their translations.

# v13.41 2026-12-03 WeKan ® release

**In short:** IGES attachments keep their .igs or .iges extension when uploaded.
This also applies when file detection reports them as plain text. Board admins
can turn due dates red before the deadline. REST list moves between boards
honor the requested position and keep moved cards on visible lists.

This release fixes the following bugs:

<details>
<summary><a href="https://github.com/wekan/wekan/commit/34d5ef5b98d40cb1918e0c08e1936c4fa784dde8">Preserve IGES attachment extensions</a>. Thanks to SylcoDev and xet7.</summary>

IGES files keep their original names when detected as plain text or model/iges.
A specific MIME type can still correct a mislabeled attachment.

[Issue #6986](https://github.com/wekan/wekan/issues/6986).

</details>
<details>
<summary><a href="https://github.com/wekan/wekan/commit/09092da1612e7b561f169dd8400df9b40f246c4e">Allow due dates to turn red before the deadline</a>. Thanks to MaxWeissenborn and xet7.</summary>

In Board Settings / Date, set Overdue to a negative number of hours to turn
due dates red before they are due. For example, 48 for Due soon and -24 for
Overdue show amber during the earlier warning period and red in the final day.

[Issue #6985](https://github.com/wekan/wekan/issues/6985).

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/3b087c6a4813ef138d7c1000ef30f61bd3fc8ecf">Honor the requested list position in cross-board REST moves</a>. Thanks to AhmedLukman.</summary>

The REST API applies the requested position to both new and existing destination
lists. [PR #6987](https://github.com/wekan/wekan/pull/6987).

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/6b3fa3099d9a5b3f8e60602f199e8b17d1baaf7b">Skip soft-deleted destinations when moving lists</a>. Thanks to xet7.</summary>

Moving a list to another board creates a visible destination list when the only
matching title is on a soft-deleted list.

</details>

# v13.40 2026-12-02 WeKan ® release

**In short:** Native **WeKan board imports** preserve required list fields
and handle **Notion** and **Planka** synchronization metadata. Multiline
board labels save correctly. **OpenProject** transfers preserve assignees and
milestone dates and budgets. List Sync can write back compatible type
changes and budget choices.
**Jira** transfers retain description panels and API exports preserve inline
formatting. List Sync can also read and update Jira start dates. The
**Univention App Center** package starts with the shell-free WeKan image.

This release fixes the following issues:

<details>
<summary><a href="https://github.com/wekan/wekan/commit/06e17c935b677a055a886ac62b0d5f50788571ef">Preserve required list fields in native WeKan imports</a>. Thanks to xet7.</summary>

Required dates carry over directly. Custom-field requirements follow the
new field IDs on the imported board.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/3522c10d2b0f25e2e2780757f67dfc27528f669b">Check which Notion and Planka Sync data stays out of native imports</a>. Thanks to xet7.</summary>

Native board imports keep user data and leave behind the synchronization
metadata that tracks ownership and write-back on the source board.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/744b7fed03e3693ed47b793207d8c0fa10402569">Save new board labels with the server-side duplicate check</a>. Thanks to xet7.</summary>

Creating a label from the card popup preserves line breaks in the name.
The board label update checks for duplicates on the server.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/240a87e9cf1abf1cfaccdb7ce1adab6f8c3c44cc">Keep Board View help beside its menu when the header wraps</a>. Thanks to xet7.</summary>

The help button wraps with the Board View menu and follows the language's
reading direction.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/90c0ec8736345af9488582f99f12aeffe720a917">Improve Apple Glass Pastel card control contrast</a>. Thanks to xet7.</summary>

Primary buttons use a darker blue and a softer highlight. The add-reminder
icon uses dark blue on a light background.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/7b1a65c40aa44d9d6ea9e388d9e0d7acc9cc5aa0">Export OpenProject work package scheduling fields</a>. Thanks to xet7.</summary>

Card and list exports send the mapped scheduling duration and non-working
day setting when the destination allows them. When both calendar dates are
present, OpenProject calculates the duration.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/ddcd0339c5897024f61d90bcc47885567918bc0a">Restore OpenProject automatic scheduling after exporting relationships</a>. Thanks to xet7.</summary>

WeKan restores automatic scheduling after creating the work packages and
their relationships, when the destination accepts the scheduling change.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/150f26e6afc1fd4d07bf676a5e14fc642fe980d4">Export OpenProject status and priority by destination name</a>. Thanks to xet7.</summary>

Card and list exports match imported status and priority names against the
destination's inline allowed values. Unknown or ambiguous values are skipped.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/de92f4006f517843dc14e6e525ba72eeb2f2c668">Preserve the OpenProject work package type in API exports</a>. Thanks to xet7.</summary>

Card and list exports match the imported work package type by name and
check the remaining mapped fields against that type's creation schema.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/5a92400d379163d961d6a96bf5724729fb7fddcc">Preserve three-level Jira Cloud export hierarchies when supported</a>. Thanks to xet7.</summary>

Jira Cloud exports preserve an epic, its issues and their subtasks when
project metadata identifies a single eligible epic type and allows setting
the parent on the selected issue type.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/e6db086827b6ae2fb192ae34125b4157029f6230">Preserve deeper Jira Cloud issue hierarchies in exports</a>. Thanks to xet7.</summary>

Exports include parent levels above epics when project metadata provides a
unique creatable type at every level and allows the required parent links.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/56ad2221a9c3cbe93243807781719c51490ba6b5">Resume larger Notion bulk imports without creating partial boards</a>. Thanks to xet7.</summary>

Notion bulk imports can resume with up to 256 MiB of decoded checkpoint
data and 64 MiB after compression and storage encoding. An incomplete
import that cannot save a checkpoint reports the size limit.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/9a09e792a932dbae1deefb172786335c8e85a468">Import larger assembled Notion Markdown pages</a>. Thanks to xet7.</summary>

One-time Notion API imports can assemble and store pages with up to 7 MiB
of Markdown. List Sync uses a 5 MiB limit because it also stores the
source value for conflict detection.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/79d170689326688128fc6294d2b40334454a1936">Allow up to six MiB of Markdown per Notion List Sync page</a>. Thanks to xet7.</summary>

Notion List Sync can assemble up to 6 MiB of Markdown per page across
runs, with room in the card document for the conflict-detection baseline.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/1fcdeeb60fb17b914be62280f2137ce032fb7577">Resume Notion external rollup verification across List Sync runs</a>. Thanks to xet7.</summary>

Notion List Sync checkpoints external rollup lookups so a later run can
finish verifying dependencies that exceed the 25-page lookup budget.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/36179889f9ea1b790c9ed5ca987dbecf8610fc2b">Preserve Jira Cloud disclosure media during description write-back</a>. Thanks to xet7.</summary>

Card descriptions display references to Jira media in expandable sections.
Text edits can be written back while preserving the original media blocks.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/b6ce696029a95fc3a21fde5aa8c54f2ce6db5c2e">Preserve Jira Data Center code macro options in write-back</a>. Thanks to xet7.</summary>

Description write-back preserves titles and supported border styles in
code and noformat blocks, including blocks inside quotes.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/af7082e359abd80f5172b36118e991e3c5957900">Keep Jira macro language, colors and border width in write-back</a>. Thanks to xet7.</summary>

Jira Data Center code and noformat blocks retain their language, supported
colors and border width when descriptions are written back.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/3ae484014c196858f4fc571abfde1373375b42b6">Export OpenProject story points from mapped card fields</a>. Thanks to xet7.</summary>

Card and list exports send the mapped story point estimate, including zero,
when the destination work package type allows it.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/b5415e4d7d4b78fd97480822e9b56ff80b1d6699">Export OpenProject target and observed versions from card labels</a>. Thanks to xet7.</summary>

With Labels selected, card and list exports match imported version labels
against the destination's allowed values. The target version also works
with servers that expose only the older single-version field.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/ff42e16e37049a13dcacb92b24fbddd044015f48">Export OpenProject categories and project phases from card labels</a>. Thanks to xet7.</summary>

Card and list exports match imported category and project phase labels
against the destination's allowed values.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/0e844410a27fc1edcd0bba1a6ffd50ccbd76475b">Export OpenProject work package labels from the destination workspace catalog</a>. Thanks to xet7.</summary>

Card and list exports match imported work package labels by name, including
when the destination supplies its allowed labels as a paginated collection.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/a2923a65915dffcb9c7f2f336cdcf254c9a8a7cc">Export multiple OpenProject target versions when the form confirms them</a>. Thanks to xet7.</summary>

The export saves multiple mapped target versions when the destination's
creation form confirms the full selection.

</details>
<details>
<summary><a href="https://github.com/wekan/wekan/commit/7269c2767f95e40364c137d6abf0d5afe7f2b26e">Export card assignees to OpenProject</a>. Thanks to xet7.</summary>

With People selected, a card with one assignee can keep that assignment
when exactly one eligible OpenProject user has the matching name.
Export anonymization suppresses assignments.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/8811a8e8598f685fdf313fc414af10ef7b772947">Preserve mapped assignees when importing OpenProject work packages</a>. Thanks to xet7.</summary>

With People selected, mapped OpenProject assignees appear in the WeKan
card's assignee field and can be exported back through the API.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/bfa76c03361615c839e7ae26ac0ea63a8620b4c2">Honor the People selection in OpenProject board imports</a>. Thanks to xet7.</summary>

With People unchecked, imported work packages omit their assignee,
responsible person, author and watchers.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/07a252412d7447f7b3133b9442ad86f8c820e6eb">Export OpenProject milestone dates</a>. Thanks to xet7.</summary>

With Dates and Custom Fields selected, a milestone card's due date becomes
the milestone date when the destination type exposes a writable date field.
The export reports unsupported milestone fields as skipped.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/69b84e5bf4029d70f704a265a5929dda92ed71eb">Clear synchronized start dates when OpenProject changes to a milestone</a>. Thanks to xet7.</summary>

With Start Date selected, List Sync clears the old start date when the
source work package becomes a milestone. The milestone date syncs as the
card's due date when Due Date is selected.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/3d99f32903149a26835426e6b8ba63e74706af58">Write back OpenProject work package type changes from List Sync</a>. Thanks to xet7.</summary>

With Type and Write Back selected on an unfiltered list, a change to the
mapped text field updates the work package type when OpenProject's
versioned form confirms the change. The type must keep its milestone
or regular work package date fields.

</details>
<details>
<summary><a href="https://github.com/wekan/wekan/commit/a06ac78eedb650bc8906ed5673a769570605e38e">Preserve inline formatting in Jira API description exports</a>. Thanks to xet7.</summary>

Card descriptions retain underlines, subscripts and superscripts when
exported to Jira Cloud and Data Center. Data Center exports also preserve
citations.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/6a2e20d533563fb9825df951ad08a859b09eb043">Preserve Jira Data Center panels during description write-back</a>. Thanks to xet7.</summary>

List Sync can write back edits inside a panel while preserving its
validated options and nested code or noformat blocks.

</details>
<details>
<summary><a href="https://github.com/wekan/wekan/commit/f7d3e8b76fcfde9bea06cb69e0e0089b4dbcf065">Preserve Jira Data Center panels in direct API export</a>. Thanks to xet7.</summary>

Card descriptions retain their panels and the supported formatting inside
them when exported directly to Jira Data Center.

</details>
<details>
<summary><a href="https://github.com/wekan/wekan/commit/ffcb88bda267c0661701310e16aa6fd798e25208">Preserve Jira Cloud panels in card descriptions</a>. Thanks to xet7.</summary>

Imported panels are visible on the card. API export and List Sync can
reconstruct their type and supported formatted content.

</details>
<details>
<summary><a href="https://github.com/wekan/wekan/commit/b02cd66e94e41b08a5854af4d2b79fa3fb96ad1b">Check checklist refusal audit counts in Playwright</a>. Thanks to xet7.</summary>

The test waits for the affected user's audit counts for checklist and
checklist item refusals.

</details>
<details>
<summary><a href="https://github.com/wekan/wekan/commit/d86f2be606345c87d69dcd86d76fdff2e0ae3650">Match OpenProject budgets during API export</a>. Thanks to xet7.</summary>

With Custom Fields selected, the export matches the card's budget name
against the destination project's writable budget choices. Ambiguous or
unavailable choices are reported as skipped.

</details>
<details>
<summary><a href="https://github.com/wekan/wekan/commit/eaabe86b916c269e9735219270af0f529fadf3d2">Write back OpenProject budget changes in List Sync</a>. Thanks to xet7.</summary>

With Budget and Write Back selected on an unfiltered list, a change to the
mapped field updates or clears the work package budget if its current edit
form allows the operation.

</details>
<details>
<summary><a href="https://github.com/wekan/wekan/commit/1ad00a9bf45df3e53246e881fc34309d273aac26">Read Jira start dates in List Sync</a>. Thanks to xet7.</summary>

With Start Date selected, Jira Cloud and Data Center lists can read a
uniquely named Start date field. A cleared field removes the card date,
while a missing field leaves it in place.

</details>
<details>
<summary><a href="https://github.com/wekan/wekan/commit/ede3a6a4653ba620c2e65036ad33dc88387c35c7">Write back Jira start dates in List Sync</a>. Thanks to xet7.</summary>

With Start Date and Write Back selected, edits or clears can be sent to
the mapped Jira date field after checking the field's edit metadata and
the most recent source value.

</details>
<details>
<summary><a href="https://github.com/wekan/wekan/commit/669c999108058054535fb3d78b2280a0a03c9e2a">Keep Jira List Sync edits when Start date is unavailable</a>. Thanks to xet7.</summary>

Other fields can still sync when Jira does not allow an edit to the Start
date. List Sync reports the skipped date in its write-back warning.

</details>
<details>
<summary><a href="https://github.com/wekan/wekan/commit/a7b9cb757d150331270bc5fb5ced483b0dc3beba">Prepare Univention App Center releases for the shell-free WeKan image</a>. Thanks to the Univention App Center team and xet7.</summary>

Compose starts WeKan with Node after checking the UCS migration marker.
The installation hook uses the migration helper bundled in the WeKan
image. See the [Compose and installation hook changes](https://github.com/wekan/univention/commit/aa1636b3682c2fbb82b8b332957dc066d5a36a14)
in the Univention repository.

</details>

# v13.39 2026-12-02 WeKan ® release

**In short:** The export menu sends selected WeKan cards to a chosen **Jira**
project and issue type, including start and due dates, labels, dependencies and
subtasks
where Jira supports them. Direct **OpenProject** exports can preserve parent
relationships and supported dependencies between exported cards. **Checkboxes**
use the same style in Legal Pages, board settings, and other forms. **Planka**
List Sync sends new checklists and tasks to Planka and synchronizes edits and
deletions in both directions. The **REST API** can update several cards in one
request while checking each card’s revision. Administrators can set a default
board template per feature profile.

This release updates the following dependencies:

- [Update fast-xml-parser to 5.12.1](https://github.com/wekan/wekan/commit/b1f730c8814c40290cc421c81803a81f63525a38). Fixes CVE-2026-141469. Thanks to xet7.

<details>
<summary><a href="https://github.com/wekan/wekan/commit/5aba3a283eff24817cb92338a7c6192b88e54839">Recognize verified standalone musl Node.js assets</a>. Thanks to xet7.</summary>

Musl builds accept the checked standalone Node.js executable as well as a
tarball. Docker CI checks for its actual amd64 musl bundle and checksum before
starting Docker.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/d7d31ee3846cc8f5a88a485136d42f589086b45a">Escape Jira image labels and markup at their rendering boundaries</a>. Thanks to xet7.</summary>

Jira image labels are escaped consistently, and table delimiters and wiki
write-back retain literal characters through the round trip.

</details>

This release adds the following new features:

<details>
<summary><a href="https://github.com/wekan/wekan/commit/eb72cca676bcffbcc851ecdc513538e9159d836c">Require selected card fields before moving into a list</a>. Thanks to rmb82 and xet7.</summary>

Board administrators can require dates and custom field values on moves into
a list. A refused drop opens the card for editing, and REST returns the
missing fields with HTTP 422.
[Issue #6981](https://github.com/wekan/wekan/issues/6981).

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/35db09442cabacba001c0219d1c0ad7a13656bf4">Show a localized hint above the comment editor</a>. Thanks to rmb82 and xet7.</summary>

Appearance settings let site administrators save a default plain-text hint
and optional variants by language.
[Issue #6979](https://github.com/wekan/wekan/issues/6979).

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/57710d36ce41bd05b41249e8b3467148e93d8d18">Group daily notification emails by board and card</a>. Thanks to rmb82 and xet7.</summary>

Daily digests group events by board and card. Addressed mentions use the
immediate e-mail delay and follow the recipient's e-mail preferences.
[Issue #6978](https://github.com/wekan/wekan/issues/6978).

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/39dbfae71125c303d0773396584251867736151b">Set a default board template per feature profile</a>. Thanks to rmb82 and xet7.</summary>

Site administrators enter the ID of an existing board or template board in
Admin Panel / Settings / Feature profiles. New browser and REST boards
inherit its structure and settings. Imports use it for defaults.
[Issue #6982](https://github.com/wekan/wekan/issues/6982).

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/18390c81075323b3bb648df5ab0d65b759959eb2">Update multiple cards in one REST request</a>. Thanks to rmb82 and xet7.</summary>

A board's bulk card endpoint checks each card's revision and permissions,
merges supplied custom field values, and reports the result for each card.
Successful edits are recorded in activity.
[Issue #6970](https://github.com/wekan/wekan/issues/6970).

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/6c0d998e57dd751e2a8a6407682451e8eb72efb5">Undo REST board label deletion from History</a>. Thanks to rmb82 and xet7.</summary>

Board administrators can undo, redo or restore a REST label deletion.
Restoring also relinks cards still on the board. History rows show the
recorded author and, when available, the REST API or Web / DDP source.
[Issue #6973](https://github.com/wekan/wekan/issues/6973).

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/be23dda0c90437dc308bdea333fc2a038db9089e">Call any WeKan HTTP API route from api.py</a>. Thanks to xet7.</summary>

The Python CLI accepts an HTTP method and server path with custom
headers, file uploads, binary downloads and optional revision lookup.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/6969bc2d8f1f3fe1515134d3e63d185ef7ded509">Apply card REST edits under one current revision</a>. Thanks to rmb82 and xet7.</summary>

Card reads return an ETag. Card updates and custom field value edits
require that revision in `If-Match`. A card update writes the requested
fields together, and a stale revision is refused. The Python CLI fetches
the revision for the affected card commands.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/d140a378136d0ac01e1ed88b197e9ca91b798466">Require REST revisions for board titles, view settings, lists and swimlanes</a>. Thanks to rmb82 and xet7.</summary>

Send the current resource ETag as `If-Match` when editing a board
title, view settings, list or swimlane, or when deleting a board
label. A stale revision cannot overwrite a concurrent edit. The
Python CLI fetches revisions for its board-title and list commands.
The same update adds board list-width settings and lets REST clients
share a list across swimlanes. The Python CLI accepts a swimlane when
creating a list and can change or clear an existing list's swimlane.
[Issue #6974](https://github.com/wekan/wekan/issues/6974).
Board imports and copies now <a href="https://github.com/wekan/wekan/commit/de8d471440a5c931e44ff28eb340e6edece00a32">preserve both list-width settings</a>.
[Issue #6972](https://github.com/wekan/wekan/issues/6972).

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/63247d0f18dfa00786f7ee21a6925dc268895dc1">Sign outgoing webhooks and filter by changed card fields</a>. Thanks to rmb82 and xet7.</summary>

An outgoing webhook can sign its request body and timestamp with a
per-webhook HMAC-SHA256 key. It can also filter events by card dates,
members, custom-field values or changes to the card's list.
[Issue #6969](https://github.com/wekan/wekan/issues/6969).

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/80ecb7bee4faa9e05e70d540d1bca2771a799807">Read card date and list history through REST</a>. Thanks to rmb82 and xet7.</summary>

The card history endpoint returns previous and new values, the author and
the time of changes to the card's start date, due date, end date or list.
[Issue #6971](https://github.com/wekan/wekan/issues/6971).

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/c1452a5e977b023c1e00acc430641731a4a2c279">Add personal API tokens with an admin audit report</a>. Thanks to rmb82 and xet7.</summary>

Admin Panel / Settings / Security enables personal API tokens and caps
their lifetime. The feature starts disabled and requires WITH_API=true.
Members can create and revoke tokens in Member Settings. WeKan stores
token hashes and checks expiry, permissions and board scope on the server.

Tokens can read board, member, list, swimlane and card endpoints. Write
tokens can also create, edit, archive and restore cards. The admin report
includes users, addresses, actions, first and last use, and CSV export.
Country flags and map links use location headers from a trusted proxy.

[Issue #6976](https://github.com/wekan/wekan/issues/6976).

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/54694983063f1a03bfb5e0731523b3db248d1088">Look up board member names through REST</a>. Thanks to rmb82 and xet7.</summary>

GET /api/boards/:boardId/members returns member IDs, usernames, full
names, initials, active status and board roles. The endpoint uses the
standard board access check and excludes email addresses.

[Issue #6977](https://github.com/wekan/wekan/issues/6977).

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/77c2baca65f3255bafb44b47da362d8724ce480e">Show or hide the time and countdown on minicards</a>. Thanks to rmb82 and xet7.</summary>

Board Settings / Date offers independent choices for the time and due
date countdown on minicards. Both start enabled. Opened cards keep the
full date display.

[Issue #6980](https://github.com/wekan/wekan/issues/6980).

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/773c0d3b0163dbc02713a3bbca157757d1ae854f">Write Jira component and version changes from List Sync</a>. Thanks to xet7.</summary>

With label write-back enabled, List Sync can update components, fix
versions and affected versions through their card markers. Jira must
allow the selected values, and the remote field must still match the
previous sync.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/b967d467f96f815f90e1dad500250bcd2f5ea64f">Clear optional Jira priorities from List Sync</a>. Thanks to xet7.</summary>

Removing the synced priority marker clears the Jira priority when Jira
reports that the field is editable and optional.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/6812ddecc37d591e6d5cfdadd8f3bc9c99a81fa3">Write Jira priority changes from List Sync</a>. Thanks to xet7.</summary>

With label write-back enabled, replacing a priority marker can update
Jira's priority when the edit screen offers one matching option and
the Jira priority still matches the previous sync.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/b92b230a00e6d067d7f0decef31b02f50a0280f2">Sync Jira priority, component and version markers</a>. Thanks to xet7.</summary>

With Labels selected, Jira List Sync shows priority, components and
versions as field markers. Its ordinary label write-back baseline
contains only Jira's actual labels.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/497f8864fb594ee3670d79d63c4fe35cdf4e2cc0">Keep Jira component assignments ready for re-export</a>. Thanks to xet7.</summary>

Jira import adds an explicit `component:` label alongside each assigned
component's existing label. Jira API export can use that marker to
restore the assignment when the destination allows it.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/16a6b02c70b8d464feb7737c2542e2fee7903931">Show full names beside card avatars</a>. Thanks to semx802 and xet7.</summary>

Board Settings / Card lets boards show full names beside avatars
independently on minicards and opened cards. Admin Panel / Settings /
Appearance supplies the defaults. Both options start off.

[Issue #6983](https://github.com/wekan/wekan/issues/6983).

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/f74c35e8463d867b81bdb6ddee0cc9be180705a1">Set Jira issue components during API export</a>. Thanks to xet7.</summary>

With Labels selected, Jira API export maps explicit `component:` labels
to uniquely matching components allowed for the selected issue type.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/41dee6e696527bc1f80449095b5545565d2c56c8">Set Jira fix and affected versions during API export</a>. Thanks to xet7.</summary>

With Labels selected, Jira API export maps `version:` and `affects:` labels
to uniquely matching, writable Jira version values.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/6505f07eaae207c533cf45239c4cb6eecd5e2bd6">Set Jira issue priority during API export</a>. Thanks to xet7.</summary>

With Labels selected, Jira API export can use a priority label such as
`priority:High` when Jira exposes one matching writable priority.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/6e1846a135664566dc3f162b33557a77e03439fb">Preserve inline code inside Jira Data Center color macros</a>. Thanks to xet7.</summary>

Jira Data Center export and write-back preserve inline code inside
a description's text color macro.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/759b2babfb3c17d3bb909a226c166019350d4bba">Preserve links inside Jira Data Center color macros</a>. Thanks to xet7.</summary>

Jira Data Center export and write-back can keep supported links inside
a description's text color macro.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/78d74341d7eafe970cd99b13baeaba43dc1ef051">Preserve Jira Cloud description highlighting</a>. Thanks to xet7.</summary>

Jira Cloud description import and write-back preserve supported
hexadecimal background color marks.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/3041ab94e2d7af0fd6e8fee35368078476e40834">Preserve Jira Data Center text colors</a>. Thanks to xet7.</summary>

Jira Data Center import and write-back preserve supported inline color
macros with hexadecimal or common named colors.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/4aa70ae4e9c897d9f726e249fa7ed74a74c7bba2">Preserve Jira Cloud description text color</a>. Thanks to xet7.</summary>

Jira Cloud description import and write-back preserve hexadecimal text
colors supported by Atlassian Document Format.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/01cccd24b0944e29a312cd86d424aae3ac5b76f7">Restore larger Notion bulk import checkpoints</a>. Thanks to xet7.</summary>

WeKan can split a compressed Notion bulk checkpoint across MongoDB
documents. The uncompressed checkpoint limit is 64 MiB.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/b9d99c4589453286f4813fb400d41a457676effc">Resume paused Notion bulk fetches</a>. Thanks to xet7.</summary>

A paused Notion bulk fetch can resume from a short-lived server checkpoint
when retried by the same user with the same source, fields, and token.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/61a87a80b363206cd27eff4841de401fa402932e">Restore oversized Notion import checkpoints</a>. Thanks to xet7.</summary>

When an encrypted Notion checkpoint exceeds the tab storage quota,
WeKan stores the encrypted contents in IndexedDB with a tab-local pointer.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/d7f3f144254caa0ecc6de48220c0d581020ab6fc">Fit larger Notion checkpoints in browser storage</a>. Thanks to xet7.</summary>

WeKan compresses Notion import checkpoints before encryption when the
browser supports compression and it reduces the size.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/fd4a043b9fd5fea4e98a6a33b93c1bc1fd503c7e">Resume Notion imports into an existing board</a>. Thanks to xet7.</summary>

Scoped Notion imports can retry an unfinished fetch using an encrypted
checkpoint for the same destination.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/15274549e28c03ad9cd2c723d51b8015158aac1e">Restore Notion board import progress after reload</a>. Thanks to xet7.</summary>

The board import page can restore an encrypted checkpoint in the same
browser tab when the same Notion token is entered again.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/e3e4b7416acdbe24d492a82b5ae8f853f27cdef7">Refetch Notion pages edited during import</a>. Thanks to xet7.</summary>

Batched Notion imports revisit earlier pages when their last edit changes
before the import finishes.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/11e45c7bc8ba7ad59ce9d269825d5dc72f173adc">Assemble longer Notion pages during import</a>. Thanks to xet7.</summary>

A Notion API import can assemble the first page in a batch from multiple
Markdown responses within the 5 MiB download budget.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/f68831b96c6f77c6eca851af439155032aedb84f">Import longer intact Notion pages</a>. Thanks to xet7.</summary>

A Notion API import can fetch up to 5 MiB of Markdown returned in one
response for the first page in a batch.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/4e43fe42b842ce63bd86126cd6ac53ee85d4e40b">Share verified Notion relation targets across pages</a>. Thanks to xet7.</summary>

Notion List Sync can resolve a rollup target using a direct relation
returned on another page of the data source.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/aaa6932987e8b5f2fe2d5fdc9f048bec2d60af85">Reuse verified Notion relations in rollups</a>. Thanks to xet7.</summary>

Notion List Sync uses an existing verified direct relation to resolve the
same page in a rollup, saving the page lookup for a new target.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/55831ca749b5cab891d6f1f2016894e5b885f957">Link Notion rollup targets across data sources</a>. Thanks to xet7.</summary>

Notion List Sync resolves a relation rollup target by checking its page
and parent data source before linking synchronized cards.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/9380a71180556f8f4bf0f67c7e21bf2dd2046cb1">Sync Notion relation rollups within a data source</a>. Thanks to xet7.</summary>

Notion List Sync uses Dependencies or Related pages rollups to link cards
whose Notion pages belong to the same data source.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/b11bb436e27e10a9fe9e5412ee763096de08c199">Read Notion members from people rollups</a>. Thanks to xet7.</summary>

Notion List Sync can use a people rollup to match verified email addresses
to board members. Incomplete results preserve existing assignments.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/a9a1863df76d807c764c4ba0b424f0aa90626061">Read Notion label rollups</a>. Thanks to xet7.</summary>

Notion import and List Sync can use select options from a Labels or Tags
rollup as card labels. Incomplete rollups preserve existing synced labels.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/c37461a7b88ebb092f3cc38162ceee9b0fbc784a">Read dates and numbers from Notion rollups</a>. Thanks to xet7.</summary>

Notion List Sync accepts date and numeric rollups for start and due dates,
spent hours, and story points. Unavailable results preserve card values.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/f7a4b0d20353fc7a35ebea910ab0f6405d0a455c">Sync Notion story points</a>. Thanks to xet7.</summary>

Notion List Sync maps a Story points number or numeric formula to a
selected board-visible numeric custom field.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/7071f2208cfa6c41be3fa7823b65deffcfc131a7">Sync hours spent from Notion</a>. Thanks to xet7.</summary>

Notion List Sync can read hours spent from a named number or formula
property and update the card's spent time.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/aad3d3cee20863d45869142a3339f62c5ec36414">Read Notion descriptions from text formulas</a>. Thanks to xet7.</summary>

Notion API import and List Sync can combine the text of a Description
formula with the page's Markdown. A missing or unsupported formula
result leaves the synced description intact.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/7d5c3db7524461b4de7d958109172f83c56fd3cd">Read Notion completion from boolean formulas</a>. Thanks to xet7.</summary>

Notion API import and List Sync can use a boolean formula for card
completion when there is no named completion checkbox.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/79c3d7440bfdf6c02d50709c786b66f69060393a">Read dates from Notion formula properties</a>. Thanks to xet7.</summary>

Notion API import and List Sync can use date-returning formulas for start
and due dates. Unavailable formula results leave synced dates intact.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/2dee6aeac2df4647a0886558c23b1fa1c4112e46">Use Notion single-select options as card labels</a>. Thanks to xet7.</summary>

Notion API import and List Sync use single-select options such as Priority
as card labels. The status field still determines the list during import.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/35ac8755be73970a8508132bbc2ad7d66efe65eb">Fetch Notion page contents in scoped imports</a>. Thanks to xet7.</summary>

Notion API imports into an existing board fetch page contents in batches
before creating cards in the selected destination.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/5a3dc85e1929dd6ec3d12314625aa124c7822db6">Import multiple boards from the Notion API</a>. Thanks to xet7.</summary>

Select multiple Notion data sources to create a board for each one.
Each board import can fetch its page contents in up to eight batches.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/5db1378ef730cb96be26345a2e49b86f9a80b7e1">Fetch Notion page contents in batches during board import</a>. Thanks to xet7.</summary>

Notion API board import fetches page contents in batches and retains earlier
contents while the import page stays open.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/26ed90419fa775d5fda48dd97263b014fe46610d">Assemble longer Notion pages across Sync runs</a>. Thanks to xet7.</summary>

Notion List Sync can assemble a page up to 5 MiB from fragments fetched
over multiple runs. A larger page cannot replace the existing card
description with incomplete text.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/6024c3529f303e25aa3ebc0d42b27963360b7f20">Keep queued Notion page checkpoints</a>. Thanks to xet7.</summary>

Notion List Sync retains a valid page checkpoint when an earlier page uses
up the next run's budget. Retaining it without new fragments keeps its
original expiry.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/4531f1e4910dcffb26c5aa32f8733865444d15c4">Resume interrupted Notion page Markdown in List Sync</a>. Thanks to xet7.</summary>

When nested Notion Markdown reaches a request limit, List Sync can resume
the unchanged page using fragments kept briefly on the server.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/466833a2ff9485a837d0d04b32118e3b751c2416">Handle rate limits during Notion member sync</a>. Thanks to xet7.</summary>

When Notion rate-limits a people lookup, List Sync keeps verified identities
from the page response and preserves existing card members. Other card
fields can still sync.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/d22725aeaa7d542fba02e00d5eaef5961b75d652">Sync Notion people as WeKan card members</a>. Thanks to xet7.</summary>

With Members selected, Notion List Sync uses verified email addresses to
match a People column to active WeKan board members. Local card members
are preserved.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/7dd6ddbcefca5009408303fe8e07a8703e6c739e">Preserve Notion links when relation metadata disappears</a>. Thanks to xet7.</summary>

Notion List Sync preserves cross-source card links when the current snapshot
cannot verify the target data source. It can remove a link when the target
source is still visible and the relation is confirmed empty.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/9dc0a92771c7d1d64b3bd9aea6437ddac896a359">Sync Notion relations across data sources</a>. Thanks to xet7.</summary>

With Dependencies selected, Notion List Sync links a related page from
another accessible data source when it has one matching card on the same
WeKan board.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/ce2fefdf12509c516f63c0aec3b68567c05c9d72">Keep previously synced Wrike and monday.com subtasks</a>. Thanks to xet7.</summary>

Turning off Subtasks pauses updates to known children from Wrike and
monday.com. Their cards stay in WeKan while the source still contains them.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/f79727b43f8867a26066d8a9e2f3fa151ec34f53">Import and synchronize monday.com boards</a>. Thanks to xet7.</summary>

WeKan reads monday.com groups, active items and direct subitems through the
API. List Sync uses stable item IDs and can mirror named date and status
columns.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/087a1e345d1d4c66e5c9331085969a35e3cf0f18">Import and synchronize Wrike projects through the API</a>. Thanks to xet7.</summary>

WeKan imports Wrike folders and projects with their tasks, dates, completion
and parent links. List Sync follows Wrike task IDs across later updates.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/ad2e5b63929c12e93e6e0d3b5227b60cb9616b4d">Keep an eligible selected Jira subtask parent</a>. Thanks to xet7.</summary>

Jira API export can use another selected parent when the primary parent
is outside the export or will be a Jira subtask itself. The export result
counts parent links it could not preserve.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/784b2708324b664c230bd69ca96def00eed53011">Preserve a selected parent in OpenProject exports</a>. Thanks to xet7.</summary>

OpenProject API export uses the first selected parent of a WeKan subtask.
If the primary parent is outside the export scope, another selected parent
can be used. The result counts parent links it could not preserve.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/05fbecd54dee21831bb2a29d6927dcf1bbae11aa">Export work estimates and progress to OpenProject</a>. Thanks to xet7.</summary>

With Custom Fields selected, direct OpenProject export sends mapped work
estimates, remaining work and progress when the creation schema marks them
writable. The export report counts values it skipped. Direct OpenProject
and Jira export exclude administrator-only estimate fields.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/d6d45ec303d28dd917a82244dc5d8b78c1d31be8">Export mapped Jira time estimates</a>. Thanks to xet7.</summary>

With Custom Fields selected, direct Jira export sends the original and
remaining estimates from mapped WeKan fields when the Jira issue type
supports time tracking. Estimates that cannot be sent are counted in the
export report.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/1294885c333c692bbdb5d033a9d23934703d8d77">Export WeKan start dates to Jira</a>. Thanks to xet7.</summary>

With Dates selected in Jira API export, WeKan sends each card's start date
when the selected Jira issue type exposes a single writable Start date
field. The export result counts start dates it had to skip.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/2991f66f4c54cf7092c27db8bc94ddb80aceedbf">Preserve inline images in Jira Data Center write-back</a>. Thanks to xet7.</summary>

Jira Data Center write-back sends supported Markdown images and plain
alternative text to fields that use the Jira wiki renderer. Images can
reference a web URL or an attachment already on the Jira issue.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/e05a0d04616d22f7d5d98b7ce39c78b556caa8e2">Retry Notion pages deferred by the Markdown batch limit</a>. Thanks to xet7.</summary>

When earlier Notion pages leave too little room for a later page's nested
Markdown, the next sync retries that page with a fresh budget. WeKan keeps
the existing card description until the full page body becomes available.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/1bae512ac3f0086a9102b786b6efcdf0150ede88">Sync checklist and task deletions from WeKan to Planka</a>. Thanks to xet7.</summary>

With checklist write-back enabled, List Sync sends WeKan deletions to
Planka v2. It reports a conflict when the remote title, completion state or
checklist membership has changed, or when a task links to another Planka card.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/c75eedeb8bb6fb03b7a327fe5d684b8142255958">Create Planka checklists and tasks from WeKan List Sync</a>. Thanks to xet7.</summary>

With Checklists and WeKan → Planka enabled, WeKan sends new checklists and
tasks to Planka v2 and links the Planka IDs to the original WeKan records.
An unconfirmed creation is held for review to avoid creating a second copy.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/5c00556c53ca46d0ecde1b120379ccdd35d895a1">Reconcile checklists removed from Planka cards</a>. Thanks to xet7.</summary>

When a complete Planka v2 response shows that a checklist is gone, List Sync
removes its unchanged WeKan mirror and mirrored items. Lists with local edits
or independently added items are preserved. Previously mirrored checklists
gain deletion tracking the next time they are seen in Planka.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/8d3f8b4a1e22dcc9a91724d9ec361836c9ab0564">Reconcile tasks removed from Planka checklists</a>. Thanks to xet7.</summary>

When a complete Planka v2 response shows that a task is gone from an existing
list, List Sync removes its unchanged WeKan counterpart. Local edits and
independently added items are preserved.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/761a0fd2f389f2a59970ca565fc4038ee4a69c6f">Sync checklist edits back to Planka</a>. Thanks to xet7.</summary>

With Checklists and WeKan → Planka enabled, List Sync sends checklist and
task renames and completion changes to existing Planka task lists. A
conflicting edit in Planka is preserved and reported.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/afec9a196e78b347133e85ea2431908bb4fb434e">Mirror Planka checklists into synchronized cards</a>. Thanks to xet7.</summary>

With Checklists selected, List Sync brings in Planka task lists and task
completion states. Renames and completion changes retain their identity and
preserve independent local edits.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/40c82a69902a0984c0b8281e82174ce46f0e948b">Sync deletions of comments sent to Planka</a>. Thanks to xet7.</summary>

With Planka comment write-back enabled, deleting a previously sent WeKan
comment also deletes the matching Planka comment if its text is unchanged.
An independent Planka edit is preserved and reported as a conflict.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/f605964731e1a5a13d5e1f2ff222b2726c3e5f3a">Sync edits to comments previously sent to Planka</a>. Thanks to xet7.</summary>

WeKan sends edits to comments with a recorded Planka baseline. If the remote
text has changed independently, Sync reports the conflict and preserves both
versions.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/6fe7ac7dbc72bf2e79dba10bc0a4f0d7837e3eef">Send new WeKan comments to Planka from List Sync</a>. Thanks to xet7.</summary>

With Comments and WeKan → Planka enabled, new top-level comments are sent
to matching Planka cards. WeKan keeps the original comment and reports
unconfirmed deliveries for review.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/3efa96385b665b663d2988d8821f3d47f16db9a8">Mirror Planka comments into synchronized cards</a>. Thanks to xet7.</summary>

With Comments selected, List Sync brings in Planka comments and follows edits
and deletions. An incomplete comment fetch leaves existing comments in place.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/47bd72e96e98c92c2d791d912d49162f21901a7e">Map members before importing Trello ZIP boards</a>. Thanks to xet7.</summary>

Review the archive's people and select existing WeKan users before creating
the boards. Card and comment references follow the mapping, and board access
is granted separately in WeKan.

</details>

**API imports**

<details>
<summary><a href="https://github.com/wekan/wekan/commit/fb53ff2b00421259dd452284d053e72aec0224a0">Recover missing blocks in Notion Markdown</a>. Thanks to xet7.</summary>

Notion API import and List Sync fetch listed missing blocks and insert the
recovered Markdown in place. Inaccessible blocks still leave the body
incomplete.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/ccafdd22225dd8a033b42ecf51d2fb648f7f60e4">Import Notion page bodies into card descriptions</a>. Thanks to xet7.</summary>

With Description selected, Notion API imports append available page Markdown to
the card description. The import report shows incomplete bodies, permission
failures and bodies skipped because of request or size limits.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/7971846285c7fc68309efd90af7db041319f0df6">Import and sync Notion data sources</a>. Thanks to xet7.</summary>

Look up a data source shared with your Notion connection. Import its rows as
cards with status lists, descriptions, labels and dates. List Sync uses the
Notion page ID to keep card titles and descriptions current.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/32d70ed167da45a9c45cbacab142ae05153b7314">Import a Taiga project directly from its API</a>. Thanks to xet7.</summary>

Select a Taiga project to import its user stories, tasks, issues and epics.
Tasks attached to imported stories keep their parent relationship.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/61d8ecebe946eda3d84c6cbd1c6020ca135800fe">Import and sync Taiga card comments</a>. Thanks to xet7.</summary>

Taiga API imports bring in visible comments with their authors and dates. Enable
Comments in List Sync to mirror edits and deletions as well.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/83dbb65113cefc59a6b38386ae6587c09f0d3843">Copy Taiga card attachments through the API</a>. Thanks to xet7.</summary>

Taiga API import copies attachments to the cards. Select Attachments in List
Sync to copy new files from Taiga and keep the downloaded copies on the WeKan
cards.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/144e927d582ea0a363cc5bdc4dd0d7c7ea12bf24">Import embedded attachments from Taiga project dumps</a>. Thanks to xet7.</summary>

With Attachments selected, files embedded in the project dump are copied to
their cards. WeKan applies the attachment upload limit and reports files it
skipped.

</details>

**List Sync**

<details>
<summary><a href="https://github.com/wekan/wekan/commit/d9302baefb1970da38a7746b05971053224db2a9">Import and sync Notion relations</a>. Thanks to xet7.</summary>

With Dependencies selected, relations between pages in the same data source
become related-card links. Sync preserves existing links when Notion omits a
relation field.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/3601445fdc3612a3ee349a0de9fa987c8b6b28bd">Sync Notion completion checkboxes</a>. Thanks to xet7.</summary>

Select Due complete to mirror a Notion Done, Complete or Completed checkbox.
Unchecking the box clears the completion mark on the card.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/8ba3c8b2c00486fc0817211782afef65b9c90ee4">Continue Notion Markdown sync across runs</a>. Thanks to xet7.</summary>

When Notion List Sync reaches its Markdown request or size budget, the next run
continues with the remaining pages. The full page list still drives card
reconciliation.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/d25057f95bc28d335ce3da33186dfdaa0233d230">Sync Notion page bodies into card descriptions</a>. Thanks to xet7.</summary>

With Description selected, Notion List Sync combines the Description property
and page Markdown. If the body is unavailable or incomplete, Sync preserves the
card's previous description.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/bd4cd7a8e2abd9ac8b9357fcc26d589d8d645021">Sync Notion labels</a>. Thanks to xet7.</summary>

Select Labels to mirror Notion multi-select values on cards. WeKan keeps labels
added directly on a card when a Notion label is removed.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/ebf1ae41d5400cc98e19152beab044dd8b900878">Sync Notion start and due dates</a>. Thanks to xet7.</summary>

Select Start date and Due date in Notion List Sync to mirror date ranges and
individual dates. Clearing a selected date in Notion also clears it on the card.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/34595d0f509460a84b5b9a1ae8f26a73bc7bc0bd">Mirror Taiga attachment updates and deletions</a>. Thanks to xet7.</summary>

With Attachments enabled, a changed Taiga file replaces its previous synced copy
after a successful download. WeKan soft-deletes synced copies of removed Taiga
files and keeps files added directly on the card.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/4777a989f5d214ee5111748d52189b5916db54dc">Sync a Taiga project into a WeKan list</a>. Thanks to xet7.</summary>

Look up a project from its Taiga server and sync its user stories, tasks, issues
and epics into the selected list. Sync updates titles and descriptions on
existing cards. Select Subtasks to mirror the parent links.

</details>

**Direct API exports**

<details>
<summary><a href="https://github.com/wekan/wekan/commit/80fdd546280af69c5eec32cd68a1137192f46bbf">Preserve parent relationships in direct OpenProject exports</a>. Thanks to xet7.</summary>

Select Subtasks to keep parent relationships when both cards are exported.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/4697cf7a5cde418ea0d73f4fd494e69b4bf91fda">Create dependencies in direct OpenProject exports</a>. Thanks to xet7.</summary>

Select Dependencies to create supported blocking, duplicate and related links
between exported cards.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/6ca7f6768479668283681b83fba1e8408a7695f6">Create Jira issues from selected WeKan cards</a>. Thanks to xet7.</summary>

The scoped export method sends titles and optional descriptions to Jira Cloud
and Data Center. It reports confirmed creations if a batch stops.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/e2c78f34d775213204f482f7d3f272428aa8548a">Choose a Jira project and issue type from the export menu</a>. Thanks to xet7.</summary>

Search for Jira projects, select a project and one of its available issue types,
and export the selected WeKan cards. The results list the Jira issues created.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/6400b6a6ba3789135b8fbf0b8dc6fcb6c53d05fd">Include selected due dates in direct Jira exports</a>. Thanks to xet7.</summary>

Select Dates to send each card’s due date. If Jira hides the field for the
selected project and issue type, the export reports how many dates it skipped.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/9093261ec046f70047e8e0460bcc50547618731c">Include selected card labels in direct Jira exports</a>. Thanks to xet7.</summary>

Select Labels to export the names of the labels on each card. WeKan counts
labels it skipped when Jira hides the field or a name is incompatible.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/3ded7736cac6021ac4acf52a074e9504e01d0a11">Export card dependencies as Jira issue links</a>. Thanks to xet7.</summary>

Select Dependencies to create supported blocking, duplicate, and related links
after the selected issues are created. The result reports skipped links and any
link failure separately from the issues created.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/f4dca7fa8bca86c450b462fc6936d4825d8e6900">Export selected child cards as Jira subtasks</a>. Thanks to xet7.</summary>

Select Subtasks and choose a Jira subtask type. WeKan first creates the selected
parent issue, then creates the child under it. The result counts secondary
parent links, deeper levels and parents outside the export that were skipped.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/ada3f88d649c6b05e1a35c9e21c97f51fc206f19">Share Jira and OpenProject service definitions across API import and export</a>. Thanks to xet7.</summary>

Direct export uses the provider catalog for credentials, supported export
fields, and the methods that list targets and create issues.

</details>

This release fixes the following bugs:

<details>
<summary><a href="https://github.com/wekan/wekan/commit/304d49c6545a189361231b46f767e16238ce2d1a">Keep full attachment names and identify email and CAD extensions</a>. Thanks to SylcoDev and xet7.</summary>

WeKan recognizes Thunderbird email, STEP and DXF from file contents.
Attachment names keep their full sanitized length, and simply opening
an existing attachment no longer rewrites its name. Attachments with
the same display name keep distinct storage paths and download separately.

[Issue #6984](https://github.com/wekan/wekan/issues/6984).

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/71636df9cd2b650acfe9c6ead408cbd4a8b254cc">Preserve Jira Cloud paragraph line breaks</a>. Thanks to xet7.</summary>

Jira Cloud paragraph text keeps explicit line breaks when imported
into WeKan and written back to Jira.

<a href="https://github.com/wekan/wekan/commit/0e2c4d491e864498ab091578af65c43bff1986c3">Consecutive line breaks</a> also stay in the same paragraph.

<a href="https://github.com/wekan/wekan/commit/5bb27abe7e9cb84aa07b7caa7f8e8e75d95b767c">Table cells</a> also keep their line breaks.

<a href="https://github.com/wekan/wekan/commit/9c9ccca61b7df9e49151ef808515a009b97a13ac">Headings</a> also retain explicit line breaks.

<a href="https://github.com/wekan/wekan/commit/0134f3031f22d0107d8de21f0b8067b6e9e45899">Leading and trailing line breaks</a> survive in paragraphs and list items.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/aa9c9dc8caf7696d66dc75b2dfc83a7b5c3a629f">Keep Jira Cloud paragraph markers literal</a>. Thanks to xet7.</summary>

Jira Cloud paragraph text starting with a list marker or containing a
line of dashes stays visible as text in WeKan.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/9f3ea4e1314f54829daf3513dad5f173eca0dff3">Preserve literal Jira Cloud punctuation</a>. Thanks to xet7.</summary>

Unmarked Jira Cloud text keeps characters such as asterisks and
backticks visible in imported descriptions and comments.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/8a1c65f79fc8a9e025fdb8ec9543636ae3776a2e">Keep Jira Cloud formatting across split text</a>. Thanks to xet7.</summary>

WeKan preserves formatting when Jira Cloud splits a word or phrase
into adjacent text spans with the same marks.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/c031b819deed05b3a1152844d87f6c4fc822a4af">Preserve expandable sections inside Jira Cloud tables</a>. Thanks to xet7.</summary>

Expandable sections in imported Jira Cloud table cells open and close on
the card. API export and List Sync preserve the section title, paragraphs
and headings, and neighboring paragraphs.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/d0784119479eed4d75540272a884d76d403afb43">Preserve Jira Cloud expandable sections</a>. Thanks to xet7.</summary>

Top-level sections open and close on imported cards. API export and
List Sync preserve their title and supported content.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/6ecc6191aa65eefd7246a423368081c58734dabf">Preserve Jira Cloud emoji</a>. Thanks to xet7.</summary>

Jira Cloud emoji appear on imported cards with their Unicode text or
short name. API export and List Sync preserve their emoji service IDs.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/50121bdbcd6531b0afbbeb66cbc95c152b802434">Preserve Jira Cloud mentions</a>. Thanks to xet7.</summary>

Imported mentions show their Jira display labels on WeKan cards.
Jira Cloud API export and List Sync write-back retain their original
account IDs or collections.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/e3250ff16d9b882a1a2aaabd314cd016d63f7fb0">Preserve inline Jira Cloud statuses</a>. Thanks to xet7.</summary>

Inline status labels appear on imported cards. Jira Cloud API export
and List Sync write-back preserve their labels, colors and identifiers.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/a17d39c67fffbaaa5efbd969ad20216eb2d311cc">Preserve inline Jira Cloud dates</a>. Thanks to xet7.</summary>

Inline dates appear on imported cards, and Jira Cloud API export and
List Sync write-back preserve their original UTC timestamps.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/ff79beec5229cebe5d65f6c0c73eeed1b7244386">Preserve Jira Cloud smart links</a>. Thanks to xet7.</summary>

URL-only smart links appear as clickable links on imported cards.
List Sync retains their original Jira node type when the link is kept.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/b658199017afcd9cedec9266ed9f11755d6c548f">Keep literal backslashes in Jira Data Center descriptions</a>. Thanks to xet7.</summary>

Jira API export and List Sync preserve backslashes in Windows paths
and other description text.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/ab68a6587454b9db34bf6685916a892e5cf7daac">Keep Jira Data Center inline code emphasis</a>. Thanks to xet7.</summary>

List Sync writes bold or italic inline code back to Jira Data Center
with the emphasis around the monospace snippet.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/4264c841d0561ad65bafc1f677f1669c4c9fe884">Preserve formatted Jira link captions</a>. Thanks to xet7.</summary>

Jira wiki link captions keep text effects such as bold and underline
on import and when List Sync writes back a description.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/419f84dd0b2d5aa7a6d1a68ac4f387bde983c962">Preserve single-character Jira wiki formatting</a>. Thanks to xet7.</summary>

Jira Data Center descriptions keep bold, strikethrough and underline on
single letters or digits when WeKan imports them or writes edits back.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/cdb7d678e7974663a81e6bf237851245794ef5d8">Preserve archived Jira versions during List Sync</a>. Thanks to xet7.</summary>

Adding a Jira version from a card preserves an attached archived version
even if Jira omits it from the available choices.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/4d727c5bc3b17e4c4fc4c639a95f77daf6d7b489">Keep unrelated Jira field markers local</a>. Thanks to xet7.</summary>

Changing a component or version marker no longer sends other local-only
markers already on the card to Jira.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/e3b9bbf91d5ffca5877ef2ce89b45cc96a5b029b">Keep Jira field markers out of label write-back</a>. Thanks to xet7.</summary>

Jira List Sync keeps new priority, version and component markers on the
WeKan card instead of adding them to Jira's ordinary labels.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/3f5bdc839b406d40911856e47972a2480f8bf81b">Avoid duplicate Jira labels for mapped fields</a>. Thanks to xet7.</summary>

Jira API export sends a matched priority, component, or version in its
corresponding field only. Unmatched markers still use normal label export.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/6c05df084e439b4bb0ff718671170cbc4977958b">Keep description highlights in Jira Cloud API export</a>. Thanks to xet7.</summary>

Direct Jira Cloud export preserves supported hexadecimal background
colors in descriptions as Atlassian Document Format marks.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/fee91e9db5f1d702292ae96692aabf1a96d47d4b">Keep Jira Data Center color around formatted text</a>. Thanks to xet7.</summary>

Jira Data Center receives a single color macro when a colored span
contains bold or other supported inline formatting.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/713addf4a620c522dcca095802fa2621223d92a0">Preserve description text color in Jira API export</a>. Thanks to xet7.</summary>

Direct Jira API export keeps supported inline text colors in descriptions.
The export sanitizer still removes other styles and unsupported attributes.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/30092773714db5e0172776ec77277e6cd9ea7138">Keep stalled Notion bulk fetches available for retry</a>. Thanks to xet7.</summary>

When Notion returns the same next cursor during a bulk import, WeKan waits
for a retry before creating that board. Other selected sources can finish.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/2cfd89d3c871f2958199f55dfa46838beec278bc">Start a fresh Notion import fetch when the token changes</a>. Thanks to xet7.</summary>

Changing the token starts at the first page even when an unfinished fetch
is still in memory for the same data source.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/907f81bc52732cd144a6e10bdf3b82030af04312">List Planka stopwatch and label write-back in Sync Settings</a>. Thanks to xet7.</summary>

Planka's write-back control now lists spent time and label assignments among
the fields WeKan can update.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/d65bbe7ca346cbcc8313b4b9d78d9d9e58a40ef2">Honor the importer attribution choice for Trello ZIP files</a>. Thanks to xet7.</summary>

With Make them all me selected, Trello ZIP imports attribute source people to
the importing account without registering their usernames as account aliases.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/77012fa68b96d5b1d98966bc77af461776a0e51a">Search pasted usernames when mapping import members</a>. Thanks to xet7.</summary>

Pasting a username into the member picker now updates the search results.
[The member picker looks up matching users and applies the selection to the
source member that opened it](https://github.com/wekan/wekan/commit/b5c6dec9c5085f7c7c468c1a272e42f69149f099).

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/d768b03a1c0890dd836fbe7a6a9feb22ae48d046">Keep imported Trello board members inactive</a>. Thanks to xet7.</summary>

Trello member references remain available on imported cards and comments.
The imported people appear as inactive board members until a WeKan
administrator grants access.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/1a1e3add866fbed054467f2b01af643b1a32d804">Record the actual size of streamed attachments</a>. Thanks to xet7.</summary>

Downloads return the complete file even when an import's metadata declares a
different attachment size from the bytes written to storage.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/1ad0f6b1ecfaa822a731ddbed601430446fa049a">Match Trello ZIP attachments by ID before filename</a>. Thanks to xet7.</summary>

Trello ZIP imports attach the right bytes to each card when files share a name
and the ZIP lists them in a different order from the card metadata.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/1bc748bfb607f39bf1a0bf5b2afcd1c169f5c551">Open the board after importing a single-board Trello ZIP</a>. Thanks to xet7.</summary>

A Trello ZIP containing one board opens the imported board or shows its import
report. ZIPs that import multiple boards open All Boards.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/b79f2c78b0882c59456db4fe80ec27079b4c529e">Keep cards in distinct same-named Deck stacks</a>. Thanks to xet7.</summary>

Nextcloud Deck imports keep each card in its original stack when multiple stacks
have the same title.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/ef6a57e8b6bde6b8de0f87ed1813dc90b113cb9c">Preserve card modification dates in Trello exports</a>. Thanks to xet7.</summary>

Trello JSON and ZIP exports include the card's last modification date when dates
are selected.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/5d778fd794eabc1bb256d05da2045db22daefd08">Group and document Notion API imports</a>. Thanks to xet7.</summary>

The import catalog lists the Notion API alongside the Notion file import, with
both methods described in the external tools guide.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/45e7e90643ab5317ea2d80e5c1ab7f77bc479518">Return Forbidden for denied exports</a>. Thanks to xet7.</summary>

When a board member tries to export fields restricted to board administrators,
WeKan returns HTTP 403 and keeps the restricted values out of the response.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/c6cd93f684fe14f98399324dfde119deac7b9ad2">Fix CSV and TSV files in multi-board exports</a>. Thanks to xet7.</summary>

Exporting all or selected boards as comma-separated CSV, semicolon-separated
CSV, or TSV writes a file for each exportable board and respects the selected
columns.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/c412d82185f6e81ffc285d83775575629f486a07">Allow file and pasted imports with empty API credentials</a>. Thanks to xet7.</summary>

Importing a file or pasted export can open the member mapping step even when the
import page also offers an API fetch form. Fetching from the API still requires
its credentials.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/38d6ba562fe9a33730ae87f66dfb88a6394e5927">Use the same checkbox style throughout WeKan</a>. Thanks to xet7.</summary>

Legal Pages, board settings, filters, and other forms share the same checkbox
square and tick. The controls retain their keyboard and save behavior.

</details>

# v13.38 2026-12-02 WeKan ® release

**In short:** **Jira**, **OpenProject**, **Redmine**, **Asana**, **ClickUp**
and **Linear** imports and List Sync carry more planning details, comments,
files and dependencies. **REST** supports board-wide card sync and threaded
comments, and hides deleted lists and cards. **History** shows archive and
restore statuses, **Docker** checks application and database readiness, and
**LDAP** supports ordered fallback servers. **Workload** uses each
assignee’s remaining effort. **Auto-archive** keeps recently active subtasks.

**Dependency security**

- [Update ExcelJS minimatch to 11.0.10, ws to 8.23.1 and terser to 5.51.4](https://github.com/wekan/wekan/commit/7b2989584a50b7cc0e6b36dbf9e22ca7a6dc9e4d). Thanks to xet7.

**Board settings**

- [Place the auto-archive days input below its label](https://github.com/wekan/wekan/commit/3fc5f251869c47cd66d62a23dd65d44f969ee569). Thanks to xet7.

This release adds the following new features:

**OpenProject List Sync**

<details>
<summary><a href="https://github.com/wekan/wekan/commit/ea3eca25d68190675a2ad64c7244a649d97eaa65">Refresh hierarchy dropdown choices</a>. Thanks to xet7.</summary>

With Custom Fields selected, board administrators can refresh available
OpenProject hierarchy choices and metadata in matching board dropdowns.
WeKan keeps local option IDs and display labels. Matching card fields
follow explicit OpenProject selections and clears. Missing or unmatched
choices leave the card value in place.
[Selection sync](https://github.com/wekan/wekan/commit/080fdf9ad7cc7c27a75dbb300d97cdd5f90666a4).
Preview shows cards that will receive or clear those selections.
[Preview hierarchy selections](https://github.com/wekan/wekan/commit/a4a43e5e9401c9cd4c805653a8478d760fcf12f3).
Preview also counts dropdowns whose choices or metadata will change, even
when no card will change.
[Preview dropdown changes](https://github.com/wekan/wekan/commit/9943248ed40c159bef79645d9c10fe7acd595e12).
The coverage report identifies hierarchy selections and clears as supported.
[Hierarchy coverage](https://github.com/wekan/wekan/commit/1e9d0d2a10c82bbb300d0ab5fb6fcd229d01976d).
When OpenProject denies access to choice metadata, Sync still resolves
options already on the board by their OpenProject reference.
[Regression test](https://github.com/wekan/wekan/commit/8b4a219d9e45cff5d323c7a532ea3795fa8a2772).

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/b1e73d57111b45f9a957a837db5870513de0e391">Identify unmapped custom fields in Sync coverage</a>. Thanks to xet7.</summary>

The coverage report identifies field values, linked choices and field
comments as custom fields and omits their contents from diagnostics.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/92900310fc3c3aef035ba1a39bbea3de0a59f3fb">Sync unassigned project sprints and versions</a>. Thanks to xet7.</summary>

With Sprint or Releases selected on an unfiltered OpenProject list,
Sync creates missing Scrum records from the project's planning catalogs,
including records with no work package assignments.

</details>

**Jira List Sync**

<details>
<summary><a href="https://github.com/wekan/wekan/commit/484ba36a1bd984232a97a3caee02848f39fd2ab9">Preserve links with parentheses in Jira Data Center</a>. Thanks to xet7.</summary>

List Sync preserves URLs with parentheses when converting Markdown to Jira
wiki markup and when reading the saved description back into WeKan.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/196766836ffa2aa1c8ecf78d3738ab09897d967b">Write back Jira Cloud list items that begin with code</a>. Thanks to xet7.</summary>

Preserve a fenced code block at the start of a Markdown list item when
converting to Jira Cloud ADF and when revising an existing Jira list.
Empty list items and items that contain only a nested list also survive
the conversion.
[Empty and nested-only list items](https://github.com/wekan/wekan/commit/17a7e9f50ba604d33e968c50e27dbcee294a1960).
When a Jira Cloud list item starts with an empty paragraph, keep its code
block inside the list item in WeKan.
[Code blocks after empty paragraphs](https://github.com/wekan/wekan/commit/00df37be5d5ca60be9164b48d912868eeea5e4d4).
Ordered lists can start at zero in Jira Cloud import and write-back.
[Zero-based ordered lists](https://github.com/wekan/wekan/commit/8e5cca1b07b436101dcff3dddbd56f92dd807453).
Keep nested lists with a custom start number separate from the preceding
paragraph and preserve every item when the numbering crosses nine digits.
[Ordered list numbering boundaries](https://github.com/wekan/wekan/commit/6ce2d3890406813e6307636513eaa6e80ac86b16).
Keep adjacent lists separate, including nested lists with independent
numbering.
[Adjacent Jira Cloud lists](https://github.com/wekan/wekan/commit/1d7ed914e1f899d766ef968a6dfa55748371dacf).
Empty paragraphs between Jira Cloud lists also preserve the list boundaries.
[Lists separated by empty paragraphs](https://github.com/wekan/wekan/commit/2c32e8d02d5d077975b230e5c7f595793ad495fd).

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/6e0aeca6e659caba7acab8bcf1a13b39b17d3742">Sync unassigned Jira Scrum board sprints</a>. Thanks to xet7.</summary>

With Sprint selected on an unfiltered Jira list, Sync creates planned
WeKan sprints from future and active Jira Scrum board sprints, including
sprints with no issue assignments.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/c8788cda457ce7ac69fd381234933232bbdbf96d">Sync unassigned Jira project releases into Scrum</a>. Thanks to xet7.</summary>

With Releases selected on an unfiltered Jira list, Sync creates missing
Scrum releases from the project version catalog, even if the list has no
matching issues.

</details>

**Workload**

<details>
<summary><a href="https://github.com/wekan/wekan/commit/c89dee349b7ae348037d4546bc49f53cd62370df">Restore assignee effort from board backups</a>. Thanks to xet7.</summary>

Native board imports retain effort settings and restore estimated and
remaining hours for mapped card assignees.

</details>

**Admin Panel Problems**

<details>
<summary><a href="https://github.com/wekan/wekan/commit/5b15b4210dee46daee1a6274ebe2cb16bc3f9343">Enlarge Admin Panel report link targets</a>. Thanks to xet7.</summary>

Give the data health CSV, backup runs CSV and backup settings links
a 24 × 24 CSS pixel minimum target to meet WCAG 2.2 criterion 2.5.8.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/ca40854013ed8d1f47ca86c99b5552c8c4ee7640">Group Data Health detail CSV downloads</a>. Thanks to xet7.</summary>

The Data Health section groups live detail CSVs under Details (CSV) and
keeps the last scan's counts available as a separate download.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/992f1a0f1e4e85c183d88d3b73011a313ff6abda">Cover remaining Data Health findings in detail CSVs</a>. Thanks to xet7.</summary>

Data Health detail CSVs also include records assigned to the wrong board,
items whose checklist is missing, and accounts that share an address.
The account CSV contains user IDs only.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/34b82299bd9d435f5fc87d0f048bb180d8ac5e95">Export Data Health board structure findings to CSV</a>. Thanks to xet7.</summary>

Data Health offers a CSV of orphaned lists and swimlanes, invalid list
bindings, nonfinite sort values and cards missing their archived flag.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/3fee8422420cdb9e1408f92b60ca52b1bad7f0af">Export Data Health custom field findings to CSV</a>. Thanks to xet7.</summary>

Data Health offers a CSV of custom fields with missing board references
and cards using fields outside their board, with IDs and no field values.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/b17f250f6d6afefd0c1a7747543cd28c18c25bfa">Export Data Health board membership findings to CSV</a>. Thanks to xet7.</summary>

Data Health offers a CSV of duplicate board memberships and memberships
that reference missing users, with active and administrator entry counts.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/6a96278e7344b393f112062843113f708d0d176e">Export Data Health card placement findings to CSV</a>. Thanks to xet7.</summary>

Data Health offers a CSV of cards on missing boards, lists or swimlanes
and cards placed in another board's list or swimlane.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/023600218244cd5f4126a1f26166b644eb69e9d1">Export broken Data Health references to CSV</a>. Thanks to xet7.</summary>

Data Health offers a links CSV for missing parent cards, broken card and
board links, and checklist items attached to the wrong card.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/675cdc3062f77349fe605c701f61d17f861511ca">Export Data Health records with missing cards to CSV</a>. Thanks to xet7.</summary>

Data Health offers a CSV of checklist, comment, text note and non-deleted
attachment records that point to missing cards, with record IDs.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/e7cba172d02988f54139b32b6c1e14e464afb105">Export current CPU, memory and disk usage to CSV</a>. Thanks to xet7.</summary>

CPU, memory and disk reports offer current usage snapshots as CSV
alongside the event exports.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/2da4158615a2434b48cc7fbf6ef7a1d8657d4e74">Export the Admin Panel compliance checklist to CSV</a>. Thanks to xet7.</summary>

The Compliance pane offers a CSV with the current check results and the
settings section associated with each check.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/9bf3d886162cc5b3e2878a647c11700cf1273b9d">Export Data Health findings as CSV</a>. Thanks to xet7.</summary>

Download the current boards without an active administrator and the
cards that share a number on their board. The scan counts are available
in the Data health summary export.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/e8d6ccb8c7e6c8ca7dc6302dbdf334fa8b8f4d79">Export per-account API report rows as CSV</a>. Thanks to xet7.</summary>

Download the API table's accounts, endpoints, call counts, observation
periods and addresses. The endpoint totals remain a separate export.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/7c248c3bb7b4aad96a2d2a9412e346dc752a571f">Export Security Report counts as CSV</a>. Thanks to xet7.</summary>

The Summary export groups security findings by kind, category and
severity, without usernames, addresses or event details.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/a495edf31986f73e0aa0095b33f35fa078515cef">Download performance CSVs from one page</a>. Thanks to xet7.</summary>

Performance links to the Speed event breakdown and the live
Instrumentation CSV.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/7d4f2be0753342abfb6b42adf1ff01e5a769da3c">Export event breakdowns from seven problem reports</a>. Thanks to xet7.</summary>

CPU, RAM, disk, database, integrity, test and mail CSVs include counts
and observation periods grouped by event kind, category and severity.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/4768f38574d46891dd5559153737fd1389dcde65">Group Speed CSV events by kind and category</a>. Thanks to xet7.</summary>

Download counts and observation periods for each kind, category and
severity, with legacy SlowBleed events counted as SlowRequest.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/4f8d3276294831fe80598a5de0dd361a90fa1b3d">Export API usage totals by endpoint</a>. Thanks to xet7.</summary>

Download call counts and observation periods by route pattern from the
API report.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/3f54b7ae4b8b9f0670a77005300771a2a3eba479">Export Backup run history as CSV</a>. Thanks to xet7.</summary>

Download run times, scope, storage type, status, size and duration.
Interrupted runs use the status shown in the panel.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/010e1d89073f9fa491c59927a0a5fc3028952a15">Export sign-in refusal counts as CSV</a>. Thanks to xet7.</summary>

Download counts and observation periods grouped by refusal reason.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/efae096390c432b18d15e158978865a8cc12f365">Export Data health check counts as CSV</a>. Thanks to xet7.</summary>

Download the latest scan time, duration and counts, including checks with
zero findings.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/9001d7316eb58dd15df8f732a4eb940381b6ab74">Export password length counts as CSV</a>. Thanks to xet7.</summary>

Download short and fixed account and login counts with their observation
periods. The file contains aggregate rows.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/94e201ea8a79d4a74f2577e87ac871ad1e364491">Export Offices address totals as CSV</a>. Thanks to xet7.</summary>

Download observed addresses, locations, login counts and observation
times without listing account names.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/a1c8ee3faa65d2bc77c7b0521c595400eb9e0027">Export file status audit counts as CSV</a>. Thanks to xet7.</summary>

Download the latest check's state, coverage and finding counts from the
Files, Filesystem integrity and Recovery panes.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/c74f4f1ed2aec935fcfddecab137637ff3549d14">Export Instrumentation metrics as CSV</a>. Thanks to xet7.</summary>

Download the current process's connection counters and timing summaries
for Meteor methods and publications.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/b3fde5c6a4be9c1d13775588245349eb858b43d6">Export Impersonation and Webhooks as CSV</a>. Thanks to xet7.</summary>

Download impersonation event metadata and webhook settings, keeping
emergency access notes, destination URLs and credentials out of the files.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/7d0520c163bca88c2a79970eb6991bfa435d0b80">Export Cards, Files and Rules reports as CSV</a>. Thanks to xet7.</summary>

Download card placement and membership, attachment metadata, and rule
trigger and action IDs from the respective reports.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/cf71248e78bbdfd751fdd5bb5d77ace8f1da1fc1">Export Broken Cards as CSV</a>. Thanks to xet7.</summary>

Use the report's card selection and include full titles and placement
IDs across pages.

</details>

**Admin Panel Recovery**

<details>
<summary><a href="https://github.com/wekan/wekan/commit/b2ccffd8013dd100dede82829c9f0e17025c3532">Export legacy rule email recovery summaries to CSV</a>. Thanks to xet7.</summary>

The legacy rule email report offers a CSV with command, board and card
IDs, the reason it needs review and whether it can be rebound.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/ced0d6f4e061367c5f6ccaf91b0f9d1bbbf8a3e2">Export List Sync rule email attempts to CSV</a>. Thanks to xet7.</summary>

The rule email recovery report offers a CSV with sending attempt IDs,
statuses and timestamps.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/51328310eed6917043a2eb69f305f3fac74b5722">Export stuck List Sync recovery summaries to CSV</a>. Thanks to xet7.</summary>

The stuck List Sync report offers a CSV with operation progress, the
reason it stopped, and whether it can be replayed.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/6d285445a8910046ff05faa70a572671b73259bb">Export interrupted import recovery summaries to CSV</a>. Thanks to xet7.</summary>

The interrupted imports report offers a CSV with import stages, dates,
board object counts and Scrum recovery progress.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/a1a6f506b062942c149a1d9ff61f8ebf86bd6ed1">Export email delivery recovery summaries to CSV</a>. Thanks to xet7.</summary>

The email delivery recovery report offers a recipient-level CSV with
queue counts, retry status and timestamps, including paused empty queues.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/66fb03a6f8e3507258bc6ef4a97391f13a1e2b8b">Export activity notification recovery summaries to CSV</a>. Thanks to xet7.</summary>

The activity notification report offers a CSV of recovery status, dates
and record IDs. Email contents and recipient details stay out of the export.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/129d1a9ae0098a7fb53af5eb5130ae1b00884919">Export recovery events as CSV</a>. Thanks to xet7.</summary>

Download event types, timestamps, sources and completion or deletion
flags from the Recovery table.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/b38178fad9cb6944db06014e76ab407cbb722361">Export Sync run diagnostics as CSV</a>. Thanks to xet7.</summary>

Download retained run statuses, timestamps and counters, including the
number of cards whose OpenProject time entries changed.

</details>

**OpenProject import**

<details>
<summary><a href="https://github.com/wekan/wekan/commit/9c4201fbd601387ed315e85224972d1624eb0253">Round-trip custom-field comments</a>. Thanks to xet7.</summary>

OpenProject field comments import as editable companion fields. JSON
export pairs each comment with its custom field, even when field numbers
change.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/f0254b69cde444f1247625026a4e5a6a8ee69925">Keep plain-text custom fields typed on export</a>. Thanks to xet7.</summary>

OpenProject JSON export keeps the String schema type of imported
plain-text fields. Reference codes such as 0042 keep their leading zeros.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/4bb9e3e30d2bfa9fad1b2eebef4f6de38709d04e">Keep date-only custom fields as calendar days</a>. Thanks to xet7.</summary>

OpenProject JSON export keeps imported Date fields as calendar days and
DateTime fields as timestamps. The date-only picker keeps the selected day
across time zones.
[Picker change](https://github.com/wekan/wekan/commit/ca1d39d126a5b1b481c9d4064b39471e1b4a5dba).

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/bc78cfb8c53973e2801059810be8291e02a2ca0a">Keep numeric and boolean field types on export</a>. Thanks to xet7.</summary>

OpenProject JSON retains the declared Integer, Float and Boolean types
of imported fields, including floats with whole-number values and false
checkbox values.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/c4882e511653e0b3c4235114956e0a8c38ae7c5d">Preserve URL custom fields</a>. Thanks to xet7.</summary>

OpenProject URL fields import as editable text in WeKan and retain their
Link schema type and URL when exported back to OpenProject JSON.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/6e4953b91d6b7b825b4cc64fdc000f6cc64cb76c">Round-trip long-text fields as Markdown</a>. Thanks to xet7.</summary>

OpenProject long-text fields retain editable multiline Markdown in WeKan.
JSON export writes the current text as a Formattable value.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/e942637a19f7b8960f591210502e4051c2fe3267">Preserve group and placeholder-user choices</a>. Thanks to xet7.</summary>

OpenProject user custom fields retain group and placeholder-user
references. Exports omit these references when anonymizing or when People
is turned off for OpenProject export.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/53c268a30cc06364d2036a27a781967c5fb3dc1a">Keep choices with the same label distinct</a>. Thanks to xet7.</summary>

Choices with matching labels and different source references keep their
own selections through import and JSON export. The export schema identifies
user and version choices. User field types remain when People is off or
anonymization removes the source references.
[People-off export change](https://github.com/wekan/wekan/commit/03eb27ab7525eb3e578020171e2006fc27601c0f).
[Choice schema change](https://github.com/wekan/wekan/commit/7d9f0fae0b573b92c3dd51fd0ee9510ff4791cab).
Imports into an existing list match available choices by their references.
[Scoped import change](https://github.com/wekan/wekan/commit/f009caf77dc79b5fbde2019362bca148b948726e).
Scoped imports report when the destination board lacks a selected option.
[Import warning change](https://github.com/wekan/wekan/commit/88d1d169281530a93e8bb37d3c69e169c618dd62).
Cross-board moves, copies and linked fields also match OpenProject
references when the boards have separate field definitions.
[Cross-board change](https://github.com/wekan/wekan/commit/d427516c8ca0e6ab3b8d5e110219a91e3eb11efe). The card picker now
numbers matching labels so each choice can be selected individually.
[Picker change](https://github.com/wekan/wekan/commit/2610642bda236aa870d1036a17816b44a13e6299).

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/ad218c29b788d6c38801870717fb37e4a90bd298">Preserve hierarchy and weighted-list choices</a>. Thanks to xet7.</summary>

Selected hierarchy and weighted-list items import as dropdown choices.
OpenProject JSON export keeps their display labels and source references.
API board import adds available hierarchy choices to the dropdown even
when no imported card selected them. Whole-board JSON export carries
these choices so they are available after re-import.
Boards with zero cards also retain their hierarchy dropdown definitions.
Board administrators can import these dropdown definitions into an existing
board, including from a file with no cards. Re-imports append new choices
to board-local hierarchy dropdowns and preserve existing selections.
Matching choices refresh their source metadata while keeping their WeKan IDs
and display labels. Re-imports clear a saved weight when OpenProject
explicitly marks the choice as unweighted.
[Weight clearing change](https://github.com/wekan/wekan/commit/b61aa2a9a02a43346e108e26027e6e5932f94f5a).
[Catalog metadata refresh](https://github.com/wekan/wekan/commit/0e7900cfe5e18b8ceccc3ac1748b1f90018c7e64).
[Catalog re-import change](https://github.com/wekan/wekan/commit/636cb2450965dcdec32701ef7fd9677597810d9d).
[Scoped catalog import](https://github.com/wekan/wekan/commit/ca62a5bce570b9bb3e1619fafa534c804617586d).
[Empty board change](https://github.com/wekan/wekan/commit/c6fcba33a2e0e0c780f833373f052111135c5d16).
Card dropdowns place child choices directly below their parent and indent
them to show the hierarchy.
[Hierarchy picker change](https://github.com/wekan/wekan/commit/f91d591d3539a65ffcc3ef1b0df9b3bae74d744c).
[Choice catalog export](https://github.com/wekan/wekan/commit/1e46db79e924a4794cb8b6a5b8c350d323a0eadb).
[Available choices change](https://github.com/wekan/wekan/commit/671237b36d10f934d10d2317afdf698e1d16a152).
Imports recover missing choice titles from hierarchy item metadata, or
show the item number if the label is unavailable.
[Untitled choice change](https://github.com/wekan/wekan/commit/06e642d04b47fc67cfbe66f7df847a2a91c8bc2a).
[Choice title recovery](https://github.com/wekan/wekan/commit/03f2342c5457c2e8ffcb598c61e951a35861c109).
Selected hierarchy items retain their parent references, original labels,
and short codes.
[Label and short-code change](https://github.com/wekan/wekan/commit/7bf0e8ab00b3421b943957e26025d4a7a4ccf645).
[Parent reference change](https://github.com/wekan/wekan/commit/99db892cd4e5964a5c4af42d4c94d2dbb54a4027).
API import reads the exact decimal weights of selected weighted-list items
when available. JSON export preserves them for re-import. When metadata
is unavailable, import keeps the choices and reports a warning.
[Weight warning change](https://github.com/wekan/wekan/commit/16018ea13e62c16ef55146531d8c0beee200efed).
[Weight metadata change](https://github.com/wekan/wekan/commit/5264ee0a7235b251e8b481b0ba24bc13b855d6a6).
The export schema identifies hierarchy-item choices, including multi-select
fields.
[Schema change](https://github.com/wekan/wekan/commit/f9d95f1760286aa5fa903ad155c70b61fa7d78da).

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/59e8b89c16a52f1a48bde6220224865f99e0c803">Keep single-choice linked custom fields selectable</a>. Thanks to xet7.</summary>

Single-user, version and list-option links import as dropdown choices.
OpenProject JSON export preserves their source references when available.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/aef47a4a13f2f9062fc3a826eff53eb27e1698db">Keep source references for linked custom-field choices</a>. Thanks to xet7.</summary>

OpenProject JSON round trips retain source references for selected users,
versions and custom options when the choice identifies a single record.
People-free OpenProject exports and anonymized exports omit user references.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/6b302ad53ddef8ec872f28871ee811b825733fc7">Preserve choices in linked custom fields</a>. Thanks to xet7.</summary>

OpenProject imports retain the individual names in multi-value linked
fields, such as users and versions, as selectable choices. Board JSON
export keeps commas inside choice names.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/f4cb20f04fe999cf6d3e851f16631fbed9857639">Keep same-named custom fields distinct</a>. Thanks to xet7.</summary>

OpenProject import adds source field IDs to conflicting names so the
fields retain their own values and types.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/62ea0759bb4573728ae4872db841907a9bc66563">Resolve custom fields by work package schema</a>. Thanks to xet7.</summary>

OpenProject import uses the schema linked to each work package for its
custom field names and types. When a linked schema is unavailable, the
import keeps the field ID as its name.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/40d4c2b1352455e7d5eb276670352a46f562dff5">Include project planning catalogs in all-fields imports</a>. Thanks to xet7.</summary>

OpenProject API imports with no explicit field selection include project
sprints and versions. The import report identifies unavailable catalogs
while preserving work package data and any planning records already read.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/71742c2412791d72dddad85c94850a72aa31c393">Import unassigned project sprints and versions</a>. Thanks to xet7.</summary>

With Scrum selected, OpenProject API import also reads the project's
planning catalogs. Full-board OpenProject JSON keeps those sprints and
versions through reimport, including records with no work package assignments.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/79b141ca4e71888e5e85f45c19f523798b85ee17">Restore structured journal comments from board backups</a>. Thanks to xet7.</summary>

Native board imports retain structured OpenProject journal comments and
their activity detail boundaries. Jira and OpenProject outbound delivery
state stays scoped to the original board.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/8dc1f7dc59d2798d12419b40aa9e60ae7f0ec587">Round-trip observed version names</a>. Thanks to xet7.</summary>

Keep observed version names as card labels on import and return them in
the OpenProject JSON observedInVersions links.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/e4fc619254442011e70eb48abd0a9606040f371e">Read embedded target version details</a>. Thanks to xet7.</summary>

Import and List Sync use version details embedded on a work package. The
Sync source report recognizes targetVersions and identifies the legacy
version link as a fallback when both fields are present.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/4e4a884d8544bf83be3031b2f7cf60f938258b0f">Preserve multiple target versions</a>. Thanks to xet7.</summary>

Import and List Sync carry every target version as a card release, and
OpenProject JSON export carries the assignments back. Older single-version
work packages still import.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/cd88d297c2f7d5f2ed705afce829cc21846b0a35">Preserve OpenProject journal details through List Sync</a>. Thanks to xet7.</summary>

List Sync retains the boundaries of public journal changes so they export
as separate OpenProject activity details.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/2f3daa07c9816cf11838585197fc38b3481b4522">Preserve OpenProject journal details in JSON exports</a>. Thanks to xet7.</summary>

New imports retain journal detail boundaries so JSON export can restore
separate activity details. Changes to the note that remove that structure
are exported as ordinary comment text.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/162aa3c2458ca294327204cdb90ed34ffd580e44">Import public OpenProject journal details on cards</a>. Thanks to xet7.</summary>

Public journal change descriptions appear as labelled card notes. They
retain the source date and can accompany the original comment.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/ca808a9bdd4445b9dac551403236bc141cdd51a8">Report unavailable project time entries</a>. Thanks to xet7.</summary>

Request time entries in ID order and report when the project entries
cannot be read. The work packages and their reported totals still import.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/939be2a06cf5f745c346d00746b4946d21bce0c7">Report time entry import losses</a>. Thanks to xet7.</summary>

Report skipped running entries and unsupported durations. Keep hours
from an entry with an invalid calendar date and report the missing date.

</details>

**List Sync**

<details>
<summary><a href="https://github.com/wekan/wekan/commit/708c7a2dac0d2ef5eb16465d1d167d493b195bf5">Share API service availability across import and List Sync</a>. Thanks to xet7.</summary>

The API import form and List Sync project picker read the same service
registry. Services marked as Sync-only are available for project lookup.
The format index lists the ClickUp, Linear, Redmine and Todoist API imports
with links to their setup instructions.
[API import format index](https://github.com/wekan/wekan/commit/8fb86f5f7dac4d6348eeb71a85e4560110ad7edf).

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/abfc5569741dc776fac21cc98cc2bc5fbaca0cf8">Share List Sync field capabilities between settings and storage</a>. Thanks to xet7.</summary>

The field picker, save method and schema use the same list of supported
fields. Settings retain only the fields supported by the selected service.

</details>

**Import tests**

<details>
<summary><a href="https://github.com/wekan/wekan/commit/30693070e6b0a84e3e821983580826331d440b0a">Verify the global import setting for Scrum</a>. Thanks to xet7.</summary>

Test that disabling imports prevents Scrum previews and imports into
an existing board and leaves its sprints and releases untouched.

</details>

**File imports**

<details>
<summary><a href="https://github.com/wekan/wekan/commit/0f7f912eebc4372ccb5369653626376e69265d4f">Import Markdown Kanban files from scoped menus</a>. Thanks to xet7.</summary>

Open Import from a board, swimlane, list or card and choose a `.md` file.
The import uses the selected fields and preserves Markdown checklist items.
[Obsidian Kanban files](https://github.com/wekan/wekan/commit/8a08a9a4494f7c8ba8ed1e3cd5acdda48e908be8) use the Obsidian parser when their frontmatter identifies a Kanban board.
The same menus import [Org mode and todo.txt files](https://github.com/wekan/wekan/commit/352cfa11483bc48ce8e02187edbc70ff3de46579).
[OPML and Leo outlines](https://github.com/wekan/wekan/commit/cbc04f8391201bb0322185b2fd554916bc907995) can also be imported through those menus.
[Taiga JSON imports](https://github.com/wekan/wekan/commit/7ee16e5265a5354e159028fea1c158030ddf96cd) use the same menus and retain parent relationships between imported cards.
The file picker also accepts [Asana and Zenkit JSON](https://github.com/wekan/wekan/commit/58dc07fb827f415c94107e0af3177e0142a7e7c2) for the chosen destination.
[CSV and TSV imports](https://github.com/wekan/wekan/commit/7fa021e33dd91280c9aca84f213cd3460e150933) recognize standard and translated column headers automatically.
[Taskwarrior JSON arrays](https://github.com/wekan/wekan/commit/39191b8c277326d9d604491ddda35262dd8a09b0) can be imported with task dependencies that point to other tasks in the file.
[GitLab issue JSON](https://github.com/wekan/wekan/commit/c363b05a81672d79dc9bc7e687cec0084376af6d) from one project can be imported from the board, swimlane, list or card menu. Links between issues in the file become card dependencies.
[GitHub, Gitea and Forgejo issue JSON](https://github.com/wekan/wekan/commit/871a8fae292c82681b2e9d8fb56c3b302cf9a3ac) can also be imported into these destinations. Pull requests are skipped.
[Excel workbooks](https://github.com/wekan/wekan/commit/d5ab750650ffcbc11e8ba7944ea5665feca1bd7d) with WeKan card columns can be imported from the same menus. Parent cards are matched within each worksheet.
[External JSON formats](https://github.com/wekan/wekan/commit/54dea725d63921c79232b7a9ecdc8545bd58eae9) now use a shared catalog for file recognition and export availability in these menus.
[Scoped file imports and exports](https://github.com/wekan/wekan/commit/2693b918b5ef701392220d412cbedeb8707e0bee) now share their format definitions. WeKan-generated GitLab exports reimport without adding a source issue number to the card description.
[List Sync](https://github.com/wekan/wekan/commit/7ec28a7b39296edad3d7e724b1c2533cf9c5ef31) uses the same provider definitions for project lookup and write-back availability in the settings and on the server.
[Import projects from Jira, OpenProject and Asana](https://github.com/wekan/wekan/commit/559f8e5582d322f23d80afa42e66241ab51ae93b) directly into an existing board from the board, swimlane, list or card menu.
[Redmine, Linear and ClickUp](https://github.com/wekan/wekan/commit/d09a3593226f7afb10c55674b20ae03b82af7838) now offer direct API import in the same menus.
[Microsoft To Do, Google Tasks, Google Keep and Todoist](https://github.com/wekan/wekan/commit/24c64e34d3c1297b8c56b34224d2aed438659400) now offer direct API import in these menus. Microsoft To Do reminders and Google Tasks and Todoist parent relationships are kept.
[Planka, KanbanFlow and Basecamp](https://github.com/wekan/wekan/commit/c3116c4ce9d7e3ab2886ce7b58ee20766e1de53d) now offer direct API import in these menus.
[OneNote and Teams](https://github.com/wekan/wekan/commit/16eb6fd21f0146d0c06df4883f8150b24241f002) now offer direct API import in these menus. OneNote subpages retain their parent cards and Teams messages become comments.
[Scoped imports keep supported card recurrence intervals](https://github.com/wekan/wekan/commit/9ed559221642caf682eb8ccb1cddbeaa1bdff050) when Dates is selected. The new schedule starts at import time.
[Scoped Taiga and WeKan imports](https://github.com/wekan/wekan/commit/bd1b864996e52a7bf59ac96d35e0c1eb044659be) keep the card’s blocked state and reason.

</details>

**File exports**

[Scoped OpenProject export method](https://github.com/wekan/wekan/commit/69e26769ab99c7765167ffa16369cd36ed906b08) creates work packages from selected WeKan cards and reports confirmed creations if a batch stops.
[OpenProject API in the export menu](https://github.com/wekan/wekan/commit/faaacdc1538ef6f52b08988296e7c292a27a7ddc) lets you choose a project and see which work packages were created.
[Direct OpenProject export](https://github.com/wekan/wekan/commit/bc56d73487f95b7a638c069e617b43b1e956af10) includes the start and due dates when Dates is selected.

<details>
<summary><a href="https://github.com/wekan/wekan/commit/869b89495c5bdd5a0f6c71046f36b988027f2ac4">Export a card, list, or swimlane as CSV or TSV</a>. Thanks to xet7.</summary>

The export menu offers comma CSV, semicolon CSV and TSV for these scopes.
The download keeps the selected columns and rejects invalid scope parameters.
[Combined export scopes](https://github.com/wekan/wekan/commit/6ac28fabc5b37b132d83b2eab75a164060140901) require cards to match every supplied list, swimlane and card filter.
Card, list and swimlane menus can also stream [scoped Markdown downloads](https://github.com/wekan/wekan/commit/03bbe5445e35a3996c5ca05f7199a957b5b581d8).
Those menus also offer [scoped OPML and Org mode outlines](https://github.com/wekan/wekan/commit/181cbc7465a523b2fa2c21928d3b41c8e86c1c35), with unrelated list headings omitted.
The same scope applies to [Leo, Obsidian Kanban and todo.txt downloads](https://github.com/wekan/wekan/commit/ebe726de5feb395680d2e148c0ebe7207a9e0ce7).
[Taskwarrior, Todoist, MeisterTask, Linear, TickTick, ClickUp, Pivotal Tracker, Redmine, Quire and Notion](https://github.com/wekan/wekan/commit/2b27199ea854f692808ab821206415dd89daf843) also support these scopes.
[Planner, monday.com, Businessmap, Teamwork, Microsoft Lists and Azure DevOps Boards](https://github.com/wekan/wekan/commit/70111a0445027441cc908f0a4f56ad7aa62c24ce) also support these scopes.
[Wrike workbooks, mbox mail and Evernote notes](https://github.com/wekan/wekan/commit/1e310860332c65023b1ca87ad88dbd9bc2a4b5aa) can also be downloaded for these scopes.
[Asana, GitHub, GitLab, Gitea and Forgejo JSON files](https://github.com/wekan/wekan/commit/5648d0edf8df03f006f4b4a7e24732adc81c1532) use the same scopes. Asana parent references are included when the parent is also exported.
[Scoped Zenkit downloads](https://github.com/wekan/wekan/commit/a54381ff3ebbdd3c5f67cda6fa92454da6e761d0) keep the stages and parent references of the exported cards.
[Scoped Taiga downloads](https://github.com/wekan/wekan/commit/7b3750b3da6fb35d6f40efd759703944c91b08ff) limit all four card arrays and keep the exported cards’ statuses, swimlanes and sprints.

</details>

**Export tests**

<details>
<summary><a href="https://github.com/wekan/wekan/commit/bdaeb3feecc888b18e99f58986e0beac05645078">Verify scoped exports and dependency directions</a>. Thanks to xet7.</summary>

Check export scope through pagination and the direction of Jira and
OpenProject dependencies. Browser tests also check the Excel filename
from the server and custom field columns in the streaming workbook.
[Excel browser tests](https://github.com/wekan/wekan/commit/fe7072413d63b68faf3b5fc552982254b4759ca7).

</details>

**OpenProject import and Sync**

<details>
<summary><a href="https://github.com/wekan/wekan/commit/70a42b6bdf221e5d0c03ee69e7271aff53733d0f">Write back OpenProject work package priorities</a>. Thanks to xet7.</summary>

An editable priority field on an unfiltered list writes a priority
allowed by the work package's edit form. Sync can send priority and
status in one versioned update. OpenProject JSON export uses the
current priority field when it also has an older priority label.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/aa7434ceb551a5181549e6747c5c41bb78f29986">Write back OpenProject work package status</a>. Thanks to xet7.</summary>

On an unfiltered list with write-back enabled, an editable status field
can send a transition allowed by the work package's edit form. Sync uses
the current work package version and confirms the destination status.
If the edit form rules out the requested transition, Sync reports it
and sends other valid edits to the work package.
[Independent writes](https://github.com/wekan/wekan/commit/1c93eb1fc81b9e4892d70213f2be6826cbf9feec).

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/ba4d2210dd3a299f489746b3191349d80486e240">Resolve OpenProject planning links that contain only a title</a>. Thanks to xet7.</summary>

When an embedded version or sprint has a unique matching title, assign the
card to that record and keep its planning metadata.
List Sync also matches unique titles in the available project catalog or
embedded records. Ambiguous matches leave existing assignments in place.
[List Sync title matching](https://github.com/wekan/wekan/commit/fc438993aa4d88dc4f9b7e2f42889fcf1375feef).
Filtered lists look up named sprint and version assignments when needed,
and import only the matching records.
[Filtered list planning lookup](https://github.com/wekan/wekan/commit/7e52d5eb3242c951786115a13c07b5a2b62b6860).
A unique match embedded on the work package takes precedence over same-name
records in the project catalog.
[Embedded planning matches](https://github.com/wekan/wekan/commit/2568d5692c6c3a204f9a24c04842f14fcfb55403).
Filtered Sync uses an embedded match directly and fetches a catalog only
when a named assignment still needs it.
[Skip redundant catalog requests](https://github.com/wekan/wekan/commit/13f250804170170b84d1d6d34678bf0c19c01fce).
List Sync reuses a local planning record by name only when both sides
have a unique match. Separate source IDs retain separate assignments.
[Unique planning record matches](https://github.com/wekan/wekan/commit/58c188628bfdeea1c7f654b6ee88b3ae014a2929).
[Planning Sync documentation](https://github.com/wekan/wekan/commit/047ac5d2d5f7342ef01b8da817752d0664d853ff).
Verify the resource type of sprint and version links before using their IDs.
An unrelated link leaves the card's existing assignment in place during Sync.
[Planning link validation](https://github.com/wekan/wekan/commit/5d4535a7602a75545c5d6d1bfa957b199b7ffddf).
The Sync preview distinguishes resolved sprint and release links, explicit
clears and links that could not be matched.
[Planning coverage](https://github.com/wekan/wekan/commit/07d8635bbba310732eb09a4d61272f1c76d73665).

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/809294f7c36e55eb0ac3caa21232b8144b3b6ded">Preserve single OpenProject categories through JSON</a>. Thanks to xet7.</summary>

Import a single category using the same card label as List Sync.
Export a single category in both link formats. Multiple categories use
the collection link.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/9832f833ba0c1c78c526e4cd8064c9bdfa98a7cd">Preserve OpenProject work package status on cards</a>. Thanks to xet7.</summary>

Keep the source status as a text field through import, List Sync
and JSON export. Sync keeps cards in their WeKan list, and JSON
preserves the source status and list name independently.
Older exports with a plain-text status also populate the card field.
[Legacy status and JSON round trip](https://github.com/wekan/wekan/commit/4cbcdf67a9416459eb9a043b91a380ea1a287d7f).

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/1be0f407d7972a7d3f21b5bb4b17d7f83f7c5af3">Preserve OpenProject work package types on cards</a>. Thanks to xet7.</summary>

Keep the work package type as a text field through import, List Sync
and JSON export. Sync reflects a type change on an existing card.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/ead814881e2019a0f3b0ada27376218c19df9452">Report OpenProject linked text accurately in Sync preview</a>. Thanks to xet7.</summary>

Distinguish links that provide a title, omit it or explicitly clear it.
The report shows paths and counts without exposing the source values.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/01716b1344ef9c672c335bacb2dcc8107ccb872a">Preserve OpenProject workspace names on cards</a>. Thanks to xet7.</summary>

Keep each work package's workspace name through import, List Sync
and JSON export. The export records the WeKan board title separately
so it survives re-import even when cards belong to different workspaces.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/b99093224b6aaf74eecb4238f70d0bc917d3f589">Preserve OpenProject phase definition names</a>. Thanks to xet7.</summary>

Keep the phase definition name in a text field through import, List Sync
and JSON export. Sync retains it when the source omits the title and
clears it when the source explicitly removes the link.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/2450fc5da7859a385e34302c9553438f0095d75f">Repair List Sync regression tests</a>. Thanks to xet7.</summary>

Run the response validation tests against the current modules and check
the source picker against the shared capability catalog. The OpenProject
dependency test uses the board ID returned by import to verify and clean up
its own data.
[OpenProject browser test](https://github.com/wekan/wekan/commit/eb9572ce1b064c835b04b09272c5c6bd8685251e).
The capability and import tests also cover the current field selections and
preserve the OpenProject source creation time.
[OpenProject round trip](https://github.com/wekan/wekan/commit/92a03876e050ee12e79638ebe35b96cf757e13a8).
[API import registry tests](https://github.com/wekan/wekan/commit/80033c02d2dd31fc236cd3b50d694fea4b077e34).
[Import and capability tests](https://github.com/wekan/wekan/commit/d7db2c942207c96546fbf4dc7edf10257baca2e8).

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/974e6869bbd17f8862aad2b60b157c8492e102d6">Preserve OpenProject work package budget names</a>. Thanks to xet7.</summary>

Keep the budget name through import, List Sync and JSON export. Sync retains
the name when the source omits it and clears it when the budget is removed.
[Browser coverage for import and custom-field export](https://github.com/wekan/wekan/commit/2c7fa630adbf9e5e18d657392572057676ef4715).

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/46b24cca99811bbdafc9a8a530e64209609f3162">Preserve OpenProject work package phase names</a>. Thanks to xet7.</summary>

Keep the project phase name as a card label through import, List Sync
and JSON export. Sync retains it when the phase link is unavailable.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/d79f4458378c346b2929fbdde32e0fedea0c961f">Preserve OpenProject work package priorities through List Sync</a>. Thanks to xet7.</summary>

With Labels selected, mirror the work package's priority as a card label.
Include an unambiguous priority in OpenProject JSON exports.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/719c959af6c4cfe2f66510e0245fd56be7f5a247">Mirror legacy OpenProject single categories in List Sync</a>. Thanks to xet7.</summary>

With Labels selected, mirror category assignments from older
OpenProject responses. Remove the mirrored assignment on an explicit
clear and keep it when category information is omitted.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/cbb5d03728968e293cea08be9b8e780876679f82">Preserve multiple OpenProject categories through import and Sync</a>. Thanks to xet7.</summary>

Keep the work package's categories as card labels through import,
List Sync and JSON export. Sync applies category changes independently
from OpenProject labels and observed versions.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/adb7f042d8473ea4b6b8d567f2f03f0b4fed0aab">Preserve OpenProject work package labels in import and Sync</a>. Thanks to xet7.</summary>

Keep OpenProject labels and observed versions through import, List Sync
and JSON export. Sync clears only the supplied collection when the other
one is missing and preserves manually added WeKan labels.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/cde317c5255d75c0e01f4c667d05debd08e90b3e">Preserve OpenProject project attribute availability</a>. Thanks to xet7.</summary>

Keep the source flag that indicates whether project attributes are
available, through import, List Sync and JSON export.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/dd3ab552b6b7aefa003d847ea1506214fa45a17d">Reconcile equivalent OpenProject scheduled duration formats</a>. Thanks to xet7.</summary>

Compare equivalent whole-day durations during write-back and refresh.
Keep the source representation without reporting a formatting conflict.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/34d4eef59a64559c8974936bdb42ab22f753ce9e">Continue OpenProject writes when progress is read-only</a>. Thanks to xet7.</summary>

Send other selected edits when the work package schema marks progress
read-only and keep the pending percentage edit in WeKan.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/d7a4c8b66e9fe49300e41e5e01572fcd67a9ea53">Write OpenProject progress when the schema allows edits</a>. Thanks to xet7.</summary>

With write-back enabled, send whole percentages from the mapped
Progress field when OpenProject reports the work package field writable.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/b826b3b5ed1eab81d7e524943413fe1db2049e2b">Write OpenProject scheduled duration through List Sync</a>. Thanks to xet7.</summary>

With write-back enabled, send whole-day scheduled durations from the
mapped field for dated work packages that support duration edits.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/05ed215a5edcc63a780e95b9d5e6a81b5c6d2142">Write OpenProject non-working-day scheduling through List Sync</a>. Thanks to xet7.</summary>

With write-back enabled, send edits to the mapped non-working-day
checkbox using the work package's current version.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/f9fbb8ef7be6623efbcd06a247a351f342fc0e38">Preserve OpenProject source creation timestamps</a>. Thanks to xet7.</summary>

Keep the original creation timestamp and its precision in a text field
through import, List Sync and JSON export.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/9a3481bf441b00a838d047f518067dea01f6aad9">Preserve OpenProject work package display identifiers</a>. Thanks to xet7.</summary>

Keep the displayed identifier in a text field through import, List Sync
and JSON export. Sync continues to match work packages by their numeric IDs.

</details>

**Jira import and Sync**

<details>
<summary><a href="https://github.com/wekan/wekan/commit/e84a76a2b7041cb9c54d6a9319e5ec24836ea2c0">Keep mixed-format Jira Cloud link labels together</a>. Thanks to xet7.</summary>

Preserve one link and its title when the label combines plain text
with formatting such as bold or inline code.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/3cff9dec86339a2ae453b5e40d160f980891f722">Preserve literal brackets in Jira Data Center Markdown sync</a>. Thanks to xet7.</summary>

Keep brackets used as plain text in descriptions and comments. Escape
them in wiki markup so bracketed text stays literal.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/1bcd3f3bc251f0cd324fba3a84bf150ddf8a527d">Preserve Jira Cloud link titles in Markdown sync</a>. Thanks to xet7.</summary>

Keep link titles in Jira Cloud descriptions and comments when converting
between Atlassian Document Format and Markdown.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/58b715fb7d22e84ff4fe42c913468ad76403e8dd">Continue Jira write-back past unsupported estimate edits</a>. Thanks to xet7.</summary>

Report an unsupported estimate edit while sending other selected changes
and keeping the local estimate available for correction.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/eeb54f750b349d386b223cb7561471fbb6d7f4fb">Check Jira time estimate conflicts per field</a>. Thanks to xet7.</summary>

Compare the selected time estimates by their numeric values before
writing. Changes to other time-tracking totals no longer block a write.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/785983d8c0a6084772d8945b814b9629ceb7528c">Write Jira original and remaining time estimates from List Sync</a>. Thanks to xet7.</summary>

With write-back enabled, send edits from selected numeric time estimate
fields to Jira Time Tracking in whole minutes.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/972f7c44c383c23e8f939d24261438ec960dd897">Keep Jira snapshot rows in card-scoped imports</a>. Thanks to xet7.</summary>

Map a snapshot row for the card's source list to its placement list
when importing below an existing card on a differently named list.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/faf52889f880b060ca437b6965895a3b6411480b">Preserve Jira sprint estimate snapshots in scoped imports</a>. Thanks to xet7.</summary>

With Scrum and Custom fields selected, map the snapshot estimate field
to the numeric field on the destination board and keep historical totals.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/bca81a252b3e8ad7cb1c6a3736b3bc2f597121e1">Round-trip saved Jira sprint snapshot rows in JSON</a>. Thanks to xet7.</summary>

With Scrum selected, preserve saved start and close snapshots for Jira
sprints. Include the mapped custom field when exporting snapshots based
on it. Mark snapshots partial when the export excludes their cards or lists.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/522b2bb9011f55510748b1223f649c6b6489dafa">Preserve past sprint links in Jira JSON round trips</a>. Thanks to xet7.</summary>

With Scrum selected, Jira JSON exports keep historical card-to-sprint
links. WeKan restores the links when reimporting the file.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/036bcf0eae7ca9c28d6168e8531bc9f56256d42a">Link Jira cards to recovered past sprint snapshots</a>. Thanks to xet7.</summary>

Keep a historical sprint reference on cards whose membership at start
or close is recovered from the Jira changelog.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/7bf5ec42ff8132802b5b2958cae38d0f8a70c012">Respect Jira issue creation times in sprint snapshots</a>. Thanks to xet7.</summary>

Exclude issues created after the start or close of a sprint from the
corresponding historical snapshot.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/450dfad1ca8d8bf4794bc2a55e40b53b469e39d5">Read legacy Jira sprint estimates by field name</a>. Thanks to xet7.</summary>

When a legacy changelog omits the field ID, match its estimate changes
to a unique numeric custom field in the source schema.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/e3cfad03ee594c57243599057648d3cab2eeb892">Restore historical Jira sprint estimates by field ID</a>. Thanks to xet7.</summary>

Reconstruct the mapped estimate at a sprint's start and close when
the Jira changelog identifies the numeric custom field that changed.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/dfcf9bb73063044a3da2d8c1a4e782d352cb7f51">Use Jira workflow statuses for historical sprint completion</a>. Thanks to xet7.</summary>

Look up the category of a historical status by ID so an issue reopened
after sprint closure can still count as completed in the close snapshot.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/bcd9333f86e5762d3ceed8106ba3d1e0aef274b6">Reconstruct sprint history in Scrum-only Jira imports</a>. Thanks to xet7.</summary>

Use eligible Sprint and Status changes when Scrum is selected without
Comments, including issues moved out of a sprint before it closed.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/ccefb1ae53b638522a123f2063c838e198b260e9">Keep closed Jira sprints without lifecycle dates</a>. Thanks to xet7.</summary>

Preserve the sprint's state, goal and card references when Jira omits
the dates needed to reconstruct its snapshots. Report the missing
snapshots in the import report.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/d5558d79f2bd96f2ef2d466b53668674e9cba327">Preserve dated closed Jira sprints with unavailable history</a>. Thanks to xet7.</summary>

Keep the sprint, its goal and lifecycle dates in Jira project imports
and board JSON exports. Mark reconstructed snapshots as partial and
report when imported issues establish neither commitment nor close.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/cbf732c59349cebd1c3f2523db0927a1cd57a54c">Map Jira component people during scoped import</a>. Thanks to xet7.</summary>

With Labels and People selected, map Jira component leads and assignees
to active members of the destination board. Keep the destination's
metadata when an imported card reuses an existing label.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/1c69e0d3ffcb3133f7c5b4961f4759a06bcf8e82">Map Jira component people during board import</a>. Thanks to xet7.</summary>

With Labels and People selected, the board import can map Jira component
leads and default assignees to selected WeKan users. Jira JSON exports
retain display names and omit local user IDs.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/bf045706cde882214ab4a8b5da7ff0827470244d">Preserve Jira component lead and assignee display names</a>. Thanks to xet7.</summary>

Keep the source display names for a component's lead, default assignee
and effective assignee in imported board labels and JSON exports.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/741eb7c2ecb15d26db4cccd8bf80251fe9b981d2">Preserve formatted blocks in Jira Data Center quotes</a>. Thanks to xet7.</summary>

Write headings, horizontal rules and basic tables inside quoted Jira
descriptions and comments as wiki markup.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/cad48cf65ce386fe4f6930bf48068254ed5fb599">Confirm interrupted Cloud comment sends</a>. Thanks to xet7.</summary>

Use Jira Cloud comment properties to confirm a write when the original
response was lost, and keep the original WeKan comment as the local copy.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/6fdeeab50838ada3e2f1b8486da4de669ad6f8d0">Send new unrestricted comments to Jira</a>. Thanks to xet7.</summary>

With Comments and write-back selected, send new top-level comments to
unrestricted Jira Software and Business issues. Keep confirmed comments on
their original cards and report unconfirmed sends without repeating them.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/49b9431b70f53a8659e14b3189e1af19e78d9fec">Keep Jira Data Center forced line breaks</a>. Thanks to xet7.</summary>

Explicit Markdown line breaks round-trip as forced wiki line breaks
when writing Jira descriptions and comments back.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/8a9d1e8466d8e445f8d312d3ec0b275a471321c3">Preserve Jira Data Center literal blocks</a>. Thanks to xet7.</summary>

WeKan renders plain Jira wiki noformat blocks as literal text and
preserves the macro, indentation and blank lines on write-back.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/cd58155219c4611a3f63e75cb84071de4ae635a5">Keep inline citations in Jira Data Center text</a>. Thanks to xet7.</summary>

WeKan displays inline Jira wiki citations and preserves them when
writing descriptions and comments back to Data Center.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/9d32594f155046922079150dd9cad2c46eb21565">Keep inline underlines in Jira text</a>. Thanks to xet7.</summary>

Jira Cloud underline marks and Data Center wiki underlines become
inline underlines in WeKan and survive supported description and
comment write-back.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/a43e538835b4d5e59653a6af7fa8fe1aa7b0d15d">Keep superscripts and subscripts</a>. Thanks to xet7.</summary>

Preserve Jira Cloud's superscript and subscript marks when reading and
writing descriptions. Data Center write-back supports simple indices in
wiki markup too.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/25041e520301a1c3baee827c3586619691cd4d44">Keep paragraphs and code in Cloud list items</a>. Thanks to xet7.</summary>

Jira Cloud descriptions retain continuation paragraphs and fenced code in
the same list item when converted to Markdown and written back as ADF.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/941401c252f335119110974b345dd6f27d5cbec8">Keep lists and code blocks inside Data Center quotes</a>. Thanks to xet7.</summary>

Read and write lists and fenced code inside quoted descriptions. The
write-back comparison still rejects formatting it cannot preserve.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/ce98b29a01163b76d3defa1b9d0069c8c99fd37e">Show Jira voter identities on synced cards</a>. Thanks to xet7.</summary>

An optional field maps Jira voters to active board members and shows them
under Voting. WeKan card votes stay independent.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/5dd7f965e1c4b108010a44a26d259ef5006b7f04">Mirror Jira vote counts through List Sync</a>. Thanks to xet7.</summary>

Select Jira votes in List Sync to mirror the issue's count into the board's
numeric Jira votes field. An explicit zero is mirrored, and the card's own
vote remains independent.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/843d2b8738deab15092ee6e5cf91d99d4efd5561">Preserve Jira voters in imports and exports</a>. Thanks to xet7.</summary>

Import voter identities as a closed card vote when people are included and
Jira grants access. Keep the original vote count and export public voter
identities with the people selection.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/aa7f53f8e52fc4e920c15a071af9a2929f1b8ee0">Import Jira issue watchers and remote links from the API</a>. Thanks to xet7.</summary>

Project imports fetch watchers with People selected and append remote links
to card descriptions with Description selected. Jira permissions determine
which details are available.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/478efbf327d09d4bd7f2214bbaebb0786f96758c">Preserve links in Jira wiki table cells</a>. Thanks to xet7.</summary>

Keep link labels and destinations together when reading and writing
Data Center tables.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/11b2826e0e23e5feb3f3281f0b042322786bec5c">Preserve basic tables in Jira descriptions</a>. Thanks to xet7.</summary>

Sync tables with a header row and one paragraph per cell. Keep the source
description if its table layout or formatting cannot be written back.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/e61cdd326bfc0d1701f6f673b0455fb1d3c1b924">Preserve horizontal rules in Jira descriptions</a>. Thanks to xet7.</summary>

Read Jira Cloud rules as Markdown and write Markdown rules back to Jira
Cloud or Data Center.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/b2466b993c84c6425efe599ece5d5ee9aa6f7698">Preserve block quotations in Jira descriptions</a>. Thanks to xet7.</summary>

Read block quotations from Jira Cloud and write supported Markdown
quotations to Jira Cloud or Data Center.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/a0239f1c491ca990998ca8dbf6f0e6d0038055e3">Preserve nested lists in Jira descriptions</a>. Thanks to xet7.</summary>

Write nested bullet and numbered lists to Jira Cloud or Data Center.
Jira Cloud import and Sync also preserve the starting list number.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/c3739f7091bcce224fa1a0e514c2c58f0d3f237c">Write supported descriptions back to Jira Data Center</a>. Thanks to xet7.</summary>

Send supported Markdown edits as Jira wiki markup. Preserve the Jira
description when its current formatting cannot be safely converted.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/8b4add855f641f6cf3ee7e7c5ac3f18de368456a">Write supported descriptions back to Jira Cloud</a>. Thanks to xet7.</summary>

Convert supported Markdown to ADF, including headings, code blocks and
common inline formatting. Report conversions that would lose formatting.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/071d26587511a6cd909f36ee445e7a37da795c5b">Preserve headings and code blocks from Jira Cloud</a>. Thanks to xet7.</summary>

Convert ADF headings and code blocks to Markdown when reading Jira
descriptions and comments.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/ce6d6cb74aaf61872d48e226264ca5314e602e47">Preserve common inline formatting from Jira Cloud</a>. Thanks to xet7.</summary>

Convert bold, italic, strikethrough, inline code and supported links to
Markdown when reading Jira descriptions and comments.

</details>

**Planka List Sync**

<details>
<summary><a href="https://github.com/wekan/wekan/commit/4493a966c342f259c34406c4c474b2a1d52c2f1c">Sync card label assignments in both directions</a>. Thanks to xet7.</summary>

With Labels and write-back enabled, local additions and removals update
matching card label assignments in Planka. Sync confirms assignments
already applied during a retry without repeating the request.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/2941ebf286890c3edf2eddb290929d6d9d09c261">Mirror card labels from Planka</a>. Thanks to xet7.</summary>

Select Labels to mirror Planka card labels. WeKan preserves locally
added labels and leaves the card unchanged when the source label
snapshot is incomplete.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/59a8a95352b6e73773e92dfe099d718dfb5e8b5f">Sync stopped stopwatch totals in both directions</a>. Thanks to xet7.</summary>

Select Spent time to sync the stopped Planka stopwatch total.
Write-back preserves a running stopwatch or a remote change.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/99245eef8e129d5685f83ea1349ddfc6061a5501">Keep due completion recoverable during Planka Sync</a>. Thanks to xet7.</summary>

Durable List Sync preserves both checked and unchecked due dates and
records changes to the completion checkbox in card History.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/1fe8df03d78cf9b2d4396f57d521d821fa62b1b4">Sync the due date completion checkbox</a>. Thanks to xet7.</summary>

Select Due complete to mirror the checkbox. WeKan can also write it back
when write-back is enabled.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/9b3736cb23866846d9d31b1a7250308ede00149c">Sync selected due dates both ways</a>. Thanks to xet7.</summary>

Synchronize the card's due timestamp, including changes and removals,
using the same instant in UTC.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/ed0d88d36c3c8bb63285e4d06d55a931d5ff3bb9">Write selected card titles and descriptions back to Planka</a>. Thanks to xet7.</summary>

Enable WeKan → Planka with Title or Description selected to send local
edits and description removals to the matching card.

</details>

**Jira List Sync**

<details>
<summary><a href="https://github.com/wekan/wekan/commit/7aeecb865650cbb717e310842ac5a2c5fa92bcb6">Write mapped Scrum estimates back to Jira</a>. Thanks to xet7.</summary>

Send local edits and clears to the configured numeric Jira field after
checking its current value. Concurrent edits appear as Sync conflicts.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/e0f0917f1243274df1ccf64ec54cae1c98d42c99">Preview Jira, OpenProject and Redmine comment changes</a>. Thanks to xet7.</summary>

Preview marks cards with comments to add, edit or remove while keeping
comment text and author names private.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/05fcb4ba49f1c9d1715d82895a311906f57161e1">Correct Jira label and comment coverage</a>. Thanks to xet7.</summary>

Sync reports distinguish selected labels and converted comments from
fields the run skipped. The report keeps label names and comment text private.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/106105876f702164762d70417a9d3a62aa91e223">Preview Jira label changes</a>. Thanks to xet7.</summary>

Preview marks cards whose Jira labels would change without showing the
label names or changing the board.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/c119a9d12fd8b2ba1c10d0a51606f62284192d40">Write label changes back to Jira</a>. Thanks to xet7.</summary>

With Labels and write-back enabled, List Sync sends additions and removals
made after the first pull. It preserves independent Jira labels and keeps
local edits pending when a retry is needed.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/299a3090a25d66af693aead3d3ae69de8291e202">Mirror Jira issue labels</a>. Thanks to xet7.</summary>

Select Labels to apply the source issue's labels to the synced card.
Removing a Jira label leaves locally applied labels in place.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/49a3f3638c532485759ac0d8758a43a4f458aa48">Keep syncing when a Jira service request is unavailable</a>. Thanks to xet7.</summary>

If the customer request API returns 404 on the first comment page, keep
the card's existing comment copies and continue with the other issues.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/2d9fda59ff712123046281ffd82dd1cf3a69cea6">Import, display, export and sync Jira issue history</a>. Thanks to xet7.</summary>

Cards can show Jira change history as read-only source records. Jira JSON
keeps the original changes, and optional List Sync refreshes complete
history snapshots.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/843a25b1b0a8234f874b35afc5013649bd4b9def">Sync edits after recovering comment delivery</a>. Thanks to xet7.</summary>

When Jira Cloud confirms a comment after a lost response, WeKan records
the recovered comment ID so later edits reach the same comment.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/fea574a4eda43543781a212ea3c29b50d7ad1ba4">Sync edits to delivered Jira comments</a>. Thanks to xet7.</summary>

With write-back enabled, List Sync updates unrestricted Software and
Business comments it sent and confirmed. When a comment changed in Jira,
Sync reports a conflict and leaves the Jira comment in place.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/831c7166b463adbd12147a457682e88c99678176">Sync edits to public Service Management replies</a>. Thanks to xet7.</summary>

With public replies enabled, List Sync can edit replies it sent and
confirmed. It checks public visibility and preserves conflicting changes
made in Jira.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/e9db455d769383901707495aabdb221533044069">Send public Service Management request comments</a>. Thanks to xet7.</summary>

With public replies explicitly enabled, new top-level WeKan comments on
eligible Jira requests are sent as public replies. Earlier comments stay
local.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/e71f48a279586b565ea8319787a5945df413dfc4">Mirror public Jira Service Management request comments</a>. Thanks to xet7.</summary>

The Comments field mirrors public replies from Jira customer requests.
If a reply becomes internal, the next successful sync removes the copy
from the WeKan card.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/23418472c82e68655f6a240e2b9d66db210b0e1c">Mirror unrestricted Jira issue comments</a>. Thanks to xet7.</summary>

The Comments field mirrors Jira Software and Business issue comments
without visibility restrictions, including edits and deletions. Comments
written on the WeKan card stay on the card.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/c9cc24565631ad63c3cdad363d713fc5b2d11589">Write selected card titles and due dates back to Jira</a>. Thanks to xet7.</summary>

Enable WeKan → Jira with Title or Due Date selected. WeKan checks current
Jira field values before sending changes, including due date removals.

</details>

**OpenProject import**

<details>
<summary><a href="https://github.com/wekan/wekan/commit/4c9b16ed4e1f1e8af4cf372f6f99a1c88a37aabd">Honor selected import fields</a>. Thanks to xet7.</summary>

The Custom Fields selection controls scheduling flags, derived dates and work
package totals. The Dates selection controls the source modification timestamp.

</details>

**OpenProject List Sync**

<details>
<summary><a href="https://github.com/wekan/wekan/commit/8b7b60f4bb11ef1ea980ba5818f1bee1866b740c">Preserve source modification timestamps</a>. Thanks to xet7.</summary>

Import and List Sync preserve the OpenProject last-updated timestamp in a
card field. JSON export with Dates selected retains the source time,
including its original offset and precision, after local card edits.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/8c788b37f36e3147ced162e889d90fea34b4edd3">Write manual scheduling changes back</a>. Thanks to xet7.</summary>

With write-back enabled, List Sync sends changes to the mapped manual
scheduling checkbox when the source still matches the previous sync.
OpenProject confirms the new value using the work package's versioned update.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/96071956d965b0236cdee8e7103322b745b1fa3c">Preserve work package scheduled duration</a>. Thanks to xet7.</summary>

Import and List Sync preserve the scheduled duration in a card text field.
OpenProject JSON export writes back the same ISO 8601 duration, including
calendar-day units.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/404c15961923cae4ae754f70c2809ed8f8f16231">Preserve work package read-only status</a>. Thanks to xet7.</summary>

Import, JSON export and List Sync preserve the OpenProject read-only status
as a checkbox. An omitted status leaves the synced checkbox unchanged.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/5dfe390e05fbdaf5e6f2b5abb57b380e66b56028">Mirror work package milestone type</a>. Thanks to xet7.</summary>

Map milestone status to the board's OpenProject milestone checkbox. Undated
milestones are checked, and regular work packages clear the checkbox.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/db091b3c18ccb53fe81f168fb488c2457efb5acd">Mirror manual scheduling and non-working day settings</a>. Thanks to xet7.</summary>

Map the two work package flags to board-visible checkboxes. Sync preserves
unchecked values and leaves a checkbox alone when OpenProject omits its flag.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/d382f4b7ef450832f55fd974cb8208f2374643ab">Send new work package comments</a>. Thanks to xet7.</summary>

With Comments and write-back selected, send new top-level card comments to
their OpenProject work packages. Keep the original local comment and report
unconfirmed deliveries without sending them again.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/4b180a37d8397ee16a36b4c3c487304478aa4feb">Mirror observed versions as labels</a>. Thanks to xet7.</summary>

Select Labels to mirror observed version names. An empty version list removes
the labels added by Sync. A missing or incomplete list leaves them intact.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/947220845ac056b6338a3e466839ae39d8a8c2a1">Apply the global export setting to time entry CSV</a>. Thanks to xet7.</summary>

Disabling export hides the CSV button and blocks CSV requests. Editors
can still browse the time entries on the card.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/ef47ced9d3b6aaa49125f6fec53cbeee7cbc2c18">Keep public journal changes as structured records</a>. Thanks to xet7.</summary>

Import and List Sync preserve OpenProject journal changes separately from
their notes. Cards display the grouped changes, and OpenProject JSON exports
write them back as distinct activity fields.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/bcd7388623a989dacb709fc0af524a2b60a420c8">Edit and sync manual time entries</a>. Thanks to xet7.</summary>

Edit a manual entry's date, hours or note in the card's time log.
OpenProject List Sync updates entries it created when the remote values
still match the last confirmed delivery.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/cbba1c8a8b0bd828976092398ff39a4d5d7bce3a">Sync time-entry removals</a>. Thanks to xet7.</summary>

When a delivered manual entry is removed in WeKan, Sync checks the original
source and saved values before removing it from OpenProject. Remote edits
produce a conflict and leave the remote entry in place.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/345f2926990325990b84e6d3d8fa71f985078d41">Send newly logged WeKan time entries</a>. Thanks to xet7.</summary>

With write-back and a time-entry activity ID set, Sync sends new manual
entries to their work packages. It reports unconfirmed deliveries and
keeps them from being sent twice.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/08b81dc57191e75edb966577452fb2572c9bbdeb">Browse older OpenProject time entries on the card</a>. Thanks to xet7.</summary>

View All opens the entries beyond the card's display limit and lets
editors browse the work package's completed entries in pages of 50.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/0d0401655fe285c0ec996aed39c386631a5b4e15">Export OpenProject card time entries to CSV</a>. Thanks to xet7.</summary>

When the card display limit is reached, editors can download completed
entries for that work package, including older entries.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/56ee1ce4a69d311525f2c327a4ee58b3e0f7ca26">Report mirrored and skipped OpenProject details</a>. Thanks to xet7.</summary>

Preview and run reports count mirrored comments and time entries and
show how many rows were skipped, including entries beyond the card
display limit.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/c5bf26c274d34a057174ab2fc03bab843544cd51">Keep OpenProject field updates recoverable</a>. Thanks to xet7.</summary>

Durable List Sync now handles work estimates, progress and story points,
preserves concurrent custom field changes and records start date edits
in card History.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/9c81e92c30eaf60902f09b7be0c9cab0c8a25e9e">Write story points back to OpenProject</a>. Thanks to xet7.</summary>

Write-back sends whole-number point edits and clears with the work
package version. Concurrent edits appear as Sync conflicts.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/66e10e5b7606f4df2cb83df1f5c1b5c2308f2d97">Sync OpenProject story points</a>. Thanks to xet7.</summary>

Select Scrum estimate and a numeric board field to mirror work package
story points from OpenProject Backlogs.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/be94604c33dfbeb404337d0812c578478ce4670f">Sync work package progress</a>. Thanks to xet7.</summary>

Mirror percentage complete into the card's numeric Progress (%) field.
An omitted value keeps the card's progress, and an explicit empty value
clears it.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/f8e717aaf951115be615733a44b39b7b6da00ed1">Write selected work estimates back to OpenProject</a>. Thanks to xet7.</summary>

Local changes to the selected estimated and remaining work hours can
update the work package with its current version. Concurrent source
edits remain available for conflict review.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/b63c9fd20845e4935b824834e9a757379b407907">Sync estimated and remaining work hours</a>. Thanks to xet7.</summary>

Map OpenProject work estimates to the numeric hour fields created by
import. Preview shows estimate changes, and simultaneous edits can be
reviewed as Sync conflicts.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/94138336d03c938c53836a938d04d86f41fc386e">Keep syncing when a work package has more than 500 time entries</a>. Thanks to xet7.</summary>

Time by day shows the 500 newest completed time entries and the total
count. A work package with more entries no longer stops the list sync.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/76ccd994213067d0bec3cc9e739bb868aa36f665">Scope time entries to synced work packages</a>. Thanks to xet7.</summary>

Time by day requests entries for the work packages selected by the list's
project, status or saved query.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/84d8b7e865979e0997e0ca83888d74dc692d7c85">Report time entry updates in Sync history</a>. Thanks to xet7.</summary>

List and Recovery reports show how many cards had updated OpenProject
time entries in each completed run.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/e8a7baf5b7d83801b7aa0e9829e9c662c828516f">Preview time entry changes</a>. Thanks to xet7.</summary>

Show when a Sync would add or change a card's visible time entries.
Preview includes field names without publishing notes or authors.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/f294f465648cde13b28bef9ee1c62d0a6071fbee">Show time rows only for the active source</a>. Thanks to xet7.</summary>

Hide cached rows when Time by day is deselected, Sync is disabled, or the
list moves to another source.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/188b6cbabf99962825a3654310c009876c119946">Mirror visible time entries on synced cards</a>. Thanks to xet7.</summary>

Select Time by day to display completed OpenProject entries in the card's
Time section. Local time entries and billing are separate.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/31e933a00fd90d37dd41923fb14859ae97e62e6c">Write selected work package dates back</a>. Thanks to xet7.</summary>

Enable write-back with Start Date or Due Date selected to send local
calendar date changes and removals. A milestone uses its milestone date.
OpenProject checks the work package version for each update.

</details>

**OpenProject List Sync**

<details>
<summary><a href="https://github.com/wekan/wekan/commit/bee9cda5a45b950d968f7adb1d48cf149acea746">Write selected titles and descriptions back</a>. Thanks to xet7.</summary>

Enable WeKan → OpenProject to send local text edits to the matched work
package. Each write checks the work package version. Concurrent edits
appear as Sync conflicts.

</details>

**Todoist List Sync**

<details>
<summary><a href="https://github.com/wekan/wekan/commit/55d18d35b22500a863841f59d280f1da17d61879">Mirror scheduled dates and deadlines</a>. Thanks to xet7.</summary>

Select Start Date and Due Date to mirror the schedule and deadline.
A floating time uses its calendar date, and an explicit UTC instant
retains its time.

</details>

**Todoist List Sync**

<details>
<summary><a href="https://github.com/wekan/wekan/commit/b6f3e79f1e9cbc39e8c0b666020985cce470575d">Mirror task hierarchy</a>. Thanks to xet7.</summary>

Select Subtasks to mirror parent links within the synced list. Todoist can
sync hierarchy and project comments on the same run.

</details>

**Asana List Sync**

<details>
<summary><a href="https://github.com/wekan/wekan/commit/b7505eba1d2fbb6a98cb1e8cbf2e2365302fbf09">Mirror task start and due dates</a>. Thanks to xet7.</summary>

Select Start Date and Due Date independently. Sync preserves UTC times
and stores date-only values at midnight UTC. A partial response leaves
existing dates in place.

</details>

**Linear List Sync**

<details>
<summary><a href="https://github.com/wekan/wekan/commit/1a935dcc79ac3087af2e5ed863e5b975189de940">Mirror issue due dates</a>. Thanks to xet7.</summary>

Select Due Date to mirror the calendar date on a synced card. A null
source date clears the card date, and a missing field preserves it.

</details>

**ClickUp List Sync**

<details>
<summary><a href="https://github.com/wekan/wekan/commit/d137abaf2f3790834fa339820de77b88d88499ab">Mirror task start and due dates</a>. Thanks to xet7.</summary>

Select Start Date and Due Date independently. List Sync keeps the UTC time
returned by ClickUp and clears a card date when ClickUp returns null.

</details>

**Trello List Sync**

<details>
<summary><a href="https://github.com/wekan/wekan/commit/a1b3e3a5464b18684c0a8b2b19ff2850ecc85bf2">Sync card start and due dates in both directions</a>. Thanks to xet7.</summary>

Select Start Date and Due Date to sync the timestamp in UTC. Enable
write-back to send local changes, including date removals, to Trello.

</details>

**Redmine List Sync**

<details>
<summary><a href="https://github.com/wekan/wekan/commit/393a726b457e7ee6eb7a70dcb7da8ce8fbd957f0">Mirror issue start and due dates</a>. Thanks to xet7.</summary>

Select Start Date and Due Date independently. An empty source value clears
the card date, and a missing field preserves it.

</details>

**OpenProject List Sync**

<details>
<summary><a href="https://github.com/wekan/wekan/commit/1d2267984fcdd851485ca2283658cedfc1a65e74">Mirror work package start dates</a>. Thanks to xet7.</summary>

Select Start Date to mirror scheduled starts on synced cards. Empty dates
clear the card's date. Omitted dates preserve it, and conflicting local
edits can be reviewed in Sync.

</details>

**Redmine List Sync**

<details>
<summary><a href="https://github.com/wekan/wekan/commit/591459ba2d998079d1718195ce1a957f6b412105">Mirror public journal comments</a>. Thanks to xet7.</summary>

Select Comments to mirror public notes and their edits by journal ID.
The synced copy is removed when its note leaves the public journal.
WeKan comments remain.

</details>

**OpenProject List Sync**

<details>
<summary><a href="https://github.com/wekan/wekan/commit/79a5cb0b13ff6f833d51a497eec75506bf71e6dc">Mirror public work package comments</a>. Thanks to xet7.</summary>

Select Comments to add public comments and update edits by activity ID.
Internal notes stay in OpenProject.

</details>

**Redmine List Sync**

<details>
<summary><a href="https://github.com/wekan/wekan/commit/c6cf3b85517251a604e9d2db040fc3712a4be0ff">Mirror issue hierarchy</a>. Thanks to xet7.</summary>

Select Subtasks to mirror parent links within the synced list.
Subtasks and Dependencies can run together. When an issue loses its
parent in Redmine, WeKan clears the parent link created by Sync.

</details>

**Linear List Sync**

<details>
<summary><a href="https://github.com/wekan/wekan/commit/a6474274e4ec7c6d3bc3b27412d71bef705bace2">Mirror issue hierarchy</a>. Thanks to xet7.</summary>

Select Subtasks to mirror Linear parent links within the synced list.
Dependencies can run alongside Subtasks. An explicit empty parent removes
the link made by Sync, and an omitted parent preserves the current link.

</details>

**ClickUp List Sync**

<details>
<summary><a href="https://github.com/wekan/wekan/commit/4e670ccb462dcc519c7c0806872c7f9d5ab64d19">Mirror task hierarchy</a>. Thanks to xet7.</summary>

Select Subtasks to mirror parent links between cards in the synced list.
Sync preserves local parents and only clears its link when ClickUp
returns an empty parent.

</details>

**Jira List Sync**

<details>
<summary><a href="https://github.com/wekan/wekan/commit/34ac954a92c6245312a7e7283d2135a278948a6b">Mirror issue hierarchy</a>. Thanks to xet7.</summary>

Select Subtasks to mirror parent links between cards in the synced list.
An explicit empty parent removes a link made by Sync. An omitted parent
preserves the current link.

</details>

**OpenProject List Sync**

<details>
<summary><a href="https://github.com/wekan/wekan/commit/9f5b8418bca2eb22a340ce8a3520d9f336f81323">Mirror work package hierarchy</a>. Thanks to xet7.</summary>

Select Subtasks to mirror parent-child links within the synced list.
Subtasks and Dependencies can both run for the same list.
An omitted parent preserves the existing link.

</details>

**Jira List Sync**

<details>
<summary><a href="https://github.com/wekan/wekan/commit/2c55a4fe161332b8d31b89c8d9698e03f5c90f46">Mirror issue links as card dependencies</a>. Thanks to xet7.</summary>

Select Dependencies to mirror issue links within the synced list.
The two ends of a Jira link become one dependency, and an incomplete
response preserves existing dependencies.

</details>

**OpenProject List Sync**

<details>
<summary><a href="https://github.com/wekan/wekan/commit/c0bfc97e76ef972c79d3263f429737e3d88f0607">Mirror work package dependencies</a>. Thanks to xet7.</summary>

Select Dependencies to mirror relations between cards in the synced list.
WeKan removes upstream deletions and preserves locally added dependencies.

</details>

**Jira and OpenProject List Sync**

<details>
<summary><a href="https://github.com/wekan/wekan/commit/9b4bba155d3d033df671448eb746a8136abb7271">Reuse the import sign-in for Sync setup</a>. Thanks to xet7.</summary>

Choose to keep the import credential for 24 hours. The importer can then
look up projects and save List Sync on the imported board with an empty
credential field. The server keeps the credential for the original service
and server address.
Deleting or anonymizing the importing account also [removes its temporary
credentials](https://github.com/wekan/wekan/commit/00feb28fc134cbbf277792789092ab9c5f73d791).

[Show the opt-in checkbox on the import page](https://github.com/wekan/wekan/commit/dd8f1740ef975525f1e0bef653969269d648bff4).

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/d14489a8f603f6179e13c113da71c3c6a8c25e0d">Prefill List Sync from imported project identity</a>. Thanks to xet7.</summary>

After an API import, a list's Sync settings start with the imported service,
server and project. The sign-in is still entered separately for Sync.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/2e3d9936e61c9694c76ce02c57a8b655a995f2bc">Mirror selected calendar due dates</a>. Thanks to xet7.</summary>

Copy issue, work package and OpenProject milestone dates to cards.
An explicit clearing removes the date. An omitted field preserves it.

</details>

**Trello**

<details>
<summary><a href="https://github.com/wekan/wekan/commit/8646e306a1f3626e8a0fe38a14931ff70a42a296">Write synced card text and state back</a>. Thanks to xet7.</summary>

Send selected card titles and descriptions back to Trello. A separate option
sends archive and restore changes. Each update checks the card's current
list and values before writing.

</details>

**Microsoft To Do**

<details>
<summary><a href="https://github.com/wekan/wekan/commit/0a066b4dc405afa55923d7826cfabae4b1e2a87e">Deliver scheduled card reminder notifications</a>. Thanks to xet7.</summary>

WeKan checks active cards for reminders once a minute and delivers them
according to board and member notification settings. The same reminder
is delivered once even when several servers scan the database.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/bd1caa6871bfcadf5bec1460f7bd1964c00632aa">View and edit the reminder time on a card</a>. Thanks to xet7.</summary>

Open Date → Notifications on the card to set or clear its reminder time.
The same field holds the timestamp imported or synced from Microsoft To Do.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/0243626ef817eea795b376631f31b9c285b8ee91">Sync task reminder dates in both directions</a>. Thanks to xet7.</summary>

Select Microsoft To Do · Reminder in List Sync. Explicitly disabled
reminders clear the stored timestamp, and write-back can enable or
disable the alert in Microsoft To Do.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/daa2bf7ffb9a2f29ca4798cb903e5ddb828cc4e7">Preserve active task reminder dates on import</a>. Thanks to xet7.</summary>

Active reminders keep their timestamp separately from the due date.
The timestamp survives WeKan JSON export and import.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/012f9c37aa78a939dbfed15b302f43920910a245">Write task categories and importance from card labels</a>. Thanks to xet7.</summary>

With Labels and write-back enabled, List Sync can send category and
importance changes after the first sync establishes a comparison state.
Service-side importance edits take precedence in a conflict. Category
changes merge with edits already made in Microsoft To Do.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/bcfb74acdc7a90ecdb6e59f4cd087a4cc512832e">Mirror task categories and importance as card labels</a>. Thanks to xet7.</summary>

Select Labels to mirror task categories and high or low importance.
Sync removes labels it previously added when they are cleared in
Microsoft To Do and keeps labels added independently in WeKan.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/06c4a9efdc2fc4e8aeb5448640835395ff3080c3">Sync start dates in both directions</a>. Thanks to xet7.</summary>

Select Start Date to sync task start times in UTC, including clears.
With write-back enabled, local changes go to Microsoft To Do.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/dc26f898547cfb94bf7d84cc418e26696ea3a32c">Resolve Windows and IANA time zones during import and Sync</a>. Thanks to xet7.</summary>

Graph dates in Windows zones use the CLDR world-default mapping and
the same daylight-saving rules as IANA zones. A repeated or skipped
local time requires an explicit offset.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/5f7ae807cda5ac8fcfe11215236b25c174ff084c">Sync due dates in both directions</a>. Thanks to xet7.</summary>

Select Due Date to sync dates and times in UTC, including removals.
With write-back enabled, local changes go to Microsoft To Do.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/90facfe4d3f17c511d9cbe49aa80f2fcb44f54fe">Send local archive and restore actions back</a>. Thanks to xet7.</summary>

The separate archive and restore option completes non-recurring tasks
and restores their previous status when WeKan completed them. Archives
applied by List Sync stay local.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/5911d62975b2a370c122dd00bbfa19f030fc5447">Write synced task titles and descriptions back</a>. Thanks to xet7.</summary>

Enable WeKan → Microsoft To Do with a Graph Tasks.ReadWrite token to
send changes to selected task text. Source links stay separate from
the description, and edits on both sides remain Sync conflicts.

</details>

**Google Tasks**

<details>
<summary><a href="https://github.com/wekan/wekan/commit/df763ece66227e5f9720d90ee3a5c95d0cce978e">Write sibling order back from WeKan</a>. Thanks to xet7.</summary>

With Sort and write-back enabled, List Sync can send the order of
active siblings mapped in the same swimlane. It sends moves when
Google Tasks still matches the last agreed order.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/c789d7b9df9a6ae15d2286cd46950d91183bb9d9">Write parent task changes back</a>. Thanks to xet7.</summary>

With Subtasks and write-back enabled, List Sync can move a task to one
mapped parent in its Google Tasks list or back to the top level. Sync
checks the last agreed parent before sending a move.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/eb2d6fd0dd86c29af71f47c0ac00847a66686943">Apply sibling order in List Sync</a>. Thanks to xet7.</summary>

Select Sort to arrange synced siblings in the same source list and
WeKan swimlane in Google Tasks order. Unrelated cards keep their
positions.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/f07586f4a1b4d1706ac0293eec10902d67a726b2">Sync subtasks as cards</a>. Thanks to xet7.</summary>

Select Subtasks to keep child tasks as their own cards with notes, dates,
and a parent link. Turning off that option preserves child cards already
synced from tasks still present in Google Tasks.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/6d00304cd4874a5711de7d8cdeafaae02bc44540">Sync due dates in both directions</a>. Thanks to xet7.</summary>

Select Due Date to sync the UTC calendar day, including date removals.
With write-back enabled, local changes go to Google Tasks. Changes to
the same date field on both sides are available for conflict review.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/03c2a732804ab13f2eb665a23b8af5ea33731243">Send local archive and restore actions back</a>. Thanks to xet7.</summary>

The separate archive and restore option completes tasks when a member
archives their card and reopens tasks previously completed by WeKan.
Archives applied by List Sync stay local.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/32892640b4bf78d601c1fb5b3c91da34f6b986db">Write synced task titles and notes back</a>. Thanks to xet7.</summary>

WeKan → Google Tasks sends edits to selected text fields on active
tasks. Sync keeps Google-managed links separate from notes and leaves
edits on both sides as conflicts to review.

</details>

**Linear**

<details>
<summary><a href="https://github.com/wekan/wekan/commit/ba1ce65c915e6ecacabd68d9275ebbc973adc8ff">Mirror issue dependencies in List Sync</a>. Thanks to xet7.</summary>

Enable Dependencies in the list's Sync settings to mirror blocking,
duplicate and related links between its synced cards. Sync removes the
links it added when they disappear upstream and preserves links added
or restyled in WeKan.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/752011dd73fb159146ae382c0482d6721a164d7f">Import API cycles and milestones as Scrum planning</a>. Thanks to xet7.</summary>

Team imports can put cards in Scrum sprints and releases using their
Linear cycles and project milestones. Upcoming cycles become planned
sprints. The import report explains why active cycles also become planned
and why ended cycles cannot be brought over with sprint history.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/bdbed8d76d69733706e6efb55d51351a0551fd8e">Preserve issue planning fields in API imports</a>. Thanks to xet7.</summary>

Team imports keep estimates, priorities, projects, cycles and milestones
as card custom fields. They also retain the issue creator and use the
cancellation time as the end date for canceled issues.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/c592051a45137215ae92c4c624d4c19abef4d774">Import issue relations as card dependencies</a>. Thanks to xet7.</summary>

Linear imports preserve blocking, duplicate and related issue links.
Relations returned by both issues are saved once. The import report lists
relations whose endpoints are outside the imported team.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/18032c1721438eb4932b62791c9680bdccf9c03c">Import hosted files and preserve external attachment links</a>. Thanks to xet7.</summary>

Team imports read attachment pages and find Linear uploads in issue
descriptions and imported comments. The API key goes only to Linear's
file storage. External attachment links are kept in the card description.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/74ff428a2ee1b1ea53fd97d612960851756ce573">Import threaded issue comments through GraphQL</a>. Thanks to xet7.</summary>

Team imports read all issue comment pages when selected. Comments keep
their text, authors, timestamps and reply links.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/2061d905e2b5187a9521113879f38c349fec0551">Import and sync team issues through GraphQL</a>. Thanks to xet7.</summary>

Choose a Linear team using a personal API key. Imports group issues by
workflow state and preserve parent links. List Sync matches issues by
their Linear IDs. Both reject incomplete GraphQL responses.

</details>

**ClickUp**

<details>
<summary><a href="https://github.com/wekan/wekan/commit/d5ee067ea574f5c06bdf38bb0911546b2cb9d454">Import downloadable task attachments</a>. Thanks to xet7.</summary>

ClickUp imports read attachment metadata when attachments are selected.
Downloads use the guarded attachment importer and failures appear in the
import report.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/463039a8a14b4232801918a9c4acde24e8daa0ce">Import task comments and replies through the REST API</a>. Thanks to xet7.</summary>

Project import reads older comment pages and keeps authors, timestamps
and threaded replies on the imported cards.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/be7467120b590c177c883f484143f206e880b52c">Import custom fields through the REST API</a>. Thanks to xet7.</summary>

The import preserves checkbox and numeric values, dates, and selection
labels in native WeKan custom fields. Unsupported values appear in the
import report.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/1218bd1cc8207cc35d759fa7009616f03704191a">Import and sync lists through the REST API</a>. Thanks to xet7.</summary>

Choose a ClickUp list using an API token. Imports read all task pages,
group tasks by status and preserve subtask parents. List Sync uses stable
ClickUp task IDs.

</details>

**Asana**

<details>
<summary><a href="https://github.com/wekan/wekan/commit/c1398c95f1f08570d421f5fb188a2eaad1baf6e4">Mirror subtask hierarchies in List Sync</a>. Thanks to xet7.</summary>

Select Subtasks to sync nested tasks and update the parent links Sync
created. Parents assigned in WeKan stay attached. When a source parent
disappears, Sync can move its children before archiving it on the next run.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/ff0447b726c4eecdeaaa3bbe326db9cc9c236762">Import nested subtasks through the REST API</a>. Thanks to xet7.</summary>

The project import follows subtask pages, preserves parent links, and
creates one card per Asana task even when a subtask also appears in the
project's task list.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/c948e79075b0aa6189b30fee3ff2f5ba7ea342be">Import task comments and attachments through the API</a>. Thanks to xet7.</summary>

Project imports can fetch task comments and attachments when selected.
Comment replies retain their thread and Asana-hosted files use the
existing authenticated attachment downloader.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/7199c7fe35bf9032f00a376118b2b439484f440f">Import and sync projects through the REST API</a>. Thanks to xet7.</summary>

Choose an Asana project using an access token. Import groups tasks by the
section they occupy in the selected project. List Sync matches tasks by
their Asana IDs and reads all result pages.

</details>

**Redmine**

<details>
<summary><a href="https://github.com/wekan/wekan/commit/f80679e0f1a6e065c2910876fac0419cf1b4e5b4">Mirror issue dependencies in List Sync</a>. Thanks to xet7.</summary>

Enable Dependencies in a synced list to mirror Redmine issue relations
between its cards. Sync removes its own links when the upstream relation
disappears, and keeps links added or restyled in WeKan.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/5cfed2552c0ef77dbbf4069823550b3b7665d278">Preserve public issue field changes during import</a>. Thanks to xet7.</summary>

Imported journal comments include the previous and new field values,
including journal entries with no written note.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/a1df70ed913d21518ff1cb14a58c6b69111e8d7c">Import issue attachments through the REST API</a>. Thanks to xet7.</summary>

Project import downloads selected attachments from the configured Redmine
origin using the import's API key. Failed downloads appear in the import
report.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/b348233eafa5d0bf92ab8fb0fbb7ceaad156443d">Import public issue journal comments</a>. Thanks to xet7.</summary>

Project imports can read public notes from Redmine issue journals and
preserve their author and timestamp. Redmine private notes stay private.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/a36732b7fcc7a53d579a9d828f8a4de20de6e1cd">Import issue relations as card dependencies</a>. Thanks to xet7.</summary>

Project imports preserve the direction of blocking and duplicate
relationships. The import report lists relations outside the project
and scheduling details that cannot be preserved.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/6fc8e3a667bbfcac8d059082c6a81881d9a61130">Import and sync projects through the REST API</a>. Thanks to xet7.</summary>

Choose Redmine on Add Board / Import or in List Sync settings, then enter
the server address and API key. Import makes one board per project, with
issues grouped by status. List Sync uses stable issue IDs to update the
same cards. Both read all issue pages within the selected project.

</details>

**OpenProject List Sync**

<details>
<summary><a href="https://github.com/wekan/wekan/commit/9739bddfe6f760b1ca8d20b45783196a4771cca5">Sync saved project queries</a>. Thanks to xet7.</summary>

OpenProject List Sync can follow a saved query by ID. It checks that the
query belongs to the configured project and reads all result pages.
Use the query's own status selection when syncing a saved query.

</details>

**Jira List Sync**

<details>
<summary><a href="https://github.com/wekan/wekan/commit/00ddd139b92c1500a80d8b5880e6e804cf851709">Follow a saved Jira filter within a project</a>. Thanks to xet7.</summary>

Jira Cloud and Data Center lists can select a saved filter by ID.
It applies within the configured project and can be combined with a
status filter.

</details>

**List Sync project selection**

<details>
<summary><a href="https://github.com/wekan/wekan/commit/0f88e8279705bfc7299601d1f4096295294109c2">Look up Jira and OpenProject projects from Sync settings</a>. Thanks to xet7.</summary>

Enter the instance address and credentials, then choose a project from
the server's list. Changing the sign-in or the source clears old results.

</details>

**Jira List Sync**

<details>
<summary><a href="https://github.com/wekan/wekan/commit/31812a68a9ffb65ef12cf0d887ddb7b2d8cea1fb">Filter Jira issues by status ID</a>. Thanks to xet7.</summary>

Jira Cloud and Data Center lists can follow one project status. Changing
the status filter keeps the project identity used to match existing cards.

</details>

**OpenProject List Sync**

<details>
<summary><a href="https://github.com/wekan/wekan/commit/1b987e787cabae45b70f4fee58216c5c2baf6fc3">Select work packages by OpenProject status ID</a>. Thanks to xet7.</summary>

A list can follow one status in its OpenProject project. The stored
project identity remains the same when the filter changes, so Sync
can match the cards it already created.

</details>

**OpenProject List Sync**

<details>
<summary><a href="https://github.com/wekan/wekan/commit/f5f07f6c31b404fec2e5ca3780e6329e75ceacde">Sync work package spent time totals</a>. Thanks to xet7.</summary>

Select Spent time in OpenProject List Sync settings to merge the source
work package total into the card. A zero total is synced and a missing
total leaves the card's time alone.

</details>

**OpenProject List Sync**

<details>
<summary><a href="https://github.com/wekan/wekan/commit/d174da509141ae8a64de62dbfd7bcc03aa4e5a25">Sync OpenProject sprints and versions to WeKan Scrum</a>. Thanks to xet7.</summary>

OpenProject lists can select Sprint and Releases in Sync settings.
Linked sprints and versions are read with their planning dates and
applied using the existing Scrum planning merge.

</details>

**OpenProject planning**

<details>
<summary><a href="https://github.com/wekan/wekan/commit/ca6a5533a195afe0f79c52f78e0ce2157af6bcdf">Read linked sprints and versions when importing a project</a>. Thanks to xet7.</summary>

The API importer reads linked sprint and version records when Scrum is
selected. Cards keep their sprint and release assignments and the
existing Scrum importer reads the planning dates.

</details>

**OpenProject work packages**

<details>
<summary><a href="https://github.com/wekan/wekan/commit/3aada40dc0b0a277f6ebce760f737c397af0b377">Import work package relations and watchers through the API</a>. Thanks to xet7.</summary>

OpenProject project imports can retrieve work package relations and
watchers when those parts are selected and visible to the API account.

</details>

**OpenProject export**

<details>
<summary><a href="https://github.com/wekan/wekan/commit/0a4cb321b4d5f7aac4a491ab786699d40a2df259">Preserve date and choice custom fields in OpenProject JSON</a>. Thanks to xet7.</summary>

The export identifies date, single-choice and multiple-choice fields in
the schema. Multi-choice values keep each selected option, including
option names containing commas.

</details>

**Scoped import**

<details>
<summary><a href="https://github.com/wekan/wekan/commit/424e2a72d53deeaf3f9fe871ca58640c329c1a3f">Keep empty Kanboard columns and swimlanes in scoped transfers</a>. Thanks to xet7.</summary>

Scoped Kanboard exports keep the selected empty column or swimlane. An
empty column keeps its enabled hard WIP limit, and a swimlane import can
recreate an empty swimlane from its JSON file.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/38f79213815703434017d2d0cac7b905048ca8f4">Preserve Kanboard WIP limits in JSON transfers</a>. Thanks to xet7.</summary>

Scoped Kanboard imports retain empty columns and carry their WIP limits
onto newly created lists. Kanboard JSON exports include enabled hard limits.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/baa677673553aad251eec3e45f22006d649d3926">Support Kanboard in scoped JSON import and export</a>. Thanks to xet7.</summary>

Import and export Kanboard JSON from the card, list and swimlane menus.
Scoped imports keep supported task dates, time spent and checklists.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/6b8ec1ec47315c0bbff1bb9b4a6dc88c426b1c94">Support Nextcloud Deck in scoped JSON import and export</a>. Thanks to xet7.</summary>

Import and export Nextcloud Deck JSON from the card, list and swimlane
menus. Imported cards keep Deck completion dates, archived state and
label colors.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/442e6841ce770dc19735811583d78c873cb6e4fe">Share scoped Jira and OpenProject file format catalog</a>. Thanks to xet7.</summary>

Scoped import and export share the list of supported external JSON
formats. The file chooser identifies ZIP imports as WeKan archives.
The same file catalog supplies the chooser labels and accepted file types
and the WeKan JSON and ZIP download options.
[Native file catalog](https://github.com/wekan/wekan/commit/b7ab2d17a9e89d08075a50818408cf2b89e93714).
External export routes reject unsupported scopes with HTTP 400. A request
for one card can no longer fall back to a full-board download.
[Validate external export scopes](https://github.com/wekan/wekan/commit/aaa57d75b7867255c1c47ba51c4d7a765360f47b).

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/7dd303c6d002e3a8c7a5081fd1da7fabf996a606">Map time entry authors in scoped Jira and OpenProject imports</a>. Thanks to xet7.</summary>

With People and Dates selected, scoped imports can map time entry authors
to active board members. Without a match, the source name stays in the note.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/6a7eadf6db109e09d398f9f63e27c07f25a9cba1">Link imported Jira images in scoped card descriptions</a>. Thanks to xet7.</summary>

Scoped Jira JSON imports link named images in descriptions to the files
successfully imported for the same card.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/f93738ce99a100ae6cf34f48af20788fdf1342fb">Allow cancelling scoped import member review</a>. Thanks to xet7.</summary>

Cancel the member review and choose the document again before importing.
Confirmation uses the field selection from the preview.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/8e7c80b419a020cef7724a6b8b825f309e2a9759">Map scoped Jira and OpenProject people to board members</a>. Thanks to xet7.</summary>

Board administrators can review the assignees and watchers in a Jira or
OpenProject JSON file and map each to an active member before importing.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/59f97c3e17f298782bf4638996b92920ec4da02a">Map people to the importer in scoped Jira and OpenProject imports</a>. Thanks to xet7.</summary>

In scoped Jira and OpenProject JSON imports, active board members can opt
to map imported assignees, watchers and comment authors to themselves.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/6d236fcce20ee5e372cc690422003506334476a9">Honor people selection in scoped Jira and OpenProject imports</a>. Thanks to xet7.</summary>

Scoped imports keep comment author names only with People selected and
report unmapped assignees and watchers. A Jira reporter's account ID is
kept as the requester when the source has no reporter name or email.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/54a395272b89be1ed8812da977ab70b7d0524d95">Report unresolved card links in scoped external imports</a>. Thanks to xet7.</summary>

Scoped Jira and OpenProject imports report missing parents, missing
dependency targets and cyclic parent links in Recovery when those fields
are selected. Links between cards present in the file are restored.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/5b2d9f20da32b46834ebe278ea12df20ecefe6e6">Include card modification dates in Jira and OpenProject exports</a>. Thanks to xet7.</summary>

With Dates selected, Jira and OpenProject JSON exports include each card's
modification timestamp in the format the corresponding importer reads.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/3a3ed2603ebf7e856b966f53866dd6bb207e7c72">Preserve OpenProject work package modification dates in imports</a>. Thanks to xet7.</summary>

Board and scoped OpenProject imports retain the work package's modification
timestamp, including for cards linked to other imported cards or releases.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/b31dc0cd52e86557fddff2472131455327160570">Keep source card timestamps through Scrum import</a>. Thanks to xet7.</summary>

The Scrum import stage preserves the modification dates of newly imported
cards while applying sprint and release links.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/85ce4cd688b9da0327cbb0e54a8610211ff5459d">Preserve Jira card modification dates during imports</a>. Thanks to xet7.</summary>

Jira imports retain issue modification dates when writing the cards and
their links. Scoped imports honor the Dates selection.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/d22276e3c7173abf783ce8031edde3b6a8c5266b">Report scoped Jira and OpenProject import warnings</a>. Thanks to xet7.</summary>

Scoped Jira and OpenProject imports show a warning count and record details
in Admin Panel / Problems / Recovery, including incomplete Jira exports
and skipped attachments.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/535ce44ebb84063a3c6c989abce77205209e102a">Preserve comment activity and source dates in scoped imports</a>. Thanks to xet7.</summary>

Scoped imports preserve card and comment creation dates, retain comment
replies and generate comment activities. Checklist items carry their
destination board and retain due dates when dates are selected.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/3dfc6e265485553a2f838b320365499e8a25356a">Merge Jira and OpenProject Scrum planning in scoped imports</a>. Thanks to xet7.</summary>

With Scrum selected, board administrators can import Jira and OpenProject
sprints and releases from the card, list and swimlane menus. New cards link
to the imported planning records. Repeat imports match existing planning
records, and the destination Scrum settings are preserved.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/ed4a5c82fda326b67dc975b73f6bebe6bd824ade">Preserve Jira issue types and list categories in scoped imports</a>. Thanks to xet7.</summary>

With Scrum selected, scoped Jira JSON imports keep the issue type on new
cards and map Jira status categories to Scrum categories on new lists.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/6f2d48b63818e4dacde5eb304a731601cab11574">Preserve Jira estimates and external links in scoped imports</a>. Thanks to xet7.</summary>

Jira JSON imported from a card, list or swimlane menu preserves original
and remaining time estimates in numeric custom fields. Remote issue links
are appended to the card description.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/990467e3fe2bd4994d930af5466b9fd29b66840b">Import Jira and OpenProject attachments into existing board scopes</a>. Thanks to xet7.</summary>

The card, list and swimlane import menus accept optional Jira and
OpenProject credentials for attachment downloads. Imports report skipped
files and continue with the remaining cards and attachments.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/a270a187980d71629a0d2f5492744261983fdef7">Create missing custom fields for scoped external imports</a>. Thanks to xet7.</summary>

Scoped Jira and OpenProject imports can create selected custom fields
on the target board. Compatible fields are reused on repeat imports.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/822b286e62d7f80c5e0a13acbc47a40c42a537ac">Create missing board labels in scoped imports</a>. Thanks to xet7.</summary>

When labels are selected, scoped imports create the missing labels used
by imported cards and reuse them on subsequent imports.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/0227d08e22ebb0c3cc48bf182e5c6f243f951295">Import Jira and OpenProject worklogs into existing board scopes</a>. Thanks to xet7.</summary>

Scoped imports with dates selected keep worklogs and the total time.
People and Comments control the imported author names and notes.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/88205b88eeb2797835f1729e52b54cf331d528b3">Map labels and custom fields in scoped Jira and OpenProject imports</a>. Thanks to xet7.</summary>

Scoped imports map labels and compatible custom fields to existing board
definitions. Choice values follow the option name, and protected fields
are filled only by a board administrator.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/51fe700691c3e84a5d550d3b90cd095cd194ffe0">Import Jira and OpenProject JSON into existing board scopes</a>. Thanks to xet7.</summary>

The card, list and swimlane import menus accept Jira and OpenProject JSON.
They place new cards alongside the selection and preserve comments,
checklists and relationships within the file.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/fff267b06c49bbaf159b7e6087351bbb7761951d">Restore card links in scoped WeKan imports</a>. Thanks to xet7.</summary>

The selected subtask and dependency fields are restored between cards
from the same file. Parent cycles and links outside the file are skipped.

</details>

**Jira and OpenProject export**

<details>
<summary><a href="https://github.com/wekan/wekan/commit/9c93daad1e4018c71756e02ae9b8d9c1f8a5de40">Scope Jira and OpenProject JSON exports to cards, lists and swimlanes</a>. Thanks to xet7.</summary>

Export only the cards in the selected list, swimlane or card. Relationships
to other cards stay out of the scoped document.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/9b342beafafa4ff3d82168c9c246db1268f7d73d">Preserve dependency types in OpenProject JSON exports</a>. Thanks to xet7.</summary>

OpenProject JSON preserves blocking, duplicate and related work package
links between exported cards. A relation recorded on both cards is
exported once.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/788f86702130eadc9a0b3e7e37df247b4852665a">Include card watchers in Jira and OpenProject JSON exports</a>. Thanks to xet7.</summary>

The People selection includes active board members who watch the card.
Export anonymization applies to their usernames.

</details>

**Jira export**

<details>
<summary><a href="https://github.com/wekan/wekan/commit/ebcb627b7ebb9cab5299ff8d405d74bf27af7521">Export Jira vote counts and affected versions in native fields</a>. Thanks to xet7.</summary>

Jira JSON carries issue vote counts and affected version names in the
same properties that Jira import reads.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/05c7524069d1c0f6d1da17440f785487d6452715">Include dated worklogs in Jira JSON exports</a>. Thanks to xet7.</summary>

Jira JSON exports include dated worklogs alongside the card's total time.
The People and Comments selections control worklog authors and notes.

</details>

**OpenProject custom fields**

<details>
<summary><a href="https://github.com/wekan/wekan/commit/c0fd2ca6507ecb519a283646f19791df1d66fcb8">Preserve OpenProject milestone dates in JSON exports</a>. Thanks to xet7.</summary>

Import marks OpenProject milestones on the card. When custom fields are
included, JSON export writes the card's due date into the milestone date
property and preserves milestones that have no date.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/34bee6213f7b8612cedc062f025b09a6e78eb5b8">Preserve OpenProject work package scheduling flags</a>. Thanks to xet7.</summary>

OpenProject import and JSON export preserve the manual scheduling and
non-working-day settings as checkbox fields on cards.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/50cd31ba4b0d6c04abd5c82547856f92ff536b79">Export OpenProject work estimates and progress in native fields</a>. Thanks to xet7.</summary>

OpenProject JSON exports use the native estimated work, remaining work
and progress properties. Work estimates retain whole-second precision
through import and export.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/23ec68d77abed7d409786fc0c113cb5510299718">Mirror OpenProject descendant dates in List Sync</a>. Thanks to xet7.</summary>

List Sync mirrors the calculated start and due dates into their own date
fields. Missing values preserve the current dates, and null clears them.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/2832b976cc061b731450c66355d18d874f5e7db3">Preserve OpenProject descendant dates in JSON round trips</a>. Thanks to xet7.</summary>

OpenProject's computed start and due dates are imported as date fields
alongside the card's own dates and restored as derived dates in JSON exports.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/2df92cc777259be4f5c2c3b06eff16664659b042">Mirror OpenProject descendant totals in List Sync</a>. Thanks to xet7.</summary>

List Sync can mirror total estimated work, total remaining work and total
progress into the corresponding numeric fields on the board.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/1f011bd7f1653a67565ebdb929de7832899fbaf8">Preserve OpenProject descendant totals in JSON round trips</a>. Thanks to xet7.</summary>

Import total estimated work, total remaining work and total progress into
numeric card fields. OpenProject JSON export writes them as the matching
work package properties.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/b8a9150aba9d406d0d694256a7fd4fd0b9463be6">Import OpenProject dates and choices as native custom fields</a>. Thanks to xet7.</summary>

Fields declared as dates, single choices and multiple choices use the
corresponding WeKan field types. Choice options are built from the values
present in the imported work packages.

</details>

**OpenProject import**

<details>
<summary><a href="https://github.com/wekan/wekan/commit/6f3fbbe3004141a61fd957594b44587a0ecb64cd">Apply the import selection to embedded OpenProject data</a>. Thanks to xet7.</summary>

The import's selections for comments, attachments, dates and custom
fields also apply when those values are embedded in work packages.

</details>

**OpenProject custom fields**

<details>
<summary><a href="https://github.com/wekan/wekan/commit/61d69e80708d7629c23bb863c16568e9061eb918">Read custom field names when importing from the OpenProject API</a>. Thanks to xet7.</summary>

OpenProject project import uses work package schemas to name custom
fields. It reuses embedded schemas and reads each missing schema once.

</details>

**Todoist**

<details>
<summary><a href="https://github.com/wekan/wekan/commit/0842dfdd44a8972d83c8aab38b40230e9952524b">Complete recurring task occurrences through List Sync</a>. Thanks to xet7.</summary>

With archive write-back enabled, Sync records the current occurrence.
Archiving its card in WeKan completes that occurrence. The next occurrence
restores the card, and retries use the same Todoist command UUID.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/566535b5848e283661f61489dbf9b2937cfea5b7">Send local archive and restore actions back</a>. Thanks to xet7.</summary>

The separate archive and restore option completes non-recurring tasks
without active subtasks and reopens tasks previously closed by WeKan.
Cards archived by the read sync do not trigger write-back.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/bf3898e32b90faa893ed3797741fc8eaff71a870">Send new task and project comments back</a>. Thanks to xet7.</summary>

With Comments and WeKan → Todoist enabled, new WeKan comments go to
their Todoist task or project. A retry uses the same Todoist command
ID. Unconfirmed sends past the 14-day retry period are reported.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/e205a75ad221f8b6bf36c1e32cf82e6484ea4ece">Write synced task titles and descriptions back</a>. Thanks to xet7.</summary>

Enable WeKan → Todoist to send local edits to selected text fields on
active tasks. Sync keeps edits on both sides as conflicts to review.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/7081fcea5af18e6c3dad5fe6be5a589035fc99c2">Sync project comments onto a stable discussion card</a>. Thanks to xet7.</summary>

List Sync can bring the Todoist project discussion to a project-named
card. Updates use the same card and comment IDs, and turning Comments
off leaves the discussion card in the list.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/8002241cf17d0c07bb82eeae24e593280abeb541">Sync task comments by their source IDs</a>. Thanks to xet7.</summary>

Select Comments in List Sync to bring in active task discussions.
New comments are added once, edits update the same comment, and
comments written in WeKan are preserved.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/b4041574e4e63c9efcc60d1887fbf51f9fa0d158">Import completed tasks and their completion dates</a>. Thanks to xet7.</summary>

The API importer pages through completion history from project creation.
It imports the latest completion of each task as an archived card and
keeps reopened and active recurring tasks active. Without a project
creation date it fetches 84 days and reports that limit.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/5ceea21788a8f44f5367880c13e987b09e0157a1">Import project comments onto a discussion card</a>. Thanks to xet7.</summary>

When Comments is selected, the API importer reads the project discussion
and puts it on a card named after the project in the imported Inbox list.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/85db1ba36637399e5629d5d6c619b6945c0d66c7">Import Todoist task comments through the API</a>. Thanks to xet7.</summary>

When Comments is selected, the Todoist API importer fetches the task's
comment pages and includes them on the imported card.

</details>

**Project attachments**

<details>
<summary><a href="https://github.com/wekan/wekan/commit/b217435303377c08009441fb4191d7ef5ca3827c">Reuse Jira and OpenProject API credentials for attachments</a>. Thanks to xet7.</summary>

The review step keeps the fetched project's credentials for that import.
Editing the fetched text or selecting a file clears them.

</details>

**Jira project import**

<details>
<summary><a href="https://github.com/wekan/wekan/commit/fd1dff742e100d1e54450e01caafe5eaba2b87ca">Fetch the remaining Jira comments and worklogs during import</a>. Thanks to xet7.</summary>

When Jira issue search includes only part of an issue's comments or
worklogs, the API importer reads the issue's complete paginated list.
Comments follow the import selection.

</details>

**OpenProject work packages**

<details>
<summary><a href="https://github.com/wekan/wekan/commit/2592f2411eb1e1b1bf57e9123c12bfa37f379943">Fetch comments and attachment metadata when importing a project</a>. Thanks to xet7.</summary>

OpenProject API imports read work package comments and attachment metadata
when those parts are selected. The existing attachment importer can download
the listed files with the OpenProject credentials.

</details>

**OpenProject export**

<details>
<summary><a href="https://github.com/wekan/wekan/commit/47332fa88febe06a9cd936ce2ea06344a372d831">Keep dated card time entries in OpenProject JSON</a>. Thanks to xet7.</summary>

The OpenProject JSON export can carry dated worklogs with the Dates
selection, including authors and notes when those fields are selected.
When a correction reduces a card's total below the sum of its positive
entries, the export keeps the corrected total.

</details>

**OpenProject time entries**

<details>
<summary><a href="https://github.com/wekan/wekan/commit/3f93cc119c2e7fd23f91c24fc2eb71b3462216dc">Import individual work package time entries</a>. Thanks to xet7.</summary>

OpenProject API import fetches the selected project's work package time
entries when the account can read them. The importer records their hours,
dates, authors and notes on the corresponding WeKan cards.

</details>

**Project import**

<details>
<summary><a href="https://github.com/wekan/wekan/commit/3832b2bcf5ba49c7f0b9964185d95e871990a43f">Import several Jira or OpenProject projects at once</a>. Thanks to xet7.</summary>

Choose projects from the API results and import them as separate WeKan
boards using the selected import fields. The result lists each project
individually so a failed project can be retried.

</details>

**Jira import**

<details>
<summary><a href="https://github.com/wekan/wekan/commit/65748fb1e8de9a0800c8467f0b9c9f37a4094a5f">Include issue history in all-fields API imports</a>. Thanks to xet7.</summary>

Jira API imports with no explicit field selection now read complete
history for unrestricted issues, as imports with Comments selected do.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/86d78c8c3d976c8f054e691c740e2bfc9246bb86">Include project catalogs in all-fields API imports</a>. Thanks to xet7.</summary>

Jira Cloud and Data Center imports with no explicit field selection read
project versions, Scrum board sprints and components. The import report
identifies catalogs that Jira does not allow the importer to read.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/ff8d419844d204fd7a3986bc5aa9675167875481">Round-trip component metadata in scoped Jira JSON</a>. Thanks to xet7.</summary>

With Labels selected, scoped Jira exports include component metadata for
labels used by the exported cards. Scoped imports retain the metadata
when they create the corresponding labels.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/8b944d75a94a66859b8f162373a336ae92a79df6">Preserve component labels in scoped native imports</a>. Thanks to xet7.</summary>

When a native card or list import creates a component label, the new label
keeps its Jira metadata. Matching labels retain their destination metadata.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/8df042398ae3844b7adcbe457db01fa3614b677e">Restore component labels from native board backups</a>. Thanks to xet7.</summary>

WeKan board JSON reimport retains Jira component IDs, descriptions and
assignment defaults as it remaps the labels to the new board.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/2032e3d41a8a6905d13f1a739b4ebe3e1242d815">Preserve component assignment defaults</a>. Thanks to xet7.</summary>

With Labels selected, Jira import and board JSON export retain a
component's configured assignment mode, effective mode and validity.
WeKan keeps these settings as label metadata.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/f9dbb80cfbb75bacbcb66613fc5b84a137f990c6">Preserve component IDs and descriptions on board labels</a>. Thanks to xet7.</summary>

With Labels selected, Jira imports retain component IDs and descriptions.
Card label tooltips show the description, and full-board Jira JSON export
preserves the metadata for reimport.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/2c6bb622ef2740f8e3e5262edfee082fe0b73e04">Round-trip Jira sprint definitions and assignments</a>. Thanks to xet7.</summary>

With Scrum selected, full-board Jira JSON export includes planned and
active Jira sprint definitions even when no card is assigned. Exported
cards keep their sprint assignments for reimport.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/bd369c19edcf1cdd8d020d8ce7c262071c977e61">Import unassigned Scrum board sprints</a>. Thanks to xet7.</summary>

With Scrum selected, Jira API import reads sprints owned by Scrum boards
associated with the selected project. Unassigned future and active sprints
come across as planned sprints. The import report lists closed sprints
whose snapshots cannot be reconstructed from imported issues.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/d81f06d1f2876f11b1eacd7bd1bbce900bb162eb">Import unassigned component names as board labels</a>. Thanks to xet7.</summary>

With Labels selected, Jira Cloud and Data Center import project component
names even when no issue uses them. Full-board Jira JSON export includes
board label names so the unused names survive reimport.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/26acde56d6f9434cf93ba5ee31b943f8add078fe">Import project versions as Scrum releases</a>. Thanks to xet7.</summary>

With Scrum selected, Jira Cloud and Data Center import project versions as
board releases, including versions with no issue assignments. Board-level
Jira JSON export retains their names, notes, dates and released status.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/7a35afe7e21d9dc6f342cdfc2086b719421ebc63">Fetch a selected Jira Cloud or Data Center project through the API</a>. Thanks to xet7.</summary>

Add Board / Import / Jira lists projects visible to the account and reads
every issue search page of the selected project for the existing Jira
importer. Jira Cloud uses the account email and API token. Data Center
accepts a personal access token with the username left blank.

</details>

**OpenProject import**

<details>
<summary><a href="https://github.com/wekan/wekan/commit/59b0a9bf66f9ca898778759f630e0a2f5bd4cd07">Fetch a selected OpenProject project through the API</a>. Thanks to xet7.</summary>

Add Board / Import / OpenProject lists projects accessible to the API key
and fetches all pages of work packages from the chosen project. The
existing OpenProject importer uses that data to create a board.

</details>

**Docker**

- [Check application and database readiness](https://github.com/wekan/wekan/commit/7a88abce860cade7f3d293af1c5a339d50d49389). Thanks to rmb82 and xet7.

**REST API**

- [List comment timestamps and create threaded replies](https://github.com/wekan/wekan/commit/4d7e6e06cb27786e081781817d5e31666aed588b). Thanks to rmb82 and xet7.

- [Include comment, checklist item and attachment counts in card lists](https://github.com/wekan/wekan/commit/249e777947a4ca1cd6468fe23b77aab15b67e5ef). Thanks to rmb82 and xet7.
- [Sync a board’s cards in one request, including cards that left](https://github.com/wekan/wekan/commit/aa9d580694e82bffd1ace3b792a350f5e9cd7245). Thanks to rmb82 and xet7.
- [List new and edited comments across a board](https://github.com/wekan/wekan/commit/33da6b983f6fdc2285aff86ffc3bd0b4e7f98657). Thanks to rmb82 and xet7.

**LDAP**

- [Try directory servers in order and show which answered](https://github.com/wekan/wekan/commit/f4713fb41978624839d75ecf4a57960a577956b6). Thanks to rmb82 and xet7.

**Workload and capacity**

- [Estimate each assignee’s effort and count their remaining hours](https://github.com/wekan/wekan/commit/de89d993238f6bac599997a284dab9c706f98705). Thanks to rmb82 and xet7.

and fixes the following bugs:

**Swimlanes**

<details>
<summary><a href="https://github.com/wekan/wekan/commit/8f73afad54a449939a2a6ed02ad453b367b6df57">Avoid extra default swimlanes when moving a swimlane</a>. Thanks to AhmedLukman and xet7.</summary>

Reordering lanes keeps the same lanes. A move to another board creates
a replacement only if the source has no active lanes left. The server
also checks the board when resolving the default lane after a move.
[Default swimlane lookup](https://github.com/wekan/wekan/commit/3471961cd8d8026f9abc9ea9d6a5559a5af40d96).
[A lane without an archived flag counts as active](https://github.com/wekan/wekan/commit/5602c3c589).

</details>

**File export**

<details>
<summary><a href="https://github.com/wekan/wekan/commit/999ad6ec4f7dd6ce44c923fc97512421eb2d878b">Give external downloads the correct file extension</a>. Thanks to xet7.</summary>

Downloads from the export menu use the same file extensions as entries in
bulk export archives. The filename includes the board, list, swimlane or
card title when available.

</details>

**Bulk export**

<details>
<summary><a href="https://github.com/wekan/wekan/commit/3fb0e0378bcccdbe5f1b4f5b0e3c3da65240e42e">Hide the single-board Trello archive from Export all boards</a>. Thanks to xet7.</summary>

Bulk export still offers Trello JSON. Use a board's export menu for a
Trello archive that includes attachment files.
The bulk export menu and API use the same workbook and archive filenames.
[Share bulk download filenames](https://github.com/wekan/wekan/commit/c2612f3be8fe40687ee313a3ff48941f9d6172ca).
ZIP entries preserve Unicode letters and numbers from board titles.
[Preserve Unicode board names](https://github.com/wekan/wekan/commit/4e7bef8b89257b56b7b07d15b2155d6531488b2d).
Import many boards and the CLI can reopen a bulk WeKan ZIP and import
each JSON board separately. Single-board archives still keep attachments.
[Import bulk WeKan ZIP files](https://github.com/wekan/wekan/commit/ea925cd30745d0fad53cfee7db84be7a6bd1fcf5).
The matching import source can also reopen bulk archives for providers
such as Vikunja that use one ZIP per board. Renamed downloads are
recognized by their entries.
[Recognize renamed archives](https://github.com/wekan/wekan/commit/967ef1fbaaeb27c9ae046fad3ba939e63aaff18f).
Import many boards lists ZIP entries skipped by its size or file-count
limits. A skipped large entry leaves room for smaller files.
[Report skipped ZIP entries](https://github.com/wekan/wekan/commit/c31f8a25f855b142798746db7e779880acbf83fc).
A selected file that cannot be read is reported while the other files
continue importing.
[Continue after file read errors](https://github.com/wekan/wekan/commit/ce05c3969f800ca39cf7af5c61f132ea99d80cd1).
Successful file and API batch import results link to the new board.
[Open an imported board](https://github.com/wekan/wekan/commit/76603311998b939d100313957ba99ad533280a6d).
The CLI also reports unreadable ZIPs and continues importing other files.
[Continue CLI bulk imports](https://github.com/wekan/wekan/commit/837a343e1dec36722efcfe60e4ef9f718130cf35).
The CLI removes temporary extraction files when the import command ends.
[Clean up extracted imports](https://github.com/wekan/wekan/commit/3dbac468242026b602057228156e14ea3c25532b).
CLI imports read WordPress XML and Blogger Atom files as text, matching
the browser import catalog.
[Read website exports in the CLI](https://github.com/wekan/wekan/commit/b63c38ea24ff76ce1ca6cd7ce489c839309ae120).
Browser and CLI CSV imports ignore commas, semicolons and tabs inside
quoted headings when detecting the separator.
[Detect CSV separators](https://github.com/wekan/wekan/commit/e3746631882f0564fb94f2db59fcbc20bfb29365).
Leading blank lines are skipped when detecting the separator.
[Skip leading blank lines](https://github.com/wekan/wekan/commit/a458e67801c136333f7bfb3285301a4b6e451836).
WeKan CSV and TSV round trips preserve hyphens in custom field names
and slashes in dropdown option names.
[Round-trip CSV custom field headers](https://github.com/wekan/wekan/commit/44781f9df52555084d1566ff034d423cfda435b9).
Multi-select choices containing commas also retain their selected values.
[Round-trip multi-select choices](https://github.com/wekan/wekan/commit/6b94274c2d2930d5cf3a1f0775b1d15b28530e4d).
Excel table exports, including bulk workbooks, include selected custom
fields and use the same encoding for names and dropdown choices.
[Include custom fields in Excel tables](https://github.com/wekan/wekan/commit/77abf2f3c5e385b5c0c147442e053b302e20966a).
[Import bulk archives containing board ZIPs](https://github.com/wekan/wekan/commit/7f410ab91c37a022e88de6deef7c8ddef382cbd5).

</details>

**Card auto-archive**

<details>
<summary><a href="https://github.com/wekan/wekan/commit/6782c02345cca03cc6d8859453dbcb8daad4e2b4">Keep active subtasks out of hourly auto-archive</a>. Thanks to mjbohn and xet7.</summary>

Check each card's own activity date and skip it if the date changed after
the scan, or if it has no valid activity date.
[Fixes #6964](https://github.com/wekan/wekan/issues/6964).

</details>

**Checklists**

- [Let item text use the available card width](https://github.com/wekan/wekan/commit/9f6ab1229cd33849540da6eacdf6d397b669c97f). Thanks to rmb82 and xet7.

**REST API**

- [Hide soft-deleted lists and cards from reads](https://github.com/wekan/wekan/commit/10df7dfc6ad75b66ac288483fd1c6956045f68ba). Thanks to rmb82 and xet7.
- [Return HTTP 409 when a card custom field is unattached](https://github.com/wekan/wekan/commit/18efc21d2646008562b7006719202006a0e0b2b6). Thanks to rmb82 and xet7.

**OpenProject List Sync**

<details>
<summary><a href="https://github.com/wekan/wekan/commit/da2bf8f66a81fba23ae44a388f45464f4b8e0e5e">Remove synced comments that are no longer public</a>. Thanks to xet7.</summary>

Use a complete activity fetch to remove stale synced copies while keeping
local comments. Failed activity requests leave the previous copies in place.

</details>

**OpenProject import**

<details>
<summary><a href="https://github.com/wekan/wekan/commit/ac577d43e26bf57736be853d15b03976dfb25da8">Fetch work package relations without redirects</a>. Thanks to xet7.</summary>

Fetch missing relations through the paginated API endpoint and preserve
relations already included with the work packages.

</details>

**Release tools**

<details>
<summary><a href="https://github.com/wekan/wekan/commit/d22b77b857a4b37143a51fe2fe9615481c13a251">Allow the Todoist API origin in the List Sync release audit</a>. Thanks to xet7.</summary>

The release audit recognizes the official Todoist API address in the
List Sync source selector.

</details>

**Google Tasks**

<details>
<summary><a href="https://github.com/wekan/wekan/commit/8207175096ad054954f79c051abfb5ad0cbdd7cb">Reject incomplete API responses before syncing</a>. Thanks to xet7.</summary>

Invalid collection pages, repeated item IDs and mismatched list IDs
stop the fetch so List Sync does not archive cards from an incomplete
response. The default-list alias resolves to the actual list ID.

</details>

**Asana**

<details>
<summary><a href="https://github.com/wekan/wekan/commit/2de30727111de3fe5a38795e0d8e1e748f47671b">Reject invalid subtask hierarchies during API import</a>. Thanks to xet7.</summary>

The import stops if Asana returns conflicting parents for a task or a
chain of subtasks that leads back to itself.

</details>

**History**

<details>
<summary><a href="https://github.com/wekan/wekan/commit/8f105e9efe83ecc46c19ec60aa8d21f5bfd9866c">Show readable archive and restore statuses</a>. Thanks to xet7.</summary>

History displays translated status text for archive changes. A Chromium
regression test verifies that List Sync saves the previous title and
description and shows their replacements and the archive status in the
list's History.

</details>

and fixes the following security issue found by GitHub CodeQL:

- [Escape Jira Cloud table backslashes and dividers](https://github.com/wekan/wekan/commit/a326fb1c3dfe808ca404705b58ec5783a37ad6c8). Thanks to GitHub CodeQL and xet7.

and updates the following dependencies:

- [Update cross-spawn to 7.1.2, engine.io to 6.6.13 and glob to 14.0.7](https://github.com/wekan/wekan/commit/1518bf164aae59d3fea779316020ad21271c0960). Thanks to xet7.

# v13.37 2026-11-30 WeKan ® release

**In short:** Jira imports from **Jira Server and Data Center** as formatted
text, with its people, watchers, worklogs and attachments, checked against
**OpenProject's Jira Migrator**. A list can be synced with **OpenProject**,
**Microsoft To Do**, **Google Tasks**, **KanbanFlow**, **Planka** and **Trello**
too. The Problems panel shows the latest History integrity check and opens
Data health findings for review. Todoist projects can be imported, and
their active tasks can sync into a WeKan list.

This release adds the following new features:

**Todoist**

<details>
<summary><a href="https://github.com/wekan/wekan/commit/48be13689c98ee800626861ad26f32375c548d57">Import Todoist projects and sync their active tasks</a>. Thanks to xet7.</summary>

Choose a Todoist project with an API token. Import creates lists from
sections and keeps active tasks, descriptions, labels, due dates and
parent links. List Sync reads the selected project's active tasks into
one WeKan list, matching cards by Todoist task ID.

</details>

**Admin Panel / Problems**

<details>
<summary><a href="https://github.com/wekan/wekan/commit/efdfb081c85bb960bb2324a81f06b5f85c8af6ae">Current History integrity results, Data health details and CSV summaries</a>. Thanks to xet7.</summary>

Security Report shows how many History rows the last completed check read,
with separate counts for checksum mismatches and concurrent forks. Summary
lets administrators browse duplicate card numbers and their cards, and
select an active member to administer a board without an active admin.
CSV downloads include the Problems overview, the latest History check
and event totals by severity.

</details>

**Jira import** - what OpenProject's Jira Migrator brings across, WeKan's Jira
import brings too.

<details>
<summary><a href="https://github.com/wekan/wekan/commit/a85ec72963c7700747db2d863927b373da9d867a">Watchers, affected versions, worklog entries, web links, votes and the markup's images</a>. Thanks to xet7.</summary>

A Jira issue's watchers become the card's watchers when mapped, its affected
versions labels (`affects:2.0`), its worklog entries time entries with their
day, author and comment (`models/lib/jiraTimeEntries.js`), its web links
(`remotelinks`) a Links list under the description, its vote count a "Jira
votes" field, and an image of the markup (`!name.png!`) shows the imported
attachment of that name. Watchers and worklog authors are offered for member
mapping too. Worklog entries the export left out are reported, and the card's
total time spent is kept. WeKan's own Jira export is Markdown and now says so
(`wekanTextFormat: markdown`): reading it as wiki markup, as the import did
since the Jira Server change below, turned a heading into a numbered list;
the import and List Sync keep it as it is. `tests/jiraServerImport.test.cjs`
and `tests/playwright/specs/jira-server-import.e2e.js` check each, the round
trip and the negative cases (no votes, no watchers, an entry over the
maximum, an inherited name).

</details>

**List Sync** - a list kept in step with OpenProject, a Jira Data Center and
the services WeKan imports from through their API.

<details>
<summary><a href="https://github.com/wekan/wekan/commit/410e2d584979d9c1167a35e99c3f5247785f1274">OpenProject is a Sync source, and Jira Sync takes a Data Center personal access token</a>. Thanks to xet7.</summary>

A list's Sync settings offer OpenProject: its work packages, every status and
every page of `/api/v3/projects/<project>/work_packages`, read with the API
key (Basic `apikey:KEY`) through the SSRF guard. Each work package's id is its
card's external id, so a re-fetched one updates its card instead of adding
another; Sync offers it the title and description. Jira Sync sends a token
given without a username as Bearer outside Cloud, as a Data Center personal
access token needs; Cloud keeps Basic email and API token.
`tests/listSyncOpenProject.test.cjs` checks the pages, the sign-in, the
external id and the coverage report, with negative cases (malformed,
shrinking and changing pages, a project identifier with a path in it), and
`tests/playwright/specs/list-sync-error.e2e.js` saves an OpenProject source
from the list menu.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/1b11365ab2f32643321ecdcac61f0096f892b2be">Microsoft To Do, Google Tasks, KanbanFlow and Planka are Sync sources, one way</a>. Thanks to xet7.</summary>

A list is kept in step with a Microsoft To Do list, a Google Tasks task list,
a KanbanFlow board or a Planka board, with the same API clients, parsers and
SSRF-guarded request as the import from their API
(`models/lib/apiSyncSources.js`). Each parser gives a task its own id as the
card's external id, so a re-fetched task updates its card. A hosted
service's address is its own, whatever is typed; the Sync popup's "List what
can be imported" button lists what the service has, with the sign-in typed
there. Nothing is written back. The Sync documentation lists the npm API
packages for these and other programs with their licenses, and why none is a
dependency yet. `tests/apiSyncSources.test.cjs` checks the external ids, the
sign-in, the fixed addresses and the fetcher, with negative cases (no token,
Planka without its username, an attacker's address for a hosted service),
and `tests/playwright/specs/list-sync-error.e2e.js` picks a To Do list from
the popup and saves it.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/ec280e50ec6891b6d69de193477707c76bc93511">A list syncs with a Trello list, one way</a>. Thanks to xet7.</summary>

A WeKan list is kept in step with one Trello list - its cards, archived ones
too - through Trello's REST API (`models/lib/apiImport/trellolist.js`), each
card's Trello id its card's external id. The Sync popup's list button lists
the open lists of the member's open boards; the API key goes in the username
field and the token as the credential, both sent only to api.trello.com in
the Authorization header, never in a URL. A Trello list is a Sync source
only; a whole board is imported by Add Board / Import / Trello. The SyncBleed
and RelayBleed guards allow the new client and check that every request of it
goes to its fixed address. `tests/apiSyncSources.test.cjs` covers the parser,
the client and the negative cases (no key, a list id with a path in it, a key
that would inject a header); `tests/playwright/specs/list-sync-error.e2e.js`
lists a Trello list from the popup and saves it.

</details>

and updates the following dependencies:

- **papaparse 5.7.0 → 5.7.1** — the CSV import and export
  ([#6949](https://github.com/wekan/wekan/pull/6949)).
- **mongodb 7.8.0 → 7.9.1**, and **7.9.0 → 7.9.1** in tests/playwright — the
  driver of the Cloud Panel, the text-database migration and the browser
  tests' database helpers
  ([#6951](https://github.com/wekan/wekan/pull/6951),
  [#6950](https://github.com/wekan/wekan/pull/6950)); its message for a
  malformed username no longer names the username, which
  [the db-ready test](https://github.com/wekan/wekan/commit/b7a55a0184eb08cd532571bdf5ad49d38b62358d)
  now takes.
- **jquery 4.0.0 → 4.1.0** — the client; fixes a selector ReDoS
  ([#6953](https://github.com/wekan/wekan/pull/6953)).
- **chart.js 4.5.1 → 4.6.2** — the board charts and the Gantt view
  ([#6954](https://github.com/wekan/wekan/pull/6954)).
- **minimatch 11.0.4 → 11.0.9** — glob matching
  ([#6952](https://github.com/wekan/wekan/pull/6952)).

Thanks to dependabot.

and fixes the following bug:

<details>
<summary><a href="https://github.com/wekan/wekan/commit/6886b2ea03fe381b0c720bd478b12bab52855479">A Jira Server or Data Center export keeps its formatting, people and attachments</a>. Thanks to xet7.</summary>

Compared with [OpenProject's Jira Migrator](https://www.openproject.org/blog/jira-migration/),
which reads Jira Server and Data Center through REST API v2
(`/rest/api/2/search?fields=*all&expand=changelog`). There a description and a
comment are Jira wiki markup, not Cloud's ADF, and WeKan kept them as typed: a
numbered list item `# step` was a heading, `*bold*` was italic, and `{code}`,
`[text|url]`, `h2.` and `||tables||` showed as typed.
`models/lib/jiraWikiMarkup.js` writes them as Markdown, leaving code blocks
and inline code as they are; Cloud's ADF is read as before. The reporter, the
creator and every comment's author are offered for member mapping, not only
assignees, so a comment is written as its mapped author. An attachment is
downloaded with a Data Center personal access token as Bearer when no username
is given; Jira Cloud still needs its email.
`tests/jiraServerImport.test.cjs` checks the markup, the people and the
sign-in, with negative cases (words with `*`, ranges, Markdown, unsafe links,
Cloud without its email), and `tests/playwright/specs/jira-server-import.e2e.js`
imports a Server export through the import page and checks the mapping step
and the formatted card.

</details>

Thanks to above GitHub users for their contributions and translators for their translations.

# v13.36 2026-11-27 WeKan ® release

**In short:** Filtering a board by **yourself as assignee** now survives a page
refresh, as filtering by anybody else already did.

This release fixes the following bug:

<details>
<summary><a href="https://github.com/wekan/wekan/commit/feb86c033a0acaf19c48db035f0e56f5c3f68b67">Filtering by your own username as assignee survives a page refresh</a>. Thanks to BarbossHack and xet7.</summary>

[#6948](https://github.com/wekan/wekan/issues/6948): `?assignee=<username>`
was re-applied on refresh for every user except the signed-in one, whose
filter was lost and removed from the URL. The board publication never sends
the current user's own document (#6919, `server/lib/notCurrentUser.js`), so
the URL's own username resolved to nobody, and the URL sync then wrote the
empty filter back. `withCurrentUser` in `client/lib/filterQueryParams.js` now
adds the current user to the users the URL is resolved against, and the board
reads the URL only once the login is done and the user's own username has
arrived, before it writes the URL.
`tests/filterQueryParamsOwnUser6948.test.cjs` checks the own username, a mix
with another user, and the negative cases: no current user, one without a
username, and no duplicate. The UI test
[filter-own-assignee-6948.e2e.js](https://github.com/wekan/wekan/commit/f4ec808e4ab64b9331092e8f17f989a06f0d5c51)
refreshes a board filtered by the signed-in user and by another member, and
checks that an unknown username filters nothing.

</details>

and has the following developer-facing change:

<details>
<summary><a href="https://github.com/wekan/wekan/commit/55e5d81bced17653f9e26e169f4f0d1444344773">The subtask done checkbox test reads the rendered card, not the client's Session</a>. Thanks to xet7.</summary>

`tests/playwright/specs/subtask-done-4693.e2e.js` waited for Meteor's
`Session` to name the opened card, which only WeKan's own client has, and
found the Subtasks heading only as a collapsible section toggle. It now waits
for the card to be drawn and accepts the heading either as that toggle or as
the card's plain Subtasks title, so the same test also runs against a page
that draws the card without WeKan's client internals.

</details>

Thanks to above GitHub users for their contributions and translators for their translations.

# v13.35 2026-11-27 WeKan ® release

**In short:** A **due date that is not due soon is grey** again, on the card
and the minicard, instead of a yellow that looked almost like the amber of
"due soon".

This release fixes the following bug:

<details>
<summary><a href="https://github.com/wekan/wekan/commit/59907832c54c29bc8991425eef3801ff556d5ea8">A due date that is not due soon is grey, not yellow</a>. Thanks to BarbossHack and xet7.</summary>

[#6947](https://github.com/wekan/wekan/issues/6947): a due date three months
away was yellow, although `client/lib/dueDateColor.js` gives it the class
`not-due`, documented as grey. The `not-due` rule is empty, so the due date's
own type colour (`.card-date.due-date`, `#ffd700`, in `cardDate.css` and
`minicard.css`) showed through. A due badge always carries a status class -
overdue, due-soon, completed or not-due - so that type colour only ever showed
on not-due, and it is removed: not due is the plain grey `.card-date` badge,
and the Clean Light and Clean Dark board themes keep their own badge colour.
Amber and red are unchanged. `tests/dueDateThresholds6947.test.cjs` pins that
no due-date rule without a status class sets a background and that no client
CSS colours a due date yellow, and
`tests/playwright/specs/due-thresholds-6947.e2e.js` checks the minicard's
rendered grey and amber.

</details>

Thanks to above GitHub users for their contributions and translators for their translations.

# v13.34 2026-11-26 WeKan ® release

**In short:** The **Docker image runs on musl** for amd64 and arm64, on a root
of Alpine packages only, without the glibc and GCC runtime that held every
finding of its security scan. WeKan's default database runs on **FerretDB
v1.116.0**, whose one static binary is also **mongosh, sh and bash, written in
Go**, so `docker exec -it wekan-ferretdb mongosh wekan` works again. The
**wekan-gantt-gpl** snap and Docker image are no longer published, and
**wekan-ondra** users get one script that moves them to the wekan snap.
**Minicards are compact again**, and a board sets its own **due date
colours**.

This release has the following new features:

**The WeKan Docker image** - what it runs on.

<details>
<summary><a href="https://github.com/wekan/wekan/commit/662a845870053b07d63a9e188101cc936a1bcdc5">amd64 and arm64 run on musl, on a root of Alpine packages only</a>. Thanks to xet7.</summary>

Artifact Hub's scan of the v13.33 image listed 42 findings, and every one was
in glibc (`libc6`) and the GCC runtime (`libstdc++6`, `libgcc-s1`,
`libatomic1`, `gcc-14-base`) that the glibc Node.js and its native modules
need; none has a Debian fix, so no update could remove them. amd64 and arm64
now take the release's musl bundle,
`wekan-<version>-linux-<x64|arm64>-musl.zip`,
which `musl.yml` builds in Alpine with the musl Node.js and the musl sharp,
canvas, bcrypt and argon2, and starts until it answers HTTP 200. Their root is
`scratch` filled by `apk --root --initdb` from `alpine:3.22` with musl,
libstdc++, libgcc, libatomic, CA certificates and tzdata, each with its apk
record so a scanner reads them as the Alpine packages they are; there is no
shell, no apk and no glibc. The docker job waits for the musl bundles and
checks that the Alpine base publishes both platforms. ppc64le, s390x, riscv64,
386 and 32-bit ARM stay distroless glibc. node-patches now also builds
`node-x64-musl` and `node-arm64-musl` in Alpine.
`tests/dockerImageFromBundle.test.cjs`
pins the musl root's packages and that it has no busybox, apk-tools,
alpine-baselayout, libc6, gcompat or bash. The image itself was not built in
this environment, which has no Docker: the first release's docker job and
Artifact Hub's next scan are where the count is confirmed.

</details>

**The FerretDB container** - its shells.

<details>
<summary><a href="https://github.com/wekan/wekan/commit/bec508107f43bb8d5892cf4d11ea12903a0c6d57">FerretDB v1.116.0: mongosh, sh and bash in the FerretDB container again, in Go</a>. Thanks to xet7.</summary>

Since v1.115.0 the FerretDB image is distroless static, which brought its
scanned findings to none but left `docker exec -it wekan-ferretdb mongosh`
and `... bash` with nothing to run. In
[FerretDB v1.116.0](https://github.com/wekan/FerretDB/releases/tag/v1.116.0)
the static `ferretdb` binary is all three, BusyBox-style: it picks what to be
from the name it is started as, and `/usr/bin/mongosh`, `/bin/sh` and
`/bin/bash` are links to `/ferretdb`
([the shells](https://github.com/wekan/FerretDB/commit/a87f3b232fd5659a9a45bf4bb1ecfe81c088543d),
[their links](https://github.com/wekan/FerretDB/commit/1ae1fc1d481b60a429420aee0e4450e1ee80ca54),
[all in /usr/bin](https://github.com/wekan/FerretDB/commit/3ea28b612ac8f160f9f73defd484bfa572ae97ae)).

- **mongosh** is the goja JavaScript engine with the Go driver: `--eval`,
  script files, piped statements and an interactive prompt with history; the
  common `db`, collection and cursor methods, `rs.status()`, `show` and `use`,
  in mongosh's own output. With no address it connects to the FerretDB it
  runs in. Node.js modules (`require`) are not available.
- **sh and bash** are the mvdan.cc/sh interpreter with `ls`, `cat`, `cp`,
  `mv`, `rm`, `mkdir`, `df`, `du`, `ps`, `env`, `grep`, `head`, `tail`, `wc`
  and more built in; any other program is "not available in this image"
  (exit 127). `--build-arg FERRETDB_SHELL=false` leaves the sh and bash links
  out.

The image still has no Node.js, no C library and no C++ runtime: FerretDB's
`tests/docker-runtime.py` and `integration/docker_release_test.sh` refuse any
program that is not `/ferretdb`. The same release requires gorilla/websocket's
newest commit, past GO-2026-6278 (a weak PRNG for the WebSocket mask key, found
by the Quay scanner through statsviz in the debug handler,
[the update](https://github.com/wekan/FerretDB/commit/51b4b1cb0c37480561e70ada7f6509670c0f8fe5)),
and FerretDB's `tests/dependency-floors.py` keeps it there. WeKan's
`docker-compose.yml` takes the newest FerretDB release, so nothing in WeKan
pins a version. [Forgot Password](docs/Features/Login-Page/Forgot-Password.md)
now repairs the database with `docker exec -it wekan-ferretdb mongosh wekan`.

</details>

**Due dates** - when a card turns amber and red.

<details>
<summary><a href="https://github.com/wekan/wekan/commit/3de22209645d6c84af594ff454d40a38335fc90e">When a card turns amber and red is the board's own, in Board Settings / Date</a>. Thanks to BarbossHack and xet7.</summary>

[#6947](https://github.com/wekan/wekan/issues/6947): the colours were fixed -
amber 48 hours before the due date, red at it. Board Settings / Date now has
the hours before the due date a card is due soon (48 until set) and the hours
after it a card is overdue (0 until set), so a board can be grey above 24
hours, amber within them and red when overdue. The card, the minicard and the
checklist items read them (`models/lib/dueDateThresholds.js`); a board admin
sets them with `setBoardDueThresholds`, which refuses anything but 0 to a year
of hours, and they go with a board's WeKan export and import.
`tests/dueDateThresholds6947.test.cjs` and
`tests/playwright/specs/due-thresholds-6947.e2e.js` check the colours, the
refusals and the form.

</details>

and fixes the following bugs:

**Minicards** - how much room a card of the board takes.

<details>
<summary><a href="https://github.com/wekan/wekan/commit/f5b0b754ac77621084a4febdaa1d771411bd49bc">No empty line at the top of every card, and one margin between cards</a>. Thanks to sirup and xet7.</summary>

[#6943](https://github.com/wekan/wekan/issues/6943#issuecomment-7190880990):
with the collapse caret hidden the board was still less compact than before.
The space at the top was the keyboard move buttons: visually hidden, but a 14px
line above every title. They are out of the flow now, 1px until focused, and
still shown and usable from the keyboard. Between two cards the wrapper's 8px
(12px on moderndark) came on top of the card's own 9px; it adds none now. With
the menu hidden the title takes its corner too, a badge strip with no badge
takes no line, and the desktop drag handle stays inside a one-line card.
`tests/playwright/specs/minicard-spacing-6943.e2e.js` measures the board with
the caret and the menu shown and hidden, with and without badges, and fails
without the fix; `tests/minicardControls6943.test.cjs` pins the rules.

</details>

and changes the following releases:

**Snaps** - which are published, and moving a server between them.

<details>
<summary><a href="https://github.com/wekan/wekan/commit/ca473ab225277fa44eccbb990842891597731531">wekan-gantt-gpl is no longer built or published</a>. Thanks to xet7.</summary>

Its users moved to the official `wekan` snap, and
[wekan/wekan-gantt-gpl](https://github.com/wekan/wekan-gantt-gpl) is archived.
Release All, Push Snap to Store, Release All Missing and the repository update
publish only `wekan` and `wekan-ondra`; the manual variant Docker image, the
local release scripts and the build menus offer only `wekan-ondra`, and
`releases/docker-push-gantt.sh` and the `wekan-gantt-gpl` store listing are
removed. The release guards pin the two snaps, and refuse `wekan-gantt-gpl`
wherever a snap name is checked. To move from it, install `wekan` and restore a
backup of the `wekan-gantt-gpl` data into it.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/e8273479b7d742ace41e6743d7958ccb9f2bf8cf">wekan-ondra's page recommends the wekan snap, and one script moves a server to it</a>. Thanks to xet7.</summary>

wekan-ondra is still published; its Snap Store page now recommends the
official `wekan` snap. `migrate-wekan-ondra-to-wekan.sh`
([the guide](docs/Platforms/FOSS/Container/Snap/Snap-Ondra-Gantt.md#moving-from-wekan-ondra-to-wekan))
installs `wekan` from the channel wekan-ondra tracks, refusing one older than
it, sets every setting of wekan-ondra on it, stops and disables wekan-ondra -
they share their ports - and copies its data, wekan's own moved aside. It
keeps wekan-ondra installed, so the move is undone with two commands, and
`--dry-run` only shows what it would do. `tests/snapOndraMigrate.test.cjs`
runs it against a fake `snap` command, and checks that every refusal changes
nothing.

</details>

and updates the translations:

**Translations** - a Bosnian unit that was left in English, and the due date
colours' two hours in every language.

**Languages updated:** 246 languages.

- [Bosnian byte unit in Bosnian, not English](https://github.com/wekan/wekan/commit/bea9281a54bf891cb3c11843a4c51531d51cfd08):
  "Bajtovi" in place of "Bytes", kept by audited-corrections.json. Thanks to
  xet7.

Thanks to above GitHub users for their contributions and translators for their translations.

# v13.33 2026-11-26 WeKan ® release

**In short:** The Docker entrypoint logs **no value read from the environment**
(two GitHub CodeQL alerts). A **board export without archived items** moves a
board to another WeKan without its archive, the **UCS App Center** publisher
works with the distroless FerretDB image again, and **Walloon** is Walloon
instead of French and invented words. Omi gets its Gitea orphan strings in every
language, and the Azure Blob test no longer hangs.

This release fixes the following SECURITY ISSUES found by GitHub CodeQL code scanning:

<details>
<summary><a href="https://github.com/wekan/wekan/commit/254adfd57704330770de5c6defbb6c973ef680e7">The Docker entrypoint logs no value read from the environment, and db-ready no credentials</a>. Thanks to GitHub CodeQL and xet7.</summary>

CodeQL alerts #617 and #618 (`js/clear-text-logging`, high): the entrypoint
printed the port in its "waiting for database" line and the `MONGO_URL_FILE`
path in its error. The same query run locally found two more behind them, the
FerretDB listen address and the `WEKAN_DB` value repeated in its error. Each is
now a fixed sentence that names the variable, not its value, and the query
finds nothing left in `releases/ferretdb/`. And one CodeQL cannot see: the
database probe's reason is also shown on the public "waiting for database" page,
and one driver message names the username of a malformed `MONGO_URL`, so the
URL's username and password are taken out of every message first. There is no
attempt to record in Admin Panel / Problems: this changes what a log line says.
`tests/dockerEntrypoint.test.cjs` runs the probe for real.

</details>

and adds the following new features:

**Board export** - what the export of a board carries.

<details>
<summary><a href="https://github.com/wekan/wekan/commit/3f0647e2d8b962b6974b7b95c75d53c62fa99b83">JSON without archived items, for moving a board to another WeKan</a>. Thanks to Raymond-Voogt and xet7.</summary>

A board export is a complete copy, archive included, so a board moved to
another WeKan brought years of archived cards, lists and swimlanes that had to
be emptied by hand ([#6946](https://github.com/wekan/wekan/issues/6946)). The
export popup now has **JSON (without archived items)**, `?archived=false` at
the JSON and `.zip` export routes. It leaves out the archived cards, lists and
swimlanes, the cards on an archived list or swimlane, and their comments,
checklists and attachments - the reporter's patch left an archived card's
attachment files in the export, because attachments are read by the board,
not by the cards. An ordinary export is still a complete backup.
`tests/exportExcludeArchived.test.cjs` runs the selectors against sample rows
and fails when a whole-board attachment read is left unfiltered; an e2e test
exports through the API with and without the archive, and passes in Chromium.

</details>

and updates the following dependencies:

- [@babel/cli uses glob 14.0.3, past CVE-2026-118773](https://github.com/wekan/wekan/commit/31ab7207922bbea23234f65e6be1dcfbcbd340f2):
  a development tool's glob 13.0.6 kept walking the filesystem after its
  AbortSignal fired; @babel/cli never passes one, and now has WeKan's glob.
  Thanks to xet7.

and fixes the following bugs:

**UCS App Center** - publishing a release to Univention's App Center.

<details>
<summary><a href="https://github.com/wekan/wekan/commit/e42c01c77d506a0fca11d1eccad29cb15311feff">The FerretDB UID check works on the distroless image, so v13.32 can be published</a>. Thanks to xet7.</summary>

The UCS App Center run for v13.32 stopped before uploading the portal draft:
"Selected FerretDB image must use UID 1000". The image does use UID 1000, but
the check ran `docker run --entrypoint id` in it, and the FerretDB image is
distroless: there is no `id` program, so the check failed on every image. Now
the UID is read without running anything in the image - its USER from `docker
image inspect` and, for a user name, the uid from the image's own
`/etc/passwd`. `tests/ucsRelease.test.py` drives it with a distroless-style
passwd, and a negative test fails when the publisher runs `id`, `sh` or another
tool inside an image again.

</details>

and has the following developer-tooling fix:

**Tests** - the Azure Blob storage test.

<details>
<summary><a href="https://github.com/wekan/wekan/commit/586e44739bff21406e43e490b72744cd0d814015">The Azurite test starts Azurite with its own node, so it no longer hangs</a>. Thanks to xet7.</summary>

Azurite's `node_modules/.bin` shim starts with `#!/usr/bin/env node`. Where no
node is on the PATH, Azurite never started, the Azure SDK retried every request
and the suite runner killed `tests/azureBlobAdapter.test.cjs` after 300 s. It
now runs Azurite's script with `process.execPath`: 3 tests in 4 s.

</details>

and updates the translations:

**Translations** - strings for Omi's Gitea folder pages and the board export,
and Walloon corrected.

**Languages updated:** 244 languages.

- [Delete all orphans and Gitea database migration version, in every language](https://github.com/wekan/wekan/commit/0d370b84b1b03e047732270b2cea1a88101c21b4):
  four new strings Omi copies into its catalogs. Thanks to xet7.
- [Without archived items, in every language](https://github.com/wekan/wekan/commit/3f0647e2d8b962b6974b7b95c75d53c62fa99b83):
  the board export's new entry. Thanks to Raymond-Voogt and xet7.

<details>
<summary><a href="https://github.com/wekan/wekan/commit/901d9d0eea579513678867e0280b2e69768a4012">Walloon is Walloon, not French, Catalan or invented words</a>. Thanks to xet7.</summary>

About 1340 of the 5804 Walloon values were French ("Ajouter une checklist"),
Catalan/Occitan or invented ("Esportar la căte", "Mintrepond" for log in, move
and uploaded by alike), spelled with "ă" where Walloon writes "å", left in
English, or translations of an older English text. They are rewritten in
Walloon with the file's own vocabulary, the assignee is "responsåve"
throughout, and every correction is in `audited-corrections.json`, so a
Transifex pull that brings an old value back is repaired. The corrected search
operators keep their old words as aliases. `wa-RR` is Waray-Waray and is
unchanged. `tests/walloonCorrections20261125.test.cjs` fails on French,
invented words, "ă" or a changed placeholder.

</details>

Thanks to above GitHub users for their contributions and translators for their translations.

# v13.32 2026-11-25 WeKan ® release

**In short:** Every bundle, snap and Docker image is **about 220 MiB
smaller**: translations are one copy on the server, and neither a test build's
files, the TypeScript compiler nor Azure's sign-in libraries ship any more.
Languages that are a copy of another, such as en-IT, no longer fail on the
server. Minicards are **compact again**, and their caret and menu can be
hidden; the health checks survive odd data and a nightly **mongodump**. The
Docker image's start no longer logs paths read
from the environment, as **GitHub CodeQL** found, and the documentation says
the license rule plainly: **permissive licenses, no GPL**.

This release fixes the following SECURITY ISSUES found by GitHub CodeQL code scanning:

**The Docker image** - what its start writes to the log.

<details>
<summary><a href="https://github.com/wekan/wekan/commit/af2d29b293043b263577ca37815690b5d39dfcff">The entrypoint logs what happens in fixed words, with nothing read from the environment</a>. Thanks to GitHub CodeQL and xet7.</summary>

CodeQL js/clear-text-logging, alerts 613-618, on
`releases/ferretdb/wekan-entrypoint.mjs`, the Node.js entrypoint of the
distroless image in v13.31: cpu-exec logged the CPU feature list of
`WEKAN_REQUIRED_CPU_FEATURES`, the program's path and the qemu-user path, and
recovery and the rotating backup logged the backup folder's path - all derived
from the environment, which can hold secrets. Now cpu-exec names the
architecture and the program (FerretDB, WeKan (node)), and recovery and backup
say `backup/`, `backup/prev/` or `continuous-restore/` of the data folder.
`tests/dockerEntrypoint.test.cjs` lists what a log line of the entrypoint may
contain and fails on the old code. Nothing is recorded in Admin Panel /
Problems: this changes what a log line carries, and there is no attempt to see.

</details>

and fixes the following bugs:

**Release size** - what every bundle, zip, snap and image carries.

<details>
<summary><a href="https://github.com/wekan/wekan/commit/1cd1be72381b9136f00e34df3443336eabab906e">Translations are one copy, on the server, and a language that is a copy of another loads</a>. Thanks to xet7.</summary>

Every dictionary but English was in the bundle twice: a server asset (140 MiB)
and a client chunk (144 MiB). Now the browser's module for a language is only
the dictionary's hash, and the browser fetches `/i18n/<hash>.json` from the
server's copy, at the page's origin under ROOT_URL's path prefix, kept a year
as private and immutable. The client part of the bundle is 41 MiB instead of
184 MiB. The server's assets were named `<tag>.<hash>.json`, and the build kept
one file per content, so where two dictionaries are the same bytes (en-IT,
en-MY and en-YS are en-BR; en_SG, en_TR and en_ZA are en_AU) the server failed
with ENOENT reading the others. Named by content alone, they share one file.
Checked on a built bundle: a Finnish Chromium gets Finnish from the route.
`tests/i18nAssetServing.test.cjs`, `tests/i18nServerAssets.test.cjs` and the
Playwright spec `i18n-one-copy.e2e.js` pin it.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/21b0131b8c0afb2334cdd8a8af90ea9a0155c834">A test build's client assets no longer ship in a release bundle, 16 MiB less</a>. Thanks to xet7.</summary>

`meteor test` writes the test app's assets to
`public/build-assets-local-test-app-test/`, and `public/` goes into every later
build, so a bundle built after the tests carried them. `bundle-trim.mjs`, which
every release path runs, drops them with their manifest entries.
`tests/bundleTrim.test.cjs` pins it.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/09424fd9ba8e9a2c2afc5d4031d931b4af837792">The TypeScript compiler no longer ships, 23 MiB less: it is named in the bundle and loaded nowhere</a>. Thanks to xet7.</summary>

`releases/prune-unreachable-npm.mjs` had it in its policy and kept it anyway,
because it counts every quoted package name as a reference: a language map's
"typescript", the package.json files inlined into the server bundle, parser
names and i18next's optional peer dependency. For typescript only a load now
counts - `require()`, `import`, `import()`, `module.link()`, `Npm.require()`
or a dependency - and any load still keeps it. The pruned bundle boots and
passes the boards, cards and translations Playwright specs.
`tests/pruneUnreachableNpm.test.cjs` pins both directions.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/de7b622960b7f471e173348bf999ef47364e2062">Azure Blob storage is WeKan's own adapter on @azure/storage-blob, without @azure/identity and MSAL, 36 MiB less</a>. Thanks to xet7.</summary>

The package adapter loaded `@azure/identity` and the MSAL libraries for
Microsoft Entra passwordless sign-in, which WeKan never uses: Admin Panel /
Attachments always gives a connection string or an account key. The new
`server/lib/azureBlobAdapter.js` takes the same settings and keeps the old
answers. WeKan's login with Azure AD is OIDC and is not affected. The
`@azure/msal-node` override for GHSA-xcx6-jx8p-x3h5 went with the package.
`tests/azureBlobAdapter.test.cjs` runs it against Azurite, Microsoft's Azure
Storage emulator; `tests/msalNodeAdvisory.test.cjs` pins that no MSAL package
is locked.

</details>

**Minicards** - the caret and the menu at the top of every card.

<details>
<summary><a href="https://github.com/wekan/wekan/commit/f7c743313b0f21b30dabfeeb14cb5c1a864e99cb">The card actions menu can be hidden like the collapse caret, and the content takes its place</a>. Thanks to sirup and xet7.</summary>

[#6943](https://github.com/wekan/wekan/issues/6943): the collapse caret
already had a row in Board Settings / Card (Card, Show on Minicard: Collapse)
and a tick in the Admin Panel's card fields; the menu had neither. Now it has
both: the row Card Actions under Collapse, a board flag `allowsMinicardMenu`
that a board which never chose reads as on, and the Admin Panel tick. Hiding
section Card on the minicard hides both. With the menu hidden, the labels and
custom fields no longer keep its 84px corner free. The opened card keeps its
own menu. `tests/minicardControls6943.test.cjs` and
`tests/playwright/specs/minicard-controls-6943.e2e.js` pin it.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/15bf9305025c32ac591e2d5c2f6d0c80d349eaf0">The 24px caret and menu no longer make every card taller</a>. Thanks to sirup and xet7.</summary>

v13.31 gave both a 24 x 24 target (WCAG 2.2, 2.5.8). They float on the
title's line, so every minicard grew by about 8px. A -4px block margin takes
the height back out of the line, and the box that is clicked stays 24 x 24:
the UI test measures the card the same height with and without them, and the
axe scan still passes.

</details>

**Admin Panel / Problems** - the data and database health checks.

<details>
<summary><a href="https://github.com/wekan/wekan/commit/b32a736c62a9f84551885eb3c6f1edc7ec86872b">A user's emails or a card's custom fields that are not a list no longer end the data health scan</a>. Thanks to Raymond-Voogt and xet7.</summary>

[#6944](https://github.com/wekan/wekan/issues/6944): `u.emails || []` and
`card.customFields || []` let a single object or a scalar from older or
imported data through, and the first one ended the scan with "object is not
iterable" - 30 of 31 checks never ran. Both are read through `asArray()` now,
as the board members already were. `tests/dataHealth6818.test.cjs` scans such
documents and finds every check run.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/8f27060b4ed2ccdf7ce1d4a58b46398d4a629fdf">A nightly mongodump no longer raises the documents per second problem</a>. Thanks to Raymond-Voogt and xet7.</summary>

[#6945](https://github.com/wekan/wekan/issues/6945): `scannedObjects` counts
every document read by anything, and a dump reads the whole database, so its
interval went over the limit every morning, naming no query. The rate is
reported now only when a collection scan in MongoDB's "Slow query" log of the
same interval explains it, or the log cannot be read; and the scans of
mongodump and mongoexport themselves, named by their appName, are no missing
index. `tests/databaseHealthScans.test.cjs` pins both, with negative cases.

</details>

and has the following developer-tooling fixes:

**Tests** - guards that read the source.

- [The cpu-exec wiring guard reads the entrypoint's named programs](https://github.com/wekan/wekan/commit/524ea6a41e1e4eaa280df747547643b63ef003e2).
  Thanks to xet7.
- [The S3 encryption guard knows the Azure Blob adapter is not S3](https://github.com/wekan/wekan/commit/9f15776df80b7318efcab824154d329ed6916955).
  Thanks to xet7.

**Security downloads** - Artifact Hub's report of the Helm chart.

<details>
<summary><a href="https://github.com/wekan/wekan/commit/ca788de4d701905f7a2e91de9bc0daa0ee9a91e0">A chart version not scanned yet says so, and the newest scanned version is downloaded</a>. Thanks to xet7.</summary>

Artifact Hub scans a new chart version some hours after it is published, and
until then answers its security report with an empty body, which
`releases/sec/download_artifacthub_security.py` reported as "the answer is not
JSON". Now `status.txt` says the version is not scanned yet, and the newest
scanned version is downloaded into `scanned-<version>/` beside it.
`tests/securityDownloadArtifactHub.test.cjs` pins it.

</details>

and reorganises the documentation:

**Licenses** - what WeKan accepts, in plain words.

- [Permissive licenses only - MIT, BSD, ISC, Apache-2.0 and the like - and no GPL](https://github.com/wekan/wekan/commit/e30a3129bb3b57f5f9cb80961cbcdffaa0a9f059):
  the Code of Conduct and the docs say it so; GPL is not used, since it would
  turn the license of the whole program into GPL. Thanks to xet7.

Thanks to above GitHub users for their contributions and translators for their translations.

# v13.31 2026-11-25 WeKan ® release

**In short:** A person can **download everything WeKan holds about them**
and **be erased everywhere**; an operator publishes a **privacy notice, terms
and imprint**, can **require accepting them**, and limits how long records are
kept. Administrators **export their lists as CSV**, see **who downloaded what**,
check a **Compliance** checklist; the pages pass **WCAG 2.2 AA** checks, and
every
release carries a **CycloneDX SBOM**, with **security.txt** from the security
contact. **Problems / Summary** groups **sign-in refusals by reason** with the
fix for each, the **delay after a wrong password** is applied at last, the
**Docker image is distroless**, and the server tests pass again.

This release adds the following new features:

**Privacy and personal data** - a person's right to their data, to have it
erased, and to have it kept no longer than needed (docs/Compliance/README.md,
WP-4 to WP-12).

<details>
<summary><a href="https://github.com/wekan/wekan/commit/29a41bd51c39a1a42eeb63d3e3dd11b6096329d6">Legal pages: privacy notice, terms, cookie notice and imprint, readable before signing in</a>. Thanks to xet7.</summary>

An operator publishes them in Admin Panel / Settings / Legal pages, starting the
privacy notice from a draft built from what WeKan really stores; anybody reads
the published ones at `/privacy`, `/terms`, `/cookies` and `/imprint`, linked
from the login page and from the new Member Settings / Privacy and my data,
which also holds Download my data. The imprint's fields and the privacy
contacts are shown only when filled. Saving is for site administrators and is
in the Audit log. Matomo, when turned on, now never sets a cookie.
`tests/legalPages.test.cjs`.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/7a25e33ca790ef10b8259113a6c0e8f99a721d3d">Download my data: everything WeKan holds about a person, as a ZIP of JSON</a>. Thanks to xet7.</summary>

Member Settings / Download my data and `GET /api/user/export` give the
signed-in person their account without secrets and every row of every
collection the personal-data inventory says holds their data, with a manifest
of what is in the file and what is not, and why. Of a shared board, card or
list only their own part; secrets are removed at every depth. An administrator
can export any account, recorded in the Audit log.
`tests/personalDataExport.test.cjs`.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/5dff6c0ec9b964d96b0ccf1c418f94fd1fc758f8">Erasing a person removes their data everywhere it is kept, on deletion and on anonymisation</a>. Thanks to xet7.</summary>

Deleting an account removed only the account and its board, card and list
memberships; 40 collections kept the person - workload, time entries, sign-in
addresses, sessions, jobs, credentials, notifications, reactions, problem
tallies. `models/lib/userErasure.js` has a rule for each and runs on deletion
and on anonymisation; an invoiced time entry is kept without the person, and
an anonymised account keeps its references. Anonymisation now also removes
every sign-in service, passkeys and sign-in addresses.
`tests/userErasure.test.cjs`.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/176771109ceebe5b2ac5e2edc3b69a5b88c9950e">The audit log, board activities and workload absences each have a retention an operator sets</a>. Thanks to xet7.</summary>

`ADMIN_AUDIT_RETENTION_DAYS` replaces the audit log's fixed year (365 by
default, 0 keeps it, HIPAA sets 2190 or more). `ACTIVITIES_RETENTION_DAYS` and
`WORKLOAD_ABSENCE_RETENTION_DAYS` remove older activity rows and ended
absences, both off by default; a card's change history is never removed.
`WORKLOAD_ABSENCE_TYPE_RECORDED=false` records no sick leave at all. Admin
Panel / Settings / Legal pages shows every personal-data collection with its
retention on this server. `tests/retentionSettings.test.cjs`.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/adf479272ab5be4b48edb0185b62ef53dc037c1e">Every account can be required to accept the current terms and privacy notice</a>. Thanks to xet7.</summary>

Admin Panel / Settings / Legal pages has Require acceptance for the terms of use
and the privacy notice. Until an account has accepted the current version of
each, it sees only the acceptance dialog after signing in, and the server
answers nothing else for it; each new version is asked for again. The accepted
versions are kept on the account, shown in Member Settings / Privacy and my
data and part of Download my data, and the sign-up form has an "I accept"
checkbox meanwhile. The REST API is not gated. The seven new strings are in
every language, and Venetian, Veps and Waray, which had Venda and Walloon in
their legal-pages strings, are now in their own languages.
`tests/legalAcceptance.test.cjs`,
`tests/playwright/specs/legal-acceptance.e2e.js`,
`tests/wrongLanguageCorrections20261124.test.cjs`.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/ea95943687724da1f8982408e62933b2e11f2567">CSV exports of People, Boards, Boards and roles, Security and the Audit log, and one's own sign-in history</a>. Thanks to xet7.</summary>

Export CSV on Admin Panel / People, Problems / Boards, Problems / Security and
the Audit log gives the whole list rather than the page on screen; Boards and
roles is one row per board member with the role, for an access review. Only a
site administrator can download them, every download is in the Audit log, no
password, token or key is ever a column, and a cell a spreadsheet would run as
a formula is written as text. Member Settings / Privacy and my data lists where
the account signed in from. `tests/adminCsvExport.test.cjs`.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/1319f01e17fd155c8f2f3eadc3714c6a1effb05c">The Audit log's Data access tab shows who downloaded what, and AUDIT_LOG_STDOUT=json feeds a SIEM</a>. Thanks to xet7.</summary>

Every export that answers 200 - a board in any format, a chart, a card, every
board, a person's data, an Admin Panel list - is counted in one row per
person, day, kind and target, never a row per download, kept as the audit log
and anonymised on erasure; a test fails when an export route is missing from
it. With `AUDIT_LOG_STDOUT=json` every audit row, security problem and data
access is also a JSON line on stdout, carrying only what the Admin Panel shows.
The admin CSV exports now obey the switch that turns all export off.
`tests/dataAccessLog.test.cjs`.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/eb144f07c9077f55775a1ca4f502a9f8e655ca73">Admin Panel / Problems / Compliance checks the settings the laws and standards look for</a>. Thanks to xet7.</summary>

A read-only checklist: two-factor authentication, idle sign-out, HTTPS with
HSTS, sign-in address retention, audit log retention for HIPAA, the privacy
notice and imprint, the security contact and an encrypted continuous backup.
Each row says OK, Check or For information, shows this server's value and
links to the pane that changes it. `tests/complianceChecks.test.cjs`.

</details>

**Accessibility** - WCAG 2.2 AA.

<details>
<summary><a href="https://github.com/wekan/wekan/commit/292d1db00dd8a82019c8fb7d4bcc288a40292f49">The pages pass axe's WCAG 2.2 AA rules, keyboard focus is never hidden, and a statement draft</a>. Thanks to xet7.</summary>

The axe scan runs the 2.2 rules, and its one finding - the minicard's menu and
collapse targets under 24 pixels - is fixed, as are the contrast and heading
findings on the legal pages, the Compliance pane, the Audit log and Legal
pages, which the scan now visits. A new check fails when a focused control is
hidden behind the header or a popup. Admin Panel / Settings / Accessibility
offers a draft statement with the parts the Web Accessibility Directive asks
for. `tests/accessibilityStatementDraft.test.cjs`,
`tests/playwright/specs/45-axe-accessibility.e2e.js`.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/6a7af5391abc435b5a71a5f9862e4273be15da35">Every Admin Panel pane and the most used popups pass too, at 320 px and with reduced motion</a>. Thanks to xet7.</summary>

A new spec scans every Admin Panel pane and the member, list, swimlane and
card details menus, checks 320 px reflow, and checks that nothing animates when
reduced motion is asked for. What it found is fixed: unnamed inputs and selects
are named by the label beside them, faint descriptions, badges and the default
theme's menu hover pass 4.5:1, small checkbox rows and links are 24 x 24 px,
the member menu's dependency toggles are checkboxes in a proper list, and one
reduced-motion rule in its own CSS layer stops every animation and transition.
`tests/playwright/specs/47-accessibility-everywhere.e2e.js` passes in Chromium,
`tests/accessibilitySpec47Fixes.test.cjs`.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/7697e8250ccb1e14767268ec2a415588e5f667d4">The main tasks work with the keyboard alone, and password managers recognise the sign-in name field</a>. Thanks to xet7.</summary>

A keyboard-only spec signs in with Tab, typing and Enter, opens and closes a
card, and adds cards; it also checks no CAPTCHA and pasting allowed when
signing in (3.3.8), nothing entered twice when adding cards (3.3.7), and the
help button in the same place on every Admin Panel pane (3.2.6). It found the
sign-in "username or email" field without an autocomplete attribute - the one
the account settings asked for never reached the page - which it has now.
`tests/playwright/specs/48-keyboard-only.e2e.js`,
`tests/accountsAutocomplete.test.cjs`.

</details>

**Privacy and personal data, the rest** - what was left on the compliance list.

<details>
<summary><a href="https://github.com/wekan/wekan/commit/92fc9b686aff4ad521f9eb69de450a09f2286246">LOGIN_ADDRESS_RECORDED=false records no sign-in address, and long-disabled accounts can be anonymised</a>. Thanks to xet7.</summary>

`LOGIN_ADDRESS_RECORDED=false` writes no sign-in address down at all; the
lockout still counts failed sign-ins. `USERS_ANONYMIZE_INACTIVE_AFTER_DAYS`
anonymises an account that many days after it was disabled for inactivity,
never an administrator or an account enabled again.
`tests/loginAddressRetention.test.cjs`, `tests/inactiveUsers.test.cjs`.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/77b9bc984ab8a3a4d1af0cefb9872a50714f2008">Problems / Summary says when a newer WeKan is available</a>. Thanks to xet7.</summary>

From the last Check version an administrator ran; WeKan still never asks
wekan.fi on its own. `tests/versionUpdateProblem.test.cjs`.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/77986e1d656be58127740e85244e0656923cb1d3">Emergency access, a hash-chained audit log, a minimum age on sign-up and a records of processing draft</a>. Thanks to xet7.</summary>

Emergency access before Impersonate is kept with its note and e-mailed to
every other administrator. Every audit log row is hash-chained, and a daily
check reports an edited or removed row in Problems / Filesystem integrity.
`REGISTRATION_MINIMUM_AGE` asks a password sign-up to confirm the minimum
age. Admin Panel / Settings / Legal pages drafts the records of processing
from what this server really stores and uses. `tests/emergencyAccess.test.cjs`,
`tests/auditChain.test.cjs`, `tests/registrationAge.test.cjs`,
`tests/ropaDraft.test.cjs`.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/a242275be82d1befa2fa209f7c5782b1141c89e3">Where I am signed in, with Sign out per session, and BACKUP_PASSPHRASE encrypts the backups</a>. Thanks to xet7.</summary>

Member Settings / Privacy and my data lists every session of the account,
each with Sign out, and Admin Panel / People can log an account out
everywhere. `BACKUP_PASSPHRASE` encrypts every Admin Panel backup on disk and
in cloud storage, and a restore decrypts it; a wrong passphrase or a changed
file is refused. Both were run against a live server.
`tests/sessionList.test.cjs`, `tests/backupEncryption.test.cjs`,
`tests/playwright/specs/backup-passphrase.e2e.js`.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/6cde02380ada26748ee651e5a003f6654ececb46">Admin Panel / Attachments / Encrypt encrypts the attachments on disk, at the same addresses</a>. Thanks to xet7.</summary>

While `ATTACHMENTS_PASSPHRASE` is set, the Encrypt pane encrypts or decrypts
every attachment on this server's disk and can encrypt new ones as they
arrive. They are decrypted as they are read - byte ranges too, as the cipher is
AES-256-CTR - so every address, preview and export works as before. Tested
against a live server. `tests/attachmentEncryption.test.cjs`,
`tests/playwright/specs/attachment-encryption.e2e.js`.

</details>

**The Admin Panel** - Problems / Summary as a status dashboard.

<details>
<summary><a href="https://github.com/wekan/wekan/commit/788131193ee52d1ad55039fc28c6dc45c130cc00">Sign-in refusals are grouped by reason, each with its count, latest account and fix</a>. Thanks to Raymond-Voogt and xet7.</summary>

The person signing in still sees the same generic message whatever the
reason, so nobody can tell "no such user" from "wrong password". Each refusal
is recorded with its precise reason: wrong password, unknown user, disabled
account, brake, malformed request, and the LDAP reasons. The LDAP handler
records its reason and then returns its single generic error, including the
two messages that used to name the account. The Summary shows one row per
reason with its count, first and latest time, latest account and address,
the fix and a button to the pane where it is made, and every problem area
lists its three most frequent problems ([#6942](https://github.com/wekan/wekan/issues/6942)).
`tests/loginRefusals.test.cjs`, `tests/ldapAccountBinding.test.cjs`.

</details>

**Security reporting** - where to report a vulnerability, which version is
supported, and what a release is made of.

<details>
<summary><a href="https://github.com/wekan/wekan/commit/1652c86f550d5cf9be6eb5e10888c423343d2550">security.txt from the security contact, a support period, and a CycloneDX SBOM on every release</a>. Thanks to xet7.</summary>

`/.well-known/security.txt` (RFC 9116) is made from the security contact of
Admin Panel / Settings / Legal pages, with Expires 180 days ahead, and answers
404 while none is set. SECURITY.md states the support period: fixes go into
the newest release only. Each release gets `wekan-<version>-sbom.cdx.json`
from `npm sbom`, linked from Admin Panel / Settings / Version, and
`docs/Security/Compliance/README.md` is a guide for operators under GDPR,
HIPAA, NIS2, ISO 27001 and SOC 2. `tests/securityTxt.test.cjs`.

</details>

and fixes the following bugs:

**Search** - operators in every language.

<details>
<summary><a href="https://github.com/wekan/wekan/commit/a2cb9f4416d69a2330c042585df09462bee475b7">An operator whose translation is more than one word works, in every language</a>. Thanks to xet7.</summary>

The search reads an operator as one word followed by ":", so a translated
operator with a space or a stray "|" could never be typed: 450 operator words
in 142 languages, such as "pasgemaakte veld" for customfield in Afrikaans,
did not work at all. Each is now read as the help shows it, and as one word.
Odia's operators are one word each, and its old swimlane word, which did
work, still does. `tests/searchOperatorWords.test.cjs` runs the real parser
with every language's own words.

</details>

**Keyboard** - closing what is open.

<details>
<summary><a href="https://github.com/wekan/wekan/commit/57dbff0abdf84825c6fce3b0b70d983204edd756">Escape closes a popup for a member who turned keyboard shortcuts off</a>. Thanks to xet7.</summary>

With keyboard shortcuts off in Member Settings, Escape closed no popup or menu
at all: the shortcut filter refused every key before it let Escape through.
Escape is not a shortcut but how a popup is closed from the keyboard, so it is
let through first now. Found by the help button's Playwright spec, which
passes now. `tests/escapeWithoutShortcuts.test.cjs`.

</details>

**Privacy and personal data** - accepting the terms, as a browser does it.

<details>
<summary><a href="https://github.com/wekan/wekan/commit/aa9a4ba2eab6d6f3e38ccafdef1b93a53aa2baec">Accepting the terms is kept on the account, and its checkbox can be ticked</a>. Thanks to xet7.</summary>

Running the acceptance in a browser showed that the account schema dropped
every acceptance without an error, so the next sign-in asked again, and that
the global form rules hid the checkboxes of the acceptance dialog, the sign-up
form and the Legal pages switches. Both are fixed, and the gate reads the
requirement again before refusing anything, so one turned off elsewhere blocks
nobody. `tests/playwright/specs/legal-acceptance.e2e.js` passes.

</details>

**Login** - the brake on password guessing.

<details>
<summary><a href="https://github.com/wekan/wekan/commit/4cb1bbfe5753e3c96b82d13617bbe35389320c29">The increasing delay after a wrong password is applied</a>. Thanks to xet7.</summary>

After a wrong password, an address waits 1 second before its next attempt, and
the wait doubles with each further wrong password up to 30 seconds; an attempt
that comes sooner is refused and not counted. It never ran: the server's
startup and the Admin Panel's reload started the lockout with three of its
settings, so the delay's base reached the decision as undefined, which means
"off". Every setting is read from one list now, `models/lib/lockoutConfig.js`,
by both and by the model; a stored 0 still switches the delay off.
`tests/lockoutDelayApplied.test.cjs` reproduces the missing delay and fails
when a place that starts the lockout builds its settings by hand.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/5ba109852133de6c83d9a1fc16b22da4df82bb4d">A sign-in refused by policy is not counted as a wrong password</a>. Thanks to xet7.</summary>

With password login off, a password sign-in was refused, and then the lockout
counted it as a guess and threw its own 403 "Incorrect password" over the
refusal: the person was told the wrong thing, and enough attempts locked the
account because of a setting. Forgot password off and LDAP's password-login
guard did the same. These refusals tell a guesser nothing and are no longer
counted. `tests/loginFailureDecision.test.cjs`,
`server/lib/tests/passwordLoginDisabled.tests.js`.

</details>

**Cards and attachments** - who did it, and how often it is listed.

<details>
<summary><a href="https://github.com/wekan/wekan/commit/5ba109852133de6c83d9a1fc16b22da4df82bb4d">Auto-archive is recorded as the board's admin, not as nobody</a>. Thanks to xet7.</summary>

The hourly scan fetched its boards without their members, so the board actor
was never found and every auto-archive activity had no user.
`tests/boardActor.test.cjs`, `server/lib/tests/autoArchiveCards.tests.js`.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/5ba109852133de6c83d9a1fc16b22da4df82bb4d">An upload is listed once in the card history, not twice</a>. Thanks to xet7.</summary>

The upload hook and the attachment content index each wrote an "added" row.
The index writes its row only for an attachment that has none, and never for
a durable rule copy, whose plan writes it; the hash stays on the attachment.
`tests/attachmentContent.test.cjs`,
`server/lib/tests/storedRuleCopyCard.tests.js`.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/56e1ad0980d7397db3eca3c74419164f1e1c976f">A PDF in the attachment slideshow uses the window again, not a third of it</a>. Thanks to xet7.</summary>

The slideshow's text and archive viewers, given `display: flex` by an id rule
that outranks `.hidden`, showed as two empty white boxes beside every PDF,
image and video: a PDF was 468px wide in a 1600px window.
`tests/hiddenNotOutrankedById.test.cjs` looks for that mistake in every
template. Found in the same run: Problems / API's person links had no name
for a screen reader, and Attachments / Encrypt, reachable without
`ATTACHMENTS_PASSPHRASE`, had no title; seven browser tests that expected the
old behaviour now check the current one.

</details>

**The Admin Panel** - Problems and Attachments, as found while documenting
them.

<details>
<summary><a href="https://github.com/wekan/wekan/commit/7042d228e6bdefd61de2c1a49df015858d20e86d">The Summary counts and repairs the cards of an unknown type that Broken cards lists</a>. Thanks to xet7.</summary>

The Broken cards pane listed a card whose type is not one of the four WeKan
shows, while the Summary's "Broken cards N" and its repair looked only at a
missing board, swimlane or list, so such a card was never counted and never
fixed. "Broken" is one definition now, used by the pane, the count and the
repair, and the repair gives such a card the plain card type.
`tests/brokenCardTypes.test.cjs`.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/ebbfacf43b308f1647ccebb4d423774a783872d4">The Summary names the database, integrity and mail problems by their panes</a>. Thanks to xet7.</summary>

Their lines read "Admin Panel → Problems → database", "integrity" and "mail".
They now say Database problems, Filesystem integrity and Email, as the Problems
menu does, and `tests/problemsSummaryLabels.test.cjs` requires every problem
stream to have the same name on the Summary as in the menu.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/a8c606aeb994a4dcdd8f7f4bb28654f01600a484">The Recovery pane's rule email text says Review resends, marks sent or drops, in every language</a>. Thanks to xet7.</summary>

It said "This report does not retry or cancel delivery", which stopped being
true when Review, Resend, Mark as sent and Drop were added on 2026-09-30.
`tests/ruleEmailRecoveryDescription.test.cjs` fails when a language keeps the
old sentence or does not name its own Review button.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/f510ba59619c5752804121405fea06e3d5a03395">The Problems report tables and the Email pane are in every language, not English</a>. Thanks to xet7.</summary>

Their column names, filter labels and options ("Title", "Archived?", "Show",
"All" ...) and the Email pane's "Email service" and "Enable below email
settings" were English in the code, found by the accessibility spec. 42 labels
use translation keys now, 17 of them new.
`tests/problemsTablesTranslated.test.cjs`.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/76fd0e443453f8b70ef4bed3df7e2c286f623f83">The attachment retention form accepts only the per-run limit the retention uses</a>. Thanks to xet7.</summary>

"At most per run" accepted up to 1000000, and the retention cut anything above
100000 without saying so. The form takes its default and maximum from the
retention itself now. `tests/attachmentRetention.test.cjs`.

</details>

**The Docker image** - distroless: no shell, no package manager, and none of
the Debian packages WeKan never ran.

<details>
<summary><a href="https://github.com/wekan/wekan/commit/130af564c9b88c2915d1038a4bb612da649590d0">The image is distroless, and its entrypoint is Node.js</a>. Thanks to xet7.</summary>

Artifact Hub's Trivy report of v13.30 listed 218 vulnerabilities in
`ghcr.io/wekan/wekan`: 214 in Debian packages - util-linux, login, tar,
coreutils, systemd libraries, sqlite - that WeKan never runs and Debian has
no fix for yet, so no update could remove them. The image is now built on
`gcr.io/distroless/cc-debian13`: glibc, libstdc++, libgcc, CA certificates
and tzdata, then node, WeKan, FerretDB and the MongoDB tools. That base alone
scans at 55 findings, 2 of them HIGH (from 214 and 50); the entry below takes
it further.
Distroless publishes no linux/386, so for 386 the same Debian 13 packages are
assembled into `scratch`, each with its dpkg record so scanners still list
them; the image keeps all seven platforms.

With no shell, `releases/ferretdb/wekan-entrypoint.mjs` replaces
`wekan-entrypoint.sh`: the same backend choice, heap and GOMEMLIMIT, MPTCP
off, `MONGO_URL_FILE`, requested restore and backup, recovery and
waiting-for-database pages, and cpu-exec's qemu-user decision. That fixes a
fault the shell one had since v11.52: it ran `/build/node
sqlite-recovery.mjs`, and the image never had a `/build/node`, so every start
with the bundled FerretDB stopped with status 127. The UCS migration's
launcher and tools, the UCS hook's volume preparation, the MongoDB tool
launchers (now symlinks to `mongo-tools`) and the Nextcloud capability check
use node too. The `wekan` user keeps uid 999. `docker exec -it wekan-app bash`
no longer works; `node` does. The scanned Go libraries of `mongo-tools` are
updated in
[mongo-tools-patches](https://github.com/wekan/mongo-tools-patches/commit/1695d570e5c053be26394825f1fa06323047dbf9),
and the FerretDB image is distroless too, in
[FerretDB](https://github.com/wekan/FerretDB/commit/967f34415bb706eb95d12a4687dce080d9c63f54).
`tests/dockerEntrypoint.test.cjs` runs the entrypoint with stand-in binaries.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/164dd5cdb0b323b3205c46ee0049cdcbc9874c7f">Its base is distroless base-nossl, without libssl and libgomp: 42 findings, none HIGH</a>. Thanks to xet7.</summary>

`cc-debian13` adds libssl3t64 and libgomp1 to glibc, and nothing in the image
loads either: node links OpenSSL 3.5 statically, and sharp, canvas, bcrypt
and argon2 need neither. They were 20 of its 55 findings, both HIGH ones among
them. The image is now `gcr.io/distroless/base-nossl-debian13` with gcc-14-base,
libgcc-s1, libstdc++6 and libatomic1 from Debian 13, each with its dpkg record.
That root, assembled for arm64 from the registry and deb.debian.org, runs node
and loads every arm64 native module of the bundle; Trivy finds 42 findings in
it, 0 HIGH and 0 fixable.

</details>

and has the following developer-tooling fixes:

**Tests** - the Meteor server tests run, and pass.

<details>
<summary><a href="https://github.com/wekan/wekan/commit/e39e4a12007736ef92eb190e8a5b516e311721e0">The Meteor test build no longer runs out of memory</a>. Thanks to xet7.</summary>

In test mode the 170-190 MB client bundle was compiled a second time for the
legacy browsers, which no test uses, and V8 ran out of memory. `build.sh` and
`npm test` pass `--exclude-archs web.browser.legacy,web.cordova`, and set
`METEOR_WATCH_FORCE_POLLING=true` because Meteor 3.6's watcher does not honour
`.meteorignore` and walked all of `.tools`. `tests/testBuildMemory.test.cjs`.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/5ba109852133de6c83d9a1fc16b22da4df82bb4d">All 699 server tests pass, from 693 with 6 failing</a>. Thanks to xet7.</summary>

The four faults behind them are the Login and Cards and attachments entries
above; the sixth expected null where Meteor 3's findOneAsync answers
undefined for "not found", and accepts either now.

</details>

- [Browser tests: closing a form that already closed itself is no failure](https://github.com/wekan/wekan/commit/599c284d2a575f6e5c095172561b38bf51382629). Thanks to xet7.

**Security downloads** - Artifact Hub's report of the Helm chart, beside
GitHub's alerts.

<details>
<summary><a href="https://github.com/wekan/wekan/commit/87b0638da1f84e1ae9ae26a76eb3ee47a2f6381d">The whole Artifact Hub security report is downloaded too</a>. Thanks to xet7.</summary>

`releases/sec/download-artifacthub-security.sh` saves the Trivy report Artifact
Hub makes of every image the chart names
([helm/wekan/wekan](https://artifacthub.io/packages/helm/wekan/wekan)) to
`.tools/log/sec/_artifacthub/`, with a file per image and a SUMMARY.md of every
vulnerability with its installed and fixed version. The API is public, so it
needs no login; `download-github-security.sh wekan` runs it too.
`tests/securityDownloadArtifactHub.test.cjs`.

</details>

and reorganises the documentation:

**Feature docs** - one folder per topic, as GitHub shows it.

<details>
<summary><a href="https://github.com/wekan/wekan/commit/7e1f9e89eb5e534250c4cabe440ceec1ae822849">Every feature topic is one folder under docs/Features, with README.md as its main page</a>. Thanks to xet7.</summary>

The General/ level is gone, its topics moved into the folders of the same
name; accessibility is one folder; every folder opens on GitHub with its
README.md; the 73 "Moved" forwarding pages are deleted and every link goes to
the final page; docs/Features/README.md has the website's feature overview.
`tests/docsFeaturesLayout.test.cjs` checks the layout and that every relative
link in the docs resolves.

</details>

and updates the following translations:

**Omi** - the strings of its new Gitea folder buttons.

**Languages updated:** 232 languages.

- [Omi's job progress strings in every language](https://github.com/wekan/wekan/commit/b7ea0843dced253cb694f6d109e5b39ccaa46db4). Thanks to xet7.
- [Omi's Test the token and Stop strings in every language](https://github.com/wekan/wekan/commit/fc3ce327661bddd1af0e418bc286efb6cac0b291). Thanks to xet7.

**Wrong-language words** - each locale in the language its tag names.

**Languages updated:** 25 languages.

<details>
<summary><a href="https://github.com/wekan/wekan/commit/60d49c0435ebe6316e66e713360fb4ff4b97e9e1">Wrong-language and wrong-meaning words replaced in 25 languages</a>. Thanks to xet7.</summary>

Neapolitan and Sicilian that were Italian, Luxembourgish that was German,
Macedonian that was Bulgarian, Latvian with Lithuanian letters, Venetian that
was Zulu; a Serbian board was "списи" (records) and a card "предмет", an
Estonian board "juhatus" (a management board), a Punjabi and Odia swimlane
was swimming. Search operator words, date formats and values earlier reviews
pinned were kept. `tests/wrongLanguageCorrections20261124b.test.cjs`.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/b0d785e305d45a09d59c1fffc6a8b6b41b120694">The last wrong-language words in Shona, Maltese, Odia, Luxembourgish, Serbian and Venetian</a>. Thanks to xet7.</summary>

Shona and Maltese help texts that were half English are in Shona and Maltese,
a Maltese card is karta; Odia words split by English are whole again and its
full stop is the danda; the Luxembourgish whiteboard is no longer the board's
"Tafel"; Serbian names All Boards the same everywhere; and three Spanish
values in Venetian are Venetian.

</details>

Thanks to above GitHub users for their contributions and translators for their translations.

# v13.30 2026-11-23 WeKan ® release

**In short:** The **wekan-ondra** and **wekan-gantt-gpl** snaps are published on
every architecture the wekan snap has, on all four channels, and each **Snap
Store page** shows what is new in the newest release. **Time tracking**
works again on imported cards whose spent time was stored empty, and the
**Admin Panel recovery list** no longer fills up with old cancelled
notifications.

This release adds the following new features:

**Snap** - the two older snap names on every architecture, and what is new on
the store pages.

<details>
<summary><a href="https://github.com/wekan/wekan/commit/d041debbe98895e074d6c2889c96f3317188185d">wekan-ondra and wekan-gantt-gpl on every architecture wekan has, on all channels</a>. Thanks to xet7.</summary>

The two variants had amd64 and arm64 only: the `snap-variants` job builds those
natively, and `snap-launchpad`, the only builder of armhf, ppc64el, s390x and
riscv64, built only the `wekan` name. Each `snap-launchpad` leg now makes both
variants from the wekan snap it just built (`releases/snap-rename.sh` changes
the name and title, nothing else), releases them to stable, candidate, beta
and edge, and attaches them to the GitHub Release. Push Snap to Store fills in
each missing architecture of a variant from the release's wekan snap, instead
of only when a release has no variant at all. Release All Missing expects them
from v13.30 on, not for older releases: completing an older one after a newer
one would upload an older version as the highest revision and take stable
back to it. i386 stays without a snap: only core18 still has an i386 base.
`tests/snapVariantsAllArches.test.cjs` runs the new download step against a
fake release.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/fada1fac12f369f49c0eb92ab1c0958f89163e70">The Snap Store pages show what is new in the newest release</a>. Thanks to xet7.</summary>

The Snap Store has no API for a revision's own changelog - the dashboard's "Add
changelog" is a web form only. So Push Snap to Store puts "What's new in WeKan
v<version>", the release's In short paragraph linking its changes at the tag,
at the top of the wekan, wekan-ondra and wekan-gantt-gpl listings with
`snapcraft upload-metadata` and the existing `SNAP_AUTH`. The page text is kept
in `releases/snap-listing/<snap>.md`; edit it there. wekan's feature list alone
is 4047 of the 4096 bytes a description may have, so it is cut at whole lines
and ends with a link to the whole file. The title, summary, license and icon go
back as the store has them. Only for the newest release, and a failure does not
fail the push. `tests/snapListingWhatsNew.test.cjs` runs the update with fake
tools.

</details>

and fixes the following bugs:

**Time tracking** - logging time on imported cards.

<details>
<summary><a href="https://github.com/wekan/wekan/commit/c54e70f777d06cb6b44d1083382b933e36bac67b">Time can be logged on imported cards whose spent time was stored as null</a>. Thanks to Raymond-Voogt and xet7.</summary>

The board import stored `spentTime: card.spentTime || null`, and MongoDB and
FerretDB both refuse the `$inc` that logs time on a null, so every such card
failed with "Cannot apply $inc to a value of non-numeric type" - 429,620 cards
on the server that reported it ([#6940](https://github.com/wekan/wekan/issues/6940)).
The WeKan and CSV importers now store a Number. The Cards and Boards
`before.update` hooks turn an `$inc` of a stored non-number into the `$set` of
the sum (`models/lib/spentTime.js`) - not the update pipeline the report
suggested, which FerretDB v1, Minimongo and allow/deny refuse. The startup step
`spenttime-null-repair` resets the nulls already stored to 0. Checked against
FerretDB: the bare `$inc` and the pipeline are both refused, the hook's `$set`
and the repair work. `tests/spentTimeNullSafe.test.cjs` pins the helper, the
importers and that nothing in the tree writes a null spentTime again.

</details>

**The Admin Panel** - its activity-notification recovery list.

<details>
<summary><a href="https://github.com/wekan/wekan/commit/c2602fcd8670379343b92f1d2cd768cd45672b59">The recovery list shows cancelled notifications only while they are recent</a>. Thanks to Raymond-Voogt and xet7.</summary>

A cancelled activity notification is a permanent receipt, kept so a delayed
writer cannot recreate its payload, and the recovery report listed every one
ever written. With expired notifications cancelled automatically, the list grew
into dozens of pages of old rows that hid the recoverable ones
([#6941](https://github.com/wekan/wekan/issues/6941)). Pending notifications are
always listed; cancelled receipts only while their activity is newer than
`ACTIVITY_NOTIFICATION_RECOVERY_CANCELLED_DAYS` (default 14, `0` lists none).
Only the list is shortened, no receipt is removed.
`tests/activityNotificationRecoveryRetention.test.cjs` pins the selector and
that the report stays read-only; the integration suite runs it on a database.

</details>

and has the following developer-facing changes:

**Security tooling** - the Hall of Fame against the published advisories, and
the advisories in the security download.

<details>
<summary><a href="https://github.com/wekan/wekan/commit/75b5e38df95ca640384e089914220adb5739b193">OidcRaceBleed is accounted for, and every Hall of Fame update fills in missing GHSAs and CVEs</a>. Thanks to meifukun and xet7.</summary>

GHSA-6944-p22h-3qpx, the OIDC login race of meifukun's report, was published
with no Hall of Fame row; its fix was already in v9.97
([#4897](https://github.com/wekan/wekan/issues/4897)), and the row is on
wekan.fi now. The security inventories count it, guarded by
`tests/oidcLoginStateIsolation.test.cjs`, and OIDCBleed now maps to the test
that guards it. CLAUDE.md and AGENTS.md: every Hall of Fame update compares the
published advisories with it - a GHSA without a row gets one, an assigned CVE
replaces "CVE requested", an advisory that is not public is named.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/b0c9ef955c091ed86065663e3ef5ab41e686cb47">The security download saves the Advisory Database, dependency advisories and the organization's advisories</a>. Thanks to xet7.</summary>

`releases/sec/download-github-security.sh` now also writes each GHSA's entry in
the global GitHub Advisory Database, the reviewed advisories that affect the
exact package versions of the dependency graph, and every advisory of the
organization in one list. `--no-advisories` skips them.
`tests/securityDownloadScript.test.cjs` runs it against a stand-in `gh`.

</details>

**Maintainer instructions** - CLAUDE.md and AGENTS.md, for keeping TODO.md and
the Hall of Fame current.

<details>
<summary><a href="https://github.com/wekan/wekan/commit/3153d750480f3f31bcf4b9eadce81170a9ed5ef7">Every TODO.md update checks every item for being done, and done items leave it</a>. Thanks to xet7.</summary>

An item is checked against the code, git, the issue and the store, not its
wording: done and not released moves to the Upcoming section, done and
released is removed, partly done is shortened. A published security advisory
leaves TODO.md whole, the wait for its CVE number too. The first run removed
five items already done and released in v13.28 and v13.29.

</details>

- [The published advisories are read to the last page when the Hall of Fame is compared with them](https://github.com/wekan/wekan/commit/1e1970d6bf5232cdf312d53fbc51f5d0482337c3). Thanks to xet7.

Thanks to above GitHub users for their contributions and translators for their translations.

# v13.29 2026-11-23 WeKan ® release

**In short:** **EVERYTHING** tests now run one stage and one worker at a time by
default, so a full test run no longer runs the machine out of RAM; the
two-worker mode stays available when asked for.

This release has the following developer-facing changes:

**Running all tests** - EVERYTHING one by one by default, two workers only when
asked for.

<details>
<summary><a href="https://github.com/wekan/wekan/commit/4dde05662ff82a5d2f959feeaa29f0d87ec67660">The Tests menu has EVERYTHING one by one as option 1 and EVERYTHING two-worker as option 2</a>. Thanks to xet7.</summary>

`build.sh` and `build.bat` list the one-by-one run first, so the option picked
most often is the one that does not exhaust memory. The guards that pin the
menu's order, `tests/buildScriptParity.test.cjs` and
`tests/dbConformanceWiring.test.cjs`, follow, with the reason.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/5471f416e1fa539f872a53ebfa2a54df646dd549">A bare --run-everything runs one stage and one worker at a time</a>. Thanks to xet7.</summary>

Two Playwright workers per browser ran the machine out of RAM, so a bare
`./build.sh --run-everything`, `build.bat --run-everything` and
`releases/run-everything.sh` now default to one by one. The two-worker mode is
still there when it is named. `tests/buildScriptParity.test.cjs` pins the
default in all three.

</details>

Thanks to above GitHub users for their contributions and translators for their translations.

# v13.28 2026-11-23 WeKan ® release

**In short:** A board can be a **Shop** with invoices and order email, the
**Admin Panel** can be
limited to chosen addresses, all **webhooks** can be turned off at once, the
**Cloud Panel** exists only in a
Cloud Admin container with the `CLOUD` variable (**CloudPanelBleed**), a forged
bounce report can no longer stop email (**BounceBleed**), and every setting that
turns something off is **refused on the server**. The **audit log**, **sign-in
address retention** and a **personal-data inventory** begin the missing law and
standard features, and every **feature page** of the docs has one shape.

This release fixes the following CRITICAL SECURITY ISSUES:

**[BounceBleed](https://wekan.fi/hall-of-fame/bouncebleed/)** - a forged
bounce report stopped email to any address.

<details>
<summary><a href="https://github.com/wekan/wekan/commit/81ca7b868bfc9c06f3246fe988981b0f87158ffe">A forged bounce report no longer stops email to any address</a>. Thanks to crypto-nidh and xet7.</summary>

POST `/api/inbound-email` needs no secret by default, and every email it got
was first checked for being a delivery status notification: one forged DSN
naming any address was recorded as a hard bounce, which stops every email
WeKan sends there - invitations, notifications, password resets - and only an
administrator could undo it ([GHSA-7w85-38ph-c96v](https://github.com/wekan/wekan/security/advisories/GHSA-7w85-38ph-c96v),
also filed as GHSA-2wcc-f289-3r95 and GHSA-735h-p955-fwxp). A bounce is now
recorded only from a transport that proves who sent it: the webhook with its
secret configured and matched, SES after its SNS signature is checked, an IMAP
mailbox WeKan signs in to, and the Sandstorm grain mailbox. Elsewhere it is
refused with 403, makes no card or comment, and shows in Admin Panel /
Problems as BounceBleed. `tests/bounceBleed.test.cjs` requires every receiver
to say whether it may carry a bounce and nothing to record one around the
gate; `inboundEmailRoute.tests.js` posts the advisory's DSN over HTTP.

</details>

**[CloudPanelBleed](https://wekan.fi/hall-of-fame/cloudpanelbleed/)** - any
WeKan administrator could make the server connect to internal MongoDB servers.

<details>
<summary><a href="https://github.com/wekan/wekan/commit/ac856dd38fc7cadd5d09a74d3f85a03585d4b3cd">The Cloud Panel exists only with the server's CLOUD variable, with its Cloud Admins, customer login and support boards</a>. Thanks to xet7.</summary>

Any site administrator of any WeKan - also a customer's own container, where
the customer is the administrator - could set the Cloud Panel Domain from the
browser and save a customer domain with a MongoDB host and credentials of
their choosing, which the server then connected to. Now the panel exists only
when the server has `CLOUD=<its domain>`; it cannot be set or changed from the
browser or the API, a stored value has no effect, and every Cloud Panel method
and the one place that connects to a given database refuse without it, shown
in Admin Panel / Problems. The Cloud Admins are that container's
administrators, in Admin Panel / Cloud, and may be limited to chosen IPv4 and
IPv6 addresses. A customer signs in with the password of their own WeKan,
checked against its database, and sees their invoices, support chat and
tickets - a WeKan board per domain where they are Comment only.
`tests/cloudPanelGate.test.cjs` fails when any `MongoClient` is built from
given data outside the gate. [Docs](docs/Features/Admin-Panel/Cloud-Panel.md).

</details>

- [No REST API at the Cloud Panel's address for a request without a login](https://github.com/wekan/wekan/commit/ed7aa2264209e1f0a40ba7f28b41c06de5bf37d6). Thanks to xet7.
- [A customer signs in as username_customerdomain, so one username can be a customer at many domains](https://github.com/wekan/wekan/commit/bdaad563ac68ce3ec6f558b99a970c90e6a2b13f). Thanks to xet7.

**Settings that turn something off** - refused on the server, not only hidden
in the browser.

<details>
<summary><a href="https://github.com/wekan/wekan/commit/24be123ee56ac546037be77ee01f7766d4688fe3">Password login disabled and forgot password disabled are refused on the server</a>. Thanks to xet7.</summary>

`PASSWORD_LOGIN_ENABLED=false` only hid the form: a DDP or REST password login
still worked. Now every password-service sign-in, `POST /users/login` and
Meteor's `forgotPassword` are refused (LDAP keeps its own login), and the
attempt is shown in Admin Panel / Problems. A follow-up refuses the request
before any lookup, so the answer no longer told a right password from a wrong
one. [Docs](docs/Features/Admin-Panel/Settings-Enforced-On-Server.md).

</details>

- [The login method refuses a password request before any lookup while password login is off](https://github.com/wekan/wekan/commit/47fc873e1d3e65d64fef31049d8bb77bc218d508). Thanks to xet7.
- [Own account deletion and username change follow their settings on the server, and the last admin stays](https://github.com/wekan/wekan/commit/57a24eb8ba321198ecee62df53fddc9b53d0b1d9). Thanks to xet7.
- [An unticked feature of Admin Panel / Settings / Features is refused on the server](https://github.com/wekan/wekan/commit/68dcfd14fef672cc025cae3bc84385a24dcceacb). Thanks to xet7.
- [Disable all import also refuses the Trello API, iCalendar and Scrum transfer imports](https://github.com/wekan/wekan/commit/c5b3b597e8f07e9c58ae9664563de9dd37ed6a0f). Thanks to xet7.

and adds the following new features:

**The attachment slideshow** - more kinds of files, and only what is on the
screen is read.

<details>
<summary><a href="https://github.com/wekan/wekan/commit/6d842a5e2fe7242ade92ca19e2ce5a4f9081485d">The attachment slideshow shows Markdown, CSV, code, iCalendar, Outlook .msg, tar and OpenDocument files</a>. Thanks to xet7.</summary>

The slideshow showed images, PDF, video, audio, plain text, ZIP listings and
docx/xlsx/pptx. It now also shows, with viewers loaded only when such a file
is opened (`client/lib/attachmentRichViewer.js`):

- Markdown (`.md`) formatted, through WeKan's own `+viewer`, so an attached
  file follows every setting a card description does;
- CSV and TSV as a table (papaparse), the first 1000 rows;
- source code and JSON coloured by highlight.js - an HTML or SVG source file is
  shown as text, never run;
- iCalendar (`.ics`) events and tasks, with WeKan's iCalendar reader;
- Outlook `.msg` headers, text and attachment names, with WeKan's reader;
- tar, tar.gz and `.tgz` file names (fflate, with an inflate limit and header
  checksums);
- OpenDocument text, spreadsheets and presentations (`.odt`, `.ods`, `.odp`)
  as headings, paragraphs and tables.

Everything a file contains reaches the page as text. Whether a file opens is
now one answer, `attachmentCanPreview`, shared by the card, the board's version
control view and the history table, whose own copy of the list had lost ZIP.
`tests/attachmentRichViewer.test.cjs` drives each viewer in jsdom, with
negative tests for binary files, refused downloads, gzip bombs, damaged tar
headers and oversized OpenDocument content; `attachment-rich-preview.e2e.js`
opens each kind in Chromium and checks that nothing in the files ran.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/d6652f19b748aaf5fac0bf68fb3588b10ba63907">The slideshow reads only what is on the screen, with no row or size limit</a>. Thanks to xet7.</summary>

The text-like viewers read a whole file (up to 32 MB) and showed at most 1000
rows or 2048 names. Now only what is on the screen is fetched and only that is
in the page (`client/lib/attachmentWindow.js`). Text, logs, CSV/TSV, code, and
JSON and Markdown larger than 256 KB are read through HTTP Range requests: the
scrollbar is the whole file, so dragged to the middle it shows the middle and at
its end the last row. ZIP lists its names from the central directory, ZIP64 too,
without downloading an entry. tar and tar.gz, iCalendar and OpenDocument are
read
in order as far as they are scrolled - infinite scroll downwards - as compressed
data cannot be read from its middle; an OpenDocument's `content.xml` is the only
part read. In Chromium, `attachment-rich-preview.e2e.js` opens a 150,000-row CSV
and
finds only ranges fetched and only a screenful of rows in the page.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/cd74045a9f453527c6f6eea2ba36bd75c3f955ac">Outlook .msg and OpenDocument are converted once, a piece at a time, into rows read a screen at a time</a>. Thanks to xet7.</summary>

Their content is scattered through the file - a Compound File's sectors, a
ZIP's compressed `content.xml` - so they cannot be read a row at a time as they
are. The first time one is opened, the server reads it from its own storage in
64 KB byte ranges, never whole (of a `.msg` only the sector tables; an
attachment's data never), and writes what it finds as rows with an index in
`attachment-previews/` under the files root
(`server/lib/attachmentPreviewStore.js`).
The slideshow fetches only the rows on the screen, and its scrollbar is exactly
the rows. The parts are served at `/cdn/storage/attachments/<id>/preview-meta`,
`-index` and `-rows` after every check the original has; one preview takes at
most 512 MB of disk, and it is removed with the attachment.

</details>

**Attachments** - searchable inside, and checked against their content.

<details>
<summary><a href="https://github.com/wekan/wekan/commit/b335c5df0718e10f064706de293237926de196d1">Each gets a SHA-256 and plain search text, checked on every read and searched by Filter, Search and Search All Boards</a>. Thanks to xet7.</summary>

When it is added - or, for an older one, when it is first read whole - an
attachment gets `contentHash` (SHA-256, size, time) and its plain search text
with the time it was made: text, Markdown, CSV, code, JSON, HTML and e-mail as
text, PDF and Office through the document extractor, `.msg` and OpenDocument
from their slideshow rows. Its "Added" card history row carries the hash. A
whole read hashes the bytes on their way out: a missing hash is stored, a hash
the card history knows (an earlier version an undo or restore brought back)
gets a new hash and search text, and anything else is a warning in Admin Panel
/ Problems. Filter, the board's Search and Search All Boards find a card by its
live attachments' text, never sent to the browser.
`attachment-content-search.e2e.js` finds a file three ways, changes it on disk
and reads it. [Docs](docs/Features/Cards/Attachments/Attachment-Search-And-Integrity.md).

</details>

**The card details window** - its width.

<details>
<summary><a href="https://github.com/wekan/wekan/commit/9372148915cff7824b64e06fca337d696e51e3df">It remembers the width each user drags it to, and an admin sets the default as a percentage</a>. Thanks to rmb82 and xet7.</summary>

[\#6939](https://github.com/wekan/wekan/issues/6939): every card opened at
520px however often it was widened. The dragged width is now kept per user -
the profile, or a cookie for a reader who is not signed in - and Reset width in
the card menu or a double-click on the handle forgets it. Admin Panel /
Settings / Appearance / Card details default width is a percentage of the
browser window, 30 to 95, at least 520px. The card opened as a popup takes the
same width; mobile and maximized cards do not. A resize that ended with the
mouse outside the card closed it; it no longer does.
`card-details-width.e2e.js` drags the real handle in Chromium.
[Docs](docs/Features/Cards/Card-Details-Width.md).

</details>

**Hosting** - the Meteor 3 Docker scripts, and the Cloud Admin container.

<details>
<summary><a href="https://github.com/wekan/wekan/commit/b530f5c1a42aceb803adb02b4ae3d44f652a7005">One menu, build.sh, for every script - run here or on a server over SSH</a>. Thanks to xet7.</summary>

`docs/Platforms/FOSS/Container/Docker/Meteor3/build.sh` lists every script of
the directory in groups and asks each one's parameters. Its `settings.ini`
names the server - a host of `~/.ssh/config` such as `c2` - and the directory on
it; with a server set, the scripts are copied there and run over `ssh -t`, so
the machine the menu runs on keeps no passwords.
`tests/meteor3BuildMenu.test.cjs`
plays the server with a fake ssh.

</details>

- [CLOUD on every platform: the Dockerfile, start-wekan, every docker-compose file and the Snap](https://github.com/wekan/wekan/commit/f4439cb285562ed3c4cca3439b41a664fdec86c4). Thanks to xet7.

**Shop** - a board's cards as a web shop.

<details>
<summary><a href="https://github.com/wekan/wekan/commit/04436a739da5d0f1c5326253c4c92310c4fdb983">Board View / Shop: the products on the cards as a web shop, with a cart and a checkout</a>. Thanks to xet7.</summary>

A card in a list on sale whose price custom field holds a number is a product,
its labels are the categories. A visitor fills a cart and orders; the order is
a card on a private Orders board, numbered `ORD-<year>-<number>`, with the
lines, totals with VAT, the payment method and its reference. A public board
can show the Shop instead of the kanban, as it can show the Website.
[Docs](docs/Features/Board-Header/Board-Views/Shop.md).

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/493af449982c808b11e4d9e3ff138c635e05cc2a">Board Settings / Shop: open the shop, map the cards to products, choose the Orders list and the payment methods</a>. Thanks to xet7.</summary>

The payment methods are the ones Budget and billing already has - SEPA QR, bank
barcodes, Swish, Pix, UPI, PayPal.me, crypto addresses, cash and the rest - with
the QR code or barcode made for the order's total. No card gateway or outside
account is added. [Docs](docs/Features/Board-Sidebar/Board-Settings/Shop.md).

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/8892734fa987d89c0f455464dfdf7def84488850">Every Shop setting is enforced on the server, and refused attempts are in Admin Panel / Problems</a>. Thanks to xet7.</summary>

Only a board admin saves the settings, and the Orders list must be on a private
board they also administer. An order's prices come from the cards, never from
the browser; a changed price or stock refuses the order, and orders are rate
limited per connection, address and shop.

</details>

- [Products, cart, totals and orders computed from the cards](https://github.com/wekan/wekan/commit/0aa3d0b9d67330670e51bb118dae44fa40eaca8a). Thanks to xet7.

<details>
<summary><a href="https://github.com/wekan/wekan/commit/c7b48bce2f106e97a8cb2e4343a2544b59023887">An order is also a Budget and billing invoice, the buyer gets a confirmation email, and a board copy closes its shop</a>. Thanks to xet7.</summary>

With Budget and billing on, an order becomes an invoice numbered as billing
numbers them, with the order's payment reference, and the order card names it;
an order that fails takes the invoice and the stock back with it. The buyer is
sent the order, its totals and how to pay in their own language, which a Board
Settings / Shop tick can turn off; a failed send is in Admin Panel / Problems
and never fails the order. A copied board's shop is closed and has no Orders
list, so it cannot send orders to the original's.

</details>

**The Admin Panel** - who may use it, and the webhooks.

<details>
<summary><a href="https://github.com/wekan/wekan/commit/7f1226454209424d534326e499918a7e26206d74">Allowed addresses: from any other address the admin pages and the admin REST API refuse</a>. Thanks to xet7.</summary>

Admin Panel / Settings / Privacy and security takes IPv4 and IPv6 addresses
and ranges. From any other address a site administrator is an ordinary member
on the server: every admin method, publication and REST API answer refuses,
their own boards keep working, and the attempt is in Admin Panel / Problems.
A list without the saver's own address is refused, and
`ADMIN_PANEL_ALLOWED_IP_ADDRESSES` on the server wins over it (`any` turns it
off) as the way back in. [Docs](docs/Features/Admin-Panel/Admin-Panel-Allowed-Addresses.md).

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/d2b40f64df9eb4a7e3e4655e2b2fc646f72a2e3f">Turn off all webhooks: the server sends none and refuses to add or change one</a>. Thanks to xet7.</summary>

One tick in Admin Panel / Settings / Features. Board, global, two-way, Sync,
login and bot webhooks send nothing, adding or changing one is refused from the
browser and the REST API and shown in Admin Panel / Problems, and the stored
webhooks stay for when the tick is taken off. Queued notifications wait and are
sent then. ntfy, CalDAV and the email-to-card address are not webhooks and stay.

</details>

- [Every webhook screen is hidden while they are turned off](https://github.com/wekan/wekan/commit/c90bbbcd30feaf0861ef25e241050ade0728381c). Thanks to xet7.
- [Problems / All webhooks: every webhook, its board, owner and contents, with secrets masked](https://github.com/wekan/wekan/commit/df16bc55de63cbd35bab15276e6259da9bf958eb). Thanks to xet7.

**Laws and standards** - what GDPR, NIS2, ISO 27001 and the others need, added
where WeKan lacked it. [Gap analysis](docs/Compliance/README.md).

<details>
<summary><a href="https://github.com/wekan/wekan/commit/377a7b3abc87257a6a9a11dc468cbd1a556e6b24">Audit log: the Admin Panel's own collection writes and user anonymisation are recorded</a>. Thanks to xet7.</summary>

The Admin Panel saved settings, announcements, translations and the access
settings through Meteor's collection methods, which the audit log did not see.
Those writes, and anonymising a user, are now recorded with who did it and when.

</details>

- [Audit log: Account settings and the table visibility modes too](https://github.com/wekan/wekan/commit/94c598dd6bacca3fb0e52b079bdd6da1a94fd18a). Thanks to xet7.

<details>
<summary><a href="https://github.com/wekan/wekan/commit/02baa650feef415248abe055f9284881e48483f5">Sign-in addresses expire: LOGIN_ADDRESS_RETENTION_DAYS, default 365 days</a>. Thanks to xet7.</summary>

The addresses an account signed in from, the accounts behind an address and the
short-password logins were capped in number but kept forever. Once a day an
entry last used before the limit is removed; an address in use stays, and 0
keeps everything as before.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/bfd83d09b606b5fce72f2d4f3fa673f00227dd87">Personal-data inventory: every collection classified, with a generated Data-Inventory.md</a>. Thanks to xet7.</summary>

All 185 collections, 128 holding personal data, each with its categories,
purpose, retention and what erasure does to it. A test fails when a new
collection is not classified, and lists the collections erasure does not
clean yet, for the complete erasure that comes next.
[Inventory](docs/Compliance/Data-Inventory.md).

</details>

- [Compliance: rows 2.1 and 2.2 point at the personal-data inventory](https://github.com/wekan/wekan/commit/70769674d6b1775ab83adc5270f194aefc5d0bf3). Thanks to xet7.

and fixes the following bugs:

**Import** - a .zip as a new board.

<details>
<summary><a href="https://github.com/wekan/wekan/commit/a7cd22f94ca17a5702fa7f0c81e439c2df03cebc">A .zip that becomes a new board, and a Trello API import, run as the importing user</a>. Thanks to xet7.</summary>

POST `/api/import/zip?newBoard=1` - All Boards / Import of a WeKan .zip, and
"Import many boards" - answered 500 for every archive that named people:
`trackImport()` starts the import at once, and only the await of its promise
was inside the importer's method context, so `Meteor.userId()` threw. The
Trello API import job had no context at all. Both now start inside it;
`tests/importZipUserContext.test.cjs` requires that of every caller, and
`gitea-backup-wekan-import.e2e.js` imports a .zip as a new board.

</details>

**Sign-in** - Sign in with Apple.

<details>
<summary><a href="https://github.com/wekan/wekan/commit/dfbd1a6d187d4a0f1552b3694e3cc29891735d3b">Sign in with Apple: response_mode=form_post, and the claims read from the ID token</a>. Thanks to xet7.</summary>

Apple has no userinfo endpoint, its access token is opaque, and it requires
`response_mode=form_post` for the name and email scopes; WeKan decoded the
access token and sent no response mode. Now Apple's address reads the claims
from the ID token and sends form_post (`OAUTH2_RESPONSE_MODE` and
`OAUTH2_CLAIMS_IN_ID_TOKEN` for other providers); a setup made from the old
docs keeps working. Not yet tried against Apple's servers.

</details>

**Boards and cards** - found while documenting the features.

- [The calendar offers a day click and a drag only to who may write on the board](https://github.com/wekan/wekan/commit/705f12e754166d6c74bd3cb047180463f811bbe4). Thanks to xet7.
- [Changing only a label's due date is saved](https://github.com/wekan/wekan/commit/64ed51246720fe154fe70e384dc791f2bbb2914c). Thanks to xet7.
- [The card count shows from more than N cards, the permanent delete hint names Settings / Delete in every language](https://github.com/wekan/wekan/commit/80b70100bb08671497495705b0c1b5387506b7eb). Thanks to xet7.

**Metrics** - the /metrics address allowlist.

- [The allowlist is read under the name every platform sets](https://github.com/wekan/wekan/commit/22bfe054bbbdf18b0e05aea95961ae68af325203). Thanks to xet7.
- [Both allowlist names are read where the environment check sees them](https://github.com/wekan/wekan/commit/db43260918fc7978c86ee39ff1017e01977b15c8). Thanks to xet7.

and has the following developer-facing changes:

**The security download** - `releases/sec/download-github-security.sh` and its
build logs.

<details>
<summary><a href="https://github.com/wekan/wekan/commit/689d53815215e47d90da767911f7fc578c2e9c05">The newest build logs too, to fix failing builds from the files</a>. Thanks to xet7.</summary>

Per repository, `<datetime>/builds/` now holds the newest GitHub Actions runs
and, for every workflow whose newest finished run failed, each failed job's
log and its last 200 lines; SUMMARY.md lists the failing workflows first, with
their failed jobs and steps. `--builds N` looks at the N newest runs, 0 at
none.

</details>

- [A build log the log endpoint refuses is read through gh run view, and why it failed is kept](https://github.com/wekan/wekan/commit/4599e34518a20da55a996e6da9b93a69f9293fa1). Thanks to xet7.

**Tests** - guards that followed the changes above.

- [The Meteor 3 menu's fake ssh gets the server directory from the environment](https://github.com/wekan/wekan/commit/3c6427cbfd590ae9f7d19568220e172f06d66fde). Thanks to xet7.
- [BounceBleed is a guarded Hall of Fame vulnerability](https://github.com/wekan/wekan/commit/e5bfcf0d531a769ce8a13bf263b81f6d980a2c62). Thanks to crypto-nidh and xet7.

- [CloudPanelBleed is a guarded Hall of Fame vulnerability](https://github.com/wekan/wekan/commit/3690697c567ece0e2fda8ae2cc406fa5342c2d7e). Thanks to xet7.
- [Playwright: settings enforced on the server, called from the page the way the hidden button would](https://github.com/wekan/wekan/commit/94c0ee643748cfaa4264f327346d281288d5681a). Thanks to xet7.
- [Mocha: the feature gate test turns the admin preview off for itself](https://github.com/wekan/wekan/commit/f6dcb7aadeedd0ac46e63ca66d61008d71775376). Thanks to xet7.
- [The suites the earlier fixes broke: the hint's tests, the calendar guard, the OIDC quirks, tag stripping](https://github.com/wekan/wekan/commit/4364c7d0084800a0abfda06499b3a2e47d4b4420). Thanks to xet7.
- [Starred pages: the comment says what toggling does](https://github.com/wekan/wekan/commit/2dbc2a30bec2bbc86a47ca72da1cff079e0f4325). Thanks to xet7.

- [Shop: tests of the products, the prices, the settings and the orders, and of what is refused](https://github.com/wekan/wekan/commit/0d74e6ec25a8d7f976cbb69f1a5c34763036cf25). Thanks to xet7.
- [Shop: a product tile strips tags until none is left](https://github.com/wekan/wekan/commit/3a4e8899573ce745f4ed0d49afde3e646ae06c86). Thanks to xet7.
- [Shop test: the Problems keys are escaped whole when matched](https://github.com/wekan/wekan/commit/f5181faf779aef0db4da7e51e580094556de0554). Thanks to xet7.
- [Personal-data inventory: table cells escape backslashes, and the shared-description guard knows it only names collections](https://github.com/wekan/wekan/commit/bad1407412c37dae2a94880eead4a66e8454c863). Thanks to xet7.
- [Personal-data inventory: its generator is in the build-script guard, and the scan escapes a whole name](https://github.com/wekan/wekan/commit/e039e1716ae6f70193bda5cd4e7e70edb5f4ca22). Thanks to xet7.

- [Shop tests: the invoice, the confirmation email and the board copy, and what each must never do](https://github.com/wekan/wekan/commit/1083b52a3602219a8adda299ddcb0e1820a9ec5e). Thanks to xet7.

and has the following documentation:

**Feature pages** - every page under `docs/Features/` in one shape: what it
is, read more, how to use it, how its numbers are calculated, how it works,
and its commits; checked against the code, which corrected many pages.

- [Import / Export guides and notes](https://github.com/wekan/wekan/commit/99ab728ff98562f60ad8bf4c8890c75e96da81ec). Thanks to xet7.
- [Import / Export index, List sync and recovery](https://github.com/wekan/wekan/commit/4c86108dcb58a79aeba8dc0dc80d8b00a3635b8e). Thanks to xet7.
- [Outgoing Webhooks](https://github.com/wekan/wekan/commit/85c057de8c1d73b9e6c5c7d2a1291c35175f1ab1). Thanks to xet7.
- [Card and Board View settings, Archive, Labels, Filter and Members](https://github.com/wekan/wekan/commit/8f5a091b222eca0e21b85b6e45525e8033cfb57f). Thanks to xet7.
- [Card actions](https://github.com/wekan/wekan/commit/942d1f022c83f32a667a51e73400dcc94725457a). Thanks to xet7.
- [Board Settings](https://github.com/wekan/wekan/commit/9e01b2db1aa25d68f4948d7a6e71977d5188c64d). Thanks to xet7.
- [Card features](https://github.com/wekan/wekan/commit/bfa07485182a7188210ad190784821abe3d2cb71). Thanks to xet7.
- [General: Translations](https://github.com/wekan/wekan/commit/681927309e81917c86aba4a3824361cfacab340b). Thanks to xet7.
- [General: Translations: the review and audit notes keep their content and get their commits](https://github.com/wekan/wekan/commit/e16e698b5c284d4818132f194f7c3ffc33584c71). Thanks to xet7.
- [Card attachments, custom fields and dates](https://github.com/wekan/wekan/commit/3e6a5fdf5e35e41317b21596b6ebedebee3f9f2a). Thanks to xet7.
- [Admin Panel index, URLs, validation, Who sees what and Attachments](https://github.com/wekan/wekan/commit/75f02d9c32b0253600729d9ca2094ad8d22b135b). Thanks to xet7.
- [Cards](https://github.com/wekan/wekan/commit/407ad71e28c819358eb36997dec88d4879bbd9b5). Thanks to xet7.
- [General: Email](https://github.com/wekan/wekan/commit/a65fe52a2dd678cdd0593b395b84b528de813eaa). Thanks to xet7.
- [General: Accessibility](https://github.com/wekan/wekan/commit/17fdad790a980b2fb248a19b061e7b95a67d976d). Thanks to xet7.
- [General: Theme](https://github.com/wekan/wekan/commit/6bb55652ece420f6fec567a71897f066ccb90c06). Thanks to xet7.
- [Import / Export formats Super-Productivity to monday-com](https://github.com/wekan/wekan/commit/f4264cf7a9de67e84b1b38ad9ee5c3f0ccea4598). Thanks to xet7.
- [Import / Export formats Microsoft-To-Do to Slack](https://github.com/wekan/wekan/commit/6e7cd35edaa37d329e79f5fa0cf831d4fbf4d006). Thanks to xet7.
- [Import / Export formats Google-Tasks to Microsoft-Teams](https://github.com/wekan/wekan/commit/bea184b2ea337039880403ce7ff14f7cd618d983). Thanks to xet7.
- [Import / Export formats Asana to Google-Takeout](https://github.com/wekan/wekan/commit/80b45a4c58c63c1caba0da110d257373316806d8). Thanks to xet7.
- [General: the editor, Markdown, dependencies, filenames and drag and drop: what each is, how to use it, how its numbers are calculated, how it works, and its commits](https://github.com/wekan/wekan/commit/688760a4029e95ab114a6c2fa2b3cf32cab29739). Thanks to xet7.
- [Login Page](https://github.com/wekan/wekan/commit/124b61f286a9cfacdab74be89889b12a309f4bd0). Thanks to xet7.
- [Login Page](https://github.com/wekan/wekan/commit/2f9fb01ff16e2c53d199ddc46f7a95f1601f1137). Thanks to xet7.
- [Admin Panel / Settings](https://github.com/wekan/wekan/commit/90e1da878d8100113f4cffd1435a425f427c8a7e). Thanks to xet7.
- [Member Settings](https://github.com/wekan/wekan/commit/87a283cb291fa424e6834b8275fa1ef94ee3188e). Thanks to xet7.
- [Features index and the menu audits: what the index is, how to use it, and the commits](https://github.com/wekan/wekan/commit/49666d2abbd7e570e2a7ea26c954c03cb4ff71f2). Thanks to xet7.
- [Billing: what the feature is, how to use it, how its numbers are calculated, how it works, and its commits](https://github.com/wekan/wekan/commit/150a470e580f1acdd2e32161d1f7b6772c75efe8). Thanks to xet7.
- [Workload: what the feature is, how to use it, how its numbers are calculated, how it works, and its commits](https://github.com/wekan/wekan/commit/910239b53faeb29199da5c2982c197ca9306d106). Thanks to xet7.
- [Board header and board views](https://github.com/wekan/wekan/commit/9e97f5119dff091f816ca9ef1ffab0567bcd1c74). Thanks to xet7.
- [Admin Panel / People](https://github.com/wekan/wekan/commit/c9b297d9766c9cc55384e62627f6c3282fe86b72). Thanks to xet7.
- [Login Page](https://github.com/wekan/wekan/commit/74717ea829228f6761f5d67c014c5b0085606ae8). Thanks to xet7.
- [Admin Panel / Problems](https://github.com/wekan/wekan/commit/acd6c500e5348c5c80b61b46dcf588aed24347d6). Thanks to xet7.
- [General: History, Undo, the Table Page, Multi-Selection, links and notifications: what each is, how to use it, how its numbers are calculated, how it works, and its commits](https://github.com/wekan/wekan/commit/a8d9e271fe530d7a2a806f2c10ca189a1d261ade). Thanks to xet7.
- [Header bar](https://github.com/wekan/wekan/commit/a28cd22db784e74aad1df09f9eb700ce5a77ea42). Thanks to xet7.
- [All Boards](https://github.com/wekan/wekan/commit/601c04504e0180cc293c2a5c85cff94e69eacf0d). Thanks to xet7.
- [Rules](https://github.com/wekan/wekan/commit/174debbeeaa19cc2f78037991e7826fb5cd711cd). Thanks to xet7.
- [Board views](https://github.com/wekan/wekan/commit/33a3e2f8a3fa6677f8327519f1b82a40f03cb462). Thanks to xet7.
- [Scrum](https://github.com/wekan/wekan/commit/698b65b94ae8d39a3b6ff04fc99a3e072f242871). Thanks to xet7.
- [Board charts](https://github.com/wekan/wekan/commit/193baae902e726794f6ccd37c76f7f312b77a4c3). Thanks to xet7.
- [Admin Panel / Problems, API to Durable operations](https://github.com/wekan/wekan/commit/89af889874eddacd43c396b0b068863b46fb55ef). Thanks to xet7.
- [Admin Panel / Problems (Files to Performance)](https://github.com/wekan/wekan/commit/c66af0e134cff5e0f43df7b16c05db4d4b257b2f). Thanks to xet7.
- [Lists](https://github.com/wekan/wekan/commit/4a016735cbf1be7db6e9c02b05b623567bf43913). Thanks to xet7.
- [General](https://github.com/wekan/wekan/commit/d89485879323e8c2d64b4472880f6cab3714df05). Thanks to xet7.
- [Pages](https://github.com/wekan/wekan/commit/70d767208d58d39a6c0de7fb28858f1932e9c68e). Thanks to xet7.
- [Swimlanes](https://github.com/wekan/wekan/commit/77dc56591d16a0be7cb1fd9580cd3f8cf4d8e103). Thanks to xet7.

**Laws, standards and the new features** - and the pages of this release.

- [Shop: the order as a Budget and billing invoice, the confirmation email, and a board copy](https://github.com/wekan/wekan/commit/9d44b3f3e2290cdcd3009028f784ba38007ae870). Thanks to xet7.
- [Admin Panel allowed addresses](https://github.com/wekan/wekan/commit/030a9e4a295df0ba444590b3e62dcf89facc22ee). Thanks to xet7.
- [Turn off all webhooks, and Admin Panel / Problems / All webhooks](https://github.com/wekan/wekan/commit/6fbbb83cd26500d9e943c6ffee65bb22b6639358). Thanks to xet7.
- [Shop: in the feature list, the newest features, and the commits that built it](https://github.com/wekan/wekan/commit/9e8bdc5381f4b5f5c959c711cfd72dc4524bf91e). Thanks to xet7.
- [Compliance - laws and standards against what WeKan has, with the official sources](https://github.com/wekan/wekan/commit/98b8a76bca3f919a7c0d1c011c96ba2357355d8e). Thanks to xet7.
- [Settings enforced on the server - what each disabling setting refuses, and what is display only and why](https://github.com/wekan/wekan/commit/7377724b6bd88f4b9e684bf9d46d6b09885c753b). Thanks to xet7.
- [the Cloud Panel with CLOUD=<its domain>, its Cloud Admins, customer login, support boards, allowed addresses and no REST API](https://github.com/wekan/wekan/commit/2beb52cea864098923fd05977480931fbe84eb42). Thanks to xet7.
- [Docs: the attachment slideshow - which files are shown, and how much is read](https://github.com/wekan/wekan/commit/53c0fbeba0aee9b4f0da335bd3dd22ed5546e97e). Thanks to xet7.
- [README: attachment search and integrity, the slideshow, the card details width](https://github.com/wekan/wekan/commit/d7af7a3a665ee006bc0cb9188311c1274152ea3a). Thanks to xet7.

and updates the following translations:

**Card details width** - its four new strings.

**Languages updated:** 245 languages.

- [Card details width in every language](https://github.com/wekan/wekan/commit/9372148915cff7824b64e06fca337d696e51e3df). Thanks to xet7.

**Cloud Panel** - its new strings.

**Languages updated:** 246 languages.

- [The Cloud Panel's new strings in every language](https://github.com/wekan/wekan/commit/04c5b399aa51002c4d819a8d8d57263adee6496c). Thanks to xet7.
- [The Cloud Panel's support board in Bosnian and Tigre](https://github.com/wekan/wekan/commit/55ed7065ff84bd9e59db3ae35691c37ca412656a). Thanks to xet7.

**Shop** - its new strings.

**Languages updated:** 232 languages.

- [The Shop's 38 new strings in every language](https://github.com/wekan/wekan/commit/136fdebf969071d371b94c5b7646b10fb43a925a). Thanks to xet7.
- [The Shop's confirmation email and its setting in every language](https://github.com/wekan/wekan/commit/9f22d02b5dd5cb734a241c591a39b7eab98fd13f). Thanks to xet7.

**The Admin Panel** - its allowed addresses and the webhook switch.

**Languages updated:** 244 languages.

- [Allowed addresses in every language](https://github.com/wekan/wekan/commit/7f1226454209424d534326e499918a7e26206d74). Thanks to xet7.
- [Turn off all webhooks and the All webhooks report in every language](https://github.com/wekan/wekan/commit/cdf4da3d8d383d41835b371a8e9251fef1b6b99f). Thanks to xet7.

Thanks to above GitHub users for their contributions and translators for their translations.

# v13.27 2026-11-22 WeKan ® release

**In short:** **CodeQL** alert #611 is fixed: the **autolink rules** find the
links already in a card's text in linear time, so a description built of
thousands of brackets no longer takes seconds to render.

This release fixes the following SECURITY ISSUES found by GitHub CodeQL code scanning:

<details>
<summary><a href="https://github.com/wekan/wekan/commit/25e9d02517afe3b3334a6b6e6329dc29e343ff62">Alert #611: autolink rules find existing links in linear time</a>. Thanks to GitHub CodeQL and xet7.</summary>

`npm-packages/autolink/externalLinkRules.js` found the markdown links and
`href` values it must not rewrite with `/\[[^\]\n]*\]\([^)\n]*\)/g` and
`/href\s*=\s*("[^"]*"|'[^']*')/gi`. Both restart at every `[` (or `href="`)
and read to the end each time, so card text is quadratic work: 200,000 `[`
took 25 seconds (js/polynomial-redos, CWE-1333). One hand-written scan now
finds the same spans, with every "next `]`, `)` or quote" position computed
once. An admin's rule whose token starts with `{number}` had the same shape
on a long run of digits, and now starts only where a run begins.

`tests/externalLinkRules.test.cjs` fuzzes 3,000 texts against the two old
expressions to show the spans are unchanged, and times text built to make
them quadratic. The negative test finds no such span pattern in any autolink
module and times the other autolinks on the same text. Nothing is logged to
Admin Panel → Problems: long text is ordinary input, so there is no attempt
to tell apart from use.

</details>

Thanks to above GitHub users for their contributions and translators for their translations.

# v13.26 2026-11-22 WeKan ® release

**In short:** New **Workload and capacity**, **Budget and billing** and **Cloud
Panel** pages: hours against working time, each board's cost and margin with
**expenses**, **fees**, **quotes** and **invoices** in **PDF**, **Excel** and
**e-invoice**, and many customer domains merged into one WeKan. WordPress,
Ghost, Blogger and static sites import and export under **Website**, and a
public board can show itself as a **website**. The **Venda** and **Klingon**
translations hold only their own language, the move and copy pickers show names
without numbers (#6135), and unused code is removed.

This release adds the following new features:

**Workload and capacity** - hours against each person's working time, across
boards.

<details>
<summary><a href="https://github.com/wekan/wekan/commit/165dfa3c1676f6069d456ead021fa0db69f92e22">Workload and capacity page: load per person and week, with absences, holidays and allocations</a>. Thanks to xet7.</summary>

User menu → Workload and capacity (`/workload`) shows, week by week, the
estimated hours (a new card field, set beside the time spent) and Scrum story
points of the cards assigned to each person, across every board the viewer is
an active member of, against that person's working time: hours per week, work
percent and working days, less absences and public holidays. A week over
100 % is red. A board's admins allocate a share of a member's time to the
board for a period, or a role before anybody is named (a placeholder row).
The server computes the report; public boards and assigned-only boards are
left out, and somebody else's absence is dates only. Admin Panel → Features
turns it off. `tests/workload.test.cjs` and `tests/workloadAccess.test.cjs`
pin the rules and who may do what, and a Playwright spec drives the page. See
[Workload](docs/Features/Workload/Workload.md).

</details>

**Budget and billing** - what a board's work costs, and invoices of it.

<details>
<summary><a href="https://github.com/wekan/wekan/commit/604b3dbe84c17d11af722826741866c8953e91b3">Hourly rates, a budget against cost and forecast, and invoices of the hours spent</a>. Thanks to xet7.</summary>

User menu → Budget and billing (`/billing`), for a board's admins: hourly
rates per member and a board default, a budget of money and/or hours, and
the cost of the time spent, the work still to do and the forecast against it,
in red when over. Invoices bill the billable hours not invoiced yet (a card
can be marked not billable), numbered per year, with the statuses draft,
sent, paid and void; they print alone and download as CSV. Money is integer
cents; only board admins and site administrators see it; nothing is
published. `tests/billing.test.cjs`, `tests/billingAccess.test.cjs` and a
Playwright spec pin it. See [Billing](docs/Features/Billing/Billing.md).

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/13b0d5fe37d5ff73e109e06a4fdc21418497e273">Time by day, invoices of a period, payment codes, PDF, SVG, Excel and e-invoice</a>. Thanks to xet7.</summary>

A card's Time popup lists its time by day - the day, the hours, who logged
them, a note - and Log time adds an entry on a day. The card's total stays
what the timers, the REST API, the imports and the reports read; whenever it
changes the server records the difference as an entry of that day. An
invoice covers a period: the billable entries of it that are on no invoice
yet, per card and person, at that person's rate, so nothing is billed twice;
voiding or crediting frees them. Payment codes follow their published
standards and are checked against the standards' own examples: SEPA EPC QR,
the Finnish bank barcode (Code 128 C), Finnish and ISO 11649 RF references,
the Swiss QR-bill, Swish, Pix, UPI, Bitcoin BIP 21, PayPal.me and payment
links. An invoice downloads as PDF, SVG, Excel, CSV and a UBL 2.1 Peppol BIS
Billing 3.0 e-invoice, with QR codes and barcode as vectors. Also: the
invoicer's details, VAT and reverse charge, due dates and penalty interest,
payments, partial payment and overdue, and credit notes. Nothing is sent to
any payment service. `tests/timeEntries.test.cjs`,
`tests/paymentCodes.test.cjs`, `tests/ublInvoice.test.cjs`,
`tests/invoiceFiles.test.cjs` and the billing suites pin it, and the
Playwright spec invoices a period and downloads the PDF and SVG.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/37bc16e1e5f4c5f248e7aca9a779e4fc5cc5d8d2">Amounts in each currency's own decimals, and payment codes of more countries</a>. Thanks to xet7.</summary>

Money had been kept in cents for every currency, so 1000 JPY was 100000 and
1.500 KWD could not be written. `models/lib/currencies.js` now holds the ISO
4217 minor unit of each currency - none for JPY, KRW, VND, CLP and ISK,
three for KWD, BHD, JOD, OMR, TND, IQD and LYD - and rates, budgets,
payments and every invoice file use it. New payment methods, each from its
published specification: PromptPay, PayNow, VietQR and FPS as EMVCo QR codes,
Czech SPAYD, Polish ZBP, Hungarian MNB, Serbian NBS IPS, Danish FI +71, and
Ethereum and Litecoin; each requires the currency it is for. References add
the Belgian structured +++ reference, the Norwegian KID and the Swedish OCR.
`tests/regionalPaymentCodes.test.cjs` checks them against the standards'
examples and billing in JPY and KWD.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/d88662d69c212650a7ed5d0ab82d69262a2c6690">Expenses, fixed fees and retainers, approving time, cost rates and margin, and quotes</a>. Thanks to xet7.</summary>

What a professional services automation system has besides time and
invoices. Expenses - travel, materials, a subcontractor - with a markup, on
a card and a person, spend the budget and go on the next invoice once. Fixed
fees are billed once from their day and retainers every month to their end;
a board can be a fixed price that bills no time. With approval on, only time
a board admin approved is invoiced, and the card's Time popup shows the
decision. A cost per hour gives the board its cost, unbilled work and margin.
Quotes price the work still to do, and accepting one can make it the budget.
Invoices and quotes fill in the board's customer. `tests/billing.test.cjs`,
`tests/billingAccess.test.cjs`, `tests/invoiceFiles.test.cjs` and
`tests/ublInvoice.test.cjs` pin it, and a Playwright spec drives it.

</details>

**Workload and capacity** - utilization and skills.

<details>
<summary><a href="https://github.com/wekan/wekan/commit/d88662d69c212650a7ed5d0ab82d69262a2c6690">Billable utilization against a target, and placeholders that list who has the skill</a>. Thanks to xet7.</summary>

Under each person, the billable hours they logged against the hours they
had, red under their own target. Skills with levels 1 to 5 are part of a
person's working time; a placeholder that needs a skill lists the people
with it at that level or better, the most free hours first.
`tests/workload.test.cjs` and `tests/workloadAccess.test.cjs` pin it.

</details>

**Cloud Panel** - hosting many WeKan customer domains from one place.

<details>
<summary><a href="https://github.com/wekan/wekan/commit/240f0dad935cba56618346fa0781ac1e72159af6">Customer domains, their databases, CloudFlare, Caddy, invoices and chat, and many WeKans merged into one</a>. Thanks to xet7.</summary>

Admin Panel / People / Cloud names the Cloud Panel Domain and its
SuperAdmin, as Weddy's Cloud Panel does. At that domain, `/cloud` keeps the
customer domains in a table: each has its own WeKan container and MongoDB
database, or shares this WeKan as an Organization claiming the domain.
Import into this WeKan merges a domain's own database into this one, its
accounts matched by e-mail address, so ten containers and ten databases
become one of each. The SuperAdmin records the hosting invoices, which each
customer sees with whether and when they were paid; a chat per domain takes
earlier Rocket.Chat and SandChat conversations. CloudFlare DNS records and
Caddy routes are written from the table. The panel answers only at its own
domain; passwords and the CloudFlare token never reach a browser.
`tests/cloudPanel.test.cjs` and `tests/cloudPanelAccess.test.cjs` pin it.
See [Cloud Panel](docs/Features/Admin-Panel/Cloud-Panel.md).

</details>

**Website** - websites as boards, and boards as websites.

<details>
<summary><a href="https://github.com/wekan/wekan/commit/2e8549032ea4b44e90a96eb53a4e1941f53a5261">Import and export WordPress, Ghost, Blogger, static and HTML sites; the board as a website</a>. Thanks to xet7.</summary>

A new Website group in Import and Export reads and writes WordPress's WXR
and REST JSON, Ghost, Blogger, a Markdown site of Hugo, Jekyll, Eleventy or
Astro, a plain HTML site or Medium's export, and reads Substack's. Pages
and posts become cards by status, with their content as Markdown, labels,
comments and images. Board View / Website shows the board as that website,
built from its own cards and attachments, and a public board can open in
it, so visitors see the site at the board's address. No script of a site
reaches a card, and none of a card reaches an exported site.
`tests/websiteFormat.test.cjs` and a Playwright spec pin it. See
[Website](docs/Features/Board-Sidebar/Board-Settings/Import-Export/Website/Website.md).

</details>

- [The comment-stripping loop and the script checks as the code guards read them](https://github.com/wekan/wekan/commit/fcc8f19fe41a3b73e6d6ce8290e3450338bf7d14). Thanks to xet7.

and fixes the following bugs:

**Budget and billing, Workload and the Cloud Panel** - faults their own tests
found, on a real database and in the browser.

<details>
<summary><a href="https://github.com/wekan/wekan/commit/d88662d69c212650a7ed5d0ab82d69262a2c6690">Crediting an invoice works on a real database</a>. Thanks to xet7.</summary>

The invoice schema allowed draft, sent, paid and void but not credited, so
the credit note's update of the invoice was refused by collection2; the
tests ran on in-memory collections that check no schema. A test now reads
the schemas and requires every status, line kind and decision the server
writes to be one of them.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/d88662d69c212650a7ed5d0ab82d69262a2c6690">The workload report uses each person's own working time</a>. Thanks to xet7.</summary>

`capacityOf` validated the stored document, with its `_id` and `userId`, as
if it were a form; the unknown fields failed it, and the report fell back to
37.5 hours a week for everybody. It now reads only the capacity's own fields.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/1032b472f3264e82c1cb860e59ebda3719f374ef">Saves show their result, the Cloud Panel's forms render and invoice PDFs print</a>. Thanks to xet7.</summary>

Running the pages' Chromium specs through `build.sh` found five faults. Budget
and billing read the current template data inside a promise, where there is
none, so nothing refreshed after a save; it uses its own instance's data, and
refreshes only the saved board without the spinner and without running into
the rate limit of the board list. Workload's refresh showed the spinner that
replaces the capacity form, so its "saved" note never stayed; the spinner is
for the first load only. The Cloud Panel passed functions to its forms as
`done=done`, which Spacebars calls, so the forms got a result instead and did
not render. The app-wide form styles hid the checkboxes of all three pages.
And pdfkit looked for its standard font in the bundle and failed; it is given
the bundled font. `tests/templateDataInPromise`, `spacebarsFunctionArgs` and
`nativeCheckboxesShown` find each shape anywhere in the client.

</details>

**Website** - the board shown as a website at its public address.

<details>
<summary><a href="https://github.com/wekan/wekan/commit/fd7836e99cd93b7bd01d71845ceebffa1701cb9d">A visitor who never chose a view sees the board's own default view</a>. Thanks to xet7.</summary>

The browser's fallback, Swimlanes, was handed to the view resolver as if the
visitor had chosen it, so a public board set to Website showed its kanban to
everybody. Only a view somebody chose overrides the board's default now;
`tests/boardViewSettings` pins it.

</details>

**Attachments** - the attachment REST API.

<details>
<summary><a href="https://github.com/wekan/wekan/commit/b3a1ba762c5d05f12ad6a1a6d4d7747c3f076e29">Copy and move answer a JSON body again</a>. Thanks to xet7.</summary>

`express.json()` in `server/apiMiddleware.js` reads a JSON body before any
route runs, and the attachment routes then waited for a request end that had
already happened; copy and move answered only at their 30-second timeout. The
parsed body is handed to the routes' own listeners.
`tests/attachmentApiParsedBody` fails when a server file waits for a body a
parser may already have read.

</details>

**Checklists** - copying one to another card.

<details>
<summary><a href="https://github.com/wekan/wekan/commit/131260b5bc531f7cbd6eb691ecd582a4d00e6d6f">Copy Checklist copies again</a>. Thanks to xet7.</summary>

A copy carried the author's `userId`, which the insert hook stores but neither
schema has, and the server refused it, so Done did nothing. The copy builders
leave it out, and `tests/checklistTemplateCopy` requires every field of a copy
to be in its schema.

</details>

**Menus and accessibility** - group headings and the Board View menu.

<details>
<summary><a href="https://github.com/wekan/wekan/commit/91fea6e50df62a0faa13f22fe6f17d5ab633f5da">Group headings are readable and the Board View menu fits the window</a>. Thanks to xet7.</summary>

The Import list's and the Board View menu's group headings had 4.48:1
contrast where small text needs 4.5:1; they are darker. Long option menus are
up to 1200px wide, four columns on a 1280px screen, so the grouped Board View
menu no longer runs below a 720px-high window. Two browser tests follow
renamed labels: "Memory usage", and Taiga's Blocked on the card's flow field.

</details>

**Move and copy pickers** - how boards, swimlanes and lists are named in them.

<details>
<summary><a href="https://github.com/wekan/wekan/commit/bc5bf3c25edef7063f5bbf706611944719e06473">Board, swimlane and list options show the name without a number in front</a>. Thanks to mimZD and xet7.</summary>

Issue [#6135](https://github.com/wekan/wekan/issues/6135) was closed by
[an earlier fix](https://github.com/wekan/wekan/commit/fe4d2a56f2ab1f147faa683980bdbbe3b7593268),
which took the "3. " prefix out of the card move/copy popups and added a
`boardOptionLabel()` helper that nothing called. The list move/copy picker, the
multi-selection move/copy picker, the
add-list position select and the restore-from-archive pickers kept
`{{add @index 1}}. {{title}}`, so a board whose name starts with a digit was
still hard to read there and typing a name's first letter did not jump to it.
They now show the name alone; the unused helper and the Blaze helpers `add`
and `increment`, which only those numbers used, are removed.
`tests/optionLabelsStartWithName.test.cjs` pins the pickers to their names and
fails on any option in the tree whose label starts with an index number.

</details>

**Brute-force lockout** - when it is configured in Meteor.settings.

<details>
<summary><a href="https://github.com/wekan/wekan/commit/7f9fc2e9573b0854eec90b37147861a8293a1566">The lockout starts when Meteor.settings configures it</a>. Thanks to xet7.</summary>

The wekan-accounts-lockout README documents
`Meteor.settings['accounts-lockout'].knownUsers` and `.unknownUsers` as objects
that override the configured values. Both counters applied them with
`settings.forEach(function ...)`: an object has no `forEach`, and in a function
callback `this` is undefined, so with either shape `startup()` threw before it
hooked into Accounts, and nothing awaited it to notice. The two counters now
share `src/lockoutSettings.js`, which merges a plain-object override and
checks the values once; `tests/lockoutSettings.test.cjs` runs the README's
settings. This is a configuration that never worked rather than an attempt
anyone made, so there is nothing to record in Admin Panel → Problems.

</details>

and removes code nothing used, and shares code that was copied:

**Code nothing loads** - files, helpers and copies outside the app's import
graph.

- [popup.jade at the repository root and migrations/009_fix_v795_due_dates.js, which nothing loaded, are removed](https://github.com/wekan/wekan/commit/b8734a8630742aad33633d0e24320c993a3a3976). Thanks to xet7.

<details>
<summary><a href="https://github.com/wekan/wekan/commit/23c81e0b6c0a5c4a2ce0ddd846936b304fb24ec1">Tests drive the code the app runs, not copies of it that nothing loads</a>. Thanks to xet7.</summary>

Ten modules were reached only from tests. The copies are gone and their
tests read what runs: the OAuth2 client-secret JWT is the wekan-oidc package
file, the #5439 scrollbar rules are read from `list.css`, the
`createListAfter` check pattern is read from `server/models/lists.js` and run
by Meteor's `check` rules, the #5910 comment search is read from the
publication, and the #6081 counter's unused helper is removed. The checklist
hide helpers and the subtask picker checks are now called by the app, and five
re-export files only tests imported are removed.

</details>

**Shared code** - one copy of what several files had written out.

<details>
<summary><a href="https://github.com/wekan/wekan/commit/bb4a01393987107dd656edfd6bc104372a31a493">Collection schemas share one createdAt and one modifiedAt autoValue</a>. Thanks to xet7.</summary>

34 schema files wrote the same two functions 65 times in five spellings. They
are `createdAtAutoValue` and `modifiedAtAutoValue` in
`models/lib/schemaTimestamps.js`; `tests/schemaTimestamps.test.cjs` runs both in
SimpleSchema's insert, upsert, update and validation contexts and fails when a
schema writes one out by hand again.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/eb0df61e7f9681379491dc45431b7373271e7614">The autolinks are one package, shared by the app and the markdown package</a>. Thanks to xet7.</summary>

The markdown package cannot import app code, so it carried its own copies of
the #3069, #1463 and #2453 autolinks, kept in step by tests that compared the
source text. They are now `@wekanteam/autolink` in `npm-packages/autolink`, a
`file:` dependency both load. An older, unused third sanitizer config,
`client/lib/secureDOMPurify.js`, is removed as well.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/27c3716f3d150fb63ab07b2c476cc8c7279196ed">Attachment APIs, file routes and storage strategies share what they had copied</a>. Thanks to xet7.</summary>

The size limits and board write check of the attachment methods and REST
routes are `server/lib/attachmentApiAccess.js`; the Content-Disposition
functions of the file routes are `server/lib/contentDisposition.js`; the three
storage strategies' download handler is the base class's, still failing closed
with a 404; and Attachments and Avatars read an upload's id and name with
`uploadNameParts()`. The AssignedBleed and fail-closed tests now read the
shared code and fail if an API or a strategy brings its own copy back.

</details>

- [A swimlane titled Default is shown by one function instead of five copies](https://github.com/wekan/wekan/commit/c1a89b98fdaf115204f245b89fd665f498969357). Thanks to xet7.

and updates the documentation:

- [README and docs name Workload and capacity, Budget and billing, the Cloud Panel and Website](https://github.com/wekan/wekan/commit/2ba61536176a29ed853d0a99867f29a7e18a30a1):
  the README's feature list, the feature index by menu and Newest features.
  Thanks to xet7.

and improves the following translations:

**Translations** - each locale in its own language.

**Languages updated:** Venda, Klingon, Aymara, Setswana, Luxembourgish, Sindhi,
Northern Sami, Hawaiian, Sardinian, Sinhala.

<details>
<summary><a href="https://github.com/wekan/wekan/commit/c039243a12508ab9a4e16ec8734349b7464c70e0">English behind a label replaced by translations in eight languages</a>. Thanks to xet7.</summary>

646 values were the English source with a word of the language in front of
it - "Aymar aruna: Actions" 480 times in Aymara, "Tshedimosetso: ..." 116
times in Setswana, a few in Luxembourgish, Sindhi, Northern Sami, Hawaiian,
Sardinian and Sinhala. Each is now translated into the language of its
file. `tests/prefixedEnglishValues.test.cjs` reads every value of every
locale and fails on that shape.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/ae081a430c317f49c7ca3a22e4d06ffa12864a2a">Venda and Klingon translations hold only Venda and Klingon</a>. Thanks to xet7.</summary>

The Venda file had been seeded partly from Zulu and Xhosa and used Venda
"thutha" (moving house) for delete; the Klingon file had French, German and
English. Every value of both was reviewed against the English source: 579
Venda and 401 Klingon values are rewritten in their own language, with one
word for each recurring term. `tests/vendaKlingonOwnLanguage.test.cjs` fails if
another language comes back.

</details>

Thanks to above GitHub users for their contributions and translators for their translations.

# v13.25 2026-11-21 WeKan ® release

**In short:** **CodeQL** alerts #605-#610 in the **OneNote** and **Sandstorm
grain** formats are fixed: comments in imported HTML are removed to a fixed
point, SandChat user ids come from a cryptographic generator, and the guards
that missed these shapes now find them anywhere in the tree.

This release fixes the following SECURITY ISSUES found by GitHub CodeQL code scanning:

**Imported HTML** - how the OneNote and WordPress readers remove what is not
text.

<details>
<summary><a href="https://github.com/wekan/wekan/commit/3f5e4f3f14adb42af5eb486fb393ec143833e392">Alert #606: a OneNote page's comments cannot splice a script back together</a>. Thanks to GitHub CodeQL and xet7.</summary>

`models/lib/onenoteApiFormat.js` removed `<head>`, `<style>` and `<script>`
in a loop, and only then comments, declarations and processing instructions,
once each. So `<scr<!---->ipt>alert(1)</scr<!---->ipt>` became a script after
the element loop had finished, and `alert(1)` reached the card as text
(CWE-116).
All four removals are now one loop to a fixed point.
`tests/onenoteApiImport.test.cjs` imports that page and a comment spliced from
two halves and gets only the page's text. The negative case is an ordinary page
with an escaped `&lt;!--`, which keeps all of its text.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/cc4a494185bcb947a4195830887c2bf72a0a98e0">Alerts #609 and #610: a OneNote page's removals are one replace, as CodeQL needs</a>. Thanks to GitHub CodeQL and xet7.</summary>

The fix for #606 above looped the four removals to a fixed point, but as a
chain, `x = x.replace(A).replace(B)`. CodeQL exempts a removal only when its
own result flows back into it, so the value between two removals still
counted as unsanitized ("may still contain `<!--`", "`<script`"); four
assignments in a row were no better, checked with CodeQL 2.27.5. The patterns
are now one regex of alternatives in the loop, which CodeQL reports nothing
for. A declaration is `<![^<>]*>`, so it cannot swallow the start of a comment
after a stray `<!-` - the splice test caught that. The guard
`tests/tagStrippingFixedPoint.test.cjs` had accepted the chain; it now accepts
only `prev = x;` and one `x = x.replace(...);` in the loop, flags the old
OneNote lines exactly, and has fixtures for a chain, several assignments and
one replace of alternatives.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/3f5e4f3f14adb42af5eb486fb393ec143833e392">Alert #607: a WordPress post's comments are removed until none is left</a>. Thanks to GitHub CodeQL and xet7.</summary>

The WordPress grain reader in `models/lib/sandstorm/grainApps.js` removed
`<!-- ... -->` once, so `<!-<!-- x -->- y -->` was a comment again. It now
loops to a fixed point, and `tests/sandstormGrain.test.cjs` imports a post
that opens with that comment. `tests/tagStrippingFixedPoint.test.cjs` now
refuses a one-pass comment or `<!...>` strip in any tracked file, and its
detector fixtures show a one-pass strip caught and a loop accepted. Both alerts
are about import parsing, where no attempt can be told apart from an odd
document, so neither is recorded in Admin Panel → Problems.

</details>

**Sandstorm grain export** - what WeKan writes into the grains it exports.

<details>
<summary><a href="https://github.com/wekan/wekan/commit/3f5e4f3f14adb42af5eb486fb393ec143833e392">Alert #605: SandChat user ids come from Web Crypto, not Math.random</a>. Thanks to GitHub CodeQL and xet7.</summary>

A SandChat grain's `users.uid` identifies a user, and it was 32 hex digits
from `Math.random()`, whose output predicts the rest of it (CWE-338). It now
comes from `crypto.getRandomValues` in `models/lib/sandstorm/randomHex.js`,
two hex digits per byte, so there is no modulo bias. The test reads the uids
back from two exports: 32 hex digits each, none repeated. The negative test
refuses `Math.random` anywhere in the Sandstorm grain code. Admin Panel →
Problems has nothing to record: this changes what an export contains.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/3f5e4f3f14adb42af5eb486fb393ec143833e392">Alert #608: the EtherCalc header has no replace of a newline with itself</a>. Thanks to GitHub CodeQL and xet7.</summary>

The SocialCalc save header ended with `.replace(/\n$/, '\n')`, which does
nothing (CWE-116). It is removed, and the test pins the exact header with its
one newline before the first part. `tests/noIdentityReplacement.test.cjs`
missed this shape because it did not accept `\n`-style escapes in a pattern.
It now compares them as the characters they are, and its negative samples
check that removing a newline, or turning CRLF into LF, is not reported.

</details>

Thanks to above GitHub users for their contributions and translators for their translations.

# v13.24 2026-11-21 WeKan ® release

**In short:** Six more of **Microsoft**'s tools are imported and exported under
the Microsoft heading: **Azure DevOps Boards**, **Microsoft Lists**,
**Microsoft Project** (XML), **Outlook** (.msg in, .eml out), **Teams** and
**OneNote**, the last two also fetched from Microsoft Graph. **Sandstorm** grain
backups of twelve apps are imported and nine exported, and **Vietnamese** no
longer shows Malay text.

This release adds the following new features:

**Microsoft** - six tools of Microsoft's, each read from what it exports and
written as what it imports, with tests and the instruction in every language.

<details>
<summary><a href="https://github.com/wekan/wekan/commit/01e88410cd7440b26c5f845d98ae058f93c16a85">Azure DevOps Boards: a query's CSV is imported, and a board exports as its CSV import</a>. Thanks to xet7.</summary>

Board Column (or State) becomes the lists and Board Lane the swimlanes; a tree
query's Title 1, Title 2, ... columns become parent and child cards,
`Name <address>` people the owner, regional dates are read day first when they
have
to be, and the other columns become custom fields. The export is the file
**Import from CSV** reads: new work items whose type and State come from a
label and a list named after the built-in processes' types and states.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/01e88410cd7440b26c5f845d98ae058f93c16a85">Microsoft Lists: a list's CSV is imported, and a board exports as a CSV Lists makes a list of</a>. Thanks to xet7.</summary>

The Status (or Progress) column - the one a list's board view groups by -
becomes the lists, with the items' people (also SharePoint's `;#` form), dates,
tags and the other columns as custom fields. SharePoint's own columns are
reported. The export is the CSV **New list → From CSV** reads.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/01e88410cd7440b26c5f845d98ae058f93c16a85">Microsoft Project: its XML plan is imported, and a board exports as a plan Project opens</a>. Thanks to xet7.</summary>

MSPDI XML: summary tasks become swimlanes, tasks cards in Not started, In
progress or Completed, with dates, notes, resources, subtasks and predecessors.
A small XML reader of WeKan's own reads it and never resolves a DTD or an
entity; the negative test feeds it an external entity and gets the text back
unexpanded.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/01e88410cd7440b26c5f845d98ae058f93c16a85">Outlook: .msg files are imported as mail, and a board exports as .eml files</a>. Thanks to xet7.</summary>

The Compound File Binary format and the message's properties are read without
a library - subject, sender, recipients, time, ids, body and attachments - and
go through the mail import, so replies join their thread in Board View / Email.
A `.zip` of `.msg` and `.eml` files is read too. Tested with `.msg` files
written by a Compound File writer in the test, and checked against files saved
by Outlook.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/01e88410cd7440b26c5f845d98ae058f93c16a85">Teams: chats and channels are fetched from Microsoft Graph or read from an export</a>. Thanks to xet7.</summary>

Graph chat messages, the Teams Export API's file and the personal export's
`.tar` become cards in Board View / Chat, the messages and replies their
comments, with files as links and reactions. A board exports as Teams chats of
Graph chat messages, which the migration API takes and WeKan reads back.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/01e88410cd7440b26c5f845d98ae058f93c16a85">OneNote: a notebook is fetched from Microsoft Graph, and a board exports as OneNote pages</a>. Thanks to xet7.</summary>

Sections become lists and pages cards, with the page's text, its to-do boxes as
a checklist and subpages as subtasks. The export is a `.zip` of pages in the
XHTML Graph's create page takes, with `onenote.json` that WeKan reads back.
Both Graph clients refuse a next link that leaves graph.microsoft.com, and
have live tests in `releases/live-tests/`.

</details>

**Sandstorm** - the grain backups of Sandstorm apps, read and written in
each app's own storage, under a heading of their own.

<details>
<summary><a href="https://github.com/wekan/wekan/commit/6f3f6cc5a83df1b91a40d6afae261a74cf5b6507">Sandstorm grain backups are imported, and for nine apps exported as a grain Sandstorm restores</a>. Thanks to xet7.</summary>

A grain backup's metadata, a GrainInfo Cap'n Proto message, is read and
written without a Cap'n Proto library, and each app's data is read from its
own storage: WeKan's FerretDB SQLite, Prioritize's JSON, Yet Another TODO list's
and SandChat's SQLite, μTodo's bitcask log, EtherCalc's SocialCalc sheets,
Radicale's calendar and address book, Davros' files and Hacker CMS's Jekyll
site, all of them also written back; Gogs' issues and WordPress's posts and
pages are imported only, as their grains are whole installations. Rocket.Chat,
Text Editor, SandForms and Piwik keep their data in MongoDB's or MySQL's own
files: such a grain is refused with that reason, and a grain of another app
than the one chosen says which app it is. The readers were run on real grains
of every app; `tests/sandstormGrain.test.cjs` makes its own.

</details>

- [EtherCalc's escaping is one pass, and Hacker CMS's title pattern allows end-tag attributes](https://github.com/wekan/wekan/commit/c28f6de37891cb25197651a9bef1a60bd0012e4a). Thanks to xet7.

and fixes the following bug:

<details>
<summary><a href="https://github.com/wekan/wekan/commit/20c67216fe627eedc72a02c3536aef8024aabb8c">Outlook and OneNote exports: the files are written after the export boundary</a>. Thanks to xet7.</summary>

The export boundary passes every string that looks like markup through the
HTML sanitizer, and both exports wrote their files before it: the OneNote pages
lost their `<html>`, `<head>`, `<title>` and `<meta>`, and an `.eml` file's
`Message-ID: <...@wekan.invalid>` read as a tag and was removed. The
formatters now return plain values and the files are written from the checked
values, as Vikunja's archive is; the negative tests, which run the export
through the boundary with a sanitizer that removes every tag, fail with the
previous code.

</details>

and the following translation:

<details>
<summary><a href="https://github.com/wekan/wekan/commit/02b101ad88f7f845212b280d037b6a12e7a88c37">Vietnamese: comments and 282 other strings are Vietnamese, not Malay</a>. Thanks to xet7.</summary>

vi and vi-VN were partly seeded with Malay and Indonesian - "Komen" for
Comments, "Hapus komen?", the colours, Planning Poker, the minicard settings,
the Node heap statistics, the e-mail templates and more. They are Vietnamese
now, with the words the files already use. `tests/vietnameseNotMalay.test.cjs`
fails on a Malay or Indonesian word in either file and on a placeholder that
differs from English.

</details>

and updates the documentation:

<details>
<summary><a href="https://github.com/wekan/wekan/commit/4f022b8af6615b8b5ee9e0c968cdbc64c73112bb">README and feature docs list what WeKan has now, by its menus</a>. Thanks to xet7.</summary>

The README's import and export lists follow the headings of the Import page
and the Export menu, its Board Views the Board View menu's six headings; the
feature docs' newest features, the Import / Export overview, Board Settings and
the docs index have the new tools and the current counts - 78 import sources
and some sixty export formats.

</details>

Thanks to above GitHub users for their contributions and translators for their translations.

# v13.23 2026-11-20 WeKan ® release

**In short:** The **Import** page and the **Export** menu list a company's
products under the company's name: **37signals**, **Atlassian**, **Google** and
**Microsoft**.

This release adds the following new feature:

<details>
<summary><a href="https://github.com/wekan/wekan/commit/fa28e3fba81f3f5eafc8cb7044133cc330e12b80">Import and Export list a company's products under the company's name</a>. Thanks to xet7.</summary>

A company with more than one product has a heading of its own right after
WeKan: 37signals (Basecamp, Fizzy), Atlassian (Trello, Jira), Google (Takeout,
Tasks, Keep) and Microsoft (Planner, To Do, Excel, GitHub). Under it the
products drop the company's name, so it reads Planner rather than Microsoft
Planner. A company with one product stays under the heading of its kind. The
table is `models/lib/toolGroups.js`, shared by both pages;
`tests/toolGroups.test.cjs` pins the headings, the shortened names, and that no
company group heads a single product.

</details>

Thanks to above GitHub users for their contributions and translators for their translations.

# v13.22 2026-11-20 WeKan ® release

**In short:** Repeating tasks of **Taskwarrior**, **Microsoft To Do**,
**Todoist**, **TickTick**, **Tasks.org**, **Vikunja**, **Super Productivity**,
**iCalendar**, **Org mode** and **Obsidian Kanban** now repeat in WeKan, and
their exports write the repeat back. **Release All**
builds and pushes **wekan**, **wekan-ondra** and **wekan-gantt-gpl** to every
Snap Store channel, and **Release All Missing** adds what a release lacks,
snaps included. A **WeKan board** imported from its own export keeps all of
its Board Settings and card fields, and **Rocket.Chat** and **Fizzy** are
imported and exported.

This release adds the following new features:

**Import and Export** - repeating tasks, the rest of an Org heading, and every
column of a table.

<details>
<summary><a href="https://github.com/wekan/wekan/commit/24ac6b2bd2e55323fa1c6e52eb53ff3291fc80fb">A daily, weekly or monthly repeat becomes the card's recurrence, and is exported back</a>. Thanks to xet7.</summary>

WeKan cards can repeat daily, weekly or monthly, but no import set it and no
export wrote it: seven formats reported a repeat as lost and imported the task
once. `models/lib/recurrenceMap.js` reads iCalendar and TickTick RRULEs,
Taskwarrior `recur`, Org repeaters, Obsidian's and Todoist's "every week" and
Microsoft To Do patterns, and keeps a rule only when it is exactly daily,
weekly or monthly; every two weeks, yearly or a count stays in the import loss
report. An imported repeating card counts its last occurrence from the import,
so the recurrence job does not copy every card at once; of Taskwarrior's
instances only the newest open one repeats. The exports write it back
(Taskwarrior, Org mode, Obsidian Kanban, TickTick, the iCal feed), and the WeKan
JSON import keeps it. `tests/recurrenceMap.test.cjs`, with negative tests.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/878e53f418c2416796b5af00876ada7cc87a4161">Tasks.org, Vikunja and Super Productivity repeats become the card's recurrence too</a>. Thanks to xet7.</summary>

The Tasks.org RRULE and Vikunja's repeat_after (a day, a week) or repeat_mode
1 (monthly) are imported and written back; a Super Productivity task's repeat
config of every 1 day, week or month is imported. Other rules, and the repeat
of a finished task, stay in the import loss report. Google Tasks' API has no
repeat to read.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/55c3f574f4d0ba3fce3e507679b8c9d467feea46">Org mode keeps every property, uses :ID: as the card's reference and LOGBOOK clocks as its spent time</a>. Thanks to xet7.</summary>

Only :CREATED: was read from a heading's property drawer; the other
properties and the :LOGBOOK: drawer were dropped without a word in the import
loss report. Every other property is now a custom field, written back as a
property on export, and the closed CLOCK lines add up to the spent time. An
open clock, a malformed property line and any other drawer are reported.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/5b9fa791a82da0bcaa01e5b04f8e711c011580db">CSV, TSV and Excel imports keep every column, a column with no card field as a text custom field</a>. Thanks to xet7.</summary>

A column the header guess had no field for was imported only when ticked in
the mapping step, and dropped without a word otherwise - always for a REST
import. Every other named column now becomes a text custom field of its name,
ticked by default on the page; WeKan's own Number, Last activity and Voting
columns are not.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/95b88095c45bf582a2fdc3056cf5030f0b61e57a">OPML keeps created, category, links and an outliner's own attributes</a>. Thanks to xet7.</summary>

A card outline's created date, its categories, a link and any attribute of
the outliner's own (OmniOutliner's columns) were dropped or only reported.
Now they are the creation date, labels, a link in the description and custom
fields; the export writes created and the labels as category. An attribute of
a list or a checklist item is reported.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/3be07b147b46bcbe42f64da1170eda5fafcfe2ad">Leo keeps a card's creation date in its node id, both ways, and reports plugin data</a>. Thanks to xet7.</summary>

Leo stamps a node's id with the time it was made, and WeKan read it only as a
key and wrote ids without a time. The import now takes the creation date from
the id and the export writes it there; a Leo plugin's own data on a node is
reported instead of dropped.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/10caa20b094beae76ce941e609c7f130e6dd7d5f">Markdown reads and writes #tags, due dates and indented checkboxes as labels, due dates and checklists</a>. Thanks to xet7.</summary>

The import kept only a card's title, done mark and indented text, and the
export wrote no labels, dates or checklists. #tag words, Obsidian Kanban's
@{day} @@{time}, Obsidian Tasks' 📅 and todo.txt's due: are now labels and the
due date, and indented checkboxes the checklist, both ways.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/f467e31d176a2be66cfffecd87d9ac9938ff0d93">Slack, Mattermost, Telegram and Discord reactions become the imported comments' reactions</a>. Thanks to xet7.</summary>

Every reaction in a chat export was dropped without a word. An emoji, or a
Slack or Mattermost shortcode, is now kept as the comment's reaction for each
person mapped to a WeKan user; the loss report counts the reactions of people
not mapped and those of an emoji WeKan cannot store, such as a server's own
emoji or a skin tone.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/1122e49ca96930ac19f0431b514f68f7716da45a">Chat imports keep threads: a reply is a reply to the comment of the message it answers</a>. Thanks to xet7.</summary>

Slack, Mattermost, Telegram and Discord say which message a reply answers,
and the import made each reply a comment of its own. It is now a reply to that
comment, one level deep as WeKan's replies are; a reply to a message that is
not in the file stays a comment marked "↳".

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/28891103f6bec2d51e1dd1531103235d95a1a70c">Kanboard keeps its task recurrence, estimate, score, reference and external links, both ways</a>. Thanks to xet7.</summary>

WeKan's card recurrence was modelled on Kanboard's, and the import ignored it.
A repeat every 1 day, 7 days or 1 month now makes the card repeat, the
estimate, score and reference are custom fields, and external links are lines
of the description; the export writes them back.

</details>

- [Nextcloud Deck labels keep their colors instead of coming in black](https://github.com/wekan/wekan/commit/22d000b9136b11a4f8030d0e5d42e77518a70f64). Thanks to xet7.
- [OpenProject imports remaining time and exports spent time, which a round trip lost](https://github.com/wekan/wekan/commit/9bd503a71b22cfcf46c6e75e159c5bf0f5417331). Thanks to xet7.
- [ClickUp and GitLab exports write spent time, which their imports read and a round trip lost](https://github.com/wekan/wekan/commit/14afc74adbb6659ee3a8f57ebe84999b439557c6). Thanks to xet7.
<details>
<summary><a href="https://github.com/wekan/wekan/commit/1a02de4b5b398018bbe2076d98cba10b01639e5a">Exports are held to what their imports read back; Asana time, Deck done ticks, Kanboard colors survive</a>. Thanks to xet7.</summary>

A new test exports a card with every field set in 32 formats, reads the file
back and holds each format to what it keeps of dates, spent time, the done
tick, recurrence, people, custom fields and color. It found Asana's time
tracking read and written by neither side, Deck's done tick lost without an
end date, and Kanboard colors not written; all three are fixed.

</details>

- [Asana's html_notes, approval states and comment likes come across](https://github.com/wekan/wekan/commit/57a657445ef63cc979530f04585227d778c01845). Thanks to xet7.
- [Planka 2 custom fields and stopwatch time come across](https://github.com/wekan/wekan/commit/0d65eec4f2f36ba6df3b0fcf2d26aa023a02fa75). Thanks to xet7.
- [Imported subtasks keep their due date and person on the checklist item (Google Tasks, KanbanFlow)](https://github.com/wekan/wekan/commit/cf6f67e789ac404866d4b51591820570850baaa3). Thanks to xet7.
- [Basecamp card steps keep their due date and assignee](https://github.com/wekan/wekan/commit/a72b29726821301db304b4120bcc21566650202a). Thanks to xet7.
- [Notion relations between rows of an export become "related to" dependencies](https://github.com/wekan/wekan/commit/f546ff238345dd267e568d75ce1fe25bf4fdbbb7). Thanks to xet7.
- [ClickUp custom field columns come across both ways, and the task link is kept](https://github.com/wekan/wekan/commit/60f569afe679ffcf6bdfe36f16d4d2bb42f07502). Thanks to xet7.
- [Todoist and TickTick imports report a column they do not write, instead of dropping it](https://github.com/wekan/wekan/commit/c72a05d11a7527a0b0cb1855de8609de4217faa2). Thanks to xet7.
- [Taiga's blocked state is the card's Blocked flow field, both ways](https://github.com/wekan/wekan/commit/ab884547f44913cb5269b8248e6301b4983a43c0). Thanks to xet7.
- [Linear cycles become Scrum sprints and project milestones Scrum releases](https://github.com/wekan/wekan/commit/75694ac644d71016b092c0543a62fb63aef817ee). Thanks to xet7.
- [Telegram and Discord imports bring their message files from a zipped export folder](https://github.com/wekan/wekan/commit/828ca63713b0a034c9e1c436341cd60435c01443). Thanks to xet7.
- [Slack import downloads the messages' files with a Slack token, from Slack's file host only](https://github.com/wekan/wekan/commit/dd8242b82ffe97bb760471a3677550632d72a4d8). Thanks to xet7.
- [Super Productivity export writes a repeating card's repeat config, so it repeats there too](https://github.com/wekan/wekan/commit/35f3f6c9dbec5de87e1181956ed7bf71c30a2f12). Thanks to xet7.
- [GitHub, Gitea and Forgejo keep an issue's dates, people and Gitea's time estimate, both ways](https://github.com/wekan/wekan/commit/efeb55f57a903a80ab7b6ee124a87f9ce39bdf00). Thanks to xet7.
- [GitHub's issue type is kept as a "type:" label](https://github.com/wekan/wekan/commit/9ceb4dbf55ecb2518c64d449b9d6d06703b961a9). Thanks to xet7.
- [GitLab issue health status and incident severity are kept as labels](https://github.com/wekan/wekan/commit/c916b154731084d1a9e7674852575a205ff68a66). Thanks to xet7.
- [Planner imports read the newer "Export as Excel" column names too](https://github.com/wekan/wekan/commit/d3aa34e7b8f5d579fabb0e4df9f06710493fd1f2). Thanks to xet7.
- [GitHub, Gitea, Forgejo and GitLab imports count reactions in the loss report, which are counts without who reacted](https://github.com/wekan/wekan/commit/1b9ec7b9a1ba12f83969379ec059dd9bd5ec5c3a). Thanks to xet7.

**Rocket.Chat and Fizzy** - two more tools, imported and exported.

<details>
<summary><a href="https://github.com/wekan/wekan/commit/dffbafd30fd16978dbae49a4e0d576bb1ff017ec">Rocket.Chat exports are imported for the Chat view, and a board exports for its CSV importer</a>. Thanks to xet7.</summary>

Read from Rocket.Chat's source: "Download my data" as JSON is a .zip of
`channels.json` and a message file per room with the files under `assets/`;
one room's `.json` and the .zip its CSV importer reads are imported too. A room
is a card in Channels, Groups, Direct messages or Omnichannel, its messages the
comments, its files the attachments; system messages and missing files are
counted. The export writes `users.csv`, `channels.csv` and a `messages.csv` per
card, with no header rows and names Rocket.Chat accepts.
`tests/chatExportFormats.test.cjs` reads both zips and round-trips the export.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/dffbafd30fd16978dbae49a4e0d576bb1ff017ec">Fizzy's account and personal data exports are imported, and a board exports as its account export</a>. Thanks to xet7.</summary>

Read from Fizzy's source (37signals). A Fizzy board is a swimlane, its columns
lists between Maybe?, Not now and Done; tags, assignees, steps, comments,
golden cards and files come along, drafts and reactions are counted. The
export is `data/<table>/<id>.json` with every column Fizzy's account import
requires, base36 UUIDv7 ids and only users of the export, so Fizzy reads it
back. `tests/fizzyFormat.test.cjs` checks those columns and round-trips it; the
Playwright round trip sends it through the server.

</details>

and fixes the following bugs:

**WeKan import** - a board exported and imported back.

<details>
<summary><a href="https://github.com/wekan/wekan/commit/c640c5c376526f6550873b757fa6b68511c63d42">A WeKan board imported from its own export keeps every Board Settings choice and every card field</a>. Thanks to xet7.</summary>

The export writes the whole board and its cards, and the import wrote 32 of
the 210 board fields and about 30 of the 87 card fields: every Board Settings
choice came back at its default, and cards lost their flow fields, votes,
planning poker, stickers, locations, drawings and more. They are all written
now, users mapped to the new board's; access and inbound email are left to
the new board's admin, and a value the schema refuses is reported.
`tests/wekanCardFields.test.cjs` holds the lists to the schemas.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/24b6b9b0247bf1cda039faec6dba9298f9115116">It also keeps the lists' WIP limits and policies, checklist settings, custom field access and comment replies</a>. Thanks to xet7.</summary>

A list lost its WIP limit, flow policy and split, a swimlane its height, a
checklist its hide settings and reset schedule, an item its assignee, a reply
its comment - and a custom field its "admin only" and "read only", which left
it open to everyone on the imported board. All of them come back now; a list
role exception is kept only where it restricts a role.

</details>

- [Templates stay templates: a WeKan template board, card, list or swimlane imports as one](https://github.com/wekan/wekan/commit/a4359731b1bed397e1616dd8289b0d437f8e7243). Thanks to xet7.

and has the following developer-facing changes:

**Snap packages** - all three snap names, on every channel.

<details>
<summary><a href="https://github.com/wekan/wekan/commit/dc0a1ad049f19fd8557dfde81e2de948b601f999">Release All ends by pushing all three snaps of its release; Release All Missing makes and pushes the missing ones</a>. Thanks to xet7.</summary>

Push Snap to Store failed for v13.20: snap-variants never attached
wekan-ondra and wekan-gantt-gpl to the GitHub Release, a store-side "Error
checking upload uniqueness" was waited on for two hours instead of uploaded
again, and the workflow took "the latest release", the previous one. Now
snap-variants attaches its snaps, `releases/snap-store-push.sh` retries store
failures and fails at once on any other refusal, and Release All calls Push
Snap to Store for the tag it released. Release All Missing lists the snaps as
release assets, makes a missing variant from the release's own wekan snap
(`releases/snap-rename.sh`, name and title only), pushes the release's snaps,
and with no version starts one run per incomplete release.
`tests/snapStorePush.test.cjs`.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/ce646dc937689f4ff84049e3af9b73ebeff9ef07">Push Snap to Store releases what the store already has, each channel on its own, and uploads a file once</a>. Thanks to xet7.</summary>

snapcraft 9 renamed list-revisions to revisions, so the push never found the
revision the store already had and uploaded the same file again and again,
answered "Error checking upload uniqueness". It now reads the store's
revisions, releases one it has instead of uploading, uploads a file once,
releases to each channel on its own so one refusal does not stop the others,
and also releases the newest revision of every architecture the store holds.
A revision held for the store's manual review ("ReviewQueued") is reported
with how to ask for the review. Release All and Release All Missing run the
same steps.

</details>

Thanks to above GitHub users for their contributions and translators for their translations.

# v13.21 2026-11-20 WeKan ® release

**In short:** Twelve new **Board View reports** - Created vs. Resolved, Net
Flow, Time in List and more - and **grouped menus**: the Board View menu, the
Import and Export lists and the list, card and swimlane menus have headings.
WeKan imports **mail**, **calendars**, **chats** and **notes**, and large files
are **streamed to disk** within the free space or an Admin Panel limit. Menu
entries that did nothing now work. Cards get the **Kanban and Scrum flow
fields** Blocked, Class of service, MoSCoW and WSJF, lists their **policies**,
the board menu a **standup timer** and a **retrospective board**, every export
is **written a page at a time**, and **InviteBleed** is closed for the old
invitation codes too.

This release fixes the following CRITICAL SECURITY ISSUE of [InviteBleed](https://wekan.fi/hall-of-fame/invitebleed/):

<details>
<summary><a href="https://github.com/wekan/wekan/commit/4fad2a9000403ae92069060eb3a4b6b53e67f658">Old six-digit invitation codes are refused, and the sign-up form is throttled</a>. Thanks to meifukun and xet7.</summary>

[GHSA-rg85-qx5c-qx67](https://github.com/wekan/wekan/security/advisories/GHSA-rg85-qx5c-qx67)
reported the invitation code brute force again. The 128-bit code of the first
fix was in place, but an invitation made before it, and not used yet, kept its
guessable six-digit code and was still accepted - a re-invite even mailed that
code again. A code shorter than the 22 characters of a 128-bit code is now
refused at sign-up and replaced by a strong one on a re-invite. The throttle was
on `createUser`, which a client is refused anyway, while the sign-up form calls
`ATCreateUserServer`: that method now takes 10 attempts a minute per address,
and each refusal is counted in Admin Panel / Problems under InviteBleed. The
same report's OIDC race
([GHSA-6944-p22h-3qpx](https://github.com/wekan/wekan/security/advisories/GHSA-6944-p22h-3qpx))
and stale impersonation export
([GHSA-j4x8-689m-h4hv](https://github.com/wekan/wekan/security/advisories/GHSA-j4x8-689m-h4hv))
were checked against the current code and were already fixed.
`tests/securityMeifukun.test.cjs` pins both places a code is looked up, sweeps
for any lookup without the strength check, and drives the throttle's Problems
record; `tests/invitationCodeEmail.test.cjs` refuses six-digit and malformed
codes and checks that a re-invite replaces them.

</details>

and adds the following new features:

**Import and Export** - mail, calendars, chats and notes, each into the view it
is for.

<details>
<summary><a href="https://github.com/wekan/wekan/commit/ccfa6cf362e9b1eb812804d38e4d85653c5b0b0a">Import mail, calendars, chats and notes, and export .mbox, .enex and Mattermost files</a>. Thanks to xet7.</summary>

The Import page reads nine more kinds of export. **Mail** (an .mbox from
Thunderbird, Apple Mail, mutt or Gmail, or one .eml) becomes cards of Board
View / Email, one per conversation, the replies its comments and Gmail labels
its labels. An **iCalendar** .ics puts tasks into To Do, In Progress, Done or
Cancelled by their status and events into Events, with their dates. A **Google
Takeout** .zip is one board with a swimlane per product - Mail, Tasks, Keep,
Calendar, Google Chat - recognised by content, since Takeout names its folders
in the account's language. **Slack**, **Mattermost**, **Telegram**,
**WhatsApp** and **Discord** (DiscordChatExporter) exports become channels whose
messages are comments, for Board View / Chat. **Evernote** .enex notes keep
their to-dos as checklists, tags as labels and reminders as due dates. The
Export menu writes a board as an .mbox, an .enex and a Mattermost bulk import
file, each read back by the same import. MIME and ENEX are decoded on the
server (mailparser, htmlparser2), the zips under the zip-bomb guards of the
other zip imports, and an imported Message-ID survives the import sanitizer so
a later reply joins its thread. The nine instructions are translated into every
language. `tests/mailFormat.test.cjs`, `icalendarFormat`, `chatExportFormats`,
`enexFormat` and `googleTakeoutFormat` run each format both ways with its
negative cases; `tests/playwright/specs/import-mail-chat-notes.e2e.js` imports
through the page and reads the result in the Email and Chat views.

</details>

**Board View reports** - twelve more reports, each with the export bar at its
top like the other charts.

<details>
<summary><a href="https://github.com/wekan/wekan/commit/63b5e089f5113960f22fc3d72e3dce3ae86981e2">Created vs. Resolved, Net Flow, Time in List, Average Age, Throughput Run, Due Date Performance and six more</a>. Thanks to xet7.</summary>

Added after comparing WeKan's charts with the reports of Jira, Azure DevOps,
Nave, ActionableAgile and the Flow Framework: Created vs. Resolved, Net Flow,
Time in List, Average Age, Throughput Run Chart and Due Date Performance under
Kanban flow; Release Burndown and Epic Progress under Scrum; Workload,
Distribution, Dependency Map and Activity Heatmap under Overview. Each draws a
Chart.js chart over its data table, and its PDF and Excel export write that
table. The calculations are pure (`models/lib/boardReports.js`) and answer one
shape, so the view and both exports read every report the same way. A member
who may see only their assigned cards gets none of them.
`tests/boardReports.test.cjs` checks each report's numbers from known cards,
including a dependency cycle and an empty release;
`tests/playwright/specs/board-reports.e2e.js` opens each from the menu and
downloads its PDF and Excel.

</details>

**Menus** - grouped under headings, as the Admin Panel is.

<details>
<summary><a href="https://github.com/wekan/wekan/commit/257835733b0ec5d950fac6feb2e13c589219bb9d">The Board View menu and the Import and Export lists are grouped under headings</a>. Thanks to xet7.</summary>

The Board View menu and Board Settings / Board View show the views in six
groups - Board, Calendar and time, Scrum, Kanban flow, Overview, and
Communication and code - with the board's own order inside each. The Import
page and the Export menu list the other tools under the same headings from one
table (`models/lib/toolGroups.js`): Kanban and project tools, Issue trackers and
version control, Task and to-do apps, Spreadsheets and tables, Text and
outlines, Mail, calendars, chats and notes, and Fetched from a service.
`tests/boardViewMenu.test.cjs`, `tests/toolGroups.test.cjs` and
`tests/playwright/specs/board-view-groups.e2e.js` check the groups and their
order.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/0d8f8b8d96b868a6d75b803ef105e50aad450977">The list, card and swimlane menus are grouped under headings</a>. Thanks to xet7.</summary>

Share and history, Export and import, Add, Watch, Edit or Appearance,
Settings, Move and copy, and Archive. No entry moved or changed its
condition; each heading sits inside its group's condition, so a member who sees
none of a group sees no heading, and a heading is not clickable. The two header
bars keep their layout. `tests/menuGroupHeadings.test.cjs` and
`tests/playwright/specs/menu-group-headings.e2e.js`.

</details>

**Large files** - imports streamed to the disk, within its free space.

<details>
<summary><a href="https://github.com/wekan/wekan/commit/32c24ed84e9d6c8080e89bdd4097f87a3b0b4b04">Import page uploads stream to the server's disk, checked against the free space and an Admin Panel limit</a>. Thanks to xet7.</summary>

A chosen file is POSTed to `/api/import/upload/:source` and written to
`WRITABLE_PATH/import-uploads` a part at a time, instead of being read in the
browser and sent whole through the import method. Before the first byte the
announced size is checked against Admin Panel / Settings / Security **Largest
import** (empty: no limit) and against the free space less a reserve, and the
space again every 64 MB; a refused or interrupted upload leaves no file. Zip
exports are opened from the disk and mailboxes read a message at a time, also
inside a Google Takeout zip. `tests/importUpload.test.cjs` covers the limit,
the full disk before and during the upload and an interrupted one;
`tests/playwright/specs/import-mail-chat-notes.e2e.js` refuses a file over the
limit.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/3b1c7ce7bb430834e024d7684734f7586a07b007">WeKan and Trello .zip imports use the same limit and disk check; .mbox and .enex export a page at a time</a>. Thanks to xet7.</summary>

The WeKan .zip and Trello package routes had caps of their own (5 GB, and
200 MB with 1 GB unpacked); they now use the shared receiver, so the limit is
the administrator's or the free disk space. The .mbox and .enex exports are
written 500 cards at a time, waiting for the socket, rather than built whole in
memory.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/640e4925935e3842e00a864057b083b6dc386031">Uploaded JSON is parsed from the file a chunk at a time; a Mattermost export a line at a time</a>. Thanks to xet7.</summary>

A JavaScript string cannot be longer than about 512 MB, so `readFile` and
`JSON.parse` could not read a larger uploaded export at all.
`server/lib/streamJson.js` builds the value as the file is read: every escape
and surrogate pair, chunk boundaries anywhere, the same value and refusals as
`JSON.parse`, a `__proto__` key as an own property, nesting bounded.
`tests/streamJson.test.cjs` compares it with `JSON.parse` on 500 random
documents in random chunks.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/60bbf69164766746718c1792f228b6f2809cd715">Jira and CSV / TSV files are uploaded too; their people and columns are read on the server</a>. Thanks to xet7.</summary>

They were the last files the page read itself and sent whole. A Jira file's
people for the map-members step, and a CSV / TSV file's header, sample rows,
guessed mapping and people, now come from the server's reading of the upload
(`csvUploadPreview`, `csvUploadPeople`); each reads only the sender's own
upload, signed in and while import is enabled. `tests/csvUpload.test.cjs` and
`tests/playwright/specs/csv-upload.e2e.js`.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/e2cbbe510457940b6db26c90b45307a6c539a0e7">Ten more exports are written a page of cards at a time</a>. Thanks to xet7.</summary>

Todoist, TickTick, ClickUp, MeisterTask, Linear, Pivotal, Redmine, Quire and
Taskwarrior exports, with todo.txt, are written 500 cards at a time instead
of as one string. What a row refers to on another page - a parent's number,
a section, a counted column - comes from a light first pass that reads no
descriptions and no comment text (`models/lib/exportPaging.js`).
`tests/exportPaging.test.cjs` checks that the pages together are byte for byte
the whole file, for every page size.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/ce40b56abdf5b166f523dab98a14414907809b1f">The Markdown, Obsidian, OPML and Org mode outlines and the Notion CSV are written a page at a time</a>. Thanks to xet7.</summary>

The outlines come list by list in the board's order, each list's heading
opened before its first card and closed after its last wherever a page ends,
and a list with no cards in its place. Every page's board and list titles now
pass the export boundary, as the whole export's do. Markdown and Obsidian write
a list title once, where two lists of one name used to repeat their cards under
both.
`tests/exportPaging.test.cjs` and the 173 round trips of
`import-export-format-audit.e2e.js`.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/e1261ef5fb9f233e60352ee28a8e4e16eb44a4c7">Leo outlines are written a page at a time too</a>. Thanks to xet7.</summary>

Leo's outline holds only titles and checklists, which the light first pass
already has, so the first page writes it whole and each page then writes its
own cards' texts after it, under the same node numbers.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/bad71f9a1e80f54472c87eb8605d5a4206185ea4">Focalboard and Mattermost exports are written a page at a time</a>. Thanks to xet7.</summary>

Their heads - Focalboard's board options, Mattermost's channels and users - are
named over the whole board from the light first pass and written on the first
page; each page then writes its own cards' records.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/f293ae4076092a387505b1909053cd66a62441c8">Trello, Jira, Asana, Zenkit, OpenProject, GitHub, Gitea, Forgejo and GitLab exports are written a page at a time</a>. Thanks to xet7.</summary>

Each is one JSON document whose cards are one array: the first page writes the
document around it, and every page its own cards into it. Every part passes the
export boundary and the admin-only field redaction, as a whole document does.
Jira's issue keys and OpenProject's numbers are counted over the whole board,
so a card refers to one on another page. The import/export audit (173) and the
admin-only custom field specs (12) pass.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/21c64e092d8b067a9416a09a92c0ca1424b9da26">Deck and Kanri exports are written a page at a time, each list around its cards</a>. Thanks to xet7.</summary>

The pages come list by list, and each list is opened at its first card and
closed after its last. A Deck card is in the stack of its own list by id, where
two lists of one name each carried the other's cards, and Kanri's cards of no
list are one column, where each made a column of its own.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/4666bb60f42acbc2b774c1657171636b7b900767">Nullboard exports are written a page at a time too</a>. Thanks to xet7.</summary>

Its lists, the board's and one per title of a list that is not exported, are
found over the whole board, and each is written around its notes.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/a2257442a855ce930cc3ae3a4a5b9fdb16555aa8">Teamwork and Planner workbooks are streamed a page at a time</a>. Thanks to xet7.</summary>

They are written by ExcelJS's streaming workbook writer, each row as it comes,
instead of a whole workbook in memory. Teamwork's task tree is planned over the
whole board, so each page writes its cards at their depth.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/db9c06dc5eb5d5ff76867431f969da67eb3b0676">monday.com, Businessmap and Wrike workbooks are streamed a page at a time too</a>. Thanks to xet7.</summary>

Every workbook export is now written a row at a time. The columns any card
fills, Businessmap's parents and Wrike's lane folders and keys are found over
the whole board first, so every page writes its own rows in their place.

</details>

**Cards** - Kanban and Scrum flow fields, each one hidden until a board shows
it.

<details>
<summary><a href="https://github.com/wekan/wekan/commit/0071dde0f36bb7c8582073a2c072159e15f41ceb">Blocked with a reason, Class of service with Expedite's WIP limit, MoSCoW and WSJF on cards</a>. Thanks to xet7.</summary>

Four practices other Kanban and Scrum tools have, offline and with no AI
(docs/Features/Cards/Flow-Fields.md). **Blocked** keeps why, who and since
when, and puts a red badge on the minicard. **Class of service** is Standard,
Fixed date, Expedite or Intangible, and only one open card of a board can be
Expedite. **MoSCoW** is Must, Should, Could or Won't have. **WSJF** divides
the cost of delay by the job size. Each is a row of Board Settings / Card, off
until a board turns it on, and an Admin Panel card field that hides it on every
board. Only the `setCardFlow` method writes them, checking the card edit right
and the values. `tests/cardFlow.test.cjs` and
`tests/playwright/specs/card-flow-fields.e2e.js`.

</details>

**Lists** - the Kanban policies of a board's lists, and the Scrum Definition
of Ready.

<details>
<summary><a href="https://github.com/wekan/wekan/commit/9ac7b916c08bb139f1090d4e87b8319aed08d324">List policies, a commitment point, a WIP limit per person and the Definition of Ready</a>. Thanks to xet7.</summary>

A list can carry its own **policy** - when a card may come in and when it is
done there - written from the list menu and shown as a gavel at its header. A
board can name its **commitment point**, the list from which work is committed
to, flagged at that list. A **WIP limit per person** makes an opened card name
each of its people holding more open cards than the limit. All three are off
until a board admin turns them on in Board Settings / List, and each is an
Admin Panel feature that hides it on every board
(docs/Features/Lists/Flow-Policies.md). The Scrum settings get a **Definition
of Ready** beside the Definition of Done, both now readable by every member in
the Scrum views. `tests/boardFlowPolicies.test.cjs`,
`tests/playwright/specs/list-flow-policies.e2e.js` and
`scrum-definition-of-ready.e2e.js`.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/524946c1bf14ada5660ffde987574b8129c47732">The list policy popup asks the board's write capability</a>. Thanks to xet7.</summary>

Its edit check called each role helper as an optional call, which the
role-helper guard reads as a bare reference; it asks
`Utils.currentUserCan('write')`, as the server's Lists allow rule does.

</details>

**Scrum meetings** - a standup timer and a retrospective board, in the board
menu.

<details>
<summary><a href="https://github.com/wekan/wekan/commit/2f7a4e210f0e90005bba662e7ac418b403ffa2ba">Daily standup timer and retrospective board</a>. Thanks to xet7.</summary>

**Daily standup** lists the board's members in a shuffled order and gives each
the same timebox, set in the Scrum settings, counted down and red once over.
**Retrospective board** makes a new private board with the lists Start doing,
Stop doing, Keep doing and Action items, through the same server path as Add
Board. Both are in the board menu for every member, each turned off per board
in its Scrum settings and for the instance in Admin Panel / Features
(docs/Features/Scrum/Meetings.md). `tests/scrumMeetings.test.cjs` and
`tests/playwright/specs/scrum-meetings.e2e.js`.

</details>

**Split lists** - Doing and Done in one list.

<details>
<summary><a href="https://github.com/wekan/wekan/commit/fd5c207006ac1c3ac605b4689860b47205a18d80">A list split into Doing and Done</a>. Thanks to xet7.</summary>

A card of a split list marked **Done here** waits, dimmed and edged green, to be
pulled into the next list, and the list header counts Doing and Done. The mark
belongs to the list it was made in, so a card moved on is in Doing again. A
board admin allows split lists in Board Settings / List and splits a list from
its menu; Admin Panel / Features / Split lists hides it everywhere.
`tests/boardFlowPolicies.test.cjs` and
`tests/playwright/specs/list-flow-policies.e2e.js`.

</details>

**Import and Export coverage** - what each tool's files carry, tool by tool.

<details>
<summary><a href="https://github.com/wekan/wekan/commit/cde21a7651262efe00147228ea57cf67d8fdc004">The Trello export imports back, with its checklists, comments and members</a>. Thanks to xet7.</summary>

It wrote no card's last activity date or position, which the Trello import
checks for, so no Trello export imported back; its checklists and comments were
empty. Now the checklists, the comments and the board's people come along, and
`trello-export-round-trip.e2e.js` exports a board and imports it back.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/c20c7296a8cd6ee2232b9cda99c20f719a2794a2">The Trello export carries the custom fields, and a Trello number field imports as a number</a>. Thanks to xet7.</summary>

One Trello field per custom field name, typed by its values, and each card's
values as Trello writes them. Trello writes a number as text, so its import now
stores a number field's value as a number.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/ba31f2b592f9db1de8dabaf0ea20d3bdcf4553eb">GitHub, Gitea and Forgejo exports carry the comments</a>. Thanks to xet7.</summary>

As the embedded comments the issues import reads, so an exported board imports
back with them.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/3ac8b802c5a6be6bfebdb4d3303625a8e1cf3484">The Trello export carries the archived cards and lists, as closed ones</a>. Thanks to xet7.</summary>

As Trello's own export does, and the import reads them back archived. Every
other format still exports the open cards, and no format a deleted one.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/e8330fb090c885c9d8ea015ed896c34a9b6cf251">A Trello .zip export carries the attachment files and imports back with them</a>. Thanks to xet7.</summary>

Board Settings / Export / Trello .zip writes the Trello board JSON beside each
card's attachments as files, streamed from storage, and the Trello .zip import
brings the files back with their cards, byte for byte.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/d613a00030a7827d4d6318c50d6feb5d80d008ce">Jira and Taskwarrior exports carry the card dependencies</a>. Thanks to xet7.</summary>

As Jira issue links and Taskwarrior's depends, which their imports read back.
The round trip of every export now checks dependencies too: Jira, Kanboard,
Taskwarrior and Redmine keep them.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/c0b3d9013d68ae4ac787655183233935766c5997">The .mbox export carries the card labels, as Gmail labels</a>. Thanks to xet7.</summary>

The mail import reads X-Gmail-Labels, so labels now come back. The round trip
of every export also checks labels and due dates.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/c9da13b63e6f1fea86cb30b604093a8a120bcf53">Asana, OpenProject, Obsidian and Wrike exports carry the card dependencies</a>. Thanks to xet7.</summary>

Each import read what a task waits for and no export wrote it; now each does,
in its own format. Eight formats keep dependencies through an export and import.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/bd34f44460838cfacd10c678d6349f9cc5fd90a0">The Vikunja export is streamed a page at a time, and carries the dependencies</a>. Thanks to xet7.</summary>

Its .zip was built whole; now data.json is written a page of cards at a time,
numbered over the whole board, and a task's dependencies are Vikunja's blocked
relations. The round trip of every export includes Vikunja and keeps all six.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/6187806cf1006bb0f00d27d5e72af9147027f0a9">The Super Productivity export is written a page at a time</a>. Thanks to xet7.</summary>

The backup is made over the whole board on every page, and each page writes
only its own cards' tasks, with their notes.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/9f85b51695be62df106f9c823645b10988a9a13a">The Taiga export is written a page at a time: every export now is</a>. Thanks to xet7.</summary>

The project is made over the whole board on every page, and each page writes
only its own cards' epics, stories, tasks and issues, with their text; the
tasks made of checklist items come on the last page.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/df92d8de63fa332d9d287c9c97e72ac5596c0f5c">Every export WeKan also imports is round-tripped, each held to what its file keeps</a>. Thanks to xet7.</summary>

One spec exports a board in each of the 41 formats WeKan both writes and reads
and imports it back; every one brings the card back, and a table holds each to
what its file keeps of the description, the checklist and the comment.

</details>

and fixes the following bugs:

**Trello import** - a file with no members.

<details>
<summary><a href="https://github.com/wekan/wekan/commit/d1be2d2131714d023a22a6ffc0a94de651dc7f4e">A Trello file with no members imports instead of doing nothing</a>. Thanks to xet7.</summary>

The member mapper read the file's members list without checking it was there,
so a board nobody else was on threw in the browser and the Import buttons did
nothing. No members is nobody to map.

</details>

**Member menu** - Edit Profile and Support do what their settings say.

<details>
<summary><a href="https://github.com/wekan/wekan/commit/42959d02f1ea7b87512439415a9ea8187cd4e19b">Edit Profile saves a member's own new username when Username change is allowed</a>. Thanks to xet7.</summary>

With Admin Panel / People / Login **Username change** allowed, a member's new
username was not saved and the popup closed as if it had: `setUsername` wrote
only for a site admin. It now follows `setEmail` beside it - an admin renames
any account, a member their own when the setting allows it - and anything else
is refused with `not-authorized` instead of returning quietly.
`setUsernameAndEmail` needs both changes allowed.
`tests/selfUsernameChange.test.cjs` runs the methods with the collections
stubbed; `tests/playwright/specs/45-profile-email.e2e.js` saves one through the
popup and is refused for another account and with the setting off.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/0ccf182001e64d1949b1cec94604cecf08537338">A signed-out visitor sees a Public Support page, and no text of one that is not</a>. Thanks to xet7.</summary>

The `/support` route sent every signed-out visitor to sign-in, so the page's
**Public** setting did nothing and the "only for logged-in users" text was
never shown - while the page's text was sent to every signed-out subscriber of
the settings publication anyway. The route is open, and a visitor who is not
signed in receives the text only when the page is Public. The support popup the
menu no longer opened is removed. `tests/supportPageSignedOut.test.cjs` and
`tests/playwright/specs/support-page-signed-out.e2e.js` check both cases,
including that the text is not in the browser.

</details>

**Card menu** - who sees which entry.

<details>
<summary><a href="https://github.com/wekan/wekan/commit/60c25690dfc2072509f0e1075e905984cb733f5f">Create board from this card is shown to members who can edit the card</a>. Thanks to xet7.</summary>

The entry sat under `unless canModifyCard`, so exactly the members the
`createBoardFromCard` method lets convert a card never saw it. It was in both
branches when it was added; a later refactor kept only that one. It is now
with the card menu's other write entries, not for Workers, when board creation
is allowed. `tests/createBoardFromCardMethod.test.cjs` checks the entry's
conditions in the template, and
`tests/playwright/specs/create-board-from-card-menu.e2e.js` that an editor sees
it and a read-only member does not.

</details>

**Board menu** - an entry that had no way in.

<details>
<summary><a href="https://github.com/wekan/wekan/commit/b00e2c81333032063bad33092181cc917911384f">All Boards Settings is back in the board menu, below Date, for board admins</a>. Thanks to xet7.</summary>

The entry was commented out for the "icons random dance"
([#4214](https://github.com/wekan/wekan/issues/4214)), which left its popup -
card counters and member avatars on All Boards, card aging, auto-archive and
personal list widths - with no way in. The All Boards tiles now read one fetch
of `getAllBoardsTileData` instead of reactive cursors, so the loop cannot
return. `tests/boardMenuOrder.test.cjs` pins its place and its board-admin
guard; `tests/playwright/specs/all-boards-settings-menu.e2e.js` opens it and
saves a row.

</details>

**Shared templates** - one choice for the whole instance, and the targets that
it allows.

<details>
<summary><a href="https://github.com/wekan/wekan/commit/c0339ccc592ceb3f14f5339db864b2e63004ca98">The group kinds to share templates with are an instance setting, and the targets appear</a>. Thanks to xet7.</summary>

Which group kinds Admin Panel / People / Shared templates allows came from the
browser's localStorage, so it differed per browser and was empty for everyone
but the admin who ticked it. It is `Settings.sharedTemplatesScopes` now,
published to every client, and an admin's earlier ticks are carried over once.
The All Boards / Templates targets were empty for everyone anyway:
`getMyShareableGroups` did not await the user, and read the groups from a
Promise. `tests/sharedTemplatesScopesSetting.test.cjs` and
`tests/playwright/specs/26-shared-templates.e2e.js` check the setting, and that
a user in another browser gets the targets.

</details>

**Sandstorm** - notifications of comments.

<details>
<summary><a href="https://github.com/wekan/wekan/commit/a24e3a49a9bb4ce64cc692d4ce75c2cbbed0a9aa">Comment activity notifications await the card, comment and board</a>. Thanks to xet7.</summary>

The Sandstorm activity notifier read the card, the comment and the board from
`ReactiveCache` without `await`. On the server those are Promises, so
`comment.text.match` threw on every comment activity and a card's members were
never found. `tests/serverReactiveCacheAwaited.test.cjs` sweeps `server/` for
any other unawaited result kept in a variable.

</details>

and has the following developer-facing changes:

<details>
<summary><a href="https://github.com/wekan/wekan/commit/49dbdbb6d62d10dbcfd7b9f922221f76ba04c875">Push Snap to Store releases the release's snaps to every Snap Store channel</a>. Thanks to xet7.</summary>

On v13.20 every build was green and the snaps were on the GitHub release, but
the Snap Store kept the old version: the store kept the uploads in processing
and never released them. The new workflow runs after every release, and by
hand for any tag: it releases each wekan, wekan-ondra and wekan-gantt-gpl snap
of the release to stable, candidate, beta and edge - a revision the store
already has without uploading it again, a new one after its upload - and fails
when a snap still did not reach a channel. `tests/snapStorePush.test.cjs`.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/c4da72ff72ddbe51370bd94ceb19a96b1c540ed5">The shared templates spec runs its tests in order and waits for the reset</a>. Thanks to xet7.</summary>

The scopes are one instance setting now, so the spec's tests run serially,
wait until the page shows the reset the test server sees at its next database
poll, and find each template link inside its own group.

</details>

- [v12.49 is kept in old-CHANGELOG/2026/10.md, where the changelog's size budget moved it](https://github.com/wekan/wekan/commit/3a1d6701554b95bd594828b36021bb187ea565b1). Thanks to xet7.

<details>
<summary><a href="https://github.com/wekan/wekan/commit/11992ac951278a22d376d079e7dfe0347112b04e">The built server bundle is checked with node --check; the streamed export no longer stops the server starting</a>. Thanks to xet7.</summary>

A parameter of the page-at-a-time export was named like a const in its
function's body, so the server bundle did not load; no node suite loads that
ES module, so all of them passed. `tests/serverBundleSyntax.test.cjs` now
checks the built bundle whenever a build is there. The fault never reached a
release.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/905f60a1ea15aa240a65c83d32ba505d6608b6d6">UI specs: Release Burndown gets a release to show; the upload limit test signs in by the login cookie</a>. Thanks to xet7.</summary>

The reports spec seeds a Scrum release; the limit test POSTs with the HttpOnly
login cookie, as the page's own upload does, and checks the warning names the
limit.

</details>

and updates the following documentation:

<details>
<summary><a href="https://github.com/wekan/wekan/commit/0c277c4d187e59f3e32e1ce1cc04900009a8e047">The docs follow the menus and cover this release's features; README lists what WeKan has</a>. Thanks to xet7.</summary>

Scrum meetings moved under Board Settings, where they are turned on. The
Board Settings Card, List and Scrum pages name the flow fields, list
policies, Definition of Ready, standup and retrospective settings, and Admin
Panel / Settings / Features the new Kanban and Scrum features. Docs that still
said Settings / Visibility / Features name the pane where they are now.
Newest-Features.md has a November 2026 guide, and README.md and the
wekan.fi docs page list the reports, the flow features, the mail, calendar and
chat imports and the paged exports. The docs link and menu suites pass.

</details>

and improves the following translations:

**Languages updated:** 245 languages.

<details>
<summary><a href="https://github.com/wekan/wekan/commit/d1732bd3a598e7e2828a4596ec4b60765759003f">Locale files that held another language get their own</a>. Thanks to xet7.</summary>

Values in another language than their locale's tag are replaced with the tag's
language: Northern Sami seeded in Finnish, Veps in Venda, Maltese sentences in
Italian, Northern Ndebele in Shona, Uzbek in Latin letters in the Arabic-script
file, Wolaytta in Ethiopic script, Tsonga in Swati, Luganda in Swahili, the
Armenian "board" and the Vietnamese "history". Words correct in both languages
are kept. Low confidence: the chart and metric names in Veps, Wolaytta, Tsonga,
Luganda and Northern Sami.

</details>

Thanks to above GitHub users for their contributions and translators for their
translations.

# v13.20 2026-11-19 WeKan ® release

**In short:** The **REST API** card lists of a list and of a swimlane now carry
what a syncing client needs - when a card changed, its labels, members and
custom field values - so syncing a board needs no request per card. **build.sh**
and **build.bat** can run a single **Playwright** spec.

This release adds the following new features:

<details>
<summary><a href="https://github.com/wekan/wekan/commit/97809cbb3373400992766826aa49349cf89539b7">REST API: the card lists of a list and of a swimlane carry modifiedAt, labelIds, members and customFields</a>. Thanks to rmb82 and xet7.</summary>

`GET /api/boards/:boardId/lists/:listId/cards` and
`GET /api/boards/:boardId/swimlanes/:swimlaneId/cards` returned only the
title, description, placement, dates, assignees and sort of each card. A client
keeping a copy of a dozen boards ([#6928](https://github.com/wekan/wekan/issues/6928))
had to GET every card on its own to learn its labels, members or custom field
values, or whether it had changed. Each item now also has `modifiedAt`,
`dateLastActivity`, `labelIds`, `members` and `customFields`
(`[{ _id, value }]`), and both routes build it in
`models/lib/restCardListItem.js`, so they stay alike. The board access check
is the same and there is no extra query. An admin-only custom field's value is
still `null` for a member who is not a board admin, through the same
redaction as the single-card GET. Each item carries its `boardId` so that
redaction is scoped to this board, and an admin of it still reads a field
shared with other boards. `tests/restCardListFields.test.cjs` pins the fields,
that nothing else of the card is added, and the concealment;
`tests/playwright/specs/rest-card-list-fields.e2e.js` checks both routes
against a running server, as a board admin and as a member.

</details>

and adds the following developer tooling:

<details>
<summary><a href="https://github.com/wekan/wekan/commit/e1d6ad77c0c0c687b74d930b9d361d422891ccb8">build.sh and build.bat: Tests -> Playwright single spec runs one spec on the browsers you choose</a>. Thanks to xet7.</summary>

Running one Playwright spec used to mean starting a server by hand and calling
Playwright with the right environment, or running a whole suite. The new Tests
menu option, and `./build.sh --playwright-spec <spec>
[chromium|firefox|webkit|all]
[title filter]`, find the spec by its file name or a part of it. A WeKan
already answering on `:3000` is used as it is. Otherwise a fresh bundle is built
and the test server started the way the whole-suite runs start it, and stopped
afterwards, so a single spec does not pass or fail on a stale bundle. Each
browser runs natively when it can launch and in the Playwright container when
it cannot; Chromium in the VSCodium Flatpak on arm64 runs natively. Logs go to
`.tools/log/test-playwright-spec/<datetime>/`.
`tests/playwrightSingleSpec.test.cjs` checks how a spec is found, that a wrong
spec or browser is refused before anything is built, and that both menus start
and stop the same server.

</details>

Thanks to above GitHub users for their contributions and translators for their
translations.

# v13.19 2026-11-19 WeKan ® release

**In short:** **Release builds** no longer fail when the **Snap Store** is slow
to process an upload, or when a **Termux** or **BSD** package mirror has a bad
minute.

This release fixes the following bugs:

**Release builds** - an outside service having a slow moment no longer fails a
target.

<details>
<summary><a href="https://github.com/wekan/wekan/commit/d49922a6da63e6b71c18521dcb630eb7559a698d">Snap uploads wait a bounded time for the store, and package mirrors are retried</a>. Thanks to xet7.</summary>

In the v13.18 release run, every wekan and wekan-gantt-gpl snap uploaded and
then sat in the Snap Store's "Status: processing" for hours. `snapcraft upload`
polls that with no limit of its own, so GitHub cancelled the jobs at their
`timeout-minutes` (2 hours native, 6 hours Launchpad) and reported a failed
release. The wekan-ondra snaps, in the same run, were processed in five
minutes. `releases/snap-upload-retry.sh` now gives one upload 30 minutes
(`SNAP_UPLOAD_PROCESSING_BUDGET`). A revision the store has accepted is not
uploaded again: the channels were sent with it, so the store releases it itself
when processing finishes, and the job says so in a warning and in its summary.
An upload cut off before the store accepted it is retried.

Bun android-arm64 died on a Termux mirror mid-sync ("File has unexpected size
... Mirror sync in progress?"), and Bun freebsd-x64 on a FreeBSD package mirror
that was briefly unreachable ("No route to host"). The Termux installs of the
Bun and Android bundles, and single-file's i386 libraries, now go through
`releases/apt-install.sh`, which waits a mirror out. It now also works in
Termux, which has no sudo and keeps apt under its own prefix. Every FreeBSD,
OpenBSD and NetBSD VM `prepare` retries its package install five times, and
says that the mirror is down when it gives up.

`tests/snapUploadProcessingBudget.test.cjs` runs the upload script against a
fake snapcraft: one that is still processing, one cut off before the store
accepted it, and the normal and refused cases. It also checks that no workflow
uploads around the script. `tests/vmPrepareRetry.test.cjs` checks the retry
loop in every VM `prepare`, and that it gives up after its last attempt.
`tests/releaseAptInstall.test.cjs` covers Termux mode and now checks every
workflow for a bare `apt-get`.

</details>

Thanks to above GitHub users for their contributions and translators for their
translations.
