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
  *) if [[ ! -s $bundle/WeKanDesktop$ext ]]; then bash releases/desktop/build.sh "$bundle" "$target"; fi ;;
esac
