The upcoming WeKan release and the 5 newest, in short. Everything
each one changed and the project status are in
[CHANGELOG-big.md](CHANGELOG-big.md), and older releases in [old-CHANGELOG](old-CHANGELOG/).

Written by `node releases/changelog-short.mjs` from CHANGELOG-big.md:
make changes there.

# Upcoming WeKan ® release

Website releases keep corrected translations for checklist
actions, storage settings and other board controls. Existing calendar
subscription links keep working as their credentials are upgraded.
Desktop packaging fixes cover Windows, 32-bit ARM and musl AppImages.
Sandstorm starts without a home directory and new portable installs keep
their data in the files directory beside WeKanDesktop.
Large boards load cards near the visible columns and swimlanes as you scroll.

[All changes so far](CHANGELOG-big.md#upcoming-wekan--release)

# v14.32 2027-01-02 WeKan ® release

The musl AppImage can start WeKan on Ubuntu as well as Alpine.
Desktop logs show failed launches and their exit codes. The Storage tab
keeps paths and folder buttons visible on Windows. Windows ZIPs omit
long build paths that caused password prompts during extraction.
The Linux dashboard avoids incompatible desktop modules.
WeKan icons identify the desktop window and Windows launchers. GNOME
Files users can set the icon on a downloaded AppImage. OpenBSD bundles
can start from a home directory without changing mount permissions.
The build menus and GitHub Actions calculate the next release number.

[All changes in v14.32](CHANGELOG-big.md#v1432-2027-01-02-wekan--release)

# v14.31 2027-01-02 WeKan ® release

Release builds can collect GTK libraries under ARM emulation
and read the pinned Loong64 image index. Windows ARM64 gets more time to
open the desktop window during packaging.

[All changes in v14.31](CHANGELOG-big.md#v1431-2027-01-02-wekan--release)

# v14.30 2027-01-02 WeKan ® release

WeKanDesktop opens again on Linux systems where GTK
development files caused a startup freeze.

[All changes in v14.30](CHANGELOG-big.md#v1430-2027-01-02-wekan--release)

# v14.29 2027-01-01 WeKan ® release

Drag locations on a card to change the order of its route.
Table view sizes columns to their contents and remembers manual adjustments.
History displays Markdown links and emoji.
The Admin Panel opens reports faster and keeps your place in the left
menu. Smaller downloads omit duplicate libraries and runtimes.
Open WeKanDesktop in the extracted ZIP folder to see storage paths
and choose your language. Linux and BSD desktop packages include GTK
libraries. Flatpak now opens the dashboard in graphical sessions.
On Ubuntu ARM64 choose the Bun download
with `linux-arm64`. The `linux-arm64-musl` build is for systems such as Alpine.

[All changes in v14.29](CHANGELOG-big.md#v1429-2027-01-01-wekan--release)

# v14.28 2027-01-01 WeKan ® release

Schedule maintenance and review incidents by date under
**Admin Panel → Problems**. Find settings by tab, control imports and
exports, and share calendars through files or private feeds. Choose **Year**
to see board events or due dates at a glance. The REST API rejects invalid
token values before they can sign a user out of every session.

[All changes in v14.28](CHANGELOG-big.md#v1428-2027-01-01-wekan--release)
