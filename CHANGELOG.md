The upcoming WeKan release and the 5 newest, in short. Everything
each one changed and the project status are in
[CHANGELOG-big.md](CHANGELOG-big.md), and older releases in [old-CHANGELOG](old-CHANGELOG/).

Written by `node releases/changelog-short.mjs` from CHANGELOG-big.md:
make changes there.

# Upcoming WeKan ® release

Scheduled **board actions** now run once per trigger, and
recurring cards produce copies with recurrence turned off. Background
jobs process cards in batches and skip unusually large creation runs.
The **3D board view** loads one live wall at a time and offers a retry
or another view after repeated reloads.

[All changes so far](CHANGELOG-big.md#upcoming-wekan--release)

# v13.94 2026-12-26 WeKan ® release

Explore boards as **3D rooms** and work on a different
view on each wall, including **Chat**. See the board and workspace
above each view. Take the right-hand door to the corridor. Both
ends have elevators that take you to another
workspace’s corridor or directly to a board room. Send a temporary
**speech bubble** above your avatar. **Notifications** stay readable
across board themes.

[All changes in v13.94](CHANGELOG-big.md#v1394-2026-12-26-wekan--release)

# v13.93 2026-12-26 WeKan ® release

Administrators can enable a **geographic map** where
members can save their location on a card and plan routes across a
board. They can also enable **website bookmarks** with previews, nested
folders and browser file exchange. Search stays visible as you scroll
through bookmarks, and internal page bookmarks load without the
50-page limit.

[All changes in v13.93](CHANGELOG-big.md#v1393-2026-12-26-wekan--release)

# v13.92 2026-12-25 WeKan ® release

**Currency custom fields** once again save whole and
fractional amounts. WeKan now packages **Intel Mac installers** on Apple Silicon
to avoid disk eject timeouts. Release recovery can also reconnect to a
single cancelled **Launchpad** snap build. Finnish documentation now
covers browser compatibility, account security and accessibility.

[All changes in v13.92](CHANGELOG-big.md#v1392-2026-12-25-wekan--release)

# v13.91 2026-12-25 WeKan ® release

OIDC profile updates now require provider confirmation
before marking an email address as verified. Number and Currency custom
fields now keep decimal precision when edited and summed. Mac installer builds
recover from stalled ejects, and release recovery can retry pending
Launchpad snaps. **WeKan documentation** now lives on wekan.fi. Release
builds update the Windows offline installation guide there alongside
the main installation page. The API overview and archive link to the
same current reference. The website and app now share translation
catalogs maintained in WeKan.

[All changes in v13.91](CHANGELOG-big.md#v1391-2026-12-25-wekan--release)

# v13.90 2026-12-25 WeKan ® release

**Planka imports** restore card covers. Batch imports can
match active usernames or keep people separate. Site admins can review
and combine numbered imported accounts. The **WeKan website** uses
existing translations for visitors who enable JavaScript. Untranslated
text stays in English.
Release updates keep the Markdown installation guide and version
manifest in sync.

[All changes in v13.90](CHANGELOG-big.md#v1390-2026-12-25-wekan--release)
