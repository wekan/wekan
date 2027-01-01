# WeKan with Bun

`bun.yml` builds the exact published WeKan tag, once as an ESM application,
then rebuilds native dependencies for every OS/CPU in `targets.json`. Empty
`tag` means the latest published release, resolved once. `release-all.yml`
calls it for the release being built; `release-all-missing.yml` asks for only
missing archives/checksums. It does not create releases or move tags.

Assets are `wekan-<version>-bun-<os>-<cpu>[-musl].zip`, with a matching
`.sha256sum`. Each contains the ESM server and browser assets, its own Bun
executable, native npm dependencies, launchers, and build provenance. FerretDB
stores SQLite data under `wekan-files/db` by default. Set `WRITABLE_PATH` to
choose a different data directory. An explicit `MONGO_URL` skips FerretDB.
Desktop targets include WeKanDesktop for settings, logs and process control.

For Ubuntu, Debian and other glibc systems use `linux-arm64` on aarch64
and `linux-x64` on x86_64. Choose `-musl` for Alpine Linux. This applies
to ZIPs, AOT builds and single files. For example, on Ubuntu ARM64 choose
`wekan-<version>-bun-linux-arm64-single-file`. If Linux reports
`cannot execute: required file not found` for an existing executable, use
`file ./wekan-…` to see which loader it needs. Changing the execute bit
cannot install a missing loader.

On musl Linux without `/etc/alpine-release`, export `LIBC=musl` before
starting the ZIP or single file. Otherwise the password modules can
select a glibc addon that the musl runtime cannot load.

After extracting, optionally set `ROOT_URL` and `PORT` (3000 by default). Open WeKanDesktop where available. For command-line use, run `scripts/start-wekan.sh` or `scripts/start-wekan.cmd` on
Windows. Android bundles run inside Termux, with its standard libraries and
prefix; install `libc++` and `libvips` in Termux before starting the bundle.
Sharp is compiled against Termux libvips because it has no Android prebuilt addon. FreeBSD bundles likewise need `pkg install vips`: Sharp is compiled against it there, because its only FreeBSD prebuilt (WebAssembly, with Worker threads) hangs under Bun on FreeBSD. Keep the whole
bundle together. `index.mjs` is used on every platform; the optional Unix
socket based `bun-host.mjs` is not the portable Windows entry point.

## Build environments and speed

- Linux glibc: native Ubuntu x64 and ARM64 runners.
- Linux musl: Alpine containers on matching native runners.
- macOS and Windows: native x64 and ARM64 hosted runners.
- Android: the official Termux containers on matching Linux runner CPUs.
  These execute Bionic/Android binaries and build with Android clang; they
  are not glibc bundles renamed as Android. Build metadata is passed after the
  entrypoint clears the Docker environment, and Sharp is built from source. They do not emulate the Android
  UI/framework, so this is not a device or APK test.
- FreeBSD: real FreeBSD VMs through `vmactions/freebsd-vm`; its documented
  Ubuntu x64 host supports both x86_64 and emulated aarch64 guests. Prepared
  images are cached. This is the one target that needs cross-CPU emulation.

Addon load probes have a 30-second deadline and fall back to source builds.
The final native operation checks run under a Node supervisor with a three-minute
deadline; a hung or failed check prevents packaging.

The ESM compile is shared by all twelve targets. Only native npm dependencies
are rebuilt per target. Matrix jobs run independently, and each attaches its
own finished archive immediately. `only` accepts a JSON list such as
`["android-arm64"]`; `missing_only` skips only archive/checksum pairs.
`publish: false` retains workflow artifacts without writing release assets.

Bun is resolved from its latest stable release once per run. Downloads are
checked against that release's SHA256 manifest. The target catalog is checked
against its assets: new or removed OS/CPU targets fail planning visibly.
`-baseline` aliases and profiling executables are not separate OS/CPU targets.

## Experimental AOT builds

Full releases and missing-build recovery prepare one shared ESM bundle,
then call `.github/workflows/bunaot.yml` independently for each target.
Each runtime job attaches its tested ZIP and checksum immediately. Its
single-file and AOT jobs can then run in parallel and attach their own
files as soon as they pass. The AOT job uses `bun build --compile --aot` on the
documented Linux, musl Linux, macOS and Windows targets. It keeps the regular
JIT launcher available and attaches only successful AOT smoke-tested archives
named `wekan-<version>-bunaot-<target>.zip` with matching SHA-256 files.
Android and FreeBSD are excluded because Bun does not document AOT executables
for those targets.

Manual runs default to the latest published release unless you set `tag`.
Each target needs its own Bun ZIP and checksum. Missing inputs skip only
that target. Recovery and manual runs with `missing_only` skip complete
AOT pairs and rebuild either missing file by regenerating the pair.

The [AOT build notes](README-bunaot.md) describe compiled Meteor and npm
entry points and the Linux subscription test. To run the live check locally,
set `BUN_SMOKE_MONGO_URL` to an isolated empty test database. WeKan writes
startup data to it.

To build the matching AOT archive locally, run `./build.sh bun-aot` on Unix or
`build.bat bun-aot` on Windows. The command downloads and verifies the latest
published Bun bundle for the current host, then writes the archive under
`.tools/bun-aot/`; it does not upload or publish anything. Python and Node.js
are required; the matching Bun runtime comes from the
downloaded release bundle. Pass a specific target as an argument only when it
matches the local host, for example
`./build.sh bun-aot linux-x64`.

## Temporary Meteor dependency

Meteor's Bun/ESM support is still proposed in
[meteor/meteor#14751](https://github.com/meteor/meteor/pull/14751).
The workflow clones the app's exact Meteor release into `.tools/meteor-bun`.
For Meteor 3.6 through 3.6.5-beta.0 it applies `meteor-3.6.patch`, ported from
`dupontbertrand/meteor` commit `c0ab9318822f36f902da6124c1356ede58b71a4e` onto
Meteor 3.6-rc.0 (`cc8cf7d21d24da5f4a4fd456527225bc5ce0e721`); it applies
unchanged to 3.6-rc.1 (`311f5cd2d26f74ce187dc2e639bd57aab81929e4`), to 3.6
(`e730097ce42a0dbc4c134aeb1706147b02112844`), to 3.6.1
(`eaf134973529396b660078b705b9fa50a4747fd5`), to 3.6.2
(`c1e0b2237244a248f85f45b939b543bd98bccdda`), to 3.6.3
(`d130dc4f43c1ce922ab0c452226f93d750b6d461`), to 3.6.4
(`e10e3147b37900c0961d9c700ff279e8ded18777`), and to 3.6.5-beta.0
(`6b03f29edf6f2bad30af474ab55f116d922c3216`).

The release build also applies the transport portion of the patch to WeKan's
local DDP fork, which takes precedence over the Meteor checkout's package.
The port preserves the 3.6 transport documentation and Rspack's await of the
server bundle's exported promise. It does not downgrade package pins, change
`.meteor/release`, or affect ordinary Node builds. Upstream test fixtures are
included in the patch. A future Meteor release with the ESM loader uses its
own implementation; a release without it requires a reviewed patch update
and fails explicitly until one exists.

These builds are experimental. Publication requires native bcrypt/argon2
positive and negative password checks, a sharp image operation, and a Bun
startup check on every target. Linux and Windows also check Canvas pixel
rendering and PNG output when Canvas is installed.
The shared ESM artifact drops ordinary source
maps before distribution to target jobs. After rebuilding, each target drops
the native build toolchain and foreign prebuilds when a matching prebuild
exists. Bun defaults to Meteor's `bun` DDP transport and the archives omit the
Node-only uWebSockets.js dependency. Use `bun` or `sockjs` for any explicit
transport setting. Native Linux also starts MongoDB and checks browser
script loading, DDP over WebSocket, Chromium signup, board creation and
anonymous mutation rejection.
Other targets deliberately use an unreachable database to check module/ABI
loading; that does not establish full database or browser compatibility. Failed
targets do not upload archives. A successful Linux build is not evidence that
the Windows, FreeBSD or Android build succeeded.

Sources: [Meteor discussion](https://forums.meteor.com/t/64775),
[Meteor Bun follow-up](https://forums.meteor.com/t/meteor-in-the-ai-era/64547/39),
[Bun runtime assets](https://github.com/oven-sh/bun/releases/latest),
[FreeBSD VMs](https://github.com/vmactions/freebsd-vm),
[Termux containers](https://github.com/termux/termux-docker).
