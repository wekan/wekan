The upcoming WeKan release and the 5 newest, in short. Everything
each one changed and the project status are in
[CHANGELOG-big.md](CHANGELOG-big.md), and older releases in [old-CHANGELOG](old-CHANGELOG/).

Written by `node releases/changelog-short.mjs` from CHANGELOG-big.md:
make changes there.

# Upcoming WeKan ® release

The recovered v13.63 **FreeBSD ARM64** ZIP and single-file
executable and both **RISC-V Snaps** passed startup checks.
**Release All Missing** now detects skipped FreeBSD ARM64 packages
for v13.62 through v13.64.
Three recovered v13.58 **Windows** executables passed the local
workflow checksum check.
**KanbanFlow** import and Sync now stop on incomplete task pages.
**Jira** imports preserve explicitly cleared custom fields.
**YouTrack**, **TickTick** and **Azure DevOps** imports prefill List Sync
and Board Settings. TickTick, KanbanFlow, **Fizzy** and
**Businessmap** suggest columns. **Basecamp** suggests lists and columns.
**monday.com** suggests groups. **Todoist**, **Asana**, **MeisterTask**
and **OneNote** suggest sections. **Teamwork** suggests task lists.
**Microsoft Planner** imports keep bucket mappings and checklist item IDs.
**Plane**, **Linear**, YouTrack, **ClickUp**, **Quire**, **Wrike**,
**Notion**, **Redmine** and Azure DevOps suggest workflow states.

[All changes so far](CHANGELOG-big.md#upcoming-wekan--release)

# v13.64 2026-12-16 WeKan ® release

The recovered **RISC-V Snaps** for v13.61 and v13.62
passed startup and desktop registration under strict confinement on Ubuntu.
Imported **YouTrack** boards can retain their Sync source.
With self-registration off, only site admins can invite people to register
unless an admin explicitly enables domain invitations.

[All changes in v13.64](CHANGELOG-big.md#v1364-2026-12-16-wekan--release)

# v13.63 2026-12-16 WeKan ® release

WeKan checks the destination before saving a **template**.
Domain sharing and automatic organization membership now
require a **verified email address**. The recovered **RISC-V Snaps** for
v13.60 passed startup and desktop registration under strict confinement.

[All changes in v13.63](CHANGELOG-big.md#v1363-2026-12-16-wekan--release)

# v13.62 2026-12-16 WeKan ® release

Assigned-only members can no longer delete or restore
**whole lists**. BSD builds refresh QEMU packages before starting a guest.
The recovered **LoongArch** executables for v13.55 and v13.56
passed startup with default Node.js settings in a full QEMU guest.

[All changes in v13.62](CHANGELOG-big.md#v1362-2026-12-16-wekan--release)

# v13.61 2026-12-16 WeKan ® release

**Boards** have larger list and card titles, more consistent
spacing and a softer default blue. **Keyboard users** can rename boards,
lists and swimlanes from their titles. Collapse controls announce their
state, and menu icons and destructive buttons have stronger contrast.
Regression tests now cover all ten **Planning Poker** choices on linked cards.

[All changes in v13.61](CHANGELOG-big.md#v1361-2026-12-16-wekan--release)

# v13.60 2026-12-16 WeKan ® release

**Card voting** and **Planning Poker** now enforce deadlines and
card assignments. Only members with full-list write access can change a
list’s **Sync source**. Release builds can find a missing platform binary
in an earlier FerretDB release.

[All changes in v13.60](CHANGELOG-big.md#v1360-2026-12-16-wekan--release)
