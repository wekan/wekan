# WeKan ® 2026-12 releases, part 2

Moved out of [CHANGELOG-big.md](../../CHANGELOG-big.md) to keep that
file small enough to open (wekan/wekan#6580). Nothing here has been changed:
a release section is a record, and it reads the same as it did there.

This is part 2 of 2, newest first: [1](12.md), 2.

Releases per day:

| 2026-12 | Releases |
| --- | --- |
| 02 | 3 |
| 03 | 2 |
| 04 | 2 |
| 05 | 1 |
| 06 | 1 |
| 07 | 1 |
| 08 | 1 |

# v13.48 2026-12-08 WeKan ® release

**In short:** **Global search** keeps active sessions long enough to finish
searches and navigate their results. Code in a selected **Modern Dark** card
title stays readable. **Jira Data Center** sync preserves single-line code,
noformat macros and local anchor links when writing back a description edit.
**Notion** can resume larger bulk imports and import pages with up to 10 MiB
of Markdown. **Desktop list headers** fit the title and controls on one row.

This release fixes the following bugs:

<details>
<summary><a href="https://github.com/wekan/wekan/commit/601650df604a8739dc98a794d3c8e8bbaa9c4584">Remove extra space from desktop list headers</a>. Thanks to MaxWeissenborn and xet7.</summary>

Expanded desktop lists show the collapse caret, title and controls in a
single row by default. Long titles wrap within the available width.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/3b86588a994095ed0004a7fde1e8c8fa8673c3c0">Sync single-category OpenProject work packages</a>. Thanks to xet7.</summary>

On an unfiltered list, the mapped category field can set or clear the source
category when OpenProject’s edit form allows it. Sync checks for a unique
allowed category before writing and reports ambiguous names.

[OpenProject API export](https://github.com/wekan/wekan/commit/3f750f9123cc33e5c29e1578a338f436efe6000a)
uses the edited category when exporting a card or list with custom fields
selected. It supports the destination's single-category and multiple-category
forms and uses the card's explicit category value ahead of older labels.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/fb1ec3a89d3a39e273215b1cbf164533123d9a7c">Preserve Jira Cloud table display settings</a>. Thanks to xet7.</summary>

Description edits and API exports retain the table width, layout, display
mode, and row numbering when Jira supplies them.
<a href="https://github.com/wekan/wekan/commit/3b1acfba40c8cf01004487277ee33d6f8c3dbdea">Tables without a header row</a>
also keep their original structure when sent back to Jira.
<a href="https://github.com/wekan/wekan/commit/2089bc5bfc1bf89fbb91fecc0566e7a01617c1b0">Cells in rectangular tables</a>
retain their column widths, background colors, and local identifiers.
<a href="https://github.com/wekan/wekan/commit/f93cdf6488b84ef03348e93c157943dc08dffcb9">Merged cells</a>
retain their row and column spans on write-back. The card displays their
text without printing Jira table metadata.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/7a9c4d1d8012fc68187c186178ac96160d063d4d">Resume larger Notion bulk import checkpoints</a>. Thanks to xet7.</summary>

WeKan stores the cursor and compresses each page separately so bulk imports
can resume beyond 256 MiB of decoded or 64 MiB of encoded checkpoint data.
Checkpoints written by earlier versions remain readable.
A <a href="https://github.com/wekan/wekan/commit/82e2a77430b930134130df5ed1cfe5a7c7200c30">one-time import</a>
can also read up to 10 MiB of Markdown per page.
<a href="https://github.com/wekan/wekan/commit/d79d98b56589de4225bb076c8f5ed2a3f6b95d49">Notion List Sync</a>
reads up to 7 MiB of Markdown per page and preserves the description and
its history when replaying an interrupted Sync.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/7ccf20ad15cebb664e3b1fa196a98e4a58743609">Wait for chart button theme colors in browser tests</a>. Thanks to xet7.</summary>

The test waits for the reference button to have a computed color before
checking the chart action in its normal, hover and focus states.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/4ceb5f1be77ac9a6b5a8b775a4ed5b69966fb6d2">Open the seeded card directly in custom field link tests</a>. Thanks to xet7.</summary>

The test opens the card by its route before checking custom field links,
so the setup no longer depends on a minicard click after changing language.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/96e4f43f690155538a863d29b2a7fa0a5351870a">Preserve multiline Jira Data Center color macros</a>. Thanks to xet7.</summary>

List Sync restores the original color around an edited section, including
sections inside Jira panels and quotes. Inline macros also preserve named
colors and three-digit hex values. When an inline color is nested,
<a href="https://github.com/wekan/wekan/commit/24fdbdccb48d7cbd3736d5f6cc805b77aa627879">the outer color resumes</a>
after the inner color ends.
<a href="https://github.com/wekan/wekan/commit/6c487fc961b53fdb1557e3312b3bcba501362c21">Nested multiline sections</a>
also preserve both colors when List Sync writes back a description edit.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/d19a91f68849ba9bf1ea3d4bbd190efc5ee0a9ec">Preserve inline media already present in Jira Cloud descriptions</a>. Thanks to xet7.</summary>

Imported descriptions show numbered references. Write-back restores the
original inline nodes and their metadata from the same issue. Live Jira Cloud
acceptance remains to be verified.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/804db02a948d6c76f53879d606207fce04c022d9">Isolate browser tests that change shared feature and card settings</a>. Thanks to xet7.</summary>

These tests run in the serial settings pass and restore the original settings
even if an assertion fails.
Tests that change <a href="https://github.com/wekan/wekan/commit/a37cbc626fcde1fc516549c206a650164e330453">registration and password policy</a>
also use that pass to keep the policy stable during each test.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/80ba54cb3905c77550c390df6f275127e5729330">Preserve Jira Data Center anchors and local links</a>. Thanks to xet7.</summary>

Imported links jump to the named anchor in the same card description. List
Sync sends both the anchors and their links back to Jira when the description
changes. Anchor parsing uses
<a href="https://github.com/wekan/wekan/commit/91c99d6685d9680e2aa1684e661a99e9492e2f8b">literal patterns</a>.
<a href="https://github.com/wekan/wekan/commit/41955f87884b9bd0e0a645dc2c19a2c005d9a11a">Cross-issue links</a>
open the named section in the source Jira instance when the issue includes
its REST URL. List Sync preserves Jira’s original link notation in edits.
<a href="https://github.com/wekan/wekan/commit/e30a6147f63baf7e164c4465e95725a25cb72b73">Captions with mixed formatting</a>
stay together as one link.
<a href="https://github.com/wekan/wekan/commit/b6bf67db0e76d10a27ded83e3c958d5b96b3bd24">Bracketed URLs and email links</a>
also keep their Jira notation, including links with an email subject.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/68a4f1caf7ff149f84db4357df3c0dc0de6fc9ad">Show the correct controls in the template picker</a>. Thanks to xet7.</summary>

The picker uses the selected template type to render its results and
board selector. The card-template test checks that the Template link opens
the picker in template mode and that the new card belongs to the current
board.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/c325b82c27fd371916b6054367d53752ef5613aa">Preserve compact Jira Data Center code and noformat blocks</a>. Thanks to xet7.</summary>

Description write-back preserves single-line delimiters, options and literal
text, including code blocks inside panels and quotes.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/6a2d1d096de959881e6091e691158a583e749d91">Keep code readable on selected Modern Dark cards</a>. Thanks to xet7.</summary>

Card titles retain the code viewer's contrasting colors. Browser tests that
change the instance-wide viewer policies now run in the
<a href="https://github.com/wekan/wekan/commit/c9f37a01f9a57da356142a2fb3205a25fc04b8b5">serial settings pass</a>.
The <a href="https://github.com/wekan/wekan/commit/da87bbd7d444496c0a85bfe12bda64225cd607c8">contrast unit check</a>
also checks that the selected-card rule preserves the code palette.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/8b041ffd15a4c3f337b204b9b25abd1d97d7612d">Keep global search sessions for a full day</a>. Thanks to xet7.</summary>

Search cleanup previously removed sessions after one millisecond, which could
interrupt concurrent searches and pagination. When a search browser test fails,
it <a href="https://github.com/wekan/wekan/commit/f7d6a21e3d6450a6da9b72a7119e0f2b8063459f">saves the search session diagnostic</a>.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/b78e91b50336efb623e92ee21455b42d8969fb1f">Restore global search pagination and text ranking</a>. Thanks to xet7.</summary>

The total includes matching cards beyond the current page. Each click moves
one page, and free-text searches preserve their ranking across pages.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/97995dec3de5d3ada35ca57adbae7a4ab47d3acf">Hold card moves pending while browser tests check their drop previews</a>. Thanks to xet7.</summary>

The tests release the move after checking the preview and then verify the saved
card order.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/684489748ee311b3784f4ad7910b02897fe08073">Run rule unit tests with the card-field action definitions</a>. Thanks to xet7.</summary>

The <a href="https://github.com/wekan/wekan/commit/3a7a2c2fbe5d20349c0cd536f4157db6d4cd9289">rule comment and Sandstorm workflow checks</a>
also follow the current list permissions and app market configuration.

</details>

# v13.47 2026-12-07 WeKan ® release

**In short:** WeKan uses **Meteor 3.6.2**. The **tracker compatibility APIs**
can edit cards with WeKan's revision checks in place. The **card REST API**
returns HTTP 403 for protected custom-field edits, and personal API token
labels are present in every catalog. **Checklist text edits** now have a
preview and can be undone through History. **List role restrictions** also
apply to rule-driven card changes and comment edits and deletions.

This release fixes the following CRITICAL SECURITY ISSUE of [ListLockBleed](https://wekan.fi/hall-of-fame/listlockbleed/):

<details>
<summary><a href="https://github.com/wekan/wekan/commit/5effdbdf84837d59b9cba209eaa929951a9052fd">Enforce list role exceptions on rule and comment mutations</a></summary>

Checklist and <a href="https://github.com/wekan/wekan/commit/6ae0b60e18a151ecfdd65dbc2c76ecbd80104cf1">card-field rules</a>
honor list write restrictions, including in List Sync and through linked
cards. Rule comments honor list and assigned-only permissions. Comment
edits, deletions, and their <a href="https://github.com/wekan/wekan/commit/776ee791099d4487b034c1c0a5050b16b2d28c2b">controls</a>
honor list comment restrictions. Admin Panel / Problems records denials.
Thanks to waterxx666 and xet7.

</details>

and adds the following features:

<details>
<summary><a href="https://github.com/wekan/wekan/commit/0dfc99a29a4e7d1297d50b83c42bdd1eb97518c8">Preview bulk checklist edits and undo them in History</a>. Thanks to LayonFMartins and xet7.</summary>

Review additions, kept items, and removals before confirming. The preview
flags removed items with due dates, assignees, or linked cards. Each save is
one History change with Undo, Redo, and Restore.

</details>

- [Preserve single-line Jira Data Center quote delimiters and whitespace during description write-back](https://github.com/wekan/wekan/commit/bf84786934c6ca45368209febb9a84bbc1a3804d). Thanks to xet7.
  [Compare the descriptions using parsed Markdown tokens](https://github.com/wekan/wekan/commit/43ef75c229304a0a5119fc08c9b8ad681db7d251).

- [Preserve Jira Data Center panels and quotes nested together during description write-back](https://github.com/wekan/wekan/commit/844ee61643c68290ec705abc71cb7e5254aa911e). Thanks to xet7.

- [Preserve compact Jira Data Center panels during description write-back](https://github.com/wekan/wekan/commit/97f99530cf25e09b813a466b5415e08c5afbb47c). Thanks to xet7.

<details>
<summary><a href="https://github.com/wekan/wekan/commit/24ddff30e8d117ce01b241099ce314fe537a96c6">Preserve top-level Jira Cloud media during description write-back</a>. Thanks to xet7.</summary>

Card descriptions show numbered references for standalone media blocks. List
Sync preserves the original media when writing text back to the source issue.
Export to a new Jira issue keeps the references as text.

</details>

- [Export the OpenProject responsible user separately from the assignee](https://github.com/wekan/wekan/commit/8a75039f1df8b9e3884d3b74f48c0f523b9e64a9). Thanks to xet7.

- [Export card watchers to OpenProject when People is selected and report skipped watcher additions](https://github.com/wekan/wekan/commit/3c257b47f5612173d807b381c5c1c69019ddbc23). Thanks to xet7.

- [Export OpenProject user-valued custom fields using the destination work package's allowed principals](https://github.com/wekan/wekan/commit/a693c169fcc8ea8b3d9e589d4474185714a788dd). Thanks to xet7.

This release fixes the following bugs:

- [Run shared SMTP Playwright fixtures serially so the native browsers and Docker Firefox can bind the same test port](https://github.com/wekan/wekan/commit/9bffe1ed60a8d0f3d67f1af116d6a2b3915d07be). Thanks to xet7.

- [Wait for an active card drag before testing long-list scrolling and drop persistence](https://github.com/wekan/wekan/commit/6da048e3ff39af88b224652aa2948b21464ea6e4). Thanks to xet7.

- [Update the Node regression checks for suppressed History recording and the swimlane resize grip](https://github.com/wekan/wekan/commit/0416fa238379847f342ef7ec79b74d354217b733). Thanks to xet7.

- [Use the configured WeKan server for single-spec Playwright tests, including URLs with a path prefix](https://github.com/wekan/wekan/commit/b91fb8c5984d5c578128c554f058eb6035bc0f4d). Thanks to xet7.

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

- [Record client connection and search session diagnostics when the Playwright global search assertion fails](https://github.com/wekan/wekan/commit/b849f0c9d9cc400f4bcd955199eaea2b89b902a6). Thanks to xet7.

- [Keep the Board View Settings browser test focused on the resize grip for each keyboard resize](https://github.com/wekan/wekan/commit/e3f114a334899e03a7a570d43bbc94619c96d4ac). Thanks to xet7.

- [Wait for Feature Profiles to load before allowing administrators to add or save profiles](https://github.com/wekan/wekan/commit/6ba948298e7809e619a60afd12c994ce0817785d). Thanks to xet7.

- [Run browser tests that change instance-wide feature, import and export settings serially in Everything](https://github.com/wekan/wekan/commit/a36c661b253651dcf15ed52f2d723a09183485bc). Thanks to xet7.

- [Use the open Board View menu in Map View browser tests when it covers its trigger](https://github.com/wekan/wekan/commit/bdeab5a81496093abdfb571c6381cda3343126e6). Thanks to xet7.
- [Wait for the localized notification bell and unread activity in the Corsican drawer browser tests](https://github.com/wekan/wekan/commit/e6139df93532d9f44b2ccec99921755d8390127c). Thanks to xet7.
- [Wait for Trello ZIP import navigation before reopening the import form in the round-trip browser test](https://github.com/wekan/wekan/commit/9ded2fc908c2cffded65b36ca5e8dbf9a92890fa). Thanks to xet7.
- [Enable the instance split-list feature before testing its minicard control](https://github.com/wekan/wekan/commit/583c5f86e4405550f5a8988d7e3a90795caf244a). Thanks to xet7.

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
