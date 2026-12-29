The upcoming WeKan release and the 5 newest, in short. Everything
each one changed and the project status are in
[CHANGELOG-big.md](CHANGELOG-big.md), and older releases in [old-CHANGELOG](old-CHANGELOG/).

Written by `node releases/changelog-short.mjs` from CHANGELOG-big.md:
make changes there.

# Upcoming WeKan ® release

Two **security fixes** protect private automation settings
and enforce list permissions when closing or reopening issues. Release
builds improve macOS signing, Sandstorm startup checks and the wait for
riscv64 Snaps. The **Veps** translation now covers account deletion,
imports and bookmarks. **Swedish and Occitan** now use the correct
administrator label on boards and in impersonation reports. Maintainers can
sign macOS packages locally without waiting for a hosted runner.

[All changes so far](CHANGELOG-big.md#upcoming-wekan--release)

# v14.11 2026-12-28 WeKan ® release

Board search now finds matching cards on large boards without
filtering first. Full releases now publish the standard WeKan package to the
**Sandstorm App Market** and submit the Docker version to the **UCS App
Center** for review.

[All changes in v14.11](CHANGELOG-big.md#v1411-2026-12-28-wekan--release)

# v14.10 2026-12-28 WeKan ® release

Shared profiles no longer reveal how other users sign in or
when they last connected. **macOS** downloads for Apple Silicon and Intel
now go through Developer ID signing and Apple notarization. Disk images
carry the approval ticket so Gatekeeper can verify it offline.
**Recurring cards and checklist resets** keep their scheduled hour,
including after an upgrade.

[All changes in v14.10](CHANGELOG-big.md#v1410-2026-12-28-wekan--release)

# v14.09 2026-12-28 WeKan ® release

Releases now include a standard **Sandstorm** package and an
experimental **Bun AOT** package. Release recovery can rebuild either package
independently. Separate App Market workflows keep the two variants apart.

[All changes in v14.09](CHANGELOG-big.md#v1409-2026-12-28-wekan--release)

# v14.08 2026-12-28 WeKan ® release

Members of private boards can now use **Bearer tokens** to
download CSV, TSV and Excel files with the same permissions as in the
export menu. New **Sandstorm** boards are visible by default to everyone
with access to the grain, including anonymous readers. Translated **Website**
view instructions give the exact list and swimlane names to use.

[All changes in v14.08](CHANGELOG-big.md#v1408-2026-12-28-wekan--release)

# v14.07 2026-12-28 WeKan ® release

The **Yiddish** Board View menu and related help now use the same
Yiddish name. The translation checker accepts the standalone **3D** label.
The build menus put Git commands under **1** and release shortcuts under **6**.

[All changes in v14.07](CHANGELOG-big.md#v1407-2026-12-28-wekan--release)
