#!/usr/bin/env bash
# Run on the Actions host before handing the bundle to a VM or container.
set -euo pipefail
target=${1:?Bun target}
bundle=${2:-bundle}
ext=
case "$target" in
  linux-x64*|android-x64) db=amd64 ;;
  linux-arm64*|android-arm64) db=arm64 ;;
  windows-x64) db=win64; ext=.exe ;;
  windows-arm64) db=win-arm64; ext=.exe ;;
  macos-x64) db=mac-amd64 ;;
  macos-arm64) db=mac-arm64 ;;
  freebsd-x64) db=freebsd-amd64 ;;
  freebsd-arm64) db=freebsd-arm64 ;;
  *) echo "Unknown Bun target $target" >&2; exit 1 ;;
esac
if [[ ! -s $bundle/ferretdb$ext ]]; then
  bash releases/ferretdb-asset.sh "$db" -o "$bundle/ferretdb$ext"
fi
chmod +x "$bundle/ferretdb$ext"
cp releases/bun/start-bun.cjs releases/bun/start-wekan.{sh,cmd} "$bundle/"
chmod +x "$bundle/start-wekan.sh"
case "$target" in
  freebsd-*|android-*) ;;
  *-musl)
    if [[ ! -x "$bundle/desktop-libs/loader" || ! -x "$bundle/WeKanDesktop" ]]; then
      bash releases/desktop/build.sh "$bundle" "$target"
    fi ;;
  *) if [[ ! -s $bundle/WeKanDesktop$ext ]]; then bash releases/desktop/build.sh "$bundle" "$target"; fi ;;
esac

# Older native Linux ZIPs have a dashboard without its private GTK libraries.
case "$target" in
  linux-x64|linux-arm64)
    # AOT inherits the desktop and its libraries from the verified Bun ZIP.
    if [[ -x "$bundle/WeKanDesktop" && ! -s "$bundle/desktop-libs/libgdk-x11-2.0.so.0" ]]; then
      bash releases/apt-install.sh --no-install-recommends patchelf libgtk2.0-0t64
      bash releases/desktop/desktop-libs.sh "$bundle"
    elif [[ -x "$bundle/WeKanDesktop" ]]; then
      bash releases/desktop/desktop-libs.sh "$bundle" --link-gdk
    fi ;;
esac
