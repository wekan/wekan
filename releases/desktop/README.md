# WeKan Desktop

Open WeKan.app on macOS, or run WeKanDesktop from an unpacked ZIP.
On Linux, open the AppImage in a graphical session with X11 or XWayland.
AppImage and Flatpak open the dashboard by default. Flatpak uses X11 and
shared memory for the dashboard and keeps data under its persistent
`.wekan` directory.
Set `WEKAN_NO_UI=1` to run the server without a window.

### OpenBSD amd64 and arm64

Run \`./WeKanDesktop\` from the extracted directory in an X11 session.
The OpenBSD dashboard uses the Athena widgets in the OpenBSD X sets.
The server stays stopped until you choose **Start**. Set the port and
public URL in the window. Choose **Settings** for HTTPS, database and
update options. Choose **Save**, then **Start**. Watch **Logs** and choose
**Open** when ready to visit the board in your browser. **Restart** applies
changes to a running server. **Stop** and **Exit** stop that server.

**Storage** shows the data paths and **Language** changes the dashboard
labels. The window close button minimizes the dashboard. On panels with an
X11 system tray, click the WeKan icon to restore the window or right-click
it for Dashboard, Logs, Storage and Language.

The ZIP and single-file launchers share `settings.json` in the
files directory. For headless use, run `./scripts/start-wekan.sh` from
the ZIP or pass `start` to the single file.

OpenBSD single files verify and unpack the runtime on first use into
`files/bin/openbsd-<sha256>`. Allow disk space and execution there. This
avoids the missing SEA resource reader in older OpenBSD Node builds.

### Linux musl startup

The musl ZIP and AppImage include Alpine's loader and Node libraries in
`node-runtime`. Both the dashboard and `start-wekan.sh` use the private
`run-node` launcher. Keep that directory with the bundle, including when
copying it to a computer without musl.

On Ubuntu, an older musl download such as 14.31 can show a stopped status
of 32512 and an empty log. Use the regular AppImage for the same CPU or
a newer musl build with the bundled loader. Both AppImage variants use
the same default data directory. Stop one before starting the other.

### Linux desktop icons

The desktop window and tray use the embedded WeKan icon. AppImages include
a thumbnail and a desktop entry. GNOME Files may still show a gear for a
downloaded executable. To set its icon on a desktop with writable GVFS
metadata, run the downloaded file once with `--set-file-icon`, for example
`./WeKan-VERSION-x86_64.AppImage --set-file-icon` with the actual filename.
This copies the PNG to `$XDG_DATA_HOME/wekan/appimage-icon.png`
(default `~/.local/share/wekan/appimage-icon.png`) and sets only that file's
custom icon. Repeat for a new download. The command does not start the server.

The GTK2 dashboard uses local GIO file access to avoid loading incompatible
host GVFS libraries. On GNOME, Lazarus still uses the Ayatana GTK tray menu.
Its deprecation warning can appear even when the menu works.

### Repair an unpacked Linux 14.29 ZIP

If startup stops at `cannot register existing type 'GdkScreen'`, the
desktop has loaded both the bundled GDK and a system copy. From the
directory containing WeKanDesktop, link the unversioned name to the
bundled library. This leaves system libraries and WeKan data untouched.

```sh
ln -s libgdk-x11-2.0.so.0 bundle/desktop-libs/libgdk-x11-2.0.so
./WeKanDesktop
```

New packages provide this name directly.

### Startup options

On desktop systems the Bun single file opens the dashboard and starts the
server automatically. Pass `--server` or set `WEKAN_NO_UI=1` for unattended
operation. Use `--desktop` to open the dashboard without starting the server.
The Node and Bun launchers also accept `--desktop` and `--settings`.
Use **Start** to run the local server and **Open WeKan** to visit your
boards in your browser. **Save** writes settings for the next start.
**Quit** stops the server started from this window. Closing the window keeps
the server running. Use the tray menu or restore the minimized GTK window.

Use the **Language** tab or the tray menu to switch languages. The dashboard
starts in the system language and remembers your selection in
`desktop-language.txt` in the data directory. The tray also opens the log
and storage tabs. Language changes leave pending server settings untouched.

The dashboard controls its own child process. A server already running as a
service must be managed separately. Node bundles also offer HTTPS, database
selection, service installation and component updates. The Node launcher
retains `--web-settings` for installations without a graphical desktop.

Each ZIP extracts to a folder named after the download. Open WeKanDesktop
there or use the command in `scripts/` for a headless server. Both use the
adjacent `files/` directory. When upgrading an earlier ZIP, keep a
backup and set `WRITABLE_PATH` to the old absolute `bundle/data` path to
reuse it. Keep the old directory until you have verified your data. The Mac app uses
`~/Library/Application Support/WeKan`. Set `WRITABLE_PATH` to override it.
Bun starts its own FerretDB with SQLite unless you supply `MONGO_URL`.
Open **Storage** to copy file paths or open the containing folders. If a folder
does not exist yet, the nearest existing parent opens. The Bun single file
uses `files` beside the executable by default. Its database is
`db/wekan.sqlite` and its uploads are in `attachments` and `avatars`.
The same paths appear under **Admin Panel → Version** for administrators.
Paths shown inside containers refer to the container filesystem.

Protect the data directory as settings can contain connection credentials.

## Packaging and testing

Keep this launcher with the release scripts. It shares the settings format,
command arguments and directory layout of the server in the same release.
Release All and Release All Missing use the same target build scripts.

Build with Free Pascal and the native widget libraries. The build downloads
and verifies Lazarus 4.4 sources unless LAZARUS_DIR points to a source tree.
For example, from the repository root on Apple Silicon with Node on PATH
and an unpacked bundle in the current directory, run

```sh
export TMPDIR="$PWD/.tools/tmp"
mkdir -p "$TMPDIR"
bash releases/desktop/build.sh bundle mac-arm64
python3 tests/desktop-smoke.py bundle/WeKanDesktop
```

The test opens real windows and uses test servers for ZIP, Mac app, Bun and
Node single-file layouts. It checks settings, restart and shutdown.

Linux and BSD desktop builds collect GTK 2 libraries on the target system.
Keep `desktop-libs/` with the runtime. On Debian and Ubuntu the build
requires `patchelf` and the GTK 2 development packages. Alpine packages
use a private glibc loader for the desktop while the server uses musl.
The host needs a graphical session and fonts. Windows ARM64 runs the x64
GUI under emulation. Termux and targets without a suitable compiler are
server-only. AppImage users can set WEKAN_NO_UI=1 to run headlessly.
