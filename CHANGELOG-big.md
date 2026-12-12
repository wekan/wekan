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

# v13.52 2026-12-11 WeKan ® release

**In short:** SAML login redemption is bound to the initiating browser, and
comment reactions follow per-list permissions. API documentation builds
handle nested Jira schemas. Jira imports preserve workflow metadata and
use supplied audit, Data Lake and board configuration records to reconstruct
sprint history. Basecamp import and List Sync carry more card and to-do data,
while OpenProject transfers preserve more planning and custom field data.
Telegram and Discord ZIP uploads work, checklist add controls are visible on
dark cards, and admins can opt in to card assignments through write-scoped
personal API tokens. Windows launcher and release recovery checks were also
updated.

This release fixes the following CRITICAL SECURITY ISSUES:

<details>
<summary><a href="https://github.com/wekan/wekan/commit/2da2e8e2a298cc4330077d378f6f6c00ed95e01d">Bind SAML login credentials to the initiating browser</a>. Thanks to thicccat688 and xet7.</summary>

Both popup and redirect login require the browser's verifier before a
validated SAML credential can be used.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/1136682b581f75dd634216f180bb2609a1834a9a">Enforce list comment permissions on reactions</a>. Thanks to khanwhlee and xet7.</summary>

Reaction writes follow the comment permission of the card's current list.

</details>

and fixes the following release build and catalog checks:

<details>
<summary><a href="https://github.com/wekan/wekan/commit/ebb890c18dc2461b172a06f839398935afd4967d">Generate distinct OpenAPI schemas for nested array properties</a>. Thanks to xet7.</summary>

Nested Jira fields now generate valid YAML. Redocly rendered the REST API
documentation successfully.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/f9858a33993386022051cd82758ec855566be95a">Keep personal token setting keys in locale catalog order</a>. Thanks to xet7.</summary>

The locale catalogs contain the setting in source order. The existing
English and Finnish labels were kept, and missing translations are tracked.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/8104a95a381c16b9dbc159e49ffef0ad7c1c0694">Translate the personal API card assignment permission</a>. Thanks to xet7.</summary>

The permission label is available in every non-English catalog.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/493206be245b003f157a5efc9baa0f74e40dc82b">Restore the standalone Sync run report test</a>. Thanks to xet7.</summary>

The test harness now supports the method's argument validator and runs
its checks for fresh list write access and private report records.

</details>

and improves Jira import and export:

<details>
<summary><a href="https://github.com/wekan/wekan/commit/0d62738192bde381284dcfd7c960474a63db4ead">Preserve Jira project workflow status descriptions</a>. Thanks to xet7.</summary>

Scrum import keeps the status descriptions and category names provided by Jira.
The board sidebar displays the source status catalog by issue type, and Jira
and WeKan whole-board JSON exports preserve it.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/53c24c508b746e20dec6eedcef5c66a1de8bbe84">Recover Jira sprint commitments when the current Sprint field is omitted</a>. Thanks to xet7.</summary>

When Jira returns past sprint assignments without the current Sprint field,
WeKan uses recorded membership changes to reconstruct partial sprint snapshots.
Issues added after the sprint started and issues removed before it started are
excluded from the initial commitment.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/5bfec9f71c3acea62ba3385754518cf71ea364d0">Document how to verify reconstructed Jira sprint history</a>. Thanks to xet7.</summary>

The Jira import guide identifies Cloud Data Lake membership and status
history and Data Center sprint audit events. It explains how Jira's board
column rule can produce different counts from the Data Lake's Done category.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/7ad8347c2f00000d81c5cc81d09e44568f8f945a">Recover missing Jira sprint dates from supplied audit events</a>. Thanks to xet7.</summary>

Jira Data Center JSON imports can use SprintOpenClose events to fill missing
actual sprint start and close dates. Recovered dates allow reconstruction of
partial snapshots from the available issue history.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/80a79139acdd223b6a2f4413dd23646d0ee79627">Use supplied Jira Cloud Data Lake sprint history</a>. Thanks to xet7.</summary>

Jira Cloud JSON imports can use Data Lake membership events and status
intervals for imported issues without a Jira security level. The resulting
partial snapshots survive board export.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/fefc4154f423d5e9919d9e25ad2a160a4a81f8ed">Apply Jira board completion columns at sprint boundaries</a>. Thanks to xet7.</summary>

Jira JSON imports can apply a supplied board configuration at the exact
sprint boundary. Statuses in the last populated column count as complete,
matching Jira's board rule for those statuses.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/48fe10325c4dbaf0870a148b15edca94b10bafdd">Recover missing Jira sprint dates from supplied Data Lake records</a>. Thanks to xet7.</summary>

Jira Cloud JSON imports can use Data Lake activation and completion
timestamps for known sprints with missing actual dates. Existing dates are
preserved, and conflicting evidence is ignored.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/ff180fef0f6ebed29ce09226806150c97a50740f">Preserve historical Jira sprint estimates from supplied Data Lake records</a>. Thanks to xet7.</summary>

Jira Cloud JSON imports can use supplied estimate intervals for the mapped
numeric field at each sprint boundary. Zero and explicit clears are
preserved, and current card estimates still come from the issue data.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/9da9c911e741644ed1a0f5bdeffafba3ff15f6c4">Keep later Jira issue values out of historical sprint snapshots</a>. Thanks to xet7.</summary>

When supplied membership evidence places an issue in a sprint, a later issue
update cannot establish the earlier estimate or status. The snapshot keeps the
issue and uses independent evidence for historical values when available.

</details>

and adds the following features:

- [Continue Jira imports when optional project metadata is unavailable](https://github.com/wekan/wekan/commit/dfef12a1cb18d710f4d176c9f2c4fe05e7040b11).
  If Jira rejects an optional scheme or role lookup, WeKan still imports
  the issues and metadata that are available. Thanks to xet7.

- [Preserve Jira project issue security schemes](https://github.com/wekan/wekan/commit/51b95a6f23e32d30761047b3b3b6a64b96839208).
  Jira Cloud and Data Center project import retains the assigned scheme and
  its level definitions. The board sidebar shows the default level and
  whole-board JSON preserves the scheme. Membership stays in Jira. Thanks to
  xet7.

- [Preserve Jira Cloud project features](https://github.com/wekan/wekan/commit/bb4098f13e0fff98968a5d1e0db52175ca3c0f9c).
  Jira Software Cloud import records project feature states, prerequisites,
  and locked toggles. The board sidebar shows feature states, and whole-board
  JSON export preserves the configuration. Thanks to xet7.

- [Preserve Jira Cloud team-managed project hierarchy](https://github.com/wekan/wekan/commit/da8b3203ce93e88ebfb76c00ba1a743d794179fd).
  Project import retains the level names and assigned issue types returned by
  Jira. The board sidebar displays the levels, and whole-board JSON export
  preserves them. Thanks to xet7.

- [Preserve Jira project permission schemes](https://github.com/wekan/wekan/commit/25c2dbda79de7d57b60e303f90b07de3939d065e).
  Jira Cloud and Data Center import can retain the assigned permission scheme
  and available grant keys and holder types. The board sidebar and whole-board
  JSON preserve these records without holder identities. Thanks to xet7.

- [Preserve Jira project notification schemes](https://github.com/wekan/wekan/commit/23795c3096c310db22496bd1228e0a1ef30f6ba2).
  Jira Cloud and Data Center API imports can retain the project's notification
  scheme. Jira Cloud import includes available events and recipient types.
  The board sidebar displays these records, and whole-board JSON export
  preserves them. Recipient identities are omitted. Thanks to xet7.

- [Preserve Jira Cloud field associations and settings](https://github.com/wekan/wekan/commit/7fb67498403a8d207d5806edb8a282d4003c378d).
  Project import carries field restrictions, descriptions, required settings,
  renderers, and per-work-type overrides from the confirmed field scheme.
  The board sidebar and whole-board JSON retain these details. Thanks to xet7.

- [Preserve Jira Cloud project field schemes](https://github.com/wekan/wekan/commit/788e3c891ceddcc827c226f7b1d2e4d9af31cb11).
  Company-managed project imports retain the field scheme confirmed by
  Jira Cloud's Field Schemes beta API. The board sidebar shows the scheme,
  and whole-board JSON export keeps its details. Thanks to xet7.

- [Preserve Jira Cloud screens, tabs, and fields](https://github.com/wekan/wekan/commit/6e143ceaa3aec21d6d0002b849bf6277fc91dcf5).
  Company-managed project imports retain the operation screens behind the
  issue type screen scheme, including tab and field order. The board sidebar
  displays the layout, and whole-board JSON export keeps it. Thanks to xet7.

- [Preserve Jira Cloud issue type screen schemes](https://github.com/wekan/wekan/commit/be74e5c33db7fa9eb50f9f77f596b211f96a4a12).
  API import reads a company-managed project's screen scheme and its default
  and issue-specific mappings. The board sidebar shows the mappings, and
  whole-board JSON export keeps them. Thanks to xet7.

- [Write back OpenProject priority and phase labels](https://github.com/wekan/wekan/commit/cb31b915b17cbe363d53e36ca0b3a2f91a7a6d31).
  List Sync can replace a work package's priority from a single priority label
  and assign or clear an optional project phase. It checks allowed choices
  against the work package form. Thanks to xet7.

- [Write back OpenProject category labels](https://github.com/wekan/wekan/commit/536fb708901bdade4493fe7c08160797e782864b).
  List Sync resolves category labels through the workspace's allowed values
  and validates additions and clears on the work package form. It supports
  category collections and the older single-category field. Thanks to xet7.

- [Write back OpenProject observed version labels](https://github.com/wekan/wekan/commit/9d41df9eeadc06c8afa048560346848104bec6dd).
  On unfiltered sources with Labels and write-back enabled, List Sync
  validates additions and clears through the work package form and uses
  the package lock version. Card and swimlane previews show pending label
  edits. Thanks to xet7.

- [Preserve OpenProject repository pipeline records](https://github.com/wekan/wekan/commit/ce61969a163fe5c7c264f6b3c51c769fbc687b5f).
  Import and List Sync read CI pipeline records linked through merge requests.
  OpenProject JSON export retains their status, timestamps, links, and merge
  request references. Sync keeps saved pipelines when the source collection
  is unavailable. Thanks to xet7.

- [Preserve OpenProject merge requests, branches, and commits](https://github.com/wekan/wekan/commit/051344ff19ec1d8917e96114e1b838762248eb6a).
  Import and List Sync preserve these repository records in separate card
  custom fields, and OpenProject JSON export restores each collection.
  List Sync keeps saved records when access is denied and clears a collection
  when OpenProject returns it empty. Thanks to xet7.

- [Preserve OpenProject repository issues in import, export and Sync](https://github.com/wekan/wekan/commit/d06cd825acdbbf2bec53a5d2199967a35ba796b9).
  Work packages retain linked repository issues in a card custom field and
  in OpenProject JSON export. List Sync keeps the saved collection when
  OpenProject denies access and clears it when the source returns an empty
  collection. Thanks to xet7.

- [Allow admins to opt in to personal token card assignments](https://github.com/wekan/wekan/commit/0402d19f82bd9825ba95f90f7ceedbd55ea40228).
  The option is off by default. When enabled, write-scoped personal API
  tokens can set card members and assignees when creating or editing a
  card. Board scope and active membership checks still apply.
  [#7020](https://github.com/wekan/wekan/issues/7020). Thanks to
  MaxWeissenborn and xet7.
- [Preserve Jira Cloud description link metadata](https://github.com/wekan/wekan/commit/acc7d1e1c57c1837c19759c2a3b4bf5be8c218a1).
  API import, description write-back and API export retain a link's collection,
  ID and occurrence key. Adjacent links with different metadata remain distinct.
  Thanks to xet7.
- [Sync inline Basecamp card and to-do attachments](https://github.com/wekan/wekan/commit/998ca526b3f4d109a33a3f09651b44a9de5df6e8).
  List Sync can copy attachments from descriptions and comments. It removes
  missing mirrored files only when Basecamp returns a complete inventory.
  Thanks to xet7.
- [Import inline Basecamp files on cards and to-dos](https://github.com/wekan/wekan/commit/1e3a01efc879c255652245d21a1a6eb3ff7ce09a).
  Basecamp API import copies files named in card and to-do descriptions and
  comments, once per attachment ID. The downloader checks the file size and
  drops API credentials when Basecamp redirects to the download.
  Thanks to xet7.
- [Write back Basecamp card titles and due dates](https://github.com/wekan/wekan/commit/290062518d984dc7a829ced2212555f5860a9406).
  Sync verifies the card and project, and sends a partial update for the
  selected title or due date whose source value still matches the agreed
  baseline. Due dates can be cleared. Thanks to xet7.
- [Sync Basecamp completion and write back to-do changes](https://github.com/wekan/wekan/commit/f3b240f6fb51e0bafe151fd760a808464b0ceefa).
  Sync reads completion on both card-table cards and to-dos, including
  items without due dates. With write-back enabled, WeKan can complete or
  reopen a to-do after checking its project and last agreed state.
  Thanks to xet7.
- [Mirror Basecamp card steps as WeKan checklists](https://github.com/wekan/wekan/commit/296055a7ea20e68487cc5bd5281c3a9b56c9b4ef).
  Select Checklists to sync step titles, order, completion, and due dates.
  Sync preserves local edits and retains existing steps when Basecamp cannot
  provide a complete list. Thanks to xet7.
- [Mirror Basecamp card and to-do comments during Sync](https://github.com/wekan/wekan/commit/ce1235782137564bef425b5b123554f2e1c0a98a).
  Select Comments to mirror additions, edits and removals by Basecamp
  comment ID. Sync keeps existing comments when Basecamp cannot provide a
  complete discussion. Thanks to xet7.
- [Resolve field conflicts from Card and Swimlane Sync](https://github.com/wekan/wekan/commit/075a77e906de5893fb754d40be97093cde0af22f).
  Card and Swimlane previews can resolve conflicts in titles, descriptions,
  dates, and other supported fields using the source configured for that
  scope. Resolving a conflict changes only the reviewed card. Thanks to xet7.
- [Resolve OpenProject custom-field conflicts from Card and Swimlane Sync](https://github.com/wekan/wekan/commit/07d1536091b95b133185703b51959198355736b5).
  Board administrators can keep the WeKan value or apply the source value
  from either preview. The review is tied to that card or swimlane and its
  saved Sync settings. Thanks to xet7.
- [Review and resolve OpenProject custom-field Sync conflicts](https://github.com/wekan/wekan/commit/d0825ca40184367fef8a7b57385a266d25912fde).
  The list Sync popup shows the field name and the local and source values
  for conflicting dropdown and scalar edits. Board administrators can keep
  the local value or apply the source value. Sync rechecks the reviewed
  conflict before resolving it. Thanks to xet7.
- [Write back mapped OpenProject dropdown custom fields](https://github.com/wekan/wekan/commit/259092441f38b956feb98cf8690ec1a1fd232041).
  Board administrators can send single and multiple selections by their
  source references. Sync checks the last agreed selection, confirms the
  edits with the versioned form, and clears optional fields when requested.
  Thanks to xet7.
- [Write back mapped OpenProject scalar custom fields](https://github.com/wekan/wekan/commit/f133f6983118bb25c399af431891d56d62fb46e5).
  Board administrators can send local scalar edits through List, Card, or
  Swimlane Sync with write-back enabled. WeKan sends changes only while the
  source matches the agreed baseline and the versioned edit form confirms the
  value. Required fields reject clears. Thanks to xet7.
- [Import and sync Fizzy boards through the API](https://github.com/wekan/wekan/commit/ff4272dff05bd24a4f19cbf3e2262459026e4167).
  Import preserves columns and published cards, including closed and postponed
  cards. List Sync mirrors titles, descriptions, labels, and completion by
  Fizzy card ID. Thanks to xet7.
- [Follow signed disk redirects for self-hosted Fizzy attachments](https://github.com/wekan/wekan/commit/5007cfc351a3e741aa447a78f88230b08f0c9680).
  Import and List Sync can download files through Active Storage disk redirects
  on administrator-allowlisted private Fizzy hosts. Thanks to xet7.
- [Sync Fizzy card attachments by signed blob identity](https://github.com/wekan/wekan/commit/c3989bd44061565882575201fbc3053e4a127950).
  List Sync copies header and embedded files once per card and retains
  previously copied files when Fizzy omits them. Thanks to xet7.
- [Import signed Fizzy attachments through the API](https://github.com/wekan/wekan/commit/bb646b379ffb230a747d2de177ee2f6df3f1f6bc).
  Import copies card header images and files embedded in descriptions and
  comments. The file requests use the signed links. Thanks to xet7.
- [Discover additional Fizzy assignees through card filters](https://github.com/wekan/wekan/commit/d138c1187fb6deecced6653544d424a0e71b4ba1).
  When a card response caps its assignees, import and List Sync check visible
  board users through filtered requests. Thanks to xet7.
- [Import and sync visible Fizzy card assignees](https://github.com/wekan/wekan/commit/c52c8e3b999d0caa39fccf5673bc17df6cad8242).
  Import offers assignee mapping. List Sync uses verified WeKan email addresses
  and preserves assignments when Fizzy returns an incomplete list. Thanks to
  xet7.
- [Import and mirror Fizzy card comments](https://github.com/wekan/wekan/commit/92a612eac2e178c97ce8ee836ae8a14760e1db04).
  API import carries plain-text comments with author names and timestamps.
  List Sync mirrors complete comment responses by Fizzy ID. Thanks to xet7.
- [Import and mirror Fizzy card steps as checklists](https://github.com/wekan/wekan/commit/e8f4b58f633d58c055f5056b597454efc4bf2236).
  List Sync keeps step IDs, order, and completion, preserves local edits, and
  leaves the checklist in place when steps are unavailable. Thanks to xet7.
- [Import and sync Microsoft Planner basic plans through Graph](https://github.com/wekan/wekan/commit/513350cf96edbef7a3b35c881d7be5d277421069).
  API import carries buckets, task descriptions, dates, completion and
  checklists.
  List Sync mirrors selected fields by Planner task ID. Thanks to xet7.
- [Import and mirror Microsoft Planner task categories](https://github.com/wekan/wekan/commit/91e9a91fa03fd826b166822a47f2042937beaf70).
  List Sync preserves local labels and keeps synced labels when category details
  are unavailable. Thanks to xet7.
- [Preserve Microsoft Planner task reference links on import](https://github.com/wekan/wekan/commit/d21431b562c3c46986d77de6153b1f92cbc4a893).
  Select Attachments and Description to add the source file and web links to
  each card. Thanks to xet7.
- [Import and mirror Microsoft Planner task assignees](https://github.com/wekan/wekan/commit/8bb733e7acd4d5a85b044cb5c70a044d6ae83214).
  API import offers member mapping. List Sync uses verified WeKan email
  addresses and retains manual members. Thanks to xet7.
- [Mirror Microsoft Planner checklist items in List Sync](https://github.com/wekan/wekan/commit/eaac3045659b87ebef6b2e0fc69f929200ca6cc3).
  Sync preserves local edits and retains earlier items when task details are
  incomplete. A Meteor full-app test verified scoped preview and persistence.
  Thanks to xet7.
- [Write back Microsoft Planner titles, dates and completion](https://github.com/wekan/wekan/commit/cecba817a2e58be7b3b07fea6ad710543d3f2385).
  A Meteor full-app test verified scoped write-back, date clears and conflict
  handling. Thanks to xet7.
- [Write back plain-text Microsoft Planner descriptions](https://github.com/wekan/wekan/commit/ef6fd6002e796840eeeab7ed36ed445ed1151dc5).
  Sync uses the task details ETag and retains Markdown edits in WeKan when
  Planner cannot preserve their formatting. Thanks to xet7.
- [Preserve Microsoft Planner task metadata in workbook exports](https://github.com/wekan/wekan/commit/0b7732ddd9dbadd8ca3fce10e278d058928018de).
  API import retains task IDs, priorities, progress and completion metadata for
  the matching workbook columns. Thanks to xet7.
- [Export selected WeKan cards to a Microsoft Planner bucket](https://github.com/wekan/wekan/commit/dff114e016b964864dae09a6321f4df1dc227b69).
  Choose a plan and bucket from the Export menu. Export carries selected dates,
  completion and plain-text descriptions and shows the confirmed task IDs.
  Thanks to xet7.
- [Export WeKan checklist items to Microsoft Planner](https://github.com/wekan/wekan/commit/69eb2a6d34aabe971c928186e9bc745ba6722178).
  Export preserves checklist item order and completion and reports items skipped
  beyond Planner's limit. Thanks to xet7.

- [Import and sync Businessmap boards through the API](https://github.com/wekan/wekan/commit/d752c1d5553ad38de5929288ac5473c25e584770).
  Import active cards with their lists, swimlanes, deadlines and completion.
  List Sync matches cards by Businessmap card ID and mirrors selected titles,
  descriptions, deadlines and completion. Thanks to xet7.
- [Import and mirror Businessmap card tags](https://github.com/wekan/wekan/commit/b280361bfa3a2a3b5e57239881ca6bebbe6f2764).
  Import preserves names and colors, and List Sync keeps previous labels when
  tag details are unavailable. Thanks to xet7.
- [Import and mirror plain Businessmap card comments](https://github.com/wekan/wekan/commit/2440566b2f4f5b932522cf92128b26d3fe416e1a).
  List Sync applies changes by comment ID and keeps previous comments when the
  source response is incomplete. Thanks to xet7.
- [Import Businessmap subtasks into card checklists](https://github.com/wekan/wekan/commit/89d6a979a709b67bbb589d1cf235b77661181686).
  API import preserves their order, titles, completion and due dates. Thanks to
  xet7.
- [Map Businessmap subtask owners during import](https://github.com/wekan/wekan/commit/128fdbce87478258ae19edc5ccdd48a11e499063).
  The People selection lets board and scoped imports assign checklist items to
  mapped members. Thanks to xet7.
- [Preserve Businessmap subtask file links on import](https://github.com/wekan/wekan/commit/98fff4405195ec09d91457282ff2bcf56b054f0e).
  Select Attachments and Description to add links to Businessmap-hosted files.
  Thanks to xet7.
- [Mirror Businessmap subtasks in List Sync checklists](https://github.com/wekan/wekan/commit/5afc52222400ea6022df7c50e25d96d281917b0a).
  Sync preserves local edits and retains the checklist when the source response
  is incomplete. Thanks to xet7.
  A Meteor full-app test verified scoped preview and persistence against a
  Businessmap API fixture.
- [Preserve Businessmap card metadata and position on import](https://github.com/wekan/wekan/commit/0ab4b77ad3a9a2570ce4080991a0c8a313b67d96).
  API import carries card order, color, blocking, custom ID, priority, size and
  the new board’s description. Thanks to xet7.
- [Import and mirror Businessmap card owners](https://github.com/wekan/wekan/commit/39573b9f53bdf3c98934f0f0285c93a86d11635b).
  API import offers member mapping, and List Sync matches verified WeKan email
  addresses. A Meteor full-app test verified preview, unassignment and
  preservation of manual members. Thanks to xet7.
- [Round-trip Businessmap API card identifiers through workbook export](https://github.com/wekan/wekan/commit/d73daac20a31f81c05325cde6949cf21b038ed96).
  API imports keep the internal and custom card IDs, workflow, size and priority
  in the corresponding workbook columns. Thanks to xet7.
- [Import and sync Businessmap card relationships](https://github.com/wekan/wekan/commit/32ba50d97ee0a42662cf65a6b4570e291f517615).
  API import and List Sync preserve parent, predecessor, successor and relative
  links between matched cards. Thanks to xet7.
- [Preserve archived Businessmap cards during API import](https://github.com/wekan/wekan/commit/0994ab4572abec7251beb785b4012d9f14698f54).
  Archived cards keep their last column and swimlane when available. List Sync
  continues to read the active set. Thanks to xet7.

- [Export Jira numeric, text, and date custom fields](https://github.com/wekan/wekan/commit/606a1543b3587496ead05ec0f37f1d428b62d84b).
  API export matches board-visible fields to unique writable Jira fields by name
  and type, then checks the saved values. Thanks to xet7.
- [Export Jira single- and multi-select dropdowns](https://github.com/wekan/wekan/commit/f0d569b6b843a21951fe068accaf8ca87cb12893).
  API export matches options within each destination field and verifies the
  saved selections. Thanks to xet7.
- [Export formatted Jira multiline custom fields](https://github.com/wekan/wekan/commit/007efbb480bc36d61c022ec5bda4820e0a03ef6d).
  API export uses ADF on Cloud and wiki markup on Data Center, then checks the
  saved text. Thanks to xet7.
- [Preserve escaped Jira formatting punctuation](https://github.com/wekan/wekan/commit/23813b1451d994ff2593cdfc83036e8a0ea85d21).
  Escaped formatting marks stay literal, including within styled text and in
  examples of image syntax. Thanks to xet7.
- [Preserve escaped Jira wiki braces during write-back](https://github.com/wekan/wekan/commit/99e8fc915cbe630582b1d87df374d5545657ae39).
  Escaped macro examples display as literal text and keep their escapes when
  written back. Thanks to xet7.
- [Preserve Jira Data Center horizontal rules beside prose](https://github.com/wekan/wekan/commit/cfb20711f2974b9df55c78cfff57e4c6371ef31d).
  Rules stay separate from the surrounding text and keep their line breaks when
  written back, including inside quotes. Thanks to xet7.
- [Preserve compact Jira Data Center headings in write-back](https://github.com/wekan/wekan/commit/88f61dab04cc4107bf7569c273395a944f1f3b40).
  Headings keep their wiki prefix spacing and line breaks around adjacent prose,
  including inside quotes. Thanks to xet7.
- [Preserve Jira Data Center wiki dashes in write-back](https://github.com/wekan/wekan/commit/7b20da831c52fe9d675d0cdc7e3dec4c259a24c1).
  Whitespace-separated en and em dashes render as punctuation and keep their
  wiki notation when written back. Thanks to xet7.
- [Preserve Jira Data Center multiline formatting on import](https://github.com/wekan/wekan/commit/6406b529607cfd4d09220ef9e861d8227c22b633).
  Import converts schema-identified multiline wiki fields to Markdown and keeps
  their formatting through Jira JSON export and re-import. Thanks to xet7.
- [Preserve Jira date and dropdown types through JSON round trips](https://github.com/wekan/wekan/commit/711ba4c6e71f6946b6326eb2d105fcdf110d6c5f).
  Import uses Jira's schema to keep date pickers and single- and multi-select
  fields typed, and JSON export keeps their schemas and selections. Thanks to
  xet7.
- [Keep Jira dropdown selections in scoped imports](https://github.com/wekan/wekan/commit/870f2b8178e0121b6f48f4f30ce095c353c83733).
  Board admins can import missing options into board-local dropdowns while
  preserving existing option IDs. Shared dropdown catalogs stay unchanged.
  Thanks to xet7.
- [Preserve Jira date-time custom fields](https://github.com/wekan/wekan/commit/b8da6e5664a9941e27fdae4d4479a163f966fef4).
  Import and JSON round trips preserve the instant, and API export checks it
  independently of the returned time zone offset. Thanks to xet7.
- [Keep Jira date picker fields on their calendar day](https://github.com/wekan/wekan/commit/86efd89f617b5adadfa990dfb74cf105e22dadcc).
  Imported date-only fields display and save the same day across time zones.
  Thanks to xet7.
- [Use live OpenProject status and completion for List Sync](https://github.com/wekan/wekan/commit/e2fabbac39b1e82a3792fbec4ce6fc7862632890).
  Inbound Sync and write-back use the live work package values. JSON reimport
  still restores WeKan list names and completion. Thanks to xet7.
- [Verify OpenProject JSON round trips through the board API](https://github.com/wekan/wekan/commit/fa66d5727e983ebab1c2de2b17720a6ec518af43).
  The Chromium test covers list and swimlane order, labels, blocked cards,
  checklist details and export field selection. The
  [expanded board API test](https://github.com/wekan/wekan/commit/75db172fe475a5ea62c3d6b6b7f28f2c4a750a07)
  also covers list limits, colors, unused labels, recurrence, card dates and
  empty-list exports. Thanks to xet7.
- [Preserve WeKan card dates in OpenProject JSON round trips](https://github.com/wekan/wekan/commit/8a7c14ff9f731c70350bbf0d2502001ad11ff863).
  JSON export and reimport keep received dates, end dates and reminders
  when Dates are selected. Thanks to xet7.
- [Preserve card colors in OpenProject JSON round trips](https://github.com/wekan/wekan/commit/45ef8882c6c798d139202225b7f62abffed04eb4).
  JSON export and reimport keep WeKan palette colors and custom hex colors.
  Thanks to xet7.
- [Preserve recurring cards in OpenProject JSON round trips](https://github.com/wekan/wekan/commit/ccbc0e60a257bec32e2e65c043ff789e6f78f6e3).
  JSON export and reimport keep daily, weekly and monthly recurrence when
  Dates are selected. Thanks to xet7.
- [Preserve blocked cards in OpenProject JSON round trips](https://github.com/wekan/wekan/commit/db82d1cd7191e9b3fc185715195c0d7d0a2e00c4).
  OpenProject JSON exports carry the WeKan blocked state and its reason for
  reimport. Thanks to xet7.
- [Preserve OpenProject checklist dates and assignees](https://github.com/wekan/wekan/commit/204324686d199409d96b93d307768c638e554768).
  OpenProject JSON round trips retain item due dates and mapped assignees
  when Dates and People are selected. Thanks to xet7.
- [Preserve card checklists in OpenProject JSON round trips](https://github.com/wekan/wekan/commit/2d505d1c1d82cfe58b4f110996cd5f084a7f2e78).
  OpenProject JSON exports carry checklist names, items and completion for
  reimport into WeKan. Thanks to xet7.
- [Preserve board announcements in OpenProject JSON round trips](https://github.com/wekan/wekan/commit/1957f1ce4434708de6866a9244148d4f0cf26abd).
  Whole-board exports retain announcement text, visibility and the saved
  timestamp when Description is selected. Thanks to xet7.
- [Preserve board themes in OpenProject JSON round trips](https://github.com/wekan/wekan/commit/a39abc645f4e7712247ac14771d1b8fe4359a0b4).
  Whole-board exports retain the theme and valid custom theme colors.
  Thanks to xet7.
- [Preserve the commitment point and per-person WIP in OpenProject JSON](https://github.com/wekan/wekan/commit/6d3a3d3229e5829fba905a644dd3da15c794cb89).
  Board reimport sets the commitment point on the matching imported list
  and restores the per-person work-in-progress limit. Thanks to xet7.
- [Restore declared containers in scoped OpenProject imports](https://github.com/wekan/wekan/commit/ed97e675ebbf723888732c6f6b8724e7b021dbac).
  Imports into an existing board can recreate empty lists and swimlanes
  with their exported colors and list flow settings. Thanks to xet7.
- [Restore split-list Done state in scoped OpenProject imports](https://github.com/wekan/wekan/commit/571fc76e27bb5fe76ff2b5625fa2abf3252e45c3).
  Cards marked Done keep that state when imported into a split list on the
  destination board. Thanks to xet7.
- [Preserve list flow settings in OpenProject JSON round trips](https://github.com/wekan/wekan/commit/c991ece163909a2e9f163957424332299bdb382b).
  Board reimport restores list policies, Doing and Done splits, and cards
  marked Done in their current split list. Thanks to xet7.
- [Preserve swimlane colors in OpenProject JSON round trips](https://github.com/wekan/wekan/commit/3e88f154f30e51d34597662395af9aa0a297b8dc).
  Board and swimlane exports retain both palette and custom hex colors,
  including for empty swimlanes. Thanks to xet7.
- [Preserve list colors in OpenProject JSON round trips](https://github.com/wekan/wekan/commit/4dc9a19ad0546bb3a732ad3176c622e86c045a3a).
  Board and list exports retain the list color and whether cards inherit it.
  Thanks to xet7.
- [Keep selected empty containers in OpenProject JSON exports](https://github.com/wekan/wekan/commit/0c3aab182885e48e743ca883a09b8243ddf7fffe).
  Scoped exports retain the selected list or swimlane even when empty,
  including the list's work-in-progress limit. Thanks to xet7.
- [Preserve list work-in-progress limits in OpenProject JSON](https://github.com/wekan/wekan/commit/4c5f194f8469eedf525363bba03d14a6972b262d).
  Board exports retain each limit's value, enabled state, and soft or hard
  setting for reimport into WeKan. Thanks to xet7.
- [Preserve list order in OpenProject JSON round trips](https://github.com/wekan/wekan/commit/ee519a803d70a0db2e1d01dbda44fea5fae3d440).
  Board exports retain list order and empty lists when reimported into WeKan.
  Thanks to xet7.
- [Preserve swimlanes in OpenProject JSON round trips](https://github.com/wekan/wekan/commit/adcaeaed9f77a7e4b61ba1ec04f2ce0e298bfcb1).
  Board exports preserve swimlane names, order and card placement, including
  empty swimlanes. Scoped exports carry the selected cards' swimlane names.
  Thanks to xet7.
- [Preserve unused board labels in OpenProject JSON](https://github.com/wekan/wekan/commit/28c5dd39b3fe4baa10d438626dec1443a586e361).
  Whole-board exports retain named labels and their colors even when no
  card uses them. Thanks to xet7.
- [Preserve OpenProject label colors in JSON round trips](https://github.com/wekan/wekan/commit/ea8e5c969a5def3be27ea6b690a769f2fd3924e1).
  JSON export and reimport keep palette and custom hex colors on assigned
  labels. Thanks to xet7.
- [Keep WeKan card labels in OpenProject JSON round trips](https://github.com/wekan/wekan/commit/651c1fb112497521ed3cdea51d4b4a0a32c6d38b).
  OpenProject JSON exports carry WeKan labels for reimport alongside native
  OpenProject label links. Thanks to xet7.
- [Restore mapped reactions in scoped Jira and OpenProject imports](https://github.com/wekan/wekan/commit/6340d4f4cbce1d6b97771e8ed534a65040d786fe).
  Imports into an existing board keep reactions from mapped active members
  when Comments and People are selected. The
  [Chromium round-trip tests](https://github.com/wekan/wekan/commit/c83bee3f902003796379c32d1b076b29875071ff)
  verify replies and reactions in both board and scoped imports. Thanks to xet7.
- [Preserve mapped comment reactions in Jira and OpenProject JSON](https://github.com/wekan/wekan/commit/3de7982cccea38537bcceb1f72b2583a45a363c4).
  Board round trips keep comment reactions from mapped users when Comments
  and People are selected. Thanks to xet7.
- [Preserve OpenProject JSON comment reply threads](https://github.com/wekan/wekan/commit/56f7c8a052867ffa3b84a1d94d5da44240c6acf5).
  Reimport restores comment replies alongside work-package activity records.
  Exports include authors and timestamps when People and Dates are selected.
  Thanks to xet7.
- [Preserve Jira JSON comment reply threads](https://github.com/wekan/wekan/commit/da42f76cc0c9e351584a2a3d8992b53f38ddb24b).
  Reimport restores replies under the original comments. Jira exports include
  comment authors and timestamps when People and Dates are selected. Thanks to
  xet7.
- [Preserve Fixes link directions in Jira JSON](https://github.com/wekan/wekan/commit/d8905dbbf46b6b6b5a06f72c422ddd6e1fb7ce71).
  Jira JSON round trips keep Fixes and Is Fixed By dependencies with
  their original direction. Thanks to xet7.
- [Restore colored Jira card labels and verify JSON round trips](https://github.com/wekan/wekan/commit/1b4f438d8eb24a067e664cf36372ed4e1b8e6ef2).
  Reimport attaches colored labels to cards. The Chromium board API test
  also verifies card fields, checklist details and empty-list exports.
  Thanks to xet7.
- [Keep generated Jira keys out of reimported card titles](https://github.com/wekan/wekan/commit/830c9884605cc53e180fc734429c204c2b35486c).
  Jira JSON round trips preserve card titles while retaining generated
  keys for issue references. Thanks to xet7.
- [Preserve Jira JSON label colors across export pages](https://github.com/wekan/wekan/commit/e6c02eb6613a740851b70fe9560458f778d9e7a9).
  Board and scoped reimport restore label colors. Scoped exports also retain
  component metadata when a component first appears on a later page. Thanks to
  xet7.
- [Preview planned Jira sprint write-back](https://github.com/wekan/wekan/commit/5597fdf493200a50e79a8926a1362d2359412a46).
  Sync Preview shows the intended edits and their direction before a
  manual project-wide run sends them. Thanks to xet7.
- [Write back planned sprint names, goals and dates to Jira](https://github.com/wekan/wekan/commit/af1e791218465c9e19147c5c584e9ab848abec1a).
  A board administrator can send local edits to a future sprint through
  manual project-wide List Sync with write-back enabled. WeKan checks the
  current Jira values before sending the edit. Thanks to xet7.
- [Sync Jira planned sprint names, goals and dates](https://github.com/wekan/wekan/commit/761abb071d14dbc5632ea949e641dea6843cada0).
  List Sync previews changes and preserves conflicting local edits.
  Jira sprint timestamps keep their time of day. Thanks to xet7.
- [Sync OpenProject planned sprint names and dates](https://github.com/wekan/wekan/commit/1bcd8a6bcf334a2e7cf7aee119281e12b4bc62a8).
  List Sync previews source changes to planned sprints and preserves
  conflicting local edits. Thanks to xet7.
- [Discover shared OpenProject sprints during import and Sync](https://github.com/wekan/wekan/commit/c4c1720d973ff0f3cc1d0c497f393fb29e185b72).
  Shared sprints appear in project planning even before work packages
  are assigned. Filtered Sync can resolve a shared sprint by title.
  Thanks to xet7.
- [Export OpenProject sprints shared with the destination project](https://github.com/wekan/wekan/commit/2ba8f87ee777b89a5202ab8184a368f569c0a9fa).
  Direct export checks the destination project’s sprint list and still
  requires the create form to confirm the assignment. Thanks to xet7.
- [Export current Scrum sprint assignments to Jira](https://github.com/wekan/wekan/commit/b7403fa2a61277e514a332d0f0a0a7b3b2e93644).
  Direct export writes the sprint ID when the create screen allows it
  and checks the saved issue for the assignment. Thanks to xet7.
- [Export current Scrum sprint assignments to OpenProject](https://github.com/wekan/wekan/commit/326e4950bfe6a75c47730f6636a3cdc8cd3df779).
  Direct export assigns an existing sprint in the destination project when
  the create form confirms it. Thanks to xet7.
- [Repair attachment regression tests found by the full Node run](https://github.com/wekan/wekan/commit/caffdb5a5631aeb3b14844ccb85fbce3342218e0).
  Cover authenticated downloads, restored import comment links, and exact
  Jira export link targets. Thanks to xet7.
- [Report attachments deferred by the Sync download limit](https://github.com/wekan/wekan/commit/264ea8ca811e91d65acc7bcfe52b03d9a05f022a).
  Sync history shows pending attachments separately from failed downloads.
  Thanks to xet7.
- [Report skipped attachments from List Sync runs](https://github.com/wekan/wekan/commit/2986b0c0763835f322835cbb3a0788b5efdf08a6).
  Sync history shows skipped downloads. OpenProject source coverage also
  reports attachment lists it could not read. Thanks to xet7.
- [Honor OpenProject URL prefixes during attachment Sync](https://github.com/wekan/wekan/commit/cd343f3bd1dd790ae448569eb9db6c58270c0165).
  Attachments download from the configured OpenProject path. Chromium
  verified Sync against an instance under a URL prefix. Thanks to xet7.
- [Verify OpenProject attachment checksums before replacement](https://github.com/wekan/wekan/commit/133d38f7f1a4cd206856a105359760f02c59a917).
  Sync keeps the prior file when the downloaded bytes fail the checksum,
  even if the file size matches. Thanks to xet7.
- [Mirror OpenProject work package attachments into WeKan](https://github.com/wekan/wekan/commit/fc0a8576162af2997ab482ddb481b77ff084d0bb).
  List and card Sync copy files and reconcile verified remote changes.
  Local uploads and files with denied source reads are preserved.
  Thanks to xet7.
- [Preserve OpenProject phase and phase definition references](https://github.com/wekan/wekan/commit/ce2fb0454390591407c1956051c19ab8195614d6).
  Import, JSON export, and List Sync preserve the paths independently of
  display names. An explicit clear removes the synced path. Thanks to xet7.
- [Preserve OpenProject attachment and available watcher paths](https://github.com/wekan/wekan/commit/cedb3f45d28febd3c790926ec046dbc6340b826f).
  Import, List Sync, and JSON exports retain the two collection paths as
  text fields. Thanks to xet7.
- [Verify attachment links through the API export popup](https://github.com/wekan/wekan/commit/41c55bcf0fff90b099cec9fcae62895029935516).
  Chromium fixtures verify comment links for Jira Data Center and OpenProject,
  plus OpenProject description links to the uploaded files. Thanks to xet7.
- [Keep source attachment links in direct API exports](https://github.com/wekan/wekan/commit/d6ed3fb3c97692c38b4ecf1947ebdd945247aa53).
  Jira and OpenProject descriptions and comments retain links to WeKan
  files when the export excludes attachments. Thanks to xet7.
- [Restore attachment links in OpenProject API descriptions](https://github.com/wekan/wekan/commit/bcd152eb17bf9bb471aed0394d7b90c073b5d480).
  Work package descriptions link to confirmed uploads. Concurrent edits
  to the description are preserved. Thanks to xet7.
- [Preserve inline image links in Jira Cloud comment exports](https://github.com/wekan/wekan/commit/23b6804b41e397642bf0713e677469d4c0f3a8a8).
  Exported comments show clickable image labels that open confirmed uploads.
  Thanks to xet7.
- [Link exported Jira and OpenProject comments to uploaded files](https://github.com/wekan/wekan/commit/1c0fa3d064add0935207bdc6ee596c475228b991).
  Direct API exports point comment links to confirmed uploads. Links for
  files without a confirmed upload continue to point to WeKan. Thanks to xet7.
- [Restore attachment links in Jira and OpenProject JSON comments](https://github.com/wekan/wekan/commit/fca857f7629ce8092f7602647c1c76bb629f82bc).
  Comments link to the restored files on board and scoped reimports.
  Both paths passed in Chromium. Thanks to xet7.
- [Restore attachment links in Jira and OpenProject JSON descriptions](https://github.com/wekan/wekan/commit/7a78548c7d378c5ff39df0caf9f58c65f5f9984e).
  Board and scoped reimports point Markdown links and images to the
  restored files. Both import paths passed in Chromium. Thanks to xet7.
- [Round-trip selected attachments in Jira and OpenProject JSON](https://github.com/wekan/wekan/commit/d34affa4abf776870ac2f0c064a9ee4b8a6604df).
  JSON exports stream local files up to 32 MiB each. Reimport restores
  the files without contacting the source server. Chromium verified both
  formats and their card and attachment selections. Thanks to xet7.
- [Upload selected WeKan attachments to Jira issues](https://github.com/wekan/wekan/commit/a70440ff1ecc6c658244274f9549bc352791e3c1).
  Jira Cloud and Data Center API exports send local card files up to 32 MiB
  each and report skipped and unconfirmed uploads. The
  [Chromium API fixture](https://github.com/wekan/wekan/commit/1e3f8411d9f31eb7999e19bf9dea02373d6079de)
  verifies file bytes, Unicode names, card scope and rejected uploads.
  Thanks to xet7.
- [Upload selected WeKan attachments to OpenProject work packages](https://github.com/wekan/wekan/commit/c2dd6f42df800efac6c834d0bc26cb0c29e17417).
  OpenProject API export can send local card files up to 32 MiB each and
  reports skipped and unconfirmed uploads. The
  [Chromium API fixture](https://github.com/wekan/wekan/commit/69bcf82f98ab0c258c26a66d832fe784e294030c)
  verifies file bytes, Unicode names, card scope and rejected uploads.
  Thanks to xet7.
- [Repair the failing Node regression checks](https://github.com/wekan/wekan/commit/9b59ec6e56f35f403c31691140b22785521d97f0).
  Cover date-only tooltips, Jira multi-release exports and OpenProject
  journal metadata. Record Fizzy Sync state in the email field inventory
  and use an exact host in the Jira test fixture. Thanks to xet7.
- [Report single-category OpenProject Sync coverage accurately](https://github.com/wekan/wekan/commit/5258982bb4535177dd8e036819afef1d8174cf79).
  The preview distinguishes mapped category values and clears from
  assignments available only as labels. Thanks to xet7.
- [Replace stale OpenProject priority and native labels during reimport](https://github.com/wekan/wekan/commit/91ba1c8fe8d05a4a2fc2fa8a849a371e399c7e62).
  Complete source links replace saved priority and native labels. Partial
  links preserve saved labels alongside resolved entries. Thanks to xet7.
- [Limit single-category Sync lookups to singleton OpenProject collections](https://github.com/wekan/wekan/commit/0a02554a4cf57f4dcda554ba0148b73f3a6bce4e).
  A mapped category field resolves untitled single assignments by ID and
  skips lookups for multiple assignments. Thanks to xet7.
- [Sync single OpenProject categories through collection links](https://github.com/wekan/wekan/commit/8fd59915b48693b3351062c08d2b6c8dec29ea06).
  List Sync reads, sets and clears single categories on servers that use
  category collections, and leaves multiple assignments intact. Thanks to xet7.
- [Respect required OpenProject category collections during API export](https://github.com/wekan/wekan/commit/bb83a51a71a3964c05c4a41d2c97c60d03416e26).
  An export skips a category clear when the destination requires a category
  and reports the skipped field in its receipt. Thanks to xet7.
- [Keep OpenProject phase labels in step with imported phase changes](https://github.com/wekan/wekan/commit/96737b607df89e6b4d52de996fa00799d834d104).
  An updated or cleared phase link takes precedence over saved phase labels.
  If the link cannot be resolved, the saved labels are kept. Thanks to xet7.
- [Replace stale labels when OpenProject categories change](https://github.com/wekan/wekan/commit/2101b9b7cbdf7a5d63d03b54457f8d43cb19e540).
  A complete category list takes precedence during reimport. If a link
  cannot be resolved, saved category labels are kept. Thanks to xet7.
- [Keep cleared OpenProject categories from reappearing on imported cards](https://github.com/wekan/wekan/commit/e1f96e1a029e8b28719415e91c920f448a871354).
  An explicit category clear removes stale category labels during reimport
  and preserves other card labels. Thanks to xet7.
- [Keep same-name custom fields distinct in Jira JSON](https://github.com/wekan/wekan/commit/06775616528af49e40ea2c32b4be06b2c50d7bbd).
  Jira JSON exports give additional fields numbered names so values,
  dropdown options and field settings survive reimport. Thanks to xet7.
- [Preserve currencies in scoped Jira and OpenProject JSON transfers](https://github.com/wekan/wekan/commit/606269764285f0c411999a999ce9239c7f618ef6).
  Imports keep amounts and currency codes and report fields skipped when
  the destination has no unambiguous writable match. Thanks to xet7.
- [Keep String Template values in scoped Jira and OpenProject JSON imports](https://github.com/wekan/wekan/commit/69dfd8a283b81194e88fa75b4dcfb2886ddf0349).
  Scoped transfers keep ordered values and supply the format and separator
  when the destination needs a new field. Thanks to xet7.
- [Preserve String Template fields in Jira and OpenProject board JSON](https://github.com/wekan/wekan/commit/8a9519b413d5d87e4b0c1dc2595e8a32074b5fe8).
  Whole-board reimports retain formats, separators, ordered values and fields
  without card values. Thanks to xet7.
- [Preserve currency fields in Jira and OpenProject board JSON](https://github.com/wekan/wekan/commit/1bca9e9116b62d926c5ea90dd4cc0e93c0a242a1).
  Whole-board reimports keep currency codes, amounts and unused currency
  field definitions. Thanks to xet7.
- [Preserve card types and custom-field order in native WeKan JSON imports](https://github.com/wekan/wekan/commit/e7742f6fec4cdb60cb05730d7cc99a9e01feac2b).
  Scoped imports keep Story and Task cards. Board imports keep custom-field
  display order and ignore invalid card kinds. Thanks to xet7.
- [Preserve story and task card kinds in Jira and OpenProject JSON](https://github.com/wekan/wekan/commit/3ba3240f9009fe26cebf14c5bc0e28f17750ab73).
  Board and scoped reimports restore card kinds. Whole-board reimports also
  restore which kinds each custom field applies to. Thanks to xet7.
- [Keep custom-field order and list summaries in Jira and OpenProject JSON](https://github.com/wekan/wekan/commit/96113aeade1acabac979ebfd5c78255ef5af3333).
  Board reimport restores field display order and the list-header summary
  setting. Thanks to xet7.
- [Preserve Jira and OpenProject JSON custom-field display settings](https://github.com/wekan/wekan/commit/a69c763130bce2450d31db13d875b1b5cbe032df).
  Board reimport restores card and minicard display settings and empty dropdown
  definitions. Thanks to xet7.
- [Preserve unused scalar fields in Jira and OpenProject JSON](https://github.com/wekan/wekan/commit/4d4f2c474e9c4753233f8eb5f6e2882062345b3f).
  Board reimport restores text, number, date and checkbox field definitions
  even when no card has a value. Thanks to xet7.
- [Preserve mixed OpenProject dropdown catalogs in JSON](https://github.com/wekan/wekan/commit/8897698ea60b3dba0eedc3940d94a5a503b6c4a0).
  Board reimport keeps the order, selections and source links of dropdowns
  that mix OpenProject-linked and WeKan-only options. The
  [Chromium board API tests](https://github.com/wekan/wekan/commit/ce52172356d8e4297d8e6724f36853ea9feb946b)
  verify dropdown round trips in both Jira and OpenProject. Thanks to xet7.
- [Preserve local OpenProject JSON dropdown catalogs](https://github.com/wekan/wekan/commit/c08e83305d05fb3b8230b84b2b932a246b551387).
  Board reimport keeps the options and order of WeKan dropdowns whose choices
  have no OpenProject links, including unselected options. Thanks to xet7.
- [Preserve Jira JSON dropdown option catalogs](https://github.com/wekan/wekan/commit/3dc6ef117a9fc06e319504c5067d732e6f7c90a1).
  Board reimport keeps unselected dropdown options and their order. Scoped
  exports carry option catalogs for fields used by the selected cards. Thanks to
  xet7.
- [Preserve Jira JSON board themes and announcements](https://github.com/wekan/wekan/commit/09076b759de4a766fc5da9e5480b85714c8b6b1f).
  Whole-board exports retain the theme and valid custom colors. They also
  retain the board announcement when Description is selected. The
  [Chromium round-trip test](https://github.com/wekan/wekan/commit/3c2cb40eeeb8386b9a4301e0df5ea305aff3e3b4)
  verifies these settings, list limits and split-list Done markers. Thanks to
  xet7.
- [Preserve the Jira JSON commitment point and per-person WIP limit](https://github.com/wekan/wekan/commit/5e82da9b7d8108040687e1a4b97b48836b8d8577).
  Board reimport restores the commitment point on its matching list and
  the per-person work-in-progress limit. Thanks to xet7.
- [Preserve Jira JSON list flow settings and Done markers](https://github.com/wekan/wekan/commit/0c620ca8263762ad7a1323746147660ab35ceea5).
  Board and scoped reimport preserve list policies and split settings.
  Cards marked Done keep the marker on their imported split list. Thanks to
  xet7.
- [Preserve Jira JSON list work-in-progress limits](https://github.com/wekan/wekan/commit/e9b22d8e862832e7669a94d0ba15610357b63bb7).
  Board and scoped reimport restore list limits, including whether each
  limit is enabled and whether it is soft or hard. Thanks to xet7.
- [Preserve Jira JSON list and swimlane colors](https://github.com/wekan/wekan/commit/0ece07d3ed407a0db15c02c3ec8c92d33c59d04d).
  Board and scoped reimport restore container colors and whether cards
  inherit their list's color. Thanks to xet7.
- [Preserve empty containers in scoped Jira JSON transfers](https://github.com/wekan/wekan/commit/19717c66a3f16b3998d7c49705061e942ed69a61).
  Scoped Jira JSON exports carry the selected list or swimlane even when
  empty. Reimport also retains the selected list's Scrum category when
  Scrum is selected. Thanks to xet7.
- [Preserve Jira JSON Scrum list categories](https://github.com/wekan/wekan/commit/642f8a02d844e55cdebe61863aceb2af1acc9e2f).
  Board reimport restores WeKan list categories, including on empty lists,
  independently of the issues' Jira status categories. Thanks to xet7.
- [Preserve Jira JSON list placement and order](https://github.com/wekan/wekan/commit/22b9d46abec00eeb813d2cb1fc8829e0c5972928).
  Board reimport restores empty lists, list order and the WeKan list of each
  issue while retaining its Jira status. Thanks to xet7.
- [Preserve Jira JSON swimlane placement and order](https://github.com/wekan/wekan/commit/e9003b2aac396c87f655e74e55a2074d0621146e).
  Board reimport restores card placement and swimlane order, including
  empty swimlanes. Thanks to xet7.
- [Preserve Jira JSON card completion independently of status](https://github.com/wekan/wekan/commit/a84d09302d1add68f5f70aaf257361af4f9b7113).
  Board and scoped reimport restore the WeKan completion checkbox when
  Dates are selected, including cards without a due date. Thanks to xet7.
- [Preserve Jira JSON card dates and recurrence](https://github.com/wekan/wekan/commit/6dd72c8e07ac89fd49f6fc8ce14eabd3bdea3134).
  Board and scoped reimport restore start, received, end and reminder dates
  and supported recurrence when Dates are selected. Thanks to xet7.
- [Preserve Jira JSON card colors and blocked state](https://github.com/wekan/wekan/commit/5aece229d1f2c75ad4afcd2b64282d7922066ddd).
  Board and scoped reimport restore WeKan card colors, blocked status and
  blocked reasons. Thanks to xet7.
- [Preserve Jira checklist dates and assignees](https://github.com/wekan/wekan/commit/3ff7dc4d478de17e20281a7476510a6e7f624c07).
  Jira JSON round trips keep checklist item due dates and mapped assignees
  when Dates and People are selected. Thanks to xet7.
- [Preserve Jira JSON checklist names and groups](https://github.com/wekan/wekan/commit/dbe97c59b9e758ed905f4079e5dafcea33c0984c).
  Jira JSON reimport restores each WeKan checklist with its original title,
  items and completion. Thanks to xet7.
- [Preserve Jira affected version IDs in JSON exports](https://github.com/wekan/wekan/commit/05e5e7ba1043e1b000b54bf64269271379ed8026).
  Board and scoped exports include the Jira ID for affected versions with
  a unique catalog match when Scrum data is included. Thanks to xet7.
- [Export label-only Jira fix versions as native JSON fields](https://github.com/wekan/wekan/commit/b624b0e324b66a8c91fe1423a19a9d94e9d9ec05).
  Jira JSON exports include fix version names for cards with version labels
  and preserve assigned Scrum releases with their IDs and metadata. Thanks to
  xet7.
- [Export Jira card components as native JSON fields](https://github.com/wekan/wekan/commit/261eec025a30638654746b7b0de6cf304fbf6819).
  Jira JSON exports include component names and matching project component IDs
  when available. Jira import assigns each card label once. Thanks to xet7.
- [Export Jira card priorities as native JSON fields](https://github.com/wekan/wekan/commit/f3021b2abb000ebf9285a360ef2086edd194451e).
  Jira JSON exports include the priority name and a matching project priority ID
  when available. Cards with multiple priorities retain their labels. Thanks to
  xet7.
- [Keep Jira priority IDs in scoped JSON exports](https://github.com/wekan/wekan/commit/baa6ddc14f55d07e453bc1197ea89b6f90b1a9cf).
  Card, list and swimlane exports use the board's priority catalog to resolve
  the issue priority ID. Thanks to xet7.
- [Preserve Jira project priority catalogs](https://github.com/wekan/wekan/commit/4cbd264acd121b68373c4772b10be5f1824a7554).
  The sidebar and board JSON retain project priorities and the default when
  supplied by Jira. Data Center imports also preserve scheme order. Thanks to
  xet7.
- [Preserve Jira project workflow schemes](https://github.com/wekan/wekan/commit/80536d1b87e886bde3efc55ac0641076ab7ebde3).
  Cloud and Data Center import retain the assigned scheme and workflow
  mappings for the sidebar and whole-board JSON export. Thanks to xet7.
- [Preserve Jira Cloud issue type scheme membership](https://github.com/wekan/wekan/commit/db3e297bc52dda1ebe54f9df7bad1a2dbff5aeb8).
  The board sidebar lists types in the scheme. Jira and WeKan board JSON
  retain the member type IDs for reimport. Thanks to xet7.
- [Preserve Jira Cloud project issue type schemes](https://github.com/wekan/wekan/commit/d04a74c24ceb65072207fde9a02936338769928d).
  The sidebar shows the imported scheme, and Jira and WeKan board JSON
  retain its name, ID, and default issue type. Thanks to xet7.
- [Preserve Jira issue type project scopes and entity IDs](https://github.com/wekan/wekan/commit/3417b64bf7d86426022abeed597c48e0c635d91f).
  The board sidebar shows the source project ID for scoped issue types. Jira
  and WeKan whole-board JSON retain the scope and entity ID. Thanks to xet7.
- [Preserve Jira project activity snapshots during import and export](https://github.com/wekan/wekan/commit/2ba6fa935c5c7d6465614ac472eb90c1072416dd).
  The board sidebar shows the issue count and latest issue update reported by
  Jira. Whole-board Jira and WeKan JSON exports preserve both. Thanks to xet7.
- [Import Jira Data Center project role descriptions](https://github.com/wekan/wekan/commit/892fbb0163d0d150be7a7505d21dc40d3dfb8cbb).
  The sidebar and board JSON retain descriptions when Jira makes the role
  details available. Thanks to xet7.
- [Preserve Jira Cloud project role definitions](https://github.com/wekan/wekan/commit/861128770a18226daa28139a48f0b7595be33aa3).
  The sidebar shows imported role descriptions. Jira and WeKan board JSON
  retain the definitions and configuration flags. Thanks to xet7.
- [Preserve Jira project role catalogs during import and export](https://github.com/wekan/wekan/commit/154d2456b93647448009956f64959109f39cbf25).
  The board sidebar lists Jira role names, and whole-board Jira and WeKan JSON
  exports retain their IDs and names. Thanks to xet7.
- [Keep Jira project metadata when importing through former keys](https://github.com/wekan/wekan/commit/f3d4d5955b156d897b31100187d73aec6efe7cce).
  Data Center imports retain the current project name, description, and metadata
  when Jira confirms the former key. Thanks to xet7.
- [Resolve Jira relationships by stable issue ID after key changes](https://github.com/wekan/wekan/commit/395be1bf1a83c20f923c294ea36e4b212fe97c45).
  Import and List Sync preserve relationships whose references carry a matching
  Jira ID and a former issue key. Thanks to xet7.
- [Preserve former Jira Data Center project keys](https://github.com/wekan/wekan/commit/ac9eba60bcda892d003db891792720aef5e166dd).
  API import reads previous keys, the sidebar shows them beside the current key,
  and whole-board Jira and WeKan JSON exports retain them. Thanks to xet7.
- [Preserve Jira issue creator names in import, export, and Sync](https://github.com/wekan/wekan/commit/b65c3205e0a7711b0610519df3992b5a57889b84).
  The creator display name is tracked separately from the reporter and can be
  refreshed by List Sync. Thanks to xet7.
- [Preserve Jira web link records in JSON round trips](https://github.com/wekan/wekan/commit/da9e20a3b81c63affdde2d0399929f8d42cf9048).
  Import and export carry link titles, URLs, summaries, and relationships and
  recreate the card's Links section on re-import. Thanks to xet7.
- [Recreate saved web links during Jira API export](https://github.com/wekan/wekan/commit/68e4cf70bced4f2295486adbd5eacef54b852866).
  Export restores structured web links on the new issues and reports skipped or
  unconfirmed links. Thanks to xet7.
- [Show Jira web links on synced cards](https://github.com/wekan/wekan/commit/4158bd34de19dbf3d015cd21ea18eb2060f2ff3e).
  List, card, and swimlane Sync can refresh the links independently of editable
  descriptions and keep saved links when Jira cannot return them. Thanks to
  xet7.
- [Remove stale generated Jira link lists during Sync](https://github.com/wekan/wekan/commit/9b2b97f9da28d0ddc3e2721c74267e4cc7466626).
  When synced links change, Sync removes an older import's exact generated link
  list and keeps the surrounding description. Thanks to xet7.
- [Recover omitted Jira worklogs during API import](https://github.com/wekan/wekan/commit/60f470400704a48a3668398e3c5663b7e8d91ce5).
  When issue search reports time spent and omits the worklog collection, import
  fetches the dated entries and keeps the total if Jira denies access. Thanks to
  xet7.
- [Export dated WeKan time entries as Jira worklogs](https://github.com/wekan/wekan/commit/ba820d5d9299acb48a93288f48d3d6d913526b8c).
  Jira API export sends dated worklogs when Dates is selected, preserves the
  remaining estimate and reports skipped or unconfirmed posts. Thanks to xet7.
- [Reuse OpenProject labels across capitalization changes](https://github.com/wekan/wekan/commit/44177d6f76b66278d97781221f1763719a621371).
  Sync and its preview reuse the same native board label when OpenProject
  changes only the capitalization. Thanks to xet7.
- [Keep rejected OpenProject label removals pending](https://github.com/wekan/wekan/commit/78aac1cdd7205d395eeab7ef4b99ad26e79971bc).
  A refused label removal stays pending for the next Sync when OpenProject's
  assignments still match the last successful Sync. Thanks to xet7.
- [Show planned OpenProject label edits in Sync previews](https://github.com/wekan/wekan/commit/a5c2fb7129871472673b069e33aafd6978256f7d).
  List, card, and swimlane previews identify label changes that Sync plans to
  send to OpenProject. Thanks to xet7.
- [Write back native OpenProject labels from synced cards](https://github.com/wekan/wekan/commit/0c0e80032bca3ae271a8c2d44eb3aa0aca95ddea).
  On unfiltered sources, Sync sends confirmed label additions and removals while
  preserving concurrent upstream assignments and local-only labels. Thanks to
  xet7.
- [Keep OpenProject assignments during partial label Sync](https://github.com/wekan/wekan/commit/6f82fa87f5cfab6aa9951b80aa3b449cca04c19f).
  List Sync adds readable label and category names while retaining prior
  assignments when some names are unavailable. A Chromium regression covers
  partial replies, complete replacement, and retention of local-only labels.
  Thanks to xet7.
- [Keep existing OpenProject labels when label creation is denied](https://github.com/wekan/wekan/commit/beffc704f4a3ce54048006972fdbc3025d68ed5d).
  Export checks existing label assignments on their own if the destination
  declines a mixed request, and keeps those it confirms. Thanks to xet7.
- [Create missing native labels during OpenProject API export](https://github.com/wekan/wekan/commit/c7b89358e308e4207cd3951f03bb5026fe409af1).
  Export reuses existing workspace labels by name and can create missing labels
  with the work package when the destination form accepts them. Thanks to xet7.
- [Verify OpenProject native labels during API export](https://github.com/wekan/wekan/commit/7579aff78257cbb0001c005717d691b1c239c72d).
  Export checks label assignments on the destination form and reports when the
  saved work package omits them. Thanks to xet7.
- [Export dated WeKan time entries to OpenProject](https://github.com/wekan/wekan/commit/26ea693259f7b143b56790ba7c7db6e25fdf8bd0).
  Export validates each booking against OpenProject's time entry form and
  reports skipped or unconfirmed bookings. Thanks to xet7.
- [Preserve OpenProject relation, watcher, and booked-time paths](https://github.com/wekan/wekan/commit/585c46ccacd3441272cf0eae0010d601afa1c241).
  Import and JSON export preserve these source references, and List Sync can
  refresh their card fields. Thanks to xet7.
- [Preserve zero booked time in OpenProject JSON exports](https://github.com/wekan/wekan/commit/77ec54ee923048427926bd18b01173391f666dca).
  A card with zero booked hours retains that value when imported again.
  Thanks to xet7.
- [Mirror the OpenProject booked total independently of time entries](https://github.com/wekan/wekan/commit/7744a60f74fbb72502f46072217ba65cd8e84000).
  List Sync keeps the previous total when the source omits it. Thanks to xet7.
- [Keep syncing OpenProject fields when time entries are inaccessible](https://github.com/wekan/wekan/commit/bfc5a82e4ec1d3feca3adf4092ca7214764d2d00).
  List Sync preserves the previous time entries when the source denies access.
  Thanks to xet7.
- [Preserve spacing inside Jira Cloud inline code](https://github.com/wekan/wekan/commit/1aeb60a88f676be1c98a787184505e7fc69768e6).
  Jira Cloud description write-back and API export preserve leading and trailing
  spaces in code spans, including linked code. Thanks to xet7.

- Redmine List Sync can mirror issue tracker names as card labels.
  Tracker changes replace the previous synced label and preserve local labels.
  Chromium verified changes against a local Redmine API fixture.
  Redmine List Sync also mirrors completion using the status catalog,
  including when an issue is reopened.
  A temporary status catalog outage leaves completion as it was while
  import and Sync can still apply the other issue data.
  Redmine API imports carry completion with Dates, even on issues without
  a due date.
  Chromium verified that a scoped import saves the completed card without
  adding a due date.
  The full-board API import also passed in Chromium with both open and
  closed issues.

<details>
<summary><a href="https://github.com/wekan/wekan/commit/8c01a095663ac44234ccb7ef419278124c22bd22">Add MeisterTask API import and List Sync</a>. Thanks to xet7.</summary>

Import or sync a MeisterTask project with an access token. Task IDs keep
cards matched across renames. Imports keep sections, notes, due dates,
completion, and logged hours. List Sync reads selected fields and retains
cards when tasks disappear from the response. Chromium verified whole-board
and scoped imports.
Import and List Sync also preserve nested subtasks. A partial response
keeps existing parent links when their source relationship is unknown.
MeisterTask imports and List Sync also carry labels and comments. Sync
uses the MeisterTask comment ID to update an existing copy.
Import can map assignees and comment authors from the project member
list, and Sync displays comment authors when their names are available.
Imported and newly synced labels retain their MeisterTask colors.
Chromium verified label colors in whole-board and scoped imports.
Sync keeps the saved author and text when a comment author cannot be
resolved from the project member list.
MeisterTask imports save finished work intervals as individual time
entries. Chromium verified them in whole-board and scoped imports.
The board import people picker includes worklog-only contributors when
Dates and People are selected. Chromium verified this for MeisterTask.
MeisterTask List Sync matches assignees to active board members by
verified email. Hidden addresses keep existing assignments.
A full-app test verified assignment, preview, and clear behavior while
preserving members assigned in WeKan.
Import and Sync read sections and tasks from the selected project’s
endpoints.
Opt-in MeisterTask write-back sends title, notes, and completion edits
when the source and local card still match the checked versions. A full-app
test verified card-scoped write-back and conflict handling.
Write-back also sets and changes due dates. Local due date clears stay
in WeKan and appear in the Sync report.
MeisterTask API imports preserve hosted download links in descriptions
when Attachments and Description are selected.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/4b3a1cd7858a5eae24140b2376e1bb196e94a171">Add Quire API import and List Sync</a>. Thanks to xet7.</summary>

Import Quire projects with an access token or sync them into a WeKan list.
Quire task IDs identify cards across renames and parent changes. Imports
preserve titles, descriptions, dates, completion, labels, hierarchy, and
dependencies. List Sync can read these fields and keeps existing cards
when their tasks are no longer visible to the token.
Chromium verified hierarchy and completion through board and scoped imports.
Quire Sync retains the time of day and offset meaning in timed dates.
Quire API import and List Sync read task comments with stable comment IDs.
Chromium verified stored comment text and timestamps for both import paths.
Quire API imports keep estimated hours and total logged time. List Sync
updates logged hours when Quire provides the time logs.
Imports also keep individual time entries with their day, mapped member,
and note when the corresponding import fields are selected.
Chromium verified stored time entries and card totals for both import paths.
The Quire guide covers API import and one-way List Sync setup.
List Sync preserves existing labels when Quire omits tags or returns an
incomplete tag list. An explicit empty list clears labels added by Sync.
Quire Sync retains previously synced dependencies when the corresponding
predecessor or successor data is incomplete. A task can still link to a
previously synced card in the same list when Quire omits that card’s task.
Quire imports report discrepancies between task counts and the tasks
returned while keeping the available tasks and parent links.
Quire API imports preserve direct attachment links in card descriptions.
Chromium verified the links in whole-board and scoped imports.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/1f86d83c67">Improve OpenProject and Jira imports, exports and Sync</a>. Thanks to xet7.</summary>

The [Sync guide](docs/Features/Board-Sidebar/Board-Settings/Import-Export/Sync.md)
explains how to assign OpenProject budgets and project phases through List Sync
and carry them into OpenProject API exports.
OpenProject API exports match scalar, dropdown, and people fields by name
and compatible type when destination fields share a name.
Exports also preserve both scalar values when source fields share a name
and each matches a different destination field. Ambiguous assignments are
skipped.
Same-name dropdowns also export separately when their selections identify
different destination types, such as a custom option and a version.
OpenProject API export also recognizes names generated during import to
distinguish same-name fields when the destination schema confirms the types.
Chromium verified those generated names through API export for a scalar,
a dropdown selection, and a people field.
OpenProject import, JSON export, and List Sync preserve the source work
package's file link collection path. They also preserve record IDs, file names,
sizes, timestamps, and storage references when that collection is available.
Chromium verified that Sync retains these records when access is denied
and updates the saved records when the source returns an empty collection.
Sync coverage reports complete, empty, and incomplete file link collections.
Imported file link records retain their OpenProject open and download paths.
Import reports flag permission-denied and incomplete file link collections.
Import and Sync reject file link collections that identify a different
work package. Sync retains the previously saved records.
OpenProject import, JSON export, and List Sync preserve source relation
records with their types, endpoints, descriptions, and scheduling lag.
API export restores these details for an unambiguous source relation
when both linked cards and their dependency are included in the export.
Chromium verified the relation type, description, and lag in the API
request sent by list export.
OpenProject relation exports retain negative scheduling lag and recognize
the equivalent reversed relation returned by OpenProject.
Export distinguishes matching work package IDs from different Sync servers.
Export can use the work package IDs already saved by Sync for both cards.
Export reports when multiple source records match one dependency and
only the WeKan dependency can be exported.
OpenProject JSON import resolves observed-in version links using the embedded
work package or project version catalog when the links omit their titles.
API import and List Sync reuse embedded observed-in version names and fetch
individual version records only when the work package lacks a usable name.
Import and List Sync can resolve the same version from either embedded
collection while keeping its target and observed-in assignments separate.
Release planning still fetches dates and status when only an observed-in
version summary is embedded.
OpenProject API export checks multiple observed-in version assignments with
the destination create form and reports when it has to omit any of them.
Export also reports version assignments missing from the created work package
response, even when the form accepted them.
A missing or ambiguous observed-in version name no longer prevents export
of the other observed-in versions that match the destination.
OpenProject List Sync adds resolved target and observed-in version labels
when some version names are unavailable. It retains existing labels for
that collection until a complete list or an explicit clear arrives.
Chromium verified that repeated partial responses keep existing observed-in
labels and that a complete response or clear removes obsolete source labels.
List Sync previews now use the same existing source labels as applied runs,
so a partial response does not imply that retained labels will be removed.
Chromium verified that the preview and applied sync agree before and after
a partial response and when a complete response removes an old label.
List Sync coverage reports explicit version-label clears and distinguishes
resolved and unresolved assignments in partial OpenProject responses.
Scoped imports omit source labels when Labels is deselected. OpenProject
release planning still comes across when Scrum is selected.
Single-user and multi-user fields can also share a name and export separately.
Exports match long destination field names shortened during import when
the shortened name and type identify a single field.
Chromium, WebKit, and Docker Firefox verified this for both card and list
exports against a local OpenProject fixture.
OpenProject API export keeps explicitly typed scalar fields separate from
same-name built-in work package fields and skips native read-only flags.
OpenProject List Sync also excludes typed custom fields when mapping built-in
work package fields, so a same-name custom field cannot receive a native update.
List Sync preserves the original OpenProject backlog position when a WeKan
export also carries a separate Scrum rank.
An explicitly cleared source position remains cleared through import, JSON
export, and List Sync, including when a Scrum rank is present.
OpenProject JSON transfers preserve explicit clears of rollup time, progress,
allocated time, and source revision fields.
They also preserve explicit clears of derived start and due dates separately
from same-name custom timestamps.
Scheduled duration clears also survive OpenProject JSON import and export,
including clears recorded by List Sync.
OpenProject API export submits a duration clear only when the destination
create form confirms it as optional and preserves the null value.
It also carries estimate and progress clears recorded by List Sync when the
destination form confirms them.
Explicit story-point clears survive JSON transfers and API export from the
board's Story points field, including clears recorded by List Sync.
Chromium verified a saved story-point clear in scoped card API export and a
zero story-point value in scoped list API export against a local fixture.
Board JSON export also retains derived date, effort, progress, revision, and
backlog position clears recorded by List Sync.
Chromium verified that a List Sync clear of total remaining time and derived
due date appears as null in the board's OpenProject JSON export.
OpenProject List Sync also matches incoming scalar values to compatible
board fields when names overlap. Chromium, Docker Firefox, and WebKit
verified updates and clears against a local OpenProject fixture.
OpenProject import and List Sync use schema field IDs to distinguish
same-name fields even when a work package omits one of their values.
Import, List Sync, and JSON export preserve the OpenProject source workspace
path separately from its display name.
Chromium verified the workspace path through UI import, JSON export and
re-import, and List Sync when the workspace name is unavailable.
OpenProject JSON transfers preserve the original source parent path even
when the exported board assigns a new ID to the local parent.
Chromium verified that board export and re-import preserve both the source
parent path and the local hierarchy.
List Sync clears the saved source parent path on an explicit unlink and
preserves it when OpenProject omits the parent link.
When long field names collide across work package schemas, their generated
names stay consistent regardless of the order of the work packages.
OpenProject import and List Sync validate scalar values against the same
schema. Import reports invalid values and preserves valid clears and empty text.
OpenProject JSON export keeps explicitly typed custom booleans separate from
built-in scheduling and read-only flags, even when their names match.
It also keeps typed custom fields separate from built-in backlog positions
and milestone dates when their names match.
Imported OpenProject custom timestamps retain their DateTime type, including
midnight UTC and explicit clears, when their names match a built-in derived
schedule date.
Chromium verified that midnight timestamps and explicit clears retain their
DateTime type through board API import, export, and re-import.
OpenProject JSON export keeps values and choice catalogs separate when
multiple board fields share the same name.
When a same-name field has a different type, the native field keeps its
built-in OpenProject JSON mapping.
Dates-only OpenProject JSON export keeps native timestamps, and Custom
Fields-only export keeps explicitly typed same-name custom fields. Chromium
verified both selections through the board export API.
OpenProject API export also treats source timestamps as Dates independently
of Custom Fields and still verifies them with the destination create form.
Chromium verified that a dates-only card API export includes both source
timestamps and omits the card's custom values.
Scoped OpenProject import preserves exact source timestamps under Dates,
including sub-millisecond precision. Chromium verified that the Custom
Fields selection alone leaves those timestamps out.
Scoped OpenProject import reuses fields only when their name and scalar type
match. Chromium verified that a text field, date, and timestamp can share a
name and that repeating the date import reuses the date field.
Scoped import also distinguishes same-name dropdowns by their OpenProject
choice resource. Chromium verified that a version can be imported under a
name already used by a list option without merging their catalogs.
Chromium verified that selected and unselected options survive board API
export and re-import in their respective catalogs.
All 11 OpenProject round-trip cases in the browser suite passed in Chromium,
including scoped imports, relations, milestones, journal entries and planning
records.
OpenProject JSON import and export preserve explicitly empty rich-text
custom fields along with their field type.
Chromium verified the stored value and exported JSON through the board API.
OpenProject import reports invalid typed choice selections instead of
turning values from a different resource or field type into local choices.
OpenProject API export checks person-valued custom fields against the create
form. If the form rejects an assignment, other confirmed fields still export.
OpenProject List Sync accepts explicit null links from the edit form when
clearing people. A rejected assignment leaves independent card edits eligible
for write-back.
Scoped OpenProject imports preserve explicit completion when Dates is selected,
including for work packages without a due date. Chromium verified JSON and API
import data through the scoped importer.
OpenProject API imports still import work packages during temporary status
catalog failures and leave completion unknown for those work packages.
OpenProject List Sync can still write independent edits when the status catalog
is temporarily unavailable. It reports the skipped completion transition.
List Sync honors rate-limit responses from the status catalog even when
OpenProject uses HTTP 403 to signal the retry delay.
OpenProject still imports and syncs work packages if an individual status
name cannot be fetched during a temporary outage.
When the status catalog is available, import and Status Sync use its name
for a work package whose status name could not be read individually.
Jira import preserves Markdown formatting from Atlassian Document Format
custom fields, including fields with multiple values. Chromium, Docker
Firefox, and WebKit verified the saved single-document value using a Jira
Cloud fixture. Chromium also verified a field containing both
a formatted document and plain text.
Jira Cloud description edits preserve adjacent formatted text even when the
source lists the same formatting marks in different orders.
Adjacent text with different bold and italic combinations also retains its
formatting when the runs touch without a space.
Jira Cloud Sync confirms saved rich-text edits when the returned document
splits or joins adjacent text with identical marks. Changes to formatting
or inline media still count as unconfirmed edits.
The pre-write conflict check also accepts equivalent description and
environment text, while continuing to detect changes made in Jira.
Jira Cloud comment Sync also accepts equivalent text runs, while preserving
conflict checks and recognizing edits already saved upstream.
Jira project imports retain the lead display name. It appears in the board
sidebar and is preserved by Jira and WeKan JSON exports.
Chromium verified the sidebar and both JSON round trips.
An explicit empty project lead in Jira takes precedence over an older
lead name in the issue search results.
If the project details and imported issues have different Jira project IDs,
WeKan keeps the metadata from the issues.
If Jira project details are temporarily unavailable, WeKan imports the
issues with available metadata and reports the missing project details.
Jira Data Center imports recover truncated search changelogs from the issue
endpoint when it supplies the full history for the same unchanged issue.
An API fixture verified that recovered status changes establish an issue’s
opening and closing sprint states, including a reopening after the sprint.
Jira sprint reconstruction uses the category change date as completion
evidence when the historical status has no known category.
When the status catalog conflicts with an issue’s timestamped category,
the issue’s category determines completion at the sprint boundary.
Data Center List Sync uses the same recovery when Jira History is selected.
Recovery also covers search results with no changelog. When search reports
a history count, the issue endpoint must confirm the same count.
Equivalent Jira update timestamps can use different timezone offsets.
Recovery still checks for changes at sub-millisecond precision.
Jira Cloud import and List Sync keep other issues and their histories when
a changelog request times out or returns a server error. The affected history
is marked unavailable, even when some pages arrived.
Jira List Sync preserves stored history when the returned changelog has
malformed records. A confirmed empty changelog can still clear history.
The Sync coverage report counts malformed or missing histories as unavailable.
Chromium verified the formatting on an imported Jira Cloud card.
Jira Cloud List Sync confirms saved descriptions and environment text even
when the API returns equivalent text marks in a different order. The API
fixture also checks that a changed inline media reference fails confirmation.
Jira Data Center description edits preserve wiki tables next to prose,
including inside multiline quotes.
[Write-back also preserves tables without header rows](https://github.com/wekan/wekan/commit/f75350174e).
Chromium verified the quoted table through List Sync and checked the exact
wiki markup sent to the Jira API fixture.
Description write-back also preserves header rows within Jira wiki table bodies.
Chromium verified that List Sync sends those rows back in their original
positions.
Write-back preserves the original number of cells in each row when wiki
tables have unequal row widths.
Chromium verified the exact row widths sent by List Sync to the API fixture.
Jira wiki table edits preserve literal pipes inside inline code.
Chromium verified that List Sync sends the code span back in the same table
cell.
Jira import keeps distinct custom fields separate when their names shorten
to the same WeKan field name.
Chromium verified that both values survive import, Jira JSON export through
the board API, and re-import.
Jira import keeps both the parent and child values from cascading select
fields in the card custom field.
Jira import uses the source field IDs when custom fields share a display
name, preserving their values separately. Chromium, Docker Firefox, and
WebKit verified both cases using a Jira Cloud fixture.
Jira import keeps a custom field under its source field ID when its name
matches a built-in field, even when some issues omit the built-in value.
Chromium verified the time-estimate collision with a Jira Server fixture.
Jira JSON export assigns separate IDs to custom fields and the mapped
Scrum estimate so both values survive re-import.
Chromium, Docker Firefox, and WebKit verified the separate values through
the board export API.
Jira JSON export also reuses retained source field IDs unless they match
the configured estimate. It assigns Sprint an unused ID.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/17e883753e">Verify the saved subtask ID in the shared landing-list test</a>. Thanks to xet7.</summary>

The shared subtask landing-list spec checks that addSubtaskCard returns the
ID of the saved subtask. The case passed against WeLite in macOS WebKit.

The full Node suite also found stale OpenProject path fixtures, an overly
broad scan of the FerretDB module cache, and a Jira table escaping check
that needed to account for Markdown code spans. Those checks now pass.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/c009f283b7b25b8218461895cc867bea2675ca3d">Replace duplicate full release builds</a>. Thanks to xet7.</summary>

Starting Release All cancels earlier full-release runs for the same
version, while Release All Missing continues to manage recovery runs.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/4ee79c547c40678c99e452d46b61a9d56fdc6e67">Stop WeKan builds from the Releases menu</a>. Thanks to xet7.</summary>

The menu can cancel running and queued WeKan build and release workflows
in GitHub Actions.

</details>

and fixes the following bugs:

- [Export OpenProject versions from paginated destination catalogs](https://github.com/wekan/wekan/commit/fc84f3a1e65063d2051d7dec5502c9ba48165413).
  API export finds target and observed versions on later pages of the
  workspace catalog. Incomplete catalogs and ambiguous names still produce
  a skipped-fields receipt. Thanks to xet7.

- [Link Jira file references to their imported attachments](https://github.com/wekan/wekan/commit/3352d40d9cbef913bf733263394eeb9535aa4709).
  Descriptions and comments turn file references into download links when a
  single matching file was imported onto the card. Code examples and ambiguous
  references keep their original text. Thanks to xet7.

- [Reconnect Jira comment images to their imported files](https://github.com/wekan/wekan/commit/dda24dd2a7338909b11cd55639412c25c40530f2).
  Whole-board and scoped imports reconnect comment images to files on the
  same card. Image examples inside code keep their original text. Thanks to
  xet7.

- [Preserve linked Jira Data Center wiki images](https://github.com/wekan/wekan/commit/01267571c66b57feda0f7166f3005c8950f3e994).
  Description import and write-back retain clickable images, their link
  destinations, and image options in prose and tables. Thanks to xet7.

- [Preserve Jira Data Center image borders and titles](https://github.com/wekan/wekan/commit/4066c221fc761f8d24eeab3d1587ea39161f8313).
  Description import and write-back retain image border width, border color,
  and hover titles in prose and tables. Thanks to xet7.

- [Preserve Jira Data Center image attachment filenames](https://github.com/wekan/wekan/commit/e527a96c24da077c27d54e3a2c4bbf2d1af860bc).
  Wiki images with Unicode names, spaces, or parentheses resolve to their
  imported files. Description write-back keeps the original filename and
  image options in prose and tables. Thanks to xet7.

- [Skip disputed Basecamp attachments during import and Sync](https://github.com/wekan/wekan/commit/14a004a7f150f523cd6c80118975fb2b73f2f5cf).
  Conflicting or malformed records for the same attachment ID keep that file
  out of the transfer. List Sync retains saved files while the inventory is
  incomplete. Thanks to xet7.

<details>
<summary><a href="https://github.com/wekan/wekan/commit/4c06fdfaab762dbaf1e87550085991c0485cf98f">Fix Telegram and Discord ZIP imports</a>. Thanks to AhmedLukman.</summary>

Import accepts Telegram and Discord ZIP uploads with messages and
attachments. Both uploaded and inline archives respect size limits, and
server-side files must belong to the current import upload. See
[PR #7019](https://github.com/wekan/wekan/pull/7019).

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/620f10ea71a0ad5a2f5d3aba878f2a19890de5b2">Make checklist add controls visible on dark cards</a>. Thanks to xet7.</summary>

Clean Dark shows the top Add checklist control. The plus icons for adding
checklists and items keep their contrast on dark card surfaces, including
on hover.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/647c1c9ef5ed784a22d9667d377a1985b163470c">Keep OpenProject custom field baselines tied to their source field</a>. Thanks to xet7.</summary>

When another OpenProject custom field takes over an existing name, List Sync
keeps a differing WeKan value. The new source field establishes its own
baseline when the values agree or the WeKan field has no value.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/af3259f32d24cceaca5d58ed5362d052853e2df3">Preserve local OpenProject custom field edits during List Sync</a>. Thanks to xet7.</summary>

After a field's first sync, WeKan compares dropdown selections and scalar
values with the last agreed value. Source-only changes and explicit clears
still apply. Local edits survive when OpenProject repeats the old value or
sends a conflicting change.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/e7a8546328f0f02dfb9ce99f0d8945b07d091c51">Resolve bare OpenProject edit form choices during write-back</a>. Thanks to xet7.</summary>

List Sync resolves missing names on allowed references for work package
metadata such as priority. A choice is written only if it resolves uniquely,
and independent edits can still be saved when a reference cannot be verified.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/6e10eaa0eeb104fd734c5ba51d0ed5e3d08599cd">Resolve untitled destination user choices in OpenProject export</a>. Thanks to xet7.</summary>

Direct API export looks up display names when a writable custom user field
lists bare references. It assigns a choice only when the destination confirms
a unique name for the selected user, group or placeholder user.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/77681f9cc90fe6a2b422c1fef4d9535f81994171">Resolve untitled destination version choices in OpenProject export</a>. Thanks to xet7.</summary>

Direct API export looks up version names when a writable custom field lists
only references. It assigns a version only when the destination choices
establish a unique match.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/40cd4891aee538738efdc078fb5e5846c35ba050">Resolve untitled OpenProject custom user choices</a>. Thanks to xet7.</summary>

Import and List Sync resolve names for readable user, group and placeholder
user choices when the work package supplies only a reference. Lookups retain
the display name and reference without copying email addresses.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/1f1d72181baf3e48288abb2572a59102342c57ce">Resolve untitled OpenProject custom version selections</a>. Thanks to xet7.</summary>

Import and List Sync resolve names for version references in single- and
multi-select custom fields, including readable versions outside the current
choice catalog. JSON export preserves the resolved version references.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/bec119d4f579d0514efc872115a96aa4ff954824">Keep OpenProject file and revision paths tied to their work package</a>. Thanks to xet7.</summary>

Import and List Sync reject file-link and revision paths for a different
work package when the source ID is known. JSON exports retain paths tied
to the original work package even when the export assigns new local IDs.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/e6a85674a0c9227ced3abb020b6f5536ae79ea9e">Fail release recovery when expected assets remain missing</a>. Thanks to xet7.</summary>

Release All Missing checks the published inventory after recovery and fails
if a required package or checksum is missing. The final job lists the
remaining targets and identifies those that need the full release workflow.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/4d9c89830d59f231831e31bfd6c7633e0cce894b">Wait for the Windows bundle before scheduling single EXE recovery</a>. Thanks to xet7.</summary>

Release All Missing reports the prerequisite and schedules packaging once the
x64 ZIP and its checksum are published. The EXE remains in the missing asset
report until it is published.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/334d353a04e305a4e1195de128d956955673e065">Allow the Jira role parser placeholder in the release audit</a>. Thanks to xet7.</summary>

The exact placeholder URL is permitted only in the Jira project identity parser.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/dfa3ff8cce9c3c8b8452a938ff78789e26a90be2">Retry interrupted GitHub release listings</a>. Thanks to xet7.</summary>

Release preflight retries the listing after a peer interrupts an HTTP/2
stream. It uses only a complete listing and stops if the retries fail.
Docker Image CI retries release lookups and reports a persistent lookup
failure instead of treating it as an unpublished bundle.
The scheduled Docker publishing workflow uses the same check and waits for
the amd64 musl bundle and checksum that the Dockerfile downloads.
Release All Missing retries the asset inventory before planning or checking
recovery, and reports a missing release separately from a lookup failure.
GitHub CLI diagnostics stay separate from the asset list used by Docker
and release recovery.
The scheduled release scan also retries asset lookups and reports missing
assets only after checking the full release inventory.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/fbf80631983413c8955afc4aa8ecbf343277d695">Stop active builds before dispatching a release</a>. Thanks to xet7.</summary>

Release All and Release All Missing wait for active builds to stop before
dispatching the new run. Recovery leaves cancelled full-release runs stopped.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/1e75b18ae36930456407136df7e95de3c3ff1146">Fix LoongArch and Snap release recovery</a>. Thanks to xet7.</summary>

LoongArch builds use a pinned Debian image with a LoongArch manifest.
Release All Missing reports variant Snaps with missing source Snaps and
schedules variants whose source is available.
The [v13.51 hosted recovery](https://github.com/wekan/wekan/actions/runs/48494277234)
completed the LoongArch bundle, single-file build and startup check. The
[published release](https://github.com/wekan/wekan/releases/tag/v13.51)
contains both artifacts and checksum files, which agree with the release
asset metadata.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/848d8a46304ddbd792571d4b2e8ef394688cfa45">Fix cron quoting for standalone launcher paths</a>. Thanks to xet7.</summary>

Cron boot entries preserve percent signs and backslashes in service paths.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/3b28f36fe2e82d4198a79349aff76ef45b33f2e9">Include TSC in Secretchronicles reports</a>. Thanks to xet7.</summary>

Organization reports include the maintained TSC fork and its build results
by default.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/060ec2aa4987c4a903a3af888aa112bf4f08d05d">Replace duplicate release recovery runs</a>. Thanks to xet7.</summary>

Release All Missing cancels older recovery runs for the same release version
and waits for an active full-release build before checking missing assets.
When the full release was cancelled, the recovery summary links to that
run for any missing native bundles or base Snaps.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/d567ffa8db7c2f2f3915774c42ff7bf2f253f6da">Handle cancellation while waiting for a full release</a>. Thanks to xet7.</summary>

When the original build is cancelled while Release All Missing is waiting,
recovery records a warning with the build link and checks published assets.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/e33e487b4bec298807aeecc85d01b989155dd581">Fix Windows launcher checksum verification</a>. Thanks to xet7.</summary>

Windows release jobs verify WinSW and Caddy using the runner's `sha256sum`.
Older macOS hosts can still verify downloads using `shasum`.
Local staging verified the pinned WinSW and Caddy archives for x64 and
ARM64 with `sha256sum` alone. All four staged executables had the expected
Windows architectures.
An offline regression test covers checksum selection and rejects a failed
WinSW verification before staging.
Windows single EXE packaging now waits for the published x64 ZIP and its
SHA256 checksum, then verifies the ZIP before appending it to the launcher.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/5556db653743dcb613493529125ca68d96f322e0">Limit default release recovery to the newest release</a>. Thanks to xet7.</summary>

Release all missing checks only the newest release when the version field is
blank. Enter a version to complete an older release.

</details>

and updates the following build and test checks:

- [Verify minicard controls across open board tabs](https://github.com/wekan/wekan/commit/b450b31406477639cd5c4bc708260165c91bdffd).
  Chromium covers saving Board Settings from desktop and narrow tabs, immediate
  updates in the other tab, and persistence after reload. Thanks to sirup and
  xet7.

- Verified published WeKan v13.52 bundles for Linux, macOS, BSD and
  Android, including the published Bun bundles. Checksum sidecars for
  the Windows ARM64 and x86 ZIPs and single-file executables match
  GitHub's SHA-256 digests. The same comparison passed for the published
  macOS DMGs, five AppImage variants, and 19 single-file executables.
  The CycloneDX 1.5 SBOM identifies WeKan v13.52.0 and lists 459 components.
  The Sandstorm SPK and both Snap variants on amd64, arm64, ppc64el,
  armhf and s390x matched the published digests. Both Snap variants reached
  stable, candidate, beta and edge on those architectures.
  Docker Hub, GHCR and Quay served the same seven-platform image manifest.
  The Helm chart 13.52.0 matched its index digest and identified app
  version 13.52. The Linux AMD64 single-file executable passed all 22
  hosted browser tests.
  [Release assets](https://github.com/wekan/wekan/releases/tag/v13.52),
  [hosted build](https://github.com/wekan/wekan/actions/runs/48802125238)
  and [Helm index](https://wekan.github.io/charts/index.yaml).

- Verified the published wena v0.09 Linux ARMv5 and MIPS64LE binaries.
  Both hosted build jobs succeeded. The downloaded ELF binaries matched
  the published SHA-256 digests and their expected architectures. Local
  headless and X11 smoke tests had also passed.
  [Hosted build](https://github.com/wekan/wena/actions/runs/37212647032)
  and [release assets](https://github.com/wekan/wena/releases/tag/v0.09).

- [Wait for the vote checkbox before hiding its section in Playwright](https://github.com/wekan/wekan/commit/48d9f7120a0960c7f438cd625eb1121b91cc49da).
  The test waits for the browser to show that voting is enabled before hiding
  the
  section. Three focused Docker Firefox runs passed. Thanks to xet7.

- [Measure mobile board tiles in one layout snapshot](https://github.com/wekan/wekan/commit/7cb5ab9821cc467628538994c34adaa018754560).
  The phone layout test measures the tiles together so a layout shift between
  measurements cannot split a row. The focused Firefox rerun passed. Thanks to
  xet7.

<details>
<summary><a href="https://github.com/wekan/wekan/commit/2769ee6479fa6e6f07dfc1495422ff568e42f4be">Check FerretDB launches and binary Finder metadata correctly</a>. Thanks to xet7.</summary>

The checks verify that both launches disable the debug listener and
that Python text files use UTF-8.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/b6f7ea1e8e06580354f7dcf1838922d2e083702d">Verify workspace-lock cleanup and launcher builds</a>. Thanks to xet7.</summary>

The checks cover cleanup of ended conformance runs and the workflows
that build Caddy while using prebuilt FerretDB binaries.
All 2,394 Node suites passed after these updates.
The December 10 Everything run on Meteor 3.6.2 completed Chromium with
4,295 passes, 61 skips, and zero failures.
Docker Firefox completed the same run with 4,154 passes, 200 skips, and two
failures. Both failures passed focused reruns after the mobile board layout
and voting checkbox test fixes linked above. Firefox skipped the 132
Chromium-only viewport emulation cases.
WebKit completed with 4,157 passes, 199 skips, and zero failures.

</details>

This release improves OpenProject hierarchy choices:

<details>
<summary><a href="https://github.com/wekan/wekan/commit/1fa752b4f527516af5e10f482d7b7a8dd120698b">Match repeated OpenProject hierarchy labels by branch during export</a>. Thanks to xet7.</summary>

When identical labels appear under different hierarchy parents, API export
uses the parent links to select the matching destination branch. Ambiguous
choices are skipped and reported.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/9e2dba065879d41fdf6f745b4cc4a29612db6e80">Distinguish repeated OpenProject hierarchy labels on cards</a>. Thanks to xet7.</summary>

Card dropdowns and selected values show the branch name when it distinguishes
choices with the same label. The original choice IDs and labels are preserved
for List Sync and export.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/aff48b7b0b835595acb11cbc927dcdd33d2e1af5">Show OpenProject hierarchy branches in List Sync conflicts</a>. Thanks to xet7.</summary>

When different hierarchy choices share a label, conflict previews show their
branch names so users can distinguish the local and source values. Resolving
the conflict still uses the selected option's stable ID.

</details>

# v13.51 2026-12-10 WeKan ® release

**In short:** WeKan release bundles use **Node.js 26.15.0** with
**npm 12.2.3** for dependency installs and **Meteor 3.6.2** for compilation.
The **standalone launcher** configures databases, HTTPS and startup
services, and updates WeKan, FerretDB and Caddy. Both Mac architectures
ship as drag-install **DMGs**.
The MongoDB snap uses **MongoDB 7.0.50**. **FerretDB v1** adds
Turso Database, DuckDB, remote libSQL and a SQL-table
backend for SAP HANA Express, with SQLite still the default in the unified
Compose file. The **MongoDB migration tools** validate DNS SRV targets with
an updated driver, and security reports show cancelled jobs. **Jira** and
**OpenProject** sync release dates and status in both directions, and
**OneNote**, **Teams** and **Google Keep** can sync into WeKan lists.

This release fixes the following CRITICAL SECURITY ISSUE in a dependency:

<details>
<summary><a href="https://github.com/wekan/wekan/commit/5cf27e23ea7f6dd8a9f1615f9686f2744b1c830c">Update the standalone migration MongoDB driver</a>. Thanks to dependabot and xet7.</summary>

[GHSA-qmhq-mh7j-xr7c](https://github.com/advisories/GHSA-qmhq-mh7j-xr7c)
affects the driver's DNS SRV target validation. The standalone tools now
require MongoDB driver 7.9.1 or later in the 7.x series. This driver line
requires MongoDB Server 4.4 or newer. For an older source, restore its dump
into a supported MongoDB version before migrating.

</details>

This release adds the following standalone features:

<details>
<summary><a href="https://github.com/wekan/wekan/commit/016c579e902ffdba1a7740020f851ead2c12e015">Configure and update standalone WeKan from a shared browser launcher</a>. Thanks to xet7.</summary>

Configure ROOT_URL, ports, Caddy HTTPS, FerretDB v1 storage and startup
services from a local browser. SQLite remains the default. The settings
include connection examples and show which handlers the installed
FerretDB build provides. Windows portable packages include WinSW for
service installation. The Intel and Apple Silicon Mac DMGs open with a
WeKan app icon and an Applications shortcut, and use Platypus to open
the same browser settings.

Check for updates and download them manually, or enable automatic checks
at startup separately for WeKan, FerretDB v1 and Caddy. WeKan reads
the same version feed as the Admin Panel. The launcher checks the platform
and SHA-256 before staging a GitHub release for the next startup. A missing
platform asset leaves the installed component available.

</details>

This release updates the following runtimes and dependencies:

<details>
<summary><a href="https://github.com/wekan/wekan/commit/8575d51c1db141ff3d4181fb08237e86008ea65c">Use Node.js 26.15.0 across WeKan release builds</a>. Thanks to xet7 and the Node.js team.</summary>

Release jobs use the exact Node.js version selected for the tag. A platform
without the matching binary and checksum waits for the asset to be published.
The development container uses the release Node.js and npm pins. The npm
lockfile refresh includes Rspack, SWC, the MongoDB driver, sharp, the S3 SDK
and mail packages. A macOS ARM64 bundle built with the refreshed dependencies
returned HTTP 200 from its health endpoint on Node.js 26.15.0 with FerretDB
SQLite.

</details>

This release expands the following FerretDB v1 storage options and checks:

<details>
<summary><a href="https://github.com/wekan/FerretDB/commit/83ac26e0bbcb47cab02adf483fa25934f631888b">Add Turso Database, DuckDB and remote libSQL handlers</a>. Thanks to xet7.</summary>

FerretDB v1.120.0 adds optional embedded Turso Database and DuckDB builds.
Its full portable binary includes handlers for libSQL Server and Turso Cloud.
[WeKan's database test menu](https://github.com/wekan/wekan/commit/24221d31d30cc0ba0446b7b0ed777dc5dcd5fdc5)
verified all 115 query cases against SQLite for local Turso Database,
DuckDB and libSQL Server. The Turso Cloud transport passed a local HTTPS
test with bearer authentication. Live Turso Cloud checks require a hosted
test database and a token.

</details>

<details>
<summary><a href="https://github.com/wekan/FerretDB/commit/1298a6fc2240b373cfdc672c69e50e9ee91c2a97">Add a SQL-table backend for SAP HANA Express</a>. Thanks to xet7.</summary>

The `hana-sql` handler matched SQLite across all 115 WeKan query cases.
FerretDB's full portable build also includes Oracle Database, Microsoft SQL
Server and [Firebird](https://github.com/wekan/FerretDB/commit/1a82453fd0ec3a2aeaa1c78357190e66aad8fb94).
The WeKan test matrix verifies indexed results on Percona Server 8.0 and
8.4 and YugabyteDB YSQL 2025.2 and 2026.1. FerretDB
[v1.121.0](https://github.com/wekan/FerretDB/commit/9385ff174af30093ee48daf93d3d685e00c66822)
fixes the release preflight check for the enterprise SQL build tags.

</details>

and fixes the following build and test checks:

- [Reuse repository clones and clean up task scratch directories](https://github.com/wekan/wekan/commit/a713f7d51ad9fc3a29afd336e6b556f8cd087b6d).
  The repository instructions require cleanup after successful and failed
  runs. Thanks to xet7.

- [Verify Jira code fence metadata in List Sync](https://github.com/wekan/wekan/commit/1e2b98df8db0ec88034e3e65f370a2e1f4a63a89).
  Chromium verified that regular and nested Jira code blocks preserve a
  missing trailing newline. Thanks to xet7.

- [Keep Jira time import tests focused on estimate fields](https://github.com/wekan/wekan/commit/1b13217b2916d3e200669cf69d6eadb137e654c5).
  Chromium verified that source status can coexist with both estimate
  fields and that the estimates survive export. Thanks to xet7.

- [Show cancelled jobs in security build reports](https://github.com/wekan/wekan/commit/1b5fcbe37f9f2cc693fc8c4697f9ddd8fe775ef2).
  Include the steps and log paths GitHub provides. Thanks to xet7.

- [Keep active database test containers across PID namespaces](https://github.com/wekan/wekan/commit/acc62a99d83da7fdffd72a327ce0d3cc54f7b90b).
  Use a shared lock to keep one test run from removing another run's
  containers and network. Thanks to xet7.

- [Wait for pgrust to create the test database](https://github.com/wekan/wekan/commit/e034dd394d671905542900a16c1ee4159d35f68f).
  Check the database catalog after the permanent server starts. Thanks to xet7.

- [Check Turso, DuckDB and libSQL from the FerretDB test menu](https://github.com/wekan/wekan/commit/24221d31d30cc0ba0446b7b0ed777dc5dcd5fdc5).
  Turso Database, DuckDB and the libSQL container match SQLite in all 115
  WeKan query cases. Turso Cloud can be selected with a disposable hosted
  database and a token. Thanks to xet7.

- [Fix Dolt readiness checks and speed report version labels](https://github.com/wekan/wekan/commit/a5c5753a131c1b628db5f9d7e4477aa7d240dd0d).
  Use Dolt's client to wait for the test database and read the version from
  the FerretDB binary used in the run. Thanks to xet7.

- [Unify database deployments in Docker Compose](https://github.com/wekan/wekan/commit/abee2f07dcea64791af4978e62773e70b3fecc1a).
  One file now contains the SQLite default, alternate database versions,
  external connection examples, and the optional multitenancy profile.
  Thanks to xet7.

- [Add Percona Server and YugabyteDB to the database checks](https://github.com/wekan/wekan/commit/58bd34abb51d5626f64419a8209debb5228058a2).
  Verify exact card query results and index use on two releases of each
  database. Thanks to xet7.

- [Isolate temporary directories for concurrent database tests](https://github.com/wekan/wekan/commit/e79cf082bd2fb68fa45cd779877e043dc9e5335b).
  Each run owns its container's temporary directory, so another run can
  finish and clean up without interrupting database startup. Thanks to xet7.

- [Add versioned database checks and a short speed ranking](https://github.com/wekan/wekan/commit/5faa565e79c6c4122cd4d546193d59ed6732d386).
  The FerretDB Tests submenu runs selected container versions, checks exact
  query results and index use, and saves live output with the ranked timings.
  Thanks to xet7.

- [Repair anonymization and FerretDB companion test setup](https://github.com/wekan/wekan/commit/102c4ca4031eb72eb602688ce5431340a8cec957).
  The anonymization tests load the module with its dependencies, and the
  companion test checks the current checkout and log paths. All 2,392
  Node suites passed in a fresh run, including the 17 that failed in the
  December 9 Everything run. Thanks to xet7.

- [Update Compose transport and OpenProject journal test coverage](https://github.com/wekan/wekan/commit/b0974aa8aeb27c6a1c6541014ff731efa10b83eb).
  The transport check covers the unified Compose file, and the Sync journal
  test verifies structured OpenProject references. Thanks to xet7.

- [Keep attachment listings out of the single-item REST assertion](https://github.com/wekan/wekan/commit/7a797a939688373e77f5b3697c15d2fb11cc85a9).
  The check recognizes the shared attachment collection handler and still
  requires a not-found branch in single-item routes. Thanks to xet7.

- [Recognize the fixed Jira attachment pattern in the regex audit](https://github.com/wekan/wekan/commit/318c7e76e3bde7a514776f40927c6c52c0a48356).
  The audit checks the constant used for wiki attachments and still scans
  the rest of the write-back module. Thanks to xet7.

- [Update import and Compose regression assertions](https://github.com/wekan/wekan/commit/9c47883218fdb9fc70988214bda7d585b7fad88b).
  Tests check import run stamps and sanitized parser input, as well as both
  FerretDB services and the database URL default in Compose. Thanks to xet7.

- [Align Helm reference and database suite assertions](https://github.com/wekan/wekan/commit/74d500d558551be90c11475a41da3204617fcd49).
  The reference test checks settings from the main Compose service, and
  the database tests cover targeted quick runs. The Helm chart's settings
  reference now includes `MONGO_OPLOG_URL`. Thanks to xet7.

- [Update Everything assertions for Card Settings and database builds](https://github.com/wekan/wekan/commit/cfbe8ae0776c578f86f7d7d9e22bb5892d5ac8f1).
  The tests check the accessible field toggle and the default FerretDB build
  action used by database conformance. Thanks to xet7.

- [Preserve Jira Data Center wiki images inside tables](https://github.com/wekan/wekan/commit/70791c3e1254e5a549a38f5718ca1348191e6810).
  Image references and supported options stay in their table cells during
  description import and write-back. A [List Sync browser regression](https://github.com/wekan/wekan/commit/4fd54828257e5a61027d76402ed6e0c0c52d354f)
  verified the exact wiki sent to a Jira fixture after editing the adjacent
  table cell in Chromium and WebKit. Thanks to xet7.

- [Verify rich Jira wiki write-back through List Sync](https://github.com/wekan/wekan/commit/fb4503fc0cae70ab89fa67c15cdd47f94f4f37e0).
  The browser fixture checks the exact wiki sent back for formatted
  attachment references, image options, and dash lists. Thanks to xet7.

- [Tighten Jira import and export test assertions](https://github.com/wekan/wekan/commit/e725b5d33e1082ebd63101165b1344504fba567c).
  Check the full Jira API URLs and replace all matching markers in the
  malformed import fixtures. Thanks to xet7.

- [Fix Android staging portability and reconcile import and Sync checks](https://github.com/wekan/wekan/commit/c5cf7dc0b8bdf00a9ba27b72b72f79b8f7d3777d).
  Use the shared temporary directory and a portable header edit for
  Android staging. Make repository matching literal and update the
  import, permission, and Sync tests for current behavior. Thanks to xet7.

- [Verify named Board Settings Sync mappings in Chromium](https://github.com/wekan/wekan/commit/dbf137de528d00bc24b9f1eea9cee629f78ed459).
  Check GitLab milestone lookup and Sync into separate lists, and check
  that switching from status mapping clears the old suggestions before
  loading Jira saved filters or OpenProject saved queries. Thanks to xet7.

- [Verify Basecamp URL allowances in the release audit](https://github.com/wekan/wekan/commit/6809519d3dc60fa90dbc314e7fae17580628eaf7).
  Remove a duplicate policy key and test the two allowed URL literals.
  Thanks to xet7.

- [Recalculate the drop target after starting a Card Settings drag](https://github.com/wekan/wekan/commit/838c6cebf61d04c1d07fb63e58a5fb8b5425b42b).
  The browser test measures the destination after the sortable placeholder
  appears. The focused Card and Minicard cases passed in WebKit, and both
  Card drag cases passed in Chromium. Thanks to xet7.

- [Retry a busy pause in the activity recovery browser test](https://github.com/wekan/wekan/commit/e3195a3199aa87b69237102264a5d9694e678d63).
  The test retries when automatic recovery holds the lease and still
  checks that the notification is delivered exactly once. It passed in
  Chromium. Thanks to xet7.

- [Wait for both uploaded PDFs before testing viewer navigation](https://github.com/wekan/wekan/commit/79a6ed9ac2797ab685382f5cee8df198a5fc9c64).
  The browser test waits for both preview tiles to appear before navigating
  between them. The test passed in Chromium and WebKit. Thanks to xet7.

- [Install PDFKit with isolated Playwright test dependencies](https://github.com/wekan/wekan/commit/f9d443b20b22b6f7ad304e79d5239dff9cf978cb).
  The single-file release browser job can generate PDF attachments from
  its own clean test install. A fresh Playwright install generated a PDF,
  and the PDF viewer regression passed in Chromium against the source server.
  Thanks to xet7.

- [Fix the remaining failures from the December Node sweep](https://github.com/wekan/wekan/commit/2a9ec4e50756502f2c37bb0e1f1fd9cda11b0903).
  Refresh the checklist, comment, history, and hostname checks. Classify
  scoped Sync settings in the data inventory and group the Plane and
  Vikunja API entries with their tools. The full December 9 rerun finished
  with all 2,392 Node suites passing. Thanks to xet7.

- [Update integration checks for current providers and source fields](https://github.com/wekan/wekan/commit/58d860401686a73a8ed5328f18519b37214cca7a).
  The checks cover Plane and Vikunja API entries, Jira workflow metadata,
  and OpenProject hierarchy fields in durable Sync. Thanks to xet7.

- [Verify source workflow status in the Jira import audit](https://github.com/wekan/wekan/commit/491d04c82484e1c9a61b62e451f987241b4be4eb).
  The browser test checks that the original Jira status survives import
  alongside the custom fields. Thanks to xet7.

- [Verify mixed drag placement for a collapsed swimlane](https://github.com/wekan/wekan/commit/8802ca75184161971158e09d447aa47e732f30cf).
  The browser test drops below the target midpoint and waits for the
  saved swimlane order. Thanks to xet7.

- [Check MongoDB before each bundle test suite](https://github.com/wekan/wekan/commit/5578701035ab7116be565e2e19c0a4a3e2cf5b44).
  Server-dependent suites report the unavailable database before launching,
  and the summary omits results from earlier runs. Thanks to xet7.

- [Allow the Basecamp account URL in the release audit](https://github.com/wekan/wekan/commit/a49d9b959ad13212040db3e1033369cf485de3ab).
  The audit accepts the documented URL in the List Sync validation message.
  Thanks to xet7.

- [Verify the upstream Node.js checkout in Release All](https://github.com/wekan/node-patches/commit/c116f0dc5c9811e509b2e4faee9b5f3d645506f2).
  The macOS ARM64 and Android ARMv7 jobs cloned Node.js v26.15.0 before
  the upstream source audit stopped the builds. Thanks to xet7.

Hosted checks for related projects passed.

- [Fullmoon HTMX CodeQL finding](https://github.com/wekan/hx/security/code-scanning/6)
  is marked fixed in the December 9 snapshot. Thanks to xet7.
- [WePica Test suite](https://github.com/wekan/wepica/actions/runs/48063181907)
  passed with the browser startup retry and required coverage upload.
  Thanks to xet7.

The related Wena project can test workspace creation on macOS.

- [Allow desktop SQLite flags in workspace tests](https://github.com/wekan/wena/commit/5f4dfdb926a2c3df6d76e18ba63222affae8416d).
  The POSIX and Haiku workspace code paths passed with a SQLite library
  that supports the test's failure injection. Thanks to xet7.

The related wekango project passed native build and test checks.

- [Windows x64, macOS Intel, and macOS ARM64](https://github.com/wekan/wekango/actions/runs/45531849182)
  passed on the same revision, which includes the Windows SQLite URI fix
  and the macOS loopback alias fix. Thanks to xet7.

The related Caddy plugins passed their hosted Windows checks.

- [Caddy FerretDB plugin](https://github.com/wekan/caddy-ferretdb-plugin/actions/runs/47828086954/job/146659500612)
  passed Go vet and tests with the SQLite drive-letter URI fix.
  Thanks to xet7.
- [Caddy WeKan plugin](https://github.com/wekan/caddy-wekan-plugin/actions/runs/48063166978/job/147466212679)
  passed Go vet and tests with the Windows Cloud Panel file check.
  Thanks to xet7.

Both Caddy plugins now have their Dependabot ignore rule on the main branch.

- [Caddy FerretDB configuration](https://github.com/wekan/caddy-ferretdb-plugin/blob/main/.github/dependabot.yml)
  and [Caddy WeKan configuration](https://github.com/wekan/caddy-wekan-plugin/blob/main/.github/dependabot.yml)
  exclude the repeatedly failing OpenTelemetry SDK log update.
  Thanks to xet7.

The related Caddy WeKan plugin matches WeKan's settings.

- [Verified Caddy WeKan settings parity](https://github.com/wekan/caddy-wekan-plugin/commit/653b3368e6542a76e629b212d1e7f73f2a3ef90a).
  The global scalar fields, card settings table, and board view settings
  passed their checks against the current WeKan checkout. Thanks to xet7.

The related Caddy WeKan plugin hardens history queries.

- [Use explicit equality in history selectors](https://github.com/wekan/caddy-wekan-plugin/commit/7475bd6644192fd1ab65ae6eda5a72504ce86673).
  History reads and updates pass scalar values as operands of fixed
  query operators. Thanks to xet7.

The December 9 dependency snapshots confirm the Babel runtime fixes.

- [we](https://github.com/wekan/we/commit/85c81a791b2f9f15a5e59f80a877c15a3d3d5ab5)
  and [wekan-sandstorm-meteor3](https://github.com/wekan/wekan-sandstorm-meteor3/commit/b5ba0c13275d42e547a98ea695ecc3e47880830c)
  both list Babel runtime 7.29.16 in their lockfiles and hosted dependency
  graphs. No affected version remains in those graphs for
  [GHSA-968p-4wvh-cqc8](https://github.com/advisories/GHSA-968p-4wvh-cqc8).
  Thanks to xet7.

The related Nekan project fixes a dependency advisory.

- [Remove vulnerable Zod 3 dependencies from Nekan AI features](https://github.com/wekan/nekan/commit/da33fe0a41d5420cf7f4a1b1fcf90454a53e80c1).
  Ranking and initial card generation use the Google Gen AI SDK with
  Zod 4.6.7. The dependency audit no longer reports
  [GHSA-mrhx-c7xc-m3w5](https://github.com/advisories/GHSA-mrhx-c7xc-m3w5).
  Thanks to xet7.

**Google Keep**

- [Sync Google Keep notes into WeKan lists](https://github.com/wekan/wekan/commit/2005b599e49ded0cf4c2f84ce6a14258752b5b4d).
  Sync updates cards by note ID and shows note text or checked list items
  in card descriptions. Existing cards stay when notes disappear from
  the accessible results. Thanks to xet7.

**Card Settings**

- [Make visibility controls keyboard accessible](https://github.com/wekan/wekan/commit/55b60614fbbc48dd4892a0f6e3a8e7297e58ffb7).
  Use Tab to reach a visibility control and Space or Enter to change it,
  including the minicard menu and collapse caret. Thanks to xet7.

This release fixes the following List Sync issue:

- [Find Jira and OpenProject projects with a saved import credential](https://github.com/wekan/wekan/commit/265e58dbd3c42c82c38cb625c8cec658926c5c8e).
  Project lookup in List Sync uses the board authorized for the current list.
  Thanks to xet7.

This release adds the following Todoist integration improvement:

- [Complete recorded Todoist occurrences through card and swimlane Sync](https://github.com/wekan/wekan/commit/7071bcfb068cdd97fac026ca13b20719e586cf8f).
  With archive write-back enabled, scoped Sync can complete a locally
  archived occurrence and restore the card when Todoist advances it.
  Thanks to xet7.

This release adds the following scoped Sync improvements:

- [Choose estimate fields for independent card and swimlane Sync](https://github.com/wekan/wekan/commit/131613c634fdaf3c5731bceac6297149bc921d69).
  Each independent source saves its own estimate mapping, including the
  choice of weight or time estimate for GitLab. Thanks to xet7.

- [Save board-local field mappings for independent Sync sources](https://github.com/wekan/wekan/commit/d0d9448efda4e26c6f300a810202b03f254d1c28).
  Card and swimlane settings can bind supported fields to the board.
  Replacing a mapped field requires saving the scope again. Thanks to xet7.

**Microsoft Teams**

- [Sync Microsoft Teams chats and channels into WeKan lists](https://github.com/wekan/wekan/commit/4b0f839be73486834aca35d020e4fbb11907292c).
  A conversation becomes one card. Sync can mirror message and reply
  changes as comments while preserving local comments. Thanks to xet7.

**Microsoft OneNote**

- [Sync Microsoft OneNote notebook pages into WeKan lists](https://github.com/wekan/wekan/commit/bfc02985ed805b5e9e24e40e10b6b9a0e9621bac).
  The read-only source matches cards by page ID across nested section groups
  and can mirror page text and subpage relationships. Thanks to xet7.

This release adds the following repository integration improvement:

- [Sync repository issue details at card and swimlane scope](https://github.com/wekan/wekan/commit/4de2b87c74b81aa4397119c19c13a471feba6ce1).
  Card and swimlane Sync can preview and refresh comments, labels, state,
  and files using the source list settings. Thanks to xet7.

This release adds the following Taiga integration improvement:

- [Sync Taiga attachments at card and swimlane scope](https://github.com/wekan/wekan/commit/9f1183abefb70c71dd651b245db906ad1e6f6f40).
  Preview identifies attachment changes. Scoped Sync retains the prior file
  if a replacement download fails and leaves local files intact. Thanks to xet7.

This release adds the following Jira integration improvements:

- [Keep Jira issue export results when category checks fail](https://github.com/wekan/wekan/commit/3a0cba8439f8f05f1decff0fd56139700f573693).
  Jira issue IDs remain visible if the category lookup or permission
  check fails after the issues were created. Thanks to xet7.

- [Assign the destination project category during Jira API export](https://github.com/wekan/wekan/commit/4b2a53cf32f8a85fbf3486e04cb2ebc9bd3947c8).
  Board admins can opt in during whole-board export. WeKan resolves the
  category by name on the destination and checks the result. Thanks to xet7.

- [Preserve Jira project categories on imported boards](https://github.com/wekan/wekan/commit/21736b2327a3f6f4fca0c9fd891f0d8cb4554985).
  The board sidebar shows the category. Whole-board Jira and native WeKan
  JSON retain its name, ID, and description. Thanks to xet7.

- [Include unassigned WeKan releases in Jira JSON](https://github.com/wekan/wekan/commit/ba8691f4a7edbbd7c7f3024f08935d2b7c382507).
  Whole-board export includes WeKan releases with no cards. Import keeps
  their identity, state, and planned and actual timestamps. Thanks to xet7.

- [Include WeKan sprints in Jira JSON export](https://github.com/wekan/wekan/commit/779235668217644e7e9be6150338085335b530be).
  The round trip preserves WeKan sprint identity, planned and actual
  dates, and saved snapshots. Thanks to xet7.

- [Preserve archived cards referenced by Jira sprint snapshots](https://github.com/wekan/wekan/commit/2f5cd4626d7676c1dfb2ed07f3d51b6c487eec74).
  Whole-board Jira JSON keeps archived cards referenced by exported sprint
  snapshots and restores their archive state on import. Thanks to xet7.

- [Preserve archived Jira sprint snapshot lists](https://github.com/wekan/wekan/commit/5b4f5679148a7fb6c5655899053252440e52150f).
  Whole-board Jira JSON retains archived lists referenced by exported
  sprint rows and reinstates them in the archive on import. Thanks to xet7.

- [Preserve Jira sprint snapshot rows from empty historical lists](https://github.com/wekan/wekan/commit/fde511dec411adf8ec87989717fae1c4f74697cd).
  Whole-board Jira JSON restores the empty lists that exported snapshot
  rows still reference. Thanks to xet7.

- [Export each compatible Jira sprint snapshot independently](https://github.com/wekan/wekan/commit/e16d7a27a4b2904b11adaf4c1d15f9a5a786448f).
  A sprint boundary stays in Jira JSON when its estimate mapping is included,
  even if the other boundary uses an excluded field. Thanks to xet7.

- [Restore saved Jira sprint snapshots at matching boundaries](https://github.com/wekan/wekan/commit/84dc6c1a24e35a13a915af72106612c5a4b3f22d).
  An exported commitment takes precedence over a reconstruction. Import
  matches the start and close snapshots independently so a mismatch at
  one boundary does not discard the other. Thanks to xet7.

- [Preserve inline formatting around Jira attachment references](https://github.com/wekan/wekan/commit/9de432fd3f146c41ea7db460951d54709f47b8f1).
  Data Center descriptions retain emphasis and color around same-issue
  attachment references during write-back. Thanks to xet7.

- [Preserve Jira Data Center attachment references](https://github.com/wekan/wekan/commit/232e0e23aedd891d74d0b56d57ad3ca54aa793c2).
  Same-issue attachment references retain their wiki notation when
  description text is edited and written back. Thanks to xet7.

- [Preserve Jira Data Center alternate dash lists](https://github.com/wekan/wekan/commit/0b102ef0e639d8beedaa2221ddd12b36f033e8d5).
  Import and write-back retain dash list markers, including when those
  lists border standard bullets or numbered lists. Thanks to xet7.

- [Preserve Jira Data Center image formatting during write-back](https://github.com/wekan/wekan/commit/a66f2b45fab27f209112807f67c2f44942fd1023).
  Editing the text around an imported image preserves its thumbnail,
  alignment, dimensions, and spacing. Thanks to xet7.

- [Continue Jira and OpenProject release catalog Sync when an update fails](https://github.com/wekan/wekan/commit/208e0c06458a9dd436654545d17adc4ba38f129f).
  Sync reports the rejected or unconfirmed release edit and continues
  applying changes to other releases. Thanks to xet7.

- [Continue Jira Sync after an unconfirmed sprint move](https://github.com/wekan/wekan/commit/c21fe7c86552c1582975c656d55c1be39cfd1ed1).
  Sync verifies the project's assignment and keeps rejected or unconfirmed
  moves pending while other cards continue syncing. Thanks to xet7.

- [Preserve Jira label edits skipped during Sync](https://github.com/wekan/wekan/commit/328a1918a37798abd0cac453544877ec09f1ce10).
  Priority and assignment edits stay pending when Jira disallows them.
  Sync preserves ordinary local labels and sends allowed edits. Thanks to xet7.

- [Continue Jira Sync after a label update is rejected](https://github.com/wekan/wekan/commit/df956f02ea41ecdd5fb2ef6d394642866cdaa24a).
  Rejected label edits stay pending while independent card edits continue.
  Thanks to xet7.

- [Confirm Jira titles before normalizing local card names](https://github.com/wekan/wekan/commit/8f5333ad036b48589edc13a5c3c6e21379d9654c).
  Sync preserves the exact local title if Jira does not confirm the edit.
  Thanks to xet7.

- [Continue Jira Sync after an unconfirmed workflow transition](https://github.com/wekan/wekan/commit/fc6a8599d0afe9a742cb9d93e652f7640d73dbc2).
  An unconfirmed status change stays pending in WeKan while Sync sends
  independent updates to other issues. Thanks to xet7.

- [Continue Jira Sync after an individual issue update is rejected](https://github.com/wekan/wekan/commit/dd7fff8a95786bde32b292af27fc5c173e6b1101).
  A validation error or conflict leaves the edit in WeKan while Sync sends
  independent updates to other issues. Thanks to xet7.

- [Confirm Jira fix version assignments after Sync writes](https://github.com/wekan/wekan/commit/9dc6314dc22d2e4c721c70248d55d2958fcfcb59).
  Sync reads back the full assignment and reports an unconfirmed change or
  clear. Thanks to xet7.

- [Verify estimates written by Jira Sync](https://github.com/wekan/wekan/commit/ed511ad81f0b27e0fefa6e5ab668f10f2719d693).
  Sync reads back mapped numeric, original time and remaining time estimates
  and reports changes Jira did not confirm. Thanks to xet7.

- [Verify assignee and reporter write-back in Jira Sync](https://github.com/wekan/wekan/commit/b17d7c9fe6fe6bc8ed0f83c96e338a43a75d287a).
  Sync checks the saved Jira identities and reports each unconfirmed change
  or clear. Thanks to xet7.

- [Confirm Jira description and Environment writes independently](https://github.com/wekan/wekan/commit/92c623d799847ebc46e3a1e3dc6ff40a20dee34d).
  Sync checks the saved rich text and reports edits Jira did not confirm.
  Thanks to xet7.

- [Confirm Jira Start date and due date writes independently](https://github.com/wekan/wekan/commit/df6a33484e5a3dfeb37e039fa6dd099bc406d8c1).
  Sync reads back both dates and reports edits the destination did not confirm,
  including clears. Thanks to xet7.

- [Confirm Jira issue type changes before workflow transitions](https://github.com/wekan/wekan/commit/136077395303a6ba65ca97514db9aca153b3c3b6).
  Sync verifies the new type on the same issue and project before sending a
  status edit from the same run. If Jira has already moved the issue to the
  requested status, [Sync confirms it without posting a second transition](https://github.com/wekan/wekan/commit/864eef35eedad1a5d1b1d3f3bdb61c15cc1bcd62).
  Thanks to xet7.

- [Set Jira resolution through supported export transitions](https://github.com/wekan/wekan/commit/4d13d12a8c27257023bb3f963e20e2444c8c7ec1).
  When the create form leaves out Resolution, export can set it on the workflow
  transition and verify the saved value.
  [Sync can send local status and resolution edits together](https://github.com/wekan/wekan/commit/0baaf75d6433dcc4ca0ff57244e62e648de94237).
  [Sync verifies when a reopening workflow clears the resolution](https://github.com/wekan/wekan/commit/05b87a92ca08a5beb9534ee6fbd8345a53bec472).
  [Standalone resolution corrections also require confirmation from Jira](https://github.com/wekan/wekan/commit/127835d74f745a4ad632ae47379aff6084a998cf).
  Thanks to xet7.

- [Sync Jira source history at card and swimlane scope](https://github.com/wekan/wekan/commit/f4473ca89a2b5869411a5d378111586dd62c5555).
  Card and swimlane Sync preview and apply complete changelogs for the
  selected cards. Thanks to xet7.

- [Export selected card comments to Jira Cloud and Data Center](https://github.com/wekan/wekan/commit/61c693f30fe53d099cb1996f7b679ef26fbd8aa6).
  API export posts selected comments on new issues in software and business
  projects and reports skipped or unconfirmed posts. Thanks to xet7.

- [Round-trip forced Jira Data Center line breaks](https://github.com/wekan/wekan/commit/4f352400145338fee44b5001cbd51935e9497016).
  Import and write-back preserve breaks at paragraph edges, repeated breaks,
  and breaks inside lists and table cells. Thanks to xet7.

- [Preserve Jira Data Center HTML line breaks during export](https://github.com/wekan/wekan/commit/75f16e5a2f9ecfcb8265ae6277a0e6eb852b3df8).
  API export retains explicit line breaks in descriptions and environment
  fields when converting them to Jira wiki markup. Thanks to xet7.

- [Preserve Jira Cloud media inside list items](https://github.com/wekan/wekan/commit/b8439eaae3e4d3b0433bf20d59ab79ca363b40ac).
  Numbered media references stay in their list items, including nested
  lists and lists in tables, during Description List Sync. Thanks to xet7.

- [Preserve Jira Data Center inline colors during export](https://github.com/wekan/wekan/commit/6e7f602428e6e371454e7f3da96c38cd7cee3c90).
  API export retains supported named colors and short hexadecimal colors
  when rebuilding Jira wiki markup. Thanks to xet7.

- [Preserve Jira Data Center anchors during API export](https://github.com/wekan/wekan/commit/2376e19296011f8fe1d665059c22920f6c68033d).
  Named anchor targets, including Unicode names, survive description
  sanitization so links within the issue still work. Thanks to xet7.

- [Preserve Jira Data Center rich macros during export](https://github.com/wekan/wekan/commit/fb7d4b49730d24bd26bd8dbc4a2786ba40994eb5).
  API export retains adjacent paragraph quotes, compact panels and
  multiline color sections through sanitization. Thanks to xet7.

- [Preserve Jira Markdown links during API export sanitization](https://github.com/wekan/wekan/commit/da8ec25d5cb99e7bd4ddec4b25c4201ae06ea485).
  Jira Cloud and Data Center exports keep links with angle-bracketed
  destinations alongside rich formatting. Thanks to xet7.

- [Preserve Jira blockquotes through API export sanitization](https://github.com/wekan/wekan/commit/af37cada0f0b375fe6266af5727127bf1e7f9e6f).
  Rich descriptions keep their quote structure when exported to Jira Cloud
  or Data Center. Thanks to xet7.

- [Preserve Jira Cloud code block unique IDs](https://github.com/wekan/wekan/commit/27923cf36650913e08cd94d4dc4d12838682a7d5).
  Code blocks retain their optional unique ID alongside the local ID
  through import, API export and Description List Sync. Thanks to xet7.

- [Preserve Jira Cloud code endings without a local ID](https://github.com/wekan/wekan/commit/bda098ce42495fefafc7255ccdf6421e7b3c2d82).
  Imported code blocks preserve whether the final line ended with a
  newline through export and Description List Sync. Thanks to xet7.
  [Regression coverage](https://github.com/wekan/wekan/commit/2e0beb5d360fb5870fb673224d5e88c0a048e523)
  checks the Jira API payload and syntax highlighting in the browser.

- [Preserve Jira Cloud media inside table panels and quotes](https://github.com/wekan/wekan/commit/87bb2323f6797b2e66a1cc44666d85767178002b).
  Import shows numbered references in these containers, and Description
  List Sync keeps the original media on the same Jira issue. Thanks to xet7.

- [Preserve Jira Cloud media inside table disclosures](https://github.com/wekan/wekan/commit/96c1c2b0f15c56e50494a87fe8af01b3a9aeae1d).
  Imported table disclosures show numbered media references. Description
  List Sync keeps the original media when writing back to the same Jira
  issue. Thanks to xet7.

- [Preserve Jira Cloud media inside panels](https://github.com/wekan/wekan/commit/d93c2809bf16ce533a38d44e349a886c13c35e54).
  Import shows numbered references in panels. Description List Sync keeps
  the original media when writing back to the same issue. Thanks to xet7.

- [Protect Jira Cloud status badge IDs during write-back](https://github.com/wekan/wekan/commit/d21f1bb8b4f9bc72156ce3e8b5fe4024e96b6945).
  Description List Sync keeps the original badge ID when its label is
  edited and refuses an edit that drops or replaces the ID. Thanks to xet7.

- [Preserve Jira Cloud table row IDs](https://github.com/wekan/wekan/commit/e588a3cfec16047aa851f561a432e721191740bf).
  Import, API export and Description List Sync preserve row IDs even when
  a merged cell covers the start of the row. Thanks to xet7.

- [Preserve Jira Cloud media inside table cells](https://github.com/wekan/wekan/commit/a95f8e2b33d4daf41a19ebbd4a2fb07d2005f4ac).
  Import shows numbered references in table cells. Description List Sync
  preserves the original media when writing back to the same Jira issue.
  Thanks to xet7.

- [Preserve Jira Cloud media inside blockquotes](https://github.com/wekan/wekan/commit/cad8ae7a964de7558996ad0ba68f75051b2be11b).
  Import shows numbered references in quotes. Description List Sync
  preserves the original media when writing back to the same Jira issue.
  Thanks to xet7.

- [Preserve literal entities in Jira link destinations](https://github.com/wekan/wekan/commit/b8ee8b66ed37f4362989deaead930a06343ba3c4).
  Keep entity-like URL text intact when converting Jira Cloud links and
  Jira Data Center links and images to Markdown. Thanks to xet7.

- [Preserve Jira Cloud hard break text attributes](https://github.com/wekan/wekan/commit/7f0c910951cbac81997094d5c8a6f0c2861f2da1).
  Import, API export and Description List Sync retain the optional
  newline value, including in table cells. Thanks to xet7.

- [Preserve Jira Cloud list and list item IDs](https://github.com/wekan/wekan/commit/5581ae2ed8592590fdff9432de8e536ed4bcc065).
  Import, API export and Description List Sync keep optional local IDs
  in bulleted and numbered lists, including nested lists and lists in
  tables. Thanks to xet7.

- [Preserve Jira Cloud paragraph and heading IDs](https://github.com/wekan/wekan/commit/e6775a7b5db9aaf6dbcf45e314c49d2042f9d380).
  Import, API export and Description List Sync retain local IDs in
  paragraphs and headings, including those inside tables. Thanks to xet7.

- [Preserve Jira Cloud mention and emoji local IDs](https://github.com/wekan/wekan/commit/4ecac1881798b047f3c1b402d1aee50e81327136).
  Import, API export and Description List Sync retain local IDs and
  preserve empty mention access levels. Thanks to xet7.

- [Preserve Jira Cloud inline date IDs](https://github.com/wekan/wekan/commit/17495565d8845cdd93f5b64a94520840c9e1af43).
  Import, API export and Description List Sync retain the optional local
  ID alongside the exact timestamp. Thanks to xet7.

- [Preserve Jira Cloud horizontal rule IDs](https://github.com/wekan/wekan/commit/db68b5c7c98a6f12435685103df9b94e3fd8367e).
  Import, API export and Description List Sync retain rule IDs and
  preserve rules inside table cells. Thanks to xet7.

- [Preserve Jira source workflow status categories](https://github.com/wekan/wekan/commit/2cda07bfd73642cd617013bef8a99ffe270d62a9).
  Import, JSON export and List Sync preserve the read-only Jira category
  independently of the workflow status name and WeKan list. Thanks to xet7.

- [Preserve Jira Cloud code block local IDs](https://github.com/wekan/wekan/commit/a81413c02d1cbaaebe79d38f9daafbe41624f47b).
  Import, API export and Description List Sync preserve code block IDs
  and keep code inside tables readable. Thanks to xet7.

- [Preserve inline Jira Cloud Smart Links through export and Sync](https://github.com/wekan/wekan/commit/5d106018351245860178c6a6947c9746164989b2).
  Inline cards retain their local IDs and remain distinct from ordinary links
  to the same URL. Thanks to xet7.
  [Smart Link regression coverage](https://github.com/wekan/wekan/commit/e3b96c0247ce416bdda699048762fdbdda530ed0)
  checks browser import and the Jira API export payload.

- [Preserve standalone Jira Cloud Smart Links](https://github.com/wekan/wekan/commit/31b98e662542546b7771831f48259900466122f5).
  Import renders URL-based cards as clickable links. API export and
  Description List Sync restore the card and its local ID. Thanks to xet7.

- [Preserve Jira watcher counts in import, export and List Sync](https://github.com/wekan/wekan/commit/20e1f4fa8f2989c2db1b71c013f862bceb1d870e).
  Sync mirrors the count into a board-visible number field, including zero.
  An omitted count keeps the previous value. Thanks to xet7.

- [Preserve Jira issue creation and update timestamps](https://github.com/wekan/wekan/commit/f7c6ec922aac89a4f87877395fca0661af8a1947).
  Jira import, JSON export and List Sync preserve the source timestamps with
  their original offsets. Thanks to xet7.

- [Preserve Jira workflow status separately from WeKan lists](https://github.com/wekan/wekan/commit/fd3bf54374c12d1f9ca04d4e5a8d94fa3f9760c2).
  Jira import, JSON export and List Sync preserve the source status name
  independently of the card's WeKan list. Thanks to xet7.

- [Write Jira source status edits through workflow transitions](https://github.com/wekan/wekan/commit/0027b37dc2340c83cfbc23a32eb2c488ce92ee8d).
  Opt-in write-back uses a single available transition that needs no
  additional required fields. Thanks to xet7.

- [Apply Jira workflow status during API export](https://github.com/wekan/wekan/commit/e8f29b59df63759c7feb7475d6cc9dac51e118a0).
  Export with Custom Fields selected applies the card's Jira source status
  after creating the issue. If Jira cannot confirm a transition, the issue
  remains in the results and the status is reported as skipped. Thanks to xet7.

This release adds the following Plane integration:

- [Import and sync Plane API v2 projects](https://github.com/wekan/wekan/commit/9ad07fe1b035fe3390481b9846b8417b5f5a2f96).
  Choose a project with an API key and a workspace URL. Import uses Plane
  states as lists, and List Sync uses stable work item UUIDs to mirror
  titles, descriptions, dates, completion, labels and parent links.
  Thanks to xet7.

- [Sync Plane assignees to verified board members](https://github.com/wekan/wekan/commit/3c54d080e24323f7a19652054cf5c974c0fa9594).
  The Members option matches visible assignee emails to verified WeKan
  board-member emails. Missing emails preserve existing assignments.
  A confirmed unassignment removes only the assignments added by Sync.
  Thanks to xet7.

- [Support Plane Community Edition API v1](https://github.com/wekan/wekan/commit/24e0ed6bdb03654c75c32c1c5da53917968999ab).
  WeKan falls back to v1 when the v2 project API is missing and keeps the
  same work item UUIDs. Verified import and List Sync against Plane
  Community Edition 1.5.1, including parent links, labels, and verified
  assignees. Thanks to xet7.

This release adds the following Vikunja import and Sync feature:

<details>
<summary><a href="https://github.com/wekan/wekan/commit/37fd2eb332b1981a8fd3a24937dc6a9fd079c6a2">Import and sync Vikunja projects through the API</a>. Thanks to xet7.</summary>

Choose a project using the instance URL and an API token. WeKan reads
all task pages from an unfiltered project view, including completed
tasks. List, card and swimlane Sync can follow task titles, descriptions,
start dates, due dates and completion by task ID.

[Sync Vikunja labels and task relations](https://github.com/wekan/wekan/commit/3e0fa5016978f226a53c45de0887e0521b695be1).
Sync also mirrors labels, parent links and dependencies. Confirmed
removals clear only labels and links created by Sync.

[Import and mirror Vikunja task comments](https://github.com/wekan/wekan/commit/c66b0367ef1b3f74d1e1573155a5a0293512eef8).
Import reads the task's comment pages, and Sync follows edits and
deletions by comment ID. Existing copies stay in place when the API
denies access.

[Write Vikunja titles and schedule dates back through API v2](https://github.com/wekan/wekan/commit/48da5287f6b3803e700ae4622bef7d5ff1091bfd).
Opt-in write-back sends title, start date and due date changes, including
date clears. The patch checks the source project and previous field
values before replacing them.

[Write Vikunja completion changes back for non-repeating tasks](https://github.com/wekan/wekan/commit/4b47c073886e7afd04ec3d14e6e76448da4c9504).
Opt-in write-back can complete or reopen a task once its repeat settings
confirm it is non-repeating. Sync reports skipped completion edits
and still sends other eligible changes.

[Write Vikunja task descriptions back through API v2](https://github.com/wekan/wekan/commit/8049daf040ae452292a303120380a6ccc8e4c67d).
Description edits and clears retain checklist headings, item text and
checked states. Checklist formatting is converted to plain text.

Verified the import and Sync API clients against Vikunja 2.8.0 with a
scoped API token, a filtered default List view and an unfiltered Table view.
The live API accepted title changes, description and date clears, and
completion and reopening of non-repeating tasks. Chromium and WebKit
cover the linked-card write-back flow with a fixture server.

</details>

This release adds the following OpenProject List Sync improvement:

<details>
<summary><a href="https://github.com/wekan/wekan/commit/be52295428cafcc366284c3150705bdff81f224a">Sync OpenProject work package watchers into WeKan</a>. Thanks to xet7.</summary>

Select Watching in List Sync settings to match OpenProject watchers by
verified email to active board members with full card visibility. Sync
keeps local subscriptions and removes a subscription it added only when
the source confirms the watcher is gone.

[Include watcher changes in list and card Sync previews](https://github.com/wekan/wekan/commit/78ae5a7ab2d16deed53dd3f32307862130618688).
The preview identifies cards whose subscriptions would change without
displaying watcher identities.

[Sync OpenProject people custom fields by resource ID](https://github.com/wekan/wekan/commit/62e3545c98b6b8b9930b24c34dbc242ff4db888e).
With custom-field Sync enabled, existing imported dropdowns follow user,
group and placeholder selections by ID. An explicit clear removes the
selection, and an unavailable field value preserves it.

</details>

This release adds the following OpenProject integration improvements:

- [Preserve the original OpenProject work package path](https://github.com/wekan/wekan/commit/85a1a89f8a5e7642c317e3f276c2b5fe7a3f68a7).
  JSON import, export and Sync preserve the source path, even when export
  assigns a new ID to the work package. Thanks to xet7.

- [Preserve OpenProject custom action references](https://github.com/wekan/wekan/commit/5af404524df54e68cfc4b982a3512e9c61c5a71c).
  JSON import and export preserve action paths and titles. Sync can display
  the references in a card text field. Thanks to xet7.

- [Continue OpenProject Sync after an unconfirmed update](https://github.com/wekan/wekan/commit/c537bcd590878dedeab9fc04d7ed7149111ea161).
  Sync reports which work package failed to confirm the saved values and
  continues sending independent updates. Thanks to xet7.

- [Continue OpenProject Sync after an individual update is rejected](https://github.com/wekan/wekan/commit/0a5493aab396516007f73138b1e77717dceef144).
  A work package conflict or validation error is reported while independent
  card updates continue. The rejected edit stays in WeKan. Thanks to xet7.

- [Sync status separately for read-only OpenProject work packages](https://github.com/wekan/wekan/commit/7a8bf7e19cebc8c8810c236fa5ae142b36ac670a).
  Sync sends permitted status transitions and preserves other edits in
  WeKan when the work package is read-only. Thanks to xet7.

- [Honor OpenProject scheduling date restrictions in Sync](https://github.com/wekan/wekan/commit/139a21b7ef67cb4ed91a3d834c8ce14f7aa671ce).
  Sync preserves read-only and required start, due, and milestone dates
  when sending other card edits. Thanks to xet7.

- [Compare OpenProject time entries at logged duration precision](https://github.com/wekan/wekan/commit/5630b7ce7e377077cbbe9aa9543e18caf8fedd10).
  List Sync detects one-second changes to logged durations when confirming
  writes or checking an entry before editing or deleting it. Thanks to xet7.

- [Import and sync OpenProject work package revision records](https://github.com/wekan/wekan/commit/7b63e0c5c5851e61a50b0176c943e0ffb5e22466).
  [Revision references](https://github.com/wekan/wekan/commit/eb5ade64298465a6d853f7e643cd9ee1efe4bf43) preserve the source author, project, revision and repository paths.
  A [Chromium regression](https://github.com/wekan/wekan/commit/e285196ccde7d97d9abf5e193227780baed5c824) verifies those references in List Sync and JSON export. The same test also passed in WebKit and Docker Firefox.
  WeKan can collect visible revision IDs, timestamps, author names and
  plain commit messages. JSON export preserves those records and
  anonymized exports exclude them. The [browser regression](https://github.com/wekan/wekan/commit/575bf34353f02fcec1b00b6d415e559dec76b6bd)
  verifies Sync, JSON export, and an explicit empty source collection in
  Chromium, WebKit and Docker Firefox. An [anonymization regression](https://github.com/wekan/wekan/commit/deed3abf4775b291598c0b6d4ba47f3aa84179e6)
  verifies the records are removed from the custom field and Sync baseline.
  When the revisions endpoint is unavailable, [List Sync preserves the saved revisions](https://github.com/wekan/wekan/commit/6230723515b31d7183329dfa79ac5b824b303c28)
  and continues syncing other fields, as verified in [Chromium](https://github.com/wekan/wekan/commit/f44cf15f22e88d377965f84d97e55bf062243d04).
  Thanks to xet7.

- [Preserve OpenProject work package revisions references](https://github.com/wekan/wekan/commit/59cf2d5d72d64507c23303c5829ff58d72fd35a1).
  JSON import, JSON export and List Sync preserve the read-only source
  revisions path as a board-visible text field. The [browser regression](https://github.com/wekan/wekan/commit/9cd365dc02a041a2cd600d2a5189c4d9de8a3c57)
  passed in Chromium, WebKit and Docker Firefox. It verifies the path
  persists when a later Sync omits it and appears in the exported work
  package. Thanks to xet7.

- [Preserve cleared OpenProject effort fields in API export](https://github.com/wekan/wekan/commit/6afc2e5a2cf33e3f334bd92e16fcddfb5f32f390).
  WeKan sends explicit clears for estimated time, remaining time and progress
  when the destination's create form marks the field optional and writable.
  Thanks to xet7.

- [Reject inconsistent OpenProject List Sync pages before applying changes](https://github.com/wekan/wekan/commit/adb61cc80267c920acfc4e77f4779aea31dfb4fb).
  A repeated or invalid work package ID, or an unexpected page offset,
  stops Sync before it can apply an incomplete result.
  [Check reported page offsets and row counts in API import and List Sync](https://github.com/wekan/wekan/commit/8e1c15f3d8ce23a6ea924781179fcce385536108).
  Thanks to xet7.

- [Export cleared OpenProject numeric custom fields](https://github.com/wekan/wekan/commit/0d1a51f55ce5d81cf55ca367ff456ccd577079b2).
  Optional Integer and Float fields keep explicit clears when the destination's
  create form confirms the empty value.
  [Preserve those clears and their field types in JSON round trips](https://github.com/wekan/wekan/commit/64234d5efdbf010035e694315b09893d374a73f6).
  [Verify both types and their empty values through the running board API](https://github.com/wekan/wekan/commit/7857fa5744b1f8b188bd5a989f567b827388df99).
  All ten OpenProject round-trip tests also passed in the Firefox container.
  [Retain explicit numeric clears in List Sync](https://github.com/wekan/wekan/commit/eaebe70bfc0df19dae2075e9bd280f06785d5ff6).
  If a later fetch omits the field, its stored empty value is preserved.
  Docker Firefox verified dropdown and scalar updates and explicit clears
  against the source server.
  [Honor the recorded Integer or Float type in List Sync](https://github.com/wekan/wekan/commit/2b9ca5f4acb29e55b2fc21db964b3ce36d691e04).
  A type mismatch leaves the stored value intact.
  [Match API export fields by name and recorded numeric type](https://github.com/wekan/wekan/commit/90a54e1c74853af9ec14ea6a244c1aa7b7695996).
  This distinguishes same-named Integer and Float fields on the destination.
  [Export explicit clears of optional Boolean and String fields](https://github.com/wekan/wekan/commit/5c9bcb9403aa4d16f6ca7072c8be164cf0f38174)
  when the destination's create form confirms the empty value.
  [Preserve cleared Boolean and String values in JSON round trips](https://github.com/wekan/wekan/commit/5bd481ec0ed41e9e317ec12a2dde53a55cf34aaf).
  False and empty strings retain their original values.
  [Retain those clears in List Sync](https://github.com/wekan/wekan/commit/bd46eaec00be1c5380558f0192aa1a8ab0777380)
  when OpenProject sends an explicit empty value.
  [Verify Boolean and String clears through the board JSON API](https://github.com/wekan/wekan/commit/8a28a918a0cabd1ee350c56804bdab4e4ec8c420).
  The JSON round trip and List Sync regression passed in Chromium and WebKit
  against the WeKan source server.
  [Export explicit clears of optional dates, links and formatted text](https://github.com/wekan/wekan/commit/bbfe6d502635afad519970bbc1683dcd0d36ac4f)
  when the destination confirms the empty value.
  [Preserve those clears and their types in JSON round trips](https://github.com/wekan/wekan/commit/96ae467d732f1269178eb670daf0b7220eac840d).
  The board API regression passed in Chromium and WebKit.
  [Retain those clears in List Sync](https://github.com/wekan/wekan/commit/64b15d7910e4210cad8153689a67cb071a2c9912).
  An omitted field preserves its stored value. The Sync regression also passed
  in Chromium and WebKit.
  Thanks to xet7.

- [Keep cleared OpenProject effort fields in JSON round trips](https://github.com/wekan/wekan/commit/c49f74d8efda60755fe5c666b01e39896e37b6fe).
  JSON import and export preserve explicit clears of estimated time, remaining
  time and progress as numeric fields with no value.
  [Verify the round trip through the running board API](https://github.com/wekan/wekan/commit/c1b33e651e2b054ab78d3e3913a780913ed9e1e0).
  All ten OpenProject round-trip tests passed in Chromium. Thanks to xet7.

- [Check the exact duration OpenProject returns after an effort update](https://github.com/wekan/wekan/commit/4bd7ee2fd93d7861c65676bbcb6565a570af9576).
  List Sync reports a changed estimate even when rounding the response to
  whole seconds would hide the difference. Thanks to xet7.

- [Honor OpenProject effort field restrictions in Sync](https://github.com/wekan/wekan/commit/c41a0daecfd76363db3987f62022837906cfebc2).
  Sync reports read-only work, remaining work, and story points, and
  preserves required values when other card edits can be sent. Thanks to xet7.

- [Preserve OpenProject list and version catalogs in board JSON](https://github.com/wekan/wekan/commit/978ca1cbdb498a2268d40ff70d80dc7ca54d974e).
  Known choices are available after import even when no card selected them.
  [Card, list, and swimlane exports include catalogs for fields on the exported cards](https://github.com/wekan/wekan/commit/13ea06d23dcc319f96872ddcb1e808c055b3796f).
  [Scoped import restores or merges list and version catalogs](https://github.com/wekan/wekan/commit/8706bb53e25b4cb368447a2f4c92b5593b089a46).
  Thanks to xet7.

- [Preserve explicitly empty OpenProject multi-choice fields in API export](https://github.com/wekan/wekan/commit/7078596bcf13a6bedb2b8fbd47c5a24f22513192).
  An empty selection carries across when the destination confirms the same
  optional list, version, or hierarchy field type.
  [JSON import and export preserve empty selections and their field types](https://github.com/wekan/wekan/commit/d757e3b7625017550ac0add00402046ded9253f6).
  [Sync keeps explicit empty selections when the source reports a clear](https://github.com/wekan/wekan/commit/bd6ed44f6a4d7ce020a47e34674ac63275c96aa2).
  [Sync can add the first confirmed choices to an imported empty field](https://github.com/wekan/wekan/commit/1c792dc9b99685589ca25d1b4a36c091e6291568).
  [Single-choice clears also survive import, export, and Sync](https://github.com/wekan/wekan/commit/b39d776f679232544518f97ad91253c24ead5409).
  [API export carries confirmed clears for optional people fields when People is selected](https://github.com/wekan/wekan/commit/49aa8cfc9e3d72e464705db38b722cc32bc36046).
  [The export reports incomplete assignments in custom people fields](https://github.com/wekan/wekan/commit/ba5087e88a7507974ae36ca5f2442a8fa893f486).
  Thanks to xet7.

- [Preserve cleared OpenProject budget and category links in JSON](https://github.com/wekan/wekan/commit/9f77b1326f5afd3ed9274137a46ab8779bc805ce).
  JSON export keeps explicit clears from synced cards. Older category labels
  no longer override a mapped single category.
  [API export carries those clears to writable, optional fields](https://github.com/wekan/wekan/commit/693ec59b1ed4c4377ce51d7d6380bf81a880cde3).
  The export [reports clears the destination does not confirm](https://github.com/wekan/wekan/commit/9adf82085b7f3ae4f65fdc757d44a32a1616e6f5).
  It also [checks that assigned budgets, categories, and phases match the response](https://github.com/wekan/wekan/commit/6c25207720b5bf6103f5df9db452c577e49a5702).
  Thanks to xet7.

- [Apply People export settings to OpenProject source identities](https://github.com/wekan/wekan/commit/27ba695da0c516b66cba87f81fff5b741e9305f8).
  Exports omit original author, assignee, and responsible-party references
  when People is excluded or user anonymization is enabled. Thanks to xet7.

- [Preserve OpenProject source schema references](https://github.com/wekan/wekan/commit/a6cbcf20aa199ee76438176481ded9ef6eecceb5).
  Import and Sync store the work package's schema reference. JSON export
  preserves it alongside the generated custom-field definitions.
  [Sync keeps the saved reference when the source link is unavailable](https://github.com/wekan/wekan/commit/43899b0e4e325fe5a71a68174999bbe9767cd3cd).
  The Sync report [flags invalid references](https://github.com/wekan/wekan/commit/f912755995).
  Thanks to xet7.

- [Export OpenProject story points as native estimates](https://github.com/wekan/wekan/commit/d37f3f23389d2f7538bad126cbaa96ca51d8ff7f).
  JSON export writes whole-number story points, including zero, to the work
  package's estimate field. Thanks to xet7.

- [Preserve Jira project issue types on imported boards](https://github.com/wekan/wekan/commit/785716f70ebc732982fae72294f608e75db098be).
  The board sidebar lists the project catalog, including types with no issues.
  Jira and WeKan board JSON keep type IDs, descriptions, subtask flags and
  hierarchy levels. The browser regression passed in Chromium and WebKit.
  Thanks to xet7.

- [Preserve Jira project metadata when detail responses are sparse](https://github.com/wekan/wekan/commit/2d7c01b5b73087cd92c8d19a0591474229d1c6fc).
  API import fills missing details from matching issue records and honors an
  explicit category clear. Thanks to xet7.

- [Reject inconsistent Jira issue creation metadata pages](https://github.com/wekan/wekan/commit/cfceed7e2fdb2dc0c42d6715f2d2de00b6332b7d).
  API export checks issue-type and field metadata for changing totals or
  premature final pages before using the results.
  [Read every create-field page and reject repeated field IDs](https://github.com/wekan/wekan/commit/07d683b918090fe6951d5c78c709cd180eb11b0b).
  Thanks to xet7.

- [Reject duplicate or missing Jira issue keys during List Sync](https://github.com/wekan/wekan/commit/458b2d41baa8c2a180cd316521339441cd13044a).
  Jira Cloud and Data Center Sync stop when a page repeats an issue key
  or omits it, before applying the search result.
  [Reject repeated issue IDs even when the keys differ](https://github.com/wekan/wekan/commit/1b7f9bb52b8a0c97a5e3bf1c0eff8a8502e3c79e)
  in both API import and List Sync. Thanks to xet7.

- [Prefer observed Jira status for unchanged issues in sprint snapshots](https://github.com/wekan/wekan/commit/ca5b88a5191c9ccc0671ae14a720ea90e7f7db56).
  If Jira timestamps establish that an issue was unchanged at the boundary,
  its status takes precedence over conflicting catalog evidence. An explicit
  unresolved value also takes precedence over an old resolution date when
  status evidence is absent.
  [Use the same timestamp evidence when a Jira file omits changelogs](https://github.com/wekan/wekan/commit/b47ec1490c224a95946f942b94a6c3c4a3fa6337).
  An issue updated after a boundary is excluded from that reconstructed
  snapshot when the file lacks the history needed to place it.
  [Apply the same rule to incomplete changelog pages in Jira files](https://github.com/wekan/wekan/commit/2b5ee8f1fc0c1a3b6e143412971b22bcdb7acaa6).
  [Report incomplete changelogs, including repeated history IDs](https://github.com/wekan/wekan/commit/4b1bc6d0a3fba6e7fa586141692b08b90f793e4e),
  so the import report explains why a reconstructed snapshot omits issues.
  Thanks to xet7.

- [Skip daily Scrum observations before an imported sprint starts](https://github.com/wekan/wekan/commit/502d5af8b543f7da9dcbce6963a68ed7ed583ec3).
  A future start is skipped until that time arrives. Invalid timestamps
  still produce an error.
  [Keep shared snapshot rows when captures occur in the same millisecond](https://github.com/wekan/wekan/commit/348146c3900e4d310a90ce490e8b13d0fe60f04b).
  A retry only cleans up rows that the winning observation does not reference.
  Thanks to xet7.

- [Preserve Jira sprint snapshot lists absent from current issues](https://github.com/wekan/wekan/commit/22c46105f5444713caf6a9d3fe64b504b0c3ea3f).
  When the status catalog identifies a list used only by sprint history,
  the importer creates it as an archived list.
  [Use the recorded changelog name when the status ID cannot be resolved](https://github.com/wekan/wekan/commit/3b743ccf42760be2833e19ad97830fc458bd535a).
  [Verify archived lists and their snapshot links survive Jira JSON export and reimport](https://github.com/wekan/wekan/commit/7be021a7efb490242ea2771a4039e1b92e7314fc).
  All 16 Jira Scrum import tests passed in both Chromium and WebKit.
  Thanks to xet7.

- [Use historical Jira issue types to interpret sprint statuses](https://github.com/wekan/wekan/commit/423ea3bec457da2df2610c5dc052f9bb34f9e9a6).
  When workflow records disagree, the type at the sprint boundary can
  establish whether an issue was done and
  [which existing list belongs in the snapshot](https://github.com/wekan/wekan/commit/406255411e4b610f05b64c6a65decdfbf2db86e1).
  Thanks to xet7.

- [Preserve Jira project statuses used in sprint history](https://github.com/wekan/wekan/commit/9b0f012ada52b12f2a8c649c924dd7cf0b7d4621).
  Whole-board Scrum exports retain the source status IDs, names, and
  categories used to reconstruct sprint history.
  [Scrum imports fetch the catalog for empty Jira projects too](https://github.com/wekan/wekan/commit/c6ea42a093bdc1bc10cd84830c67de86482e81a0).
  [Retain status associations with issue types](https://github.com/wekan/wekan/commit/b00163dba2187d6e781e6873c699c10c2a58012a)
  when several issue types share a status.
  [Resolve issue types recorded only by name](https://github.com/wekan/wekan/commit/cb3db15bc51ce02812d7148cd97d183c9d296350)
  when the project catalogs identify a unique type.
  [Verify the archived-list round trip with a name-only changelog entry](https://github.com/wekan/wekan/commit/36d62ce18a976deceae8b935960dbe173dd3375c).
  All 16 Jira Scrum import tests passed against the WeKan source server in
  Chromium, WebKit and the Firefox container. Thanks to xet7.

- [Preserve Jira project homepage and default assignment mode](https://github.com/wekan/wekan/commit/3127a3b4e5cdc0ebfe7544f9c482b8a2ab6f5446).
  Both settings survive Jira and native WeKan JSON round trips as
  source metadata. Thanks to xet7.

- [Preserve Jira project name and management settings](https://github.com/wekan/wekan/commit/adaf5f0633b1911c05f80168870644b8252c95e1).
  The source name, project style, and simplified flag survive Jira and
  native WeKan JSON round trips. Thanks to xet7.

- [Preserve Jira project identity on imported boards](https://github.com/wekan/wekan/commit/d6c9f61a95a8fe47ca6e2d70f9f3b8575615486a).
  The source project ID, key, and type survive Jira and native WeKan JSON
  round trips. The board sidebar shows the Jira key.
  [Keep identity when project details are unavailable](https://github.com/wekan/wekan/commit/fc82eef6c3d7f964bb940dcd4895f4a83ddffe39)
  by using the matching project data in Jira search results. Thanks to xet7.

- [Respect Jira relationship and attachment import selections](https://github.com/wekan/wekan/commit/4134509a9665548ba5434698bbf385d4f527c139).
  Board imports honor the choices for attachments, checklists,
  subtask parents, and dependencies. Thanks to xet7.

- [Respect Jira dates, people and labels import selections](https://github.com/wekan/wekan/commit/86aa8024f124aef727e04450986c1e0ff6cb2276).
  Selective board imports apply the corresponding choices to issue dates,
  time entries, people, and labels. Thanks to xet7.

- [Respect Jira description and comment import selections](https://github.com/wekan/wekan/commit/b0c58c64af64490134736d9c33399ec9a8240888).
  Board imports include issue descriptions and remote links under Description,
  and issue comments and history under Comments. Thanks to xet7.

- [Respect Custom Fields selection in Jira board imports](https://github.com/wekan/wekan/commit/8633b3108d794717f1f659d909a4fb0d8cdeed5c).
  Selective board imports create Jira custom fields and time-tracking
  estimate fields only when Custom Fields is selected.
  [Scrum-only imports preserve mapped sprint estimates](https://github.com/wekan/wekan/commit/e06d81242e7c800ac4f38f3c9c21d6f55361297f).
  All 16 Jira Scrum import tests passed in both Chromium and WebKit.
  Thanks to xet7.

- [Verify legacy OpenProject category round trips](https://github.com/wekan/wekan/commit/2dc6b2fb7b92b6546638e3b89a88e35ad2c62a46).
  The browser test checks that the legacy category returns as both a card
  field and a label after reimport. All nine OpenProject round-trip cases
  passed in WebKit. Thanks to xet7.

- [Separate OpenProject label and custom field import selections](https://github.com/wekan/wekan/commit/8b64dd4e8ca5778ea60cf3054aae44be654bcea1).
  Labels include the source tags and work-package type. Custom Fields
  controls the separate source metadata stored on the card. Thanks to xet7.

- [Respect OpenProject description and subtask imports](https://github.com/wekan/wekan/commit/786c89d4f67e5882cd7ada70e0a262a26180bb88).
  Selective imports honor Description for work-package text and Subtasks
  for parent-card links. Custom Fields can retain the original parent ID
  independently. Thanks to xet7.

- [Respect Custom Fields selection for OpenProject budgets and phase definitions](https://github.com/wekan/wekan/commit/fe292e7e27b45ec35ec1cc75d1ccd7ef00cdb97a).
  Selective imports include budget and phase definition names only when
  Custom Fields is selected. Thanks to xet7.

- [Respect Custom Fields selection for OpenProject backlog positions](https://github.com/wekan/wekan/commit/bc27c966c75903a5fefd097ff2eca61a1ceb8bf1).
  Selective imports store the original backlog position only when
  Custom Fields is selected. Thanks to xet7.

- [Respect Custom Fields selection for OpenProject source identifiers](https://github.com/wekan/wekan/commit/4e8f092ade46b2eaa9e7e5ab11858f64ef5ef1c2).
  Selective imports include the work package display ID and origin metadata
  only when Custom Fields is selected. Thanks to xet7.

- [Persist OpenProject source work package paths in List Sync](https://github.com/wekan/wekan/commit/071c2705af4cb3bc09c20c1956a1c581f12dbaae).
  The card retains the source path and its Sync mapping between runs.
  Verified on a fresh Chromium bundle. Thanks to xet7.

- [Preserve OpenProject custom action resource links](https://github.com/wekan/wekan/commit/f1231df1a7aeab5cefa26e865bcd607ed903aa3a).
  Import, List Sync, and JSON export carry the action references returned
  by current OpenProject APIs. Thanks to xet7.

- [Preserve cleared OpenProject parent identifiers in JSON export](https://github.com/wekan/wekan/commit/798a9bd2958222a5137f081f8ad6811e59c113c4).
  When List Sync clears a source parent identifier, JSON export records the
  clear. Verified on a fresh Chromium bundle. Thanks to xet7.

- [Preserve OpenProject direct parent display IDs](https://github.com/wekan/wekan/commit/ed42aeedff3b91567a92c9bb801848e6c9ead990).
  Import and List Sync keep the original parent identifier in a card custom
  field. JSON export preserves it when local cards are renumbered.
  The December 9 List Sync browser regression passed in Chromium and WebKit.
  It also checks ancestor and child display IDs, Markdown paths, and custom
  action references on the same board. Thanks to xet7.

- [Preserve OpenProject hierarchy display IDs](https://github.com/wekan/wekan/commit/de3238219f92ca3ef4f64297d9fa37065b68fc7e).
  Ancestor and child references keep their source display IDs through import,
  List Sync, and OpenProject JSON export. Thanks to xet7.

- [Preserve OpenProject work package Markdown references](https://github.com/wekan/wekan/commit/f869479bec465536b900418dae17b11adb6f455f).
  Import and List Sync store the source path in a card custom field.
  OpenProject JSON exports carry that reference through round trips.
  Thanks to xet7.

- [Preserve OpenProject resource allocation people](https://github.com/wekan/wekan/commit/619a0413e4b7b856d2a3c6786bf9bb73a7669142).
  Import and Sync preserve visible allocation references, including placeholder
  users. OpenProject JSON export includes them when People is selected and
  anonymization is off. Thanks to xet7.

- [Export selected card comments to the OpenProject API](https://github.com/wekan/wekan/commit/b57c5dcd57a12ccc7481a68af186a633466b7e63).
  Comments selected for export become notes on the new work packages.
  The export reports rejected or unconfirmed notes. Thanks to xet7.

- [Preserve visible OpenProject ancestor and child references](https://github.com/wekan/wekan/commit/962005a8e121ae31faf28a47e4950fe7c3bf9e03).
  Import and List Sync store the source references on cards, and OpenProject
  JSON export restores the link arrays. Chromium tests cover import, export,
  and list- and card-scoped Sync. Thanks to xet7.

<details>
<summary><a href="https://github.com/wekan/wekan/commit/0861b4844ff87b8db830a996978466899ef07da5">Preserve work package origin metadata</a>. Thanks to xet7.</summary>

Import, JSON export and Sync preserve the read-only origin source,
identifier, host and URL in board text fields. Card matching continues
to use the numeric work package ID.

[Preserve OpenProject work package source revisions](https://github.com/wekan/wekan/commit/1964e0d97b12462f3aa3d082c84b2ecd1c5be00f).
JSON import and export and List Sync preserve the read-only revision in
a board-visible number field, including zero.

</details>

This release fixes the following OpenProject custom field issue:

<details>
<summary><a href="https://github.com/wekan/wekan/commit/e70577952c0d159031eefac345268c621baa1833">Apply explicit dropdown clears when the choice catalog is unavailable</a>. Thanks to xet7.</summary>

List, card and swimlane Sync can clear an existing imported dropdown
when OpenProject confirms an empty selection and its schema identifies a
single matching field. The local choice list stays available.

[Resolve untitled OpenProject custom list options](https://github.com/wekan/wekan/commit/d17b6fd63548658626a92fb947c2a074be2b8652).
Import and Sync recover missing labels for selected list options from
OpenProject while preserving their IDs.

[Add selected OpenProject dropdown options in scoped Sync](https://github.com/wekan/wekan/commit/95f0987b454e7b27278b7a21720385cd1dd4c837).
Card and swimlane Sync add missing options selected on the cards in
scope. Preview reports the affected dropdowns, and rerunning Sync
keeps the existing option IDs.

[Remember matched OpenProject dropdown fields across Sync runs](https://github.com/wekan/wekan/commit/bc928d5358f16d4eb9bc57ce5bb75a07bcbbc504).
After matching a shared option, Sync remembers the source connection
and field ID. Later runs can add a resolved selection even when the
source omits its catalog and the new option has no local match.

</details>

This release fixes the following OpenProject write-back issue:

<details>
<summary><a href="https://github.com/wekan/wekan/commit/9bc2155470fa5502ef2b0f4a13968357d4dee706">Skip read-only titles and descriptions during OpenProject Sync</a>. Thanks to xet7.</summary>

When the work package schema marks a text field read-only, Sync reports
the skipped field and still sends the other eligible edits.

</details>

This release fixes the following OpenProject export issue:

<details>
<summary><a href="https://github.com/wekan/wekan/commit/4963dca39001610b1aac4eb415fc3bcd3de5274b">Preserve existing watchers when OpenProject paginates them</a>. Thanks to xet7.</summary>

Export reads all pages of the existing watcher list before adding any
missing watchers. This also avoids sending duplicate additions for
people already watching on a later page.

[Resolve untitled destination options in OpenProject API export](https://github.com/wekan/wekan/commit/895a298f5bc4b3a9d933ec51ad0113adf4738f5d).
Export looks up labels for destination options offered as IDs and sends
a selection when its label is unique and the create form confirms it.

</details>

This release adds the following List Sync improvement:

<details>
<summary><a href="https://github.com/wekan/wekan/commit/55e7253c90fee4873d4c095ad9bf8c0d85c4e710">Preview Sync changes from a linked card</a>. Thanks to xet7.</summary>

Open Sync preview from the card menu to see which fields would change,
whether the card would be archived, or which fields have conflicts.
The preview uses the list's saved source and leaves card content unchanged.

[Resolve a field conflict from the card preview](https://github.com/wekan/wekan/commit/2cbb0fc60abee5b3e09db13143b0cbdb76e15197).
Review the current WeKan and source values, choose which to keep, and
refresh the preview for that card. Other cards keep their pending changes.

[Apply eligible Sync changes to a linked card](https://github.com/wekan/wekan/commit/a62ac3f4d157dd152071f0b3048726374172bcb9).
The card preview can apply inbound card-field changes and source
archival using the list's saved source. It leaves the list-wide Sync
timestamp untouched. Provider write-back and list-wide details still
run through the list.

[Preview Sync from a swimlane menu](https://github.com/wekan/wekan/commit/baa186e19db2baa1f4ed00c8976a82ef0ea348d3).
The preview reads each applicable list once and groups the pending
changes and conflicts for linked cards in that swimlane by list.

[Apply eligible Sync changes from the swimlane preview](https://github.com/wekan/wekan/commit/e85e236d3df9cafbe0383cfb85a616985816f954).
Sync now applies inbound card changes and archival for linked cards in
the selected swimlane with eligible saved list settings.

[Show recent Sync runs on cards and swimlanes](https://github.com/wekan/wekan/commit/f4266e569ac6e6c701e1bed0d46f465636429fc0).
Each menu shows up to 20 scoped reports from the last 30 days, subject
to the current list write permissions. A swimlane shows each list's
outcome separately.

[Save Sync settings from the card and swimlane menus](https://github.com/wekan/wekan/commit/4dfb1eb949bdbe47d0698ca9d5eda714dcefd995).
Choose a subset of the fields selected in the list and optionally
disable archival for that scope. Its preview and manual runs use those
preferences with the list's saved source.

[Save separate card and swimlane Sync credentials](https://github.com/wekan/wekan/commit/1581f7f0ff8a8c19b99fdfba8b55700d133df681).
Board admins can set a separate credential for a scope on the saved
provider connection. Deleting the scoped credential restores use of the
list credential.

[Allow linked independent servers and projects in scoped Sync](https://github.com/wekan/wekan/commit/97a377c568fd1b02654a81a9c977d687d343aa81).
Board admins can select another server or project already linked to cards
in the scope when it uses the list's provider. The scope uses its own
credential and updates cards linked to that connection.

[Allow scoped Sync with different or unconfigured list providers](https://github.com/wekan/wekan/commit/a76c23e722543cb1c0a52c89594746ddbaad4a7f).
A board admin can pick the source of a linked card even when its list uses a
different provider or has no Sync source. The scope has its own credential
and settings for the selected provider.

[Sync ClickUp and Asana assignees to verified board members](https://github.com/wekan/wekan/commit/3922179319cd5f4d05799795e557faa20d392955).
Select Members to match assignees by verified email for list, card and
swimlane Sync. Missing email addresses preserve existing memberships.
A complete assignee list can remove members that Sync added.

[Sync Linear and Planka memberships by verified email](https://github.com/wekan/wekan/commit/d1ada020f67856fc957885247345abdfefeba79a).
The Members option matches Linear assignees and Planka card members to
active WeKan board members. Hidden emails and missing membership data
leave existing memberships in place.

[Sync Wrike and monday.com assignees to verified board members](https://github.com/wekan/wekan/commit/2829dbf10b8170dde1b7df9dfc42c88fe1b74040).
Select Members to match Wrike task assignees and monday.com People columns,
including on subitems. Missing contact information preserves memberships.

[Sync repository issue assignees to verified board members](https://github.com/wekan/wekan/commit/46700c534f8ef9b9ea1da9222a88bf1942b8b840).
GitHub, GitLab, Gitea and Forgejo match visible assignee emails to active
WeKan board members. Missing email data preserves memberships. When a
GitLab issue becomes confidential, Sync removes memberships it added.

[Sync Taiga and Kanboard assignees to verified board members](https://github.com/wekan/wekan/commit/00b09913f6fe3ef8d5164a82ae82ab16cb002c65).
The Members option uses Taiga project memberships and Kanboard user
profiles to match assignees by verified email. An explicit clear removes
only memberships that Sync added.

[Sync Redmine assignees to verified board members](https://github.com/wekan/wekan/commit/e00027866ecfe1404b832bf24112396dc4adb32c).
The Members option matches assignees on public issues by verified email.
Missing profile information preserves existing memberships. Unassigned
and private issues clear only memberships added by Sync.

[Sync Basecamp assignees to verified board members](https://github.com/wekan/wekan/commit/ca43a292701dbdeb56d03b02dd0b35151ab4f784).
The Members option uses visible assignee emails from card tables and
to-dos. Redacted and missing addresses preserve existing memberships.
An empty assignee list clears only memberships that Sync added.

[Sync Nextcloud Deck assignees to verified board members](https://github.com/wekan/wekan/commit/58e58c820e376b50a7e9ba7d449ba69f0a1bfb24).
The Members option matches local user assignees through Nextcloud's
user provisioning API. Unavailable profiles preserve memberships.
An empty assignee list clears only memberships that Sync added.
Verified on Nextcloud 35.0.3 with Deck 1.19.3. An administrator's app
password let WeKan match an assignee by verified email. A regular board
member's app password left an existing match in place when the profile
was unavailable, and a confirmed unassignment cleared it.

[Sync Todoist assignees to verified board members](https://github.com/wekan/wekan/commit/107fd32a7a974ed9f2d641be5e84ed0521f7d370).
The Members option matches assignees through the selected project's
collaborator list. Missing contact information preserves memberships.
Unassignment clears only memberships that Sync added.

[Sync KanbanFlow assignees to verified board members](https://github.com/wekan/wekan/commit/a376579457fdd0ae6f00a0966082fb8c54a76b85).
The Members option matches the responsible user and collaborators by
verified email through the board's member directory. Missing account
information preserves memberships. Clearing assignments removes only
memberships that Sync added.

[Sync the authorized Trello assignee to a verified board member](https://github.com/wekan/wekan/commit/26dd926eb3cf0cb2bd3fec4ca5967b3a49839aaf).
The Members option can match the assigned token owner when the token
includes the account scope. Other assignees' emails are unavailable.
An empty assignee list clears only memberships that Sync added.

[Sync provider people and time entries within a card or swimlane](https://github.com/wekan/wekan/commit/b2d3eecd126525138761cba12753341d6eea5142).
Manual scoped Sync can apply verified-member changes from Jira,
OpenProject, Notion, and Teamwork, as well as OpenProject watchers
and visible time entries. Preview and run counts include these changes.

[Sync provider comments and labels within a card or swimlane](https://github.com/wekan/wekan/commit/e794c21bfa959bfb0693150e43d7a3870af2afcf).
Scoped runs preserve local comments and labels and update the
source-owned copies on the selected cards. They add board labels
needed by those cards without importing unassigned project components.

[Write Jira and OpenProject edits back from a card or swimlane](https://github.com/wekan/wekan/commit/1e6929ec3b18f45e5dfd74685a8054f5a029c61b).
Manual scoped Sync can send edits for the selected cards when the list
enables write-back. Card and swimlane settings can turn it off for that
scope.

[Wait for pending list recovery before scoped write-back](https://github.com/wekan/wekan/commit/191b345462e22e2bc98818d4a02b908ee065a16f).
Card and swimlane Sync stop before sending remote edits while a stored
list Sync is pending.

[Write Teamwork and Kanboard edits back from a card or swimlane](https://github.com/wekan/wekan/commit/356dba7fe3680a64ee0df74c1de396026f50d753).
When the list enables write-back, scoped Sync sends supported task changes
for its selected cards. Card and swimlane settings can turn write-back off.

[Write Planka and Trello edits back from a card or swimlane](https://github.com/wekan/wekan/commit/9778e319f61fd887a573113c87c5ebc976b90a33).
Scoped Sync sends selected card fields and supported Planka comments when
write-back is enabled. Use List Sync to send Trello card archives.

[Write GitLab edits and comments back from a card or swimlane](https://github.com/wekan/wekan/commit/92eef7721ceeb836cd9cc4e2a1ea37bb72262b09).
When write-back is enabled, scoped Sync sends selected title and
description edits and eligible new comments for the selected cards.
List Sync handles closing and reopening GitLab issues.

[Sync Microsoft To Do edits and reminders within a card or swimlane](https://github.com/wekan/wekan/commit/79a82245122a40d3b9d6529ef4d246f92fab958c).
Scoped Sync sends supported edits for selected cards when write-back is
enabled. Stored Sync operations can apply reminder changes. List Sync
handles completion and restoration based on WeKan archive state.

[Write Google Tasks and Todoist edits back from a card or swimlane](https://github.com/wekan/wekan/commit/0bfac7ea9fc0a84733ea7fdac6f576aaefd847d0).
Scoped Sync sends supported task edits and eligible Todoist comments for
selected cards. Use List Sync for archive-driven completion and
restoration.

[Sync Planka checklists within a card or swimlane](https://github.com/wekan/wekan/commit/24f24ce445473c7e1a49636a838989cbcfc85d0f).
Preview shows incoming checklist changes before applying them. With
write-back enabled, scoped Sync sends eligible local checklist changes
for the selected cards.

[Sync Google Tasks parent changes within a card or swimlane](https://github.com/wekan/wekan/commit/51655835948a0814e7e0316edcb131dd0ccc434f).
Preview shows incoming parent changes for the selected cards. With
write-back enabled, eligible local parent edits are sent to Google Tasks.
An existing linked card in the same list can serve as the parent.

[Sync Google Tasks ordering within a card or swimlane](https://github.com/wekan/wekan/commit/2cda8742884418b0002c1213cac54401d9b58827).
Preview shows which selected cards can move while preserving the order of
unselected siblings. Write-back uses the last agreed sibling order and
sends moves for selected tasks.

[Sync OpenProject custom field values within a card or swimlane](https://github.com/wekan/wekan/commit/f0de5f6fea4f8cba7e57bd7c77b1161e6f313a6e).
Board admins can preview and apply supported values to selected cards
using existing field definitions. List Sync refreshes shared dropdown
catalogs.

[Sync Jira voter identities within a card or swimlane](https://github.com/wekan/wekan/commit/8c930a92bcd86993fba5a389d2f11851882f48ba).
Preview shows which cards have voter changes. Sync updates the mapped
Jira voters for selected cards and preserves WeKan votes.

[Sync Jira and OpenProject links within a card or swimlane](https://github.com/wekan/wekan/commit/9915cd4b76d1b0034ea3fb9a385746480b82faf4).
Preview and apply incoming dependency and parent changes for selected
cards. Linked cards elsewhere in the list can serve as targets, and
Sync preserves locally owned links.

[Use provider subtask mappings in card and swimlane Sync](https://github.com/wekan/wekan/commit/d88f362f3aa3052222f87b121f331d997ac07bc4).
Preview and apply parent changes for selected cards when the saved
provider supports subtask Sync. Parent cards can already be linked
elsewhere in the same list.

[Sync Linear, Redmine and Notion dependencies within a card or swimlane](https://github.com/wekan/wekan/commit/96a2d81cc7d0dc3d6818a803c9161c34d79c117b).
Preview and apply source-owned link changes for selected cards. Verified
Notion relations can link to cards from another source on the same board.

[Sync sprint and release assignments within a card or swimlane](https://github.com/wekan/wekan/commit/77d77fe09f97535e7fe6b9ad529288a3fe14ac47).
Preview and apply supported sprint and release assignments on selected
cards. Scoped Sync can create planning records referenced by those
assignments. List Sync handles project-wide planning catalogs.

[Write OpenProject target version assignments back from Sync](https://github.com/wekan/wekan/commit/b16590564912aacc570f27aaae4df8b33be9a8ac).
List, card and swimlane Sync can send release changes for versions that
are linked to the saved OpenProject server. Write-back checks the last
synced assignment and confirms the change through the work package form.

[Write Jira fix version assignments back from Sync](https://github.com/wekan/wekan/commit/327ca2748353dc3d2afab411e460010ed9865c77).
When releases and write-back are enabled for an unfiltered Jira source,
Sync sends linked release assignments to Jira after checking edit
permissions and the issue's current fix versions.

[Write OpenProject sprint assignments back from Sync](https://github.com/wekan/wekan/commit/ea7593c36a5a873ecea72bc7af6e4f5e8e276b5c).
List, card and swimlane Sync can assign or clear a linked OpenProject
sprint. Sync checks that the current assignment matches its baseline
and that the work package form accepts the change.

[Write Jira sprint assignments back from Sync](https://github.com/wekan/wekan/commit/c5bebdf1e261d5b135f8cf031e55f8a85790b2d9).
With Sprint and write-back enabled for an unfiltered Jira source, Sync
can move linked issues to a selected sprint or to the backlog while
preserving closed-sprint history.

[Refresh linked Jira and OpenProject release names from their catalogs](https://github.com/wekan/wekan/commit/66f38f6b27d4ff13df7ae04489acdc53275aebbd).
List Sync previews and applies a catalog rename when the linked release
still has its last synced name. Local renames are preserved.

[Write Jira and OpenProject release catalog names back from List Sync](https://github.com/wekan/wekan/commit/8511549bea68bbb325469a86393e6434c0f5d686).
When a board admin runs an unfiltered list with Releases and write-back
enabled, Sync can send a linked release's local rename if the remote
name still matches its baseline.

[Sync Jira and OpenProject release catalog descriptions in both directions](https://github.com/wekan/wekan/commit/06b83e2c19bdc53a6e2bba2593c0cf6cca787382).
List Sync tracks description changes independently of release names.
It can apply remote descriptions or send local edits, including an
explicit clear, when the other side still matches its baseline.

[Sync Jira and OpenProject release catalog dates](https://github.com/wekan/wekan/commit/a68576575519be9c11a63cb160c0c6291be140da).
Linked releases can receive and send start and end date changes while
preserving competing edits and keeping the dates in order. Sync can apply
explicit clears from either provider and send clears to OpenProject.

[Clear Jira release catalog dates from List Sync](https://github.com/wekan/wekan/commit/b3ca2a44477595b6397ef8c1295903eb3b86c77f).
Sync can now send clears for either Jira version date. It checks the current
version before sending the edit and requires Jira to confirm the clear.

[Sync Jira and OpenProject release catalog status](https://github.com/wekan/wekan/commit/3b18dd057c02c14155bbb089ce9d5461b9393694).
Linked releases can move between Planned and Released when the other side
still matches the last synced status. Sync preserves WeKan’s Cancelled and
OpenProject’s Finished states.

[Write back Jira and OpenProject release catalog settings](https://github.com/wekan/wekan/commit/f73e11877cbdde6bfc23754bf9ce8879dd97716c).
Board admins can edit Jira’s archive flag and OpenProject’s sharing and lock
settings in the Scrum release editor. A manual unfiltered List Sync sends
the edits when write-back is enabled and the provider still has the
expected settings.

</details>

This release fixes the following List Sync permissions issue:

<details>
<summary><a href="https://github.com/wekan/wekan/commit/c97d4558775d230997682b027d3a0dc2c6e34550">Honor list write permissions in Sync</a>. Thanks to xet7.</summary>

Manual Sync, its settings and history, and scheduled runs now honor the
list's write policy.

[Check list write permissions when replaying a stored Sync operation](https://github.com/wekan/wekan/commit/2170768465d62776912f5861015785084451550e).
A pending run checks the original actor's current access before resuming.

</details>

This release fixes the following OpenProject integration issue:

<details>
<summary><a href="https://github.com/wekan/wekan/commit/becc0cde87003b9492faf15d236e3e7b0f48be2d">Resolve OpenProject workspace names by ID</a>. Thanks to xet7.</summary>

Import and List Sync verify the resource ID before using the workspace
name in the card field. Both project and workspace link formats work.

[Sync OpenProject assignees to verified board members](https://github.com/wekan/wekan/commit/1c9dd1c985e4467c8f1ac89af5d87d97919b1c1a).
The Members setting matches a work package's individual assignee by
verified email. Existing assignments remain when email is unavailable.
An explicit clear removes only the assignment added by Sync. Thanks to xet7.

[Sync OpenProject responsible people to verified board members](https://github.com/wekan/wekan/commit/1f17beda59f1566bc973ea276486726c01f9db2e).
Select the responsible person separately or alongside the assignee.
When both roles are selected, Sync preserves existing assignments
until both roles are resolved. Both roles passed live checks on
OpenProject 17.9.10 with visible and withheld email addresses.
Clearing each role preserved manually assigned members. Thanks to xet7.

[Preserve required OpenProject links during write-back](https://github.com/wekan/wekan/commit/00993860132512a38481415a8ab24960fa4f88d4).
List Sync clears a budget, single category, or project phase when
the edit form marks the link writable and optional. It reports skipped
clears and sends other valid edits. Thanks to xet7.

[Clear optional OpenProject progress during List Sync write-back](https://github.com/wekan/wekan/commit/9f038d24f0233c79a70d2981b677bf59abb99d95).
Clearing a card's progress sends an empty value when the work package
schema marks progress writable and optional. For required progress,
Sync reports the skipped clear and sends other valid edits. Thanks to xet7.

[Normalize whole-day OpenProject duration edits](https://github.com/wekan/wekan/commit/fb2b786a8a42b1e32b94bef6f5e1cbc616138118).
List Sync sends equivalent durations such as PT48H as whole days.
It reports unsupported duration edits and still sends other valid
changes. Thanks to xet7.

[Keep valid OpenProject edits when numeric values cannot be sent](https://github.com/wekan/wekan/commit/98fccbd46d84ae152c6705a5f3d30a184d63dace).
List Sync reports work estimates that require fractional seconds,
fractional story points, and progress outside the supported range.
It sends other valid edits to the work package. Thanks to xet7.

[Honor read-only OpenProject scheduling fields](https://github.com/wekan/wekan/commit/2ac19c661d3e961af9b29046b22dd8ed761a8728).
List Sync skips manual scheduling, non-working days, or duration edits
when the work package schema marks the field read-only. It reports the
skipped fields and sends other valid edits. Thanks to xet7.

[Sync undated OpenProject work package durations](https://github.com/wekan/wekan/commit/b5bb767e9877b8b6c29c4acb68ef4a18aec44196).
List Sync can set a whole-day duration without schedule dates and clear
an optional duration when the dates do not determine it. Both changes
passed against OpenProject 17.9.10. Thanks to xet7.

[Preserve OpenProject status and type from work package names](https://github.com/wekan/wekan/commit/dec3aa2d69b47c78a07948a41e7e92a64d04a8f4).
Import and List Sync use the work package’s status and type names when
the corresponding links lack titles. Import, JSON export, and List Sync
passed in Chromium and WebKit. Thanks to xet7.

[Skip redundant OpenProject status and type resource requests](https://github.com/wekan/wekan/commit/0391a3125bef4e1e8189c0a6d70f9e96d9f989e0).
Import and List Sync query the linked resources only when a work package
needs their names. Thanks to xet7.

[Ignore malformed OpenProject work durations](https://github.com/wekan/wekan/commit/fc68e563ea3783b57ef0b2f41a1027754e77a44d).
Import and List Sync reject incomplete durations and values too large
to represent as hours. Thanks to xet7.

[Respect read-only OpenProject fields during List Sync write-back](https://github.com/wekan/wekan/commit/ec44fe51fd7fae2309e62eaa66da4514963e47a1).
Sync still imports values for read-only WeKan fields. Write-back skips
those fields while sending other selected changes. Thanks to xet7.

[Fix OpenProject export with empty custom fields](https://github.com/wekan/wekan/commit/c6796fc23fdf153e69bb2b9347e7b7d0c5c56ec6).
Empty custom field values no longer cause the OpenProject JSON export
to fail, including after a custom date edit. Thanks to xet7.

[Verify OpenProject source people in the import format audit](https://github.com/wekan/wekan/commit/1924d90e333566810eb2ca11bc8bced3f01aea99).
The browser audit checks the author name and assignee and responsible
references from the source work package. Thanks to xet7.

[Create missing open releases during OpenProject API export](https://github.com/wekan/wekan/commit/cd97521ad325c27e1dae3351a748d4c03d08fb24).
The optional release creation setting creates project-only versions
for assigned open Scrum releases and includes dates and notes when
selected. The result reports created and skipped versions. Thanks to xet7.

[Finalize locked and closed OpenProject versions after card export](https://github.com/wekan/wekan/commit/2dec60e26f5fe23fe6ab4ef837008568f01f9308).
New versions stay open until OpenProject confirms the exported card
assignments. Export reports any version status it could not apply.
Thanks to xet7.

[Optionally preserve sharing for exported OpenProject versions](https://github.com/wekan/wekan/commit/cd34937b717ce75e31198bff538dc87a91f6b296).
New versions use project-only sharing by default. Keep Visibility copies
the source sharing mode when the destination confirms it. Thanks to xet7.

[Export unassigned OpenProject releases from the whole board](https://github.com/wekan/wekan/commit/08137b42e42b48826ab0e83401612877ce5a61c6).
With release creation enabled, full-board API export includes releases
without cards. Thanks to xet7.

[Export Scrum release assignments to OpenProject target versions](https://github.com/wekan/wekan/commit/d0486977a57d7289477e3f6cb71fe69bde8e9534).
With Scrum settings selected, OpenProject API export matches a card's
assigned releases against the destination's allowed versions. Cards
without Scrum release assignments can still use version labels. Thanks
to xet7.

[Match OpenProject export versions by same-server source ID](https://github.com/wekan/wekan/commit/22161abd73c5c53ad171d7ce6ef44f059dcab0ed).
Same-server export uses the original version IDs when the destination
form allows them, so equally named versions stay distinct. Thanks to xet7.

[Keep allowed target versions in partial OpenProject exports](https://github.com/wekan/wekan/commit/56f3c7fda065e9f573ff3b5625c9f1602bcb546c).
A missing or ambiguous version no longer discards other assignments
that the destination accepts. Export still reports the skipped field.
Thanks to xet7.

[Preserve target versions confirmed by the OpenProject create form](https://github.com/wekan/wekan/commit/bfd6ed0ae024be0fa3219c9325482b720b82fdf5).
When OpenProject accepts only some selected versions, export rechecks
that set and keeps it if the form confirms it. Thanks to xet7.

[Preserve OpenProject version lock and sharing in board transfers](https://github.com/wekan/wekan/commit/5e08f3fb45bd1e69d4c3fc46ba0d88f090716764).
OpenProject imports retain whether a version was locked and how it was
shared across projects, and OpenProject JSON exports carry those settings
back. Thanks to xet7.

[Keep OpenProject version lock and sharing in List Sync](https://github.com/wekan/wekan/commit/b70223896897990ba719d18f662940c9e608cab7).
List Sync copies these settings when it creates a release and refreshes
them on releases already linked to the same source. Preview lists pending
release changes. Thanks to xet7.

[Show OpenProject version lock and sharing on Scrum releases](https://github.com/wekan/wekan/commit/c5bcda7cffb8cb8c584ae89675aef39d1fa052f7).
The Sprints view shows the source's lock and sharing values for
OpenProject versions, including versions with no assigned cards. Thanks
to xet7.

[Show proposed OpenProject version changes in List Sync preview](https://github.com/wekan/wekan/commit/e95292a528d6df50dcd48fccd16116a97a8eb846).
Preview shows which version lock or sharing settings will change and
what values Sync will apply. Thanks to xet7.

[Link OpenProject API imported versions to List Sync](https://github.com/wekan/wekan/commit/10cc4e0b97930f208b73e3a975a586917edab4e4).
List Sync can refresh lock and sharing settings on releases imported
from the same OpenProject server. Thanks to xet7.

[Preserve OpenProject workspace descriptions in board transfers](https://github.com/wekan/wekan/commit/53ab185c830f708b5ab39244e4de3714031ebdfd).
With Description selected, OpenProject API import uses the workspace
description as the WeKan board description. Full-board OpenProject JSON
export preserves it for reimport.

[OpenProject also fills in untitled people links](https://github.com/wekan/wekan/commit/18d2935af62c0895317e4704c9252102d5bb472c).
Import can recover assignee, responsible-party and author names. List Sync
can recover the author name when that field is selected.

[Preserve OpenProject reporter names separately from authors](https://github.com/wekan/wekan/commit/8e8c04f1a3d1ea13142b120a85d1bb2e5730dd8e).
When OpenProject supplies a reporter, import and List Sync can mirror
the name into its own card field. JSON export preserves the reporter
with People selected. Anonymized exports omit the reporter name.

[OpenProject can preserve target-version labels from ID-only links](https://github.com/wekan/wekan/commit/86eb2dea02441793c23ac57bf244f3da4ea4a42d).
Selecting Labels without Scrum looks up the missing version names
without reading the full project version catalog.

[OpenProject List Sync also mirrors target-version labels](https://github.com/wekan/wekan/commit/48684979a2424e06d1a0930273514514598cc45d).
An explicit empty assignment clears synced version labels. If a version
name cannot be resolved, Sync keeps the previous version labels.

[OpenProject API export reads allowed versions from the destination workspace](https://github.com/wekan/wekan/commit/900ea5b0fc04743cc03189c9d91a825d2343bbbe).
If the form links to the version collection, export can use it to match
target and observed versions by name. Ambiguous names are skipped.

[OpenProject API export also resolves types from the destination collection](https://github.com/wekan/wekan/commit/5bfc5b5895a64eafde9428c74078365156e15d88).
Export can use the destination form's type collection to select a work
package type before applying fields that depend on that type.

[OpenProject List Sync reads type choices from the destination edit form](https://github.com/wekan/wekan/commit/01f73ee9e1218bf520e9318526048cb3e5071515).
When the form links to the project's allowed types, Sync matches the
requested type by name and confirms the change before writing it.

[OpenProject export and List Sync read allowed priorities from the form's collection](https://github.com/wekan/wekan/commit/3efaefbabad544e0b5c0ed9b420b84f232165deb).
Both match the requested name against active priorities when the form
links to the collection.

[OpenProject API export preserves statuses from linked collections](https://github.com/wekan/wekan/commit/d3cff3f0d893aa4d07a6fca7f920acf4ba516a52).
When the create form links to the status collection, export matches the
requested status by name and submits it only if the form confirms it.

[OpenProject List Sync confirms statuses from linked collections](https://github.com/wekan/wekan/commit/f473b91fb821bdd3d3e88156cba12deaac5ddbfb).
Sync checks that the versioned edit form accepts the requested
transition. If it declines the status, independent edits can still sync.

[OpenProject export accepts complete assignee collections](https://github.com/wekan/wekan/commit/5b6a917e24f63d260b12781afe6d94f9a51faac1).
Workspace APIs can return all assignment choices without a page offset.
Export verifies the counts before using those choices.

[OpenProject export distinguishes assignees with the same name](https://github.com/wekan/wekan/commit/f7a94afb01f442e79dd609167774fc41e78d71d6).
When the destination supplies login names, one exact name and login
match can resolve an otherwise ambiguous assignment.

[Sync OpenProject work package completion from status](https://github.com/wekan/wekan/commit/8c333c3a162d06c24ec15346530075d018489140).
Selecting Due Complete mirrors the OpenProject status’s closed flag.
Reopening a work package clears the checkmark. An unreadable or unknown
status leaves the existing checkmark as it is.

[Write OpenProject completion changes back through the workflow](https://github.com/wekan/wekan/commit/d4cb04e8333211d659bcb551558fabefe493f0f6).
On unfiltered lists with Write Back and Due Complete enabled, changing
the checkmark closes or reopens the work package when the edit form
confirms a unique matching status. Independent edits can still sync
when OpenProject reports ambiguous or unavailable transitions.

[Preserve OpenProject completion through import and JSON export](https://github.com/wekan/wekan/commit/23da61cc6ac8170c0600b9c43228ba8ae2b019ac).
API imports that include Dates read the closed-status flag. JSON
transfers keep the checkmark even for work packages without a due date.
[The API import regression covers the Dates selection](https://github.com/wekan/wekan/commit/cdd554903bae0a1781a1ea516efc110d894e9e92).

[Preserve completed cards in OpenProject API export](https://github.com/wekan/wekan/commit/9ba569a32a4d461c8a4f1be009e46c4516d72570).
When Dates are selected and no named status is being exported, a
completed card uses a unique closed status confirmed by the destination
form. The export reports completion separately if it cannot be preserved.

[Preserve allowed source timestamps in OpenProject API export](https://github.com/wekan/wekan/commit/27da2cbc4bdd47cf34eb58b6191f6dca7d489e33).
With Custom Fields selected, export can carry source creation and update
times through when the destination exposes them as writable and confirms
the saved values. Otherwise it reports the affected timestamps as skipped.

[Preserve the source author in OpenProject API export](https://github.com/wekan/wekan/commit/3809feb60565254a291fc64f35fe6fc6f2d3fb00).
With People selected, export can preserve an imported author when one
destination user matches and the create form accepts the assignment.
The destination must allow writing the author during creation.

[Export scalar custom fields through the OpenProject create form](https://github.com/wekan/wekan/commit/5820966bfbf663a9e2af392c2cd08e05bf94939d).
With Custom Fields selected, export can preserve text, long text,
numbers, checkboxes and dates when the destination confirms a unique
writable field with the same name and a compatible type. It reports
skipped fields and continues with the remaining values.

[Export OpenProject dropdown and linked custom choices](https://github.com/wekan/wekan/commit/e353d2c7661d316f6e1051e78b89d4ce0c7dd0f6).
Custom Fields export also matches list, version and hierarchy selections
against the destination’s allowed choices. It preserves single and
multiple selections when the create form confirms every choice, using
the destination’s IDs.

[Mirror OpenProject custom dropdown and version selections in List Sync](https://github.com/wekan/wekan/commit/a0a5857e6d59195d407e8e50a41143f22ae2e5d8).
When a board administrator selects Custom Fields, Sync updates matching
board dropdowns with OpenProject list and version selections. It keeps
local option labels, applies explicit clears and preserves the card’s
value when the field is omitted or a choice cannot be matched.

[Read complete OpenProject custom version catalogs](https://github.com/wekan/wekan/commit/c6ab08c119ad43bb3c89b8825b2c809fd102c77a).
API export and List Sync follow all pages when a custom version field
links to the project’s version catalog. List Sync can use the catalog
to retain option labels and apply explicit clears.

[Mirror OpenProject scalar custom fields in List Sync](https://github.com/wekan/wekan/commit/3184fdf2fcbf96954820ce7afc1a9e225f9fb88d).
Custom Fields also mirrors text, long text, numbers, checkboxes and
dates into existing fields with matching names and types. An explicit
null clears the value. Missing and malformed values leave it in place.

[Preserve OpenProject custom URLs in API export and List Sync](https://github.com/wekan/wekan/commit/cd592de8cd70fa2dfb7eee3cd0911b1f4a61ba1d).
Custom Link fields preserve HTTP and HTTPS URLs with their query strings
and fragments. List Sync handles explicit clears and retains the current
value if the incoming URL is invalid.

</details>

This release fixes the following Jira integration issue:

<details>
<summary><a href="https://github.com/wekan/wekan/commit/8507efa5318ba869a187c24523924dbfb545555b">Respect Jira create metadata for due dates and labels</a>. Thanks to xet7.</summary>

API export can still create an issue when its due date or labels are
visible in the destination metadata but cannot be set.

[Jira API export also respects description field permissions](https://github.com/wekan/wekan/commit/9aadd3891e26f5abc7770fee0e8bde3de5aa8acd).
When the create screen hides the description or disallows setting it,
export creates the issue and reports the skipped field.

[Preserve Jira project descriptions in board imports and exports](https://github.com/wekan/wekan/commit/a81666ddcc95ff19ee8990cd113723ea7b50d1b5).
With Description selected, Jira API import reads the project overview
into the WeKan board description. Full-board Jira JSON export includes
it so it can be restored on import.

[Preserve allowed Jira resolutions in API export](https://github.com/wekan/wekan/commit/c827f57a094ed953e64c285a825fff5931d53a1d).
With Custom Fields selected, export uses the saved resolution if Jira’s
create metadata offers one writable match. It reports a skipped field if
the destination hides the resolution or offers no unique match.

[Export saved Jira assignee and reporter references](https://github.com/wekan/wekan/commit/3903a010309c5f26d6a6fab0dab9dc584d628ef5).
With People selected, export can preserve saved Jira Cloud account IDs
and Data Center usernames when the create screen permits the field
and the destination confirms the user. Skipped people are reported
separately. Identity anonymization excludes these references.
[The Jira export dialog passes the People selection through](https://github.com/wekan/wekan/commit/66186d1c8141fed9cb68e0d94789dfee85b89942).

[Sync Jira assignees to verified board members](https://github.com/wekan/wekan/commit/0ef50fa6cfa06f4a7d9a537044775f640594b1a8).
The Members setting matches an unrestricted issue's visible assignee
email to an active board member. Locally assigned members remain.
Chromium and WebKit passed the Data Center API fixture. Thanks to xet7.

[Preserve Jira assignee and reporter references through imports](https://github.com/wekan/wekan/commit/dd60b0056b883988b039d3f19245b2ab117b26ec).
Jira import can retain the original account IDs or usernames for later
API export. These references survive Jira JSON transfers. People
selection and identity anonymization control whether they are included.

[Sync allowed corrections to existing Jira resolutions](https://github.com/wekan/wekan/commit/3a114b270a694b8ae111f75dc79dcf0bb467653f).
With Write Back enabled, a mapped resolution can change on an already
resolved issue when Jira’s edit screen offers one matching option and
the issue still has its previous resolution. Jira’s workflow still
controls resolving and reopening, and the resolution timestamp syncs
from Jira.

[Jira Cloud import and List Sync can page through the project version catalog](https://github.com/wekan/wekan/commit/dc8ff6d1fab95d707df59131840599fbb403c757).
They use the paginated endpoint when the full-list endpoint is missing
or rejects the request as too large. Repeated version IDs are rejected.

[Jira Cloud import follows paginated component catalogs](https://github.com/wekan/wekan/commit/d116afa21e7cab3989c3512fd41be5fa5607de0a).
Compass-backed projects can return a page from the full-list endpoint.
Import follows the remaining pages and preserves the component labels
and descriptions.

[Project-wide Jira List Sync preserves unassigned components](https://github.com/wekan/wekan/commit/80b3f6ce86b7ff4e0331cc926613e56f3eb21f80).
With Labels selected, Sync adds missing component labels and their
descriptions even when Jira returns no issues. Filtered lists continue
to use the labels on the issues in scope.

[Count converted Jira labels in List Sync previews](https://github.com/wekan/wekan/commit/533d8e9a5aef08b768e1f8a580d8396559b78d8e).
The source coverage report counts project components and valid issue
priority, component and version selections without exposing their values.

[Show unavailable Jira project catalogs in List Sync previews](https://github.com/wekan/wekan/commit/a40a182c3010903b0536cb34f545cbc2b1df2f02).
The source report distinguishes unreadable catalogs from empty ones and
counts sprint and release records that can be synced. Issue labels still
sync when Jira denies access to the project component catalog.

[Preserve closed Jira sprint metadata in project-wide List Sync](https://github.com/wekan/wekan/commit/e4ce2789e34deac2b5d292e15d22437e3c63f295).
Newly synced closed sprints keep their name, goal and available dates,
including in native board transfers. Their commitment and completion
snapshots remain unavailable when Sync has only the project catalog.

[Keep Jira issues’ closed sprint memberships during List Sync](https://github.com/wekan/wekan/commit/27e5f7157b49af558ab2c96391c4c07f9dae7c14).
Synced cards keep their past sprint references alongside their current
sprint. Repeat Sync preserves the existing history without duplicates.

[Use Jira’s actual sprint activation to reconstruct commitments](https://github.com/wekan/wekan/commit/5d611446adb2a432df0ac416a1f26f4408e158b7).
When Jira supplies an activation date, issues added before it count toward
the reconstructed commitment. Import, List Sync, and Jira JSON export
preserve the scheduled start separately.

[Read Jira Software’s named sprint fields](https://github.com/wekan/wekan/commit/12535857c0ef131a478741e9ee51466f6a381500).
Import and List Sync preserve current and closed memberships from
responses that supply separate sprint fields without custom-field metadata.

[Recover Jira sprint commitments and completions independently](https://github.com/wekan/wekan/commit/883b05803ea1c9deca4e8494c30d8aca5372bb67).
A sprint with one usable lifecycle date keeps the snapshot for that date
through export and reimport. Scrum reports leave missing totals blank
and Jira’s scheduled end stays separate from its actual close.

[Recover unchanged Jira sprint issues without changelogs](https://github.com/wekan/wekan/commit/06bae700dbdb6bf3186d6ce2d8fd4426ad9f43df).
Closed-sprint import can use current fields for unrestricted issues
last updated at or before the sprint start or close. It checks each
boundary separately and marks the rebuilt snapshots partial. Thanks to xet7.

[Use Jira category change dates for sprint completion](https://github.com/wekan/wekan/commit/2632a6134fc0ce0e8106b4e9c3cc88b9e1f4a205).
When a snapshot already includes an issue and lacks its historical
status, Jira's category change date can establish whether it was done
at the sprint boundary. Thanks to xet7.

[Resolve historical Jira sprint statuses from the project catalog](https://github.com/wekan/wekan/commit/a6d67ce95b0c2fa38f76e4b5955fbc4dd2f8d4aa).
When a changelog gives only the old status ID, Jira import uses the
project status catalog to resolve the snapshot row to a matching WeKan
list when the catalog gives a unique match. Thanks to xet7.

[Recover omitted Jira sprint fields from earlier changelog changes](https://github.com/wekan/wekan/commit/61a60433f6a090c68400c05634785c024abbe798).
When the current issue omits a status or estimate, sprint reconstruction
can use the most recent field change at or before the snapshot. It also
uses recorded resolutions and preserves explicit clears. Thanks to xet7.

[Preserve uncertainty across incomplete Jira sprint changes](https://github.com/wekan/wekan/commit/bcca44ca8a4f4d7e717cebc67e301dc0c53254ee).
If a change after the sprint boundary omits its previous value, import
can use the last recorded destination before the boundary. It preserves
explicit clears and leaves unresolved estimates or membership unknown.
Thanks to xet7.

[Preserve active Jira sprints with reconstructable commitments](https://github.com/wekan/wekan/commit/4cc13852e35da6f5d48b1ddfc267b6d7f763b7ff).
Jira import keeps a sprint active when issue data establishes a starting
commitment. Jira board JSON export and reimport preserve the active state
and its partial snapshot. Thanks to xet7.

[Combine Jira sprint metadata across issue references](https://github.com/wekan/wekan/commit/946b8749bcb7e3c37d2c31ba61f1677d9a263a10).
Jira import fills missing sprint dates from other references to the same
sprint. If one reference establishes that the sprint closed, older active
assignments become past membership. Thanks to xet7.

[Keep metadata-only Jira sprints through JSON transfer](https://github.com/wekan/wekan/commit/a542b6bf8661e796d5f8b26a7557594f32a848ab).
WeKan’s Jira export records when a closed sprint has dates but no
snapshots. Reimport preserves those dates and the existing card links.

[Recover Jira sprint membership from changelog destinations](https://github.com/wekan/wekan/commit/9784b4fb17c2e8589c5e24c8029e6e6eee61096e).
When Jira omits an issue’s current Sprint field, Scrum import uses recorded
moves to recover its commitment or completion membership. Explicit empty
Sprint fields retain their meaning.

[Recover closed sprint links from Jira List Sync changelogs](https://github.com/wekan/wekan/commit/d08ba86f28dae87d412326e67656184aa5678e0d).
When Sprint and Jira history are selected, List Sync can retain past
memberships confirmed by the project catalog and a complete changelog.

[Resolve unique sprint names in Jira List Sync history](https://github.com/wekan/wekan/commit/9ef32d259137a743915284ccb56eb40fc188a668).
A changelog entry that provides only a name can now link a card to
its closed sprint when the project catalog identifies it uniquely.

[Preserve adjacent Jira Data Center quote macros on write-back](https://github.com/wekan/wekan/commit/709cbdb4a74b53c1687846200cdd0c0fbd846981).
Edits preserve consecutive quote macros and their original line
spacing, including inside panels. Thanks to xet7.

[Preserve Jira quote spacing beside block macros](https://github.com/wekan/wekan/commit/bcd4342e4f321b559ca93d03cae878b642e60be3).
Data Center write-back preserves line breaks between quote macros and
adjacent panels, color sections, or code blocks. List Sync write-back
passed in Chromium and WebKit. Thanks to xet7.

[Preserve Jira quote macros that touch adjacent macros](https://github.com/wekan/wekan/commit/d48aae67f10053848974e5271ab96d5b2b29ebd1).
Data Center write-back also keeps adjacent macros together when their
delimiters share a line with no intervening space. List Sync write-back
passed in Chromium and WebKit. Thanks to xet7.

[Preserve horizontal spacing between Jira quote macros](https://github.com/wekan/wekan/commit/69e17a7ddb43f7545bcf13b31919e8ce781b7e95).
Data Center write-back keeps spaces and tabs between a quote and a
neighboring macro on the same line. List Sync write-back passed in
Chromium and WebKit. Thanks to xet7.

[Import Teamwork API priorities and time estimates](https://github.com/wekan/wekan/commit/07b4f6f2c321cff38f02f0950d62f674976563ab).
When Custom Fields is selected, Teamwork API import keeps task priority
and converts estimated minutes to hours. The import passed in Chromium
and WebKit. Thanks to xet7.

[Sync Teamwork time estimates into numeric card fields](https://github.com/wekan/wekan/commit/2e6a176b4dc7a231187dcea73a98b6441017d8dc).
Teamwork List Sync converts estimated minutes to hours in the selected
numeric field. Zero, explicit clears, and omitted estimates are handled
separately. The tests passed in Chromium and WebKit. Thanks to xet7.

[Write Teamwork estimates back as whole minutes](https://github.com/wekan/wekan/commit/ac19546c91cb9ad65f1fcc67a66e4686838f5376).
When write-back and Estimate are enabled, List Sync confirms the task
and sends whole-minute edits to Teamwork. Chromium and WebKit passed
the API fixture tests. Thanks to xet7.

[Keep valid Teamwork edits when estimates use partial minutes](https://github.com/wekan/wekan/commit/dd073a492d138b0ba335f72ccfaa31c6f882169a).
List Sync reports partial-minute estimates and leaves them on the card
while sending valid title and completion changes. Thanks to xet7.

[Import and sync Teamwork task tags as card labels](https://github.com/wekan/wekan/commit/d91e03645a84b9d146bac70f6159ec023e5fcc27).
When Labels is selected, Teamwork API import and List Sync use task
tags as card labels. Unavailable tag names leave existing synced labels
in place. Chromium and WebKit passed the fixture tests. Thanks to xet7.

[Import Teamwork task assignees through People mapping](https://github.com/wekan/wekan/commit/a55fbf0a1a625415bfa54c6eea6bd43c849fbd4c).
With People selected, Teamwork API import keeps individual assignees
by user ID and uses the available display names in the import flow.
Chromium and WebKit passed the fixture tests. Thanks to xet7.

[Sync Teamwork assignees to verified board members](https://github.com/wekan/wekan/commit/19b0eed460a1dd6e80d4ea99ce9d7d1a00b4dbbd).
Select Members to match Teamwork assignees by verified email. Sync
preserves local assignments and keeps previous assignments when
Teamwork returns incomplete assignee data. Chromium and WebKit passed
the fixture tests. Thanks to xet7.

[Complete Teamwork API grouping and regression coverage](https://github.com/wekan/wekan/commit/6265093ffab2c529c6a2dd4861e9ea298120c008).
Teamwork API appears with the other Kanban tools, and the import
documentation explains project import, List Sync, and write-back.
All three Teamwork API fixture cases passed in Docker Firefox. Thanks to xet7.

[Update Node regression checks for current import and viewer paths](https://github.com/wekan/wekan/commit/f5a32c64439a30a29bea6b36d31876bdc0478d6c).
The checks cover the dynamic PDF viewer, scoped Jira sanitization,
Kanri completion export, and the mobile list header. Thanks to xet7.

[Verify Jira reporter retention in browser imports](https://github.com/wekan/wekan/commit/04e7e5ce5bb0cf28705555d59fff224819303b84).
The format audit now checks the reporter account ID alongside the
imported custom fields. Chromium and WebKit passed the updated test.

[Complete serial site-wide and SMTP browser verification](https://github.com/wekan/wekan/commit/31f6abd1a2a313a84316972aecdc33484ad619cd).
Chromium, WebKit, and Docker Firefox each passed 104 site-wide and
shared SMTP cases on Meteor 3.6.2. The greeting, idle, and total SMTP
deadline cases also passed in all three browsers with the one-second
test configurations. Thanks to xet7.

[Report Mocha failures in Everything mode](https://github.com/wekan/wekan/commit/2b15611468a86736f865598dd33335b4ff702365).
The test summary now reports Mocha’s failure count. The Jira Scrum
regression checks the current missing-date warning. A fresh Meteor
3.6.2 run passed all 717 server Mocha tests. Thanks to xet7.

[Verify Jira label retries with the project components catalog](https://github.com/wekan/wekan/commit/2b6ecbfc67abcceb426167030c9a6427f287a1d8).
The browser fixture serves the component catalog requested by List Sync.
Label write-back and retry checks passed in Chromium and WebKit. Thanks
to xet7.

[Export Scrum story points to Jira issue fields](https://github.com/wekan/wekan/commit/a671d68ebbdb5c460bb75d0c4b374ec5568008a7).
When Scrum and custom fields are selected, Jira API export sends mapped
story points to the destination issue type’s writable story-points field
when Jira identifies it unambiguously. Thanks to xet7.

[Export Jira story points to standard numeric fields](https://github.com/wekan/wekan/commit/6190a0165d8c17a8eca7413fd0938a63f029a788).
Jira API export also supports the standard numeric Story Points field
when it is the only writable match in the destination issue type.
Thanks to xet7.

[Discover standard Jira Story Points during import](https://github.com/wekan/wekan/commit/752ae9dfb1ffbb49e4f75e232097f8e23e2c8011).
Jira Scrum import recognizes the standard numeric Story Points field
when it is the only match. Explicit field mappings take precedence.
Import and API export passed in Chromium and WebKit. Thanks to xet7.

[Create missing Jira versions during API export](https://github.com/wekan/wekan/commit/473045123f07fca76fa4442461f500f6f00c6422).
The optional release creation setting copies planned or released
versions before issue export. Thanks to xet7.

[Archive newly exported Jira versions after confirming issue assignments](https://github.com/wekan/wekan/commit/02b50c5f159a8598bb8b22adaf08dd4ff0e32261).
Jira API export restores the archive flag after Jira confirms the
exported issues' fix versions. Thanks to xet7.

[Export Scrum release assignments as Jira fix versions](https://github.com/wekan/wekan/commit/919cbe2f88b295ce78714ab103cb926626b4aaf1).
Jira API export uses the issue type's allowed versions and preserves
same-server IDs when names are ambiguous. Thanks to xet7.

[Respect read-only Jira story point mappings](https://github.com/wekan/wekan/commit/c287e70bfdc1059383204e7c030af98509c060e8).
Jira List Sync imports story points into read-only WeKan fields and
continues to send other selected edits. Thanks to xet7.

[Preserve prose spacing around Jira Data Center quote macros](https://github.com/wekan/wekan/commit/3934199f6de7f00a5b38feeb419faf3671422572).
Edits to compact and multiline quotes retain the line breaks between
the quote and neighboring prose. The [List Sync regression test](https://github.com/wekan/wekan/commit/d37d253ef0bcbe64efa547b09078bb088d3e9d63)
passed in Chromium and WebKit. Both browsers also passed the full Jira
Server and Jira Scrum import specs, including formatted descriptions,
sprint commitments and project descriptions. Thanks to xet7.

[Preserve prose spacing around Jira Data Center panels](https://github.com/wekan/wekan/commit/d4ad4b5e0d5796d48b697575966d299a78005257).
Description write-back keeps the original line breaks between a panel
and surrounding prose, including inside multiline quotes. Thanks to xet7.

[Preserve prose spacing around Jira Data Center color blocks](https://github.com/wekan/wekan/commit/4593542df2335e93bace707f401c86c4f018fbfb).
Description write-back keeps the original line breaks between a color
block and surrounding prose, including inside quotes, panels, and other
color blocks. Thanks to xet7.

[Preserve prose spacing around Jira Data Center literal macros](https://github.com/wekan/wekan/commit/e5a7eb412613936c3b4a873cb9a0db15555cd22d).
Description write-back preserves the line breaks around compact and
multiline code and noformat blocks, including blocks inside quotes and
panels. Thanks to xet7.

[Preserve spacing between adjacent Jira Data Center block macros](https://github.com/wekan/wekan/commit/8c6fc69f60e47da07b1b785af8161ccecbca55f3).
Description write-back keeps line breaks between panels, color blocks,
code blocks and noformat blocks, including inside multiline quotes.
Thanks to xet7.

[Keep adjacent prose outside Jira Data Center paragraph quotes](https://github.com/wekan/wekan/commit/14dc82a24b9a51b22d9a3c0c4dddf42542aa08f2).
Imports display prose outside the short quote, including inside panels
and longer quotes. Description write-back preserves the original line breaks.
[Imported cards display the quote without its formatting marker](https://github.com/wekan/wekan/commit/726f67ad6ddfa2fc7479aa3fd8d04daccd1b7ba7).

</details>

This release fixes the following browser test:

<details>
<summary><a href="https://github.com/wekan/wekan/commit/49a037a61b28048419dabff0e951dd464ee5c863">Measure the PDF viewer after opening an attachment</a>. Thanks to xet7.</summary>

The desktop viewport regression test opens an uploaded PDF before checking
the overlay and preview widths. Chromium and WebKit passed the width,
navigation and reopening checks on Meteor 3.6.2.

</details>

This release verifies the following Kanboard integration:

<details>
<summary><a href="https://github.com/wekan/wekan/commit/20324ab74c954a44d937a344df89d22d042e37b1">Verify import and List Sync against Kanboard 1.2.58</a>. Thanks to xet7.</summary>

Chromium and WebKit passed API import, due dates, repeat List Sync, and
title and description write-back against a running Kanboard instance
with SQLite. Closing the task in Kanboard updated the same WeKan card.

</details>

This release verifies the following Nextcloud Deck integration:

<details>
<summary><a href="https://github.com/wekan/wekan/commit/97136afeec1fff191756ecbb92bd0c96cc27ba02">Verify import and List Sync against Nextcloud Deck 1.19.3</a>. Thanks to xet7.</summary>

Chromium and WebKit passed board discovery, API import and repeat Sync
against Nextcloud 35.0.3 using an app password. Due-date clears, completion
and reopening all updated the same WeKan card.

</details>

and updates the following documentation:

- [Verify SAP HANA Express through FerretDB v1](https://github.com/wekan/wekan/commit/1d87b5125b2e36bd037a1489d414c948fddcca66).
  Add the HANA SQL handler to the database test menu and record the 115
  query results that matched SQLite. Thanks to xet7.

- [List the FerretDB v1 database versions verified with WeKan](https://github.com/wekan/wekan/commit/04c7649a35960ec082e88d251da2d80dac0b9b21).
  Include passing results for 12 database families and identify SAP HANA as an
  opt-in test target. Thanks to xet7.

# v13.50 2026-12-08 WeKan ® release

**In short:** **Jira Data Center** preserves description quote markers, and
**Jira Cloud** retains lists and code in table cells. **Jira List Sync** covers
Environment, issue type, assignee and reporter. **OpenProject** preserves
mapped text in durable List Sync, confirmed resource allocation in transfers,
and phase and people assignments in JSON transfers and two-way Sync.
**Basecamp** projects can supply cards and to-dos to a WeKan list.
**Nextcloud Deck**, **Kanboard** and **Teamwork** can be imported and synced
from their APIs. Kanboard Sync writes back task text, and Teamwork Sync mirrors
subtasks and writes back titles and completion. **PDF previews** in Chrome
show the selected attachment when navigating or reopening the viewer.

This release fixes the following Jira integration issues:

<details>
<summary><a href="https://github.com/wekan/wekan/commit/4d5ff1fc824594773232601335562727b4afaf25">Keep incomplete Jira histories out of import and List Sync</a>. Thanks to xet7.</summary>

Jira Cloud uses the dedicated history endpoint and treats denied requests
as unavailable. Jira Data Center rejects incomplete histories and histories
with missing or repeated record IDs. List Sync retains its last complete copy.

[Import reports unavailable changelogs](https://github.com/wekan/wekan/commit/56a5bba64cd5f53ef31430aac60eb137961e319f)
and omits the affected issues from reconstructed sprint snapshots.
List Sync coverage also reports unavailable changelogs.

[Reconstructed Jira Cloud sprint snapshots](https://github.com/wekan/wekan/commit/26937b021f4214c804f4a5127b8d99477f202fab)
undo changes with the same timestamp in reverse source order to recover
the earlier sprint assignment and estimate.

[Jira changelog field IDs](https://github.com/wekan/wekan/commit/cf3670f2e709021ffa03e32ee367e35c5abc902f)
identify sprint and status changes even when Jira localizes their names.
Older history entries without field IDs still use the field name.

[Name-only sprint changes](https://github.com/wekan/wekan/commit/be0b6a611dc8f2a1e90bb831a0554d5d4e8d3752)
can also restore historical membership when the name identifies one known
sprint. Ambiguous names and comma-separated entries are left unresolved.

[Import reports the number of affected issues](https://github.com/wekan/wekan/commit/84a614a8b40ea06ecdf755bc92ecf682bd934404)
when name-only changes leave historical sprint membership unresolved.

[Reconstructing closed sprints](https://github.com/wekan/wekan/commit/1b563476ff986427e137624fe36765395646bebb)
uses an index of current and historical sprint assignments so each
snapshot only evaluates issues that could belong to it.

[Renamed Jira statuses](https://github.com/wekan/wekan/commit/c500ba057920a89038fccbd88004e01164279e54)
match the current list by status ID when that ID identifies a single
list on the imported board.

[Closed Jira sprint snapshots](https://github.com/wekan/wekan/commit/f0a61e9f927db99d4ceab39121892841fa359edd)
can use issue resolution history to recover completion when the historical
workflow status category is unavailable. This includes issues reopened
after the sprint closed.

[Reconstructing sprint snapshots](https://github.com/wekan/wekan/commit/dc024166b6e72069c037a18e0d7d286cd60914e2)
orders each issue's changelog once and reuses that order across sprint
boundaries and fields.

[Jira sprint definitions from the project catalog](https://github.com/wekan/wekan/commit/b35cfdf80a0209afc04c78d374ff6f8ebc1ee9cc)
provide the current names, goals and dates for sprints already assigned to
imported issues. Dates present only on the issues are retained.

[Numeric Jira sprint references](https://github.com/wekan/wekan/commit/25c37dc99fb52075cecf4d8b69599b25a38cceab)
resolve against the project catalog during import and List Sync. Import
also uses the resolved assignments in historical snapshots. Unrecognized
references leave existing List Sync assignments intact.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/cf8540aec87439ee9ebb7869e205da0dd0213415">Keep reading Jira project sprints until the last page</a>. Thanks to xet7.</summary>

Jira import and List Sync follow the Agile page marker when the reported
total changes. They reject repeated records so an incomplete fetch cannot
silently omit project sprints.

[The Jira Cloud project picker](https://github.com/wekan/wekan/commit/430bbb49a2f1a17d75e7c87bb358112f0f2b8383)
also follows the final-page marker and rejects repeated or out-of-order
results before showing the project list.

[Jira version dates supplied as epoch milliseconds](https://github.com/wekan/wekan/commit/da316ed256e49d99522d5e465be42493394c30be)
are kept on WeKan releases during import and List Sync.

[Jira archive flags](https://github.com/wekan/wekan/commit/c1265eba95ab8f61c85941e20a89854b2d022082)
are retained on imported releases and releases created by List Sync.
Scrum shows the flag separately from release status, and Jira JSON exports
carry it back.

[Repeat List Sync](https://github.com/wekan/wekan/commit/7b0954cb6328fa1dc95232ce16970036b4ae4671)
refreshes the archive flag on releases linked to the same Jira instance.
An omitted flag keeps the previous value.

[New Jira API board imports](https://github.com/wekan/wekan/commit/378fb0500b7ab3e4bee1a8aa9a79ff2adec88cfe)
link releases to the source instance, so later Sync runs can refresh
their archive flags too.

[Sync preview](https://github.com/wekan/wekan/commit/29c7869b9ffbf859eb61953a9c1192fd831848fc)
shows the release name and pending archive flag before applying changes.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/2a74236f3d590db5a5e5cd830cd133f35cf58b8c">Preserve literal quote markers in Jira Data Center descriptions</a>. Thanks to xet7.</summary>

Description write-back distinguishes the surrounding quote delimiters from
literal text in a code or noformat block. Round-trip tests cover compact and
multiline blocks, including quotes inside a panel.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/938c05a19b440d2ace0abfde9c89a0c4761af1fb">Preserve literal quote markers in Jira Data Center inline code</a>. Thanks to xet7.</summary>

Compact and multiline Jira quotes can be edited while keeping the literal
marker inside inline monospace text, including within a panel.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/bfa28c724d796765c7230094a0346f317a78277c">Preserve Jira Environment in imports and exports</a>. Thanks to xet7.</summary>

Jira issues retain Environment as a WeKan card custom field. Jira JSON
exports carry it back, and API exports send it as Cloud rich text or Data
Center wiki markup when the destination issue type allows the field.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/622bfb518038dbe15f8e84892da4051edeb639c4">Pull Jira Environment into WeKan List Sync</a>. Thanks to xet7.</summary>

Selecting Jira environment in List Sync maps Cloud rich text and Data
Center wiki markup to the board's Jira environment text field. An
explicit clear removes the card value, and an omitted field preserves it.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/dceebda7943ab4843e4151ca121fc0654e75cc8b">Write Jira Environment edits back from WeKan List Sync</a>. Thanks to xet7.</summary>

With write-back enabled, changes and explicit clears to the mapped text
field can be sent to Jira Cloud and Data Center. Sync checks Jira's edit
permissions and re-reads the issue and the local card before writing.
The import, export, and two-way Sync browser tests passed in Chromium and
WebKit on Meteor 3.6.2.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/1a7e6aba20b68ac50cf1f4d398a96510916587e5">Preserve rich text blocks inside Jira Cloud table cells</a>. Thanks to xet7.</summary>

Jira Cloud table cells keep headings, separate paragraphs and hard line
breaks when imported into a card and when edited text is sent back to
Jira. Chromium and WebKit verified how the imported cells render.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/1a32eba5bb8803b0340e4b47c449d7e7a1d34ac6">Preserve code blocks inside Jira Cloud table cells</a>. Thanks to xet7.</summary>

Jira Cloud table cells retain code blocks, their language, indentation and
blank lines when imported into WeKan and written back to Jira. Code is
shown in a monospaced font on imported cards.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/0aad212c9bdbff7c3e6dc1bb2101a285742eb2d9">Keep literal Jira Cloud table code in board JSON imports</a>. Thanks to xet7.</summary>

When a Jira JSON import creates a WeKan board, HTML-like text in a Cloud
table code block is kept and displayed as literal code. Other fields still
pass through the import sanitizer.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/336ead926f4343df6b9e99eaf96e72bc04c2d362">Preserve literal Jira table code in existing-board imports</a>. Thanks to xet7.</summary>

Jira JSON and API imports into an existing board display HTML-like text in
Cloud table code blocks as literal code, including its original indentation
and line breaks.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/8b8294ad0f7327f7bc148a1d00499c77c551eae6">Preserve lists inside Jira Cloud table cells</a>. Thanks to xet7.</summary>

Bulleted and numbered lists in Jira Cloud table cells retain their nesting,
starting numbers and formatted item text through import and description
write-back. Items can contain multiple paragraphs or code blocks.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/bec6f7802f7e34e026b40002c59f948c73eb57f6">Preserve panels and quotes in Jira Cloud expandable sections</a>. Thanks to xet7.</summary>

Description write-back can edit text inside a panel or blockquote in an
expandable section while preserving its type, contents and placement.

[Jira section IDs](https://github.com/wekan/wekan/commit/5c9aee6b548f4afb85fd84fa683e15fe0e326b0b)
survive description edits and API export, including for sections inside
table cells.

[Jira tip panels and panel IDs](https://github.com/wekan/wekan/commit/d2dd5f892ec462ff04bad6f0f4cabf39999b689d)
also survive import, description edits and API export.

[Jira custom panels](https://github.com/wekan/wekan/commit/d7ee13d0519935280f184a3383361a27dbf8badf)
retain the source color and icon settings through the same operations.
[WeKan cards display the panel’s hex color and plain icon text](https://github.com/wekan/wekan/commit/e05332faead1f11a79d6539b65e2c5143fede1bb)
when supplied by Jira.
[Panels inside Jira table cells](https://github.com/wekan/wekan/commit/7ce60d1c95adc4c69a4c2fb2b794917f8b82cf90)
keep their formatting and settings through import, description edits and
API export, including within expandable sections inside cells.
[Blockquotes and horizontal rules](https://github.com/wekan/wekan/commit/fb76f6b31985c4433bc4b018a4e7224f0a833c69)
also survive edits and export when they appear inside Jira table cells.
[Blockquote identifiers](https://github.com/wekan/wekan/commit/4bffdfddce14b63afb7bda79099ea42bc717061c)
survive description edits and API export, including in tables and
expandable sections.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/c5d3367f11b8018f9c48c959c5e4426ce89fa990">Preserve single-line quotes nested in Jira Data Center quotes</a>. Thanks to xet7.</summary>

Description write-back can edit a single-line wiki quote inside a Jira
quote macro, retaining both levels of quoting and the surrounding content.

[Multiline quotes](https://github.com/wekan/wekan/commit/192369ee43ba97277cefaf7b6ada9d193b75b6c0)
also preserve delimiters that share a line with the quoted text, including
quotes inside panels.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/692e00c4beb8372bb4d57d8b4b4d84a8120ca883">Preserve Jira resolution names in transfers and List Sync</a>. Thanks to xet7.</summary>

Jira JSON transfers carry the resolution name separately from status.
List Sync mirrors the name in a text card field and clears that field
when Jira reports an unresolved issue.
[Resolution timestamps](https://github.com/wekan/wekan/commit/a56583bb7088eed245aeffbf6ffefeaa871c9439)
can be synced into a separate text field. JSON transfers also preserve
the time, fractional seconds and offset reported by Jira.
[Sync coverage](https://github.com/wekan/wekan/commit/323c72383ca28f7cb1a8a67645f2364c379d6e2b)
distinguishes malformed resolution values from valid values and explicit
clears without exposing source values.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/bf775b35e17b5fa97b7b54b8e88bfa2426fb8609">Sync mapped Jira issue types in both directions</a>. Thanks to xet7.</summary>

Jira List Sync can mirror the issue type in a board-visible text field.
With write-back enabled, an edit selects a type by its exact name from
Jira's allowed choices. This preserves the issue's subtask status and
hierarchy level.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/79bdb0b75b8ddd33e4375338418905d35bd2d423">Sync mapped Jira assignees and reporters in both directions</a>. Thanks to xet7.</summary>

Jira List Sync can map assignee and reporter to board-visible text
fields. Write-back accepts Jira Cloud account IDs and Jira Data Center
usernames, checks Jira's edit metadata, and only clears optional roles.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/01301c5be584ac9307f13601c396154368f87ef2">Preserve Jira Data Center color blocks around panels and quotes</a>. Thanks to xet7.</summary>

Description write-back preserves multiline color sections that contain
panels, quotes, or a panel with a quote inside it. Edits retain the
original color and panel options.

</details>

This release fixes the following OpenProject integration issues:

<details>
<summary><a href="https://github.com/wekan/wekan/commit/899a5214e1d07fbf7c7a78a6844e5c109f53cd19">Read OpenProject work packages through the workspace API</a>. Thanks to xet7.</summary>

API import and List Sync use the workspace collection when the first
request to the older project collection returns HTTP 404 or 410. The
remaining pages come from the same collection.

[API export](https://github.com/wekan/wekan/commit/f1f7800fd6be587ce1bb34c91b5728ceec709e88)
also supports workspace-scoped forms and work-package creation when the
older project route returns HTTP 404, 405 or 410. Export stops on a
transport failure so it cannot create a duplicate by retrying.

[OpenProject project discovery and release catalogs](https://github.com/wekan/wekan/commit/18a0e76a2af96a2f776d8ba42c25e010ff80c011)
also fall back to workspace endpoints. The project picker excludes
portfolios and programs, and List Sync can resolve a project identifier
through the workspace API.

[OpenProject category export and single-category List Sync write-back](https://github.com/wekan/wekan/commit/9f63bebece2b6aac6f0645ce84c64a2485447fc3)
can read allowed categories from the workspace collection advertised by
the form for the destination project.

[OpenProject API import and List Sync](https://github.com/wekan/wekan/commit/d2915a683f3cea4d886b5c2ca80f8a156e8ac982)
look up labels and categories when a work package provides only the
resource link. List Sync keeps existing labels in a collection when
some of its names cannot be resolved.

[OpenProject also resolves untitled status, type and priority links](https://github.com/wekan/wekan/commit/1793d10b42301831303ebd7e3fec4017235db872).
Import can group cards by their resolved status, and List Sync can read
the resolved names for selected mappings.

[OpenProject budget and phase links](https://github.com/wekan/wekan/commit/6a24fc97a03b5316ee2387105be6675e8876d3fc)
also resolve by resource ID when the source omits their titles. Import
and List Sync can then preserve the names in their selected fields.

[OpenProject phase definitions and observed versions](https://github.com/wekan/wekan/commit/e0d5166bdf2cc754e7de1fcd9c774994c170253e)
also resolve by resource ID. API import and List Sync can preserve phase
definition names and observed-version labels from untitled links.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/0f3727b9f15c28766c2c133df76dd885ba800139">Preserve and sync OpenProject assignee and responsible references</a>. Thanks to xet7.</summary>

OpenProject JSON transfers retain the original assignee and responsible
resource links. List Sync can mirror those links in board text fields.
On an unfiltered list, write-back validates each change with the work
package form and uses the package's lock version when sending the update.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/a9e819d7b14ae625cd5abf86e85652e0427c04d6">Preserve OpenProject text fields in durable List Sync</a>. Thanks to xet7.</summary>

The Sync journal accepts mapped text such as status, category and
scheduled duration using the same validators as the direct Sync path.
Existing scheduled-duration mappings remain compatible. The Chromium
regression verifies durable Sync with versioned OpenProject write-back.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/377e902a90afdf73262f26aa5d4ecb399461c10f">Preserve OpenProject allocated time in WeKan transfers</a>. Thanks to xet7.</summary>

Confirmed resource allocation imports as Allocated time (hours), round-trips
through OpenProject JSON, and can be selected in List Sync. An omitted
value keeps the card's value, and an explicit clear removes it.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/f9c38506f13ad81ae4617b773ccef39634b35d25">Mirror OpenProject author names in List Sync</a>. Thanks to xet7.</summary>

The source author name can be displayed in a text card field and preserved
in OpenProject JSON transfers. List Sync follows name changes and explicit
clears while retaining the previous value when the source omits the title.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/6545ed5d9e64b12efbdfb5a3da92641e6dbd3811">Mirror OpenProject backlog position in List Sync</a>. Thanks to xet7.</summary>

Select OpenProject backlog position to display the source rank in a
numeric card field. An omitted value leaves the field intact, and an
explicit null clears it. WeKan keeps its own list order.

[OpenProject JSON transfers](https://github.com/wekan/wekan/commit/d93bcbe9b5a3323f2b23d4b7758e53cf25731a3a)
preserve the reported position even when WeKan exports a different Scrum
rank. Import makes the source position available as a numeric card field.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/96227d442d62ccc3fa17d865142f4d435fcf9d17">Sync OpenProject project phase assignments</a>. Thanks to xet7.</summary>

WeKan imports the assigned phase into a text field and carries it through
JSON and API export. List Sync uses OpenProject's versioned edit form to
resolve a unique allowed phase or confirm that it can be cleared.
Chromium and WebKit verified setting and clearing the mapped field.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/c9cbe8f39bb21789d791f06aed308553380b8437">Keep cleared OpenProject phases out of legacy label fallbacks</a>. Thanks to xet7.</summary>

OpenProject JSON and API export preserve a cleared mapped phase even
when a card still carries an older phase label. Boards that only use
phase labels continue to export them.

</details>

This release adds the following Basecamp integration:

<details>
<summary><a href="https://github.com/wekan/wekan/commit/d416a70aa46e2de5610a8e2c9a45bc8177246163">Add Basecamp project List Sync</a>. Thanks to xet7.</summary>

List Sync can find Basecamp projects and pull card-table cards and listed
to-dos by their stable IDs. It syncs titles, descriptions, start dates and
due dates through the same account-scoped API client as import.

</details>

This release adds the following Nextcloud Deck integration:

<details>
<summary><a href="https://github.com/wekan/wekan/commit/ccf3dfa0436ffed08d093acaffe698c992085480">Add Nextcloud Deck API import and List Sync</a>. Thanks to xet7.</summary>

WeKan can list Deck boards, import the selected board and its stacks,
and sync cards into an existing list. Card IDs stay stable across runs,
and Sync refreshes titles, descriptions, due dates and completion.

</details>

This release adds the following Teamwork integration:

<details>
<summary><a href="https://github.com/wekan/wekan/commit/8dc6b44cfaa78b221890e0fe1d8fb09ab228f7c7">Import Teamwork projects and sync their tasks by API</a>. Thanks to xet7.</summary>

WeKan can find Teamwork projects by API key and import their task lists
and tasks. List Sync uses stable Teamwork task IDs to mirror title,
description, start and due dates, and completion.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/0210a46671e14d2a0fe717f6202add93da1cc457">Write Teamwork task titles and completion back from List Sync</a>. Thanks to xet7.</summary>

With write-back enabled, List Sync can rename, complete, or reopen a
Teamwork task. Sync checks the current task and card before each change
and reads Teamwork again to confirm the result.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/5261b69be6eeee53d84a112042845b16861eee7e">Mirror Teamwork subtask relationships in List Sync</a>. Thanks to xet7.</summary>

With Subtasks selected, List Sync follows Teamwork parent task IDs within
the same list. Changing or clearing a parent updates the link owned by Sync.
An omitted parent field preserves the existing link.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/99b1f710db8c8a6cc93d34189af26132b21f3129">Use the documented Teamwork task-list endpoint</a>. Thanks to xet7.</summary>

Teamwork project import and List Sync now fetch task lists from the
published v3 `tasklists.json` route.

</details>

This release adds the following Kanboard integration:

<details>
<summary><a href="https://github.com/wekan/wekan/commit/c061de63fcca995a5e9714c23a9ea98dafc9308d">Add Kanboard API import and List Sync</a>. Thanks to xet7.</summary>

WeKan can list Kanboard projects, import their columns, swimlanes and
tasks, and sync task titles, descriptions, start dates, due dates and
completion into a list. A closed task keeps its ID across Sync runs.

</details>

<details>
<summary><a href="https://github.com/wekan/wekan/commit/ccc0994c9bfb84edc384576e8fef078983b33428">Write task text back to Kanboard from WeKan List Sync</a>. Thanks to xet7.</summary>

With write-back enabled, List Sync sends title and description changes
after checking the task's project and re-reading both the task and card.
The generated source link stays in WeKan and is kept out of the Kanboard
description.

</details>

This release fixes the following attachment viewer issue:

<details>
<summary><a href="https://github.com/wekan/wekan/commit/178c9fd86fdd75cec13ed8075506d84a29903325">Open the selected PDF in Chrome’s attachment viewer</a>. Thanks to SylcoDev and xet7.</summary>

The viewer creates a new PDF element for each selection and removes it when
the viewer closes or switches to another file type. This fixes
[#7017](https://github.com/wekan/wekan/issues/7017).

</details>

This release fixes the following build issue:

<details>
<summary><a href="https://github.com/wekan/wekan/commit/ae6268dc40350eedf3aaae5a698b037f9887e54c">Apply the Bun build patch on Meteor 3.6.2</a>. Thanks to xet7.</summary>

The Bun patch preserves Meteor's own WebSocket dependencies and adds
`ws` 8.23.0. The patch also applies to Meteor 3.6 and 3.6.1.

[Allow the Basecamp List Sync addresses in the release audit](https://github.com/wekan/wekan/commit/8cf4d013771b0b5d4806c25f4cbf82d9ace11123).
The audit accepts the documented API address and account URL example
in the two files that display them.

</details>

# v13.49 2026-12-08 WeKan ® release

**In short:** The vendored **ExcelJS** package uses a patched unzipper release
in standalone installations.

This release fixes the following CRITICAL SECURITY ISSUE in a dependency:

<details>
<summary><a href="https://github.com/wekan/wekan/commit/72d9b56ec1a6dd42877bd9a2f516e702f2df90b4">Update vendored ExcelJS to unzipper 0.12.5</a>. Thanks to moizxsec, dependabot and xet7.</summary>

[CVE-2026-59972](https://wekan.fi/hall-of-fame/cve-2026-59972/) is a high-severity
path traversal issue in unzipper's disk extraction helpers. The standalone
ExcelJS lockfile now uses the same patched version as WeKan's root lockfile.
This dependency update has no attributable refusal to record in Admin Panel /
Problems.

</details>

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
