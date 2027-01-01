The upcoming WeKan release and the 5 newest, in short. Everything
each one changed and the project status are in
[CHANGELOG-big.md](CHANGELOG-big.md), and older releases in [old-CHANGELOG](old-CHANGELOG/).

Written by `node releases/changelog-short.mjs` from CHANGELOG-big.md:
make changes there.

# Upcoming WeKan ® release

Drag locations on a card to change the order of its route.
Table view sizes columns to their contents and remembers manual adjustments.
History displays Markdown links and emoji.
The Admin Panel opens reports faster and keeps your place in the left
menu. Smaller downloads keep map and chart features in the browser
while leaving unused copies of their libraries out of the server.
Bun single-file builds can also omit a second copy of Bun.
Open WeKanDesktop in the extracted ZIP folder to see storage paths
and choose your language. On Ubuntu ARM64 choose the Bun download
with `linux-arm64`. The `linux-arm64-musl` build is for systems such as Alpine.

[All changes so far](CHANGELOG-big.md#upcoming-wekan--release)

# v14.28 2027-01-01 WeKan ® release

Schedule maintenance and review incidents by date under
**Admin Panel → Problems**. Find settings by tab, control imports and
exports, and share calendars through files or private feeds. Choose **Year**
to see board events or due dates at a glance. The REST API rejects invalid
token values before they can sign a user out of every session.

[All changes in v14.28](CHANGELOG-big.md#v1428-2027-01-01-wekan--release)

# v14.27 2026-12-31 WeKan ® release

Windows desktop builds now use the Lazarus menu controls
for both Node.js and Bun bundles.

[All changes in v14.27](CHANGELOG-big.md#v1427-2026-12-31-wekan--release)

# v14.26 2026-12-31 WeKan ® release

**Attachment moves** now affect only the file the caller has
permission to move. Windows desktop builds pass native paths to Free Pascal.

[All changes in v14.26](CHANGELOG-big.md#v1426-2026-12-31-wekan--release)

# v14.25 2026-12-31 WeKan ® release

WeKan blocks HTTP requests with distinctive **ARTEX** markers.
**Admin Panel → Problems → Security Report** shows the source IP and, when
available, the country flag and location.

[All changes in v14.25](CHANGELOG-big.md#v1425-2026-12-31-wekan--release)

# v14.24 2026-12-31 WeKan ® release

WeKan checks current permissions for comments, attachments,
automation and history. Board admins can remove members again.
**RSS and Atom** feeds can create cards, download podcast
episodes and notify you of new ones. Export lists as RSS. Imported boards
appear in the workspace you choose while the import runs.
Cross-board list and swimlane moves, storage moves, scheduled rules,
**GitHub imports** and **Admin Panel → Problems** checks
and repairs can continue after a WeKan update.
WeKan skips completed repositories and fills gaps in the current board.
If you use a token, you can save it encrypted for the duration of the job.

[All changes in v14.24](CHANGELOG-big.md#v1424-2026-12-31-wekan--release)
