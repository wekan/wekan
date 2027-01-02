#!/usr/bin/env bash
# Build the native LCL dashboard, leaving the server usable without a display.
set -euo pipefail
out=$(cd "${1:?bundle}" && pwd)
target=${2:?platform}
cd "$(dirname "$0")"
mkdir -p ../../.tools/tmp
export TMPDIR="$(cd ../../.tools/tmp && pwd)"
work="$(mktemp -d "$TMPDIR/lcl.XXXXXX")"
trap 'rm -rf "$work"' EXIT
compiler=(fpc)
windowsUnits=
case "$target" in
  android-*) exit 0 ;;
  mac-*) widget=cocoa ;;
  macos-*) widget=cocoa ;;
  win*) widget=win32 ;;
  *) widget=gtk2 ;;
esac
if [[ -n ${PLATFORM:-} && -n ${IMAGE:-} && "$widget" = gtk2 && ${WEKAN_DESKTOP_TARGET_VM:-} != 1 ]]; then
  # The release matrix already selected the target root filesystem and QEMU.
  docker run --rm --platform "$PLATFORM" -v "$PWD/../..:/src:ro" -v "$work:/src/.tools/tmp" \
    -v "$out:/out" -w /src -e WEKAN_DESKTOP_TARGET_VM=1 "$IMAGE" bash -ec '
      apt-get update
      units="fp-compiler fp-units-fcl fp-units-gtk2 fp-units-misc fp-units-gfx fp-units-db"
      # apt-cache show also succeeds for packages without a candidate.
      if ! apt-get -s install --no-install-recommends $units libgtk2.0-dev; then
        echo "::warning::Free Pascal or the required GTK units are unavailable. Packaging the headless server."
        exit 0
      fi
      apt-get install -y --no-install-recommends ca-certificates curl perl python3 binutils patchelf $units libgtk2.0-dev
      bash releases/desktop/build.sh /out "$1"
    ' -- "$target"
  exit
fi
case "$target" in
  freebsd-*) compiler+=(-Fl/usr/local/lib); pkg install -y fpc gtk2 || { echo "::warning::Free Pascal/LCL unavailable on $target"; exit 0; } ;;
  openbsd-*) compiler+=(-Fl/usr/local/lib); pkg_add fpc gtk+2 && command -v fpc >/dev/null || { echo "::warning::Free Pascal/LCL unavailable on $target"; exit 0; } ;;
  netbsd-*) pkgin -y install fpc gtk2+ || { echo "::warning::Free Pascal/LCL unavailable on $target"; exit 0; } ;;
esac
if [[ ${GITHUB_ACTIONS:-} = true ]]; then
  case "$widget" in
    cocoa) command -v fpc >/dev/null || brew install fpc ;;
    win32)
      bash ../fetch.sh -o "$work/fpc.exe" https://downloads.freepascal.org/fpc/dist/3.2.2/i386-win32/fpc-3.2.2.win32.and.win64.exe
      echo "8c255390544b051388b577eb61c6191a04883264afe0e3369b3600a56daf7bde  $work/fpc.exe" | sha256sum -c -
      # Extract only the tools and target units. Inno Setup exits 4 on the
      # hosted runners before it writes a usable compiler configuration.
      bash ../fetch.sh -o "$work/inno.zip" https://constexpr.org/innoextract/files/innoextract-1.9-windows.zip
      echo "6989342c9b026a00a72a38f23b62a8e6a22cc5de69805cf47d68ac2fec993065  $work/inno.zip" | sha256sum -c -
      # Git for Windows lacks unzip. Run 7-Zip inside the scratch directory
      # so MSYS need not rewrite an embedded output path.
      (cd "$work" && 7z e -y inno.zip innoextract.exe && test -s innoextract.exe)
      cpu=i386-win32
      backend=ppc386.exe
      if [[ "$target" != win32 ]]; then cpu=x86_64-win64; backend=ppcrossx64.exe; fi
      # Inno paths are archive names. Do not let MSYS translate them.
      (cd "$work" && MSYS2_ARG_CONV_EXCL='*' ./innoextract.exe -s -I app/bin/i386-win32 -I "app/units/$cpu" fpc.exe)
      bin="$work/app/bin/i386-win32"
      if [[ ! -s "$bin/$backend" || ! -s "$work/app/units/$cpu/rtl/system.ppu" ]]; then
        # Some Windows extractors silently match no files with directory filters.
        (cd "$work" && ./innoextract.exe -s fpc.exe)
      fi
      test -s "$bin/$backend" && test -s "$work/app/units/$cpu/rtl/system.ppu" || {
        echo "::error::Missing Free Pascal compiler or target units for $cpu" >&2
        exit 1
      }
      # -FD locates the toolchain. Putting it on PATH also replaces Git
      # Bash's rm with the very rm.exe that the EXIT trap must delete.
      compiler=("$bin/$backend" -n "-FD$(cygpath -aw "$bin")")
      windowsUnits="-Fu$(cygpath -aw "$work/app/units/$cpu")/*"
      if [[ "$target" != win32 ]]; then compiler+=(-Twin64); fi ;;
    gtk2)
      if [[ "$(uname)" = Linux ]]; then
        bash ../apt-install.sh --no-install-recommends fp-compiler fp-units-fcl fp-units-gtk2 fp-units-misc fp-units-gfx fp-units-db libgtk2.0-dev patchelf xvfb xauth
      fi ;;
  esac
fi
if [[ "$widget" = cocoa ]]; then
  # Current Apple ld rejects FPC 3.2.2 Objective-C method lists at -WM11.
  # Give ld the active SDK on Intel too, before signing and notarization.
  compiler+=(-WM10.15 -XR"$(xcrun --sdk macosx --show-sdk-path)")
fi
if [[ -z "${LAZARUS_DIR:-}" ]]; then
  bash ../fetch.sh -o "$work/lcl.tar.gz" https://gitlab.com/freepascal.org/lazarus/lazarus/-/archive/lazarus_4_4/lazarus-lazarus_4_4.tar.gz
  if ! command -v sha256sum >/dev/null; then
    sha256sum() { openssl dgst -sha256 -r "$1"; }
  fi
  [[ $(sha256sum "$work/lcl.tar.gz" | awk '{print $1}') = 816c95c7d82d72921bf35ae9b03c3102011363985cb45f64a84bb17232c98c03 ]] || { echo "Invalid Lazarus archive checksum" >&2; exit 1; }
  # OpenBSD tar has no --strip-components.
  # Git for Windows tar cannot create the dangling links inside the
  # macOS IDE bundles. The Windows dashboard only needs the Pascal sources.
  if [[ "$widget" = win32 ]]; then
    (cd "$work" && tar -xzf lcl.tar.gz --exclude='*.app')
  else
    (cd "$work" && tar -xzf lcl.tar.gz)
  fi
  LAZARUS_DIR="$work/lazarus-lazarus_4_4"
  test -d "$LAZARUS_DIR/lcl"
fi
# Only the desktop labels are embedded, using the web app's language list.
python="${PYTHON:-python3}"
if ! command -v "$python" >/dev/null; then
  for candidate in python /usr/pkg/bin/python3.[0-9]* /usr/local/bin/python3.[0-9]*; do
    if command -v "$candidate" >/dev/null; then python="$candidate"; break; fi
  done
fi
"$python" languages.py > "$work/desktop-languages.inc"
# Compile just the units the app uses. Embed the tray PNG so SEA and the
# Windows real-file extractor both need only one extra executable.
echo "const TrayImage: array[1..$(wc -c < ../../public/android-chrome-192x192.png)] of Byte = (" > "$work/wekantray.inc"
od -An -v -tu1 ../../public/android-chrome-192x192.png | awk '
  { for (i=1;i<=NF;i++) {if(n++) printf ","; printf "%s",$i} print "" }
' >> "$work/wekantray.inc"
echo ');' >> "$work/wekantray.inc"
if [[ "$widget" = win32 && ${GITHUB_ACTIONS:-} = true ]]; then
  # Pass native paths verbatim. MSYS can rewrite the /a in D:/a/...
  # inside -FE as another drive, giving the compiler D:A:\... .
  export MSYS2_ARG_CONV_EXCL='*'
  LAZARUS_DIR=$(cygpath -aw "$LAZARUS_DIR")
  out=$(cygpath -aw "$out")
  compilerWork=$(cygpath -aw "$work")
else
  compilerWork=$work
fi
# Search Lazarus before the Windows unit wildcard. Free Vision also ships
# Menus, but its menus.ppu lacks the TPopupMenu that LCL Controls needs.
lcl="$LAZARUS_DIR/lcl"
# Windows provides Messages in the RTL. The LCL shim imports LMessages
# and would introduce a circular dependency on Windows.
nonWindowsUnits=
if [[ "$widget" != win32 ]]; then nonWindowsUnits="-Fu$lcl/nonwin32"; fi
"${compiler[@]}" -MObjFPC -Scghi -O2 -Xs -d"$widget" -FU"$compilerWork" -FE"$out" \
  -Fi"$compilerWork" -Fi"$lcl/include" -Fu"$lcl/interfaces/$widget" -Fu"$lcl/interfaces" \
  -Fu"$lcl" ${nonWindowsUnits:+"$nonWindowsUnits"} -Fu"$lcl/forms" -Fu"$lcl/widgetset" \
  -Fu"$LAZARUS_DIR/packager/registration" -Fu"$LAZARUS_DIR/components/lazutils" \
  -Fu"$LAZARUS_DIR/components/freetype" ${windowsUnits:+"$windowsUnits"} WeKanDesktop.lpr

# Update the finished PE before the smoke test and any signing. The Windows
# FPC resource reader rejected the intermediate wekan.res on both targets.
if [[ "$widget" = win32 ]]; then
  "$python" windows-icon.py "$out/WeKanDesktop.exe"
fi

# Gather dependencies before leaving the architecture-specific container/VM.
if [[ $widget == gtk2 ]]; then
  bash desktop-libs.sh "$out" "$target"
  # The build host has GTK development links. Exercise the packaged
  # executable here too, where a second GDK can be found by dlopen.
  if [[ ${GITHUB_ACTIONS:-} = true && $(uname) == Linux ]]; then
    mkdir -p "$work/host-gio"
    touch "$work/host-gio/libgvfsdbus.so"
    GTK_MODULES=canberra-gtk-module GIO_EXTRA_MODULES="$work/host-gio" \
      WRITABLE_PATH="$work/desktop-test" G_DEBUG=fatal-criticals \
      timeout 45 xvfb-run -a "$out/WeKanDesktop" --smoke-ui > "$work/desktop.log" 2>&1 ||
      { cat "$work/desktop.log" >&2; exit 1; }
    grep -F 'Dashboard ready' "$work/desktop.log"
    if grep -E 'libgvfsdbus|canberra-gtk-module' "$work/desktop.log"; then exit 1; fi
  fi
elif [[ ${GITHUB_ACTIONS:-} = true ]]; then
  # Launch on the target OS to catch missing DLLs and framework errors.
  export WRITABLE_PATH="$compilerWork/desktop-test"
  exe="$out/WeKanDesktop"
  if [[ $widget == win32 ]]; then exe="$exe.exe"; fi
  # Windows ARM runs the x64 Lazarus binary under emulation.
  limit=45
  if [[ $target == win-arm64 ]]; then limit=120; fi
  "$python" - "$exe" "$limit" <<'PYTHON'
import subprocess
import sys

errors = {
    10: "dashboard or log control not shown",
    11: "directory unexpectedly executed",
    12: "failed helper not released",
    13: "launch error did not select the log",
    14: "launch error missing from log",
    15: "empty storage path",
    16: "storage field too narrow",
    17: "storage control hidden or outside tab",
    18: "incorrect number of storage fields or buttons",
}
code = subprocess.run([sys.argv[1], "--smoke-window"], timeout=int(sys.argv[2])).returncode
if code:
    sys.exit(f"WeKanDesktop smoke test failed ({code}): {errors.get(code, 'unexpected exit')}")
PYTHON
fi
