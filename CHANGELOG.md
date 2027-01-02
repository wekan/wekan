The upcoming WeKan release and the 5 newest, in short. Everything
each one changed and the project status are in
[CHANGELOG-big.md](CHANGELOG-big.md), and older releases in [old-CHANGELOG](old-CHANGELOG/).

Written by `node releases/changelog-short.mjs` from CHANGELOG-big.md:
make changes there.

# Upcoming WeKan ® release

The Sync guide now opens directly with instructions for
synchronizing lists. Windows builds address startup failures on Windows
XP x86 and x64. XP support remains experimental. Import News.Lunduke.com
stories from all categories or a single topic such as Retro. Open a
single-page PDF or SVG as an editable whiteboard and download the result
in either format. On OpenBSD, edit settings in WeKanDesktop and choose
Start to run the server. The single file also fixes a startup crash.

[All changes so far](CHANGELOG-big.md#upcoming-wekan--release)

# v14.35 2027-01-02 WeKan ® release

Sandstorm boards open again after the startup spinner.
WeKan also retries a timed-out Sandstorm sign-in up to twice.

[All changes in v14.35](CHANGELOG-big.md#v1435-2027-01-02-wekan--release)

# v14.34 2027-01-02 WeKan ® release

Fix a startup crash in WeKan 14.33 that closed Sandstorm
grains before a board could open. The product name cache now follows
WRITABLE_PATH at startup and when an administrator renames the site.

[All changes in v14.34](CHANGELOG-big.md#v1434-2027-01-02-wekan--release)

# v14.33 2027-01-02 WeKan ® release

Website releases keep corrected translations for checklist
actions, storage settings and other board controls. Existing calendar
subscription links keep working as their credentials are upgraded.
Desktop packaging fixes cover Windows, 32-bit ARM and musl AppImages.
Sandstorm starts without a home directory and new portable installs keep
their data in the files directory beside WeKanDesktop.
Large boards load cards near the visible columns and swimlanes as you scroll.

[All changes in v14.33](CHANGELOG-big.md#v1433-2027-01-02-wekan--release)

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
